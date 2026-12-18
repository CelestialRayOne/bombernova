// The Void Reaper (level 140): a hooded void-machine floating over the floor with a great scythe. An armoured cowl
// round a bone-steel skull mask with burning eyes, a robe of dark violet lamellae open down the front onto the void
// (stars in it), a ribcage breastplate round a void core, spiked pauldrons, skeletal steel arms with claws, a tattered
// hem of hanging strips. From behind: the back of the cowl with its crest and a vent, a spine of vertebra plates and a
// reactor ring between the shoulders. Body parts are painted in rig coordinates (the root on the floor under it, the
// front view facing us, the side view facing +x); moving parts round their own pivots.
import {
  type C2D, ellipse, fillLine, glow, hex, INK, lgrad, LW, metal, partList, type PartSpec, radial, type RGB, rgba, rivet,
  rivets, rr, seam, shade, softGlow, STEEL,
} from './kit';
import { rng } from '../paint';

const PLATE: RGB = hex('#3d2f66');
const PLATE_D: RGB = hex('#241a42');
const TRIM: RGB = hex('#a98bff');
const VIOLET: RGB = hex('#b56bff');
const BONE: RGB = hex('#ddd6f2');
const VOID: RGB = hex('#07040f');
const SILVER: RGB = hex('#b9bfd8');

/** Geometry shared with the rig (view space: the root on the floor, +y down; side view facing +x). */
export const RP = {
  /** Shoulders: front view (its left, the scythe hand, at +x; the back view mirrors it), side view (near, far). */
  shF: [{ x: 74, y: -212 }, { x: -74, y: -212 }] as readonly { x: number; y: number }[],
  shS: [{ x: 6, y: -208 }, { x: -12, y: -214 }] as readonly { x: number; y: number }[],
  upper: 60,
  fore: 64,
  /** The mask's eyes (front) and its eye in profile; the jaw's hinge. */
  eyesF: [{ x: -17, y: -267 }, { x: 17, y: -267 }] as readonly { x: number; y: number }[],
  eyeS: { x: 39, y: -268 },
  jawF: { x: 0, y: -242 },
  jawS: { x: 22, y: -244 },
  /** The void core (front), the reactor (back), the hood's vent (back). */
  core: { x: 0, y: -180 },
  reactor: { x: 0, y: -176 },
  vent: { x: 0, y: -290 },
  /** The hem's strips: where they hang from in each view. */
  hemF: [-82, -44, 0, 44, 82] as readonly number[],
  hemS: [-74, -42, -8, 26] as readonly number[],
  hemY: -58,
  /** The scythe from its grip: the shaft up (to its head) and down (to its spike); the blade's tip. */
  shaftUp: 186,
  shaftDown: 118,
  bladeTip: { x: 186, y: -96 },
  /** Boxes of the body parts (for the teleport's afterimage). */
  robe: { x0: -112, y0: -232, x1: 112, y1: -36 },
  robeS: { x0: -100, y0: -232, x1: 70, y1: -36 },
  hood: { x0: -88, y0: -352, x1: 88, y1: -186 },
  hoodS: { x0: -76, y0: -352, x1: 62, y1: -186 },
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

/** A path from points. */
function poly(ctx: C2D, pts: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** A ragged hem from (x1, y) back to (x0, y): points dipping between y and y + d. */
function hem(x0: number, x1: number, y: number, d: number, n: number, seed: number): [number, number][] {
  const r = rng(seed);
  const out: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n;
    out.push([x, y + (k % 2 ? d * (0.7 + r() * 0.3) : r() * d * 0.25)]);
  }
  return out;
}

/** Lamellae: rows of overlapping plates (seams, lit lips and rivets), clipped to the current path by the caller. */
function lamellae(ctx: C2D, x0: number, y0: number, x1: number, y1: number, row: number, col: number): void {
  for (let y = y0, k = 0; y < y1; y += row, k++) {
    ctx.strokeStyle = 'rgba(4,2,12,0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.strokeStyle = rgba(TRIM, 0.22);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x0, y + 3);
    ctx.lineTo(x1, y + 3);
    ctx.stroke();
    for (let x = x0 + (k % 2) * (col / 2); x < x1; x += col) {
      ctx.strokeStyle = 'rgba(4,2,12,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + 2);
      ctx.lineTo(x, y + row);
      ctx.stroke();
      rivet(ctx, x + col / 2, y + 7, 1.8, SILVER);
    }
  }
}

/** Stars in the void. */
function voidStars(ctx: C2D, x0: number, y0: number, x1: number, y1: number, n: number, seed: number): void {
  const r = rng(seed);
  for (let k = 0; k < n; k++) {
    const x = x0 + r() * (x1 - x0);
    const y = y0 + r() * (y1 - y0);
    const s = 0.6 + r() * 1.6;
    ctx.fillStyle = r() < 0.3 ? rgba(VIOLET, 0.9) : 'rgba(235,225,255,0.85)';
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A bright lilac trim stroked along the current path, so the silhouette reads on dark floors. */
function rim(ctx: C2D, w = 3, a = 0.7): void {
  ctx.strokeStyle = rgba(TRIM, a);
  ctx.lineWidth = w;
  ctx.stroke();
}

/** Rim-lit inside edge of a path (clipped to it). */
function rimIn(ctx: C2D, path: (c: C2D) => void, w: number, a: number): void {
  ctx.save();
  path(ctx);
  ctx.clip();
  path(ctx);
  rim(ctx, w, a);
  ctx.restore();
}

/** A violet gem. */
function gem(ctx: C2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.3, y - r * 0.3, 0, r, [[0, hex('#ffffff')], [0.5, VIOLET], [1, shade(VIOLET, -0.5)]]), INK, 1.5);
}

/** Rib plates curving out from a sternum at x = 0, `s` the side. */
function ribs(ctx: C2D, s: number): void {
  for (let k = 0; k < 3; k++) {
    const y = -202 + k * 20;
    ctx.beginPath();
    ctx.moveTo(s * 10, y);
    ctx.bezierCurveTo(s * 40, y - 8, s * (62 - k * 3), y + 2, s * (64 - k * 6), y + 16);
    ctx.lineTo(s * (56 - k * 6), y + 19);
    ctx.bezierCurveTo(s * (52 - k * 3), y + 8, s * 34, y + 4, s * 10, y + 10);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, y - 8, 0, y + 20, [[0, shade(BONE, 0.3)], [0.5, BONE], [1, shade(BONE, -0.45)]]), INK, 3);
  }
}

