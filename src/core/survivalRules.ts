// Survival's numbers (owner, 2026-12-15/16/17; choices marked), shared by the robots' drops (combat.ts), the
// power-ups (powers.ts) and the mode itself (survival.ts).
import type { BasicUpgrade } from './types';

/** Seconds for the robots to grow one campaign level (owner: about 5, so 500 s is like level 100). */
export const SECONDS_PER_LEVEL = 5;
/** Portals open at the start, the most there can be, and how often another one opens (choice). */
export const PORTALS_START = 2;
export const PORTALS_MAX = 6;
export const PORTAL_EVERY = 75;
/**
 * Share of destroyed robots that drop a power-up, alone (choice, 2026-12-17: half, after the owner got none from ten;
 * it was 30%). Each extra player brings 50% more (owner): with three or more, every robot drops one, now and then two.
 */
export const DROP_CHANCE = 0.5;
/** Never more robots than this in a row without a drop (choice: bad luck can't leave you empty-handed). */
export const DRY_MAX = 2;
/** Of the drops, how many are specials (choice: rare). */
export const SPECIAL_DROP = 0.04;
/** Share of the bricks a Survival arena keeps (owner, 2026-12-17: about half, so the fight is with the robots). */
export const SURVIVAL_BRICKS = 0.5;
/**
 * Levels an upgrade picked up is worth, always the same (owner, 2026-12-17: the power comes from destroying robots,
 * not from how strong they are by then). Choice: two of damage and HP, which have 80 levels each, one of the others,
 * which have 10; a cadet who destroys a robot every two or three seconds tops out around the 8-minute mark.
 */
export const DROP_LEVELS: Readonly<Record<BasicUpgrade, number>> = { damage: 2, hp: 2, range: 1, speed: 1, bombs: 1 };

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

