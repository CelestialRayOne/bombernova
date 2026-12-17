// Survival's numbers (owner, 2026-12-15/16/17; choices marked), shared by the robots' drops (combat.ts), the
// power-ups (powers.ts) and the mode itself (survival.ts).
import { BASIC } from './progress';
import { BASIC_UPGRADES, type BasicUpgrade, CATEGORIES, type RobotKind, SPECIAL_CATEGORY, SPECIAL_IDS, type SpecialId } from './types';

/**
 * Seconds for the robots to grow one campaign level (owner, 2026-12-17: 8, so 800 s is like level 100; it was 5, and
 * they grew too strong too fast for the few power-ups you have by then).
 */
export const SECONDS_PER_LEVEL = 8;
/**
 * The clock the portals keep to (choice, 2026-12-17): how often they send a robot out and how many may be out at once
 * still grow as they did with a level every 5 s, so robots growing stronger more slowly doesn't also slow the start.
 */
export const PACE_SECONDS = 5;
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
/**
 * Share of the bricks a Survival arena keeps (owner, 2026-12-17: about half, so the fight is with the robots; then a
 * quarter more, three quarters, once the bricks hid power-ups too).
 */
export const SURVIVAL_BRICKS = 0.75;
/**
 * Levels an upgrade picked up is worth, always the same (owner, 2026-12-17: the power comes from destroying robots,
 * not from how strong they are by then). Choice: two of damage and HP, which have 80 levels each, one of the others,
 * which have 10; a cadet who destroys a robot every two or three seconds tops out around the 8-minute mark.
 */
export const DROP_LEVELS: Readonly<Record<BasicUpgrade, number>> = { damage: 2, hp: 2, range: 1, speed: 1, bombs: 1 };

/**
 * What the bricks hide of the basic power: this share of the pickups it takes to top every upgrade out (owner,
 * 2026-12-17: breaking all the bricks gives about 10-15% of it). Topping out takes 110 (40 of damage, 40 of HP, 10 of
 * each of the others).
 */
export const WALL_SHARE = 0.125;

/**
 * The basic power-ups hidden in a Survival arena's bricks, by kind. Choice: a set number rather than a chance per
 * brick, so breaking them all gives the same every run: WALL_SHARE of each upgrade's pickups, 50% more for each extra
 * player as with the robots' drops (owner); the leftover fractions go to the kinds nearest their next one, ties at
 * random. Alone: 5 damage, 5 HP, one each of range, speed and bombs and one more of those three (14, 12.7%).
 */
export function wallDeck(players: number, rnd: () => number): BasicUpgrade[] {
  const more = 1 + 0.5 * (Math.max(1, players) - 1);
  const want = BASIC_UPGRADES.map((u) => ({ n: (more * WALL_SHARE * BASIC[u].max) / DROP_LEVELS[u], tie: rnd() }));
  const counts = want.map((x) => Math.floor(x.n + 1e-9));
  let left = Math.round(want.reduce((a, x) => a + x.n, 0)) - counts.reduce((a, b) => a + b, 0);
  const order = want.map((_, k) => k).sort((a, b) => (want[b]!.n % 1) - (want[a]!.n % 1) || want[a]!.tie - want[b]!.tie);
  for (let k = 0; left > 0; k++, left--) counts[order[k % order.length]!]!++;
  return BASIC_UPGRADES.flatMap((u, k) => Array.from({ length: counts[k]! }, () => u));
}

/** The specials hidden in a Survival arena's bricks (owner, 2026-12-17): one of each kind, which one at random. */
export function wallSpecials(rnd: () => number): SpecialId[] {
  return CATEGORIES.map((c) => {
    const of = SPECIAL_IDS.filter((s) => SPECIAL_CATEGORY[s] === c);
    return of[Math.min(of.length - 1, Math.floor(rnd() * of.length))]!;
  });
}

/** The robots' campaign level after `t` seconds. */
export function survivalLevel(t: number): number {
  return 1 + t / SECONDS_PER_LEVEL;
}

/** The portals' pace after `t` seconds (PACE_SECONDS): what spawnInterval and robotCap go by. */
export function survivalPace(t: number): number {
  return 1 + t / PACE_SECONDS;
}

/** A new robot every this many seconds from each portal at pace `lv` (choice: 7 s at first, 2.5 s from pace 90). */
export function spawnInterval(lv: number): number {
  return Math.max(2.5, 7 - lv * 0.05);
}

/** The most robots out at once at pace `lv` (choice: 6, one more every 6; a quarter more for each extra player). */
export function robotCap(lv: number, players: number): number {
  return Math.round((6 + Math.floor(lv / 6)) * (1 + 0.25 * (players - 1)));
}

/**
 * Points for a robot destroyed at level 1 (choice: half its kind's base HP, what it takes to destroy one: a walker
 * 10, a mini 5, a hunter 16).
 */
export const ROBOT_POINTS: Readonly<Record<RobotKind, number>> = {
  walker: 10, laser: 10, hunter: 16, charger: 14, phantom: 12, splitter: 15, mini: 5, void: 30,
};
/** Escalating hazards score this much more (choice: they make lasting harder). */
export const ESCALATING_SCORE = 1.5;

/**
 * The score for a robot destroyed (owner, 2026-12-17: a real score, robots worth more and more the further a run gets,
 * so it shows how far someone got): its points times the level the robots have grown to by then (a walker is worth
 * 10 at the start and 760 at ten minutes), half again with Escalating hazards.
 */
export function robotPoints(kind: RobotKind, level: number, escalating: boolean): number {
  return Math.round(ROBOT_POINTS[kind] * Math.max(1, Math.floor(level)) * (escalating ? ESCALATING_SCORE : 1));
}

