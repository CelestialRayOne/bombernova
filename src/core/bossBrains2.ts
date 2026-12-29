// Bosses 11 to 15, each its own fight (owner, 2026-12-18): the Hydra Array, the Nano Hive, the Solar Tyrant, the Void
// Reaper and Omega Prime. Like the first ten (bossBrains.ts), each brain runs its boss's whole turn, and everything
// it remembers is plain data (b.mem numbers, its parts, its bots, the realm it keeps), so a snapshot copies a fight
// whole.
import { breakBrick, CURSE_BOTS, FLAME_LIFE, FUSE } from './bombs';
import {
  aimCharge, aiming, arm, type Brain, casting, charging, endCharge, fx, keepAway, lineGoal, pace, rage, ready, runInto,
} from './bossBrains';
import { bodyCells, bounds, type Cell, chargeEnd, circleCells, dist, half, halt, lanes, laneCells, lineUp, mem, SCREEN_TILES, solidFor, steer, telegraph } from './bossKit';
import { damagePlayer, knockPlayer, nearestPlayer } from './combat';
import { bombAt, isSoft, isWall, lineOfSight, nearestCell } from './physics';
import { makeRobot } from './robots';
import { type BossKind, DX, DY, type Dir, type RobotKind, Tile } from './types';
import type { BossFx, BossPart, BossState, Explosion, FlameCell, Player, World } from './world';

/** A moment for the view, with where it comes from (a coil's bolt, a hand's laser). */
function fxFrom(w: World, what: BossFx, x: number, y: number, from: { x: number; y: number }): void {
  w.events.push({ e: 'bossFx', what, x, y, fx: from.x, fy: from.y });
}

const inside = (w: World, x: number, y: number) => x > 0 && y > 0 && x < w.W - 1 && y < w.H - 1;

/**
 * A stomp's wave (owner, 2026-12-18): rings rolling out from (cx, cy) one cell a ring, each warned from the start and
 * going off `gap` after the one before; the first `lead` seconds from now. A cadet is hurt by one ring at most.
 * `sight`: steel shields you (Omega Prime). The rings reach `reach` tiles (the whole screen).
 */
function wave(w: World, b: BossState, cx: number, cy: number, lead: number, o: { gap: number; reach: number; dmg: number; near: number; sight?: boolean }): void {
  const id = w.nextId++;
  const rings: Cell[][] = [];
  for (let y = 1; y < w.H - 1; y++) {
    for (let x = 1; x < w.W - 1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d > o.reach || isWall(w, x, y)) continue;
      // Behind steel it can't reach you: those cells aren't marked, so the shadows to hide in show.
      if (o.sight && !lineOfSight(w, cx, cy, x, y, false)) continue;
      const k = Math.max(0, Math.floor(d - 0.5));
      (rings[k] ??= []).push({ x, y });
    }
  }
  rings.forEach((cells, k) => {
    if (!cells?.length) return;
    const dmg = Math.round(b.power * (k <= 2 ? o.near : o.dmg));
    telegraph(w, cells, lead + k * o.gap, dmg, 'wave', { wave: id, knockback: k <= 2, kbRadius: 3, kbDist: 2.2, ...(o.sight ? { sight: { x: cx, y: cy } } : {}) });
  });
}

/** The cells of a straight line from (x0, y0) along `a` for `reach` tiles, up to the first steel (or brick, with `soft`). */
function rayCells(w: World, x0: number, y0: number, a: number, reach: number, soft: boolean): Cell[] {
  const out: Cell[] = [];
  const seen = new Set<number>();
  for (let s = 0.3; s <= reach; s += 0.25) {
    const x = Math.round(x0 + Math.cos(a) * s);
    const y = Math.round(y0 + Math.sin(a) * s);
    if (!inside(w, x, y) || isWall(w, x, y) || (soft && isSoft(w, x, y))) break;
    const i = y * w.W + x;
    if (seen.has(i)) continue;
    seen.add(i);
    out.push({ x, y });
  }
  return out;
}

// ---- A claw on a line (the Hydra's yellow head, its walker bot) -------------------------------------------------

interface ClawCfg {
  reach: number;
  speed: number;
}

/** The claw out along its lane: a cadet caught is reeled in; `caught` runs once they're at its feet. */
function claw(w: World, b: BossState, dt: number, c: ClawCfg, caught: () => void): void {
  const h = b.hook!;
  const d = h.dir;
  const horiz = d === 1 || d === 3;
  const q = w.players[h.pid] ?? nearestPlayer(w, b.x, b.y);
  const alongQ = (q.x - b.x) * DX[d]! + (q.y - b.y) * DY[d]! - half(b);
  const off = horiz ? Math.abs(q.y - b.y) : Math.abs(q.x - b.x);
  if (h.hit) {
    h.len = Math.max(0, alongQ);
    if (q.dead || q.kbLeft <= 0 || alongQ <= 0.6) {
      b.hook = undefined;
      caught();
    }
    return;
  }
  if (h.back) {
    h.len -= c.speed * 1.5 * dt;
    if (h.len <= 0) {
      b.hook = undefined;
      b.action = 'idle';
    }
    return;
  }
  h.len = Math.min(h.max, h.len + c.speed * dt);
  if (!q.dead && !q.won && off < half(b) && alongQ > -0.3 && alongQ <= h.len + 0.35) {
    h.hit = true;
    h.pid = q.id;
    h.len = Math.max(0, alongQ);
    q.kbDir = ((d + 2) % 4) as Dir;
    q.kbLeft = Math.max(0, alongQ - 0.45);
    q.mvx = 0;
    q.mvy = 0;
    q.vel = 0;
    fx(w, 'hooked', q.x, q.y);
    return;
  }
  // The tip stops at a wall, a brick or a bomb in the lane the cadet is in.
  const [l0, l1] = lanes(b, d) as [number, number];
  const lane = horiz ? (Math.round(q.y) === l1 ? l1 : l0) : Math.round(q.x) === l1 ? l1 : l0;
  const k = Math.round((horiz ? b.x : b.y) + (d === 1 || d === 2 ? 1 : -1) * (half(b) + h.len - 0.5));
  const tx = horiz ? k : lane;
  const ty = horiz ? lane : k;
  if (h.len >= h.max || solidFor(w, tx, ty) || bombAt(w, tx, ty)) h.back = true;
}

// ---- 11. Hydra Array -------------------------------------------------------------------------------------------

/**
 * The Hydra Array (owner, 2026-12-18): three bots in one, their heads on cables from its body. The charger head shoots
 * out along its lanes when lined up (a charge's rules: warned, then out to the end and straight back, hurting both
 * ways); the laser head fires three lines, one through you and the others two lines either side, half a second apart;
 * the walker head hooks you, and if it catches you the Hydra lifts a leg for a second and stomps a wave that rolls
 * ring by ring over the whole screen. Enraged, it splits into its three bots, giant and far more aggressive.
 */
export const HYDRA = {
  speed: 1.7,
  charge: { cd: 6, aim: 0.85, v: 16, reach: 13, dmg: 1.6 },
  lasers: { cd: 4.5, warn: 0.95, gap: 0.5, dmg: 1.3, hold: 0.35, apart: 2 },
  hook: { cd: 7, reach: 9, v: 15, aim: 0.75 },
  stomp: { lift: 1, gap: 0.2, reach: SCREEN_TILES * 0.6, dmg: 1.5, near: 2.5 },
  /** Its coming apart (s), then the bots hopping out to their places (the view's hop), unhurt all the while. */
  split: { t: 1.1, hop: 0.6 },
  /**
   * Its opening stomp (owner, 2026-12-19): as the fight starts it rears up for `lift` s and stomps, and a shock rolls
   * out over the whole level at `v` tiles/s, breaking every brick and steel wall (the level's edge stays; no bot is
   * hurt, nor you): the fight is in the open.
   */
  opening: { lift: 1.3, v: 30 },
  /** The bots once split: their speed, and each move's pause (much shorter: owner, "significantly more aggressive"). */
  bots: { speed: 2.3, hook: 3.5, hookAim: 0.55, lift: 0.8, lasers: 2.4, lasersWarn: 0.75, charge: 2.6, chargeAim: 0.6, chargeV: 17 },
} as const;

/** Three lines of laser, `apart` lines from each other, the middle one through the cadet; `gap` s apart (owner). */
function tripleLasers(w: World, b: BossState, p: Player, warn: number): void {
  const dx = Math.abs(p.x - b.x);
  const dy = Math.abs(p.y - b.y);
  const rows = dx >= dy;
  const mid = rows ? Math.round(p.y) : Math.round(p.x);
  const order = w.rng.chance(0.5) ? [-1, 0, 1] : [1, 0, -1];
  const m = mem(b);
  m.lzRows = rows ? 1 : 0;
  m.lzMid = mid;
  m.lzAt = w.time;
  order.forEach((s, k) => {
    const line = mid + s * HYDRA.lasers.apart;
    const cells: Cell[] = [];
    if (rows) {
      if (line < 1 || line > w.H - 2) return;
      for (let x = 1; x < w.W - 1; x++) if (Math.abs(x - p.x) <= 16) cells.push({ x, y: line });
    } else {
      if (line < 1 || line > w.W - 2) return;
      for (let y = 1; y < w.H - 1; y++) cells.push({ x: line, y });
    }
    telegraph(w, cells, warn + k * HYDRA.lasers.gap, Math.round(b.power * HYDRA.lasers.dmg), 'beam', { hold: HYDRA.lasers.hold, from: { x: b.x, y: b.y } });
  });
  fx(w, 'lasers', p.x, p.y);
}

/** The stomp after a catch: a leg up for `lift` s, then the wave (owner). */
function liftStomp(w: World, b: BossState, lift: number): void {
  b.action = 'lift';
  b.timer = lift;
  halt(b);
  wave(w, b, b.x, b.y, lift, { gap: HYDRA.stomp.gap, reach: HYDRA.stomp.reach, dmg: HYDRA.stomp.dmg, near: HYDRA.stomp.near });
  mem(b).stompAt = w.time + lift;
  fx(w, 'lift', b.x, b.y);
}

