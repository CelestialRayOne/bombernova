// Player progress behind the async SaveStore interface: a file in the desktop app (written by electron/saves.cts),
// localStorage in a browser. Every load goes through sanitizeProgress, so a corrupt or hand-edited save can never
// crash the game.
import { sanitizeCoop } from '../core/coopScore';
import { takeSlot } from '../core/hardcore';
import { sanitizeModes } from '../core/modes';
import { sanitizeSkins } from '../core/skins';
import { defaultKeys, defaultKeys2, defaultProgress, frontier, SAVE_VERSION } from '../core/progress';
import { BASIC, CATEGORY_MAX, shortestFuse } from '../core/progress';
import {
  BASIC_UPGRADES, CATEGORIES, LEVEL_COUNT, LONGEST_FUSE, type Progress, SPECIAL_CATEGORY, SPECIAL_IDS, type SpecialId,
} from '../core/types';
import type { DesktopBridge, SaveName } from './bridge';
import { type KeyValue, safeLocalStorage } from './storage';

export interface SaveStore {
  load(): Promise<Progress>;
  save(p: Progress): Promise<void>;
  reset(): Promise<void>;
}

export const DEFAULT_SAVE_KEY = 'bombernova.progress';
/** Where saves lived before the rename (Bomber Frenzy -> Bombernova, owner): moved to the new key on first load. */
export const LEGACY_SAVE_KEYS: readonly string[] = ['bomberfrenzy.progress'];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

export function sanitizeProgress(raw: unknown): Progress {
  const out = defaultProgress();
  if (!isRecord(raw) || raw.version !== SAVE_VERSION) return out;
  if (isInt(raw.gold, 0, 1e10)) out.gold = raw.gold;
  if (isInt(raw.deaths, 0, 1e9)) out.deaths = raw.deaths;
  if (isRecord(raw.basic)) for (const id of BASIC_UPGRADES) if (isInt(raw.basic[id], 0, BASIC[id].max)) out.basic[id] = raw.basic[id];
  if (isInt(raw.fuse, shortestFuse(BASIC.fuse.max), LONGEST_FUSE)) out.fuse = raw.fuse;
  // Saves from before the hidden level upgrades (no "found" list) had half as many damage/HP steps at double the
  // gain: double them so nobody loses power.
  if (!Array.isArray(raw.found)) {
    out.basic.damage = Math.min(BASIC.damage.max, out.basic.damage * 2);
    out.basic.hp = Math.min(BASIC.hp.max, out.basic.hp * 2);
  }
  if (isRecord(raw.cat)) for (const c of CATEGORIES) if (isInt(raw.cat[c], 0, CATEGORY_MAX)) out.cat[c] = raw.cat[c];
  // Cluster Bombs became Echo Bombs (owner, 2026-12-16): a save that had them has Echo Bombs instead, equipped or not.
  const renamed = (s: unknown): unknown => (s === 'cluster' ? 'echo' : s);
  if (Array.isArray(raw.owned)) out.owned = [...new Set(raw.owned.map(renamed).filter((s): s is SpecialId => (SPECIAL_IDS as string[]).includes(s as string)))];
  if (isRecord(raw.equipped)) {
    for (const c of CATEGORIES) {
      const s = renamed(raw.equipped[c]);
      if (typeof s === 'string' && out.owned.includes(s as SpecialId) && SPECIAL_CATEGORY[s as SpecialId] === c) out.equipped[c] = s as SpecialId;
    }
  }
  if (Array.isArray(raw.seen)) out.seen = [...new Set(raw.seen.filter((s): s is string => typeof s === 'string' && s.length < 40))].slice(0, 200);
  if (Array.isArray(raw.found)) out.found = [...new Set(raw.found.filter((l): l is number => isInt(l, 1, LEVEL_COUNT)))].sort((a, b) => a - b);
  if (Array.isArray(raw.cleared)) out.cleared = [...new Set(raw.cleared.filter((l): l is number => isInt(l, 1, LEVEL_COUNT)))].sort((a, b) => a - b);
  // The level you're on follows from the levels cleared, so a save that skipped levels (the temporary level jump used
  // in testing) comes back to the first level not cleared yet (owner: no jumping ahead). Cleared levels are kept.
  out.unlocked = frontier(out.cleared);
  out.modes = sanitizeModes(raw.modes);
  out.skins = sanitizeSkins(raw.skins);
  // Hardcore (owner, 2026-12-19). A save from before it is a softcore campaign, kept as it was.
  if (isInt(raw.earned, 0, 1e12)) out.earned = raw.earned;
  if (raw.campaign === 'hard') out.campaign = 'hard';
  if (isInt(raw.vault, 0, 1e12)) out.vault = raw.vault;
  if (isInt(raw.hcBest, 0, LEVEL_COUNT)) out.hcBest = raw.hcBest;
  if (isInt(raw.hcFalls, 0, 1e9)) out.hcFalls = raw.hcFalls;
  out.coop = sanitizeCoop(raw.coop);
  // The other campaign is read like the fields above (its own levels, upgrades and scraps).
  if (Array.isArray(raw.prized)) out.prized = [...new Set(raw.prized.filter((l): l is number => isInt(l, 1, LEVEL_COUNT)))].sort((a, b) => a - b);
  if (isRecord(raw.shelf)) out.shelf = takeSlot(sanitizeProgress({ ...raw.shelf, version: SAVE_VERSION, found: Array.isArray(raw.shelf.found) ? raw.shelf.found : [] }));
  // The testing cheat (owner): the save from before it, kept whole to put back (one level deep, never nested).
  if (isRecord(raw.cheat) && raw.cheat.version === SAVE_VERSION) out.cheat = sanitizeProgress({ ...raw.cheat, cheat: undefined });
  // A testing bracket (owner, MAX10 ...): the save from before it, the same way.
  if (isRecord(raw.bracket) && raw.bracket.version === SAVE_VERSION) out.bracket = sanitizeProgress({ ...raw.bracket, cheat: undefined, bracket: undefined });
  if (isRecord(raw.settings)) {
    const s = raw.settings;
    if (isNum(s.sfx, 0, 1)) out.settings.sfx = s.sfx;
    if (isNum(s.music, 0, 1)) out.settings.music = s.music;
    if (isNum(s.stick, 0.6, 1.6)) out.settings.stick = s.stick;
    if (typeof s.shake === 'boolean') out.settings.shake = s.shake;
    if (Array.isArray(s.muted)) {
      out.settings.muted = s.muted
        .filter((m): m is { id: string; name: string } => isRecord(m) && typeof m.id === 'string' && m.id.length > 0 && m.id.length <= 64 && typeof m.name === 'string' && m.name.length <= 24)
        .slice(-200).map((m) => ({ id: m.id, name: m.name }));
    }
    if (isRecord(s.keys)) {
      const keys = defaultKeys();
      for (const action of Object.keys(keys)) {
        const v = s.keys[action];
        if (Array.isArray(v) && v.every((k) => typeof k === 'string' && k.length < 32) && v.length <= 3) keys[action] = v as string[];
      }
      // A save from before the chat (owner, 2026-12-29) whose player already uses Enter: chat takes T, or waits to be set.
      if (!Array.isArray(s.keys.chat)) {
        const used = new Set(Object.entries(keys).flatMap(([a, v]) => (a === 'chat' ? [] : v)));
        keys.chat = (keys.chat ?? []).filter((k) => !used.has(k));
        if (!keys.chat.length && !used.has('KeyT')) keys.chat = ['KeyT'];
      }
      out.settings.keys = keys;
    }
    if (isRecord(s.keys2)) {
      const keys = defaultKeys2();
      for (const action of Object.keys(keys)) {
        const v = s.keys2[action];
        if (Array.isArray(v) && v.every((k) => typeof k === 'string' && k.length < 32) && v.length <= 3) keys[action] = v as string[];
      }
      // Player 2 laid bombs with Enter until it became the chat's (owner, 2026-12-29): that key moves to / (or goes, if / is taken).
      const old = !(isRecord(s.keys) && Array.isArray(s.keys.chat));
      const chat = out.settings.keys.chat ?? [];
      if (old) {
        const slash = !Object.values(keys).flat().includes('Slash');
        for (const [a, v] of Object.entries(keys)) keys[a] = v.map((k) => (chat.includes(k) ? (slash ? 'Slash' : '') : k)).filter(Boolean);
      }
      out.settings.keys2 = keys;
    }
  }
  return out;
}

