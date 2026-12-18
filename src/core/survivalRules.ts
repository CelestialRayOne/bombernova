// Survival's numbers (owner, 2026-12-15/16/17; choices marked), shared by the robots' drops (combat.ts), the
// power-ups (powers.ts) and the mode itself (survival.ts).
import { BASIC } from './progress';
import { BASIC_UPGRADES, type BasicUpgrade, CATEGORIES, type RobotKind, SPECIAL_CATEGORY, SPECIAL_IDS, type SpecialId } from './types';

/** How hard a run is (owner, 2026-12-17): how fast the robots grow, and how many power-ups the bricks hide. */
export type SurvivalDifficulty = 'easy' | 'normal' | 'hard';
export const SURVIVAL_DIFFICULTIES: readonly SurvivalDifficulty[] = ['easy', 'normal', 'hard'];

/**
 * Seconds for the robots to grow one campaign level, by difficulty (owner, 2026-12-17): Easy 10, Normal 8 (it was 5,
 * and they grew too strong too fast for the few power-ups you have by then; 800 s is like level 100), Hard 6.
 */
export const LEVEL_SECONDS: Readonly<Record<SurvivalDifficulty, number>> = { easy: 10, normal: 8, hard: 6 };
/** Normal's (the default). */
export const SECONDS_PER_LEVEL = LEVEL_SECONDS.normal;
/**
 * The basic power-ups the bricks hide, against the first Normal's (owner, 2026-12-17: Easy 50% more, Hard 50% fewer;
 * 2026-12-18: every difficulty as many as Easy, "clearing walls on hard is extremely pointless", then 25% more on all).
 */
export const WALL_POWER: Readonly<Record<SurvivalDifficulty, number>> = { easy: 1.875, normal: 1.875, hard: 1.875 };
/** The score, against Normal's (choice, 2026-12-17: half on Easy, half again on Hard). */
export const DIFFICULTY_SCORE: Readonly<Record<SurvivalDifficulty, number>> = { easy: 0.5, normal: 1, hard: 1.5 };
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
 * Of the drops, how many are specials: 12% (owner, 2026-12-18: each special levels by itself now, so more of them, to
 * top out about when they did; it was 4%, and a run could go a long while without a given one). Modelled: maxing every
 * special takes about three times the specials that maxing every kind did (115 against 38).
 */
export const SPECIAL_DROP = 0.12;
/**
 * Share of destroyed robots that drop a power-up, alone (choice, 2026-12-17: half, after the owner got none from ten;
 * it was 30%), a touch more now that more of the drops are specials (2026-12-18), so each robot still brings an upgrade
 * 48% of the time: with three or more players the upgrades come exactly as before; with fewer, the rule that no three
 * robots in a row go without one fills in less (simulated: 3.5% fewer alone, 0.9% fewer for two). Each extra player
 * brings 50% more (owner): with three or more, every robot drops one, now and then two.
 */
export const DROP_CHANCE = (0.5 * (1 - 0.04)) / (1 - SPECIAL_DROP);
/** Never more robots than this in a row without a drop (choice: bad luck can't leave you empty-handed). */
export const DRY_MAX = 2;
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
export function wallDeck(players: number, rnd: () => number, difficulty: SurvivalDifficulty = 'normal'): BasicUpgrade[] {
  const more = (1 + 0.5 * (Math.max(1, players) - 1)) * WALL_POWER[difficulty];
  const want = BASIC_UPGRADES.map((u) => ({ n: (more * WALL_SHARE * BASIC[u].max) / DROP_LEVELS[u], tie: rnd() }));
  const counts = want.map((x) => Math.floor(x.n + 1e-9));
  let left = Math.round(want.reduce((a, x) => a + x.n, 0)) - counts.reduce((a, b) => a + b, 0);
  const order = want.map((_, k) => k).sort((a, b) => (want[b]!.n % 1) - (want[a]!.n % 1) || want[a]!.tie - want[b]!.tie);
  for (let k = 0; left > 0; k++, left--) counts[order[k % order.length]!]!++;
  return BASIC_UPGRADES.flatMap((u, k) => Array.from({ length: counts[k]! }, () => u));
}

/**
 * Remote Control turns up from this many seconds into a run, not before (owner, 2026-12-18: by far the strongest
 * special, it made Survival too easy when it came early): no robot drops it sooner, and a brick hiding it that breaks
 * sooner gives another bomb special instead (choice).
 */
