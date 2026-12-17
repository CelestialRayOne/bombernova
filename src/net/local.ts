// Online play between windows on one PC (testing without Steam): the browser's BroadcastChannel carries the messages,
// and can make the "network" as bad as asked for (?netlag=ms&netjitter=ms&netloss=0.05), to try the netcode by hand.
import { Rng } from '../core/rng';
import type { Link } from './loopback';
import type { PeerId } from './session';
import type { Incoming, Transport } from './transport';

/** Everyone on the channel. */
export const ANYONE = '*';

interface Wire {
  from: PeerId;
  to: PeerId;
  data: ArrayBuffer;
  reliable: boolean;
}

interface Held extends Incoming {
  at: number;
}

export class LocalTransport implements Transport {
  readonly self: PeerId;
  private readonly ch: BroadcastChannel;
  private held: Held[] = [];
  private lastReliable = new Map<PeerId, number>();
  private readonly rng: Rng;
  private closed = false;

  /** `room`: the lobby's code (one channel per lobby); `link`: how bad the pretend network is. */
  constructor(room: string, self: PeerId, private readonly link: Link | null = null, private readonly now: () => number = () => performance.now()) {
    this.self = self;
    this.rng = new Rng(Math.floor(Math.random() * 1e9));
    this.ch = new BroadcastChannel(`bombernova-net-${room}`);
    this.ch.onmessage = (e: MessageEvent<Wire>) => this.onWire(e.data);
  }

  private onWire(w: Wire): void {
    if (this.closed || !w || (w.to !== this.self && w.to !== ANYONE) || w.from === this.self || !(w.data instanceof ArrayBuffer)) return;
    const data = new Uint8Array(w.data);
    const l = this.link;
    if (!l) {
      this.held.push({ from: w.from, data, at: 0 });
      return;
    }
    if (l.down) return;
    if (!w.reliable && this.rng.chance(l.loss)) return;
    let at = this.now() + l.latency + this.rng.next() * l.jitter;
    // Reliable messages keep their order.
    if (w.reliable) {
      at = Math.max(at, this.lastReliable.get(w.from) ?? 0);
      this.lastReliable.set(w.from, at);
    }
    this.held.push({ from: w.from, data, at });
    if (!w.reliable && this.rng.chance(l.duplicate)) this.held.push({ from: w.from, data, at: at + this.rng.next() * l.jitter });
  }

  send(to: PeerId, data: Uint8Array, reliable: boolean): void {
    if (this.closed) return;
    const buf = data.slice().buffer;
    this.ch.postMessage({ from: this.self, to, data: buf, reliable } satisfies Wire);
  }

  poll(): Incoming[] {
    const t = this.now();
    this.held.sort((a, b) => a.at - b.at);
    let n = 0;
    while (n < this.held.length && this.held[n]!.at <= t) n++;
    return this.held.splice(0, n).map(({ from, data }) => ({ from, data }));
  }

  lost(): PeerId[] {
    // A window that closes says so itself (the lobby's bye, the session's leave); otherwise the silence tells.
    return [];
  }

  close(): void {
    this.closed = true;
    this.ch.close();
  }
}

/** The pretend network's badness from the page address: ?netlag=80&netjitter=20&netloss=0.03 (testing by hand). */
export function linkFromQuery(search: string): Link | null {
  const q = new URLSearchParams(search);
  const num = (k: string, max: number) => Math.max(0, Math.min(max, Number(q.get(k) ?? 0) || 0));
  const latency = num('netlag', 1000);
  const jitter = num('netjitter', 500);
  const loss = num('netloss', 0.5);
  if (!latency && !jitter && !loss) return null;
  return { latency, jitter, loss, duplicate: 0 };
}
