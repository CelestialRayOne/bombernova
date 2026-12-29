// The first ten bosses, each its own fight (owner, 2026-12-18: "boss design", levels 10 to 100). Every brain runs its
// boss's whole turn: where it goes, when it strikes, what it does when hurt. Bosses past level 100 keep the shared
// attack toolkit (boss.ts). Each boss's memory is plain numbers (b.mem), its claw and cage plain data, so a snapshot
// copies a fight whole (rollback).
//
// Owner's rules for all of them: much faster than before (the earlier ones less so); a charge only from in line with
// you, after a short pause with its warning, never sliding into line first.
import { bombReach, breakBrick } from './bombs';
import {
  bodyCells, bounds, chargeEnd, circleCells, type Cell, dist, firstLane, half, halt, lanes, laneCells, lineUp, mem, SCREEN_TILES,
  shoot, solidFor, steer, summon, telegraph,
} from './bossKit';
import { damagePlayer, killPlayer, knockPlayer, nearestPlayer } from './combat';
import { landGrowth } from './grow';
import { ASTEROID_KB_SCALE, asteroidKnockDist, asteroidKnockRadius } from './hazards';
import { bombAt, isSoft, isWall, nearestCell } from './physics';
import { SPECIAL_NUMBERS } from './progress';
import { DX, DY, type BossKind, type Dir, Tile } from './types';
import type { BossFx, BossPart, BossState, Growth, Player, Telegraph, World } from './world';

/** What hurt a boss: a blast (any flame, an echo's too) or lingering fire (owner: the Flicker ignores the latter). */
export type HurtSource = 'blast' | 'linger';

export interface Brain {
  /** Walking speed, tiles/s (owner, 2026-12-18: much faster than the old 0.8 to 1.4; the earlier bosses less). */
  speed: number;
  /** Its whole turn: `p` is the cadet nearest to it. */
  update(w: World, b: BossState, p: Player, dt: number): void;
  /** The damage a hit really does (0: none), and what it does about being hit. */
  hurt?(w: World, b: BossState, dmg: number, source: HurtSource): number;
  /** Touching it hurts, unless this says no right now (it is carrying you, say). */
  touch?(b: BossState, w: World): boolean;
  /** Tidying up when it dies (the cage goes dark). */
  die?(w: World, b: BossState): void;
  /** One of its parts has just been destroyed (a pillar, a weak spot). */
  partBroken?(w: World, b: BossState, pt: BossPart): void;
  /**
   * It waits where it is until a cadet comes within ENGAGE of it or hurts it (owner, 2026-12-19: the Leviathan,
   * Locomotor, Sludge Titan and Hydra Array began while you were still clearing bricks far off).
   */
  engage?: boolean;
}

/** How near (tiles past its body's edge, across the level) a cadet must come to wake a boss that waits: 30% nearer
 * than the edge of the screen, where it used to start (owner, 2026-12-19). */
export const ENGAGE = 0.7 * (SCREEN_TILES / 2);

export const fx = (w: World, what: BossFx, x: number, y: number) => w.events.push({ e: 'bossFx', what, x, y });
/** The boss's own clocks: ready once world time reaches it. */
export const ready = (w: World, b: BossState, k: string) => w.time >= (mem(b)[k] ?? 0);
export const arm = (w: World, b: BossState, k: string, cd: number) => {
  mem(b)[k] = w.time + cd;
};
export const rage = (b: BossState, calm: number, angry: number) => (b.enraged ? angry : calm);

/** Its walking speed now: faster enraged (owner: 15%), slowed in Slime Skates' trail (half as much as a robot). */
export function pace(b: BossState, brain: Brain): number {
  const slime = b.slowed ? 1 - SPECIAL_NUMBERS.slimeSlow(b.slowLv ?? 0) * 0.5 : 1;
  return brain.speed * (b.enraged ? 1.15 : 1) * slime;
}

/** A goal `d` tiles from the cadet, on the side the boss is on (it circles a little over time). */
export function keepAway(w: World, b: BossState, p: Player, d: number): { x: number; y: number } {
  const m = mem(b);
  if (m.orbit === undefined || w.rng.chance(0.004)) m.orbit = w.rng.range(-0.9, 0.9);
  const a = Math.atan2(b.y - p.y, b.x - p.x) + m.orbit * 0.02;
  const bd = bounds(w, b);
  return { x: Math.max(bd.x0, Math.min(bd.x1, p.x + Math.cos(a) * d)), y: Math.max(bd.y0, Math.min(bd.y1, p.y + Math.sin(a) * d * 0.8)) };
}

/**
 * Where to go to get in line with the cadet (its two rows or columns over theirs) at least `keep` tiles away: across
 * to their row or column, whichever is nearer, backing off along it if too close.
 */
export function lineGoal(w: World, b: BossState, p: Player, keep: number): { x: number; y: number } {
  const dx = p.x - b.x;
  const dy = p.y - b.y;
  const band = (v: number, own: number) => {
    const c = Math.round(v);
    return Math.abs(c + 0.5 - own) <= Math.abs(c - 0.5 - own) ? c + 0.5 : c - 0.5;
  };
  const bd = bounds(w, b);
  if (Math.abs(dx) >= Math.abs(dy)) {
    const x = Math.abs(dx) < keep ? p.x - Math.sign(dx || 1) * keep : b.x;
    return { x: Math.max(bd.x0, Math.min(bd.x1, x)), y: Math.max(bd.y0, Math.min(bd.y1, band(p.y, b.y))) };
  }
  const y = Math.abs(dy) < keep ? p.y - Math.sign(dy || 1) * keep : b.y;
  return { x: Math.max(bd.x0, Math.min(bd.x1, band(p.x, b.x))), y: Math.max(bd.y0, Math.min(bd.y1, y)) };
}

/** A cell near the cadet for something to fall on: theirs first, then floor within `r` (no bricks, bombs or steel). */
export function aroundCadet(w: World, p: Player, n: number, r: number, own = true): Cell[] {
  const px = Math.round(p.x);
  const py = Math.round(p.y);
  const out: Cell[] = own ? [{ x: px, y: py }] : [];
  const free = (x: number, y: number) => x > 0 && y > 0 && x < w.W - 1 && y < w.H - 1 && !isWall(w, x, y) && !isSoft(w, x, y) && !bombAt(w, x, y);
  for (let t = 0; t < 60 && out.length < n; t++) {
    const x = px + w.rng.int(-r, r);
    const y = py + w.rng.int(-r, r);
    if (!free(x, y) || out.some((c) => c.x === x && c.y === y)) continue;
    out.push({ x, y });
  }
  return out;
}

// ---- Charging ------------------------------------------------------------------------------------------------

interface Charge {
  aim: number;
  speed: number;
  /** Stops at the first wall in either lane (Leviathan); otherwise it runs the outlined lane, over walls. */
  walls: boolean;
  far: number;
}

/**
 * Lines up a charge along `d`: it stands still for `aim` seconds with its lane outlined, settling onto its two lanes
 * (a fraction of a tile, never sliding into line), then goes.
 */
export function aimCharge(w: World, b: BossState, d: Dir, c: Charge): void {
  const m = mem(b);
  const horiz = d === 1 || d === 3;
  // Its lanes' middle: on a cell line for a 2x2 body, a cell's middle for the 3x3 Leviathan.
  const n = b.size ?? 2;
  m.perp = firstLane(horiz ? b.y : b.x, n) + n / 2 - 0.5;
  m.walls = c.walls ? 1 : 0;
  m.far = c.far;
  b.action = 'dashAim';
  b.timer = c.aim;
  b.dashDir = d;
  b.dashSpeed = c.speed;
  b.dashHit = false;
  halt(b);
  const save = { x: b.x, y: b.y };
  if (horiz) b.y = m.perp;
  else b.x = m.perp;
  const end = chargeEnd(w, b, d, c.walls, c.far).to;
  telegraph(w, laneCells(w, b, d, end), c.aim, 0, 'dash');
  b.x = save.x;
  b.y = save.y;
  fx(w, 'chargeAim', b.x, b.y);
}

