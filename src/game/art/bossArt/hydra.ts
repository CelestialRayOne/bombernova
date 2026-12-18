// The Hydra Array (level 110): three of the game's own bots welded into one heavy walker, their heads on armoured
// cables (owner, 2026-12-18). The orange charger's ram head (horns, a glowing visor slit), the red laser bot's lens
// turret, the yellow walker's boxy one-eyed head with its pincer claw. The hull is the three bodies fused side by
// side, standing on the walker's yellow-booted legs; enraged it tears apart into the three bots, each a giant.
// The bots' bodies are painted at their giant size and shrunk to serve as the heads. Painted from the front, the back
// and the profile (facing +x; left is it mirrored): the charger is the boss's right (the screen's left from the
// front, the near side in profile), the walker its left.
import {
  armour, type C2D, chamfer, DARK, ellipse, fillLine, glow, hex, INK, lens, lgrad, LW, metal, partList, type PartSpec,
  plate, radial, type RGB, rgba, rivet, rivets, rr, seam, shade, softGlow, STEEL,
} from './kit';

export const HY_ORANGE: RGB = hex('#ff8a1f');
export const HY_RED: RGB = hex('#ff3d4f');
export const HY_YELLOW: RGB = hex('#ffd23a');
const GUN: RGB = hex('#5c6382');
const HAZ: RGB = hex('#1a1a26');
const SCREEN = '#141a33';

interface XY {
  x: number;
  y: number;
}

/** Geometry shared with the rig (root space: the ground under its middle at 0, +y down; the profile faces +x). */
export const HY = {
  /** The heads' scale on the hull (the bots' bodies are painted at the size of the giant bots). */
  head: 0.6,
  /** Hip joints (near pair, then the far pair) per view. */
  hipsF: [{ x: -104, y: -102 }, { x: 104, y: -102 }] as readonly XY[],
  farHipsF: [{ x: -66, y: -112 }, { x: 66, y: -112 }] as readonly XY[],
  hipsS: [{ x: 92, y: -102 }, { x: -92, y: -102 }] as readonly XY[],
  farHipsS: [{ x: 66, y: -112 }, { x: -116, y: -112 }] as readonly XY[],
  /** Far boots stand a little up the screen (further away). */
  farLift: 18,
  /** The ankle's height over the ground. */
  ankle: 42,
  /** Neck sockets on the hull per view (charger, laser, walker), the profile facing +x. */
  sockF: [{ x: -84, y: -222 }, { x: 0, y: -236 }, { x: 84, y: -222 }] as readonly XY[],
  sockS: [{ x: 36, y: -218 }, { x: -6, y: -236 }, { x: -50, y: -238 }] as readonly XY[],
  sockB: [{ x: 84, y: -222 }, { x: 0, y: -236 }, { x: -84, y: -222 }] as readonly XY[],
  /** The heads' rest (their pivots), per view. */
  restF: [{ x: -116, y: -286 }, { x: 0, y: -304 }, { x: 116, y: -290 }] as readonly XY[],
  restS: [{ x: 104, y: -274 }, { x: -4, y: -306 }, { x: -104, y: -296 }] as readonly XY[],
  restB: [{ x: 116, y: -286 }, { x: 0, y: -304 }, { x: -116, y: -290 }] as readonly XY[],
  /** The reactor in the middle of the hull (front), the porthole (profile), the vent (back). */
  core: { x: 0, y: -160 },
  coreS: { x: 66, y: -160 },
  coreB: { x: 0, y: -114 },
  /** In the bots' own art (pivot space, scale 1): the walker's eye per view, antenna, arm mounts. */
  wkEyeF: { x: 0, y: -41 },
  wkEyeS: { x: 38, y: -41 },
  wkAnt: { x: 0, y: -92 },
  wkArmF: { x: 80, y: -20 },
  wkArmS: { x: -6, y: -10 },
  /** The walker's claw (jaws) under its face, head-on and in profile (scale 1). */
  wkJawF: { x: 0, y: 66 },
  wkJawS: { x: 54, y: 50 },
  /** The laser lens / muzzle (scale 1) and the charger's visor slit. */
  lzLensF: { x: 0, y: -8 },
  lzLensS: { x: 98, y: -8 },
  chVisorF: { x: 0, y: -13 },
  chVisorS: { x: 98, y: -13 },
  /** The giant bots' scale. */
  bot: { walker: 1.0, laser: 1.2, charger: 1.2 },
};

type Add = ReturnType<typeof partList>['add'];

/** A part painted in rig coordinates: the box (x0, y0)-(x1, y1), pivot at the rig's (0, 0). */
function at(add: Add, key: string, x0: number, y0: number, x1: number, y1: number, paint: (ctx: C2D) => void): void {
  const w = x1 - x0;
  const h = y1 - y0;
  add(key, w, h, -x0 / w, -y0 / h, (ctx) => {
    ctx.save();
    ctx.translate(-x0, -y0);
    paint(ctx);
    ctx.restore();
  });
}

/** A part painted round its pivot: the box w by h with the pivot at (ox, oy) of it, drawn with the pivot at (0, 0). */
function round(add: Add, key: string, w: number, h: number, ox: number, oy: number, paint: (ctx: C2D) => void): void {
  at(add, key, -w * ox, -h * oy, w * (1 - ox), h * (1 - oy), paint);
}

