// What flies out of a level type's brick besides pieces of itself (view/brickBreak.ts): painted with the type's tiles.
import { T } from '../config';
import { GLYPH_COUNT, paintDrumLid, paintGlyph, type SpecialType } from './blocks';
import { type C2D, ellipse, fillLine, hex, lgrad, radial, rgba, rivet, rng, rr, shade, vgrad } from './paint';

const INK = 'rgba(6,8,22,0.95)';

export interface Debris {
  key: string;
  w: number;
  h: number;
  paint: (ctx: C2D) => void;
}

export const ROCKS = 4;
/** A crate's side as it lies on the floor: its hinge along the top edge. */
export const CRATE_SIDE = { w: T - 12, h: 34 } as const;

export const DEBRIS: Readonly<Partial<Record<SpecialType, readonly Debris[]>>> = {
  ice: [
    // Melted: a thin puddle with a wet edge.
    {
      key: 'dbr_melt', w: 64, h: 40, paint: (ctx) => {
        ellipse(ctx, 32, 20, 29, 17);
        ctx.fillStyle = radial(ctx, 32, 20, 2, 30, [[0, hex('#5fb4ee'), 0.55], [0.8, hex('#3f97dc'), 0.6], [1, hex('#2f86d0'), 0.75]]);
        ctx.fill();
        ellipse(ctx, 24, 14, 11, 3.6, -0.2);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fill();
      },
    },
  ],
  conveyor: [
    {
      key: 'dbr_side', w: CRATE_SIDE.w, h: CRATE_SIDE.h, paint: (ctx) => {
        const wood = hex('#d98d3c');
        const { w, h } = CRATE_SIDE;
        const r = rng(5);
        rr(ctx, 1.5, 1.5, w - 3, h - 3, 2);
        fillLine(ctx, rgba(shade(wood, -0.55)), INK, 2.5);
        for (let k = 0; k < 4; k++) {
          rr(ctx, 4 + k * 19.4, 4, 18, h - 8, 1.5);
          ctx.fillStyle = rgba(shade(wood, (r() - 0.5) * 0.25));
          ctx.fill();
        }
        for (const y of [3, h - 11]) {
          rr(ctx, 3, y, w - 6, 8, 1.5);
          fillLine(ctx, vgrad(ctx, y, y + 8, [[0, shade(wood, 0.25)], [1, shade(wood, -0.1)]]), rgba(shade(wood, -0.7), 0.9), 1.6);
        }
        for (const x of [9, w - 9]) for (const y of [7, h - 7]) rivet(ctx, x, y, 2.2, [170, 176, 190]);
      },
    },
  ],
  quantum: Array.from({ length: GLYPH_COUNT }, (_, k) => ({
    key: `dbr_glyph_${k}`, w: 18, h: 18, paint: (ctx: C2D) => {
      paintGlyph(ctx, 1, 1, 4, k, '#ffffff');
    },
  })),
  water: [
    // A heap of wet sand.
    {
      key: 'dbr_sand', w: 110, h: 60, paint: (ctx) => {
        ellipse(ctx, 55, 32, 52, 25);
        ctx.fillStyle = radial(ctx, 55, 26, 2, 54, [[0, hex('#ffe07a'), 1], [0.6, hex('#e6b440'), 0.95], [1, hex('#c08a2a'), 0]]);
        ctx.fill();
        const r = rng(9);
        for (let k = 0; k < 40; k++) {
          ctx.fillStyle = r() < 0.5 ? 'rgba(255,244,200,0.7)' : 'rgba(130,86,20,0.5)';
          ctx.fillRect(18 + r() * 74, 14 + r() * 34, 2.4, 2.4);
        }
      },
    },
    {
      key: 'dbr_coral', w: 44, h: 48, paint: (ctx) => {
        const arms = [[[22, 45], [22, 6]], [[22, 32], [8, 22], [7, 8]], [[22, 26], [35, 17], [37, 5]]] as const;
        for (const [w, style] of [[12, INK], [8, '#ff3b4f'], [2.6, 'rgba(255,190,196,0.9)']] as const) {
          ctx.strokeStyle = style;
          ctx.lineWidth = w;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (const a of arms) {
            ctx.beginPath();
            for (const [x, y] of a) ctx.lineTo(x, y);
            ctx.stroke();
          }
        }
      },
    },
  ],
  asteroid: Array.from({ length: ROCKS }, (_, k) => ({
    key: `dbr_rock_${k}`, w: 34, h: 34, paint: (ctx: C2D) => {
      const r = rng(60 + k * 11);
      const rock = hex('#7d5a68');
      const pts = Array.from({ length: 7 }, (_, n) => {
        const a = (n / 7) * Math.PI * 2 + r() * 0.5;
        const d = 10 + r() * 5;
        return [17 + Math.cos(a) * d, 17 + Math.sin(a) * d] as const;
      });
      ctx.beginPath();
      for (const [x, y] of pts) ctx.lineTo(x, y);
      ctx.closePath();
      fillLine(ctx, lgrad(ctx, 4, 4, 30, 30, [[0, shade(rock, 0.4)], [1, shade(rock, -0.4)]]), INK, 2.5);
      // Its lit face, with a glint of ore in some.
      ctx.beginPath();
      for (const [x, y] of [pts[4]!, pts[5]!, pts[6]!, [18, 18]] as const) ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fillStyle = k % 2 ? 'rgba(255,255,255,0.22)' : 'rgba(95,244,255,0.85)';
      ctx.fill();
    },
  })),
  toxic: [
    {
      // A curl of gas: lobes, each lit from above.
      key: 'dbr_gas', w: 96, h: 96, paint: (ctx) => {
        const r = rng(21);
        for (let k = 0; k < 9; k++) {
          const a = (k / 8) * Math.PI * 2;
          const d = k === 8 ? 0 : 20 + r() * 8;
          const s = k === 8 ? 26 : 15 + r() * 7;
          const [x, y] = [48 + Math.cos(a) * d, 48 + Math.sin(a) * d];
          ctx.fillStyle = radial(ctx, x - s * 0.25, y - s * 0.35, 0, s * 1.15, [[0, hex('#d2ff7a'), 0.85], [0.5, hex('#86d62e'), 0.75], [0.82, hex('#4c9a1c'), 0.5], [1, hex('#3f8a18'), 0]]);
          ellipse(ctx, x, y, s * 1.15, s * 1.15);
          ctx.fill();
        }
      },
    },
    { key: 'dbr_lid', w: 86, h: 68, paint: (ctx) => paintDrumLid(ctx, 43, 34, 40, 31) },
    {
      // A torn strip of the drum's wall.
      key: 'dbr_stave', w: 36, h: 52, paint: (ctx) => {
        const c = hex('#ffc81f');
        ctx.beginPath();
        for (const [x, y] of [[6, 6], [15, 2], [30, 7], [33, 24], [28, 36], [31, 48], [17, 44], [7, 50], [3, 28]] as const) ctx.lineTo(x, y);
        ctx.closePath();
        fillLine(ctx, lgrad(ctx, 2, 0, 34, 0, [[0, shade(c, -0.35)], [0.4, shade(c, 0.1)], [1, shade(c, -0.5)]]), INK, 2.5);
        ctx.fillStyle = 'rgba(60,38,4,0.7)';
        ctx.fillRect(5, 24, 26, 4);
      },
    },
  ],
};
