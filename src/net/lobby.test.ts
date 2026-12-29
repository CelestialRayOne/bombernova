import { describe, expect, it } from 'vitest';
import { defaultBattle } from '../core/modes';
import { Rng } from '../core/rng';
import { canonical } from './inputs';
import { ANYONE } from './local';
import { Lobby, LOBBY_MAX, MSG_LOBBY, type StartInfo } from './lobby';
import { LoopbackNet } from './loopback';
import type { SurvivalRules } from './survival';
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
    // Silent instead (its connection gone): the last one runs the lobby after a few seconds; the silent one stays
    // in it a long while, shown as quiet (owner, 2026-12-18: a dropped connection throws nobody out), then goes.
    const third = lobbies.slice(1).find((l) => l.self !== second)!;
    ts.get(second)!.close();
    run(8000);
    expect(third.info!.host).toBe(third.self);
    expect(third.info!.term).toBe(2);
    expect(third.info!.members.map((m) => m.id)).toEqual([second, third.self]);
    expect(third.quiet(second)).toBe(true);
    run(40_000);
    expect(third.info!.members.map((m) => m.id)).toEqual([third.self]);
  });

  it('a member lost a while (a frozen window) is asked back in by the lobby, not thrown out; an old host back finds the new one in charge', () => {
    const ids = ['h', 'x', 'y'];
    const { net, ts, advance } = network(ids);
    const now = () => net.time;
    const lobbies = ids.map((id, k) => new Lobby({ transport: ts.get(id)!, me: { name: id, suit: null }, build: BUILD, code: 'Q', now, host: 'h', ...(k === 0 ? { setup: defaultBattle() } : {}) }));
    const frozen = new Set<string>();
    const run = (ms: number) => {
      const end = net.time + ms;
      for (let t = Math.floor(net.time) + 1; t <= end; t++) {
        advance(t);
        for (const l of lobbies) {
          if (frozen.has(l.self)) continue;
          for (const { from, data } of ts.get(l.self)!.poll()) l.receive(from, data);
          l.tick();
        }
      }
    };
    run(2000);
    // The host's window stops for 10 s (what comes in waits): the next who came runs the lobby meanwhile.
    const next = lobbies[0]!.info!.members[1]!.id;
    frozen.add('h');
    run(10_000);
    expect(lobbies[1]!.info!.host).toBe(next);
    expect(lobbies[2]!.info!.host).toBe(next);
    frozen.delete('h');
    run(3000);
    for (const l of lobbies) {
      expect(l.status).toBe('in');
      expect(l.info!.host).toBe(next);
      expect(new Set(l.info!.members.map((m) => m.id))).toEqual(new Set(ids));
    }
    expect(lobbies[0]!.isHost).toBe(false);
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
    expect(s.match!.seats.map((x) => x.bot)).toEqual([null, null, null, 'hard', 'hard']);
    expect(s.match!.seats.slice(0, 3).map((x) => x.label)).toEqual(order.map((id) => `N${id}`));
    expect(s.match!.seats[order.indexOf('x')]!.color).toBe(6);
    expect(s.match!.seed).toBe(1234);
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

  /** Hubs on a pretend network, each PC's screen ticking (or frozen: no frames, what comes in waits). */
  function hubsOn(ids: string[], setup = defaultBattle()) {
    const { net, ts, advance } = network(ids, 35);
    const now = () => net.time;
    const hubs = new Map<string, NetHub>();
    const add = (id: string, hosting: boolean) => {
      const h = new NetHub(ts.get(id)!, new Lobby({ transport: ts.get(id)!, me: { name: id.toUpperCase(), suit: null }, build: BUILD, code: 'Q', now, host: ids[0], ...(hosting ? { setup } : {}) }), now);
      hubs.set(id, h);
      return h;
    };
    const frozen = new Set<string>();
    const streams = new Map(ids.map((id, k) => [id, inputStream(70 + k, 1)]));
    const last = new Map<string, number>();
    const run = (ms: number, until?: () => boolean) => {
      const end = net.time + ms;
      for (let t = Math.floor(net.time) + 1; t <= end; t++) {
        advance(t);
        if (t % 16 !== 0) continue;
        for (const [id, h] of hubs) {
          if (frozen.has(id)) continue;
          const dt = t - (last.get(id) ?? t - 16);
          last.set(id, t);
          // The play screen is up when there's a match (it gives the input); the lobby screen otherwise.
          h.tick(dt, h.match ? () => canonical(streams.get(id)!()[0]!) : undefined);
        }
        if (until?.()) return;
      }
    };
    return { net, ts, hubs, add, run, frozen };
  }

  it("the owner's case: the host's window stops 8 s (another tab in front); the guest waits for it (two can't tell who's cut off); back, the match goes on", () => {
    const setup = defaultBattle();
    setup.slots = setup.slots.map((s, i) => ({ ...s, kind: i < 2 ? 'player' : 'empty' }));
    const w = hubsOn(['h', 'g'], setup);
    const host = w.add('h', true);
    const guest = w.add('g', false);
    w.run(2500);
    host.lobby.start(9);
    w.run(4000);
    w.frozen.add('h');
    w.run(8000);
    // Waiting, and saying so (the host's PC can't be heard).
    const st = guest.match!.stats();
    expect(st.waitingFor).toEqual(['h']);
    expect(st.goesOnIn).toBeGreaterThan(0);
    expect(guest.match!.session.isHost).toBe(false);
    w.frozen.delete('h');
    w.run(5000);
    for (const h of [host, guest]) {
      expect(h.match!.session.host).toBe('h');
      expect(h.match!.session.term).toBe(0);
      expect(h.match!.session.getStats().waitingFor).toEqual([]);
      expect(h.match!.world.players.every((p) => !p.bot)).toBe(true);
      expect(h.lobby.info!.members.length).toBe(2);
    }
    expect(Math.abs(host.match!.stats().frame - guest.match!.stats().frame)).toBeLessThan(8);
  });

  it("the host's window stops longer (gone, it seems): the guest takes over, the host's cadet waits for it; back, it's the same match, its own cadet, nobody a bot", () => {
    const setup = defaultBattle();
    setup.slots = setup.slots.map((s, i) => ({ ...s, kind: i < 2 ? 'player' : 'empty' }));
    const w = hubsOn(['h', 'g'], setup);
    const host = w.add('h', true);
    const guest = w.add('g', false);
    w.run(2500);
    expect(guest.lobby.info?.members.length).toBe(2);
    host.lobby.start(9);
    w.run(4000);
    expect(host.match && guest.match).toBeTruthy();
    // The host's tab goes to the back (its frames stop) for 20 s.
    w.frozen.add('h');
    w.run(20_000);
    // The guest waited a good while, then played on with the host's cadet standing, waiting: no bot. It hosts now.
    const gs = guest.match!.session;
    expect(gs.isHost).toBe(true);
    expect(gs.getStats().away).toEqual(['h']);
    expect(guest.match!.world.players.every((p) => !p.bot)).toBe(true);
    expect(guest.lobby.isHost).toBe(true);
    // Back: the old host finds the new one in charge, takes its game, and plays its own cadet again.
    w.frozen.delete('h');
    w.run(6000);
    for (const h of [host, guest]) {
      expect(h.match).toBeTruthy();
      expect(h.match!.session.ended).toBe(false);
      expect(h.match!.session.host).toBe('g');
      expect(h.match!.session.getStats().away).toEqual([]);
      expect(h.match!.session.takeovers()).toEqual([]);
      expect(h.match!.world.players.every((p) => !p.bot)).toBe(true);
      expect(h.lobby.status).toBe('in');
      expect(h.lobby.info!.host).toBe('g');
      expect(h.lobby.info!.members.map((m) => m.id).sort()).toEqual(['g', 'h']);
    }
    expect(host.match!.mySeat).toBe(0);
    expect(guest.match!.mySeat).toBe(1);
    w.run(5000);
    const a = host.match!.session.finalChecks();
    let same = 0;
    for (const [f, x] of guest.match!.session.finalChecks()) if (a.has(f)) {
      expect(x, `frame ${f}`).toBe(a.get(f));
      same++;
    }
    expect(same).toBeGreaterThan(5);
  });

  it('someone joins the lobby while a match is on: they go straight into it (watching), and play from its next round', () => {
    const setup = defaultBattle();
    setup.slots = setup.slots.map((s, i) => ({ ...s, kind: i < 2 ? 'player' : i < 3 ? 'bot' : 'empty', bot: 'easy' }));
    const w = hubsOn(['h', 'g', 'late'], setup);
    const host = w.add('h', true);
    const guest = w.add('g', false);
    w.run(2500);
    host.lobby.start(10);
    w.run(3000);
    // In comes someone new: the lobby says a match is on; they ask in (as the online screen does by itself).
    const late = w.add('late', false);
    w.run(2000);
    expect(late.lobby.info?.playing).toBe(true);
    late.joinMatch();
    w.run(3000);
    expect(late.match).toBeTruthy();
    expect(late.match!.mySeat).toBe(-1);
    expect(late.match!.seatComing).toBe(true);
    const seat = host.match!.session.seatAhead('late');
    expect(seat).toBe(2);
    // The next round: a cadet of theirs in the bot's seat, on every PC.
    const round = host.match!.match!.round;
    w.run(240_000, () => [host, guest, late].every((h) => h.match!.match!.round > round && h.match!.game.state.phase === 'play'));
    for (const h of [host, guest, late]) {
      expect(h.match!.match!.seats[2]!.bot).toBeNull();
      expect(h.match!.match!.seats[2]!.label).toBe('LATE');
    }
    expect(late.match!.mySeat).toBe(2);
  });

  it('the host leaves the match (back to the lobby): it goes on for the others, run by the next host; the old host can join it again', () => {
    const setup = defaultBattle();
    setup.slots = setup.slots.map((s, i) => ({ ...s, kind: i < 3 ? 'player' : 'empty' }));
    const w = hubsOn(['h', 'g', 'k'], setup);
    const host = w.add('h', true);
    const g = w.add('g', false);
    const k = w.add('k', false);
    w.run(2500);
    host.lobby.start(11);
    w.run(3000);
    host.endMatch();
    w.run(3000);
    // The match goes on, hosted by the next in line, who runs the lobby now; it still says a match is on.
    const next = g.match!.session.host;
    expect(next).not.toBe('h');
    expect(k.match!.session.host).toBe(next);
    for (const h of [host, g, k]) {
      expect(h.lobby.info!.host).toBe(next);
      expect(h.lobby.info!.playing).toBe(true);
    }
    expect(host.leftMatch).toBe(true);
    expect(g.match!.session.takeovers().map((t) => t.seat)).toEqual([0]);
    // Back in: its own seat again from the next round (a bot has it meanwhile).
    host.joinMatch();
    w.run(3000);
    expect(host.match).toBeTruthy();
    expect(g.match!.session.seatAhead('h')).toBe(0);
  });

  /** Survival lobbies on a pretend network, like hubsOn. */
  function runOn(ids: string[], arena: SurvivalRules['arena'] = 'regular') {
    const { net, ts, advance } = network(ids, 35);
    const now = () => net.time;
    const hubs = new Map<string, NetHub>();
    const add = (id: string) => {
      const l = new Lobby({
        transport: ts.get(id)!, me: { name: id.toUpperCase(), suit: null }, build: BUILD, code: 'Q', now, host: ids[0],
        ...(id === ids[0] ? { rules: { arena, hazards: 'escalating' as const, difficulty: 'hard' as const } } : {}),
      });
      const h = new NetHub(ts.get(id)!, l, now);
      hubs.set(id, h);
      return h;
    };
    const streams = new Map(ids.map((id, k) => [id, inputStream(170 + k, 1)]));
    const last = new Map<string, number>();
    const run = (ms: number, until?: () => boolean) => {
      const end = net.time + ms;
      for (let t = Math.floor(net.time) + 1; t <= end; t++) {
        advance(t);
        if (t % 16 !== 0) continue;
        for (const [id, h] of hubs) {
          const dt = t - (last.get(id) ?? t - 16);
          last.set(id, t);
          h.tick(dt, h.match ? () => canonical(streams.get(id)!()[0]!) : undefined);
          // Each PC's screen looks at another part of the arena: nothing in the game may depend on it.
          if (h.match) h.match.world.viewX0 = ids.indexOf(id) * 9;
        }
        if (until?.()) return;
      }
    };
    /** Every checksum two PCs both have is the same; how many there were. */
    const inStep = (a: NetHub, b: NetHub): number => {
      const x = a.match!.session.finalChecks();
      let n = 0;
      for (const [f, h] of b.match!.session.finalChecks()) if (x.has(f)) {
        expect(h).toBe(x.get(f));
        n++;
      }
      return n;
    };
    return { net, hubs, add, run, inStep };
  }

  it('Survival online (owner, 2026-12-29): a lobby of 4 at most, START, and one run with a cadet each, every PC in step', () => {
    const ids = ['h', 'a', 'b', 'c', 'd'];
    const w = runOn(ids, 'train');
    for (const id of ids) w.add(id);
    w.run(2500);
    const host = w.hubs.get('h')!;
    expect(host.lobby.info).toMatchObject({ mode: 'survival', rules: { arena: 'train', hazards: 'escalating', difficulty: 'hard' } });
    expect(host.lobby.info!.members.length).toBe(4);
    const inside = [...w.hubs.values()].filter((h) => h.lobby.status === 'in');
    expect(inside.length).toBe(4);
    expect([...w.hubs.values()].filter((h) => h.lobby.refusal === 'full').length).toBe(1);
    host.lobby.start(31);
    w.run(12_000);
    for (const h of inside) {
      expect(h.match!.mode).toBe('survival');
      expect(h.match!.world.players.length).toBe(4);
      expect(h.match!.world.info.type).toBe('train');
      expect(h.match!.world.survival!.difficulty).toBe('hard');
      expect(h.match!.world.time).toBeGreaterThan(8);
      expect(h.match!.stats().desyncs).toBe(0);
      if (h !== host) expect(w.inStep(host, h)).toBeGreaterThan(10);
    }
    expect(inside.map((h) => h.match!.mySeat).sort()).toEqual([0, 1, 2, 3]);
  });

  it('Survival online: leaving takes your cadet with you (no bot); someone new drops in beside the others; coming back, your cadet is there to be revived', () => {
    const w = runOn(['h', 'g', 'n']);
    const host = w.add('h');
    const guest = w.add('g');
    w.run(2500);
    // Nobody is hurt in this one (the same on both PCs, from the first frame): it is about who is in it.
    for (const h of [host, guest]) h.onMatch = (m) => m.world.players.forEach((p) => (p.safeT = Infinity));
    host.lobby.start(5);
    w.run(3000);
    for (const h of [host, guest]) h.onMatch = undefined;
    const late = w.add('n');
    w.run(2500);
    late.joinMatch();
    w.run(4000, () => !!late.match && late.match.mySeat >= 0);
    w.run(1000);
    expect(late.match!.mySeat).toBe(2);
    expect(late.match!.fromStart).toBe(false);
    for (const h of [host, guest, late]) {
      expect(h.match!.world.players.length).toBe(3);
      expect(h.match!.seats.map((s) => s.label)).toEqual(['H', 'G', 'N']);
      expect(h.match!.seats[2]!.color).toBe(2);
    }
    expect(w.inStep(host, late)).toBeGreaterThan(0);
    // The guest leaves on purpose.
    guest.endMatch();
    w.run(1500);
    for (const h of [host, late]) {
      const p = h.match!.world.players[1]!;
      expect([p.dead, !!p.downed, p.bot]).toEqual([true, false, undefined]);
      expect(h.match!.over).toBe(false);
    }
    // And comes back: down where it fell, for a teammate to bring back.
    guest.joinMatch();
    w.run(4000, () => !!guest.match && guest.match.mySeat === 1);
    w.run(1000);
    for (const h of [host, late, guest]) {
      expect(h.match!.world.players.length).toBe(3);
      expect(h.match!.world.players[1]!.downed || !h.match!.world.players[1]!.dead).toBe(true);
    }
    expect(host.match!.stats().desyncs + late.match!.stats().desyncs + guest.match!.stats().desyncs).toBe(0);
    expect(w.inStep(host, guest)).toBeGreaterThan(0);
  });

  it('Survival online: the run ends when nobody is up, with the same score on every PC, and the lobby can start another', () => {
    const w = runOn(['h', 'g']);
    const host = w.add('h');
    const guest = w.add('g');
    w.run(2500);
    host.lobby.start(8);
    w.run(180_000, () => !!host.match?.result && !!guest.match?.result);
    expect(host.match!.result).not.toBeNull();
    expect(guest.match!.result).toEqual(host.match!.result);
    expect(host.match!.result!.time).toBeGreaterThan(1);
    w.run(500);
    expect(guest.lobby.info!.playing).toBe(false);
    // The host goes back to the lobby first, the guest still looking at the end card: the lobby stays the host's.
    host.endMatch();
    w.run(1500);
    expect(host.lobby.isHost).toBe(true);
    expect(guest.lobby.info!.host).toBe('h');
    expect(guest.match!.over).toBe(true);
    // START: the guest goes from its end card into the new run (its goodbye to the old one isn't taken for the new one's).
    host.lobby.start(9);
    w.run(4000);
    for (const h of [host, guest]) expect(h.match!.world.time).toBeGreaterThan(0.5);
  });
});
