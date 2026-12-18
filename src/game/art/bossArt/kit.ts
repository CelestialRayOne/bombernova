// Shared brushes for the redesigned bosses' parts (one file per boss in this folder): heavy ink outlines, brushed
// metal, panel seams and rivets, glowing lenses, so the ten read as one family.
import type { PartSpec } from '../cadet';
import { type C2D, type RGB, chamfer, ellipse, fillLine, glow, hex, lgrad, radial, rgba, rivet, rr, shade } from '../paint';

export { type C2D, type RGB, chamfer, ellipse, fillLine, glow, hex, lgrad, radial, rgba, rivet, rr, shade };
export type { PartSpec };

export const INK = 'rgba(6,6,18,0.96)';
export const LW = 4;
export const STEEL: RGB = hex('#8d97b3');
export const DARK: RGB = hex('#272c42');
export const DEEP: RGB = hex('#14172a');

/** Brushed metal across a box: light at the top-left, dark at the bottom-right. */
export function metal(ctx: C2D, c: RGB, x0: number, y0: number, x1: number, y1: number, k = 1): CanvasGradient {
  return lgrad(ctx, x0, y0, x1, y1, [[0, shade(c, 0.42 * k)], [0.42, c], [0.78, shade(c, -0.28 * k)], [1, shade(c, -0.5 * k)]]);
}

/** A metal plate: rounded box, brushed fill, ink outline, a lit top edge. */
export function plate(ctx: C2D, x: number, y: number, w: number, h: number, c: RGB, r = 10, lw = LW): void {
  rr(ctx, x, y, w, h, r);
  fillLine(ctx, metal(ctx, c, x, y, x + w * 0.4, y + h), INK, lw);
  ctx.save();
  rr(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(x, y, w, Math.max(3, h * 0.08));
  ctx.restore();
}

/** A chamfered armour plate. */
export function armour(ctx: C2D, x: number, y: number, w: number, h: number, c: RGB, cut = 12, lw = LW): void {
  chamfer(ctx, x, y, w, h, cut);
  fillLine(ctx, metal(ctx, c, x, y, x + w * 0.5, y + h), INK, lw);
  ctx.save();
  chamfer(ctx, x, y, w, h, cut);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(x, y, w, Math.max(3, h * 0.07));
  ctx.restore();
}

/** A seam line (a dark groove with a light lip under it). */
export function seam(ctx: C2D, x0: number, y0: number, x1: number, y1: number): void {
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(8,8,20,0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x0, y0 + 2);
  ctx.lineTo(x1, y1 + 2);
  ctx.stroke();
}

/** Rivets along a line. */
export function rivets(ctx: C2D, x0: number, y0: number, x1: number, y1: number, n: number, r: number, c: RGB = STEEL): void {
  for (let k = 0; k < n; k++) {
    const t = n === 1 ? 0.5 : k / (n - 1);
    rivet(ctx, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, c);
  }
}

/** A gear outline path: `teeth` teeth between radii r0 (root) and r1 (tip). */
export function gearPath(ctx: C2D, cx: number, cy: number, r0: number, r1: number, teeth: number, rot = 0): void {
  ctx.beginPath();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = rot + i * step;
    const pts: [number, number][] = [[a, r0], [a + step * 0.12, r1], [a + step * 0.42, r1], [a + step * 0.54, r0]];
    for (const [ang, r] of pts) ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
  }
  ctx.closePath();
}

/** A full gear: toothed rim, spokes with cut-outs, a hub. */
export function gear(ctx: C2D, cx: number, cy: number, r1: number, teeth: number, c: RGB, holes = 5, lw = LW): void {
  const r0 = r1 * 0.84;
  gearPath(ctx, cx, cy, r0, r1, teeth);
  fillLine(ctx, metal(ctx, c, cx - r1, cy - r1, cx + r1, cy + r1), INK, lw);
  // Spoke cut-outs.
  ctx.save();
  for (let k = 0; k < holes; k++) {
    const a = (k / holes) * Math.PI * 2 + Math.PI / holes;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r1 * 0.5, cy + Math.sin(a) * r1 * 0.5, r1 * 0.17, 0, Math.PI * 2);
    fillLine(ctx, rgba(shade(c, -0.7)), INK, lw * 0.6);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r1 * 0.62, 0, Math.PI * 2);
  ctx.strokeStyle = rgba(shade(c, -0.45), 0.8);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r1 * 0.24, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, cx - r1 * 0.06, cy - r1 * 0.06, 0, r1 * 0.26, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, lw * 0.8);
  rivet(ctx, cx, cy, r1 * 0.08, STEEL);
}

/** A glowing round lens: dark socket, bright iris, a pupil, a catchlight. */
export function lens(ctx: C2D, x: number, y: number, r: number, iris: RGB, pupil = 0.3, lw = LW): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, '#090b18', INK, lw);
  glow(ctx, x, y, r * 1.1, iris, 0.55);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
  ctx.fillStyle = radial(ctx, x - r * 0.15, y - r * 0.15, 0, r * 0.75, [[0, shade(iris, 0.85)], [0.55, iris], [1, shade(iris, -0.35)]]);
  ctx.fill();
  if (pupil > 0) {
    ctx.fillStyle = '#05060e';
    ctx.beginPath();
    ctx.arc(x, y, r * pupil, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(x - r * 0.32, y - r * 0.32, r * 0.14, 0, Math.PI * 2);
  ctx.fill();
}

/** A soft glow sprite (white, tinted in the rig). */
export function softGlow(ctx: C2D, w: number, h: number): void {
  glow(ctx, w / 2, h / 2, Math.min(w, h) / 2, [255, 255, 255], 0.9);
}

/** A hydraulic piston: a dark casing and a polished rod sliding out of it, from (x, y0) down to y1. */
export function piston(ctx: C2D, x: number, y0: number, y1: number, wCase: number, c: RGB): void {
  const mid = y0 + (y1 - y0) * 0.55;
  rr(ctx, x - wCase * 0.22, mid - 4, wCase * 0.44, y1 - mid + 4, 4);
  fillLine(ctx, lgrad(ctx, x - wCase * 0.22, 0, x + wCase * 0.22, 0, [[0, hex('#f4f7ff')], [0.4, hex('#c9d1e6')], [1, hex('#6c7590')]]), INK, 3);
  rr(ctx, x - wCase / 2, y0, wCase, mid - y0, 6);
  fillLine(ctx, metal(ctx, c, x - wCase / 2, y0, x + wCase / 2, mid), INK, 3);
  ctx.fillStyle = rgba(shade(c, -0.5));
  ctx.fillRect(x - wCase / 2 + 3, mid - 8, wCase - 6, 4);
}

/** Collects parts with a shared key prefix. */
export function partList(prefix: string): { out: PartSpec[]; add: (key: string, w: number, h: number, ox: number, oy: number, paint: PartSpec['paint']) => void } {
  const out: PartSpec[] = [];
  return { out, add: (key, w, h, ox, oy, paint) => out.push({ key: `${prefix}_${key}`, w, h, ox, oy, paint }) };
}
