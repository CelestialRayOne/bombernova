// The Solar Tyrant (level 130): a living star in chains of iron. A blazing sphere of plasma (painted twice: a blue
// star and a yellow one) wreathed in a corona of flame-tongue rays and looping prominences, crowned with a spiked iron
// circlet, a stern iron mask clamped on its face, held from below by three talons on a hover emitter, an iron ring
// with eight emitters orbiting its middle. From behind: the crown's ribbed back and the reactor hatch and conduits
// bolted to its back. In profile: the mask's brow, nose and jaw jutting past its edge.
import {
  type C2D, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba, rivet, rivets, seam, shade,
  softGlow,
} from './kit';
import { rng } from '../paint';

/** The star's radius, and its centre's height above the rig's root. */
export const SO_R = 96;
export const SO_CORE_Y = -192;
/** The crown and talons are drawn for a star of radius 82, then scaled to this one. */
const K = SO_R / 82;
/** The orbiting ring: its radii and its middle (from the star's centre). */
export const SO_RING = { rx: 152, ry: 36, y: 46, h: 15 } as const;

/** A star's palette, from its white heart to its dark limb. */
interface Pal {
  core: RGB;
  light: RGB;
  mid: RGB;
  rim: RGB;
  deep: RGB;
  ink: RGB;
  /** How far its white heart reaches (0..1 of the radius): the blue star is a deeper, more saturated fire. */
  heart: number;
}

const YEL: Pal = {
  core: hex('#fffde8'), light: hex('#fff09a'), mid: hex('#ffc22e'), rim: hex('#ff7a12'), deep: hex('#b8380a'), ink: hex('#4a1404'), heart: 0.38,
};
const BLU: Pal = {
  core: hex('#eefaff'), light: hex('#9fdcff'), mid: hex('#6ccaff'), rim: hex('#3a7cff'), deep: hex('#1c2a9a'), ink: hex('#080d3a'), heart: 0.2,
};
/** Its iron (a dark violet steel) and its gold trim. */
const IRON: RGB = hex('#56547a');
const IRON_D: RGB = hex('#25233a');
const GOLD: RGB = hex('#f2b63c');

/** The star itself: a plasma sphere, granulated, with sunspots, faculae, a darkened limb and a hot catchlight. */
function sphere(ctx: C2D, P: Pal, seed: number): void {
  const c = SO_R + 6;
  const R = SO_R;
  const S = c * 2;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fillStyle = radial(ctx, c - 18, c - 20, 4, R + 8, [[0, P.core], [P.heart, P.light], [P.heart + 0.34, P.mid], [0.9, P.rim], [1, P.deep]]);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.clip();
  // Granulation: a boiling skin of small cells, lighter tops and darker lanes.
  const r = rng(seed);
  for (let k = 0; k < 380; k++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * R;
    const x = c + Math.cos(a) * d;
    const y = c + Math.sin(a) * d;
    const s = 2.5 + r() * 5 * (1 - (d / R) * 0.5);
    ctx.beginPath();
    ctx.ellipse(x, y, s, s * (0.7 + r() * 0.3), a, 0, Math.PI * 2);
    ctx.fillStyle = r() < 0.55 ? rgba(P.core, 0.22) : rgba(P.rim, 0.14);
    ctx.fill();
  }
  // Faculae: bright filaments curving near the limb.
  ctx.lineCap = 'round';
  for (let k = 0; k < 7; k++) {
    const a = r() * Math.PI * 2;
    const d = R * (0.72 + r() * 0.18);
    ctx.strokeStyle = rgba(P.core, 0.45);
    ctx.lineWidth = 2 + r() * 2;
    ctx.beginPath();
    ctx.arc(c, c, d, a, a + 0.3 + r() * 0.4);
    ctx.stroke();
  }
  // Sunspots: a dark umbra in a softer penumbra.
  for (const [sx, sy, sr] of [[-56, -30, 7], [50, 54, 6], [-36, 62, 4], [66, -42, 5]] as const) {
    ctx.beginPath();
    ctx.ellipse(c + sx, c + sy, sr * 1.7, sr * 1.3, 0.4, 0, Math.PI * 2);
    ctx.fillStyle = rgba(P.rim, 0.75);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(c + sx, c + sy, sr, sr * 0.75, 0.4, 0, Math.PI * 2);
    ctx.fillStyle = rgba(P.deep, 0.95);
    ctx.fill();
  }
  // The limb darkening, and a hot catchlight at the top left.
  ctx.fillStyle = radial(ctx, c, c, R * 0.7, R, [[0, P.rim, 0], [1, P.deep, 0.45]]);
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = radial(ctx, c - 34, c - 38, 0, 54, [[0, [255, 255, 255], 0.6], [1, [255, 255, 255], 0]]);
  ctx.fillRect(0, 0, S, S);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.strokeStyle = rgba(P.ink, 0.85);
  ctx.lineWidth = 3.5;
  ctx.stroke();
}

