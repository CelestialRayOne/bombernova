import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { RankedResult } from '../src/net/rating.ts';
import { devVerify, steamVerify, TOKEN_LASTS, Tokens } from './auth.ts';
import { PER_MINUTE, ratingServer } from './http.ts';
import { GONE_AFTER, MATCH_MAX, Referee } from './referee.ts';
import { Store } from './store.ts';

const battle = (places: string[][], left: string[] = []): RankedResult => ({ mode: 'battle', places, left });

function setup() {
  const clock = { t: 1_000_000 };
  const store = new Store(':memory:');
  const ref = new Referee(store, () => clock.t);
  const on = (id: string, players: string[], mode: 'battle' | 'survival' = 'battle') => players.forEach((p) => ref.start(p, id, mode, players));
  /** Time passes, these players' PCs heard from all along. */
  const wait = (ms: number, id: string, ...heard: string[]) => {
    for (let left = ms; left > 0; left -= 15_000) {
      clock.t += Math.min(left, 15_000);
      for (const p of heard) ref.beat(p, id);
    }
    ref.sweep();
  };
  const of = (p: string, mode: 'battle' | 'survival' = 'battle') => ref.standings(p)[mode].rating;
  return { clock, store, ref, on, wait, of };
}

describe('the rating server: which results count (owner, 2026-12-29)', () => {
  it('a result everyone agrees on is rated, once every one of them has said it', () => {
    const { ref, on, of } = setup();
    on('m1xx', ['a', 'b', 'c']);
    expect(ref.result('a', 'm1xx', battle([['a'], ['b'], ['c']]))).toEqual({ state: 'waiting' });
    ref.result('b', 'm1xx', battle([['a'], ['b'], ['c']]));
    expect(ref.outcome('a', 'm1xx')).toEqual({ state: 'done', before: 1000, after: 1024 });
    expect([of('a'), of('b'), of('c')]).toEqual([1024, 1000, 976]);
    // Late, or again: nothing more happens.
    ref.result('c', 'm1xx', battle([['c'], ['a'], ['b']]));
    expect([of('a'), of('b'), of('c')]).toEqual([1024, 1000, 976]);
  });

  it('two against each other say different things: nobody is rated', () => {
    const { ref, on, of } = setup();
    on('m1xx', ['a', 'b']);
    ref.result('a', 'm1xx', battle([['a'], ['b']]));
    expect(ref.result('b', 'm1xx', battle([['b'], ['a']]))).toEqual({ state: 'void' });
    expect([of('a'), of('b')]).toEqual([1000, 1000]);
  });

  it('one liar among three is outvoted', () => {
    const { ref, on, of } = setup();
    on('m1xx', ['a', 'b', 'c']);
    ref.result('c', 'm1xx', battle([['c'], ['a'], ['b']]));
    ref.result('a', 'm1xx', battle([['a'], ['b'], ['c']]));
    ref.result('b', 'm1xx', battle([['a'], ['b'], ['c']]));
    expect(of('a')).toBeGreaterThan(1000);
    expect(of('c')).toBeLessThan(1000);
  });

  it("one's word alone counts only once the server itself has stopped hearing the other", () => {
    const { ref, on, wait, of } = setup();
    on('m1xx', ['a', 'b']);
    // b is still in it: a can't say they left.
    ref.result('a', 'm1xx', battle([['a']], ['b']));
    wait(GONE_AFTER, 'm1xx', 'b');
    expect(ref.outcome('a', 'm1xx').state).toBe('waiting');
    expect(of('a')).toBe(1000);
    // b's PC goes quiet for the 60 s.
    wait(GONE_AFTER + 1000, 'm1xx');
    expect(ref.outcome('a', 'm1xx').state).toBe('done');
    expect(of('a')).toBeGreaterThan(1000);
    expect(of('b')).toBeLessThan(1000);
  });

  it('keeping quiet about a loss gets nobody out of it: going, starting another match, or waiting for ever is leaving', () => {
    for (const how of ['go', 'next', 'wait'] as const) {
      const { ref, on, wait, of } = setup();
      on('m1xx', ['a', 'b']);
      ref.result('a', 'm1xx', battle([['a'], ['b']]));
      wait(120_000, 'm1xx', 'b');
      expect(of('b')).toBe(1000);
      if (how === 'go') wait(GONE_AFTER + 1000, 'm1xx');
      else if (how === 'next') ref.start('b', 'm2xx', 'battle', ['b', 'c']);
      else wait(MATCH_MAX, 'm1xx', 'b');
      expect(of('a'), how).toBeGreaterThan(1000);
      expect(of('b'), how).toBeLessThan(1000);
    }
  });

  it("someone still heard can't be put out of the match by the others", () => {
    const { ref, on, wait, of } = setup();
    on('m1xx', ['a', 'b', 'c']);
    ref.result('a', 'm1xx', battle([['a'], ['b']], ['c']));
    ref.result('b', 'm1xx', battle([['a'], ['b']], ['c']));
    wait(60_000, 'm1xx', 'c');
    ref.result('c', 'm1xx', battle([['c'], ['a'], ['b']]));
    expect(ref.outcome('c', 'm1xx').state).toBe('void');
    expect(of('c')).toBe(1000);
  });

  it('leaving: last place and the whole loss, in Survival too, whatever the others make of it', () => {
    const { ref, on, of } = setup();
    on('m1xx', ['a', 'b', 'c'], 'survival');
    ref.leave('c', 'm1xx');
    ref.result('c', 'm1xx', { mode: 'survival', score: 9e9, left: [] });
    for (const p of ['a', 'b']) ref.result(p, 'm1xx', { mode: 'survival', score: 1_000_000, left: ['c'] });
    expect([of('a', 'survival'), of('b', 'survival'), of('c', 'survival')]).toEqual([1048, 1048, 952]);
    expect(of('a')).toBe(1000);
  });

  it('a match only some say they are in never was one; nobody can put someone else in a match', () => {
    const { ref, wait, clock, of } = setup();
    ref.start('a', 'm1xx', 'battle', ['a', 'b']);
    expect(() => ref.start('x', 'm1xx', 'battle', ['a', 'b'])).toThrow();
    expect(() => ref.start('b', 'm1xx', 'battle', ['b', 'c'])).toThrow();
    expect(() => ref.beat('x', 'm1xx')).toThrow();
    ref.result('a', 'm1xx', battle([['a']], ['b']));
    clock.t += 61_000;
    wait(1000, 'm1xx');
    expect(ref.outcome('a', 'm1xx').state).toBe('void');
    expect(of('b')).toBe(1000);
  });

  it('the server being down is nobody leaving', () => {
    const { ref, on, clock, store, of } = setup();
    on('m1xx', ['a', 'b']);
    clock.t += 30 * 60_000;
    const again = new Referee(store, () => clock.t);
    again.sweep();
    expect(again.outcome('a', 'm1xx').state).toBe('waiting');
    for (const p of ['a', 'b']) again.result(p, 'm1xx', battle([['a'], ['b']]));
    expect(of('a')).toBeGreaterThan(1000);
    void ref;
  });
});

