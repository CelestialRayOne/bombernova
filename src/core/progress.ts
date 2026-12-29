// Upgrades, specials, economy and the derived loadout.
import { emptyCoopScores } from './coopScore';
import { type Fall, fallHardcore, bank, isHardcore, scrapMult } from './hardcore';
import { defaultModes } from './modes';
import { defaultSkins } from './skins';
import {
  AREA_SCALE, type BasicUpgrade, BASIC_UPGRADES, type Category, CATEGORIES, LEVEL_COUNT, LONGEST_FUSE, type Loadout, type Progress,
  SPECIAL_CATEGORY, SPECIAL_IDS, type SpecialId,
} from './types';

export const SAVE_VERSION = 1 as const;

export interface BasicDef {
  id: BasicUpgrade;
  max: number;
  base: number; // cost of the first level
  growth: number; // cost multiplier per level
}

export const BASIC: Readonly<Record<BasicUpgrade, BasicDef>> = {
  // Finer steps (choice, with the hidden level upgrades): twice the levels at half the gain, same top power.
  damage: { id: 'damage', max: 80, base: 60, growth: 1.085 },
  hp: { id: 'hp', max: 80, base: 55, growth: 1.085 },
  // Owner: range, speed and bomb capacity have 10 levels each. Prices stay under the top special price.
  range: { id: 'range', max: 10, base: 500, growth: 1.47 },
  speed: { id: 'speed', max: 10, base: 400, growth: 1.45 },
  bombs: { id: 'bombs', max: 10, base: 300, growth: 1.5 },
  // Owner, 2026-12-29: a shorter fuse, at half the price of the speed upgrade.
  fuse: { id: 'fuse', max: 10, base: 200, growth: 1.45 },
};

export const CATEGORY_MAX = 5;
export const CATEGORY_COST: readonly number[] = [1500, 4000, 10000, 22000, 45000];

/** Base player numbers (spec). */
export const PLAYER_BASE = { hp: 100, damage: 20, range: 3, speed: 3, bombs: 1, fuse: LONGEST_FUSE / 10 } as const;
/** Fuse: 10 levels of -0.1 s, 2 -> 1 (owner, 2026-12-29: 2 s, it was 2.2, "it feels like it explodes too slowly, even at level 1"). Speed: 10 levels of +0.3 tiles/s, 3 -> 6 (owner: cap 6); robots speed up with the level to compensate. */
export const PER_LEVEL = { hp: 4, damage: 2, range: 1, speed: 0.3, bombs: 1, fuse: -0.1 } as const;

export function basicCost(id: BasicUpgrade, current: number): number | null {
  const d = BASIC[id];
  if (current >= d.max) return null;
  return roundCost(d.base * d.growth ** current);
}

export function categoryCost(current: number): number | null {
  return current >= CATEGORY_MAX ? null : (CATEGORY_COST[current] ?? null);
}

function roundCost(v: number): number {
  if (v < 100) return Math.round(v / 5) * 5;
  if (v < 1000) return Math.round(v / 10) * 10;
  if (v < 10000) return Math.round(v / 50) * 50;
  return Math.round(v / 500) * 500;
}

export function defaultKeys(): Record<string, string[]> {
  return {
    up: ['ArrowUp', 'KeyW'],
    down: ['ArrowDown', 'KeyS'],
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD'],
    bomb: ['Space', 'KeyJ'],
    special: ['KeyQ', 'KeyK'],
    pause: ['Escape', 'KeyP'],
    // The whole PC's chat (owner, 2026-12-29); there is none in player 2's set.
    chat: ['Enter'],
  };
}

/**
 * Player 2's keys on a shared keyboard (owner: at most two players on one keyboard, a set each). Choice: the arrows,
 * / (by the right Shift) or Numpad 0 to bomb (it was Enter until chat took that key: owner, 2026-12-29), Right Shift / Numpad 1 for the special, Backspace / Numpad . to pause; player 1 then keeps
 * WASD, Space, Q and Esc (a key in player 2's set is player 2's).
 */
