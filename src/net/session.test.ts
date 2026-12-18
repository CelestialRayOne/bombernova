import { describe, expect, it } from 'vitest';
import { createBattle } from '../core/battle';
import { Rng } from '../core/rng';
import { step } from '../core/sim';
import type { Input } from '../core/world';
import { WorldGame } from './game';
import { canonical, NEUTRAL_INPUT, packInput, unpackInput } from './inputs';
import { type Link, LoopbackNet } from './loopback';
import { CHECK_EVERY, DROP_AFTER, FRAME_MS, inputDelay, MAX_PREDICTION, Session, type SessionStats } from './session';
import { decodeInput, encodeInput } from './protocol';
import { hashWorld } from './state';
import { inputStream } from './testkit';

/** An environment variable when run under Node (NET_STATS=1 prints each match's numbers). */
const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];

interface Opts {
  people: number;
  bots?: number;
  /** The link between peers a and b. */
  link?: (a: number, b: number) => Link;
  delay?: number;
  seed?: number;
  /** Each peer's clock runs this much fast (0.01 = 1%). */
  drift?: number[];
  /** Screen frames jitter by up to this (ms), and now and then one takes much longer. */
  frameJitter?: number;
  hitches?: boolean;
  maxPrediction?: number;
  /** Nobody dies (so every input keeps mattering: a dead cadet's inputs change nothing). */
  immortal?: boolean;
}

interface SimPeer {
  id: string;
  k: number;
  game: WorldGame;
  session: Session;
  next: () => Input[];
  /** The inputs this peer's player pressed, by frame (what every peer must end up playing). */
  pressed: Map<number, number>;
  nextTick: number;
  lastTick: number;
  gone: boolean;
  stalls: number;
  /** Roll backs' corrections, by seat (what the screen eases over). */
  moved: { seat: number; dx: number; dy: number }[];
}

/** The match's world, the same on every pretend PC and in the one-machine check. */
const arena = (people: number, bots: number, seed: number, immortal = false) => {
  const w = createBattle(spec(people, bots, seed));
  if (immortal) for (const p of w.players) p.safeT = 1e9;
  return w;
};

const spec = (people: number, bots: number, seed: number) => ({
  type: 'regular' as const, escalating: false, powerups: 0.5, specials: 0.2, suddenDeath: true, teams: false, seed,
  seats: [...Array.from({ length: people }, () => ({ bot: null, team: 0 })), ...Array.from({ length: bots }, () => ({ bot: 'normal' as const, team: 0 }))],
});

/** A match of `people` peers (and bots) on a pretend network. */
function match(o: Opts) {
  const seed = o.seed ?? 11;
  const bots = o.bots ?? 0;
  const ids = Array.from({ length: o.people }, (_, k) => `p${k}`);
  const seats = [...ids, ...Array.from({ length: bots }, () => null)];
  const net = new LoopbackNet(seed);
  for (let a = 0; a < o.people; a++) for (let b = a + 1; b < o.people; b++) net.link(ids[a]!, ids[b]!, o.link?.(a, b) ?? { latency: 0, jitter: 0, loss: 0, duplicate: 0 });
  const rng = new Rng(seed * 7 + 1);
  const peers: SimPeer[] = ids.map((id, k) => {
    const game = new WorldGame(arena(o.people, bots, seed, o.immortal));
    const drift = o.drift?.[k] ?? 0;
    const p: SimPeer = {
      id, k, game, next: inputStream(seed * 100 + k, 1), pressed: new Map(), nextTick: rng.range(0, FRAME_MS), lastTick: 0, gone: false, stalls: 0, moved: [],
      session: new Session(game, {
        self: id, seats, order: ids, delay: o.delay ?? 2, now: () => net.time * (1 + drift), maxPrediction: o.maxPrediction ?? MAX_PREDICTION,
        send: (to, data, reliable) => {
          if (!p.gone) net.send(id, to, data, reliable);
        },
      }),
    };
    return p;
  });
  const byId = new Map(peers.map((p) => [p.id, p]));
  /** Runs the pretend world for ms (1 ms steps): the network delivers, each peer's screen ticks when its frame is due. */
  const run = (ms: number, until?: () => boolean) => {
    const end = net.time + ms;
    for (let t = Math.floor(net.time) + 1; t <= end; t++) {
      net.advance(t, (to, from, data) => {
        const p = byId.get(to);
        if (p && !p.gone) p.session.receive(from, data);
      });
      for (const p of peers) {
        if (p.gone || t < p.nextTick) continue;
        const drift = o.drift?.[p.k] ?? 0;
        const dt = (t - p.lastTick) * (1 + drift);
        p.lastTick = t;
        let gap = FRAME_MS + (rng.next() - 0.5) * 2 * (o.frameJitter ?? 1);
        if (o.hitches && rng.chance(0.005)) gap += 40 + rng.next() * 60;
        p.nextTick = t + gap;
        const r = p.session.tick(dt, () => {
          const x = canonical(p.next()[0]!);
          p.pressed.set(p.session.frame + p.session.delay, packInput(x));
          return x;
        });
        if (r.stalled) p.stalls++;
        p.moved.push(...r.moved);
      }
      if (until?.()) return;
    }
  };
  return { peers, net, run, seats, ids, seed, bots, immortal: !!o.immortal };
}