/** The pause before a charge. Returns true once it starts. */
export function aiming(w: World, b: BossState, dt: number): boolean {
  const m = mem(b);
  const d = b.dashDir ?? 3;
  halt(b);
  const k = Math.min(1, dt * 8);
  if (d === 1 || d === 3) b.y += (m.perp! - b.y) * k;
  else b.x += (m.perp! - b.x) * k;
  b.timer -= dt;
  if (b.timer > 0) return false;
  if (d === 1 || d === 3) b.y = m.perp!;
  else b.x = m.perp!;
  m.to = chargeEnd(w, b, d, m.walls === 1, m.far ?? 17).to;
  for (const q of w.players) delete m[`hit${q.id}`];
  b.action = 'dash';
  b.timer = 12;
  fx(w, 'charge', b.x, b.y);
  return true;
}

/** Cadets the charging body runs into (each once a charge). */
export function runInto(w: World, b: BossState): Player[] {
  const m = mem(b);
  const out: Player[] = [];
  for (const q of w.players) {
    const r = half(b) + 0.3;
    if (q.dead || q.won || m[`hit${q.id}`] || Math.abs(q.x - b.x) >= r || Math.abs(q.y - b.y) >= r) continue;
    m[`hit${q.id}`] = 1;
    out.push(q);
  }
  return out;
}

/** One step of a charge that runs its outlined lane. Returns true when it ends. */
export function charging(w: World, b: BossState, dt: number): boolean {
  const m = mem(b);
  const d = b.dashDir ?? 3;
  const to = m.to ?? (d === 1 || d === 3 ? b.x : b.y);
  const step = b.dashSpeed * dt;
  if (d === 1 || d === 3) b.x = d === 1 ? Math.min(to, b.x + step) : Math.max(to, b.x - step);
  else b.y = d === 2 ? Math.min(to, b.y + step) : Math.max(to, b.y - step);
  b.timer -= dt;
  const at = d === 1 || d === 3 ? b.x : b.y;
  return Math.abs(at - to) < 1e-6 || b.timer <= 0;
}

export function endCharge(w: World, b: BossState, rest: number): void {
  b.action = 'cast';
  b.timer = rest;
  halt(b);
  b.gx = b.x;
  b.gy = b.y;
  fx(w, 'smash', b.x, b.y);
  w.events.push({ e: 'bump', x: b.x, y: b.y });
}

/** The cast pose and its countdown (moving a little meanwhile, `slow` of its speed). */
export function casting(w: World, b: BossState, dt: number): boolean {
  if (b.action !== 'cast') return false;
  b.timer -= dt;
  if (b.timer <= 0) b.action = 'idle';
  return true;
}

// ---- 1. Gearhead ---------------------------------------------------------------------------------------------

/** Gearhead's claw: reach (tiles past its body), speed out (back is 1.5x), and the hook's pause, calm and enraged. */
export const GEAR_HOOK = { reach: 9, speed: 15, cd: 6, cdRage: 3.5, aim: 0.75, wide: 1.4 } as const;
/** The stomp after a catch: its circle (tiles from the middle), the warning, damage (of its power). */
export const GEAR_STOMP = { r: 2.6, warn: 0.85, dmg: 1.5 } as const;

const gearhead: Brain = {
  speed: 1.7,
  update(w, b, p, dt) {
    const m = mem(b);
    switch (b.action) {
      case 'hookAim':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) {
          b.action = 'hook';
          b.hook = { dir: b.dashDir ?? 3, len: 0, max: GEAR_HOOK.reach, hit: false, back: false, pid: p.id };
          fx(w, 'hookThrow', b.x, b.y);
        }
        return;
      case 'hook':
        halt(b);
        claw(w, b, dt);
        return;
      case 'stomp':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) b.action = 'idle';
        return;
      default:
        break;
    }
    casting(w, b, dt);
    if (b.action === 'idle') {
      if (ready(w, b, 'hook') && !p.dead) {
        const d = lineUp(b, p, GEAR_HOOK.reach + 1);
        if (d !== null && dist(b, p) >= 2.2) {
          b.action = 'hookAim';
          b.dashDir = d;
          b.timer = GEAR_HOOK.aim;
          arm(w, b, 'hook', rage(b, GEAR_HOOK.cd, GEAR_HOOK.cdRage));
          fx(w, 'hookAim', b.x, b.y);
          // Its whole path outlined while it aims (owner, 2026-12-18), walls and all.
          const along = d === 1 || d === 3 ? b.x : b.y;
          const sgn = d === 1 || d === 2 ? 1 : -1;
          telegraph(w, laneCells(w, b, d, along + sgn * (1 + GEAR_HOOK.reach)).filter((c) => Math.abs((d === 1 || d === 3 ? c.x : c.y) - along) > 1),
            GEAR_HOOK.aim, 0, 'hook');
          return;
        }
      }
      if (m.summoned === undefined) {
        // Its first walkers a while into the fight.
        m.summoned = 0;
        arm(w, b, 'summon', 8);
      } else if (ready(w, b, 'summon')) {
        arm(w, b, 'summon', rage(b, 13, 10));
        summon(w, b, 'walker', rage(b, 2, 3));
        b.action = 'cast';
        b.timer = 0.7;
      }
    }
    // Claw ready: it walks into line with you, a few tiles off; otherwise it walks at you, up to arm's length.
    const sp = pace(b, gearhead) * (b.action === 'cast' ? 0.4 : 1);
    if (ready(w, b, 'hook')) {
      const g = lineGoal(w, b, p, 3.5);
      steer(w, b, g.x, g.y, sp, dt);
    } else steer(w, b, p.x, p.y, sp, dt, 1.35);
  },
};

/** The claw out along its lane; catching a cadet reels them in, then the stomp. */
function claw(w: World, b: BossState, dt: number): void {
  const h = b.hook!;
  const d = h.dir;
  const horiz = d === 1 || d === 3;
  const q = w.players[h.pid] ?? nearestPlayer(w, b.x, b.y);
  // Distance of the cadet from the claw's root (the body's edge) along the lane, and off its middle line.
  const alongQ = (q.x - b.x) * DX[d]! + (q.y - b.y) * DY[d]! - 1;
  const off = horiz ? Math.abs(q.y - b.y) : Math.abs(q.x - b.x);
  const done = () => {
    b.hook = undefined;
    b.action = 'idle';
  };
  if (h.hit) {
    h.len = Math.max(0, alongQ);
    if (q.dead || q.kbLeft <= 0 || alongQ <= 0.6) {
      b.hook = undefined;
      // Reeled in through the walls: set down on the nearest open cell if it ended inside one.
      q.pulled = false;
      q.kbLeft = 0;
      const cx = Math.round(q.x);
      const cy = Math.round(q.y);
      if (solidFor(w, cx, cy)) {
        const to = nearestCell(w, cx, cy, (x, y) => !solidFor(w, x, y));
        if (to) {
          q.x = to[0];
          q.y = to[1];
        }
      }
      stomp(w, b);
    }
    return;
  }
  if (h.back) {
    h.len -= GEAR_HOOK.speed * 1.5 * dt;
    if (h.len <= 0) done();
    return;
  }
  h.len = Math.min(h.max, h.len + GEAR_HOOK.speed * dt);
  // A wide claw (owner, 2026-12-18: it should catch now and then).
  if (!q.dead && !q.won && off < GEAR_HOOK.wide && alongQ > -0.3 && alongQ <= h.len + 0.6) {
    h.hit = true;
    h.pid = q.id;
    h.len = Math.max(0, alongQ);
    q.kbDir = ((d + 2) % 4) as Dir;
    q.kbLeft = Math.max(0, alongQ - 0.45);
    q.pulled = true;
    q.mvx = 0;
    q.mvy = 0;
    q.vel = 0;
    fx(w, 'hooked', q.x, q.y);
    return;
  }
  // Through every wall to its full reach (owner, 2026-12-18).
  if (h.len >= h.max) h.back = true;
}

function stomp(w: World, b: BossState): void {
  const warn = GEAR_STOMP.warn * rage(b, 1, 0.85);
  telegraph(w, circleCells(w, b, GEAR_STOMP.r), warn, Math.round(b.power * GEAR_STOMP.dmg), 'stomp', { knockback: true, kbRadius: GEAR_STOMP.r + 0.4, kbDist: 2.6 });
  b.action = 'stomp';
  b.timer = warn + 0.45;
  mem(b).stompAt = w.time + warn;
  fx(w, 'stompWarn', b.x, b.y);
}

// ---- 2. Hauler -----------------------------------------------------------------------------------------------

