// Flicker (level 40): a glitching wraith-machine of ice crystal and dark steel. A faceted holographic hull with a
// pink heart, an angular helm with a slit visor under a broken halo, floating arm segments ending in an emitter
// claw, and a tail of loose crystal shards in place of legs. The rig adds the glitch: ghosts, slices, static.
// Three views of it (owner, 2026-12-18: four sides, as the cadets have): the front (heart, visor), the back (a
// crystal spine with steel vertebrae, shoulder-blade shards, cables, a window onto its heart) and the profile
// (facing right; the rig mirrors it for left).
import {
  type C2D, DARK, DEEP, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba, rivet, rivets, rr,
  seam, shade, softGlow, STEEL,
} from './kit';

export const FL_ICE: RGB = hex('#c9f7ff');
export const FL_PINK: RGB = hex('#ff3fa4');
const FROST: RGB = hex('#7fd8f0');
const NAVY: RGB = hex('#1b2440');
/** The back armour's gunmetal. */
const GUN: RGB = hex('#4a5678');

/** The arm's bones (shoulder to elbow, elbow to wrist), shared with the rig. */
export const FL_ARM = { upper: 62, fore: 58 } as const;
/** The torso's outline (from its pivot at the chest), shared with the rig for the scan band. */
export const FL_TORSO: readonly [number, number][] = [[0, -74], [44, -66], [82, -42], [70, -10], [50, 32], [26, 78], [0, 108],
  [-26, 78], [-50, 32], [-70, -10], [-82, -42], [-44, -66]];

/** The torso's side outline (facing +x, from the same pivot), shared with the rig for the scan band. */
export const FL_TORSO_S: readonly [number, number][] = [[-18, -74], [20, -72], [46, -54], [54, -26], [46, 8], [30, 48], [14, 84],
  [2, 108], [-10, 86], [-24, 46], [-36, 4], [-44, -34], [-38, -62]];

