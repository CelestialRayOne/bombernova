// Testing brackets (owner, 2026-12-18): type MAX10, MAX20 ... on the main menu to be a cadet who has just cleared every
// level up to that one: the upgrades hidden in those levels' walls (owner, 2026-12-23), the scraps such a cadet would
// have earned, the levels up to it cleared and the next one open, and every special its bosses gave. MAX0 puts your own save back.
import { scrapMult } from './hardcore';
import { levelInfo } from './levels';
import { defaultProgress, grantSpecial, pickHiddenUpgrade } from './progress';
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
  862, 981, 933, 1022, 1005, 1102, 1040, 1058, 1233, 2038,
  1190, 1228, 1268, 1271, 1400, 1542, 1412, 1572, 1558, 2502,
  1666, 1783, 1836, 1638, 1822, 1822, 1919, 1846, 1910, 3222,
  2194, 2282, 2132, 2268, 2461, 2585, 2325, 2405, 2629, 3583,
  2795, 2828, 2490, 2552, 3047, 3059, 3164, 3173, 3276, 4240,
  3456, 3399, 3309, 3275, 3525, 3769, 3598, 3618, 3830, 5120,
  4290, 3872, 4065, 4290, 4415, 4426, 4790, 4522, 4797, 5808,
  4353, 4723, 4955, 4120, 5030, 5348, 5152, 5154, 4999, 6313,
  5274, 5712, 5055, 5529, 5488, 5752, 5439, 6057, 5769, 7240,
  6118, 6294, 6224, 6279, 6003, 6473, 6161, 6832, 6715, 13437,
  6748, 6109, 6796, 6800, 7248, 6451, 7191, 7004, 7444, 13767,
  7102, 7658, 7738, 7445, 7576, 7393, 7924, 7756, 7850, 15435,
];

/** The scraps a cadet who has cleared every level up to `level` (all of each) has earned. */
export function goldBy(level: number): number {
  let sum = 0;
  for (let l = 1; l <= Math.min(level, LEVEL_COUNT); l++) sum += LEVEL_GOLD[l - 1] ?? 0;
  return sum;
}

/**
 * Makes the save a cadet's who has just cleared every level up to `level`: scraps as goldBy, the upgrades found in their walls, levels 1 to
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
  // In the hardcore campaign at its rate (choice: the brackets act on the campaign being played), all of it counted as
  // collected, so a fall deposits it (MAX0 then puts the vault back as it was too).
  p.gold = Math.round(goldBy(n) * scrapMult(p));
  p.earned = p.gold;
  p.basic = fresh.basic;
  p.cat = fresh.cat;
  p.owned = [];
  for (const c of CATEGORIES) p.equipped[c] = null;
  p.cleared = Array.from({ length: n }, (_, k) => k + 1);
  p.unlocked = Math.min(LEVEL_COUNT, n + 1);
  // Each level's hidden upgrade found too (owner, 2026-12-23), one a level. Choice: the kinds come in the game's own odds
  // spread evenly (golden-ratio steps, not dice), so the same bracket is always the same cadet to test with.
  p.found = [...p.cleared];
  for (const l of p.found) {
    const id = pickHiddenUpgrade(p, (l * 0.618033988749895) % 1);
    if (id) p.basic[id]++;
  }
  for (let l = 10; l <= n; l += 10) {
    const s = levelInfo(l).reward;
    if (s) grantSpecial(p, s);
  }
  return true;
}
