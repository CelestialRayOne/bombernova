import { describe, expect, it } from 'vitest';
import { applyBracket, goldBy, LEVEL_GOLD } from './brackets';
import { defaultProgress, frontier, lastOpenLevel, toggleCheat } from './progress';
import { LEVEL_COUNT } from './types';

describe('testing brackets (owner, 2026-12-18: MAX10, MAX20 ...)', () => {
  // Each level's scraps in the table are checked against the levels themselves in balance.test.ts (one pass).
  it('MAX10: no upgrades, the scraps of levels 1-10, those cleared, 11 open, the first boss special', () => {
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
    expect(Object.values(p.basic).every((v) => v === 0)).toBe(true);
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
    expect(p.owned.sort()).toEqual(['kick', 'magnet', 'pierce', 'remote', 'shield'].sort());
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

});