// ---- The robe -----------------------------------------------------------------------------------------------------

function robeFrontPath(ctx: C2D): void {
  const h = hem(102, -102, -58, 18, 12, 7);
  poly(ctx, [[-56, -226], [-86, -196], [-92, -150], [-102, -60], ...h.reverse(), [102, -60], [92, -150], [86, -196], [56, -226], [0, -216]]);
}

function belt(ctx: C2D, buckle: boolean): void {
  ctx.beginPath();
  ctx.moveTo(-90, -142);
  ctx.quadraticCurveTo(0, -126, 90, -142);
  ctx.lineTo(91, -126);
  ctx.quadraticCurveTo(0, -110, -91, -126);
  ctx.closePath();
  fillLine(ctx, metal(ctx, PLATE_D, -90, -142, 0, -110), INK, 3);
  for (let x = -72; x <= 72; x += 24) if (!buckle || Math.abs(x) > 20) seam(ctx, x, -138 + Math.abs(x) * 0.03, x, -124 + Math.abs(x) * 0.03);
  if (!buckle) return;
  poly(ctx, [[0, -146], [17, -128], [0, -108], [-17, -128]]);
  fillLine(ctx, metal(ctx, SILVER, -17, -146, 17, -108), INK, 3);
  gem(ctx, 0, -128, 6);
}

function robeFront(ctx: C2D): void {
  robeFrontPath(ctx);
  fillLine(ctx, metal(ctx, PLATE, -100, -226, 40, -40, 0.8), INK, LW);
  ctx.save();
  robeFrontPath(ctx);
  ctx.clip();
  lamellae(ctx, -110, -196, 110, -40, 26, 30);
  // Round: shaded at both sides, a sheen down the lit one.
  ctx.fillStyle = lgrad(ctx, -104, 0, 104, 0, [[0, VOID, 0.55], [0.2, VOID, 0], [0.72, VOID, 0], [1, VOID, 0.6]]);
  ctx.fillRect(-110, -230, 220, 200);
  ctx.fillStyle = 'rgba(210,190,255,0.12)';
  ellipse(ctx, -56, -130, 12, 70, 0.08);
  ctx.fill();
  // The front open onto the void, widening to the hem.
  poly(ctx, [[-8, -128], [8, -128], [40, -36], [-40, -36]]);
  ctx.fillStyle = radial(ctx, 0, -60, 4, 90, [[0, hex('#2a0d55')], [0.6, VOID], [1, VOID]]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  voidStars(ctx, -40, -130, 40, -40, 26, 11);
  ctx.restore();
  ctx.restore();
  for (const s of [-1, 1]) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(s * 8, -128);
    ctx.lineTo(s * 37, -48);
    ctx.stroke();
    ctx.strokeStyle = rgba(SILVER);
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  // Collar: a steel gorget the hood sits on.
  ctx.beginPath();
  ctx.moveTo(-60, -228);
  ctx.quadraticCurveTo(0, -200, 60, -228);
  ctx.lineTo(54, -210);
  ctx.quadraticCurveTo(0, -186, -54, -210);
  ctx.closePath();
  fillLine(ctx, metal(ctx, STEEL, -60, -228, 20, -190), INK, 3);
  rivets(ctx, -40, -210, 40, -210, 5, 2.2, SILVER);
  // The ribcage round the core: a sternum and three ribs a side.
  ribs(ctx, -1);
  ribs(ctx, 1);
  rr(ctx, -10, -208, 20, 70, 6);
  fillLine(ctx, metal(ctx, BONE, -10, -208, 10, -138), INK, 3);
  // The core's socket (the core itself glows in the rig).
  ctx.beginPath();
  ctx.arc(RP.core.x, RP.core.y, 21, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, SILVER, -21, -201, 21, -159), INK, 3);
  ctx.beginPath();
  ctx.arc(RP.core.x, RP.core.y, 15, 0, Math.PI * 2);
  fillLine(ctx, '#0b0618', INK, 3);
  belt(ctx, true);
  rimIn(ctx, robeFrontPath, 5, 0.5);
}

function robeBackPath(ctx: C2D): void {
  const h = hem(102, -102, -58, 18, 12, 9);
  poly(ctx, [[-58, -228], [-86, -196], [-92, -150], [-102, -60], ...h.reverse(), [102, -60], [92, -150], [86, -196], [58, -228], [0, -224]]);
}

function robeBack(ctx: C2D): void {
  robeBackPath(ctx);
  fillLine(ctx, metal(ctx, PLATE, -100, -226, 40, -40, 0.8), INK, LW);
  ctx.save();
  robeBackPath(ctx);
  ctx.clip();
  lamellae(ctx, -110, -200, 110, -40, 26, 30);
  ctx.fillStyle = lgrad(ctx, -104, 0, 104, 0, [[0, VOID, 0.55], [0.2, VOID, 0], [0.72, VOID, 0], [1, VOID, 0.6]]);
  ctx.fillRect(-110, -230, 220, 200);
  // A long dark cape panel down the middle, behind the spine.
  poly(ctx, [[-30, -222], [30, -222], [48, -30], [-48, -30]]);
  fillLine(ctx, lgrad(ctx, 0, -222, 0, -40, [[0, shade(PLATE_D, 0.1)], [1, shade(PLATE_D, -0.5)]]), INK, 3);
  ctx.restore();
  // Cables from the reactor down either side of the spine.
  for (const s of [-1, 1]) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(s * 18, -160);
    ctx.bezierCurveTo(s * 40, -130, s * 20, -100, s * 34, -62);
    ctx.stroke();
    ctx.strokeStyle = rgba(shade(PLATE, 0.2));
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = rgba(VIOLET, 0.7);
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  // The spine: vertebra plates down the back.
  for (let k = 0; k < 7; k++) {
    const y = -150 + k * 15;
    const wv = 20 - k * 1.4;
    poly(ctx, [[-wv, y], [wv, y], [wv * 0.6, y + 11], [0, y + 14], [-wv * 0.6, y + 11]]);
    fillLine(ctx, metal(ctx, BONE, -wv, y, wv, y + 14), INK, 2.5);
  }
  // The yoke the reactor sits in.
  ctx.beginPath();
  ctx.moveTo(-60, -230);
  ctx.quadraticCurveTo(0, -238, 60, -230);
  ctx.lineTo(50, -196);
  ctx.quadraticCurveTo(0, -150, -50, -196);
  ctx.closePath();
  fillLine(ctx, metal(ctx, STEEL, -60, -236, 30, -160), INK, 3.5);
  seam(ctx, -40, -214, 40, -214);
  rivets(ctx, -46, -224, 46, -224, 6, 2.2, SILVER);
  ctx.beginPath();
  ctx.arc(RP.reactor.x, RP.reactor.y, 24, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, SILVER, -24, -200, 24, -152), INK, 3);
  ctx.beginPath();
  ctx.arc(RP.reactor.x, RP.reactor.y, 17, 0, Math.PI * 2);
  fillLine(ctx, '#0b0618', INK, 3);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    rivet(ctx, Math.cos(a) * 21, RP.reactor.y + Math.sin(a) * 21, 1.8, STEEL);
  }
  belt(ctx, false);
  rimIn(ctx, robeBackPath, 5, 0.5);
}

