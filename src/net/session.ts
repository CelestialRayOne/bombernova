// Online play's engine: rollback netcode (GGPO's way), the choice for the least delay and no desync (2026-12-18).
//
// Every peer runs the whole game itself from everyone's inputs; only inputs cross the network. Your own input
// counts after a short delay (a frame or a few, from the ping), and the game never waits for anyone else's: what
// it hasn't got yet is guessed (they keep doing what they were doing), and when the real input comes and differs,
// the game goes back to that frame and plays it again, at once, in the same screen frame, so you see the right thing.
// The game is deterministic (state.ts), so peers stay in step bit for bit; a checksum now and then proves it, and a
// peer that ever fell out of step would be given the host's game (resync).
//
// No one waits on a host: peers send their inputs to every other peer directly. The host is only the peer that
// settles who left and when (their cadets become bots from an agreed frame), and whose game a lost peer takes.
// When the host leaves, the next peer in line takes over and the match goes on (owner: very important).
import type { GameEvent, Input } from '../core/world';
import { NEUTRAL, packInput, predictNext, unpackInput } from './inputs';
import { EventLedger } from './ledger';
import {
  type Control, decodeControl, decodeInput, encodeControl, encodeInput, type InputPacket, type InputRun, kindOf, MAX_RUN,
  MSG_CONTROL, MSG_INPUT,
} from './protocol';

export type PeerId = string;

/** The game the session runs: one frame at a time from every seat's input, and its state to save and compare. */
export interface NetGame {
  /** One frame; every seat's input in seat order (a seat nobody plays gets the neutral input). */
  step(inputs: readonly Input[]): void;
  /** What the last step made happen (sounds, effects); taken by the session after each step. */
  takeEvents(): GameEvent[];
  save(): unknown;
  load(save: unknown): void;
  hash(): number;
  /** The state as text for a peer out of step, and back. */
  encode(): string;
  decode(text: string): void;
  /** A seat whose player left: its cadet plays by itself (a bot) from this frame on. */
  takeOver(seat: number): void;
  /**
   * Whether a seat's input can change anything this frame (not when its cadet is out, a bot's, or between rounds):
   * a guess that was wrong where it couldn't matter needs no roll back. Missing: always.
   */
  inputMatters?(seat: number): boolean;
  /** Every seat's cadet's position (tiles), to tell the screen how far a roll back moved each one (smoothing). */
  positions?(): { x: number; y: number }[];
}

export interface SessionOptions {
  self: PeerId;
  /** Who plays each seat: a peer, or null (a bot from the start, or nobody). */
  seats: readonly (PeerId | null)[];
  /** Every peer in the order they'd be host: the first is the host; when it goes, the next one still here is. */
  order: readonly PeerId[];
  /** Frames your own input waits before it counts (see inputDelay). */
  delay: number;
  /** Frames the game may run ahead of the last one with everyone's input before it waits for them. */
  maxPrediction?: number;
  /** ms since some fixed moment. */
  now: () => number;
  send: (to: PeerId, data: Uint8Array, reliable: boolean) => void;
  /** No packet from a peer for this long: it has gone (ms). */
  dropAfter?: number;
}

/** 60 frames a second, like every other mode. */
export const FRAME_MS = 1000 / 60;
/** Frames of guessing before the game waits (167 ms of ping that never costs your own input any delay). */
export const MAX_PREDICTION = 10;
/** A checksum every half second. */
export const CHECK_EVERY = 30;
/** Silence after which a peer counts as gone (ms). Until then the game just waits for it (the HUD says so). */
export const DROP_AFTER = 4000;

/**
 * The host passes a seat's inputs on to a peer that is this many frames short of what the host has (their own
 * connection to each other failing): the mesh mends itself through the host.
 */
const RELAY_LAG = 8;
/** Once it has started passing a seat's inputs on to a peer, the host keeps it up this long (ms), not in bursts. */
const RELAY_HOLD = 5000;

