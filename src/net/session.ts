// Online play's engine: rollback netcode (GGPO's way), the choice for the least delay and no desync (2026-12-18).
//
// Every peer runs the whole game itself from everyone's inputs; only inputs cross the network. Your own input
// counts after a short delay (a frame or a few, from the ping), and the game never waits for anyone else's: what
// it hasn't got yet is guessed (they keep doing what they were doing), and when the real input comes and differs,
// the game goes back to that frame and plays it again, at once, in the same screen frame, so you see the right thing.
// The game is deterministic (state.ts), so peers stay in step bit for bit; a checksum now and then proves it, and a
// peer that ever fell out of step would be given the host's game (resync).
//
// No one waits on a host: peers send their inputs to every other peer directly. The host is only the peer that keeps
// the seat schedule (who plays which seat from which frame) and whose game a peer coming in takes:
// - nobody is ever replaced for standing still (owner, 2026-12-18): an idle player's PC still sends its inputs;
// - a PC that goes quiet (its connection drops, the window freezes) is waited for a moment, then its cadet stands
//   and waits for it (nothing pressed: never a bot), and the player takes it back as soon as their PC is heard again;
// - a player who leaves the match on purpose has a bot play their cadet from an agreed frame;
// - someone joining a match already on watches the round, and plays from the next one (Battle).
// When the host goes quiet or leaves, the next one in line takes over (owner: very important), and an old host
// coming back finds the newer one in charge and takes its game.
import type { GameEvent, Input } from '../core/world';
import { NEUTRAL, packInput, predictNext, unpackInput } from './inputs';
import { EventLedger } from './ledger';
import {
  type Control, type Cut, decodeControl, decodeInput, encodeControl, encodeInput, type InputPacket, type InputRun, kindOf, MAX_ORDER,
  MAX_RUN, MAX_SEATS, MSG_CONTROL, MSG_INPUT, type Sched, type SeatMode, type SeatSpan, type Who,
} from './protocol';

export type PeerId = string;
export type { Sched, SeatMode, SeatSpan, Who } from './protocol';

/** The game the session runs: one frame at a time from every seat's input, and its state to save and compare. */
export interface NetGame {
  /** One frame; every seat's input in seat order (MAX_SEATS of them; a seat nobody plays gets the neutral input). */
  step(inputs: readonly Input[]): void;
  /** What the last step made happen (sounds, effects); taken by the session after each step. */
  takeEvents(): GameEvent[];
  save(): unknown;
  load(save: unknown): void;
  hash(): number;
  /** The state as text for a peer out of step (or coming in), and back. */
  encode(): string;
  decode(text: string): void;
  /**
   * A seat changes hands on this frame (a new span of the schedule): 'bot', its player left and a bot plays its cadet
   * from now on; 'play' after a bot or nobody, a newcomer takes it (from the next round, in Battle). 'away', and back
   * to 'play' after it, change nothing in the game itself (only the inputs: nothing pressed meanwhile).
   */
  seatChange(seat: number, mode: SeatMode, who: Who | null): void;
  /** Seats a newcomer could take, best first (a bot's, then an empty one); none: no room. */
  freeSeats?(): number[];
  /**
   * Whether a seat's input can change anything this frame (not when its cadet is out, a bot's, or between rounds):
   * a guess that was wrong where it couldn't matter needs no roll back. Missing: always.
   */
  inputMatters?(seat: number): boolean;
  /** Every seat's cadet's position (tiles), to tell the screen how far a roll back moved each one (smoothing). */
  positions?(): { x: number; y: number }[];
}

type Resync = Extract<Control, { t: 'resync' }>;

export interface SessionOptions {
  self: PeerId;
  /** Who plays each seat at the start (null: a bot of the game's own, or nobody). Not needed when joining. */
  seats?: readonly (PeerId | null)[];
  /** Every peer in the order they'd be host: the first is the host. Not needed when joining. */
  order?: readonly PeerId[];
  /** The players' names and suits. */
  who?: Readonly<Record<PeerId, Who>>;
  /** Frames your own input waits before it counts (see inputDelay). */
  delay: number;
  /** Frames the game may run ahead of the last one with everyone's input before it waits for them. */
  maxPrediction?: number;
  /** ms since some fixed moment. */
  now: () => number;
  send: (to: PeerId, data: Uint8Array, reliable: boolean) => void;
  /** No packet from a PC for this long: it has gone quiet (ms; its cadet then waits for it). */
  awayAfter?: number;
  /** Ranked: one quiet this long (ms) counts as having left (never, otherwise: owner). */
  leaveAfter?: number;
  /** Joining a match already on (or coming back to one): the host's game to start from. */
  welcome?: Resync;
}

/** 60 frames a second, like every other mode. */
export const FRAME_MS = 1000 / 60;
/** Frames of guessing before the game waits (167 ms of ping that never costs your own input any delay). */
export const MAX_PREDICTION = 10;
/** A checksum every half second. */
export const CHECK_EVERY = 30;
/**
 * Silence after which a PC counts as away (ms; owner, 2026-12-18: nobody is ever replaced for it). Until then the
 * game waits for it (the HUD says so, counting down); then it plays on with that cadet standing still, and the
 * player takes it back the moment their PC is heard again.
 */
export const AWAY_AFTER = 3000;
/**
 * A seat that starts taking a player's inputs again (back from away, a newcomer's) does so this many frames past the
 * host's own next input: by then everyone has the host's word (no guess ever made of it to go back on).
 */
export const DECIDE_AHEAD = 20;
/**
 * The host silent this long has gone for good, even to a PC that hears nobody else (one that hears others takes over
 * after AWAY_AFTER; one on its own may be the one cut off, and waits for the host's game until then).
 */
export const HOST_GONE = 15000;
/** Knowing of a newer schedule this long without getting it: the match has gone on without us. */
const STALE_GIVE_UP = 20000;
/** A peer still on an older schedule than the host's is sent it again this often (ms). */
const SCHED_AGAIN = 1000;
/** A PC coming back (or in) is sent the host's game at most this often (ms). */
const RESYNC_EVERY = 1000;
/**
 * The host passes a seat's inputs on to a peer that is this many frames short of what the host has (their own
 * connection to each other failing): the mesh mends itself through the host.
 */
const RELAY_LAG = 8;
/** Once it has started passing a seat's inputs on to a peer, the host keeps it up this long (ms), not in bursts. */
const RELAY_HOLD = 5000;

const INPUT_RING = 512;
const MASK = INPUT_RING - 1;
const SNAP_RING = 64;
const MAX_STEPS_PER_TICK = 6;
/** Inputs sent with a cut, back from it: no peer can be further behind on them (twice the guessing, and a check). */
const CUT_BACK = 4 * MAX_PREDICTION + CHECK_EVERY;

/**
 * Input delay for a ping (choice, 2026-12-18): half the one-way trip, 1 to 3 frames. Rollback hides the rest: a
 * frame of your own input waiting (17 ms) is about what a screen adds anyway; more than 3 (50 ms) starts to be felt,
 * so past that the guessing does the work, up to MAX_PREDICTION.
 */
