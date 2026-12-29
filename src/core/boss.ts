// Bosses: hovering 2x2 machines. The first ten (levels 10 to 100) are each their own fight (bossBrains.ts, owner
// 2026-12-18); the rest are built from a shared attack toolkit here. Every boss enrages at 50%.
import { breakBrick } from './bombs';
import { type Brain, BRAINS, ENGAGE, FLICKER, flickerCatch, type HurtSource, landLob } from './bossBrains';
import { BRAINS2 } from './bossBrains2';
import { floorNear, half, shoot, telegraph } from './bossKit';
import { damagePlayer, killPlayer, knockPlayer, nearestPlayer, powerSpot, hurtsAt, spawnPickup } from './combat';
import { bossName } from './levels';
import { isSoft, isWall, lineOfSight, nearestCell } from './physics';
import { bossGold, SPECIAL_NUMBERS } from './progress';
import { inView, makeRobot } from './robots';
import { DX, DY, type BossKind, type Dir, type RobotKind, Tile } from './types';
import type { BossPart, BossState, FlameCell, Telegraph, World } from './world';

/** A boss's own brain, if it has one (every boss up to level 150 now: owner, 2026-12-18). */
export function brainOf(k: BossKind): Brain | undefined {
  return BRAINS[k] ?? BRAINS2[k];
}

/** Cells to a side (owner, 2026-12-18: the Nano Hive is 4x4, and Omega Prime "needs to be way bigger"). */
/** Bodies bigger than 2x2: the Leviathan 3x3 (owner, 2026-12-19), the Hive and Omega 4x4. */
const SIZES: Partial<Record<BossKind, number>> = { leviathan: 3, hive: 4, omega: 4 };

type Attack =
  | { a: 'stomp'; w: number; cd: number }
  | { a: 'summon'; w: number; cd: number; kind: RobotKind | RobotKind[]; n: number }
  | { a: 'aimed'; w: number; cd: number; n: number; spread: number; bursts?: number; style?: 'bolt' | 'orb' | 'shard' | 'spark' }
  | { a: 'ring'; w: number; cd: number; n: number; style?: 'bolt' | 'orb' | 'shard' | 'spark' }
  | { a: 'beams'; w: number; cd: number }
  | { a: 'cross'; w: number; cd: number }
  | { a: 'strike'; w: number; cd: number; n: number; style?: Telegraph['style'] }
  | { a: 'meteor'; w: number; cd: number; n: number }
  | { a: 'crates'; w: number; cd: number; n: number }
  | { a: 'dash'; w: number; cd: number; speed: number }
  | { a: 'teleport'; w: number; cd: number; near: boolean }
  | { a: 'phase'; w: number; cd: number }
  | { a: 'bombs'; w: number; cd: number; n: number; range: number; golden?: boolean }
  | { a: 'heal'; w: number; cd: number }
  | { a: 'spit'; w: number; cd: number; n: number };

export interface BossDef {
  hp: number;
  speed: number;
  /** 'chase' drifts towards the player, 'hover' keeps a distance, 'patrol' sweeps the arena. */
  move: 'chase' | 'hover' | 'patrol';
  think: number;
  attacks: Attack[];
  /** Extra attacks unlocked when enraged. */
  rage: Attack[];
}

export const BOSS_DEFS: Readonly<Record<BossKind, BossDef>> = {
  gearhead: {
    hp: 1, speed: 0.9, move: 'chase', think: 1.6,
    // First boss (owner): no ranged attacks at all, only the stomp and walker summons; enraged it does both more.
    attacks: [{ a: 'stomp', w: 3, cd: 5 }, { a: 'summon', w: 1, cd: 13, kind: 'walker', n: 2 }],
    rage: [{ a: 'stomp', w: 2, cd: 4 }, { a: 'summon', w: 1, cd: 10, kind: 'walker', n: 3 }],
  },
  hauler: {
    hp: 1.05, speed: 1.2, move: 'hover', think: 1.5,
    attacks: [{ a: 'crates', w: 3, cd: 6, n: 6 }, { a: 'dash', w: 2, cd: 7, speed: 10 }, { a: 'summon', w: 1, cd: 14, kind: 'walker', n: 2 }, { a: 'aimed', w: 2, cd: 3, n: 2, spread: 0.12 }],
    rage: [{ a: 'stomp', w: 2, cd: 6 }],
  },
  weaver: {
    hp: 1.05, speed: 1.0, move: 'hover', think: 1.4,
    attacks: [{ a: 'teleport', w: 2, cd: 4.5, near: false }, { a: 'ring', w: 3, cd: 5, n: 10, style: 'orb' }, { a: 'strike', w: 2, cd: 4, n: 4 }],
    rage: [{ a: 'summon', w: 1, cd: 12, kind: 'hunter', n: 2 }],
  },
  flicker: {
    hp: 1.1, speed: 1.1, move: 'hover', think: 1.4,
    attacks: [{ a: 'phase', w: 2, cd: 9 }, { a: 'strike', w: 3, cd: 4, n: 5 }, { a: 'aimed', w: 2, cd: 3, n: 3, spread: 0.2, style: 'spark' }],
    rage: [{ a: 'teleport', w: 2, cd: 5, near: false }],
  },
  prism: {
    hp: 1.1, speed: 0.8, move: 'patrol', think: 1.5,
    attacks: [{ a: 'beams', w: 3, cd: 4 }, { a: 'cross', w: 2, cd: 7 }, { a: 'ring', w: 2, cd: 6, n: 8, style: 'shard' }],
    rage: [{ a: 'summon', w: 1, cd: 12, kind: 'laser', n: 2 }],
  },
  leviathan: {
    // Three times the HP (owner, 2026-12-18: it takes three times the damage while stunned).
    hp: 1.15 * 3, speed: 1.3, move: 'hover', think: 1.4,
    attacks: [{ a: 'dash', w: 3, cd: 5, speed: 11 }, { a: 'strike', w: 2, cd: 5, n: 6, style: 'bubble' }, { a: 'summon', w: 1, cd: 14, kind: 'hunter', n: 2 }],
    rage: [{ a: 'ring', w: 2, cd: 5, n: 10, style: 'orb' }],
  },
  meteor: {
    hp: 1.15, speed: 0.9, move: 'chase', think: 1.5,
    attacks: [{ a: 'meteor', w: 3, cd: 4.5, n: 6 }, { a: 'stomp', w: 2, cd: 6 }, { a: 'summon', w: 1, cd: 14, kind: 'laser', n: 2 }],
    rage: [{ a: 'aimed', w: 2, cd: 3, n: 5, spread: 0.25 }],
  },
  locomotor: {
    hp: 1.2, speed: 1.0, move: 'patrol', think: 1.3,
    attacks: [{ a: 'dash', w: 4, cd: 4, speed: 15 }, { a: 'summon', w: 1, cd: 12, kind: 'charger', n: 2 }, { a: 'aimed', w: 2, cd: 3.5, n: 3, spread: 0.15 }],
    rage: [{ a: 'stomp', w: 2, cd: 6 }],
  },
  sludge: {
    hp: 1.25, speed: 0.8, move: 'chase', think: 1.4,
    attacks: [{ a: 'spit', w: 3, cd: 3.5, n: 5 }, { a: 'stomp', w: 2, cd: 6 }, { a: 'summon', w: 1, cd: 14, kind: 'splitter', n: 1 }],
    rage: [{ a: 'ring', w: 2, cd: 5, n: 10, style: 'orb' }],
  },
  inferno: {
    hp: 1.25, speed: 1.0, move: 'hover', think: 1.4,
    attacks: [{ a: 'bombs', w: 3, cd: 5, n: 5, range: 3 }, { a: 'cross', w: 2, cd: 6 }, { a: 'ring', w: 2, cd: 5, n: 12, style: 'spark' }],
    rage: [{ a: 'summon', w: 1, cd: 12, kind: 'hunter', n: 2 }],
  },
  // Bosses 11 to 15 fight their own way (bossBrains2.ts, owner 2026-12-18): no moves from the old toolkit.
  hydra: { hp: 1.3, speed: 0.9, move: 'patrol', think: 1.3, attacks: [], rage: [] },
  hive: { hp: 1.35, speed: 1.0, move: 'hover', think: 1.4, attacks: [], rage: [] },
  solar: { hp: 1.4, speed: 0.9, move: 'hover', think: 1.4, attacks: [], rage: [] },
  reaper: { hp: 1.45, speed: 1.4, move: 'chase', think: 1.2, attacks: [], rage: [] },
  omega: { hp: 1.6, speed: 1.1, move: 'hover', think: 1.1, attacks: [], rage: [] },
};