const INPUT_RING = 512;
const SNAP_RING = 64;
const MAX_STEPS_PER_TICK = 6;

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
  seats: number[];
  /** For each of my seats: the last frame this peer has all my inputs of. */
  acks: Map<number, number>;
  lastHeard: number;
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
  gone: boolean;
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
  /** Waiting for these peers' inputs right now. */
  waitingFor: PeerId[];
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

export class Session {
  readonly self: PeerId;
  readonly seats: readonly (PeerId | null)[];
  readonly delay: number;
  private readonly maxPred: number;
  private readonly now: () => number;
  private readonly sendRaw: (to: PeerId, data: Uint8Array, reliable: boolean) => void;
  private readonly dropAfter: number;
  private readonly game: NetGame;
  private readonly order: PeerId[];
  private readonly peers = new Map<PeerId, Peer>();
  private readonly mine: number[];
  /** Known inputs by seat and frame (ring), and the frame each slot holds. */
  private readonly known: Int32Array[];
  private readonly knownAt: Int32Array[];
  /** The input each frame was last played with, and whether it could change anything then. */
  private readonly used: Int32Array[];
  private readonly matters: Uint8Array[];
  /** Every input of a seat up to this frame is known. */
  private readonly contig: number[];
  /** A seat played by a bot from this frame on (a player who left): Infinity while it is still theirs. */
  private readonly botFrom: number[];
  private readonly snaps: unknown[] = new Array(SNAP_RING);
  private readonly snapAt = new Int32Array(SNAP_RING).fill(-1);
  /** Checksums at the start of check frames, from the last time each was played. */
  private readonly checks = new Map<number, number>();
  /** The host's checksums, waiting for ours to be final. */
  private readonly hostChecks = new Map<number, { hash: number; epoch: number }>();
  private readonly ledger = new EventLedger();
  /** The next frame to play: the game is at its start. */
  frame = 0;
  private rollTo = Infinity;
  private acc = 0;
  /** Players who left so far (checksums are compared only between peers that agree on this). */
  epoch = 0;
  private resyncing = false;
  private lastSent = -Infinity;
  /** The host: until when it passes a seat's inputs on to a peer, by `${peer}:${seat}`. */
  private readonly relaying = new Map<string, number>();
  private readonly stats = { rollbacks: 0, rolledFrames: 0, maxRollback: 0, stalls: 0, desyncs: 0, resyncs: 0 };
  /** The match is over for this peer (it left, or everyone else did). */
  ended = false;
  /** Called when the host changes (the old one left). */
  onHost?: (host: PeerId) => void;
  /** Called when peers leave (their seats now bots'). */
  onDrop?: (peer: PeerId, seats: number[]) => void;
  /** Called when this peer turns out to be out of step (before the host's game puts it right). */
  onDesync?: (frame: number, mine: number, host: number) => void;