export function inputDelay(rttMs: number): number {
  const oneWay = rttMs / 2 / FRAME_MS;
  return Math.max(1, Math.min(3, Math.round(oneWay / 2)));
}

interface Peer {
  id: PeerId;
  /** For each seat: the last frame this peer has all the inputs of. */
  acks: Map<number, number>;
  lastHeard: number;
  /** Since when it can't be heard (null: it can). */
  quietFrom: number | null;
  heard: boolean;
  rtt: number;
  rttSamples: number;
  /** Its latest packet's frame and advantage, and when that came. */
  frame: number;
  frameAt: number;
  advantage: number;
  /** Its last ping time, to echo back, and when it came. */
  ping: number;
  pingAt: number;
  /** The schedule it says it has. */
  term: number;
  version: number;
  /** Gone from the match for good (by the schedule). */
  left: boolean;
  /** It said it is leaving (or the lobby did): when we're host, its seats go to bots. */
  leaving: boolean;
  /** The host: when it was last sent our game, whether it has taken it (since it went quiet or came in), whether
   * it wants a seat (a newcomer), and when it was last sent our schedule again. */
  resyncAt: number;
  synced: boolean;
  wantsSeat: boolean;
  schedAt: number;
}

export interface SessionStats {
  frame: number;
  confirmed: number;
  delay: number;
  /** Round trip to each peer still here (ms). */
  pings: { peer: PeerId; rtt: number }[];
  rollbacks: number;
  rolledFrames: number;
  maxRollback: number;
  stalls: number;
  /**
   * Waiting for these peers' inputs right now, how long the longest of them has been quiet (ms), and how long until
   * the match goes on without them (their cadets standing, waiting for them; ms).
   */
  waitingFor: PeerId[];
  quietMs: number;
  goesOnIn: number;
  /** Players whose PCs can't be heard: their cadets wait for them. */
  away: PeerId[];
  desyncs: number;
  resyncs: number;
}

/** What one tick did. */
export interface TickResult {
  /** Frames advanced (new ones). */
  frames: number;
  /** Events to show now (each once, rolling back or not). */
  events: GameEvent[];
  /** Couldn't go on: someone's inputs are too far behind. */
  stalled: boolean;
  /** How far roll backs moved cadets, at the same frame (the screen eases them over instead of jumping). */
  moved: { seat: number; dx: number; dy: number }[];
}

/** Who a new schedule says went away, came back, left or joined (the screen tells the players). */
export interface SeatNews {
  away: PeerId[];
  back: PeerId[];
  left: PeerId[];
  joined: PeerId[];
}

const newer = (t1: number, v1: number, t2: number, v2: number): boolean => t1 > t2 || (t1 === t2 && v1 > v2);

/** How a seat is played at frame f, by its spans. */
export function spanAt(spans: readonly SeatSpan[], f: number): SeatSpan {
  for (let i = spans.length - 1; i > 0; i--) if (spans[i]!.from <= f) return spans[i]!;
  return spans[0]!;
}

const lastSpan = (spans: readonly SeatSpan[]): SeatSpan => spans[spans.length - 1]!;

/** The first frame two seats' spans differ from (Infinity: the same). */
function firstDiff(a: readonly SeatSpan[], b: readonly SeatSpan[]): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i];
    const y = b[i];
    if (!x || !y) return (x ?? y)!.from;
    if (x.from !== y.from || x.mode !== y.mode || x.peer !== y.peer) return Math.min(x.from, y.from);
  }
  return Infinity;
}

function cloneSched(s: Sched): Sched {
  return {
    term: s.term, version: s.version, host: s.host, order: [...s.order], left: [...s.left],
    seats: s.seats.map((x) => x.map((y) => ({ ...y }))),
    who: Object.fromEntries(Object.entries(s.who).map(([k, w]) => [k, { ...w }])),
  };
}

/** A seat from `from` on is played this way (anything scheduled from then on is replaced). */
function setSpan(s: Sched, seat: number, from: number, mode: SeatMode, peer: PeerId | null): void {
  const keep = s.seats[seat]!.filter((x) => x.from < from);
  if (!keep.length) {
    s.seats[seat] = [{ from: 0, mode, peer }];
    return;
  }
  const prev = keep[keep.length - 1]!;
  if (prev.mode !== mode || prev.peer !== peer) keep.push({ from, mode, peer });
  s.seats[seat] = keep;
}

/** Whether a peer's seats are waiting for it (its PC went quiet), by a schedule. */
function awayIn(s: Sched, id: PeerId): boolean {
  return s.seats.some((sp) => {
    const l = lastSpan(sp);
    return l.peer === id && l.mode === 'away';
  });
}

export class Session {
  readonly self: PeerId;
  readonly delay: number;
  private readonly maxPred: number;
  private readonly now: () => number;
  private readonly sendRaw: (to: PeerId, data: Uint8Array, reliable: boolean) => void;
  private readonly awayAfter: number;
  private readonly leaveAfter: number;
  private readonly game: NetGame;
  private sched: Sched;
  private readonly peers = new Map<PeerId, Peer>();
  /** Known inputs by seat and frame (ring), and the frame each slot holds. */
  private readonly known: Int32Array[];
  private readonly knownAt: Int32Array[];
  /** The input each frame was last played with, and whether it could change anything then. */
  private readonly used: Int32Array[];
  private readonly matters: Uint8Array[];
  /** Every input of a seat up to this frame is known (Infinity: all of them, nobody's inputs count any more). */
  private readonly contig: number[];
  private readonly snaps: unknown[] = new Array(SNAP_RING);
  private readonly snapAt = new Int32Array(SNAP_RING).fill(-1);
  /** Checksums at the start of check frames, from the last time each was played. */
  private readonly checks = new Map<number, number>();
  /** The host's checksums, waiting for ours to be final. */
  private readonly hostChecks = new Map<number, { hash: number; term: number; version: number }>();
  private readonly ledger = new EventLedger();
  /** The next frame to play: the game is at its start. */
  frame = 0;
  private rollTo = Infinity;
  private acc = 0;
  private resyncing = false;
  private resyncAskAt = -Infinity;
  private lastSent = -Infinity;
  /** Since when a peer has had a newer schedule than ours (we don't have it yet), or null. */
  private staleSince: number | null = null;
  /** The host: until when it passes a seat's inputs on to a peer, by `${peer}:${seat}`. */
  private readonly relaying = new Map<string, number>();
  /** Each seat's latest cut (sent again with the schedule to a peer that missed it). */
  private readonly cuts = new Map<number, Cut>();
  private readonly stats = { rollbacks: 0, rolledFrames: 0, maxRollback: 0, stalls: 0, desyncs: 0, resyncs: 0 };
  /** The match is over for this peer (it left, or the match went on without it). */
  ended = false;
  /** Called when the host changes (the old one went quiet or left). */
  onHost?: (host: PeerId) => void;
  /** Called when players go away, come back, leave or join. */
  onSeats?: (news: SeatNews) => void;
  /** Called when this peer turns out to be out of step (before the host's game puts it right). */
  onDesync?: (frame: number, mine: number, host: number) => void;
  /** Called when this peer has taken the host's game (coming in, coming back, or put right). */
  onResync?: () => void;