/** Hauler's walls: how often, how many (calm, enraged), the warning; its charge. */
export const HAULER = { every: 3, n: 2, nRage: 3, warn: 1.1, dashCd: 6, dashCdRage: 4, speed: 10, aim: 0.8 } as const;

const hauler: Brain = {
  speed: 2.1,
  update(w, b, p, dt) {
    if (b.action === 'dashAim') {
      aiming(w, b, dt);
      return;
    }
    if (b.action === 'dash') {
      for (const q of runInto(w, b)) {
        damagePlayer(w, Math.round(b.power * 1.6), b.name, 'kinetic', q);
        knockPlayer(w, b.x, b.y, 3, 2.4, q);
      }
      if (charging(w, b, dt)) endCharge(w, b, 0.6);
      return;
    }
    casting(w, b, dt);
    if (b.action === 'idle' || b.action === 'cast') {
      // Walls every 3 s: one on you, the rest within 2 of you (owner).
      if (ready(w, b, 'walls')) {
        arm(w, b, 'walls', HAULER.every);
        const cells = aroundCadet(w, p, rage(b, HAULER.n, HAULER.nRage), 2);
        for (const c of cells) telegraph(w, [c], HAULER.warn, Math.round(b.power * 1.1), 'crate');
        fx(w, 'walls', p.x, p.y);
        if (b.action === 'idle') {
          b.action = 'cast';
          b.timer = 0.5;
        }
      }
      if (b.action === 'idle' && ready(w, b, 'dash')) {
        const d = lineUp(b, p, 14);
        if (d !== null) {
          arm(w, b, 'dash', rage(b, HAULER.dashCd, HAULER.dashCdRage));
          aimCharge(w, b, d, { aim: HAULER.aim, speed: HAULER.speed * rage(b, 1, 1.15), walls: false, far: 17 });
          return;
        }
      }
      if (b.action === 'idle' && ready(w, b, 'summon')) {
        if (mem(b).summoned) summon(w, b, 'walker', 2);
        mem(b).summoned = 1;
        arm(w, b, 'summon', 14);
      }
    }
    // Aggressive (owner): always coming straight at you.
    steer(w, b, p.x, p.y, pace(b, hauler), dt, 1.1);
  },
};

// ---- 3. Warp Weaver ------------------------------------------------------------------------------------------

/**
 * The Warp Weaver's warp (owner, 2026-12-18): first 8 s after the fight starts, then every 8 s (5 enraged), when
 * you're within 70% of the screen; a 2 s warning on the four cells it lands on; twice its shots' damage to whoever is
 * still there; then a nova of 20 bolts through every wall, out 70% of the screen and back onto its ring.
 */
export const WARP = { first: 8, cd: 8, cdRage: 5, warn: 2, reach: 0.7 * SCREEN_TILES, bolts: 20, out: 0.7 * SCREEN_TILES, v: 6, vRage: 8.5 } as const;

/** The Warp Weaver's hunters (owner, 2026-12-18: castable at all times, sooner enraged). */
export const WEAVER_SUMMON = { cd: 12, cdRage: 8 } as const;
/** Its ring of orbs (owner, 2026-12-18: sooner; its marked-cell strikes are gone). */
export const WEAVER_RING = { cd: 3, cdRage: 2 } as const;

const weaver: Brain = {
  speed: 2.0,
  update(w, b, p, dt) {
    const m = mem(b);
    m.warpAt ??= w.time + WARP.first;
    switch (b.action) {
      case 'warpAim':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) {
          // Gone and there at once; the bolts unfold from its ring.
          b.x = m.tx!;
          b.y = m.ty!;
          b.gx = b.x;
          b.gy = b.y;
          b.action = 'warpIn';
          b.timer = 0.45;
          const v = rage(b, WARP.v, WARP.vRage);
          const off = w.rng.range(0, Math.PI * 2);
          for (let k = 0; k < WARP.bolts; k++) {
            const a = off + (k / WARP.bolts) * Math.PI * 2;
            shoot(w, b, a, 0, 'warp', false, { through: true, life: 60, ring: { cx: b.x, cy: b.y, a, r: 0.9, max: WARP.out, v, back: false } });
          }
          m.out = WARP.bolts;
          fx(w, 'warp', b.x, b.y);
          fx(w, 'nova', b.x, b.y);
        }
        return;
      case 'warpIn':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) b.action = 'idle';
        return;
      case 'charge':
        b.timer -= dt;
        if (b.timer <= 0) {
          // Its old ring of orbs (kept: owner, the nova is "similar to the attack he does now").
          // Owner, 2026-12-18: the same ring calm or enraged (enraged it only comes sooner).
          const n = 13;
          const off = w.rng.range(0, Math.PI);
          for (let k = 0; k < n; k++) shoot(w, b, off + (k / n) * Math.PI * 2, 4.2, 'orb');
          w.events.push({ e: 'bossShot' });
          b.action = 'cast';
          b.timer = 0.6;
        }
        break;
      default:
        casting(w, b, dt);
    }
    if (b.action === 'idle') {
      const out = w.projectiles.some((pr) => pr.ring);
      if (w.time >= m.warpAt && !out && dist(b, p) <= WARP.reach && !p.dead) {
        m.warpAt = w.time + rage(b, WARP.cd, WARP.cdRage);
        // The four cells it lands on: the cadet's cell and the three beside it on the side they lean to.
        const bd = bounds(w, b);
        const cx = Math.round(p.x) + (p.x >= Math.round(p.x) ? 0.5 : -0.5);
        const cy = Math.round(p.y) + (p.y >= Math.round(p.y) ? 0.5 : -0.5);
        m.tx = Math.max(Math.max(1.5, bd.x0), Math.min(bd.x1, cx));
        m.ty = Math.max(1.5, Math.min(w.H - 2.5, cy));
        const at = { ...b, x: m.tx, y: m.ty } as BossState;
        telegraph(w, bodyCells(at), WARP.warn, Math.round(b.power * 0.8 * 2), 'warp');
        b.action = 'warpAim';
        b.timer = WARP.warn;
        fx(w, 'warpWarn', m.tx, m.ty);
        return;
      }
      if (ready(w, b, 'think')) {
        arm(w, b, 'think', rage(b, 1.4, 1.05));
        if (ready(w, b, 'ring')) {
          // Its ring of orbs, sooner than at first (owner, 2026-12-18).
          arm(w, b, 'ring', rage(b, WEAVER_RING.cd, WEAVER_RING.cdRage));
          b.action = 'charge';
          b.timer = 0.65;
          w.events.push({ e: 'bossCharge' });
        } else if (ready(w, b, 'summon')) {
          // Its hunters, once only enraged, come at all times (owner, 2026-12-18: enraged it only casts faster).
          arm(w, b, 'summon', rage(b, WEAVER_SUMMON.cd, WEAVER_SUMMON.cdRage));
          summon(w, b, 'hunter', 2);
          b.action = 'cast';
          b.timer = 0.8;
        }
      }
    }
    const g = keepAway(w, b, p, 4.5);
    steer(w, b, g.x, g.y, pace(b, weaver) * (b.action === 'charge' ? 0.35 : 1), dt);
  },
  hurt(w, b, dmg) {
    // Mid-warp it is nowhere to be hit.
    return b.action === 'warpIn' && b.timer > 0.3 ? 0 : dmg;
  },
};

// ---- 4. Flicker ----------------------------------------------------------------------------------------------

/**
 * The Flicker (owner, 2026-12-18): one bolt at you every 1.5 s (1 s enraged) while you're within half the screen;
 * the bolts fly through walls within 2 cells of it, are stopped by the rest and stick there; every 15 s it calls them
 * back, healed 0.5% of its HP for every bolt that comes home. Hurt, it flickers out of existence for 2 s (not for
 * lingering fire), so one hit at a time.
 */
export const FLICKER = { every: 1.5, everyRage: 1, reach: 0.5 * SCREEN_TILES, v: 6.5, call: 15, heal: 0.005, out: 2, back: 9, near: 2 } as const;
/**
 * The Flicker's nova (owner, 2026-12-19): every 10 s it stops and channels for 2 s, then bursts into a ring of 16 of
 * its bolts (they stick and come home to heal it like the rest), harmless and through everything for their first 2
 * cells past its body. A nova and a call due together queue: the nova first, then a second before the next.
 */
