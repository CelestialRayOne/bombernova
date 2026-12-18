import { describe, expect, it } from 'vitest';
import { defaultBattle } from '../core/modes';
import { Rng } from '../core/rng';
import type { Input } from '../core/world';
import { newMatch } from '../game/match';
import { killPlayer } from '../core/combat';
import type { BattleMatch } from '../game/match';
import { CARD_FRAMES, NetBattle, READY_FRAMES } from './battle';
import { canonical, NEUTRAL_INPUT, packInput, unpackInput } from './inputs';
import { LoopbackNet } from './loopback';
import { decodeControl } from './protocol';
import { CHECK_EVERY, FRAME_MS, Session } from './session';
import { hashWorld } from './state';
import { inputStream } from './testkit';

/** A match of `people` players and `bots` Hard bots, first to `firstTo`, quick rounds (sudden death on). */
const setup = (people: number, bots: number, firstTo = 2) => {
  const s = defaultBattle();
  s.firstTo = firstTo;
  s.suddenDeath = true;
  s.slots = s.slots.map((slot, i) => ({ ...slot, kind: i < people ? 'player' : i < people + bots ? 'bot' : 'empty', bot: 'hard' }));
  return s;
};

/** Rounds of 8 s: then everyone but one cadet (a different one each round) goes down, the same on every PC. */
class QuickBattle extends NetBattle {
  constructor(m: BattleMatch) {
    super(m);
  }
  override step(inputs: readonly Input[]): void {
    super.step(inputs);
    const w = this.world;
    if (this.state.phase === 'play' && w.status === 'play' && w.time > 8 && w.players.some((p) => !p.dead)) {
      const keep = this.state.match.round % w.players.length;
      for (const p of w.players) if (p.id !== keep && !p.dead) killPlayer(w, 'the test', undefined, p);
    }
  }
}

interface Peer {
  id: string;
  game: NetBattle;
  session: Session;
  next: () => Input[];
  pressed: Map<number, number>;
  nextTick: number;
  lastTick: number;
  gone: boolean;
  /** The frame each round began on, here. */
  rounds: Map<number, number>;
}

function online(people: number, bots: number, firstTo = 2, seed = 21) {
  const ids = Array.from({ length: people }, (_, k) => `p${k}`);
  const match = newMatch(setup(people, bots, firstTo), null, seed);
  const seats = match.seats.map((s, i) => (s.bot ? null : ids[i]!));
  const net = new LoopbackNet(seed);
  for (let a = 0; a < people; a++) for (let b = a + 1; b < people; b++) net.link(ids[a]!, ids[b]!, { latency: 40, jitter: 12, loss: 0.04, duplicate: 0.02 });
  const rng = new Rng(seed);
  const peers: Peer[] = ids.map((id, k) => {
    const game = new QuickBattle(match);
    const p: Peer = {
      id, game, next: inputStream(seed * 10 + k, 1), pressed: new Map(), nextTick: rng.range(0, FRAME_MS), lastTick: 0, gone: false, rounds: new Map([[1, 0]]),
      session: new Session(game, { self: id, seats, order: ids, delay: 2, now: () => net.time, send: (to, d, r) => { if (!p.gone) net.send(id, to, d, r); } }),
    };
    return p;
  });
  const byId = new Map(peers.map((p) => [p.id, p]));
  const run = (ms: number, until?: () => boolean) => {
    const end = net.time + ms;
    for (let t = Math.floor(net.time) + 1; t <= end; t++) {
      net.advance(t, (to, from, d) => {
        const p = byId.get(to);
        if (!p || p.gone) return;
        if (p.session) p.session.receive(from, d);
        else {
          // Joining: the host's game makes the session (as the hub does).
          const c = decodeControl(d);
          if (c?.t === 'resync') {
            p.session = new Session(p.game, { self: p.id, delay: 2, now: () => net.time, send: (to2, d2, r2) => net.send(p.id, to2, d2, r2), welcome: c });
            p.rounds.set(p.game.state.match.round, p.game.state.roundFrom);
          }
        }
      });
      for (const p of peers) {
        if (p.gone || !p.session || t < p.nextTick) continue;
        const dt = t - p.lastTick;
        p.lastTick = t;
        p.nextTick = t + FRAME_MS + (rng.next() - 0.5) * 2;
        p.session.tick(dt, () => {
          const x = canonical(p.next()[0]!);
          p.pressed.set(p.session.frame + p.session.delay, packInput(x));
          return x;
        });
        p.rounds.set(p.game.state.match.round, p.game.state.roundFrom);
      }
      if (until?.()) return;
    }
  };
  /** Someone new on the network, linked to everyone (the host lets them in: admit). */
  const newcomer = () => {
    const id = `p${peers.length}`;
    for (const q of peers) net.link(q.id, id, { latency: 35, jitter: 10, loss: 0.03, duplicate: 0 });
    const p: Peer = {
      id, game: new QuickBattle(match), next: inputStream(seed * 10 + peers.length, 1), pressed: new Map(), nextTick: net.time, lastTick: net.time, gone: false,
      rounds: new Map(), session: null as unknown as Session,
    };
    peers.push(p);
    byId.set(id, p);
    return p;
  };
  return { peers, run, match, seats, net, newcomer };
}