function robeSidePath(ctx: C2D): void {
  const h = hem(54, -94, -58, 18, 9, 13);
  poly(ctx, [[-30, -228], [-54, -196], [-66, -140], [-94, -64], ...h.reverse(), [54, -60], [44, -140], [40, -196], [26, -228]]);
}

function robeSide(ctx: C2D): void {
  robeSidePath(ctx);
  fillLine(ctx, metal(ctx, PLATE, -90, -226, 50, -40, 0.8), INK, LW);
  ctx.save();
  robeSidePath(ctx);
  ctx.clip();
  lamellae(ctx, -100, -198, 60, -40, 26, 28);
  ctx.fillStyle = lgrad(ctx, -94, 0, 56, 0, [[0, VOID, 0.6], [0.35, VOID, 0], [0.8, VOID, 0], [1, VOID, 0.4]]);
  ctx.fillRect(-100, -230, 160, 200);
  // The front opening's edge onto the void.
  poly(ctx, [[36, -128], [46, -128], [62, -36], [28, -36]]);
  ctx.fillStyle = rgba(VOID);
  ctx.fill();
  voidStars(ctx, 30, -126, 60, -42, 8, 17);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(36, -128);
  ctx.lineTo(30, -48);
  ctx.stroke();
  ctx.strokeStyle = rgba(SILVER);
  ctx.lineWidth = 3;
  ctx.stroke();
  // The spine's ridge down its back.
  for (let k = 0; k < 7; k++) {
    const y = -196 + k * 20;
    const x = -52 - k * 4;
    poly(ctx, [[x + 4, y], [x - 10, y + 4], [x - 4, y + 16], [x + 6, y + 14]]);
    fillLine(ctx, metal(ctx, BONE, x - 10, y, x + 6, y + 16), INK, 2.5);
  }
  // Collar.
  ctx.beginPath();
  ctx.moveTo(-34, -230);
  ctx.quadraticCurveTo(0, -238, 32, -228);
  ctx.lineTo(30, -208);
  ctx.quadraticCurveTo(0, -200, -40, -206);
  ctx.closePath();
  fillLine(ctx, metal(ctx, STEEL, -34, -236, 30, -200), INK, 3);
  // Ribs round its front.
  for (let k = 0; k < 3; k++) {
    const y = -200 + k * 20;
    ctx.beginPath();
    ctx.moveTo(44, y + 2);
    ctx.bezierCurveTo(28, y - 4, 4, y, -6 + k * 4, y + 14);
    ctx.lineTo(0 + k * 4, y + 18);
    ctx.bezierCurveTo(10, y + 8, 28, y + 6, 44, y + 12);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, y - 6, 0, y + 18, [[0, shade(BONE, 0.3)], [0.5, BONE], [1, shade(BONE, -0.45)]]), INK, 3);
  }
  rr(ctx, 38, -206, 12, 70, 5);
  fillLine(ctx, metal(ctx, BONE, 38, -206, 50, -136), INK, 3);
  // The belt.
  ctx.beginPath();
  ctx.moveTo(-68, -142);
  ctx.lineTo(46, -138);
  ctx.lineTo(47, -122);
  ctx.lineTo(-70, -126);
  ctx.closePath();
  fillLine(ctx, metal(ctx, PLATE_D, -68, -142, 0, -120), INK, 3);
  for (let x = -50; x <= 30; x += 24) seam(ctx, x, -138, x, -126);
  rimIn(ctx, robeSidePath, 5, 0.5);
}

/** One strip of the hem (pivot at its top): a tapering, torn band of lamellae. */
function tatter(ctx: C2D, w: number, h: number): void {
  const cx = w / 2;
  const path = (c: C2D) => poly(c, [[cx - 14, 3], [cx + 14, 3], [cx + 11, h * 0.55], [cx + 6, h * 0.78], [cx + 8, h - 14], [cx + 1, h - 3], [cx - 3, h - 16], [cx - 8, h - 8], [cx - 9, h * 0.6]]);
  path(ctx);
  fillLine(ctx, metal(ctx, PLATE_D, cx - 14, 0, cx + 14, h, 0.7), INK, 3);
  ctx.save();
  path(ctx);
  ctx.clip();
  for (let y = 14; y < h; y += 16) {
    ctx.strokeStyle = 'rgba(4,2,12,0.6)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + 2);
    ctx.stroke();
    ctx.strokeStyle = rgba(TRIM, 0.25);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, y + 3);
    ctx.lineTo(w, y + 5);
    ctx.stroke();
  }
  path(ctx);
  rim(ctx, 3, 0.45);
  ctx.restore();
}

// ---- The hood and the mask --------------------------------------------------------------------------------------