  constructor(game: NetGame, o: SessionOptions) {
    this.game = game;
    this.self = o.self;
    this.delay = Math.max(0, Math.floor(o.delay));
    this.maxPred = o.maxPrediction ?? MAX_PREDICTION;
    this.now = o.now;
    this.sendRaw = o.send;
    this.awayAfter = o.awayAfter ?? AWAY_AFTER;
    this.leaveAfter = o.leaveAfter ?? Infinity;
    this.known = Array.from({ length: MAX_SEATS }, () => new Int32Array(INPUT_RING));
    this.knownAt = Array.from({ length: MAX_SEATS }, () => new Int32Array(INPUT_RING).fill(-1));
    this.used = Array.from({ length: MAX_SEATS }, () => new Int32Array(INPUT_RING));
    this.matters = Array.from({ length: MAX_SEATS }, () => new Uint8Array(INPUT_RING));
    this.contig = Array.from({ length: MAX_SEATS }, () => -1);
    if (o.welcome) this.sched = cloneSched(o.welcome.sched);
    else {
      const order = [...(o.order ?? [o.self])];
      if (!order.includes(o.self)) order.push(o.self);
      const seats: SeatSpan[][] = Array.from({ length: MAX_SEATS }, (_, s) => {
        const p = o.seats?.[s] ?? null;
        return [p === null ? { from: 0, mode: 'none' as const, peer: null } : { from: 0, mode: 'play' as const, peer: p }];
      });
      this.sched = { term: 0, version: 0, host: order[0]!, order, left: [], seats, who: { ...(o.who ?? {}) } };
    }
    for (let s = 0; s < MAX_SEATS; s++) this.extend(s);
    this.syncPeers(this.now());
    if (o.welcome) this.applyResync(o.welcome, null);
  }

  // -------------------------------------------------------------------------------------------------------------
  // Who's who

  get host(): PeerId {
    return this.sched.host;
  }

  /** This peer keeps the schedule (and isn't out of date: a newer host would be in charge). */
  get isHost(): boolean {
    return this.sched.host === this.self && this.staleSince === null;
  }

  get term(): number {
    return this.sched.term;
  }

  get version(): number {
    return this.sched.version;
  }

  /** Every frame up to this one has every seat's input. */
  get confirmed(): number {
    let c = Infinity;
    for (let s = 0; s < MAX_SEATS; s++) c = Math.min(c, this.contig[s]!);
    return c;
  }

  /**
   * How far a seat holds the game up: its inputs known, or (in frames played since) ones that couldn't have changed
   * anything, its cadet out of it, a bot's, or between rounds (a newcomer's seat before its round, a dead cadet's
   * player whose PC hitches): nobody waits for those.
   */
  private settled(s: number): number {
    let c = this.contig[s]!;
    if (!Number.isFinite(c)) return c;
    for (let f = c + 1; f < this.frame; f++) {
      if (!this.isKnown(s, f) && this.matters[s]![f & MASK]) break;
      c = f;
    }
    return c;
  }

  /** The frame the game may run ahead of (by MAX_PREDICTION) before it waits. */
  private get held(): number {
    let c = Infinity;
    for (let s = 0; s < MAX_SEATS; s++) c = Math.min(c, this.settled(s));
    return c;
  }

  /** Peers still in the match. */
  get remotes(): PeerId[] {
    return [...this.peers.values()].filter((p) => !p.left).map((p) => p.id);
  }

  /** The schedule as it stands (a copy). */
  schedule(): Sched {
    return cloneSched(this.sched);
  }

  /** The seat a peer plays (or waits in, away) at frame f (now by default); -1 for none. */
  seatOf(peer: PeerId = this.self, f = this.frame): number {
    for (let s = 0; s < MAX_SEATS; s++) {
      const sp = spanAt(this.sched.seats[s]!, f);
      if (sp.peer === peer && (sp.mode === 'play' || sp.mode === 'away')) return s;
    }
    return -1;
  }

  /** The seat a peer has by the latest word (one taken from a frame still to come counts); -1 for none. */
  seatAhead(peer: PeerId = this.self): number {
    for (let s = 0; s < MAX_SEATS; s++) {
      const l = lastSpan(this.sched.seats[s]!);
      if (l.peer === peer && (l.mode === 'play' || l.mode === 'away')) return s;
    }
    return -1;
  }

  /** A player's name and suit, by the schedule. */
  who(peer: PeerId): Who | null {
    return this.sched.who[peer] ?? null;
  }

  /** Whether a player's PC can't be heard (its cadet waits for it). */
  isAway(peer: PeerId): boolean {
    return awayIn(this.sched, peer);
  }

  /** Seats played by bots since their players left, and from which frame. */
  takeovers(): { seat: number; from: number }[] {
    const out: { seat: number; from: number }[] = [];
    this.sched.seats.forEach((spans, seat) => {
      for (const sp of spans) if (sp.mode === 'bot') out.push({ seat, from: sp.from });
    });
    return out;
  }

  /** Checksums that can no longer change (every input before their frame is known), by frame. */
  finalChecks(): Map<number, number> {
    const out = new Map<number, number>();
    for (const [f, h] of this.checks) if (this.isFinal(f)) out.set(f, h);
    return out;
  }

  /**
   * The checksum at the start of frame f can no longer change: every input before f is known, and no frame before f
   * waits to be played again with one that came late (a packet can bring late inputs and the host's checksum at
   * once; ours from before the roll back would be compared with the host's).
   */
  private isFinal(f: number): boolean {
    return f - 1 <= this.confirmed && this.rollTo >= f && !this.resyncing;
  }

  getStats(): SessionStats {
    const c = this.confirmed;
    const t = this.now();
    const waiting = new Set<PeerId>();
    let quietMs = 0;
    if (this.frame - this.held > this.maxPred) {
      for (let s = 0; s < MAX_SEATS; s++) {
        if (this.settled(s) >= this.frame - this.maxPred) continue;
        const sp = spanAt(this.sched.seats[s]!, this.contig[s]! + 1);
        const p = sp.peer !== null ? this.peers.get(sp.peer) : undefined;
        if (!p || p.left) continue;
        waiting.add(p.id);
        quietMs = Math.max(quietMs, t - p.lastHeard);
      }
    }
    // Until the host plays on without them: AWAY_AFTER of silence; the host itself, unless we hear nobody else
    // (we may be the one cut off), the long wait for a host gone for good.
    let goesOnIn = 0;
    if (waiting.size) {
      const alone = ![...this.peers.values()].some((p) => p.id !== this.sched.host && !p.left && t - p.lastHeard <= this.awayAfter);
      const hostWaited = waiting.has(this.sched.host) && this.sched.host !== this.self;
      goesOnIn = Math.max(0, (hostWaited && alone ? HOST_GONE : this.awayAfter) - quietMs);
    }
    return {
      frame: this.frame, confirmed: c, delay: this.delay,
      pings: [...this.peers.values()].filter((p) => !p.left && p.rttSamples > 0).map((p) => ({ peer: p.id, rtt: p.rtt })),
      ...this.stats, waitingFor: [...waiting], quietMs, goesOnIn,
      away: this.sched.order.filter((id) => awayIn(this.sched, id)),
    };
  }

