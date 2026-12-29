// What online peers say to each other, in bytes. Inputs go many times a second, unreliably (a lost packet is made
// good by the next one, which repeats every input not yet acknowledged); everything else goes reliably, as JSON.
// A packet from another peer is never trusted: anything malformed decodes to null and is dropped.
import { validInput } from './inputs';

/** Bumped whenever a message changes shape: peers with different versions can't play together. */
export const PROTOCOL_VERSION = 3;

/** Unreliable, every frame: a peer's inputs, its acks of yours, and what keeps the clocks in step. */
export const MSG_INPUT = 1;
/** Reliable control messages (JSON). */
export const MSG_CONTROL = 2;

/** A run of one seat's inputs: `inputs[k]` is its input for frame `start + k`. */
export interface InputRun {
  seat: number;
  start: number;
  inputs: number[];
}

export interface InputPacket {
  /** The sender's frame: the next one it will simulate. */
  frame: number;
  /** How far ahead of the receiver the sender thinks it is, in frames (time sync). */
  advantage: number;
  /** The sender's clock when it sent this (ms, wraps at 2^32), for the receiver to echo. */
  ping: number;
  /** The last `ping` the sender had from the receiver, and how long it held it before this went (ms). */
  pong: number;
  pongHold: number;
  /** For each of the receiver's seats: the last frame the sender has every input of, in order. */
  acks: { seat: number; frame: number }[];
  /** The sender's own inputs the receiver hasn't acknowledged. */
  runs: InputRun[];
  /**
   * The seat schedule the sender has (its host's term, and that host's version of it): inputs from a peer that has a
   * newer one than ours wait until we have it too.
   */
  term: number;
  version: number;
  /** The host: a checksum of the game at the start of frame `frame` (once that frame's inputs are all known), and
   * the schedule it was played with (peers compare only like with like). */
  check?: { frame: number; hash: number; term: number; version: number };
}

/** Most inputs in one run (2 s at 60 fps): more than that and the receiver is so far behind it has stopped anyway. */
export const MAX_RUN = 120;

const U32 = 0x100000000;

export function encodeInput(p: InputPacket): Uint8Array {
  let size = 1 + 4 + 2 + 4 + 4 + 2 + 2 + 2 + 1 + p.acks.length * 5 + 1 + 1;
  for (const r of p.runs) size += 1 + 4 + 1 + Math.min(MAX_RUN, r.inputs.length) * 2;
  if (p.check) size += 4 + 4 + 2 + 2;
  const buf = new Uint8Array(size);
  const v = new DataView(buf.buffer);
  let o = 0;
  v.setUint8(o, MSG_INPUT);
  o += 1;
  v.setUint32(o, p.frame >>> 0);
  o += 4;
  v.setInt16(o, Math.max(-32768, Math.min(32767, Math.round(p.advantage * 16))));
  o += 2;
  v.setUint32(o, ((p.ping % U32) + U32) % U32);
  o += 4;
  v.setUint32(o, ((p.pong % U32) + U32) % U32);
  o += 4;
  v.setUint16(o, Math.max(0, Math.min(65535, Math.round(p.pongHold))));
  o += 2;
  v.setUint16(o, p.term & 0xffff);
  v.setUint16(o + 2, p.version & 0xffff);
  o += 4;
  v.setUint8(o, p.acks.length);
  o += 1;
  for (const a of p.acks) {
    v.setUint8(o, a.seat);
    // -1 (nothing yet) goes as 0xffffffff.
    v.setUint32(o + 1, a.frame < 0 ? 0xffffffff : a.frame >>> 0);
    o += 5;
  }
  v.setUint8(o, p.runs.length);
  o += 1;
  for (const r of p.runs) {
    const n = Math.min(MAX_RUN, r.inputs.length);
    v.setUint8(o, r.seat);
    v.setUint32(o + 1, r.start >>> 0);
    v.setUint8(o + 5, n);
    o += 6;
    for (let k = 0; k < n; k++) {
      v.setUint16(o, r.inputs[k]! & 0xffff);
      o += 2;
    }
  }
  v.setUint8(o, p.check ? 1 : 0);
  o += 1;
  if (p.check) {
    v.setUint32(o, p.check.frame >>> 0);
    v.setUint32(o + 4, p.check.hash >>> 0);
    v.setUint16(o + 8, p.check.term & 0xffff);
    v.setUint16(o + 10, p.check.version & 0xffff);
  }
  return buf;
}

/** Seats in a game (Battle's most). */
export const MAX_SEATS = 8;

