// A Battle match online: rounds one after another inside the game itself, so every peer moves on to the next round on
// the same frame (on one PC the round card's countdown is the screen's; online it is the game's, 4 s as there).
import { createBattle } from '../core/battle';
import { sanitizeModes } from '../core/modes';
import { step } from '../core/sim';
import type { GameEvent, Input, World } from '../core/world';
import { type BattleMatch, matchWinner, nextRound, seatsIn, seatSide } from '../game/match';
import { leaveRun } from '../core/survival';
import { SUIT_COUNT } from '../core/skins';
import { TAKEOVER_BOT } from './game';
import { MAX_SEATS } from './protocol';
import type { NetGame, SeatMode, Who } from './session';
import { asWorld, decodeValue, encodeValue, hashValue, hashWorld, restore, snapshot, type Snapshot, worldOf } from './state';

/** The round card between rounds, as on one PC: 4 s. */
export const CARD_FRAMES = 240;
/**
 * Each round opens with a count (ROUND n, then GO!, 1.5 s as on one PC) during which the round's world waits: nobody
 * moves, bots neither (owner, 2026-12-18: the bots started before the players could). It's the game's own, so it ends
 * on the same frame on every PC.
 */
export const READY_FRAMES = 90;

/** A newcomer takes a seat in a match: a bot's (it keeps its team), or a new one at the end. */
function claim(m: BattleMatch, seat: number, who: Who): void {
  const st = m.seats[seat];
  if (st && !st.bot) return;
  // Their suit (or the first colour nobody else wears), their name.
  const used = new Set(m.seats.filter((_, i) => i !== seat).map((x) => x.color));
  let color = who.suit ?? st?.color ?? -1;
  if (color < 0 || (who.suit === null && used.has(color))) {
    color = 0;
    while (color < SUIT_COUNT - 1 && used.has(color)) color++;
  }
  if (st) m.seats[seat] = { ...st, bot: null, label: who.name, color };
  else if (seat === m.seats.length) {
    // A new seat: on the team with the fewest cadets (teams on).
    const count = [0, 1].map((t) => m.seats.filter((x) => x.team === t).length);
    m.seats.push({ color, team: m.setup.teams ? count.indexOf(Math.min(...count)) : 0, bot: null, label: who.name });
  }
}

export interface NetBattleState {
  /** The match as it stands: this round's seats, type, seed, and the rounds won so far. */
  match: BattleMatch;
  /** A round on, its card (before the next), or the match won (the last card stays up). */
  phase: 'play' | 'card' | 'over';
  /** Frames of the card still to go. */
  cardLeft: number;
  /** Frames of the round's opening count still to go (0: the round is on). */
  ready: number;
  /** The round just won: by which side (null: a draw), the match after it, and who has won it all (if anyone). */
  last: { winner: number | null; next: BattleMatch; champion: number | null } | null;
  /** Frames played since the match began (the session's frame), and the one the card came up on. */
  frame: number;
  cardFrom: number;
  /** The frame this round began on. */
  roundFrom: number;
  /** Seats newcomers have taken, from the next round (this one plays on as it began). */
  claims?: { seat: number; who: Who }[];
}

