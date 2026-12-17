// Survival's scoreboards (owner, 2026-12-17): one for every level type, the plain arena too, and one of all of them,
// the ten best scores each; solo and co-op apart (owner, 2026-12-16: so are the leaderboards). Kept with the save.
import { SURVIVAL_DIFFICULTIES, type SurvivalDifficulty } from './survivalRules';
import { SPECIAL_TYPES, type LevelType } from './types';

/** One run on a scoreboard. */
export interface ScoreEntry {
  score: number;
  /** Seconds lasted. */
  time: number;
  /** Robots destroyed. */
  kills: number;
  escalating: boolean;
  /** Easy, Normal or Hard (owner, 2026-12-17; a score from before them was Normal). */
  difficulty: SurvivalDifficulty;
  players: number;
  /** The day it was played (YYYY-MM-DD). */
  date: string;
}

/** An entry on the board of every level type: which type it was. */
export interface OverallEntry extends ScoreEntry {
  type: LevelType;
}

/** The scoreboards, by level type and solo or co-op (boardKey). */
export type Boards = Record<string, ScoreEntry[]>;

/** Scores each board keeps. */
export const BOARD_SIZE = 10;

/** Every level type, the plain arena first, in the order the boards are shown. */
export const BOARD_TYPES: readonly LevelType[] = ['regular', ...SPECIAL_TYPES];

/** Where a level type's board is kept: `${type}:solo` or `${type}:coop`. */
export function boardKey(type: LevelType, coop: boolean): string {
  return `${type}:${coop ? 'coop' : 'solo'}`;
}

/** A level type's board, best first. */
export function boardOf(boards: Boards, type: LevelType, coop: boolean): readonly ScoreEntry[] {
  return boards[boardKey(type, coop)] ?? [];
}

/** The ten best of every level type's board together, best first (each board holds its own ten best, so these are). */
export function overallBoard(boards: Boards, coop: boolean): OverallEntry[] {
  const all: OverallEntry[] = [];
  for (const type of BOARD_TYPES) for (const e of boardOf(boards, type, coop)) all.push({ ...e, type });
  // Equal scores: the one played first stays ahead (a stable sort over the boards in their order, then by date).
  all.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
  return all.slice(0, BOARD_SIZE);
}

/**
 * A finished run goes on its level type's board if it is among the ten best there (an equal score goes after the one
 * already on it). Returns where it came on that board and on the board of every type (1 = best), null where it didn't
 * make it; `boards` is changed in place.
 */
export function addScore(boards: Boards, type: LevelType, e: ScoreEntry): { typeRank: number | null; overallRank: number | null } {
  const key = boardKey(type, e.players > 1);
  const list = [...(boards[key] ?? [])];
  let at = list.findIndex((q) => q.score < e.score);
  if (at < 0) at = list.length;
  if (at >= BOARD_SIZE || e.score <= 0) return { typeRank: null, overallRank: null };
  list.splice(at, 0, e);
  boards[key] = list.slice(0, BOARD_SIZE);
  const overall = overallBoard(boards, e.players > 1).findIndex((q) => q.type === type && sameEntry(q, e));
  return { typeRank: at + 1, overallRank: overall >= 0 ? overall + 1 : null };
}

function sameEntry(a: ScoreEntry, b: ScoreEntry): boolean {
  return a.score === b.score && a.time === b.time && a.kills === b.kills && a.date === b.date && a.escalating === b.escalating &&
    a.players === b.players && a.difficulty === b.difficulty;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, max: number): number | null =>
  (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(v, max) : null);

/** The boards as saved, cleaned: known keys, well-formed entries, best first, ten at most. */
export function sanitizeBoards(raw: unknown): Boards {
  const out: Boards = {};
  if (!isRecord(raw)) return out;
  for (const type of BOARD_TYPES) {
    for (const coop of [false, true]) {
      const key = boardKey(type, coop);
      const list = raw[key];
      if (!Array.isArray(list)) continue;
      const clean: ScoreEntry[] = [];
      for (const q of list) {
        if (!isRecord(q)) continue;
        const score = num(q.score, 1e12);
        const time = num(q.time, 360000);
        const kills = num(q.kills, 1e7);
        const players = num(q.players, 4);
        const date = typeof q.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : null;
        if (score === null || score <= 0 || time === null || kills === null || players === null || date === null) continue;
        const who = Math.max(1, Math.round(players));
        // A solo board holds solo runs, a co-op one co-op runs.
        if ((who > 1) !== coop) continue;
        const difficulty = SURVIVAL_DIFFICULTIES.includes(q.difficulty as SurvivalDifficulty) ? (q.difficulty as SurvivalDifficulty) : 'normal';
        clean.push({ score: Math.round(score), time, kills: Math.round(kills), escalating: q.escalating === true, difficulty, players: who, date });
      }
      clean.sort((a, b) => b.score - a.score);
      if (clean.length) out[key] = clean.slice(0, BOARD_SIZE);
    }
  }
  return out;
}