/** The Hydra's opening stomp: the rear-up, then the shock clearing the level ring by ring. True while it holds it. */
function clearing(w: World, b: BossState, dt: number): boolean {
  const m = mem(b);
  if (m.opened === undefined) {
    m.opened = 0;
    b.action = 'lift';
    b.timer = HYDRA.opening.lift;
    m.opening = 1;
    halt(b);
    fx(w, 'lift', b.x, b.y);
    return true;
  }
  if (m.opening === 1) {
    halt(b);
    b.timer -= dt;
    if (b.timer > 0) return true;
    m.opening = 2;
    m.clearR = 0;
    m.clearX = b.x;
    m.clearY = b.y;
    b.action = 'stomp';
    b.timer = 0.7;
    fx(w, 'clearStomp', b.x, b.y);
    w.events.push({ e: 'bump', x: b.x, y: b.y });
  }
  if (m.opening === 2) {
    // The shock rolls on while the fight goes on (it doesn't hold the Hydra up past its landing).
    const r0 = m.clearR!;
    const r1 = r0 + HYDRA.opening.v * dt;
    m.clearR = r1;
    for (let y = 1; y < w.H - 1; y++) {
      for (let x = 1; x < w.W - 1; x++) {
        const d = Math.hypot(x - m.clearX!, y - m.clearY!);
        if (d < r0 || d >= r1) continue;
        const i = y * w.W + x;
        if (w.tiles[i] === Tile.Soft) breakBrick(w, x, y);
        else if (w.tiles[i] === Tile.Hard) {
          w.tiles[i] = Tile.Floor;
          fx(w, 'wallGone', x, y);
        }
      }
    }
    if (r1 > Math.hypot(Math.max(m.clearX!, w.W - m.clearX!), w.H)) m.opening = 0;
    if (b.action === 'stomp') {
      halt(b);
      b.timer -= dt;
      if (b.timer <= 0) b.action = 'idle';
      return true;
    }
  }
  return false;
}

/** The charger head's run out along its lanes and back (the body stays put). Returns true while it's out. */
function headRun(w: World, b: BossState, dt: number): boolean {
  const m = mem(b);
  if (!m.chPhase) return false;
  const d = (m.chDir ?? 1) as Dir;
  const s = HYDRA.charge.v * dt;
  if (m.chPhase === 1) {
    m.chLen = Math.min(m.chTo!, (m.chLen ?? 0) + s);
    if (m.chLen >= m.chTo! - 1e-6) {
      m.chPhase = 2;
      for (const q of w.players) delete m[`chHit${q.id}`];
      fx(w, 'smash', b.x + DX[d]! * (half(b) + m.chLen), b.y + DY[d]! * (half(b) + m.chLen));
    }
  } else {
    m.chLen = Math.max(0, m.chLen! - s);
    if (m.chLen <= 0) {
      m.chPhase = 0;
      b.action = 'cast';
      b.timer = 0.45;
      return false;
    }
  }
  // The head: two lanes wide, a tile deep, at the end of its cable. It hurts each cadet once each way (owner).
  const hx = b.x + DX[d]! * (half(b) + m.chLen! - 0.5);
  const hy = b.y + DY[d]! * (half(b) + m.chLen! - 0.5);
  for (const q of w.players) {
    if (q.dead || q.won || m[`chHit${q.id}`] || Math.abs(q.x - hx) >= (d % 2 ? 0.95 : 1.25) || Math.abs(q.y - hy) >= (d % 2 ? 1.25 : 0.95)) continue;
    m[`chHit${q.id}`] = 1;
    damagePlayer(w, Math.round(b.power * HYDRA.charge.dmg), b.name, 'kinetic', q);
    knockPlayer(w, hx, hy, 2.4, 2, q);
  }
  return true;
}

const hydra: Brain = {
  engage: true,
  speed: HYDRA.speed,
  update(w, b, p, dt) {
    const m = mem(b);
    if (b.bodies) {
      hydraApart(w, b, dt);
      return;
    }
    if (b.action === 'split') {
      halt(b);
      b.timer -= dt;
      if (b.timer <= 0) split(w, b);
      return;
    }
    if (clearing(w, b, dt)) return;
    switch (b.action) {
      case 'dashAim':
        // The charger head, aimed: the body holds still while the lane is outlined.
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) {
          b.action = 'headOut';
          m.chPhase = 1;
          m.chLen = 0;
          for (const q of w.players) delete m[`chHit${q.id}`];
          fx(w, 'charge', b.x, b.y);
        }
        return;
      case 'headOut':
        halt(b);
        headRun(w, b, dt);
        return;
      case 'hookAim':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) {
          b.action = 'hook';
          b.hook = { dir: b.dashDir ?? 3, len: 0, max: HYDRA.hook.reach, hit: false, back: false, pid: p.id };
          fx(w, 'hookThrow', b.x, b.y);
        }
        return;
      case 'hook':
        halt(b);
        claw(w, b, dt, { reach: HYDRA.hook.reach, speed: HYDRA.hook.v }, () => liftStomp(w, b, HYDRA.stomp.lift));
        return;
      case 'lift':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) {
          b.action = 'stomp';
          b.timer = 0.7;
          fx(w, 'wave', b.x, b.y);
          w.events.push({ e: 'bump', x: b.x, y: b.y });
        }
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
    if (b.enraged && (b.action === 'idle' || b.action === 'cast')) {
      // Half its HP gone: it comes apart into its three bots (owner).
      b.action = 'split';
      b.timer = HYDRA.split.t;
      b.invulnerable = true;
      fx(w, 'split', b.x, b.y);
      return;
    }
    m.wake ??= w.time;
    if (b.action === 'idle' && !p.dead) {
      // The laser head works while it walks, but not while another head is busy.
      if (ready(w, b, 'lasers') && w.time - m.wake > 1.5) {
        arm(w, b, 'lasers', HYDRA.lasers.cd);
        tripleLasers(w, b, p, HYDRA.lasers.warn);
      }
      if (ready(w, b, 'hook')) {
        const d = lineUp(b, p, HYDRA.hook.reach + 1);
        if (d !== null && dist(b, p) >= 2.2) {
          arm(w, b, 'hook', HYDRA.hook.cd);
          b.action = 'hookAim';
          b.dashDir = d;
          b.timer = HYDRA.hook.aim;
          fx(w, 'hookAim', b.x, b.y);
          return;
        }
      }
      if (ready(w, b, 'charge')) {
        const d = lineUp(b, p, HYDRA.charge.reach);
        if (d !== null && dist(b, p) >= 2.5) {
          arm(w, b, 'charge', HYDRA.charge.cd);
          headAim(w, b, d);
          return;
        }
      }
    }
    // Into line with you when a head is ready to go along a line, otherwise keeping a little way off.
    const g = ready(w, b, 'hook') || ready(w, b, 'charge') ? lineGoal(w, b, p, 3.5) : keepAway(w, b, p, 4.5);
    steer(w, b, g.x, g.y, pace(b, hydra), dt);
  },
  hurt(w, b, dmg) {
    // Owner, 2026-12-20: invincible while it splits on enrage, from the hit that enrages it (the move it was in plays
    // out first) until its bots have landed.
    return b.enraged || b.action === 'split' ? 0 : dmg;
  },
  touch(b) {
    return b.action !== 'split';
  },
};

/** The charger head's lane: from the body's edge to where the charge would end (or its cable's reach). */
function headAim(w: World, b: BossState, d: Dir): void {
  const m = mem(b);
  const end = chargeEnd(w, b, d, false, HYDRA.charge.reach + half(b)).to;
  m.chDir = d;
  m.chTo = Math.max(1, Math.abs(end - (d % 2 ? b.x : b.y)));
  m.chPhase = 0;
  m.chLen = 0;
  b.action = 'dashAim';
  b.dashDir = d;
  b.timer = HYDRA.charge.aim;
  telegraph(w, laneCells(w, b, d, end).filter((c) => !bodyCells(b).some((o) => o.x === c.x && o.y === c.y)), HYDRA.charge.aim + 0.25, 0, 'dash');
  fx(w, 'chargeAim', b.x, b.y);
}

/**
 * It comes apart: three giant bots round where it stood, each with all the HP it has left (owner, 2026-12-29; it was a
 * third each). The bar is the three together, so it fills up again as they split.
 */
function split(w: World, b: BossState): void {
  const kinds = ['walker', 'laser', 'charger'] as const;
  const bd = bounds(w, b);
  const spots = [{ x: -2.5, y: -1.5 }, { x: 2.5, y: -1.5 }, { x: 0, y: 2.5 }];
  b.bodies = kinds.map((bot, k) => ({
    ...b, mem: {}, cds: {}, hits: new Set<number>(), bot, hook: undefined, bodies: undefined, parts: undefined,
    x: Math.max(bd.x0, Math.min(bd.x1, Math.round(b.x + spots[k]!.x - 0.5) + 0.5)),
    y: Math.max(bd.y0, Math.min(bd.y1, Math.round(b.y + spots[k]!.y - 0.5) + 0.5)),
    hp: b.hp, maxHp: b.hp, action: 'idle', timer: 0, vx: 0, vy: 0,
    visible: true, invulnerable: true, enraged: true, phase: 2, dashDir: null, dashHit: false, contactCd: 0.6, flash: 0,
  }));
  for (const q of b.bodies) {
    q.gx = q.x;
    q.gy = q.y;
    // Each bot's moves start a moment apart.
    arm(w, q, 'go', 0.8 + kinds.indexOf(q.bot!) * 0.5);
  }
  b.hp *= 3;
  b.maxHp = b.hp;
  b.visible = false;
  b.invulnerable = true;
  b.action = 'apart';
  b.hook = undefined;
  fx(w, 'split', b.x, b.y);
}