/** The world for a round of a match (what PlayScene.createBattle makes on one PC). */
export function roundWorld(m: BattleMatch): World {
  const s = m.setup;
  const w = createBattle({
    type: m.type, escalating: s.hazards === 'escalating', powerups: s.powerups, specials: s.specials, suddenDeath: s.suddenDeath,
    teams: s.teams, seats: m.seats.map((seat) => ({ bot: seat.bot, team: seat.team })), seed: m.seed,
  });
  // Ranked: no cadet for one who left (its place in the list stays, as seats go by it).
  m.seats.forEach((seat, i) => {
    if (seat.gone) Object.assign(w.players[i]!, { dead: true, deadT: 99, hp: 0, x: -9, y: -9, lastCell: -1 });
  });
  return w;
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
    seats: m.seats.map((s) => ({ color: s.color, team: s.team, bot: s.bot, label: s.label, ...(s.gone ? { gone: true } : {}) })),
    round: m.round, wins, type: m.type, seed: m.seed, ...(m.ranked ? { ranked: true } : {}),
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
    this.state = { match: m, phase: 'play', cardLeft: 0, ready: READY_FRAMES, last: null, frame: 0, cardFrom: -1, roundFrom: 0 };
    this.world = roundWorld(m);
  }

  step(inputs: readonly Input[]): void {
    const s = this.state;
    s.frame++;
    if (s.phase === 'over') return;
    if (s.match.ranked) {
      // Everyone else has left: the one still in it has won.
      const next = s.last?.next ?? s.match;
      const up = seatsIn(next);
      if (up.length < 2) {
        s.last = { winner: null, next, champion: up.length ? seatSide(next, up[0]!) : null };
        s.phase = 'over';
        s.cardFrom = s.frame;
        return;
      }
    }
    if (s.phase === 'play') {
      // The opening count: the round's world waits.
      if (s.ready > 0) {
        s.ready--;
        return;
      }
      step(this.world, inputs);
      if (this.world.status !== 'play') {
        const winner = this.world.battle?.winner ?? null;
        const next = nextRound(s.match, winner);
        // Newcomers' seats, from this next round on.
        for (const c of s.claims ?? []) claim(next, c.seat, c.who);
        delete s.claims;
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
      s.ready = READY_FRAMES;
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
    if (this.state.phase !== 'play' || this.state.ready > 0) return false;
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

  /**
   * A seat changes hands: 'bot', its player left, and a bot plays its cadet from now on, this round and every round
   * after; 'play' for someone new (one who joined the match while it was on), who takes a bot's seat (or a seat of
   * their own, new) from the next round: this round plays on as it was (owner, 2026-12-18: people join a match that
   * is on). Away and back change nothing here: the cadet just gets nothing pressed meanwhile.
   */
  seatChange(seat: number, mode: SeatMode, who: Who | null): void {
    const s = this.state;
    const each = (fn: (m: BattleMatch) => void) => {
      fn(s.match);
      if (s.last) fn(s.last.next);
    };
    if (mode === 'bot' && s.match.ranked) {
      // Over already: they were in it to the end.
      if (s.phase === 'over') return;
      each((m) => {
        if (m.seats[seat]) m.seats[seat] = { ...m.seats[seat]!, gone: true };
      });
      const p = this.world.players[seat];
      if (p) leaveRun(this.world, p);
      return;
    }
    if (mode === 'bot') {
      each((m) => {
        const st = m.seats[seat];
        if (st && !st.bot) m.seats[seat] = { ...st, bot: TAKEOVER_BOT, label: 'CPU' };
      });
      const p = this.world.players[seat];
      if (p && !p.bot && !p.dead) p.bot = { level: TAKEOVER_BOT, think: 0.3 + seat * 0.05, path: [], goal: 'idle', layAtEnd: false, fled: false };
      return;
    }
    if (mode !== 'play' || !who || s.phase === 'over') return;
    // The round on plays on as it began (its bot, its tags): the seat is theirs from the next round; a card already
    // up is that next round's.
    if (s.last) claim(s.last.next, seat, who);
    else (s.claims ??= []).push({ seat, who: { ...who } });
  }

  /**
   * Seats a newcomer could take, best first: a bot's (in the order they come), then a new one; none past eight, or
   * once the match is won. One already claimed for the next round isn't free.
   */
  freeSeats(): number[] {
    const s = this.state;
    if (s.phase === 'over' || s.match.ranked) return [];
    const m = s.last?.next ?? s.match;
    const taken = new Set((s.claims ?? []).map((c) => c.seat));
    const out = m.seats.flatMap((x, i) => (x.bot && !taken.has(i) ? [i] : []));
    const fresh = m.seats.length + (s.claims ?? []).filter((c) => c.seat >= m.seats.length).length;
    if (fresh < MAX_SEATS) out.push(fresh);
    return out;
  }
}