/** Traces a closed polygon. */
function poly(ctx: C2D, pts: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** A cable: a dark sheathed line with a pink light running in it, through three points. */
function cable(ctx: C2D, x0: number, y0: number, mx: number, my: number, x1: number, y1: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const [lw, c] of [[9, INK], [5.5, rgba(DARK)], [1.8, rgba(FL_PINK, 0.95)]] as const) {
    ctx.strokeStyle = c;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(mx, my, x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

/** The points of an elliptical band's arc (outer from a0 to a1, inner back), for a ring seen edge-on. */
function bandArc(cx: number, cy: number, rxo: number, ryo: number, rxi: number, ryi: number, a0: number, a1: number): [number, number][] {
  const pts: [number, number][] = [];
  const N = 8;
  for (let i = 0; i <= N; i++) {
    const a = a0 + ((a1 - a0) * i) / N;
    pts.push([cx + Math.cos(a) * rxo, cy + Math.sin(a) * ryo]);
  }
  for (let i = N; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / N;
    pts.push([cx + Math.cos(a) * rxi, cy + Math.sin(a) * ryi]);
  }
  return pts;
}

/** Faceted crystal glass inside a closed path already traced: a pale gradient, facet triangles from `c`, scanlines. */
function crystal(ctx: C2D, pts: [number, number][], cx: number, cy: number, base: RGB, x0: number, y0: number, x1: number, y1: number): void {
  const trace = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  };
  trace();
  ctx.fillStyle = lgrad(ctx, x0, y0, x1, y1, [[0, shade(base, 0.7)], [0.45, base], [1, shade(base, -0.45)]]);
  ctx.fill();
  ctx.save();
  trace();
  ctx.clip();
  // Facets: alternate light and dark triangles fanning from the centre.
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[(i + 1) % pts.length]!;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.22)' : 'rgba(10,40,80,0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  // Scanlines.
  ctx.fillStyle = 'rgba(20,60,110,0.16)';
  for (let y = y0; y < y1; y += 4) ctx.fillRect(x0, y, x1 - x0, 1.5);
  ctx.restore();
  trace();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** A crystal shard (a long kite), pointing down from its top. */
function shard(ctx: C2D, cx: number, top: number, w: number, h: number, base: RGB): void {
  const pts: [number, number][] = [[cx, top], [cx + w / 2, top + h * 0.3], [cx + w * 0.2, top + h], [cx - w * 0.2, top + h * 0.85], [cx - w / 2, top + h * 0.25]];
  crystal(ctx, pts, cx, top + h * 0.35, base, cx - w / 2, top, cx + w / 2, top + h);
}

export function flickerParts() {
  const { out, add } = partList('bfl');

  // The torso: a steel frame round a faceted crystal hull, ribs across it, a socket for the heart.
  add('torso', 176, 196, 0.5, 80 / 196, (ctx, w) => {
    const cx = w / 2;
    const cy = 80;
    const P = (k: number): [number, number][] => FL_TORSO.map(([x, y]) => [cx + x * k, cy + y * k]);
    // The frame.
    ctx.beginPath();
    P(1).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    fillLine(ctx, metal(ctx, NAVY, cx - 82, cy - 74, cx + 40, cy + 108), INK, LW);
    // The crystal inside.
    crystal(ctx, P(0.84), cx, cy - 4, FROST, cx - 70, cy - 62, cx + 50, cy + 92);
    // Steel ribs, a collar and a spine.
    for (const [y, k] of [[-30, 0.86], [10, 0.7], [46, 0.48]] as const) {
      ctx.beginPath();
      ctx.moveTo(cx - 70 * k, cy + y - 8);
      ctx.lineTo(cx, cy + y + 6);
      ctx.lineTo(cx + 70 * k, cy + y - 8);
      ctx.lineTo(cx + 70 * k, cy + y - 1);
      ctx.lineTo(cx, cy + y + 13);
      ctx.lineTo(cx - 70 * k, cy + y - 1);
      ctx.closePath();
      fillLine(ctx, metal(ctx, STEEL, cx - 70, cy + y - 8, cx + 70, cy + y + 13), INK, 2.5);
    }
    rr(ctx, cx - 30, cy - 76, 60, 16, 6);
    fillLine(ctx, metal(ctx, DARK, cx - 30, cy - 76, cx + 30, cy - 60), INK, 3);
    rivets(ctx, cx - 20, cy - 68, cx + 20, cy - 68, 3, 2.6);
    // Heart socket.
    ctx.beginPath();
    ctx.moveTo(cx, cy - 34);
    ctx.lineTo(cx + 24, cy - 6);
    ctx.lineTo(cx, cy + 24);
    ctx.lineTo(cx - 24, cy - 6);
    ctx.closePath();
    fillLine(ctx, metal(ctx, DARK, cx - 24, cy - 34, cx + 24, cy + 24), INK, 3);
    // Shoulder sockets and the tail's emitter point.
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * 66, cy - 40, 9, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, cx + s * 66 - 3, cy - 43, 0, 10, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, 2.5);
    }
    ctx.beginPath();
    ctx.arc(cx, cy + 100, 7, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 2, cy + 98, 0, 8, [[0, [255, 255, 255]], [1, FL_PINK]]), INK, 2.5);
  });

  // The heart: a pale diamond (tinted pink in the rig) with an inner facet.
  add('heart', 44, 54, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    glow(ctx, c, h / 2, 22, [255, 255, 255], 0.5);
    ctx.beginPath();
    ctx.moveTo(c, 4);
    ctx.lineTo(w - 5, h / 2);
    ctx.lineTo(c, h - 4);
    ctx.lineTo(5, h / 2);
    ctx.closePath();
    fillLine(ctx, radial(ctx, c - 4, h / 2 - 6, 0, 26, [[0, [255, 255, 255]], [0.5, [236, 236, 244]], [1, [170, 170, 190]]]), INK, 2.5);
    ctx.strokeStyle = 'rgba(120,110,140,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(5, h / 2);
    ctx.lineTo(c, h / 2 - 8);
    ctx.lineTo(w - 5, h / 2);
    ctx.moveTo(c, h / 2 - 8);
    ctx.lineTo(c, h - 4);
    ctx.stroke();
  });

  // The helm: three crest shards, an angular face plate, a slit visor.
  add('head', 104, 100, 0.5, 0.62, (ctx, w) => {
    const cx = w / 2;
    // Crest shards.
    for (const [dx, top, sw, sh] of [[-28, 10, 20, 44], [28, 10, 20, 44], [0, 0, 26, 56]] as const) {
      ctx.save();
      ctx.translate(cx + dx, top + sh);
      ctx.rotate(dx * -0.012);
      ctx.scale(1, -1);
      shard(ctx, 0, 0, sw, sh, FL_ICE);
      ctx.restore();
    }
    // Face plate.
    const face: [number, number][] = [[cx - 40, 40], [cx + 40, 40], [cx + 46, 62], [cx + 26, 94], [cx, 98], [cx - 26, 94], [cx - 46, 62]];
    ctx.beginPath();
    face.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    fillLine(ctx, metal(ctx, NAVY, cx - 46, 40, cx + 30, 98), INK, LW);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(cx - 46, 40, 92, 6);
    ctx.restore();
    // Cheek crystals.
    for (const s of [-1, 1]) {
      const pts: [number, number][] = [[cx + s * 42, 56], [cx + s * 30, 66], [cx + s * 22, 90], [cx + s * 36, 76]];
      crystal(ctx, pts, cx + s * 32, 70, FROST, cx - 46, 56, cx + 46, 90);
    }
    // The visor: a dark V slit.
    ctx.beginPath();
    ctx.moveTo(cx - 34, 54);
    ctx.lineTo(cx, 66);
    ctx.lineTo(cx + 34, 54);
    ctx.lineTo(cx + 30, 64);
    ctx.lineTo(cx, 76);
    ctx.lineTo(cx - 30, 64);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 54, 0, 76, [[0, hex('#2a0a1e')], [1, DEEP]]), INK, 2.5);
    rivet(ctx, cx, 86, 3, STEEL);
  });

  // The visor's light (pale; the rig tints it pink and makes it flare).
  add('visor', 76, 26, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.beginPath();
    ctx.moveTo(c - 30, 4);
    ctx.lineTo(c, 14);
    ctx.lineTo(c + 30, 4);
    ctx.lineTo(c + 27, 9);
    ctx.lineTo(c, 21);
    ctx.lineTo(c - 27, 9);
    ctx.closePath();
    ctx.fill();
    void h;
  });

  // The broken halo: eight crystal arcs with gaps, behind the helm.
  add('halo', 156, 156, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    for (let k = 0; k < 8; k++) {
      if (k === 3) continue;
      const a0 = (k / 8) * Math.PI * 2 + 0.08;
      const a1 = a0 + (Math.PI * 2) / 8 - 0.22;
      ctx.beginPath();
      ctx.arc(cx, cy, 70, a0, a1);
      ctx.arc(cx, cy, 58 + (k % 2) * 4, a1, a0, true);
      ctx.closePath();
      fillLine(ctx, lgrad(ctx, cx - 70, cy - 70, cx + 70, cy + 70, [[0, [255, 255, 255]], [0.5, [220, 230, 240]], [1, [150, 160, 180]]]), INK, 2.5);
    }
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 64, cy + Math.sin(a) * 64, 4, 0, Math.PI * 2);
      fillLine(ctx, 'rgba(255,255,255,1)', INK, 2);
    }
  });

  // A shoulder pauldron: a faceted crystal shell on a steel cap.
  add('pauldron', 80, 66, 0.5, 0.45, (ctx, w, h) => {
    const c = w / 2;
    const pts: [number, number][] = [[c - 34, 40], [c - 26, 10], [c, 2], [c + 30, 12], [c + 38, 42], [c + 10, 60], [c - 20, 58]];
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    fillLine(ctx, metal(ctx, NAVY, 0, 0, w, h), INK, LW);
    crystal(ctx, pts.map(([x, y]) => [c + (x - c) * 0.78, 30 + (y - 30) * 0.78] as [number, number]), c, 26, FL_ICE, 0, 0, w, h);
    rr(ctx, c - 22, 44, 44, 12, 5);
    fillLine(ctx, metal(ctx, STEEL, c - 22, 44, c + 22, 56), INK, 2.5);
    rivets(ctx, c - 14, 50, c + 14, 50, 3, 2.2);
  });

  // Arm bones: crystal segments in steel sleeves, down from their joint.
  add('upper', 44, FL_ARM.upper + 20, 0.5, 11 / (FL_ARM.upper + 20), (ctx, w) => {
    const L = FL_ARM.upper;
    const c = w / 2;
    crystal(ctx, [[c - 15, 12], [c + 17, 14], [c + 12, L + 2], [c, L + 14], [c - 12, L + 2], [c - 18, L * 0.4]], c, L * 0.45, FROST, c - 18, 10, c + 17, L + 14);
    rr(ctx, c - 16, 20, 32, 11, 4);
    fillLine(ctx, metal(ctx, STEEL, c - 16, 20, c + 16, 31), INK, 2.5);
    rivets(ctx, c - 9, 25.5, c + 9, 25.5, 3, 2);
    ctx.beginPath();
    ctx.arc(c, 11, 11, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 3, 7, 0, 10, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, 2.5);
  });
  add('fore', 42, FL_ARM.fore + 18, 0.5, 10 / (FL_ARM.fore + 18), (ctx, w) => {
    const L = FL_ARM.fore;
    const c = w / 2;
    crystal(ctx, [[c - 12, 10], [c + 12, 10], [c + 18, L * 0.6], [c + 9, L + 8], [c - 9, L + 8], [c - 18, L * 0.6]], c, L * 0.5, FL_ICE, c - 18, 8, c + 18, L + 8);
    for (const y of [L * 0.3, L * 0.78]) {
      rr(ctx, c - 17, y, 34, 9, 3);
      fillLine(ctx, metal(ctx, NAVY, c - 17, y, c + 17, y + 9), INK, 2.5);
    }
    ctx.beginPath();
    ctx.arc(c, 10, 10, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 3, 6, 0, 9, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, 2.5);
  });

  // The emitter claw: a steel ring round a lens, three crystal talons; points along +x from its wrist.
  add('hand', 110, 94, 0.14, 0.5, (ctx, w, h) => {
    ctx.translate(0, h / 2);
    ctx.scale(1.3, 1.3);
    ctx.translate(0, -36);
    const cy = 36;
    for (const [a, l] of [[-0.75, 34], [0, 38], [0.75, 34]] as const) {
      ctx.save();
      ctx.translate(40, cy);
      ctx.rotate(a);
      crystal(ctx, [[8, -6], [l, -4], [l + 12, 0], [l, 4], [8, 6]], l * 0.5, 0, FL_ICE, 8, -6, l + 12, 6);
      ctx.restore();
    }
    rr(ctx, 4, cy - 10, 22, 20, 6);
    fillLine(ctx, metal(ctx, STEEL, 4, cy - 10, 26, cy + 10), INK, 2.5);
    ctx.beginPath();
    ctx.arc(40, cy, 17, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, NAVY, 23, cy - 17, 57, cy + 17), INK, 3);
    ctx.beginPath();
    ctx.arc(40, cy, 10, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, 37, cy - 3, 0, 11, [[0, [255, 255, 255]], [0.45, shade(FL_PINK, 0.4)], [1, FL_PINK]]), INK, 2.5);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.fillStyle = rgba(FL_ICE);
      ctx.fillRect(40 + Math.cos(a) * 14 - 1.5, cy + Math.sin(a) * 14 - 1.5, 3, 3);
    }
  });

  // --- The back. The torso from behind: gunmetal back armour, two shoulder-blade crystals, cables from the shoulders
  // into a crystal spine with steel vertebrae, vents, and a window in the spine onto its pink heart.
  add('torsoB', 176, 196, 0.5, 80 / 196, (ctx, w) => {
    const cx = w / 2;
    const cy = 80;
    const P = (k: number): [number, number][] => FL_TORSO.map(([x, y]) => [cx + x * k, cy + y * k]);
    poly(ctx, P(1));
    fillLine(ctx, metal(ctx, NAVY, cx - 82, cy - 74, cx + 40, cy + 108), INK, LW);
    poly(ctx, P(0.86));
    fillLine(ctx, metal(ctx, GUN, cx - 70, cy - 64, cx + 50, cy + 94), INK, 3);
    ctx.save();
    poly(ctx, P(0.86));
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, cy - 66, w, 6);
    // Panel seams across the back plate.
    for (const s of [-1, 1]) {
      seam(ctx, cx + s * 24, cy + 14, cx + s * 54, cy + 4);
      seam(ctx, cx + s * 20, cy + 60, cx + s * 34, cy + 40);
    }
    ctx.restore();
    // Shoulder-blade crystals.
    for (const s of [-1, 1]) {
      crystal(ctx, [[cx + s * 16, cy - 58], [cx + s * 60, cy - 50], [cx + s * 70, cy - 38], [cx + s * 50, cy + 2], [cx + s * 22, cy - 10]],
        cx + s * 42, cy - 30, FL_ICE, cx - 70, cy - 58, cx + 70, cy + 2);
    }
    // Cables from the shoulders into the spine.
    for (const s of [-1, 1]) cable(ctx, cx + s * 62, cy - 34, cx + s * 52, cy + 30, cx + s * 12, cy + 44);
    // Vents either side of the spine, lit from inside.
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        rr(ctx, cx + s * 30 - 11, cy + 58 + k * 9 - k * 2, 22 - k * 4, 5.5, 2.5);
        fillLine(ctx, rgba(DEEP), INK, 1.8);
        ctx.fillStyle = rgba(FL_PINK, 0.7);
        ctx.fillRect(cx + s * 30 - 8 + k * 2, cy + 60 + k * 7, 16 - k * 4, 1.5);
      }
    }
    // The spine: a crystal column with steel vertebrae.
    crystal(ctx, [[cx, cy - 72], [cx + 13, cy - 60], [cx + 10, cy + 70], [cx, cy + 100], [cx - 10, cy + 70], [cx - 13, cy - 60]], cx, cy, FROST,
      cx - 13, cy - 72, cx + 13, cy + 100);
    for (const [y, hw] of [[-50, 22], [-28, 20], [24, 18], [46, 15], [68, 12]] as const) {
      rr(ctx, cx - hw, cy + y - 4, hw * 2, 9, 3.5);
      fillLine(ctx, metal(ctx, STEEL, cx - hw, cy + y - 4, cx + hw, cy + y + 5), INK, 2.5);
      rivet(ctx, cx - hw + 5, cy + y + 0.5, 2, STEEL);
      rivet(ctx, cx + hw - 5, cy + y + 0.5, 2, STEEL);
    }
    // A porthole in the spine onto its heart: a steel collar, the pink light, two bars across it.
    glow(ctx, cx, cy - 2, 24, FL_PINK, 0.5);
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 16, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, cx - 16, cy - 18, cx + 16, cy + 14), INK, 3);
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 10.5, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 2, cy - 5, 0, 12, [[0, [255, 255, 255]], [0.4, shade(FL_PINK, 0.45)], [1, FL_PINK]]), INK, 2.5);
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      ctx.save();
      ctx.translate(cx, cy - 2);
      ctx.rotate(a);
      rr(ctx, -11, -2, 22, 4, 2);
      fillLine(ctx, rgba(DARK), INK, 1.5);
      ctx.restore();
    }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      rivet(ctx, cx + Math.cos(a) * 13.5, cy - 2 + Math.sin(a) * 13.5, 1.6, STEEL);
    }
    rr(ctx, cx - 30, cy - 76, 60, 16, 6);
    fillLine(ctx, metal(ctx, DARK, cx - 30, cy - 76, cx + 30, cy - 60), INK, 3);
    rivets(ctx, cx - 20, cy - 68, cx + 20, cy - 68, 3, 2.6);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * 66, cy - 40, 9, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, cx + s * 66 - 3, cy - 43, 0, 10, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, 2.5);
    }
    ctx.beginPath();
    ctx.arc(cx, cy + 100, 7, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 2, cy + 98, 0, 8, [[0, [255, 255, 255]], [1, FL_PINK]]), INK, 2.5);
  });

  // The helm from behind: the crest, a gunmetal back plate with vents and seams, a pink node, the neck coupling.
  add('headB', 104, 100, 0.5, 0.62, (ctx, w) => {
    const cx = w / 2;
    for (const [dx, top, sw, sh] of [[-28, 10, 20, 44], [28, 10, 20, 44], [0, 0, 26, 56]] as const) {
      ctx.save();
      ctx.translate(cx + dx, top + sh);
      ctx.rotate(dx * 0.012);
      ctx.scale(1, -1);
      shard(ctx, 0, 0, sw, sh, FROST);
      ctx.restore();
    }
    const face: [number, number][] = [[cx - 40, 40], [cx + 40, 40], [cx + 46, 62], [cx + 26, 94], [cx, 98], [cx - 26, 94], [cx - 46, 62]];
    poly(ctx, face);
    fillLine(ctx, metal(ctx, NAVY, cx - 46, 40, cx + 30, 98), INK, LW);
    poly(ctx, face.map(([x, y]) => [cx + (x - cx) * 0.8, 66 + (y - 66) * 0.78] as [number, number]));
    fillLine(ctx, metal(ctx, GUN, cx - 40, 46, cx + 30, 92), INK, 2.5);
    ctx.save();
    poly(ctx, face);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(cx - 46, 40, 92, 6);
    ctx.restore();
    seam(ctx, cx, 46, cx, 58);
    seam(ctx, cx, 76, cx, 92);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        rr(ctx, cx + s * 22 - 8, 54 + k * 8, 16, 4.5, 2);
        fillLine(ctx, rgba(DEEP), INK, 1.5);
        ctx.fillStyle = rgba(FL_PINK, 0.8 - k * 0.2);
        ctx.fillRect(cx + s * 22 - 5, 55.5 + k * 8, 10, 1.5);
      }
      rivet(ctx, cx + s * 36, 60, 2.6, STEEL);
    }
    // A round coupling at the back of its skull, a pink ring of light round it.
    ctx.beginPath();
    ctx.arc(cx, 67, 8, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, cx - 8, 59, cx + 8, 75), INK, 2.5);
    ctx.beginPath();
    ctx.arc(cx, 67, 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(FL_PINK, 0.95);
    ctx.lineWidth = 2;
    ctx.stroke();
    rr(ctx, cx - 14, 86, 28, 10, 4);
    fillLine(ctx, metal(ctx, STEEL, cx - 14, 86, cx + 14, 96), INK, 2.5);
    rivets(ctx, cx - 7, 91, cx + 7, 91, 2, 2);
  });

  // A pauldron from behind: the gunmetal back of the shell, a crystal ridge along its top, the strap.
  add('pauldronB', 80, 66, 0.5, 0.45, (ctx, w, h) => {
    const c = w / 2;
    const pts: [number, number][] = [[c - 34, 40], [c - 26, 10], [c, 2], [c + 30, 12], [c + 38, 42], [c + 10, 60], [c - 20, 58]];
    poly(ctx, pts);
    fillLine(ctx, metal(ctx, NAVY, 0, 0, w, h), INK, LW);
    poly(ctx, pts.map(([x, y]) => [c + (x - c) * 0.78, 30 + (y - 30) * 0.78] as [number, number]));
    fillLine(ctx, metal(ctx, GUN, 0, 6, w, h), INK, 2.5);
    crystal(ctx, [[c - 24, 16], [c, 7], [c + 26, 17], [c + 20, 25], [c, 18], [c - 18, 25]], c, 16, FL_ICE, c - 24, 7, c + 26, 25);
    seam(ctx, c - 16, 30, c + 18, 32);
    rr(ctx, c - 22, 44, 44, 12, 5);
    fillLine(ctx, metal(ctx, STEEL, c - 22, 44, c + 22, 56), INK, 2.5);
    rivets(ctx, c - 14, 50, c + 14, 50, 3, 2.2);
  });

  // --- The profile (facing right). The torso from the side: a crystal chest bulging forward, gunmetal back armour
  // with crystal nubs down the spine, steel ribs wrapping round, the heart's edge glowing through.
  add('torsoS', 124, 196, 0.5, 80 / 196, (ctx) => {
    const cx = 62;
    const cy = 80;
    const out = FL_TORSO_S.map(([x, y]) => [cx + x, cy + y] as [number, number]);
    poly(ctx, out);
    fillLine(ctx, metal(ctx, NAVY, cx - 44, cy - 74, cx + 40, cy + 108), INK, LW);
    poly(ctx, [[cx - 14, cy - 66], [cx - 32, cy - 56], [cx - 38, cy - 32], [cx - 30, cy + 4], [cx - 19, cy + 44], [cx - 8, cy + 78], [cx - 6, cy + 30], [cx - 8, cy - 20]]);
    fillLine(ctx, metal(ctx, GUN, cx - 38, cy - 66, cx, cy + 78), INK, 3);
    crystal(ctx, [[cx - 2, cy - 66], [cx + 18, cy - 66], [cx + 40, cy - 50], [cx + 47, cy - 25], [cx + 40, cy + 6], [cx + 26, cy + 44], [cx + 12, cy + 78],
      [cx + 2, cy + 96], [cx - 2, cy + 40], [cx - 4, cy - 10]], cx + 18, cy - 14, FROST, cx - 4, cy - 66, cx + 47, cy + 96);
    // Ribs wrapping round from the spine to the chest.
    ctx.save();
    poly(ctx, out);
    ctx.clip();
    for (const [y, x0, x1] of [[-30, -46, 52], [10, -38, 46], [46, -26, 32]] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + x0, cy + y - 7);
      ctx.quadraticCurveTo(cx, cy + y - 3, cx + x1, cy + y + 4);
      ctx.lineTo(cx + x1, cy + y + 11);
      ctx.quadraticCurveTo(cx, cy + y + 4, cx + x0, cy + y);
      ctx.closePath();
      fillLine(ctx, metal(ctx, STEEL, cx + x0, cy + y - 7, cx + x1, cy + y + 11), INK, 2.5);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(0, cy - 76, 124, 6);
    ctx.restore();
    // Crystal nubs down its spine.
    for (const [x, y] of [[-37, -50], [-41, -24], [-36, 2], [-28, 28], [-19, 54]] as const) {
      crystal(ctx, [[cx + x + 3, cy + y - 7], [cx + x - 9, cy + y - 1], [cx + x + 3, cy + y + 7]], cx + x, cy + y, FL_ICE, cx + x - 9, cy + y - 7, cx + x + 3, cy + y + 7);
    }
    // The heart's socket, edge-on, glowing.
    glow(ctx, cx + 30, cy - 6, 18, FL_PINK, 0.5);
    poly(ctx, [[cx + 30, cy - 22], [cx + 36, cy - 6], [cx + 30, cy + 12], [cx + 24, cy - 6]]);
    fillLine(ctx, metal(ctx, DARK, cx + 24, cy - 22, cx + 36, cy + 12), INK, 2.5);
    // Collar, shoulder socket, tail point.
    rr(ctx, cx - 18, cy - 76, 40, 16, 6);
    fillLine(ctx, metal(ctx, DARK, cx - 18, cy - 76, cx + 22, cy - 60), INK, 3);
    rivets(ctx, cx - 10, cy - 68, cx + 14, cy - 68, 2, 2.6);
    ctx.beginPath();
    ctx.arc(cx + 2, cy - 40, 10, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 1, cy - 43, 0, 11, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, 2.5);
    ctx.beginPath();
    ctx.arc(cx + 2, cy + 100, 7, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx, cy + 98, 0, 8, [[0, [255, 255, 255]], [1, FL_PINK]]), INK, 2.5);
  });

  // The helm in profile: the crest swept back, the visor slit at its front, a cheek crystal, the hinge disc.
  add('headS', 100, 100, 0.5, 0.62, (ctx) => {
    const cx = 50;
    for (const [dx, top, sw, sh, r] of [[-22, 16, 18, 40, -0.6], [8, 12, 18, 42, -0.3], [-6, 2, 24, 54, -0.45]] as const) {
      ctx.save();
      ctx.translate(cx + dx, top + sh);
      ctx.rotate(r);
      ctx.scale(1, -1);
      shard(ctx, 0, 0, sw, sh, FL_ICE);
      ctx.restore();
    }
    const helm: [number, number][] = [[cx - 30, 40], [cx + 18, 38], [cx + 36, 50], [cx + 42, 62], [cx + 34, 80], [cx + 16, 96], [cx - 4, 98], [cx - 24, 90], [cx - 36, 68]];
    poly(ctx, helm);
    fillLine(ctx, metal(ctx, NAVY, cx - 36, 38, cx + 30, 98), INK, LW);
    ctx.save();
    poly(ctx, helm);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(cx - 40, 38, 90, 6);
    // The face plate's edge (lighter), from the brow down to the jaw.
    poly(ctx, [[cx + 6, 38], [cx + 50, 40], [cx + 50, 100], [cx + 8, 100], [cx + 16, 72]]);
    ctx.fillStyle = 'rgba(160,200,255,0.16)';
    ctx.fill();
    ctx.restore();
    seam(ctx, cx + 6, 42, cx + 14, 70);
    seam(ctx, cx - 26, 52, cx - 20, 86);
    poly(ctx, [[cx + 12, 54], [cx + 42, 58], [cx + 40, 67], [cx + 12, 64]]);
    fillLine(ctx, lgrad(ctx, 0, 54, 0, 67, [[0, hex('#2a0a1e')], [1, DEEP]]), INK, 2.5);
    crystal(ctx, [[cx + 32, 72], [cx + 16, 74], [cx + 8, 92], [cx + 24, 86]], cx + 20, 80, FROST, cx + 8, 72, cx + 32, 92);
    ctx.beginPath();
    ctx.arc(cx - 8, 66, 11, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, cx - 19, 55, cx + 3, 77), INK, 2.5);
    ctx.beginPath();
    ctx.arc(cx - 8, 66, 5, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 9, 65, 0, 6, [[0, [255, 255, 255]], [1, FL_PINK]]), INK, 1.8);
    poly(ctx, [[cx - 31, 58], [cx - 27, 64], [cx - 31, 70], [cx - 35, 64]]);
    fillLine(ctx, rgba(FL_PINK), INK, 1.8);
    rivet(ctx, cx + 20, 90, 2.6, STEEL);
  });

  // The visor's light from the side: a short slanted wedge (pale; tinted in the rig).
  add('visorS', 34, 18, 0.5, 0.5, (ctx) => {
    ctx.fillStyle = '#ffffff';
    poly(ctx, [[3, 4], [31, 7], [29, 14], [3, 11]]);
    ctx.fill();
  });

  // The broken halo nearly edge-on: its arcs along a narrow ellipse (it rides behind the helm).
  add('haloS', 64, 156, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    for (let k = 0; k < 8; k++) {
      if (k === 3) continue;
      const a0 = (k / 8) * Math.PI * 2 + 0.08;
      const a1 = a0 + (Math.PI * 2) / 8 - 0.22;
      poly(ctx, bandArc(cx, cy, 26, 70, 17, 58 + (k % 2) * 4, a0, a1));
      fillLine(ctx, lgrad(ctx, cx - 26, cy - 70, cx + 26, cy + 70, [[0, [255, 255, 255]], [0.5, [220, 230, 240]], [1, [150, 160, 180]]]), INK, 2.5);
    }
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 21.5, cy + Math.sin(a) * 64, 3.5, 0, Math.PI * 2);
      fillLine(ctx, 'rgba(255,255,255,1)', INK, 2);
    }
  });

  // A pauldron in profile: a domed crystal shell on its steel rim.
  add('pauldronS', 78, 72, 0.5, 0.45, (ctx, w, h) => {
    const c = w / 2;
    const pts: [number, number][] = [[c - 34, 46], [c - 30, 18], [c - 10, 4], [c + 16, 6], [c + 34, 24], [c + 36, 46], [c + 14, 62], [c - 18, 60]];
    poly(ctx, pts);
    fillLine(ctx, metal(ctx, NAVY, 0, 0, w, h), INK, LW);
    crystal(ctx, pts.map(([x, y]) => [c + (x - c) * 0.76, 30 + (y - 30) * 0.76] as [number, number]), c + 2, 26, FL_ICE, 0, 0, w, h);
    rr(ctx, c - 28, 46, 56, 12, 5);
    fillLine(ctx, metal(ctx, STEEL, c - 28, 46, c + 28, 58), INK, 2.5);
    rivets(ctx, c - 20, 52, c + 20, 52, 4, 2.2);
  });

  // The emitter claw pointed at us: the lens face-on in its collar, the three talons splayed round it.
  add('handF', 92, 92, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    const cy = h / 2;
    for (const a of [-Math.PI / 2, Math.PI / 6, (Math.PI * 5) / 6]) {
      ctx.save();
      ctx.translate(c, cy);
      ctx.rotate(a);
      crystal(ctx, [[18, -8], [36, -5], [44, 0], [36, 5], [18, 8]], 30, 0, FL_ICE, 18, -8, 44, 8);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(c, cy, 25, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, NAVY, c - 25, cy - 25, c + 25, cy + 25), INK, 3);
    ctx.beginPath();
    ctx.arc(c, cy, 19, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, c - 19, cy - 19, c + 19, cy + 19), INK, 2.5);
    glow(ctx, c, cy, 20, FL_PINK, 0.6);
    ctx.beginPath();
    ctx.arc(c, cy, 13, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 3, cy - 4, 0, 14, [[0, [255, 255, 255]], [0.45, shade(FL_PINK, 0.4)], [1, FL_PINK]]), INK, 2.5);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
      ctx.fillStyle = rgba(FL_ICE);
      ctx.fillRect(c + Math.cos(a) * 22 - 1.8, cy + Math.sin(a) * 22 - 1.8, 3.6, 3.6);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(c - 5, cy - 5, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  // The emitter claw pointed away: the back of its casing (ribbed, riveted, a cable port), talon tips round it.
  add('handB', 92, 92, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    const cy = h / 2;
    for (const a of [-Math.PI / 2, Math.PI / 6, (Math.PI * 5) / 6]) {
      ctx.save();
      ctx.translate(c, cy);
      ctx.rotate(a);
      crystal(ctx, [[20, -7], [34, -4], [40, 0], [34, 4], [20, 7]], 28, 0, FROST, 20, -7, 40, 7);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(c, cy, 26, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, c - 26, cy - 26, c + 26, cy + 26), INK, 3);
    for (const r of [19, 13]) {
      ctx.beginPath();
      ctx.arc(c, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(8,8,20,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      rivet(ctx, c + Math.cos(a) * 22, cy + Math.sin(a) * 22, 2.2, STEEL);
    }
    ctx.beginPath();
    ctx.arc(c, cy, 8, 0, Math.PI * 2);
    fillLine(ctx, rgba(DEEP), INK, 2.5);
    ctx.beginPath();
    ctx.arc(c, cy, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = rgba(FL_PINK);
    ctx.fill();
  });

  // Tail shards: two sizes of loose crystal, each hanging from its top.
  add('shard1', 50, 84, 0.5, 0.05, (ctx, w) => shard(ctx, w / 2, 3, 44, 78, FROST));
  add('shard2', 36, 60, 0.5, 0.05, (ctx, w) => shard(ctx, w / 2, 3, 30, 54, FL_ICE));

  // Effects: a pixel, a plus sparkle (healing), a hexagon ring (the emitter's charge), a soft glow.
  add('pix', 10, 10, 0.5, 0.5, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(1, 1, 8, 8);
  });
  add('plus', 40, 40, 0.5, 0.5, (ctx, w, h) => {
    glow(ctx, w / 2, h / 2, w / 2, [255, 255, 255], 0.6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(w / 2 - 3, 6, 6, h - 12);
    ctx.fillRect(6, h / 2 - 3, w - 12, 6);
  });
  add('hexring', 80, 80, 0.5, 0.5, (ctx, w, h) => {
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const x = w / 2 + Math.cos(a) * 34;
      const y = h / 2 + Math.sin(a) * 34;
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  });
  add('glow', 128, 128, 0.5, 0.5, softGlow);
  return out;
}