/** The three bots, each about its own business; the boss itself follows them about (the camera, the sounds). */
function hydraApart(w: World, b: BossState, dt: number): void {
  const live = b.bodies!.filter((q) => !q.dead);
  // Hopping out to their places: not to be hurt yet.
  const m = mem(b);
  m.apartT = (m.apartT ?? 0) + dt;
  for (const q of b.bodies!) {
    q.anim += dt;
    if (q.invulnerable && m.apartT >= HYDRA.split.hop) q.invulnerable = false;
    if (q.dead) {
      q.timer += dt;
      continue;
    }
    const p = nearestPlayer(w, q.x, q.y);
    if (q.bot === 'walker') walkerBot(w, q, p, dt);
    else if (q.bot === 'laser') laserBot(w, q, p, dt);
    else chargerBot(w, q, p, dt);
  }
  if (live.length) {
    b.x = live.reduce((s, q) => s + q.x, 0) / live.length;
    b.y = live.reduce((s, q) => s + q.y, 0) / live.length;
  }
}

function botPace(q: BossState): number {
  const slime = q.slowed ? 0.75 : 1;
  return HYDRA.bots.speed * slime;
}

function walkerBot(w: World, q: BossState, p: Player, dt: number): void {
  switch (q.action) {
    case 'hookAim':
      halt(q);
      q.timer -= dt;
      if (q.timer <= 0) {
        q.action = 'hook';
        q.hook = { dir: q.dashDir ?? 3, len: 0, max: HYDRA.hook.reach + 1, hit: false, back: false, pid: p.id };
        fx(w, 'hookThrow', q.x, q.y);
      }
      return;
    case 'hook':
      halt(q);
      claw(w, q, dt, { reach: HYDRA.hook.reach + 1, speed: HYDRA.hook.v * 1.15 }, () => liftStomp(w, q, HYDRA.bots.lift));
      return;
    case 'lift':
      halt(q);
      q.timer -= dt;
      if (q.timer <= 0) {
        q.action = 'stomp';
        q.timer = 0.5;
        fx(w, 'wave', q.x, q.y);
        w.events.push({ e: 'bump', x: q.x, y: q.y });
      }
      return;
    case 'stomp':
      halt(q);
      q.timer -= dt;
      if (q.timer <= 0) q.action = 'idle';
      return;
    default:
      casting(w, q, dt);
  }
  if (q.action === 'idle' && ready(w, q, 'go') && ready(w, q, 'hook') && !p.dead) {
    const d = lineUp(q, p, HYDRA.hook.reach + 2);
    if (d !== null && dist(q, p) >= 2.2) {
      arm(w, q, 'hook', HYDRA.bots.hook);
      q.action = 'hookAim';
      q.dashDir = d;
      q.timer = HYDRA.bots.hookAim;
      fx(w, 'hookAim', q.x, q.y);
      return;
    }
  }
  const g = ready(w, q, 'hook') ? lineGoal(w, q, p, 3) : { x: p.x, y: p.y };
  steer(w, q, g.x, g.y, botPace(q), dt, ready(w, q, 'hook') ? 0 : 1.35);
}

function laserBot(w: World, q: BossState, p: Player, dt: number): void {
  casting(w, q, dt);
  if (q.action === 'idle' && ready(w, q, 'go') && ready(w, q, 'lasers') && !p.dead) {
    arm(w, q, 'lasers', HYDRA.bots.lasers);
    tripleLasers(w, q, p, HYDRA.bots.lasersWarn);
    q.action = 'cast';
    q.timer = 0.5;
  }
  const g = keepAway(w, q, p, 5);
  steer(w, q, g.x, g.y, botPace(q) * (q.action === 'cast' ? 0.5 : 1), dt);
}

function chargerBot(w: World, q: BossState, p: Player, dt: number): void {
  if (q.action === 'dashAim') {
    aiming(w, q, dt);
    return;
  }
  if (q.action === 'dash') {
    for (const c of runInto(w, q)) {
      damagePlayer(w, Math.round(q.power * HYDRA.charge.dmg), q.name, 'kinetic', c);
      knockPlayer(w, q.x, q.y, 3, 2.4, c);
    }
    if (charging(w, q, dt)) endCharge(w, q, 0.45);
    return;
  }
  casting(w, q, dt);
  if (q.action === 'idle' && ready(w, q, 'go') && ready(w, q, 'dash') && !p.dead) {
    const d = lineUp(q, p, 16);
    if (d !== null) {
      arm(w, q, 'dash', HYDRA.bots.charge);
      aimCharge(w, q, d, { aim: HYDRA.bots.chargeAim, speed: HYDRA.bots.chargeV, walls: false, far: 17 });
      return;
    }
  }
  const g = ready(w, q, 'dash') ? lineGoal(w, q, p, 4) : keepAway(w, q, p, 4);
  steer(w, q, g.x, g.y, botPace(q), dt);
}

// ---- 12. Nano Hive ---------------------------------------------------------------------------------------------

/**
 * The Nano Hive (owner, 2026-12-18): 4x4, gigantic and extremely slow. Four tall pillars on its corners must be
 * destroyed, each on its own, before it can be hurt; each one down shows a tesla coil that strikes at you from afar
 * (more coils, more lightning). Its attack: five arms along five lines at you, razor blades on their tips running like
 * a charge, then back in. Enraged, everything comes more often.
 *
 * Owner, 2026-12-19: no healing any more. A standing pillar stops a flame that reaches it (boss.ts), and a flame on its
 * middle while the pillars stand lets out two chargers, at most once a second. The arms run 50% faster and come back
 * much faster, hurting on the way back a cadet they missed going out; only once they're in does the floor they tore
 * open into trenches, all at once, closing together 2 s later. A cadet in a trench falls in and is stuck until it
 * closes (player.ts).
 *
 * Owner, 2026-12-20: the chargers come out of a door in its front, one at a time. Hit while its pillars stand, the
 * door opens (0.5 s), a charger leaves when it's open and another every 0.5 s after, three in all, then it closes
 * (0.5 s): 2.5 s in which another hit lets out nothing more.
 */
export const HIVE = {
  speed: 0.35,
  pillarHp: 0.14,
  coil: { cd: 3.4, warn: 0.9, dmg: 1.3 },
  guarded: { kind: 'charger' as RobotKind, n: 3, open: 0.5, every: 0.5, close: 0.5 },
  arms: { cd: 5.5, warn: 1, v: 7 * 1.5, reach: 16, dmg: 1.5, trench: 2, back: 40 },
  rage: 0.65,
} as const;

const PILLARS = [{ x: -1.5, y: -1.5 }, { x: 1.5, y: -1.5 }, { x: -1.5, y: 1.5 }, { x: 1.5, y: 1.5 }] as const;

function hivePillars(w: World, b: BossState): void {
  if (!b.parts) {
    const hp = Math.round(b.maxHp * HIVE.pillarHp);
    b.parts = PILLARS.map((o) => ({ kind: 'pillar', x: b.x + o.x, y: b.y + o.y, hw: 0.5, hh: 0.5, hp, maxHp: hp, dead: false, flash: 0, guard: true }));
  }
  b.parts.forEach((pt, k) => {
    pt.x = b.x + PILLARS[k]!.x;
    pt.y = b.y + PILLARS[k]!.y;
  });
}

const hive: Brain = {
  speed: HIVE.speed,
  update(w, b, p, dt) {
    const m = mem(b);
    hivePillars(w, b);
    const k = b.enraged ? HIVE.rage : 1;
    // Its coils: each one strikes at you on its own clock.
    b.parts!.forEach((pt, i) => {
      if (!pt.dead || p.dead) return;
      const key = `coil${i}`;
      if (w.time < (m[key] ?? 0)) return;
      m[key] = w.time + HIVE.coil.cd * k;
      const cx = Math.round(p.x);
      const cy = Math.round(p.y);
      const cells = [{ x: cx, y: cy }, { x: cx + 1, y: cy }, { x: cx - 1, y: cy }, { x: cx, y: cy + 1 }, { x: cx, y: cy - 1 }].filter((c) => !isWall(w, c.x, c.y));
      telegraph(w, cells, HIVE.coil.warn, Math.round(b.power * HIVE.coil.dmg), 'zap', { from: { x: pt.x, y: pt.y } });
      fxFrom(w, 'zap', cx, cy, pt);
    });
    if (b.action === 'arms') {
      halt(b);
      blades(w, b, dt);
      return;
    }
    if (b.action === 'armsAim') {
      halt(b);
      b.timer -= dt;
      if (b.timer <= 0) {
        b.action = 'arms';
        m.armT = 0;
        m.armBack = 0;
        for (const q of w.players) delete m[`armHit${q.id}`];
        fx(w, 'arms', b.x, b.y);
      }
      return;
    }
    casting(w, b, dt);
    hiveDoor(w, b);
    m.wake ??= w.time;
    if (b.action === 'idle' && !p.dead && w.time - m.wake > 2 && ready(w, b, 'arms') && dist(b, p) <= HIVE.arms.reach) {
      arm(w, b, 'arms', HIVE.arms.cd * k);
      aimArms(w, b, p);
      return;
    }
    steer(w, b, p.x, p.y, pace(b, hive), dt, 3.2);
  },
  hurt(w, b, dmg) {
    if (!b.parts?.some((pt) => pt.guard && !pt.dead)) return dmg;
    // Its pillars still stand: no harm done, but its door opens to let out chargers (owner, 2026-12-20), unless it is
    // doing so already.
    const m = mem(b);
    if (m.doorAt === undefined) {
      m.doorAt = w.time;
      m.doorOut = 0;
      fx(w, 'hiveBots', b.x, b.y + half(b));
    }
    return 0;
  },
  partBroken(w, b, pt) {
    // A pillar down shows its coil, which strikes soon after.
    fx(w, 'pillar', pt.x, pt.y);
    const i = b.parts!.indexOf(pt);
    mem(b)[`coil${i}`] = w.time + 1.2;
  },
};

/** Seconds the door takes from opening to shut. */
export const HIVE_DOOR_TIME = HIVE.guarded.open + HIVE.guarded.n * HIVE.guarded.every + HIVE.guarded.close;

/**
 * Its door at work: open, a charger out each half second once it is, three in all, shut. Each one steps out of the
 * doorway onto the cell in front of it (the nearest open one, if that's blocked).
 */
