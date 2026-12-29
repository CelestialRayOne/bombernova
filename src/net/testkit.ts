// Test helpers for online play.
import { Rng } from '../core/rng';
import type { Input } from '../core/world';
import { canonical, packInput, unpackInput } from './inputs';
import { ANYONE } from './local';
import { LoopbackNet } from './loopback';
import { LoopbackTransport } from './transport';

/** Players' inputs as people press them: a direction held for a while, now and then a bomb or the special. */
export function inputStream(seed: number, players: number): () => Input[] {
  const r = new Rng(seed);
  const held = Array.from({ length: players }, () => ({ n: 0, left: 0 }));
  return () =>
    held.map((h) => {
      if (h.left-- <= 0) {
        h.left = r.int(4, 40);
        const d = r.int(0, 5);
        const mx = d === 1 ? 1 : d === 3 ? -1 : 0;
        const my = d === 0 ? -1 : d === 2 ? 1 : 0;
        // Sometimes a diagonal.
        const diag = d < 4 && r.chance(0.15);
        h.n = packInput({
          dir: d < 4 ? (d as 0 | 1 | 2 | 3) : null, mx: diag && mx === 0 ? 1 : mx, my: diag && my === 0 ? 1 : my,
          bomb: false, specialDown: false, specialHeld: false, specialUp: false,
        });
      }
      const i = unpackInput(h.n);
      return canonical({ ...i, bomb: r.chance(0.04), specialDown: r.chance(0.01), bombHeld: r.chance(0.02) });
    });
}

/** Peers on a pretend network, each with a transport; `*` reaches everyone (as on one PC's channel). */
export function network(ids: string[], latency = 30) {
  const net = new LoopbackNet(3);
  const ts = new Map<string, LoopbackTransport>();
  for (const id of ids) {
    ts.set(id, new LoopbackTransport(id, (to, data, reliable) => {
      for (const t of to === ANYONE ? ids.filter((x) => x !== id) : [to]) net.send(id, t, data, reliable);
    }));
  }
  for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) net.link(ids[a]!, ids[b]!, { latency, jitter: 8, loss: 0.02, duplicate: 0 });
  const advance = (t: number) => net.advance(t, (to, from, data) => ts.get(to)?.deliver(from, data));
  return { net, ts, advance };
}
