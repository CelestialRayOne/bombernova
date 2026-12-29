// Hardcore (owner, 2026-12-19): a second campaign, kept apart from the usual one (softcore). One death and the whole
// hardcore campaign starts over; every scrap that run collected goes to a Cosmetics-only balance (the vault). A
// hardcore campaign earns 25% more scraps from everything. Scraps never cross between the two campaigns, but
// Cosmetics spends them all together: the vault, softcore's scraps and hardcore's.
//
// The save keeps the campaign being played in its usual fields (gold, basic, cleared ...), so the rest of the game
// needn't know there are two; the other campaign waits on the shelf and is swapped in when it is picked.
import {
  BASIC_UPGRADES, type BasicUpgrade, CATEGORIES, type CampaignKind, type CampaignSlot, type Category, LONGEST_FUSE,
  type Progress, type SpecialId,
} from './types';

/** Hardcore pays 25% more scraps from every source (owner). */
export const HARDCORE_SCRAPS = 1.25;

/** A campaign never played: level 1, no scraps, no upgrades. */
export function freshSlot(): CampaignSlot {
  return {
    unlocked: 1,
    gold: 0,
    earned: 0,
    basic: Object.fromEntries(BASIC_UPGRADES.map((id) => [id, 0])) as Record<BasicUpgrade, number>,
    fuse: LONGEST_FUSE,
    cat: Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>,
    owned: [],
    equipped: Object.fromEntries(CATEGORIES.map((c) => [c, null])) as Record<Category, SpecialId | null>,
    cleared: [],
    found: [],
    prized: [],
  };
}

/** A copy of the campaign being played. */
export function takeSlot(p: Progress): CampaignSlot {
  return {
    unlocked: p.unlocked, gold: p.gold, earned: p.earned, basic: { ...p.basic }, fuse: p.fuse, cat: { ...p.cat }, owned: [...p.owned],
    equipped: { ...p.equipped }, cleared: [...p.cleared], found: [...p.found],
    prized: [...p.prized],
  };
}

/** Makes `s` the campaign being played (copied in). */
export function putSlot(p: Progress, s: CampaignSlot): void {
  p.unlocked = s.unlocked;
  p.gold = s.gold;
  p.earned = s.earned;
  p.basic = { ...s.basic };
  p.fuse = s.fuse;
  p.cat = { ...s.cat };
  p.owned = [...s.owned];
  p.equipped = { ...s.equipped };
  p.cleared = [...s.cleared];
  p.found = [...s.found];
  p.prized = [...s.prized];
}

/** Either campaign as it stands, whether it is being played or on the shelf (a fresh one if never started). */
export function slotOf(p: Progress, kind: CampaignKind): CampaignSlot {
  if (p.campaign === kind) return takeSlot(p);
  return p.shelf ? { ...p.shelf } : freshSlot();
}

export function isHardcore(p: Progress): boolean {
  return p.campaign === 'hard';
}

/** What every scrap the campaign earns is multiplied by: 1.25 in hardcore, 1 in softcore. */
export function scrapMult(p: Progress): number {
  return isHardcore(p) ? HARDCORE_SCRAPS : 1;
}

/**
 * A campaign level's scrap rate for every drop in it (World.goldScale): half on a replay of a level already cleared
 * (owner), times the hardcore rate.
 */
export function levelGoldScale(p: Progress, level: number): number {
  return (p.cleared.includes(level) ? 0.5 : 1) * scrapMult(p);
}

/**
 * Whether the other campaign can't be picked now: while the testing cheat or a bracket is on (choice: they apply to the
 * campaign being played, and putting the save back must find it where it was).
 */
export function campaignLocked(p: Progress): boolean {
  return !!(p.cheat || p.bracket);
}

/** Plays the other campaign: the one being played goes on the shelf. False if it can't be switched now. */
export function switchCampaign(p: Progress, kind: CampaignKind): boolean {
  if (p.campaign === kind) return true;
  if (campaignLocked(p)) return false;
  const now = takeSlot(p);
  putSlot(p, p.shelf ?? freshSlot());
  p.shelf = now;
  p.campaign = kind;
  return true;
}