function hiveDoor(w: World, b: BossState): void {
  const m = mem(b);
  if (m.doorAt === undefined) return;
  const g = HIVE.guarded;
  const t = w.time - m.doorAt;
  const due = t < g.open ? 0 : Math.min(g.n, Math.floor((t - g.open) / g.every + 1e-6) + 1);
  while ((m.doorOut ?? 0) < due) {
    m.doorOut = (m.doorOut ?? 0) + 1;
    if (w.robots.filter((r) => r.state !== 'dying').length >= 14) continue;
    const ex = Math.round(b.x);
    const ey = Math.round(b.y + half(b) + 0.5);
    const spot = nearestCell(w, ex, ey, (x, y) => !isWall(w, x, y) && !isSoft(w, x, y) && !bombAt(w, x, y) &&
      (Math.abs(x - b.x) >= half(b) + 0.5 || Math.abs(y - b.y) >= half(b) + 0.5));
    if (!spot) continue;
    const r = makeRobot(w, g.kind, spot[0], spot[1], true);
    r.meleeCd = 1;
    r.dir = 2;
    // Straight out of the doorway: it starts in it and walks the rest of the way.
    if (spot[0] === ex && spot[1] === ey) r.y = ey - 0.7;
    w.robots.push(r);
  }
  if (t >= HIVE_DOOR_TIME) {
    delete m.doorAt;
    delete m.doorOut;
  }
}

/**
 * Five arms at you along five lines, two lines either side of yours, from its near side: each blade's path runs to
 * the first steel or its reach, warned first (owner: like a charge).
 */
function aimArms(w: World, b: BossState, p: Player): void {
  const m = mem(b);
  const dx = p.x - b.x;
  const dy = p.y - b.y;
  const d: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
  const horiz = d === 1 || d === 3;
  const s = d === 1 || d === 2 ? 1 : -1;
  const b0 = Math.round((horiz ? b.y : b.x) - 0.5) - 1;
  const mid = Math.max(b0, Math.min(b0 + 3, Math.round(horiz ? p.y : p.x)));
  const edge = Math.round((horiz ? b.x : b.y) - 0.5) + (s > 0 ? 3 : -2);
  m.armD = d;
  m.armEdge = edge;
  const cells: Cell[] = [];
  for (let k = 0; k < 5; k++) {
    const line = mid - 2 + k;
    const n = horiz ? w.H : w.W;
    let len = 0;
    if (line >= 1 && line <= n - 2) {
      for (let a = edge; len < HIVE.arms.reach; a += s) {
        const [x, y] = horiz ? [a, line] : [line, a];
        if (!inside(w, x, y) || isWall(w, x, y)) break;
        cells.push({ x, y });
        len++;
      }
    }
    m[`armL${k}`] = line;
    m[`armN${k}`] = len;
  }
  telegraph(w, cells, HIVE.arms.warn, 0, 'blade');
  b.action = 'armsAim';
  b.timer = HIVE.arms.warn;
  fx(w, 'chargeAim', b.x, b.y);
}

/** The blades out along their lines (tearing the floor), then the arms back in. */
function blades(w: World, b: BossState, dt: number): void {
  const m = mem(b);
  const d = m.armD as Dir;
  const horiz = d === 1 || d === 3;
  const s = d === 1 || d === 2 ? 1 : -1;
  if (m.armBack) {
    m.armBack += dt;
    // Coming back in, the blades hurt whoever they missed on the way out.
    for (let k = 0; k < 5; k++) {
      const n = m[`armN${k}`] ?? 0;
      if (n <= 0) continue;
      const tip = m.armEdge! + s * (Math.max(0, n - m.armBack * HIVE.arms.back) - 0.5);
      bladeHit(w, b, horiz, m[`armL${k}`]!, tip);
    }
    const out = Math.max(...[0, 1, 2, 3, 4].map((k) => m[`armN${k}`] ?? 0));
    if (out - m.armBack * HIVE.arms.back <= 0) {
      b.action = 'cast';
      b.timer = 0.6;
      // In: the floor they tore opens, all of it at once, closing together.
      const tr = w.hazards.trench ? new Float32Array(w.hazards.trench) : new Float32Array(w.W * w.H);
      for (let k = 0; k < 5; k++) {
        const n = m[`armN${k}`] ?? 0;
        for (let c = 0; c < n; c++) {
          const a = m.armEdge! + s * c;
          const [x, y] = horiz ? [a, m[`armL${k}`]!] : [m[`armL${k}`]!, a];
          if (w.tiles[y * w.W + x] === Tile.Floor) tr[y * w.W + x] = HIVE.arms.trench;
        }
      }
      w.hazards.trench = tr;
      fx(w, 'trench', b.x, b.y);
    }
    return;
  }
  const before = (m.armT ?? 0) * HIVE.arms.v;
  m.armT = (m.armT ?? 0) + dt;
  const at = m.armT * HIVE.arms.v;
  let running = false;
  for (let k = 0; k < 5; k++) {
    const n = m[`armN${k}`] ?? 0;
    const line = m[`armL${k}`]!;
    if (n <= 0) continue;
    if (at < n) running = true;
    // The cells its blade passed this step: a brick in the way is shredded, a bomb set off (the trench comes later).
    for (let c = Math.floor(before); c < Math.min(n, Math.floor(at) + 1); c++) {
      const a = m.armEdge! + s * c;
      const [x, y] = horiz ? [a, line] : [line, a];
      if (isSoft(w, x, y)) breakBrick(w, x, y);
      for (const bm of w.bombs) if (Math.round(bm.x) === x && Math.round(bm.y) === y) bm.fuse = Math.min(bm.fuse, 0);
    }
    // The blade itself.
    bladeHit(w, b, horiz, line, m.armEdge! + s * (Math.min(n, at) - 0.5));
  }
  if (!running) m.armBack = 1e-6;
}

/** A blade at `tip` along its line: it hurts a cadet it meets, once an attack (out or back). */
function bladeHit(w: World, b: BossState, horiz: boolean, line: number, tip: number): void {
  const m = mem(b);
  for (const q of w.players) {
    if (q.dead || q.won || m[`armHit${q.id}`]) continue;
    const along = horiz ? q.x : q.y;
    const perp = horiz ? q.y : q.x;
    if (Math.abs(perp - line) < 0.55 && Math.abs(along - tip) < 0.75) {
      m[`armHit${q.id}`] = 1;
      damagePlayer(w, Math.round(b.power * HIVE.arms.dmg), b.name, 'kinetic', q);
    }
  }
}

// ---- 13. Solar Tyrant ------------------------------------------------------------------------------------------

/**
 * The Solar Tyrant (owner, 2026-12-18): a nova of eight beams of fire in eight directions, warned, leaving burning
 * fire where they reach. Every 5 to 10 s it lights up and marks everything it can see: 3 s later all of it burns, and
 * any cadet still in its sight dies (only steel hides you; no fire left). It has two stars: blue, when bombs hurt it,
 * and yellow, when bombs heal it as much as they would have hurt. Enraged, everything comes sooner.
 */
export const SOLAR = {
  speed: 1.3,
  nova: { cd: 4.5, cdRage: 3.2, warn: 1, reach: 14, dmg: 1.5 },
  flare: { min: 5, max: 10, minRage: 4, maxRage: 7, warn: 3 },
  // Swapping sooner (owner, 2026-12-19: too long spent waiting it out; it was 8 s blue, 6 s yellow).
  star: { blue: 6, yellow: 3 },
} as const;

/** The eight beams' cells: straight out along its two lanes each way, and diagonally from each corner. */
function novaCells(w: World, b: BossState): FlameCell[] {
  const out: FlameCell[] = [];
  const seen = new Set<number>();
  const ray = (x0: number, y0: number, sx: number, sy: number, part: 'h' | 'v', dir: Dir | -1, ang?: number) => {
    const run: FlameCell[] = [];
    for (let k = 0; k < SOLAR.nova.reach; k++) {
      const x = x0 + sx * k;
      const y = y0 + sy * k;
      if (!inside(w, x, y) || isWall(w, x, y)) break;
      const i = y * w.W + x;
      if (!seen.has(i)) run.push({ x, y, part, end: false, dir, dist: k + 1, ...(ang !== undefined ? { ang } : {}) });
      seen.add(i);
      // A brick stops it, burnt (as a bomb's flames).
      if (isSoft(w, x, y)) break;
    }
    if (run.length) run[run.length - 1]!.end = true;
    out.push(...run);
  };
  const x0 = Math.round(b.x - 0.5);
  const y0 = Math.round(b.y - 0.5);
  for (const l of [y0, y0 + 1]) {
    ray(x0 + 2, l, 1, 0, 'h', 1);
    ray(x0 - 1, l, -1, 0, 'h', 3);
  }
  for (const l of [x0, x0 + 1]) {
    ray(l, y0 + 2, 0, 1, 'v', 2);
    ray(l, y0 - 1, 0, -1, 'v', 0);
  }
  ray(x0 + 2, y0 - 1, 1, -1, 'h', -1, -45);
  ray(x0 + 2, y0 + 2, 1, 1, 'h', -1, 45);
  ray(x0 - 1, y0 + 2, -1, 1, 'h', -1, 135);
  ray(x0 - 1, y0 - 1, -1, -1, 'h', -1, -135);
  return out;
}

/** Everything it can see from its middle across the screen (steel hides; nothing else does). */
function sunlit(w: World, b: BossState): Cell[] {
  const out: Cell[] = [];
  for (let y = 1; y < w.H - 1; y++) {
    for (let x = 1; x < w.W - 1; x++) {
      if (Math.abs(x - b.x) > SCREEN_TILES / 2 || isWall(w, x, y)) continue;
      if (lineOfSight(w, b.x, b.y, x, y, false)) out.push({ x, y });
    }
  }
  return out;
}

