// Survival (owner, 2026-12-15/16/17): last as long as you can on a 45 x 17 arena of the chosen level type, starting in
// its middle, with half the bricks a level would have. Robots come out of portals, and over time there are more kinds
// of them, they get tougher and smarter, and more portals open: about one campaign level stronger every 5 seconds
// (500 s is like level 100), gradually, without end. Destroyed robots drop power-ups (the campaign upgrades and,
// rarely, specials: combat.ts), so the cadets grow about as fast as the robots until they can grow no more (around
// 500 s), while the robots never stop. HP and flame damage as in the campaign; a downed cadet is revived as in co-op
// but never bleeds out. Each extra player brings 50% more power-ups. The level type's hazards stay at their simplest
// (Classic) or grow to the hardest version at 500 s (Escalating).
import { breakBrick } from './bombs';
import { escalate, hazardStart, setHazardLevel } from './escalate';
import { generate, newPlayer } from './gen';
import { initHazards } from './hazards';
import { levelInfo, TYPE_INTRO } from './levels';
import { SURVIVAL_COLS, SURVIVAL_PEAK } from './modes';
import { nearestCell } from './physics';
import { PLAYER_BASE } from './progress';
import { computeField, makeRobot } from './robots';
import { Rng } from './rng';
import { PORTAL_EVERY, PORTALS_MAX, PORTALS_START, robotCap, spawnInterval, SURVIVAL_BRICKS, survivalLevel } from './survivalRules';
import { type LevelInfo, type LevelType, type Loadout, type RobotKind, Tile } from './types';
import type { SurvivalState, World } from './world';

export interface SurvivalSpec {
  type: LevelType;
  escalating: boolean;
  /** Cadets (1 to 4). */
  players: number;
  seed: number;
}

/** Everyone starts as the campaign's base cadet (choice: the same for every run, so times can be compared). */
export function survivalLoadout(): Loadout {
  return {
    maxHp: PLAYER_BASE.hp, damage: PLAYER_BASE.damage, range: PLAYER_BASE.range, speed: PLAYER_BASE.speed, bombs: PLAYER_BASE.bombs,
    specials: {}, cat: { bomb: 0, move: 0, flame: 0, util: 0 },
  };
}

/** The campaign layout a Survival arena is made like: the type's simplest (choice: no gates across it). */
function survivalLayout(spec: SurvivalSpec): number {
  // Escalating water starts from its first version with air, since its tank keeps shrinking.
  return spec.type === 'regular' ? 1 : spec.escalating ? hazardStart(spec.type) : TYPE_INTRO[spec.type];
}

/** What the arena is generated from, before Survival thins its bricks out (exported for the tests). */
export function survivalArena(spec: SurvivalSpec): LevelInfo {
  const base = levelInfo(survivalLayout(spec));
  return {
    ...base, level: 1, type: spec.type, width: SURVIVAL_COLS, robots: 0, boss: null, bossIndex: 0, newRobot: null, reward: null,
    introducesType: false, seed: spec.seed, hpScale: 1, dmgScale: 1, speedScale: 1, intensity: base.intensity, mix: levelInfo(1).mix,
  };
}

export function createSurvival(spec: SurvivalSpec): World {
  const type = spec.type;
  const layout = survivalLayout(spec);
  const w = generate(survivalArena(spec), survivalLoadout());
  initHazards(w);
  w.mode = 'survival';
  w.robots = [];
  w.boss = null;
  w.hidden.fill(0);
  w.portal = { x: 0, y: 0, revealed: false, open: false };
  const rng = new Rng(spec.seed ^ 0x5a1);
  // Half the bricks (owner, 2026-12-17: the time goes on fighting robots, not on breaking bricks), picked by the seed.
  const soft: number[] = [];
  for (let i = 0; i < w.tiles.length; i++) if (w.tiles[i] === Tile.Soft) soft.push(i);
  for (const i of rng.shuffle(soft).slice(0, Math.round(soft.length * (1 - SURVIVAL_BRICKS)))) w.tiles[i] = Tile.Floor;
  // The cadets start in the middle of the arena (owner, 2026-12-17), side by side.
  const [sx, sy] = middleStart(w);
  w.startX = sx;
  w.startY = sy;
  const p0 = w.player;
  p0.x = sx;
  p0.y = sy;
  p0.lastCell = sy * w.W + sx;
  for (let i = 1; i < spec.players; i++) {
    const taken = (x: number, y: number) => w.players.some((p) => p.x === x && p.y === y);
    const spot = nearestCell(w, sx, sy, (x, y) => w.tiles[y * w.W + x] === Tile.Floor && !onHazard(w, x, y) && !taken(x, y)) ?? [sx, sy];
    w.players.push(newPlayer(i, survivalLoadout(), spot[0], spot[1], w.W));
  }
  const st: SurvivalState = {
    portals: [], portalT: PORTAL_EVERY, level: 1, hazardFrom: layout, drops: 0, dry: 0,
    peak: spec.escalating && type !== 'regular' ? SURVIVAL_PEAK : Infinity,
  };
  w.survival = st;
  for (let k = 0; k < PORTALS_START; k++) openPortal(w, rng.next());
  setHazardLevel(w, layout);
  computeField(w, w.field, false);
  computeField(w, w.fieldGhost, true);
  return w;
}

