// Paints textures into Phaser. Shared art at boot; a level type's tiles on first use.
import type Phaser from 'phaser';
import { BOSSES } from '../../core/levels';
import type { BombSkin } from '../../core/skins';
import { ROBOT_KINDS, SPECIAL_IDS, SPECIAL_TYPES, type LevelType } from '../../core/types';
import { T, WALL_RISE } from '../config';
import { bossParts } from './bosses';
import { BRICK_VARIANTS } from './blocks';
import { BOSS_ART } from './bossArt';
import { CADET_BLUE, CADET_COLORS, CADET_VOID, cadetParts, cadetPrefix, type PartSpec } from './cadet';
import * as FX from './fx';
import { ICON, ICONS, type IconId } from './icons';
import { LEVEL_ART, paintLevelArt } from './levelArt';
import { PANEL, paintPowerGlyph, paintPowerPanel, panelKey, POWER_ARTS, type PowerArt } from './powerIcons';
import { type C2D, glow, hex, makeCanvas, rgba, rng } from './paint';
import { paintAntenna, paintBombWire, paintCrates, paintPillar, paintTitleFar, paintTitleNear } from './titleWorld';
import { cutBrick, type Piece } from './pieces';
import { robotParts } from './robots';
import { THEMES } from './themes';
import * as TL from './tiles';

/** Pivot (origin) per part texture key, used by the rigs. */
export const ORIGINS = new Map<string, { ox: number; oy: number }>();

function add(scene: Phaser.Scene, key: string, w: number, h: number, paint: (ctx: C2D, w: number, h: number) => void): void {
  if (scene.textures.exists(key)) return;
  const { canvas, ctx } = makeCanvas(w, h);
  paint(ctx, w, h);
  scene.textures.addCanvas(key, canvas);
}

function addParts(scene: Phaser.Scene, parts: PartSpec[]): void {
  for (const p of parts) {
    ORIGINS.set(p.key, { ox: p.ox, oy: p.oy });
    add(scene, p.key, p.w, p.h, p.paint);
  }
}

/** The pieces on each brick's sheet, by the sheet's texture key. */
export const PIECES = new Map<string, readonly Piece[]>();

export const FLAME_FRAMES = 3;
/** 16 frames of a 32 px arrow period: 2 px per frame, a smooth continuous scroll (owner). */
export const BELT_FRAMES = 16;
export const WALL_VARIANTS = 1;
export const FLOOR_VARIANTS = 3;
/** Different looking bricks of a level type (the plain arena has the one). */
export const crateVariants = (type: LevelType): number => (type === 'regular' ? 1 : BRICK_VARIANTS);

/** The main menu's big cadet: the same parts painted 4x larger, so it stays crisp at menu size. */
export const HERO_SCALE = 4;

/**
 * Art the main menu needs, each painted once: the hero cadet's parts in the suit worn (owner, 2026-12-17: the
 * colour you wear from Cosmetics), a big bomb in the bomb colour worn, its digistruct wireframe and the rooftop props.
 * Returns the hero's texture prefix and the bomb's key.
 */
