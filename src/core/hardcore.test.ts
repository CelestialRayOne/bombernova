import { describe, expect, it } from 'vitest';
import { applyBracket, goldBy } from './brackets';
import {
  campaignLocked, cosmeticScraps, cosmeticSplit, fallHardcore, freshSlot, HARDCORE_SCRAPS, hardcoreBest, levelGoldScale,
  payCosmetic, scrapMult, slotOf, switchCampaign, walletOf,
} from './hardcore';
import { BASIC, buyBasic, completionGold, deathPenalty, defaultProgress, loadoutOf, settleLevel, toggleCheat } from './progress';
import { dropBrickGold } from './combat';
import { createLevel } from './sim';
import { buySkin, ownsSkin, skinItem } from './skins';
import type { Progress } from './types';

/** A softcore save some way in, the way a player would have it. */
function playedSoft(): Progress {
  const p = defaultProgress();
  p.gold = 5_000;
  p.earned = 9_000;
  p.cleared = [1, 2, 3, 4, 5];
  p.unlocked = 6;
  p.basic.damage = 7;
  p.owned = ['kick'];
  p.equipped.util = 'kick';
  p.found = [2, 4];
  return p;
}

describe('hardcore: two campaigns kept apart (owner, 2026-12-19)', () => {
  it('a new save plays softcore, with no hardcore campaign and nothing for Cosmetics alone', () => {
    const p = defaultProgress();
    expect(p.campaign).toBe('soft');
    expect(p.shelf).toBeNull();
    expect(p.vault).toBe(0);
    expect(scrapMult(p)).toBe(1);
  });

  it('picking hardcore starts it fresh and puts softcore away untouched; picking softcore again brings it back', () => {
    const p = playedSoft();
    const soft = slotOf(p, 'soft');
    expect(switchCampaign(p, 'hard')).toBe(true);
    expect(p.campaign).toBe('hard');
    // A fresh campaign: level 1, no scraps, upgrades, specials or finds.
    expect(slotOf(p, 'hard')).toEqual(freshSlot());
    expect(p.unlocked).toBe(1);
    expect(p.gold).toBe(0);
    // Play some hardcore: it is all hardcore's own.
    p.gold = 1_000;
    expect(buyBasic(p, 'damage')).toBe(true);
    p.cleared = [1];
    expect(p.shelf).toEqual(soft);
    const hard = slotOf(p, 'hard');
    expect(switchCampaign(p, 'soft')).toBe(true);
    expect(slotOf(p, 'soft')).toEqual(soft);
    expect(p.basic.damage).toBe(7);
    expect(p.gold).toBe(5_000);
    // ... and hardcore waits where it was left.
    expect(p.shelf).toEqual(hard);
    switchCampaign(p, 'hard');
    expect(p.basic.damage).toBe(1);
    expect(p.cleared).toEqual([1]);
  });

  it('things that are the player\'s, not a campaign\'s, stay with the save whichever is played', () => {
    const p = playedSoft();
    p.seen = ['intro'];
    p.skins.owned = ['flame:red'];
    p.settings.sfx = 0.3;
    switchCampaign(p, 'hard');
    expect(p.seen).toEqual(['intro']);
    expect(p.skins.owned).toEqual(['flame:red']);
    expect(p.settings.sfx).toBe(0.3);
  });
});

