// Each level type's own bricks and solid walls (owner, 2026-12-29: "make them more distinct"; before, one steel and one
// brick design in every type's colours). What stays the same everywhere, so nobody has to learn it again (visibility
// comes first, owner): what breaks is lower, inset from its tile and in a bright colour; what doesn't is taller, fills its
// tile, and is grey, dark and heavy. The plain arena keeps its bricks and steel (tiles.ts).
import type { LevelType } from '../../core/types';
import { T, WALL_RISE } from '../config';
import {
  type C2D, type RGB, at, chamfer, ellipse, fillLine, glow, hex, hgrad, lgrad, radial, rgba, rivet, rng, rr, shade, shine, star, stripes, vgrad,
} from './paint';

const R = WALL_RISE;
/** A brick's rise: lower than a wall's. */
export const BRICK_RISE = Math.round(R * 0.8);
/** Different looking bricks of each special type. */
export const BRICK_VARIANTS = 3;
const INK = 'rgba(6,8,22,0.95)';

export type SpecialType = Exclude<LevelType, 'regular'>;

function poly(ctx: C2D, pts: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

function line(ctx: C2D, pts: readonly (readonly [number, number])[], style: string, width: number): void {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** Clip to the current path while painting. */
function inside(ctx: C2D, fn: () => void): void {
  ctx.save();
  ctx.clip();
  fn();
  ctx.restore();
}

/** A solid wall's body: a full-tile top face and its tall dark front. */
function solidBody(ctx: C2D, top: RGB, front: RGB, corner = 8): void {
  rr(ctx, 1, T - 14, T - 2, R + 13, 5);
  fillLine(ctx, vgrad(ctx, T - 8, T + R, [[0, front], [1, shade(front, -0.5)]]), INK, 3);
  chamfer(ctx, 1.5, 1.5, T - 3, T - 3, corner);
  fillLine(ctx, lgrad(ctx, 0, 0, T, T, [[0, shade(top, 0.2)], [1, shade(top, -0.25)]]), INK, 3);
}

/** A brick's body: inset, lower. */
function brickBody(ctx: C2D, top: RGB, front: RGB, corner = 6): void {
  rr(ctx, 5, T - 16, T - 10, BRICK_RISE + 14, corner);
  fillLine(ctx, vgrad(ctx, T - 10, T + BRICK_RISE, [[0, front], [1, shade(front, -0.4)]]), INK, 3);
  rr(ctx, 5, 6, T - 10, T - 14, corner);
  fillLine(ctx, lgrad(ctx, 0, 0, T, T, [[0, shade(top, 0.22)], [1, shade(top, -0.18)]]), INK, 3);
}

// ---- What breaks -------------------------------------------------------------------------------------------

const BRICKS: Readonly<Record<SpecialType, (ctx: C2D, v: number) => void>> = {
  /** A block of deep blue ice with something bright frozen in its heart, frost on its edges. */
  ice(ctx, v) {
    const r = rng(40 + v);
    brickBody(ctx, hex('#2f86ea'), hex('#1b55b8'), 9);
    rr(ctx, 6.5, 7.5, T - 13, T - 17, 8);
    inside(ctx, () => {
      ctx.fillStyle = radial(ctx, 48, 46, 4, 52, [[0, hex('#8fe0ff'), 0.75], [1, hex('#2f86ea'), 0]]);
      ctx.fillRect(0, 0, T, T);
      // Frozen inside: a bright crystal.
      const c = [hex('#ff5fae'), hex('#ffd23a'), hex('#c06bff')][v % 3]!;
      glow(ctx, 48, 47, 30, c, 0.6);
      at(ctx, 48, 47, (r() - 0.5) * 0.9, 1, 1, () => {
        poly(ctx, [[0, -20], [11, -6], [8, 15], [-7, 17], [-12, -4]]);
        fillLine(ctx, lgrad(ctx, -10, -18, 10, 18, [[0, shade(c, 0.45)], [1, shade(c, -0.2)]]), rgba(shade(c, -0.6), 0.8), 2);
        poly(ctx, [[0, -20], [2, 2], [-7, 17], [-12, -4]]);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fill();
      });
      // Ice over it: facets and long cracks.
      poly(ctx, [[6, 6], [46, 6], [22, 44], [6, 56]]);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fill();
      poly(ctx, [[90, 90], [90, 50], [66, 88]]);
      ctx.fillStyle = 'rgba(200,240,255,0.22)';
      ctx.fill();
      for (let k = 0; k < 3; k++) {
        const x = 16 + r() * 64;
        const y = 14 + r() * 58;
        line(ctx, [[x, y], [x + 8 + r() * 10, y + 7], [x + 14 + r() * 12, y + 20]], 'rgba(235,250,255,0.75)', 1.6);
      }
    });
    // Frost along the top edges.
    ctx.strokeStyle = 'rgba(244,252,255,0.95)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(10, 60);
    ctx.lineTo(10, 16);
    ctx.quadraticCurveTo(10, 11, 16, 11);
    ctx.lineTo(74, 11);
    ctx.stroke();
    ctx.lineCap = 'butt';
    // Icicles over the front.
    for (let k = 0; k < 7; k++) {
      const x = 11 + k * 11.5;
      const h = 7 + r() * 11;
      poly(ctx, [[x - 5, T - 9], [x + 5, T - 9], [x + (r() - 0.5) * 3, T - 9 + h]]);
      ctx.fillStyle = 'rgba(222,246,255,0.92)';
      ctx.fill();
    }
  },

  /** A wooden cargo crate: planks, a cross brace or a strap, a stencilled mark. */
  conveyor(ctx, v) {
    const wood = hex('#e59a45');
    const r = rng(70 + v);
    brickBody(ctx, shade(wood, -0.45), shade(wood, -0.5), 3);
    // Front planks.
    for (let k = 0; k < 4; k++) {
      rr(ctx, 8 + k * 20.3, T - 6, 19, BRICK_RISE + 1, 1.5);
      ctx.fillStyle = rgba(shade(wood, -0.28 - r() * 0.12));
      ctx.fill();
    }
    // Top planks.
    for (let k = 0; k < 5; k++) {
      const y = 9 + k * 15.4;
      const c = shade(wood, (r() - 0.5) * 0.22);
      rr(ctx, 8, y, T - 16, 14, 1.5);
      ctx.fillStyle = lgrad(ctx, 0, y, 0, y + 14, [[0, shade(c, 0.16)], [1, shade(c, -0.1)]]);
      ctx.fill();
      for (let g = 0; g < 3; g++) line(ctx, [[12 + r() * 20, y + 3 + g * 4], [50 + r() * 34, y + 3 + g * 4 + (r() - 0.5) * 2]], rgba(shade(wood, -0.4), 0.4), 1);
    }
    const frame = (x: number, y: number, w: number, h: number) => {
      rr(ctx, x, y, w, h, 2);
      fillLine(ctx, lgrad(ctx, x, y, x + w, y + h, [[0, shade(wood, 0.25)], [1, shade(wood, -0.12)]]), rgba(shade(wood, -0.7), 0.9), 2);
    };
    if (v !== 1) {
      // A diagonal brace.
      ctx.save();
      rr(ctx, 7, 8, T - 14, T - 18, 2);
      ctx.clip();
      at(ctx, 48, 47, v ? -0.72 : 0.72, 1, 1, () => frame(-60, -6.5, 120, 13));
      ctx.restore();
    } else {
      // A blue strap, over the front too.
      ctx.fillStyle = '#2aa7f2';
      ctx.fillRect(40, 8, 16, T - 14);
      ctx.fillStyle = '#176ea8';
      ctx.fillRect(40, T - 8, 16, BRICK_RISE + 3);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(42, 8, 3, T - 16);
      rr(ctx, 36, 38, 24, 18, 3);
      fillLine(ctx, lgrad(ctx, 0, 38, 0, 56, [[0, [235, 240, 248]], [1, [130, 140, 160]]]), INK, 2);
    }
    frame(6, 7, 11, T - 16);
    frame(T - 17, 7, 11, T - 16);
    frame(6, 7, T - 12, 11);
    frame(6, T - 20, T - 12, 11);
    for (const [x, y] of [[11.5, 12.5], [T - 11.5, 12.5], [11.5, T - 14.5], [T - 11.5, T - 14.5]] as const) rivet(ctx, x, y, 2.6, [170, 176, 190]);
  },

  /** Rune crystals growing out of a dark base, green and glowing. */
  teleport(ctx, v) {
    const c = hex('#36f0b4');
    brickBody(ctx, hex('#1d6a6a'), hex('#123f4c'), 12);
    glow(ctx, 48, 50, 46, c, 0.55);
    const gem = (x: number, y: number, w: number, h: number, lean: number, k: number) => at(ctx, x, y, lean, 1, 1, () => {
      const col = shade(c, k);
      poly(ctx, [[0, -h], [w, -h * 0.68], [w * 0.8, 0], [-w * 0.8, 0], [-w, -h * 0.68]]);
      fillLine(ctx, vgrad(ctx, -h, 0, [[0, shade(col, 0.5)], [0.5, col], [1, shade(col, -0.45)]]), INK, 2.5);
      poly(ctx, [[0, -h], [w * 0.15, -h * 0.55], [0, 0], [-w * 0.8, 0], [-w, -h * 0.68]]);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fill();
    });
    const lean = v === 1 ? -1 : 1;
    gem(48 - 25 * lean, 62, 11, 38, -0.42 * lean, -0.15);
    gem(48 + 26 * lean, 64, 11, 42, 0.36 * lean, -0.1);
    gem(48 + 4 * lean, 78, 18, 68, 0.05 * lean, 0.05);
    gem(48 - 17 * lean, 86, 12, 38, -0.2 * lean, 0.12);
    gem(48 + 22 * lean, 88, 11, 32, 0.24 * lean, 0.1);
    // The rune cut into the front.
    glow(ctx, 48, T + 9, 22, c, 0.75);
    const y = T + 1;
    const runes: [number, number][][] = [
      [[36, y + 12], [42, y], [48, y + 12], [54, y], [60, y + 12]],
      [[38, y], [48, y + 7], [38, y + 14], [58, y + 14], [48, y + 7], [58, y]],
      [[36, y + 7], [48, y], [60, y + 7], [48, y + 14], [36, y + 7]],
    ];
    line(ctx, runes[v % 3]!, 'rgba(214,255,240,0.98)', 2.6);
  },

  /** A cube of golden voxels, a few of them out of place. */
  quantum(ctx, v) {
    const c = hex('#ffc92e');
    const r = rng(90 + v * 3);
    const s = 20.5;
    rr(ctx, 5, 8, T - 10, T + BRICK_RISE - 12, 3);
    fillLine(ctx, rgba(shade(c, -0.75)), INK, 3);
    for (let k = 0; k < 4; k++) {
      const x = 7 + k * s;
      ctx.fillStyle = rgba(shade(c, -0.38 - r() * 0.2));
      ctx.fillRect(x + 1, T - 8, s - 2, BRICK_RISE + 2);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x + 1, T - 8, s - 2, 2);
    }
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const px = 7 + x * s;
        const py = 10 + y * 19.5;
        const roll = r();
        if (roll < 0.1) {
          // Gone: you see down into it.
          ctx.fillStyle = 'rgba(40,16,60,0.95)';
          ctx.fillRect(px + 1, py + 1, s - 2, 17.5);
          ctx.fillStyle = 'rgba(255,63,164,0.8)';
          ctx.fillRect(px + 3, py + 13, s - 6, 2);
          continue;
        }
        const up = roll > 0.72 ? 5 : 0;
        const col = roll > 0.96 ? hex('#3ee8ff') : roll > 0.92 ? hex('#ff5fb4') : shade(c, (r() - 0.45) * 0.3);
        if (up) {
          ctx.fillStyle = rgba(shade(col, -0.5));
          ctx.fillRect(px + 1, py + 12, s - 2, 7);
        }
        ctx.fillStyle = lgrad(ctx, px, py - up, px + s, py + 18 - up, [[0, shade(col, 0.35)], [1, shade(col, -0.12)]]);
        ctx.fillRect(px + 1, py + 1 - up, s - 2, 17);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(px + 1, py + 1 - up, s - 2, 2);
      }
    }
  },

  /** A block of cyan mirror glass in a thin frame, a hard reflection across it. */
  laser(ctx, v) {
    const c = hex('#38c8ff');
    brickBody(ctx, hex('#dff6ff'), hex('#1a6f9c'), 5);
    rr(ctx, 11, 12, T - 22, T - 26, 3);
    fillLine(ctx, lgrad(ctx, 8, 8, 88, 88, [[0, shade(c, 0.5)], [0.45, c], [1, shade(c, -0.5)]]), rgba(shade(c, -0.65), 0.95), 2);
    inside(ctx, () => {
      const cx = [48, 40, 57][v % 3]!;
      const cy = [46, 54, 42][v % 3]!;
      // Facets around an off-centre point.
      const rim: [number, number][] = [[11, 12], [48, 12], [85, 12], [85, 47], [85, 82], [48, 82], [11, 82], [11, 47]];
      const lit = [0.42, 0.12, -0.08, -0.35, -0.5, -0.28, 0.02, 0.28];
      rim.forEach((p, k) => {
        const q = rim[(k + 1) % rim.length]!;
        poly(ctx, [[cx, cy], p, q]);
        ctx.fillStyle = rgba(shade(c, lit[k]!), 0.9);
        ctx.fill();
        line(ctx, [[cx, cy], p], 'rgba(230,250,255,0.5)', 1.2);
      });
      poly(ctx, [[14, 60], [60, 8], [74, 8], [14, 76]]);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fill();
      poly(ctx, [[36, 84], [88, 26], [88, 33], [44, 84]]);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fill();
    });
    ctx.fillStyle = hgrad(ctx, 8, T - 8, [[0, shade(c, 0.3)], [0.3, shade(c, -0.2)], [0.42, [235, 252, 255]], [0.5, shade(c, -0.1)], [1, shade(c, -0.55)]]);
    ctx.fillRect(10, T - 4, T - 20, BRICK_RISE - 4);
  },

  /** A lump of golden reef with coral and a shell on it. */
  water(ctx, v) {
    const c = hex('#ffcf4a');
    const r = rng(120 + v * 5);
    brickBody(ctx, c, shade(c, -0.42), 20);
    // Holes in the reef.
    for (let k = 0; k < 9; k++) {
      ellipse(ctx, 16 + r() * 64, 18 + r() * 58, 3 + r() * 3, 2.4 + r() * 2);
      ctx.fillStyle = rgba(shade(c, -0.5), 0.75);
      ctx.fill();
    }
    for (let k = 0; k < 5; k++) {
      ellipse(ctx, 16 + k * 16, T + 4 + r() * 8, 3, 2.5);
      ctx.fillStyle = rgba(shade(c, -0.68), 0.7);
      ctx.fill();
    }
    // Branching coral.
    const coral = (x: number, y: number, s: number, col: RGB) => {
      const arms: [number, number][][] = [
        [[0, 0], [0, -30]], [[0, -10], [-13, -20], [-14, -32]], [[0, -14], [12, -23], [13, -36]], [[-9, -17], [-21, -19], [-23, -27]], [[8, -20], [20, -22], [23, -29]],
      ];
      for (const [w, style] of [[12, INK], [7.5, rgba(col)], [2.4, rgba(shade(col, 0.5), 0.85)]] as const) {
        for (const a of arms) line(ctx, a.map(([ax, ay]) => [x + ax * s, y + ay * s] as const), style, w * s);
      }
    };
    const cols = [hex('#ff4f86'), hex('#ff6a3c'), hex('#c95bff')];
    coral(v === 1 ? 62 : 36, 70, 1.15, cols[v % 3]!);
    // A scallop shell.
    at(ctx, v === 1 ? 30 : 69, v === 2 ? 34 : 64, 0.3 - v * 0.3, 1, 1, () => {
      ctx.beginPath();
      ctx.moveTo(0, 13);
      ctx.bezierCurveTo(-24, 4, -16, -15, 0, -14);
      ctx.bezierCurveTo(16, -15, 24, 4, 0, 13);
      fillLine(ctx, radial(ctx, 0, 10, 2, 28, [[0, [255, 170, 160]], [1, [255, 244, 232]]]), INK, 2.5);
      for (let k = -2; k <= 2; k++) line(ctx, [[0, 11], [k * 6, -10 + Math.abs(k) * 3]], 'rgba(214,110,110,0.8)', 1.6);
    });
  },

  /** A dark lump of rock split by glowing ore. */
  asteroid(ctx, v) {
    const r = rng(150 + v * 7);
    const rock = hex('#6a4a58');
    const ore = hex('#3df0ff');
    rr(ctx, 5, T - 24, T - 10, BRICK_RISE + 22, 14);
    fillLine(ctx, vgrad(ctx, T - 10, T + BRICK_RISE, [[0, shade(rock, -0.25)], [1, shade(rock, -0.6)]]), INK, 3);
    const rim: [number, number][] = [[18, 8], [50, 5], [78, 11], [91, 34], [89, 66], [74, 86], [40, 89], [14, 80], [5, 52], [7, 26]];
    poly(ctx, rim);
    fillLine(ctx, lgrad(ctx, 0, 0, T, T, [[0, shade(rock, 0.3)], [1, shade(rock, -0.25)]]), INK, 3);
    // Facets.
    rim.forEach((p, k) => {
      if (k % 2) return;
      const q = rim[(k + 1) % rim.length]!;
      poly(ctx, [p, q, [48 + (r() - 0.5) * 20, 46 + (r() - 0.5) * 20]]);
      ctx.fillStyle = k < 4 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,10,0.16)';
      ctx.fill();
    });
    glow(ctx, 48, 48, 44, ore, 0.4);
    // Ore crystals bedded in it.
    const spots: [number, number, number][] = [[34, 36, 15], [62, 56, 17], [64, 25, 9], [30, 66, 10]];
    spots.forEach(([x, y, s], k) => at(ctx, x + (r() - 0.5) * 8, y + (r() - 0.5) * 6, r() * 3, 1, 1, () => {
      glow(ctx, 0, 0, s * 1.8, ore, 0.55);
      poly(ctx, [[-s, -s * 0.2], [-s * 0.2, -s * 0.8], [s * 0.9, -s * 0.4], [s * 0.7, s * 0.5], [-s * 0.4, s * 0.7]]);
      fillLine(ctx, lgrad(ctx, -s, -s, s, s, [[0, [225, 255, 255]], [0.45, ore], [1, shade(ore, -0.45)]]), INK, 2.5);
      poly(ctx, [[-s, -s * 0.2], [-s * 0.2, -s * 0.8], [s * 0.1, 0]]);
      ctx.fillStyle = `rgba(255,255,255,${k % 2 ? 0.35 : 0.5})`;
      ctx.fill();
    }));
    // A vein down the front.
    line(ctx, [[24, T - 4], [34, T + 5], [30, T + 12], [42, T + 18]], rgba(ore, 0.95), 3);
    line(ctx, [[62, T - 2], [58, T + 7], [70, T + 14]], rgba(ore, 0.8), 2.4);
  },

  /** A pile of suitcases left on the platform. */
  train(ctx, v) {
    const cols = [[hex('#ff4a5e'), hex('#ffb52e'), hex('#9b5bff')], [hex('#ff8a2a'), hex('#ff4f9a'), hex('#22c8b4')], [hex('#c44dff'), hex('#ff5148'), hex('#ffc93c')]][v % 3]!;
    const bag = (x: number, y: number, w: number, h: number, rise: number, c: RGB, straps: boolean) => {
      rr(ctx, x, y + h - 10, w, rise + 10, 5);
      fillLine(ctx, vgrad(ctx, y + h - 4, y + h + rise, [[0, shade(c, -0.28)], [1, shade(c, -0.58)]]), INK, 3);
      rr(ctx, x, y, w, h, 8);
      fillLine(ctx, lgrad(ctx, x, y, x + w, y + h, [[0, shade(c, 0.25)], [1, shade(c, -0.15)]]), INK, 3);
      rr(ctx, x + 5, y + 5, w - 10, h - 10, 5);
      ctx.strokeStyle = rgba(shade(c, -0.35), 0.8);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      if (straps) {
        for (const sx of [x + w * 0.24, x + w * 0.76 - 6]) {
          ctx.fillStyle = '#4a2c1c';
          ctx.fillRect(sx, y + 1.5, 6, h - 3);
          ctx.fillStyle = '#ffdf8a';
          ctx.fillRect(sx - 1, y + h * 0.4, 8, 6);
        }
      } else {
        // Metal corners.
        for (const [cx, cy] of [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]] as const) rivet(ctx, cx, cy, 3.4, [205, 212, 226]);
      }
      // Handle on the front.
      rr(ctx, x + w / 2 - 10, y + h + 1, 20, 7, 3.5);
      ctx.strokeStyle = '#1b1420';
      ctx.lineWidth = 3;
      ctx.stroke();
    };
    bag(5, 6, 50, 40, 10, cols[1]!, false);
    bag(50, 8, 41, 44, 10, cols[2]!, true);
    bag(6, 42, T - 12, 49, BRICK_RISE + 4, cols[0]!, true);
    // A travel sticker.
    star(ctx, 48, 65, 5, 11);
    fillLine(ctx, '#fff6d8', rgba([90, 30, 40], 0.8), 1.5);
  },

  /** Four drums of waste, yellow with a black hazard sign, one of them leaking. */
  toxic(ctx, v) {
    const c = hex('#ffc21f');
    rr(ctx, 6, T - 20, T - 12, BRICK_RISE + 17, 8);
    ctx.fillStyle = 'rgba(8,12,6,0.85)';
    ctx.fill();
    const drum = (x: number, y: number, rise: number, col: RGB, sign: boolean) => {
      const rx = 21.5;
      const ry = 20;
      ctx.beginPath();
      ctx.moveTo(x - rx, y);
      ctx.lineTo(x - rx, y + rise);
      ctx.ellipse(x, y + rise, rx, ry * 0.8, 0, Math.PI, 0, true);
      ctx.lineTo(x + rx, y);
      ctx.closePath();
      fillLine(ctx, hgrad(ctx, x - rx, x + rx, [[0, shade(col, -0.45)], [0.3, shade(col, -0.05)], [1, shade(col, -0.6)]]), INK, 3);
      ellipse(ctx, x, y, rx, ry);
      fillLine(ctx, lgrad(ctx, x - rx, y - ry, x + rx, y + ry, [[0, shade(col, 0.35)], [1, shade(col, -0.2)]]), INK, 3);
      ellipse(ctx, x, y, rx - 5, ry - 5);
      fillLine(ctx, lgrad(ctx, x - rx, y - ry, x + rx, y + ry, [[0, shade(col, -0.12)], [1, shade(col, 0.12)]]), rgba(shade(col, -0.5), 0.9), 1.8);
      if (sign) {
        ctx.fillStyle = '#1a1410';
        for (let k = 0; k < 3; k++) {
          const a = -Math.PI / 2 + (k * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a - 0.5) * 4, y + Math.sin(a - 0.5) * 4);
          ctx.arc(x, y, 12, a - 0.5, a + 0.5);
          ctx.lineTo(x + Math.cos(a + 0.5) * 4, y + Math.sin(a + 0.5) * 4);
          ctx.closePath();
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(x, y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ellipse(ctx, x + 6, y - 5, 4, 3.4);
        fillLine(ctx, '#3a2c18', INK, 1.5);
      }
    };
    const pink = hex('#ff6aa8');
    drum(27, 27, 10, v === 1 ? pink : c, v !== 0);
    drum(69, 27, 10, v === 2 ? pink : c, v === 0);
    drum(27, 69, BRICK_RISE + 1, v === 2 ? shade(c, 0.05) : c, v !== 1);
    drum(69, 69, BRICK_RISE + 1, v === 0 ? pink : c, v === 1);
    // The leak.
    const lx = v === 1 ? 20 : 74;
    glow(ctx, lx, T + 2, 16, hex('#9bff4a'), 0.7);
    ctx.beginPath();
    ctx.moveTo(lx - 6, T - 14);
    ctx.quadraticCurveTo(lx - 7, T + 2, lx - 4, T + 11);
    ctx.quadraticCurveTo(lx, T + 18, lx + 4, T + 8);
    ctx.quadraticCurveTo(lx + 8, T - 2, lx + 6, T - 14);
    ctx.closePath();
    fillLine(ctx, '#a6ff45', 'rgba(24,60,10,0.9)', 2);
  },
};

