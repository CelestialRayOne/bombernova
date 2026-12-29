import { describe, expect, it } from 'vitest';
import { expectedScore, parseResult, type Rated, rateBattle, rateSurvival, RATING_FLOOR, resultKey, searchSpan, tierOf } from './rating';

const p = (id: string, rating = 1000, games = 50): Rated => ({ id, rating, games });

describe('Nova Rating (owner, 2026-12-29)', () => {
  it('tiers: Spark, Ember, Blaze, Inferno, Supernova; everyone starts as Ember', () => {
    expect([0, 899, 900, 1000, 1100, 1300, 1499, 1500, 3000].map((r) => tierOf(r).name)).toEqual(['SPARK', 'SPARK', 'EMBER', 'EMBER', 'BLAZE', 'INFERNO', 'INFERNO', 'SUPERNOVA', 'SUPERNOVA']);
  });

  it('Battle: up for finishing ahead, more so against stronger players; a tie between equals changes nothing', () => {
    const even = rateBattle([p('a'), p('b'), p('c'), p('d')], [['a'], ['b', 'c'], ['d']], []);
    expect([...even.values()]).toEqual([1014, 1000, 1000, 986]);
    const upset = rateBattle([p('low', 900), p('high', 1300)], [['low'], ['high']], []);
    const usual = rateBattle([p('low', 900), p('high', 1300)], [['high'], ['low']], []);
    expect(upset.get('low')! - 900).toBeGreaterThan(20);
    expect(usual.get('high')! - 1300).toBeLessThan(5);
  });

  it('Battle: whoever left is last, behind everyone who stayed, and a first ten games count for more', () => {
    const r = rateBattle([p('a'), p('b'), p('gone'), p('gone2')], [['a'], ['b']], ['gone', 'gone2']);
    expect(r.get('b')!).toBeGreaterThan(1000);
    expect(r.get('gone')).toBe(r.get('gone2'));
    expect(r.get('gone')).toBe(986);
    expect(rateBattle([p('a', 1000, 0), p('b')], [['a'], ['b']], []).get('a')).toBe(1024);
    expect(rateBattle([p('a', RATING_FLOOR), p('b', RATING_FLOOR)], [['a'], ['b']], []).get('b')).toBe(RATING_FLOOR);
  });

  it("Survival: the team's score against the one its rating is expected to make", () => {
    const team = [p('a'), p('b')];
    const par = expectedScore(1000, 2);
    expect(par).toBe(20_000);
    expect([...rateSurvival(team, par, []).values()]).toEqual([1000, 1000]);
    expect([...rateSurvival(team, par * 50, []).values()]).toEqual([1028, 1028]);
    expect([...rateSurvival(team, 0, []).values()]).toEqual([972, 972]);
    // Leaving loses it all, however well the others do.
    expect([...rateSurvival(team, par * 50, ['b']).values()]).toEqual([1028, 972]);
    // A better team must do better for the same.
    expect(rateSurvival([p('a', 1300), p('b', 1300)], par, []).get('a')!).toBeLessThan(1300);
  });

  it('a result is the same text whoever sends it, and nonsense is refused', () => {
    expect(resultKey({ mode: 'battle', places: [['b', 'a'], ['c']], left: ['e', 'd'] })).toBe(resultKey({ mode: 'battle', places: [['a', 'b'], ['c']], left: ['d', 'e'] }));
    const who = ['a', 'b', 'c'];
    expect(parseResult({ mode: 'battle', places: [['a'], ['b']], left: ['c'] }, 'battle', who)).not.toBeNull();
    for (const bad of [
      null, {}, { mode: 'survival', score: 1, left: [] }, { mode: 'battle', places: [['a'], ['b']], left: [] }, { mode: 'battle', places: [['a'], ['a'], ['b'], ['c']], left: [] },
      { mode: 'battle', places: [['a'], ['b'], ['x']], left: [] }, { mode: 'battle', places: [['a'], [], ['b'], ['c']], left: [] },
    ]) expect(parseResult(bad, 'battle', who)).toBeNull();
    for (const score of [-1, NaN, Infinity, '5', 1e15]) expect(parseResult({ mode: 'survival', score, left: [] }, 'survival', who)).toBeNull();
  });

  it('a search loosens the longer it takes, until anyone will do (owner)', () => {
    const spans = [0, 15, 30, 50, 80].map(searchSpan);
    expect(spans).toEqual([50, 100, 200, 400, Infinity]);
  });
});
