// Each level type's own bricks and solid walls (owner, 2026-12-29: "make them more distinct"; before, one steel and one
// brick design in every type's colours). What stays the same everywhere, so nobody has to learn it again (visibility
// comes first, owner): what breaks is lower, inset from its tile and in a bright colour; what doesn't is taller, fills its
// tile, and is grey, dark and heavy. The plain arena keeps its bricks and steel (tiles.ts). A type has one brick, always
// the same (owner, 2026-12-29: "breakable walls should not vary in design, ever").
import type { LevelType } from '../../core/types';
import { T, WALL_RISE } from '../config';
import {
  type C2D, type RGB, at, chamfer, ellipse, fillLine, glow, hex, hgrad, lgrad, radial, rgba, rivet, rng, rr, shade, shine, star, vgrad,
} from './paint';

const R = WALL_RISE;
/** A brick's rise: lower than a wall's. */
export const BRICK_RISE = Math.round(R * 0.8);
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

/** The toxic drum's lid with its sign. */
function paintDrumLid(ctx: C2D, x: number, y: number, rx: number, ry: number): void {
  const c = hex('#ffc81f');
  const k = ry / rx;
  ellipse(ctx, x, y, rx, ry);
  fillLine(ctx, lgrad(ctx, x - rx, y - ry, x + rx, y + ry, [[0, shade(c, 0.5)], [1, shade(c, -0.2)]]), INK, 3);
  ellipse(ctx, x, y, rx - 6, ry - 5);
  fillLine(ctx, lgrad(ctx, x - rx, y - ry, x + rx, y + ry, [[0, shade(c, -0.1)], [1, shade(c, 0.16)]]), rgba(shade(c, -0.55), 0.95), 2);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, k);
  ctx.fillStyle = '#1a1410';
  for (let n = 0; n < 3; n++) {
    const a = -Math.PI / 2 + (n * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, 25, a - 0.52, a + 0.52);
    ctx.arc(0, 0, 8.5, a + 0.52, a - 0.52, true);
    ctx.closePath();
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---- What breaks -------------------------------------------------------------------------------------------

const BRICKS: Readonly<Record<SpecialType, (ctx: C2D) => void>> = {
  /** A block of deep blue ice, frost on its edges. */
  ice(ctx) {
    const r = rng(41);
    brickBody(ctx, hex('#2f86ea'), hex('#1b55b8'), 9);
    rr(ctx, 6.5, 7.5, T - 13, T - 17, 8);
    inside(ctx, () => {
      ctx.fillStyle = radial(ctx, 50, 48, 4, 54, [[0, hex('#9fe6ff'), 0.85], [1, hex('#2f86ea'), 0]]);
      ctx.fillRect(0, 0, T, T);
      // Facets deep in it.
      for (const [pts, a] of [
        [[[6, 6], [46, 6], [22, 44], [6, 56]], 0.24], [[[46, 6], [90, 6], [90, 30], [58, 40]], 0.1],
        [[[58, 40], [90, 50], [66, 88], [40, 70]], 0.15], [[[6, 90], [22, 44], [40, 70], [34, 90]], 0.12],
      ] as const) {
        poly(ctx, pts);
        ctx.fillStyle = `rgba(235,250,255,${a})`;
        ctx.fill();
      }
      for (const c of [[[22, 44], [40, 70], [58, 40], [22, 44]], [[40, 70], [36, 84]], [[58, 40], [74, 30], [82, 34]], [[58, 40], [52, 22]]] as const) line(ctx, c, 'rgba(240,252,255,0.7)', 1.7);
      line(ctx, [[62, 66], [76, 54]], 'rgba(255,255,255,0.75)', 4);
      line(ctx, [[70, 70], [78, 63]], 'rgba(255,255,255,0.55)', 3);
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

  /** A wooden cargo crate: planks in a nailed frame, one brace across. */
  conveyor(ctx) {
    const wood = hex('#e59a45');
    const r = rng(70);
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
    // A diagonal brace.
    ctx.save();
    rr(ctx, 7, 8, T - 14, T - 18, 2);
    ctx.clip();
    at(ctx, 48, 47, 0.72, 1, 1, () => frame(-60, -6.5, 120, 13));
    ctx.restore();
    frame(6, 7, 11, T - 16);
    frame(T - 17, 7, 11, T - 16);
    frame(6, 7, T - 12, 11);
    frame(6, T - 20, T - 12, 11);
    for (const [x, y] of [[11.5, 12.5], [T - 11.5, 12.5], [11.5, T - 14.5], [T - 11.5, T - 14.5]] as const) rivet(ctx, x, y, 2.6, [170, 176, 190]);
  },

  /**
   * A block of warped space: one spiral runs over all of it, edge to edge and on down its front (the owner took the case
   * with a vortex in its window for a power-up: no frame, no picture in the middle).
   */
  teleport(ctx) {
    const c = hex('#2be3a4');
    const deep = hex('#0b5f68');
    // Eight-sided, unlike a power-up's panel.
    const n = 19;
    const y1 = T - 8;
    const y2 = T + BRICK_RISE - 3;
    poly(ctx, [[5, y1 - n], [T - 5, y1 - n], [T - 5, y2 - n], [T - 5 - n, y2], [5 + n, y2], [5, y2 - n]]);
    fillLine(ctx, vgrad(ctx, T - 26, y2, [[0, shade(c, -0.3)], [1, shade(c, -0.62)]]), INK, 3);
    // A lit seam round its front.
    line(ctx, [[10, y1 - 4], [25, y1 + 9], [T - 25, y1 + 9], [T - 10, y1 - 4]], 'rgba(214,255,240,0.85)', 3);
    poly(ctx, [[5 + n, 6], [T - 5 - n, 6], [T - 5, 6 + n], [T - 5, y1 - n], [T - 5 - n, y1], [5 + n, y1], [5, y1 - n], [5, 6 + n]]);
    fillLine(ctx, lgrad(ctx, 0, 0, T, T, [[0, shade(c, 0.3)], [1, shade(c, -0.15)]]), INK, 3);
    inside(ctx, () => {
      const [cx, cy] = [48, 47];
      for (let k = 0; k < 3; k++) {
        // Each arm a wedge, widening from the eye out past the edge.
        const edge = (off: number, t: number): [number, number] => {
          const a = t * 3.3 + off + (k * Math.PI * 2) / 3;
          return [cx + Math.cos(a) * (3 + t * 62), cy + Math.sin(a) * (3 + t * 62)];
        };
        const steps = Array.from({ length: 21 }, (_, q) => q / 20);
        poly(ctx, [...steps.map((t) => edge(0, t)), ...steps.reverse().map((t) => edge(1.0, t))]);
        ctx.fillStyle = radial(ctx, cx, cy, 2, 58, [[0, shade(deep, -0.35)], [1, deep]]);
        ctx.fill();
        line(ctx, Array.from({ length: 21 }, (_, q) => edge(0, q / 20)), 'rgba(226,255,244,0.92)', 2.6);
      }
      glow(ctx, cx, cy, 17, [240, 255, 250], 1);
    });
    line(ctx, [[10, T - 34], [10, 27], [26, 11], [66, 11]], 'rgba(255,255,255,0.55)', 2.6);
  },

  /**
   * A cube of golden voxels, a few of them out of place, built round a computer: its screen in the middle, vents and
   * lights on its front (owner, 2026-12-29: the voxels were better than the block of code; "maybe have some computer?").
   */
  quantum(ctx) {
    const c = hex('#ffc92e');
    const r = rng(93);
    const s = 20.5;
    rr(ctx, 5, 8, T - 10, T + BRICK_RISE - 12, 3);
    fillLine(ctx, rgba(shade(c, -0.75)), INK, 3);
    for (let k = 0; k < 4; k++) {
      const x = 7 + k * s;
      ctx.fillStyle = rgba(shade(c, -0.38 - r() * 0.15));
      ctx.fillRect(x + 1, T - 8, s - 2, BRICK_RISE + 2);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x + 1, T - 8, s - 2, 2);
      if (k === 0 || k === 3) {
        for (const y of [0, 5, 10]) {
          ctx.fillStyle = 'rgba(24,12,40,0.75)';
          ctx.fillRect(x + 4, T - 2 + y, s - 8, 2.6);
        }
      } else {
        ctx.fillStyle = k === 1 ? '#3ee8ff' : '#ff5fb4';
        ctx.fillRect(x + 6, T, s - 12, 5);
      }
    }
    // The rim: raised here and there, two in the wrong colour.
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      if (x > 0 && x < 3 && y > 0 && y < 3) continue;
      const px = 7 + x * s;
      const py = 10 + y * 19.5;
      const at4 = y * 4 + x;
      const up = at4 === 2 || at4 === 4 || at4 === 15 ? 5 : 0;
      const col = at4 === 3 ? hex('#3ee8ff') : at4 === 12 ? hex('#ff5fb4') : shade(c, (r() - 0.45) * 0.26);
      if (up) {
        ctx.fillStyle = rgba(shade(col, -0.5));
        ctx.fillRect(px + 1, py + 12, s - 2, 7);
      }
      ctx.fillStyle = lgrad(ctx, px, py - up, px + s, py + 18 - up, [[0, shade(col, 0.35)], [1, shade(col, -0.12)]]);
      ctx.fillRect(px + 1, py + 1 - up, s - 2, 17);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(px + 1, py + 1 - up, s - 2, 2);
    }
    // The screen: a prompt and lines of output.
    const [sx, sy, sw, sh] = [7 + s + 1, 10 + 19.5, 2 * s - 2, 39];
    ctx.fillStyle = '#1b1030';
    ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = vgrad(ctx, sy + 3, sy + sh - 3, [[0, hex('#0d5a78')], [1, hex('#07304a')]]);
    ctx.fillRect(sx + 3, sy + 3, sw - 6, sh - 6);
    ([[4, 14], [8, 20], [8, 12], [4, 18]] as const).forEach(([x, w], k) => {
      ctx.fillStyle = k % 2 ? '#7df4ff' : '#d8fdff';
      ctx.fillRect(sx + 3 + x, sy + 7 + k * 7, w, 3.4);
    });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx + 27, sy + 27, 4, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    poly(ctx, [[sx + 3, sy + 3], [sx + 24, sy + 3], [sx + 10, sy + sh - 3], [sx + 3, sy + sh - 3]]);
    ctx.fill();
  },

  /** A plasma cell, what the lasers run on: glowing violet glass between pale ceramic corners, a bolt on it. */
  laser(ctx) {
    const c = hex('#a855ff');
    const cap = hex('#ece8f6');
    brickBody(ctx, c, shade(c, -0.42), 9);
    rr(ctx, 6.5, 7.5, T - 13, T - 17, 8);
    inside(ctx, () => {
      ctx.fillStyle = radial(ctx, 48, 47, 2, 50, [[0, hex('#f6d8ff')], [0.4, hex('#c87bff')], [1, hex('#7a2be0')]]);
      ctx.fillRect(0, 0, T, T);
      poly(ctx, [[14, 62], [58, 8], [70, 8], [14, 78]]);
      ctx.fillStyle = 'rgba(255,255,255,0.26)';
      ctx.fill();
    });
    // The front glows too.
    ctx.fillStyle = hgrad(ctx, 8, T - 8, [[0, shade(c, -0.3)], [0.5, shade(c, 0.35)], [1, shade(c, -0.3)]]);
    ctx.fillRect(28, T - 4, T - 56, BRICK_RISE - 4);
    // Ceramic corners, down over the front.
    for (const x of [6, T - 30]) {
      rr(ctx, x, T - 12, 24, BRICK_RISE + 9, 4);
      fillLine(ctx, vgrad(ctx, T - 8, T + BRICK_RISE, [[0, shade(cap, -0.28)], [1, shade(cap, -0.55)]]), INK, 2.5);
    }
    for (const [x, y, sx, sy] of [[5, 6, 1, 1], [T - 5, 6, -1, 1], [5, T - 8, 1, -1], [T - 5, T - 8, -1, -1]] as const) {
      at(ctx, x, y, 0, sx, sy, () => {
        poly(ctx, [[6, 0], [30, 0], [23, 12], [12, 23], [0, 30], [0, 6]]);
        fillLine(ctx, rgba(shade(cap, sy > 0 ? 0 : -0.14)), INK, 2.5);
      });
    }
    // The bolt.
    poly(ctx, [[54, 17], [32, 50], [46, 50], [40, 76], [65, 41], [50, 41]]);
    fillLine(ctx, '#ffffff', 'rgba(52,10,110,0.95)', 3);
  },

  /** A lump of golden reef with coral and a shell on it. */
  water(ctx) {
    const c = hex('#ffcf4a');
    const r = rng(120);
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
    coral(36, 70, 1.15, hex('#ff3b4f'));
    // A scallop shell.
    at(ctx, 69, 64, 0.3, 1, 1, () => {
      ctx.beginPath();
      ctx.moveTo(0, 13);
      ctx.bezierCurveTo(-24, 4, -16, -15, 0, -14);
      ctx.bezierCurveTo(16, -15, 24, 4, 0, 13);
      fillLine(ctx, radial(ctx, 0, 10, 2, 28, [[0, [255, 170, 160]], [1, [255, 244, 232]]]), INK, 2.5);
      for (let k = -2; k <= 2; k++) line(ctx, [[0, 11], [k * 6, -10 + Math.abs(k) * 3]], 'rgba(214,110,110,0.8)', 1.6);
    });
  },

  /** A dark lump of rock split by glowing ore. */
  asteroid(ctx) {
    const r = rng(150);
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

  /**
   * A mini coal wagon from the side (owner, 2026-12-29: mini train wagons, the coal and the wheels stay): coal heaped over
   * its rim, and wheels all inside its own cell, so the row below never hides them; its couplings reach the tile's edges,
   * so a row of them is a train.
   */
  train(ctx) {
    const c = hex('#1fb5c9');
    const r = rng(17);
    ellipse(ctx, 48, 97, 41, 7);
    ctx.fillStyle = 'rgba(0,0,10,0.45)';
    ctx.fill();
    // Couplings, and the frame.
    rr(ctx, 0.5, 78, T - 1, 6, 2);
    fillLine(ctx, vgrad(ctx, 78, 84, [[0, hex('#aab4c4')], [1, hex('#5a6476')]]), INK, 2.2);
    rr(ctx, 9, 74, T - 18, 12, 3);
    fillLine(ctx, vgrad(ctx, 74, 86, [[0, hex('#5a6476')], [1, hex('#2a3040')]]), INK, 2.5);
    // The tub's far rim, and its dark inside.
    poly(ctx, [[5, 42], [13, 21], [T - 13, 21], [T - 5, 42]]);
    fillLine(ctx, vgrad(ctx, 21, 42, [[0, shade(c, 0.3)], [1, shade(c, -0.1)]]), INK, 3);
    poly(ctx, [[13, 42], [18, 27], [T - 18, 27], [T - 13, 42]]);
    ctx.fillStyle = '#1c2230';
    ctx.fill();
    // Coal, heaped: far lumps first.
    for (const [y, n, half] of [[15, 3, 15], [25, 4, 25], [36, 5, 31]] as const) for (let k = 0; k < n; k++) {
      const px = 48 - half + (k * 2 * half) / (n - 1) + (r() - 0.5) * 4;
      const py = y + (r() - 0.5) * 4;
      const d = 10.5 + r() * 2;
      const a0 = r() * 6;
      poly(ctx, Array.from({ length: 6 }, (_, q): [number, number] => {
        const a = a0 + (q / 6) * Math.PI * 2;
        return [px + Math.cos(a) * d, py + Math.sin(a) * d * 0.95];
      }));
      fillLine(ctx, lgrad(ctx, px - d, py - d, px + d, py + d, [[0, hex('#8f9cbc')], [0.5, hex('#4d5770')], [1, hex('#272d3e')]]), 'rgba(8,10,20,0.95)', 2);
      poly(ctx, [[px - d * 0.55, py - d * 0.15], [px - d * 0.1, py - d * 0.65], [px + d * 0.25, py - d * 0.3]]);
      ctx.fillStyle = 'rgba(214,228,255,0.7)';
      ctx.fill();
    }
    // Its near side, narrower at the bottom, with ribs.
    poly(ctx, [[6, 44], [T - 6, 44], [T - 12, 77], [12, 77]]);
    fillLine(ctx, vgrad(ctx, 44, 77, [[0, shade(c, 0.12)], [1, shade(c, -0.36)]]), INK, 3);
    for (const [x, x2] of [[28, 30], [48, 48], [68, 66]] as const) {
      line(ctx, [[x, 50], [x2, 75]], rgba(shade(c, -0.55), 0.95), 6);
      line(ctx, [[x - 1, 50], [x2 - 1, 74]], rgba(shade(c, 0.3), 0.95), 2.4);
    }
    // The rim on top of it.
    rr(ctx, 3, 40, T - 6, 10, 4);
    fillLine(ctx, vgrad(ctx, 40, 50, [[0, shade(c, 0.6)], [1, shade(c, 0.05)]]), INK, 2.8);
    // Wheels.
    for (const x of [25, T - 25]) {
      ellipse(ctx, x, 86, 14, 14);
      fillLine(ctx, radial(ctx, x, 86, 2, 14, [[0, hex('#5a6476')], [0.68, hex('#3a4252')], [0.72, hex('#dfe6ef')], [1, hex('#8a94a6')]]), INK, 2.8);
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3;
        line(ctx, [[x - Math.cos(a) * 10.5, 86 - Math.sin(a) * 10.5], [x + Math.cos(a) * 10.5, 86 + Math.sin(a) * 10.5]], '#c3cbd8', 2.6);
      }
      ellipse(ctx, x, 86, 3.6, 3.6);
      fillLine(ctx, '#e8edf4', INK, 1.8);
    }
  },

  /** One big drum of waste, yellow with a black hazard sign on its lid, slime running from under it. */
  toxic(ctx) {
    const c = hex('#ffc81f');
    const [x, y, rx, ry, base] = [48, 38, 40, 31, 85] as const;
    const wall = (from: number, to: number) => {
      ctx.beginPath();
      ctx.moveTo(x - rx, from);
      ctx.lineTo(x - rx, to);
      ctx.ellipse(x, to, rx, ry, 0, Math.PI, 0, true);
      ctx.lineTo(x + rx, from);
      ctx.ellipse(x, from, rx, ry, 0, 0, Math.PI);
      ctx.closePath();
    };
    wall(y, base);
    fillLine(ctx, hgrad(ctx, x - rx, x + rx, [[0, shade(c, -0.42)], [0.28, shade(c, 0.08)], [0.55, shade(c, -0.18)], [1, shade(c, -0.62)]]), INK, 3);
    // Its hoops.
    for (const hy of [y + 15, y + 32]) {
      for (const [dy, w, style] of [[2, 5, 'rgba(60,38,4,0.6)'], [0, 3.5, rgba(shade(c, 0.3), 0.8)]] as const) {
        ctx.strokeStyle = style;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.ellipse(x, hy + dy, rx - 2, ry, 0, 0.06, Math.PI - 0.06);
        ctx.stroke();
      }
    }
    paintDrumLid(ctx, x, y, rx, ry);
    // Slime from under the lid.
    ctx.beginPath();
    ctx.moveTo(66, 60);
    ctx.bezierCurveTo(66, 76, 64, 84, 67, 92);
    ctx.bezierCurveTo(69, 99, 75, 97, 75, 89);
    ctx.bezierCurveTo(75, 80, 73, 74, 78, 70);
    ctx.bezierCurveTo(83, 68, 83, 60, 82, 52);
    ctx.quadraticCurveTo(75, 60, 66, 60);
    ctx.closePath();
    fillLine(ctx, vgrad(ctx, 52, 98, [[0, hex('#8df53a')], [1, hex('#c8ff62')]]), 'rgba(24,60,10,0.95)', 2.2);
  },
};

export function paintBrick(ctx: C2D, type: SpecialType): void {
  BRICKS[type](ctx);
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

  /** The housing of a machine: painted steel, three broad ribs pressed into it. */
  conveyor(ctx) {
    const st = hex('#6f8799');
    solidBody(ctx, st, shade(st, -0.42), 5);
    for (const x of [32, 64]) {
      ctx.fillStyle = rgba(shade(st, -0.75), 0.8);
      ctx.fillRect(x - 1, T + 1, 2, R - 6);
    }
    for (let k = 0; k < 3; k++) {
      const y = 11 + k * 25;
      rr(ctx, 11, y, T - 22, 19, 6);
      fillLine(ctx, vgrad(ctx, y, y + 19, [[0, shade(st, 0.34)], [0.5, shade(st, 0.06)], [1, shade(st, -0.28)]]), rgba(shade(st, -0.62), 0.95), 2.2);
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

  /** A blast block: smooth dull armour with one sunken plate. */
  laser(ctx) {
    const st = hex('#777d92');
    solidBody(ctx, st, shade(st, -0.45), 15);
    ctx.fillStyle = 'rgba(8,8,16,0.55)';
    ctx.fillRect(14, T + 9, T - 28, 5);
    chamfer(ctx, 17, 16, T - 34, T - 35, 11);
    fillLine(ctx, lgrad(ctx, 17, 16, 79, 77, [[0, shade(st, -0.34)], [1, shade(st, -0.12)]]), rgba(shade(st, -0.7), 0.95), 2.5);
    // Light on the lower edge of the hollow.
    line(ctx, [[30, 75], [67, 75], [77, 66], [77, 30]], rgba(shade(st, 0.4), 0.6), 2.2);
  },

  /** A boulder off the sea bed: dark wet rock, barnacles and a starfish on it. */
  water(ctx) {
    const st = hex('#74808f');
    rr(ctx, 2, T - 22, T - 4, R + 20, 12);
    fillLine(ctx, vgrad(ctx, T - 8, T + R, [[0, shade(st, -0.4)], [1, shade(st, -0.72)]]), INK, 3);
    const rim: [number, number][] = [[14, 4], [44, 2], [76, 4], [93, 18], [94, 50], [92, 78], [76, 92], [44, 93], [16, 91], [3, 74], [2, 42], [3, 16]];
    poly(ctx, rim);
    fillLine(ctx, lgrad(ctx, 0, 0, T, T, [[0, shade(st, 0.24)], [1, shade(st, -0.32)]]), INK, 3);
    // Broad worn faces.
    for (const [pts, k] of [
      [[[14, 4], [44, 2], [52, 26], [26, 36], [3, 16]], 0.24], [[[76, 4], [93, 18], [94, 50], [70, 40], [52, 26]], 0.06],
      [[[26, 36], [52, 26], [70, 40], [62, 66], [32, 64]], 0.1], [[[92, 78], [76, 92], [44, 93], [62, 66], [70, 40], [94, 50]], -0.24],
      [[[3, 74], [2, 42], [26, 36], [32, 64], [16, 91]], -0.06],
    ] as const) {
      poly(ctx, pts);
      ctx.fillStyle = rgba(shade(st, k), 0.8);
      ctx.fill();
    }
    // Barnacles.
    for (const [x, y, s] of [[70, 20, 8], [81, 31, 6.5], [66, 33, 5], [22, 74, 7.5], [34, 81, 5.5]] as const) {
      ellipse(ctx, x, y, s, s * 0.88);
      fillLine(ctx, lgrad(ctx, x - s, y - s, x + s, y + s, [[0, [222, 224, 214]], [1, [142, 146, 146]]]), INK, 2);
      ellipse(ctx, x, y, s * 0.42, s * 0.34);
      ctx.fillStyle = 'rgba(20,28,40,0.95)';
      ctx.fill();
    }
    star(ctx, 45, 51, 7.5, 18, 5, -1.3);
    fillLine(ctx, radial(ctx, 45, 51, 1, 18, [[0, hex('#d99a86')], [1, hex('#a8605c')]]), INK, 2.5);
    // Weed at its foot.
    for (const [x, h] of [[12, 15], [19, 21], [79, 18], [86, 13]] as const) {
      line(ctx, [[x, T + R - 3], [x + 3, T + R - 3 - h * 0.5], [x - 1, T + R - 3 - h]], '#2c8560', 4.5);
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

  /** A railway bridge's iron: riveted plates with a girder cross, buffers on its front (end of the line). */
  train(ctx) {
    const st = hex('#8a93a3');
    solidBody(ctx, st, shade(st, -0.5), 5);
    rr(ctx, 13, 13, T - 26, T - 28, 3);
    fillLine(ctx, lgrad(ctx, 13, 13, 83, 81, [[0, shade(st, -0.34)], [1, shade(st, -0.24)]]), rgba(shade(st, -0.6), 0.95), 2.2);
    inside(ctx, () => {
      for (const pts of [[[8, 10], [88, 84]], [[88, 10], [8, 84]]] as const) {
        line(ctx, pts, rgba(shade(st, -0.55)), 15.5);
        line(ctx, pts, rgba(shade(st, 0.08)), 12);
        line(ctx, pts.map(([x, y]) => [x, y - 3.5] as const), rgba(shade(st, 0.45), 0.7), 2);
      }
    });
    rr(ctx, 35, 34, 26, 26, 4);
    fillLine(ctx, lgrad(ctx, 35, 34, 61, 60, [[0, shade(st, 0.32)], [1, shade(st, -0.1)]]), INK, 2.5);
    for (const [x, y] of [[41, 40], [55, 40], [41, 54], [55, 54]] as const) rivet(ctx, x, y, 2.4, shade(st, 0.3));
    for (const x of [8, 28, 48, 68, 88]) for (const y of [8, T - 9]) rivet(ctx, x, y, 2.2, shade(st, 0.35));
    for (const y of [28, 47, 66]) for (const x of [7.5, T - 7.5]) rivet(ctx, x, y, 2.2, shade(st, 0.35));
    for (const x of [27, T - 27]) {
      ellipse(ctx, x, T + 13, 9, 8.5);
      fillLine(ctx, radial(ctx, x - 3, T + 10, 1, 11, [[0, hex('#eef2f8')], [1, hex('#6c7688')]]), INK, 2.5);
    }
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