  // -------------------------------------------------------------------------------------------------------------
  // Inputs

  private isKnown(s: number, f: number): boolean {
    return f >= 0 && (spanAt(this.sched.seats[s]!, f).mode !== 'play' || this.knownAt[s]![f & MASK] === f);
  }

  private knownInput(s: number, f: number): number {
    return spanAt(this.sched.seats[s]!, f).mode === 'play' ? this.known[s]![f & MASK]! : NEUTRAL;
  }

  private setKnown(s: number, f: number, x: number): void {
    const i = f & MASK;
    this.known[s]![i] = x;
    this.knownAt[s]![i] = f;
    if (f === this.contig[s]! + 1) this.extend(s);
  }

  /** Moves a seat's contig on over everything known since (a span nobody's inputs count in, all at once). */
  private extend(s: number): void {
    const spans = this.sched.seats[s]!;
    let c = this.contig[s]!;
    for (let guard = 0; guard < 4 * INPUT_RING && c !== Infinity; guard++) {
      const f = c + 1;
      const sp = spanAt(spans, f);
      if (sp.mode !== 'play') {
        const next = spans[spans.indexOf(sp) + 1];
        if (!next) {
          c = Infinity;
          break;
        }
        c = next.from - 1;
        continue;
      }
      if (this.knownAt[s]![f & MASK] !== f) break;
      c = f;
    }
    this.contig[s] = c;
  }

  /** The input a seat plays frame f with: its own if known, else the guess from the last one known in its span. */
  private inputFor(s: number, f: number): number {
    if (this.isKnown(s, f)) return this.knownInput(s, f);
    const from = spanAt(this.sched.seats[s]!, f).from;
    // The latest input known before f (inputs can come out of order: not only the contiguous ones).
    const lo = Math.max(from, f - INPUT_RING + 1, this.contig[s]!);
    for (let g = f - 1; g >= lo; g--) if (this.knownAt[s]![g & MASK] === g) return predictNext(this.known[s]![g & MASK]!);
    // Just back (or just in): nothing pressed yet.
    return NEUTRAL;
  }

  /** A remote seat's input for frame f has come. */
  private gotInput(s: number, f: number, x: number): void {
    if (f < 0 || this.isKnown(s, f) || f <= this.contig[s]!) return;
    this.setKnown(s, f, x);
    const i = f & MASK;
    if (f < this.frame && this.matters[s]![i] && this.used[s]![i] !== x) this.rollTo = Math.min(this.rollTo, f);
  }

  // -------------------------------------------------------------------------------------------------------------
  // The network

  /** A packet from a peer (its id as the transport knows it). Malformed ones are dropped. */
  receive(from: PeerId, data: Uint8Array): void {
    if (this.ended) return;
    const peer = this.peers.get(from);
    if (!peer || peer.left) return;
    const t = this.now();
    peer.lastHeard = t;
    peer.heard = true;
    const kind = kindOf(data);
    if (kind === MSG_INPUT) {
      const p = decodeInput(data);
      if (p) this.onInput(peer, p, t);
    } else if (kind === MSG_CONTROL) {
      const c = decodeControl(data);
      if (c) this.onControl(peer, c, t);
    }
  }

  private onInput(peer: Peer, p: InputPacket, t: number): void {
    // Round trip: our ping came back, less the time it waited over there.
    if (p.pong > 0) {
      const sample = Math.max(0, t - p.pong - p.pongHold);
      // A nonsense echo: ignored.
      if (sample < 10000) {
        peer.rtt = peer.rttSamples === 0 ? sample : peer.rtt + (sample - peer.rtt) * 0.1;
        peer.rttSamples++;
      }
    }
    // The newest packet's timing only (one overtaken by a later one would make the round trip look longer).
    if (p.frame >= peer.frame) {
      peer.ping = p.ping;
      peer.pingAt = t;
      peer.frame = p.frame;
      peer.frameAt = t;
      peer.advantage = p.advantage;
    }
    if (newer(p.term, p.version, peer.term, peer.version)) {
      peer.term = p.term;
      peer.version = p.version;
    }
    for (const a of p.acks) if (a.seat < MAX_SEATS) peer.acks.set(a.seat, Math.max(peer.acks.get(a.seat) ?? -1, a.frame));
    // A peer with a newer schedule than ours: until we have it we don't act as host (a newer one is in charge, or will
    // be). A believable one only (a host or two taking over). Its inputs still count where ours says they do.
    if (newer(p.term, p.version, this.sched.term, this.sched.version) && p.term <= this.sched.term + 2) this.staleSince ??= t;
    const fromHost = peer.id === this.sched.host;
    for (const r of p.runs) {
      if (r.seat >= MAX_SEATS) continue;
      const spans = this.sched.seats[r.seat]!;
      for (let k = 0; k < r.inputs.length; k++) {
        const f = r.start + k;
        const sp = spanAt(spans, f);
        // A seat's own player's inputs, while they count; any seat's from the host (passed on: see RELAY_LAG).
        if (sp.mode !== 'play' || sp.peer === this.self || (sp.peer !== peer.id && !fromHost)) continue;
        this.gotInput(r.seat, f, r.inputs[k]!);
      }
    }
    if (p.check && fromHost && !this.isHost) {
      this.hostChecks.set(p.check.frame, { hash: p.check.hash, term: p.check.term, version: p.check.version });
      if (this.hostChecks.size > 16) this.hostChecks.delete(this.hostChecks.keys().next().value!);
      this.compareChecks();
    }
  }

  private onControl(peer: Peer, c: Control, t: number): void {
    switch (c.t) {
      case 'leave':
        this.peerLeft(peer.id);
        return;
      case 'sched':
        this.onSched(peer, c.sched, c.cuts);
        return;
      case 'resyncAsk':
        if (this.isHost && t - peer.resyncAt >= RESYNC_EVERY / 4) this.sendResync(peer, t);
        return;
      case 'resync':
        this.applyResync(c, peer);
        return;
      case 'synced':
        if (this.isHost && c.term === this.sched.term) {
          peer.synced = true;
          this.hostWork(t);
        }
        return;
    }
  }