/** Deadly or moving floor: toxic sludge, a laser's path, a belt, a teleport pad, a train's track. */
function onHazard(w: World, x: number, y: number): boolean {
  const hz = w.hazards;
  const i = y * w.W + x;
  return !!(hz.toxic?.[i] || hz.beamCells?.[i]) || (hz.belt?.dirs[i] ?? -1) >= 0 || hz.pads.some((pd) => pd.x === x && pd.y === y) ||
    !!hz.trains?.tracks.some((tr) => tr.row === y);
}

/**
 * Where the cadets start (owner, 2026-12-17: the middle of the arena). Choice: the cell nearest the middle that is
 * open, on no hazard and not walled in, with the bricks cleared two cells out each way so the first bomb can be run
 * from.
 */
function middleStart(w: World): [number, number] {
  const cx = Math.floor(w.W / 2);
  const cy = Math.floor(w.H / 2);
  const open = (x: number, y: number) => {
    const t = w.tiles[y * w.W + x];
    return t === Tile.Floor || t === Tile.Soft;
  };
  const cells: [number, number][] = [];
  for (let y = 1; y < w.H - 1; y++) {
    for (let x = 1; x < w.W - 1; x++) {
      if (!open(x, y) || onHazard(w, x, y)) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => open(x + dx!, y + dy!)).length < 2) continue;
      cells.push([x, y]);
    }
  }
  const d2 = ([x, y]: [number, number]) => (x - cx) ** 2 + (y - cy) ** 2;
  cells.sort((a, b) => d2(a) - d2(b) || a[1] - b[1] || a[0] - b[0]);
  const [sx, sy] = cells[0] ?? [cx, cy];
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
    const x = sx + dx;
    const y = sy + dy;
    if (x < 1 || y < 1 || x > w.W - 2 || y > w.H - 2) continue;
    if (w.tiles[y * w.W + x] === Tile.Soft) w.tiles[y * w.W + x] = Tile.Floor;
  }
  return [sx, sy];
}

/**
 * A new portal (choice): on open floor at least 12 cells from every cadet and 10 from the other portals, away from
 * deadly floor, belts and tracks, the cells around it cleared of bricks so robots can come out.
 */
export function openPortal(w: World, roll = w.rng.next()): boolean {
  const st = w.survival;
  if (!st || st.portals.length >= PORTALS_MAX) return false;
  const cand: number[] = [];
  for (let y = 2; y < w.H - 2; y++) {
    for (let x = 2; x < w.W - 2; x++) {
      const i = y * w.W + x;
      const t = w.tiles[i];
      if (t !== Tile.Floor && t !== Tile.Soft) continue;
      if (onHazard(w, x, y)) continue;
      if (w.players.some((p) => Math.abs(p.x - x) + Math.abs(p.y - y) < 12)) continue;
      if (st.portals.some((q) => Math.abs(q.x - x) + Math.abs(q.y - y) < 10)) continue;
      cand.push(i);
    }
  }
  if (!cand.length) return false;
  const i = cand[Math.min(cand.length - 1, Math.floor(roll * cand.length))]!;
  const x = i % w.W;
  const y = Math.floor(i / w.W);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) breakBrick(w, x + dx, y + dy);
  st.portals.push({ x, y, next: 1.5 });
  w.events.push({ e: 'survivalPortal', x, y });
  return true;
}

/** The clock: robots grow, portals open and send robots out, hazards grow (Escalating). */
export function updateSurvival(w: World, dt: number): void {
  const st = w.survival;
  if (!st) return;
  st.level = survivalLevel(w.time);
  const lv = Math.floor(st.level);
  // The robots that come out now are like the campaign's level `lv`: its kinds, toughness, speed and wits (aiSmarts
  // reads the level); past the campaign's end they keep growing on the same curves (owner: they never stop).
  if (lv !== w.info.level) {
    w.info = {
      ...w.info, level: lv, mix: levelInfo(Math.min(lv, 150)).mix, hpScale: 1 + (lv - 1) * 0.07, dmgScale: 1 + (lv - 1) * 0.03,
      speedScale: Math.min(1.9, 1 + (lv - 1) * 0.005),
    };
  }
  if (Number.isFinite(st.peak)) escalate(w, st.hazardFrom, w.time / st.peak);
  st.portalT -= dt;
  if (st.portalT <= 0) {
    st.portalT = PORTAL_EVERY;
    openPortal(w);
  }
  let room = robotCap(st.level, w.players.length) - w.robots.filter((r) => r.state !== 'dying').length;
  for (const q of st.portals) {
    q.next -= dt;
    if (q.next > 0 || room <= 0) continue;
    q.next = spawnInterval(st.level) * w.rng.range(0.8, 1.2);
    const kinds = Object.keys(w.info.mix) as RobotKind[];
    const weights = kinds.map((k) => w.info.mix[k] ?? 0);
    let roll = w.rng.next() * weights.reduce((a, b) => a + b, 0);
    let kind: RobotKind = kinds[0] ?? 'walker';
    for (let k = 0; k < kinds.length; k++) {
      roll -= weights[k]!;
      if (roll <= 0) {
        kind = kinds[k]!;
        break;
      }
    }
    const r = makeRobot(w, kind, q.x, q.y, false);
    // Out of a portal, they come looking for you (choice, like the void bots).
    r.awake = true;
    r.aggro = Infinity;
    w.robots.push(r);
    room--;
    w.events.push({ e: 'summon', x: q.x, y: q.y });
  }
}