export const FLICKER_NOVA = { every: 10, channel: 2, n: 16, quiet: 2, gap: 1 } as const;

const flicker: Brain = {
  speed: 2.2,
  update(w, b, p, dt) {
    const m = mem(b);
    m.callAt ??= w.time + FLICKER.call;
    m.novaAt ??= w.time + FLICKER_NOVA.every;
    // Flickered out it can't be hurt, but it goes on with what it was doing (owner, 2026-12-18: no cheesing it).
    if (m.outUntil && w.time >= m.outUntil) {
      m.outUntil = 0;
      b.visible = true;
      b.invulnerable = false;
      fx(w, 'flicker', b.x, b.y);
    }
    if (b.action === 'recall') {
      halt(b);
      b.timer -= dt;
      if (b.timer <= 0) {
        b.action = 'idle';
        m.gap = w.time + FLICKER_NOVA.gap;
      }
      return;
    } else if (b.action === 'channel') {
      halt(b);
      b.timer -= dt;
      if (b.timer <= 0) {
        const off = w.rng.range(0, Math.PI * 2);
        for (let k = 0; k < FLICKER_NOVA.n; k++) {
          shoot(w, b, off + (k / FLICKER_NOVA.n) * Math.PI * 2, FLICKER.v, 'hex', false, { life: 12, radius: 0.24, quiet: { x: b.x, y: b.y, r: half(b) + FLICKER_NOVA.quiet } });
        }
        fx(w, 'flickerNova', b.x, b.y);
        b.action = 'idle';
        m.gap = w.time + FLICKER_NOVA.gap;
      }
      return;
    } else if (b.action === 'throw') {
      b.timer -= dt;
      if (b.timer <= 0) {
        shoot(w, b, Math.atan2(p.y - b.y, p.x - b.x), FLICKER.v, 'hex', false, { life: 12, radius: 0.24 });
        fx(w, 'bolt', b.x, b.y);
        b.action = 'idle';
      }
    }
    if (b.action === 'idle' && w.time >= (m.gap ?? 0)) {
      // The nova first when both are due.
      if (w.time >= m.novaAt) {
        m.novaAt = w.time + FLICKER_NOVA.every;
        b.action = 'channel';
        b.timer = FLICKER_NOVA.channel;
        fx(w, 'channel', b.x, b.y);
        return;
      }
    }
    if (b.action === 'idle') {
      // Calling its bolts home: they come back through the walls; each one heals it.
      if (w.time >= m.callAt && w.time >= (m.gap ?? 0)) {
        m.callAt = w.time + FLICKER.call;
        const stuck = w.projectiles.filter((pr) => pr.stuck);
        if (stuck.length) {
          for (const pr of stuck) {
            pr.stuck = false;
            pr.back = true;
            pr.through = true;
            pr.life = 12;
          }
          b.action = 'recall';
          b.timer = 1.2;
          fx(w, 'recall', b.x, b.y);
          return;
        }
      }
      if (ready(w, b, 'bolt') && dist(b, p) <= FLICKER.reach && !p.dead) {
        arm(w, b, 'bolt', rage(b, FLICKER.every, FLICKER.everyRage));
        b.action = 'throw';
        b.timer = 0.3;
      }
    }
    const g = keepAway(w, b, p, 5);
    steer(w, b, g.x, g.y, pace(b, flicker) * (m.outUntil ? 0.6 : 1), dt);
  },
  hurt(w, b, dmg, source) {
    if (!b.visible) return 0;
    if (source === 'blast') {
      b.visible = false;
      b.invulnerable = true;
      mem(b).outUntil = w.time + FLICKER.out;
      fx(w, 'flicker', b.x, b.y);
    }
    return dmg;
  },
};

/** A bolt called home reached the Flicker: 0.5% of its HP back for each (owner, 2026-12-18). */
export function flickerCatch(w: World, b: BossState): void {
  b.hp = Math.min(b.maxHp, b.hp + Math.round(b.maxHp * FLICKER.heal));
  fx(w, 'heal', b.x, b.y);
}

// ---- 5. Prism ------------------------------------------------------------------------------------------------

/**
 * Prism: a line of laser through you every 3 s (both lines enraged); the cage once you come within 3 of it, for 15 s
 * once lit, then 5 s before it can build another (owner, 2026-12-18).
 */
export const PRISM = { every: 3, warn: 1.1, cross: 7, near: 3, build: 1.6, life: 15, rest: 5 } as const;

const prism: Brain = {
  speed: 1.8,
  update(w, b, p, dt) {
    const m = mem(b);
    landCage(w, b);
    if (b.cage && m.lit && w.time >= b.cage.at + PRISM.life) {
      // Its time is up: the cage goes, pillars and all; a new one only after a rest.
      dropCage(w, b, false);
      b.cage = undefined;
      m.lit = 0;
      m.cageAt = w.time + PRISM.rest;
    }
    casting(w, b, dt);
    if (!b.cage && !p.dead && w.time >= (m.cageAt ?? 0) && nearBody(b, p, PRISM.near)) buildCage(w, b, p);
    if (b.action === 'idle') {
      if (ready(w, b, 'beam')) {
        arm(w, b, 'beam', PRISM.every);
        const px = Math.round(p.x);
        const py = Math.round(p.y);
        const row: Cell[] = [];
        const col: Cell[] = [];
        for (let x = 1; x < w.W - 1; x++) if (Math.abs(x - px) <= 16) row.push({ x, y: py });
        for (let y = 1; y < w.H - 1; y++) col.push({ x: px, y });
        const first = w.rng.chance(0.5) ? row : col;
        const warn = PRISM.warn * rage(b, 1, 0.85);
        telegraph(w, first, warn, Math.round(b.power * 1.3), 'beam', { hold: 0.35 });
        if (b.enraged) telegraph(w, first === row ? col : row, warn + 0.35, Math.round(b.power * 1.3), 'beam', { hold: 0.35 });
        fx(w, 'laser', p.x, p.y);
        b.action = 'cast';
        b.timer = 0.9;
      } else if (ready(w, b, 'cross')) {
        arm(w, b, 'cross', rage(b, PRISM.cross, 5.5));
        const cx = Math.round(b.x - 0.5);
        const cy = Math.round(b.y - 0.5);
        const cells: Cell[] = [];
        for (let x = Math.max(1, cx - 16); x <= Math.min(w.W - 2, cx + 17); x++) cells.push({ x, y: cy }, { x, y: cy + 1 });
        for (let y = 1; y < w.H - 1; y++) cells.push({ x: cx, y }, { x: cx + 1, y });
        telegraph(w, cells, 1.3 * rage(b, 1, 0.85), Math.round(b.power * 1.5), 'beam', { hold: 0.45 });
        b.action = 'cast';
        b.timer = 1.5;
      } else if (b.enraged && ready(w, b, 'summon')) {
        arm(w, b, 'summon', 12);
        summon(w, b, 'laser', 2);
        b.action = 'cast';
        b.timer = 0.8;
      }
    }
    // It patrols: along the top or bottom of its space, the cage's once it has built it.
    const c = b.cage;
    const x0 = c ? c.x0 + 1.5 : bounds(w, b).x0;
    const x1 = c ? c.x1 - 1.5 : bounds(w, b).x1;
    const y0 = c ? c.y0 + 1.5 : 2.5;
    const y1 = c ? c.y1 - 1.5 : w.H - 3.5;
    if (m.px === undefined || Math.hypot(m.px - b.x, m.py! - b.y) < 0.4 || w.rng.chance(dt * 0.25)) {
      m.px = w.rng.range(x0, x1);
      m.py = w.rng.chance(0.5) ? y0 : y1;
    }
    steer(w, b, m.px, m.py!, pace(b, prism) * (b.action === 'cast' ? 0.45 : 1), dt);
    if (c) {
      b.x = Math.max(c.x0 + 1.5, Math.min(c.x1 - 1.5, b.x));
      b.y = Math.max(c.y0 + 1.5, Math.min(c.y1 - 1.5, b.y));
    }
  },
  die(w, b) {
    // The cage goes dark with it (its pillars stay): the way out is open.
    dropCage(w, b, true);
  },
};

