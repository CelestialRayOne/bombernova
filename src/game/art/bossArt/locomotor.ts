// Locomotor (level 80): a monstrous war-locomotive. A huge cowcatcher plow, a flared smokestack, a big headlight, a
// cab whose furnace grille glows through its side, three drive wheels with real connecting and coupling rods worked by
// a piston, a steam whistle. Most parts are painted in rig coordinates (side view facing +x, the root at the rails
// under its middle); wheels, rods and other moving parts round their own pivots.
import {
  type C2D, DARK, DEEP, ellipse, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba, rivet,
  rivets, rr, seam, shade, softGlow,
} from './kit';
import { stripes } from '../paint';

const STEEL: RGB = hex('#3d4560');
const LIGHT: RGB = hex('#c9d2e6');
const RED: RGB = hex('#ff8a8a');
const CRIMSON: RGB = hex('#c8323c');
const LAMP: RGB = hex('#fff2a0');
const BRASS: RGB = hex('#e8b84a');
const IRON: RGB = hex('#22273a');

/** Geometry shared with the rig (side view, facing +x). */
export const LO = {
  wheels: [-98, -14, 70] as readonly number[],
  wheelY: -44,
  wheelR: 42,
  crank: 18,
  lead: { x: 126, y: -24, r: 22 },
  /** The crosshead's guide (its height), the main rod's length (crosshead to the middle wheel's crank pin). */
  guideY: -82,
  rod: 96,
  /** The cylinder's front, the stack's foot, the whistle, the headlight, the cab window, the furnace grille. */
  cyl: { x: 100, y: -82 },
  stack: { x: 84, y: -204 },
  stackTop: -330,
  whistle: { x: -50, y: -214 },
  lamp: { x: 128, y: -226 },
  window: { x: -110, y: -236 },
  furnace: { x: -110, y: -128 },
  /** Front view: the headlight, the marker lamps, the furnace mouth, the stack's foot, the wheels. */
  lampF: { x: 0, y: -262 },
  eyesF: [{ x: -44, y: -196 }, { x: 44, y: -196 }] as readonly { x: number; y: number }[],
  mouthF: { x: 0, y: -132 },
  stackF: { x: 0, y: -262 },
  wheelFX: 112,
  /** Back view: the cab's windows, the tail lamps, the coal, the stack's foot. */
  winB: [{ x: -48, y: -236 }, { x: 48, y: -236 }] as readonly { x: number; y: number }[],
  tailB: [{ x: -100, y: -90 }, { x: 100, y: -90 }] as readonly { x: number; y: number }[],
  coalB: { x: 0, y: -166 },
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

/** Polished steel for rods and the like, lit along its top. */
function polished(ctx: C2D, y0: number, y1: number): CanvasGradient {
  return lgrad(ctx, 0, y0, 0, y1, [[0, hex('#ffffff')], [0.35, LIGHT], [1, hex('#5f6884')]]);
}

function hazard(ctx: C2D, x: number, y: number, w: number, h: number): void {
  stripes(ctx, x, y, w, h, LAMP, IRON, 8);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x, y, w, h);
}

/** A boiler band: a light steel hoop with a dark groove. */
function band(ctx: C2D, x: number, y0: number, y1: number): void {
  rr(ctx, x - 4, y0, 8, y1 - y0, 3);
  fillLine(ctx, lgrad(ctx, x - 4, 0, x + 4, 0, [[0, shade(LIGHT, 0.3)], [1, shade(LIGHT, -0.4)]]), INK, 2);
}

