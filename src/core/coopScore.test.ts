import { describe, expect, it } from 'vitest';
import { applyBracket } from './brackets';
import { coopClear, coopDeath, coopDeaths, coopScore, coopTotal, sanitizeCoop } from './coopScore';
import { fallHardcore, switchCampaign } from './hardcore';
import { defaultProgress, toggleCheat } from './progress';

const run = (time: number, players = 2) => ({ time, players, date: '2026-12-29' });

describe('co-op campaign high scores (owner, 2026-12-29)', () => {
  it('fewer deaths always score higher, whatever the time; level in deaths, the faster one does', () => {
    for (const level of [1, 10, 75, 150]) {
      for (let d = 0; d < 20; d++) expect(coopScore(level, d, 36_000)).toBeGreaterThanOrEqual(coopScore(level, d + 1, 0));
      for (let d = 0; d < 5; d++) expect(coopScore(level, d, 900)).toBeGreaterThan(coopScore(level, d + 1, 5));
      expect(coopScore(level, 0, 60)).toBeGreaterThan(coopScore(level, 0, 61));
      expect(coopScore(level, 3, 60)).toBeGreaterThan(coopScore(level, 3, 62));
    }
    expect(coopScore(1, 0, 0)).toBe(10_000);
    expect(coopScore(1, 500, 9999)).toBeGreaterThan(0);
  });

  it('deaths add up over tries at a level, are saved, and the clear uses them up', () => {
    const p = defaultProgress();
    coopDeath(p, 3);
    expect(coopDeath(p, 3)).toBe(2);
    p.coop = sanitizeCoop(JSON.parse(JSON.stringify(p.coop)));
    expect(coopDeaths(p, 3)).toBe(2);
    expect(coopDeaths(p, 4)).toBe(0);
    expect(coopClear(p, 3, run(80))).toMatchObject({ deaths: 2, before: 0, newBest: true, score: coopScore(3, 2, 80) });
    expect(coopDeaths(p, 3)).toBe(0);
    // A replay without a death beats it; a worse one after that changes nothing.
    expect(coopClear(p, 3, run(200))).toMatchObject({ deaths: 0, newBest: true });
    coopDeath(p, 3);
    expect(coopClear(p, 3, run(20))).toMatchObject({ deaths: 1, newBest: false, before: coopScore(3, 0, 200) });
    expect(p.coop.soft.best[3]).toEqual({ deaths: 0, time: 200, players: 2, date: '2026-12-29' });
  });

  it('every level\'s best adds up to the campaign\'s score', () => {
    const p = defaultProgress();
    coopClear(p, 1, run(50));
    coopDeath(p, 2);
    coopClear(p, 2, run(70, 4));
    expect(coopTotal(p.coop.soft)).toEqual({ score: coopScore(1, 0, 50) + coopScore(2, 1, 70), levels: 2, deathless: 1 });
    expect(coopTotal(p.coop.hard)).toEqual({ score: 0, levels: 0, deathless: 0 });
  });

  it('hardcore apart: its bests outlive a fallen run, the deaths of its tries do not', () => {
    const p = defaultProgress();
    coopClear(p, 1, run(50));
    switchCampaign(p, 'hard');
    coopClear(p, 1, run(90));
    coopDeath(p, 2);
    fallHardcore(p);
    expect(p.coop.hard.best[1]?.time).toBe(90);
    expect(coopDeaths(p, 2)).toBe(0);
    expect(p.coop.soft.best[1]?.time).toBe(50);
  });

  it('the testing cheat and brackets set no records', () => {
    const p = defaultProgress();
    toggleCheat(p);
    coopDeath(p, 1);
    expect(coopClear(p, 1, run(5))).toBeNull();
    toggleCheat(p);
    applyBracket(p, 10);
    expect(coopClear(p, 1, run(5))).toBeNull();
    applyBracket(p, 0);
    expect(p.coop).toEqual(defaultProgress().coop);
  });

  it('a save from before them, or a broken one, loads', () => {
    expect(sanitizeCoop(undefined)).toEqual(defaultProgress().coop);
    const good = { deaths: 1, time: 60, players: 3, date: '2026-12-29' };
    const bad = sanitizeCoop({
      soft: { best: { 1: good, 2: { ...good, players: 1 }, 3: { ...good, time: 'x' }, 151: good, 4: { ...good, date: 'today' } }, deaths: { 5: 2, 6: -1, 7: 1.5 } },
      hard: 7,
    });
    expect(bad).toEqual({ soft: { best: { 1: good }, deaths: { 5: 2 } }, hard: { best: {}, deaths: {} } });
  });
});
