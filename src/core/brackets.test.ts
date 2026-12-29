import { describe, expect, it } from 'vitest';
import { applyBracket, goldBy, LEVEL_GOLD } from './brackets';
import { BASIC, defaultProgress, frontier, HIDDEN_UPGRADE_WEIGHT, lastOpenLevel, toggleCheat } from './progress';
import { BASIC_UPGRADES, LEVEL_COUNT } from './types';

describe('testing brackets (owner, 2026-12-18: MAX10, MAX20 ...)', () => {
  // Each level's scraps in the table are checked against the levels themselves in balance.test.ts (one pass).
  it('MAX10: the ten upgrades of the walls, the scraps of levels 1-10, those cleared, 11 open, the first boss special', () => {
    const p = defaultProgress();
    p.gold = 123456;
    p.basic.damage = 30;
    p.cat.bomb = 3;
    p.owned = ['kick', 'magnet', 'remote'];
    p.cleared = Array.from({ length: 40 }, (_, k) => k + 1);
    p.unlocked = 41;
    p.settings.music = 0.1;
    expect(applyBracket(p, 10)).toBe(true);
    expect(p.gold).toBe(goldBy(10));
    expect(LEVEL_GOLD.length).toBe(LEVEL_COUNT);
    expect(goldBy(10)).toBe(LEVEL_GOLD.slice(0, 10).reduce((a, b) => a + b, 0));
    // Owner, 2026-12-23: "also adds to the cadet all upgrades up until that level (found in walls)": one a level.
    expect(Object.values(p.basic).reduce((a, b) => a + b, 0)).toBe(10);
    expect(p.found).toEqual(p.cleared);
    expect(Object.values(p.cat).every((v) => v === 0)).toBe(true);
    expect(p.owned).toEqual(['kick']);
    expect(p.equipped.util).toBe('kick');
    expect(p.cleared).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(frontier(p.cleared)).toBe(11);
    expect(lastOpenLevel(p)).toBe(11);
    expect(p.settings.music).toBe(0.1);
  });

  it('MAX50 has the five specials of the bosses up to 50; brackets grow; MAX0 puts your own save back', () => {
    const p = defaultProgress();
    p.gold = 777;
    p.basic.hp = 5;
    applyBracket(p, 20);
    applyBracket(p, 50);
    expect(p.owned.sort()).toEqual(['kick', 'magnet', 'pierce', 'echo', 'shield'].sort());
    expect(goldBy(50)).toBeGreaterThan(goldBy(20));
    expect(goldBy(20)).toBeGreaterThan(goldBy(10));
    expect(applyBracket(p, 0)).toBe(true);
    expect(p.gold).toBe(777);
    expect(p.basic.hp).toBe(5);
    expect(p.bracket).toBeUndefined();
    expect(applyBracket(p, 0)).toBe(false);
  });

  it('with the MAXOUT cheat on, the bracket keeps your real save (not the maxed one) to put back', () => {
    const p = defaultProgress();
    p.gold = 42;
    toggleCheat(p);
    applyBracket(p, 30);
    expect(p.cheat).toBeUndefined();
    expect(lastOpenLevel(p)).toBe(31);
    applyBracket(p, 0);
    expect(p.gold).toBe(42);
    expect(p.basic.damage).toBe(0);
  });

  it('the wall upgrades: one a level in the game\'s odds, none past its top, the same each time (owner, 2026-12-23)', () => {
    for (const n of [1, 37, 50, 100, 150]) {
      const p = defaultProgress();
      applyBracket(p, n);
      // The bosses with no special gave an upgrade each too (owner, 2026-12-29).
      const bosses = [130, 140, 150].filter((l) => l <= n).length;
      expect(Object.values(p.basic).reduce((a, b) => a + b, 0), `MAX${n}`).toBe(n + bosses);
      for (const id of BASIC_UPGRADES) expect(p.basic[id], `${id} at MAX${n}`).toBeLessThanOrEqual(BASIC[id].max);
      const q = defaultProgress();
      applyBracket(q, 20);
      applyBracket(q, n);
      expect(q.basic).toEqual(p.basic);
    }
    const p = defaultProgress();
    applyBracket(p, 50);
    const total = Object.values(HIDDEN_UPGRADE_WEIGHT).reduce((a, b) => a + b, 0);
    for (const id of BASIC_UPGRADES) expect(Math.abs(p.basic[id] - (50 * HIDDEN_UPGRADE_WEIGHT[id]) / total), id).toBeLessThan(2);
  });

});