function hoodFrontPath(ctx: C2D): void {
  ctx.beginPath();
  ctx.moveTo(0, -348);
  ctx.bezierCurveTo(30, -340, 66, -312, 70, -268);
  ctx.bezierCurveTo(72, -238, 66, -216, 78, -200);
  ctx.lineTo(34, -206);
  ctx.quadraticCurveTo(0, -196, -34, -206);
  ctx.lineTo(-78, -200);
  ctx.bezierCurveTo(-66, -216, -72, -238, -70, -268);
  ctx.bezierCurveTo(-66, -312, -30, -340, 0, -348);
  ctx.closePath();
}

function hoodOpening(ctx: C2D): void {
  ctx.beginPath();
  ctx.moveTo(0, -314);
  ctx.bezierCurveTo(30, -312, 46, -286, 44, -256);
  ctx.bezierCurveTo(42, -228, 26, -212, 0, -210);
  ctx.bezierCurveTo(-26, -212, -42, -228, -44, -256);
  ctx.bezierCurveTo(-46, -286, -30, -312, 0, -314);
  ctx.closePath();
}

/** Two swept blades off the cowl's sides (fins of the machine). */
function hoodFins(ctx: C2D): void {
  for (const s of [-1, 1]) {
    poly(ctx, [[s * 56, -304], [s * 88, -346], [s * 80, -300], [s * 70, -266]]);
    fillLine(ctx, metal(ctx, SILVER, s * 56, -346, s * 88, -266), INK, 3);
    ctx.strokeStyle = rgba(VIOLET, 0.8);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s * 66, -298);
    ctx.lineTo(s * 82, -332);
    ctx.stroke();
  }
}

function hoodFront(ctx: C2D): void {
  hoodFins(ctx);
  hoodFrontPath(ctx);
  fillLine(ctx, metal(ctx, PLATE, -70, -348, 50, -200, 0.9), INK, LW);
  ctx.save();
  hoodFrontPath(ctx);
  ctx.clip();
  // Plate bands following the cowl round its opening.
  for (let k = 1; k <= 3; k++) {
    ctx.save();
    ctx.translate(0, -262);
    ctx.scale(1 + k * 0.17, 1 + k * 0.13);
    ctx.translate(0, 262);
    hoodOpening(ctx);
    ctx.restore();
    ctx.strokeStyle = 'rgba(4,2,12,0.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.fillStyle = lgrad(ctx, -70, 0, 70, 0, [[0, VOID, 0.5], [0.25, VOID, 0], [0.75, VOID, 0], [1, VOID, 0.55]]);
  ctx.fillRect(-80, -350, 160, 160);
  hoodFrontPath(ctx);
  rim(ctx, 5, 0.55);
  ctx.restore();
  // A crest down its brow.
  poly(ctx, [[0, -354], [9, -334], [4, -318], [-4, -318], [-9, -334]]);
  fillLine(ctx, metal(ctx, SILVER, -9, -354, 9, -318), INK, 2.5);
  // The opening: deep void with a violet glow far inside.
  hoodOpening(ctx);
  fillLine(ctx, radial(ctx, 0, -258, 4, 52, [[0, hex('#3a1470')], [0.55, hex('#12062a')], [1, VOID]]), INK, 4);
  // A silver band round the opening.
  ctx.save();
  ctx.translate(0, -262);
  ctx.scale(1.1, 1.07);
  ctx.translate(0, 262);
  hoodOpening(ctx);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = rgba(SILVER);
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  rivets(ctx, -38, -300, 38, -300, 2, 2.4, SILVER);
}

/** The skull mask, front: brow, deep sockets (the eyes glow over them in the rig), a nose slit, cheek seams. */
function maskFront(ctx: C2D): void {
  const path = (c: C2D) => poly(c, [[0, -300], [22, -296], [32, -278], [30, -258], [22, -246], [12, -240], [-12, -240], [-22, -246], [-30, -258], [-32, -278], [-22, -296]]);
  path(ctx);
  fillLine(ctx, lgrad(ctx, -20, -300, 20, -238, [[0, shade(BONE, 0.45)], [0.55, BONE], [1, shade(BONE, -0.4)]]), INK, 3.5);
  ctx.save();
  path(ctx);
  ctx.clip();
  ctx.fillStyle = 'rgba(40,20,80,0.35)';
  ctx.fillRect(-34, -302, 10, 70);
  ctx.fillRect(24, -302, 10, 70);
  ctx.restore();
  // Sockets: angled, mean.
  for (const s of [-1, 1]) {
    poly(ctx, [[s * 5, -271], [s * 28, -279], [s * 26, -263], [s * 9, -260]]);
    fillLine(ctx, '#0a0418', INK, 2.5);
    seam(ctx, s * 24, -254, s * 14, -244);
  }
  // The brow ridge and a gem on the forehead.
  ctx.strokeStyle = rgba(shade(BONE, -0.5), 0.8);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-26, -284);
  ctx.lineTo(0, -278);
  ctx.lineTo(26, -284);
  ctx.stroke();
  poly(ctx, [[0, -296], [5, -289], [0, -282], [-5, -289]]);
  fillLine(ctx, radial(ctx, -1, -291, 0, 6, [[0, hex('#ffffff')], [0.5, VIOLET], [1, shade(VIOLET, -0.5)]]), INK, 1.5);
  poly(ctx, [[0, -259], [4, -250], [-4, -250]]);
  fillLine(ctx, '#0a0418', INK, 1.5);
}

/** The lower jaw (pivot at its hinge): a grille of teeth. */
function jawFront(ctx: C2D, w: number): void {
  const cx = w / 2;
  poly(ctx, [[cx - 20, 2], [cx + 20, 2], [cx + 14, 16], [cx + 6, 22], [cx - 6, 22], [cx - 14, 16]]);
  fillLine(ctx, lgrad(ctx, 0, 0, 0, 22, [[0, BONE], [1, shade(BONE, -0.45)]]), INK, 3);
  for (let k = -3; k <= 3; k++) {
    ctx.strokeStyle = 'rgba(10,4,24,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + k * 5, 3);
    ctx.lineTo(cx + k * 4.2, 12);
    ctx.stroke();
  }
}