export function decodeInput(buf: Uint8Array): InputPacket | null {
  try {
    const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let o = 0;
    if (v.getUint8(o) !== MSG_INPUT) return null;
    o += 1;
    const frame = v.getUint32(o);
    o += 4;
    const advantage = v.getInt16(o) / 16;
    o += 2;
    const ping = v.getUint32(o);
    o += 4;
    const pong = v.getUint32(o);
    o += 4;
    const pongHold = v.getUint16(o);
    o += 2;
    const term = v.getUint16(o);
    const version = v.getUint16(o + 2);
    o += 4;
    const nAcks = v.getUint8(o);
    o += 1;
    if (nAcks > MAX_SEATS) return null;
    const acks: InputPacket['acks'] = [];
    for (let k = 0; k < nAcks; k++) {
      const seat = v.getUint8(o);
      const f = v.getUint32(o + 1);
      o += 5;
      if (seat >= MAX_SEATS) return null;
      acks.push({ seat, frame: f === 0xffffffff ? -1 : f });
    }
    const nRuns = v.getUint8(o);
    o += 1;
    if (nRuns > MAX_SEATS) return null;
    const runs: InputRun[] = [];
    for (let k = 0; k < nRuns; k++) {
      const seat = v.getUint8(o);
      const start = v.getUint32(o + 1);
      const n = v.getUint8(o + 5);
      o += 6;
      if (seat >= MAX_SEATS || n > MAX_RUN) return null;
      const inputs: number[] = [];
      for (let i = 0; i < n; i++) {
        const x = v.getUint16(o);
        o += 2;
        if (!validInput(x)) return null;
        inputs.push(x);
      }
      runs.push({ seat, start, inputs });
    }
    const hasCheck = v.getUint8(o);
    o += 1;
    let check: InputPacket['check'];
    if (hasCheck === 1) {
      check = { frame: v.getUint32(o), hash: v.getUint32(o + 4), term: v.getUint16(o + 8), version: v.getUint16(o + 10) };
      o += 12;
    } else if (hasCheck !== 0) return null;
    if (o !== buf.byteLength) return null;
    return { frame, advantage, ping, pong, pongHold, acks, runs, term, version, ...(check ? { check } : {}) };
  } catch {
    // Read past the end: a short packet.
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Control messages (reliable)

/**
 * How a seat is played from a frame on (owner, 2026-12-18: nobody is ever replaced by a bot for standing still, or
 * for a connection that drops): 'play', by its player's input; 'away', its player's PC can't be heard, so its cadet
 * stands and waits for them (nothing pressed) until they're back; 'bot', its player left the match on purpose and a
 * bot plays it; 'none', nobody (a bot of the game's own from the start, or no cadet at all).
 */
export type SeatMode = 'play' | 'away' | 'bot' | 'none';

export interface SeatSpan {
  /** From this frame on (the first span of a seat is from 0). */
  from: number;
  mode: SeatMode;
  /** Whose seat it is ('play' and 'away'). */
  peer: string | null;
}

/** A player as the match shows them: their name, and the suit they wear (null: the seat's colour). */
export interface Who {
  name: string;
  suit: number | null;
}

/**
 * The host's word on who plays what, from which frame: every peer plays by it. `term` counts the hosts (one that
 * takes over from a host that went quiet or left starts the next), `version` that host's changes; the newer wins.
 */
export interface Sched {
  term: number;
  version: number;
  host: string;
  /** Everyone who has been in the match, in the order they'd be host (newcomers at the end; never reordered). */
  order: string[];
  /** Of those, who has left for good. */
  left: string[];
  /** Each seat's spans (MAX_SEATS seats), in frame order. */
  seats: SeatSpan[][];
  who: Record<string, Who>;
}

/** A seat's inputs up to where a new span begins (frames `from`.. on), so every peer has them all. */
export interface Cut {
  seat: number;
  from: number;
  inputs: number[];
}

export type Control =
  /** A peer leaves the match on purpose (quit to the menu, left the match). */
  | { t: 'leave' }
  /** The host's schedule, and the inputs up to its newest cuts. */
  | { t: 'sched'; sched: Sched; cuts: Cut[] }
  /** A peer out of step asks the host for the game as it is. */
  | { t: 'resyncAsk'; frame: number }
  /**
   * The host's game at the start of `frame` (its checksum, every input it knows from then on, its schedule, and the
   * frame it is at itself): for a peer out of step, one coming back after its PC went quiet, or one joining the match.
   */
  | { t: 'resync'; frame: number; now: number; hash: number; state: string; runs: InputRun[]; sched: Sched }
  /** A peer has taken the host's game (it plays in step from now on). */
  | { t: 'synced'; term: number; version: number };

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isFrame = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= -1 && v < U32;
const isSeat = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < MAX_SEATS;
const isInputs = (v: unknown, max = 4096): v is number[] => Array.isArray(v) && v.length <= max && v.every((x) => typeof x === 'number' && validInput(x));
const isRun = (v: unknown): v is InputRun => isRec(v) && isSeat(v.seat) && isFrame(v.start) && v.start >= 0 && isInputs(v.inputs);
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;
const isU16 = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 65536;
const MODES: readonly string[] = ['play', 'away', 'bot', 'none'];
/** Most people a match ever sees (they come and go: Battle's eight seats, twice over). */
export const MAX_ORDER = 32;

function parseSpans(v: unknown): SeatSpan[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > 256) return null;
  const out: SeatSpan[] = [];
  for (const x of v) {
    if (!isRec(x) || !isFrame(x.from) || x.from < 0 || typeof x.mode !== 'string' || !MODES.includes(x.mode)) return null;
    const mode = x.mode as SeatMode;
    const peer = x.peer === null ? null : isId(x.peer) ? x.peer : undefined;
    if (peer === undefined || (mode === 'play' || mode === 'away') !== (peer !== null)) return null;
    // In frame order, the first from the start.
    if (out.length ? x.from <= out[out.length - 1]!.from : x.from !== 0) return null;
    out.push({ from: x.from, mode, peer });
  }
  return out;
}

/** A schedule checked field by field. */
export function parseSched(v: unknown): Sched | null {
  if (!isRec(v) || !isU16(v.term) || !isU16(v.version) || !isId(v.host)) return null;
  if (!Array.isArray(v.order) || v.order.length > MAX_ORDER || !v.order.every(isId) || new Set(v.order).size !== v.order.length) return null;
  const order = v.order as string[];
  if (!order.includes(v.host)) return null;
  if (!Array.isArray(v.left) || !v.left.every((x) => isId(x) && order.includes(x))) return null;
  if (!Array.isArray(v.seats) || v.seats.length !== MAX_SEATS) return null;
  const seats: SeatSpan[][] = [];
  for (const sp of v.seats) {
    const x = parseSpans(sp);
    if (!x || x.some((s) => s.peer !== null && !order.includes(s.peer))) return null;
    seats.push(x);
  }
  if (!isRec(v.who)) return null;
  const who: Record<string, Who> = {};
  for (const [k, w] of Object.entries(v.who)) {
    if (!isId(k) || !isRec(w) || typeof w.name !== 'string' || w.name.length > 64) return null;
    const suit = w.suit === null ? null : typeof w.suit === 'number' && Number.isInteger(w.suit) && w.suit >= 0 && w.suit < 64 ? w.suit : undefined;
    if (suit === undefined) return null;
    who[k] = { name: w.name, suit };
  }
  return { term: v.term, version: v.version, host: v.host, order: [...order], left: [...(v.left as string[])], seats, who };
}

/** A control message checked field by field (another peer's message is never trusted). */
export function parseControl(raw: unknown): Control | null {
  if (!isRec(raw)) return null;
  switch (raw.t) {
    case 'leave':
      return { t: 'leave' };
    case 'sched': {
      const sched = parseSched(raw.sched);
      if (!sched || !Array.isArray(raw.cuts) || raw.cuts.length > MAX_SEATS * 2) return null;
      const cuts: Cut[] = [];
      for (const c of raw.cuts) {
        if (!isRec(c) || !isSeat(c.seat) || !isFrame(c.from) || c.from < 0 || !isInputs(c.inputs, 1024)) return null;
        cuts.push({ seat: c.seat, from: c.from, inputs: c.inputs });
      }
      return { t: 'sched', sched, cuts };
    }
    case 'resyncAsk':
      return isFrame(raw.frame) ? { t: 'resyncAsk', frame: raw.frame } : null;
    case 'resync': {
      if (!isFrame(raw.frame) || raw.frame < 0 || !isFrame(raw.now) || typeof raw.hash !== 'number' || typeof raw.state !== 'string') return null;
      if (!Array.isArray(raw.runs) || raw.runs.length > MAX_SEATS || !raw.runs.every(isRun)) return null;
      const sched = parseSched(raw.sched);
      if (!sched) return null;
      return { t: 'resync', frame: raw.frame, now: Math.max(raw.frame, raw.now), hash: raw.hash >>> 0, state: raw.state, runs: raw.runs, sched };
    }
    case 'synced':
      return isU16(raw.term) && isU16(raw.version) ? { t: 'synced', term: raw.term, version: raw.version } : null;
    default:
      return null;
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

export function encodeControl(c: Control): Uint8Array {
  const body = enc.encode(JSON.stringify(c));
  const out = new Uint8Array(body.length + 1);
  out[0] = MSG_CONTROL;
  out.set(body, 1);
  return out;
}

export function decodeControl(buf: Uint8Array): Control | null {
  if (buf.length < 2 || buf[0] !== MSG_CONTROL) return null;
  try {
    return parseControl(JSON.parse(dec.decode(buf.subarray(1))));
  } catch {
    return null;
  }
}

/**
 * A match's message carries the match's own number at its end: one from the match before (a goodbye said on its end
 * card just as the host starts the next) is never taken for the new one's.
 */
export function forMatch(id: number, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 4);
  out.set(data);
  new DataView(out.buffer).setUint32(data.length, id >>> 0);
  return out;
}

/** The match a message is for, and the message without the number (null: too short to have one). */
export function matchOf(data: Uint8Array): { id: number; data: Uint8Array } | null {
  const n = data.length - 4;
  return n < 1 ? null : { id: new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(n), data: data.subarray(0, n) };
}

/** Which kind of message a packet is (0: not one of ours). */
export function kindOf(buf: Uint8Array): number {
  return buf.length ? buf[0]! : 0;
}
