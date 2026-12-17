// What online peers say to each other, in bytes. Inputs go many times a second, unreliably (a lost packet is made
// good by the next one, which repeats every input not yet acknowledged); everything else goes reliably, as JSON.
// A packet from another peer is never trusted: anything malformed decodes to null and is dropped.
import { validInput } from './inputs';

/** Bumped whenever a message changes shape: peers with different versions can't play together. */
export const PROTOCOL_VERSION = 1;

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
  /** A checksum of the game at the start of frame `frame` (once that frame's inputs are all known), and how many
   * players had left by then (peers compare only like with like). */
  check?: { frame: number; hash: number; epoch: number };
}

/** Most inputs in one run (2 s at 60 fps): more than that and the receiver is so far behind it has stopped anyway. */
export const MAX_RUN = 120;

const U32 = 0x100000000;

export function encodeInput(p: InputPacket): Uint8Array {
  let size = 1 + 4 + 2 + 4 + 4 + 2 + 1 + p.acks.length * 5 + 1 + 1;
  for (const r of p.runs) size += 1 + 4 + 1 + Math.min(MAX_RUN, r.inputs.length) * 2;
  if (p.check) size += 4 + 4 + 2;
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
    v.setUint16(o + 8, p.check.epoch & 0xffff);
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
      check = { frame: v.getUint32(o), hash: v.getUint32(o + 4), epoch: v.getUint16(o + 8) };
      o += 10;
    } else if (hasCheck !== 0) return null;
    if (o !== buf.byteLength) return null;
    return { frame, advantage, ping, pong, pongHold, acks, runs, ...(check ? { check } : {}) };
  } catch {
    // Read past the end: a short packet.
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Control messages (reliable)

/** A seat's inputs up to where a player who left stopped, and from when it is a bot's. */
export interface DropSeat {
  seat: number;
  /** The last frame the leaver's input counts for; from the next one its cadet is a bot's (or nobody's). */
  cut: number;
  /** Its inputs for frames `from`..`cut`, so every peer has them all. */
  from: number;
  inputs: number[];
}

export type Control =
  /** A peer leaves the match on purpose (quit to the menu, closed the game). */
  | { t: 'leave' }
  /** The host: a peer has gone; its seats are played by bots from the frame after each cut. */
  | { t: 'drop'; peer: string; epoch: number; seats: DropSeat[] }
  /** A peer out of step asks the host for the game as it is. */
  | { t: 'resyncAsk'; frame: number }
  /** The host's answer: the game at the start of `frame`, its checksum, and every input it knows from then on. */
  | { t: 'resync'; frame: number; epoch: number; hash: number; state: string; runs: InputRun[]; dropped: { seat: number; from: number }[] };

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isFrame = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= -1 && v < U32;
const isSeat = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < MAX_SEATS;
const isInputs = (v: unknown, max = 4096): v is number[] => Array.isArray(v) && v.length <= max && v.every((x) => typeof x === 'number' && validInput(x));
const isRun = (v: unknown): v is InputRun => isRec(v) && isSeat(v.seat) && isFrame(v.start) && v.start >= 0 && isInputs(v.inputs);

/** A control message checked field by field (another peer's message is never trusted). */
export function parseControl(raw: unknown): Control | null {
  if (!isRec(raw)) return null;
  switch (raw.t) {
    case 'leave':
      return { t: 'leave' };
    case 'drop': {
      if (typeof raw.peer !== 'string' || raw.peer.length > 64 || !isFrame(raw.epoch) || !Array.isArray(raw.seats) || raw.seats.length > MAX_SEATS) return null;
      const seats: DropSeat[] = [];
      for (const s of raw.seats) {
        if (!isRec(s) || !isSeat(s.seat) || !isFrame(s.cut) || !isFrame(s.from) || !isInputs(s.inputs)) return null;
        if (s.from > s.cut + 1 || s.inputs.length !== Math.max(0, s.cut - s.from + 1)) return null;
        seats.push({ seat: s.seat, cut: s.cut, from: s.from, inputs: s.inputs });
      }
      return { t: 'drop', peer: raw.peer, epoch: raw.epoch, seats };
    }
    case 'resyncAsk':
      return isFrame(raw.frame) ? { t: 'resyncAsk', frame: raw.frame } : null;
    case 'resync': {
      if (!isFrame(raw.frame) || raw.frame < 0 || !isFrame(raw.epoch) || typeof raw.hash !== 'number' || typeof raw.state !== 'string') return null;
      if (!Array.isArray(raw.runs) || raw.runs.length > MAX_SEATS || !raw.runs.every(isRun)) return null;
      if (!Array.isArray(raw.dropped) || raw.dropped.length > MAX_SEATS) return null;
      const dropped: { seat: number; from: number }[] = [];
      for (const d of raw.dropped) {
        if (!isRec(d) || !isSeat(d.seat) || !isFrame(d.from)) return null;
        dropped.push({ seat: d.seat, from: d.from });
      }
      return { t: 'resync', frame: raw.frame, epoch: raw.epoch, hash: raw.hash >>> 0, state: raw.state, runs: raw.runs, dropped };
    }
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

/** Which kind of message a packet is (0: not one of ours). */
export function kindOf(buf: Uint8Array): number {
  return buf.length ? buf[0]! : 0;
}