function hoodBackPath(ctx: C2D): void {
  ctx.beginPath();
  ctx.moveTo(0, -348);
  ctx.bezierCurveTo(32, -342, 68, -314, 72, -268);
  ctx.bezierCurveTo(74, -238, 68, -216, 80, -200);
  ctx.quadraticCurveTo(0, -188, -80, -200);
  ctx.bezierCurveTo(-68, -216, -74, -238, -72, -268);
  ctx.bezierCurveTo(-68, -314, -32, -342, 0, -348);
  ctx.closePath();
}

function hoodBack(ctx: C2D): void {
  hoodFins(ctx);
  hoodBackPath(ctx);
  fillLine(ctx, metal(ctx, PLATE, -70, -348, 50, -200, 0.9), INK, LW);
  ctx.save();
  hoodBackPath(ctx);
  ctx.clip();
  // Plates converging on the crest.
  for (const s of [-1, 1]) {
    for (let k = 1; k <= 3; k++) {
      ctx.strokeStyle = 'rgba(4,2,12,0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(s * 4, -346);
      ctx.bezierCurveTo(s * (14 + k * 16), -330, s * (20 + k * 16), -260, s * (16 + k * 20), -196);
      ctx.stroke();
      ctx.strokeStyle = rgba(TRIM, 0.2);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s * 7, -346);
      ctx.bezierCurveTo(s * (17 + k * 16), -330, s * (23 + k * 16), -260, s * (19 + k * 20), -196);
      ctx.stroke();
    }
  }
  ctx.fillStyle = lgrad(ctx, -72, 0, 72, 0, [[0, VOID, 0.5], [0.25, VOID, 0], [0.75, VOID, 0], [1, VOID, 0.55]]);
  ctx.fillRect(-80, -350, 160, 160);
  hoodBackPath(ctx);
  rim(ctx, 5, 0.55);
  ctx.restore();
  // The crest ridge down the back of the cowl, a vent slit in it (glowing in the rig).
  rr(ctx, -10, -354, 20, 124, 8);
  fillLine(ctx, metal(ctx, SILVER, -10, -354, 10, -230), INK, 3);
  rr(ctx, -4.5, RP.vent.y - 28, 9, 56, 4);
  fillLine(ctx, '#0a0418', INK, 2);
  rivets(ctx, 0, -342, 0, -240, 2, 2.4, SILVER);
  for (const s of [-1, 1]) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(s * 30, -224);
    ctx.quadraticCurveTo(s * 34, -206, s * 22, -194);
    ctx.stroke();
    ctx.strokeStyle = rgba(shade(PLATE, 0.3));
    ctx.lineWidth = 4;
    ctx.stroke();
  }
}

function hoodSidePath(ctx: C2D): void {
  ctx.beginPath();
  ctx.moveTo(32, -348);
  ctx.bezierCurveTo(6, -352, -44, -334, -58, -292);
  ctx.bezierCurveTo(-68, -258, -56, -222, -66, -204);
  ctx.quadraticCurveTo(-10, -196, 40, -208);
  ctx.bezierCurveTo(46, -230, 52, -270, 54, -300);
  ctx.quadraticCurveTo(54, -332, 32, -348);
  ctx.closePath();
}

function hoodSide(ctx: C2D): void {
  poly(ctx, [[-30, -310], [-74, -344], [-48, -300], [-42, -276]]);
  fillLine(ctx, metal(ctx, SILVER, -74, -344, -30, -276), INK, 3);
  ctx.strokeStyle = rgba(VIOLET, 0.8);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-40, -304);
  ctx.lineTo(-66, -336);
  ctx.stroke();
  hoodSidePath(ctx);
  fillLine(ctx, metal(ctx, PLATE, -60, -348, 50, -200, 0.9), INK, LW);
  ctx.save();
  hoodSidePath(ctx);
  ctx.clip();
  for (let k = 1; k <= 3; k++) {
    ctx.strokeStyle = 'rgba(4,2,12,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(30 - k * 4, -346 + k * 6);
    ctx.bezierCurveTo(-4 - k * 18, -330, -24 - k * 12, -260, -14 - k * 16, -198);
    ctx.stroke();
  }
  // The cowl's deep side: the opening faces +x.
  ctx.beginPath();
  ctx.moveTo(50, -316);
  ctx.bezierCurveTo(22, -302, 12, -250, 22, -210);
  ctx.lineTo(60, -210);
  ctx.lineTo(60, -316);
  ctx.closePath();
  ctx.fillStyle = radial(ctx, 44, -262, 4, 56, [[0, hex('#3a1470')], [0.6, hex('#12062a')], [1, VOID]]);
  ctx.fill();
  ctx.fillStyle = lgrad(ctx, -60, 0, 50, 0, [[0, VOID, 0.55], [0.4, VOID, 0], [1, VOID, 0]]);
  ctx.fillRect(-70, -350, 130, 160);
  hoodSidePath(ctx);
  rim(ctx, 5, 0.55);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(50, -318);
  ctx.bezierCurveTo(20, -302, 10, -250, 22, -208);
  ctx.stroke();
  ctx.strokeStyle = rgba(SILVER);
  ctx.lineWidth = 4;
  ctx.stroke();
}

/** The mask in profile, facing +x: brow, a socket, the cheekbone. */
function maskSide(ctx: C2D): void {
  poly(ctx, [[22, -300], [36, -294], [44, -278], [49, -268], [45, -260], [47, -252], [38, -242], [24, -240], [18, -258], [16, -282]]);
  fillLine(ctx, lgrad(ctx, 16, -300, 48, -240, [[0, shade(BONE, 0.4)], [0.6, BONE], [1, shade(BONE, -0.45)]]), INK, 3.5);
  poly(ctx, [[30, -274], [47, -277], [45, -263], [32, -262]]);
  fillLine(ctx, '#0a0418', INK, 2.5);
  seam(ctx, 40, -254, 28, -246);
}

function jawSide(ctx: C2D): void {
  poly(ctx, [[2, 2], [24, 4], [22, 14], [10, 20], [2, 14]]);
  fillLine(ctx, lgrad(ctx, 0, 0, 0, 20, [[0, BONE], [1, shade(BONE, -0.45)]]), INK, 3);
  for (let k = 0; k < 3; k++) {
    ctx.strokeStyle = 'rgba(10,4,24,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(12 + k * 4, 4);
    ctx.lineTo(11 + k * 4, 12);
    ctx.stroke();
  }
}