/** Puts out the cage's lasers; its pillars stay (steel) or go with them. */
function dropCage(w: World, b: BossState, pillars: boolean): void {
    const c = b.cage;
    if (!c) return;
    const edge = (x: number, y: number) => (x === c.x0 || x === c.x1) && y >= c.y0 && y <= c.y1 || (y === c.y0 || y === c.y1) && x >= c.x0 && x <= c.x1;
    const ours = (bm: { x0: number; y0: number; x1: number; y1: number }) => edge(bm.x0, bm.y0) && edge(bm.x1, bm.y1) &&
      (bm.x0 === bm.x1 ? bm.x0 === c.x0 || bm.x0 === c.x1 : bm.y0 === c.y0 || bm.y0 === c.y1);
    w.hazards.beams = w.hazards.beams.filter((bm) => !ours(bm));
    const cells = w.hazards.beamCells;
    if (cells) {
      cells.fill(0);
      for (const bm of w.hazards.beams) {
        if (bm.y0 === bm.y1) for (let x = Math.min(bm.x0, bm.x1) + 1; x < Math.max(bm.x0, bm.x1); x++) cells[bm.y0 * w.W + x] = 1;
        else for (let y = Math.min(bm.y0, bm.y1) + 1; y < Math.max(bm.y0, bm.y1); y++) cells[y * w.W + bm.x0] = 1;
      }
    }
    // Its four lasers' growth goes too (so the view takes their beams away and puts the pillars' steel back).
    const from = mem(b).cageFrom;
    w.hazards.growth = (w.hazards.growth ?? []).filter((g) => !(g.kind === 'beam' && g.from === from));
    for (const [x, y] of [[c.x0, c.y0], [c.x1, c.y0], [c.x0, c.y1], [c.x1, c.y1]] as const) w.tiles[y * w.W + x] = pillars ? Tile.Hard : Tile.Floor;
    // A new array, so the view redraws the beams.
    w.hazards.beams = [...w.hazards.beams];
    w.hazards.growth = [...w.hazards.growth];
    if (!pillars) fx(w, 'cageEnd', (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2);
}

/** Within `n` cells of the boss's body (the square ring of cells around it). */
function nearBody(b: BossState, p: Player, n: number): boolean {
  return Math.abs(Math.round(p.x) - b.x) <= n + 0.5 && Math.abs(Math.round(p.y) - b.y) <= n + 0.5;
}

/**
 * Prism's cage (owner, 2026-12-18): four pillars at the corners of a square as tall as the level's floor (its top
 * and bottom rows), round the boss and you; lasers between them, so there's no leaving without being burnt. The
 * pillars rise at once and the lasers come on after a warning.
 */
function buildCage(w: World, b: BossState, p: Player): void {
  // A square a cell smaller every way than the floor (owner, 2026-12-19): a row of floor between its lasers and the
  // level's top and bottom walls.
  const y0 = 2;
  const y1 = w.H - 3;
  const side = y1 - y0;
  let x0 = Math.round((b.x + p.x) / 2) - Math.floor(side / 2);
  x0 = Math.max(1, Math.min(w.W - 2 - side, x0));
  const x1 = x0 + side;
  const corners: [number, number][] = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]];
  // Nobody may stand on a pillar: wait for the next step.
  if (corners.some(([x, y]) => w.players.some((q) => !q.dead && Math.round(q.x) === x && Math.round(q.y) === y))) return;
  b.cage = { x0, y0, x1, y1, at: w.time + PRISM.build };
  const idx = (x: number, y: number) => y * w.W + x;
  // Old beams crossing its edges (the laser level's own) give way to it.
  const onEdge = (x: number, y: number) => ((x === x0 || x === x1) && y >= y0 && y <= y1) || ((y === y0 || y === y1) && x >= x0 && x <= x1);
  // ...and so do the ones running through it.
  const meets = (bm: { x0: number; y0: number; x1: number; y1: number }) =>
    Math.max(bm.x0, bm.x1) >= x0 && Math.min(bm.x0, bm.x1) <= x1 && Math.max(bm.y0, bm.y1) >= y0 && Math.min(bm.y0, bm.y1) <= y1;
  const gone = w.hazards.beams.filter((bm) => onEdge(bm.x0, bm.y0) || onEdge(bm.x1, bm.y1) || meets(bm));
  if (gone.length) {
    w.hazards.beams = w.hazards.beams.filter((bm) => !gone.includes(bm));
    const cells = w.hazards.beamCells;
    for (const bm of gone) {
      // Their far emitters stay, dark (still solid).
      if (!cells) continue;
      if (bm.y0 === bm.y1) for (let x = Math.min(bm.x0, bm.x1) + 1; x < Math.max(bm.x0, bm.x1); x++) cells[idx(x, bm.y0)] = 0;
      else for (let y = Math.min(bm.y0, bm.y1) + 1; y < Math.max(bm.y0, bm.y1); y++) cells[idx(bm.x0, y)] = 0;
    }
  }
  // The edges are cleared of steel (bricks burn as the light comes on); the corners become its pillars.
  // Inside, every wall goes, bricks and steel (owner, 2026-12-18: so it's fair to dodge in there).
  for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) {
    const t = w.tiles[idx(x, y)];
    if (t === Tile.Soft) breakBrick(w, x, y);
    if (t === Tile.Hard || t === Tile.Emitter || t === Tile.Soft) w.tiles[idx(x, y)] = Tile.Floor;
  }
  for (let x = x0; x <= x1; x++) for (const y of [y0, y1]) if (w.tiles[idx(x, y)] === Tile.Hard || w.tiles[idx(x, y)] === Tile.Emitter) w.tiles[idx(x, y)] = Tile.Floor;
  for (let y = y0; y <= y1; y++) for (const x of [x0, x1]) if (w.tiles[idx(x, y)] === Tile.Hard || w.tiles[idx(x, y)] === Tile.Emitter) w.tiles[idx(x, y)] = Tile.Floor;
  for (const [x, y] of corners) {
    if (w.tiles[idx(x, y)] === Tile.Soft) breakBrick(w, x, y);
    w.tiles[idx(x, y)] = Tile.Hard;
    // A bomb on a pillar goes off; a robot is moved off it.
    for (const bm of w.bombs) if (Math.round(bm.x) === x && Math.round(bm.y) === y) bm.fuse = Math.min(bm.fuse, 0);
    for (const r of w.robots) {
      if (r.state === 'dying' || Math.round(r.x) !== x || Math.round(r.y) !== y) continue;
      const to = nearestCell(w, x, y, (cx, cy) => !isWall(w, cx, cy) && !isSoft(w, cx, cy));
      if (to) {
        r.x = r.tx = to[0];
        r.y = r.ty = to[1];
      }
    }
  }
  const row = (y: number) => Array.from({ length: side + 1 }, (_, k) => idx(x0 + k, y));
  const col = (x: number) => Array.from({ length: y1 - y0 + 1 }, (_, k) => idx(x, y0 + k));
  const at = w.time + PRISM.build;
  mem(b).cageFrom = w.time;
  const g: Growth[] = [row(y0), row(y1), col(x0), col(x1)].map((cells) => ({ kind: 'beam', cells, at, from: w.time, done: false }));
  w.hazards.growth = [...(w.hazards.growth ?? []), ...g];
  fx(w, 'cageWarn', (x0 + x1) / 2, (y0 + y1) / 2);
}

