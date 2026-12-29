import { describe, expect, it } from 'vitest';
import { BOSS_DEATH, BOSS_SCRAPS, damageBoss, updateBoss } from './boss';
import { applyBracket } from './brackets';
import { putSlot, takeSlot } from './hardcore';
import { BASIC, bossPrize, defaultProgress, grantSpecial, loadoutOf, markPrized, pickBossUpgrade } from './progress';
import { createLevel, step } from './sim';
import { BASIC_UPGRADES, type Progress } from './types';
import { NO_INPUT, type World } from './world';

const max = (p: Progress, ...ids: (typeof BASIC_UPGRADES)[number][]) => ids.forEach((id) => { p.basic[id] = BASIC[id].max; });
const kinds = (p: Progress) => [...new Set(Array.from({ length: 60 }, (_, k) => pickBossUpgrade(p, k / 60)))].sort();

/** A boss level with its boss dead and its loot out. */
function beaten(level: number, prize?: 'upgrade' | 'scraps', owned = false): World {
  const w = createLevel(level, loadoutOf(defaultProgress()));
  if (prize) w.bossPrize = prize;
  w.rewardOwned = owned;
  w.boss!.invulnerable = false;
  w.boss!.visible = true;
  damageBoss(w, 1e9);
  updateBoss(w, BOSS_DEATH);
  return w;
}
const scraps = (w: World) => w.pickups.filter((q) => q.kind === 'gold' || q.kind === 'goldBig').reduce((a, q) => a + q.amount, 0);

describe('a boss with no special to give (owner, 2026-12-29)', () => {
  it('picks a dear upgrade first, then the fuse, then life or damage, then none', () => {
    const p = defaultProgress();
    expect(kinds(p)).toEqual(['bombs', 'range', 'speed']);
    max(p, 'speed');
    expect(kinds(p)).toEqual(['bombs', 'range']);
    max(p, 'range', 'bombs');
    expect(kinds(p)).toEqual(['fuse']);
    max(p, 'fuse');
    expect(kinds(p)).toEqual(['damage', 'hp']);
    max(p, 'hp', 'damage');
    expect(kinds(p)).toEqual([null]);
    expect(bossPrize(p, 130, null)).toBe('scraps');
  });

  it('gives the special if it has one for you, an upgrade otherwise, once a boss', () => {
    const p = defaultProgress();
    expect(bossPrize(p, 80, 'remote')).toBe(null);
    grantSpecial(p, 'remote');
    // Remote Control won before it moved to this boss: an upgrade instead.
    expect(bossPrize(p, 80, 'remote')).toBe('upgrade');
    expect(bossPrize(p, 130, null)).toBe('upgrade');
    markPrized(p, 130);
    expect(bossPrize(p, 130, null)).toBe(null);
    expect(bossPrize(p, 140, null)).toBe('upgrade');
    // An old save: a cleared boss with a special gave it.
    p.cleared = [80, 150];
    expect(bossPrize(p, 80, 'remote')).toBe(null);
    expect(bossPrize(p, 150, null)).toBe('upgrade');
    // Each campaign its own.
    const q = defaultProgress();
    putSlot(q, takeSlot(p));
    expect(q.prized).toEqual([130]);
    applyBracket(q, 140);
    expect(q.prized).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140]);
  });

  it('drops it by the wreck; walking into it, or into the portal, takes it, and it is not the hidden upgrade', () => {
    const w = beaten(130, 'upgrade');
    const pk = w.pickups.find((q) => q.kind === 'upgrade')!;
    expect(pk.boss).toBe(true);
    expect(w.events.some((e) => e.e === 'bossUpgrade')).toBe(true);
    w.events.length = 0;
    w.robots = [];
    pk.age = 9;
    Object.assign(w.player, { x: pk.x, y: pk.y, safeT: 1e9 });
    step(w, NO_INPUT);
    expect(w.events.filter((e) => e.e === 'upgrade')).toMatchObject([{ boss: true }]);
    expect(w.pickups.some((q) => q.boss)).toBe(false);
    expect(w.status).toBe('play');
    // The void bots' reward ends the level: the boss's comes with it, once.
    const v = beaten(130, 'upgrade');
    v.events.length = 0;
    v.robots = [];
    v.player.safeT = 1e9;
    v.pickups.push({ id: 9001, kind: 'upgrade', wins: true, x: v.player.x, y: v.player.y, amount: 1, age: 9, slideDir: null } as World['pickups'][number]);
    step(v, NO_INPUT);
    expect(v.events.filter((e) => e.e === 'upgrade' && e.boss).length).toBe(1);
  });

  it('nothing left to upgrade: slightly more scraps; the special owned still pays 2.5 times', () => {
    const usual = scraps(beaten(130));
    expect(scraps(beaten(130, 'scraps')) / usual).toBeCloseTo(BOSS_SCRAPS, 1);
    expect(scraps(beaten(130, 'upgrade')) / usual).toBeCloseTo(1, 1);
    expect(beaten(130, 'scraps').pickups.some((q) => q.kind === 'upgrade')).toBe(false);
    expect(scraps(beaten(80, undefined, true)) / scraps(beaten(80))).toBeCloseTo(2.5, 1);
  });
});
