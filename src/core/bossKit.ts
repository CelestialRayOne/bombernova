// What every boss is built from: warned strikes, shots, cells near the cadet, and (for the redesigned bosses, owner
// 2026-12-18) moving, lining up and charging. Bosses hover: a 2x2 body centred on (x, y), with x and y at the seam of
// its four cells (cell X and X+1 when x = X + 0.5).
import { isSoft, isWall, nearestCell } from './physics';
import { makeRobot } from './robots';
import { DX, DY, type Dir, type RobotKind } from './types';
import type { BossState, Player, Projectile, Telegraph, World } from './world';

/**
 * How far "the screen" reaches, in tiles, for the owner's distances ("within 70% of screen distance"): the width of
 * the view at the game's own 16:9 size, 34 tiles (a fixed number, so every copy of a match agrees).
 */
export const SCREEN_TILES = 34;

export type Cell = { x: number; y: number };

/** A warned area that strikes after `t`. Cells on the border are left out. */
export function telegraph(w: World, cells: Cell[], t: number, damage: number, style: Telegraph['style'], extra: Partial<Telegraph> = {}): Telegraph | null {
  const ok = cells.filter((c) => c.x > 0 && c.y > 0 && c.x < w.W - 1 && c.y < w.H - 1);
  if (!ok.length) return null;
  const tg: Telegraph = { id: w.nextId++, cells: ok, t, total: t, damage, style, hpFraction: 0, knockback: false, hold: 0, fired: false, ...extra };
  w.telegraphs.push(tg);
  return tg;
}

/** A shot from the boss's middle (or `from`), at `angle`, `speed` tiles a second. */
export function shoot(
  w: World, b: BossState, angle: number, speed: number, style: Projectile['style'], puddle = false, extra: Partial<Projectile> = {},
  from: { x: number; y: number } = b,
): Projectile {
  const pr: Projectile = {
    id: w.nextId++, x: from.x, y: from.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, damage: Math.round(b.power * 0.8),
    radius: style === 'orb' ? 0.32 : 0.22, life: 6, style, puddle, ...extra,
  };
  w.projectiles.push(pr);
  return pr;
}

/** Up to `n` cells within `r` of (x, y) that aren't walls (the centre's own cell first when asked), at random. */
export function floorNear(w: World, x: number, y: number, r: number, n: number, includeCentre: boolean): Cell[] {
  const out: Cell[] = [];
  const cx = Math.round(x);
  const cy = Math.round(y);
  if (includeCentre && !isWall(w, cx, cy)) out.push({ x: cx, y: cy });
  for (let t = 0; t < n * 8 && out.length < n; t++) {
    const px = cx + w.rng.int(-r, r);
    const py = cy + w.rng.int(-r, r);
    if (px < 1 || py < 1 || px >= w.W - 1 || py >= w.H - 1 || isWall(w, px, py)) continue;
    if (out.some((c) => c.x === px && c.y === py)) continue;
    out.push({ x: px, y: py });
  }
  return out;
}

/** The boss's own memory (bossBrains.ts), made on first use. */
export function mem(b: BossState): Record<string, number> {
  return (b.mem ??= {});
}

/** Half its side, in tiles: 1 for a 2x2 boss, 2 for the 4x4 ones. */
export function half(b: BossState): number {
  return (b.size ?? 2) / 2;
}

/** The first row or column (along the other axis) of a body this many tiles across, its middle at `at`. */
export function firstLane(at: number, size: number): number {
  return Math.round(at - size / 2 + 0.5);
}

/** The cells under the boss (four for a 2x2 one, nine for the 3x3 Leviathan; the first is its top-left). */
export function bodyCells(b: BossState): Cell[] {
  const h = half(b);
  const x0 = firstLane(b.x, h * 2);
  const y0 = firstLane(b.y, h * 2);
  const out: Cell[] = [];
  for (let y = y0; y < y0 + h * 2; y++) for (let x = x0; x < x0 + h * 2; x++) out.push({ x, y });
  return out;
}

