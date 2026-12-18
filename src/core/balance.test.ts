// Economy and difficulty curve: a player who clears every level once and greedily buys the cheapest upgrade
// (basic, or a category of an owned special) should keep meeting robots that take 1-2 hits (walkers) and 2-3 hits
// (sturdier kinds), survive a fair number of melee hits, and still have things to buy until late in the campaign.
import { describe, expect, it } from 'vitest';
import { LEVEL_GOLD } from './brackets';
import { levelInfo } from './levels';
import {
  BASIC, basicCost, bossGold, brickGold, CATEGORY_COST, completionGold, defaultProgress, loadoutOf, pickHiddenUpgrade, robotGold,
} from './progress';
import { createLevel } from './sim';
import { BASIC_UPGRADES, LEVEL_COUNT } from './types';

describe('balance', () => {
  it('greedy player: hits-to-kill, survivability and shop pacing stay in range', () => {
    const p = defaultProgress();
    const cat = [0, 0, 0, 0];
    let owned = 0;
    let gold = 0;
    let basicMaxedAt = 0;
    const snap: Record<number, { walker: number; hunter: number; melee: number }> = {};
    for (let l = 1; l <= LEVEL_COUNT; l++) {
      const w = createLevel(l, loadoutOf(p));
      let hidden = 0;
      for (let i = 0; i < w.hidden.length; i++) if (w.hidden[i] === 1) hidden++;
      const before = gold;
      gold += hidden * brickGold(l) + completionGold(l, true);
      for (const r of w.robots) gold += robotGold(l, r.kind);
      if (w.info.boss) gold += bossGold(l, w.info.bossIndex);
      // The testing brackets' table (brackets.ts, owner: MAX10 ...) is exactly what this level pays.
      expect(LEVEL_GOLD[l - 1], `bracket table, level ${l}`).toBe(gold - before);
      if (w.info.reward) owned = Math.min(4, owned + 1);
      // The level's hidden upgrade (one per level).
      const hid = pickHiddenUpgrade(p, ((l * 7919) % 1000) / 1000);
      if (hid) p.basic[hid]++;
      for (;;) {
        let best: string | null = null;
        let bc = Infinity;
        for (const id of BASIC_UPGRADES) {
          const c = basicCost(id, p.basic[id]);
          if (c !== null && c < bc) { bc = c; best = id; }
        }
        for (let k = 0; k < owned; k++) {
          const c = CATEGORY_COST[cat[k]!];
          if (c !== undefined && c < bc) { bc = c; best = `cat${k}`; }
        }
        if (!best || bc > gold) break;
        gold -= bc;
        if (best.startsWith('cat')) cat[Number(best[3])]!++;
        else p.basic[best as keyof typeof p.basic]++;
      }
      if (!basicMaxedAt && BASIC_UPGRADES.every((id) => p.basic[id] === BASIC[id].max)) basicMaxedAt = l;
      const ld = loadoutOf(p);
      const info = levelInfo(l);
      snap[l] = {
        walker: Math.ceil(Math.round(20 * info.hpScale) / ld.damage),
        hunter: Math.ceil(Math.round(32 * info.hpScale) / ld.damage),
        melee: Math.ceil(ld.maxHp / Math.round(10 * info.dmgScale)),
      };
    }
    for (const l of [10, 20, 35, 50, 75, 100, 125, 150]) {
      const s = snap[l]!;
      expect(s.walker, `walker hits at ${l}`).toBeLessThanOrEqual(2);
      expect(s.hunter, `hunter hits at ${l}`).toBeGreaterThanOrEqual(2);
      expect(s.hunter, `hunter hits at ${l}`).toBeLessThanOrEqual(3);
      // Owner: HP upgrades are +4 a level (was +10), so late-game hits hurt more: 8 hits is the floor now.
      expect(s.melee, `melee hits to die at ${l}`).toBeGreaterThanOrEqual(8);
      expect(s.melee, `melee hits to die at ${l}`).toBeLessThanOrEqual(30);
    }
    expect(basicMaxedAt, 'basic upgrades should last most of the campaign').toBeGreaterThan(100); // with one free upgrade per level they max around 105
  }, 60_000); // generates all 150 levels

  it('the top special category level costs more than any basic upgrade level (owner: specials pricier)', () => {
    let top = 0;
    for (const id of BASIC_UPGRADES) for (let k = 0; k < BASIC[id].max; k++) top = Math.max(top, basicCost(id, k)!);
    expect(Math.max(...CATEGORY_COST)).toBeGreaterThan(top);
  });
});