function hazard(ctx: C2D, x: number, y: number, w: number, h: number, c: RGB = HY_YELLOW): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = rgba(c);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = rgba(HAZ);
  for (let k = -h; k < w + h; k += 20) {
    ctx.beginPath();
    ctx.moveTo(x + k, y + h);
    ctx.lineTo(x + k + 10, y + h);
    ctx.lineTo(x + k + 10 + h, y);
    ctx.lineTo(x + k + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
}

/** Dark slots in a row (vents). */
function slots(ctx: C2D, x: number, y: number, w: number, h: number, n: number, c: RGB, vertical = false): void {
  for (let k = 0; k < n; k++) {
    if (vertical) rr(ctx, x + k * (w / n) + 2, y, w / n - 5, h, 2.5);
    else rr(ctx, x, y + k * (h / n) + 1, w, h / n - 4, 2.5);
    fillLine(ctx, rgba(shade(c, -0.6)), 'rgba(6,6,18,0.7)', 1.5);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    if (vertical) ctx.fillRect(x + k * (w / n) + 3, y + h - 2, w / n - 7, 1.5);
    else ctx.fillRect(x + 2, y + k * (h / n) + h / n - 4, w - 4, 1.5);
  }
}

/** A cable socket: a coloured collar round a dark bore. */
function collar(ctx: C2D, x: number, y: number, r: number, c: RGB): void {
  ctx.beginPath();
  ellipse(ctx, x, y + 4, r + 6, (r + 6) * 0.62);
  fillLine(ctx, rgba(shade(GUN, -0.5)), INK, 3);
  ctx.beginPath();
  ellipse(ctx, x, y, r + 4, (r + 4) * 0.6);
  fillLine(ctx, metal(ctx, c, x - r, y - r, x + r, y + r), INK, 3.5);
  ctx.beginPath();
  ellipse(ctx, x, y - 1, r * 0.66, r * 0.38);
  fillLine(ctx, '#07080f', INK, 2);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    rivet(ctx, x + Math.cos(a) * (r + 0.5), y + Math.sin(a) * (r + 0.5) * 0.6, 2.2, STEEL);
  }
}

/** A heavy black hose from (x0, y0) to (x1, y1), bowing by (bx, by). */
function hose(ctx: C2D, x0: number, y0: number, x1: number, y1: number, bx: number, by: number, w = 12): void {
  const cx = (x0 + x1) / 2 + bx;
  const cy = (y0 + y1) / 2 + by;
  ctx.lineCap = 'round';
  const layers: [number, string, number][] = [[w + 6, INK, 0], [w, rgba(shade(DARK, 0.15)), 0], [w * 0.35, 'rgba(255,255,255,0.22)', -w * 0.2]];
  for (const [lw, col, dy] of layers) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + dy);
    ctx.quadraticCurveTo(cx, cy + dy, x1, y1 + dy);
    ctx.stroke();
  }
}

/** A steel clamp bridging a weld seam, bolted at both ends. */
function clamp(ctx: C2D, x: number, y: number, w: number, h: number): void {
  rr(ctx, x, y, w, h, 4);
  fillLine(ctx, metal(ctx, STEEL, x, y, x + w, y + h), INK, 2.5);
  rivet(ctx, x + 5, y + h / 2, 2.6, STEEL);
  rivet(ctx, x + w - 5, y + h / 2, 2.6, STEEL);
}

/** A row of weld beads down a seam. */
function weld(ctx: C2D, x0: number, y0: number, x1: number, y1: number): void {
  seam(ctx, x0, y0, x1, y1);
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 9));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    ctx.fillStyle = 'rgba(255,220,170,0.45)';
    ctx.beginPath();
    ctx.arc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A curved horn from its root (rx, ry) to the tip (tx, ty), sweeping to side `s`. */
function horn(ctx: C2D, rx: number, ry: number, tx: number, ty: number, s: number, dark: boolean): void {
  const c = dark ? shade(STEEL, -0.35) : shade(STEEL, 0.2);
  ctx.beginPath();
  ctx.moveTo(rx - 14 * s, ry + 10);
  ctx.quadraticCurveTo(rx + (tx - rx) * 0.25, ry - 6, tx, ty);
  ctx.quadraticCurveTo(rx + (tx - rx) * 0.75, ry + 2, rx + 16 * s, ry + 14);
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, rx, ty, rx, ry + 14, [[0, shade(c, 0.5)], [0.5, c], [1, shade(c, -0.45)]]), INK, 3.5);
  ctx.save();
  ctx.clip();
  for (let k = 1; k < 4; k++) {
    const t = k / 4.4;
    const x = rx + (tx - rx) * t;
    const y = ry + (ty - ry) * t;
    ctx.strokeStyle = rgba(shade(c, -0.55), 0.6);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x - 6 * s, y - 14);
    ctx.lineTo(x + 6 * s, y + 14);
    ctx.stroke();
  }
  ctx.restore();
  // A band at the root.
  ctx.beginPath();
  ellipse(ctx, rx, ry + 10, 15, 9);
  fillLine(ctx, metal(ctx, HY_ORANGE, rx - 15, ry, rx + 15, ry + 20), INK, 3);
}

// ---- The charger's body (its ram head on the hull) ----------------------------------------------------------------

