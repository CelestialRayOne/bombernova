// The Sludge Titan (level 90): a huge, slow toxic-waste golem. A dripping mass of dark sludge built round a machine: an
// iron frame, pipes, two waste tanks on its back with vent stacks, a glass vat of bubbling toxic fluid in its chest. A
// gas-masked head with pink lenses sunk in the muck, a great dripping hand that lobs the goo, a goo cannon arm, and
// heavy iron diving boots on legs of sludge.
import { type C2D, DARK, ellipse, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba, rivet, rivets, rr, seam, shade, softGlow, STEEL } from './kit';
import { rng } from '../paint';

export const SL_DARK: RGB = hex('#3b4a32');
export const SL_LIME: RGB = hex('#9cff4a');
export const SL_PALE: RGB = hex('#e8ffb0');
export const SL_PINK: RGB = hex('#ff3fa4');
const MUCK: RGB = hex('#6a8450');
const BODY: RGB = hex('#4c6240');
const IRON: RGB = hex('#5b6170');
const RUST: RGB = hex('#8a5a3a');

/** The legs' rest length (hip to ankle) and the great arm's bones, shared with the rig. */
export const SL_LEG = 56;
export const SL_ARM = { upper: 58, fore: 52 } as const;

type Path = (ctx: C2D) => void;

/** Sludge: a glossy dark-green fill with lime highlights, blobs and specular streaks, inked. */
function sludge(ctx: C2D, path: Path, x0: number, y0: number, x1: number, y1: number, seed: number, c: RGB = BODY, lw = LW): void {
  path(ctx);
  fillLine(ctx, lgrad(ctx, x0, y0, x0 + (x1 - x0) * 0.5, y1, [[0, shade(MUCK, 0.25)], [0.4, c], [1, shade(c, -0.5)]]), INK, 0);
  ctx.save();
  path(ctx);
  ctx.clip();
  const r = rng(seed);
  // Lumps: darker and lighter blobs in the muck.
  for (let k = 0; k < ((x1 - x0) * (y1 - y0)) / 900; k++) {
    const x = x0 + r() * (x1 - x0);
    const y = y0 + r() * (y1 - y0);
    const rad = 5 + r() * 14;
    ctx.fillStyle = r() < 0.5 ? rgba(shade(c, -0.35), 0.5) : rgba(shade(MUCK, 0.15), 0.45);
    ellipse(ctx, x, y, rad, rad * 0.8);
    ctx.fill();
  }
  // Toxic flecks.
  for (let k = 0; k < ((x1 - x0) * (y1 - y0)) / 700; k++) {
    const x = x0 + r() * (x1 - x0);
    const y = y0 + r() * (y1 - y0);
    ctx.fillStyle = rgba(SL_LIME, 0.35 + r() * 0.4);
    ctx.beginPath();
    ctx.arc(x, y, 1 + r() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Bubbles on its surface: rings with a catchlight.
  for (let k = 0; k < ((x1 - x0) * (y1 - y0)) / 2400; k++) {
    const x = x0 + r() * (x1 - x0);
    const y = y0 + r() * (y1 - y0);
    const rad = 3 + r() * 6;
    ctx.strokeStyle = rgba(SL_LIME, 0.55);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.arc(x - rad * 0.35, y - rad * 0.35, rad * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  // Wet sheen: a lit top, a dark belly.
  ctx.fillStyle = lgrad(ctx, 0, y0, 0, y1, [[0, SL_PALE, 0.22], [0.25, SL_PALE, 0], [0.7, [0, 0, 0], 0], [1, [0, 10, 0], 0.4]]);
  ctx.fillRect(x0 - 5, y0 - 5, x1 - x0 + 10, y1 - y0 + 10);
  // A toxic rim light along the top-left edge (the path, shifted, stroked inside it).
  const k = Math.min(1, (x1 - x0) / 120);
  ctx.translate(4 + 3 * k, 5 + 3 * k);
  path(ctx);
  ctx.strokeStyle = rgba(SL_LIME, 0.45);
  ctx.lineWidth = 6 + 6 * k;
  ctx.stroke();
  ctx.restore();
  path(ctx);
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** A glossy specular streak (wet highlight). */
function gloss(ctx: C2D, x: number, y: number, l: number, a: number, w = 4): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(240,255,220,0.75)';
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 3, y + Math.sin(a) * l * 0.5 - 3, x + Math.cos(a) * l, y + Math.sin(a) * l);
  ctx.stroke();
  ctx.restore();
}

/** A drip hanging off an edge at (x, y), `l` long. */
function drip(ctx: C2D, x: number, y: number, l: number, w: number, c: RGB = SL_DARK): void {
  ctx.beginPath();
  ctx.moveTo(x - w, y - 4);
  ctx.quadraticCurveTo(x - w * 0.5, y + l * 0.5, x - w * 0.6, y + l);
  ctx.arc(x, y + l, w * 0.6, Math.PI, 0, true);
  ctx.quadraticCurveTo(x + w * 0.5, y + l * 0.5, x + w, y - 4);
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, x - w, 0, x + w, 0, [[0, shade(c, 0.2)], [1, shade(c, -0.4)]]), INK, 2.5);
  ctx.fillStyle = 'rgba(230,255,200,0.7)';
  ctx.beginPath();
  ctx.arc(x - w * 0.25, y + l - w * 0.1, w * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

/** A pipe from a to b with a bend, iron with bands. */
function pipe(ctx: C2D, pts: [number, number][], w: number, c: RGB): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const line = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  };
  line();
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + 6;
  ctx.stroke();
  line();
  ctx.strokeStyle = rgba(c);
  ctx.lineWidth = w;
  ctx.stroke();
  line();
  ctx.strokeStyle = rgba(shade(c, 0.45), 0.7);
  ctx.lineWidth = w * 0.3;
  ctx.stroke();
}

/** The hazard trefoil (three blades round a hub): no text, it reads either way round. */
function trefoil(ctx: C2D, x: number, y: number, r: number, c: RGB, bg: RGB): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, rgba(bg), INK, 2.5);
  ctx.fillStyle = rgba(c);
  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k / 3) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, r * 0.82, a - 0.5, a + 0.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, r * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = rgba(bg);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = rgba(c);
  ctx.fill();
}

