// Survival's numbers (owner, 2026-12-15/16; choices marked), shared by the robots' drops (combat.ts) and the
// mode itself (survival.ts).

/** Seconds for the robots to grow one campaign level (owner: about 5, so 500 s is like level 100). */
export const SECONDS_PER_LEVEL = 5;
/** Portals open at the start, the most there can be, and how often another one opens (choice). */
export const PORTALS_START = 2;
export const PORTALS_MAX = 6;
export const PORTAL_EVERY = 75;
/** Share of destroyed robots that drop a power-up, alone (choice; each extra player brings 50% more: owner). */
export const DROP_CHANCE = 0.3;
/** Of the drops, how many are specials (choice: rare). */
export const SPECIAL_DROP = 0.04;

/** The robots' campaign level after `t` seconds. */
export function survivalLevel(t: number): number {
  return 1 + t / SECONDS_PER_LEVEL;
}

/** A new robot every this many seconds from each portal at level `lv` (choice: 7 s at first, 2.5 s from level 90). */
export function spawnInterval(lv: number): number {
  return Math.max(2.5, 7 - lv * 0.05);
}

/** The most robots out at once (choice: 6, one more every 6 levels; a quarter more for each extra player). */
export function robotCap(lv: number, players: number): number {
  return Math.round((6 + Math.floor(lv / 6)) * (1 + 0.25 * (players - 1)));
}

/** Levels a dropped upgrade is worth (choice: 1 at first, 4 by level 90), so the cadets keep up with the robots. */
export function dropLevels(lv: number): number {
  return 1 + Math.floor(lv / 30);
}

/** The level a special picked up now works at (choice: it grows with the robots, level 5 of 5 from level 100). */
export function specialLevel(lv: number): number {
  return Math.min(5, Math.floor(lv / 20));
}