const solar: Brain = {
  speed: SOLAR.speed,
  update(w, b, p, dt) {
    const m = mem(b);
    m.wake ??= w.time;
    m.starAt ??= w.time + SOLAR.star.blue;
    m.flareAt ??= w.time + w.rng.range(SOLAR.flare.min, SOLAR.flare.max);
    // Its stars: blue (hurt by bombs), then yellow (healed by them), and so on.
    if (w.time >= m.starAt) {
      m.star = m.star ? 0 : 1;
      m.starAt = w.time + (m.star ? SOLAR.star.yellow : SOLAR.star.blue);
      fx(w, m.star ? 'yellow' : 'blue', b.x, b.y);
    }
    // The nova's beams go off when their warning is over: real fire, leaving fire behind.
    if (m.novaAt && w.time >= m.novaAt) {
      m.novaAt = 0;
      const cells = novaCells(w, b);
      const ex: Explosion = {
        id: w.nextId++, x: b.x, y: b.y, damage: Math.round(b.power * SOLAR.nova.dmg), owner: 'boss', golden: false, t: FLAME_LIFE, life: FLAME_LIFE,
        cells, hit: new Set(), playerHit: false, bossLinger: true, tone: 'sun',
      };
      w.explosions.push(ex);
      w.events.push({ e: 'explode', id: ex.id, x: Math.round(b.x), y: Math.round(b.y), golden: false, size: cells.length, owner: 'boss' });
      for (const c of cells) if (isSoft(w, c.x, c.y)) breakBrick(w, c.x, c.y);
      fx(w, 'nova8', b.x, b.y);
    }
    if (b.action === 'flare') {
      halt(b);
      b.timer -= dt;
      if (b.timer <= 0) {
        b.action = 'cast';
        b.timer = 0.6;
        fx(w, 'sunburn', b.x, b.y);
        // Its flare blasts flames over everything it marked (owner, 2026-12-19), as its nova does (no fire left).
        const tg = w.telegraphs.find((t) => t.style === 'sun');
        const cells: FlameCell[] = (tg?.cells ?? sunlit(w, b)).map((c) => ({ x: c.x, y: c.y, part: 'c', end: false, dir: -1, dist: Math.hypot(c.x - b.x, c.y - b.y) }));
        if (cells.length) {
          const ex: Explosion = {
            id: w.nextId++, x: b.x, y: b.y, damage: Math.round(b.power * SOLAR.nova.dmg), owner: 'boss', golden: false, t: FLAME_LIFE, life: FLAME_LIFE,
            cells, hit: new Set(), playerHit: false, tone: 'sun',
          };
          w.explosions.push(ex);
          w.events.push({ e: 'explode', id: ex.id, x: Math.round(b.x), y: Math.round(b.y), golden: false, size: cells.length, owner: 'boss' });
          for (const c of cells) if (isSoft(w, c.x, c.y)) breakBrick(w, c.x, c.y);
        }
      }
      return;
    }
    casting(w, b, dt);
    if (b.action === 'idle' && !p.dead) {
      if (w.time >= m.flareAt && !m.novaAt) {
        // It lights up: everything in its sight is marked, and burns in 3 s.
        m.flareAt = w.time + (b.enraged ? w.rng.range(SOLAR.flare.minRage, SOLAR.flare.maxRage) : w.rng.range(SOLAR.flare.min, SOLAR.flare.max));
        b.action = 'flare';
        b.timer = SOLAR.flare.warn;
        halt(b);
        telegraph(w, sunlit(w, b), SOLAR.flare.warn, 0, 'sun', { lethal: true });
        fx(w, 'flare', b.x, b.y);
        return;
      }
      if (ready(w, b, 'nova') && w.time - m.wake > 1.2 && w.time < m.flareAt - SOLAR.nova.warn - 0.3) {
        arm(w, b, 'nova', rage(b, SOLAR.nova.cd, SOLAR.nova.cdRage));
        m.novaAt = w.time + SOLAR.nova.warn;
        telegraph(w, novaCells(w, b), SOLAR.nova.warn, 0, 'solar');
        b.action = 'cast';
        b.timer = SOLAR.nova.warn;
        fx(w, 'laser', b.x, b.y);
      }
    }
    const g = keepAway(w, b, p, 6);
    steer(w, b, g.x, g.y, pace(b, solar) * (b.action === 'cast' ? 0 : 1), dt);
  },
  hurt(w, b, dmg) {
    const m = mem(b);
    if (!m.star) return dmg;
    // The yellow star: bombs heal it as much as they'd have hurt it (owner).
    b.hp = Math.min(b.maxHp, b.hp + Math.round(dmg));
    if ((m.healFx ?? -9) < w.time - 0.3) {
      m.healFx = w.time;
      fx(w, 'heal', b.x, b.y);
    }
    return 0;
  },
};

// ---- 14. Void Reaper -------------------------------------------------------------------------------------------

/**
 * The Void Reaper (owner, 2026-12-18): every 8 s it teleports right by you, raises its scythe for a second and swings
 * it all the way round: every cadet within 2 cells dies. Every 30 s it hops about near you five times, leaving a black
 * bomb wherever it lands: endless reach, a normal fuse, and its flames kill outright. At half HP it appears behind you
 * and sends you to the spirit realm: no walls at all, steel neither, no robots, and the void bots of a broken cursed
 * portal after you. Beat them all and you're back where you were; it is stunned for 3 s and at exactly half HP. When
 * it would die, it does it all again; beat the void bots that time, and it dies.
 */
export const REAPER = {
  speed: 1.5,
  scythe: { cd: 8, warn: 1, r: 2.6, swing: 0.45, near: 1.9 },
  // Owner, 2026-12-19: every 20 s (was 30), two more bombs in the same time (seven, 0.55 s a hop for five before).
  chaos: { first: 20, cd: 20, n: 7, gap: (5 * 0.55) / 7 },
  tp: { out: 0.35, in: 0.3 },
  /**
   * Behind you it cuts `cut` seconds after it appears; then the cadets power down for `down` seconds, everything else
   * held still, before the spirit realm (owner, 2026-12-23: "there should be a 1-2 seconds downtime").
   */
  reap: { cut: 0.3, down: 2 },
  realm: { stun: 3, spawn: 0.25, first: 1.2, pause: 1 },
  /** Harmless to touch for this long after it appears by you (owner, 2026-12-19). */
  safe: 1,
} as const;

/**
 * Where in the level it may appear: anywhere its body fits inside the outer walls (owner, 2026-12-19: its jumps to
 * you failed when you were out of its arena, which used to bound them).
 */
function reach(w: World, b: BossState): { x0: number; x1: number; y0: number; y1: number } {
  const h = half(b);
  return { x0: 0.5 + h, x1: w.W - 1.5 - h, y0: 0.5 + h, y1: w.H - 1.5 - h };
}

/**
 * A spot `d` tiles from the cadet for it to appear at: its body in the level, best on open floor (so a black bomb has
 * somewhere to go), clear of the cadet.
 */
function nearCadet(w: World, b: BossState, p: Player, d: number): { x: number; y: number } {
  const bd = reach(w, b);
  const h = half(b);
  let best: { x: number; y: number } | null = null;
  let bestScore = -1;
  for (let t = 0; t < 32; t++) {
    const a = w.rng.range(0, Math.PI * 2);
    const x = Math.round(p.x + Math.cos(a) * d - 0.5) + 0.5;
    const y = Math.round(p.y + Math.sin(a) * d - 0.5) + 0.5;
    if (x < bd.x0 || x > bd.x1 || y < bd.y0 || y > bd.y1) continue;
    if (Math.abs(p.x - x) < h + 0.45 && Math.abs(p.y - y) < h + 0.45) continue;
    const cells = bodyCells({ ...b, x, y });
    const open = cells.filter((c) => w.tiles[c.y * w.W + c.x] === Tile.Floor).length;
    if (open > bestScore) {
      best = { x, y };
      bestScore = open;
      if (open === cells.length) break;
    }
  }
  if (best) return best;
  return { x: Math.max(bd.x0, Math.min(bd.x1, Math.round(p.x) + 1.5)), y: Math.max(bd.y0, Math.min(bd.y1, Math.round(p.y) + 0.5)) };
}

/** Behind the cadet: the side they face away from, its body right against them. */
function behind(w: World, b: BossState, p: Player): { x: number; y: number } {
  const bd = reach(w, b);
  const d = p.facing;
  const x = Math.round(p.x - DX[d]! * 1.5 - 0.5) + 0.5;
  const y = Math.round(p.y - DY[d]! * 1.5 - 0.5) + 0.5;
  return { x: Math.max(bd.x0, Math.min(bd.x1, x)), y: Math.max(bd.y0, Math.min(bd.y1, y)) };
}

