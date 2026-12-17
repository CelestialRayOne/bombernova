import { describe, expect, it } from 'vitest';
import { bossGold, brickGold, completionGold, defaultProgress, loadoutOf, robotGold, toggleCheat } from './progress';
import { createLevel } from './sim';
import {
  buySkin, LEVEL_150_FARM, ownsSkin, sanitizeSkins, SKINS, skinsOf, suitColors, wearSkin, wornSkin, wornSuit,
} from './skins';
import { LEVEL_COUNT } from './types';

describe('Cosmetics (owner, 2026-12-17)', () => {
  it('LEVEL_150_FARM is what one replay of level 150, the hardest level, pays, picking up every scrap', () => {
    // A replay: bricks and robots at half pay, the boss's shower at half (the final boss has no special to give, so no
    // extra), half the clear bonus (src/game/scenes/PlayScene.ts, src/core/combat.ts, src/core/boss.ts). Bricks
    // average 1.036x their base (jackpots), robots 1.025x.
    const l = LEVEL_COUNT;
    expect(l).toBe(150);
    const w = createLevel(l, loadoutOf(defaultProgress()));
    let bricks = 0;
    for (let i = 0; i < w.hidden.length; i++) if (w.hidden[i] === 1) bricks++;
    const brick = bricks * brickGold(l) * 1.036;
    const robots = w.robots.reduce((a, r) => a + robotGold(l, r.kind) * 1.025, 0);
    const boss = w.info.boss ? bossGold(l, w.info.bossIndex) * (w.info.reward ? 2.5 : 1) : 0;
    const farm = (brick + robots + boss) * 0.5 + completionGold(l, false) * 0.5;
    // Kept within 2% (prices round to two figures anyway): if the economy moves, the prices move with it.
    expect(Math.abs(farm - LEVEL_150_FARM) / LEVEL_150_FARM).toBeLessThan(0.02);
  });

  it('prices: the cheapest of each kind is 10 replays of level 150, rising exponentially to 1,000 replays (owner)', () => {
    for (const cat of ['cadet', 'flame', 'bomb'] as const) {
      const items = skinsOf(cat);
      // The free look first (blue suit, the usual flames, the black bomb), then the ones for sale.
      expect(items[0]!.price).toBe(0);
      const sale = items.slice(1).map((s) => s.price);
      expect(sale[0]! / (LEVEL_150_FARM * 10)).toBeCloseTo(1, 1);
      expect(sale[sale.length - 1]! / (LEVEL_150_FARM * 1000)).toBeCloseTo(1, 1);
      // Every one dearer than the last, by about the same factor each time.
      const ratios = sale.slice(1).map((p, k) => p / sale[k]!);
      for (const r of ratios) expect(r / ratios[0]!).toBeGreaterThan(0.85);
      for (const r of ratios) expect(r / ratios[0]!).toBeLessThan(1.15);
    }
    // The owner's orders: suits yellow, red, orange, green, purple, pink, white (white the dearest); flames red, blue,
    // purple, black; bombs blue, red, orange, white.
    expect(skinsOf('cadet').map((s) => s.name)).toEqual(['BLUE', 'YELLOW', 'RED', 'ORANGE', 'GREEN', 'PURPLE', 'PINK', 'WHITE']);
    expect(skinsOf('flame').map((s) => s.value)).toEqual(['fire', 'red', 'blue', 'purple', 'black']);
    expect(skinsOf('bomb').map((s) => s.value)).toEqual(['black', 'blue', 'red', 'orange', 'white']);
    // In figures (two significant ones).
    expect(skinsOf('cadet').map((s) => s.price)).toEqual([0, 77_000, 170_000, 360_000, 770_000, 1_700_000, 3_600_000, 7_700_000]);
    expect(skinsOf('flame').map((s) => s.price)).toEqual([0, 77_000, 360_000, 1_700_000, 7_700_000]);
    expect(skinsOf('bomb').map((s) => s.price)).toEqual([0, 77_000, 360_000, 1_700_000, 7_700_000]);
  });

  it('buying takes the scraps and puts the look on; you can only wear what you own; not enough scraps, no sale', () => {
    const p = defaultProgress();
    // Everyone has the free looks.
    expect(ownsSkin(p, 'cadet:0') && ownsSkin(p, 'flame:fire') && ownsSkin(p, 'bomb:black')).toBe(true);
    expect(wearSkin(p, 'flame:red')).toBe(false);
    const red = SKINS.find((s) => s.id === 'flame:red')!;
    p.gold = red.price - 1;
    expect(buySkin(p, 'flame:red')).toBe(false);
    expect(p.gold).toBe(red.price - 1);
    p.gold = red.price + 5;
    expect(buySkin(p, 'flame:red')).toBe(true);
    expect(p.gold).toBe(5);
    expect(wornSkin(p, 'flame').id).toBe('flame:red');
    // Bought once only; back to the usual and on again at will.
    expect(buySkin(p, 'flame:red')).toBe(false);
    expect(wearSkin(p, 'flame:fire')).toBe(true);
    expect(p.skins.flame).toBe('fire');
    expect(wearSkin(p, 'flame:red')).toBe(true);
    // The Golden Flame switches: off by default, the colour you wear comes first (owner).
    expect(p.skins.goldOverFlame || p.skins.goldOverBomb).toBe(false);
  });

  it('looks saved come back; anything not bought, unknown or broken is dropped, and nothing breaks', () => {
    const p = defaultProgress();
    p.gold = 1e9;
    buySkin(p, 'cadet:7');
    buySkin(p, 'bomb:white');
    p.skins.goldOverBomb = true;
    expect(sanitizeSkins(JSON.parse(JSON.stringify(p.skins)))).toEqual(p.skins);
    expect(sanitizeSkins({ owned: ['cadet:3', 'hat:1', 5, 'cadet:0'], cadet: 4, flame: 'black', bomb: 'blue', goldOverFlame: 'yes' }))
      .toEqual({ owned: ['cadet:3'], cadet: 0, flame: 'fire', bomb: 'black', goldOverFlame: false, goldOverBomb: false });
    expect(sanitizeSkins({ owned: ['cadet:3'], cadet: 3 }).cadet).toBe(3);
    // A save from before Cosmetics.
    expect(sanitizeSkins(undefined)).toEqual(defaultProgress().skins);
    // A save from the first build with looks, whose switches were on by default: they come back off (owner).
    const first = sanitizeSkins({ owned: ['flame:red'], cadet: 0, flame: 'red', bomb: 'black', goldFlame: true, goldBomb: true });
    expect(first).toMatchObject({ flame: 'red', goldOverFlame: false, goldOverBomb: false });
  });

  it('the testing cheat lends no looks (owner: they are to be traded on Steam); what it lets you buy goes with it', () => {
    const p = defaultProgress();
    p.gold = 100_000;
    expect(buySkin(p, 'cadet:1')).toBe(true);
    toggleCheat(p);
    // Only what was bought: nothing else to wear.
    expect(p.skins.owned).toEqual(['cadet:1']);
    expect(SKINS.filter((s) => s.price > 0 && ownsSkin(p, s.id)).map((s) => s.id)).toEqual(['cadet:1']);
    expect(wearSkin(p, 'flame:black')).toBe(false);
    // Bought while it's on: undone when it goes off, the scraps paid back (the save from before comes back whole).
    p.gold = 500_000;
    expect(buySkin(p, 'flame:red')).toBe(true);
    expect(p.gold).toBe(423_000);
    toggleCheat(p);
    expect(p.skins).toMatchObject({ owned: ['cadet:1'], cadet: 1, flame: 'fire' });
    expect(p.gold).toBe(100_000 - 77_000);
  });

  it('suits (owner): yours first; whoever would have had it takes the first free colour; two wearing one both keep it', () => {
    // Alone in the suits' order: blue, yellow, red, orange.
    expect(suitColors([0, 1, 2, 3], [null, null, null, null])).toEqual([0, 1, 2, 3]);
    // You (seat 1) wear red: seat 3, red by default, takes blue, the first free.
    expect(suitColors([0, 1, 2, 3], [2, null, null, null])).toEqual([2, 1, 0, 3]);
    // Two wearing the same colour both keep it; the others make room.
    expect(suitColors([0, 1, 2, 3], [6, 6, null, null])).toEqual([6, 6, 2, 3]);
    expect(suitColors([0, 1, 6, 3], [6, 6, null, null])).toEqual([6, 6, 0, 3]);
    // Eight cadets, one wearing pink: still eight different suits.
    const eight = suitColors([0, 1, 2, 3, 4, 5, 6, 7], [7, null, null, null, null, null, null, null]);
    expect(new Set(eight).size).toBe(8);
    expect(eight[0]).toBe(7);
    // Blue (everyone's) is no claim: the usual colours.
    expect(wornSuit(defaultProgress())).toBe(null);
  });
});