type Match = ReturnType<typeof match>;

/**
 * Every peer's final checksums agree with each other and with the game played on one machine from the inputs the
 * players actually pressed (and the takeovers): proof that every peer played exactly the real inputs.
 */
function verify(m: Match, label: string): { frames: number; checks: number } {
  if (env('NET_STATS')) {
    for (const p of m.peers.filter((q) => !q.gone)) {
      const st = p.session.getStats();
      console.log(`STATS ${label} ${p.id}: frame ${st.frame} confirmed ${st.confirmed} rollbacks ${st.rollbacks} (${st.rolledFrames} frames, max ${st.maxRollback}) stalls ${st.stalls} ticks-stalled ${p.stalls} desyncs ${st.desyncs} resyncs ${st.resyncs} pings ${st.pings.map((x) => Math.round(x.rtt)).join('/')}`);
    }
  }
  const live = m.peers.filter((p) => !p.gone);
  const all = live.map((p) => p.session.finalChecks());
  let checks = 0;
  for (let i = 1; i < all.length; i++) {
    for (const [f, h] of all[i]!) {
      const other = all[0]!.get(f);
      if (other === undefined) continue;
      expect(h, `${label}: ${live[i]!.id} and ${live[0]!.id} at frame ${f}`).toBe(other);
      checks++;
    }
  }
  // The same match on one machine.
  const last = Math.max(...all.map((c) => Math.max(0, ...c.keys())));
  const world = arena(m.peers.length, m.bots, m.seed, m.immortal);
  const solo = new WorldGame(world);
  const takeovers = live[0]!.session.takeovers();
  const reference = new Map<number, number>();
  for (let f = 0; f < last; f++) {
    for (const t of takeovers) if (t.from === f) solo.takeOver(t.seat);
    const inputs = m.seats.map((owner, s) => {
      if (owner === null) return NEUTRAL_INPUT;
      const to = takeovers.find((t) => t.seat === s);
      if (to && f >= to.from) return NEUTRAL_INPUT;
      const x = m.peers[s]!.pressed.get(f);
      return x === undefined ? NEUTRAL_INPUT : unpackInput(x);
    });
    step(world, inputs);
    world.events.length = 0;
    if ((f + 1) % CHECK_EVERY === 0) reference.set(f + 1, hashWorld(world));
  }
  for (const c of all) {
    for (const [f, h] of c) {
      if (!reference.has(f)) continue;
      expect(h, `${label}: frame ${f} against the one-machine game`).toBe(reference.get(f));
      checks++;
    }
  }
  expect(checks, label).toBeGreaterThan(0);
  // Never out of step, not even for a moment the resync would have put right.
  for (const p of live) {
    const st = p.session.getStats();
    expect(st.desyncs, `${label}: ${p.id} out of step`).toBe(0);
    expect(st.resyncs, label).toBe(0);
  }
  return { frames: last, checks };
}

const stats = (m: Match): SessionStats[] => m.peers.filter((p) => !p.gone).map((p) => p.session.getStats());