/** The cage's lasers light up once their warning is over (grow.ts lands them). */
function landCage(w: World, b: BossState): void {
  const c = b.cage;
  if (!c || mem(b).lit || w.time < c.at) return;
  mem(b).lit = 1;
  landGrowth(w);
  fx(w, 'cage', (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2);
}

// ---- 6. Leviathan --------------------------------------------------------------------------------------------

/**
 * Leviathan (owner, 2026-12-18): always charging, every 2 s (a little less enraged); it scoops you up and carries
 * you on its snout, and only hurts you if it smashes you into a wall: twice a charge's damage. It charges through
 * every wall (owner: 75% faster than at first); with a cadet caught it stops at the first wall in front of them.
 * Three times its old HP. A 3x3 body (owner, 2026-12-19), waiting until you come near or hurt it (Brain.engage);
 * walls only count where a charge ends: if one is there, in front of it or under it, it is stunned for 2 s, always,
 * and takes three times the damage meanwhile.
 */
export const LEVIATHAN = { cd: 2, cdRage: 1.6, speed: 5.5 * 1.75, speedRage: 6.5 * 1.75, aim: 0.7, stun: 2, stunHurt: 3, smash: 2 * 1.6 } as const;

const leviathan: Brain = {
  speed: 1.8,
  engage: true,
  update(w, b, p, dt) {
    const m = mem(b);
    if (b.action === 'dashAim') {
      if (aiming(w, b, dt)) m.carry = 0;
      return;
    }
    if (b.action === 'dash') {
      ram(w, b, dt);
      return;
    }
    if (b.action === 'stun') {
      halt(b);
      b.timer -= dt;
      if (b.timer <= 0) {
        b.action = 'idle';
        arm(w, b, 'dash', 0.4);
      }
      return;
    }
    casting(w, b, dt);
    if (b.action === 'idle' && ready(w, b, 'dash') && !p.dead) {
      const d = lineUp(b, p, 40);
      if (d !== null) {
        arm(w, b, 'dash', rage(b, LEVIATHAN.cd, LEVIATHAN.cdRage));
        aimCharge(w, b, d, { aim: LEVIATHAN.aim, speed: rage(b, LEVIATHAN.speed, LEVIATHAN.speedRage), walls: false, far: 99 });
        return;
      }
    }
    // Between charges it swims into line with you: across to your row or your column, whichever is nearer.
    const dx = Math.abs(p.x - b.x);
    const dy = Math.abs(p.y - b.y);
    const goal = dx >= dy ? { x: b.x, y: Math.round(p.y) } : { x: Math.round(p.x), y: b.y };
    steer(w, b, goal.x, goal.y, pace(b, leviathan), dt);
  },
  hurt(w, b, dmg) {
    return b.action === 'stun' ? dmg * LEVIATHAN.stunHurt : dmg;
  },
  touch(b) {
    return b.action !== 'dash' && b.action !== 'dashAim';
  },
};

/**
 * Leviathan's charge: through every wall to the end of its lane (owner, 2026-12-18), carrying whoever it scoops up;
 * with a cadet on its snout it stops at the first wall in front of them and smashes them into it.
 */
function ram(w: World, b: BossState, dt: number): void {
  const m = mem(b);
  const d = b.dashDir ?? 3;
  const horiz = d === 1 || d === 3;
  const s = d === 1 || d === 2 ? 1 : -1;
  const perpB = horiz ? b.y : b.x;
  // Scooping up: a cadet in its lanes just ahead of it.
  if (!m.carry) {
    for (const q of w.players) {
      if (q.dead || q.won) continue;
      const a = ((horiz ? q.x : q.y) - (horiz ? b.x : b.y)) * s;
      const off = Math.abs((horiz ? q.y : q.x) - perpB);
      if (off < half(b) + 0.15 && a > -0.6 && a < half(b) + 0.45) {
        m.carry = q.id + 1;
        fx(w, 'hooked', q.x, q.y);
        break;
      }
    }
  }
  const carried = m.carry ? w.players[m.carry - 1] : undefined;
  if (carried && (carried.dead || Math.abs((horiz ? carried.y : carried.x) - perpB) > half(b) + 0.3)) m.carry = 0;
  const q = m.carry ? w.players[m.carry - 1] : undefined;
  const at = horiz ? b.x : b.y;
  // Its lane's end (over every wall); with a cadet on its snout, short of the first wall in front of them.
  let limit = m.to ?? at;
  let pinned = false;
  const qLane = q ? Math.round(horiz ? q.y : q.x) : -1;
  const snout = half(b) + 0.42;
  const reach = snout + 0.4;
  if (q) {
    const front = at + s * reach;
    let c = s > 0 ? Math.ceil(front + 0.5 - 1e-6) : Math.floor(front - 0.5 + 1e-6);
    for (let n = 0; n < 60 && !(horiz ? solidFor(w, c, qLane) : solidFor(w, qLane, c)); n++) c += s;
    let most = (s > 0 ? c - 0.5 : c + 0.5) - s * reach;
    if (s > 0 ? most < at : most > at) most = at;
    if (s > 0 ? most <= limit : most >= limit) {
      limit = most;
      pinned = true;
    }
  }
  const step = b.dashSpeed * dt;
  const next = s > 0 ? Math.min(limit, at + step) : Math.max(limit, at - step);
  if (horiz) b.x = next;
  else b.y = next;
  const bd = bounds(w, b);
  b.x = Math.max(bd.x0, Math.min(bd.x1, b.x));
  b.y = Math.max(bd.y0, Math.min(bd.y1, b.y));
  if (q) {
    // On its snout: pushed along, free to step aside.
    const pos = (horiz ? b.x : b.y) + s * snout;
    if (horiz) q.x = pos;
    else q.y = pos;
    q.kbLeft = 0;
  }
  const now = horiz ? b.x : b.y;
  const end = Math.abs(now - limit) < 1e-6 || Math.abs(now - at) < 1e-6;
  b.timer -= dt;
  if (!end && b.timer > 0) return;
  // Into the wall: the cadet pinned against it takes the smash, and a brick there breaks.
  const smashed = pinned && !!q && Math.abs(now - limit) < 1e-6;
  if (smashed && q) {
    const cell = Math.round(now + s * (reach + 0.5) + s * 0.01);
    const [x, y] = horiz ? [cell, qLane] : [qLane, cell];
    if (horiz ? solidFor(w, cell, qLane) : solidFor(w, qLane, cell)) damagePlayer(w, Math.round(b.power * LEVIATHAN.smash), b.name, 'kinetic', q);
    if (isSoft(w, x, y)) breakBrick(w, x, y);
  }
  m.carry = 0;
  halt(b);
  b.gx = b.x;
  b.gy = b.y;
  w.events.push({ e: 'bump', x: b.x, y: b.y });
  if (smashed || wallAtEnd(w, b, d)) {
    b.action = 'stun';
    b.timer = LEVIATHAN.stun;
    fx(w, 'smash', b.x, b.y);
    fx(w, 'stun', b.x, b.y);
  } else {
    b.action = 'cast';
    b.timer = 0.4;
  }
}

/**
 * Is there a wall where the Leviathan's charge ended (owner, 2026-12-19: "if at the end of his path there's a wall,
 * always" stunned): a wall, brick or the level's edge in the row of cells just past its leading edge, or under it.
 */
export function wallAtEnd(w: World, b: BossState, d: Dir): boolean {
  const horiz = d === 1 || d === 3;
  const s = d === 1 || d === 2 ? 1 : -1;
  const edge = (horiz ? b.x : b.y) + s * half(b);
  const k = s > 0 ? Math.ceil(edge + 0.5 - 0.05) : Math.floor(edge - 0.5 + 0.05);
  const front = lanes(b, d).map((l) => (horiz ? { x: k, y: l } : { x: l, y: k }));
  return [...front, ...bodyCells(b)].some((c) => solidFor(w, c.x, c.y));
}

// ---- 7. Meteor Caller ----------------------------------------------------------------------------------------

/**
 * The Meteor Caller (owner, 2026-12-18): every 2 s two meteors (three enraged), one on you and the rest within 2 of
 * you; every 10 s it stops for a volley of five 2x2 meteors, every 30 s five 3x3 ones (both at once when they meet),
 * going back to the small ones 2 s after the last has landed. Every meteor kills outright.
 */
export const METEOR = { every: 2, n: 2, nRage: 3, warn: 1.3, big2: { every: 10, n: 5, gap: 0.9, warn: 1.6 }, big3: { every: 30, n: 5, gap: 1.8, warn: 2.1 }, rest: 2 } as const;

const meteorCaller: Brain = {
  speed: 2.0,
  update(w, b, p, dt) {
    const m = mem(b);
    m.wake ??= w.time;
    m.next2 ??= m.wake + METEOR.big2.every;
    m.next3 ??= m.wake + METEOR.big3.every;
    casting(w, b, dt);
    // A volley starts: the small meteors wait until it's over.
    for (const size of [2, 3] as const) {
      const k = `next${size}`;
      const big = size === 2 ? METEOR.big2 : METEOR.big3;
      if (w.time >= m[k]!) {
        m[k] = m[k]! + big.every;
        m[`left${size}`] = big.n;
        m[`due${size}`] = w.time;
        m[`end${size}`] = Infinity;
        fx(w, size === 2 ? 'big2' : 'big3', p.x, p.y);
      }
      if ((m[`left${size}`] ?? 0) > 0 && w.time >= m[`due${size}`]!) {
        m[`left${size}`]!--;
        m[`due${size}`] = w.time + big.gap;
        bigMeteor(w, b, p, size, big.warn);
        if (!m[`left${size}`]) m[`end${size}`] = w.time + big.warn + METEOR.rest;
        b.action = 'cast';
        b.timer = 0.6;
      }
    }
    const busy = [2, 3].some((s) => (m[`left${s}`] ?? 0) > 0 || w.time < (m[`end${s}`] ?? 0));
    if (!busy && ready(w, b, 'small') && !p.dead) {
      arm(w, b, 'small', METEOR.every);
      for (const c of aroundCadet(w, p, rage(b, METEOR.n, METEOR.nRage), 2)) {
        telegraph(w, [c], METEOR.warn, 0, 'meteor', meteorKnock(w, 1));
      }
      fx(w, 'meteors', p.x, p.y);
      if (b.action === 'idle') {
        b.action = 'cast';
        b.timer = 0.5;
      }
    }
    if (b.action === 'idle' && ready(w, b, 'summon')) {
      if (m.summoned) summon(w, b, 'laser', 2);
      m.summoned = 1;
      arm(w, b, 'summon', 14);
    }
    const g = keepAway(w, b, p, 4);
    steer(w, b, g.x, g.y, pace(b, meteorCaller) * (b.action === 'cast' ? 0.5 : 1), dt);
  },
};

/** A meteor's blow (owner, 2026-12-18): it kills on its cells and throws you back as far as an asteroid its size does. */
function meteorKnock(w: World, size: 1 | 2 | 3) {
  const lv = w.info.level;
  return {
    lethal: true, knockback: true, kbWalls: true,
    kbRadius: asteroidKnockRadius(lv) * ASTEROID_KB_SCALE[size - 1]!, kbDist: asteroidKnockDist(lv) + (size - 1) * 1.2,
  };
}

/** One big meteor near the cadet: a size x size square holding a cell within 2 of them. */
function bigMeteor(w: World, b: BossState, p: Player, size: 2 | 3, warn: number): void {
  for (let t = 0; t < 20; t++) {
    const cx = Math.round(p.x) + w.rng.int(-2, 2);
    const cy = Math.round(p.y) + w.rng.int(-2, 2);
    const x0 = Math.max(1, Math.min(w.W - 1 - size, cx - w.rng.int(0, size - 1)));
    const y0 = Math.max(1, Math.min(w.H - 1 - size, cy - w.rng.int(0, size - 1)));
    const cells: Cell[] = [];
    for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) cells.push({ x, y });
    // Over steel is fine (it smashes down beside it), but not all of it.
    if (cells.filter((c) => isWall(w, c.x, c.y)).length > (size * size) / 2) continue;
    telegraph(w, cells, warn, 0, 'meteor', meteorKnock(w, size));
    return;
  }
  void b;
}