export const REMOTE_FROM = 120;
/** A special held back at this time of the run (REMOTE_FROM). */
export function heldBack(s: SpecialId, time: number): boolean {
  return s === 'remote' && time < REMOTE_FROM;
}
/**
 * What a brick hiding `s` gives at this time: `s`, or when it is held back or nobody can grow it any more (`maxed`,
 * owner, 2026-12-18) another special of its category, else any other; null when none is left that anyone can grow.
 */
export function wallSpecialNow(s: SpecialId, time: number, rnd: () => number, maxed: (s: SpecialId) => boolean = () => false): SpecialId | null {
  const ok = (o: SpecialId) => !heldBack(o, time) && !maxed(o);
  if (ok(s)) return s;
  const kin = SURVIVAL_SPECIALS.filter((o) => SPECIAL_CATEGORY[o] === SPECIAL_CATEGORY[s] && ok(o));
  const of = kin.length ? kin : SURVIVAL_SPECIALS.filter(ok);
  return of.length ? of[Math.min(of.length - 1, Math.floor(rnd() * of.length))]! : null;
}

/** Specials that never turn up in Survival (owner, 2026-12-17: no Wall Passer there at all). */
export const SURVIVAL_NO_SPECIALS: readonly SpecialId[] = ['wallpass'];
/** The specials Survival hands out. */
export const SURVIVAL_SPECIALS: readonly SpecialId[] = SPECIAL_IDS.filter((s) => !SURVIVAL_NO_SPECIALS.includes(s));

/** The specials hidden in a Survival arena's bricks (owner, 2026-12-17): one of each kind, which one at random. */
export function wallSpecials(rnd: () => number): SpecialId[] {
  return CATEGORIES.map((c) => {
    const of = SURVIVAL_SPECIALS.filter((s) => SPECIAL_CATEGORY[s] === c);
    return of[Math.min(of.length - 1, Math.floor(rnd() * of.length))]!;
  });
}

/** The robots' campaign level after `t` seconds. */
export function survivalLevel(t: number, difficulty: SurvivalDifficulty = 'normal'): number {
  return 1 + t / LEVEL_SECONDS[difficulty];
}

/** The campaign's top level: past it the robots have no campaign version left to grow into. */
export const CAMPAIGN_TOP = 150;
/**
 * Overdrive (owner, 2026-12-17: once the robots have peaked they must get ever faster, tougher and harder hitting,
 * and lasting past an hour close to impossible, however good you are): from this many levels past the campaign's
 * top ("slightly after"), or from the moment every cadet has topped out all its upgrades if that comes first (choice:
 * the owner found the time after that far too easy), each level more makes them this much tougher and harder hitting,
 * on top of the campaign's own growth, and faster without end.
 */
export const OVERDRIVE_AFTER = 10;
export const OVERDRIVE_HP = 1.005;
export const OVERDRIVE_DAMAGE = 1.004;
export const OVERDRIVE_SPEED = 0.003;

/**
 * The robots' stats at level `lv` (Survival): the campaign's curves, never capped (speed was held at 1.9 times: owner,
 * 2026-12-17, no cap), and past the start of overdrive (`from`, a level) its extra growth.
 */
export function survivalScales(lv: number, from: number): { hpScale: number; dmgScale: number; speedScale: number } {
  const o = Math.max(0, lv - from);
  return {
    hpScale: (1 + (lv - 1) * 0.07) * OVERDRIVE_HP ** o,
    dmgScale: (1 + (lv - 1) * 0.03) * OVERDRIVE_DAMAGE ** o,
    speedScale: 1 + (lv - 1) * 0.005 + o * OVERDRIVE_SPEED,
  };
}

/**
 * The robot kinds that come out at level `lv`: the campaign's mix (level 150's past it) and, once the robots are past
 * the campaign's top, void bots too (owner, 2026-12-17), from a few to as many as any other kind 50 levels on.
 */
export function survivalMix(lv: number, campaignMix: Partial<Record<RobotKind, number>>): Partial<Record<RobotKind, number>> {
  if (lv <= CAMPAIGN_TOP) return campaignMix;
  const ws = Object.values(campaignMix) as number[];
  const avg = ws.reduce((a, b) => a + b, 0) / Math.max(1, ws.length);
  return { ...campaignMix, void: avg * Math.min(1, 0.2 + (lv - CAMPAIGN_TOP) / 50) };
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
export function robotPoints(kind: RobotKind, level: number, escalating: boolean, difficulty: SurvivalDifficulty = 'normal'): number {
  return Math.round(ROBOT_POINTS[kind] * Math.max(1, Math.floor(level)) * (escalating ? ESCALATING_SCORE : 1) * DIFFICULTY_SCORE[difficulty]);
}