/** A corona ray: a tongue of flame (as a bomb's), lit at its root, a hot inner tongue, an ink edge. */
function ray(ctx: C2D, P: Pal, w: number, h: number): void {
  const cx = w / 2;
  const base = h * 0.9;
  const tongue = (hw: number, top: number) => {
    const L = base - top;
    ctx.beginPath();
    ctx.moveTo(cx - hw, base);
    ctx.bezierCurveTo(cx - hw * 1.05, base - L * 0.45, cx - hw * 0.2, base - L * 0.6, cx - hw * 0.35, base - L * 0.78);
    ctx.quadraticCurveTo(cx - hw * 0.05, base - L * 0.9, cx, top);
    ctx.quadraticCurveTo(cx + hw * 0.3, base - L * 0.82, cx + hw * 0.2, base - L * 0.66);
    ctx.bezierCurveTo(cx + hw * 0.6, base - L * 0.5, cx + hw * 1.05, base - L * 0.35, cx + hw, base);
    ctx.quadraticCurveTo(cx, base + hw * 0.5, cx - hw, base);
    ctx.closePath();
  };
  tongue(w * 0.44, 4);
  fillLine(ctx, lgrad(ctx, 0, base, 0, 4, [[0, P.core], [P.heart * 0.8, P.light], [P.heart * 0.8 + 0.35, P.mid], [1, P.rim]]), rgba(P.ink, 0.9), 3);
  tongue(w * 0.22, h * 0.3);
  ctx.fillStyle = lgrad(ctx, 0, base, 0, h * 0.36, [[0, P.core], [0.6, P.light], [1, P.mid]]);
  ctx.fill();
}

/** A prominence: a loop of plasma rising off the limb and falling back, with wisps. */
function prominence(ctx: C2D, P: Pal, w: number, h: number): void {
  const loop = () => {
    ctx.beginPath();
    ctx.moveTo(w * 0.16, h * 0.96);
    ctx.bezierCurveTo(w * 0.1, h * 0.2, w * 0.62, -h * 0.05, w * 0.7, h * 0.4);
    ctx.quadraticCurveTo(w * 0.76, h * 0.7, w * 0.84, h * 0.96);
  };
  ctx.lineCap = 'round';
  loop();
  ctx.strokeStyle = rgba(P.ink, 0.9);
  ctx.lineWidth = 24;
  ctx.stroke();
  loop();
  ctx.strokeStyle = lgrad(ctx, 0, h, 0, 0, [[0, P.light], [0.5, P.mid], [1, P.rim]]);
  ctx.lineWidth = 17;
  ctx.stroke();
  loop();
  ctx.strokeStyle = rgba(P.core, 0.95);
  ctx.lineWidth = 6;
  ctx.stroke();
  // Wisps peeling off the top of the loop.
  ctx.strokeStyle = rgba(P.mid, 0.8);
  ctx.lineWidth = 3;
  for (const [x0, y0, x1, y1] of [[0.32, 0.22, 0.22, 0.04], [0.5, 0.16, 0.56, 0.03], [0.66, 0.3, 0.86, 0.14]] as const) {
    ctx.beginPath();
    ctx.moveTo(w * x0, h * y0);
    ctx.quadraticCurveTo(w * (x0 + x1) * 0.5 + 6, h * (y0 + y1) * 0.5, w * x1, h * y1);
    ctx.stroke();
  }
}