export function registerTitleArt(scene: Phaser.Scene, suit = 0, bomb: BombSkin = 'black'): { prefix: string; bomb: string } {
  const colors = CADET_COLORS[suit] ?? CADET_BLUE;
  const prefix = suit === 0 || !CADET_COLORS[suit] ? 'hero' : `hero${suit}`;
  const shell = bomb === 'black' ? undefined : FX.BOMB_SHELLS[bomb][0];
  const bombKey = shell ? `hero_bomb_${bomb}` : 'hero_bomb';
  // A suit or bomb worn before and changed since: its big textures go (the blue set stays, the default).
  for (const key of scene.textures.getTextureKeys()) {
    if ((/^hero\d_/.test(key) && !key.startsWith(`${prefix}_`)) || (/^hero_bomb_(blue|red|orange|white)$/.test(key) && key !== bombKey)) scene.textures.remove(key);
  }
  if (!scene.textures.exists(`${prefix}_shadow`)) {
    for (const p of cadetParts(prefix, colors)) {
      ORIGINS.set(p.key, { ox: p.ox, oy: p.oy });
      add(scene, p.key, p.w * HERO_SCALE, p.h * HERO_SCALE, (c) => {
        c.scale(HERO_SCALE, HERO_SCALE);
        p.paint(c, p.w, p.h);
      });
    }
  }
  if (!scene.textures.exists(bombKey)) {
    add(scene, bombKey, T * 2, T * 2, (c) => {
      c.scale(2, 2);
      FX.paintBomb(c, 'normal', shell);
    });
  }
  if (!scene.textures.exists('hero_bomb_wire')) {
    add(scene, 'hero_bomb_wire', T * 2, T * 2, (c) => {
      c.scale(2, 2);
      paintBombWire(c, T, hex('#7ff0ff'));
    });
    add(scene, 'title_crates', 320, 300, (c, w, h) => paintCrates(c, w, h));
    add(scene, 'title_pillar', 260, 860, (c, w, h) => paintPillar(c, w, h));
    add(scene, 'title_antenna', 60, 320, (c, w, h) => paintAntenna(c, w, h));
  }
  return { prefix, bomb: bombKey };
}

/** The main menu's backdrop for this screen size (repainted when the size changes; the last one is dropped). */
export function registerTitleBackdrop(scene: Phaser.Scene, w: number, h: number, sunX: number): { far: string; near: string } {
  const far = `title_far_${w}x${h}`;
  const near = `title_near_${w}x${h}`;
  for (const key of scene.textures.getTextureKeys()) {
    if ((key.startsWith('title_far_') && key !== far) || (key.startsWith('title_near_') && key !== near)) scene.textures.remove(key);
  }
  add(scene, far, w, h, (c) => paintTitleFar(c, w, h, sunX));
  add(scene, near, w, h, (c) => paintTitleNear(c, w, h));
  return { far, near };
}