/** A grille of glowing slots (the furnace). */
function grille(ctx: C2D, x: number, y: number, w: number, h: number, n: number): void {
  rr(ctx, x, y, w, h, 6);
  fillLine(ctx, radial(ctx, x + w / 2, y + h / 2, 2, w * 0.7, [[0, hex('#fff0a0')], [0.4, hex('#ff8a20')], [1, hex('#a0200c')]]), INK, 3);
  for (let k = 1; k < n; k++) {
    const xx = x + (w * k) / n;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(xx, y + 2);
    ctx.lineTo(xx, y + h - 2);
    ctx.stroke();
    ctx.strokeStyle = rgba(STEEL);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

/** A drive wheel: a red-flanged rim, spokes, a counterweight, a hub, the crank pin's boss at angle 0. */
function wheel(ctx: C2D, cx: number, cy: number, r: number, crank: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, IRON, cx - r, cy - r, cx + r, cy + r), INK, LW);
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
  ctx.strokeStyle = rgba(CRIMSON);
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 9, 0, Math.PI * 2);
  fillLine(ctx, rgba(DEEP), INK, 2.5);
  // Spokes.
  const n = r > 30 ? 12 : 8;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    ctx.strokeStyle = INK;
    ctx.lineWidth = r > 30 ? 6 : 5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.22, cy + Math.sin(a) * r * 0.22);
    ctx.lineTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
    ctx.stroke();
    ctx.strokeStyle = rgba(RED);
    ctx.lineWidth = r > 30 ? 3 : 2.5;
    ctx.stroke();
  }
  if (crank > 0) {
    // The counterweight, opposite the crank.
    ctx.beginPath();
    ctx.arc(cx, cy, r - 10, Math.PI * 0.7, Math.PI * 1.3);
    ctx.arc(cx, cy, r * 0.42, Math.PI * 1.3, Math.PI * 0.7, true);
    ctx.closePath();
    fillLine(ctx, metal(ctx, CRIMSON, cx - r, cy - r, cx, cy + r), INK, 2.5);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.24, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, LIGHT, cx - 10, cy - 10, cx + 10, cy + 10), INK, 2.5);
  rivet(ctx, cx, cy, r * 0.09, STEEL);
  if (crank > 0) {
    ctx.beginPath();
    ctx.arc(cx + crank, cy, 8, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, LIGHT, cx + crank - 8, cy - 8, cx + crank + 8, cy + 8), INK, 2.5);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, Math.PI * 1.1, Math.PI * 1.5);
  ctx.arc(cx, cy, r - 6, Math.PI * 1.5, Math.PI * 1.1, true);
  ctx.closePath();
  ctx.fill();
}

/** A lamp lens, painted pale (lit by a glow in the rig). */
function lensF(ctx: C2D, x: number, y: number, r: number, c: RGB): void {
  ctx.beginPath();
  ctx.arc(x, y, r + 6, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, BRASS, x - r, y - r, x + r, y + r), INK, 3);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.3, y - r * 0.3, 0, r, [[0, [255, 255, 255]], [0.5, c], [1, shade(c, -0.4)]]), INK, 2.5);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
}