function charger(add: Add, f: 'front' | 'back' | 'side'): void {
  const W = f === 'side' ? 220 : 200;
  round(add, `ch_${f}`, W, 160, 0.5, 0.6, (ctx) => {
    const O = HY_ORANGE;
    if (f === 'side') {
      // Exhaust pipe up its back.
      rr(ctx, -100, -66, 22, 52, 5);
      fillLine(ctx, metal(ctx, STEEL, -100, -66, -78, -14), INK, 3);
      ctx.beginPath();
      ellipse(ctx, -89, -66, 11, 4);
      fillLine(ctx, '#07080f', INK, 2);
      horn(ctx, 30, -64, 92, -94, 1, true);
      chamfer(ctx, -84, -66, 152, 118, 20);
      fillLine(ctx, metal(ctx, O, -84, -66, 0, 52), INK, LW);
      ctx.save();
      chamfer(ctx, -84, -66, 152, 118, 20);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(-84, -66, 152, 8);
      ctx.restore();
      // Flank armour: an inset panel, vents and a stripe along the bottom.
      armour(ctx, -70, -40, 92, 58, shade(O, -0.14), 10, 3);
      slots(ctx, -60, -30, 40, 30, 4, O);
      rivets(ctx, -64, -34, 14, -34, 5, 2.6, STEEL);
      rivets(ctx, -64, 12, 14, 12, 5, 2.6, STEEL);
      seam(ctx, 32, -60, 32, 44);
      hazard(ctx, -78, 28, 140, 16);
      // The ram plate jutting out in front, the visor slit on its face.
      armour(ctx, 56, -50, 48, 86, shade(STEEL, -0.15), 10, LW);
      rr(ctx, 90, -22, 14, 18, 4);
      fillLine(ctx, SCREEN, INK, 2.5);
      glow(ctx, 98, -13, 18, [255, 220, 60], 0.6);
      rr(ctx, 93, -17, 9, 8, 3);
      ctx.fillStyle = '#fff3a0';
      ctx.fill();
      rivets(ctx, 66, -40, 66, 26, 4, 2.8, STEEL);
      slots(ctx, 72, 6, 22, 22, 3, STEEL);
      // The near horn sweeping forward from the brow.
      horn(ctx, 16, -58, 106, -76, 1, false);
      collar(ctx, -40, -64, 14, O);
      return;
    }
    const back = f === 'back';
    horn(ctx, -50, -56, -96, -94, -1, back);
    horn(ctx, 50, -56, 96, -94, 1, back);
    chamfer(ctx, -78, -64, 156, 118, 22);
    fillLine(ctx, metal(ctx, O, -78, -64, 0, 54), INK, LW);
    ctx.save();
    chamfer(ctx, -78, -64, 156, 118, 22);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-78, -64, 156, 8);
    // Cheek plates.
    ctx.fillStyle = rgba(shade(O, -0.28));
    ctx.fillRect(-78, -30, 20, 64);
    ctx.fillRect(58, -30, 20, 64);
    ctx.restore();
    for (const s of [-1, 1]) seam(ctx, s * 58, -30, s * 58, 34);
    if (back) {
      // Twin exhaust stacks, a vented hatch, the cable's collar.
      for (const s of [-1, 1]) {
        rr(ctx, s * 40 - 11, -60, 22, 46, 5);
        fillLine(ctx, metal(ctx, STEEL, s * 40 - 11, -60, s * 40 + 11, -14), INK, 3);
        ctx.beginPath();
        ellipse(ctx, s * 40, -60, 11, 4);
        fillLine(ctx, '#07080f', INK, 2);
      }
      armour(ctx, -40, -8, 80, 44, shade(O, -0.22), 10, 3);
      slots(ctx, -30, -2, 60, 32, 4, O);
      collar(ctx, 0, -36, 15, O);
      rivets(ctx, -66, -50, -66, 40, 4, 2.6, STEEL);
      rivets(ctx, 66, -50, 66, 40, 4, 2.6, STEEL);
      hazard(ctx, -70, 40, 140, 12);
      return;
    }
    // Brow plate.
    armour(ctx, -62, -60, 124, 26, shade(O, -0.1), 9, 3);
    rivets(ctx, -50, -47, 50, -47, 6, 2.6, STEEL);
    // The ram plate and its visor slit.
    armour(ctx, -58, -30, 116, 40, hex('#3a4058'), 8, LW);
    rr(ctx, -46, -20, 92, 14, 6);
    fillLine(ctx, SCREEN, INK, 2.5);
    glow(ctx, 0, -13, 58, [255, 220, 60], 0.5);
    rr(ctx, -40, -17, 80, 8, 4);
    ctx.fillStyle = '#fff3a0';
    ctx.fill();
    // Snout grille, bumper with stripes.
    slots(ctx, -40, 14, 80, 20, 3, O);
    rr(ctx, -70, 36, 140, 16, 6);
    fillLine(ctx, metal(ctx, STEEL, -70, 36, 70, 52), INK, 3);
    hazard(ctx, -56, 39, 112, 10);
    rivets(ctx, -66, -26, -66, 30, 4, 2.6, STEEL);
    rivets(ctx, 66, -26, 66, 30, 4, 2.6, STEEL);
  });
}

// ---- The laser bot's turret (its lens head) -----------------------------------------------------------------------

function fin(ctx: C2D, x: number, y: number, s: number, c: RGB): void {
  ctx.beginPath();
  ctx.moveTo(x, y + 8);
  ctx.lineTo(x + s * 26, y - 46);
  ctx.lineTo(x + s * 34, y - 40);
  ctx.lineTo(x + s * 22, y + 26);
  ctx.closePath();
  fillLine(ctx, metal(ctx, shade(c, -0.15), x, y - 46, x + s * 34, y + 26), INK, 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + s * 6, y + 4);
  ctx.lineTo(x + s * 27, y - 38);
  ctx.stroke();
}