/** Cells whose middles lie within `r` of the boss's middle (a stomp's circle). */
export function circleCells(w: World, b: BossState, r: number): Cell[] {
  const out: Cell[] = [];
  for (let y = Math.floor(b.y - r); y <= Math.ceil(b.y + r); y++) {
    for (let x = Math.floor(b.x - r); x <= Math.ceil(b.x + r); x++) {
      if (x < 1 || y < 1 || x >= w.W - 1 || y >= w.H - 1 || Math.hypot(x - b.x, y - b.y) > r) continue;
      out.push({ x, y });
    }
  }
  return out;
}

/** The lowest and highest centre a boss may have: inside the border, and no further left than its arena allows. */
export function bounds(w: World, b: BossState): { x0: number; x1: number; y0: number; y1: number } {
  const h = half(b);
  return {
    x0: Math.max(0.5 + h, Math.min(b.minX - 6, b.x)), x1: Math.max(b.maxX, Math.min(w.W - 1.5 - h, b.x)), y0: 0.5 + h, y1: w.H - 1.5 - h,
  };
}

/**
 * Glides towards (gx, gy) at `speed` (tiles/s), easing into it (no snapping), and stays within its bounds. Stops
 * `stop` tiles short of the goal. Returns how far it went.
 */
export function steer(w: World, b: BossState, gx: number, gy: number, speed: number, dt: number, stop = 0): number {
  const dx = gx - b.x;
  const dy = gy - b.y;
  const len = Math.hypot(dx, dy);
  const want = len > stop + 1e-3 ? speed : 0;
  const tvx = len > 1e-6 ? (dx / len) * want : 0;
  const tvy = len > 1e-6 ? (dy / len) * want : 0;
  const k = Math.min(1, dt * 5);
  b.vx += (tvx - b.vx) * k;
  b.vy += (tvy - b.vy) * k;
  // Never past the goal's stopping point in one step.
  const sp = Math.hypot(b.vx, b.vy);
  const go = Math.min(sp * dt, Math.max(0, len - stop));
  const x0 = b.x;
  const y0 = b.y;
  if (sp > 1e-6) {
    b.x += (b.vx / sp) * go;
    b.y += (b.vy / sp) * go;
  }
  const bd = bounds(w, b);
  b.x = Math.max(bd.x0, Math.min(bd.x1, b.x));
  b.y = Math.max(bd.y0, Math.min(bd.y1, b.y));
  return Math.hypot(b.x - x0, b.y - y0);
}

/** Stands still: its drift dies away. */
export function halt(b: BossState): void {
  b.vx = 0;
  b.vy = 0;
}

/**
 * The way to charge at `p`, if the boss is lined up with them (owner, 2026-12-18: no charge unless lined up, and no
 * sliding into line first): the cadet's cell is in one of the boss's two rows (a charge along the row) or columns,
 * and no further than `reach`. Null otherwise.
 */
export function lineUp(b: BossState, p: Player, reach: number): Dir | null {
  const px = Math.round(p.x);
  const py = Math.round(p.y);
  const n = (b.size ?? 2);
  const bx = firstLane(b.x, n);
  const by = firstLane(b.y, n);
  const inRows = py >= by && py < by + n;
  const inCols = px >= bx && px < bx + n;
  if (inRows && !inCols) {
    const d = p.x - b.x;
    if (Math.abs(d) <= reach) return d > 0 ? 1 : 3;
  }
  if (inCols && !inRows) {
    const d = p.y - b.y;
    if (Math.abs(d) <= reach) return d > 0 ? 2 : 0;
  }
  return null;
}

/** The boss's two lanes along `d`: its two rows (a charge along a row) or its two columns. */
export function lanes(b: BossState, d: Dir): number[] {
  const n = b.size ?? 2;
  const l0 = firstLane(d === 1 || d === 3 ? b.y : b.x, n);
  return Array.from({ length: n }, (_, k) => l0 + k);
}