/**
 * A boss's HP before its level and kind. 20% more since flames go on through bombs (owner, 2026-12-17: "buff their HP a
 * bit"): bombs lined up towards a boss now each reach it, where the first one's flames used to stop at the next bomb.
 */
export const BOSS_BASE_HP = 220 * 1.2;
/** Bosses are 50% resistant to Slime Skates' trail (owner, 2026-12-17): it slows them half as much as a robot. */
export const BOSS_SLIME_RESIST = 0.5;

export function createBoss(w: World, kind: BossKind, x: number, y: number, arenaX: number): BossState {
  const def = BOSS_DEFS[kind];
  const idx = w.info.bossIndex;
  // Bosses grow 5% of base per level (robots use 7%): fights stay around 8 single hits at level 10 and ~26 at level 150.
  const hp = Math.round(BOSS_BASE_HP * (1 + (w.info.level - 1) * 0.05) * def.hp * (1 + 0.03 * idx));
  const size = SIZES[kind] ?? 2;
  const h = size / 2;
  const mid = size % 2 ? 0 : 0.5;
  return {
    ...(size !== 2 ? { size } : {}),
    // An odd-sized body's middle is a cell's middle; an even one's a cell corner.
    kind, name: bossName(kind), x: x + mid, y: y + mid, hp, maxHp: hp, phase: 1, action: 'idle', timer: 0, cds: {},
    think: 1.5, vx: 0, vy: 0, gx: x + mid, gy: y + mid, flash: 0, invulnerable: false, visible: true, contactCd: 0,
    awake: false, dead: false, anim: 0, dashDir: null, dashSpeed: 0, dashHit: false, hits: new Set(), enraged: false,
    minX: arenaX + 0.5, maxX: w.W - 1.5 - h, power: Math.round(14 * w.info.dmgScale), step: 0,
  };
}

/** Cells covered by the body (2x2, or 4x4 for the big ones). */
export function bossCovers(b: BossState, x: number, y: number): boolean {
  if (!b.visible) return false;
  const h = half(b);
  return Math.abs(x - b.x) < h && Math.abs(y - b.y) < h;
}

/** Is the cell under the boss, or (split) under one of its bots? */
export function bossOnCell(w: World, x: number, y: number): boolean {
  const b = w.boss;
  if (!b || b.dead) return false;
  if (b.bodies) return b.bodies.some((q) => !q.dead && bossCovers(q, x, y));
  return bossCovers(b, x, y);
}

/** Is the cell inside the part? */
export function inPart(pt: BossPart, x: number, y: number): boolean {
  return Math.abs(x - pt.x) < pt.hw && Math.abs(y - pt.y) < pt.hh;
}

/**
 * Flames (a blast, or burning fire) on these cells, reaching the boss: each part they touch, then its body, unless a
 * guarding part still stands over those cells; once split, each of its bots. `seen` keeps one blast from hurting the
 * same thing twice. Returns whether anything of the boss was reached.
 */
export function flameBoss(w: World, cells: readonly { x: number; y: number }[], dmg: number, source: HurtSource, seen?: Set<number>): boolean {
  const b = w.boss;
  if (!b || b.dead) return false;
  const on = (test: (x: number, y: number) => boolean) => cells.some((c) => test(c.x, c.y));
  let any = false;
  if (b.bodies) {
    b.bodies.forEach((q, k) => {
      if (q.dead || seen?.has(-20 - k) || !on((x, y) => bossCovers(q, x, y))) return;
      seen?.add(-20 - k);
      hurtBot(w, b, q, dmg);
      any = true;
    });
    return any;
  }
  if (!b.visible) return false;
  // Guarded as it was when the flames came: the blast that breaks its last pillar hasn't reached the body yet.
  const guarded = !!b.parts?.some((pt) => pt.guard && !pt.dead);
  // The Nano Hive's pillars stand in the flame's way (owner, 2026-12-19): an arm of flame that reaches a standing
  // pillar stops there, so the hive behind it takes nothing.
  cells = shadowed(b, cells);
  b.parts?.forEach((pt, k) => {
    if (pt.dead || seen?.has(-10 - k) || !on((x, y) => inPart(pt, x, y))) return;
    seen?.add(-10 - k);
    hurtPart(w, b, pt, dmg);
    any = true;
  });
  if (seen?.has(-1)) return any;
  const under = (x: number, y: number) => guarded && !!b.parts?.some((pt) => pt.guard && inPart(pt, x, y));
  if (on((x, y) => bossCovers(b, x, y) && !under(x, y))) {
    seen?.add(-1);
    damageBoss(w, dmg, source);
    any = true;
  }
  return any;
}

