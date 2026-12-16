// Survival (owner, 2026-12-15/16): last as long as you can on a 45 x 17 arena of the chosen level type. Robots come
// out of portals, and over time there are more kinds of them, they get tougher and smarter, and more portals open:
// about one campaign level stronger every 5 seconds (500 s is like level 100), gradually, without end. Destroyed
// robots drop power-ups (the campaign upgrades and, rarely, specials: combat.ts), so the cadets grow about as fast as
// the robots until they can grow no more (around the 8-minute mark), while the robots never stop. HP and flame damage
// as in the campaign; a downed cadet is revived as in co-op but never bleeds out. Each extra player brings 50% more
// power-ups. The level type's hazards stay at their simplest (Classic) or grow to the hardest version at 500 s
// (Escalating).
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
import { PORTAL_EVERY, PORTALS_MAX, PORTALS_START, robotCap, spawnInterval, survivalLevel } from './survivalRules';
import { type LevelType, type Loadout, type RobotKind, Tile } from './types';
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

export function createSurvival(spec: SurvivalSpec): World {
  const type = spec.type;
  // The type's simplest layout (no gates across the arena; choice); water from its first version with air.
  const layout = type === 'regular' ? 1 : spec.escalating ? hazardStart(type) : TYPE_INTRO[type];
  const base = levelInfo(layout);
  const w = generate({
    ...base, level: 1, type, width: SURVIVAL_COLS, robots: 0, boss: null, bossIndex: 0, newRobot: null, reward: null,
    introducesType: false, seed: spec.seed, hpScale: 1, dmgScale: 1, speedScale: 1, intensity: base.intensity, mix: levelInfo(1).mix,
  }, survivalLoadout());
  initHazards(w);
  w.mode = 'survival';
  w.robots = [];
  w.boss = null;
  w.hidden.fill(0);
  w.portal = { x: 0, y: 0, revealed: false, open: false };
  // The cadets start side by side (the start area is kept clear).
  for (let i = 1; i < spec.players; i++) {
    const taken = (x: number, y: number) => w.players.some((p) => p.x === x && p.y === y);
    const spot = nearestCell(w, w.startX, w.startY, (x, y) => w.tiles[y * w.W + x] === Tile.Floor && !taken(x, y)) ?? [w.startX, w.startY];
    w.players.push(newPlayer(i, survivalLoadout(), spot[0], spot[1], w.W));
  }
  const st: SurvivalState = {
    portals: [], portalT: PORTAL_EVERY, level: 1, hazardFrom: layout, drops: 0,
    peak: spec.escalating && type !== 'regular' ? SURVIVAL_PEAK : Infinity,
  };
  w.survival = st;
  const rng = new Rng(spec.seed ^ 0x5a1);
  for (let k = 0; k < PORTALS_START; k++) openPortal(w, rng.next());
  setHazardLevel(w, layout);
  computeField(w, w.field, false);
  computeField(w, w.fieldGhost, true);
  return w;
}

/**
 * A new portal (choice): on open floor at least 12 cells from every cadet and 10 from the other portals, away from
 * deadly floor, belts and tracks, the cells around it cleared of bricks so robots can come out.
 */
export function openPortal(w: World, roll = w.rng.next()): boolean {
  const st = w.survival;
  if (!st || st.portals.length >= PORTALS_MAX) return false;
  const hz = w.hazards;
  const cand: number[] = [];
  for (let y = 2; y < w.H - 2; y++) {
    for (let x = 2; x < w.W - 2; x++) {
      const i = y * w.W + x;
      const t = w.tiles[i];
      if (t !== Tile.Floor && t !== Tile.Soft) continue;
      if (hz.toxic?.[i] || hz.beamCells?.[i] || (hz.belt?.dirs[i] ?? -1) >= 0 || hz.pads.some((pd) => pd.x === x && pd.y === y)) continue;
      if (hz.trains?.tracks.some((tr) => tr.row === y)) continue;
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