export function registerShared(scene: Phaser.Scene): void {
  CADET_COLORS.forEach((c, i) => addParts(scene, cadetParts(cadetPrefix(i), c)));
  addParts(scene, cadetParts('voidcadet', CADET_VOID));
  for (const k of ROBOT_KINDS) addParts(scene, robotParts(k));
  for (const b of BOSSES) addParts(scene, bossParts(b.kind));
  for (const paint of Object.values(BOSS_ART)) addParts(scene, paint());

  for (const kind of ['normal', 'golden', 'remote', 'golden_remote', 'boss', 'boss_remote'] as const) add(scene, `bomb_${kind}`, T, T, (c) => FX.paintBomb(c, kind));
  // The bomb colours from Cosmetics: bomb_normal_<colour>, bomb_remote_<colour>.
  for (const [skin, [shell, remote]] of Object.entries(FX.BOMB_SHELLS)) {
    add(scene, `bomb_normal_${skin}`, T, T, (c) => FX.paintBomb(c, 'normal', shell));
    add(scene, `bomb_remote_${skin}`, T, T, (c) => FX.paintBomb(c, 'remote', remote));
  }
  add(scene, 'spark', 32, 32, (c) => FX.paintSpark(c));
  add(scene, 'bomb_void', T, T, (c) => FX.paintVoidBomb(c));
  add(scene, 'nuke', 64, 160, (c) => FX.paintNuke(c));
  for (const col of ['fire', 'gold', 'boss', 'echo', 'red', 'blue', 'purple', 'black'] as const) {
    for (let f = 0; f < FLAME_FRAMES; f++) {
      for (const part of ['c', 'arm', 'tip'] as const) add(scene, `flame_${col}_${part}_${f}`, T, T, (c) => FX.paintFlame(c, part, col, f));
    }
  }
  add(scene, 'puff', 64, 64, (c) => FX.paintPuff(c, [255, 255, 255]));
  add(scene, 'smoke', 64, 64, (c) => FX.paintPuff(c, [70, 74, 96]));
  add(scene, 'dot', 24, 24, (c) => FX.paintDot(c, [255, 220, 120], 24));
  add(scene, 'dot_cyan', 24, 24, (c) => FX.paintDot(c, [80, 230, 255], 24));
  add(scene, 'dot_pink', 24, 24, (c) => FX.paintDot(c, [255, 80, 180], 24));
  add(scene, 'dot_lime', 24, 24, (c) => FX.paintDot(c, [160, 255, 80], 24));
  add(scene, 'coin', T, T, (c) => FX.paintCoin(c, false));
  add(scene, 'coin_big', T, T, (c) => FX.paintCoin(c, true));
  for (const tier of [0, 1, 2] as const) for (let v = 0; v < 3; v++) add(scene, `scrap_${tier}_${v}`, T, T, (c) => FX.paintScrap(c, tier, v));
  add(scene, 'portal_open', T, T, (c) => FX.paintPortal(c, true));
  add(scene, 'portal_locked', T, T, (c) => FX.paintPortal(c, false));
  add(scene, 'swirl', T, T, (c) => FX.paintSwirl(c));
  add(scene, 'warn', T, T, (c) => FX.paintWarn(c));
  add(scene, 'target', T, T, (c) => FX.paintTarget(c));
  add(scene, 'asteroid', T, T, (c) => FX.paintAsteroid(c));
  add(scene, 'asteroid_tail', FX.ASTEROID_TAIL.w, FX.ASTEROID_TAIL.h, (c) => FX.paintAsteroidTail(c));
  add(scene, 'beam_red', T, T, (c) => FX.paintBeamSeg(c, [255, 50, 70]));
  add(scene, 'beam_white', T, T, (c) => FX.paintBeamSeg(c, [255, 255, 255]));
  for (const s of ['bolt', 'orb', 'shard', 'goo', 'spark', 'warp', 'hex'] as const) add(scene, `proj_${s}`, 48, 48, (c) => FX.paintProjectile(c, s));
  add(scene, 'fire_tongue', 48, 96, (c, w, h) => FX.paintFireTongue(c, w, h));
  add(scene, 'scorch', T, T, (c) => FX.paintScorch(c));
  add(scene, 'puddle', T, T, (c) => FX.paintPuddle(c));
  add(scene, 'bubble', 24, 24, (c) => FX.paintBubble(c));
  add(scene, 'train_head', T, T + 30, (c) => FX.paintTrainCar(c, true));
  add(scene, 'train_car', T, T + 30, (c) => FX.paintTrainCar(c, false));
  add(scene, 'ring', 128, 128, (c) => FX.paintRing(c));
  add(scene, 'shock', 128, 128, (c) => FX.paintShock(c));
  add(scene, 'pad', T, T, (c) => TL.paintPad(c));
  for (let v = 0; v < 3; v++) add(scene, `toxic_${v}`, Math.round(T * 1.3), Math.round(T * 1.3), (c) => TL.paintToxic(c, v));
  add(scene, 'shadow_blob', 80, 26, (c, w, h) => TL.paintShadowBlob(c, w, h));
  add(scene, 'track_warn', T, T, (c) => TL.paintTrackWarn(c));
  add(scene, 'white', 4, 4, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 4, 4);
  });
  for (const [k, col] of [['chip_steel', [180, 190, 210]], ['chip_dark', [60, 64, 90]], ['chip_gold', [255, 200, 60]]] as const) {
    add(scene, k, 18, 18, (c) => FX.paintChip(c, col));
  }
  for (const id of Object.keys(ICONS) as IconId[]) add(scene, `icon_${id}`, ICON, ICON, (c) => ICONS[id](c, ICON));
  // Power-ups (owner, 2026-12-17): the square panels, and their pictures alone for buttons and small HUD marks.
  for (const id of POWER_ARTS) {
    add(scene, panelKey(id), PANEL, PANEL, (c) => paintPowerPanel(c, PANEL, id));
    add(scene, glyphKey(id), ICON, ICON, (c) => paintPowerGlyph(c, ICON, id));
  }
  for (const t of ['regular', ...SPECIAL_TYPES] as LevelType[]) add(scene, `lt_${t}`, LEVEL_ART, LEVEL_ART, (c) => paintLevelArt(c, t));
}