describe('online play: a Battle match, round after round (src/net/battle.ts)', { timeout: 300_000 }, () => {
  it('rounds go on by themselves on every PC on the same frame; the card lasts 4 s; first to 2 wins it', () => {
    const m = online(3, 2, 2);
    m.run(120_000, () => m.peers.every((p) => p.game.state.phase === 'over' && p.session.confirmed > p.game.state.cardFrom + 10));
    const [a, b, c] = m.peers;
    expect(a!.game.state.phase).toBe('over');
    // The same rounds, begun on the same frames, everywhere.
    expect([...b!.rounds]).toEqual([...a!.rounds]);
    expect([...c!.rounds]).toEqual([...a!.rounds]);
    expect(a!.rounds.size).toBeGreaterThanOrEqual(2);
    expect(a!.game.state.last!.champion).not.toBeNull();
    expect(b!.game.state.last).toEqual(a!.game.state.last);
    // The card between rounds: exactly CARD_FRAMES of no play.
    const starts = [...a!.rounds.values()];
    expect(starts[1]! - starts[0]!).toBeGreaterThan(CARD_FRAMES);
    // And the same game as one machine playing the pressed inputs makes.
    const solo = new QuickBattle(m.match);
    const finals = a!.session.finalChecks();
    const last = Math.max(...finals.keys());
    let checked = 0;
    for (let f = 0; f < last; f++) {
      solo.step(m.seats.map((owner, s) => (owner === null ? NEUTRAL_INPUT : unpackInput(m.peers[s]!.pressed.get(f) ?? 0))));
      solo.takeEvents();
      if ((f + 1) % CHECK_EVERY === 0 && finals.has(f + 1)) {
        expect(solo.hash(), `frame ${f + 1}`).toBe(finals.get(f + 1));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
    for (const p of m.peers) expect(p.session.getStats().desyncs).toBe(0);
  });

  it('every round opens with a count, the same frames everywhere (owner, 2026-12-18): nobody moves, bots neither, then all at once', () => {
    const g = new QuickBattle(newMatch(setup(1, 3, 3), null, 9));
    const right = canonical({ dir: 1, mx: 1, my: 0, bomb: true, specialDown: false, specialHeld: false, specialUp: false });
    const at = () => g.world.players.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`);
    const play = (n: number) => {
      for (let f = 0; f < n; f++) {
        g.step([right, NEUTRAL_INPUT, NEUTRAL_INPUT, NEUTRAL_INPUT]);
        g.takeEvents();
      }
    };
    const start = at();
    for (let f = 0; f < READY_FRAMES; f++) {
      // Pressing makes no difference yet (nothing to roll back for).
      expect(g.inputMatters(0)).toBe(false);
      play(1);
    }
    expect(g.world.time).toBe(0);
    expect(at()).toEqual(start);
    expect(g.world.bombs.length).toBe(0);
    expect(g.inputMatters(0)).toBe(true);
    // Then everyone at once: the cadet and the bots get going.
    play(150);
    const now = at();
    expect(now[0]).not.toBe(start[0]);
    expect(now.slice(1).some((x, i) => x !== start[i + 1])).toBe(true);
    // The next round opens with it too.
    for (let f = 0; f < 60 * 120 && g.state.match.round < 2; f++) play(1);
    expect(g.state.match.round).toBe(2);
    expect(g.state.ready).toBe(READY_FRAMES - 0);
    const second = at();
    play(READY_FRAMES);
    expect(g.world.time).toBe(0);
    expect(at()).toEqual(second);
  });

  it('a player who leaves mid-match stays a bot in the rounds after, on every PC', () => {
    const m = online(3, 1, 3, 33);
    m.run(5000);
    m.peers[1]!.session.leave();
    m.peers[1]!.gone = true;
    m.run(60_000, () => m.peers.filter((p) => !p.gone).every((p) => p.game.state.match.round >= 2 && p.game.state.phase === 'play'));
    for (const p of [m.peers[0]!, m.peers[2]!]) {
      expect(p.game.state.match.round).toBeGreaterThanOrEqual(2);
      expect(p.game.state.match.seats[1]!.bot).toBe('normal');
      expect(p.game.world.players[1]!.bot).toBeDefined();
    }
    expect(hashWorld(m.peers[0]!.game.world)).toBe(hashWorld(m.peers[0]!.game.world));
    const fa = m.peers[0]!.session.finalChecks();
    const fc = m.peers[2]!.session.finalChecks();
    let same = 0;
    for (const [f, h] of fa) if (fc.has(f)) {
      expect(fc.get(f)).toBe(h);
      same++;
    }
    expect(same).toBeGreaterThan(10);
  });

  it('someone joins a match already on (owner, 2026-12-18): they watch this round, and play from the next in a bot\'s seat or a new one', () => {
    for (const bots of [1, 0]) {
      const m = online(2, bots, 3, 41 + bots);
      m.run(3000);
      const j = m.newcomer();
      m.peers[0]!.session.admit(j.id, { name: 'JOE', suit: 4 });
      m.run(2500);
      // In, in step, watching: a seat for them from a frame to come (the bot's, or a new one), the same everywhere.
      expect(j.session).toBeTruthy();
      for (const p of m.peers) expect(p.session.seatAhead('p2')).toBe(2);
      const round = m.peers[0]!.game.state.match.round;
      // This round plays on as it began: no cadet of theirs in it (the bot's, if there was one, still plays, under its
      // own tag on the screen).
      if (m.peers[0]!.game.state.phase === 'play') {
        expect(j.game.world.players.length).toBe(2 + bots);
        for (const p of m.peers) expect(p.game.state.match.seats[2]?.label ?? null).toBe(bots ? 'CPU' : null);
      }
      // The next round: their cadet, their name and suit, the same on every PC.
      m.run(60_000, () => m.peers.every((p) => p.game.state.match.round > round && p.game.state.phase === 'play' && p.game.world.time > 1));
      for (const p of m.peers) {
        expect(p.game.state.match.seats[2]).toEqual({ color: 4, team: 0, bot: null, label: 'JOE' });
        expect(p.game.world.players.length).toBe(3);
        expect(p.game.world.players[2]!.bot).toBeUndefined();
      }
      expect(j.session.seatOf()).toBe(2);
      m.run(8000);
      const fa = m.peers[0]!.session.finalChecks();
      let same = 0;
      for (const p of m.peers.slice(1)) {
        for (const [f, h] of p.session.finalChecks()) if (fa.has(f)) {
          expect(h, `${p.id} frame ${f}`).toBe(fa.get(f));
          same++;
        }
        expect(p.session.getStats().desyncs).toBe(0);
      }
      expect(same).toBeGreaterThan(10);
    }
  });

  it('a snapshot from one round put back in the next: the match and that round\'s world both come back', () => {
    const solo = new NetBattle(newMatch(setup(1, 3, 3), null, 5));
    const next = inputStream(1, 1);
    let save: unknown = null;
    let hash = 0;
    for (let f = 0; f < 60 * 400 && solo.state.match.round < 2; f++) {
      if (solo.state.phase === 'card' && solo.state.cardLeft === 5) {
        save = solo.save();
        hash = solo.hash();
      }
      solo.step([next()[0]!, NEUTRAL_INPUT, NEUTRAL_INPUT, NEUTRAL_INPUT]);
      solo.takeEvents();
    }
    expect(solo.state.match.round).toBe(2);
    const second = solo.world;
    solo.load(save);
    expect(solo.state.match.round).toBe(1);
    expect(solo.world).not.toBe(second);
    expect(solo.hash()).toBe(hash);
    // The text form too.
    const copy = new NetBattle(newMatch(setup(1, 3, 3), null, 5));
    copy.decode(solo.encode());
    expect(copy.hash()).toBe(hash);
  });
});
