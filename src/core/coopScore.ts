// The co-op campaign's high scores (owner, 2026-12-29): every level keeps the best score made on it in co-op, and they
// add up to one score for the campaign. Two things decide a level's score: how often a cadet died on it, and, those
// level, how fast it was cleared. Softcore and hardcore apart (choice: as everything else in the campaigns is).
//
// A death is a cadet dying for good: bled out, or the whole team down (owner: every cadet's counts; going down and being
// revived doesn't). Deaths are counted from the first try at a level until it is cleared in co-op, and saved as they
// happen, so restarting or leaving a level doesn't take them back. A later replay counts its own from zero.
import { levelInfo } from './levels';
import { type CampaignKind, type CoopBest, type CoopBoard, type CoopScores, LEVEL_COUNT, type Progress } from './types';

/** The most a level can score (choice). */
export const COOP_TOP = 10_000;
/** Seconds for each column of the arena that make half the speed's share (choice: longer levels take longer). */
export const COOP_PAR = 2.5;

export function emptyCoopScores(): CoopScores {
  return { soft: { best: {}, deaths: {} }, hard: { best: {}, deaths: {} } };
}

/**
 * A level's score. The deaths pick the band (none: 5,000 to 10,000; one: 3,333 to 5,000; two: 2,500 to 3,333 ...), the
 * time where in it: the bands never overlap, so no speed makes up for a death (owner: fewer deaths, a higher score; the
 * time is there because deathless runs would all be the same).
 */
export function coopScore(level: number, deaths: number, time: number): number {
  const top = COOP_TOP / (deaths + 1);
  const floor = COOP_TOP / (deaths + 2);
  const par = levelInfo(level).width * COOP_PAR;
  return Math.max(1, Math.floor(floor + (top - floor) * (par / (par + Math.max(0, time)))));
}

export const coopScoreOf = (level: number, b: Pick<CoopBest, 'deaths' | 'time'>): number => coopScore(level, b.deaths, b.time);

/** The testing cheat and brackets set no records (as in hardcore, owner, 2026-12-19). */
const testing = (p: Progress): boolean => !!(p.cheat || p.bracket);

/** A cadet died for good on a level in co-op. Returns the deaths on it so far. */
export function coopDeath(p: Progress, level: number): number {
  if (testing(p)) return 0;
  const d = p.coop[p.campaign].deaths;
  return (d[level] = (d[level] ?? 0) + 1);
}

/** Deaths on a level since it was last cleared in co-op. */
export const coopDeaths = (p: Progress, level: number): number => p.coop[p.campaign].deaths[level] ?? 0;

export interface CoopResult {
  score: number;
  deaths: number;
  /** The level's best before this (0: none). */
  before: number;
  newBest: boolean;
}

/** A level cleared in co-op: its score, kept if it beats the level's best. Null while testing. */
export function coopClear(p: Progress, level: number, run: Omit<CoopBest, 'deaths'>): CoopResult | null {
  if (testing(p)) return null;
  const board = p.coop[p.campaign];
  const deaths = board.deaths[level] ?? 0;
  delete board.deaths[level];
  const old = board.best[level];
  const time = Math.round(run.time * 10) / 10;
  const score = coopScore(level, deaths, time);
  const before = old ? coopScoreOf(level, old) : 0;
  // Level in score, the faster one.
  const newBest = !old || score > before || (score === before && time < old.time);
  if (newBest) board.best[level] = { ...run, deaths, time };
  return { score, deaths, before, newBest };
}

export interface CoopTotal {
  score: number;
  levels: number;
  deathless: number;
}

/** The campaign's co-op score: every level's best together. */
export function coopTotal(board: CoopBoard): CoopTotal {
  const t: CoopTotal = { score: 0, levels: 0, deathless: 0 };
  for (const [l, b] of Object.entries(board.best)) {
    if (!b) continue;
    t.score += coopScoreOf(Number(l), b);
    t.levels++;
    if (b.deaths === 0) t.deathless++;
  }
  return t;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;

/** The scores as saved, cleaned: levels that exist, well-formed entries. */
export function sanitizeCoop(raw: unknown): CoopScores {
  const out = emptyCoopScores();
  if (!isRecord(raw)) return out;
  for (const kind of ['soft', 'hard'] satisfies CampaignKind[]) {
    const board = raw[kind];
    if (!isRecord(board)) continue;
    const best = isRecord(board.best) ? board.best : {};
    const deaths = isRecord(board.deaths) ? board.deaths : {};
    for (let l = 1; l <= LEVEL_COUNT; l++) {
      const d = deaths[l];
      if (isCount(d, 1e6) && d > 0) out[kind].deaths[l] = d;
      const b = best[l];
      if (!isRecord(b) || !isCount(b.deaths, 1e6) || typeof b.time !== 'number' || !Number.isFinite(b.time) || b.time < 0) continue;
      if (!isCount(b.players, 4) || b.players < 2 || typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) continue;
      out[kind].best[l] = { deaths: b.deaths, time: Math.min(b.time, 360000), players: b.players, date: b.date };
    }
  }
  return out;
}