describe('hardcore: one death resets it all, its scraps go to Cosmetics (owner, 2026-12-19)', () => {
  function playedHard(): Progress {
    const p = playedSoft();
    switchCampaign(p, 'hard');
    // Two levels cleared at the hardcore rate, 600 of the 1,000 collected spent on an upgrade.
    p.gold = 400;
    p.earned = 1_000;
    p.cleared = [1, 2];
    p.unlocked = 3;
    p.basic.hp = 3;
    p.owned = ['kick'];
    p.found = [1];
    return p;
  }

  it('a hardcore death wipes the hardcore campaign and deposits every scrap it collected, spent ones and the fatal level\'s included', () => {
    const p = playedHard();
    const soft = { ...p.shelf! };
    const pay = settleLevel(p, 3, false, 120);
    expect(pay.fall).toEqual({ deposit: 1_000 + 120, levels: 2 });
    expect(pay.penalty).toBe(0);
    expect(p.vault).toBe(1_120);
    expect(slotOf(p, 'hard')).toEqual(freshSlot());
    expect(p.campaign).toBe('hard');
    // Records, and the softcore campaign never touched.
    expect(p.hcBest).toBe(2);
    expect(p.hcFalls).toBe(1);
    expect(p.shelf).toEqual(soft);
    // A second run that falls sooner keeps the best.
    p.cleared = [1];
    p.earned = 50;
    settleLevel(p, 2, false, 0);
    expect(p.hcBest).toBe(2);
    expect(p.hcFalls).toBe(2);
    expect(p.vault).toBe(1_170);
  });

  it('the vault is not campaign scraps: a fresh hardcore run has none to spend in the Gear Shop', () => {
    const p = playedHard();
    settleLevel(p, 3, false, 0);
    expect(p.gold).toBe(0);
    expect(buyBasic(p, 'damage')).toBe(false);
    switchCampaign(p, 'soft');
    expect(p.gold).toBe(5_000);
  });

  it('a softcore death still costs the level and 5% of savings, and deposits nothing', () => {
    const p = playedSoft();
    const pay = settleLevel(p, 6, false, 300);
    expect(pay.fall).toBeNull();
    expect(pay.penalty).toBe(deathPenalty(5_000));
    expect(p.gold).toBe(5_000 - deathPenalty(5_000));
    expect(p.vault).toBe(0);
    expect(p.cleared).toEqual([1, 2, 3, 4, 5]);
    expect(fallHardcore(p, 300)).toBeNull();
  });

  it('a hardcore win banks like softcore, counted in what the run collected', () => {
    const p = playedHard();
    const pay = settleLevel(p, 3, true, 200);
    expect(pay.firstClear).toBe(true);
    expect(p.gold).toBe(400 + 200 + pay.bonus);
    expect(p.earned).toBe(1_000 + 200 + pay.bonus);
    expect(p.cleared).toEqual([1, 2, 3]);
    expect(p.unlocked).toBe(4);
    expect(hardcoreBest(p)).toBe(3);
  });
});

describe('hardcore: 25% more scraps from every source (owner, 2026-12-19)', () => {
  it('the clear bonus, first clear and replay alike', () => {
    for (const first of [true, false]) {
      const soft = playedSoft();
      const hard = playedSoft();
      switchCampaign(hard, 'hard');
      if (!first) hard.cleared = soft.cleared = [7];
      const s = settleLevel(soft, 7, true, 0).bonus;
      const h = settleLevel(hard, 7, true, 0).bonus;
      expect(s).toBe(Math.round(completionGold(7, first) * (first ? 1 : 0.5)));
      expect(h).toBe(Math.round(completionGold(7, first) * (first ? 1 : 0.5) * HARDCORE_SCRAPS));
    }
  });

  it('every drop in a hardcore level (the level\'s scrap rate), on a replay too', () => {
    const p = defaultProgress();
    expect(levelGoldScale(p, 4)).toBe(1);
    switchCampaign(p, 'hard');
    expect(levelGoldScale(p, 4)).toBe(1.25);
    p.cleared = [4];
    expect(levelGoldScale(p, 4)).toBe(0.625);
    // What the rate does to a drop: a brick's scraps are 25% bigger.
    const pile = (scale: number) => {
      const w = createLevel(40, loadoutOf(defaultProgress()));
      w.goldScale = scale;
      let sum = 0;
      for (let k = 0; k < 400; k++) {
        dropBrickGold(w, 1, 1);
        sum += w.pickups.pop()!.amount;
      }
      return sum;
    };
    const ratio = pile(1.25) / pile(1);
    expect(ratio).toBeGreaterThan(1.2);
    expect(ratio).toBeLessThan(1.3);
  });
});