// Each test plays tens of seconds of a match on up to eight pretend PCs: several seconds of real time.
describe('online play: the rollback session (src/net/session.ts)', { timeout: 120_000 }, () => {
  it('input delay from the ping: a frame or a few, never more than 3', () => {
    expect(inputDelay(0)).toBe(1);
    expect(inputDelay(40)).toBe(1);
    expect(inputDelay(100)).toBe(2);
    expect(inputDelay(200)).toBe(3);
    expect(inputDelay(600)).toBe(3);
  });

  it('two players, a perfect network: hardly a guess ever goes wrong, nobody waits, the very same game', () => {
    // One frame of delay: the two screens never refresh at the same instant, so now and then the other's input for
    // a frame is a hair late: a one-frame roll back, a few times a minute at most.
    const m = match({ people: 2, bots: 2, delay: 1 });
    m.run(20_000);
    const r = verify(m, 'perfect');
    expect(r.frames).toBeGreaterThan(1100);
    for (const s of stats(m)) {
      expect(s.maxRollback).toBeLessThanOrEqual(1);
      expect(s.rollbacks).toBeLessThanOrEqual(3);
      expect(s.stalls).toBe(0);
      expect(s.frame).toBeGreaterThan(1180);
    }
    // Two frames: once level, never.
    const n = match({ people: 2, bots: 2, delay: 2 });
    n.run(2000);
    const early = stats(n).map((s) => s.rollbacks);
    n.run(18_000);
    verify(n, 'perfect, 2 frames');
    stats(n).forEach((s, i) => expect(s.rollbacks).toBe(early[i]));
  });

  it('two players 100 ms apart (with jitter, loss and doubles): rollbacks of a few frames, never a wait, in step', () => {
    const link: Link = { latency: 50, jitter: 15, loss: 0.05, duplicate: 0.02 };
    const m = match({ immortal: true, people: 2, bots: 2, delay: inputDelay(100), link: () => link, frameJitter: 2 });
    m.run(30_000);
    verify(m, '100 ms');
    for (const s of stats(m)) {
      expect(s.desyncs).toBe(0);
      expect(s.maxRollback).toBeLessThanOrEqual(MAX_PREDICTION);
      expect(s.stalls).toBe(0);
      // Real time kept: about 60 frames a second.
      expect(s.frame).toBeGreaterThan(1700);
      // The round trip as measured: 100 ms and the jitter.
      expect(s.pings[0]!.rtt).toBeGreaterThan(95);
      expect(s.pings[0]!.rtt).toBeLessThan(140);
    }
  });

  it('a roll back tells the screen how far it moved each cadet (eased over, not jumped): mostly the remote one, a little', () => {
    const m = match({ immortal: true, people: 2, bots: 0, delay: 1, link: () => ({ latency: 60, jitter: 10, loss: 0.02, duplicate: 0 }) });
    m.run(20_000);
    verify(m, 'corrections');
    for (const p of m.peers) {
      const remote = p.moved.filter((x) => x.seat !== p.k);
      const own = p.moved.filter((x) => x.seat === p.k);
      expect(remote.length).toBeGreaterThan(20);
      // Your own cadet follows your own input: a guess about the other player can move it only through them.
      expect(own.length).toBeLessThan(remote.length / 4);
      // A few frames of a cadet's walk at most (it never moves a tile in a frame or two).
      for (const x of p.moved) expect(Math.abs(x.dx) + Math.abs(x.dy)).toBeLessThan(1);
    }
  });

  it('eight players on a bad mixed network: in step, frame for frame, with the one-machine game', () => {
    const lat = [10, 25, 40, 60, 15, 80, 30, 50];
    const m = match({
      immortal: true, people: 8, delay: 2, frameJitter: 3, hitches: true, seed: 5,
      link: (a, b) => ({ latency: (lat[a]! + lat[b]!) / 2, jitter: 25, loss: 0.08, duplicate: 0.05 }),
    });
    m.run(25_000);
    verify(m, 'eight');
    for (const s of stats(m)) {
      expect(s.desyncs).toBe(0);
      expect(s.maxRollback).toBeLessThanOrEqual(MAX_PREDICTION);
      expect(s.frame).toBeGreaterThan(1300);
    }
  });

  it('very far apart (300 ms round trip): it guesses up to its limit and waits a little beyond, still in step', () => {
    const m = match({ immortal: true, people: 3, bots: 1, delay: inputDelay(300), link: () => ({ latency: 150, jitter: 30, loss: 0.03, duplicate: 0 }) });
    m.run(20_000);
    verify(m, '300 ms');
    for (const s of stats(m)) {
      expect(s.maxRollback).toBeLessThanOrEqual(MAX_PREDICTION);
      expect(s.frame).toBeGreaterThan(1000);
    }
  });

  it('a clock 2% fast: time sync keeps the peers level (no running ahead and guessing ever more)', () => {
    const m = match({ immortal: true, people: 2, bots: 2, delay: 2, drift: [0.02, 0], link: () => ({ latency: 30, jitter: 5, loss: 0.01, duplicate: 0 }) });
    m.run(40_000);
    verify(m, 'drift');
    const [a, b] = stats(m);
    // Level within a few frames, after 40 s in which the fast clock would have gained 48.
    expect(Math.abs(a!.frame - b!.frame)).toBeLessThan(6);
    expect(a!.stalls + b!.stalls).toBeLessThan(30);
  });

  it('a player leaves: everyone takes their cadet over with a bot from the same frame, and plays on in step', () => {
    const m = match({ people: 4, delay: 2, link: () => ({ latency: 40, jitter: 10, loss: 0.03, duplicate: 0 }) });
    m.run(8000);
    const leaver = m.peers[2]!;
    leaver.session.leave();
    leaver.gone = true;
    m.run(12_000);
    const t = m.peers.filter((p) => !p.gone).map((p) => p.session.takeovers());
    expect(t[0]!.length).toBe(1);
    expect(t[0]![0]!.seat).toBe(2);
    for (const x of t) expect(x).toEqual(t[0]);
    for (const p of m.peers.filter((q) => !q.gone)) expect(p.game.world.players[2]!.bot).toBeDefined();
    verify(m, 'leaver');
  });

  it("a player leaves while a peer still lacks its last inputs: the host's word brings them, nobody out of step", () => {
    // p3 can't reach the leaver: it gets the leaver's inputs only as the host passes them on, a little late.
    const m = match({ immortal: true, people: 4, delay: 2, link: (a, b) => (a === 2 && b === 3 ? { latency: 0, jitter: 0, loss: 0, duplicate: 0, down: true } : { latency: 30, jitter: 8, loss: 0.02, duplicate: 0 }) });
    m.run(6000);
    // Its last moments: a new direction every frame and a bomb, nothing a guess would get right.
    let k = 0;
    m.peers[2]!.next = () => [unpackInput(packInput({ dir: (k % 4) as 0 | 1 | 2 | 3, mx: [0, 1, 0, -1][k % 4], my: [-1, 0, 1, 0][k++ % 4], bomb: k % 3 === 0, specialDown: false, specialHeld: false, specialUp: false }))];
    m.run(300);
    m.peers[2]!.session.leave();
    m.peers[2]!.gone = true;
    m.run(8000);
    expect(m.peers[3]!.session.takeovers()).toEqual(m.peers[0]!.session.takeovers());
    verify(m, 'leaver behind a broken link');
  });

  it("a player's connection dies without a word: after a short wait the host drops it, and play goes on", () => {
    const m = match({ people: 3, bots: 1, delay: 2, link: () => ({ latency: 30, jitter: 10, loss: 0.02, duplicate: 0 }) });
    m.run(6000);
    const dead = m.peers[1]!;
    dead.gone = true;
    m.net.link('p0', 'p1', { latency: 30, jitter: 0, loss: 0, duplicate: 0, down: true });
    m.net.link('p2', 'p1', { latency: 30, jitter: 0, loss: 0, duplicate: 0, down: true });
    const before = m.peers[0]!.session.frame;
    m.run(DROP_AFTER + 6000);
    // It waited (frozen while the host waited for it), then went on.
    expect(m.peers[0]!.session.frame - before).toBeGreaterThan(300);
    expect(m.peers[2]!.session.takeovers()).toEqual(m.peers[0]!.session.takeovers());
    verify(m, 'silent');
  });

  it('the host leaves: the next player takes over as host, the match goes on (owner: very important)', () => {
    const m = match({ people: 3, bots: 1, delay: 2, link: () => ({ latency: 35, jitter: 10, loss: 0.03, duplicate: 0 }) });
    m.run(7000);
    expect(m.peers[1]!.session.host).toBe('p0');
    m.peers[0]!.session.leave();
    m.peers[0]!.gone = true;
    m.run(10_000);
    expect(m.peers[1]!.session.host).toBe('p1');
    expect(m.peers[2]!.session.host).toBe('p1');
    expect(m.peers[1]!.session.isHost).toBe(true);
    expect(m.peers[2]!.session.takeovers()).toEqual([{ seat: 0, from: expect.any(Number) }]);
    expect(m.peers[1]!.session.takeovers()).toEqual(m.peers[2]!.session.takeovers());
    verify(m, 'host left');
    // And again: that host goes too, without a word this time.
    m.peers[1]!.gone = true;
    m.net.link('p1', 'p2', { latency: 0, jitter: 0, loss: 0, duplicate: 0, down: true });
    m.run(DROP_AFTER + 4000);
    expect(m.peers[2]!.session.isHost).toBe(true);
    expect(m.peers[2]!.session.takeovers().map((t) => t.seat).sort()).toEqual([0, 1]);
    expect(m.peers[2]!.game.world.players.filter((p) => p.bot).length).toBe(3);
  });

  it("two players who can't reach each other play on through the host, who passes their inputs on", () => {
    const m = match({ immortal: true, people: 3, bots: 1, delay: 2, link: (a, b) => (a === 1 && b === 2 ? { latency: 0, jitter: 0, loss: 0, duplicate: 0, down: true } : { latency: 30, jitter: 8, loss: 0.02, duplicate: 0 }) });
    m.run(20_000);
    verify(m, 'relay');
    for (const s of stats(m)) {
      expect(s.frame).toBeGreaterThan(1100);
      expect(s.waitingFor).toEqual([]);
    }
    // Nobody was dropped.
    expect(m.peers[0]!.session.takeovers()).toEqual([]);
  });

  it('a peer knocked out of step is caught by the checksum and given the host\'s game: in step again', () => {
    const m = match({ people: 3, bots: 1, delay: 2, link: () => ({ latency: 25, jitter: 5, loss: 0.02, duplicate: 0 }) });
    m.run(5000);
    // Something nudges one peer's game (as a bug would).
    const w = m.peers[2]!.game.world;
    w.players[0]!.x += 0.25;
    w.rng.next();
    m.run(5000);
    const s = m.peers[2]!.session.getStats();
    expect(s.desyncs).toBeGreaterThanOrEqual(1);
    expect(s.resyncs).toBeGreaterThanOrEqual(1);
    m.run(5000);
    // Its final checksums since agree with everyone's again.
    const latest = (p: SimPeer) => Math.max(...p.session.finalChecks().keys());
    const f = Math.min(latest(m.peers[0]!), latest(m.peers[2]!));
    expect(m.peers[2]!.session.finalChecks().get(f)).toBe(m.peers[0]!.session.finalChecks().get(f));
  });

  it('a malformed or hostile packet changes nothing: wrong seats, junk, a non-host claiming a drop', () => {
    const m = match({ immortal: true, people: 3, bots: 1, delay: 2, link: () => ({ latency: 20, jitter: 5, loss: 0, duplicate: 0 }) });
    m.run(3000);
    const victim = m.peers[0]!.session;
    const junk = [new Uint8Array([]), new Uint8Array([1]), new Uint8Array([2, 123, 125]), new Uint8Array(500).fill(7), new TextEncoder().encode('hello')];
    for (const j of junk) victim.receive('p1', j);
    // p1 pretends to be the host and drops p2.
    victim.receive('p1', new Uint8Array([2, ...new TextEncoder().encode(JSON.stringify({ t: 'drop', peer: 'p2', epoch: 1, seats: [{ seat: 2, cut: 10, from: 10, inputs: [0] }] }))]));
    // p1 sends inputs for p2's seat (only the host may pass on another's), far ahead where nothing is known yet.
    const ahead = victim.frame + 30;
    const bomb = packInput({ dir: 1, mx: 1, my: 0, bomb: true, specialDown: false, specialHeld: false, specialUp: false });
    victim.receive('p1', encodeInput({ frame: victim.frame, advantage: 0, ping: 1, pong: 0, pongHold: 0, acks: [], runs: [{ seat: 2, start: ahead, inputs: Array.from({ length: 60 }, () => bomb) }] }));
    // A direction that isn't one (it would put a cadet nowhere): the whole packet is refused.
    const bad = encodeInput({ frame: victim.frame, advantage: 0, ping: 1, pong: 0, pongHold: 0, acks: [], runs: [{ seat: 1, start: ahead, inputs: [7] }] });
    expect(decodeInput(bad)).toBeNull();
    victim.receive('p1', bad);
    m.run(5000);
    expect(victim.takeovers()).toEqual([]);
    verify(m, 'hostile');
  });
});
