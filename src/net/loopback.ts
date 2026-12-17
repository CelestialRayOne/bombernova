// A pretend network for tests: every link with its own delay, jitter, loss, duplicates and reordering, on a clock
// the test moves. Reliable messages are never lost and arrive in order (as Steam's reliable messages do), but late
// when the link is bad; unreliable ones may be lost, doubled, or overtake each other.
import { Rng } from '../core/rng';

export interface Link {
  /** One way, ms. */
  latency: number;
  /** Up to this much extra, ms (each packet its own). */
  jitter: number;
  /** Share of unreliable packets lost. */
  loss: number;
  /** Share of unreliable packets that arrive twice. */
  duplicate: number;
  /** Cut entirely (nothing gets through, reliable or not). */
  down?: boolean;
}

export const GOOD: Link = { latency: 0, jitter: 0, loss: 0, duplicate: 0 };

interface Packet {
  at: number;
  seq: number;
  from: string;
  to: string;
  data: Uint8Array;
}

export class LoopbackNet {
  time = 0;
  private queue: Packet[] = [];
  private seq = 0;
  private links = new Map<string, Link>();
  /** Last reliable arrival per link: reliable messages keep their order. */
  private lastReliable = new Map<string, number>();
  private readonly rng: Rng;
  sent = 0;
  bytes = 0;
  lost = 0;

  constructor(seed = 1, private fallback: Link = GOOD) {
    this.rng = new Rng(seed);
  }

  /** Both ways between a and b. */
  link(a: string, b: string, l: Link): void {
    this.links.set(`${a}>${b}`, l);
    this.links.set(`${b}>${a}`, l);
  }

  /** One way only. */
  linkOneWay(from: string, to: string, l: Link): void {
    this.links.set(`${from}>${to}`, l);
  }

  linkOf(from: string, to: string): Link {
    return this.links.get(`${from}>${to}`) ?? this.fallback;
  }

  send(from: string, to: string, data: Uint8Array, reliable: boolean): void {
    const key = `${from}>${to}`;
    const l = this.linkOf(from, to);
    this.sent++;
    this.bytes += data.length;
    if (l.down) return;
    const copy = data.slice();
    const delay = l.latency + this.rng.next() * l.jitter;
    if (reliable) {
      const at = Math.max(this.time + delay, this.lastReliable.get(key) ?? 0);
      this.lastReliable.set(key, at);
      this.queue.push({ at, seq: this.seq++, from, to, data: copy });
      return;
    }
    if (this.rng.chance(l.loss)) {
      this.lost++;
      return;
    }
    this.queue.push({ at: this.time + delay, seq: this.seq++, from, to, data: copy });
    if (this.rng.chance(l.duplicate)) this.queue.push({ at: this.time + l.latency + this.rng.next() * l.jitter * 2, seq: this.seq++, from, to, data: copy.slice() });
  }

  /** Moves the clock on to `t`, handing over everything due by then, earliest first. */
  advance(t: number, deliver: (to: string, from: string, data: Uint8Array) => void): void {
    this.time = t;
    this.queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
    let n = 0;
    while (n < this.queue.length && this.queue[n]!.at <= t) n++;
    const due = this.queue.splice(0, n);
    for (const p of due) {
      // A link that went down while it was on its way: lost.
      if (this.linkOf(p.from, p.to).down) continue;
      deliver(p.to, p.from, p.data);
    }
  }
}
