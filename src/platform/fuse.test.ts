import { describe, expect, it } from 'vitest';
import { applyBracket } from '../core/brackets';
import { addBomb, FUSE } from '../core/bombs';
import { switchCampaign } from '../core/hardcore';
import {
  BASIC, basicCost, buyBasic, defaultProgress, fuseOf, HIDDEN_UPGRADE_WEIGHT, loadoutOf, pickHiddenUpgrade, pickRareUpgrade, shortestFuse, toggleCheat,
} from '../core/progress';
import { createLevel, refreshLoadouts } from '../core/sim';
import { sanitizeProgress } from './save';

const rich = () => Object.assign(defaultProgress(), { gold: 1e6 });
const laid = (p: ReturnType<typeof rich>) => addBomb(createLevel(3, loadoutOf(p)), 1, 1, 'normal').fuse;

describe('the fuse upgrade (owner, 2026-12-29)', () => {
  it('2 s with none, 0.1 s less a level, 1 s at the tenth', () => {
    expect(FUSE).toBe(2);
    const p = rich();
    expect(laid(p)).toBe(2);
    for (let l = 1; l <= 10; l++) {
      expect(buyBasic(p, 'fuse')).toBe(true);
      expect(laid(p)).toBeCloseTo(2 - l * 0.1, 9);
    }
    expect(buyBasic(p, 'fuse')).toBe(false);
    expect(shortestFuse(BASIC.fuse.max)).toBe(10);
  });

  it('costs half the speed upgrade at every level', () => {
    for (let l = 0; l < 10; l++) expect(basicCost('fuse', l)! / basicCost('speed', l)!).toBeCloseTo(0.5, 1);
  });

  it('any fuse from your shortest to the usual one can be chosen; buying another goes to the new shortest', () => {
    const p = rich();
    for (let k = 0; k < 5; k++) buyBasic(p, 'fuse');
    p.fuse = 18;
    expect(laid(p)).toBe(1.8);
    p.fuse = 11;
    expect(fuseOf(p)).toBe(15);
    p.fuse = 18;
    buyBasic(p, 'fuse');
    expect(laid(p)).toBe(1.4);
  });

  it('one found in a level leaves your bombs as they were, in the level and after it', () => {
    const p = rich();
    buyBasic(p, 'fuse');
    const w = createLevel(3, loadoutOf(p));
    p.basic.fuse++;
    refreshLoadouts(w, loadoutOf(p));
    expect(addBomb(w, 1, 1, 'normal').fuse).toBe(1.9);
    expect(laid(p)).toBe(1.9);
    const b = defaultProgress();
    applyBracket(b, 60);
    expect(b.basic.fuse).toBeGreaterThan(0);
    expect(fuseOf(b)).toBe(20);
  });

  it('is found twice as often as flame range, speed or bomb capacity, which are found alike', () => {
    expect(HIDDEN_UPGRADE_WEIGHT.fuse).toBe(2 * HIDDEN_UPGRADE_WEIGHT.speed);
    const tally = (pick: typeof pickHiddenUpgrade) => {
      const n = { fuse: 0, range: 0, speed: 0, bombs: 0 } as Record<string, number>;
      for (let k = 0; k < 10000; k++) n[pick(defaultProgress(), (k + 0.5) / 10000)!] = (n[pick(defaultProgress(), (k + 0.5) / 10000)!] ?? 0) + 1;
      return n;
    };
    for (const pick of [pickHiddenUpgrade, pickRareUpgrade]) {
      const n = tally(pick);
      expect(n.fuse! / n.speed!).toBeCloseTo(2, 1);
      expect(n.fuse! / n.bombs!).toBeCloseTo(2, 1);
      expect(n.fuse! / n.range!).toBeCloseTo(2, 1);
    }
  });

  it("leaves remote bombs' own fuse alone", () => {
    const p = rich();
    for (let k = 0; k < 10; k++) buyBasic(p, 'fuse');
    p.owned = ['remote'];
    p.equipped.bomb = 'remote';
    expect(laid(p)).toBe(4);
  });

  it('is saved, each campaign its own; an old save starts at 2 s; MAXOUT gives the shortest and takes it back', () => {
    const p = rich();
    for (let k = 0; k < 4; k++) buyBasic(p, 'fuse');
    p.fuse = 17;
    const back = sanitizeProgress(JSON.parse(JSON.stringify(p)));
    expect([back.basic.fuse, fuseOf(back)]).toEqual([4, 17]);
    switchCampaign(back, 'hard');
    expect([back.basic.fuse, fuseOf(back)]).toEqual([0, 20]);
    const again = sanitizeProgress(JSON.parse(JSON.stringify(back)));
    switchCampaign(again, 'soft');
    expect([again.basic.fuse, fuseOf(again)]).toEqual([4, 17]);
    toggleCheat(again);
    expect(fuseOf(again)).toBe(10);
    toggleCheat(again);
    expect(fuseOf(again)).toBe(17);
    const old = JSON.parse(JSON.stringify(defaultProgress())) as Record<string, unknown>;
    delete old.fuse;
    delete (old.basic as Record<string, unknown>).fuse;
    expect(fuseOf(sanitizeProgress(old))).toBe(20);
    expect(fuseOf(sanitizeProgress({ ...old, fuse: 3 }))).toBe(20);
  });
});
