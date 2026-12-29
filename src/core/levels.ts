// The level table: everything about level N is a pure function of N.
import { hashSeed } from './rng';
import { AREA_SCALE, type BossKind, LEVEL_COUNT, type LevelInfo, type LevelType, type RobotKind, SPECIAL_TYPES, type SpecialId } from './types';

// Echo Bombs come before Remote Control (owner, 2026-12-29: swapped, the strongest one later).
export const BOSSES: readonly { kind: BossKind; name: string; type: LevelType; reward: SpecialId | null }[] = [
  { kind: 'gearhead', name: 'Gearhead', type: 'ice', reward: 'kick' },
  { kind: 'hauler', name: 'Hauler', type: 'conveyor', reward: 'magnet' },
  { kind: 'weaver', name: 'Warp Weaver', type: 'teleport', reward: 'echo' },
  { kind: 'flicker', name: 'Flicker', type: 'quantum', reward: 'shield' },
  { kind: 'prism', name: 'Prism', type: 'laser', reward: 'pierce' },
  { kind: 'leviathan', name: 'Leviathan', type: 'water', reward: 'wallpass' },
  { kind: 'meteor', name: 'Meteor Caller', type: 'asteroid', reward: 'golden' },
  { kind: 'locomotor', name: 'Locomotor', type: 'train', reward: 'remote' },
  { kind: 'sludge', name: 'Sludge Titan', type: 'toxic', reward: 'slime' },
  { kind: 'inferno', name: 'Inferno Core', type: 'ice', reward: 'linger' },
  { kind: 'hydra', name: 'Hydra Array', type: 'laser', reward: 'line' },
  { kind: 'hive', name: 'Nano Hive', type: 'conveyor', reward: 'regen' },
  { kind: 'solar', name: 'Solar Tyrant', type: 'asteroid', reward: null },
  { kind: 'reaper', name: 'Void Reaper', type: 'teleport', reward: null },
  { kind: 'omega', name: 'Omega Prime', type: 'quantum', reward: null },
];

/**
 * Level at which each special type first appears: ice on the first boss (level 10), then a new one on every special
 * slot until all nine are in by level 30 (owner). Choice: water skips level 20 (a conveyor boss).
 */
export const TYPE_INTRO: Readonly<Record<LevelType, number>> = {
  regular: 1, ice: 10, conveyor: 12, teleport: 14, quantum: 16, laser: 18, water: 22, asteroid: 24, train: 26, toxic: 28,
};

/** Level at which each robot first appears. */
export const ROBOT_INTRO: Readonly<Record<RobotKind, number>> = {
  // void: only ever from a cursed portal (the easter egg), never in the level mix.
  walker: 1, laser: 3, hunter: 6, charger: 16, phantom: 31, splitter: 51, mini: 51, void: 100000,
};

export function levelWidth(level: number): number {
  if (level <= 100) return Math.round(17 + ((level - 1) * 44) / 99);
  return Math.round(61 + ((level - 100) * 10) / 50);
}

export function isBossLevel(level: number): boolean {
  return level % 10 === 0;
}

let extraCache: boolean[] | null = null;

/**
 * True when this non-boss level is a special-type slot. After level 10 every other level is special (owner: one in
 * two), and now and then the odd level between two specials is special too, making a run of three (owner). Choice:
 * about one decade in four gets such a run, never two runs back to back.
 */
export function isSpecialSlot(level: number): boolean {
  if (level <= 10 || isBossLevel(level)) return false;
  // Past level 30 every level is special (owner).
  if (level > 30) return true;
  if (level % 2 === 0) return true;
  if (!extraCache) {
    extraCache = [];
    for (let l = 11; l <= LEVEL_COUNT; l += 2) extraCache[l] = !extraCache[l - 2] && hashSeed(l, 4242) % 100 < 13;
  }
  return !!extraCache[level];
}

function typesAvailable(level: number): LevelType[] {
  return SPECIAL_TYPES.filter((t) => TYPE_INTRO[t] <= level);
}

export function levelType(level: number): LevelType {
  if (isBossLevel(level)) return BOSSES[level / 10 - 1]?.type ?? 'regular';
  if (!isSpecialSlot(level)) return 'regular';
  return slotTypes()[level] ?? 'regular';
}

let slotCache: LevelType[] | null = null;

/**
 * Special-slot types for the whole campaign, decided in order. A newly introduced type takes the first special slot
 * after its intro; otherwise the slot goes to one of the two types seen longest ago (seeded pick), so every type
 * comes round evenly and none repeats back to back. Boss levels count as a sighting of their type.
 */
function slotTypes(): LevelType[] {
  if (slotCache) return slotCache;
  const out: LevelType[] = [];
  const lastSeen: Partial<Record<LevelType, number>> = {};
  const pending = new Set<LevelType>();
  let prev: LevelType | null = null;
  for (let l = 1; l <= LEVEL_COUNT; l++) {
    for (const t of SPECIAL_TYPES) if (TYPE_INTRO[t] === l) pending.add(t);
    if (isBossLevel(l)) {
      const t = BOSSES[l / 10 - 1]?.type;
      if (t && t !== 'regular') {
        lastSeen[t] = l;
        pending.delete(t); // introduced by its boss
      }
      continue;
    }
    if (!isSpecialSlot(l)) continue;
    const avail = typesAvailable(l);
    if (!avail.length) continue;
    let pick: LevelType;
    if (pending.size) {
      pick = [...pending].sort((a, b) => TYPE_INTRO[a] - TYPE_INTRO[b])[0]!;
    } else {
      const order = [...avail].sort((a, b) => (lastSeen[a] ?? -1) - (lastSeen[b] ?? -1) || TYPE_INTRO[a] - TYPE_INTRO[b]);
      const fresh = order.filter((t) => t !== prev);
      const choices = fresh.length ? fresh : order;
      const pool = choices.slice(0, Math.min(2, choices.length));
      pick = pool[hashSeed(l, 77) % pool.length]!;
    }
    pending.delete(pick);
    prev = pick;
    lastSeen[pick] = l;
    out[l] = pick;
  }
  slotCache = out;
  return out;
}

