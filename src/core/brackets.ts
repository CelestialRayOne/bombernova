// Testing brackets (owner, 2026-12-18): type MAX10, MAX20 ... on the main menu to be a cadet who has just cleared every
// level up to that one: no upgrades, the scraps such a cadet would have earned, the levels up to it cleared and the
// next one open, and every special its bosses gave. MAX0 puts your own save back.
import { levelInfo } from './levels';
import { defaultProgress, grantSpecial } from './progress';
import { CATEGORIES, LEVEL_COUNT, type Progress } from './types';

/**
 * The scraps one full clear of each level pays (index 0 is level 1): every robot it starts with, every brick that
 * hides scraps, its boss and the first-clear bonus, as the balance test counts them. Worked out from the levels
 * themselves (generating all 150 takes seconds, too long for a key press); brackets.test.ts checks it still matches.
 */
export const LEVEL_GOLD: readonly number[] = [
  108, 121, 133, 150, 159, 195, 190, 227, 228, 659,
  267, 259, 297, 303, 330, 428, 454, 459, 465, 1070,
  533, 572, 586, 624, 659, 641, 706, 715, 746, 1488,
  862, 981, 933, 1022, 1005, 1102, 1040, 1058, 1194, 2038,
  1190, 1228, 1268, 1267, 1395, 1542, 1421, 1572, 1558, 2478,
  1666, 1783, 1836, 1638, 1847, 1822, 1881, 1854, 1919, 3246,
  2154, 2282, 2132, 2288, 2461, 2585, 2405, 2385, 2629, 3691,
  2740, 2828, 2490, 2606, 3041, 3059, 3170, 3145, 3276, 4240,
  3456, 3399, 3315, 3331, 3529, 3769, 3662, 3618, 3832, 5134,
  4381, 3823, 4078, 4153, 4382, 4468, 4768, 4522, 4723, 5808,
  4439, 4577, 4777, 4120, 5023, 5385, 5240, 5190, 5015, 6516,
  5314, 5729, 5055, 5529, 5592, 5813, 5383, 6073, 5769, 7240,
  6145, 6411, 6161, 6279, 6084, 6473, 6161, 6832, 6792, 13419,
  6748, 6109, 6787, 6800, 7219, 6451, 7401, 7004, 7304, 13807,
  7102, 7528, 7791, 7445, 7576, 7393, 7955, 7593, 7861, 15681,
];

/** The scraps a cadet who has cleared every level up to `level` (all of each) has earned. */
export function goldBy(level: number): number {
  let sum = 0;
  for (let l = 1; l <= Math.min(level, LEVEL_COUNT); l++) sum += LEVEL_GOLD[l - 1] ?? 0;
  return sum;
}

/**
 * Makes the save a cadet's who has just cleared every level up to `level`: scraps as goldBy, no upgrades, levels 1 to
 * `level` cleared and the next one open, every special from the bosses up to it (each equipped if its slot is free).
 * Settings, looks, mode setups and the deaths count stay. The save as it was before the first bracket is kept, and
 * level 0 puts it back. Returns false if there was nothing to put back.
 */
export function applyBracket(p: Progress, level: number): boolean {
  if (level <= 0) {
    if (!p.bracket) return false;
    Object.assign(p, p.bracket, { settings: p.settings, modes: p.modes });
    delete p.bracket;
    return true;
  }
  const n = Math.min(level, LEVEL_COUNT);
  if (!p.bracket) {
    const own = JSON.parse(JSON.stringify(p)) as Progress;
    delete own.bracket;
    // The testing cheat's own copy is the real save, if it was on.
    p.bracket = own.cheat ?? own;
    delete p.bracket.cheat;
  }
  delete p.cheat;
  const fresh = defaultProgress();
  p.gold = goldBy(n);
  p.basic = fresh.basic;
  p.cat = fresh.cat;
  p.owned = [];
  for (const c of CATEGORIES) p.equipped[c] = null;
  p.cleared = Array.from({ length: n }, (_, k) => k + 1);
  p.unlocked = Math.min(LEVEL_COUNT, n + 1);
  // Each level's hidden upgrade is still there to find (an upgrade, and the bracket has none).
  p.found = [];
  for (let l = 10; l <= n; l += 10) {
    const s = levelInfo(l).reward;
    if (s) grantSpecial(p, s);
  }
  return true;
}