export function parseProgress(json: string | null): Progress {
  if (json === null) return defaultProgress();
  try {
    return sanitizeProgress(JSON.parse(json));
  } catch {
    return defaultProgress();
  }
}

const clone = (p: Progress): Progress => sanitizeProgress(JSON.parse(JSON.stringify(p)));

export function memorySaveStore(initial?: Progress): SaveStore {
  let current = initial ? clone(initial) : defaultProgress();
  return {
    load: async () => clone(current),
    save: async (p) => {
      current = clone(p);
    },
    reset: async () => {
      current = defaultProgress();
    },
  };
}

export function kvSaveStore(kv: KeyValue | null, key: string, legacyKeys: readonly string[] = []): SaveStore {
  let mirror: Progress | null = null;
  return {
    async load() {
      if (kv) {
        try {
          let raw = kv.getItem(key);
          for (const old of legacyKeys) {
            if (raw !== null) break;
            raw = kv.getItem(old);
            if (raw === null) continue;
            // Move it: the old key goes only once the copy is written (a failed write throws first).
            kv.setItem(key, raw);
            kv.removeItem(old);
          }
          mirror = parseProgress(raw);
        } catch {
          // keep the mirror
        }
      }
      return clone(mirror ?? defaultProgress());
    },
    async save(p) {
      mirror = clone(p);
      if (!kv) return;
      try {
        kv.setItem(key, JSON.stringify(mirror));
      } catch {
        // storage full or blocked: the mirror keeps the session going
      }
    },
    async reset() {
      mirror = defaultProgress();
      try {
        kv?.removeItem(key);
        // An old save left behind must not come back after a reset.
        for (const old of legacyKeys) kv?.removeItem(old);
      } catch {
        // ignore
      }
    },
  };
}

/**
 * The desktop app: the save is a file in the player's save folder. The app writes it safely (a crash mid-write keeps
 * the previous save) and in order, so saves can be fired off without waiting.
 */
export function bridgeSaveStore(bridge: Pick<DesktopBridge, 'readSave' | 'writeSave' | 'removeSave'>, name: SaveName = 'progress'): SaveStore {
  let mirror: Progress | null = null;
  return {
    async load() {
      try {
        mirror = parseProgress(await bridge.readSave(name));
      } catch {
        // keep the mirror
      }
      return clone(mirror ?? defaultProgress());
    },
    async save(p) {
      mirror = clone(p);
      try {
        await bridge.writeSave(name, JSON.stringify(mirror));
      } catch {
        // the app logs it; the mirror keeps the session going
      }
    },
    async reset() {
      mirror = defaultProgress();
      try {
        await bridge.removeSave(name);
      } catch {
        // ignore
      }
    },
  };
}

export function localStorageSaveStore(key = DEFAULT_SAVE_KEY, storage: KeyValue | null = safeLocalStorage()): SaveStore {
  return kvSaveStore(storage, key, key === DEFAULT_SAVE_KEY ? LEGACY_SAVE_KEYS : []);
}