const reaper: Brain = {
  speed: REAPER.speed,
  update(w, b, p, dt) {
    const m = mem(b);
    m.wake ??= w.time;
    m.scytheAt ??= w.time + 3;
    m.chaosAt ??= w.time + REAPER.chaos.first;
    // Back from the realm, the moment's stillness over: now it reels.
    if (m.stunFx) {
      m.stunFx = 0;
      fx(w, 'stun', b.x, b.y);
    }
    if (b.realm) {
      realmTurn(w, b, dt);
      return;
    }
    switch (b.action) {
      case 'tpOut':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) {
          b.x = m.tx!;
          b.y = m.ty!;
          b.gx = b.x;
          b.gy = b.y;
          b.visible = true;
          b.action = 'tpIn';
          b.timer = REAPER.tp.in;
          m.safeUntil = w.time + REAPER.safe;
          fx(w, 'tpIn', b.x, b.y);
          // A hop of its chaos leaves a black bomb where it lands; they all start ticking with the last one down
          // (owner, 2026-12-19: so they go off together).
          if (m.drop) {
            m.drop = 0;
            blackBomb(w, b);
            if (!(m.hops! > 0)) lightBlackBombs(w);
          }
        }
        return;
      case 'tpIn':
        halt(b);
        b.timer -= dt;
        if (b.timer > 0) return;
        if (m.next === 1) {
          // The scythe up: everyone within 2 cells has a second.
          b.action = 'raise';
          b.timer = REAPER.scythe.warn;
          telegraph(w, circleCells(w, b, REAPER.scythe.r), REAPER.scythe.warn, 0, 'scythe', { lethal: true });
          fx(w, 'reapWarn', b.x, b.y);
        } else if (m.next === 2 && m.hops! > 0) {
          hop(w, b, p, 2);
        } else if (m.next === 3) {
          b.action = 'reap';
          b.timer = REAPER.reap.cut + REAPER.reap.down;
          m.cut = 0;
          fx(w, 'behind', b.x, b.y);
        } else b.action = 'idle';
        return;
      case 'raise':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) {
          b.action = 'swing';
          b.timer = REAPER.scythe.swing;
          fx(w, 'reap', b.x, b.y);
        }
        return;
      case 'swing':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) b.action = 'idle';
        return;
      case 'reap':
        // Behind you: the cut, the cadets powering down, and the spirit realm.
        reapTurn(w, b, dt);
        return;
      case 'stun':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) {
          b.action = 'idle';
          // Still on its way to the second realm if that blow came while it was stunned.
          b.invulnerable = !!m.realmRound;
        }
        return;
      default:
        break;
    }
    casting(w, b, dt);
    // A chaos cut short (the realm came first): its black bombs start ticking anyway.
    if (!(m.hops! > 0)) lightBlackBombs(w);
    if (b.action === 'idle' && !p.dead) {
      if (m.realmRound) {
        // Half its HP gone (or it would die): behind you.
        const at = behind(w, b, p);
        startTp(w, b, at, 3);
        b.invulnerable = true;
        return;
      }
      if (w.time >= m.chaosAt) {
        m.chaosAt = w.time + REAPER.chaos.cd;
        m.hops = REAPER.chaos.n;
        fx(w, 'chaos', b.x, b.y);
        hop(w, b, p, 2);
        return;
      }
      if (w.time >= m.scytheAt) {
        m.scytheAt = w.time + REAPER.scythe.cd;
        startTp(w, b, nearCadet(w, b, p, REAPER.scythe.near), 1);
        return;
      }
    }
    steer(w, b, p.x, p.y, pace(b, reaper), dt, 2.4);
  },
  hurt(w, b, dmg) {
    const m = mem(b);
    if (b.realm || m.realmRound || b.invulnerable) return 0;
    // At half HP the first realm (owner); when it would die, the second.
    if (!m.realm1 && b.hp - dmg <= b.maxHp / 2) {
      m.realm1 = 1;
      m.realmRound = 1;
      b.invulnerable = true;
      b.hp = Math.max(1, Math.round(b.hp - dmg));
      b.enraged = true;
      b.phase = 2;
      w.events.push({ e: 'bossEnrage' });
      w.events.push({ e: 'bossHurt', dmg: Math.round(dmg) });
      return 0;
    }
    if (m.realm1 && !m.realm2 && b.hp - dmg <= 0) {
      m.realm2 = 1;
      m.realmRound = 2;
      b.invulnerable = true;
      b.hp = 1;
      w.events.push({ e: 'bossHurt', dmg: Math.round(dmg) });
      return 0;
    }
    return dmg;
  },
  touch(b, w) {
    const m = mem(b);
    // Not as it cuts you, not for a second after appearing by you, nor all through its chaos of hops (owner,
    // 2026-12-19: no touch and no knockback then).
    return !(b.action === 'reap' || w.time < (m.safeUntil ?? 0) || (m.hops ?? 0) > 0);
  },
};

/** Its black bombs waiting for the last one: they start their fuse now, together. */
function lightBlackBombs(w: World): void {
  for (const bm of w.bombs) if (bm.bossVoid && bm.fuse === Infinity) bm.fuse = bm.maxFuse;
}

/** Out of sight now, in at `to` a moment later; `next` says what it does then (1 scythe, 2 another hop, 3 the reap). */
function startTp(w: World, b: BossState, to: { x: number; y: number }, next: number): void {
  const m = mem(b);
  m.tx = to.x;
  m.ty = to.y;
  m.next = next;
  b.action = 'tpOut';
  b.timer = next === 2 ? REAPER.chaos.gap / 2 : REAPER.tp.out;
  b.visible = false;
  fx(w, 'tpOut', b.x, b.y);
}

/** One hop of its chaos, landing near the cadet. */
function hop(w: World, b: BossState, p: Player, next: number): void {
  const m = mem(b);
  m.hops = (m.hops ?? 1) - 1;
  startTp(w, b, nearCadet(w, b, p, w.rng.range(2.5, 4.5)), m.hops! > 0 ? next : 0);
  m.drop = 1;
  b.timer = REAPER.chaos.gap / 2;
  if (m.hops! <= 0) m.next = 0;
}

/** A black bomb on the free cell of its body nearest the cadet. */
function blackBomb(w: World, b: BossState): void {
  const p = nearestPlayer(w, b.x, b.y);
  const cells = bodyCells(b).filter((c) => w.tiles[c.y * w.W + c.x] === Tile.Floor && !bombAt(w, c.x, c.y) &&
    !w.players.some((q) => !q.dead && Math.round(q.x) === c.x && Math.round(q.y) === c.y));
  cells.sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y));
  const c = cells[0];
  if (!c) return;
  // Not ticking until the last of the chaos is down (lightBlackBombs).
  w.bombs.push({
    id: w.nextId++, x: c.x, y: c.y, fuse: Infinity, maxFuse: FUSE, kind: 'boss', golden: false, range: 1, damage: Math.round(b.power * 2),
    owner: 'boss', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0, bossVoid: true,
  });
  w.events.push({ e: 'bomb', x: c.x, y: c.y, kind: 'boss' });
  // Its whoosh, once for every bomb (owner, 2026-12-23).
  fx(w, 'chaosBomb', c.x, c.y);
}

/** Behind the cadets: the cut lands (its slash on every cadet), they power down, and once that is over, the realm. */
function reapTurn(w: World, b: BossState, dt: number): void {
  const m = mem(b);
  halt(b);
  b.timer -= dt;
  if (!m.cut && b.timer <= REAPER.reap.down + 1e-9) {
    m.cut = 1;
    for (const q of w.players) {
      q.kbLeft = 0;
      q.moving = false;
      fx(w, 'reap', q.x, q.y);
    }
    fx(w, 'cut', b.x, b.y);
  }
  if (b.timer <= 1e-9) enterRealm(w, b, m.realmRound === 2 ? 2 : 1);
}

/** Seconds since the Void Reaper's cut while the cadets power down from it, or -1. */
export function reapedFor(w: World): number {
  const b = w.boss;
  return b && !b.dead && b.kind === 'reaper' && b.action === 'reap' && b.mem?.cut ? REAPER.reap.down - b.timer : -1;
}

/**
 * The Void Reaper's cut (sim.ts): while the cadets power down from it nothing else moves or hurts anyone, its own bombs
 * neither; only its clock runs, into the realm. False when there is none (or nobody is left standing to be cut).
 */
export function holdForReap(w: World, dt: number): boolean {
  if (reapedFor(w) < 0 || w.players.every((q) => q.dead)) return false;
  w.boss!.anim += dt;
  reapTurn(w, w.boss!, dt);
  return true;
}

/** The cadets cut and gone to the spirit realm: the level is put away and an empty one takes its place. */
function enterRealm(w: World, b: BossState, round: 1 | 2): void {
  const m = mem(b);
  lightBlackBombs(w);
  // The cadets' own bombs are gone as they go (owner, 2026-12-19); the rest wait for them to come back.
  b.realm = {
    round, tiles: new Uint8Array(w.tiles), robots: w.robots, bombs: w.bombs.filter((bm) => bm.owner !== 'player'), pickups: w.pickups,
    lingers: w.lingers, pads: w.hazards.pads, left: CURSE_BOTS, spawnT: REAPER.realm.first, x: b.x, y: b.y,
    from: w.players.map((q) => ({ x: q.x, y: q.y })),
  };
  for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
  w.robots = [];
  w.bombs = [];
  w.pickups = [];
  w.lingers = [];
  // Its teleport pads work in the realm too (owner, 2026-12-19): they stay.
  w.explosions = [];
  w.echoes = [];
  w.projectiles = [];
  w.telegraphs = [];
  delete w.hazards.trench;
  w.fieldT = 0;
  for (const q of w.players) {
    q.kbLeft = 0;
    q.passBombs.clear();
  }
  b.visible = false;
  b.invulnerable = true;
  b.action = 'realm';
  m.realmRound = 0;
  fx(w, 'realm', b.x, b.y);
}

/** In the realm: void bots out of the dark, one every 0.25 s; the last one down, back to the world. */
function realmTurn(w: World, b: BossState, dt: number): void {
  const r = b.realm!;
  if (r.left > 0 && w.players.some((q) => !q.dead)) {
    r.spawnT -= dt;
    if (r.spawnT <= 0) {
      r.spawnT = REAPER.realm.spawn;
      r.left--;
      const p = nearestPlayer(w, b.x, b.y);
      const a = w.rng.range(0, Math.PI * 2);
      const d = w.rng.range(7, 10);
      const x = Math.max(1, Math.min(w.W - 2, Math.round(p.x + Math.cos(a) * d)));
      const y = Math.max(1, Math.min(w.H - 2, Math.round(p.y + Math.sin(a) * d)));
      const bot = makeRobot(w, 'void', x, y, true);
      // As a broken cursed portal's (sim.ts): 80% of the cadet's speed, a few cutting you off, after you from the start.
      bot.speed = w.load.speed * 0.8;
      bot.ai = r.left % 8 === 3 ? 'ambusher' : 'chaser';
      bot.aggro = Infinity;
      bot.meleeCd = 0.4;
      w.robots.push(bot);
      w.events.push({ e: 'voidSpawn', x, y });
    }
    return;
  }
  if (r.left > 0 || w.robots.some((q) => q.state !== 'dying')) return;
  leaveRealm(w, b);
}