/** The flame cells left once each arm stops at the first standing pillar it reaches (that pillar's cells kept). */
function shadowed(b: BossState, cells: readonly { x: number; y: number }[]): readonly { x: number; y: number }[] {
  const pillars = b.parts?.filter((pt) => pt.kind === 'pillar' && !pt.dead) ?? [];
  if (!pillars.length) return cells;
  const stop = new Map<number, number>();
  for (const c of cells as readonly Partial<FlameCell>[]) {
    if (c.dir === undefined || c.dir < 0 || c.dist === undefined) continue;
    if (pillars.some((pt) => inPart(pt, c.x!, c.y!))) stop.set(c.dir, Math.min(stop.get(c.dir) ?? Infinity, c.dist));
  }
  if (!stop.size) return cells;
  return (cells as readonly Partial<FlameCell>[]).filter((c) => c.dir === undefined || c.dir < 0 || c.dist === undefined || c.dist <= (stop.get(c.dir) ?? Infinity)) as { x: number; y: number }[];
}

/** A boss that waits (Brain.engage) starts its fight. */
function engageBoss(w: World, b: BossState): void {
  const m = (b.mem ??= {});
  if (m.engaged) return;
  m.engaged = 1;
  w.events.push({ e: 'bossFx', what: 'engage', x: b.x, y: b.y });
}

function hurtPart(w: World, b: BossState, pt: BossPart, dmg: number): void {
  engageBoss(w, b);
  const d = Math.max(1, Math.round(dmg));
  pt.hp -= d;
  pt.flash = 0.15;
  w.events.push({ e: 'bossHurt', dmg: d });
  if (pt.hp > 0) return;
  pt.hp = 0;
  pt.dead = true;
  w.events.push({ e: 'bossFx', what: 'partBreak', x: pt.x, y: pt.y });
  brainOf(b.kind)?.partBroken?.(w, b, pt);
}

/** One of the Hydra's bots hurt: the bar is all three together; the last one down is the boss's death. */
function hurtBot(w: World, b: BossState, q: BossState, dmg: number): void {
  if (q.invulnerable) return;
  engageBoss(w, b);
  const d = Math.max(1, Math.round(dmg));
  q.hp -= d;
  q.flash = 0.15;
  b.flash = 0.15;
  w.events.push({ e: 'bossHurt', dmg: d });
  if (q.hp <= 0) {
    q.hp = 0;
    q.dead = true;
    q.action = 'dead';
    q.timer = 0;
    q.hook = undefined;
    w.events.push({ e: 'bossFx', what: 'botDie', x: q.x, y: q.y });
  }
  b.hp = b.bodies!.reduce((s, o) => s + o.hp, 0);
  if (b.bodies!.every((o) => o.dead)) {
    b.x = q.x;
    b.y = q.y;
    killBoss(w);
  }
}

/** Hurts the boss: `source` is what hurt it (the Flicker flickers out for a blast, not for lingering fire). */
export function damageBoss(w: World, dmg: number, source: HurtSource = 'blast'): void {
  const b = w.boss;
  if (!b || b.dead || b.invulnerable || !b.visible || dmg <= 0) return;
  const brain = brainOf(b.kind);
  const real = brain?.hurt ? brain.hurt(w, b, dmg, source) : dmg;
  if (real <= 0) return;
  engageBoss(w, b);
  const d = Math.max(1, Math.round(real));
  b.hp -= d;
  b.flash = 0.15;
  w.events.push({ e: 'bossHurt', dmg: d });
  if (!b.enraged && b.hp <= b.maxHp / 2) {
    b.enraged = true;
    b.phase = 2;
    w.events.push({ e: 'bossEnrage' });
  }
  if (b.hp <= 0) killBoss(w);
}

function killBoss(w: World): void {
  const b = w.boss!;
  b.hp = 0;
  b.dead = true;
  b.action = 'dead';
  b.timer = 0;
  w.events.push({ e: 'bossDie', x: b.x, y: b.y });
  w.telegraphs = [];
  w.projectiles = [];
  b.visible = true;
  b.invulnerable = false;
  b.hook = undefined;
  brainOf(b.kind)?.die?.(w, b);
}

/**
 * How long a boss takes to die (owner, 2026-12-18: "way more spectacular", at least 3 s): its lights, small blasts,
 * big blasts, beams and chains play out first; only then do its scraps (and special) drop.
 */
export const BOSS_DEATH = 4;

/** A boss with neither a special nor an upgrade left to give (owner, 2026-12-29: "slightly more scraps"; choice: 25%). */
export const BOSS_SCRAPS = 1.25;

function dropLoot(w: World): void {
  const b = w.boss!;
  b.looted = true;
  const cx = Math.round(b.x - 0.5);
  const cy = Math.round(b.y - 0.5);
  // Its summoned robots outlive it (owner): they have to be cleared like the rest.
  const special = !!w.info.reward && !w.rewardOwned;
  // No special to give: an upgrade, or slightly more scraps once nothing is left to upgrade (owner, 2026-12-29).
  const upgrade = !special && w.bossPrize === 'upgrade';
  const prize = special || upgrade;
  // The prize never lies where picking it up hurts (owner, 2026-12-29): on the nearest open cell that doesn't.
  const spot = (prize ? powerSpot(w, cx, cy, undefined, (i) => hurtsAt(w, i)) : null) ??
    nearestCell(w, cx, cy, (x, y) => !isWall(w, x, y) && !isSoft(w, x, y)) ?? [cx, cy];
  if (prize) {
    const pk = spawnPickup(w, special ? 'special' : 'upgrade', spot[0], spot[1], 0);
    if (upgrade) pk.boss = true;
    // It hops there out of the wreck.
    if (spot[0] !== cx || spot[1] !== cy) {
      pk.fromX = cx;
      pk.fromY = cy;
    }
    w.events.push({ e: special ? 'special' : 'bossUpgrade', x: spot[0], y: spot[1] });
  }
  // Scrap shower around the wreck; a beaten boss on a replay drops extra scraps instead of its special (owner).
  const extra = prize ? 1 : w.info.reward ? 2.5 : w.bossPrize === 'scraps' ? BOSS_SCRAPS : 1;
  const total = bossGold(w.info.level, w.info.bossIndex) * w.goldScale * extra;
  const n = prize ? 6 : 14;
  // Uneven pieces (owner: drops vary; the bigger the pile, the more it's worth).
  const wts = Array.from({ length: n }, () => w.rng.range(0.4, 1.8));
  const sum = wts.reduce((a, b) => a + b, 0);
  for (let k = 0; k < n; k++) {
    const c = nearestCell(w, cx + w.rng.int(-2, 2), cy + w.rng.int(-2, 2), (x, y) => !isWall(w, x, y) && !isSoft(w, x, y) && !(x === spot[0] && y === spot[1])) ?? spot;
    const pk = spawnPickup(w, k === 0 && !prize ? 'goldBig' : 'gold', c[0], c[1], Math.max(1, Math.round((total * wts[k]!) / sum)));
    pk.fromX = cx;
    pk.fromY = cy;
  }
}