  /** A schedule from a host: ours if it is newer (a newer host's, or our host's next version). */
  private onSched(peer: Peer, sched: Sched, cuts: readonly Cut[]): void {
    if (sched.host !== peer.id) return;
    const mine = this.sched;
    let take: boolean;
    if (sched.term !== mine.term) take = sched.term > mine.term;
    else if (sched.host === mine.host) take = sched.version > mine.version;
    // Two took over at once: the one first in line is the host.
    else take = mine.order.indexOf(sched.host) < mine.order.indexOf(mine.host);
    if (take) this.adopt(sched, cuts);
  }

  /**
   * The transport says a peer's connection has closed: it counts as quiet at once (the host doesn't wait out the
   * silence), but it isn't replaced (owner): if it comes back, it plays on.
   */
  peerLost(id: PeerId): void {
    const p = this.peers.get(id);
    if (p && !p.left) p.lastHeard = -Infinity;
  }

  /** A peer leaves the match on purpose (its own word, or the lobby's goodbye): a bot plays its cadet from now on. */
  peerLeft(id: PeerId): void {
    const p = this.peers.get(id);
    if (!p || p.left) return;
    p.leaving = true;
    p.lastHeard = -Infinity;
    this.hostWork(this.now());
  }

  /**
   * The host: someone in the lobby comes into the match while it's on (a newcomer, or one coming back to it). They
   * get our game, watch the round, and take a seat once in step (from the next round in Battle).
   */
  admit(id: PeerId, who: Who): void {
    if (!this.isHost || id === this.self || this.ended) return;
    const t = this.now();
    const next = cloneSched(this.sched);
    if (!next.order.includes(id)) {
      if (next.order.length >= MAX_ORDER) return;
      next.order.push(id);
    }
    next.left = next.left.filter((x) => x !== id);
    next.who[id] = { ...who };
    next.version++;
    this.adopt(next, []);
    this.broadcastSched([]);
    const p = this.peers.get(id)!;
    p.leaving = false;
    p.synced = false;
    p.lastHeard = t;
    // One coming back whose cadet waited for it takes it back; anyone else wants a seat.
    p.wantsSeat = this.seatAhead(id) < 0;
    this.sendResync(p, t);
  }

  private broadcast(c: Control, reliable: boolean): void {
    const data = encodeControl(c);
    for (const p of this.peers.values()) if (!p.left) this.sendRaw(p.id, data, reliable);
  }

  private broadcastSched(cuts: Cut[]): void {
    const t = this.now();
    for (const p of this.peers.values()) p.schedAt = t;
    this.broadcast({ t: 'sched', sched: this.sched, cuts }, true);
  }

  /** Leave the match on purpose: everyone is told at once (no waiting for a timeout). */
  leave(): void {
    if (this.ended) return;
    this.broadcast({ t: 'leave' }, true);
    this.ended = true;
  }

  // -------------------------------------------------------------------------------------------------------------
  // The schedule

  /** Peers for everyone the schedule names, and who has left. */
  private syncPeers(t: number): void {
    for (const id of this.sched.order) {
      if (id === this.self) continue;
      let p = this.peers.get(id);
      if (!p) {
        p = {
          id, acks: new Map(), lastHeard: t, quietFrom: null, heard: false, rtt: 100, rttSamples: 0, frame: 0, frameAt: t, advantage: 0, ping: 0, pingAt: t,
          term: 0, version: 0, left: false, leaving: false, resyncAt: -Infinity, synced: false, wantsSeat: false, schedAt: -Infinity,
        };
        // A newcomer has the host's game from just behind where we are: our inputs from a little before that.
        for (let s = 0; s < MAX_SEATS; s++) if (Number.isFinite(this.contig[s]!) && this.contig[s]! >= 0) p.acks.set(s, Math.max(-1, this.contig[s]! - MAX_RUN));
        this.peers.set(id, p);
      }
      p.left = this.sched.left.includes(id);
    }
  }

  /**
   * Takes a newer schedule: the inputs up to its cuts, and the game played again from the first frame it changes (a
   * cadet that stood still since its player went quiet, say), if that's behind us.
   */
  private adopt(next: Sched, cuts: readonly Cut[]): void {
    const old = this.sched;
    const t = this.now();
    const seatDiff = old.seats.map((sp, s) => firstDiff(sp, next.seats[s]!));
    this.sched = cloneSched(next);
    this.syncPeers(t);
    this.staleSince = [...this.peers.values()].some((p) => !p.left && newer(p.term, p.version, next.term, next.version)) ? (this.staleSince ?? t) : null;
    // The inputs up to the cuts, as the host has them; ours may differ only where we guessed, or had later ones.
    let diff = Math.min(...seatDiff);
    for (const c of cuts) this.cuts.set(c.seat, c);
    for (const c of cuts) {
      for (let k = 0; k < c.inputs.length; k++) {
        const f = c.from + k;
        const x = c.inputs[k]!;
        if (spanAt(this.sched.seats[c.seat]!, f).mode !== 'play') continue;
        if (this.isKnown(c.seat, f) && this.knownInput(c.seat, f) === x) continue;
        this.known[c.seat]![f & MASK] = x;
        this.knownAt[c.seat]![f & MASK] = f;
        seatDiff[c.seat] = Math.min(seatDiff[c.seat]!, f);
        diff = Math.min(diff, f);
      }
    }
    for (let s = 0; s < MAX_SEATS; s++) {
      if (seatDiff[s] === Infinity) continue;
      this.contig[s] = Math.min(this.contig[s]!, seatDiff[s]! - 1);
      this.extend(s);
    }
    // Played past the change already: again from where it changes anything. A seat changing hands in the game (a bot
    // taking it over, a newcomer's) from that frame; one whose inputs alone change (nothing pressed while away), from
    // the first frame its new input differs from the one played and could have mattered (a cadet out of it, say,
    // needs nothing played again).
    for (let s = 0; s < MAX_SEATS && diff < this.frame; s++) {
      const d = seatDiff[s]!;
      if (d >= this.frame) continue;
      const hands = (sp: SeatSpan) => sp.from >= d && sp.from < this.frame && (sp.mode === 'bot' || sp.mode === 'play');
      if (old.seats[s]!.some(hands) || this.sched.seats[s]!.some(hands)) {
        this.rollTo = Math.min(this.rollTo, d);
        continue;
      }
      for (let f = Math.max(d, this.frame - INPUT_RING + 1); f < this.frame; f++) {
        const i = f & MASK;
        if (this.matters[s]![i] && this.used[s]![i] !== this.inputFor(s, f)) {
          this.rollTo = Math.min(this.rollTo, f);
          break;
        }
      }
    }
    this.hostChecks.clear();
    if (old.host !== next.host) this.onHost?.(next.host);
    const news: SeatNews = { away: [], back: [], left: [], joined: [] };
    for (const id of next.order) {
      if (id === this.self) continue;
      const wasIn = old.order.includes(id) && !old.left.includes(id);
      const isIn = !next.left.includes(id);
      if (!wasIn && isIn) news.joined.push(id);
      if (wasIn && !isIn) news.left.push(id);
      if (isIn && !awayIn(old, id) && awayIn(next, id)) news.away.push(id);
      if (isIn && awayIn(old, id) && !awayIn(next, id)) news.back.push(id);
    }
    if (news.away.length + news.back.length + news.left.length + news.joined.length) this.onSeats?.(news);
    if (next.left.includes(this.self) || !next.order.includes(this.self)) this.ended = true;
  }