/** Back to the world as it was: walls, robots, bombs and all; it is stunned (and at half HP, or dead the second time). */
function leaveRealm(w: World, b: BossState): void {
  const r = b.realm!;
  w.tiles.set(r.tiles);
  w.robots = r.robots;
  w.bombs = r.bombs;
  const free = (x: number, y: number) => w.tiles[y * w.W + x] === Tile.Floor;
  // Scraps won in the realm come back with you, onto the nearest floor.
  for (const pk of w.pickups) {
    if (free(Math.round(pk.x), Math.round(pk.y))) continue;
    const c = nearestCell(w, Math.round(pk.x), Math.round(pk.y), free);
    if (c) [pk.x, pk.y] = c;
  }
  w.pickups = [...r.pickups, ...w.pickups];
  w.lingers = r.lingers;
  w.hazards.pads = r.pads;
  w.explosions = [];
  w.echoes = [];
  w.projectiles = [];
  w.telegraphs = [];
  w.fieldT = 0;
  b.x = r.x;
  b.y = r.y;
  for (const q of w.players) {
    q.passBombs.clear();
    // Back where they went from (owner, 2026-12-19).
    const at = r.from?.[q.id];
    if (at) {
      q.x = at.x;
      q.y = at.y;
    }
    q.kbLeft = 0;
    if (!free(Math.round(q.x), Math.round(q.y))) {
      const c = nearestCell(w, Math.round(q.x), Math.round(q.y), free);
      if (c) [q.x, q.y] = c;
    }
    // On top of the Reaper: it stands two cells further off.
    const h = half(b);
    if (!q.dead && Math.abs(q.x - b.x) < h + 0.45 && Math.abs(q.y - b.y) < h + 0.45) {
      const bd = reach(w, b);
      const dx = b.x - q.x;
      const dy = b.y - q.y;
      const along = Math.abs(dx) >= Math.abs(dy);
      const s = (along ? Math.sign(dx) : Math.sign(dy)) || 1;
      let nx = b.x + (along ? s * 2 : 0);
      let ny = b.y + (along ? 0 : s * 2);
      // Against the level's edge: the other way.
      if (nx < bd.x0 || nx > bd.x1 || ny < bd.y0 || ny > bd.y1) {
        nx = b.x - (along ? s * 2 : 0);
        ny = b.y - (along ? 0 : s * 2);
        if (along && Math.abs(nx - q.x) < h + 0.45) nx = b.x - s * (h + 0.45 + Math.abs(dx) + 2);
        if (!along && Math.abs(ny - q.y) < h + 0.45) ny = b.y - s * (h + 0.45 + Math.abs(dy) + 2);
      }
      b.x = Math.max(bd.x0, Math.min(bd.x1, nx));
      b.y = Math.max(bd.y0, Math.min(bd.y1, ny));
    }
  }
  b.gx = b.x;
  b.gy = b.y;
  // A moment's stillness to see where everything is (owner, 2026-12-19; 2026-12-29: 1 s, the whole
  // picture frozen too, and its stun only starts after it).
  w.pauseT = REAPER.realm.pause;
  b.realm = undefined;
  b.visible = true;
  fx(w, 'realmEnd', b.x, b.y);
  if (r.round === 2) {
    mem(b).die = 1;
    return;
  }
  b.hp = Math.round(b.maxHp / 2);
  b.action = 'stun';
  b.timer = REAPER.realm.stun;
  b.invulnerable = false;
  mem(b).stunFx = 1;
}

// ---- 15. Omega Prime -------------------------------------------------------------------------------------------

/**
 * Omega Prime (owner, 2026-12-18): far bigger than the rest (4x4) and walking in heavy steps; a cadet under a foot
 * when it lands dies. Lasers from its hands at you, on a short clock; now and then a stomp whose shockwave rolls over
 * the whole screen (only steel hides you). It can't be hurt until its weak spots are all destroyed: its wrists (each
 * one down, that arm can reach out to grab you, pull you in and stomp you, after a short warning), its knees (both down:
 * a second pair of legs, far faster, stomping after you) and its head (down: nuclear missiles from afar, falling
 * slowly, killing every cadet within 5 cells). Enraged, everything comes faster.
 */
export const OMEGA = {
  step: { slow: 1.6, fast: 0.55, warn: 0.35 },
  // Both hands fire, turn about (owner, 2026-12-19: twice the shots; each hand once every 2.4 s as before).
  laser: { cd: 1.2, warn: 0.75, hold: 0.3, dmg: 1.2, reach: 22 },
  shock: { cd: 14, first: 8, lift: 1.2, gap: 0.2, reach: SCREEN_TILES * 0.65, dmg: 2.2, near: 3 },
  grab: { cd: 6, reach: 11, v: 14, pull: 9, slam: 0.7 },
  nuke: { cd: 8, fall: 3, r: 5, near: [3, 6] as const },
  partHp: 0.12,
  rage: 0.7,
} as const;

type OmegaSpot = BossPart['kind'];

/**
 * Where each weak spot is from its middle, by the way it faces (owner: four sides; the spots stay on the body): facing
 * us or away, hands out to the sides, knees over the outer feet; side on, both hands reaching forward one above the
 * other, the knees one in front of the other. Its head is always the middle of its top row.
 */
export function omegaLayout(face: Dir): Record<OmegaSpot, { x: number; y: number; hw: number; hh: number }> {
  const one = { hw: 0.5, hh: 0.5 };
  const head = { x: 0, y: -1.5, hw: 1, hh: 0.5 };
  if (face === 0 || face === 2) {
    // From behind, its left hand is on our right.
    const s = face === 2 ? 1 : -1;
    return {
      head, wristL: { x: -2.5 * s, y: -0.5, ...one }, wristR: { x: 2.5 * s, y: -0.5, ...one },
      kneeL: { x: -1.5 * s, y: 0.5, ...one }, kneeR: { x: 1.5 * s, y: 0.5, ...one }, pillar: { x: 0, y: 0, ...one },
    };
  }
  const f = face === 1 ? 1 : -1;
  // Side on: the near hand (its right when facing right) lower, nearer us.
  const near = face === 1 ? 'R' : 'L';
  const far = face === 1 ? 'L' : 'R';
  return {
    head, [`wrist${near}`]: { x: 2.5 * f, y: 0.5, ...one }, [`wrist${far}`]: { x: 2.5 * f, y: -0.5, ...one },
    [`knee${near}`]: { x: 0.5 * f, y: 0.5, ...one }, [`knee${far}`]: { x: -0.5 * f, y: 0.5, ...one }, pillar: { x: 0, y: 0, ...one },
  } as Record<OmegaSpot, { x: number; y: number; hw: number; hh: number }>;
}

const SPOTS: readonly OmegaSpot[] = ['wristL', 'wristR', 'kneeL', 'kneeR', 'head'];

function omegaParts(b: BossState): void {
  const m = mem(b);
  m.face ??= 2;
  const lay = omegaLayout(m.face as Dir);
  if (!b.parts) {
    const hp = Math.round(b.maxHp * OMEGA.partHp);
    b.parts = SPOTS.map((kind) => ({ kind, x: 0, y: 0, hw: lay[kind].hw, hh: lay[kind].hh, hp, maxHp: hp, dead: false, flash: 0, guard: true }));
  }
  for (const pt of b.parts) {
    const o = lay[pt.kind];
    pt.x = b.x + o.x;
    pt.y = b.y + o.y;
    pt.hw = o.hw;
    pt.hh = o.hh;
  }
}

const spot = (b: BossState, k: OmegaSpot) => b.parts?.find((pt) => pt.kind === k);
const down = (b: BossState, k: OmegaSpot) => !!spot(b, k)?.dead;

/** Faces the way it steps, or the cadet (a clear way only, so it doesn't swing about on a diagonal). */
function omegaFace(b: BossState, x: number, y: number): void {
  const m = mem(b);
  const dx = x - b.x;
  const dy = y - b.y;
  const want: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
  const cur = (m.face ?? 2) as Dir;
  const across = want % 2 !== cur % 2;
  if (want !== cur && (!across || Math.max(Math.abs(dx), Math.abs(dy)) > Math.min(Math.abs(dx), Math.abs(dy)) * 1.4)) m.face = want;
}