// ---- Shoulders, arms, the scythe ------------------------------------------------------------------------------

/** A pauldron (pivot at the joint, the outside along +x): three layered plates, two spikes on the front one. */
function pauldron(ctx: C2D, spikes: boolean): void {
  const ox = 18;
  const oy = 34;
  if (spikes) {
    for (const [dx, dy, l] of [[6, -16, 34], [24, -10, 26]] as const) {
      poly(ctx, [[ox + dx - 6, oy + dy], [ox + dx + 4, oy + dy - l], [ox + dx + 9, oy + dy - 2]]);
      fillLine(ctx, metal(ctx, SILVER, ox + dx - 6, oy + dy - l, ox + dx + 9, oy + dy), INK, 2.5);
    }
  }
  for (let k = 2; k >= 0; k--) {
    const y = oy - 16 + k * 12;
    const path = (c: C2D) => {
      c.beginPath();
      c.moveTo(ox - 16, y + 4);
      c.bezierCurveTo(ox - 4, y - 18, ox + 32, y - 16, ox + 42 - k * 2, y + 6);
      c.lineTo(ox + 38 - k * 3, y + 16);
      c.bezierCurveTo(ox + 26, y + 4, ox, y + 6, ox - 14, y + 16);
      c.closePath();
    };
    path(ctx);
    fillLine(ctx, metal(ctx, k === 0 ? PLATE : shade(PLATE, -0.15 * k), ox - 16, y - 16, ox + 42, y + 16), INK, 3);
    ctx.save();
    path(ctx);
    ctx.clip();
    ctx.strokeStyle = rgba(TRIM, 0.7);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ox - 12, y + 2);
    ctx.bezierCurveTo(ox - 2, y - 14, ox + 30, y - 12, ox + 39 - k * 2, y + 5);
    ctx.stroke();
    ctx.restore();
  }
  rivets(ctx, ox + 2, oy - 14, ox + 26, oy - 14, 2, 2.2, SILVER);
}

/** The pauldron in profile (pivot at the joint): rounded layers, a spike back. */
function pauldronSide(ctx: C2D): void {
  const ox = 34;
  const oy = 32;
  poly(ctx, [[ox - 14, oy - 16], [ox - 36, oy - 32], [ox - 6, oy - 22]]);
  fillLine(ctx, metal(ctx, SILVER, ox - 36, oy - 32, ox - 6, oy - 16), INK, 2.5);
  for (let k = 2; k >= 0; k--) {
    const y = oy - 14 + k * 11;
    ellipse(ctx, ox, y, 30 - k * 2, 16);
    fillLine(ctx, metal(ctx, k === 0 ? PLATE : shade(PLATE, -0.15 * k), ox - 30, y - 16, ox + 30, y + 16), INK, 3);
    ctx.save();
    ellipse(ctx, ox, y, 30 - k * 2, 16);
    ctx.clip();
    ctx.strokeStyle = rgba(TRIM, 0.7);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(ox, y + 3, 27 - k * 2, 13, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.restore();
  }
  rivet(ctx, ox, oy - 16, 2.6, SILVER);
}

/** The upper arm along +x from the shoulder ball: a bone-steel strut and a piston under it. */
function upperArm(ctx: C2D, l: number): void {
  const y = 14;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(12, y + 7);
  ctx.lineTo(l - 6, y + 5);
  ctx.stroke();
  ctx.strokeStyle = rgba(SILVER);
  ctx.lineWidth = 4;
  ctx.stroke();
  rr(ctx, 6, y - 7, l - 6, 14, 7);
  fillLine(ctx, metal(ctx, BONE, 6, y - 7, l, y + 7), INK, 3);
  rr(ctx, l * 0.35, y - 9, 16, 18, 4);
  fillLine(ctx, metal(ctx, PLATE, l * 0.35, y - 9, l * 0.35 + 16, y + 9), INK, 2.5);
  ctx.beginPath();
  ctx.arc(10, y, 10, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, STEEL, 0, y - 10, 20, y + 10), INK, 3);
  rivet(ctx, 10, y, 3, SILVER);
}

/** The forearm along +x from the elbow: a guard with a spike, the wrist joint at its end. */
function foreArm(ctx: C2D, l: number): void {
  const y = 14;
  rr(ctx, 4, y - 6, l - 4, 12, 6);
  fillLine(ctx, metal(ctx, BONE, 4, y - 6, l, y + 6), INK, 3);
  const guard = (c: C2D) => poly(c, [[14, y - 10], [l - 14, y - 9], [l - 8, y], [l - 14, y + 9], [14, y + 10], [10, y]]);
  guard(ctx);
  fillLine(ctx, metal(ctx, PLATE, 10, y - 10, l - 8, y + 10), INK, 3);
  ctx.save();
  guard(ctx);
  ctx.clip();
  ctx.strokeStyle = rgba(TRIM, 0.7);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(14, y - 7);
  ctx.lineTo(l - 14, y - 6);
  ctx.stroke();
  ctx.restore();
  poly(ctx, [[24, y - 9], [12, y - 14], [32, y - 9]]);
  fillLine(ctx, metal(ctx, SILVER, 12, y - 14, 32, y - 8), INK, 2);
  ctx.beginPath();
  ctx.arc(8, y, 9, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, STEEL, 0, y - 9, 16, y + 9), INK, 3);
  rivet(ctx, 8, y, 2.6, SILVER);
  ctx.beginPath();
  ctx.arc(l, y, 6, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, STEEL, l - 6, y - 6, l + 6, y + 6), INK, 2.5);
}

/** The claw along +x from the wrist: a palm and three long curled talons. */
function claw(ctx: C2D): void {
  const y = 18;
  rr(ctx, 2, y - 9, 18, 18, 6);
  fillLine(ctx, metal(ctx, STEEL, 2, y - 9, 20, y + 9), INK, 3);
  for (const [dy, l, c] of [[-7, 22, -0.6], [0, 26, -0.1], [7, 22, 0.5]] as const) {
    ctx.beginPath();
    ctx.moveTo(16, y + dy - 3);
    ctx.quadraticCurveTo(16 + l * 0.7, y + dy - 5 + c * 4, 16 + l, y + dy + 8);
    ctx.lineTo(16 + l * 0.6, y + dy + 3);
    ctx.lineTo(16, y + dy + 3);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 16, y - 10, 16, y + 14, [[0, shade(BONE, 0.3)], [1, shade(BONE, -0.4)]]), INK, 2.5);
  }
}