export function paintBrick(ctx: C2D, type: SpecialType, variant: number): void {
  BRICKS[type](ctx, variant);
}

// ---- What doesn't --------------------------------------------------------------------------------------------

const SOLIDS: Readonly<Record<SpecialType, (ctx: C2D) => void>> = {
  /** Glacier rock round a bolted steel core, under a cap of snow. */
  ice(ctx) {
    const rock = hex('#4a5a7a');
    solidBody(ctx, rock, shade(rock, -0.3), 14);
    for (const [x, d] of [[14, 0.1], [40, -0.15], [66, 0.05]] as const) {
      poly(ctx, [[x, T - 4], [x + 20, T - 4], [x + 13, T + R - 5], [x + 5, T + R - 5]]);
      ctx.fillStyle = rgba(shade(rock, d - 0.25), 0.85);
      ctx.fill();
    }
    // Snow round the rim.
    ctx.beginPath();
    ctx.moveTo(15, 3);
    ctx.lineTo(T - 15, 3);
    ctx.lineTo(T - 3, 15);
    ctx.lineTo(T - 3, T - 12);
    ctx.quadraticCurveTo(T - 12, T + 4, T - 21, T - 6);
    ctx.quadraticCurveTo(T - 34, T + 9, T - 46, T - 5);
    ctx.quadraticCurveTo(38, T + 3, 28, T - 7);
    ctx.quadraticCurveTo(14, T + 7, 3, T - 12);
    ctx.lineTo(3, 15);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, T, T, [[0, [250, 253, 255]], [1, [172, 198, 228]]]), 'rgba(70,100,150,0.7)', 2);
    chamfer(ctx, 16, 15, T - 32, T - 34, 12);
    fillLine(ctx, lgrad(ctx, 16, 15, 80, 78, [[0, shade(rock, -0.1)], [1, shade(rock, -0.45)]]), INK, 2.5);
    chamfer(ctx, 24, 23, T - 48, T - 50, 8);
    fillLine(ctx, lgrad(ctx, 24, 23, 72, 70, [[0, [158, 172, 198]], [1, [84, 96, 124]]]), INK, 2.5);
    for (const [x, y] of [[31, 30], [T - 31, 30], [31, T - 34], [T - 31, T - 34]] as const) rivet(ctx, x, y, 3.4, [150, 162, 188]);
    ellipse(ctx, 48, 46, 9, 8);
    fillLine(ctx, rgba([70, 82, 110]), INK, 2);
    shine(ctx, 40, 34, 10, 3, 0.35);
  },

  /** A machine press: hazard striped edges round a great steel piston. */
  conveyor(ctx) {
    const st = hex('#6f7480');
    solidBody(ctx, st, shade(st, -0.4), 6);
    stripes(ctx, 4, T + R * 0.45, T - 8, 10, [26, 24, 26], [232, 172, 30], 9);
    chamfer(ctx, 7, 7, T - 14, T - 14, 5);
    inside(ctx, () => stripes(ctx, 7, 7, T - 14, T - 14, [32, 30, 34], [214, 158, 32], 10));
    chamfer(ctx, 15, 15, T - 30, T - 30, 6);
    fillLine(ctx, lgrad(ctx, 15, 15, 81, 81, [[0, shade(st, -0.05)], [1, shade(st, -0.45)]]), INK, 2.5);
    ellipse(ctx, 48, 51, 27, 25);
    fillLine(ctx, rgba(shade(st, -0.65)), INK, 2.5);
    ellipse(ctx, 48, 47, 25, 23);
    fillLine(ctx, lgrad(ctx, 24, 24, 72, 70, [[0, [222, 226, 234]], [0.5, [140, 146, 160]], [1, [82, 88, 102]]]), INK, 2.5);
    ellipse(ctx, 48, 47, 15, 13.5);
    fillLine(ctx, lgrad(ctx, 34, 34, 62, 60, [[0, [104, 110, 124]], [1, [176, 182, 196]]]), INK, 2);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;
      rivet(ctx, 48 + Math.cos(a) * 20, 47 + Math.sin(a) * 18.4, 2.4, [150, 156, 170]);
    }
  },

  /** A stepped obelisk of dark stone, gold in its seams, seen from above. */
  teleport(ctx) {
    const st = hex('#6b5f8c');
    const gold = hex('#e2b65a');
    solidBody(ctx, st, shade(st, -0.45), 4);
    for (const x of [16, 40, 64]) {
      rr(ctx, x, T + 2, 16, R - 9, 1);
      ctx.strokeStyle = rgba(gold, 0.55);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // Four faces rising to a point.
    const c: [number, number] = [48, 44];
    const q: [number, number][] = [[12, 11], [T - 12, 11], [T - 12, T - 13], [12, T - 13]];
    [0.12, -0.32, -0.55, -0.12].forEach((k, n) => {
      poly(ctx, [q[n]!, q[(n + 1) % 4]!, c]);
      fillLine(ctx, rgba(shade(st, k)), INK, 2);
    });
    for (const f of [1, 0.62]) {
      poly(ctx, q.map(([x, y]) => [c[0] + (x - c[0]) * f, c[1] + (y - c[1]) * f] as const));
      ctx.strokeStyle = rgba(gold, f === 1 ? 0.95 : 0.7);
      ctx.lineWidth = f === 1 ? 3 : 2.2;
      ctx.stroke();
    }
    poly(ctx, q.map(([x, y]) => [c[0] + (x - c[0]) * 0.24, c[1] + (y - c[1]) * 0.24] as const));
    fillLine(ctx, lgrad(ctx, 40, 36, 56, 52, [[0, shade(gold, 0.5)], [1, shade(gold, -0.3)]]), INK, 2);
  },

  /** A containment pylon: a dark block round a coil with a cold blue light. */
  quantum(ctx) {
    const st = hex('#8ea2c4');
    solidBody(ctx, st, shade(st, -0.45), 20);
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(10,16,34,0.8)' : rgba(shade(st, -0.12), 0.9);
      ctx.fillRect(8, T + 1 + k * 6, T - 16, 4);
    }
    chamfer(ctx, 9, 9, T - 18, T - 18, 17);
    fillLine(ctx, lgrad(ctx, 9, 9, 87, 87, [[0, shade(st, -0.25)], [1, shade(st, -0.5)]]), INK, 2.5);
    for (const [rad, k] of [[33, 0.25], [25, 0], [17, -0.15]] as const) {
      ellipse(ctx, 48, 47, rad, rad * 0.94);
      fillLine(ctx, lgrad(ctx, 48 - rad, 47 - rad, 48 + rad, 47 + rad, [[0, shade(st, k + 0.3)], [1, shade(st, k - 0.4)]]), INK, 2.5);
    }
    glow(ctx, 48, 47, 24, [90, 190, 255], 0.4);
    ellipse(ctx, 48, 47, 8, 7.4);
    fillLine(ctx, radial(ctx, 46, 45, 0, 9, [[0, [235, 250, 255]], [1, [60, 140, 220]]]), INK, 2);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      at(ctx, 48 + Math.cos(a) * 34, 47 + Math.sin(a) * 33, a, 1, 1, () => {
        rr(ctx, -9, -6, 18, 12, 2);
        fillLine(ctx, rgba(shade(st, 0.2)), INK, 2);
      });
    }
  },

  /** A heat sink: black fins in a heavy frame, copper pipes through them. */
  laser(ctx) {
    const st = hex('#959aac');
    solidBody(ctx, st, shade(st, -0.5), 6);
    for (let x = 9; x < T - 10; x += 9) {
      ctx.fillStyle = 'rgba(8,8,16,0.75)';
      ctx.fillRect(x, T + 1, 4, R - 6);
    }
    rr(ctx, 10, 10, T - 20, T - 21, 3);
    fillLine(ctx, '#0d0e16', INK, 2);
    for (let x = 14; x < T - 14; x += 9.6) {
      ctx.fillStyle = hgrad(ctx, x, x + 6, [[0, shade(st, 0.32)], [0.4, shade(st, -0.05)], [1, shade(st, -0.5)]]);
      ctx.fillRect(x, 13, 6, T - 27);
    }
    for (const y of [30, 62]) {
      rr(ctx, 6, y - 4.5, T - 12, 9, 4.5);
      fillLine(ctx, vgrad(ctx, y - 5, y + 5, [[0, [240, 178, 130]], [0.5, [176, 104, 66]], [1, [92, 48, 34]]]), INK, 2);
    }
    for (const [x, y] of [[9, 9], [T - 9, 9], [9, T - 10], [T - 9, T - 10]] as const) rivet(ctx, x, y, 3.2, shade(st, 0.2));
  },

  /** The stump of a sunken column: fluted grey-green stone, weed on it. */
  water(ctx) {
    const st = hex('#8fa39c');
    solidBody(ctx, shade(st, -0.35), shade(st, -0.55), 5);
    for (let x = 7; x < T - 8; x += 12) {
      rr(ctx, x, T - 1, 8, R - 5, 3);
      ctx.fillStyle = rgba(shade(st, -0.3), 0.75);
      ctx.fill();
    }
    ctx.beginPath();
    for (let k = 0; k <= 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const rad = 39 + Math.cos(a * 16) * 2.6;
      ctx.lineTo(48 + Math.cos(a) * rad, 47 + Math.sin(a) * rad);
    }
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 8, 8, 88, 88, [[0, shade(st, 0.3)], [1, shade(st, -0.28)]]), INK, 2.5);
    ellipse(ctx, 48, 47, 28, 27);
    fillLine(ctx, lgrad(ctx, 20, 20, 76, 76, [[0, shade(st, -0.18)], [1, shade(st, 0.12)]]), rgba(shade(st, -0.6), 0.9), 2);
    ellipse(ctx, 48, 47, 7, 6.6);
    fillLine(ctx, rgba(shade(st, -0.6)), INK, 1.8);
    line(ctx, [[30, 32], [40, 40], [38, 52], [47, 62]], rgba(shade(st, -0.6), 0.85), 2);
    // Weed.
    for (const [x, y, d] of [[14, 76, 1], [21, 84, 1], [83, 22, -1], [78, 13, -1]] as const) {
      ctx.strokeStyle = '#2f7a4c';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + 8 * d, y - 7, x + 5 * d, y - 14, x + 15 * d, y - 17);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
  },

  /** A block of moon rock with a deep crater in it. */
  asteroid(ctx) {
    const st = hex('#aaa4bc');
    const r = rng(31);
    solidBody(ctx, st, shade(st, -0.45), 18);
    for (let k = 0; k < 46; k++) {
      ctx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(10,6,26,0.2)';
      const s = 1.5 + r() * 3;
      ctx.fillRect(8 + r() * (T - 18), 8 + r() * (T - 18), s, s);
    }
    const crater = (x: number, y: number, rad: number) => {
      ellipse(ctx, x, y, rad, rad * 0.9);
      fillLine(ctx, lgrad(ctx, x - rad, y - rad, x + rad, y + rad, [[0, shade(st, 0.45)], [1, shade(st, 0.05)]]), INK, 2);
      ellipse(ctx, x, y + 1, rad * 0.78, rad * 0.68);
      ctx.fillStyle = lgrad(ctx, x - rad, y - rad, x + rad, y + rad, [[0, shade(st, -0.75)], [1, shade(st, -0.25)]]);
      ctx.fill();
    };
    crater(44, 44, 27);
    crater(76, 73, 10);
    crater(18, 78, 7);
    for (const [x, y, w] of [[12, T + 6, 20], [44, T + 12, 26], [74, T + 4, 13]] as const) {
      ellipse(ctx, x + w / 2, y + 2, w / 2, 4);
      ctx.fillStyle = rgba(shade(st, -0.68), 0.8);
      ctx.fill();
    }
  },

  /** A concrete pillar with a bumper band, its reinforced top showing. */
  train(ctx) {
    const st = hex('#a3a7ac');
    const r = rng(17);
    solidBody(ctx, st, shade(st, -0.35), 3);
    stripes(ctx, 3, T + R * 0.32, T - 6, 11, [28, 28, 32], [240, 200, 40], 10);
    for (let k = 0; k < 70; k++) {
      ctx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(20,24,34,0.15)';
      ctx.fillRect(5 + r() * (T - 12), 5 + r() * (T - 14), 2.4, 2);
    }
    rr(ctx, 16, 15, T - 32, T - 33, 3);
    fillLine(ctx, lgrad(ctx, 16, 15, 80, 78, [[0, shade(st, -0.3)], [1, shade(st, -0.1)]]), rgba(shade(st, -0.65), 0.95), 2.5);
    // The steel in it: an I-beam.
    poly(ctx, [[28, 26], [68, 26], [68, 35], [53, 35], [53, 58], [68, 58], [68, 67], [28, 67], [28, 58], [43, 58], [43, 35], [28, 35]]);
    fillLine(ctx, lgrad(ctx, 28, 26, 68, 67, [[0, [120, 128, 144]], [1, [58, 64, 78]]]), INK, 2.5);
    line(ctx, [[6, 60], [13, 66], [11, 76]], rgba(shade(st, -0.6), 0.7), 1.8);
  },

  /** A lead-lined tank: a riveted lid with a hand wheel. */
  toxic(ctx) {
    const st = hex('#6d756c');
    solidBody(ctx, st, shade(st, -0.45), 12);
    for (let x = 14; x < T; x += 17) rivet(ctx, x, T + 6, 2.8, shade(st, -0.1));
    ctx.fillStyle = 'rgba(8,12,8,0.7)';
    ctx.fillRect(5, T + 13, T - 10, 3.5);
    ellipse(ctx, 48, 47, 39, 37);
    fillLine(ctx, lgrad(ctx, 10, 10, 86, 84, [[0, shade(st, 0.2)], [1, shade(st, -0.42)]]), INK, 2.5);
    ellipse(ctx, 48, 47, 29, 27.5);
    fillLine(ctx, lgrad(ctx, 20, 20, 76, 74, [[0, shade(st, -0.38)], [1, shade(st, -0.08)]]), INK, 2);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      rivet(ctx, 48 + Math.cos(a) * 34, 47 + Math.sin(a) * 32.3, 2.5, shade(st, 0.15));
    }
    for (const [w, style] of [[9, INK], [5, '#b4bcae']] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = w;
      ellipse(ctx, 48, 47, 17, 16);
      ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.5;
        ctx.beginPath();
        ctx.moveTo(48, 47);
        ctx.lineTo(48 + Math.cos(a) * 17, 47 + Math.sin(a) * 16);
        ctx.stroke();
      }
    }
    rivet(ctx, 48, 47, 5, [180, 188, 174]);
  },
};

export function paintSolid(ctx: C2D, type: SpecialType): void {
  SOLIDS[type](ctx);
}