/** The ring's band (front: its outer wall, the near half; back: its inner wall, the far half), lips, seams, rivets. */
function ringBand(ctx: C2D, cx: number, cy: number, front: boolean): void {
  const { rx, ry, h } = SO_RING;
  const t0 = front ? 0 : Math.PI;
  const t1 = front ? Math.PI : Math.PI * 2;
  const N = 48;
  const pt = (t: number, dy: number): [number, number] => [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry + dy];
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const [x, y] = pt(t0 + ((t1 - t0) * i) / N, 0);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  for (let i = N; i >= 0; i--) {
    const [x, y] = pt(t0 + ((t1 - t0) * i) / N, h);
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  const col = front ? IRON : shade(IRON_D, -0.2);
  fillLine(ctx, lgrad(ctx, cx - rx, 0, cx + rx, 0, [[0, shade(col, -0.35)], [0.3, shade(col, front ? 0.3 : 0.1)], [0.55, col], [1, shade(col, -0.45)]]), INK, 3.5);
  ctx.lineCap = 'round';
  const lip = (dy: number, c: string, lw: number) => {
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const [x, y] = pt(t0 + ((t1 - t0) * i) / N, dy);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.strokeStyle = c;
    ctx.lineWidth = lw;
    ctx.stroke();
  };
  lip(2.5, rgba(front ? GOLD : shade(GOLD, -0.35)), 3.5);
  lip(h - 2.5, 'rgba(8,8,20,0.5)', 2.5);
  for (let k = 1; k < 12; k++) {
    const t = t0 + ((t1 - t0) * k) / 12;
    const [x, y] = pt(t, 4);
    if (Math.abs(Math.sin(t)) < 0.25) continue;
    seam(ctx, x, y, x, y + h - 8);
    if (k % 2) rivet(ctx, x + 6, y + h / 2 - 2, 1.8, shade(GOLD, -0.1));
  }
}

/** An emitter on the ring: an iron housing, gold-rimmed, its lens (in the star's colour) or its finned back. */
function node(ctx: C2D, w: number, h: number, P: Pal | null): void {
  const cx = w / 2;
  const cy = h / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy - 16);
  ctx.lineTo(cx + 12, cy - 16);
  ctx.lineTo(cx + 16, cy - 4);
  ctx.lineTo(cx + 12, cy + 16);
  ctx.lineTo(cx - 12, cy + 16);
  ctx.lineTo(cx - 16, cy - 4);
  ctx.closePath();
  fillLine(ctx, metal(ctx, IRON, cx - 16, cy - 16, cx + 16, cy + 16), INK, 3);
  ctx.fillStyle = rgba(GOLD);
  ctx.fillRect(cx - 9, cy - 13, 18, 3);
  if (P) {
    glow(ctx, cx, cy + 2, 14, P.mid, 0.7);
    ctx.beginPath();
    ctx.arc(cx, cy + 2, 8.5, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 2, cy, 0, 9, [[0, P.core], [0.5, P.mid], [1, P.deep]]), INK, 2.5);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(cx - 3, cy - 1, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Its back: cooling fins.
    for (let k = -1; k <= 1; k++) {
      ctx.fillStyle = rgba(IRON_D);
      ctx.fillRect(cx + k * 7 - 2, cy - 6, 4, 18);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(cx + k * 7 - 2, cy - 6, 1.5, 18);
    }
  }
}

/** A crown spike: a tapering iron blade from (x, y) along angle a (0 straight up), gold at the tip. */
function spike(ctx: C2D, x: number, y: number, a: number, len: number, wid: number, dark: boolean): void {
  const ux = Math.sin(a);
  const uy = -Math.cos(a);
  const px = -uy;
  const py = ux;
  const tipX = x + ux * len;
  const tipY = y + uy * len;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(x + px * wid, y + py * wid);
    ctx.quadraticCurveTo(x + ux * len * 0.5 + px * wid * 0.7, y + uy * len * 0.5 + py * wid * 0.7, tipX, tipY);
    ctx.quadraticCurveTo(x + ux * len * 0.5 - px * wid * 0.7, y + uy * len * 0.5 - py * wid * 0.7, x - px * wid, y - py * wid);
    ctx.closePath();
  };
  path();
  const col = dark ? IRON_D : IRON;
  fillLine(ctx, lgrad(ctx, x - px * wid, y - py * wid, x + px * wid, y + py * wid, [[0, shade(col, dark ? 0.05 : 0.35)], [0.5, col], [1, shade(col, -0.45)]]), INK, 3);
  ctx.save();
  path();
  ctx.clip();
  ctx.beginPath();
  ctx.arc(tipX, tipY, len * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = rgba(dark ? shade(GOLD, -0.35) : GOLD);
  ctx.fill();
  ctx.restore();
  path();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = dark ? 'rgba(10,10,26,0.55)' : 'rgba(255,245,215,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + ux * len * 0.85, y + uy * len * 0.85);
  ctx.stroke();
}

/** Where the circlet's band runs across the star (seen from a little above: lowest in the middle). */
const bandY = (cy: number, x: number) => cy - 58 - (x * x) / 470;