function laser(add: Add, f: 'front' | 'back' | 'side'): void {
  round(add, `lz_${f}`, 220, 156, 0.5, 0.6, (ctx) => {
    const R = HY_RED;
    const domeFill = (cx: number, rx: number) => radial(ctx, cx - rx * 0.3, -40, 6, rx * 1.3, [[0, shade(R, 0.5)], [0.5, R], [1, shade(R, -0.5)]]);
    if (f === 'side') {
      fin(ctx, -54, -36, -1, R);
      ctx.beginPath();
      ellipse(ctx, -6, -4, 80, 56);
      fillLine(ctx, domeFill(-6, 80), INK, LW);
      // Collar band, a seam over the dome.
      rr(ctx, -80, 22, 148, 24, 10);
      fillLine(ctx, metal(ctx, shade(R, -0.35), -80, 22, 68, 46), INK, 3);
      rivets(ctx, -66, 34, 54, 34, 6, 2.6, STEEL);
      ctx.strokeStyle = rgba(shade(R, -0.55), 0.7);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(-6, -4, 44, 54, 0, -Math.PI * 0.5, Math.PI * 0.38);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ellipse(ctx, -34, -38, 24, 9, -0.4);
      ctx.fill();
      slots(ctx, -66, -14, 26, 30, 3, R);
      // The barrel out of the lens, cooling rings, the muzzle.
      rr(ctx, 50, -20, 50, 24, 6);
      fillLine(ctx, metal(ctx, STEEL, 50, -20, 100, 4), INK, 3);
      for (const x of [66, 78]) {
        rr(ctx, x, -23, 6, 30, 2);
        fillLine(ctx, rgba(shade(STEEL, -0.3)), INK, 2);
      }
      ctx.beginPath();
      ctx.arc(46, -8, 26, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, STEEL, 20, -34, 72, 18), INK, LW);
      lens(ctx, 46, -8, 17, [255, 90, 110], 0.22, 3);
      rr(ctx, 92, -22, 12, 28, 3);
      fillLine(ctx, rgba(shade(STEEL, -0.25)), INK, 2.5);
      return;
    }
    fin(ctx, -66, -30, -1, R);
    fin(ctx, 66, -30, 1, R);
    ctx.beginPath();
    ellipse(ctx, 0, -4, 82, 58);
    fillLine(ctx, domeFill(0, 82), INK, LW);
    rr(ctx, -76, 22, 152, 24, 10);
    fillLine(ctx, metal(ctx, shade(R, -0.35), -76, 22, 76, 46), INK, 3);
    rivets(ctx, -62, 34, 62, 34, 7, 2.6, STEEL);
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ellipse(ctx, -34, -40, 26, 9, -0.35);
    ctx.fill();
    if (f === 'back') {
      // Heat sinks down its back, a power socket glowing faintly.
      for (let k = -3; k <= 3; k++) {
        rr(ctx, k * 15 - 5, -44, 10, 56, 4);
        fillLine(ctx, metal(ctx, shade(R, -0.25), k * 15 - 5, -44, k * 15 + 5, 12), INK, 2);
      }
      ctx.beginPath();
      ctx.arc(0, 22, 9, 0, Math.PI * 2);
      fillLine(ctx, '#200810', INK, 2.5);
      glow(ctx, 0, 22, 14, [255, 80, 90], 0.7);
      return;
    }
    // Seams round the lens housing, the steel rim, bolts, the lens itself.
    ctx.strokeStyle = rgba(shade(R, -0.55), 0.7);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -8, 50, Math.PI * 0.95, Math.PI * 2.05);
    ctx.stroke();
    slots(ctx, -70, -12, 16, 24, 3, R);
    slots(ctx, 54, -12, 16, 24, 3, R);
    ctx.beginPath();
    ctx.arc(0, -8, 36, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, -36, -44, 36, 28), INK, LW);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      rivet(ctx, Math.cos(a) * 30, -8 + Math.sin(a) * 30, 2.6, STEEL);
    }
    lens(ctx, 0, -8, 24, [255, 90, 110], 0.22, 3.5);
  });
}

// ---- The walker's body (its claw head) ----------------------------------------------------------------------------

function walker(add: Add, f: 'front' | 'back' | 'side'): void {
  round(add, `wk_${f}`, 180, 190, 0.5, 0.55, (ctx) => {
    const Y = HY_YELLOW;
    if (f === 'side') {
      plate(ctx, -56, -94, 112, 160, Y, 20);
      // The screen round its front corner, a side hatch, vents.
      rr(ctx, 14, -76, 44, 70, 12);
      fillLine(ctx, SCREEN, INK, 3);
      ctx.fillStyle = 'rgba(120,220,255,0.12)';
      rr(ctx, 18, -72, 36, 20, 8);
      ctx.fill();
      armour(ctx, -46, -66, 52, 50, shade(Y, -0.12), 8, 3);
      slots(ctx, -40, -58, 40, 24, 3, Y);
      seam(ctx, -50, 14, 50, 14);
      rivets(ctx, -44, 24, 40, 24, 5, 2.4, STEEL);
      hazard(ctx, -52, 40, 104, 14, Y);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      rr(ctx, -50, -88, 40, 6, 3);
      ctx.fill();
      return;
    }
    plate(ctx, -72, -94, 144, 160, Y, 22);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    rr(ctx, -64, -88, 52, 7, 3);
    ctx.fill();
    rivets(ctx, -62, -76, -62, 30, 5, 2.6, STEEL);
    rivets(ctx, 62, -76, 62, 30, 5, 2.6, STEEL);
    hazard(ctx, -64, 40, 128, 14, Y);
    if (f === 'back') {
      armour(ctx, -40, -70, 80, 62, shade(Y, -0.16), 10, 3);
      slots(ctx, -30, -62, 60, 34, 4, Y);
      ctx.beginPath();
      ctx.arc(0, -18, 7, 0, Math.PI * 2);
      fillLine(ctx, '#ff5a3c', INK, 2.5);
      glow(ctx, 0, -18, 14, [255, 90, 60], 0.6);
      slots(ctx, -36, 6, 72, 26, 3, Y);
      return;
    }
    // The face screen (the eye is its own part, looking about), the vents under it.
    rr(ctx, -54, -80, 108, 78, 16);
    fillLine(ctx, metal(ctx, STEEL, -54, -80, 54, -2), INK, 3);
    rr(ctx, -46, -72, 92, 62, 12);
    fillLine(ctx, SCREEN, INK, 2.5);
    ctx.fillStyle = 'rgba(120,220,255,0.12)';
    rr(ctx, -42, -68, 84, 16, 8);
    ctx.fill();
    slots(ctx, -36, 6, 72, 28, 3, Y);
  });
}