// ---- 8. Locomotor --------------------------------------------------------------------------------------------

/**
 * The Locomotor (owner, 2026-12-18): three more tracks when the fight starts (two near the top, one near the
 * bottom, a row between each); it charges along its lanes like a train, a little slower than it did, and kills
 * like one; enraged it charges a little faster and more often.
 */
export const LOCO = { cd: 4, cdRage: 2.8, speed: 12, speedRage: 13.5, aim: 0.9, tracksWarn: 2 } as const;

const locomotor: Brain = {
  speed: 2.3,
  engage: true,
  update(w, b, p, dt) {
    const m = mem(b);
    if (!m.tracks) {
      m.tracks = 1;
      layTracks(w);
    }
    landGrowth(w);
    if (b.action === 'dashAim') {
      aiming(w, b, dt);
      return;
    }
    if (b.action === 'dash') {
      for (const q of runInto(w, b)) killPlayer(w, b.name, 'kinetic', q);
      if (charging(w, b, dt)) endCharge(w, b, 0.7);
      return;
    }
    casting(w, b, dt);
    if (b.action === 'idle' && ready(w, b, 'dash') && !p.dead) {
      const d = lineUp(b, p, 18);
      if (d !== null) {
        arm(w, b, 'dash', rage(b, LOCO.cd, LOCO.cdRage));
        aimCharge(w, b, d, { aim: LOCO.aim * rage(b, 1, 0.9), speed: rage(b, LOCO.speed, LOCO.speedRage), walls: false, far: 17 });
        return;
      }
    }
    if (b.action === 'idle' && ready(w, b, 'summon')) {
      if (m.summoned) summon(w, b, 'charger', 2);
      m.summoned = 1;
      arm(w, b, 'summon', 12);
    }
    // Charge ready: into line with you, a way off (a train needs its run); otherwise it keeps its distance.
    const g = ready(w, b, 'dash') ? lineGoal(w, b, p, 5) : keepAway(w, b, p, 5);
    steer(w, b, g.x, g.y, pace(b, locomotor), dt);
  },
};

/** The rows the Locomotor's three new tracks go on: the two free ones nearest the top, the one nearest the bottom. */
export function locoRows(w: World): number[] {
  const have = w.hazards.trains?.tracks.map((t) => t.row) ?? [];
  const taken = new Set(have);
  const free = (r: number) => r >= 1 && r <= w.H - 2 && ![...taken].some((t) => Math.abs(t - r) < 2);
  const out: number[] = [];
  for (let r = 1; r <= w.H - 2 && out.length < 2; r++) {
    if (!free(r)) continue;
    out.push(r);
    taken.add(r);
  }
  for (let r = w.H - 2; r >= 1 && out.length < 3; r--) {
    if (!free(r)) continue;
    out.push(r);
    taken.add(r);
  }
  return out;
}

function layTracks(w: World): void {
  if (!w.hazards.trains) return;
  const at = w.time + LOCO.tracksWarn;
  const g: Growth[] = locoRows(w).map((row) => ({
    kind: 'track', row, cells: Array.from({ length: w.W - 2 }, (_, k) => row * w.W + 1 + k), at, from: w.time, done: false,
  }));
  w.hazards.growth = [...(w.hazards.growth ?? []), ...g];
  fx(w, 'tracks', w.W / 2, g[0]?.row ?? 1);
}

// ---- 9. Sludge Titan -----------------------------------------------------------------------------------------

/** The Sludge Titan: slow and always coming; its trail is toxic for good; homing goo every 5 s (3 enraged). */
/** `dmg`: the goo's hit, in the boss's power (a plain bolt is 0.8). */
export const SLUDGE = { every: 5, everyRage: 3, v: 2.6, home: 1.6, slow: 0.6, slowT: 3, life: 10, dmg: 1.2 } as const;

const sludge: Brain = {
  // 50% faster than its first redesign (owner, 2026-12-19), and its goo slows you 60%, not 80%.
  speed: 1.5,
  engage: true,
  update(w, b, p, dt) {
    const m = mem(b);
    if (b.action === 'fling') {
      b.timer -= dt;
      if (b.timer <= 0) {
        shoot(w, b, Math.atan2(p.y - b.y, p.x - b.x), SLUDGE.v, 'goo', false, {
          home: SLUDGE.home, slow: { k: SLUDGE.slow, t: SLUDGE.slowT }, life: SLUDGE.life, radius: 0.3, damage: Math.round(b.power * SLUDGE.dmg),
        });
        fx(w, 'goo', b.x, b.y);
        b.action = 'idle';
      }
    } else casting(w, b, dt);
    if (b.action === 'idle' && ready(w, b, 'goo') && !p.dead) {
      if (m.goo) {
        b.action = 'fling';
        b.timer = 0.55;
      }
      m.goo = 1;
      arm(w, b, 'goo', rage(b, SLUDGE.every, SLUDGE.everyRage));
    }
    if (b.action === 'idle' && ready(w, b, 'summon')) {
      if (m.summoned) summon(w, b, 'splitter', 1);
      m.summoned = 1;
      arm(w, b, 'summon', 14);
    }
    // Always at you, slowly (owner: slow, or there's no room left, but not too slow).
    steer(w, b, p.x, p.y, brainSpeed(b, sludge) * (b.action === 'fling' ? 0.5 : 1), dt, 1.1);
    trail(w, b);
  },
};

/** The Sludge Titan's pace: it doesn't speed up enraged (choice: its trail fills the arena fast enough). */
function brainSpeed(b: BossState, brain: Brain): number {
  return pace(b, brain) / (b.enraged ? 1.15 : 1);
}

