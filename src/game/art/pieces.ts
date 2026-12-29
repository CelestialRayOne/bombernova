// How a level type's brick comes apart: the pieces are cut out of the brick's own picture (so the debris always matches the
// brick), and view/brickBreak.ts moves them.
import { T } from '../config';
import { BRICK_RISE, type SpecialType } from './blocks';
import { makeCanvas, rng } from './paint';

const H = T + BRICK_RISE;
type Pt = readonly [number, number];

/** A piece in its brick's sheet: where it lies there, and its middle on the brick (px from the brick's top left). */
export interface Piece {
  sx: number;
  sy: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/** Slices of the whole brick around a point, `n` of them, uneven. */
function burst(cx: number, cy: number, n: number, seed: number, rings = 1): Pt[][] {
  const r = rng(seed);
  const angles = Array.from({ length: n }, (_, k) => ((k + (r() - 0.5) * 0.5) / n) * Math.PI * 2);
  const far = (a: number, d: number): Pt => [cx + Math.cos(a) * d, cy + Math.sin(a) * d];
  const out: Pt[][] = [];
  for (let k = 0; k < n; k++) {
    const a = angles[k]!;
    const b = k + 1 < n ? angles[k + 1]! : angles[0]! + Math.PI * 2;
    if (rings === 1) out.push([[cx, cy], far(a, 200), far(b, 200)]);
    else {
      const d = 24 + r() * 8;
      out.push([[cx, cy], far(a, d), far(b, d)], [far(a, d), far(a, 200), far(b, 200), far(b, d)]);
    }
  }
  return out;
}

function grid(nx: number, ny: number): Pt[][] {
  const out: Pt[][] = [];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) out.push(rect((x * T) / nx, (y * H) / ny, T / nx, H / ny));
  return out;
}

const SHAPES: Readonly<Record<SpecialType, readonly Pt[][]>> = {
  ice: burst(50, 52, 7, 5, 2),
  // Planks: across the top, then the front's.
  conveyor: [...Array.from({ length: 5 }, (_, k) => rect(0, 6 + k * 16.4, T, 16.4)), rect(0, 88, 32, 34), rect(32, 88, 32, 34), rect(64, 88, 32, 34)],
  teleport: burst(48, 60, 8, 9),
  quantum: grid(5, 6),
  // Two halves, cut on the slant.
  laser: [[[0, 0], [T, 0], [T, 34], [0, 78]], [[0, 78], [T, 34], [T, H], [0, H]]],
  water: burst(46, 58, 6, 21, 2),
  asteroid: burst(48, 54, 6, 33),
  // The three suitcases.
  train: [rect(0, 0, 51, 45), rect(51, 0, 45, 45), rect(0, 45, T, H - 45)],
  // The four drums.
  toxic: [rect(0, 0, 48, 49), rect(48, 0, 48, 49), rect(0, 49, 48, H - 49), rect(48, 49, 48, H - 49)],
};

/** Cuts a painted brick into its pieces, side by side on one sheet. */
export function cutBrick(type: SpecialType, brick: HTMLCanvasElement): { sheet: HTMLCanvasElement; pieces: Piece[] } {
  const pieces: Piece[] = [];
  let x = 0;
  let tall = 0;
  const boxes = SHAPES[type].map((pts) => {
    const x0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0]))));
    const y0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))));
    const x1 = Math.min(T, Math.ceil(Math.max(...pts.map((p) => p[0]))));
    const y1 = Math.min(H, Math.ceil(Math.max(...pts.map((p) => p[1]))));
    const box = { x0, y0, w: x1 - x0, h: y1 - y0, sx: x };
    x += box.w + 2;
    tall = Math.max(tall, box.h);
    return box;
  });
  const { canvas, ctx } = makeCanvas(x, tall);
  SHAPES[type].forEach((pts, k) => {
    const b = boxes[k]!;
    ctx.save();
    ctx.beginPath();
    ctx.rect(b.sx, 0, b.w, b.h);
    ctx.clip();
    ctx.translate(b.sx - b.x0, -b.y0);
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(brick, 0, 0);
    ctx.restore();
    pieces.push({ sx: b.sx, sy: 0, w: b.w, h: b.h, cx: b.x0 + b.w / 2, cy: b.y0 + b.h / 2 });
  });
  return { sheet: canvas, pieces };
}