function startAttack(w: World, b: BossState, atk: Attack): void {
  const p = nearestPlayer(w, b.x, b.y);
  const pow = b.power;
  const rage = b.enraged ? 1.25 : 1;
  w.events.push({ e: 'bossAttack', what: atk.a });
  switch (atk.a) {
    case 'stomp': {
      const cells: { x: number; y: number }[] = [];
      const cx = Math.round(b.x - 0.5);
      const cy = Math.round(b.y - 0.5);
      for (let dy = -2; dy <= 3; dy++) for (let dx = -2; dx <= 3; dx++) {
        const md = Math.min(Math.abs(dx), Math.abs(dx - 1)) + Math.min(Math.abs(dy), Math.abs(dy - 1));
        if (md <= 2) cells.push({ x: cx + dx, y: cy + dy });
      }
      for (let k = 3; k <= 6; k++) for (const d of [0, 1, 2, 3]) cells.push({ x: cx + DX[d]! * k + (DX[d]! > 0 ? 1 : 0), y: cy + DY[d]! * k + (DY[d]! > 0 ? 1 : 0) });
      telegraph(w, cells, 1.0 / rage, Math.round(pow * 1.2), 'stomp', { knockback: true });
      b.action = 'cast';
      b.timer = 1.1 / rage;
      break;
    }
    case 'summon': {
      const alive = w.robots.filter((r) => r.state !== 'dying').length;
      // Owner: slightly more adds (one more per summon, a higher cap).
      const n = Math.min(atk.n + 1, Math.max(0, 14 - alive));
      for (let k = 0; k < n; k++) {
        const kind = Array.isArray(atk.kind) ? w.rng.pick(atk.kind) : atk.kind;
        const spot = nearestCell(w, Math.round(b.x - 0.5) + w.rng.int(-3, 3), Math.round(b.y - 0.5) + w.rng.int(-3, 3),
          (x, y) => !isWall(w, x, y) && !isSoft(w, x, y) && !w.bombs.some((bb) => Math.round(bb.x) === x && Math.round(bb.y) === y));
        if (!spot) continue;
        const r = makeRobot(w, kind, spot[0], spot[1], true);
        r.meleeCd = 1;
        w.robots.push(r);
        w.events.push({ e: 'summon', x: spot[0], y: spot[1] });
      }
      b.action = 'cast';
      b.timer = 0.8;
      break;
    }
    case 'aimed':
    case 'ring':
    case 'spit':
      // Projectile attacks charge up first so you can see them coming (owner).
      b.action = 'charge';
      b.timer = SHOT_CHARGE / (b.enraged ? 1.25 : 1);
      (b as BossState & { atk?: Attack }).atk = atk;
      w.events.push({ e: 'bossCharge' });
      break;
    case 'beams': {
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      const row: { x: number; y: number }[] = [];
      const col: { x: number; y: number }[] = [];
      for (let x = Math.max(1, px - 14); x <= Math.min(w.W - 2, px + 14); x++) row.push({ x, y: py });
      for (let y = 1; y < w.H - 1; y++) col.push({ x: px, y });
      const both = b.enraged || w.rng.chance(0.4);
      const first = w.rng.chance(0.5) ? row : col;
      telegraph(w, first, 1.1 / rage, Math.round(pow * 1.3), 'beam', { hold: 0.35 });
      if (both) telegraph(w, first === row ? col : row, 1.5 / rage, Math.round(pow * 1.3), 'beam', { hold: 0.35 });
      b.action = 'cast';
      b.timer = 1.2;
      break;
    }
    case 'cross': {
      const cx = Math.round(b.x - 0.5);
      const cy = Math.round(b.y - 0.5);
      const cells: { x: number; y: number }[] = [];
      for (let x = Math.max(1, cx - 16); x <= Math.min(w.W - 2, cx + 17); x++) cells.push({ x, y: cy }, { x, y: cy + 1 });
      for (let y = 1; y < w.H - 1; y++) cells.push({ x: cx, y }, { x: cx + 1, y });
      telegraph(w, cells, 1.3 / rage, Math.round(pow * 1.5), 'beam', { hold: 0.45 });
      b.action = 'cast';
      b.timer = 1.6;
      break;
    }
    case 'strike':
    case 'meteor': {
      const style = atk.a === 'meteor' ? 'meteor' : (atk.style ?? 'strike');
      const n = Math.round(atk.n * (b.enraged ? 1.3 : 1));
      const cells = floorNear(w, p.x, p.y, 3, n, true);
      cells.forEach((c, k) => telegraph(w, [c], (1.1 + k * 0.12) / rage, Math.round(pow * (atk.a === 'meteor' ? 1.4 : 1.1)), style, { knockback: atk.a === 'meteor' }));
      b.action = 'cast';
      b.timer = 0.9;
      break;
    }
    case 'crates': {
      const cells = floorNear(w, p.x, p.y, 3, atk.n, true).filter((c) => !isSoft(w, c.x, c.y));
      for (const c of cells) telegraph(w, [c], 1.2 / rage, Math.round(pow * 1.1), 'crate');
      b.action = 'cast';
      b.timer = 0.9;
      break;
    }
    case 'dash': {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const dir: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
      // Line up on the player's row/column first, then charge.
      if (dir === 1 || dir === 3) b.gy = Math.max(1.5, Math.min(w.H - 2.5, Math.round(p.y) + 0.5 - (p.y > b.y ? 0 : 1) * 0));
      else b.gx = Math.max(b.minX - 3, Math.min(b.maxX, Math.round(p.x) + 0.5));
      b.dashDir = dir;
      b.dashSpeed = atk.speed * (b.enraged ? 1.15 : 1);
      b.dashHit = false;
      const lane: { x: number; y: number }[] = [];
      const cx = Math.round(b.x - 0.5);
      const cy = Math.round(b.y - 0.5);
      // The outlined lane is exactly where it will charge, all the way to the lane's end (owner).
      const end = dashEnd(w, b, dir);
      if (dir === 1 || dir === 3) {
        const ry = Math.round(b.gy - 0.5);
        for (let x = 1; x < w.W - 1; x++) if (dir === 1 ? x >= cx && x <= Math.ceil(end) : x <= cx + 1 && x >= Math.floor(end) - 1) lane.push({ x, y: ry }, { x, y: ry + 1 });
      } else {
        const rx = Math.round(b.gx - 0.5);
        for (let y = 1; y < w.H - 1; y++) lane.push({ x: rx, y }, { x: rx + 1, y });
      }
      (b as BossState & { dashTo?: number }).dashTo = end;
      void cy;
      telegraph(w, lane, 0.9 / rage, 0, 'dash');
      b.action = 'dashAim';
      b.timer = 0.9 / rage;
      break;
    }
    case 'teleport': {
      b.action = 'tpOut';
      b.timer = 0.5;
      b.invulnerable = true;
      (b as BossState & { tpNear?: boolean }).tpNear = atk.near;
      break;
    }
    case 'phase': {
      b.action = 'phase';
      b.timer = 3;
      b.invulnerable = true;
      break;
    }
    case 'bombs': {
      const cells = floorNear(w, (p.x + b.x) / 2, (p.y + b.y) / 2, 4, atk.n, false)
        .filter((c) => !isSoft(w, c.x, c.y) && !w.bombs.some((bb) => Math.round(bb.x) === c.x && Math.round(bb.y) === c.y) && w.tiles[c.y * w.W + c.x] === Tile.Floor);
      for (const c of cells) {
        w.bombs.push({
          id: w.nextId++, x: c.x, y: c.y, fuse: 2.0, maxFuse: 2.0, kind: 'boss', golden: !!atk.golden, range: atk.range,
          damage: Math.round(pow * 1.3), owner: 'boss', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0,
        });
        w.events.push({ e: 'bomb', x: c.x, y: c.y, kind: 'boss' });
      }
      b.action = 'cast';
      b.timer = 0.9;
      break;
    }
    case 'heal': {
      b.action = 'heal';
      b.timer = 1.6;
      break;
    }
  }
}

