// Battle and Survival setups (owner, 2026-12-15): what players choose before a match, kept with the save. The
// modes' rules come later; these are the settings their menus offer.
import { type LevelType, SPECIAL_TYPES } from './types';

/** Players in one Battle (owner: 8). */
export const MAX_BATTLE_PLAYERS = 8;
/** Players in co-op campaign and Survival (owner: 4). */
export const MAX_COOP_PLAYERS = 4;

/**
 * Special levels in Battle (owner): Classic keeps a type at its simplest (only 1x1 meteors, the fewest train tracks...);
 * Escalating grows it over the round up to how the hardest campaign levels look, on the campaign's own progression.
 */
export type Hazards = 'classic' | 'escalating';
export const HAZARDS: readonly Hazards[] = ['classic', 'escalating'];

/** Battle bots (owner: Easy / Normal / Hard). */
export type BotLevel = 'easy' | 'normal' | 'hard';
export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard'];

/** 'regular' = no special level type (owner); 'random' picks one when the match starts (choice). */
export type ArenaType = LevelType | 'random';
export const ARENA_TYPES: readonly ArenaType[] = ['regular', ...SPECIAL_TYPES, 'random'];

/** Team colours when teams are on (choice: up to four, so 1v7, 3v4 and 2v2v2v2 all work). */
export const TEAM_COUNT = 4;

export type SlotKind = 'player' | 'bot' | 'empty';

export interface BattleSlot {
  kind: SlotKind;
  /** 0..TEAM_COUNT-1, used when teams are on. */
  team: number;
  bot: BotLevel;
}

export interface BattleSetup {
  arena: ArenaType;
  hazards: Hazards;
  /** Rounds needed to win the match (owner: 2/3, 3/5, 4/7 and so on: first to N). */
  firstTo: number;
  /** Seconds per round; 0 = no limit. */
  roundTime: number;
  /** Walls close in when the time runs out (owner: off by default). */
  suddenDeath: boolean;
  /** Teams (owner: any split, 1v7, 3v3, 3v4...) instead of every player for themselves. */
  teams: boolean;
  /** Share of bricks hiding a power-up (owner: 50% by default; a slider). */
  powerups: number;
  /** Chance a power-up is upgraded to a special one (owner: 10% by default; a slider). */
  specials: number;
  /** Slot 0 is you; the others are bots or empty (local play). Online, people take the seats. */
  slots: BattleSlot[];
}

export interface SurvivalSetup {
  arena: ArenaType;
}

export interface ModeSettings {
  battle: BattleSetup;
  survival: SurvivalSetup;
}

export const FIRST_TO: readonly number[] = [1, 2, 3, 4, 5];
export const ROUND_TIMES: readonly number[] = [60, 90, 120, 150, 180, 240, 300, 0];

export function defaultBattle(): BattleSetup {
  return {
    arena: 'regular',
    hazards: 'classic',
    firstTo: 3,
    roundTime: 150,
    suddenDeath: false,
    teams: false,
    powerups: 0.5,
    specials: 0.1,
    // Four players to start with, like the classic: you and three Normal bots.
    slots: Array.from({ length: MAX_BATTLE_PLAYERS }, (_, i): BattleSlot => ({
      kind: i === 0 ? 'player' : i < 4 ? 'bot' : 'empty',
      team: i % 2,
      bot: 'normal',
    })),
  };
}

export function defaultModes(): ModeSettings {
  return { battle: defaultBattle(), survival: { arena: 'regular' } };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
/** 0..1 in 5% steps. */
const share = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(0, Math.min(1, v)) * 20) / 20 : fallback;

export function sanitizeModes(raw: unknown): ModeSettings {
  const out = defaultModes();
  if (!isRecord(raw)) return out;
  const b = raw.battle;
  if (isRecord(b)) {
    const d = out.battle;
    d.arena = oneOf(b.arena, ARENA_TYPES, d.arena);
    d.hazards = oneOf(b.hazards, HAZARDS, d.hazards);
    d.firstTo = oneOf(b.firstTo, FIRST_TO, d.firstTo);
    d.roundTime = oneOf(b.roundTime, ROUND_TIMES, d.roundTime);
    if (typeof b.suddenDeath === 'boolean') d.suddenDeath = b.suddenDeath;
    if (typeof b.teams === 'boolean') d.teams = b.teams;
    d.powerups = share(b.powerups, d.powerups);
    d.specials = share(b.specials, d.specials);
    const slots: unknown = b.slots;
    if (Array.isArray(slots)) {
      d.slots = d.slots.map((def, i): BattleSlot => {
        const s: unknown = slots[i];
        if (!isRecord(s)) return def;
        // Slot 0 is always you.
        const kind: SlotKind = i === 0 ? 'player' : oneOf<SlotKind>(s.kind, ['bot', 'empty'], def.kind);
        const team = typeof s.team === 'number' && Number.isInteger(s.team) && s.team >= 0 && s.team < TEAM_COUNT ? s.team : def.team;
        return { kind, team, bot: oneOf(s.bot, BOT_LEVELS, def.bot) };
      });
    }
  }
  const s = raw.survival;
  if (isRecord(s)) out.survival.arena = oneOf(s.arena, ARENA_TYPES, out.survival.arena);
  return out;
}

/** How many seats are taken (you and the bots). */
export function battlePlayers(b: BattleSetup): number {
  return b.slots.filter((s) => s.kind !== 'empty').length;
}

/**
 * A match needs two sides: at least two players, and with teams on, at least two different teams among them.
 * Returns why not, or null when it can start.
 */
export function battleProblem(b: BattleSetup): string | null {
  const seats = b.slots.filter((s) => s.kind !== 'empty');
  if (seats.length < 2) return 'Add at least one more player or bot.';
  if (b.teams && new Set(seats.map((s) => s.team)).size < 2) return 'Put players on at least two teams.';
  return null;
}
