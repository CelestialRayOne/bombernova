// Shared types and constants of the simulation. Coordinates are in tiles; cell (x, y) has its centre at (x, y).
import type { ModeSettings } from './modes';
import type { Skins } from './skins';

/**
 * Rows of every arena, border included (owner, 2026-12-16: 17 for everything, like the Battle arena; it was 13, then
 * 15 for a day). 17 rows fill a 16:9 screen about 31 tiles wide.
 */
export const ROWS = 17;
/**
 * How much bigger a level's inside is than with 13 rows (11 inside): robots per level grow by this (as busy as before),
 * scraps per brick and per robot shrink by it, so total income stays on the balance curve (as when levels grew before).
 */
export const AREA_SCALE = (ROWS - 2) / 11;
export const LEVEL_COUNT = 150;
export const STEP = 1 / 60;

export type Dir = 0 | 1 | 2 | 3; // up, right, down, left
export const DX: readonly number[] = [0, 1, 0, -1];
export const DY: readonly number[] = [-1, 0, 1, 0];
export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;
export const isHorizontal = (d: Dir): boolean => d === 1 || d === 3;

export const enum Tile {
  Floor = 0,
  Hard = 1,
  Soft = 2,
  Border = 3,
  Emitter = 4, // laser emitter, indestructible
  Quantum = 5, // flickering hard wall (solidity in World.quantumSolid)
}

export type LevelType = 'regular' | 'ice' | 'conveyor' | 'teleport' | 'quantum' | 'laser' | 'water' | 'asteroid' | 'train' | 'toxic';
export const SPECIAL_TYPES: readonly LevelType[] = ['ice', 'conveyor', 'teleport', 'quantum', 'laser', 'water', 'asteroid', 'train', 'toxic'];

export type RobotKind = 'walker' | 'laser' | 'hunter' | 'charger' | 'phantom' | 'splitter' | 'mini' | 'void';
export const ROBOT_KINDS: readonly RobotKind[] = ['walker', 'laser', 'hunter', 'charger', 'phantom', 'splitter', 'mini', 'void'];

export type Category = 'bomb' | 'move' | 'flame' | 'util';
export const CATEGORIES: readonly Category[] = ['bomb', 'move', 'flame', 'util'];

export type SpecialId =
  | 'remote' | 'echo' | 'line'
  | 'magnet' | 'wallpass' | 'slime'
  | 'golden' | 'pierce' | 'linger'
  | 'kick' | 'shield' | 'regen';

export const SPECIAL_CATEGORY: Readonly<Record<SpecialId, Category>> = {
  remote: 'bomb', echo: 'bomb', line: 'bomb',
  magnet: 'move', wallpass: 'move', slime: 'move',
  golden: 'flame', pierce: 'flame', linger: 'flame',
  kick: 'util', shield: 'util', regen: 'util',
};
export const SPECIAL_IDS = Object.keys(SPECIAL_CATEGORY) as SpecialId[];

/** The upgrades Survival hands out as power-ups too. */
export type PowerUpgrade = 'damage' | 'hp' | 'range' | 'speed' | 'bombs';
export const POWER_UPGRADES: readonly PowerUpgrade[] = ['damage', 'hp', 'range', 'speed', 'bombs'];
/** The Gear Shop's: those and the fuse, which only the campaign has (owner, 2026-12-29; choice: the campaign only). */
export type BasicUpgrade = PowerUpgrade | 'fuse';
export const BASIC_UPGRADES: readonly BasicUpgrade[] = [...POWER_UPGRADES, 'fuse'];
/** The usual bomb fuse in tenths of a second (owner, 2026-12-29: 2 s, it was 2.2): the longest that can be chosen. */
export const LONGEST_FUSE = 20;

export type BossKind =
  | 'gearhead' | 'hauler' | 'weaver' | 'flicker' | 'prism' | 'leviathan' | 'meteor' | 'locomotor'
  | 'sludge' | 'inferno' | 'hydra' | 'hive' | 'solar' | 'reaper' | 'omega';

export interface Settings {
  sfx: number; // 0..1
  music: number; // 0..1
  /** action -> key codes (KeyboardEvent.code) */
  keys: Record<string, string[]>;
  /** Player 2's keys when two players share the keyboard (owner: two sets in the menu). */
  keys2?: Record<string, string[]>;
  /** Joystick size multiplier for touch. */
  stick: number;
  shake: boolean;
  /** Players muted in the chat, by their Steam id (the name as it was, for the save's reader). */
  muted?: { id: string; name: string }[];
}

/** The two campaigns (owner, 2026-12-19): softcore (a death costs scraps) and hardcore (a death resets it all). */
export type CampaignKind = 'soft' | 'hard';

/** The best co-op clear of a level (coopScore.ts works its score out from it). */
export interface CoopBest {
  /** Cadets' deaths on the level up to this clear. */
  deaths: number;
  /** Seconds the clear took. */
  time: number;
  players: number;
  /** The day it was played (YYYY-MM-DD). */
  date: string;
}
/** A campaign's co-op scores: each level's best, and the deaths on levels not cleared (again) yet. */
export interface CoopBoard {
  best: Partial<Record<number, CoopBest>>;
  deaths: Partial<Record<number, number>>;
}
export type CoopScores = Record<CampaignKind, CoopBoard>;