/** Seconds a boss visibly charges before a volley of projectiles. */
export const SHOT_CHARGE = 0.65;

/** The volley itself, after the charge-up. */
function fireVolley(w: World, b: BossState, atk: Attack): void {
  const p = nearestPlayer(w, b.x, b.y);
  if (atk.a === 'aimed') {
    b.step = atk.bursts ?? 1;
    b.action = 'aimed';
    b.timer = 0;
    return;
  }
  if (atk.a === 'ring') {
    const n = Math.round(atk.n * (b.enraged ? 1.3 : 1));
    const off = w.rng.range(0, Math.PI);
    for (let k = 0; k < n; k++) shoot(w, b, off + (k / n) * Math.PI * 2, 4.2, atk.style ?? 'bolt');
    w.events.push({ e: 'bossShot' });
    b.action = 'cast';
    b.timer = 0.7;
    return;
  }
  if (atk.a === 'spit') {
    const base = Math.atan2(p.y - b.y, p.x - b.x);
    const n = atk.n;
    for (let k = 0; k < n; k++) shoot(w, b, base + (k - (n - 1) / 2) * 0.28, 3.6, 'goo', true);
    w.events.push({ e: 'bossShot' });
    b.action = 'cast';
    b.timer = 0.8;
  }
}

/** Hard cells under a boss parked at (x, y) (it covers 2x2 cells). */
/** Where a dash in direction d ends: 17 tiles on along a row, the far edge along a column; inside the border. */
function dashEnd(w: World, b: BossState, d: Dir): number {
  if (d === 1) return Math.min(w.W - 2.5, b.x + 17);
  if (d === 3) return Math.max(1.5, b.x - 17);
  if (d === 2) return w.H - 2.5;
  return 1.5;
}

function wallsUnder(w: World, x: number, y: number): number {
  let n = 0;
  for (let cy = Math.floor(y) - 1; cy <= Math.ceil(y) + 1; cy++) {
    for (let cx = Math.floor(x) - 1; cx <= Math.ceil(x) + 1; cx++) {
      if (Math.abs(cx - x) < 1 && Math.abs(cy - y) < 1 && isWall(w, cx, cy)) n++;
    }
  }
  return n;
}

function pickAttack(w: World, b: BossState): Attack | null {
  const def = BOSS_DEFS[b.kind];
  const list = b.enraged ? [...def.attacks, ...def.rage] : def.attacks;
  const ready = list.filter((a) => (b.cds[key(a)] ?? 0) <= 0);
  if (!ready.length) return null;
  const atk = w.rng.weighted(ready, ready.map((a) => a.w));
  b.cds[key(atk)] = atk.cd * (b.enraged ? 0.75 : 1);
  return atk;
}

const key = (a: Attack) => `${a.a}:${'kind' in a ? String(a.kind) : ''}`;