export function defaultKeys2(): Record<string, string[]> {
  return {
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    bomb: ['Slash', 'Numpad0'],
    special: ['ShiftRight', 'Numpad1'],
    pause: ['Backspace', 'NumpadDecimal'],
  };
}

export function defaultProgress(): Progress {
  return {
    version: SAVE_VERSION,
    unlocked: 1,
    gold: 0,
    basic: { damage: 0, hp: 0, range: 0, speed: 0, bombs: 0, fuse: 0 },
    fuse: LONGEST_FUSE,
    cat: { bomb: 0, move: 0, flame: 0, util: 0 },
    owned: [],
    equipped: { bomb: null, move: null, flame: null, util: null },
    seen: [],
    settings: { sfx: 0.8, music: 0.55, keys: defaultKeys(), keys2: defaultKeys2(), stick: 1, shake: true },
    cleared: [],
    found: [],
    prized: [],
    deaths: 0,
    modes: defaultModes(),
    skins: defaultSkins(),
    campaign: 'soft',
    earned: 0,
    shelf: null,
    vault: 0,
    hcBest: 0,
    hcFalls: 0,
    coop: emptyCoopScores(),
  };
}

/**
 * The level you're on: the first one not cleared yet (the last level once all are cleared). A level opens only once
 * every level before it is cleared (owner: no jumping ahead).
 */
export function frontier(cleared: readonly number[]): number {
  const done = new Set(cleared);
  let level = 1;
  while (level < LEVEL_COUNT && done.has(level)) level++;
  return level;
}

/** The shortest fuse an upgrade level allows, in tenths of a second. */
export function shortestFuse(level: number): number {
  return Math.round((PLAYER_BASE.fuse + PER_LEVEL.fuse * level) * 10);
}

/**
 * The fuse the cadet's bombs have, in tenths of a second: the one chosen, never shorter than the upgrades allow. Buying
 * the upgrade chooses the new shortest one; finding it in a level doesn't change it, so nobody is taken by surprise in
 * the middle of one (owner, 2026-12-29).
 */
export function fuseOf(p: Progress): number {
  return Math.min(LONGEST_FUSE, Math.max(shortestFuse(p.basic.fuse), p.fuse));
}

export function loadoutOf(p: Progress): Loadout {
  const specials: Loadout['specials'] = {};
  for (const c of CATEGORIES) {
    const s = p.equipped[c];
    if (s && p.owned.includes(s) && SPECIAL_CATEGORY[s] === c) specials[c] = s;
  }
  return {
    maxHp: PLAYER_BASE.hp + PER_LEVEL.hp * p.basic.hp,
    damage: PLAYER_BASE.damage + PER_LEVEL.damage * p.basic.damage,
    range: PLAYER_BASE.range + PER_LEVEL.range * p.basic.range,
    speed: PLAYER_BASE.speed + PER_LEVEL.speed * p.basic.speed,
    bombs: PLAYER_BASE.bombs + PER_LEVEL.bombs * p.basic.bombs,
    fuse: fuseOf(p) / 10,
    specials,
    cat: { ...p.cat },
  };
}

/**
 * Hidden-upgrade odds (owner: any basic upgrade; flame range, speed and bomb capacity rarer). Maxed upgrades are
 * skipped; with everything maxed the brick holds a big gold pile instead. Range, speed and bomb capacity alike,
 * the fuse twice as often as each, being half as dear (owner, 2026-12-29).
 */
export const HIDDEN_UPGRADE_WEIGHT: Readonly<Record<BasicUpgrade, number>> = { damage: 4, hp: 4, range: 0.7, speed: 0.7, bombs: 0.7, fuse: 1.4 };