/** The texture key of a power-up's picture alone: icon_hp, icon_sp_remote... */
export function glyphKey(id: PowerArt): string {
  return (SPECIAL_IDS as readonly string[]).includes(id) ? `icon_sp_${id}` : `icon_${id}`;
}

/** Tiles and backdrop for one level type (painted once, the first time it is needed). */
export function registerTheme(scene: Phaser.Scene, type: LevelType): void {
  const th = THEMES[type];
  for (let v = 0; v < FLOOR_VARIANTS; v++) {
    add(scene, `floor_${type}_a${v}`, T, T, (c) => TL.paintFloor(c, th, false, v));
    add(scene, `floor_${type}_b${v}`, T, T, (c) => TL.paintFloor(c, th, true, v));
  }
  for (let v = 0; v < WALL_VARIANTS; v++) add(scene, `wall_${type}_${v}`, T, T + WALL_RISE, (c) => TL.paintWall(c, th));
  for (let v = 0; v < 2; v++) add(scene, `border_${type}_${v}`, T, T + WALL_RISE, (c) => TL.paintBorder(c, th, v));
  for (let v = 0; v < crateVariants(type); v++) add(scene, `crate_${type}_${v}`, T, T + TL.CRATE_RISE, (c) => TL.paintCrate(c, th, v));
  // The pieces each brick breaks into (view/brickBreak.ts), cut out of its own picture.
  if (type !== 'regular') {
    for (let v = 0; v < crateVariants(type); v++) {
      const key = `pieces_${type}_${v}`;
      if (scene.textures.exists(key)) continue;
      const { sheet, pieces } = cutBrick(type, scene.textures.get(`crate_${type}_${v}`).getSourceImage() as HTMLCanvasElement);
      const tex = scene.textures.addCanvas(key, sheet);
      pieces.forEach((p, k) => tex?.add(String(k), 0, p.sx, p.sy, p.w, p.h));
      PIECES.set(key, pieces);
    }
  }
  if (type === 'quantum') {
    add(scene, 'quantum', T, T + WALL_RISE, (c) => TL.paintQuantum(c, th));
    add(scene, 'quantum_ghost', T, T, (c) => TL.paintQuantumGhost(c, th));
  }
  if (type === 'laser') add(scene, 'emitter', T, T + WALL_RISE, (c) => TL.paintEmitter(c, th));
  if (type === 'conveyor') for (let f = 0; f < BELT_FRAMES; f++) add(scene, `belt_${f}`, T, T, (c) => TL.paintBelt(c, th, f, BELT_FRAMES));
  if (type === 'train') {
    add(scene, 'track', T, T, (c) => TL.paintTrack(c, th));
    add(scene, 'tunnel', T, T + WALL_RISE, (c) => TL.paintTunnel(c, th));
  }
  if (type === 'water') add(scene, 'caustics', 512, 512, (c, w, h) => FX.paintCaustics(c, w, h));
  add(scene, `sky_${type}`, 512, 512, (ctx, w, h) => {
    const r = rng(type.length * 977);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    // The tile repeats, so the gradient mirrors (top and bottom match) and glows wrap across edges.
    g.addColorStop(0, rgba(th.sky0));
    g.addColorStop(0.5, rgba(th.sky1));
    g.addColorStop(1, rgba(th.sky0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 5; k++) {
      const x = r() * w, y = r() * h, rad = 80 + r() * 120, a = 0.12 + r() * 0.1;
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) glow(ctx, x + ox, y + oy, rad, th.nebula, a);
    }
    for (let k = 0; k < 140; k++) {
      ctx.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.8})`;
      const s = r() < 0.08 ? 2.5 : 1.3;
      ctx.fillRect(r() * w, r() * h, s, s);
    }
    for (let k = 0; k < 6; k++) glow(ctx, r() * w, r() * h, 5, hex('#ffffff'), 0.7);
  });
}