export function updateBoss(w: World, dt: number): void {
  const b = w.boss;
  if (!b) return;
  b.anim += dt;
  b.flash = Math.max(0, b.flash - dt);
  if (b.dead) {
    b.timer += dt;
    if (!b.looted && b.timer >= BOSS_DEATH) dropLoot(w);
    return;
  }
  const wasAwake = b.awake;
  b.awake = b.awake || inView(w, b.x - 1, b.x + 1);
  if (!b.awake) return;
  if (!wasAwake) {
    w.events.push({ e: 'bossWake', name: b.name });
    b.think = 1.8;
  }
  // It goes for the nearest cadet.
  const p = nearestPlayer(w, b.x, b.y);
  const def = BOSS_DEFS[b.kind];
  for (const k of Object.keys(b.cds)) b.cds[k] = (b.cds[k] ?? 0) - dt;
  b.contactCd -= dt;
  const brain = brainOf(b.kind);
  if (brain?.engage && !b.mem?.engaged) {
    // Waiting (owner, 2026-12-19): until a cadet comes near or hurts it.
    if (w.players.some((q) => !q.dead && !q.won && Math.abs(q.x - b.x) - half(b) <= ENGAGE)) engageBoss(w, b);
    else {
      b.vx = 0;
      b.vy = 0;
      if (brain.touch?.(b, w) ?? true) touch(w, b);
      return;
    }
  }
  if (brain) {
    for (const pt of b.parts ?? []) pt.flash = Math.max(0, pt.flash - dt);
    brain.update(w, b, p, dt);
    // A brain that has finished its boss off (the Void Reaper back from its second realm).
    if (b.mem?.die) {
      killBoss(w);
      return;
    }
    if (b.bodies) {
      for (const q of b.bodies) {
        q.flash = Math.max(0, q.flash - dt);
        q.contactCd -= dt;
        if (!q.dead && (brain.touch?.(q, w) ?? true)) touch(w, q);
      }
    } else if (brain.touch?.(b, w) ?? true) touch(w, b);
    return;
  }

  // Actions in progress.
  switch (b.action) {
    case 'cast':
      b.timer -= dt;
      if (b.timer <= 0) b.action = 'idle';
      break;
    case 'charge': {
      b.timer -= dt;
      const atk = (b as BossState & { atk?: Attack }).atk;
      if (b.timer <= 0) {
        if (atk) fireVolley(w, b, atk);
        else b.action = 'idle';
      }
      break;
    }
    case 'aimed': {
      b.timer -= dt;
      if (b.timer <= 0) {
        const atk = (b as BossState & { atk?: Attack }).atk;
        if (atk && atk.a === 'aimed') {
          const base = Math.atan2(p.y - b.y, p.x - b.x);
          const n = atk.n + (b.enraged ? 1 : 0);
          for (let k = 0; k < n; k++) shoot(w, b, base + (k - (n - 1) / 2) * atk.spread, 5.5, atk.style ?? 'bolt');
          w.events.push({ e: 'bossShot' });
        }
        b.step--;
        b.timer = 0.35;
        if (b.step <= 0) {
          b.action = 'cast';
          b.timer = 0.5;
        }
      }
      break;
    }
    case 'dashAim': {
      // Slide onto the dash lane during the warning.
      b.x += Math.sign(b.gx - b.x) * Math.min(Math.abs(b.gx - b.x), 6 * dt);
      b.y += Math.sign(b.gy - b.y) * Math.min(Math.abs(b.gy - b.y), 6 * dt);
      b.timer -= dt;
      if (b.timer <= 0) {
        // Lock onto the outlined lane exactly before charging.
        if (b.dashDir === 1 || b.dashDir === 3) b.y = b.gy;
        else b.x = b.gx;
        b.action = 'dash';
        b.timer = 10;
      }
      break;
    }
    case 'dash': {
      const d = b.dashDir ?? 3;
      b.x += DX[d]! * b.dashSpeed * dt;
      b.y += DY[d]! * b.dashSpeed * dt;
      b.timer -= dt;
      const minX = 1.5;
      // Charges the full outlined length, whatever is in front (owner); stops only at the lane's end.
      const to = (b as BossState & { dashTo?: number }).dashTo;
      const reached = to !== undefined && (d === 1 ? b.x >= to : d === 3 ? b.x <= to : d === 2 ? b.y >= to : b.y <= to);
      const out = reached || b.x < minX || b.x > w.W - 2.5 || b.y < 1.5 || b.y > w.H - 2.5;
      if (!b.dashHit && !p.dead && Math.abs(p.x - b.x) < 1.25 && Math.abs(p.y - b.y) < 1.25) {
        b.dashHit = true;
        damagePlayer(w, Math.round(b.power * 1.6), b.name);
        knockPlayer(w, b.x, b.y, 3, 2.4);
      }
      if (out || b.timer <= 0) {
        b.x = Math.max(minX, Math.min(w.W - 2.5, b.x));
        b.y = Math.max(1.5, Math.min(w.H - 2.5, b.y));
        b.action = 'cast';
        b.timer = 0.8;
        // It stays where the charge ended (owner: no going back): that spot becomes part of its range.
        b.gx = b.x;
        b.gy = b.y;
        b.vx = 0;
        b.vy = 0;
        b.minX = Math.min(b.minX, b.x + 6);
        w.events.push({ e: 'bump', x: b.x, y: b.y });
      }
      break;
    }
    case 'tpOut':
      b.timer -= dt;
      if (b.timer <= 0) {
        b.visible = false;
        const near = (b as BossState & { tpNear?: boolean }).tpNear;
        for (let t = 0; t < 30; t++) {
          const gx = near ? p.x + w.rng.range(-4, 4) : w.rng.range(b.minX - 2, b.maxX);
          const gy = w.rng.range(1.5, w.H - 2.5);
          if (Math.hypot(gx - p.x, gy - p.y) < 2.5) continue;
          b.x = Math.max(1.5, Math.min(w.W - 2.5, gx));
          b.y = gy;
          break;
        }
        b.action = 'tpIn';
        b.timer = 0.5;
      }
      break;
    case 'tpIn':
      b.timer -= dt;
      if (b.timer <= 0.25) b.visible = true;
      if (b.timer <= 0) {
        b.invulnerable = false;
        b.action = 'idle';
        b.think = 0.4;
      }
      break;
    case 'phase':
      b.timer -= dt;
      if (b.timer <= 0) {
        b.invulnerable = false;
        b.action = 'idle';
      }
      break;
    case 'heal':
      b.timer -= dt;
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.05 * dt);
      if (b.timer <= 0) b.action = 'idle';
      break;
    default:
      break;
  }

  // Movement (when not dashing or teleporting).
  if (b.action === 'idle' || b.action === 'cast' || b.action === 'charge' || b.action === 'aimed' || b.action === 'phase' || b.action === 'heal') {
    if (b.action === 'idle') {
      b.think -= dt;
      if (b.think <= 0) {
        b.think = def.think * (b.enraged ? 0.75 : 1);
        const atk = pickAttack(w, b);
        if (atk) startAttack(w, b, atk);
      }
    }
    // Choose a goal. Several candidates; the one over the fewest steel walls wins (owner: bosses hovered over
    // indestructible walls too often).
    if (Math.hypot(b.gx - b.x, b.gy - b.y) < 0.3 || w.rng.chance(dt * 0.6)) {
      let best: [number, number] | null = null;
      let bestWalls = Infinity;
      for (let k = 0; k < 6 && bestWalls > 0; k++) {
        let gx: number;
        let gy: number;
        if (def.move === 'chase') {
          gx = p.x + w.rng.range(-1.5, 1.5);
          gy = p.y + w.rng.range(-1.5, 1.5);
        } else if (def.move === 'hover') {
          const ang = w.rng.range(0, Math.PI * 2);
          gx = p.x + Math.cos(ang) * 4;
          gy = p.y + Math.sin(ang) * 3;
        } else {
          gx = w.rng.range(b.minX - 2, b.maxX);
          gy = w.rng.chance(0.5) ? 2.5 : w.H - 3.5;
        }
        gx = Math.max(b.minX - 6, Math.min(b.maxX, gx));
        gy = Math.max(1.5, Math.min(w.H - 2.5, gy));
        const n = wallsUnder(w, gx, gy);
        if (n < bestWalls) {
          bestWalls = n;
          best = [gx, gy];
        }
      }
      if (best) [b.gx, b.gy] = best;
    }
    // Slime Skates' trail slows a boss half as much as a robot (owner, 2026-12-17).
    const slime = b.slowed ? 1 - SPECIAL_NUMBERS.slimeSlow(b.slowLv ?? 0) * BOSS_SLIME_RESIST : 1;
    const sp = def.speed * (b.enraged ? 1.2 : 1) * (b.action === 'cast' || b.action === 'charge' ? 0.4 : 1) * slime;
    const dx = b.gx - b.x;
    const dy = b.gy - b.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-3) {
      const tvx = (dx / len) * sp;
      const tvy = (dy / len) * sp;
      b.vx += (tvx - b.vx) * Math.min(1, dt * 3);
      b.vy += (tvy - b.vy) * Math.min(1, dt * 3);
    }
    // Never pushed back in one jump (after a long dash it flies back), just never drifts further out.
    const lo = Math.min(Math.max(1.5, b.minX - 6), b.x);
    const hi = Math.max(b.maxX, b.x);
    b.x = Math.max(lo, Math.min(hi, b.x + b.vx * dt));
    b.y = Math.max(1.5, Math.min(w.H - 2.5, b.y + b.vy * dt));
  }

  touch(w, b);
}

