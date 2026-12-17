// Collision queries and lane movement (Atomic-style corner sliding).
import { DX, DY, type Dir, hasSpecial, Tile, type RobotKind } from './types';
import type { Bomb, Player, World } from './world';

/** Hard for everyone: border, hard, emitter, solid quantum. */
export function isWall(w: World, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= w.W || y >= w.H) return true;
  const i = y * w.W + x;
  const t = w.tiles[i];
  if (t === Tile.Hard || t === Tile.Border || t === Tile.Emitter) return true;
  if (t === Tile.Quantum) return w.qSolid[i] === 1;
  return false;
}

export function isSoft(w: World, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= w.W || y >= w.H) return false;
  return w.tiles[y * w.W + x] === Tile.Soft;
}

/** Blocks flames and laser beams (bombs excluded). */
export function blocksFire(w: World, x: number, y: number): boolean {
  return isWall(w, x, y) || isSoft(w, x, y);
}

export function bombAt(w: World, x: number, y: number): Bomb | undefined {
  for (const b of w.bombs) if (Math.round(b.x) === x && Math.round(b.y) === y) return b;
  return undefined;
}

/** Collapse time a broken brick still blocks the way (owner: ~0.3 s). */
export const COLLAPSE_BLOCK = 0.3;

/** A brick that broke under 0.3 s ago is still crumbling: nobody walks through it yet (owner). */
export function collapsing(w: World, x: number, y: number): boolean {
  const t = w.collapse.get(y * w.W + x);
  return t !== undefined && t > w.collapseTotal - COLLAPSE_BLOCK;
}

export function playerBlocked(w: World, x: number, y: number, p: Player = w.player): boolean {
  if (isWall(w, x, y)) return true;
  // Wall Passer (owner, 2026-12-17): always on.
  if ((isSoft(w, x, y) || collapsing(w, x, y)) && !hasSpecial(p.load, 'wallpass')) return true;
  const b = bombAt(w, x, y);
  return !!b && !p.passBombs.has(b.id);
}

export function robotBlocked(w: World, x: number, y: number, kind: RobotKind): boolean {
  if (isWall(w, x, y)) return true;
  if ((isSoft(w, x, y) || collapsing(w, x, y)) && kind !== 'phantom') return true;
  // Phantoms float through bombs too (owner).
  return kind !== 'phantom' && !!bombAt(w, x, y);
}

const EPS = 1e-6;

export interface Mover {
  x: number;
  y: number;
}

/**
 * Moves `m` up to `dist` tiles in direction `d` along the lane grid. At most one axis is ever off-centre.
 * Off-lane on the perpendicular axis: slides into the nearest lane whose cell ahead is open, or into the other
 * lane when within `assist` tiles of it (corner sliding). Returns the distance actually travelled.
 */
export function moveAlong(m: Mover, d: Dir, dist: number, assist: number, blocked: (x: number, y: number) => boolean): number {
  const horiz = d === 1 || d === 3;
  const s = horiz ? DX[d]! : DY[d]!;
  let moved = 0;
  let guard = 0;
  while (dist > EPS && guard++ < 16) {
    let along = horiz ? m.x : m.y;
    let perp = horiz ? m.y : m.x;
    const perpC = Math.round(perp);
    const off = perp - perpC;
    if (Math.abs(off) > EPS) {
      const alongC = Math.round(along);
      const ahead = (lane: number) => (horiz ? !blocked(alongC + s, lane) : !blocked(lane, alongC + s));
      const sign = Math.sign(off);
      let goal: number | null = null;
      if (ahead(perpC)) goal = perpC;
      else if (1 - Math.abs(off) <= assist && ahead(perpC + sign)) goal = perpC + sign;
      if (goal === null) break;
      const need = Math.abs(goal - perp);
      const stepLen = Math.min(dist, need);
      perp += Math.sign(goal - perp) * stepLen;
      if (Math.abs(goal - perp) < EPS) perp = goal;
      dist -= stepLen;
      moved += stepLen;
      if (horiz) m.y = perp;
      else m.x = perp;
      continue;
    }
    perp = perpC;
    if (horiz) m.y = perp;
    else m.x = perp;
    const isInt = Math.abs(along - Math.round(along)) < EPS;
    if (isInt) along = Math.round(along);
    let next: number;
    if (isInt) {
      const cell = along + s;
      if (horiz ? blocked(cell, perp) : blocked(perp, cell)) break;
      next = cell;
    } else {
      next = s > 0 ? Math.floor(along) + 1 : Math.ceil(along) - 1;
    }
    const stepLen = Math.min(dist, Math.abs(next - along));
    along += s * stepLen;
    if (Math.abs(next - along) < EPS) along = next;
    dist -= stepLen;
    moved += stepLen;
    if (horiz) m.x = along;
    else m.y = along;
  }
  return moved;
}

/** Nearest cell (BFS) satisfying `ok`, starting at (x, y). */
export function nearestCell(w: World, x: number, y: number, ok: (x: number, y: number) => boolean, maxDist = 12): [number, number] | null {
  const seen = new Set<number>();
  const q: [number, number, number][] = [[x, y, 0]];
  seen.add(y * w.W + x);
  while (q.length) {
    const [cx, cy, dd] = q.shift()!;
    if (ok(cx, cy)) return [cx, cy];
    if (dd >= maxDist) continue;
    for (let d = 0; d < 4; d++) {
      const nx = cx + DX[d]!;
      const ny = cy + DY[d]!;
      if (nx < 1 || ny < 1 || nx >= w.W - 1 || ny >= w.H - 1) continue;
      const k = ny * w.W + nx;
      if (seen.has(k)) continue;
      seen.add(k);
      q.push([nx, ny, dd + 1]);
    }
  }
  return null;
}