/** The circlet's band, with its gold lips and rivets. */
function band(ctx: C2D, cx: number, cy: number, dark: boolean): void {
  ctx.beginPath();
  for (let x = -70; x <= 70; x += 5) ctx.lineTo(cx + x, bandY(cy, x) - 9);
  for (let x = 70; x >= -70; x -= 5) ctx.lineTo(cx + x, bandY(cy, x) + 9);
  ctx.closePath();
  const col = dark ? IRON_D : IRON;
  fillLine(ctx, lgrad(ctx, 0, cy - 80, 0, cy - 40, [[0, shade(col, 0.3)], [0.5, col], [1, shade(col, -0.4)]]), INK, 3.5);
  ctx.strokeStyle = rgba(dark ? shade(GOLD, -0.3) : GOLD);
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = -66; x <= 66; x += 5) ctx.lineTo(cx + x, bandY(cy, x) - 5.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(8,8,20,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = -66; x <= 66; x += 5) ctx.lineTo(cx + x, bandY(cy, x) + 5.5);
  ctx.stroke();
  for (let k = -3; k <= 3; k++) if (k) rivet(ctx, cx + k * 19, bandY(cy, k * 19), 2.2, shade(GOLD, -0.1));
}

/** The crown's spikes along the band: fanned out like rays, the middle one tallest. */
const SPIKES: readonly [number, number, number][] = [[-62, -0.95, 30], [-42, -0.62, 40], [-21, -0.3, 50], [0, 0, 60], [21, 0.3, 50], [42, 0.62, 40], [62, 0.95, 30]];
/** The far side's spikes, peeking over the star's top. */
const FAR: readonly [number, number, number][] = [[-34, -0.4, 34], [0, 0, 40], [34, 0.4, 34]];

/** Cuts the star's disc out of what's been painted (things behind its top edge). */
function cutStar(ctx: C2D, cx: number, cy: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(cx, cy, 83, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A heat-sink: a block of fins with a gold clamp under it. */
function fins(ctx: C2D, x: number, y: number, w: number, h: number): void {
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  fillLine(ctx, metal(ctx, IRON_D, x, y, x + w, y + h), INK, 3);
  for (let k = 0; k < 4; k++) {
    const fy = y + 4 + (k * (h - 8)) / 3;
    ctx.fillStyle = rgba(shade(IRON, 0.25));
    ctx.fillRect(x + 3, fy - 1.5, w - 6, 3);
    ctx.fillStyle = 'rgba(8,8,20,0.6)';
    ctx.fillRect(x + 3, fy + 1.5, w - 6, 1.5);
  }
  rivet(ctx, x + w / 2, y + h + 3, 3, GOLD);
}

/** A cut gem: pale facets (tinted the star's colour in the rig). */
function gemPaint(ctx: C2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;
  const pts: [number, number][] = [[0, -15], [11, -5], [8, 12], [0, 16], [-8, 12], [-11, -5]];
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y)));
  ctx.closePath();
  fillLine(ctx, '#e4e4ee', INK, 3);
  const facets: [number, number, number][] = [[0, 1, 1], [1, 2, 0.6], [2, 3, 0.4], [3, 4, 0.5], [4, 5, 0.8], [5, 0, 1]];
  for (const [a, b, l] of facets) {
    const [ax, ay] = pts[a]!;
    const [bx, by] = pts[b]!;
    ctx.beginPath();
    ctx.moveTo(cx + ax, cy + ay);
    ctx.lineTo(cx + bx, cy + by);
    ctx.lineTo(cx + bx * 0.4, cy + by * 0.4 - 1);
    ctx.lineTo(cx + ax * 0.4, cy + ay * 0.4 - 1);
    ctx.closePath();
    ctx.fillStyle = rgba(shade([215, 215, 225], l - 0.8));
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(cx - 3, cy - 5, 2.5, 0, Math.PI * 2);
  ctx.fill();
}

/** The mask's sun emblem: a gold disc with rays. */
function emblem(ctx: C2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const d = i % 2 ? r * 0.7 : r * 1.3;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  fillLine(ctx, rgba(GOLD), INK, 2);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - 1, y - 1, 0, r * 0.6, [[0, [255, 246, 210]], [1, shade(GOLD, -0.3)]]), INK, 1.5);
}

/** A polygon path. */
function poly(ctx: C2D, cx: number, cy: number, pts: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y)));
  ctx.closePath();
}

/** A thick cable or claw along points: ink, iron, a lit line. */
function cable(ctx: C2D, cx: number, pts: readonly (readonly [number, number])[], lw: number): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x, y) : ctx.moveTo(cx + x, y)));
  };
  path();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw + 7;
  ctx.stroke();
  path();
  ctx.strokeStyle = lgrad(ctx, cx - 60, 0, cx + 60, 0, [[0, shade(IRON, 0.4)], [0.5, IRON], [1, shade(IRON, -0.35)]]);
  ctx.lineWidth = lw;
  ctx.stroke();
  path();
  ctx.strokeStyle = 'rgba(255,240,210,0.3)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** The talons cupping it from below, on a hub with a hover emitter. */
