// A Survival run online (owner, 2026-12-29): up to four cadets, one run, ending when nobody is left up. The same game
// as on one PC (core/survival.ts), with an opening count every PC ends on the same frame. Choices:
// - a player who leaves takes their cadet with them (it powers down: Survival has no bots), and one who comes back
//   finds it where it fell, for a teammate to bring back like any downed cadet;
// - someone new joins the run at once, beside a teammate who is up and as strong as the weakest of them (nobody waits
//   a run out: the owner's rule for Battle, which has rounds to wait for);
// - a dropped connection leaves the cadet standing for its player, as in Battle.
import { goDown } from '../core/coop';
import { MAX_COOP_PLAYERS, sanitizeModes, type SurvivalSetup } from '../core/modes';
import { step } from '../core/sim';
import { SUIT_COUNT } from '../core/skins';
import { createSurvival, joinRun, leaveRun } from '../core/survival';
import type { LevelType } from '../core/types';
import type { GameEvent, Input, World } from '../core/world';
import { READY_FRAMES } from './battle';
import type { NetGame, SeatMode, Who } from './session';
import { asWorld, decodeValue, encodeValue, hashValue, hashWorld, restore, snapshot, type Snapshot } from './state';

/** The rules of an online run: the host's choices, without the save's own times and scores. */
export type SurvivalRules = Pick<SurvivalSetup, 'arena' | 'hazards' | 'difficulty'>;

export interface NetRun {
  setup: SurvivalRules;
  /** The level type in play (RANDOM picked once). */
  type: LevelType;
  seed: number;
  /** `gone`: its player left, and the cadet with them. */
  seats: { color: number; label: string; gone?: boolean }[];
  /** Ranked: nobody comes in, and one who left doesn't come back. */
  ranked?: boolean;
}

/** How a run ended: the score everyone shares. */
export interface RunResult {
  score: number;
  /** Seconds lasted. */
  time: number;
  kills: number;
  drops: number;
}

export interface NetSurvivalState {
  run: NetRun;
  phase: 'play' | 'over';
  /** Frames of the opening count still to go. */
  ready: number;
  result: RunResult | null;
  /** Frames played since the run began, and the one it ended on. */
  frame: number;
  overAt: number;
}

export function survivalRules(s: SurvivalRules): SurvivalRules {
  const c = sanitizeModes({ survival: { arena: s.arena, hazards: s.hazards, difficulty: s.difficulty } }).survival;
  return { arena: c.arena, hazards: c.hazards, difficulty: c.difficulty };
}

/** The run with its fields in one fixed order (checksums see objects field by field, in order). */
export function canonicalRun(r: NetRun): NetRun {
  return { setup: survivalRules(r.setup), type: r.type, seed: r.seed, seats: r.seats.map((s) => ({ color: s.color, label: s.label, ...(s.gone ? { gone: true } : {}) })), ...(r.ranked ? { ranked: true } : {}) };
}

/** The first suit nobody else wears (theirs from Cosmetics if they wear one: two may wear the same). */
function suitFor(run: NetRun, suit: number | null): number {
  if (suit !== null) return suit;
  const used = new Set(run.seats.map((s) => s.color));
  let c = 0;
  while (c < SUIT_COUNT - 1 && used.has(c)) c++;
  return c;
}

export class NetSurvival implements NetGame {
  state: NetSurvivalState;
  /** The run's one world (the same object throughout). */
  readonly world: World;

  constructor(run: NetRun) {
    const r = canonicalRun(run);
    this.state = { run: r, phase: 'play', ready: READY_FRAMES, result: null, frame: 0, overAt: -1 };
    this.world = createSurvival({ type: r.type, escalating: r.setup.hazards === 'escalating', players: r.seats.length, seed: r.seed, difficulty: r.setup.difficulty });
  }

  step(inputs: readonly Input[]): void {
    const s = this.state;
    s.frame++;
    if (s.phase !== 'play') return;
    if (s.ready > 0) {
      s.ready--;
      return;
    }
    const w = this.world;
    step(w, inputs);
    if (w.status === 'play') return;
    s.phase = 'over';
    s.overAt = s.frame;
    // The time the last cadet went out (not counting its death playing out), as on one PC.
    s.result = {
      score: w.survival?.score ?? 0, time: Math.max(0, ...w.players.map((p) => w.time - p.deadT)), kills: w.kills, drops: w.survival?.drops ?? 0,
    };
  }

  takeEvents(): GameEvent[] {
    const e = this.world.events;
    this.world.events = [];
    return e;
  }

  /** Only a cadet that is up plays by its input. */
  inputMatters(seat: number): boolean {
    if (this.state.phase !== 'play' || this.state.ready > 0) return false;
    const p = this.world.players[seat];
    return !!p && (!p.dead || !!p.downed);
  }

  positions(): { x: number; y: number }[] {
    return this.world.players.map((p) => ({ x: p.x, y: p.y }));
  }

  save(): { state: NetSurvivalState; world: Snapshot } {
    return { state: structuredClone(this.state), world: snapshot(this.world) };
  }

  load(save: unknown): void {
    const sv = save as { state: NetSurvivalState; world: Snapshot };
    this.state = structuredClone(sv.state);
    restore(this.world, sv.world);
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
    const v = decodeValue(text) as { state?: NetSurvivalState; world?: unknown };
    if (!v || typeof v !== 'object' || !v.state || typeof v.state !== 'object' || !v.state.run) throw new Error('NetSurvival: not a run');
    restore(this.world, snapshot(asWorld(v.world)));
    this.state = v.state;
  }

  seatChange(seat: number, mode: SeatMode, who: Who | null): void {
    const s = this.state;
    const w = this.world;
    if (s.phase === 'over') return;
    const st = s.run.seats[seat];
    const p = w.players[seat];
    if (mode === 'bot') {
      if (!st || !p || st.gone) return;
      s.run.seats[seat] = { ...st, gone: true };
      leaveRun(w, p);
      return;
    }
    if (mode !== 'play' || !who) return;
    if (st && p) {
      // Not a seat whose player left: they are back from a dropped connection, and nothing changes.
      if (!st.gone) return;
      s.run.seats[seat] = { color: who.suit ?? st.color, label: who.name };
      if (p.dead && !p.downed && w.players.some((q) => q !== p && !q.dead)) goDown(w, p);
      return;
    }
    if (seat !== w.players.length || seat >= MAX_COOP_PLAYERS) return;
    s.run.seats.push({ color: suitFor(s.run, who.suit), label: who.name });
    joinRun(w);
  }

  /** A newcomer: a cadet of their own while there is room, else one whose player left (its own player's first: Session). */
  freeSeats(): number[] {
    if (this.state.phase === 'over' || this.state.run.ranked) return [];
    const out: number[] = [];
    if (this.world.players.length < MAX_COOP_PLAYERS) out.push(this.world.players.length);
    this.state.run.seats.forEach((x, i) => {
      if (x.gone) out.push(i);
    });
    return out;
  }
}