const BODY_W = 320;
const BODY_H = 250;
function bodyPath(ctx: C2D): void {
  const cx = BODY_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 70, 34);
  ctx.bezierCurveTo(cx - 40, 8, cx + 40, 6, cx + 74, 30);
  ctx.bezierCurveTo(cx + 120, 36, cx + 150, 76, cx + 146, 124);
  ctx.bezierCurveTo(cx + 152, 168, cx + 132, 206, cx + 104, 222);
  // The bottom edge sags in lumps.
  ctx.quadraticCurveTo(cx + 80, 240, cx + 54, 228);
  ctx.quadraticCurveTo(cx + 24, 244, cx - 4, 232);
  ctx.quadraticCurveTo(cx - 34, 246, cx - 60, 230);
  ctx.quadraticCurveTo(cx - 88, 240, cx - 108, 220);
  ctx.bezierCurveTo(cx - 140, 200, cx - 154, 160, cx - 146, 120);
  ctx.bezierCurveTo(cx - 150, 74, cx - 118, 38, cx - 70, 34);
  ctx.closePath();
}

/** Glowing toxic veins branching out from the vat over its body. */
function veins(ctx: C2D): void {
  const cx = BODY_W / 2;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    ctx.moveTo(cx + s * 58, 130);
    ctx.quadraticCurveTo(cx + s * 80, 118, cx + s * 92, 96);
    ctx.lineTo(cx + s * 110, 90);
    ctx.moveTo(cx + s * 92, 96);
    ctx.lineTo(cx + s * 96, 84);
    ctx.moveTo(cx + s * 58, 190);
    ctx.quadraticCurveTo(cx + s * 90, 196, cx + s * 104, 214);
    ctx.moveTo(cx + s * 80, 194);
    ctx.lineTo(cx + s * 86, 178);
    ctx.lineTo(cx + s * 120, 168);
  }
  ctx.moveTo(cx - 20, 92);
  ctx.quadraticCurveTo(cx - 30, 60, cx - 60, 44);
  ctx.moveTo(cx + 30, 90);
  ctx.quadraticCurveTo(cx + 44, 60, cx + 30, 36);
}