function talons(ctx: C2D, cx: number, side: boolean): void {
  ctx.scale(K, K);
  ctx.translate(0, 10);
  const claws: [number, number][][] = side
    ? [[[-4, 58], [-34, 42], [-56, 18], [-62, -2]], [[4, 58], [36, 42], [58, 18], [64, 0]], [[2, 58], [10, 36], [8, 20]]]
    : [[[-6, 58], [-38, 40], [-60, 14], [-66, -6]], [[6, 58], [38, 40], [60, 14], [66, -6]], [[0, 56], [0, 34], [0, 18]]];
  for (const c of claws) {
    cable(ctx, cx, c, 11);
    const [tx, ty] = c[c.length - 1]!;
    ctx.beginPath();
    ctx.arc(cx + tx, ty, 6.5, 0, Math.PI * 2);
    fillLine(ctx, rgba(GOLD), INK, 2.5);
  }
  ctx.beginPath();
  ctx.moveTo(cx - 22, 48);
  ctx.lineTo(cx + 22, 48);
  ctx.lineTo(cx + 14, 78);
  ctx.lineTo(cx - 14, 78);
  ctx.closePath();
  fillLine(ctx, metal(ctx, IRON, cx - 22, 48, cx + 14, 78), INK, 3.5);
  ctx.fillStyle = rgba(GOLD);
  ctx.fillRect(cx - 19, 54, 38, 4);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(cx - 19, 54, 38, 4);
  ctx.beginPath();
  ctx.ellipse(cx, 80, 12, 5, 0, 0, Math.PI * 2);
  fillLine(ctx, '#0b0a16', INK, 3);
  for (const k of [-1, 0, 1]) rivet(ctx, cx + k * 11 + (side ? 2 : 0), 67, 2, shade(GOLD, -0.2));
}

