// Prism (level 50): a towering crystal war machine. A great faceted ruby prism held in steel collars between two
// emitter pylons, four mirror vanes orbiting it, all on a heavy hover plinth riding three thrusters.
import {
  armour, type C2D, DARK, DEEP, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba, rivet,
  rivets, rr, seam, shade, softGlow,
} from './kit';

export const PR_RED: RGB = hex('#ff3a4a');
export const PR_STEEL: RGB = hex('#5c6382');
const LIGHT: RGB = hex('#aab2cc');
const RUBY: RGB = hex('#c8102c');

/** The crystal's outline (from its centre), shared with the rig for its glints. */
export const PR_CRYSTAL: readonly [number, number][] = [[0, -104], [44, -58], [52, 0], [44, 58], [0, 104], [-44, 58], [-52, 0], [-44, -58]];

function stripe(ctx: C2D, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = rgba(PR_RED);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(250,250,255,0.95)';
  for (let k = -h; k < w + h; k += 16) {
    ctx.beginPath();
    ctx.moveTo(x + k, y + h);
    ctx.lineTo(x + k + 8, y + h);
    ctx.lineTo(x + k + 8 + h, y);
    ctx.lineTo(x + k + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x, y, w, h);
}

/** A red light strip with glowing segments. */
function lightStrip(ctx: C2D, x: number, y: number, w: number, h: number, n: number): void {
  rr(ctx, x, y, w, h, h / 2);
  fillLine(ctx, rgba(DEEP), INK, 2.5);
  for (let k = 0; k < n; k++) {
    const sx = x + 4 + ((w - 8) * (k + 0.5)) / n;
    glow(ctx, sx, y + h / 2, h * 0.9, PR_RED, 0.6);
    ctx.fillStyle = k % 2 ? 'rgba(255,200,205,1)' : 'rgba(255,90,100,1)';
    ctx.fillRect(sx - (w - 8) / n / 2 + 1.5, y + 3, (w - 8) / n - 3, h - 6);
  }
}

/** A faceted crystal (polygon round a centre): facets shaded from a light at the top-left, edges lit. */
function gem(ctx: C2D, pts: readonly [number, number][], cx: number, cy: number, c: RGB, lw = LW): void {
  const n = pts.length;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y)));
  ctx.closePath();
  fillLine(ctx, rgba(c), INK, 0);
  // Facets: each triangle to an inner table, lit by its facing.
  const k = 0.42;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[(i + 1) % n]!;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    // Lit from the top-left, alternate facets catching the light (a crisp cut).
    const lit = (-mx * 0.6 - my) / 160 + (i % 2 ? 0.18 : -0.22);
    const col = shade(c, Math.max(-0.6, Math.min(0.6, lit)));
    ctx.beginPath();
    ctx.moveTo(cx + ax, cy + ay);
    ctx.lineTo(cx + bx, cy + by);
    ctx.lineTo(cx + bx * k, cy + by * k);
    ctx.lineTo(cx + ax * k, cy + ay * k);
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, cx + ax, cy + ay, cx + bx * k, cy + by * k, [[0, shade(col, 0.15)], [1, shade(col, -0.15)]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,235,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  // The table: bright, with an inner fire.
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x * k, cy + y * k) : ctx.moveTo(cx + x * k, cy + y * k)));
  ctx.closePath();
  ctx.fillStyle = radial(ctx, cx - 6, cy - 10, 2, 50, [[0, shade(c, 0.85)], [0.3, shade(c, 0.35)], [1, shade(c, -0.15)]]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y)));
  ctx.closePath();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

