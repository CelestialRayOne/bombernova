// A Battle match on this PC (owner, 2026-12-15/16): the setup's seats (people and bots), the round being played and
// the rounds each side has won. First to N wins the match. RANDOM picks a new level type every round (choice).
import type { BattleSetup, BotLevel, SurvivalSetup } from '../core/modes';
import { suitColors } from '../core/skins';
import { type LevelType, SPECIAL_TYPES } from '../core/types';
import type { LocalPlayer, PlayDevice } from './party';

export interface MatchSeat {
  /** Suit colour: by setup slot (owner's eight colours). */
  color: number;
  /** 0..3 (teams on). */
  team: number;
  /** A computer player's level; null for a person. */
  bot: BotLevel | null;
  /** A person's controller or keys (none: one person, on every device). */
  device?: PlayDevice;
  /** Its tag: P1, P2... for people, CPU for bots; online, their name. */
  label: string;
  /** Ranked: its player left, and no bot plays it: out of this round and every one after. */
  gone?: boolean;
}

export interface BattleMatch {
  setup: BattleSetup;
  seats: MatchSeat[];
  /** 1, 2, 3... */
  round: number;
  /** Rounds won, by side (a team number when teams are on, else 100 + seat). */
  wins: Record<number, number>;
  /** This round's level type. */
  type: LevelType;
  seed: number;
  /** Ranked (owner, 2026-12-29): a player who leaves is gone, no bot plays for them, and nobody comes in. */
  ranked?: boolean;
}

/** Ranked: the seats whose players are still in it. */
export function seatsIn(m: BattleMatch): number[] {
  return m.seats.flatMap((s, i) => (s.gone ? [] : [i]));
}

/**
 * Ranked: who finished where once the match is over, by seat, best first: the winner, then by rounds won (as many:
 * level), and apart from them those who left.
 */
export function placements(m: BattleMatch, champion: number | null): { places: number[][]; left: number[] } {
  const wins = (i: number) => m.wins[seatSide(m, i)] ?? 0;
  const first = seatsIn(m).filter((i) => seatSide(m, i) === champion);
  const places = first.length ? [first] : [];
  const rest = seatsIn(m).filter((i) => !first.includes(i)).sort((a, b) => wins(b) - wins(a));
  for (const i of rest) {
    const g = places[places.length - 1];
    if (g && g !== first && wins(g[0]!) === wins(i)) g.push(i);
    else places.push([i]);
  }
  return { places, left: m.seats.flatMap((s, i) => (s.gone ? [i] : [])) };
}

export function seatSide(m: BattleMatch, i: number): number {
  return m.setup.teams ? m.seats[i]!.team + 1 : 100 + i;
}

function pickType(setup: BattleSetup, rnd: number): LevelType {
  if (setup.arena !== 'random') return setup.arena as LevelType;
  return SPECIAL_TYPES[Math.min(SPECIAL_TYPES.length - 1, Math.floor(rnd * SPECIAL_TYPES.length))]!;
}

/**
 * The suits of a match's seats (every slot that isn't empty, in slot order): each slot's own colour, but the suit you
 * bought in Cosmetics for yours (slot 1, YOU) before anyone else's (owner, 2026-12-17; suitColors).
 */
export function battleColors(setup: BattleSetup, worn: number | null): number[] {
  const slots = setup.slots.map((s, i) => ({ s, i })).filter(({ s }) => s.kind !== 'empty');
  return suitColors(slots.map(({ i }) => i), slots.map(({ i }) => (i === 0 ? worn : null)));
}

/**
 * A new match from the setup: every seat that isn't empty, in slot order. `people`: the devices of the people in it,
 * in the order of the people's slots (none: one person, who plays on everything). `worn`: the suit you wear from
 * Cosmetics (null: the usual colours).
 */
export function newMatch(setup: BattleSetup, people: PlayDevice[] | null, seed = Math.floor(Math.random() * 1e9), worn: number | null = null): BattleMatch {
  const seats: MatchSeat[] = [];
  const colors = battleColors(setup, worn);
  let person = 0;
  setup.slots.forEach((s) => {
    if (s.kind === 'empty') return;
    const bot = s.kind === 'bot' ? s.bot : null;
    const device = bot ? undefined : people?.[person];
    seats.push({ color: colors[seats.length]!, team: s.team, bot, ...(device ? { device } : {}), label: bot ? 'CPU' : `P${++person}` });
  });
  return { setup: structuredClone(setup), seats, round: 1, wins: {}, type: pickType(setup, (seed % 1000) / 1000), seed };
}

/** The next round, the last one's winning side (null: a draw) counted. */
export function nextRound(m: BattleMatch, winner: number | null): BattleMatch {
  const wins = { ...m.wins };
  if (winner !== null) wins[winner] = (wins[winner] ?? 0) + 1;
  const seed = (m.seed * 1103515245 + 12345) >>> 0;
  return { ...m, wins, round: m.round + 1, seed, type: pickType(m.setup, (seed % 1000) / 1000) };
}

/** The side that has won the match, if any. */
export function matchWinner(m: BattleMatch): number | null {
  for (const [side, n] of Object.entries(m.wins)) if (n >= m.setup.firstTo) return Number(side);
  return null;
}

/** How a side is named on the cards: a team's colour, or the seat's tag. */
export function sideName(m: BattleMatch, side: number, teamNames: readonly string[]): string {
  if (m.setup.teams) return `${teamNames[side - 1] ?? 'TEAM'} TEAM`;
  const seat = m.seats[side - 100];
  if (!seat) return '';
  // P1, P2... on one PC; online, the player's own name.
  return seat.bot ? `CPU ${side - 100 + 1}` : /^P\d+$/.test(seat.label) ? `PLAYER ${seat.label.slice(1)}` : seat.label;
}

/** A Survival run (owner): the setup it started from, the level type in play (RANDOM picked once), who plays. */
export interface SurvivalRun {
  setup: SurvivalSetup;
  type: LevelType;
  /** The people at this PC with their devices and suits (null: one person, on every device). */
  people: LocalPlayer[] | null;
  seed: number;
}

export function newRun(setup: SurvivalSetup, people: LocalPlayer[] | null, seed = Math.floor(Math.random() * 1e9)): SurvivalRun {
  const type = setup.arena === 'random' ? SPECIAL_TYPES[seed % SPECIAL_TYPES.length]! : (setup.arena as LevelType);
  return { setup: structuredClone(setup), type, people, seed };
}
