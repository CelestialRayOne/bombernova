// Flicker (level 40): a glitching wraith-machine of ice crystal and dark steel. A faceted holographic hull with a
// pink heart, an angular helm with a slit visor under a broken halo, floating arm segments ending in an emitter
// claw, and a tail of loose crystal shards in place of legs. The rig adds the glitch: ghosts, slices, static.
import {
  type C2D, DARK, DEEP, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba, rivet, rivets, rr,
  shade, softGlow, STEEL,
} from './kit';

export const FL_ICE: RGB = hex('#c9f7ff');
export const FL_PINK: RGB = hex('#ff3fa4');
const FROST: RGB = hex('#7fd8f0');
const NAVY: RGB = hex('#1b2440');

/** The arm's bones (shoulder to elbow, elbow to wrist), shared with the rig. */
export const FL_ARM = { upper: 62, fore: 58 } as const;
/** The torso's outline (from its pivot at the chest), shared with the rig for the scan band. */
export const FL_TORSO: readonly [number, number][] = [[0, -74], [44, -66], [82, -42], [70, -10], [50, 32], [26, 78], [0, 108],
  [-26, 78], [-50, 32], [-70, -10], [-82, -42], [-44, -66]];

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