/** Straight-line check along a row or column: true if nothing in `blocks` lies strictly between. */
export function clearLine(x0: number, y0: number, x1: number, y1: number, blocks: (x: number, y: number) => boolean): boolean {
  if (x0 !== x1 && y0 !== y1) return false;
  const dx = Math.sign(x1 - x0);
  const dy = Math.sign(y1 - y0);
  let x = x0 + dx;
  let y = y0 + dy;
  while (x !== x1 || y !== y1) {
    if (blocks(x, y)) return false;
    x += dx;
    y += dy;
  }
  return true;
}

/** Sampled line of sight between two points (walls only). */
export function lineOfSight(w: World, x0: number, y0: number, x1: number, y1: number, soft = true): boolean {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const cx = Math.round(x0 + (x1 - x0) * t);
    const cy = Math.round(y0 + (y1 - y0) * t);
    if (isWall(w, cx, cy) || (soft && isSoft(w, cx, cy))) return false;
  }
  return true;
}

export function dirTo(dx: number, dy: number): Dir {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 1 : 3;
  return dy >= 0 ? 2 : 0;
}

/** Half-size of the player's square collision box, in tiles (lanes are 1 tile wide). */
export const PLAYER_R = 0.4;
const EDGE = 1e-4;

/**
 * Free 2D movement for the player along one axis with box collision against blocked cells. Only cells the box is
 * entering are tested, so a cell the player already overlaps (its own bomb, a wall-pass exit) never traps it.
 * When the move is stopped by a corner, slides on the other axis towards a lane (within `assist` tiles of the
 * player's centre) whose cell ahead is open: corner sliding. `prefer` (-1, 0, 1) restricts that slide to one side
 * (the other input axis while moving diagonally). Returns the distance travelled, slide included.
 */
export function moveAxis(
  m: Mover, axis: 'x' | 'y', amt: number, assist: number, blocked: (x: number, y: number) => boolean, prefer = 0,
): number {
  if (Math.abs(amt) < EPS) return 0;
  const moved = rawAxis(m, axis, amt, blocked);
  const left = Math.abs(amt) - moved;
  if (left < EPS || assist <= 0) return moved;
  // Blocked: find the lane to slide into.
  const s = Math.sign(amt);
  const along = axis === 'x' ? m.x : m.y;
  const perp = axis === 'x' ? m.y : m.x;
  // The cell row/column the box is pressed against.
  const nextCell = s > 0 ? Math.round(along + PLAYER_R - EDGE) + 1 : Math.round(along - PLAYER_R + EDGE) - 1;
  const base = Math.round(perp);
  let best: number | null = null;
  for (const lane of [base, base - 1, base + 1]) {
    const dist = lane - perp;
    if (Math.abs(dist) > assist) continue;
    if (prefer !== 0 && Math.abs(dist) > EPS && Math.sign(dist) !== prefer) continue;
    if (axis === 'x' ? blocked(nextCell, lane) : blocked(lane, nextCell)) continue;
    if (best === null || Math.abs(dist) < Math.abs(best - perp)) best = lane;
  }
  if (best === null || Math.abs(best - perp) < EPS) return moved;
  const slide = Math.min(left, Math.abs(best - perp)) * Math.sign(best - perp);
  return moved + rawAxis(m, axis === 'x' ? 'y' : 'x', slide, blocked);
}

function rawAxis(m: Mover, axis: 'x' | 'y', amt: number, blocked: (x: number, y: number) => boolean): number {
  const s = Math.sign(amt);
  const along = axis === 'x' ? m.x : m.y;
  const perp = axis === 'x' ? m.y : m.x;
  let pos = along + amt;
  // Cells the box spans now and after the move (edges touching a cell do not count as overlap).
  const a0 = Math.round(along - PLAYER_R + EDGE);
  const a1 = Math.round(along + PLAYER_R - EDGE);
  const b0 = Math.round(pos - PLAYER_R + EDGE);
  const b1 = Math.round(pos + PLAYER_R - EDGE);
  const q0 = Math.round(perp - PLAYER_R + EDGE);
  const q1 = Math.round(perp + PLAYER_R - EDGE);
  // Still overlapping a blocking cell on the leading side (e.g. your bomb after you left it): no going deeper.
  const lead = s > 0 ? a1 : a0;
  const centre = Math.round(along);
  if (lead !== centre) {
    for (let q = q0; q <= q1; q++) {
      if (axis === 'x' ? blocked(lead, q) : blocked(q, lead)) {
        pos = along;
        if (axis === 'x') m.x = pos;
        else m.y = pos;
        return 0;
      }
    }
  }
  const first = s > 0 ? a1 + 1 : a0 - 1;
  const last = s > 0 ? b1 : b0;
  for (let c = first; s > 0 ? c <= last : c >= last; c += s) {
    let hit = false;
    for (let q = q0; q <= q1 && !hit; q++) hit = axis === 'x' ? blocked(c, q) : blocked(q, c);
    if (hit) {
      // Stop flush against the cell.
      const stop = s > 0 ? c - 0.5 - PLAYER_R : c + 0.5 + PLAYER_R;
      pos = s > 0 ? Math.max(along, Math.min(pos, stop)) : Math.min(along, Math.max(pos, stop));
      break;
    }
  }
  if (axis === 'x') m.x = pos;
  else m.y = pos;
  return Math.abs(pos - along);
}