/** Banks scraps the campaign earned (a level's, a hidden upgrade's pile): to spend, and counted in what it collected. */
export function bank(p: Progress, amount: number): void {
  const a = Math.max(0, Math.round(amount));
  p.gold += a;
  p.earned += a;
}

/** A hardcore run that fell: what it put in the vault and how far it got. */
export interface Fall {
  deposit: number;
  levels: number;
  /** The testing cheat or a bracket was on: the run still ended, but nothing went to the vault (owner, 2026-12-19). */
  testing?: true;
}

/**
 * The cadet died in a hardcore level (owner): the whole hardcore campaign starts over and every scrap it collected
 * goes to the vault, spent ones included, the dying level's own (`unbanked`) too (choice: they were collected). Scraps
 * it already spent on looks aren't counted again (they were taken off what it collected). Null in softcore.
 */
export function fallHardcore(p: Progress, unbanked = 0): Fall | null {
  if (!isHardcore(p)) return null;
  const levels = p.cleared.length;
  // The next run's co-op tries start clean (choice); the records stay.
  p.coop.hard.deaths = {};
  // A death under the testing cheat or a bracket deposits nothing and counts for no record (owner, 2026-12-19: "No").
  // The run still starts over: a death is a death.
  if (p.cheat || p.bracket) {
    putSlot(p, freshSlot());
    return { deposit: 0, levels, testing: true };
  }
  const deposit = Math.max(0, p.earned) + Math.max(0, Math.round(unbanked));
  p.vault += deposit;
  p.hcBest = Math.max(p.hcBest, levels);
  p.hcFalls++;
  putSlot(p, freshSlot());
  return { deposit, levels };
}

/** The most levels a hardcore run has cleared, the one going on included. */
export function hardcoreBest(p: Progress): number {
  return Math.max(p.hcBest, slotOf(p, 'hard').cleared.length);
}

// ---- Cosmetics: every scrap together ----------------------------------------------------------------

/** What Cosmetics can spend, by where it comes from. */
export interface Wallet {
  vault: number;
  soft: number;
  hard: number;
}

export function walletOf(p: Progress): Wallet {
  return { vault: p.vault, soft: slotOf(p, 'soft').gold, hard: slotOf(p, 'hard').gold };
}

/** All the scraps Cosmetics can spend (owner: the two campaigns' summed together, with the vault). */
export function cosmeticScraps(p: Progress): number {
  const w = walletOf(p);
  return w.vault + w.soft + w.hard;
}

/**
 * What paying `price` for a look takes from each (choice): the vault first (it buys nothing else), then softcore's
 * scraps, hardcore's last (a hardcore run is the one a weaker cadet can lose whole, and its scraps come to Cosmetics
 * anyway when it falls). Null if all of them together aren't enough.
 */
export function cosmeticSplit(p: Progress, price: number): Wallet | null {
  const w = walletOf(p);
  if (price < 0 || w.vault + w.soft + w.hard < price) return null;
  const vault = Math.min(w.vault, price);
  const soft = Math.min(w.soft, price - vault);
  return { vault, soft, hard: price - vault - soft };
}

/** Pays for a look from every balance (cosmeticSplit), never taking any below zero. False if it can't be paid. */
export function payCosmetic(p: Progress, price: number): boolean {
  const take = cosmeticSplit(p, price);
  if (!take) return false;
  p.vault -= take.vault;
  const from = (kind: CampaignKind, n: number, collected: boolean) => {
    if (n <= 0) return;
    const s: { gold: number; earned: number } | null = p.campaign === kind ? p : p.shelf;
    if (!s) return;
    s.gold -= n;
    // Hardcore scraps spent on a look are already in Cosmetics: a fall must not deposit them again.
    if (collected) s.earned = Math.max(0, s.earned - n);
  };
  from('soft', take.soft, false);
  from('hard', take.hard, true);
  return true;
}
