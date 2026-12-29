// One palette per level type (owner: every special level has its own art direction; vibrant; visibility first).
import type { LevelType } from '../../core/types';
import { hex, mix, type RGB } from './paint';

export interface Theme {
  id: LevelType;
  /** Floor: two checker tints, seam colour, seam glow. */
  floorA: RGB;
  floorB: RGB;
  seam: RGB;
  glow: RGB;
  /** Hard walls: top face, front face, accent light. */
  wallTop: RGB;
  wallFront: RGB;
  wallAccent: RGB;
  /** Border frame. */
  border: RGB;
  /** Crates: body colours (variants) and trim. */
  crate: RGB[];
  crateTrim: RGB;
  /** Backdrop. */
  sky0: RGB;
  sky1: RGB;
  nebula: RGB;
}

const T = (t: Omit<Theme, 'floorA' | 'floorB' | 'seam' | 'glow' | 'wallTop' | 'wallFront' | 'wallAccent' | 'border' | 'crate' | 'crateTrim' | 'sky0' | 'sky1' | 'nebula'> & Record<string, unknown>): Theme => {
  const h = (k: string) => hex(t[k] as string);
  return {
    id: t.id,
    floorA: h('floorA'), floorB: h('floorB'), seam: h('seam'), glow: h('glow'),
    wallTop: h('wallTop'), wallFront: h('wallFront'), wallAccent: h('wallAccent'), border: h('border'),
    crate: (t.crate as string[]).map(hex), crateTrim: h('crateTrim'),
    sky0: h('sky0'), sky1: h('sky1'), nebula: h('nebula'),
  };
};

export const THEMES: Readonly<Record<LevelType, Theme>> = {
  regular: T({
    id: 'regular',
    floorA: '#1d3b6b', floorB: '#214577', seam: '#0d1a36', glow: '#3ee8ff',
    wallTop: '#8fa6c9', wallFront: '#3f5683', wallAccent: '#3ee8ff', border: '#26385f',
    crate: ['#ff8a2a', '#ffb02e', '#ff6f3c'], crateTrim: '#2a1b4d',
    sky0: '#060a1c', sky1: '#16123d', nebula: '#5a2a9c',
  }),
  ice: T({
    id: 'ice',
    floorA: '#9fe3ff', floorB: '#b7ecff', seam: '#5fb2dd', glow: '#ffffff',
    wallTop: '#6f9fd8', wallFront: '#2c4f8a', wallAccent: '#7df9ff', border: '#3f78b4',
    crate: ['#ff5f9e', '#c264ff', '#ff7ab8'], crateTrim: '#3a2a6b',
    sky0: '#061528', sky1: '#12365c', nebula: '#4fb8ff',
  }),
  conveyor: T({
    id: 'conveyor',
    floorA: '#4a4d57', floorB: '#535763', seam: '#24262d', glow: '#ffb02e',
    wallTop: '#c2a57a', wallFront: '#6b5236', wallAccent: '#ffcf3a', border: '#3d3430',
    crate: ['#2ec4ff', '#36e0a0', '#5a8cff'], crateTrim: '#1d2230',
    sky0: '#120c08', sky1: '#33210f', nebula: '#c0601c',
  }),
  teleport: T({
    id: 'teleport',
    floorA: '#2d1a5c', floorB: '#35206b', seam: '#130a2e', glow: '#d66bff',
    wallTop: '#a78ce0', wallFront: '#4b3488', wallAccent: '#ff6bd8', border: '#2b1d55',
    crate: ['#3ee8c8', '#46f08a', '#2fc6ff'], crateTrim: '#1a0f38',
    sky0: '#08041a', sky1: '#24104a', nebula: '#ff4fc8',
  }),
  quantum: T({
    id: 'quantum',
    floorA: '#141d33', floorB: '#182340', seam: '#060a16', glow: '#ff3fa4',
    wallTop: '#7bd9ff', wallFront: '#2a5d92', wallAccent: '#ff3fa4', border: '#1a2a4a',
    crate: ['#ffd23a', '#ffb12e', '#ffe06a'], crateTrim: '#2b1438',
    sky0: '#03040c', sky1: '#140a2c', nebula: '#ff2f8f',
  }),
  laser: T({
    id: 'laser',
    floorA: '#22161e', floorB: '#291a24', seam: '#0c0609', glow: '#ff3a4a',
    wallTop: '#9aa0b5', wallFront: '#3e4257', wallAccent: '#ff3a4a', border: '#2c2033',
    crate: ['#3ec6ff', '#53e5ff', '#2f9dff'], crateTrim: '#1e1030',
    sky0: '#0c0408', sky1: '#2a0b18', nebula: '#ff2a3a',
  }),
  water: T({
    id: 'water',
    floorA: '#1b6f8f', floorB: '#1f7a9c', seam: '#0d3e57', glow: '#7fffe0',
    wallTop: '#ff8f6e', wallFront: '#a33c4f', wallAccent: '#ffe27a', border: '#0e3a52',
    crate: ['#ffe14a', '#b6ff5a', '#f4f7ff'], crateTrim: '#143a4a',
    sky0: '#02172a', sky1: '#05395a', nebula: '#22c8c8',
  }),
  asteroid: T({
    id: 'asteroid',
    floorA: '#37334a', floorB: '#3e3a53', seam: '#23202f', glow: '#ffb46b',
    wallTop: '#b3a7c9', wallFront: '#5a4f75', wallAccent: '#ff8a3a', border: '#2a2438',
    crate: ['#4ae0ff', '#5cff9e', '#ff9a3c'], crateTrim: '#1c1830',
    sky0: '#030308', sky1: '#18102a', nebula: '#ff7a3a',
  }),
  train: T({
    id: 'train',
    floorA: '#3f4753', floorB: '#454e5b', seam: '#262c35', glow: '#ffe14a',
    wallTop: '#d0d6e0', wallFront: '#57627a', wallAccent: '#ff5a3c', border: '#30353f',
    crate: ['#ff4f6e', '#ff7a3a', '#c04fff'], crateTrim: '#22262e',
    sky0: '#0a0c12', sky1: '#232a3a', nebula: '#3a6aff',
  }),
  toxic: T({
    id: 'toxic',
    floorA: '#2f3a2c', floorB: '#354231', seam: '#141a12', glow: '#9bff4a',
    wallTop: '#9aa392', wallFront: '#454d3e', wallAccent: '#c6ff3a', border: '#262b22',
    crate: ['#ff7ad0', '#c26bff', '#ff5a8f'], crateTrim: '#1c1f18',
    sky0: '#050a04', sky1: '#16240e', nebula: '#7aff2a',
  }),
};

/**
 * Teleport pair colours, each pair its own (owner; again 2026-12-29: gold and lime looked the same yellow in the game):
 * cyan, pink, yellow, green, orange, white, blue, red, purple, the ones furthest apart first. No level has more pairs.
 */
export const PAD_COLORS: readonly RGB[] = ['#19d3ff', '#ff4fc0', '#ffe11a', '#1fc23a', '#ff7a1a', '#ffffff', '#2f5bff', '#e01f2d', '#9a3dff'].map(hex);

/** A pad's spiral: its own colour, paler (on the white one, grey). Drawn as it is: added as light it washed the colour out. */
export function padSwirl(col: RGB): RGB {
  return Math.min(...col) > 230 ? hex('#7d88a8') : mix(col, [255, 255, 255], 0.6);
}