/** The void bots' reward: a rare upgrade (flame range, speed, bomb capacity or fuse) if any is left, else any. */
export function pickRareUpgrade(p: Progress, r: number): BasicUpgrade | null {
  // The fuse is in twice, as in the bricks (owner, 2026-12-29).
  const rare = (['range', 'speed', 'bombs', 'fuse', 'fuse'] as const).filter((id) => p.basic[id] < BASIC[id].max);
  if (rare.length) return rare[Math.floor(r * rare.length) % rare.length]!;
  return pickHiddenUpgrade(p, r);
}

/**
 * What a boss with no special to give drops (owner, 2026-12-29): a dear upgrade (flame range, speed or bomb capacity), the
 * fuse once those are maxed, then life or damage; null when nothing is left to upgrade.
 */
export function pickBossUpgrade(p: Progress, r: number): BasicUpgrade | null {
  for (const ids of [['range', 'speed', 'bombs'], ['fuse'], ['hp', 'damage']] as const) {
    const open = ids.filter((id) => p.basic[id] < BASIC[id].max);
    if (open.length) return open[Math.floor(r * open.length) % open.length]!;
  }
  return null;
}

/**
 * What the boss of a level gives besides its special (`reward`): an upgrade if it has no special for you, slightly more
 * scraps if you need no upgrade, null for the special itself or a boss that has given its prize already. Choice: one
 * prize a boss, ever, or a replayed boss would hand out thousands of scraps' worth each time.
 */
export function bossPrize(p: Progress, level: number, reward: SpecialId | null): 'upgrade' | 'scraps' | null {
  if (reward && !p.owned.includes(reward)) return null;
  // Saves from before this: a cleared boss that had a special gave it.
  if (p.prized.includes(level) || (reward && p.cleared.includes(level))) return null;
  return pickBossUpgrade(p, 0) ? 'upgrade' : 'scraps';
}

/** Notes that a boss has given its prize. */
export function markPrized(p: Progress, level: number): void {
  if (!p.prized.includes(level)) p.prized.push(level);
}

/** Picks the hidden upgrade for a fresh find (r in [0, 1)); null when every basic upgrade is maxed. */
export function pickHiddenUpgrade(p: Progress, r: number): BasicUpgrade | null {
  const open = BASIC_UPGRADES.filter((id) => p.basic[id] < BASIC[id].max);
  const total = open.reduce((a, id) => a + HIDDEN_UPGRADE_WEIGHT[id], 0);
  let x = r * total;
  for (const id of open) {
    x -= HIDDEN_UPGRADE_WEIGHT[id];
    if (x < 0) return id;
  }
  return open[open.length - 1] ?? null;
}