/** Contact damage, to whoever touches it (once a second). */
function touch(w: World, b: BossState): void {
  if (!b.visible || b.contactCd > 0) return;
  const r = half(b) + 0.1;
  for (const q of w.players) {
    if (q.dead || q.won || Math.abs(q.x - b.x) >= r || Math.abs(q.y - b.y) >= r) continue;
    b.contactCd = 1;
    damagePlayer(w, b.power, b.name, undefined, q);
    knockPlayer(w, b.x, b.y, 2.5, 1.8, q);
  }
}

/**
 * The Flicker's bolts fly through walls within 2 cells of it (owner, 2026-12-18), and on out of one they entered
 * that way (so a bolt only ever sticks on open floor).
 */
function boltPasses(w: World, boss: BossState | null, cx: number, cy: number, x0: number, y0: number): boolean {
  const px = Math.round(x0);
  const py = Math.round(y0);
  if (isWall(w, px, py) || isSoft(w, px, py)) return true;
  if (!boss) return false;
  const r = half(boss) - 0.5 + FLICKER.near;
  return Math.abs(cx - boss.x) <= r + 1e-6 && Math.abs(cy - boss.y) <= r + 1e-6;
}

/** Boss projectiles and telegraphed strikes (also used by asteroids). */
export function updateAttacks(w: World, dt: number): void {
  const boss = w.boss && !w.boss.dead ? w.boss : null;
  for (const pr of w.projectiles) {
    if (pr.stuck) {
      // A Flicker's bolt stuck in a wall: a flame on it burns it away (choice: so its call can be denied).
      const cx = Math.round(pr.x);
      const cy = Math.round(pr.y);
      if (w.explosions.some((ex) => ex.owner === 'player' && ex.cells.some((c) => c.x === cx && c.y === cy))) {
        pr.life = 0;
        w.events.push({ e: 'powerBurn', x: pr.x, y: pr.y });
      }
      continue;
    }
    pr.life -= dt;
    const x0 = pr.x;
    const y0 = pr.y;
    if (pr.ring) {
      if (!ringStep(w, pr, boss, dt)) continue;
    } else if (pr.back) {
      // Called home through the walls; the first one back heals the Flicker (once a call).
      if (!boss) {
        pr.life = 0;
        continue;
      }
      const dx = boss.x - pr.x;
      const dy = boss.y - pr.y;
      const d = Math.hypot(dx, dy);
      const v = 9 * dt;
      if (d <= Math.max(0.8, v)) {
        pr.life = 0;
        flickerCatch(w, boss);
        continue;
      }
      pr.vx = (dx / d) * 9;
      pr.vy = (dy / d) * 9;
      pr.x += (dx / d) * v;
      pr.y += (dy / d) * v;
    } else {
      if (pr.home) homeIn(w, pr, dt);
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
    }
    const cx = Math.round(pr.x);
    const cy = Math.round(pr.y);
    if (pr.quiet && Math.hypot(pr.x - pr.quiet.x, pr.y - pr.quiet.y) < pr.quiet.r) continue;
    if (!pr.through && (isWall(w, cx, cy) || isSoft(w, cx, cy)) && !(pr.style === 'hex' && boltPasses(w, boss, cx, cy, x0, y0))) {
      if (pr.style === 'hex') {
        // The Flicker's bolts stick where they hit (owner), just out of the wall.
        pr.x = x0;
        pr.y = y0;
        pr.stuck = true;
        pr.life = Infinity;
        w.events.push({ e: 'bossFx', what: 'boltStick', x: pr.x, y: pr.y });
        continue;
      }
      pr.life = 0;
      if (pr.puddle) addPuddle(w, Math.round(pr.x - pr.vx * 0.1), Math.round(pr.y - pr.vy * 0.1));
      continue;
    }
    // The nova is still unfolding its first two tiles out (choice: the warp's blow already hit whoever stayed).
    const unfolding = pr.ring && !pr.ring.back && pr.ring.r < 2;
    const p = !unfolding && w.players.find((q) => !q.dead && !q.won && Math.hypot(q.x - pr.x, q.y - pr.y) < pr.radius + 0.3);
    if (p) {
      pr.life = 0;
      // Energy shots power the cadet down; ice shards hit like anything solid.
      if (pr.damage > 0) damagePlayer(w, pr.damage, w.boss?.name ?? 'a projectile', pr.style === 'shard' ? 'kinetic' : 'shutdown', p);
      if (pr.slow) {
        p.slowT = Math.max(p.slowT ?? 0, pr.slow.t);
        p.slowK = Math.max(p.slowK ?? 0, pr.slow.k);
        w.events.push({ e: 'bossFx', what: 'gooHit', x: p.x, y: p.y });
      }
      if (pr.puddle) addPuddle(w, cx, cy);
    } else if (pr.puddle && pr.life < 6 - 1.1) {
      // Goo lands after a short flight.
      pr.life = 0;
      addPuddle(w, cx, cy);
    }
  }
  w.projectiles = w.projectiles.filter((pr) => pr.life > 0);

  for (const t of w.telegraphs) {
    if (!t.fired) {
      t.t -= dt;
      if (t.t > 0) continue;
      t.fired = true;
      const cx = t.cells.reduce((a, c) => a + c.x, 0) / t.cells.length;
      const cy = t.cells.reduce((a, c) => a + c.y, 0) / t.cells.length;
      w.events.push({ e: 'impact', x: cx, y: cy, style: t.style });
      if (t.lob) landLob(w, t);
      if (t.style === 'nuke') {
        // Omega Prime's missile: the bricks in its reach blown away, and its cloud.
        for (const c of t.cells) if (isSoft(w, c.x, c.y)) breakBrick(w, c.x, c.y);
        w.events.push({ e: 'bossFx', what: 'nukeHit', x: cx, y: cy });
      }
      if (t.style === 'crate') {
        for (const c of t.cells) {
          const occupied = w.players.some((p) => Math.round(p.x) === c.x && Math.round(p.y) === c.y) ||
            w.bombs.some((b) => Math.round(b.x) === c.x && Math.round(b.y) === c.y) ||
            w.pickups.some((pk) => Math.round(pk.x) === c.x && Math.round(pk.y) === c.y) ||
            w.robots.some((r) => r.state !== 'dying' && Math.round(r.x) === c.x && Math.round(r.y) === c.y) ||
            bossOnCell(w, c.x, c.y);
          if (!occupied && w.tiles[c.y * w.W + c.x] === Tile.Floor) w.tiles[c.y * w.W + c.x] = Tile.Soft;
        }
      }
      if (t.style === 'asteroid' || t.style === 'meteor') {
        for (const c of t.cells) for (const b of w.bombs) if (Math.round(b.x) === c.x && Math.round(b.y) === c.y) b.fuse = Math.min(b.fuse, 0);
      }
      if (t.linger) bossFire(w, t.cells, t.damage);
      if (t.hold > 0) continue; // beams damage during the hold
      for (const p of w.players) {
        if (p.dead || p.won) continue;
        let onIt = t.cells.some((c) => c.x === Math.round(p.x) && c.y === Math.round(p.y));
        // Behind steel, out of a shockwave's reach (owner: Omega Prime's stomp; hide behind hard walls).
        if (onIt && t.sight && !lineOfSight(w, t.sight.x, t.sight.y, p.x, p.y, false)) onIt = false;
        // A wave hurts each cadet once, however many of its rings they're in (owner: it rolls outward ring by ring).
        if (onIt && t.wave !== undefined && boss) {
          const k = `wave${t.wave}_${p.id}`;
          const m = (boss.mem ??= {});
          if (m[k]) onIt = false;
          else m[k] = 1;
        }
        // Owner: a direct asteroid hit kills outright.
        if (onIt && t.style === 'asteroid') killPlayer(w, 'an asteroid', undefined, p);
        // The Meteor Caller's meteors kill outright too (owner, 2026-12-18).
        else if (onIt && t.lethal) killPlayer(w, w.boss?.name ?? 'a meteor', 'kinetic', p);
        else if (onIt) {
          const dmg = t.hpFraction > 0 ? p.maxHp * t.hpFraction : t.damage;
          // Asteroids never one-shot from full (owner).
          const safe = t.hpFraction > 0 && p.hp >= p.maxHp ? Math.min(dmg, p.hp - 1) : dmg;
          if (safe > 0) damagePlayer(w, safe, t.style === 'asteroid' ? 'an asteroid' : (w.boss?.name ?? 'a strike'), t.style === 'bubble' ? 'shutdown' : 'kinetic', p);
        }
        // Hiding behind a wall (or brick) dodges an asteroid's shockwave (owner).
        const shielded = t.kbWalls && !lineOfSight(w, cx, cy, p.x, p.y, true);
        if (t.knockback && !shielded) knockPlayer(w, cx, cy, t.kbRadius ?? 1.8, t.kbDist ?? 2.0, p);
      }
    } else if (t.hold > 0) {
      t.hold -= dt;
      for (const p of w.players) {
        if (t.damage <= 0 || p.dead || (t.hitPlayers?.has(p.id) ?? false) || !t.cells.some((c) => c.x === Math.round(p.x) && c.y === Math.round(p.y))) continue;
        damagePlayer(w, t.damage, w.boss?.name ?? 'a beam', 'shutdown', p);
        (t.hitPlayers ??= new Set()).add(p.id);
        // One cadet alone: spent after the hit, as before (each cadet is hit once).
        if (w.players.length === 1) t.damage = 0;
      }
    }
  }
  w.telegraphs = w.telegraphs.filter((t) => !t.fired || t.hold > 0);
}