/** The blade's edge curve (from the head out to the tip). */
function edgeCurve(ctx: C2D, top: number, dy = 0): void {
  ctx.beginPath();
  ctx.moveTo(6, top + 16 + dy);
  ctx.bezierCurveTo(70, top - 4 + dy, 150, top + 12 + dy, RP.bladeTip.x, top + 88 + dy);
}

/** The scythe, from its grip at (0, 0): the shaft up to its head and down to a spike; the blade off the head along +x. */
function scythe(ctx: C2D, glowOnly: boolean): void {
  const top = -RP.shaftUp;
  const bot = RP.shaftDown;
  const blade = (c: C2D) => {
    c.beginPath();
    c.moveTo(-4, top - 12);
    c.bezierCurveTo(60, top - 52, 160, top - 30, RP.bladeTip.x, top + 90);
    c.bezierCurveTo(150, top + 10, 70, top - 6, 6, top + 18);
    c.closePath();
  };
  if (glowOnly) {
    // Only the cutting edge, white (tinted and added in the rig).
    ctx.lineCap = 'round';
    for (const [lw, a] of [[18, 0.22], [9, 0.55], [3.5, 1]] as const) {
      ctx.strokeStyle = `rgba(255,255,255,${a})`;
      ctx.lineWidth = lw;
      edgeCurve(ctx, top);
      ctx.stroke();
    }
    return;
  }
  // Shaft: dark steel, silver rings, a violet conduit.
  rr(ctx, -6, top, 12, bot - top, 6);
  fillLine(ctx, lgrad(ctx, -6, 0, 6, 0, [[0, shade(PLATE_D, 0.5)], [0.5, PLATE_D], [1, shade(PLATE_D, -0.6)]]), INK, 3.5);
  ctx.strokeStyle = rgba(VIOLET, 0.9);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(1, top + 30);
  ctx.lineTo(1, bot - 20);
  ctx.stroke();
  for (let y = top + 40; y < bot - 10; y += 46) {
    rr(ctx, -8, y, 16, 8, 3);
    fillLine(ctx, metal(ctx, SILVER, -8, y, 8, y + 8), INK, 2);
  }
  rr(ctx, -7, -24, 14, 48, 5);
  fillLine(ctx, metal(ctx, shade(PLATE, -0.2), -7, -24, 7, 24), INK, 2.5);
  for (let y = -20; y < 22; y += 7) seam(ctx, -6, y, 6, y + 4);
  poly(ctx, [[-8, bot - 4], [8, bot - 4], [0, bot + 14]]);
  fillLine(ctx, metal(ctx, SILVER, -8, bot - 4, 8, bot + 14), INK, 2.5);
  // The blade: dark steel, a bright edge, notches.
  blade(ctx);
  fillLine(ctx, lgrad(ctx, 0, top - 40, 40, top + 80, [[0, shade(SILVER, 0.3)], [0.45, hex('#7f7aa8')], [1, hex('#2a2348')]]), INK, LW);
  ctx.save();
  blade(ctx);
  ctx.clip();
  ctx.strokeStyle = rgba(hex('#efe6ff'));
  ctx.lineWidth = 9;
  edgeCurve(ctx, top, 2);
  ctx.stroke();
  ctx.strokeStyle = rgba(VIOLET, 0.85);
  ctx.lineWidth = 3;
  edgeCurve(ctx, top, -7);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ellipse(ctx, 70, top - 26, 40, 5, 0.06);
  ctx.fill();
  ctx.restore();
  for (const t of [0.3, 0.5, 0.7]) {
    const x = 50 + t * 100;
    const y = top - 36 + t * t * 70;
    poly(ctx, [[x - 6, y - 2], [x + 6, y + 1], [x, y + 8]]);
    fillLine(ctx, '#0a0418', INK, 1.5);
  }
  // The head: a socket clamping the blade to the shaft, a violet gem.
  rr(ctx, -14, top - 22, 30, 36, 8);
  fillLine(ctx, metal(ctx, STEEL, -14, top - 22, 16, top + 14), INK, 3);
  gem(ctx, 1, top - 4, 7);
  rivets(ctx, -8, top + 8, 10, top + 8, 2, 2, SILVER);
}

// ---- Glows and effects ----------------------------------------------------------------------------------------