/** The cells of the boss's two lanes from its body on along `d`, up to centre `to` (a charge's outline). */
export function laneCells(w: World, b: BossState, d: Dir, to: number): Cell[] {
  const out: Cell[] = [];
  const ls = lanes(b, d);
  const horiz = d === 1 || d === 3;
  const from = horiz ? b.x : b.y;
  const lo = Math.min(from, to) - 0.5;
  const hi = Math.max(from, to) + 0.5;
  const n = horiz ? w.W : w.H;
  for (let a = Math.max(1, Math.round(lo)); a <= Math.min(n - 2, Math.round(hi)); a++) {
    for (const l of ls) out.push(horiz ? { x: a, y: l } : { x: l, y: a });
  }
  return out;
}

/** Is the cell solid for a charge that stops at walls (steel, the border, a brick)? */
export function solidFor(w: World, x: number, y: number): boolean {
  return isWall(w, x, y) || isSoft(w, x, y);
}

/**
 * Where a charge along `d` from the boss's place stops: the far side of the bounds, or (`walls`) the last centre
 * before the first solid cell in either lane. `blocked` says whether a wall stopped it (and in which lanes).
 */
export function chargeEnd(w: World, b: BossState, d: Dir, walls: boolean, far = 17): { to: number; blocked: boolean[] } {
  const bd = bounds(w, b);
  const horiz = d === 1 || d === 3;
  const s = d === 1 || d === 2 ? 1 : -1;
  const at = horiz ? b.x : b.y;
  const limit = horiz ? (s > 0 ? Math.min(bd.x1, at + far) : Math.max(bd.x0, at - far)) : s > 0 ? bd.y1 : bd.y0;
  const ls = lanes(b, d);
  if (!walls) return { to: limit, blocked: ls.map(() => false) };
  // The body reaches half its size either side of its middle; the first cell past its leading edge, then on outwards.
  const h = half(b);
  const edge = at + s * h;
  const first = s > 0 ? Math.ceil(edge + 0.5 - 1e-6) : Math.floor(edge - 0.5 + 1e-6);
  const last = s > 0 ? Math.ceil(limit + h + 0.5 - 1e-6) : Math.floor(limit - h - 0.5 + 1e-6);
  for (let k = first; s > 0 ? k <= last : k >= last; k += s) {
    const hit = ls.map((l) => (horiz ? solidFor(w, k, l) : solidFor(w, l, k)));
    if (hit.some(Boolean)) {
      const to = s > 0 ? k - 0.5 - h : k + 0.5 + h;
      return { to: s > 0 ? Math.min(limit, Math.max(at, to)) : Math.max(limit, Math.min(at, to)), blocked: hit };
    }
  }
  return { to: limit, blocked: ls.map(() => false) };
}

/** Distance from the boss's middle to the cadet. */
export function dist(b: BossState, p: { x: number; y: number }): number {
  return Math.hypot(p.x - b.x, p.y - b.y);
}

/** Puts a dash's direction into a step along it. */
export function along(d: Dir): { dx: number; dy: number } {
  return { dx: DX[d]!, dy: DY[d]! };
}

/** Calls up robots around the boss: one more than asked (owner: slightly more adds), never past 14 alive. */
export function summon(w: World, b: BossState, kinds: RobotKind | RobotKind[], n: number): void {
  const alive = w.robots.filter((r) => r.state !== 'dying').length;
  const k = Math.min(n + 1, Math.max(0, 14 - alive));
  for (let i = 0; i < k; i++) {
    const kind = Array.isArray(kinds) ? w.rng.pick(kinds) : kinds;
    const spot = nearestCell(w, Math.round(b.x - 0.5) + w.rng.int(-3, 3), Math.round(b.y - 0.5) + w.rng.int(-3, 3),
      (x, y) => !isWall(w, x, y) && !isSoft(w, x, y) && !w.bombs.some((bb) => Math.round(bb.x) === x && Math.round(bb.y) === y));
    if (!spot) continue;
    const r = makeRobot(w, kind, spot[0], spot[1], true);
    r.meleeCd = 1;
    w.robots.push(r);
    w.events.push({ e: 'summon', x: spot[0], y: spot[1] });
  }
}