/** One campaign's own progress: what a hardcore death wipes, and what is kept apart between the two campaigns. */
export interface CampaignSlot {
  unlocked: number;
  gold: number;
  earned: number;
  basic: Record<BasicUpgrade, number>;
  fuse: number;
  cat: Record<Category, number>;
  owned: SpecialId[];
  equipped: Record<Category, SpecialId | null>;
  cleared: number[];
  found: number[];
  prized: number[];
}

export interface Progress {
  version: 1;
  /** Highest level the player may start. */
  unlocked: number;
  gold: number;
  basic: Record<BasicUpgrade, number>;
  /** The bomb fuse chosen in the Gear Shop, in tenths of a second (owner, 2026-12-29; progress.ts fuseOf). */
  fuse: number;
  /** Category upgrade levels. */
  cat: Record<Category, number>;
  owned: SpecialId[];
  equipped: Record<Category, SpecialId | null>;
  /** Tutorial/intro flags already shown. */
  seen: string[];
  settings: Settings;
  /** Levels completed at least once (for the first-clear bonus). */
  cleared: number[];
  /** Levels whose hidden upgrade has been found (one per level, ever: owner). */
  found: number[];
  /** Boss levels whose boss has given its prize, a special or an upgrade (one each, ever: progress.ts bossPrize). */
  prized: number[];
  /** Total deaths (stats only). */
  deaths: number;
  /** The Battle and Survival setups last chosen. */
  modes: ModeSettings;
  /** Cosmetics: looks bought and worn (src/core/skins.ts). */
  skins: Skins;
  /**
   * Which campaign the campaign fields above (unlocked ... found, earned) belong to (owner, 2026-12-19): softcore, the
   * usual one, or hardcore, where one death starts the whole campaign over (core/hardcore.ts).
   */
  campaign: CampaignKind;
  /** Scraps this campaign has collected in all, spent ones included (a fallen hardcore run's deposit). */
  earned: number;
  /** The other campaign, put away while this one is played; null until it is first picked. */
  shelf: CampaignSlot | null;
  /** Cosmetics-only scraps: what fallen hardcore runs deposited. Never spent on campaign upgrades. */
  vault: number;
  /** Hardcore records: the most levels one hardcore run cleared before it fell, and how many runs fell. */
  hcBest: number;
  hcFalls: number;
  /** The co-op campaign's high scores, by level (owner, 2026-12-29; coopScore.ts). */
  coop: CoopScores;
  /** The testing cheat is on (owner): the save as it was before, to put back when it is typed again. */
  cheat?: Progress;
  /** A testing bracket is on (owner, MAX10, MAX20 ...): the save as it was before, put back by MAX0 (brackets.ts). */
  bracket?: Progress;
}

/** What the player brings into a level, derived from Progress. */
export interface Loadout {
  maxHp: number;
  /** Seconds a bomb takes to go off, remote ones aside (none: the usual FUSE). */
  fuse?: number;
  damage: number;
  range: number;
  speed: number;
  bombs: number;
  specials: Partial<Record<Category, SpecialId>>;
  /** Battle: every special picked up is kept, several of a kind at once (owner, 2026-12-17: power-ups stack). */
  extra?: SpecialId[];
  cat: Record<Category, number>;
  /**
   * Survival: each special's own level (owner, 2026-12-18: two Lingering Flames and a Golden Flame are Lingering at
   * level 1 and Golden at 0, not both at their kind's level 2). A special not here goes by its kind's level (cat).
   */
  lv?: Partial<Record<SpecialId, number>>;
}

/** Whether a loadout has this special: in its kind's slot, or (Battle) carried besides. */
export function hasSpecial(lo: Loadout, id: SpecialId): boolean {
  return lo.specials[SPECIAL_CATEGORY[id]] === id || !!lo.extra?.includes(id);
}

/**
 * A special's level: its own (Survival: each one levels by itself), else its kind's (the campaign's Gear Shop upgrades
 * a whole kind; Battle has everything at the top).
 */
export function specialLv(lo: Loadout, id: SpecialId): number {
  return lo.lv?.[id] ?? lo.cat[SPECIAL_CATEGORY[id]];
}

export interface LevelInfo {
  level: number;
  width: number;
  type: LevelType;
  /** 0..1 strength of the special type's hazard (water ignores it). */
  intensity: number;
  /** First appearance of this type (shows the intro card). */
  introducesType: boolean;
  boss: BossKind | null;
  bossIndex: number; // 1..15, 0 when no boss
  robots: number;
  /** Relative weights per robot kind available at this level. */
  mix: Partial<Record<RobotKind, number>>;
  /** Robot kind first met here (shows the intro card). */
  newRobot: RobotKind | null;
  hpScale: number;
  dmgScale: number;
  /** Robot speed multiplier for this level (they keep up with a faster cadet: owner). */
  speedScale: number;
  brickDensity: number;
  wallDensity: number;
  seed: number;
  /** Special unlocked by this level's boss, if any. */
  reward: SpecialId | null;
  /**
   * A Battle or Survival arena (choice): no room sealed off behind steel with only a teleport pad in, since neither the
   * bots nor the robots follow anyone through a pad: whoever went in could never be got at.
   */
  arena?: boolean;
}
