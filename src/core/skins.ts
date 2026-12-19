// Cosmetics (owner, 2026-12-17; the screen was first called the Boutique): looks for your cadet bought with scraps, at
// prices meant to be out of reach, and worn at will. Three kinds for now: the cadet's suit colour (the game's own
// eight, blue being everyone's), the colour of its flames and the colour of its bombs. Looks change nothing in play.
// Real-money looks come later, and the owner means to put looks on Steam for players to trade (if possible): so
// nothing hands them out for free, not even the testing cheat (owner).
import { payCosmetic } from './hardcore';
import type { Progress } from './types';

export type SkinCategory = 'cadet' | 'flame' | 'bomb';
export const SKIN_CATEGORIES: readonly SkinCategory[] = ['cadet', 'flame', 'bomb'];

/** Flame colours: the usual orange plasma, then the four sold (owner: red, blue, purple, black). */
export type FlameSkin = 'fire' | 'red' | 'blue' | 'purple' | 'black';
/** Bomb colours: black, everyone's (owner), then the four sold (owner: blue, red, orange, white). */
export type BombSkin = 'black' | 'blue' | 'red' | 'orange' | 'white';

export const FLAME_SKINS: readonly FlameSkin[] = ['fire', 'red', 'blue', 'purple', 'black'];
export const BOMB_SKINS: readonly BombSkin[] = ['black', 'blue', 'red', 'orange', 'white'];

/** What a save has bought and wears. */
export interface Skins {
  /** Items bought (ids as in SKINS; the free ones are never listed). */
  owned: string[];
  /** The suit worn: an index into the suit colours (0 blue, 1 yellow, 2 red, 3 orange, 4 green, 5 purple, 6 white, 7 pink). */
  cadet: number;
  flame: FlameSkin;
  bomb: BombSkin;
  /**
   * The Golden Flame special turns your flames / bombs gold over the colour worn (owner, 2026-12-17: no by default,
   * your colour comes first). With the usual flames and the black bomb the gold shows whatever these say.
   */
  goldOverFlame: boolean;
  goldOverBomb: boolean;
}

export function defaultSkins(): Skins {
  return { owned: [], cadet: 0, flame: 'fire', bomb: 'black', goldOverFlame: false, goldOverBomb: false };
}

/**
 * Scraps from one replay of level 150, the hardest level (owner, 2026-12-17: prices count replays of level 150 itself),
 * picking up every scrap: every scrap brick and robot at replay pay (half), the final boss's shower (half), the clear
 * bonus (half). Worked out from the level generator and the economy; src/core/skins.test.ts checks it still is.
 */
export const LEVEL_150_FARM = 7_692;

/** Rounds to two significant figures (2,678,700 -> 2,700,000). */
function round2(n: number): number {
  const p = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}

/**
 * Prices (owner): the cheapest of each kind costs what ten replays of level 150 bring in, every one after it more than
 * the one before, rising exponentially up to 1,000 replays (the owner's example: the black flame). Choice: every kind
 * ends at 1,000 replays, so the suit colours (seven of them) climb in smaller steps.
 */
export function skinPrice(k: number, n: number): number {
  return round2(LEVEL_150_FARM * 10 * 100 ** (k / (n - 1)));
}

export interface SkinItem {
  id: string;
  cat: SkinCategory;
  name: string;
  /** Scraps; 0: everyone has it. */
  price: number;
  /** The look it is: a suit colour index, a flame colour or a bomb colour. */
  value: number | FlameSkin | BombSkin;
}

/** The suits in the order sold (owner: Battle's order, pink before white, white the dearest). */
const SUIT_ORDER: readonly number[] = [1, 2, 3, 4, 5, 7, 6];
const SUIT_NAMES = ['BLUE', 'YELLOW', 'RED', 'ORANGE', 'GREEN', 'PURPLE', 'WHITE', 'PINK'] as const;
const FLAME_NAMES: Record<FlameSkin, string> = { fire: 'STANDARD', red: 'RED', blue: 'BLUE', purple: 'PURPLE', black: 'BLACK' };
const BOMB_NAMES: Record<BombSkin, string> = { black: 'BLACK', blue: 'BLUE', red: 'RED', orange: 'ORANGE', white: 'WHITE' };

/** Everything in Cosmetics, by kind, the free look first and then cheapest to dearest. */
export const SKINS: readonly SkinItem[] = [
  { id: 'cadet:0', cat: 'cadet', name: SUIT_NAMES[0], price: 0, value: 0 },
  ...SUIT_ORDER.map((c, k): SkinItem => ({ id: `cadet:${c}`, cat: 'cadet', name: SUIT_NAMES[c]!, price: skinPrice(k, SUIT_ORDER.length), value: c })),
  ...FLAME_SKINS.map((f, k): SkinItem => ({ id: `flame:${f}`, cat: 'flame', name: FLAME_NAMES[f], price: k ? skinPrice(k - 1, FLAME_SKINS.length - 1) : 0, value: f })),
  ...BOMB_SKINS.map((b, k): SkinItem => ({ id: `bomb:${b}`, cat: 'bomb', name: BOMB_NAMES[b], price: k ? skinPrice(k - 1, BOMB_SKINS.length - 1) : 0, value: b })),
];

