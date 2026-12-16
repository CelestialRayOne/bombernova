// View-layer constants. Pure (no Phaser).

/** The game's name (owner, 2026-12-15: renamed from Bomber Frenzy). */
export const GAME_TITLE = 'Bombernova';
/** Who makes it (owner, 2026-12-16): shown in the credits and on the app's files. */
export const STUDIO = 'Celestial Games Studio';

/** Logical base for Scale.EXPAND (landscape 16:9). Layout always uses the live size. */
export const BASE_WIDTH = 1280;
export const BASE_HEIGHT = 720;

export const PAGE_BG = '#070b1a';

/** World pixels per tile. Textures are painted at this size, so the world is crisp up to zoom 1. */
export const T = 96;
/** How far a wall's top face is raised above its tile (3/4 view). */
export const WALL_RISE = Math.round(T * 0.3);

/** TEMPORARY (owner, 2026-11-27): force the cadet's speed to this many tiles/s to try the top speed. null = off. */
export const TEMP_SPEED: number | null = null;

export interface UrlFlags {
  debug: boolean;
  unlockAll: boolean;
  level: number | null;
}

export function parseFlags(search: string): UrlFlags {
  const p = new URLSearchParams(search);
  const on = (k: string) => p.get(k) === '1' || p.get(k) === 'true';
  const lv = Number(p.get('level'));
  return { debug: on('debug'), unlockAll: on('unlock'), level: Number.isFinite(lv) && lv > 0 ? Math.floor(lv) : null };
}

export const FONT_TITLE = '"Russo One", "Arial Black", sans-serif';
export const FONT_UI = '"Chakra Petch", "Trebuchet MS", sans-serif';

/** UI palette: deep space navy, electric cyan, hot magenta, gold for rewards. */
export const UI = {
  bg: 0x070b1a,
  panel: 0x111a36,
  panel2: 0x18244a,
  edge: 0x2f4c8f,
  cyan: 0x3ee8ff,
  magenta: 0xff3fa4,
  gold: 0xffc93c,
  lime: 0x9bff4a,
  red: 0xff4a5a,
  ink: 0xeaf4ff,
  dim: 0x8ea3cf,
  mute: 0x4d5f8c,
} as const;

export const CSS = {
  ink: '#eaf4ff',
  dim: '#8ea3cf',
  mute: '#4d5f8c',
  cyan: '#3ee8ff',
  magenta: '#ff3fa4',
  gold: '#ffc93c',
  lime: '#9bff4a',
  red: '#ff5a6a',
  orange: '#ff9a3c',
} as const;