export function solarParts() {
  const { out, add } = partList('bso');

  // The star, blue and yellow (swapped in a burst when it changes).
  add('sunY', SO_R * 2 + 12, SO_R * 2 + 12, 0.5, 0.5, (ctx) => sphere(ctx, YEL, 13));
  add('sunB', SO_R * 2 + 12, SO_R * 2 + 12, 0.5, 0.5, (ctx) => sphere(ctx, BLU, 13));
  // Its boiling surface (white, added on and tinted, turning slowly).
  add('surf', 160, 160, 0.5, 0.5, (ctx) => {
    const r = rng(31);
    for (let k = 0; k < 90; k++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 74;
      glow(ctx, 80 + Math.cos(a) * d, 80 + Math.sin(a) * d, 5 + r() * 10, [255, 255, 255], 0.35 + r() * 0.3);
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    for (let k = 0; k < 10; k++) {
      const a = r() * Math.PI * 2;
      ctx.lineWidth = 2 + r() * 2;
      ctx.beginPath();
      ctx.arc(80, 80, 20 + r() * 50, a, a + 0.4 + r() * 0.5);
      ctx.stroke();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = radial(ctx, 80, 80, 40, 78, [[0, [255, 255, 255], 1], [1, [255, 255, 255], 0]]);
    ctx.fillRect(0, 0, 160, 160);
    ctx.restore();
  });
  // A white-hot disc over it (it blazes as it flares).
  add('hot', 200, 200, 0.5, 0.5, (ctx) => {
    ctx.fillStyle = radial(ctx, 100, 100, 0, 98, [[0, [255, 255, 255], 1], [0.78, [255, 255, 255], 0.95], [1, [255, 255, 255], 0]]);
    ctx.fillRect(0, 0, 200, 200);
  });
  add('glow', 128, 128, 0.5, 0.5, (ctx, w, h) => softGlow(ctx, w, h));
  // Corona rays and prominences, each in both colours.
  add('rayY', 60, 124, 0.5, 0.9, (ctx, w, h) => ray(ctx, YEL, w, h));
  add('rayB', 60, 124, 0.5, 0.9, (ctx, w, h) => ray(ctx, BLU, w, h));
  add('promY', 120, 76, 0.5, 0.92, (ctx, w, h) => prominence(ctx, YEL, w, h));
  add('promB', 120, 76, 0.5, 0.92, (ctx, w, h) => prominence(ctx, BLU, w, h));

  // The ring round its middle: its far half (the inner wall, behind the star) and its near half (in front).
  add('ringB', 300, 100, 0.5, 0.45, (ctx) => ringBand(ctx, 150, 45, false));
  add('ringF', 300, 100, 0.5, 0.45, (ctx) => ringBand(ctx, 150, 45, true));
  add('nodeY', 36, 38, 0.5, 0.5, (ctx, w, h) => node(ctx, w, h, YEL));
  add('nodeB', 36, 38, 0.5, 0.5, (ctx, w, h) => node(ctx, w, h, BLU));
  add('nodeK', 36, 38, 0.5, 0.5, (ctx, w, h) => node(ctx, w, h, null));

  // The crown from the front: the far spikes peeking over the star's top, the band across it, the near spikes, the
  // gem's socket. Its pivot is the star's centre.
  add('crownF', Math.ceil(220 * K), Math.ceil(160 * K), 0.5, 1, (ctx, w, h) => {
    ctx.translate(w / 2, h);
    ctx.scale(K, K);
    const cx = 0;
    const cy = 0;
    for (const [x, a, len] of FAR) spike(ctx, cx + x, cy - 82 - 6, a, len, 8, true);
    cutStar(ctx, cx, cy);
    band(ctx, cx, cy, false);
    for (const [x, a, len] of SPIKES) spike(ctx, cx + x, bandY(cy, x) - 6, a, len, x ? 9 : 11, false);
    ctx.beginPath();
    ctx.ellipse(cx, cy - 64, 15, 18, 0, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GOLD, cx - 15, cy - 82, cx + 15, cy - 46), INK, 3);
  });
  // From behind: the same circlet, its spikes' dark backs, a heat-sink and cables where the gem would be.
  add('crownB', Math.ceil(220 * K), Math.ceil(160 * K), 0.5, 1, (ctx, w, h) => {
    ctx.translate(w / 2, h);
    ctx.scale(K, K);
    const cx = 0;
    const cy = 0;
    for (const [x, a, len] of FAR) spike(ctx, cx + x, cy - 82 - 6, a, len, 8, false);
    cutStar(ctx, cx, cy);
    band(ctx, cx, cy, true);
    for (const [x, a, len] of SPIKES) spike(ctx, cx + x, bandY(cy, x) - 6, a, len, x ? 9 : 11, true);
    for (const s of [-1, 1]) cable(ctx, cx, [[s * 10, cy - 52], [s * 16, cy - 38], [s * 14, cy - 22]], 4.5);
    fins(ctx, cx - 16, cy - 80, 32, 26);
  });
  // In profile (facing right): the circlet edge-on, its spikes fanned, the gem a sliver at the front, fins behind.
  add('crownS', Math.ceil(220 * K), Math.ceil(160 * K), 0.5, 1, (ctx, w, h) => {
    ctx.translate(w / 2, h);
    ctx.scale(K, K);
    const cx = 0;
    const cy = 0;
    for (const [x, a, len] of [[-20, -0.2, 38], [20, 0.2, 38]] as const) spike(ctx, cx + x, cy - 82 - 6, a, len, 8, true);
    cutStar(ctx, cx, cy);
    const at = (x: number) => cy - 62 - (x * x) / 700 + x * 0.06;
    ctx.beginPath();
    for (let x = -72; x <= 72; x += 4) ctx.lineTo(cx + x, at(x) - 9);
    for (let x = 72; x >= -72; x -= 4) ctx.lineTo(cx + x, at(x) + 9);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, cy - 80, 0, cy - 40, [[0, shade(IRON, 0.3)], [0.5, IRON], [1, shade(IRON, -0.4)]]), INK, 3.5);
    ctx.strokeStyle = rgba(GOLD);
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = -68; x <= 68; x += 4) ctx.lineTo(cx + x, at(x) - 5.5);
    ctx.stroke();
    for (const k of [-2, -1, 1, 2]) rivet(ctx, cx + k * 24, at(k * 24), 2.2, shade(GOLD, -0.1));
    for (const [x, a, len] of [[-60, -0.9, 32], [-34, -0.5, 44], [-6, -0.12, 56], [22, 0.25, 54], [48, 0.6, 44], [68, 0.95, 30]] as const) {
      spike(ctx, cx + x, at(x) - 6, a, len, 9, false);
    }
    ctx.beginPath();
    ctx.ellipse(cx + 72, at(72) - 2, 6, 15, 0.1, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GOLD, cx + 66, cy - 80, cx + 78, cy - 50), INK, 2.5);
    fins(ctx, cx - 88, at(-72) - 14, 18, 24);
  });
  add('gem', 30, 36, 0.5, 0.5, (ctx, w, h) => gemPaint(ctx, w, h));

  // The mask from the front: an iron tyrant's face, scowling brow, slit eye sockets, a nose ridge, a sun on the brow,
  // brackets at the temples. Its mouth is open below (the jaw is its own part).
  add('maskF', 156, 124, 0.5, 0.5, (ctx) => {
    const cx = 78;
    const cy = 62;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.rect(cx + s * 68 - 7, cy - 28, 14, 20);
      fillLine(ctx, metal(ctx, IRON_D, cx + s * 68 - 7, cy - 28, cx + s * 68 + 7, cy - 8), INK, 3);
      rivet(ctx, cx + s * 68, cy - 18, 3, GOLD);
    }
    const P: [number, number][] = [[-58, -36], [-34, -50], [-10, -46], [0, -54], [10, -46], [34, -50], [58, -36], [62, -12], [52, 12], [38, 30], [14, 27], [0, 31], [-14, 27], [-38, 30], [-52, 12], [-62, -12]];
    poly(ctx, cx, cy, P);
    fillLine(ctx, metal(ctx, IRON, cx - 60, cy - 54, cx + 40, cy + 30), INK, LW);
    ctx.save();
    poly(ctx, cx, cy, P);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    poly(ctx, cx, cy, [[-62, -8], [-20, 4], [-38, 30], [-54, 12]]);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,10,0.25)';
    poly(ctx, cx, cy, [[62, -8], [20, 4], [38, 30], [54, 12]]);
    ctx.fill();
    ctx.fillStyle = lgrad(ctx, cx - 9, 0, cx + 9, 0, [[0, shade(IRON, 0.5)], [0.5, shade(IRON, 0.1)], [1, shade(IRON, -0.4)]]);
    poly(ctx, cx, cy, [[-4, -30], [4, -30], [9, 16], [0, 22], [-9, 16]]);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = rgba(GOLD);
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const [x, y] of [[-56, -33], [-34, -46], [-10, -42], [0, -50], [10, -42], [34, -46], [56, -33]] as const) ctx.lineTo(cx + x, cy + y);
    ctx.stroke();
    for (const s of [-1, 1]) {
      poly(ctx, cx, cy, [[s * 48, -22], [s * 12, -12], [s * 14, -1], [s * 44, -8]]);
      fillLine(ctx, '#07060f', INK, 3);
      seam(ctx, cx + s * 54, cy - 2, cx + s * 30, cy + 8);
    }
    emblem(ctx, cx, cy - 33, 8);
    rivets(ctx, cx - 30, cy + 20, cx - 46, cy + 4, 2, 2.2, GOLD);
    rivets(ctx, cx + 30, cy + 20, cx + 46, cy + 4, 2, 2.2, GOLD);
  });
  // The jaw: a heavy chin plate with a grille of teeth (it drops open as it flares).
  add('jawF', 80, 40, 0.5, 0.05, (ctx) => {
    const cx = 40;
    poly(ctx, cx, 0, [[-36, 2], [36, 2], [26, 24], [0, 36], [-26, 24]]);
    fillLine(ctx, metal(ctx, IRON, cx - 36, 2, cx + 20, 36), INK, 3.5);
    for (let k = -3; k <= 3; k++) {
      ctx.fillStyle = 'rgba(8,8,20,0.7)';
      ctx.fillRect(cx + k * 8 - 1.5, 5, 3, 10);
    }
    ctx.strokeStyle = rgba(GOLD);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 22, 22);
    ctx.lineTo(cx, 31);
    ctx.lineTo(cx + 22, 22);
    ctx.stroke();
  });
  // An eye: a white-hot slit with a glow (added on and tinted in the rig).
  add('eye', 48, 24, 0.5, 0.5, (ctx, w, h) => {
    glow(ctx, w / 2, h / 2, w * 0.48, [255, 255, 255], 0.55);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(4, h / 2 - 2);
    ctx.quadraticCurveTo(w / 2, h / 2 - 7, w - 4, h / 2);
    ctx.quadraticCurveTo(w / 2, h / 2 + 6, 4, h / 2 - 2);
    ctx.fill();
  });

  // The mask in profile (facing right): brow jutting, a dip at the eye, the nose, the lip; its back edge hugging
  // the star, a bracket at the temple.
  add('maskS', 90, 130, 0.35, 0.5, (ctx) => {
    const cx = 31;
    const cy = 65;
    ctx.beginPath();
    ctx.rect(cx - 22, cy - 30, 16, 20);
    fillLine(ctx, metal(ctx, IRON_D, cx - 22, cy - 30, cx - 6, cy - 10), INK, 3);
    rivet(ctx, cx - 14, cy - 20, 3, GOLD);
    poly(ctx, cx, cy, [[-12, -54], [14, -54], [38, -42], [42, -30], [30, -22], [30, -10], [46, 6], [32, 12], [32, 28], [-6, 30], [-12, 4]]);
    fillLine(ctx, metal(ctx, IRON, cx - 12, cy - 54, cx + 46, cy + 30), INK, LW);
    // Its face, foreshortened along the profile: a lit band (the side we see is its cheek and temple).
    const edge: [number, number][] = [[14, -54], [38, -42], [42, -30], [30, -22], [30, -10], [46, 6], [32, 12], [32, 28]];
    poly(ctx, cx, cy, [...edge, ...edge.slice().reverse().map(([x, y]) => [x - 9, y] as [number, number])]);
    ctx.fillStyle = rgba(shade(IRON, 0.3), 0.9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,8,20,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    edge.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x - 9, cy + y) : ctx.moveTo(cx + x - 9, cy + y)));
    ctx.stroke();
    poly(ctx, cx, cy, [[-12, -54], [14, -54], [38, -42], [42, -30], [30, -22], [30, -10], [46, 6], [32, 12], [32, 28], [-6, 30], [-12, 4]]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = LW;
    ctx.stroke();
    ctx.strokeStyle = rgba(GOLD);
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 50);
    ctx.lineTo(cx + 14, cy - 50);
    ctx.lineTo(cx + 36, cy - 39);
    ctx.stroke();
    poly(ctx, cx, cy, [[32, -26], [10, -22], [12, -14], [30, -16]]);
    fillLine(ctx, '#07060f', INK, 2.5);
    seam(ctx, cx - 4, cy - 2, cx + 22, cy + 10);
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + 31, cy - 9);
    ctx.lineTo(cx + 43, cy + 5);
    ctx.stroke();
    emblem(ctx, cx + 20, cy - 41, 5);
    rivets(ctx, cx + 2, cy + 22, cx + 2, cy - 40, 3, 2.2, GOLD);
  });
  add('jawS', 56, 40, 0.3, 0.05, (ctx) => {
    const x0 = 16;
    poly(ctx, x0, 0, [[-6, 2], [32, 2], [34, 18], [22, 32], [-4, 30]]);
    fillLine(ctx, metal(ctx, IRON, x0 - 6, 2, x0 + 34, 32), INK, 3.5);
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = 'rgba(8,8,20,0.7)';
      ctx.fillRect(x0 + 10 + k * 7, 5, 3, 9);
    }
    ctx.strokeStyle = rgba(GOLD);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x0 + 2, 26);
    ctx.lineTo(x0 + 22, 28);
    ctx.lineTo(x0 + 31, 18);
    ctx.stroke();
  });

  // Its back: a reactor hatch bolted on (radial vents round a glass window), a strap round the star, conduits up to
  // the crown and down to the talons.
  add('backF', 170, 170, 0.5, 0.5, (ctx) => {
    const cx = 85;
    const cy = 85;
    for (const s of [-1, 1]) {
      cable(ctx, cx, [[s * 16, cy - 36], [s * 26, cy - 58], [s * 14, cy - 80]], 6.5);
      cable(ctx, cx, [[s * 16, cy + 36], [s * 24, cy + 56], [s * 14, cy + 78]], 6.5);
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy - 46, 78, 64, 0, Math.PI * 0.18, Math.PI * 0.82);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 16;
    ctx.stroke();
    ctx.strokeStyle = metal(ctx, IRON, cx - 70, cy, cx + 70, cy + 20);
    ctx.lineWidth = 11;
    ctx.stroke();
    ctx.strokeStyle = rgba(GOLD, 0.9);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GOLD, cx - 42, cy - 42, cx + 42, cy + 42), INK, LW);
    ctx.beginPath();
    ctx.arc(cx, cy, 35, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, IRON, cx - 35, cy - 35, cx + 35, cy + 35), INK, 3);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26);
      ctx.rotate(a);
      ctx.fillStyle = '#0a0914';
      ctx.fillRect(-6, -2.2, 12, 4.4);
      ctx.restore();
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      rivet(ctx, cx + Math.cos(a) * 38.5, cy + Math.sin(a) * 38.5, 2.2, shade(GOLD, -0.2));
    }
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 4, cy - 4, 0, 16, [[0, [90, 90, 110]], [1, [14, 12, 26]]]), INK, 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 11, Math.PI * 1.1, Math.PI * 1.5);
    ctx.stroke();
  });
  add('keelF', Math.ceil(160 * K), Math.ceil(92 * K), 0.5, 0.05, (ctx) => talons(ctx, 80, false));
  add('keelS', Math.ceil(160 * K), Math.ceil(92 * K), 0.5, 0.05, (ctx) => talons(ctx, 80, true));

  return out;
}