describe('the rating server: its calls', () => {
  const open: (() => void)[] = [];
  afterEach(() => open.splice(0).forEach((f) => f()));
  async function serve() {
    const store = new Store(':memory:');
    const s = ratingServer({ referee: new Referee(store), tokens: new Tokens('x'.repeat(32)), verify: devVerify });
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
    open.push(() => {
      s.closeAllConnections();
      s.close();
    });
    const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    const call = async (path: string, body?: unknown, token?: string) => {
      const r = await fetch(url + path, { method: body === undefined ? 'GET' : 'POST', ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }), headers: token ? { authorization: `Bearer ${token}` } : {} });
      return { status: r.status, body: (await r.json()) as Record<string, unknown> };
    };
    const login = async (p: string) => (await call('/v1/login', { ticket: `dev:${p}` })).body.token as string;
    return { call, login };
  }

  it('a match from login to the new rating', async () => {
    const { call, login } = await serve();
    const [a, b] = [await login('a'), await login('b')];
    for (const t of [a, b]) expect((await call('/v1/match/start', { match: 'm1xx', mode: 'battle', players: ['a', 'b'] }, t)).status).toBe(200);
    expect((await call('/v1/match/beat', { match: 'm1xx' }, a)).status).toBe(200);
    const result = battle([['b'], ['a']]);
    expect((await call('/v1/match/result', { match: 'm1xx', result }, a)).body).toEqual({ state: 'waiting' });
    expect((await call('/v1/match/result', { match: 'm1xx', result }, b)).body).toEqual({ state: 'done', before: 1000, after: 1024 });
    expect((await call('/v1/match/outcome', { match: 'm1xx' }, a)).body).toEqual({ state: 'done', before: 1000, after: 976 });
    expect((await call('/v1/me', undefined, a)).body).toEqual({ standings: { battle: { rating: 976, games: 1 }, survival: { rating: 1000, games: 0 } } });
  });

  it('nobody gets in without a ticket Steam vouches for; nonsense is refused, not a crash', async () => {
    const { call, login } = await serve();
    expect((await call('/v1/login', { ticket: 'made up' })).status).toBe(401);
    expect((await call('/v1/me')).status).toBe(401);
    const t = await login('a');
    expect((await call('/v1/me', undefined, `${t}x`)).status).toBe(401);
    expect((await call('/v1/match/start', { match: 'm1xx', mode: 'battle', players: ['a'] }, t)).status).toBe(400);
    expect((await call('/v1/match/start', { match: '../..', mode: 'battle', players: ['a', 'b'] }, t)).status).toBe(400);
    expect((await call('/v1/match/result', '{not json', t)).status).toBe(400);
    expect((await call('/v1/match/result', 'x'.repeat(40_000), t)).status).toBe(413);
    expect((await call('/v1/nothing', {}, t)).status).toBe(404);
    let last = 0;
    for (let k = 0; k <= PER_MINUTE.call; k++) last = (await call('/v1/me', undefined, t)).status;
    expect(last).toBe(429);
  });

  it("Steam's answer is what decides who someone is; tokens run out", async () => {
    let asked = '';
    const say = (params: object) => steamVerify('KEY', '123', (async (u: string) => {
      asked = u;
      return new Response(JSON.stringify({ response: { params } }));
    }) as unknown as typeof fetch);
    const ticket = 'ab'.repeat(40);
    expect(await say({ result: 'OK', steamid: '76561198000000001' })(ticket)).toBe('76561198000000001');
    expect(asked).toContain('identity=bombernova-rating');
    expect(await say({ result: 'OK', steamid: '76561198000000001', vacbanned: true })(ticket)).toBeNull();
    expect(await say({ result: 'Failure' })(ticket)).toBeNull();
    expect(await say({ result: 'OK', steamid: '1' })('not hex')).toBeNull();
    let t = 0;
    const tokens = new Tokens('s'.repeat(32), () => t);
    const k = tokens.make('p');
    expect(tokens.read(k)).toBe('p');
    expect(new Tokens('z'.repeat(32), () => t).read(k)).toBeNull();
    t = TOKEN_LASTS + 1;
    expect(tokens.read(k)).toBeNull();
  });
});