/**
 * The Warp Weaver's nova bolt (owner, 2026-12-18): out from where it warped to, through everything, then back onto
 * the boss's ring wherever it has gone. Returns false when it is gone.
 */
function ringStep(w: World, pr: World['projectiles'][number], boss: BossState | null, dt: number): boolean {
  const g = pr.ring!;
  if (!g.back) {
    g.r += g.v * dt;
    pr.x = g.cx + Math.cos(g.a) * g.r;
    pr.y = g.cy + Math.sin(g.a) * g.r;
    if (g.r >= g.max) {
      g.back = true;
      if (boss) {
        g.r = Math.hypot(pr.x - boss.x, pr.y - boss.y);
        const m = (boss.mem ??= {});
        if ((m.novaBack ?? -9) < w.time - 1) {
          m.novaBack = w.time;
          w.events.push({ e: 'bossFx', what: 'novaBack', x: boss.x, y: boss.y });
        }
      }
    }
    return true;
  }
  if (!boss) {
    pr.life = 0;
    return false;
  }
  const a = Math.atan2(pr.y - boss.y, pr.x - boss.x);
  g.a = a;
  g.r -= g.v * dt;
  if (g.r <= 0.9) {
    pr.life = 0;
    return false;
  }
  pr.x = boss.x + Math.cos(a) * g.r;
  pr.y = boss.y + Math.sin(a) * g.r;
  return true;
}

/** The goo turns towards the nearest cadet, `home` radians a second at most, keeping its speed. */
function homeIn(w: World, pr: World['projectiles'][number], dt: number): void {
  const q = nearestPlayer(w, pr.x, pr.y);
  if (!q || q.dead) return;
  const sp = Math.hypot(pr.vx, pr.vy);
  const cur = Math.atan2(pr.vy, pr.vx);
  let want = Math.atan2(q.y - pr.y, q.x - pr.x) - cur;
  while (want > Math.PI) want -= Math.PI * 2;
  while (want < -Math.PI) want += Math.PI * 2;
  const turn = Math.max(-pr.home! * dt, Math.min(pr.home! * dt, want));
  pr.vx = Math.cos(cur + turn) * sp;
  pr.vy = Math.sin(cur + turn) * sp;
}

/** A boss's burning fire left on these cells (the Solar Tyrant's beams): it burns cadets, as the Inferno Core's does. */
export function bossFire(w: World, cells: readonly { x: number; y: number }[], damage: number): void {
  for (const c of cells) {
    if (isWall(w, c.x, c.y) || isSoft(w, c.x, c.y)) continue;
    const l = w.lingers.find((q) => q.x === c.x && q.y === c.y && q.boss);
    if (l) l.t = Math.max(l.t, BOSS_FIRE_TIME);
    else w.lingers.push({ x: c.x, y: c.y, t: BOSS_FIRE_TIME, tick: 0.5, damage: Math.max(1, Math.round(damage * 0.3)), boss: true });
  }
}

/** How long a boss's imprinted fire burns. */
export const BOSS_FIRE_TIME = 4;

function addPuddle(w: World, x: number, y: number): void {
  if (isWall(w, x, y) || isSoft(w, x, y)) return;
  const ex = w.hazards.puddles.find((pp) => pp.x === x && pp.y === y);
  if (ex) ex.t = 6;
  else w.hazards.puddles.push({ x, y, t: 6 });
}