/** The walker's eye: its iris painted pale, tinted in the rig (cyan, red when enraged). */
function wkEye(add: Add): void {
  round(add, 'wk_eye', 76, 76, 0.5, 0.5, (ctx) => {
    ctx.beginPath();
    ctx.arc(0, 0, 25, 0, Math.PI * 2);
    fillLine(ctx, '#090b18', INK, 3);
    glow(ctx, 0, 0, 36, [255, 255, 255], 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, -4, -4, 0, 18, [[0, [255, 255, 255]], [0.6, [215, 235, 245]], [1, [150, 170, 190]]]);
    ctx.fill();
    ctx.fillStyle = '#05060e';
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(-7, -7, 4, 0, Math.PI * 2);
    ctx.fill();
  });
}

// ---- Legs (the walker's) ------------------------------------------------------------------------------------------

function legs(add: Add): void {
  // The hip casing: a hip ball, a yellow guard plate, the piston's sleeve under it.
  round(add, 'legUp', 64, 74, 0.5, 0.16, (ctx) => {
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, -18, -18, 18, 18), INK, 3);
    rr(ctx, -17, 4, 34, 52, 8);
    fillLine(ctx, metal(ctx, GUN, -17, 4, 17, 56), INK, 3);
    armour(ctx, -26, -6, 52, 40, HY_YELLOW, 9, 3);
    hazard(ctx, -18, 20, 36, 8);
    rivet(ctx, 0, 4, 4, STEEL);
    ctx.fillStyle = rgba(shade(GUN, -0.5));
    ctx.fillRect(-12, 48, 24, 4);
  });
  round(add, 'rod', 24, 90, 0.5, 0, (ctx) => {
    rr(ctx, -8, 0, 16, 90, 4);
    fillLine(ctx, lgrad(ctx, -8, 0, 8, 0, [[0, hex('#f4f7ff')], [0.4, hex('#c9d1e6')], [1, hex('#6c7590')]]), INK, 3);
  });
  const boot = (f: 'front' | 'side') => (ctx: C2D) => {
    const Y = HY_YELLOW;
    if (f === 'side') {
      // Toe forward, heel behind, the ankle ball on top.
      ctx.beginPath();
      ctx.moveTo(-44, 38);
      ctx.lineTo(-48, 18);
      ctx.quadraticCurveTo(-40, -2, -10, -4);
      ctx.lineTo(30, 2);
      ctx.quadraticCurveTo(66, 10, 70, 38);
      ctx.closePath();
      fillLine(ctx, metal(ctx, Y, -48, -4, 30, 40), INK, LW);
      rr(ctx, -50, 30, 124, 12, 5);
      fillLine(ctx, metal(ctx, DARK, -50, 30, 74, 42), INK, 3);
      for (let k = 0; k < 6; k++) {
        ctx.fillStyle = rgba(shade(DARK, 0.35));
        ctx.fillRect(-42 + k * 20, 36, 10, 3);
      }
      seam(ctx, 18, 4, 30, 30);
      rivets(ctx, -30, 16, 4, 16, 3, 2.4, STEEL);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ellipse(ctx, -16, 4, 18, 4, -0.1);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(-50, 38);
      ctx.lineTo(-48, 14);
      ctx.quadraticCurveTo(-40, -4, 0, -4);
      ctx.quadraticCurveTo(40, -4, 48, 14);
      ctx.lineTo(50, 38);
      ctx.closePath();
      fillLine(ctx, metal(ctx, Y, -50, -4, 30, 40), INK, LW);
      rr(ctx, -54, 30, 108, 12, 5);
      fillLine(ctx, metal(ctx, DARK, -54, 30, 54, 42), INK, 3);
      // Toe cap and a stripe.
      rr(ctx, -26, 8, 52, 20, 7);
      fillLine(ctx, metal(ctx, STEEL, -26, 8, 26, 28), INK, 2.5);
      hazard(ctx, -18, 13, 36, 9);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ellipse(ctx, -26, 3, 14, 4, -0.1);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, -2, 13, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, -13, -15, 13, 11), INK, 3);
    rivet(ctx, 0, -2, 4, STEEL);
  };
  round(add, 'boot_front', 114, 62, 0.5, 0.28, boot('front'));
  round(add, 'boot_side', 130, 62, 0.4, 0.28, boot('side'));
}

// ---- The hull: the three bodies welded together -------------------------------------------------------------------