/** Glowing veins over a robe (enraged): jagged white lines (tinted in the rig), clipped to the robe's shape. */
function veins(ctx: C2D, path: (c: C2D) => void, seed: number, x0: number, x1: number): void {
  const r = rng(seed);
  ctx.save();
  path(ctx);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let k = 0; k < 7; k++) {
    let x = x0 + r() * (x1 - x0);
    let y = -50 - r() * 20;
    const pts: [number, number][] = [[x, y]];
    for (let i = 0; i < 6; i++) {
      x += (r() - 0.5) * 30;
      y -= 14 + r() * 14;
      pts.push([x, y]);
    }
    for (const [lw, a] of [[8, 0.25], [3, 0.9]] as const) {
      ctx.strokeStyle = `rgba(255,255,255,${a})`;
      ctx.lineWidth = lw;
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Cracks over the mask (dying, stunned): dark splits with a light in them. */
function cracks(ctx: C2D): void {
  ctx.lineCap = 'round';
  for (const [lw, c] of [[4, 'rgba(10,4,24,0.9)'], [1.5, 'rgba(230,200,255,0.95)']] as const) {
    ctx.strokeStyle = c;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(-4, -298);
    ctx.lineTo(4, -286);
    ctx.lineTo(-2, -278);
    ctx.lineTo(8, -264);
    ctx.lineTo(4, -250);
    ctx.moveTo(4, -286);
    ctx.lineTo(16, -292);
    ctx.moveTo(-2, -278);
    ctx.lineTo(-16, -274);
    ctx.lineTo(-24, -254);
    ctx.stroke();
  }
}

export function reaperParts(): PartSpec[] {
  const { out, add } = partList('bre');
  add('glow', 128, 128, 0.5, 0.5, (ctx, w, h) => softGlow(ctx, w, h));
  const R = RP.robe;
  const S = RP.robeS;
  at(add, 'robeF', R.x0, R.y0, R.x1, R.y1, robeFront);
  at(add, 'robeB', R.x0, R.y0, R.x1, R.y1, robeBack);
  at(add, 'robeS', S.x0, S.y0, S.x1, S.y1, robeSide);
  at(add, 'veinsF', R.x0, R.y0, R.x1, R.y1, (ctx) => veins(ctx, robeFrontPath, 3, -90, 90));
  at(add, 'veinsB', R.x0, R.y0, R.x1, R.y1, (ctx) => veins(ctx, robeBackPath, 5, -90, 90));
  at(add, 'veinsS', S.x0, S.y0, S.x1, S.y1, (ctx) => veins(ctx, robeSidePath, 8, -80, 40));
  add('tat', 34, 70, 0.5, 0.04, (ctx, w, h) => tatter(ctx, w, h));
  at(add, 'hoodF', RP.hood.x0, RP.hood.y0, RP.hood.x1, RP.hood.y1, hoodFront);
  at(add, 'hoodB', RP.hood.x0, RP.hood.y0, RP.hood.x1, RP.hood.y1, hoodBack);
  at(add, 'hoodS', RP.hoodS.x0, RP.hoodS.y0, RP.hoodS.x1, RP.hoodS.y1, hoodSide);
  at(add, 'maskF', -36, -304, 36, -236, maskFront);
  at(add, 'maskS', 12, -304, 54, -236, maskSide);
  at(add, 'cracks', -36, -304, 36, -236, cracks);
  add('jawF', 44, 26, 0.5, 0.08, (ctx, w) => jawFront(ctx, w));
  add('jawS', 28, 24, 0.08, 0.08, (ctx) => jawSide(ctx));
  add('paulF', 68, 58, 18 / 68, 34 / 58, (ctx) => pauldron(ctx, true));
  add('paulB', 68, 58, 18 / 68, 34 / 58, (ctx) => pauldron(ctx, false));
  add('paulS', 68, 58, 34 / 68, 32 / 58, (ctx) => pauldronSide(ctx));
  add('upper', RP.upper + 12, 28, 10 / (RP.upper + 12), 0.5, (ctx) => upperArm(ctx, RP.upper + 10));
  add('fore', RP.fore + 10, 28, 8 / (RP.fore + 10), 0.5, (ctx) => foreArm(ctx, RP.fore + 8));
  add('claw', 46, 36, 4 / 46, 0.5, (ctx) => claw(ctx));
  const sw = RP.bladeTip.x + 40;
  const sh = RP.shaftUp + RP.shaftDown + 76;
  const sp = (glowOnly: boolean) => (ctx: C2D) => {
    ctx.save();
    ctx.translate(20, RP.shaftUp + 56);
    scythe(ctx, glowOnly);
    ctx.restore();
  };
  add('scythe', sw, sh, 20 / sw, (RP.shaftUp + 56) / sh, sp(false));
  add('edge', sw, sh, 20 / sw, (RP.shaftUp + 56) / sh, sp(true));
  // The core and the eyes: white, coloured in the rig.
  add('core', 40, 40, 0.5, 0.5, (ctx) => {
    glow(ctx, 20, 20, 20, [255, 255, 255], 0.7);
    ctx.fillStyle = radial(ctx, 17, 17, 0, 12, [[0, [255, 255, 255]], [0.6, [230, 220, 255]], [1, [150, 130, 200]]]);
    ctx.beginPath();
    ctx.arc(20, 20, 11, 0, Math.PI * 2);
    ctx.fill();
  });
  add('eye', 44, 26, 0.5, 0.5, (ctx) => {
    glow(ctx, 22, 13, 20, [255, 255, 255], 0.7);
    ctx.fillStyle = '#ffffff';
    ellipse(ctx, 22, 13, 8, 3.6, -0.15);
    ctx.fill();
  });
  // A void mote: a dark orb with a lit rim (its smoke).
  add('mote', 28, 28, 0.5, 0.5, (ctx) => {
    ctx.fillStyle = radial(ctx, 14, 14, 0, 13, [[0, [10, 4, 24], 0.95], [0.7, [40, 14, 80], 0.85], [1, [140, 80, 255], 0]]);
    ctx.beginPath();
    ctx.arc(14, 14, 13, 0, Math.PI * 2);
    ctx.fill();
  });
  // A rift in the floor: a black slit ringed in violet light.
  add('rift', 220, 80, 0.5, 0.5, (ctx) => {
    ctx.save();
    ctx.translate(110, 40);
    ctx.scale(1, 80 / 220);
    ctx.fillStyle = radial(ctx, 0, 0, 0, 110, [[0, [180, 110, 255], 0], [0.6, [180, 110, 255], 0], [0.8, [180, 110, 255], 0.55], [1, [180, 110, 255], 0]]);
    ctx.beginPath();
    ctx.arc(0, 0, 110, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ellipse(ctx, 110, 40, 84, 26);
    fillLine(ctx, radial(ctx, 110, 40, 0, 84, [[0, VOID], [0.75, hex('#12052a')], [1, hex('#5a22b0')]]), 'rgba(200,160,255,0.9)', 3);
  });
  // A slash: a crescent of light (white, tinted and added in the rig).
  add('slash', 260, 130, 0.5, 0.5, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(4, 80);
    ctx.quadraticCurveTo(130, -40, 256, 80);
    ctx.quadraticCurveTo(130, 14, 4, 80);
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, 0, 0, 260, 0, [[0, [255, 255, 255], 0], [0.35, [255, 255, 255], 0.9], [0.65, [255, 255, 255], 1], [1, [255, 255, 255], 0]]);
    ctx.fill();
  });
  // A tongue of void fire (white, tinted).
  add('flame', 30, 60, 0.5, 0.9, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(15, 2);
    ctx.bezierCurveTo(24, 22, 28, 40, 15, 56);
    ctx.bezierCurveTo(2, 40, 6, 22, 15, 2);
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, 60, [[0, [255, 255, 255], 0], [0.5, [255, 255, 255], 0.7], [1, [255, 255, 255], 1]]);
    ctx.fill();
  });
  return out;
}
