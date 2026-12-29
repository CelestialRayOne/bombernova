// How a brick breaks on each special level type (owner, 2026-12-29: "special destruction animation for breakable walls
// for every level type"). All of them flash as the flame takes them, so a hit reads the same everywhere, last about as
// long as the plain arena's burn, stay about their own tile and are gone in time to see what was under the brick.
import Phaser from 'phaser';
import type { SpecialType } from '../art/blocks';
import { BRICK_RISE } from '../art/blocks';
import { PIECES } from '../art/textures';
import { T } from '../config';

/** Seconds, as the plain arena's burn (WorldView.shatter). */
const TIME = 0.5;
const H = T + BRICK_RISE;
type Img = Phaser.GameObjects.Image;

/** A piece's motion: random numbers of its own, and where it lies from the brick's middle (-1..1). */
interface Bit {
  img: Img;
  /** Its middle, px from the brick's middle. */
  x: number;
  y: number;
  h: number;
  /** Which way it lies from the middle. */
  nx: number;
  ny: number;
  a: number;
  b: number;
  c: number;
  k: number;
}

interface Pose {
  x: number;
  y: number;
  rot?: number;
  sx?: number;
  sy?: number;
  alpha?: number;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** 1 until `from`, then down to 0 at the end. */
const fade = (t: number, from: number) => 1 - clamp((t - from) / (1 - from));
const out = (t: number) => 1 - (1 - t) * (1 - t);

/** Each piece at t (0..1), from where it lay. */
const MOVES: Readonly<Record<SpecialType, (p: Bit, t: number) => Pose>> = {
  // Shatters: sharp splinters thrown out, falling.
  ice: (p, t) => ({
    x: p.x + p.nx * (24 + p.a * 30) * out(t), y: p.y + p.ny * (20 + p.b * 20) * out(t) - 26 * t + 62 * t * t,
    rot: (p.a - 0.5) * 5 * t, sx: 1 - t * 0.35, sy: 1 - t * 0.35, alpha: fade(t, 0.5),
  }),
  // Bursts: planks tumble apart.
  conveyor: (p, t) => ({
    x: p.x + (p.a - 0.5) * 78 * out(t), y: p.y + (p.k < 5 ? (p.k - 2) * 12 : 14) * out(t) - (30 + p.b * 34) * t + 84 * t * t,
    rot: (p.c - 0.5) * 3.4 * t, sx: 1 - t * 0.25, sy: 1 - t * 0.25, alpha: fade(t, 0.6),
  }),
  // Pulled into a point, spinning.
  teleport: (p, t) => {
    const e = t * t;
    const a = e * 4.4;
    const d = 1 - e;
    return { x: (p.x * Math.cos(a) - p.y * Math.sin(a)) * d, y: (p.x * Math.sin(a) + p.y * Math.cos(a)) * d, rot: a, sx: d, sy: d, alpha: fade(t, 0.85) };
  },
  // Glitches: rows jump sideways, then voxels blink out one by one, drifting up.
  quantum: (p, t) => {
    const gone = 0.18 + p.a * 0.72;
    const jump = Math.floor(t * 14);
    const row = Math.floor(p.k / 5);
    const shift = t < 0.55 ? (((jump * 7 + row * 5) % 5) - 2) * 7 * (t < 0.06 ? 0 : 1) : 0;
    const s = clamp((gone + 0.12 - t) / 0.12);
    return { x: p.x + shift, y: p.y - Math.max(0, t - gone + 0.2) * 90 * p.b, sx: s, sy: s, alpha: s > 0 ? 1 : 0 };
  },
  // Cut through, the halves slide apart along the cut and sag, melting.
  laser: (p, t) => {
    const side = p.k ? 1 : -1;
    const slide = out(clamp((t - 0.12) / 0.5));
    const melt = clamp((t - 0.35) / 0.65);
    const sy = 1 - melt * 0.75;
    return { x: p.x + side * 15 * slide, y: p.y + side * 6 * slide + ((1 - sy) * p.h) / 2, sx: 1 + melt * 0.12, sy, alpha: fade(t, 0.6) };
  },
  // Crumbles under water: slow, softly sinking and swaying.
  water: (p, t) => ({
    x: p.x + p.nx * (16 + p.a * 20) * out(t) + Math.sin(t * 7 + p.b * 6) * 5 * t, y: p.y + p.ny * 14 * out(t) + 16 * t * t,
    rot: (p.a - 0.5) * 1.6 * t, sx: 1 - t * 0.6, sy: 1 - t * 0.6, alpha: fade(t, 0.45),
  }),
  // Splits: chunks drift off weightless.
  asteroid: (p, t) => ({
    x: p.x + p.nx * (22 + p.a * 24) * t, y: p.y + p.ny * (18 + p.b * 20) * t - 20 * t,
    rot: (p.a - 0.5) * 1.8 * t, sx: 1 - t * 0.45, sy: 1 - t * 0.45, alpha: fade(t, 0.6),
  }),
  // The cases hop up and tumble away.
  train: (p, t) => ({
    x: p.x + [-34, 38, 6][p.k]! * out(t), y: p.y - [92, 104, 60][p.k]! * t + [104, 116, 88][p.k]! * t * t,
    rot: [-1.5, 1.9, 0.45][p.k]! * t, sx: 1 - t * 0.2, sy: 1 - t * 0.2, alpha: fade(t, 0.62),
  }),
  // The drums are eaten away: they slump into the goo.
  toxic: (p, t) => {
    const m = clamp((t - p.a * 0.18) / 0.72);
    const sy = 1 - m * m * 0.95;
    return { x: p.x + Math.sin(t * 40 + p.k) * 1.6 * (1 - t), y: p.y + ((1 - sy) * p.h) / 2, sx: 1 + m * 0.16, sy, alpha: fade(m, 0.7) };
  },
};

/** Small extras flying off, per type: texture, tint, how many, their spread, lift and pull (px), size, drawn as light. */
interface Specks {
  tex: string;
  tints: number[];
  n: number;
  spread: number;
  up: number;
  fall: number;
  s0: number;
  s1: number;
  add?: boolean;
  spin?: number;
}
const SPECKS: Readonly<Record<SpecialType, readonly Specks[]>> = {
  ice: [
    { tex: 'puff', tints: [0xe8f8ff], n: 4, spread: 38, up: 8, fall: 0, s0: 0.5, s1: 1.2 },
    { tex: 'spark', tints: [0xffffff, 0xbfeeff], n: 6, spread: 58, up: 28, fall: 40, s0: 0.7, s1: 0.1, add: true, spin: 3 },
  ],
  conveyor: [
    { tex: 'puff', tints: [0xc79a6a], n: 4, spread: 40, up: 6, fall: 0, s0: 0.5, s1: 1.2 },
    { tex: 'chip_steel', tints: [0xffffff], n: 5, spread: 66, up: 74, fall: 110, s0: 0.75, s1: 0.6, spin: 9 },
  ],
  teleport: [{ tex: 'dot', tints: [0x7dffd8, 0xff8be4], n: 8, spread: -58, up: 0, fall: 0, s0: 0.9, s1: 0.2, add: true }],
  quantum: [{ tex: 'white', tints: [0x3ee8ff, 0xff3fa4, 0xffd23a], n: 9, spread: 52, up: 46, fall: 0, s0: 2.2, s1: 0.6 }],
  laser: [{ tex: 'dot', tints: [0xffd0a0, 0xff7a3a, 0xff4a4a], n: 9, spread: 56, up: 40, fall: 86, s0: 0.75, s1: 0.15, add: true }],
  water: [
    { tex: 'bubble', tints: [0xffffff], n: 10, spread: 42, up: 74, fall: 0, s0: 0.45, s1: 1.1 },
    { tex: 'puff', tints: [0xffe2a0], n: 3, spread: 26, up: 0, fall: 0, s0: 0.5, s1: 1.3 },
  ],
  asteroid: [
    { tex: 'dot', tints: [0x6ff4ff], n: 8, spread: 60, up: 22, fall: 0, s0: 0.9, s1: 0.2, add: true },
    { tex: 'puff', tints: [0x9a8fae], n: 4, spread: 42, up: 8, fall: 0, s0: 0.5, s1: 1.2 },
  ],
  // Clothes, thrown up and fluttering down.
  train: [{ tex: 'white', tints: [0xffffff, 0x6ad0ff, 0xffd84a, 0xff7ab0, 0x8fe07a], n: 9, spread: 62, up: 96, fall: 96, s0: 3.2, s1: 2.6, spin: 7 }],
  toxic: [
    { tex: 'dot_lime', tints: [0xffffff], n: 7, spread: 44, up: 40, fall: 26, s0: 0.9, s1: 0.3 },
    { tex: 'puff', tints: [0x8fd84a], n: 4, spread: 30, up: 34, fall: 0, s0: 0.4, s1: 1.1 },
  ],
};

/** The light in the middle as it goes: what is left of the flame, or the type's own. */
const HEART: Readonly<Record<SpecialType, number>> = {
  ice: 0xdff6ff, conveyor: 0xffc060, teleport: 0x7dffd8, quantum: 0xff6fc0, laser: 0xff8a5a, water: 0xffe9a8, asteroid: 0x6ff4ff, train: 0xffd070, toxic: 0xb4ff5a,
};

/**
 * Breaks the brick drawn by `brick` (its picture is taken over and destroyed). `burnKey`: the bright glow over a brick
 * that the plain arena's burn uses, for the first flash.
 */
export function breakBrickView(scene: Phaser.Scene, type: SpecialType, brick: Img, burnKey: string): void {
  const cx = brick.x;
  const top = brick.y - H;
  const cy = top + H / 2;
  const depth = brick.depth + 2;
  const sheet = brick.texture.key.replace('crate_', 'pieces_');
  brick.destroy();
  const all: Img[] = [];
  const add = (key: string, frame?: string) => {
    const img = scene.add.image(cx, cy, key, frame).setDepth(depth);
    all.push(img);
    return img;
  };
  // Under the pieces: goo spreading, or a light.
  const puddle = type === 'toxic' ? add('toxic_0').setScale(0.2).setDepth(depth - 0.3) : null;
  const heart = add('puff').setBlendMode(Phaser.BlendModes.ADD).setTint(HEART[type]).setDepth(depth - 0.2);
  const swirl = type === 'teleport' ? add('swirl').setBlendMode(Phaser.BlendModes.ADD).setTint(0x8fffe0) : null;
  const bits: Bit[] = (PIECES.get(sheet) ?? []).map((p, k) => {
    const x = p.cx - T / 2;
    const y = p.cy - H / 2;
    const d = Math.hypot(x, y) || 1;
    return { img: add(sheet, String(k)), x, y, h: p.h, nx: x / d, ny: y / d, a: Math.random(), b: Math.random(), c: Math.random(), k };
  });
  const specks = SPECKS[type].flatMap((s) => Array.from({ length: s.n }, (_, k) => {
    const img = add(s.tex).setTint(s.tints[k % s.tints.length]!).setDepth(depth + 0.2);
    if (s.add) img.setBlendMode(Phaser.BlendModes.ADD);
    const a = Math.random() * Math.PI * 2;
    return { s, img, dx: Math.cos(a), dy: Math.sin(a) * 0.7, v: 0.5 + Math.random() * 0.5, r: Math.random() - 0.5, flat: 0.5 + Math.random() * 0.5 };
  }));
  // The cut across the glass.
  const cut = type === 'laser' ? add('white').setTint(0xffe6d0).setBlendMode(Phaser.BlendModes.ADD).setRotation(-0.43).setDepth(depth + 0.3) : null;
  const flash = add(burnKey).setDepth(depth + 0.4);

  const pose = (t: number) => {
    for (const p of bits) {
      const q = MOVES[type](p, t);
      p.img.setPosition(cx + q.x, cy + q.y).setRotation(q.rot ?? 0).setScale(q.sx ?? 1, q.sy ?? 1).setAlpha(q.alpha ?? 1);
      // The goo stains the drums.
      if (type === 'toxic') p.img.setTint(Phaser.Display.Color.GetColor(255 - 110 * t, 255, 255 - 170 * t));
    }
    for (const g of specks) {
      const e = out(t);
      // Those pulled in start outside and end in the middle.
      const d = g.s.spread < 0 ? -g.s.spread * (1 - t * t) : g.s.spread * e;
      const s = g.s.s0 + (g.s.s1 - g.s.s0) * t;
      g.img.setPosition(cx + g.dx * d * g.v, cy + g.dy * d * g.v - g.s.up * g.v * t + g.s.fall * t * t)
        .setScale(type === 'train' ? s * (0.6 + 0.4 * Math.abs(Math.cos(t * 12 * g.flat))) : s, type === 'train' ? s * g.flat : s)
        .setRotation((g.s.spin ?? 0) * g.r * 2 * t).setAlpha((g.s.tex === 'puff' ? 0.55 : 1) * fade(t, g.s.tex === 'puff' ? 0.1 : 0.55));
    }
    heart.setScale(type === 'teleport' ? 0.6 + t * 1.3 : 1.7 - t * 0.6).setAlpha(type === 'teleport' ? 0.8 * fade(t, 0.75) * t + 0.1 : 0.6 * (1 - t) * (1 - t));
    swirl?.setRotation(t * 11).setScale(1.25 * (1 - t * t)).setAlpha(0.9 * fade(t, 0.8));
    puddle?.setScale(0.25 + 0.55 * out(t)).setAlpha(0.85 * fade(t, 0.55)).setPosition(cx, cy + 14);
    cut?.setScale(30 * out(clamp(t / 0.16)), 1.4 * (1 - clamp((t - 0.1) / 0.35))).setAlpha(t < 0.5 ? 1 : 0);
    flash.setAlpha(0.95 * (1 - clamp(t / 0.24)) ** 1.5);
  };
  pose(0);
  scene.tweens.addCounter({
    from: 0, to: 1, duration: TIME * 1000,
    onUpdate: (tw) => pose(tw.getValue() ?? 0),
    onComplete: () => {
      for (const i of all) i.destroy();
    },
  });
}