/** Special numbers by category level (0..5). Kept here so the Workshop can describe them. */
export const SPECIAL_NUMBERS = {
  /** Remote bombs' own fuse in seconds, whatever the upgrades (owner, 2026-12-29; it was 3 s, +1 s a level). */
  remoteFuse: 4,
  /** A remote bomb's share of your damage (owner, 2026-12-29: 75%, +5% a level; all of it at level 5). */
  remoteDamage: (lv: number) => Math.min(1, 0.75 + 0.05 * lv),
  /** Echo Bomb (owner): every bomb's flames burst again this long after the blast. */
  echoDelay: 0.3,
  /**
   * The echo's share of the blast's damage (owner: levels raise it to 100%, starting at about 30%; choice: 30% with no
   * upgrade, +14% a level).
   */
  echo: (lv: number) => Math.min(1, 0.3 + 0.14 * lv),
  /**
   * Line Bombs (owner, 2026-12-17): the share of your bomb count a line holds, the bomb underfoot included: 50% with no
   * upgrade, +10% a level, all of them at the top (50/60/70/80/90/100%). The upgrades only lengthen it (owner: no
   * damage bonus).
   */
  lineShare: (lv: number) => Math.min(1, 0.5 + 0.1 * lv),
  knockbackCut: (lv: number) => Math.min(0.6, 0.12 * lv),
  /**
   * Wall Passer (owner, 2026-12-17): always on, no button; inside a brick the cadet moves at this share of its speed,
   * 25/40/55/70/85/100% by category level.
   */
  wallpassSpeed: (lv: number) => Math.min(1, 0.25 + 0.15 * lv),
  slimeSlow: (lv: number) => Math.min(0.75, 0.3 + 0.08 * lv),
  slimeLife: 1.5,
  /** Owner, 2026-12-16: 20/30/40/50/60% at category levels 1-5 (choice: 10% with no upgrade yet). */
  goldenChance: (lv: number) => 0.1 + 0.1 * lv,
  pierce: (lv: number) => 1 + lv,
  /** Owner, 2026-12-16: 2 s (was 1.5). */
  lingerTime: 2,
  /**
   * Fraction of flame damage per 0.5 s tick. Owner, 2026-12-16: at most 50% of the damage per second; choice: 15% a
   * second with no upgrade, +7% a level, so 50% at the top.
   */
  lingerTick: (lv: number) => (0.15 + 0.07 * lv) / 2,
  /** Every kick slides the bomb at 6 tiles/s (owner: the speed no longer scales; 2026-12-18: 2 tiles/s slower, from 8). */
  kickSpeed: 6,
  /** A bomb you kicked deals this share of its damage (owner: up to 100% with levels; choice: 50% with no upgrade). */
  kickDamage: (lv: number) => Math.min(1, 0.5 + 0.1 * lv),
  /** Owner, 2026-12-16: 30/40/50/60/70% at category levels 1-5 (choice: 20% with no upgrade yet). */
  shield: (lv: number) => Math.min(0.7, 0.2 + 0.1 * lv),
  /** Fraction of max HP per second. */
  regen: (lv: number) => 0.004 + 0.002 * lv,
} as const;