  /** The host: rewrites the schedule (a new version), takes it, and tells everyone. */
  private decide(edit: (s: Sched, cuts: Cut[]) => boolean): void {
    const next = cloneSched(this.sched);
    const cuts: Cut[] = [];
    if (!edit(next, cuts)) return;
    next.version++;
    this.adopt(next, cuts);
    this.broadcastSched(cuts);
  }

  /** A seat's inputs up to `cut` (from a little before it), so everyone has the same ones the host has. */
  private cutInputs(s: number, spanFrom: number, cut: number): Cut {
    const from = Math.max(0, spanFrom, cut - CUT_BACK, this.frame - INPUT_RING / 2);
    const inputs: number[] = [];
    for (let f = from; f <= cut; f++) inputs.push(this.knownInput(s, f));
    return { seat: s, from, inputs };
  }

  /** Every tick: who can't be heard, whether the host has gone (the next in line takes over), and the host's work. */
  private watch(t: number): void {
    for (const p of this.peers.values()) p.quietFrom = t - p.lastHeard > this.awayAfter ? (p.quietFrom ?? t) : null;
    if (this.staleSince !== null) return;
    const s = this.sched;
    if (s.host !== this.self) {
      const h = this.peers.get(s.host);
      if (h && !h.left && !h.leaving && t - h.lastHeard <= this.awayAfter) return;
      // The host has gone quiet, or left. A PC that hears nobody else may be the one cut off: it waits (the host
      // gives it its game when its connection is back), unless the host is gone for good (it said so, the
      // connection closed, or a long silence).
      const gone = !h || h.left || h.leaving || t - h.lastHeard > HOST_GONE;
      const others = [...this.peers.values()].some((p) => p.id !== s.host && !p.left && !p.leaving && t - p.lastHeard <= this.awayAfter);
      if (!gone && !others) return;
      // The first in line who is still here (and in step) takes over.
      const next = s.order.find((id) => {
        if (id === this.self) return true;
        const p = this.peers.get(id);
        return !!p && !p.left && !p.leaving && !awayIn(s, id) && t - p.lastHeard <= this.awayAfter;
      });
      if (next !== this.self) return;
      const taken = cloneSched(s);
      taken.term = (s.term + 1) & 0xffff;
      taken.version = 0;
      taken.host = this.self;
      this.adopt(taken, []);
      this.broadcastSched([]);
    }
    this.hostWork(t);
  }

