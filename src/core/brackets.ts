// Testing brackets (owner, 2026-12-18): type MAX10, MAX20 ... on the main menu to be a cadet who has just cleared every
// level up to that one: the upgrades hidden in those levels' walls (owner, 2026-12-23), the scraps such a cadet would
// have earned, the levels up to it cleared and the next one open, and every special its bosses gave. MAX0 puts your own save back.
import { scrapMult } from './hardcore';
import { levelInfo } from './levels';
import { defaultProgress, grantSpecial, markPrized, pickBossUpgrade, pickHiddenUpgrade } from './progress';
import { CATEGORIES, LEVEL_COUNT, type Progress } from './types';

/**
 * The scraps one full clear of each level pays (index 0 is level 1): every robot it starts with, every brick that
 * hides scraps, its boss and the first-clear bonus, as the balance test counts them. Worked out from the levels
 * themselves (generating all 150 takes seconds, too long for a key press); brackets.test.ts checks it still matches.
 */
export const LEVEL_GOLD: readonly number[] = [
  110, 125, 143, 154, 172, 201, 207, 233, 246, 701,
  284, 269, 317, 389, 418, 460, 478, 486, 492, 1140,
  570, 600, 617, 666, 694, 686, 758, 831, 895, 1694,
  918, 1037, 973, 1092, 1067, 1160, 1104, 1122, 1301, 2174,
  1274, 1403, 1443, 1458, 1587, 1636, 1486, 1650, 1662, 2652,
  1773, 1888, 1941, 1741, 2043, 2048, 2151, 2089, 2132, 3432,
  2313, 2359, 2278, 2398, 2587, 2747, 2442, 2567, 2937, 3915,
  3068, 3153, 2768, 2818, 3190, 3236, 3346, 3358, 3460, 4533,
  3648, 3591, 3665, 3604, 3883, 4187, 3993, 4015, 4203, 5452,
  4524, 4086, 4313, 4543, 4671, 4869, 5267, 4955, 5270, 6358,
  4759, 5172, 5432, 4509, 5346, 5624, 5429, 5577, 5280, 7038,
  5773, 6227, 5525, 6061, 6004, 6304, 5887, 6626, 6099, 7733,
  6463, 6632, 6573, 6832, 6562, 7036, 6690, 7472, 7298, 14577,
  7334, 6670, 7415, 7160, 7665, 6866, 7588, 7605, 8087, 14891,
  7701, 8353, 8402, 8069, 8225, 8003, 8641, 8400, 8281, 16532,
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
  p.fuse = fresh.fuse;
  p.cat = fresh.cat;
  p.owned = [];
  for (const c of CATEGORIES) p.equipped[c] = null;
  p.cleared = Array.from({ length: n }, (_, k) => k + 1);
  p.unlocked = Math.min(LEVEL_COUNT, n + 1);
  // Each level's hidden upgrade found too (owner, 2026-12-23), one a level. Choice: the kinds come in the game's own odds
  // spread evenly (golden-ratio steps, not dice), so the same bracket is always the same cadet to test with.
  p.found = [...p.cleared];
  p.prized = [];
  for (const l of p.found) {
    const id = pickHiddenUpgrade(p, (l * 0.618033988749895) % 1);
    if (id) p.basic[id]++;
  }
  for (let l = 10; l <= n; l += 10) {
    const s = levelInfo(l).reward;
    if (s) grantSpecial(p, s);
    else {
      const id = pickBossUpgrade(p, (l * 0.618033988749895) % 1);
      if (id) p.basic[id]++;
    }
    markPrized(p, l);
  }
  return true;
}