export interface SpecialDef {
  id: SpecialId;
  name: string;
  short: string;
  /** Whether it needs its own button (Remote Control: the special key). */
  active: boolean;
  describe: (lv: number) => string;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const N = SPECIAL_NUMBERS;

export const SPECIALS: Readonly<Record<SpecialId, SpecialDef>> = {
  remote: { id: 'remote', name: 'Remote Control', short: 'Detonate on command', active: true,
    describe: (lv) => `All your bombs are remote bombs on a ${N.remoteFuse} s fuse, dealing ${pct(N.remoteDamage(lv))} damage. The special button detonates them all instantly.` },
  echo: { id: 'echo', name: 'Echo Bombs', short: 'Every blast bursts twice', active: false,
    describe: (lv) => `Every bomb's flames burst again ${N.echoDelay} s after the blast, dealing ${pct(N.echo(lv))} of its damage.` },
  line: { id: 'line', name: 'Line Bombs', short: 'Double-tap for a line', active: false,
    describe: (lv) => `Press bomb twice on the same spot to lay ${pct(N.lineShare(lv))} of your bombs in a line the way you face; robots don't stop it.` },
  magnet: { id: 'magnet', name: 'Magnet Skates', short: 'Grip on ice', active: false,
    describe: (lv) => `Immune to ice.${lv ? ` Knockback ${pct(N.knockbackCut(lv))} shorter.` : ' Upgrades shorten knockback.'}` },
  wallpass: { id: 'wallpass', name: 'Wall Passer', short: 'Walk through bricks', active: false,
    describe: (lv) => `Walk through bricks whenever you like, at ${pct(N.wallpassSpeed(lv))} of your speed inside them.` },
  slime: { id: 'slime', name: 'Slime Skates', short: 'Sticky trail', active: false,
    describe: (lv) => `Leave a slime trail that slows robots by ${pct(N.slimeSlow(lv))}.` },
  golden: { id: 'golden', name: 'Golden Flame', short: 'One-shots robots', active: false,
    describe: (lv) => `${pct(N.goldenChance(lv))} chance for a golden bomb: infinite flame range, destroys any robot in one hit, double damage to bosses.` },
  pierce: { id: 'pierce', name: 'Piercing Flame', short: 'Burns through bricks', active: false,
    describe: (lv) => `Flames burn through ${N.pierce(lv)} extra brick${N.pierce(lv) > 1 ? 's' : ''}.` },
  linger: { id: 'linger', name: 'Lingering Flame', short: 'Burning ground', active: false,
    describe: (lv) => `Flames keep burning for ${N.lingerTime} s, dealing ${pct(N.lingerTick(lv) * 2)} of flame damage per second.` },
  kick: { id: 'kick', name: 'Kick', short: 'Kick bombs', active: false,
    describe: (lv) => `Walk into a bomb to kick it (${N.kickSpeed} tiles/s). A kicked bomb deals ${pct(N.kickDamage(lv))} damage. It stops when it reaches a robot.` },
  shield: { id: 'shield', name: 'Flame Shield', short: 'Resist own flames', active: false,
    describe: (lv) => `Take ${pct(N.shield(lv))} less damage from your own flames.` },
  regen: { id: 'regen', name: 'Regeneration', short: 'Slow healing', active: false,
    describe: (lv) => `Regenerate ${(N.regen(lv) * 100).toFixed(1)}% of max HP per second.` },
};

export const CATEGORY_NAMES: Readonly<Record<Category, string>> = {
  bomb: 'Bomb Type', move: 'Movement', flame: 'Flames', util: 'Utility',
};

// ---- Economy -------------------------------------------------------------------------------------------

/**
 * Every scrap source pays this much more since the fuse upgrade came (owner, 2026-12-29: "slightly increase the scrap
 * rewarded from everything to compensate"). Choice: 8%, so a player buying the fuse too still has the other upgrades at
 * about the levels they had them.
 */
export const SCRAP_RATE = 1.08;

/** Scraps in one brick drop at this level. */
export function brickGold(level: number): number {
  // Scaled down when levels got more bricks (owner), so total income stays on the balance curve.
  // Owner: twice as many brick drops at a quarter of the value (a slight nerf overall). Taller levels (17 rows) hold
  // more bricks: each pays that much less (AREA_SCALE).
  return Math.max(1, Math.round(((3 + level * 0.45) * 0.82 * 0.25 * SCRAP_RATE) / AREA_SCALE));
}

/** Gold dropped by one robot (robots pay more than bricks). */
export function robotGold(level: number, kind: string): number {
  const k = kind === 'mini' ? 0.5 : kind === 'walker' ? 1 : 1.3;
  // Scaled down when levels got more robots (owner), so total income stays on the balance curve.
  // Owner: robots pay a bit less too (x0.8 on top). Taller levels (17 rows) have more robots: each pays less (AREA_SCALE).
  return Math.max(1, Math.round(((8 + level * 1.2) * k * 0.65 * 0.8 * SCRAP_RATE) / AREA_SCALE));
}

export function bossGold(level: number, bossIndex: number): number {
  // Bosses without a special to give pay a lot more.
  return Math.round((200 + level * 18 + (bossIndex >= 13 ? level * 40 : 0)) * SCRAP_RATE);
}

/** Paid when a level is won: more the first time. */
export function completionGold(level: number, firstClear: boolean): number {
  const base = Math.round((15 + level * 3) * SCRAP_RATE);
  return firstClear ? base * 2 : base;
}

/** Death costs the round's gold (never banked) plus 5% of the saved gold (owner). */
export function deathPenalty(savedGold: number): number {
  return Math.floor(savedGold * 0.05);
}

/** What a level's end did to the save's scraps (settleLevel). */
export interface LevelPay {
  firstClear: boolean;
  /** The clear bonus paid (0 on a death). */
  bonus: number;
  /** Softcore death: the 5% of savings lost. */
  penalty: number;
  /** Hardcore death: the run that fell (the campaign is fresh now). */
  fall: Fall | null;
}

/**
 * A campaign level is over: banks the scraps collected (`roundGold`, already at the hardcore rate) and the clear bonus,
 * marks it cleared; or, on a death, takes softcore's penalty or ends the hardcore run (core/hardcore.ts). Hardcore pays
 * the bonus 25% higher too (owner: more scraps from every source). Specials and saving are the caller's.
 */
export function settleLevel(p: Progress, level: number, won: boolean, roundGold: number): LevelPay {
  const firstClear = won && !p.cleared.includes(level);
  if (won) {
    const bonus = Math.round(completionGold(level, firstClear) * (firstClear ? 1 : 0.5) * scrapMult(p));
    bank(p, roundGold + bonus);
    if (firstClear) p.cleared.push(level);
    p.unlocked = frontier(p.cleared);
    return { firstClear, bonus, penalty: 0, fall: null };
  }
  p.deaths++;
  if (isHardcore(p)) return { firstClear, bonus: 0, penalty: 0, fall: fallHardcore(p, roundGold) };
  const penalty = deathPenalty(p.gold);
  p.gold -= penalty;
  return { firstClear, bonus: 0, penalty, fall: null };
}

export function buyBasic(p: Progress, id: BasicUpgrade): boolean {
  const c = basicCost(id, p.basic[id]);
  if (c === null || p.gold < c) return false;
  p.gold -= c;
  p.basic[id]++;
  if (id === 'fuse') p.fuse = shortestFuse(p.basic.fuse);
  return true;
}

export function buyCategory(p: Progress, c: Category): boolean {
  const cost = categoryCost(p.cat[c]);
  if (cost === null || p.gold < cost) return false;
  p.gold -= cost;
  p.cat[c]++;
  return true;
}

export function equip(p: Progress, s: SpecialId | null, c: Category): void {
  if (s && (!p.owned.includes(s) || SPECIAL_CATEGORY[s] !== c)) return;
  p.equipped[c] = s;
}

/**
 * The testing cheat (owner, 2026-12-16): every level opens and every upgrade and special is maxed. Typed again, it puts
 * the save back as it was before (settings and mode setups chosen since are kept). Returns whether it is on now. It
 * lends no looks (owner, 2026-12-17: Cosmetics are to be traded on Steam), and putting the save back undoes any look
 * bought while it was on, the scraps paid coming back with it.
 */
export function toggleCheat(p: Progress): boolean {
  if (p.cheat) {
    // Every field of the saved copy goes back (it is a whole save), then the cheat itself is dropped.
    Object.assign(p, p.cheat, { settings: p.settings, modes: p.modes });
    delete p.cheat;
    return false;
  }
  const before = JSON.parse(JSON.stringify(p)) as Progress;
  delete before.cheat;
  p.cheat = before;
  for (const id of BASIC_UPGRADES) p.basic[id] = BASIC[id].max;
  p.fuse = shortestFuse(p.basic.fuse);
  for (const c of CATEGORIES) p.cat[c] = CATEGORY_MAX;
  p.owned = [...SPECIAL_IDS];
  for (const c of CATEGORIES) p.equipped[c] ??= SPECIAL_IDS.find((s) => SPECIAL_CATEGORY[s] === c) ?? null;
  return true;
}

/** The highest level that may be started: the frontier, or any level with the cheat on. */
export function lastOpenLevel(p: Progress): number {
  return p.cheat ? LEVEL_COUNT : Math.min(LEVEL_COUNT, p.unlocked);
}

/** Grants a special (boss reward) and equips it if its category is empty. */
export function grantSpecial(p: Progress, s: SpecialId): void {
  if (!p.owned.includes(s)) p.owned.push(s);
  const c = SPECIAL_CATEGORY[s];
  if (!p.equipped[c]) p.equipped[c] = s;
}

export { BASIC_UPGRADES };