  constructor(game: NetGame, o: SessionOptions) {
    this.game = game;
    this.self = o.self;
    this.seats = o.seats;
    this.delay = Math.max(0, Math.floor(o.delay));
    this.maxPred = o.maxPrediction ?? MAX_PREDICTION;
    this.now = o.now;
    this.sendRaw = o.send;
    this.dropAfter = o.dropAfter ?? DROP_AFTER;
    this.order = [...o.order];
    const n = o.seats.length;
    this.known = Array.from({ length: n }, () => new Int32Array(INPUT_RING));
    this.knownAt = Array.from({ length: n }, () => new Int32Array(INPUT_RING).fill(-1));
    this.used = Array.from({ length: n }, () => new Int32Array(INPUT_RING));
    this.matters = Array.from({ length: n }, () => new Uint8Array(INPUT_RING));
    this.contig = Array.from({ length: n }, () => -1);
    this.botFrom = Array.from({ length: n }, () => Infinity);
    this.mine = [];
    const t = this.now();
    o.seats.forEach((p, s) => {
      if (p === null) {
        // Nobody's: always known (the neutral input; a bot ignores it).
        this.contig[s] = Infinity;
        this.botFrom[s] = 0;
      } else if (p === o.self) this.mine.push(s);
      else {
        let peer = this.peers.get(p);
        if (!peer) {
          peer = { id: p, seats: [], acks: new Map(), lastHeard: t, heard: false, rtt: 100, rttSamples: 0, frame: 0, frameAt: t, advantage: 0, ping: 0, pingAt: t, gone: false };
          this.peers.set(p, peer);
        }
        peer.seats.push(s);
      }
    });
    // Peers in the order with no seat (spectators, or a host that only watches) still take part.
    for (const p of this.order) {
      if (p !== o.self && !this.peers.has(p)) {
        this.peers.set(p, { id: p, seats: [], acks: new Map(), lastHeard: t, heard: false, rtt: 100, rttSamples: 0, frame: 0, frameAt: t, advantage: 0, ping: 0, pingAt: t, gone: false });
      }
    }
    for (const peer of this.peers.values()) for (const s of this.mine) peer.acks.set(s, -1);
    // Your first frames, before any input could have counted: nothing pressed.
    for (const s of this.mine) for (let f = 0; f < this.delay; f++) this.setKnown(s, f, NEUTRAL);
  }

  // -------------------------------------------------------------------------------------------------------------
  // Who's who

  /** The host: the first peer in line that is still here. */
  get host(): PeerId {
    for (const p of this.order) if (p === this.self || !this.peers.get(p)?.gone) return p;
    return this.self;
  }

  get isHost(): boolean {
    return this.host === this.self;
  }

  /** Every frame up to this one has every seat's input. */
  get confirmed(): number {
    let c = Infinity;
    for (let s = 0; s < this.seats.length; s++) c = Math.min(c, this.contig[s]!);
    return c;
  }

  /** Peers still in the match. */
  get remotes(): PeerId[] {
    return [...this.peers.values()].filter((p) => !p.gone).map((p) => p.id);
  }

  /** Seats played by bots since a player left, and from which frame. */
  takeovers(): { seat: number; from: number }[] {
    return this.botFrom.flatMap((from, seat) => (from !== Infinity && this.seats[seat] !== null ? [{ seat, from }] : []));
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
    const waiting = new Set<PeerId>();
    if (this.frame - c > this.maxPred) {
      for (const peer of this.peers.values()) {
        if (peer.gone) continue;
        if (peer.seats.some((s) => this.contig[s]! < this.frame - this.maxPred)) waiting.add(peer.id);
      }
    }
    return {
      frame: this.frame, confirmed: c, delay: this.delay,
      pings: [...this.peers.values()].filter((p) => !p.gone && p.rttSamples > 0).map((p) => ({ peer: p.id, rtt: p.rtt })),
      ...this.stats, waitingFor: [...waiting],
    };
  }

  // -------------------------------------------------------------------------------------------------------------
  // Inputs

  private isKnown(s: number, f: number): boolean {
    return f >= 0 && (f >= this.botFrom[s]! || this.knownAt[s]![f & (INPUT_RING - 1)] === f);
  }

  private knownInput(s: number, f: number): number {
    return f >= this.botFrom[s]! ? NEUTRAL : this.known[s]![f & (INPUT_RING - 1)]!;
  }

  private setKnown(s: number, f: number, x: number): void {
    const i = f & (INPUT_RING - 1);
    this.known[s]![i] = x;
    this.knownAt[s]![i] = f;
    if (f === this.contig[s]! + 1) {
      let c = f;
      while (this.isKnown(s, c + 1)) c++;
      this.contig[s] = c;
    }
  }

  /** The input a seat plays frame f with: its own if known, else the guess from the last one known. */
  private inputFor(s: number, f: number): number {
    if (this.isKnown(s, f)) return this.knownInput(s, f);
    // The latest input known before f (inputs can come out of order: not only the contiguous ones).
    for (let g = f - 1; g >= Math.max(0, f - INPUT_RING + 1) && g > this.contig[s]! - 1; g--) {
      if (this.isKnown(s, g)) return predictNext(this.knownInput(s, g));
    }
    return this.contig[s]! >= 0 ? predictNext(this.knownInput(s, this.contig[s]!)) : NEUTRAL;
  }

