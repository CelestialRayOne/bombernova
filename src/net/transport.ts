// How peers reach each other: Steam's relayed peer-to-peer messages in the desktop app, or (for testing two windows
// on one PC) the browser's BroadcastChannel. The session, the lobby and the match only ever see this.
import type { PeerId } from './session';

export interface Incoming {
  from: PeerId;
  data: Uint8Array;
}

export interface Transport {
  /** This peer's id as the others know it (a SteamID, or a random one on one PC). */
  readonly self: PeerId;
  /** A message to one peer: reliable ones always arrive, in order; unreliable ones may not (inputs). */
  send(to: PeerId, data: Uint8Array, reliable: boolean): void;
  /** Everything that has come since the last call, in the order it came. */
  poll(): Incoming[];
  /** Peers whose connection has closed since the last call (they left, or the network says they're gone). */
  lost(): PeerId[];
  close(): void;
}

/** A Transport made from the pretend network (tests). */
export class LoopbackTransport implements Transport {
  private inbox: Incoming[] = [];
  private gone: PeerId[] = [];
  closed = false;

  constructor(readonly self: PeerId, private readonly out: (to: PeerId, data: Uint8Array, reliable: boolean) => void) {}

  send(to: PeerId, data: Uint8Array, reliable: boolean): void {
    if (!this.closed) this.out(to, data, reliable);
  }

  /** The pretend network hands a message over. */
  deliver(from: PeerId, data: Uint8Array): void {
    if (!this.closed) this.inbox.push({ from, data });
  }

  /** The pretend network says a peer's connection closed. */
  drop(peer: PeerId): void {
    this.gone.push(peer);
  }

  poll(): Incoming[] {
    const out = this.inbox;
    this.inbox = [];
    return out;
  }

  lost(): PeerId[] {
    const out = this.gone;
    this.gone = [];
    return out;
  }

  close(): void {
    this.closed = true;
  }
}
