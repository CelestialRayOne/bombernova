// Prism (level 50): a towering crystal war machine. A great faceted ruby prism held in steel collars and clasped by a
// spine up its back, two emitter pylons in front of it either side, four mirror vanes orbiting it, all on a heavy hover
// plinth riding three thrusters (two at the front, one at the back). Painted from the front, the back and the side.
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
/** Its outline in profile: a flattened prism, slimmer from the side. */
export const PR_CRYSTAL_S: readonly [number, number][] = PR_CRYSTAL.map(([x, y]) => [x * 0.72, y] as [number, number]);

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

interface GemOpts {
  /** The table's size (of the outline) and its x offset (seen from the side it sits near the front edge). */
  k?: number;
  tx?: number;
  /** The light's side (1 from the top-left, -1 from the top-right) and how bright the inner fire is. */
  light?: number;
  fire?: number;
}

/** A faceted crystal (polygon round a centre): facets shaded from a light at the top, edges lit, a bright table. */
function gem(ctx: C2D, pts: readonly [number, number][], cx: number, cy: number, c: RGB, lw = LW, o: GemOpts = {}): void {
  const n = pts.length;
  const k = o.k ?? 0.42;
  const tx = o.tx ?? 0;
  const light = o.light ?? 1;
  const fire = o.fire ?? 0.85;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y)));
  ctx.closePath();
  fillLine(ctx, rgba(c), INK, 0);
  // Facets: each a quad from the rim to the table, lit by its facing.
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[(i + 1) % n]!;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    // Alternate facets catching the light (a crisp cut).
    const lit = (-mx * 0.6 * light - my) / 160 + (i % 2 ? 0.18 : -0.22);
    const col = shade(c, Math.max(-0.6, Math.min(0.6, lit)));
    ctx.beginPath();
    ctx.moveTo(cx + ax, cy + ay);
    ctx.lineTo(cx + bx, cy + by);
    ctx.lineTo(cx + bx * k + tx, cy + by * k);
    ctx.lineTo(cx + ax * k + tx, cy + ay * k);
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, cx + ax, cy + ay, cx + bx * k + tx, cy + by * k, [[0, shade(col, 0.15)], [1, shade(col, -0.15)]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,235,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  // The table: bright, with an inner fire.
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x * k + tx, cy + y * k) : ctx.moveTo(cx + x * k + tx, cy + y * k)));
  ctx.closePath();
  ctx.fillStyle = radial(ctx, cx + tx - 6 * light, cy - 10, 2, 50, [[0, shade(c, fire)], [0.3, shade(c, fire * 0.4)], [1, shade(c, -0.15)]]);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,255,255,${0.3 + fire * 0.45})`;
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

/** The plinth's deck and skirt outline (front or back: symmetric). */
function skirtPath(ctx: C2D, cx: number): void {
  ctx.beginPath();
  ctx.moveTo(cx - 108, 30);
  ctx.lineTo(cx + 108, 30);
  ctx.lineTo(cx + 96, 70);
  ctx.lineTo(cx + 70, 86);
  ctx.lineTo(cx - 70, 86);
  ctx.lineTo(cx - 96, 70);
  ctx.closePath();
}

/** Brushed steel with a lit top and a shaded bottom, in the current path. */
function skirtFill(ctx: C2D, x0: number, x1: number, y0: number, y1: number): void {
  fillLine(ctx, metal(ctx, PR_STEEL, x0, y0, x1 - 40, y1), INK, LW);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = lgrad(ctx, 0, y0, 0, y1, [[0, [255, 255, 255], 0.2], [0.3, [255, 255, 255], 0], [1, [0, 0, 0], 0.35]]);
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0 + 4);
  ctx.restore();
}

/** A deck top (seen from a little above) between x0..x1 at the back and x2..x3 at the front edge. */
function deck(ctx: C2D, x0: number, x1: number, x2: number, x3: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, 8);
  ctx.lineTo(x1, 8);
  ctx.lineTo(x3, 30);
  ctx.lineTo(x2, 30);
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, 0, 8, 0, 30, [[0, shade(LIGHT, 0.3)], [1, LIGHT]]), INK, 3.5);
}

/** An exhaust grille: dark slats over an ember glow. */
function grille(ctx: C2D, x: number, y: number, w: number, h: number): void {
  rr(ctx, x, y, w, h, 5);
  fillLine(ctx, rgba(DEEP), INK, 3);
  ctx.save();
  rr(ctx, x, y, w, h, 5);
  ctx.clip();
  glow(ctx, x + w / 2, y + h / 2, w * 0.6, PR_RED, 0.55);
  ctx.fillStyle = rgba(shade(PR_STEEL, -0.35));
  for (let yy = y + 4; yy < y + h - 2; yy += 6) ctx.fillRect(x + 2, yy, w - 4, 3);
  ctx.restore();
}

/** A round lamp with a glow. */
function lamp(ctx: C2D, x: number, y: number, r: number): void {
  glow(ctx, x, y, r * 2.2, PR_RED, 0.6);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.3, y - r * 0.3, 0, r, [[0, [255, 235, 235]], [0.5, PR_RED], [1, shade(PR_RED, -0.5)]]), INK, 2.5);
}

/** The steel spine that holds the crystal from behind, between its collars: front-on (from the back) or edge-on. */
function spine(ctx: C2D, x: number, y0: number, y1: number, w: number): void {
  rr(ctx, x - w / 2, y0, w, y1 - y0, w / 2);
  fillLine(ctx, metal(ctx, PR_STEEL, x - w / 2, y0, x + w / 2, y1), INK, 3);
  ctx.fillStyle = rgba(DEEP);
  ctx.fillRect(x - 2.5, y0 + 10, 5, y1 - y0 - 20);
  ctx.fillStyle = lgrad(ctx, 0, y0, 0, y1, [[0, [255, 210, 215]], [0.5, PR_RED], [1, [255, 210, 215]]]);
  ctx.fillRect(x - 1.2, y0 + 12, 2.4, y1 - y0 - 24);
  rivets(ctx, x, y0 + 6, x, y1 - 6, 2, 2.4, LIGHT);
}

export function prismParts() {
  const { out, add } = partList('bpr');

  // The hover plinth from the front: a heavy hexagonal deck, an armoured skirt with a light strip, hazard bands, vents.
  add('base', 224, 92, 0.5, 0.42, (ctx, w) => {
    const cx = w / 2;
    deck(ctx, cx - 76, cx + 76, cx - 108, cx + 108);
    for (const dx of [-50, 0, 50]) seam(ctx, cx + dx * 0.8, 10, cx + dx * 1.1, 28);
    skirtPath(ctx, cx);
    skirtFill(ctx, cx - 108, cx + 108, 30, 86);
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
  });

  // The plinth from behind: two exhaust grilles, the power coupling hatch and its cables, tail lamps, a hazard band.
  add('baseB', 224, 92, 0.5, 0.42, (ctx, w) => {
    const cx = w / 2;
    deck(ctx, cx - 76, cx + 76, cx - 108, cx + 108);
    for (const dx of [-60, 60]) seam(ctx, cx + dx * 0.8, 10, cx + dx * 1.1, 28);
    // The spine's foot on the deck.
    rr(ctx, cx - 14, 8, 28, 16, 5);
    fillLine(ctx, metal(ctx, PR_STEEL, cx - 14, 8, cx + 14, 24), INK, 2.5);
    skirtPath(ctx, cx);
    skirtFill(ctx, cx - 108, cx + 108, 30, 86);
    for (const s of [-1, 1]) grille(ctx, cx + s * 58 - 22, 38, 44, 24);
    // The coupling hatch, its cables running into the deck.
    armour(ctx, cx - 18, 36, 36, 32, LIGHT, 7, 3);
    ctx.beginPath();
    ctx.arc(cx, 52, 8, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 2, 50, 0, 9, [[0, [255, 220, 220]], [0.5, PR_RED], [1, shade(PR_RED, -0.6)]]), INK, 2.5);
    for (const s of [-1, 1]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + s * 12, 40);
      ctx.quadraticCurveTo(cx + s * 30, 26, cx + s * 22, 12);
      ctx.stroke();
      ctx.strokeStyle = rgba(DARK);
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }
    stripe(ctx, cx - 40, 72, 80, 9);
    for (const s of [-1, 1]) lamp(ctx, cx + s * 92, 50, 5);
    rivets(ctx, cx - 90, 34, cx + 90, 34, 7, 2.5, LIGHT);
    rivets(ctx, cx - 82, 66, cx - 50, 66, 3, 2.5, LIGHT);
    rivets(ctx, cx + 50, 66, cx + 82, 66, 3, 2.5, LIGHT);
  });

  // The plinth in profile (facing +x): its front chamfered and lit, side vents, a hazard band at the stern.
  add('baseS', 224, 92, 0.5, 0.42, (ctx, w) => {
    const cx = w / 2;
    deck(ctx, cx - 84, cx + 66, cx - 104, cx + 108);
    for (const dx of [-40, 20]) seam(ctx, cx + dx, 10, cx + dx * 1.1, 28);
    ctx.beginPath();
    ctx.moveTo(cx - 104, 30);
    ctx.lineTo(cx + 108, 30);
    ctx.lineTo(cx + 100, 62);
    ctx.lineTo(cx + 74, 86);
    ctx.lineTo(cx - 74, 86);
    ctx.lineTo(cx - 98, 70);
    ctx.closePath();
    skirtFill(ctx, cx - 104, cx + 108, 30, 86);
    // The bow: a chamfered sensor face with a lamp strip.
    ctx.beginPath();
    ctx.moveTo(cx + 70, 32);
    ctx.lineTo(cx + 106, 32);
    ctx.lineTo(cx + 98, 62);
    ctx.lineTo(cx + 74, 84);
    ctx.closePath();
    fillLine(ctx, metal(ctx, LIGHT, cx + 70, 32, cx + 106, 84), INK, 3);
    lightStrip(ctx, cx + 78, 40, 20, 10, 2);
    lamp(ctx, cx + 84, 64, 4);
    lightStrip(ctx, cx - 50, 40, 96, 14, 6);
    for (let k = 0; k < 4; k++) {
      rr(ctx, cx - 92 + k * 9, 40, 5, 18, 2);
      ctx.fillStyle = rgba(DEEP);
      ctx.fill();
    }
    stripe(ctx, cx - 92, 62, 44, 10);
    armour(ctx, cx - 36, 60, 70, 18, LIGHT, 5, 3);
    rivets(ctx, cx - 28, 69, cx + 26, 69, 4, 2.5, PR_STEEL);
    rivets(ctx, cx - 96, 34, cx + 64, 34, 7, 2.5, LIGHT);
    ctx.beginPath();
    ctx.ellipse(cx - 6, 18, 26, 8, 0, 0, Math.PI * 2);
    fillLine(ctx, rgba(DARK), INK, 3);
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

  // An emitter pylon from the front: an armoured strut rising from the deck, a conduit up it, a mount for its lens.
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

  // The pylon from behind: no conduit, a heat sink of fins down its back and a cable bundle into the deck.
  add('pylonB', 60, 196, 0.5, 1, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c - 18, h - 4);
    ctx.lineTo(c + 18, h - 4);
    ctx.lineTo(c + 13, 34);
    ctx.lineTo(c - 13, 34);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(PR_STEEL, -0.12), c - 18, 30, c + 18, h), INK, LW);
    // Heat sink fins.
    for (let y = 46; y < h - 30; y += 9) {
      const t = (y - 34) / (h - 38);
      const hw = 12 + t * 5;
      rr(ctx, c - hw, y, hw * 2, 4, 2);
      fillLine(ctx, rgba(shade(LIGHT, 0.1)), INK, 1.5);
    }
    // Cable bundle.
    for (const dx of [-5, 5]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(c + dx, 44);
      ctx.quadraticCurveTo(c + dx * 2.5, h * 0.55, c + dx * 1.4, h - 22);
      ctx.stroke();
      ctx.strokeStyle = rgba(DARK);
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    for (const y of [70, 110, 150]) {
      armour(ctx, c - 20, y, 40, 16, LIGHT, 5, 3);
      rivets(ctx, c - 12, y + 8, c + 12, y + 8, 2, 2.2, PR_STEEL);
    }
    // The mount's back: a vent and a status lamp.
    armour(ctx, c - 26, 8, 52, 34, PR_STEEL, 9, LW);
    grille(ctx, c - 16, 24, 32, 12);
    rr(ctx, c - 24, h - 20, 48, 18, 6);
    fillLine(ctx, metal(ctx, DARK, c - 24, h - 20, c + 24, h), INK, 3);
    lamp(ctx, c, h - 11, 3.5);
  });

  // The pylon in profile: slimmer, its conduit up the front, the mount block the emitter barrel sits on.
  add('pylonS', 60, 196, 0.5, 1, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c - 15, h - 4);
    ctx.lineTo(c + 15, h - 4);
    ctx.lineTo(c + 11, 34);
    ctx.lineTo(c - 11, 34);
    ctx.closePath();
    fillLine(ctx, metal(ctx, PR_STEEL, c - 15, 30, c + 15, h), INK, LW);
    rr(ctx, c + 3, 40, 7, h - 60, 3.5);
    fillLine(ctx, rgba(DEEP), INK, 2);
    ctx.fillStyle = lgrad(ctx, 0, 40, 0, h - 20, [[0, [255, 255, 255], 0.95], [0.5, PR_RED], [1, shade(PR_RED, -0.4)]]);
    ctx.fillRect(c + 5, 42, 3, h - 64);
    for (const y of [70, 110, 150]) {
      armour(ctx, c - 16, y, 32, 16, LIGHT, 5, 3);
      rivet(ctx, c - 8, y + 8, 2.2, PR_STEEL);
    }
    armour(ctx, c - 22, 8, 44, 34, PR_STEEL, 9, LW);
    stripe(ctx, c - 16, 30, 32, 8);
    rr(ctx, c - 24, h - 20, 48, 18, 6);
    fillLine(ctx, metal(ctx, DARK, c - 24, h - 20, c + 24, h), INK, 3);
  });

  // An emitter lens (on the pylons): a steel ring round a ruby lens, painted bright to glow.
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

  // The lens housing's back: a domed steel cap, radial cooling fins, a bolt and a status lamp.
  add('lensB', 56, 56, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    const cy = h / 2;
    ctx.beginPath();
    ctx.arc(c, cy, 24, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, PR_STEEL, c - 24, cy - 24, c + 24, cy + 24, 1.1), INK, 3.5);
    ctx.strokeStyle = 'rgba(8,8,20,0.6)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 11, cy + Math.sin(a) * 11);
      ctx.lineTo(c + Math.cos(a) * 20, cy + Math.sin(a) * 20);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(c, cy, 10, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 3, cy - 3, 0, 11, [[0, shade(LIGHT, 0.5)], [1, DARK]]), INK, 2.5);
    lamp(ctx, c, cy, 3.5);
  });

  // The emitter barrel in profile (pointing +x from its mount): cooling rings, a lens edge-on at its muzzle.
  add('lensS', 88, 48, 12 / 88, 0.5, (ctx, w, h) => {
    const cy = h / 2;
    // Housing on the mount.
    rr(ctx, 2, cy - 20, 34, 40, 10);
    fillLine(ctx, metal(ctx, LIGHT, 2, cy - 20, 36, cy + 20, 1.2), INK, 3.5);
    rivet(ctx, 12, cy, 3, PR_STEEL);
    // Barrel, tapering to the muzzle.
    ctx.beginPath();
    ctx.moveTo(34, cy - 13);
    ctx.lineTo(74, cy - 10);
    ctx.lineTo(74, cy + 10);
    ctx.lineTo(34, cy + 13);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, cy - 13, 0, cy + 13, [[0, shade(PR_STEEL, 0.45)], [0.45, PR_STEEL], [1, shade(PR_STEEL, -0.5)]]), INK, 3);
    for (const x of [44, 56]) {
      rr(ctx, x, cy - 15, 6, 30, 2);
      fillLine(ctx, metal(ctx, LIGHT, x, cy - 15, x + 6, cy + 15), INK, 2);
    }
    ctx.fillStyle = rgba(PR_RED, 0.9);
    ctx.fillRect(36, cy - 2, 6, 4);
    // The lens at the muzzle, seen edge-on.
    glow(ctx, 78, cy, 14, PR_RED, 0.6);
    ctx.beginPath();
    ctx.ellipse(77, cy, 6, 13, 0, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, 78, cy - 3, 0, 13, [[0, [255, 255, 255]], [0.4, [255, 170, 175]], [1, PR_RED]]), INK, 2.5);
  });

  // The great crystal from the front: a faceted ruby prism.
  add('crystal', 120, 220, 0.5, 0.5, (ctx, w, h) => gem(ctx, PR_CRYSTAL, w / 2, h / 2, RUBY));
  // Its overcharged self (pale, laid over it, white-hot enraged).
  add('hot', 120, 220, 0.5, 0.5, (ctx, w, h) => gem(ctx, PR_CRYSTAL, w / 2, h / 2, hex('#ffe9ee'), 0));
  // From behind: darker facets lit from the other side, the fire dimmer, the steel spine clasping it up its back.
  add('crystalB', 120, 220, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    gem(ctx, PR_CRYSTAL, cx, cy, shade(RUBY, -0.12), LW, { light: -1, fire: 0.4, k: 0.5 });
    // Clasps reaching out over the facets from the spine.
    for (const y of [-52, 0, 52]) {
      const hw = y ? 30 : 38;
      rr(ctx, cx - hw, cy + y - 5, hw * 2, 10, 5);
      fillLine(ctx, metal(ctx, LIGHT, cx - hw, cy + y - 5, cx + hw, cy + y + 5), INK, 2.5);
      for (const s of [-1, 1]) rivet(ctx, cx + s * (hw - 5), cy + y, 2.2, PR_STEEL);
    }
    spine(ctx, cx, cy - 92, cy + 92, 18);
  });
  // In profile: slimmer (it is a flattened prism), its table seen at a slant near the front, the spine edge-on at its back.
  add('crystalS', 120, 220, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    gem(ctx, PR_CRYSTAL_S, cx, cy, RUBY, LW, { k: 0.34, tx: 12, fire: 0.75 });
    for (const y of [-52, 0, 52]) {
      const x0 = cx - 46;
      const x1 = cx - (y ? 18 : 22);
      rr(ctx, x0, cy + y - 5, x1 - x0, 10, 5);
      fillLine(ctx, metal(ctx, LIGHT, x0, cy + y - 5, x1, cy + y + 5), INK, 2.5);
    }
    spine(ctx, cx - 44, cy - 92, cy + 92, 12);
  });
  add('hotS', 120, 220, 0.5, 0.5, (ctx, w, h) => gem(ctx, PR_CRYSTAL_S, w / 2, h / 2, hex('#ffe9ee'), 0, { k: 0.34, tx: 12 }));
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

  // The steel collars holding the crystal top and bottom: from the front (a light strip), behind, in profile.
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
  add('collarB', 112, 44, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    rr(ctx, 6, 10, w - 12, h - 20, 10);
    fillLine(ctx, metal(ctx, shade(PR_STEEL, -0.1), 6, 10, w - 6, h - 10), INK, LW);
    for (const dx of [-26, 26]) seam(ctx, c + dx, 13, c + dx, h - 15);
    for (const dx of [-36, -16, 16, 36]) rivet(ctx, c + dx, h / 2, 2.4, LIGHT);
    // Where the spine plugs in.
    rr(ctx, c - 12, 6, 24, h - 12, 6);
    fillLine(ctx, metal(ctx, LIGHT, c - 12, 6, c + 12, h - 6), INK, 3);
    lamp(ctx, c, h / 2, 3.5);
    for (const s of [-1, 1]) {
      armour(ctx, c + s * 46 - 10, 4, 20, h - 8, LIGHT, 5, 3);
      rivet(ctx, c + s * 46, h / 2, 3, PR_STEEL);
    }
  });
  add('collarS', 112, 44, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    rr(ctx, c - 38, 10, 76, h - 20, 10);
    fillLine(ctx, metal(ctx, PR_STEEL, c - 38, 10, c + 38, h - 10), INK, LW);
    lightStrip(ctx, c - 6, h / 2 - 5, 34, 10, 3);
    // The lug the spine clasps at the back, a smaller one at the front.
    armour(ctx, c - 52, 4, 22, h - 8, LIGHT, 5, 3);
    rivet(ctx, c - 41, h / 2, 3, PR_STEEL);
    armour(ctx, c + 30, 7, 14, h - 14, LIGHT, 4, 2.5);
  });

  // A mirror vane: a framed panel of silvered glass, a red glint in its face.
  const vane = (ctx: C2D, w: number, h: number): void => {
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c, 4);
    ctx.lineTo(w - 6, 24);
    ctx.lineTo(w - 6, h - 24);
    ctx.lineTo(c, h - 4);
    ctx.lineTo(6, h - 24);
    ctx.lineTo(6, 24);
    ctx.closePath();
    fillLine(ctx, metal(ctx, PR_STEEL, 6, 4, w - 6, h - 4), INK, LW);
  };
  const pane = (ctx: C2D, w: number, h: number): void => {
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c, 14);
    ctx.lineTo(w - 14, 29);
    ctx.lineTo(w - 14, h - 29);
    ctx.lineTo(c, h - 14);
    ctx.lineTo(14, h - 29);
    ctx.lineTo(14, 29);
    ctx.closePath();
  };
  add('mirror', 64, 120, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    vane(ctx, w, h);
    pane(ctx, w, h);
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
  // Its back: a ribbed steel plate, the hover motor in the middle with its lamp.
  add('mirrorB', 64, 120, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    vane(ctx, w, h);
    pane(ctx, w, h);
    fillLine(ctx, metal(ctx, shade(PR_STEEL, -0.25), 14, 14, w - 14, h - 14), INK, 2.5);
    ctx.save();
    ctx.clip();
    for (let y = 22; y < h - 14; y += 10) seam(ctx, 12, y, w - 12, y);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(c, h / 2, 11, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, LIGHT, c - 11, h / 2 - 11, c + 11, h / 2 + 11), INK, 3);
    lamp(ctx, c, h / 2, 4);
    rivets(ctx, c, 9, c, h - 9, 2, 2.5, LIGHT);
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