function hullFront(ctx: C2D, back: boolean): void {
  // Front: charger on the left (the boss's right), laser in the middle, walker on the right; from behind mirrored.
  const L = back ? HY_YELLOW : HY_ORANGE;
  const Rt = back ? HY_ORANGE : HY_YELLOW;
  // The chassis frame and belly under the three.
  chamfer(ctx, -150, -212, 300, 124, 26);
  fillLine(ctx, metal(ctx, GUN, -150, -212, 0, -88), INK, LW);
  rr(ctx, -128, -112, 256, 30, 12);
  fillLine(ctx, metal(ctx, shade(GUN, -0.3), -128, -112, 128, -82), INK, 3);
  slots(ctx, -110, -104, 220, 14, 11, GUN, true);
  // Left and right sections.
  armour(ctx, -142, -206, 96, 98, L, 16, LW);
  armour(ctx, 46, -206, 96, 98, Rt, 16, LW);
  // The middle (laser) section, raised.
  armour(ctx, -50, -226, 100, 122, HY_RED, 16, LW);
  weld(ctx, -48, -200, -48, -108);
  weld(ctx, 48, -200, 48, -108);
  for (const s of [-1, 1]) {
    clamp(ctx, s * 48 - 14, -188, 28, 12);
    clamp(ctx, s * 48 - 14, -132, 28, 12);
  }
  if (!back) {
    // Charger section: a grille and a stripe; walker section: vents, a screen; the reactor in the middle.
    slots(ctx, -128, -184, 64, 40, 4, HY_ORANGE);
    hazard(ctx, -132, -134, 80, 14, HY_ORANGE);
    slots(ctx, 62, -188, 66, 20, 3, HY_YELLOW);
    rr(ctx, 72, -162, 44, 24, 8);
    fillLine(ctx, SCREEN, INK, 3);
    ctx.fillStyle = 'rgba(127,246,255,0.8)';
    for (let k = 0; k < 3; k++) ctx.fillRect(78 + k * 12, -152, 8, 4);
    hazard(ctx, 52, -134, 80, 14, HY_YELLOW);
    ctx.beginPath();
    ctx.arc(0, -160, 32, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, -32, -192, 32, -128), INK, LW);
    ctx.beginPath();
    ctx.arc(0, -160, 22, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, -4, -164, 0, 24, [[0, [255, 240, 240]], [0.45, [255, 90, 110]], [1, [120, 10, 30]]]), INK, 3);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 12, -160 + Math.sin(a) * 12);
      ctx.lineTo(Math.cos(a) * 24, -160 + Math.sin(a) * 24);
      ctx.stroke();
    }
    slots(ctx, -34, -124, 68, 16, 2, HY_RED);
    // Headlamps low on the belly.
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * 112, -97, 7, 0, Math.PI * 2);
      fillLine(ctx, '#fff6c8', INK, 3);
      glow(ctx, s * 112, -97, 15, [255, 240, 180], 0.6);
    }
  } else {
    // The back: exhaust stacks on each section, a spine of heat sinks up the middle, a hose between them.
    for (const s of [-1, 1]) {
      const x = s * 94;
      for (const dx of [-18, 18]) {
        rr(ctx, x + dx - 9, -200, 18, 44, 4);
        fillLine(ctx, metal(ctx, STEEL, x + dx - 9, -200, x + dx + 9, -156), INK, 3);
        ctx.beginPath();
        ellipse(ctx, x + dx, -200, 9, 3.5);
        fillLine(ctx, '#07080f', INK, 2);
      }
      slots(ctx, x - 34, -148, 68, 30, 3, s < 0 ? HY_YELLOW : HY_ORANGE);
    }
    for (let k = 0; k < 5; k++) {
      rr(ctx, -34, -210 + k * 17, 68, 10, 4);
      fillLine(ctx, metal(ctx, shade(HY_RED, -0.3), -34, -210 + k * 17, 34, -200 + k * 17), INK, 2.5);
    }
    ctx.beginPath();
    ctx.arc(0, -114, 12, 0, Math.PI * 2);
    fillLine(ctx, '#200810', INK, 3);
    hose(ctx, -64, -124, 64, -124, 0, 18, 9);
  }
  // Hoses looping over the welds.
  hose(ctx, -64, -214, -26, -224, -4, -16, 9);
  hose(ctx, 64, -214, 26, -224, 4, -16, 9);
  // The sockets the necks come out of.
  const sock = back ? HY.sockB : HY.sockF;
  collar(ctx, sock[0]!.x, sock[0]!.y, 20, HY_ORANGE);
  collar(ctx, sock[1]!.x, sock[1]!.y, 20, HY_RED);
  collar(ctx, sock[2]!.x, sock[2]!.y, 20, HY_YELLOW);
}

