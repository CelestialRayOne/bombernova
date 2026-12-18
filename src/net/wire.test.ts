import { describe, expect, it } from 'vitest';
import { Rng } from '../core/rng';
import type { GameEvent, Input } from '../core/world';
import { canonical, NEUTRAL, NEUTRAL_INPUT, packInput, predictNext, unpackInput, validInput } from './inputs';
import { EventLedger } from './ledger';
import { decodeControl, decodeInput, encodeControl, encodeInput, type InputPacket, MAX_RUN, parseControl, type Sched, type SeatSpan } from './protocol';

const every = (): Input[] => {
  const out: Input[] = [];
  const dirs = [null, 0, 1, 2, 3] as const;
  for (const dir of dirs) for (const mx of [-1, 0, 1]) for (const my of [-1, 0, 1]) for (let b = 0; b < 32; b++) {
    out.push({ dir, mx, my, bomb: !!(b & 1), bombHeld: !!(b & 2), specialDown: !!(b & 4), specialHeld: !!(b & 8), specialUp: !!(b & 16) });
  }
  return out;
};

describe('online play: inputs on the wire (src/net/inputs.ts)', () => {
  it('every input a keyboard or controller can make survives packing, in 12 bits', () => {
    for (const i of every()) {
      const n = packInput(i);
      expect(validInput(n)).toBe(true);
      expect(n).toBeLessThan(4096);
      expect(unpackInput(n)).toEqual({ ...i, dir: i.dir });
      // The canonical form is what every peer steps on, the sender's own cadet included.
      expect(canonical(canonical(i))).toEqual(canonical(i));
    }
    expect(packInput(NEUTRAL_INPUT)).toBe(NEUTRAL);
  });

  it('the guess for a remote player: what it holds it keeps holding, what it pressed it does not press again', () => {
    const i: Input = { dir: 1, mx: 1, my: 1, bomb: true, bombHeld: true, specialDown: true, specialHeld: true, specialUp: true };
    const g = unpackInput(predictNext(packInput(i)));
    expect(g).toEqual({ dir: 1, mx: 1, my: 1, bomb: false, bombHeld: true, specialDown: false, specialHeld: true, specialUp: false });
  });

  it("a value that isn't an input (a direction 5-7, an axis of 3) is refused, and never reaches the game as one", () => {
    for (const bad of [5, 6, 7, 3 << 3, 3 << 5, 4096, -1, 1.5]) {
      expect(validInput(bad)).toBe(false);
      expect(unpackInput(bad)).toBe(NEUTRAL_INPUT);
    }
  });
});