export function locomotorParts() {
  const { out, add } = partList('blo');

  // ---- Side view -------------------------------------------------------------------------------------------
  add('wheel', 92, 92, 0.5, 0.5, (ctx, w, h) => wheel(ctx, w / 2, h / 2, LO.wheelR, LO.crank));
  add('lead', 52, 52, 0.5, 0.5, (ctx, w, h) => wheel(ctx, w / 2, h / 2, LO.lead.r, 0));

  // The underframe behind the wheels: a dark girder, the guide bars for the crosshead.
  at(add, 'frame', -150, -112, 150, -36, (ctx) => {
    rr(ctx, -146, -84, 290, 26, 6);
    fillLine(ctx, metal(ctx, IRON, -146, -84, 144, -58), INK, LW);
    for (let x = -130; x < 140; x += 28) {
      ctx.beginPath();
      ctx.arc(x, -71, 6, 0, Math.PI * 2);
      fillLine(ctx, rgba(DEEP), INK, 2);
    }
    // Guide bars.
    rr(ctx, 24, LO.guideY - 16, 82, 6, 2);
    fillLine(ctx, polished(ctx, LO.guideY - 16, LO.guideY - 10), INK, 2);
    rr(ctx, 24, LO.guideY + 10, 82, 6, 2);
    fillLine(ctx, polished(ctx, LO.guideY + 10, LO.guideY + 16), INK, 2);
  });

  // The coupling rod between the three crank pins (centred on the middle wheel's pin), and the main rod.
  const span = LO.wheels[2]! - LO.wheels[0]!;
  add('coupler', span + 36, 26, 0.5, 0.5, (ctx, w, h) => {
    rr(ctx, 6, h / 2 - 7, w - 12, 14, 7);
    fillLine(ctx, polished(ctx, h / 2 - 7, h / 2 + 7), INK, 3);
    for (const x of [18, w / 2, w - 18]) {
      ctx.beginPath();
      ctx.arc(x, h / 2, 11, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, LIGHT, x - 11, h / 2 - 11, x + 11, h / 2 + 11), INK, 3);
      ctx.beginPath();
      ctx.arc(x, h / 2, 4.5, 0, Math.PI * 2);
      fillLine(ctx, rgba(IRON), INK, 1.5);
    }
  });
  add('mainRod', LO.rod + 32, 28, 16 / (LO.rod + 32), 0.5, (ctx, w, h) => {
    ctx.save();
    ctx.translate(16, h / 2);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(LO.rod, -6);
    ctx.lineTo(LO.rod, 6);
    ctx.lineTo(0, 8);
    ctx.closePath();
    fillLine(ctx, polished(ctx, -8, 8), INK, 3);
    for (const x of [0, LO.rod]) {
      ctx.beginPath();
      ctx.arc(x, 0, 12, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, LIGHT, x - 12, -12, x + 12, 12), INK, 3);
      ctx.beginPath();
      ctx.arc(x, 0, 5, 0, Math.PI * 2);
      fillLine(ctx, rgba(CRIMSON), INK, 1.5);
    }
    ctx.restore();
  });
  // The crosshead and its piston rod (sliding into the cylinder; pivot at the crosshead pin).
  add('xhead', 110, 34, 16 / 110, 0.5, (ctx, w, h) => {
    const cy = h / 2;
    rr(ctx, 16, cy - 4, w - 20, 8, 3);
    fillLine(ctx, polished(ctx, cy - 4, cy + 4), INK, 2.5);
    rr(ctx, 2, cy - 14, 30, 28, 5);
    fillLine(ctx, metal(ctx, STEEL, 2, cy - 14, 32, cy + 14), INK, 3);
    ctx.beginPath();
    ctx.arc(16, cy, 6, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, LIGHT, 10, cy - 6, 22, cy + 6), INK, 2);
  });
  // The cylinder and its steam chest.
  at(add, 'cyl', 92, -126, 156, -56, (ctx) => {
    rr(ctx, 104, -122, 42, 18, 5);
    fillLine(ctx, metal(ctx, STEEL, 104, -122, 146, -104), INK, 3);
    rr(ctx, 96, -106, 56, 46, 10);
    fillLine(ctx, metal(ctx, STEEL, 96, -106, 152, -60), INK, LW);
    for (const x of [104, 144]) {
      rr(ctx, x - 4, -108, 8, 50, 3);
      fillLine(ctx, metal(ctx, BRASS, x - 4, -108, x + 4, -58), INK, 2);
    }
    rivets(ctx, 112, -96, 136, -96, 3, 2.4, LIGHT);
    rivets(ctx, 112, -70, 136, -70, 3, 2.4, LIGHT);
    // Cylinder cock pipes (where steam blasts out as it starts).
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(146, -60);
    ctx.lineTo(150, -56);
    ctx.stroke();
  });

  // The body: boiler, smokebox, domes, the cab, the running board with its splashers.
  at(add, 'body', -168, -310, 140, -82, (ctx) => {
    // Running board and splashers over the wheels.
    for (const x of LO.wheels) {
      ctx.beginPath();
      ctx.arc(x, LO.wheelY, LO.wheelR + 8, Math.PI * 1.08, Math.PI * 1.92);
      ctx.lineTo(x + LO.wheelR + 6, -92);
      ctx.lineTo(x - LO.wheelR - 6, -92);
      ctx.closePath();
      fillLine(ctx, metal(ctx, CRIMSON, x - 50, -100, x + 50, -86), INK, 3);
      ctx.strokeStyle = rgba(BRASS);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, LO.wheelY, LO.wheelR + 5, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
    rr(ctx, -154, -102, 300, 14, 4);
    fillLine(ctx, metal(ctx, STEEL, -154, -102, 146, -88), INK, LW);
    ctx.fillStyle = rgba(RED);
    ctx.fillRect(-150, -92, 292, 3);
    // The boiler: a long cylinder, bands, rivets, a lit top and a dark belly.
    rr(ctx, -70, -206, 182, 108, 20);
    fillLine(ctx, lgrad(ctx, 0, -206, 0, -98, [[0, shade(STEEL, 0.55)], [0.25, shade(STEEL, 0.2)], [0.6, STEEL], [1, shade(STEEL, -0.55)]]), INK, LW);
    for (const x of [-40, 0, 40, 76]) band(ctx, x, -205, -99);
    rivets(ctx, -60, -188, 100, -188, 12, 2.2, LIGHT);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-56, -196, 150, 4);
    // Pipes along the boiler.
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-58, -124);
    ctx.lineTo(90, -124);
    ctx.lineTo(104, -108);
    ctx.stroke();
    ctx.strokeStyle = rgba(BRASS);
    ctx.lineWidth = 4;
    ctx.stroke();
    // War armour riveted over the boiler's flank, chipped and scored.
    for (const [x0, x1] of [[-62, 12], [18, 90]] as const) {
      ctx.beginPath();
      ctx.moveTo(x0, -196);
      ctx.lineTo(x1, -196);
      ctx.lineTo(x1 + 4, -150);
      ctx.lineTo(x1 - 8, -138);
      ctx.lineTo(x0 + 6, -138);
      ctx.lineTo(x0 - 2, -150);
      ctx.closePath();
      fillLine(ctx, metal(ctx, shade(STEEL, 0.12), x0, -196, x1, -138), INK, 3.5);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x0 + 2, -194, x1 - x0 - 4, 3);
      rivets(ctx, x0 + 8, -188, x1 - 8, -188, 4, 2.6, LIGHT);
      rivets(ctx, x0 + 10, -146, x1 - 10, -146, 4, 2.6, LIGHT);
      ctx.strokeStyle = rgba(CRIMSON);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x0 + 4, -166);
      ctx.lineTo(x1 - 2, -166);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(10,10,20,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0 + 20, -180);
      ctx.lineTo(x0 + 34, -172);
      ctx.moveTo(x1 - 24, -160);
      ctx.lineTo(x1 - 12, -152);
      ctx.stroke();
    }
    // The smokebox at the front, darker, its door rim, a red band.
    rr(ctx, 94, -212, 34, 120, 10);
    fillLine(ctx, metal(ctx, IRON, 94, -212, 128, -92), INK, LW);
    rr(ctx, 124, -204, 12, 104, 5);
    fillLine(ctx, metal(ctx, CRIMSON, 124, -204, 136, -100), INK, 3);
    rivets(ctx, 110, -204, 110, -100, 6, 2.6, LIGHT);
    // A red marker lamp glaring from the smokebox's flank, under a brow plate.
    lensF(ctx, 110, -158, 9, RED);
    ctx.beginPath();
    ctx.moveTo(94, -168);
    ctx.lineTo(126, -178);
    ctx.lineTo(128, -168);
    ctx.lineTo(96, -160);
    ctx.closePath();
    fillLine(ctx, metal(ctx, CRIMSON, 94, -178, 128, -160), INK, 2.5);
    // Domes and the sand pipe.
    for (const [x, r] of [[2, 22], [-36, 17]] as const) {
      ctx.beginPath();
      ctx.moveTo(x - r - 6, -204);
      ctx.quadraticCurveTo(x - r, -206 - r * 1.6, x, -206 - r * 1.6);
      ctx.quadraticCurveTo(x + r, -206 - r * 1.6, x + r + 6, -204);
      ctx.closePath();
      fillLine(ctx, metal(ctx, x > 0 ? BRASS : STEEL, x - r, -206 - r * 1.6, x + r, -204), INK, 3.5);
    }
    // The headlight's bracket.
    rr(ctx, 104, -222, 20, 12, 3);
    fillLine(ctx, metal(ctx, STEEL, 104, -222, 124, -210), INK, 2.5);
    // The cab.
    ctx.beginPath();
    ctx.moveTo(-152, -100);
    ctx.lineTo(-152, -282);
    ctx.lineTo(-62, -282);
    ctx.lineTo(-62, -100);
    ctx.closePath();
    fillLine(ctx, metal(ctx, CRIMSON, -152, -282, -62, -100), INK, LW);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 0, -282, 0, -100, [[0, [255, 255, 255], 0.25], [0.3, [255, 255, 255], 0], [1, [40, 0, 0], 0.45]]);
    ctx.fillRect(-160, -290, 110, 200);
    ctx.restore();
    // Roof with a lip and a vent.
    ctx.beginPath();
    ctx.moveTo(-166, -278);
    ctx.quadraticCurveTo(-108, -304, -52, -278);
    ctx.lineTo(-52, -270);
    ctx.lineTo(-166, -270);
    ctx.closePath();
    fillLine(ctx, metal(ctx, STEEL, -166, -300, -52, -270), INK, LW);
    rr(ctx, -124, -304, 30, 10, 3);
    fillLine(ctx, metal(ctx, IRON, -124, -304, -94, -294), INK, 2.5);
    // The cab window's frame (its glass is a glow), the furnace grille, armour plates.
    rr(ctx, LO.window.x - 30, LO.window.y - 24, 60, 46, 8);
    fillLine(ctx, radial(ctx, LO.window.x, LO.window.y, 2, 40, [[0, hex('#ffd890')], [0.6, hex('#e0602a')], [1, hex('#601010')]]), INK, 3.5);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(LO.window.x, LO.window.y - 24);
    ctx.lineTo(LO.window.x, LO.window.y + 22);
    ctx.stroke();
    grille(ctx, LO.furnace.x - 32, LO.furnace.y - 24, 64, 46, 5);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    rr(ctx, LO.furnace.x - 38, LO.furnace.y - 30, 76, 58, 9);
    ctx.stroke();
    rivets(ctx, -146, -196, -68, -196, 5, 2.6, LIGHT);
    seam(ctx, -146, -170, -68, -170);
    hazard(ctx, -150, -112, 86, 10);
    // Steps and a grab rail.
    for (const y of [-92, -74]) {
      rr(ctx, -168, y, 22, 6, 2);
      fillLine(ctx, metal(ctx, STEEL, -168, y, -146, y + 6), INK, 2);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-156, -250);
    ctx.lineTo(-156, -120);
    ctx.stroke();
    ctx.strokeStyle = rgba(BRASS);
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // The furnace's glow through the grille and the cab window (white, tinted).
  at(add, 'furnace', -150, -170, -70, -86, (ctx) => {
    glow(ctx, LO.furnace.x, LO.furnace.y, 42, [255, 255, 255], 0.75);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let k = 0; k < 5; k++) ctx.fillRect(LO.furnace.x - 30 + k * 12.8 + 2, LO.furnace.y - 20, 8, 38);
  });
  at(add, 'window', -150, -270, -70, -200, (ctx) => {
    glow(ctx, LO.window.x, LO.window.y, 40, [255, 255, 255], 0.6);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    rr(ctx, LO.window.x - 26, LO.window.y - 20, 24, 38, 5);
    ctx.fill();
    rr(ctx, LO.window.x + 2, LO.window.y - 20, 24, 38, 5);
    ctx.fill();
  });

  // The smokestack (pivot at its foot): a flared crown with a spark-arrester rim.
  add('stack', 76, 136, 0.5, 1, (ctx, w, h) => {
    const c = w / 2;
    const top = h - (LO.stack.y - LO.stackTop);
    ctx.beginPath();
    ctx.moveTo(c - 16, h - 2);
    ctx.lineTo(c - 14, top + 40);
    ctx.lineTo(c - 32, top + 6);
    ctx.lineTo(c + 32, top + 6);
    ctx.lineTo(c + 14, top + 40);
    ctx.lineTo(c + 16, h - 2);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, c - 30, 0, c + 30, 0, [[0, shade(STEEL, 0.5)], [0.4, STEEL], [1, shade(STEEL, -0.6)]]), INK, LW);
    rr(ctx, c - 36, top, 72, 12, 5);
    fillLine(ctx, metal(ctx, CRIMSON, c - 36, top, c + 36, top + 12), INK, 3);
    ctx.fillStyle = '#05060c';
    ellipse(ctx, c, top + 4, 28, 4);
    ctx.fill();
    for (const y of [top + 46, h - 24]) {
      rr(ctx, c - 19, y, 38, 8, 3);
      fillLine(ctx, metal(ctx, BRASS, c - 19, y, c + 19, y + 8), INK, 2);
    }
    // Soot streaks.
    ctx.fillStyle = 'rgba(10,10,20,0.35)';
    ctx.fillRect(c - 8, top + 14, 5, 30);
    ctx.fillRect(c + 4, top + 14, 3, 20);
  });

  // The steam whistle (pivot at its foot).
  add('whistle', 30, 44, 0.5, 1, (ctx, w, h) => {
    const c = w / 2;
    rr(ctx, c - 4, h - 16, 8, 16, 2);
    fillLine(ctx, metal(ctx, STEEL, c - 4, h - 16, c + 4, h), INK, 2);
    rr(ctx, c - 9, 6, 18, h - 20, 5);
    fillLine(ctx, metal(ctx, BRASS, c - 9, 6, c + 9, h - 14), INK, 3);
    ctx.beginPath();
    ctx.arc(c, 7, 6, Math.PI, 0);
    fillLine(ctx, metal(ctx, BRASS, c - 6, 1, c + 6, 7), INK, 2.5);
    ctx.fillStyle = '#05060c';
    ctx.fillRect(c - 6, h - 22, 12, 3);
  });

  // The headlight (side): a big drum lamp facing +x.
  at(add, 'lamp', 100, -252, 152, -200, (ctx) => {
    const { x, y } = LO.lamp;
    rr(ctx, x - 24, y - 20, 30, 40, 8);
    fillLine(ctx, metal(ctx, STEEL, x - 24, y - 20, x + 6, y + 20), INK, LW);
    ctx.beginPath();
    ctx.ellipse(x + 8, y, 10, 20, 0, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, BRASS, x - 2, y - 20, x + 18, y + 20), INK, 3);
    ctx.beginPath();
    ctx.ellipse(x + 10, y, 6, 15, 0, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, x + 10, y, 0, 15, [[0, [255, 255, 255]], [0.5, LAMP], [1, shade(LAMP, -0.3)]]), INK, 2);
    rr(ctx, x - 20, y - 26, 20, 8, 3);
    fillLine(ctx, metal(ctx, CRIMSON, x - 20, y - 26, x, y - 18), INK, 2);
  });

  // The cowcatcher: a huge wedge plow of bars on a red buffer beam.
  at(add, 'plow', 84, -118, 200, 6, (ctx) => {
    rr(ctx, 90, -114, 54, 20, 5);
    fillLine(ctx, metal(ctx, CRIMSON, 90, -114, 144, -94), INK, LW);
    hazard(ctx, 96, -110, 42, 8);
    // Buffer.
    rr(ctx, 140, -112, 14, 16, 4);
    fillLine(ctx, metal(ctx, LIGHT, 140, -112, 154, -96), INK, 3);
    ctx.beginPath();
    ctx.moveTo(92, -96);
    ctx.lineTo(132, -96);
    ctx.lineTo(174, -4);
    ctx.lineTo(92, -2);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, 92, -96, 174, -2), INK, LW);
    ctx.save();
    ctx.clip();
    for (let k = 0; k < 6; k++) {
      const t = k / 5;
      const xTop = lerpN(98, 130, t);
      const xBot = lerpN(98, 170, t);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(xTop, -96);
      ctx.lineTo(xBot, -2);
      ctx.stroke();
      ctx.strokeStyle = rgba(k % 2 ? LIGHT : RED);
      ctx.lineWidth = 4.5;
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(132, -96);
    ctx.lineTo(174, -4);
    ctx.strokeStyle = rgba(LIGHT);
    ctx.lineWidth = 3;
    ctx.stroke();
    // Ramming spikes along its edge.
    const nx = 92 / Math.hypot(92, 42);
    const ny = -42 / Math.hypot(92, 42);
    for (const t of [0.22, 0.52, 0.8]) {
      const x = lerpN(132, 174, t);
      const y = lerpN(-96, -4, t);
      // Its base along the edge (the edge runs along (-ny, nx)), its point straight out.
      ctx.beginPath();
      ctx.moveTo(x + ny * 8, y - nx * 8);
      ctx.lineTo(x + nx * 22, y + ny * 22);
      ctx.lineTo(x - ny * 8, y + nx * 8);
      ctx.closePath();
      fillLine(ctx, metal(ctx, LIGHT, x - 6, y - 8, x + 22, y + 8, 1.3), INK, 2.5);
    }
    rr(ctx, 90, -8, 86, 8, 3);
    fillLine(ctx, metal(ctx, LIGHT, 90, -8, 176, 0, 1.2), INK, 3);
  });

  // Glows (white, tinted), a headlight beam along +x, a flare.
  add('glow', 128, 128, 0.5, 0.5, softGlow);
  add('beam', 340, 140, 0.02, 0.5, (ctx, w, h) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(4, h / 2 - 10);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h);
    ctx.lineTo(4, h / 2 + 10);
    ctx.closePath();
    ctx.clip();
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const v = ctx.createLinearGradient(0, 0, 0, h);
    v.addColorStop(0, 'rgba(0,0,0,1)');
    v.addColorStop(0.5, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  });
  add('flare', 140, 140, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    glow(ctx, c, h / 2, 60, [255, 255, 255], 0.75);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [rx, ry] of [[68, 4], [4, 46]] as const) {
      ellipse(ctx, c, h / 2, rx, ry);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(c, h / 2, 11, 0, Math.PI * 2);
    ctx.fill();
  });

  // ---- Front view (charging down, towards us) ---------------------------------------------------------------
  // A drive wheel end-on: a narrow dark tyre with its red flange.
  add('wheelF', 30, 92, 0.5, 1, (ctx, w, h) => {
    rr(ctx, 4, 4, w - 8, h - 8, 8);
    fillLine(ctx, lgrad(ctx, 4, 0, w - 4, 0, [[0, hex('#5a6380')], [0.5, hex('#2a2f44')], [1, hex('#11131e')]]), INK, 3.5);
    ctx.fillStyle = rgba(CRIMSON);
    ctx.fillRect(w / 2 - 2, 8, 4, h - 16);
  });
  // The smokebox face: the boiler's round front, the door with its dogs, the grille mouth, marker lamp sockets.
  at(add, 'faceF', -150, -290, 150, -30, (ctx) => {
    // Running board and cylinders at the sides.
    rr(ctx, -146, -106, 292, 16, 5);
    fillLine(ctx, metal(ctx, STEEL, -146, -106, 146, -90), INK, LW);
    for (const s of [-1, 1]) {
      rr(ctx, s * 118 - 26, -92, 52, 50, 12);
      fillLine(ctx, metal(ctx, STEEL, s * 118 - 26, -92, s * 118 + 26, -42), INK, LW);
      ctx.beginPath();
      ctx.arc(s * 118, -67, 15, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, BRASS, s * 118 - 15, -82, s * 118 + 15, -52), INK, 3);
      rivet(ctx, s * 118, -67, 5, LIGHT);
    }
    // The boiler behind (its sides), the cab roof peeking out.
    rr(ctx, -150, -288, 300, 18, 8);
    fillLine(ctx, metal(ctx, STEEL, -150, -288, 150, -270), INK, LW);
    rr(ctx, -132, -272, 264, 170, 18);
    fillLine(ctx, metal(ctx, CRIMSON, -132, -272, 132, -102), INK, LW);
    // The smokebox front.
    ctx.beginPath();
    ctx.arc(0, -180, 92, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, -30, -210, 10, 100, [[0, shade(STEEL, 0.45)], [0.6, STEEL], [1, shade(STEEL, -0.55)]]), INK, LW);
    ctx.beginPath();
    ctx.arc(0, -180, 76, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, -24, -204, 6, 84, [[0, shade(IRON, 0.5)], [1, IRON]]), INK, 3.5);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      rivet(ctx, Math.cos(a) * 84, -180 + Math.sin(a) * 84, 3, LIGHT);
    }
    // Door dogs (clamps) round the door.
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.26;
      ctx.save();
      ctx.translate(Math.cos(a) * 70, -180 + Math.sin(a) * 70);
      ctx.rotate(a);
      rr(ctx, -10, -5, 20, 10, 3);
      fillLine(ctx, metal(ctx, BRASS, -10, -5, 10, 5), INK, 2);
      ctx.restore();
    }
    // The mouth: a furnace grille with teeth, set low in the door.
    ctx.beginPath();
    ctx.moveTo(-54, -150);
    ctx.lineTo(54, -150);
    ctx.lineTo(42, -112);
    ctx.lineTo(-42, -112);
    ctx.closePath();
    fillLine(ctx, radial(ctx, 0, -130, 4, 60, [[0, hex('#fff0a0')], [0.45, hex('#ff8a20')], [1, hex('#90180a')]]), INK, 3.5);
    for (let k = -3; k <= 3; k++) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(k * 15, -150);
      ctx.lineTo(k * 12, -112);
      ctx.stroke();
      ctx.strokeStyle = rgba(LIGHT);
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // Steel fangs over the mouth.
    for (let k = 0; k < 6; k++) {
      const x = -45 + k * 18;
      ctx.beginPath();
      ctx.moveTo(x - 7, -152);
      ctx.lineTo(x + 7, -152);
      ctx.lineTo(x, -138);
      ctx.closePath();
      fillLine(ctx, metal(ctx, LIGHT, x - 7, -152, x + 7, -138, 1.3), INK, 2);
    }
    // Marker lamp sockets (the eyes) under a brow plate.
    for (const e of LO.eyesF) {
      const s = Math.sign(e.x);
      lensF(ctx, e.x, e.y, 13, RED);
      ctx.beginPath();
      ctx.moveTo(e.x - s * 28, e.y - 10);
      ctx.lineTo(e.x + s * 26, e.y - 30);
      ctx.lineTo(e.x + s * 30, e.y - 18);
      ctx.lineTo(e.x - s * 24, e.y + 2);
      ctx.closePath();
      fillLine(ctx, metal(ctx, CRIMSON, e.x - 30, e.y - 30, e.x + 30, e.y + 2), INK, 3);
    }
    // The headlight on top.
    lensF(ctx, LO.lampF.x, LO.lampF.y, 22, LAMP);
    rr(ctx, -30, LO.lampF.y + 24, 60, 10, 4);
    fillLine(ctx, metal(ctx, STEEL, -30, LO.lampF.y + 24, 30, LO.lampF.y + 34), INK, 2.5);
  });
  // The cowcatcher from the front: a wide V of bars.
  at(add, 'plowF', -160, -112, 160, 6, (ctx) => {
    rr(ctx, -150, -108, 300, 22, 6);
    fillLine(ctx, metal(ctx, CRIMSON, -150, -108, 150, -86), INK, LW);
    hazard(ctx, -120, -104, 240, 12);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * 138, -97, 12, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, LIGHT, s * 138 - 12, -109, s * 138 + 12, -85), INK, 3);
    }
    ctx.beginPath();
    ctx.moveTo(-140, -88);
    ctx.lineTo(140, -88);
    ctx.lineTo(150, -2);
    ctx.lineTo(0, 4);
    ctx.lineTo(-150, -2);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, -150, -88, 150, 4), INK, LW);
    ctx.save();
    ctx.clip();
    for (let k = -6; k <= 6; k++) {
      const xTop = k * 22;
      const xBot = k * 25;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(xTop, -88);
      ctx.lineTo(xBot, 4);
      ctx.stroke();
      ctx.strokeStyle = rgba(k % 2 ? LIGHT : RED);
      ctx.lineWidth = 4.5;
      ctx.stroke();
    }
    // The V's ridge down the middle, lit.
    ctx.fillStyle = lgrad(ctx, -150, 0, 150, 0, [[0, [0, 0, 0], 0.4], [0.5, [255, 255, 255], 0.2], [1, [0, 0, 0], 0.4]]);
    ctx.fillRect(-160, -90, 320, 100);
    ctx.restore();
    ctx.strokeStyle = rgba(LIGHT);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -86);
    ctx.lineTo(0, 2);
    ctx.stroke();
  });
  // The furnace mouth's glow (white, tinted).
  at(add, 'mouthF', -70, -170, 70, -92, (ctx) => {
    glow(ctx, 0, -130, 66, [255, 255, 255], 0.7);
    ctx.beginPath();
    ctx.moveTo(-50, -148);
    ctx.lineTo(50, -148);
    ctx.lineTo(40, -114);
    ctx.lineTo(-40, -114);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fill();
  });

  // ---- Back view (charging up, away from us) -----------------------------------------------------------------
  at(add, 'backB', -156, -306, 156, -24, (ctx) => {
    // Wheels' tyres either side and the rear buffer beam.
    for (const s of [-1, 1]) {
      rr(ctx, s * LO.wheelFX - 13, -88, 26, 84, 8);
      fillLine(ctx, lgrad(ctx, s * LO.wheelFX - 13, 0, s * LO.wheelFX + 13, 0, [[0, hex('#5a6380')], [1, hex('#11131e')]]), INK, 3.5);
    }
    // The cab's back wall.
    rr(ctx, -132, -286, 264, 190, 10);
    fillLine(ctx, metal(ctx, CRIMSON, -132, -286, 132, -96), INK, LW);
    ctx.save();
    rr(ctx, -132, -286, 264, 190, 10);
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 0, -286, 0, -96, [[0, [255, 255, 255], 0.22], [0.3, [255, 255, 255], 0], [1, [40, 0, 0], 0.45]]);
    ctx.fillRect(-140, -290, 280, 200);
    ctx.restore();
    // Roof.
    ctx.beginPath();
    ctx.moveTo(-150, -282);
    ctx.quadraticCurveTo(0, -312, 150, -282);
    ctx.lineTo(150, -272);
    ctx.lineTo(-150, -272);
    ctx.closePath();
    fillLine(ctx, metal(ctx, STEEL, -150, -306, 150, -272), INK, LW);
    // Windows (glass is a glow) and the coal bunker with its heap.
    for (const wv of LO.winB) {
      rr(ctx, wv.x - 30, wv.y - 22, 60, 44, 8);
      fillLine(ctx, radial(ctx, wv.x, wv.y, 2, 40, [[0, hex('#ffd890')], [0.6, hex('#e0602a')], [1, hex('#601010')]]), INK, 3.5);
    }
    rr(ctx, -110, -196, 220, 92, 8);
    fillLine(ctx, metal(ctx, STEEL, -110, -196, 110, -104), INK, LW);
    ctx.beginPath();
    ctx.moveTo(-96, -180);
    ctx.quadraticCurveTo(-60, -206, -20, -190);
    ctx.quadraticCurveTo(10, -212, 50, -192);
    ctx.quadraticCurveTo(80, -204, 96, -180);
    ctx.lineTo(96, -150);
    ctx.lineTo(-96, -150);
    ctx.closePath();
    fillLine(ctx, '#151520', INK, 3);
    ctx.fillStyle = 'rgba(255,140,60,0.8)';
    for (const [x, y] of [[-60, -186], [-30, -180], [12, -194], [40, -182], [70, -186], [-6, -172], [28, -168]] as const) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    seam(ctx, -104, -150, 104, -150);
    rivets(ctx, -96, -120, 96, -120, 9, 2.6, LIGHT);
    // Ladder.
    for (const x of [-16, 16]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, -146);
      ctx.lineTo(x, -100);
      ctx.stroke();
    }
    for (let y = -140; y < -100; y += 10) {
      ctx.beginPath();
      ctx.moveTo(-16, y);
      ctx.lineTo(16, y);
      ctx.stroke();
    }
    // Rear buffer beam, tail lamps, coupler.
    rr(ctx, -150, -104, 300, 26, 6);
    fillLine(ctx, metal(ctx, IRON, -150, -104, 150, -78), INK, LW);
    hazard(ctx, -70, -98, 140, 12);
    for (const t of LO.tailB) lensF(ctx, t.x, t.y, 10, RED);
    rr(ctx, -14, -80, 28, 22, 5);
    fillLine(ctx, metal(ctx, LIGHT, -14, -80, 14, -58), INK, 3);
  });
  // The cab windows' and the coal's glow (white, tinted).
  at(add, 'glowB', -90, -270, 90, -150, (ctx) => {
    for (const wv of LO.winB) {
      glow(ctx, wv.x, wv.y, 38, [255, 255, 255], 0.55);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      rr(ctx, wv.x - 26, wv.y - 18, 52, 36, 6);
      ctx.fill();
    }
    glow(ctx, 0, -180, 70, [255, 255, 255], 0.35);
  });

  void DARK;
  return out;
}

function lerpN(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