const omega: Brain = {
  speed: 0.6,
  update(w, b, p, dt) {
    const m = mem(b);
    omegaParts(b);
    m.wake ??= w.time;
    m.shockAt ??= w.time + OMEGA.shock.first;
    const k = b.enraged ? OMEGA.rage : 1;
    // A missile falls once its head is gone; enraged, two (owner, 2026-12-19): one at you, one somewhere about itself.
    if (down(b, 'head') && w.time >= (m.nukeAt ?? 0) && !p.dead) {
      m.nukeAt = w.time + OMEGA.nuke.cd * k;
      const at = [{ x: Math.round(p.x), y: Math.round(p.y) }];
      if (b.enraged) {
        const a = w.rng.range(0, Math.PI * 2);
        const d = w.rng.range(OMEGA.nuke.near[0], OMEGA.nuke.near[1]);
        at.push({ x: Math.max(1, Math.min(w.W - 2, Math.round(b.x + Math.cos(a) * d))), y: Math.max(1, Math.min(w.H - 2, Math.round(b.y + Math.sin(a) * d))) });
      }
      for (const [n, c] of at.entries()) {
        const cells: Cell[] = [];
        for (let y = c.y - OMEGA.nuke.r; y <= c.y + OMEGA.nuke.r; y++) {
          for (let x = c.x - OMEGA.nuke.r; x <= c.x + OMEGA.nuke.r; x++) if (inside(w, x, y) && Math.hypot(x - c.x, y - c.y) <= OMEGA.nuke.r + 0.3) cells.push({ x, y });
        }
        // The pair's second a moment behind the first, as they leave its neck one after the other.
        telegraph(w, cells, OMEGA.nuke.fall + n * 0.28, 0, 'nuke', { lethal: true, knockback: true, kbRadius: OMEGA.nuke.r + 2, kbDist: 2.5 });
        fx(w, 'nuke', c.x, c.y);
      }
      m.nukeN = (m.nukeN ?? 0) + at.length;
    }
    switch (b.action) {
      case 'step':
        stepping(w, b, dt);
        return;
      case 'lift':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) {
          b.action = 'stomp';
          b.timer = 0.6;
          fx(w, 'shock', b.x, b.y + 1.5);
          w.events.push({ e: 'bump', x: b.x, y: b.y });
        }
        return;
      case 'stomp':
      case 'slam':
        halt(b);
        b.timer -= dt;
        if (b.timer <= 0) b.action = 'idle';
        return;
      case 'grab':
        halt(b);
        grabbing(w, b, dt);
        return;
      default:
        break;
    }
    casting(w, b, dt);
    if (b.action !== 'idle' || p.dead) return;
    omegaFace(b, p.x, p.y);
    if (w.time >= m.shockAt && w.time - m.wake > 2) {
      // A leg up, then the stomp: its shockwave rolls over the screen; only steel hides you (owner).
      m.shockAt = w.time + OMEGA.shock.cd * k;
      b.action = 'lift';
      b.timer = OMEGA.shock.lift * (b.enraged ? 0.85 : 1);
      wave(w, b, b.x, b.y + 1.5, b.timer, { gap: OMEGA.shock.gap, reach: OMEGA.shock.reach, dmg: OMEGA.shock.dmg, near: OMEGA.shock.near, sight: true });
      fx(w, 'lift', b.x, b.y);
      return;
    }
    // An arm whose wrist is gone reaches out for you.
    const arms = (['wristL', 'wristR'] as const).filter((s) => down(b, s));
    if (arms.length && ready(w, b, 'grab') && dist(b, p) <= OMEGA.grab.reach && dist(b, p) >= 3) {
      arm(w, b, 'grab', OMEGA.grab.cd * k);
      const s = arms[(m.grabs ?? 0) % arms.length]!;
      m.grabs = (m.grabs ?? 0) + 1;
      const hand = spot(b, s)!;
      m.gSide = s === 'wristL' ? 0 : 1;
      m.gx = hand.x;
      m.gy = hand.y;
      m.gA = Math.atan2(p.y - hand.y, p.x - hand.x);
      m.gLen = 0;
      m.gPhase = 1;
      b.action = 'grab';
      fx(w, 'hookThrow', hand.x, hand.y);
      return;
    }
    if (ready(w, b, 'laser') && w.time - m.wake > 1) {
      arm(w, b, 'laser', OMEGA.laser.cd * k);
      m.hand = m.hand ? 0 : 1;
      const s = m.hand ? 'wristR' : 'wristL';
      const hand = spot(b, s)!;
      const a = Math.atan2(p.y - hand.y, p.x - hand.x);
      const cells = rayCells(w, hand.x, hand.y, a, OMEGA.laser.reach, false);
      telegraph(w, cells, OMEGA.laser.warn, Math.round(b.power * OMEGA.laser.dmg), 'beam', { hold: OMEGA.laser.hold, from: { x: hand.x, y: hand.y } });
      fxFrom(w, 'laser', p.x, p.y, hand);
    }
    if (ready(w, b, 'step')) {
      const fast = down(b, 'kneeL') && down(b, 'kneeR');
      arm(w, b, 'step', (fast ? OMEGA.step.fast : OMEGA.step.slow) * k);
      // Always stomping after you, slowly (owner, 2026-12-19: it used to pace about and wait behind walls); far
      // faster on its second legs.
      startStep(w, b, p.x, p.y, fast);
    }
  },
  hurt(w, b, dmg) {
    if (!b.parts?.some((pt) => pt.guard && !pt.dead)) return dmg;
    const m = mem(b);
    if ((m.immuneFx ?? -9) < w.time - 0.4) {
      m.immuneFx = w.time;
      fx(w, 'immune', b.x, b.y);
    }
    return 0;
  },
  partBroken(w, b, pt) {
    fx(w, 'partBreak', pt.x, pt.y);
    const m = mem(b);
    if (pt.kind === 'head') m.nukeAt = w.time + 2;
    if (pt.kind.startsWith('wrist')) arm(w, b, 'grab', 1.5);
    if (down(b, 'kneeL') && down(b, 'kneeR') && !m.legs) {
      m.legs = 1;
      fx(w, 'step', b.x, b.y);
    }
  },
  touch(b) {
    return b.action !== 'grab' || (b.mem?.gPhase ?? 0) < 2;
  },
};

/** One step a cell towards (gx, gy): the foot comes down where the body will stand, warned. */
function startStep(w: World, b: BossState, gx: number, gy: number, fast: boolean): void {
  const m = mem(b);
  const dx = gx - b.x;
  const dy = gy - b.y;
  if (Math.hypot(dx, dy) < (fast ? 0.6 : 1)) return;
  const bd = bounds(w, b);
  const fits = (dd: Dir) => {
    const x = b.x + DX[dd]!;
    const y = b.y + DY[dd]!;
    return x >= bd.x0 && x <= bd.x1 && y >= bd.y0 && y <= bd.y1;
  };
  // Along the way that gets it there most, or the other way if that's blocked.
  const main: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
  const other: Dir = Math.abs(dx) >= Math.abs(dy) ? (dy > 0 ? 2 : 0) : dx > 0 ? 1 : 3;
  const d = fits(main) ? main : Math.abs(main % 2 ? dy : dx) > 0.5 && fits(other) ? other : null;
  if (d === null) return;
  const tx = b.x + DX[d]!;
  const ty = b.y + DY[d]!;
  omegaFace(b, gx, gy);
  m.sx = b.x;
  m.sy = b.y;
  m.stx = tx;
  m.sty = ty;
  m.foot = m.foot ? 0 : 1;
  const warn = OMEGA.step.warn * (fast ? 0.8 : 1);
  // The feet's row where it lands: under them, a cadet dies (owner).
  const at = { ...b, x: tx, y: ty } as BossState;
  const feet = bodyCells(at).filter((c) => c.y === Math.round(ty - 0.5) + 2);
  telegraph(w, feet, warn, 0, 'foot', { lethal: true, knockback: true, kbRadius: 2.6, kbDist: 1.6 });
  b.action = 'step';
  b.timer = warn;
  m.stepT = warn;
}

function stepping(w: World, b: BossState, dt: number): void {
  const m = mem(b);
  b.timer -= dt;
  const k = 1 - Math.max(0, b.timer) / m.stepT!;
  const prevX = b.x;
  const prevY = b.y;
  b.x = m.sx! + (m.stx! - m.sx!) * k;
  b.y = m.sy! + (m.sty! - m.sy!) * k;
  b.vx = (b.x - prevX) / Math.max(dt, 1e-6);
  b.vy = (b.y - prevY) / Math.max(dt, 1e-6);
  if (b.timer > 0) return;
  b.x = m.stx!;
  b.y = m.sty!;
  halt(b);
  b.action = 'idle';
  fx(w, 'footfall', b.x, b.y + 1.5);
  w.events.push({ e: 'bump', x: b.x, y: b.y + 1.5 });
}

/** An arm out at the cadet: caught, they're pulled to its feet and stomped after a short warning (owner). */
function grabbing(w: World, b: BossState, dt: number): void {
  const m = mem(b);
  const p = w.players[m.gPid ?? -1];
  if (m.gPhase === 1) {
    m.gLen = (m.gLen ?? 0) + OMEGA.grab.v * dt;
    const cx = m.gx! + Math.cos(m.gA!) * m.gLen;
    const cy = m.gy! + Math.sin(m.gA!) * m.gLen;
    const hit = w.players.find((q) => !q.dead && !q.won && Math.hypot(q.x - cx, q.y - cy) < 0.65);
    if (hit) {
      m.gPhase = 2;
      m.gPid = hit.id;
      hit.kbLeft = 0;
      fx(w, 'grab', hit.x, hit.y);
      return;
    }
    const tx = Math.round(cx);
    const ty = Math.round(cy);
    if (m.gLen >= OMEGA.grab.reach || !inside(w, tx, ty) || isWall(w, tx, ty) || isSoft(w, tx, ty)) m.gPhase = 3;
    return;
  }
  if (m.gPhase === 3) {
    m.gLen = Math.max(0, m.gLen! - OMEGA.grab.v * 1.6 * dt);
    if (m.gLen <= 0) {
      m.gPhase = 0;
      b.action = 'idle';
    }
    return;
  }
  if (m.gPhase === 2) {
    // Pulled to just before its feet.
    if (!p || p.dead) {
      m.gPhase = 3;
      return;
    }
    const tx = Math.round(b.x - 0.5) + 0.5 + ((m.face ?? 2) % 2 ? DX[m.face as Dir]! * 2.5 : 0);
    const ty = Math.round(b.y - 0.5) + ((m.face ?? 2) % 2 ? 1 : 3);
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    const s = OMEGA.grab.pull * dt;
    p.kbLeft = 0;
    p.mvx = 0;
    p.mvy = 0;
    if (d > s) {
      p.x += (dx / d) * s;
      p.y += (dy / d) * s;
      const hand = spot(b, m.gSide ? 'wristR' : 'wristL')!;
      m.gx = hand.x;
      m.gy = hand.y;
      m.gA = Math.atan2(p.y - m.gy, p.x - m.gx);
      m.gLen = Math.hypot(p.x - m.gx, p.y - m.gy);
      return;
    }
    p.x = Math.round(tx);
    p.y = Math.round(ty);
    if (!inside(w, p.x, p.y) || isWall(w, p.x, p.y)) {
      const c = nearestCell(w, Math.round(p.x), Math.round(p.y), (x, y) => !isWall(w, x, y) && !isSoft(w, x, y));
      if (c) [p.x, p.y] = c;
    }
    // Let go, and the foot comes down on you: a short warning (owner).
    const cells = [{ x: p.x, y: p.y }, { x: p.x + 1, y: p.y }, { x: p.x - 1, y: p.y }, { x: p.x, y: p.y + 1 }, { x: p.x, y: p.y - 1 }];
    telegraph(w, cells.filter((c) => inside(w, c.x, c.y)), OMEGA.grab.slam, 0, 'foot', { lethal: true });
    m.gPhase = 0;
    m.gLen = 0;
    b.action = 'slam';
    b.timer = OMEGA.grab.slam + 0.3;
    fx(w, 'lift', b.x, b.y);
  }
}

export const BRAINS2: Partial<Record<BossKind, Brain>> = { hydra, hive, solar, reaper, omega };