export function sludgeParts() {
  const { out, add } = partList('bsl');

  // The body: the great sludge mass round an iron frame, pipes, a socket for the vat. Pivot: its bottom middle.
  add('body', BODY_W, BODY_H, 0.5, 0.92, (ctx) => {
    const cx = BODY_W / 2;
    // Drips hanging from the belly (behind the outline).
    for (const [x, l, w] of [[-90, 26, 9], [-40, 18, 7], [12, 30, 10], [62, 22, 8], [100, 14, 6]] as const) drip(ctx, cx + x, 226, l, w);
    sludge(ctx, bodyPath, cx - 154, 6, cx + 154, 246, 3, BODY);
    ctx.save();
    bodyPath(ctx);
    ctx.clip();
    // The iron frame showing through: a yoke across the shoulders and ribs down the sides, half sunk in muck.
    ctx.beginPath();
    ctx.moveTo(cx - 120, 58);
    ctx.lineTo(cx + 120, 58);
    ctx.lineTo(cx + 112, 78);
    ctx.lineTo(cx - 112, 78);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, cx - 120, 58, cx - 60, 78), INK, 3);
    rivets(ctx, cx - 104, 68, cx + 104, 68, 9, 2.6, STEEL);
    for (const s of [-1, 1]) {
      for (const [y, l] of [[100, 34], [130, 40], [160, 34]] as const) {
        ctx.beginPath();
        ctx.moveTo(cx + s * 70, y);
        ctx.quadraticCurveTo(cx + s * (70 + l), y + 4, cx + s * (76 + l), y + 22);
        ctx.lineTo(cx + s * (68 + l), y + 24);
        ctx.quadraticCurveTo(cx + s * (66 + l * 0.8), y + 12, cx + s * 70, y + 12);
        ctx.closePath();
        fillLine(ctx, metal(ctx, shade(IRON, 0.1), cx + s * 70, y, cx + s * (76 + l), y + 24), INK, 2.5);
      }
    }
    // Muck oozing back over the frame.
    for (const [x, y, rx, ry] of [[-96, 76, 22, 12], [40, 80, 26, 10], [96, 70, 18, 12], [-10, 56, 20, 8]] as const) {
      ellipse(ctx, cx + x, y, rx, ry);
      fillLine(ctx, lgrad(ctx, 0, y - ry, 0, y + ry, [[0, shade(MUCK, 0.2)], [1, SL_DARK]]), INK, 2.5);
    }
    // Pipes from the vat round to the back tanks.
    pipe(ctx, [[cx - 50, 120], [cx - 96, 112], [cx - 118, 86], [cx - 124, 50]], 12, RUST);
    pipe(ctx, [[cx + 50, 150], [cx + 100, 156], [cx + 126, 128], [cx + 132, 96]], 12, RUST);
    for (const [x, y] of [[-96, 112], [100, 156]] as const) {
      rr(ctx, cx + x - 9, y - 11, 18, 22, 4);
      fillLine(ctx, metal(ctx, IRON, cx + x - 9, y - 11, cx + x + 9, y + 11), INK, 2.5);
    }
    // A pressure gauge on the right.
    ctx.beginPath();
    ctx.arc(cx + 116, 190, 13, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, IRON, cx + 103, 177, cx + 129, 203), INK, 3);
    ctx.beginPath();
    ctx.arc(cx + 116, 190, 8.5, 0, Math.PI * 2);
    fillLine(ctx, '#eef4dc', INK, 1.5);
    ctx.strokeStyle = rgba(SL_PINK);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + 116, 190);
    ctx.lineTo(cx + 121, 184);
    ctx.stroke();
    // The vat's socket: a riveted iron collar.
    rr(ctx, cx - 58, 92, 116, 128, 18);
    fillLine(ctx, metal(ctx, IRON, cx - 58, 92, cx + 20, 220), INK, LW);
    rr(ctx, cx - 48, 100, 96, 112, 14);
    fillLine(ctx, '#0e140a', INK, 3);
    rivets(ctx, cx - 50, 100, cx - 50, 210, 5, 2.6, STEEL);
    rivets(ctx, cx + 50, 100, cx + 50, 210, 5, 2.6, STEEL);
    ctx.restore();
    // Muck spilling over the collar's top, glossy streaks.
    ctx.beginPath();
    ctx.moveTo(cx - 64, 98);
    ctx.quadraticCurveTo(cx - 40, 82, cx - 10, 94);
    ctx.quadraticCurveTo(cx + 20, 80, cx + 62, 96);
    ctx.quadraticCurveTo(cx + 40, 106, cx + 26, 100);
    ctx.quadraticCurveTo(cx + 24, 118, cx + 16, 120);
    ctx.quadraticCurveTo(cx + 8, 118, cx + 8, 102);
    ctx.quadraticCurveTo(cx - 30, 110, cx - 64, 98);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 82, 0, 120, [[0, shade(MUCK, 0.25)], [1, SL_DARK]]), INK, 3);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(shade(SL_DARK, -0.5));
    ctx.lineWidth = 7;
    veins(ctx);
    ctx.stroke();
    ctx.strokeStyle = rgba(SL_LIME, 0.9);
    ctx.lineWidth = 3;
    veins(ctx);
    ctx.stroke();
    ctx.restore();
    gloss(ctx, cx - 110, 70, 40, 1.1, 5);
    gloss(ctx, cx + 100, 52, 30, 0.6, 4);
    gloss(ctx, cx - 40, 26, 50, -0.1, 4);
  });

  add('veins', BODY_W, BODY_H, 0.5, 0.92, (ctx) => {
    ctx.lineCap = 'round';
    ctx.shadowColor = 'white';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    veins(ctx);
    ctx.stroke();
  });

  // The vat in its chest: the back (dark glass interior), the fluid (pale lime, tinted and sloshed by the rig), the
  // glass front with its caps and highlights.
  add('vatBack', 100, 116, 0.5, 0.5, (ctx, w, h) => {
    rr(ctx, 8, 6, w - 16, h - 12, 12);
    ctx.fillStyle = lgrad(ctx, 8, 0, w - 8, 0, [[0, hex('#0c1a08')], [0.5, hex('#1a3010')], [1, hex('#081004')]]);
    ctx.fill();
  });
  add('fluid', 84, 92, 0.5, 1, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(0, 10);
    for (let x = 0; x <= w; x += 6) ctx.lineTo(x, 10 + Math.sin(x * 0.16) * 3.5);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, h, [[0, [250, 255, 230]], [0.15, SL_PALE], [0.6, shade(SL_LIME, 0.2)], [1, shade(SL_LIME, -0.2)]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 6) ctx.lineTo(x, 10 + Math.sin(x * 0.16) * 3.5);
    ctx.stroke();
  });
  add('vatGlass', 110, 128, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    // Glass: a faint green tint and bright highlights.
    rr(ctx, 13, 12, w - 26, h - 24, 12);
    ctx.fillStyle = 'rgba(200,255,180,0.08)';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    rr(ctx, 20, 22, 9, h - 50, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    rr(ctx, 33, 22, 4, h - 60, 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    rr(ctx, w - 30, 30, 6, h - 70, 3);
    ctx.fill();
    // Caps top and bottom, and the cage bars over the glass.
    for (const [y, hh] of [[4, 18], [h - 22, 18]] as const) {
      rr(ctx, 6, y, w - 12, hh, 6);
      fillLine(ctx, metal(ctx, IRON, 6, y, w * 0.5, y + hh), INK, 3);
      rivets(ctx, 18, y + hh / 2, w - 18, y + hh / 2, 5, 2.4, STEEL);
    }
    for (const x of [cx - 22, cx + 22]) {
      rr(ctx, x - 3.5, 20, 7, h - 40, 3);
      fillLine(ctx, metal(ctx, IRON, x - 3.5, 0, x + 3.5, 0), INK, 2);
    }
    // A pink warning band on the lower cap.
    ctx.fillStyle = rgba(SL_PINK);
    ctx.fillRect(16, h - 10, w - 32, 3);
  });

  // A waste tank for its back: a riveted drum with the trefoil, a pink band, a vent stack. Pivot: its bottom middle.
  add('tank', 84, 150, 0.5, 0.96, (ctx, w, h) => {
    const cx = w / 2;
    // Vent stack.
    rr(ctx, cx - 9, 6, 18, 44, 4);
    fillLine(ctx, metal(ctx, IRON, cx - 9, 0, cx + 9, 0), INK, 3);
    rr(ctx, cx - 14, 2, 28, 12, 4);
    fillLine(ctx, metal(ctx, DARK, cx - 14, 2, cx + 14, 14), INK, 2.5);
    ctx.fillStyle = '#050805';
    ellipse(ctx, cx, 6, 9, 3);
    ctx.fill();
    // Drum.
    rr(ctx, 6, 40, w - 12, h - 46, 16);
    fillLine(ctx, metal(ctx, hex('#7c8a5a'), 6, 40, w * 0.7, h), INK, LW);
    for (const y of [56, h - 24]) {
      rr(ctx, 4, y - 6, w - 8, 12, 5);
      fillLine(ctx, metal(ctx, IRON, 4, y - 6, w, y + 6), INK, 2.5);
      rivets(ctx, 14, y, w - 14, y, 5, 2.2, STEEL);
    }
    ctx.fillStyle = rgba(SL_PINK);
    ctx.fillRect(8, 74, w - 16, 7);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 74, w - 16, 7);
    trefoil(ctx, cx, 102, 17, hex('#1a1a12'), hex('#ffd23a'));
    // Sludge splashed on it.
    drip(ctx, 22, 40, 22, 7, SL_DARK);
    drip(ctx, w - 26, 40, 14, 6, SL_DARK);
    ctx.fillStyle = rgba(SL_DARK, 0.8);
    ellipse(ctx, w - 20, h - 40, 10, 7);
    ctx.fill();
  });

  // The head: a gas-mask helm sunk in the muck: two round lens sockets (the lenses are the rig's glow), a filter.
  add('head', 132, 115, 0.5, 0.6, (ctx, w0, h0) => {
    ctx.scale(1.2, 1.2);
    const w = w0 / 1.2;
    const h = h0 / 1.2;
    const cx = w / 2;
    ctx.beginPath();
    ctx.moveTo(cx - 44, 70);
    ctx.bezierCurveTo(cx - 52, 20, cx - 20, 6, cx, 6);
    ctx.bezierCurveTo(cx + 20, 6, cx + 52, 20, cx + 44, 70);
    ctx.quadraticCurveTo(cx, 86, cx - 44, 70);
    ctx.closePath();
    fillLine(ctx, metal(ctx, hex('#6f7a62'), cx - 50, 6, cx + 20, 80), INK, LW);
    seam(ctx, cx - 30, 22, cx + 30, 22);
    rivets(ctx, cx - 36, 34, cx - 30, 64, 3, 2.2, STEEL);
    rivets(ctx, cx + 36, 34, cx + 30, 64, 3, 2.2, STEEL);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * 19, 44, 15, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, IRON, cx + s * 19 - 15, 29, cx + s * 19 + 15, 59), INK, 3);
      ctx.beginPath();
      ctx.arc(cx + s * 19, 44, 10.5, 0, Math.PI * 2);
      fillLine(ctx, '#12060c', INK, 2);
    }
    // Respirator filter.
    ctx.beginPath();
    ctx.moveTo(cx - 14, 62);
    ctx.lineTo(cx + 14, 62);
    ctx.lineTo(cx + 18, 84);
    ctx.lineTo(cx - 18, 84);
    ctx.closePath();
    fillLine(ctx, metal(ctx, DARK, cx - 18, 62, cx + 18, 84), INK, 3);
    ctx.strokeStyle = 'rgba(150,170,140,0.6)';
    ctx.lineWidth = 2;
    for (const y of [68, 73, 78]) {
      ctx.beginPath();
      ctx.moveTo(cx - 12, y);
      ctx.lineTo(cx + 12, y);
      ctx.stroke();
    }
    // Muck on its crown, dripping over.
    ctx.beginPath();
    ctx.moveTo(cx - 40, 26);
    ctx.quadraticCurveTo(cx - 20, 0, cx + 10, 6);
    ctx.quadraticCurveTo(cx + 34, 8, cx + 42, 26);
    ctx.quadraticCurveTo(cx + 30, 20, cx + 22, 26);
    ctx.quadraticCurveTo(cx + 20, 40, cx + 14, 40);
    ctx.quadraticCurveTo(cx + 8, 38, cx + 8, 24);
    ctx.quadraticCurveTo(cx - 20, 18, cx - 40, 26);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, 0, 40, [[0, shade(MUCK, 0.2)], [1, SL_DARK]]), INK, 3);
    gloss(ctx, cx - 24, 14, 18, -0.3, 3);
    void h;
  });
  // A lens: a pink-white glowing disc (tinted by the rig).
  add('lens', 26, 26, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 9.5, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, w / 2 - 2, h / 2 - 2, 0, 10, [[0, [255, 255, 255]], [0.5, [255, 230, 240]], [1, [200, 160, 180]]]);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(w / 2 - 3.5, h / 2 - 3.5, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // A leg: a column of sludge (the rig stretches it hip to ankle). Pivot: the hip.
  add('leg', 78, SL_LEG + 24, 0.5, 0.08, (ctx, w, h) => {
    const cx = w / 2;
    const p: Path = (c) => {
      c.beginPath();
      c.moveTo(cx - 32, 6);
      c.quadraticCurveTo(cx - 40, h * 0.5, cx - 28, h - 4);
      c.lineTo(cx + 28, h - 4);
      c.quadraticCurveTo(cx + 40, h * 0.5, cx + 32, 6);
      c.closePath();
    };
    sludge(ctx, p, cx - 40, 6, cx + 40, h - 4, 13, BODY, 3.5);
    gloss(ctx, cx - 22, 20, 40, 1.4, 4);
    // An iron knee brace sunk in it.
    rr(ctx, cx - 30, h * 0.42, 60, 14, 5);
    fillLine(ctx, metal(ctx, IRON, cx - 30, h * 0.42, cx, h * 0.42 + 14), INK, 2.5);
    rivets(ctx, cx - 20, h * 0.42 + 7, cx + 20, h * 0.42 + 7, 3, 2.2, STEEL);
  });
  // A heavy iron diving boot, sludge spilling over its rim. Pivot: the ankle (top middle).
  add('boot', 110, 62, 0.5, 0.2, (ctx, w, h) => {
    const cx = w / 2;
    ctx.beginPath();
    ctx.moveTo(cx - 34, 10);
    ctx.lineTo(cx + 34, 10);
    ctx.lineTo(cx + 46, 38);
    ctx.lineTo(cx + 50, 54);
    ctx.lineTo(cx - 50, 54);
    ctx.lineTo(cx - 46, 38);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, cx - 50, 10, cx + 10, 54), INK, LW);
    rr(ctx, cx - 54, 46, 108, 14, 5);
    fillLine(ctx, metal(ctx, DARK, cx - 54, 46, cx, 60), INK, 3);
    rivets(ctx, cx - 40, 30, cx + 40, 30, 5, 2.6, STEEL);
    ctx.fillStyle = rgba(SL_PINK);
    ctx.fillRect(cx - 30, 38, 60, 4);
    // The rim's muck.
    ctx.beginPath();
    ctx.moveTo(cx - 38, 14);
    ctx.quadraticCurveTo(cx, 0, cx + 38, 14);
    ctx.quadraticCurveTo(cx + 26, 22, cx + 18, 16);
    ctx.quadraticCurveTo(cx + 14, 30, cx + 8, 28);
    ctx.quadraticCurveTo(cx + 2, 18, cx - 10, 18);
    ctx.quadraticCurveTo(cx - 26, 24, cx - 38, 14);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, 0, 28, [[0, shade(MUCK, 0.2)], [1, SL_DARK]]), INK, 2.5);
    void h;
  });

  // The great arm: a thick sludge upper arm (down from the shoulder) and a forearm with an iron cuff.
  add('upper', 78, SL_ARM.upper + 30, 0.5, 16 / (SL_ARM.upper + 30), (ctx, w) => {
    const L = SL_ARM.upper;
    const p: Path = (c) => {
      c.beginPath();
      c.ellipse(w / 2, L / 2 + 14, 34, L / 2 + 10, 0, 0, Math.PI * 2);
    };
    sludge(ctx, p, w / 2 - 34, 4, w / 2 + 34, L + 24, 21, BODY, 3.5);
    gloss(ctx, w / 2 - 14, 18, 30, 1.3, 3.5);
  });
  add('fore', 86, SL_ARM.fore + 28, 0.5, 12 / (SL_ARM.fore + 28), (ctx, w) => {
    const L = SL_ARM.fore;
    const p: Path = (c) => {
      c.beginPath();
      c.moveTo(w / 2 - 27, 6);
      c.quadraticCurveTo(w / 2 - 40, L * 0.5, w / 2 - 37, L + 10);
      c.lineTo(w / 2 + 37, L + 10);
      c.quadraticCurveTo(w / 2 + 40, L * 0.5, w / 2 + 27, 6);
      c.closePath();
    };
    sludge(ctx, p, w / 2 - 40, 6, w / 2 + 40, L + 10, 23, BODY, 3.5);
    rr(ctx, w / 2 - 39, L - 10, 78, 18, 6);
    fillLine(ctx, metal(ctx, IRON, w / 2 - 39, L - 10, w / 2, L + 8), INK, 3);
    rivets(ctx, w / 2 - 28, L - 1, w / 2 + 28, L - 1, 4, 2.4, STEEL);
    ctx.fillStyle = rgba(SL_PINK);
    ctx.fillRect(w / 2 - 34, L + 4, 68, 3);
  });
  // The great hand: a huge three-fingered sludge paw, glossy, dripping. Pivot: the wrist; fingers point down (+y).
  add('hand', 156, 143, 0.5, 0.1, (ctx, w0) => {
    ctx.scale(1.3, 1.3);
    const w = w0 / 1.3;
    const cx = w / 2;
    for (const [a, l, wd] of [[0.7, 44, 15], [0, 52, 17], [-0.7, 44, 15]] as const) {
      ctx.save();
      ctx.translate(cx - Math.sin(a) * 26, 44);
      ctx.rotate(a);
      const p: Path = (c) => {
        c.beginPath();
        c.moveTo(-wd, 0);
        c.quadraticCurveTo(-wd - 3, l * 0.6, -wd * 0.4, l);
        c.quadraticCurveTo(0, l + 10, wd * 0.4, l);
        c.quadraticCurveTo(wd + 3, l * 0.6, wd, 0);
        c.closePath();
      };
      sludge(ctx, p, -wd - 3, 0, wd + 3, l + 10, 31 + l, BODY, 3.5);
      gloss(ctx, -wd * 0.4, 8, l * 0.5, 1.5, 3);
      drip(ctx, wd * 0.2, l + 2, 10 + wd * 0.4, 4.5);
      ctx.restore();
    }
    // Thumb.
    ctx.save();
    ctx.translate(cx + 40, 26);
    ctx.rotate(-1.2);
    const tp: Path = (c) => {
      c.beginPath();
      c.ellipse(0, 18, 13, 22, 0, 0, Math.PI * 2);
    };
    sludge(ctx, tp, -13, -4, 13, 40, 41, BODY, 3.5);
    ctx.restore();
    const palm: Path = (c) => {
      c.beginPath();
      c.ellipse(cx, 36, 44, 32, 0, 0, Math.PI * 2);
    };
    sludge(ctx, palm, cx - 44, 4, cx + 44, 68, 51, BODY, LW);
    gloss(ctx, cx - 30, 22, 30, 0.2, 4);
    // An iron knuckle plate with a pink lamp.
    rr(ctx, cx - 22, 18, 44, 18, 6);
    fillLine(ctx, metal(ctx, IRON, cx - 22, 18, cx, 36), INK, 3);
    ctx.beginPath();
    ctx.arc(cx, 27, 5, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 1, 26, 0, 6, [[0, [255, 240, 250]], [1, SL_PINK]]), INK, 2);
  });

  // The goo cannon: a fat barrel with iron hoops, a hose, a dripping lime nozzle. Points +x from its pivot.
  add('cannon', 170, 92, 0.2, 0.5, (ctx, w, h) => {
    const cy = h / 2;
    // Shoulder socket (sludge).
    const sp: Path = (c) => {
      c.beginPath();
      c.ellipse(36, cy, 32, 36, 0, 0, Math.PI * 2);
    };
    sludge(ctx, sp, 4, cy - 36, 68, cy + 36, 61, BODY, LW);
    // Barrel.
    rr(ctx, 50, cy - 24, 92, 48, 14);
    fillLine(ctx, metal(ctx, hex('#7c8a5a'), 0, cy - 24, 0, cy + 24, 1.1), INK, LW);
    for (const x of [70, 96, 120]) {
      rr(ctx, x - 5, cy - 27, 10, 54, 3);
      fillLine(ctx, metal(ctx, IRON, x - 5, cy - 27, x + 5, cy + 27), INK, 2.5);
    }
    ctx.fillStyle = rgba(SL_PINK);
    ctx.fillRect(78, cy - 24, 12, 48);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.strokeRect(78, cy - 24, 12, 48);
    // Nozzle.
    ctx.beginPath();
    ctx.moveTo(138, cy - 20);
    ctx.lineTo(162, cy - 26);
    ctx.lineTo(166, cy + 26);
    ctx.lineTo(138, cy + 20);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, 138, cy - 26, 166, cy + 26), INK, 3);
    ellipse(ctx, 164, cy, 5, 20);
    fillLine(ctx, radial(ctx, 164, cy, 0, 20, [[0, [255, 255, 230]], [0.5, SL_LIME], [1, shade(SL_LIME, -0.4)]]), INK, 2.5);
    drip(ctx, 160, cy + 22, 16, 5, shade(SL_LIME, -0.2));
    // Muck smeared over the barrel.
    ellipse(ctx, 60, cy - 18, 18, 9);
    fillLine(ctx, lgrad(ctx, 0, cy - 27, 0, cy - 9, [[0, shade(MUCK, 0.2)], [1, SL_DARK]]), INK, 2.5);
    gloss(ctx, 100, cy - 16, 30, 0, 3);
  });

  // The goo ball gathering in its hand (pale, tinted lime by the rig).
  add('blob', 70, 70, 0.5, 0.5, (ctx, w, h) => {
    glow(ctx, w / 2, h / 2, 34, SL_LIME, 0.5);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 24, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, w / 2 - 7, h / 2 - 7, 2, 26, [[0, [250, 255, 230]], [0.4, SL_LIME], [1, shade(SL_LIME, -0.45)]]), INK, 3.5);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ellipse(ctx, w / 2 - 9, h / 2 - 10, 7, 4.5, -0.6);
    ctx.fill();
    ctx.strokeStyle = rgba(shade(SL_LIME, -0.5), 0.6);
    ctx.lineWidth = 2;
    for (const [x, y, r] of [[8, 6, 5], [-4, 12, 3.5], [12, -6, 3]] as const) {
      ctx.beginPath();
      ctx.arc(w / 2 + x, h / 2 + y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  // A drop of sludge (particles), a lime one, a bubble ring, a splat on the floor.
  add('drop', 18, 26, 0.5, 0.6, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(w / 2, 2);
    ctx.quadraticCurveTo(w / 2 + 7, h * 0.55, w / 2 + 6, h - 8);
    ctx.arc(w / 2, h - 8, 6, 0, Math.PI);
    ctx.quadraticCurveTo(w / 2 - 7, h * 0.55, w / 2, 2);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, w, 0, [[0, shade(MUCK, 0.3)], [1, SL_DARK]]), INK, 2);
    ctx.fillStyle = 'rgba(230,255,200,0.8)';
    ctx.beginPath();
    ctx.arc(w / 2 - 2, h - 10, 1.8, 0, Math.PI * 2);
    ctx.fill();
  });
  add('limeDrop', 16, 22, 0.5, 0.6, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(w / 2, 2);
    ctx.quadraticCurveTo(w / 2 + 6, h * 0.55, w / 2 + 5, h - 7);
    ctx.arc(w / 2, h - 7, 5, 0, Math.PI);
    ctx.quadraticCurveTo(w / 2 - 6, h * 0.55, w / 2, 2);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, w, 0, [[0, SL_PALE], [1, shade(SL_LIME, -0.2)]]), INK, 1.8);
  });
  add('bubble', 24, 24, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 9, 0, Math.PI * 2);
    ctx.fillStyle = rgba(SL_LIME, 0.35);
    ctx.fill();
    ctx.strokeStyle = rgba(SL_PALE, 0.95);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(w / 2 - 3, h / 2 - 3, 2.2, 0, Math.PI * 2);
    ctx.fill();
  });
  add('splat', 90, 40, 0.5, 0.5, (ctx, w, h) => {
    const r = rng(17);
    ctx.beginPath();
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const d = (k % 2 ? 0.7 : 1) * (0.8 + r() * 0.25);
      ctx.lineTo(w / 2 + Math.cos(a) * (w / 2 - 4) * d, h / 2 + Math.sin(a) * (h / 2 - 4) * d);
    }
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, 0, h, [[0, shade(MUCK, 0.2)], [1, SL_DARK]]), INK, 2.5);
    ctx.fillStyle = rgba(SL_LIME, 0.5);
    ellipse(ctx, w / 2 - 10, h / 2 - 4, 10, 3);
    ctx.fill();
  });
  // A goo strand hanging off it (the rig stretches it, then it snaps into a drop). Pivot: its top.
  add('strand', 20, 40, 0.5, 0.02, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(w / 2 - 7, 0);
    ctx.quadraticCurveTo(w / 2 - 2, h * 0.6, w / 2 - 4, h - 8);
    ctx.arc(w / 2, h - 7, 5, Math.PI, 0, true);
    ctx.quadraticCurveTo(w / 2 + 2, h * 0.6, w / 2 + 7, 0);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, w, 0, [[0, shade(MUCK, 0.2)], [1, SL_DARK]]), INK, 2);
  });
  add('glass', 16, 14, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(2, h - 2);
    ctx.lineTo(6, 2);
    ctx.lineTo(w - 2, 5);
    ctx.closePath();
    fillLine(ctx, 'rgba(220,255,220,0.8)', INK, 1.5);
  });
  add('glow', 128, 128, 0.5, 0.5, softGlow);
  void rivet;
  return out;
}
