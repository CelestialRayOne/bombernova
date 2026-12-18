// A Battle match online: rounds one after another inside the game itself, so every peer moves on to the next round on
// the same frame (on one PC the round card's countdown is the screen's; online it is the game's, 4 s as there).
import { createBattle } from '../core/battle';
import { sanitizeModes } from '../core/modes';
import { step } from '../core/sim';
import type { GameEvent, Input, World } from '../core/world';
import { type BattleMatch, matchWinner, nextRound } from '../game/match';
import { TAKEOVER_BOT } from './game';
import type { NetGame } from './session';
import { asWorld, decodeValue, encodeValue, hashValue, hashWorld, restore, snapshot, type Snapshot, worldOf } from './state';

/** The round card between rounds, as on one PC: 4 s. */
export const CARD_FRAMES = 240;

export interface NetBattleState {
  /** The match as it stands: this round's seats, type, seed, and the rounds won so far. */
  match: BattleMatch;
  /** A round on, its card (before the next), or the match won (the last card stays up). */
  phase: 'play' | 'card' | 'over';
  /** Frames of the card still to go. */
  cardLeft: number;
  /** The round just won: by which side (null: a draw), the match after it, and who has won it all (if anyone). */
  last: { winner: number | null; next: BattleMatch; champion: number | null } | null;
  /** Frames played since the match began (the session's frame), and the one the card came up on. */
  frame: number;
  cardFrom: number;
  /** The frame this round began on. */
  roundFrom: number;
}

/** The world for a round of a match (what PlayScene.createBattle makes on one PC). */
export function roundWorld(m: BattleMatch): World {
  const s = m.setup;
  return createBattle({
    type: m.type, escalating: s.hazards === 'escalating', powerups: s.powerups, specials: s.specials, suddenDeath: s.suddenDeath,
    teams: s.teams, seats: m.seats.map((seat) => ({ bot: seat.bot, team: seat.team })), seed: m.seed,
  });
}

/**
 * The match with its fields in one fixed order, built the same way wherever it came from (a peer's message, the
 * host's own): checksums see objects field by field, in order. No devices online: every seat goes through the session.
 */
export function canonicalMatch(m: BattleMatch): BattleMatch {
  const setup = sanitizeModes({ battle: m.setup }).battle;
  const wins: Record<number, number> = {};
  for (const k of Object.keys(m.wins).map(Number).sort((a, b) => a - b)) wins[k] = m.wins[k]!;
  return {
    setup,
    seats: m.seats.map((s) => ({ color: s.color, team: s.team, bot: s.bot, label: s.label })),
    round: m.round, wins, type: m.type, seed: m.seed,
  };
}

interface Save {
  state: NetBattleState;
  world: Snapshot;
  round: number;
}

export class NetBattle implements NetGame {
  state: NetBattleState;
  /** This round's world (a new object every round: the screen starts over with it). */
  world: World;

  constructor(match: BattleMatch) {
    const m = canonicalMatch(match);
    this.state = { match: m, phase: 'play', cardLeft: 0, last: null, frame: 0, cardFrom: -1, roundFrom: 0 };
    this.world = roundWorld(m);
  }

  step(inputs: readonly Input[]): void {
    const s = this.state;
    s.frame++;
    if (s.phase === 'play') {
      step(this.world, inputs);
      if (this.world.status !== 'play') {
        const winner = this.world.battle?.winner ?? null;
        const next = nextRound(s.match, winner);
        const champion = matchWinner(next);
        s.last = { winner, next, champion };
        s.phase = champion !== null ? 'over' : 'card';
        s.cardLeft = CARD_FRAMES;
        s.cardFrom = s.frame;
      }
      return;
    }
    if (s.phase === 'card' && --s.cardLeft <= 0) {
      s.match = s.last!.next;
      s.last = null;
      s.phase = 'play';
      s.roundFrom = s.frame;
      this.world = roundWorld(s.match);
    }
  }

  takeEvents(): GameEvent[] {
    const e = this.world.events;
    this.world.events = [];
    return e;
  }

  /** Only a cadet still in the round plays by its input: nobody's input matters on a card or to a wreck. */
  inputMatters(seat: number): boolean {
    if (this.state.phase !== 'play') return false;
    const p = this.world.players[seat];
    return !!p && !p.dead && !p.bot;
  }

  positions(): { x: number; y: number }[] {
    return this.world.players.map((p) => ({ x: p.x, y: p.y }));
  }

  save(): Save {
    return { state: structuredClone(this.state), world: snapshot(this.world), round: this.state.match.round };
  }

  load(save: unknown): void {
    const sv = save as Save;
    const same = sv.round === this.state.match.round;
    this.state = structuredClone(sv.state);
    // Within the round: back into the same world object (the screen keeps it). Across rounds: that round's world.
    if (same) restore(this.world, sv.world);
    else this.world = worldOf(sv.world);
  }

  hash(): number {
    return (hashWorld(this.world) ^ Math.imul(hashValue(this.state), 0x9e3779b1)) >>> 0;
  }

  encode(): string {
    const events = this.world.events;
    this.world.events = [];
    try {
      return encodeValue({ state: this.state, world: this.world });
    } finally {
      this.world.events = events;
    }
  }

  decode(text: string): void {
    const v = decodeValue(text) as { state?: NetBattleState; world?: unknown };
    if (!v || typeof v !== 'object' || !v.state || typeof v.state !== 'object' || !v.state.match) throw new Error('NetBattle: not a match');
    const world = asWorld(v.world);
    const same = v.state.match.round === this.state.match.round;
    this.state = v.state;
    if (same) {
      restore(this.world, snapshot(world));
    } else this.world = world;
  }

  takeOver(seat: number): void {
    const s = this.state;
    // From now on, this round and every round after.
    const bot = (m: BattleMatch) => {
      const st = m.seats[seat];
      if (st && !st.bot) m.seats[seat] = { ...st, bot: TAKEOVER_BOT, label: 'CPU' };
    };
    bot(s.match);
    if (s.last) bot(s.last.next);
    const p = this.world.players[seat];
    if (p && !p.bot && !p.dead) p.bot = { level: TAKEOVER_BOT, think: 0.3 + seat * 0.05, path: [], goal: 'idle', layAtEnd: false, fled: false };
  }
}