describe('hardcore: Cosmetics spends every scrap together (owner, 2026-12-19)', () => {
  function rich(): Progress {
    const p = playedSoft();
    p.gold = 100_000;
    switchCampaign(p, 'hard');
    p.gold = 30_000;
    p.earned = 40_000;
    p.vault = 50_000;
    return p;
  }

  it('the vault, softcore\'s scraps and hardcore\'s, summed, whichever campaign is played', () => {
    const p = rich();
    expect(walletOf(p)).toEqual({ vault: 50_000, soft: 100_000, hard: 30_000 });
    expect(cosmeticScraps(p)).toBe(180_000);
    switchCampaign(p, 'soft');
    expect(cosmeticScraps(p)).toBe(180_000);
  });

  it('a look is paid from the vault first, then softcore, hardcore last, never taking a balance below zero', () => {
    const p = rich();
    expect(cosmeticSplit(p, 20_000)).toEqual({ vault: 20_000, soft: 0, hard: 0 });
    expect(cosmeticSplit(p, 120_000)).toEqual({ vault: 50_000, soft: 70_000, hard: 0 });
    expect(cosmeticSplit(p, 170_000)).toEqual({ vault: 50_000, soft: 100_000, hard: 20_000 });
    expect(cosmeticSplit(p, 180_001)).toBeNull();
    expect(payCosmetic(p, 180_001)).toBe(false);
    expect(cosmeticScraps(p)).toBe(180_000);
    expect(payCosmetic(p, 170_000)).toBe(true);
    expect(p.vault).toBe(0);
    expect(slotOf(p, 'soft').gold).toBe(0);
    expect(p.gold).toBe(10_000);
    // Hardcore scraps spent on a look are in Cosmetics already: a fall won't deposit them again.
    expect(p.earned).toBe(20_000);
    expect(fallHardcore(p)!.deposit).toBe(20_000);
  });

  it('buying a look uses them all: one no single balance could pay for', () => {
    const p = rich();
    const it = skinItem('cadet:2')!;
    expect(it.price).toBeGreaterThan(100_000);
    expect(it.price).toBeLessThanOrEqual(180_000);
    expect(buySkin(p, 'cadet:2')).toBe(true);
    expect(ownsSkin(p, 'cadet:2')).toBe(true);
    expect(cosmeticScraps(p)).toBe(180_000 - it.price);
    for (const v of Object.values(walletOf(p))) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe('hardcore and the testing cheats', () => {
  it('MAXOUT acts on the campaign being played, and the other campaign can\'t be picked until it is typed again', () => {
    const p = playedSoft();
    switchCampaign(p, 'hard');
    const soft = { ...p.shelf! };
    toggleCheat(p);
    expect(p.basic.range).toBe(BASIC.range.max);
    expect(p.campaign).toBe('hard');
    expect(campaignLocked(p)).toBe(true);
    expect(switchCampaign(p, 'soft')).toBe(false);
    expect(p.shelf).toEqual(soft);
    toggleCheat(p);
    expect(p.basic.range).toBe(0);
    expect(switchCampaign(p, 'soft')).toBe(true);
  });

  it('a bracket in hardcore pays at the hardcore rate; a fall under it deposits nothing, and MAX0 puts the run back', () => {
    const p = playedSoft();
    switchCampaign(p, 'hard');
    applyBracket(p, 20);
    expect(p.gold).toBe(Math.round(goldBy(20) * HARDCORE_SCRAPS));
    expect(p.earned).toBe(p.gold);
    expect(p.cleared.length).toBe(20);
    const pay = settleLevel(p, 21, false, 0);
    expect(pay.fall).toEqual({ deposit: 0, levels: 20, testing: true });
    expect(p.vault).toBe(0);
    expect(slotOf(p, 'hard')).toEqual(freshSlot());
    applyBracket(p, 0);
    expect(p.vault).toBe(0);
    expect(p.hcFalls).toBe(0);
    expect(slotOf(p, 'hard')).toEqual(freshSlot());
    // A softcore bracket is as it always was.
    switchCampaign(p, 'soft');
    applyBracket(p, 20);
    expect(p.gold).toBe(goldBy(20));
  });

  it('a death under MAXOUT still ends the hardcore run but deposits nothing and sets no record (owner, 2026-12-19: "No")', () => {
    const p = playedSoft();
    switchCampaign(p, 'hard');
    p.earned = 4_000;
    p.cleared = [1, 2, 3];
    toggleCheat(p);
    const pay = settleLevel(p, 4, false, 300);
    expect(pay.fall).toEqual({ deposit: 0, levels: 3, testing: true });
    expect(p.vault).toBe(0);
    expect(p.hcFalls).toBe(0);
    expect(p.hcBest).toBe(0);
    expect(cosmeticScraps(p)).toBe(walletOf(p).soft + walletOf(p).hard);
    expect(slotOf(p, 'hard')).toEqual(freshSlot());
    // Typed again, the cheat puts the run from before it back; the same death then deposits as ever.
    toggleCheat(p);
    p.earned = 4_000;
    expect(settleLevel(p, 4, false, 300).fall).toEqual({ deposit: 4_300, levels: 3 });
  });
});
