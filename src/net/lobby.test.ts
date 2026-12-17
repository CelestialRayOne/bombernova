import { describe, expect, it } from 'vitest';
import { defaultBattle } from '../core/modes';
import { Rng } from '../core/rng';
import { canonical } from './inputs';
import { ANYONE } from './local';
import { Lobby, LOBBY_MAX, MSG_LOBBY, type StartInfo } from './lobby';
import { LoopbackNet } from './loopback';
import { NetHub } from './online';
import { FRAME_MS } from './session';
import { LoopbackTransport } from './transport';
import { inputStream } from './testkit';

/** Peers on a pretend network, each with a transport; `*` reaches everyone (as on one PC's channel). */
function network(ids: string[], latency = 30) {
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

const BUILD = 'test-build';

describe('online play: the lobby (src/net/lobby.ts)', { timeout: 120_000 }, () => {
  it('a host and three who join with the code: everyone sees everyone, in the order they came', () => {
    const ids = ['host', 'a', 'b', 'c'];
    const { net, ts, advance } = network(ids);
    const now = () => net.time;
    const lobbies = ids.map((id, k) => new Lobby({
      transport: ts.get(id)!, me: { name: id.toUpperCase(), suit: k === 2 ? 5 : null }, build: BUILD, code: 'ABC123', now,
      ...(k === 0 ? { setup: defaultBattle() } : {}),
    }));
    for (let t = 1; t <= 4000; t++) {
      advance(t);
      for (const l of lobbies) {
        for (const { from, data } of ts.get(l.self)!.poll()) l.receive(from, data);
        l.tick();
      }
    }
    for (const l of lobbies) {
      expect(l.status).toBe('in');
      expect(l.info!.host).toBe('host');
      expect(l.info!.members.map((m) => m.id)).toEqual(['host', expect.any(String), expect.any(String), expect.any(String)]);
      expect(new Set(l.info!.members.map((m) => m.id))).toEqual(new Set(ids));
      // Pings measured to everyone (about 60 ms round trip).
      expect(l.worstPing()).toBeGreaterThan(50);
      expect(l.worstPing()).toBeLessThan(120);
    }
    expect(lobbies[0]!.info!.members.find((m) => m.id === 'b')!.suit).toBe(5);
  });

  it('another version of the game is refused; so is a ninth player', () => {
    const ids = Array.from({ length: LOBBY_MAX + 2 }, (_, k) => `p${k}`);
    const { net, ts, advance } = network(ids, 5);
    const now = () => net.time;
    const lobbies = ids.map((id, k) => new Lobby({
      transport: ts.get(id)!, me: { name: id, suit: null }, build: k === 1 ? 'old-build' : BUILD, code: 'X', now, host: 'p0',
      ...(k === 0 ? { setup: defaultBattle() } : {}),
    }));
    for (let t = 1; t <= 3000; t++) {
      advance(t);
      for (const l of lobbies) {
        for (const { from, data } of ts.get(l.self)!.poll()) l.receive(from, data);
        l.tick();
      }
    }
    expect(lobbies[1]!.status).toBe('refused');
    expect(lobbies[1]!.refusal).toBe('version');
    expect(lobbies[0]!.info!.members.length).toBe(LOBBY_MAX);
    expect(lobbies.filter((l) => l.status === 'refused' && l.refusal === 'full').length).toBe(1);
  });

  it('the host leaves the lobby: the next one who came is host, and the lobby goes on', () => {
    const ids = ['h', 'x', 'y'];
    const { net, ts, advance } = network(ids);
    const now = () => net.time;
    const lobbies = ids.map((id, k) => new Lobby({ transport: ts.get(id)!, me: { name: id, suit: null }, build: BUILD, code: 'Q', now, host: 'h', ...(k === 0 ? { setup: defaultBattle() } : {}) }));
    const run = (ms: number) => {
      const end = net.time + ms;
      for (let t = Math.floor(net.time) + 1; t <= end; t++) {
        advance(t);
        for (const l of lobbies) {
          if (l.status === 'left') continue;
          for (const { from, data } of ts.get(l.self)!.poll()) l.receive(from, data);
          l.tick();
        }
      }
    };
    run(2000);
    const second = lobbies[0]!.info!.members[1]!.id;
    lobbies[0]!.leave();
    run(2000);
    for (const l of lobbies.slice(1)) {
      expect(l.info!.host).toBe(second);
      expect(l.info!.members.map((m) => m.id)).not.toContain('h');
    }
    // Silent instead: the next one goes too, after a while.
    const third = lobbies.slice(1).find((l) => l.self !== second)!;
    ts.get(second)!.close();
    run(8000);
    expect(third.info!.host).toBe(third.self);
    expect(third.info!.members.map((m) => m.id)).toEqual([third.self]);
  });

  it('START: the same match for everyone, the members in the first seats in the suits they wear, then bots', () => {
    const ids = ['h', 'x', 'y'];
    const { net, ts, advance } = network(ids);
    const now = () => net.time;
    const setup = defaultBattle();
    // Slots: 3 players, then 2 bots, then empty.
    setup.slots = setup.slots.map((s, i) => ({ ...s, kind: i < 3 ? 'player' : i < 5 ? 'bot' : 'empty', bot: 'hard' }));
    const lobbies = ids.map((id, k) => new Lobby({ transport: ts.get(id)!, me: { name: `N${id}`, suit: k === 1 ? 6 : null }, build: BUILD, code: 'Q', now, host: 'h', ...(k === 0 ? { setup } : {}) }));
    const got: (StartInfo | null)[] = ids.map(() => null);
    lobbies.forEach((l, k) => (l.onStart = (s) => (got[k] = s)));
    const run = (ms: number) => {
      const end = net.time + ms;
      for (let t = Math.floor(net.time) + 1; t <= end; t++) {
        advance(t);
        for (const l of lobbies) {
          for (const { from, data } of ts.get(l.self)!.poll()) l.receive(from, data);
          l.tick();
        }
      }
    };
    run(2000);
    // Only the host can start.
    expect(lobbies[1]!.start()).toBeNull();
    lobbies[0]!.start(1234);
    run(1000);
    for (const g of got) expect(g).toEqual(got[0]);
    const s = got[0]!;
    const order = lobbies[0]!.info!.members.map((m) => m.id);
    expect(s.seats).toEqual([...order, null, null]);
    expect(s.match.seats.map((x) => x.bot)).toEqual([null, null, null, 'hard', 'hard']);
    expect(s.match.seats.slice(0, 3).map((x) => x.label)).toEqual(order.map((id) => `N${id}`));
    expect(s.match.seats[order.indexOf('x')]!.color).toBe(6);
    expect(s.match.seed).toBe(1234);
    expect(lobbies[2]!.info!.playing).toBe(true);
  });

  it('junk and forged lobby messages change nothing', () => {
    const ids = ['h', 'x'];
    const { net, ts, advance } = network(ids, 5);
    const now = () => net.time;
    const host = new Lobby({ transport: ts.get('h')!, me: { name: 'H', suit: null }, build: BUILD, code: 'Q', now, setup: defaultBattle() });
    const member = new Lobby({ transport: ts.get('x')!, me: { name: 'X', suit: null }, build: BUILD, code: 'Q', now, host: 'h' });
    for (let t = 1; t <= 1500; t++) {
      advance(t);
      for (const l of [host, member]) {
        for (const { from, data } of ts.get(l.self)!.poll()) l.receive(from, data);
        l.tick();
      }
    }
    const before = JSON.stringify(member.info);
    const j = (o: unknown) => new Uint8Array([MSG_LOBBY, ...new TextEncoder().encode(JSON.stringify(o))]);
    for (const bad of [new Uint8Array([MSG_LOBBY]), new Uint8Array([MSG_LOBBY, 0xff]), j({ t: 'info' }), j({ t: 'info', info: { code: 'Q', host: 'h', members: [] } }), j({ t: 'start', start: { seats: ['x'] } }), j({ t: 'nope' })]) {
      member.receive('h', bad);
    }
    // A member (not the host) claiming to speak for the lobby.
    member.receive('z', j({ t: 'info', info: { ...member.info, host: 'z', members: [{ id: 'z', name: 'Z', suit: null }, { id: 'x', name: 'X', suit: null }] } }));
    expect(JSON.stringify(member.info)).toBe(before);
  });

  it('lobby to match: START over the hub and a whole match plays, every PC in step', () => {
    const ids = ['h', 'x', 'y'];
    const { net, ts, advance } = network(ids, 35);
    const now = () => net.time;
    const setup = defaultBattle();
    setup.slots = setup.slots.map((s, i) => ({ ...s, kind: i < 3 ? 'player' : i < 4 ? 'bot' : 'empty' }));
    const hubs = ids.map((id, k) => new NetHub(ts.get(id)!, new Lobby({ transport: ts.get(id)!, me: { name: id, suit: null }, build: BUILD, code: 'Q', now, host: 'h', ...(k === 0 ? { setup } : {}) }), now));
    const streams = ids.map((_, k) => inputStream(50 + k, 1));
    const rng = new Rng(4);
    const next = ids.map(() => rng.range(0, FRAME_MS));
    const last = ids.map(() => 0);
    const run = (ms: number) => {
      const end = net.time + ms;
      for (let t = Math.floor(net.time) + 1; t <= end; t++) {
        advance(t);
        hubs.forEach((h, k) => {
          if (t < next[k]!) return;
          const dt = t - last[k]!;
          last[k] = t;
          next[k] = t + FRAME_MS;
          h.tick(dt, () => canonical(streams[k]!()[0]!));
        });
      }
    };
    run(2500);
    hubs[0]!.lobby.start(77);
    run(15_000);
    for (const h of hubs) {
      expect(h.match).not.toBeNull();
      expect(h.match!.stats().frame).toBeGreaterThan(700);
      expect(h.match!.stats().desyncs).toBe(0);
    }
    const f0 = hubs[0]!.match!.session.finalChecks();
    let same = 0;
    for (const h of hubs.slice(1)) for (const [f, x] of h.match!.session.finalChecks()) if (f0.has(f)) {
      expect(x).toBe(f0.get(f));
      same++;
    }
    expect(same).toBeGreaterThan(20);
    // Each PC plays its own seat.
    expect(hubs.map((h) => h.match!.mySeat).sort()).toEqual([0, 1, 2]);
  });
});