  /**
   * The host: a PC gone quiet has its cadet wait for it; one heard again gets our game and, once in step, its cadet
   * back; a newcomer in step gets a free seat; one who left has a bot play its cadet.
   */
  private hostWork(t: number): void {
    if (!this.isHost || this.ended) return;
    // A decision counts from past our own next input (DECIDE_AHEAD): it reaches everyone before they could need it.
    const ahead = this.frame + this.delay + DECIDE_AHEAD;
    for (const p of this.peers.values()) {
      if (p.left) continue;
      const quiet = t - p.lastHeard > this.awayAfter;
      // Still on an older schedule (it missed one: its connection blinked as it went): again, with the cuts.
      if (!quiet && newer(this.sched.term, this.sched.version, p.term, p.version) && t - p.schedAt >= SCHED_AGAIN && p.heard) {
        p.schedAt = t;
        this.sendRaw(p.id, encodeControl({ t: 'sched', sched: this.sched, cuts: [...this.cuts.values()] }), true);
      }
      // Ranked: a connection gone too long is leaving (owner: 60 s to come back).
      if (p.quietFrom !== null && t - p.quietFrom > this.leaveAfter) p.leaving = true;
      if (p.leaving) {
        this.decide((s, cuts) => {
          s.seats.forEach((spans, seat) => {
            const l = lastSpan(spans);
            if (l.peer !== p.id) return;
            if (l.mode === 'play') {
              const cut = Math.max(l.from - 1, this.contig[seat]!);
              cuts.push(this.cutInputs(seat, l.from, cut));
              setSpan(s, seat, cut + 1, 'bot', null);
            } else if (l.mode === 'away') setSpan(s, seat, Math.max(l.from + 1, this.frame), 'bot', null);
          });
          s.left.push(p.id);
          return true;
        });
        continue;
      }
      if (quiet) {
        p.synced = false;
        // Away: its seats play on with nothing pressed from the frame after its last input we have.
        this.decide((s, cuts) => {
          let any = false;
          s.seats.forEach((spans, seat) => {
            const l = lastSpan(spans);
            if (l.peer !== p.id || l.mode !== 'play') return;
            const cut = Math.max(l.from - 1, this.contig[seat]!);
            if (cut >= l.from) cuts.push(this.cutInputs(seat, l.from, cut));
            setSpan(s, seat, cut + 1, 'away', p.id);
            any = true;
          });
          return any;
        });
        continue;
      }
      if (awayIn(this.sched, p.id) || p.wantsSeat) {
        // Heard again (or new): our game first; once it has taken it, its seat.
        if (!p.synced) {
          if (t - p.resyncAt >= RESYNC_EVERY) this.sendResync(p, t);
          continue;
        }
        if (awayIn(this.sched, p.id)) {
          this.decide((s) => {
            s.seats.forEach((spans, seat) => {
              const l = lastSpan(spans);
              if (l.peer === p.id && l.mode === 'away') setSpan(s, seat, ahead, 'play', p.id);
            });
            return true;
          });
        } else if (p.wantsSeat) {
          const free = (this.game.freeSeats?.() ?? []).filter((seat) => {
            const l = lastSpan(this.sched.seats[seat]!);
            return l.mode === 'bot' || l.mode === 'none';
          });
          // Back after leaving: its own seat again, if a bot still has it.
          const own = free.find((seat) => this.sched.seats[seat]!.some((x) => x.peer === p.id));
          const seat = own ?? free[0];
          if (seat === undefined) continue;
          p.wantsSeat = false;
          this.decide((s) => {
            setSpan(s, seat, ahead, 'play', p.id);
            return true;
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------------------------------------------
  // Out of step, coming back, coming in

  private compareChecks(): void {
    if (this.resyncing) return;
    for (const [f, h] of this.hostChecks) {
      if (!this.isFinal(f)) continue;
      this.hostChecks.delete(f);
      if (h.term !== this.sched.term || h.version !== this.sched.version) continue;
      const mine = this.checks.get(f);
      if (mine === undefined) continue;
      if (mine !== h.hash) {
        this.stats.desyncs++;
        this.onDesync?.(f, mine, h.hash);
        this.askResync(f);
        return;
      }
    }
  }

  private askResync(frame: number): void {
    const t = this.now();
    this.resyncing = true;
    if (t - this.resyncAskAt < 500) return;
    this.resyncAskAt = t;
    this.sendRaw(this.sched.host, encodeControl({ t: 'resyncAsk', frame }), true);
  }

  /**
   * The host: our game at the latest frame that can't change (every input before it known), every input we know from
   * there, and the schedule. For a peer out of step, one back after its PC went quiet, or one coming in.
   */
  private sendResync(peer: Peer, t: number): void {
    peer.resyncAt = t;
    const at = Math.min(this.confirmed + 1, this.frame, this.rollTo);
    if (at < 0) return;
    let state: string;
    let hash: number;
    if (at === this.frame) {
      state = this.game.encode();
      hash = this.game.hash();
    } else {
      if (this.snapAt[at % SNAP_RING] !== at) return;
      const live = this.game.save();
      this.game.load(this.snaps[at % SNAP_RING]);
      state = this.game.encode();
      hash = this.game.hash();
      this.game.load(live);
    }
    const runs: InputRun[] = [];
    for (let s = 0; s < MAX_SEATS; s++) {
      const inputs: number[] = [];
      for (let f = at; f <= this.contig[s]! && inputs.length < INPUT_RING / 2; f++) inputs.push(this.knownInput(s, f));
      if (inputs.length) runs.push({ seat: s, start: at, inputs });
    }
    // It acks our inputs afresh from the game it now has.
    peer.acks.clear();
    for (let s = 0; s < MAX_SEATS; s++) peer.acks.set(s, at - 1);
    this.sendRaw(peer.id, encodeControl({ t: 'resync', frame: at, now: this.frame, hash, state, runs, sched: this.sched }), true);
  }

  /** The host's game (from `from`; null: the welcome this session was made with), if it is at least as new as ours. */
  private applyResync(c: Resync, from: Peer | null): void {
    if (from && (c.sched.host !== from.id || newer(this.sched.term, this.sched.version, c.sched.term, c.sched.version))) return;
    if (!c.sched.order.includes(this.self) || c.sched.left.includes(this.self)) return;
    const live = this.game.save();
    try {
      this.game.decode(c.state);
    } catch {
      this.game.load(live);
      return;
    }
    if (this.game.hash() !== c.hash) {
      this.game.load(live);
      return;
    }
    if (from) this.stats.resyncs++;
    const t = this.now();
    const oldHost = this.sched.host;
    this.sched = cloneSched(c.sched);
    this.syncPeers(t);
    this.staleSince = [...this.peers.values()].some((p) => !p.left && newer(p.term, p.version, c.sched.term, c.sched.version)) ? t : null;
    // Everything before the host's frame is in its game; its inputs from there on.
    for (let s = 0; s < MAX_SEATS; s++) this.contig[s] = c.frame - 1;
    for (const r of c.runs) {
      for (let k = 0; k < r.inputs.length; k++) {
        const f = r.start + k;
        const sp = spanAt(this.sched.seats[r.seat]!, f);
        if (sp.mode !== 'play' || (sp.peer === this.self && this.knownAt[r.seat]![f & MASK] === f)) continue;
        this.known[r.seat]![f & MASK] = r.inputs[k]!;
        this.knownAt[r.seat]![f & MASK] = f;
      }
    }
    for (let s = 0; s < MAX_SEATS; s++) this.extend(s);
    // Play on from the host's game: up to where we were (out of step), or where the host now is (back, or in).
    const target = Math.max(this.frame, c.now);
    this.frame = c.frame;
    this.rollTo = Infinity;
    this.snapAt.fill(-1);
    this.checks.clear();
    this.hostChecks.clear();
    this.resyncing = false;
    while (this.frame < target && this.frame - this.confirmed <= this.maxPred) this.play(this.frame);
    if (oldHost !== this.sched.host) this.onHost?.(this.sched.host);
    this.onResync?.();
    this.sendRaw(this.sched.host, encodeControl({ t: 'synced', term: this.sched.term, version: this.sched.version }), true);
  }

  // -------------------------------------------------------------------------------------------------------------
  // Playing

  /**
   * One screen frame: rolls back if a real input differed from the guess, plays the frames due (local input taken
   * from `sample` for each, `delay` frames ahead), and sends everyone our inputs. `dtMs`: time since the last tick.
   */
  tick(dtMs: number, sample: (seat: number) => Input): TickResult {
    const events: GameEvent[] = [];
    const moved: TickResult['moved'] = [];
    if (this.ended) return { frames: 0, events, stalled: false, moved };
    const t = this.now();
    if (this.staleSince !== null && t - this.staleSince > STALE_GIVE_UP) {
      // A newer host has gone on without us, and we never got its word: out of the match.
      this.ended = true;
      return { frames: 0, events, stalled: false, moved };
    }
    this.watch(t);
    if (this.ended) return { frames: 0, events, stalled: false, moved };
    if (this.rollTo < this.frame) this.rollback(events, moved);
    // Time: a peer ahead of the others slows down a little until they're level (time sync); one well behind (just
    // in, or back) catches up.
    this.acc += Math.min(dtMs, 250) * this.rate();
    let frames = 0;
    let stalled = false;
    while (this.acc >= FRAME_MS && frames < MAX_STEPS_PER_TICK) {
      if (this.frame - this.held > this.maxPred) {
        stalled = true;
        // Don't bank the waiting: when the inputs come, go on from now, not in a rush.
        this.acc = Math.min(this.acc, FRAME_MS);
        this.stats.stalls++;
        break;
      }
      this.acc -= FRAME_MS;
      this.sampleMine(this.frame, sample);
      events.push(...this.play(this.frame));
      frames++;
    }
    if (this.acc > FRAME_MS * MAX_STEPS_PER_TICK) this.acc = FRAME_MS;
    // At most 60 packets a second each, whatever the screen's rate; still one now and then while waiting.
    if (frames > 0 || t - this.lastSent >= FRAME_MS) this.sendInputs(t);
    return { frames, events, stalled, moved };
  }

  /** This PC's inputs for frame f + delay on its seats then (and nothing pressed for any of its frames skipped). */
  private sampleMine(f: number, sample: (seat: number) => Input): void {
    const at = f + this.delay;
    for (let s = 0; s < MAX_SEATS; s++) {
      const sp = spanAt(this.sched.seats[s]!, at);
      if (sp.peer !== this.self || sp.mode !== 'play') continue;
      // The first frames, before any input could count, and a seat just back or just taken: nothing pressed.
      for (let g = Math.max(this.contig[s]! + 1, sp.from); g < at; g++) this.setKnown(s, g, NEUTRAL);
      this.setKnown(s, at, packInput(sample(s)));
    }
  }

  /** Back to the first frame whose input turned out different, then every frame since again. */
  private rollback(events: GameEvent[], moved: TickResult['moved'] = []): void {
    const to = this.rollTo;
    this.rollTo = Infinity;
    if (this.snapAt[to % SNAP_RING] !== to) {
      // Too far back to have kept: only the host's game can put this right.
      if (!this.isHost) this.askResync(to);
      return;
    }
    const target = this.frame;
    const before = this.game.positions?.();
    this.game.load(this.snaps[to % SNAP_RING]);
    this.frame = to;
    this.stats.rollbacks++;
    this.stats.rolledFrames += target - to;
    this.stats.maxRollback = Math.max(this.stats.maxRollback, target - to);
    while (this.frame < target) events.push(...this.play(this.frame));
    // Where each cadet is now against where the guess had it, at the same frame.
    const after = this.game.positions?.();
    if (before && after && before.length === after.length) {
      after.forEach((a, seat) => {
        const dx = a.x - before[seat]!.x;
        const dy = a.y - before[seat]!.y;
        if (Math.abs(dx) + Math.abs(dy) > 1e-3) moved.push({ seat, dx, dy });
      });
    }
  }

  /** Plays frame f (it must be this.frame): saves the state at its start, any seat changing hands, then one step. */
  private play(f: number): GameEvent[] {
    this.snaps[f % SNAP_RING] = this.game.save();
    this.snapAt[f % SNAP_RING] = f;
    for (let s = 0; s < MAX_SEATS; s++) {
      for (const sp of this.sched.seats[s]!) {
        if (sp.from === f && (f > 0 || sp.mode === 'bot')) this.game.seatChange(s, sp.mode, sp.peer !== null ? this.sched.who[sp.peer] ?? null : null);
      }
    }
    const inputs: Input[] = [];
    for (let s = 0; s < MAX_SEATS; s++) {
      const x = this.inputFor(s, f);
      this.used[s]![f & MASK] = x;
      this.matters[s]![f & MASK] = this.game.inputMatters?.(s) ?? true ? 1 : 0;
      inputs.push(unpackInput(x));
    }
    this.game.step(inputs);
    this.frame = f + 1;
    if (this.frame % CHECK_EVERY === 0) this.checks.set(this.frame, this.game.hash());
    // Old checksums: only a few are ever still to be compared.
    if (this.checks.size > 32) for (const k of this.checks.keys()) if (k < this.frame - 32 * CHECK_EVERY) this.checks.delete(k);
    return this.ledger.present(f, this.game.takeEvents());
  }

  /** Whether a peer's inputs count now (it plays a seat): only those are kept level with. */
  private plays(id: PeerId): boolean {
    for (let s = 0; s < MAX_SEATS; s++) {
      const sp = spanAt(this.sched.seats[s]!, this.frame);
      if (sp.peer === id && sp.mode === 'play') return true;
    }
    return false;
  }

  /**
   * How fast to run: a bit slower while ahead of the peers (GGPO's time sync, without its whole-frame waits), and a
   * bit faster while well behind them (just in, or back from a resync).
   */
  private rate(): number {
    let ahead = 0;
    let behind = 0;
    const t = this.now();
    for (const p of this.peers.values()) {
      if (p.left || !p.heard || !this.plays(p.id) || t - p.lastHeard > this.awayAfter) continue;
      // Where it is now: its last frame plus the time since, plus half the trip that packet took.
      const theirs = p.frame + (t - p.frameAt + p.rtt / 2) / FRAME_MS;
      const mine = this.frame - theirs;
      // Both sides see it: half the difference is how far I'm ahead of where we'd be level.
      ahead = Math.max(ahead, (mine - p.advantage) / 2);
      behind = Math.max(behind, theirs - this.frame);
    }
    if (behind > 4) return 1 + Math.min(0.5, (behind - 4) * 0.05);
    // Within a quarter frame: level. Beyond it, 8% slower per frame ahead (at most 10%): strong enough that even a
    // clock 2% fast sits only a quarter frame further on.
    if (ahead <= 0.25) return 1;
    return 1 - Math.min(0.1, (ahead - 0.25) * 0.08);
  }

  /** This peer's frame advantage over one peer (frames), for its time sync. */
  private advantageOver(p: Peer, t: number): number {
    if (!p.heard) return 0;
    return this.frame - (p.frame + (t - p.frameAt + p.rtt / 2) / FRAME_MS);
  }

  private sendInputs(t: number): void {
    // Every tick (60 a second): small, and the next one makes good a lost one.
    this.lastSent = t;
    let check: InputPacket['check'];
    if (this.isHost) {
      const c = this.confirmed;
      // The newest final checksum.
      const f = Math.floor((c + 1) / CHECK_EVERY) * CHECK_EVERY;
      const h = this.checks.get(f);
      if (f > 0 && h !== undefined && this.isFinal(f)) check = { frame: f, hash: h, term: this.sched.term, version: this.sched.version };
    }
    // Acks for every seat whose inputs count: the owner resends from there, the host passes on what a peer lacks.
    const acks: InputPacket['acks'] = [];
    for (let s = 0; s < MAX_SEATS; s++) if (Number.isFinite(this.contig[s]!) && this.contig[s]! >= 0) acks.push({ seat: s, frame: this.contig[s]! });
    for (const peer of this.peers.values()) {
      if (peer.left) continue;
      const runs: InputRun[] = [];
      const run = (s: number): void => {
        const to = this.contig[s]!;
        if (!Number.isFinite(to)) return;
        // Never further back than the ring still holds (one that far behind gets the host's game instead).
        const from = Math.max((peer.acks.get(s) ?? -1) + 1, to - INPUT_RING / 2);
        const end = Math.min(to, from + MAX_RUN - 1);
        if (end < from) return;
        const inputs: number[] = [];
        for (let f = from; f <= end; f++) inputs.push(this.knownInput(s, f));
        runs.push({ seat: s, start: from, inputs });
      };
      // One whose cadet waits for it gets our game when it's back, not a backlog of inputs.
      if (!awayIn(this.sched, peer.id) || peer.synced) {
        for (let s = 0; s < MAX_SEATS; s++) {
          const c = this.contig[s]!;
          if (!Number.isFinite(c) || c < 0) continue;
          const sp = spanAt(this.sched.seats[s]!, c);
          if (sp.peer === this.self && sp.mode === 'play') run(s);
          else if (this.isHost && sp.mode === 'play' && sp.peer !== null && sp.peer !== peer.id) {
            const key = `${peer.id}:${s}`;
            if (c - (peer.acks.get(s) ?? -1) >= RELAY_LAG) this.relaying.set(key, t + RELAY_HOLD);
            if (t < (this.relaying.get(key) ?? -Infinity)) run(s);
          }
        }
      }
      const p: InputPacket = {
        frame: this.frame, advantage: this.advantageOver(peer, t), ping: Math.floor(t) || 1,
        pong: peer.ping, pongHold: peer.ping ? t - peer.pingAt : 0, acks, runs, term: this.sched.term, version: this.sched.version,
        ...(check ? { check } : {}),
      };
      this.sendRaw(peer.id, encodeInput(p), false);
    }
  }
}