/** The cells it has just left turn to toxic sludge for good (as the toxic levels' pools). */
function trail(w: World, b: BossState): void {
  const m = mem(b);
  const ox = Math.round(b.x - 0.5);
  const oy = Math.round(b.y - 0.5);
  if (m.ox === undefined) {
    m.ox = ox;
    m.oy = oy;
    return;
  }
  if (m.ox === ox && m.oy === oy) return;
  const now = new Set(bodyCells(b).map((c) => c.y * w.W + c.x));
  const t = (w.hazards.toxic ??= new Uint8Array(w.W * w.H));
  for (const c of [{ x: m.ox, y: m.oy! }, { x: m.ox + 1, y: m.oy! }, { x: m.ox, y: m.oy! + 1 }, { x: m.ox + 1, y: m.oy! + 1 }]) {
    const i = c.y * w.W + c.x;
    if (now.has(i) || w.tiles[i] !== Tile.Floor || t[i]) continue;
    t[i] = 1;
  }
  m.ox = ox;
  m.oy = oy;
  // A new array, so the view redraws its pools.
  w.hazards.toxic = new Uint8Array(t);
}

// ---- 10. Inferno Core ----------------------------------------------------------------------------------------

/**
 * The Inferno Core (owner, 2026-12-18, "Iron Core"): only its bombs. Every 10 s six round you, two of them remote: those
 * go off the moment you step into their blast lines (or after 7 s). Every 10 s, halfway between throws, it makes a bomb
 * and kicks it at you.
 * Enraged, its bombs glow and reach two cells further (owner, 2026-12-29: no fire left on the ground any more).
 */
export const INFERNO = {
  // Owner, 2026-12-19: two fewer regular bombs (eight in all), each fuse a second longer, its remotes armed a second
  // later; and they're thrown, landing `fly` (plus `stagger` each) after it throws them, where a marker shows.
  // Owner, 2026-12-29 (it was a stalemate): two fewer again, each fuse a second longer, reaching two further, the throws
  // 5 s further apart, one kick every 10 s; enraged, two further still.
  every: 10, n: 6, remotes: 2, fuse: 4, remoteFuse: 7, arm: 1.8, range: 5, rangeRage: 7, kick: 10, kickFuse: 4.4, fly: 0.75, stagger: 0.07,
} as const;

const inferno: Brain = {
  speed: 2.4,
  update(w, b, p, dt) {
    casting(w, b, dt);
    if (b.action === 'kick') {
      b.timer -= dt;
      if (b.timer <= 0) {
        kickBomb(w, b, p);
        b.action = 'idle';
      }
    }
    // Its remote bombs: armed, they go off as soon as anyone is in their way.
    for (const bm of w.bombs) {
      if (bm.bossRemote === undefined || w.time < bm.bossRemote || bm.fuse <= 0) continue;
      const reach = bombReach(w, bm);
      if (w.players.some((q) => !q.dead && !q.won && reach.some((c) => c.x === Math.round(q.x) && c.y === Math.round(q.y)))) {
        bm.fuse = 0;
        fx(w, 'remote', bm.x, bm.y);
      }
    }
    if (!p.dead && (b.action === 'idle' || b.action === 'cast')) {
      if (ready(w, b, 'bombs')) {
        arm(w, b, 'bombs', INFERNO.every);
        // The kick comes halfway to the next throw (owner, 2026-12-29), never sooner than its own 10 s.
        const m = (b.mem ??= {});
        m.kick = Math.max(m.kick ?? 0, w.time + INFERNO.every / 2);
        scatter(w, b, p);
        b.action = 'cast';
        b.timer = 0.7;
      } else if (b.action === 'idle' && ready(w, b, 'kick')) {
        arm(w, b, 'kick', INFERNO.kick);
        b.action = 'kick';
        b.timer = 0.35;
      }
    }
    const g = keepAway(w, b, p, 4.5);
    steer(w, b, g.x, g.y, pace(b, inferno) * (b.action === 'cast' ? 0.5 : 1), dt);
  },
};

function bossBomb(w: World, b: BossState, x: number, y: number, fuse: number): void {
  w.bombs.push({
    id: w.nextId++, x, y, fuse, maxFuse: fuse, kind: 'boss', golden: false, range: rage(b, INFERNO.range, INFERNO.rangeRage), damage: Math.round(b.power * 1.3),
    owner: 'boss', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0, ...(b.enraged ? { bossHot: true } : {}),
  });
  w.events.push({ e: 'bomb', x, y, kind: 'boss' });
}

/** Its bombs round the cadet (never on their own cell); two of them remote. */
function scatter(w: World, b: BossState, p: Player): void {
  const px = Math.round(p.x);
  const py = Math.round(p.y);
  const ok = (x: number, y: number) => x > 0 && y > 0 && x < w.W - 1 && y < w.H - 1 && w.tiles[y * w.W + x] === Tile.Floor && !bombAt(w, x, y) &&
    !(x === px && y === py) && !bodyCells(b).some((c) => c.x === x && c.y === y) && !w.players.some((q) => !q.dead && Math.round(q.x) === x && Math.round(q.y) === y);
  const cells: Cell[] = [];
  for (let t = 0; t < 200 && cells.length < INFERNO.n; t++) {
    const x = px + w.rng.int(-4, 4);
    const y = py + w.rng.int(-4, 4);
    if (ok(x, y) && !cells.some((c) => c.x === x && c.y === y)) cells.push({ x, y });
  }
  const remotes = new Set(w.rng.shuffle(cells.map((_, k) => k)).slice(0, INFERNO.remotes));
  // Thrown (owner, 2026-12-19): each lands when its marker's time is up (landLob).
  cells.forEach((c, k) => {
    const lob = remotes.has(k) ? { fuse: INFERNO.remoteFuse, arm: INFERNO.arm } : { fuse: INFERNO.fuse };
    telegraph(w, [c], INFERNO.fly + k * INFERNO.stagger, 0, 'lob', { lob, from: { x: b.x, y: b.y - 0.6 } });
  });
  fx(w, 'bombs', p.x, p.y);
}

/** A thrown bomb lands (boss.ts, as its marker runs out): on its cell if there's still room for it there. */
export function landLob(w: World, t: Telegraph): void {
  const b = w.boss;
  const c = t.cells[0];
  if (!b || b.dead || !t.lob || !c) return;
  if (w.tiles[c.y * w.W + c.x] !== Tile.Floor || bombAt(w, c.x, c.y)) return;
  bossBomb(w, b, c.x, c.y, t.lob.fuse);
  if (t.lob.arm !== undefined) w.bombs[w.bombs.length - 1]!.bossRemote = w.time + t.lob.arm;
}

/** A bomb made at its side facing the cadet, kicked straight at them. */
function kickBomb(w: World, b: BossState, p: Player): void {
  const dx = p.x - b.x;
  const dy = p.y - b.y;
  const d: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
  const [l0, l1] = lanes(b, d) as [number, number];
  const horiz = d === 1 || d === 3;
  const lane = Math.abs((horiz ? p.y : p.x) - l0) <= Math.abs((horiz ? p.y : p.x) - l1) ? l0 : l1;
  const k = Math.round((horiz ? b.x : b.y) + (d === 1 || d === 2 ? 1.5 : -1.5));
  const [x, y] = horiz ? [k, lane] : [lane, k];
  if (x < 1 || y < 1 || x >= w.W - 1 || y >= w.H - 1 || w.tiles[y * w.W + x] !== Tile.Floor || bombAt(w, x, y)) return;
  if (w.players.some((q) => !q.dead && Math.round(q.x) === x && Math.round(q.y) === y)) return;
  bossBomb(w, b, x, y, INFERNO.kickFuse);
  const bm = w.bombs[w.bombs.length - 1]!;
  bm.slideDir = d;
  bm.slideSpeed = bm.kickSpeed = SPECIAL_NUMBERS.kickSpeed;
  bm.kickDir = d;
  bm.kicked = true;
  bm.kickedBy = 'robot';
  fx(w, 'kickBomb', x, y);
  w.events.push({ e: 'kick', x, y });
}

// ---- Wiring --------------------------------------------------------------------------------------------------

export const BRAINS: Partial<Record<BossKind, Brain>> = {
  gearhead, hauler, weaver, flicker, prism, leviathan, meteor: meteorCaller, locomotor, sludge, inferno,
};