export function skinItem(id: string): SkinItem | undefined {
  return SKINS.find((s) => s.id === id);
}

export function skinsOf(cat: SkinCategory): SkinItem[] {
  return SKINS.filter((s) => s.cat === cat);
}

export function ownsSkin(p: Progress, id: string): boolean {
  const it = skinItem(id);
  return !!it && (it.price === 0 || p.skins.owned.includes(id));
}

/** The item worn of a kind. */
export function wornSkin(p: Progress, cat: SkinCategory): SkinItem {
  const s = p.skins;
  const v = cat === 'cadet' ? s.cadet : cat === 'flame' ? s.flame : s.bomb;
  return SKINS.find((it) => it.cat === cat && it.value === v) ?? skinsOf(cat)[0]!;
}

/** Wears something it owns. */
export function wearSkin(p: Progress, id: string): boolean {
  const it = skinItem(id);
  if (!it || !ownsSkin(p, id)) return false;
  if (it.cat === 'cadet') p.skins.cadet = it.value as number;
  else if (it.cat === 'flame') p.skins.flame = it.value as FlameSkin;
  else p.skins.bomb = it.value as BombSkin;
  return true;
}

/**
 * Buys an item (scraps permitting) and puts it on. It is paid from every scrap the save has (owner, 2026-12-19: the
 * Cosmetics-only vault and both campaigns' scraps, summed): core/hardcore.ts payCosmetic.
 */
export function buySkin(p: Progress, id: string): boolean {
  const it = skinItem(id);
  if (!it || ownsSkin(p, id) || !payCosmetic(p, it.price)) return false;
  p.skins.owned.push(id);
  wearSkin(p, id);
  return true;
}

/**
 * A save's looks made safe: only items that exist, worn only if owned, the gold switches off unless turned on. The
 * first build with looks (2026-12-17) kept the switches as goldFlame / goldBomb, on by default; those are left behind,
 * so every save starts with them off (owner).
 */
export function sanitizeSkins(raw: unknown): Skins {
  const out = defaultSkins();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  if (Array.isArray(r.owned)) out.owned = [...new Set(r.owned.filter((id): id is string => typeof id === 'string' && (skinItem(id)?.price ?? 0) > 0))];
  const has = (id: string) => (skinItem(id)?.price === 0) || out.owned.includes(id);
  if (typeof r.cadet === 'number' && has(`cadet:${r.cadet}`)) out.cadet = r.cadet;
  if (typeof r.flame === 'string' && has(`flame:${r.flame}`)) out.flame = r.flame as FlameSkin;
  if (typeof r.bomb === 'string' && has(`bomb:${r.bomb}`)) out.bomb = r.bomb as BombSkin;
  if (typeof r.goldOverFlame === 'boolean') out.goldOverFlame = r.goldOverFlame;
  if (typeof r.goldOverBomb === 'boolean') out.goldOverBomb = r.goldOverBomb;
  return out;
}

/** The suit a save wears in a match, if it is one it bought (null: blue, everyone's, so the game's usual colours). */
export function wornSuit(p: Progress): number | null {
  return p.skins.cadet === 0 ? null : p.skins.cadet;
}

/** The suit colours in the game's usual order (blue, yellow, red, orange, green, purple, white, pink). */
export const SUIT_COUNT = 8;

/**
 * Suit colours for the cadets of a match (owner, 2026-12-17). A cadet wearing a colour it bought keeps it, and two
 * wearing the same one both keep it. Everyone else keeps the colour the game gives their place (`base`) unless someone
 * wears it; then they take the first colour, in the usual order, that nobody has.
 */
export function suitColors(base: readonly number[], worn: readonly (number | null)[]): number[] {
  const out: (number | null)[] = base.map((_, i) => worn[i] ?? null);
  const used = new Set(out.filter((c): c is number => c !== null));
  // Those whose own colour is free keep it.
  base.forEach((c, i) => {
    if (out[i] !== null || used.has(c)) return;
    out[i] = c;
    used.add(c);
  });
  // The rest take the first colour free (more cadets than colours: their own again).
  base.forEach((c, i) => {
    if (out[i] !== null) return;
    let k = 0;
    while (k < SUIT_COUNT && used.has(k)) k++;
    out[i] = k < SUIT_COUNT ? k : c;
    used.add(out[i]!);
  });
  return out as number[];
}

/** How one cadet's flames and bombs look (the world view). */
export interface Look {
  flame: FlameSkin;
  bomb: BombSkin;
  goldOverFlame: boolean;
  goldOverBomb: boolean;
}

export function lookOf(p: Progress): Look {
  const s = p.skins;
  return { flame: s.flame, bomb: s.bomb, goldOverFlame: s.goldOverFlame, goldOverBomb: s.goldOverBomb };
}