  /** A remote seat's input for frame f has come. */
  private gotInput(s: number, f: number, x: number): void {
    if (f < 0 || this.isKnown(s, f)) return;
    // Older than anything that can still change: everyone has moved on from it (a very late duplicate).
    if (f <= this.contig[s]!) return;
    this.setKnown(s, f, x);
    const i = f & (INPUT_RING - 1);
    if (f < this.frame && this.matters[s]![i] && this.used[s]![i] !== x) this.rollTo = Math.min(this.rollTo, f);
  }

  // -------------------------------------------------------------------------------------------------------------
  // The network

  /** A packet from a peer (its id as the transport knows it). Malformed ones are dropped. */
  receive(from: PeerId, data: Uint8Array): void {
    const peer = this.peers.get(from);
    if (!peer || peer.gone || this.ended) return;
    const t = this.now();
    peer.lastHeard = t;
    peer.heard = true;
    const kind = kindOf(data);
    if (kind === MSG_INPUT) {
      const p = decodeInput(data);
      if (p) this.onInput(peer, p, t);
    } else if (kind === MSG_CONTROL) {
      const c = decodeControl(data);
      if (c) this.onControl(peer, c);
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
    for (const a of p.acks) if (a.seat < this.seats.length) peer.acks.set(a.seat, Math.max(peer.acks.get(a.seat) ?? -1, a.frame));
    const fromHost = peer.id === this.host;
    for (const r of p.runs) {
      // A peer's own seats; any seat from the host (passed on when a peer can't reach another: see RELAY_LAG).
      if (r.seat >= this.seats.length || this.mine.includes(r.seat) || (!peer.seats.includes(r.seat) && !fromHost)) continue;
      for (let k = 0; k < r.inputs.length; k++) {
        const f = r.start + k;
        if (f >= this.botFrom[r.seat]!) break;
        this.gotInput(r.seat, f, r.inputs[k]!);
      }
    }
    if (p.check && peer.id === this.host && !this.isHost) {
      this.hostChecks.set(p.check.frame, { hash: p.check.hash, epoch: p.check.epoch });
      if (this.hostChecks.size > 16) this.hostChecks.delete(this.hostChecks.keys().next().value!);
      this.compareChecks();
    }
  }

  private onControl(peer: Peer, c: Control): void {
    switch (c.t) {
      case 'leave':
        this.lose(peer);
        return;
      case 'drop':
        // Only the host settles who left.
        if (peer.id !== this.host) return;
        this.applyDrop(c.peer, c.seats, c.epoch);
        return;
      case 'resyncAsk':
        if (this.isHost) this.sendResync(peer);
        return;
      case 'resync':
        if (peer.id === this.host) this.applyResync(c);
        return;
    }
  }

  /**
   * The transport says a peer's connection has closed. Only the host decides who has left (a peer that merely can't
   * reach another waits, and the host passes the inputs on); the host's own going is everyone's to see.
   */
  peerLost(id: PeerId): void {
    const peer = this.peers.get(id);
    if (peer && !peer.gone && (this.isHost || id === this.host)) this.lose(peer);
  }

  private lose(peer: Peer): void {
    if (peer.gone) return;
    const wasHost = this.host;
    peer.gone = true;
    // Gone peers no longer count for the host: the next one in line may now be it.
    const host = this.host;
    if (host !== wasHost) this.onHost?.(host);
    if (this.isHost) {
      // The host settles it for everyone: every peer gone that still has seats.
      for (const p of this.peers.values()) if (p.gone && p.seats.some((s) => this.botFrom[s] === Infinity)) this.dropPeer(p);
    }
  }

  /** The host: a peer's seats become bots after the last input of theirs it has (sent to all with those inputs). */
  private dropPeer(peer: Peer): void {
    const seats = peer.seats.filter((s) => this.botFrom[s] === Infinity).map((s) => {
      const cut = Math.max(-1, this.contig[s]!);
      // Every input from a little before anyone could still lack them (a peer can't be further behind on them than
      // the frames it may guess ahead, twice over: generous).
      const from = Math.max(0, cut - 4 * this.maxPred - CHECK_EVERY);
      const inputs: number[] = [];
      for (let f = from; f <= cut; f++) inputs.push(this.knownInput(s, f));
      return { seat: s, cut, from, inputs };
    });
    if (!seats.length) return;
    const epoch = this.epoch + 1;
    this.broadcast({ t: 'drop', peer: peer.id, epoch, seats }, true);
    this.applyDrop(peer.id, seats, epoch);
  }

  private applyDrop(peerId: PeerId, seats: { seat: number; cut: number; from: number; inputs: number[] }[], epoch: number): void {
    // The host couldn't hear us: our seats are bots' now, and we're out of the match.
    if (peerId === this.self) {
      this.ended = true;
      this.onDrop?.(peerId, seats.map((d) => d.seat));
      return;
    }
    const peer = this.peers.get(peerId);
    if (peer) peer.gone = true;
    const taken: number[] = [];
    for (const d of seats) {
      if (this.botFrom[d.seat] !== Infinity) continue;
      // Its inputs as the host has them, up to the cut; ours may differ only where we guessed.
      for (let k = 0; k < d.inputs.length; k++) {
        const f = d.from + k;
        const x = d.inputs[k]!;
        if (this.isKnown(d.seat, f) && this.knownInput(d.seat, f) === x) continue;
        this.setKnownForce(d.seat, f, x);
        if (f < this.frame) this.rollTo = Math.min(this.rollTo, f);
      }
      this.botFrom[d.seat] = d.cut + 1;
      this.contig[d.seat] = Infinity;
      // From the frame after the cut its cadet is a bot's: play from there again if we're past it.
      if (d.cut + 1 < this.frame) this.rollTo = Math.min(this.rollTo, d.cut + 1);
      taken.push(d.seat);
    }
    this.epoch = Math.max(this.epoch, epoch);
    // Checksums from before this are of another game now.
    this.hostChecks.clear();
    if (taken.length) this.onDrop?.(peerId, taken);
  }

  /** Overwrites an input even if known (the host's word on a player who left). */
  private setKnownForce(s: number, f: number, x: number): void {
    const i = f & (INPUT_RING - 1);
    this.known[s]![i] = x;
    this.knownAt[s]![i] = f;
    if (f === this.contig[s]! + 1) {
      let c = f;
      while (this.isKnown(s, c + 1)) c++;
      this.contig[s] = c;
    }
  }

  private broadcast(c: Control, reliable: boolean): void {
    const data = encodeControl(c);
    for (const p of this.peers.values()) if (!p.gone) this.sendRaw(p.id, data, reliable);
  }

  /** Leave the match on purpose: everyone is told at once (no waiting for a timeout). */
  leave(): void {
    if (this.ended) return;
    this.broadcast({ t: 'leave' }, true);
    this.ended = true;
  }

  // -------------------------------------------------------------------------------------------------------------
  // Out of step

  private compareChecks(): void {
    if (this.resyncing) return;
    for (const [f, h] of this.hostChecks) {
      if (!this.isFinal(f)) continue;
      this.hostChecks.delete(f);
      if (h.epoch !== this.epoch) continue;
      const mine = this.checks.get(f);
      if (mine === undefined) continue;
      if (mine !== h.hash) {
        this.stats.desyncs++;
        this.onDesync?.(f, mine, h.hash);
        this.resyncing = true;
        this.sendRaw(this.host, encodeControl({ t: 'resyncAsk', frame: f }), true);
        return;
      }
    }
  }

  /** The host: its game at its latest final check frame still saved, and every input it knows from there. */
  private sendResync(peer: Peer): void {
    const c = this.confirmed;
    let at = -1;
    for (let f = Math.floor((c + 1) / CHECK_EVERY) * CHECK_EVERY; f >= 0 && f > this.frame - SNAP_RING; f -= CHECK_EVERY) {
      if (this.snapAt[f % SNAP_RING] === f && f - 1 <= c) {
        at = f;
        break;
      }
    }
    if (at < 0) return;
    const live = this.game.save();
    this.game.load(this.snaps[at % SNAP_RING]);
    const state = this.game.encode();
    const hash = this.game.hash();
    this.game.load(live);
    const runs: InputRun[] = [];
    for (let s = 0; s < this.seats.length; s++) {
      if (this.seats[s] === null) continue;
      const inputs: number[] = [];
      for (let f = at; this.isKnown(s, f) && f < this.botFrom[s]! && inputs.length < INPUT_RING / 2; f++) inputs.push(this.knownInput(s, f));
      runs.push({ seat: s, start: at, inputs });
    }
    const dropped = this.botFrom.flatMap((from, seat) => (from !== Infinity && this.seats[seat] !== null ? [{ seat, from }] : []));
    this.sendRaw(peer.id, encodeControl({ t: 'resync', frame: at, epoch: this.epoch, hash, state, runs, dropped }), true);
  }

  private applyResync(c: Extract<Control, { t: 'resync' }>): void {
    try {
      this.game.decode(c.state);
    } catch {
      return;
    }
    if (this.game.hash() !== c.hash) return;
    this.stats.resyncs++;
    for (const d of c.dropped) {
      this.botFrom[d.seat] = d.from;
      this.contig[d.seat] = Infinity;
    }
    this.epoch = c.epoch;
    for (const r of c.runs) for (let k = 0; k < r.inputs.length; k++) {
      const f = r.start + k;
      if (!this.mine.includes(r.seat) || !this.isKnown(r.seat, f)) this.setKnownForce(r.seat, f, r.inputs[k]!);
    }
    // Play back up to where we were, from the host's game.
    const target = this.frame;
    this.frame = c.frame;
    this.rollTo = Infinity;
    this.checks.clear();
    this.hostChecks.clear();
    while (this.frame < target) this.play(this.frame);
    this.resyncing = false;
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
    for (const peer of this.peers.values()) {
      if (!peer.gone && t - peer.lastHeard > this.dropAfter && (this.isHost || peer.id === this.host)) this.lose(peer);
    }
    if (this.rollTo < this.frame) this.rollback(events, moved);
    // Time: a peer ahead of the others slows down a little until they're level (time sync).
    this.acc += Math.min(dtMs, 250) * this.rate();
    let frames = 0;
    let stalled = false;
    while (this.acc >= FRAME_MS && frames < MAX_STEPS_PER_TICK) {
      if (this.frame - this.confirmed > this.maxPred) {
        stalled = true;
        // Don't bank the waiting: when the inputs come, go on from now, not in a rush.
        this.acc = Math.min(this.acc, FRAME_MS);
        this.stats.stalls++;
        break;
      }
      this.acc -= FRAME_MS;
      for (const s of this.mine) this.setKnown(s, this.frame + this.delay, packInput(sample(s)));
      events.push(...this.play(this.frame));
      frames++;
    }
    if (this.acc > FRAME_MS * MAX_STEPS_PER_TICK) this.acc = FRAME_MS;
    // At most 60 packets a second each, whatever the screen's rate; still one now and then while waiting.
    if (frames > 0 || t - this.lastSent >= FRAME_MS) this.sendInputs(t);
    return { frames, events, stalled, moved };
  }

  /** Back to the first frame whose input turned out different, then every frame since again. */
  private rollback(events: GameEvent[], moved: TickResult['moved'] = []): void {
    const to = this.rollTo;
    this.rollTo = Infinity;
    if (this.snapAt[to % SNAP_RING] !== to) {
      // Too far back to have kept: only the host's game can put this right.
      if (!this.isHost && !this.resyncing) {
        this.resyncing = true;
        this.sendRaw(this.host, encodeControl({ t: 'resyncAsk', frame: to }), true);
      }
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

  /** Plays frame f (it must be this.frame): saves the state at its start, then one step. */
  private play(f: number): GameEvent[] {
    this.snaps[f % SNAP_RING] = this.game.save();
    this.snapAt[f % SNAP_RING] = f;
    for (let s = 0; s < this.seats.length; s++) if (this.botFrom[s] === f && this.seats[s] !== null) this.game.takeOver(s);
    const inputs: Input[] = [];
    for (let s = 0; s < this.seats.length; s++) {
      const x = this.seats[s] === null || f >= this.botFrom[s]! ? NEUTRAL : this.inputFor(s, f);
      this.used[s]![f & (INPUT_RING - 1)] = x;
      this.matters[s]![f & (INPUT_RING - 1)] = this.game.inputMatters?.(s) ?? true ? 1 : 0;
      inputs.push(unpackInput(x));
    }
    this.game.step(inputs);
    this.frame = f + 1;
    if (this.frame % CHECK_EVERY === 0) this.checks.set(this.frame, this.game.hash());
    // Old checksums: only a few are ever still to be compared.
    if (this.checks.size > 32) for (const k of this.checks.keys()) if (k < this.frame - 32 * CHECK_EVERY) this.checks.delete(k);
    return this.ledger.present(f, this.game.takeEvents());
  }

  /** How fast to run: a bit slower while ahead of the peers (GGPO's time sync, without its whole-frame waits). */
  private rate(): number {
    let ahead = 0;
    const t = this.now();
    for (const p of this.peers.values()) {
      if (p.gone || !p.heard) continue;
      // Where it is now: its last frame plus the time since, plus half the trip that packet took.
      const theirs = p.frame + (t - p.frameAt + p.rtt / 2) / FRAME_MS;
      const mine = this.frame - theirs;
      // Both sides see it: half the difference is how far I'm ahead of where we'd be level.
      ahead = Math.max(ahead, (mine - p.advantage) / 2);
    }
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
      if (f > 0 && h !== undefined && this.isFinal(f)) check = { frame: f, hash: h, epoch: this.epoch };
    }
    // Acks for every seat someone plays: the owner resends from there, the host passes on what a peer lacks.
    const acks: InputPacket['acks'] = [];
    for (let s = 0; s < this.seats.length; s++) {
      if (this.seats[s] !== null && Number.isFinite(this.contig[s]!)) acks.push({ seat: s, frame: this.contig[s]! });
    }
    for (const peer of this.peers.values()) {
      if (peer.gone) continue;
      const runs: InputRun[] = [];
      const run = (s: number): void => {
        const from = (peer.acks.get(s) ?? -1) + 1;
        const to = Math.min(this.contig[s]!, from + MAX_RUN - 1);
        const inputs: number[] = [];
        for (let f = from; f <= to; f++) inputs.push(this.knownInput(s, f));
        runs.push({ seat: s, start: from, inputs });
      };
      for (const s of this.mine) run(s);
      if (this.isHost) {
        for (let s = 0; s < this.seats.length; s++) {
          const owner = this.seats[s];
          if (owner === null || owner === this.self || owner === peer.id || !Number.isFinite(this.contig[s]!)) continue;
          const key = `${peer.id}:${s}`;
          if (this.contig[s]! - (peer.acks.get(s) ?? -1) >= RELAY_LAG) this.relaying.set(key, t + RELAY_HOLD);
          if (t < (this.relaying.get(key) ?? -Infinity)) run(s);
        }
      }
      const p: InputPacket = {
        frame: this.frame, advantage: this.advantageOver(peer, t), ping: Math.floor(t) || 1,
        pong: peer.ping, pongHold: peer.ping ? t - peer.pingAt : 0, acks, runs, ...(check ? { check } : {}),
      };
      this.sendRaw(peer.id, encodeInput(p), false);
    }
  }
}

