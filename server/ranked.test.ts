// Ranked matches from the lobby to the ratings: the game's own netcode on a pretend network, each PC talking to the
// real referee.
import { describe, expect, it, vi } from 'vitest';
import { defaultBattle } from '../src/core/modes';
import { NO_INPUT } from '../src/core/world';
import { newMatch, placements } from '../src/game/match';
import { canonical } from '../src/net/inputs';
import { Lobby, RANKED_FULL, RANKED_SURVIVAL, RANKED_WAIT, rankedBattle } from '../src/net/lobby';
import { NetHub } from '../src/net/online';
import type { RatingLink } from '../src/net/ranked';
import { inputStream, network } from '../src/net/testkit';
import { Referee } from './referee.ts';
import { Store } from './store.ts';

const BUILD = 'test';

describe('ranked play (owner, 2026-12-29)', () => {
  /** Ranked lobbies on a pretend network, each PC with a line to the real referee (server/). */
  function rankedOn(ids: string[], mode: 'battle' | 'survival', still = false) {
    const { net, ts, advance } = network(ids, 35);
    const now = () => net.time;
    const store = new Store(':memory:');
    const ref = new Referee(store, now);
    const hubs = new Map<string, NetHub>();
    /** PCs the server can't be reached from just now. */
    const down = new Set<string>();
    const link = (me: string): RatingLink => ({
      call: (op, b = {}) => {
        if (down.has(me)) return Promise.resolve({ ok: false as const, error: 'offline' as const });
        const id = b.match as string;
        try {
          const data = op === 'start' ? ref.start(me, id, b.mode as 'battle', b.players as string[]) : op === 'beat' ? ref.beat(me, id) : op === 'leave' ? ref.leave(me, id)
            : op === 'result' ? ref.result(me, id, b.result) : op === 'outcome' ? ref.outcome(me, id) : { standings: ref.standings(me) };
          return Promise.resolve({ ok: true as const, data: data ?? {} });
        } catch {
          return Promise.resolve({ ok: false as const, error: 'refused' as const });
        }
      },
    });
    const add = (id: string) => {
      const l = new Lobby({
        transport: ts.get(id)!, me: { name: id.toUpperCase(), suit: null, rating: 1000 }, build: BUILD, code: 'Q', now, host: ids[0],
        ...(id === ids[0] ? { ranked: true, quick: true, ...(mode === 'survival' ? { rules: { ...RANKED_SURVIVAL, difficulty: 'easy' as const } } : { setup: defaultBattle() }) } : {}),
      });
      const h = new NetHub(ts.get(id)!, l, now);
      h.rating = link(id);
      hubs.set(id, h);
      return h;
    };
    const streams = new Map(ids.map((id, k) => [id, inputStream(70 + k, 1)]));
    const frozen = new Set<string>();
    const last = new Map<string, number>();
    const run = async (ms: number, until?: () => boolean) => {
      const end = net.time + ms;
      for (let t = Math.floor(net.time) + 1; t <= end; t++) {
        advance(t);
        if (t % 16 !== 0) continue;
        for (const [id, h] of hubs) {
          if (frozen.has(id)) continue;
          const dt = t - (last.get(id) ?? t - 16);
          last.set(id, t);
          h.tick(dt, h.match ? () => (still ? NO_INPUT : canonical(streams.get(id)!()[0]!)) : undefined);
        }
        // The referee's answers come back.
        await Promise.resolve();
        if (t % 9600 === 0) ref.sweep();
        if (until?.()) return;
      }
    };
    return { hubs, add, run, ref, frozen, down };
  }

  it('ranked Battle (owner, 2026-12-29): people only, by the ranked rules; one who leaves is out for good, no bot; the ratings follow', async () => {
    const w = rankedOn(['h', 'a', 'b'], 'battle');
    const host = w.add('h');
    expect(host.lobby.start(1)).toBeNull();
    const a = w.add('a');
    await w.run(1500);
    const b = w.add('b');
    await w.run(2500);
    expect(a.lobby.info!.members.map((m) => m.rating)).toEqual([1000, 1000, 1000]);
    host.lobby.start(3);
    await w.run(3000);
    for (const h of [host, a, b]) {
      const m = h.match!.match!;
      expect(m.ranked).toBe(true);
      expect(m.seats.map((s) => [s.label, s.bot])).toEqual([['H', null], ['A', null], ['B', null]]);
      expect([m.setup.firstTo, m.setup.arena, m.setup.suddenDeath, m.setup.teams]).toEqual([3, 'random', true, false]);
    }
    b.endMatch();
    await w.run(1500);
    for (const h of [host, a]) {
      expect(h.match!.match!.seats[2]).toMatchObject({ gone: true, bot: null });
      expect(h.match!.world.players[2]!.dead).toBe(true);
      expect(h.match!.over).toBe(false);
    }
    // They can't come back in.
    b.joinMatch();
    await w.run(3000);
    expect(b.match).toBeNull();
    const round = host.match!.match!.round;
    await w.run(200_000, () => [host, a].every((h) => h.match!.over || h.match!.match!.round > round));
    await w.run(1000);
    for (const h of [host, a]) if (!h.match!.over) expect(h.match!.world.players[2]!.dead).toBe(true);
    await w.run(900_000, () => [host, a].every((h) => h.report!.state === 'done'));
    const rating = (p: string) => w.ref.standings(p).battle.rating;
    expect(host.report!.state).toBe('done');
    expect(host.report!.after).toBe(rating('h'));
    expect([rating('h'), rating('a')].sort((x, y) => y - x)).toEqual([1024, 1000]);
    expect(rating('b')).toBe(976);
    expect(w.ref.standings('h').survival.games).toBe(0);
    // Over, the lobby stays shut: it was for this one match (its players still at the end card take nobody in).
    host.endMatch();
    await w.run(500);
    for (const h of [host, a]) expect(h.lobby.info!.playing).toBe(true);
  }, 60_000);

  it('ranked: a dropped connection has 60 s to come back; past that it counts as leaving, and the last one in has won', async () => {
    const w = rankedOn(['h', 'a'], 'battle', true);
    const [host, a] = [w.add('h'), w.add('a')];
    await w.run(2500);
    host.lobby.start(5);
    await w.run(3000);
    w.frozen.add('a');
    await w.run(40_000);
    expect(host.match!.match!.seats[1]!.gone).toBeUndefined();
    w.frozen.delete('a');
    await w.run(4000);
    expect(host.match!.session.getStats().away).toEqual([]);
    expect(host.match!.over).toBe(false);
    w.frozen.add('a');
    await w.run(66_000, () => host.match!.over);
    expect(host.match!.over).toBe(true);
    expect(host.match!.match!.seats[1]!.gone).toBe(true);
    await w.run(15_000, () => host.report!.state === 'done');
    expect(host.report!.after).toBeGreaterThan(1000);
    expect(w.ref.standings('a').battle.rating).toBeLessThan(1000);
    void a;
  }, 60_000);

  it('ranked Survival: always the ranked rules, nobody drops in, and the team is rated by its score', async () => {
    const w = rankedOn(['h', 'a', 'late'], 'survival');
    const [host, a] = [w.add('h'), w.add('a')];
    await w.run(2500);
    host.lobby.start(5);
    await w.run(2500);
    expect(a.match!.run).toMatchObject({ ranked: true, setup: { arena: 'random', hazards: 'escalating', difficulty: 'normal' } });
    const late = w.add('late');
    await w.run(2000);
    expect(late.lobby.status).toBe('refused');
    await w.run(400_000, () => [host, a].every((h) => h.report!.state === 'done'));
    // Cadets pressing at random last no time: the whole step down for both.
    expect([w.ref.standings('h').survival.rating, w.ref.standings('a').survival.rating]).toEqual([952, 952]);
  }, 60_000);

  it('ranked: straight off the end card before the server has heard the result, it still gets there', async () => {
    const w = rankedOn(['h', 'a'], 'survival');
    const [host, a] = [w.add('h'), w.add('a')];
    await w.run(2500);
    host.lobby.start(5);
    await w.run(2500);
    await w.run(400_000, () => {
      // Out of reach for the end: neither result has been heard.
      if (a.match!.world.players.every((p) => p.dead)) w.down.add('a');
      return a.report!.state === 'waiting' && host.report!.state === 'waiting';
    });
    expect(w.ref.standings('a').survival.games).toBe(0);
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      a.endMatch();
      await vi.advanceTimersByTimeAsync(4000);
      w.down.delete('a');
      await vi.advanceTimersByTimeAsync(4000);
    } finally {
      vi.useRealTimers();
    }
    await w.run(5000, () => host.report!.state === 'done');
    expect(host.report!.state).toBe('done');
    expect(w.ref.standings('a').survival.games).toBe(1);
  }, 60_000);

  it('ranked starts by itself: a while after the second player, at once when full', async () => {
    const w = rankedOn(['h', 'a', 'b', 'c'], 'battle');
    const host = w.add('h');
    await w.run(30_000);
    expect(host.match).toBeNull();
    const a = w.add('a');
    await w.run(RANKED_WAIT - 1000);
    expect(host.match).toBeNull();
    await w.run(2500);
    expect(host.match && a.match).toBeTruthy();
    const w2 = rankedOn(['h', 'a', 'b', 'c'], 'battle');
    const four = ['h', 'a', 'b', 'c'].map((id) => w2.add(id));
    await w2.run(RANKED_FULL + 2500);
    for (const h of four) expect(h.match!.world.players.length).toBe(4);
  }, 60_000);

  it('ranked places: the winner, then by rounds won, level when as many, and those who left apart', () => {
    const m = newMatch(rankedBattle(4), null, 1);
    m.ranked = true;
    m.wins = { 100: 1, 101: 3, 102: 1 };
    expect(placements(m, 101)).toEqual({ places: [[1], [0, 2], [3]], left: [] });
    m.seats[0]!.gone = true;
    expect(placements(m, 101)).toEqual({ places: [[1], [2], [3]], left: [0] });
  });
});