function hullSide(ctx: C2D): void {
  // The profile, facing +x: the charger's flank nearest, the laser section riding high, the walker's beyond.
  armour(ctx, -150, -244, 140, 44, shade(HY_YELLOW, -0.3), 12, 3);
  chamfer(ctx, -164, -212, 328, 124, 26);
  fillLine(ctx, metal(ctx, GUN, -164, -212, 0, -88), INK, LW);
  // The laser section, its ridge along the top.
  armour(ctx, -96, -234, 150, 46, HY_RED, 14, LW);
  slots(ctx, -80, -224, 110, 18, 2, HY_RED);
  rr(ctx, -140, -112, 280, 30, 12);
  fillLine(ctx, metal(ctx, shade(GUN, -0.3), -140, -112, 140, -82), INK, 3);
  slots(ctx, -120, -104, 240, 14, 12, GUN, true);
  // The charger's flank: a big orange armour panel, exhausts at the stern.
  armour(ctx, -150, -198, 300, 94, HY_ORANGE, 18, LW);
  hazard(ctx, -130, -126, 260, 14, HY_ORANGE);
  armour(ctx, -112, -186, 96, 50, shade(HY_ORANGE, -0.12), 10, 3);
  slots(ctx, -102, -178, 76, 34, 4, HY_ORANGE);
  armour(ctx, 12, -186, 110, 50, shade(HY_ORANGE, -0.12), 10, 3);
  weld(ctx, 0, -194, 0, -108);
  clamp(ctx, -14, -172, 28, 12);
  rivets(ctx, -138, -192, 138, -192, 11, 2.6, STEEL);
  // A porthole lamp on the flank, the front plate with a headlamp, the exhausts at the stern.
  ctx.beginPath();
  ctx.arc(66, -160, 17, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, STEEL, 49, -177, 83, -143), INK, 3);
  ctx.beginPath();
  ctx.arc(66, -160, 11, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, 63, -163, 0, 12, [[0, [255, 240, 240]], [0.5, [255, 90, 110]], [1, [120, 10, 30]]]), INK, 2);
  armour(ctx, 142, -202, 30, 108, shade(STEEL, -0.2), 10, 3);
  ctx.beginPath();
  ctx.arc(158, -102, 7, 0, Math.PI * 2);
  fillLine(ctx, '#fff6c8', INK, 3);
  glow(ctx, 158, -102, 15, [255, 240, 180], 0.6);
  for (const y of [-190, -168]) {
    rr(ctx, -180, y, 32, 14, 4);
    fillLine(ctx, metal(ctx, STEEL, -180, y, -148, y + 14), INK, 3);
    ctx.beginPath();
    ellipse(ctx, -180, y + 7, 3.5, 7);
    fillLine(ctx, '#07080f', INK, 2);
  }
  hose(ctx, -124, -204, -40, -206, 0, -14, 9);
  hose(ctx, 60, -204, 120, -200, 0, -12, 9);
  collar(ctx, HY.sockS[2]!.x, HY.sockS[2]!.y, 16, HY_YELLOW);
  collar(ctx, HY.sockS[1]!.x, HY.sockS[1]!.y, 20, HY_RED);
  collar(ctx, HY.sockS[0]!.x, HY.sockS[0]!.y, 20, HY_ORANGE);
}

/** White-hot cracks along its welds as it tears apart (additive, tinted in the rig). */
function cracks(ctx: C2D, xs: number[], y0: number, y1: number): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const x of xs) {
    for (const [lw, a] of [[14, 0.25], [7, 0.6], [3, 1]] as const) {
      ctx.strokeStyle = `rgba(255,255,255,${a})`;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x, y0);
      for (let y = y0 + 12; y <= y1; y += 12) ctx.lineTo(x + ((y * 7) % 13) - 6, y);
      ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const y = y0 + (y1 - y0) * (0.25 + k * 0.25);
        const s = k % 2 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + s * 16, y + 8);
        ctx.lineTo(x + s * 26, y + 4);
        ctx.stroke();
      }
    }
  }
}

// ---- The giant bots' own lower halves -----------------------------------------------------------------------------