export function prismParts() {
  const { out, add } = partList('bpr');

  // The hover plinth: a heavy hexagonal deck, an armoured skirt with a light strip, hazard bands and vents.
  add('base', 224, 92, 0.5, 0.42, (ctx, w, h) => {
    const cx = w / 2;
    // Deck top (seen from a little above).
    ctx.beginPath();
    ctx.moveTo(cx - 76, 8);
    ctx.lineTo(cx + 76, 8);
    ctx.lineTo(cx + 108, 30);
    ctx.lineTo(cx - 108, 30);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 8, 0, 30, [[0, shade(LIGHT, 0.3)], [1, LIGHT]]), INK, 3.5);
    for (const dx of [-50, 0, 50]) seam(ctx, cx + dx * 0.8, 10, cx + dx * 1.1, 28);
    // The skirt.
    ctx.beginPath();
    ctx.moveTo(cx - 108, 30);
    ctx.lineTo(cx + 108, 30);
    ctx.lineTo(cx + 96, 70);
    ctx.lineTo(cx + 70, 86);
    ctx.lineTo(cx - 70, 86);
    ctx.lineTo(cx - 96, 70);
    ctx.closePath();
    fillLine(ctx, metal(ctx, PR_STEEL, cx - 108, 30, cx + 60, 86), INK, LW);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 0, 30, 0, 86, [[0, [255, 255, 255], 0.2], [0.3, [255, 255, 255], 0], [1, [0, 0, 0], 0.35]]);
    ctx.fillRect(0, 30, w, 60);
    ctx.restore();
    lightStrip(ctx, cx - 64, 40, 128, 14, 8);
    stripe(ctx, cx - 94, 60, 40, 10);
    stripe(ctx, cx + 54, 60, 40, 10);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        rr(ctx, cx + s * 84 - 6, 38 + k * 7, 12, 4, 2);
        ctx.fillStyle = rgba(DEEP);
        ctx.fill();
      }
    }
    rivets(ctx, cx - 40, 66, cx + 40, 66, 5, 3, LIGHT);
    rivets(ctx, cx - 90, 34, cx + 90, 34, 7, 2.5, LIGHT);
    // Collar seat for the crystal.
    ctx.beginPath();
    ctx.ellipse(cx, 18, 36, 9, 0, 0, Math.PI * 2);
    fillLine(ctx, rgba(DARK), INK, 3);
    void h;
  });

  // A thruster nozzle (its flame is the rig's).
  add('nozzle', 50, 40, 0.5, 0.15, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c - 14, 4);
    ctx.lineTo(c + 14, 4);
    ctx.lineTo(c + 22, h - 8);
    ctx.lineTo(c - 22, h - 8);
    ctx.closePath();
    fillLine(ctx, metal(ctx, DARK, c - 22, 4, c + 22, h), INK, 3);
    for (const y of [12, 20]) seam(ctx, c - 15, y, c + 15, y);
    ctx.beginPath();
    ctx.ellipse(c, h - 8, 22, 6, 0, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c, h - 8, 0, 22, [[0, [255, 240, 230]], [0.4, PR_RED], [1, shade(PR_RED, -0.6)]]), INK, 3);
  });

  // Thruster flame (white, tinted in the rig): a soft cone, hot at the root.
  add('flame', 40, 80, 0.5, 0.04, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c - 16, 0);
    ctx.quadraticCurveTo(c - 12, h * 0.5, c, h);
    ctx.quadraticCurveTo(c + 12, h * 0.5, c + 16, 0);
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, h, [[0, [255, 255, 255], 1], [0.35, [255, 255, 255], 0.7], [1, [255, 255, 255], 0]]);
    ctx.fill();
  });

  // An emitter pylon: an armoured strut rising from the deck, a conduit up it, a mount for its lens on top.
  add('pylon', 60, 196, 0.5, 1, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c - 18, h - 4);
    ctx.lineTo(c + 18, h - 4);
    ctx.lineTo(c + 13, 34);
    ctx.lineTo(c - 13, 34);
    ctx.closePath();
    fillLine(ctx, metal(ctx, PR_STEEL, c - 18, 30, c + 18, h), INK, LW);
    // Conduit.
    rr(ctx, c - 4, 40, 8, h - 60, 4);
    fillLine(ctx, rgba(DEEP), INK, 2);
    ctx.fillStyle = lgrad(ctx, 0, 40, 0, h - 20, [[0, [255, 255, 255], 0.95], [0.5, PR_RED], [1, shade(PR_RED, -0.4)]]);
    ctx.fillRect(c - 2, 42, 4, h - 64);
    for (const y of [70, 110, 150]) {
      armour(ctx, c - 20, y, 40, 16, LIGHT, 5, 3);
      rivets(ctx, c - 12, y + 8, c + 12, y + 8, 2, 2.2, PR_STEEL);
    }
    // Lens mount.
    armour(ctx, c - 26, 8, 52, 34, PR_STEEL, 9, LW);
    stripe(ctx, c - 18, 30, 36, 8);
    rr(ctx, c - 24, h - 20, 48, 18, 6);
    fillLine(ctx, metal(ctx, DARK, c - 24, h - 20, c + 24, h), INK, 3);
  });

  // An emitter lens (on the pylons and on the crown): a steel ring round a ruby lens, painted bright to glow.
  add('lens', 56, 56, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, 24, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, LIGHT, c - 24, h / 2 - 24, c + 24, h / 2 + 24, 1.2), INK, 3.5);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      rivet(ctx, c + Math.cos(a) * 19.5, h / 2 + Math.sin(a) * 19.5, 2.2, PR_STEEL);
    }
    ctx.beginPath();
    ctx.arc(c, h / 2, 14, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 4, h / 2 - 4, 0, 15, [[0, [255, 255, 255]], [0.35, [255, 170, 175]], [0.8, PR_RED], [1, shade(PR_RED, -0.5)]]), INK, 2.5);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(c - 5, h / 2 - 5, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // The great crystal: a faceted ruby prism.
  add('crystal', 120, 220, 0.5, 0.5, (ctx, w, h) => gem(ctx, PR_CRYSTAL, w / 2, h / 2, RUBY));
  // Its overcharged self (pale, laid over it, white-hot enraged).
  add('hot', 120, 220, 0.5, 0.5, (ctx, w, h) => gem(ctx, PR_CRYSTAL, w / 2, h / 2, hex('#ffe9ee'), 0));
  // Cracks spreading through it as it dies.
  add('cracks', 120, 220, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.lineCap = 'round';
    const crack = (pts: [number, number][]) => {
      for (const [lw, col] of [[4, 'rgba(10,0,6,0.9)'], [1.5, 'rgba(255,240,240,0.95)']] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y)));
        ctx.stroke();
      }
    };
    crack([[-4, -10], [-18, -34], [-14, -60], [-30, -80]]);
    crack([[-4, -10], [16, 4], [30, -18], [44, -24]]);
    crack([[-4, -10], [6, 30], [-10, 56], [-2, 86]]);
    crack([[6, 30], [28, 48]]);
    crack([[-18, -34], [-44, -20]]);
  });

  // The steel collars holding the crystal top and bottom.
  add('collar', 112, 44, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    rr(ctx, 6, 10, w - 12, h - 20, 10);
    fillLine(ctx, metal(ctx, PR_STEEL, 6, 10, w - 6, h - 10), INK, LW);
    lightStrip(ctx, c - 30, h / 2 - 5, 60, 10, 5);
    for (const s of [-1, 1]) {
      armour(ctx, c + s * 46 - 10, 4, 20, h - 8, LIGHT, 5, 3);
      rivet(ctx, c + s * 46, h / 2, 3, PR_STEEL);
    }
  });

  // A mirror vane: a framed panel of silvered glass on a hinge arm, a red glint in its face.
  add('mirror', 64, 120, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    // Frame.
    ctx.beginPath();
    ctx.moveTo(c, 4);
    ctx.lineTo(w - 6, 24);
    ctx.lineTo(w - 6, h - 24);
    ctx.lineTo(c, h - 4);
    ctx.lineTo(6, h - 24);
    ctx.lineTo(6, 24);
    ctx.closePath();
    fillLine(ctx, metal(ctx, PR_STEEL, 6, 4, w - 6, h - 4), INK, LW);
    // Glass.
    ctx.beginPath();
    ctx.moveTo(c, 14);
    ctx.lineTo(w - 14, 29);
    ctx.lineTo(w - 14, h - 29);
    ctx.lineTo(c, h - 14);
    ctx.lineTo(14, h - 29);
    ctx.lineTo(14, 29);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 14, 14, w - 14, h - 14, [[0, [255, 255, 255]], [0.3, [210, 220, 245]], [0.55, [140, 150, 190]], [0.75, [255, 170, 180]], [1, [120, 60, 90]]]), INK, 2.5);
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(10, 70);
    ctx.lineTo(w - 10, 30);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, 84);
    ctx.lineTo(w - 10, 44);
    ctx.stroke();
    ctx.restore();
    rivets(ctx, c, 9, c, h - 9, 2, 2.5, LIGHT);
  });

  // A vane's arm: a short steel strut with a hinge at each end, out along +x from the pylon.
  add('strut', 70, 22, 0.08, 0.5, (ctx, w, h) => {
    const cy = h / 2;
    rr(ctx, 6, cy - 5, w - 12, 10, 4);
    fillLine(ctx, metal(ctx, LIGHT, 0, cy - 5, 0, cy + 5), INK, 2.5);
    ctx.fillStyle = rgba(PR_RED, 0.9);
    ctx.fillRect(14, cy - 1, w - 28, 2);
    for (const x of [6, w - 8]) {
      ctx.beginPath();
      ctx.arc(x, cy, 6, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, x - 2, cy - 2, 0, 7, [[0, shade(LIGHT, 0.5)], [1, DARK]]), INK, 2.5);
    }
  });

  // A glint (a four-point star) and a soft glow, both white, tinted in the rig.
  add('glint', 44, 44, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    glow(ctx, c, h / 2, 12, [255, 255, 255], 0.9);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(c, 0);
    ctx.quadraticCurveTo(c + 2, h / 2 - 2, w, h / 2);
    ctx.quadraticCurveTo(c + 2, h / 2 + 2, c, h);
    ctx.quadraticCurveTo(c - 2, h / 2 + 2, 0, h / 2);
    ctx.quadraticCurveTo(c - 2, h / 2 - 2, c, 0);
    ctx.fill();
  });
  // A crystal shard flying off it as it shatters.
  add('shard', 26, 34, 0.5, 0.5, (ctx, w, h) => gem(ctx, [[0, -15], [10, -4], [6, 15], [-8, 10], [-10, -6]], w / 2, h / 2, RUBY, 2.5));
  add('glow', 128, 128, 0.5, 0.5, softGlow);
  return out;
}
