// Nova Rating (owner, 2026-12-29): what ranked Battle and ranked Survival are matched by and played for, one number for
// each mode. The rules only, no game and no network: the rating server (server/) and the game both use this file, so it
// imports nothing. Tier names are the owner's; every number here is a choice, to be tuned once people play.

export type RankedMode = 'battle' | 'survival';

/** Everyone starts here, and never falls below the floor. */
export const RATING_START = 1000;
export const RATING_FLOOR = 100;

export interface Tier {
  name: 'SPARK' | 'EMBER' | 'BLAZE' | 'INFERNO' | 'SUPERNOVA';
  /** The lowest rating in it. */
  from: number;
  color: string;
}
export const TIERS: readonly Tier[] = [
  { name: 'SPARK', from: 0, color: '#9fb4d8' },
  { name: 'EMBER', from: 900, color: '#ff9a4d' },
  { name: 'BLAZE', from: 1100, color: '#ffd23e' },
  { name: 'INFERNO', from: 1300, color: '#ff5a5a' },
  { name: 'SUPERNOVA', from: 1500, color: '#c78bff' },
];

export function tierOf(rating: number): Tier {
  let t = TIERS[0]!;
  for (const x of TIERS) if (rating >= x.from) t = x;
  return t;
}

/** The most a game moves a rating: more for the first ten (the start is only a guess), then steady. */
export const PLACING_GAMES = 10;
export const stepFor = (games: number): number => (games < PLACING_GAMES ? 48 : 28);

/** A player as a match rates them: their rating and games before it. */
export interface Rated {
  id: string;
  rating: number;
  games: number;
}

/**
 * How a match ended, as each player's PC tells the server. Battle: who finished where, best first, those level with
 * each other together; Survival: the team's score. `left`: who left it before its end (by quitting, or by a connection
 * gone 60 s): last, all of them alike.
 */
export type RankedResult =
  | { mode: 'battle'; places: string[][]; left: string[] }
  | { mode: 'survival'; score: number; left: string[] };

const clampRating = (r: number): number => Math.max(RATING_FLOOR, Math.round(r));

/**
 * Battle: each pair of players is a duel the better placed one won (a tie: half each), against what their ratings said
 * would happen, averaged over the opponents. Two who both left are level, and both lose to everyone who stayed.
 */
export function rateBattle(players: readonly Rated[], places: readonly (readonly string[])[], left: readonly string[]): Map<string, number> {
  const rank = new Map<string, number>();
  places.forEach((g, i) => g.forEach((id) => rank.set(id, i)));
  for (const id of left) rank.set(id, places.length);
  const out = new Map<string, number>();
  for (const p of players) {
    let sum = 0;
    let n = 0;
    for (const q of players) {
      if (q === p) continue;
      const a = rank.get(p.id) ?? places.length;
      const b = rank.get(q.id) ?? places.length;
      const both = left.includes(p.id) && left.includes(q.id);
      const got = both ? 0 : a < b ? 1 : a > b ? 0 : 0.5;
      sum += got - 1 / (1 + 10 ** ((q.rating - p.rating) / 400));
      n++;
    }
    out.set(p.id, clampRating(p.rating + (n ? (stepFor(p.games) * sum) / n : 0)));
  }
  return out;
}

/** The score a team of two at the starting rating is expected to make, and how much rating doubles it. */
export const SURVIVAL_PAR = 20_000;
export const SURVIVAL_DOUBLE = 150;
export function expectedScore(teamRating: number, players: number): number {
  // More cadets meet more robots, each worth points.
  return SURVIVAL_PAR * (0.5 + 0.25 * players) * 2 ** ((teamRating - RATING_START) / SURVIVAL_DOUBLE);
}

/**
 * Survival: the team against the score expected at its average rating: twice it (or more) is the whole step up, half
 * of it (or less) the whole step down. One who left takes the whole step down, whatever the others made of it.
 */
export function rateSurvival(players: readonly Rated[], score: number, left: readonly string[]): Map<string, number> {
  const team = players.reduce((n, p) => n + p.rating, 0) / Math.max(1, players.length);
  const did = Math.max(-1, Math.min(1, Math.log2(Math.max(1, score) / expectedScore(team, players.length))));
  return new Map(players.map((p) => [p.id, clampRating(p.rating + stepFor(p.games) * (left.includes(p.id) ? -1 : did))]));
}

export function rate(players: readonly Rated[], r: RankedResult): Map<string, number> {
  return r.mode === 'battle' ? rateBattle(players, r.places, r.left) : rateSurvival(players, r.score, r.left);
}

/** The result with its lists in one fixed order, as text: the same on every PC that saw the same match. */
export function resultKey(r: RankedResult): string {
  const left = [...r.left].sort();
  return JSON.stringify(r.mode === 'battle' ? { mode: r.mode, places: r.places.map((g) => [...g].sort()), left } : { mode: r.mode, score: r.score, left });
}

/** A result from outside, checked against who played: every player once, in a place or left (null: nonsense). */
export function parseResult(v: unknown, mode: RankedMode, players: readonly string[]): RankedResult | null {
  if (typeof v !== 'object' || v === null) return null;
  const r = v as Record<string, unknown>;
  const ids = (x: unknown): x is string[] => Array.isArray(x) && x.every((i) => typeof i === 'string' && players.includes(i));
  if (r.mode !== mode || !ids(r.left) || new Set(r.left).size !== r.left.length) return null;
  const left = [...r.left];
  if (mode === 'survival') {
    return typeof r.score === 'number' && Number.isFinite(r.score) && r.score >= 0 && r.score < 1e12 ? { mode, score: Math.round(r.score), left } : null;
  }
  if (!Array.isArray(r.places) || !r.places.every((g) => ids(g) && g.length > 0)) return null;
  const places = (r.places as string[][]).map((g) => [...g]);
  const all = [...places.flat(), ...left];
  return all.length === players.length && new Set(all).size === all.length ? { mode, places, left } : null;
}

/** How far apart in rating a search accepts, after waiting this long (owner: it loosens, so everyone gets to play). */
export function searchSpan(waited: number): number {
  return waited < 15 ? 50 : waited < 30 ? 100 : waited < 50 ? 200 : waited < 80 ? 400 : Infinity;
}