function botParts(add: Add): void {
  // The laser bot's tracked base: head-on two tread pods and the hull between; in profile one long tread.
  round(add, 'lzBase_front', 210, 84, 0.5, 1, (ctx) => {
    for (const s of [-1, 1]) {
      rr(ctx, s * 76 - 26, -80, 52, 78, 12);
      fillLine(ctx, metal(ctx, DARK, s * 76 - 26, -80, s * 76 + 26, -2), INK, LW);
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = rgba(shade(DARK, 0.4));
        ctx.fillRect(s * 76 - 18, -72 + k * 14, 36, 5);
      }
    }
    armour(ctx, -54, -76, 108, 60, shade(HY_RED, -0.3), 12, LW);
    hazard(ctx, -44, -36, 88, 12, HY_RED);
    rivets(ctx, -42, -64, 42, -64, 5, 2.6, STEEL);
  });
  round(add, 'lzBase_side', 230, 92, 0.5, 1, (ctx) => {
    rr(ctx, -112, -70, 224, 66, 32);
    fillLine(ctx, metal(ctx, DARK, -112, -70, 112, -4), INK, LW);
    ctx.fillStyle = rgba(shade(DARK, 0.4));
    for (let k = 0; k < 13; k++) {
      ctx.fillRect(-96 + k * 15.5, -70, 7, 5);
      ctx.fillRect(-96 + k * 15.5, -9, 7, 5);
    }
    armour(ctx, -96, -88, 192, 26, shade(HY_RED, -0.3), 10, 3);
    rivets(ctx, -84, -75, 84, -75, 8, 2.4, STEEL);
  });
  round(add, 'wheel', 46, 46, 0.5, 0.5, (ctx) => {
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, -19, -19, 19, 19), INK, 3);
    ctx.strokeStyle = rgba(shade(STEEL, -0.5));
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI;
      ctx.moveTo(-Math.cos(a) * 14, -Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14);
    }
    ctx.stroke();
    rivet(ctx, 0, 0, 5, STEEL);
  });
  // The charger's treads.
  round(add, 'chTread_front', 220, 70, 0.5, 1, (ctx) => {
    rr(ctx, -56, -58, 112, 40, 8);
    fillLine(ctx, metal(ctx, shade(GUN, -0.2), -56, -58, 56, -18), INK, 3);
    slots(ctx, -44, -52, 88, 26, 3, GUN);
    for (const s of [-1, 1]) {
      rr(ctx, s * 80 - 26, -68, 52, 66, 12);
      fillLine(ctx, metal(ctx, DARK, s * 80 - 26, -68, s * 80 + 26, -2), INK, LW);
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = rgba(shade(DARK, 0.4));
        ctx.fillRect(s * 80 - 18, -60 + k * 14, 36, 5);
      }
    }
  });
  round(add, 'chTread_side', 230, 70, 0.5, 1, (ctx) => {
    rr(ctx, -110, -62, 220, 58, 28);
    fillLine(ctx, metal(ctx, DARK, -110, -62, 110, -4), INK, LW);
    ctx.fillStyle = rgba(shade(DARK, 0.4));
    for (let k = 0; k < 13; k++) {
      ctx.fillRect(-94 + k * 15, -62, 7, 5);
      ctx.fillRect(-94 + k * 15, -9, 7, 5);
    }
  });
  // The walker's pincer arm and one jaw (two per claw, mirrored).
  round(add, 'arm', 44, 92, 0.5, 0.1, (ctx) => {
    rr(ctx, -9, 0, 18, 80, 6);
    fillLine(ctx, lgrad(ctx, -9, 0, 9, 0, [[0, shade(STEEL, 0.4)], [0.5, STEEL], [1, shade(STEEL, -0.45)]]), INK, 3);
    rr(ctx, -12, 34, 24, 14, 4);
    fillLine(ctx, metal(ctx, HY_YELLOW, -12, 34, 12, 48), INK, 2.5);
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, -15, -15, 15, 15), INK, 3);
    rivet(ctx, 0, 0, 4, STEEL);
  });
  round(add, 'jaw', 44, 64, 0.2, 0.08, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.quadraticCurveTo(34, 14, 22, 56);
    ctx.lineTo(12, 52);
    ctx.lineTo(14, 44);
    ctx.quadraticCurveTo(14, 20, -6, 14);
    ctx.closePath();
    fillLine(ctx, metal(ctx, HY_YELLOW, -6, 0, 30, 56), INK, 3);
    ctx.beginPath();
    ctx.moveTo(22, 56);
    ctx.lineTo(10, 50);
    ctx.lineTo(16, 40);
    ctx.closePath();
    fillLine(ctx, rgba(shade(STEEL, 0.2)), INK, 2);
    rivet(ctx, 0, 6, 3.5, STEEL);
  });
  round(add, 'hub', 50, 40, 0.5, 0.5, (ctx) => {
    rr(ctx, -22, -16, 44, 32, 10);
    fillLine(ctx, metal(ctx, STEEL, -22, -16, 22, 16), INK, 3);
    rr(ctx, -22, -5, 44, 10, 3);
    fillLine(ctx, metal(ctx, HY_YELLOW, -22, -5, 22, 5), INK, 2);
    rivet(ctx, 0, 0, 4, STEEL);
  });
  // The walker's antenna, its bulb red.
  round(add, 'ant', 40, 100, 0.5, 0.97, (ctx) => {
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(4, -40, 0, -78);
    ctx.stroke();
    ctx.strokeStyle = rgba(STEEL);
    ctx.lineWidth = 4;
    ctx.stroke();
    rr(ctx, -9, -12, 18, 12, 4);
    fillLine(ctx, metal(ctx, GUN, -9, -12, 9, 0), INK, 2.5);
    glow(ctx, 0, -84, 18, [255, 80, 60], 0.8);
    ctx.beginPath();
    ctx.arc(0, -84, 9, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, -3, -87, 0, 10, [[0, [255, 220, 200]], [0.5, [255, 90, 60]], [1, [170, 30, 20]]]), INK, 2.5);
  });
}

export function hydraParts(): PartSpec[] {
  const { out, add } = partList('bhy');
  for (const f of ['front', 'back', 'side'] as const) {
    charger(add, f);
    laser(add, f);
    walker(add, f);
  }
  wkEye(add);
  legs(add);
  botParts(add);
  at(add, 'hull_front', -160, -252, 160, -78, (ctx) => hullFront(ctx, false));
  at(add, 'hull_back', -160, -252, 160, -78, (ctx) => hullFront(ctx, true));
  at(add, 'hull_side', -186, -256, 186, -78, (ctx) => hullSide(ctx));
  at(add, 'cracks_front', -160, -252, 160, -78, (ctx) => cracks(ctx, [-48, 48], -220, -100));
  at(add, 'cracks_side', -186, -256, 186, -78, (ctx) => cracks(ctx, [0, -96, 100], -228, -100));
  // Soft white glow (lenses, visors, the reactor, muzzle flashes), tinted in the rig.
  add('glow', 96, 96, 0.5, 0.5, (ctx, w, h) => softGlow(ctx, w, h));
  // Torn metal shards (the split, the bots' deaths).
  const shard = (c: RGB) => (ctx: C2D) => {
    ctx.beginPath();
    ctx.moveTo(3, 6);
    ctx.lineTo(22, 2);
    ctx.lineTo(27, 14);
    ctx.lineTo(12, 22);
    ctx.closePath();
    fillLine(ctx, metal(ctx, c, 3, 2, 27, 22), INK, 2.5);
  };
  add('shard', 30, 24, 0.5, 0.5, shard(GUN));
  add('shardO', 30, 24, 0.5, 0.5, shard(HY_ORANGE));
  add('shardR', 30, 24, 0.5, 0.5, shard(HY_RED));
  add('shardY', 30, 24, 0.5, 0.5, shard(HY_YELLOW));
  return out;
}