/** How many times this type has appeared up to (and including) this level, mapped to 0..1. */
export function typeIntensity(level: number, type: LevelType): number {
  if (type === 'regular') return 0;
  const since = Math.max(0, level - TYPE_INTRO[type]);
  return Math.min(1, since / 80);
}

function robotMix(level: number): Partial<Record<RobotKind, number>> {
  const mix: Partial<Record<RobotKind, number>> = {};
  const add = (k: RobotKind, w: number) => {
    if (ROBOT_INTRO[k] <= level) mix[k] = w;
  };
  // Newer kinds start rare and grow towards an even share.
  const ramp = (k: RobotKind, full: number) => Math.min(full, 0.35 + (level - ROBOT_INTRO[k]) * 0.06) ;
  add('walker', Math.max(1.2, 4 - level * 0.03));
  add('laser', ramp('laser', 1.6));
  add('hunter', ramp('hunter', 1.6));
  add('charger', ramp('charger', 1.3));
  add('phantom', ramp('phantom', 1.2));
  add('splitter', ramp('splitter', 1.1));
  // Past level 20 the walker (now with its hook) is as common as the others (owner): the others' average share.
  if (level > 20) {
    const others = Object.entries(mix).filter(([k]) => k !== 'walker').map(([, v]) => v as number);
    if (others.length) mix.walker = others.reduce((a, b) => a + b, 0) / others.length;
  }
  return mix;
}

function newRobotAt(level: number): RobotKind | null {
  for (const [k, l] of Object.entries(ROBOT_INTRO) as [RobotKind, number][]) if (l === level && k !== 'mini') return k;
  return null;
}

export function levelInfo(level: number): LevelInfo {
  const lv = Math.max(1, Math.min(LEVEL_COUNT, Math.floor(level)));
  const boss = isBossLevel(lv) ? BOSSES[lv / 10 - 1] ?? null : null;
  const type = levelType(lv);
  const baseWidth = levelWidth(lv);
  // Boss levels: a shorter maze plus a 13-column arena on the right.
  const width = boss ? Math.max(46, Math.round(baseWidth * 0.7) + 13) : baseWidth;
  // Busier mazes (owner: levels felt empty); boss levels keep most of them on the way to the arena (owner). Taller
  // levels (17 rows) get more, so they are as busy as before.
  const robotsBase = Math.round((6 + (baseWidth - 17) * 0.62) * AREA_SCALE);
  const robots = boss ? Math.max(5, Math.round(robotsBase * 0.85)) : robotsBase;
  return {
    level: lv,
    width,
    type,
    intensity: typeIntensity(lv, type),
    introducesType: type !== 'regular' && TYPE_INTRO[type] === lv,
    boss: boss?.kind ?? null,
    bossIndex: boss ? lv / 10 : 0,
    robots,
    mix: robotMix(lv),
    newRobot: newRobotAt(lv),
    // Robot HP grows 7% of base per level so it keeps pace with the damage an upgrading player can afford
    // (walkers stay one hit, sturdier robots two or three). Bosses use their own gentler curve (boss.ts).
    hpScale: 1 + (lv - 1) * 0.07,
    dmgScale: 1 + (lv - 1) * 0.03,
    // Choice: +0.5% per level, x1.75 by level 150, to keep up with speed upgrades of +0.5 tiles/s.
    speedScale: 1 + (lv - 1) * 0.005,
    // Owner: more bricks, fewer steel walls.
    brickDensity: Math.min(0.68, 0.56 + lv * 0.001),
    wallDensity: 0.11 + Math.min(0.03, lv * 0.0003),
    seed: hashSeed(lv, 0xb0b),
    reward: boss?.reward ?? null,
  };
}

export function bossName(kind: BossKind): string {
  return BOSSES.find((b) => b.kind === kind)?.name ?? kind;
}

/**
 * How sharp robot AI is on a level, 0 (level 1) to 1 (level 120 and on): robots get gradually more evasive, flank
 * and cut you off more often, notice you from further away and fall back when hurt before striking again (owner:
 * smarter as the levels pass).
 */
export function aiSmarts(level: number): number {
  return Math.min(1, Math.max(0, (level - 1) / 119));
}

/**
 * How much of its wits a robot kind has on a level, 0..1. The green hunter has half up to level 50 in every mode
 * (owner, 2026-12-18: by level 20 it dodged every fire), and gets the rest back by level 60 (choice: no jump).
 * Every other kind: all of them.
 */
export function robotWits(kind: RobotKind, level: number): number {
  if (kind !== 'hunter') return 1;
  return 0.5 + 0.5 * Math.min(1, Math.max(0, (level - 50) / 10));
}

/** aiSmarts for one robot kind: its level curve times its wits (robotWits). */
export function kindSmarts(kind: RobotKind, level: number): number {
  return aiSmarts(level) * robotWits(kind, level);
}