describe('online play: packets (src/net/protocol.ts)', () => {
  const r = new Rng(9);
  const all = every().map(packInput);
  const packet = (): InputPacket => ({
    frame: r.int(0, 2_000_000), advantage: Math.round((r.next() - 0.5) * 40 * 16) / 16, ping: r.int(1, 2 ** 31), pong: r.int(0, 2 ** 31), pongHold: r.int(0, 60000),
    acks: Array.from({ length: r.int(0, 8) }, (_, k) => ({ seat: k, frame: r.chance(0.1) ? -1 : r.int(0, 1_000_000) })),
    runs: Array.from({ length: r.int(0, 3) }, (_, k) => ({ seat: k, start: r.int(0, 1_000_000), inputs: Array.from({ length: r.int(0, MAX_RUN) }, () => r.pick(all)) })),
    term: r.int(0, 65535), version: r.int(0, 65535),
    ...(r.chance(0.5) ? { check: { frame: r.int(0, 1_000_000), hash: r.int(0, 2 ** 32 - 1), term: r.int(0, 9), version: r.int(0, 300) } } : {}),
  });

  it('input packets read back exactly; a typical one is small', () => {
    for (let k = 0; k < 500; k++) {
      const p = packet();
      expect(decodeInput(encodeInput(p))).toEqual(p);
    }
    const typical: InputPacket = { frame: 5000, advantage: 0.5, ping: 1234, pong: 1200, pongHold: 3, acks: [{ seat: 0, frame: 4990 }, { seat: 1, frame: 4996 }], runs: [{ seat: 1, start: 4995, inputs: [1, 1, 1, 2, 2, 130] }], term: 0, version: 2, check: { frame: 4980, hash: 77, term: 0, version: 2 } };
    expect(encodeInput(typical).length).toBeLessThan(72);
  });

  it('junk, cut-off and padded packets read as nothing, never as something wrong (and never throw)', () => {
    const good = encodeInput(packet());
    expect(decodeInput(good.subarray(0, good.length - 1))).toBeNull();
    expect(decodeInput(new Uint8Array([...good, 0]))).toBeNull();
    for (let k = 0; k < 3000; k++) {
      const junk = new Uint8Array(r.int(0, 300)).map(() => r.int(0, 255));
      if (r.chance(0.5)) junk[0] = 1;
      const p = decodeInput(junk);
      if (!p) continue;
      // Anything that does read is within bounds.
      for (const run of p.runs) for (const x of run.inputs) expect(validInput(x)).toBe(true);
      for (const a of p.acks) expect(a.seat).toBeLessThan(8);
    }
  });

  it('control messages: checked field by field; anything off is refused', () => {
    const seats = Array.from({ length: 8 }, (_, i): SeatSpan[] => (i < 2 ? [{ from: 0, mode: 'play', peer: i ? 'b' : 'a' }] : [{ from: 0, mode: 'none', peer: null }]));
    seats[1]!.push({ from: 300, mode: 'away', peer: 'b' }, { from: 420, mode: 'play', peer: 'b' });
    const sched: Sched = { term: 1, version: 4, host: 'a', order: ['a', 'b', 'c'], left: ['c'], seats, who: { a: { name: 'ALICE', suit: null }, b: { name: 'BOB', suit: 3 } } };
    const msg = { t: 'sched' as const, sched, cuts: [{ seat: 1, from: 280, inputs: [1, 2, 3] }] };
    expect(decodeControl(encodeControl(msg))).toEqual(msg);
    expect(decodeControl(encodeControl({ t: 'leave' }))).toEqual({ t: 'leave' });
    expect(decodeControl(encodeControl({ t: 'synced', term: 1, version: 4 }))).toEqual({ t: 'synced', term: 1, version: 4 });
    const resync = { t: 'resync' as const, frame: 600, now: 612, hash: 99, state: '{}', runs: [{ seat: 0, start: 600, inputs: [0, 0, 1] }], sched };
    expect(decodeControl(encodeControl(resync))).toEqual(resync);
    const spans = (s: SeatSpan[]) => ({ ...sched, seats: [s, ...seats.slice(1)] });
    for (const bad of [
      null, 7, 'sched', [], {}, { t: 'nope' }, { t: 'drop', peer: 'a', epoch: 1, seats: [] },
      { ...msg, cuts: [{ seat: 9, from: 8, inputs: [1, 2, 3] }] },
      { ...msg, cuts: [{ seat: 2, from: 8, inputs: [1, 2, 7] }] },
      { ...msg, sched: { ...sched, host: 'zed' } },
      { ...msg, sched: { ...sched, order: ['a', 'a'] } },
      { ...msg, sched: { ...sched, left: ['q'] } },
      { ...msg, sched: { ...sched, seats: seats.slice(1) } },
      // Spans: in frame order from 0, a player for play and away, nobody for bot and none, a player in the order.
      { ...msg, sched: spans([{ from: 5, mode: 'play', peer: 'a' }]) },
      { ...msg, sched: spans([{ from: 0, mode: 'play', peer: 'a' }, { from: 0, mode: 'away', peer: 'a' }]) },
      { ...msg, sched: spans([{ from: 0, mode: 'play', peer: null }]) },
      { ...msg, sched: spans([{ from: 0, mode: 'bot', peer: 'a' }]) },
      { ...msg, sched: spans([{ from: 0, mode: 'play', peer: 'nobody' }]) },
      { ...msg, sched: spans([{ from: 0, mode: 'dance' as SeatSpan['mode'], peer: null }]) },
      { ...msg, sched: { ...sched, term: 70000 } },
      { ...resync, frame: -5 },
      { ...resync, state: 3 },
      { ...resync, sched: { ...sched, who: { a: { name: 7, suit: null } } } },
      { t: 'synced', term: -1, version: 0 },
    ]) expect(parseControl(bad)).toBeNull();
    expect(decodeControl(new Uint8Array([2, 0xff, 0xfe]))).toBeNull();
    expect(decodeControl(new Uint8Array([2]))).toBeNull();
  });
});

describe('online play: sounds and effects once each, rolling back or not (src/net/ledger.ts)', () => {
  const bomb = (x: number): GameEvent => ({ e: 'bomb', x, y: 1, kind: 'normal' });
  it('a frame played again shows nothing it already showed; what is new in it shows', () => {
    const l = new EventLedger();
    expect(l.present(10, [bomb(1), { e: 'step' }])).toHaveLength(2);
    expect(l.present(11, [])).toHaveLength(0);
    // Frame 10 again (rolled back): the same two, and a new one.
    expect(l.present(10, [bomb(1), { e: 'step' }, bomb(5)])).toEqual([bomb(5)]);
    // Twice the same in a frame: both count.
    expect(l.present(12, [{ e: 'step' }, { e: 'step' }])).toHaveLength(2);
    expect(l.present(12, [{ e: 'step' }, { e: 'step' }, { e: 'step' }])).toHaveLength(1);
  });

  it('an event a frame or two off from where it was shown (a remote input that came late) is the same one', () => {
    const l = new EventLedger();
    l.present(20, [bomb(3)]);
    l.present(21, []);
    l.present(22, []);
    // Rolled back to 20: the bomb now lands at 21 (the same one), and another at 22 is a second.
    expect(l.present(20, [])).toEqual([]);
    expect(l.present(21, [bomb(3)])).toEqual([]);
    expect(l.present(22, [bomb(3)])).toEqual([bomb(3)]);
    // Earlier instead of later: shown at 41, now at 40.
    l.present(40, []);
    l.present(41, [bomb(7)]);
    expect(l.present(40, [bomb(7)])).toEqual([]);
    expect(l.present(41, [])).toEqual([]);
    // Three frames off is another one.
    l.present(50, [bomb(4)]);
    l.present(53, []);
    expect(l.present(53, [bomb(4)])).toEqual([bomb(4)]);
    // A footstep says nothing of where: a frame off, it is another step.
    l.present(60, [{ e: 'step' }]);
    l.present(61, []);
    expect(l.present(61, [{ e: 'step' }])).toHaveLength(1);
  });
});
