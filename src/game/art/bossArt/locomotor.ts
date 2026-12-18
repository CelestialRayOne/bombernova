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
  /**
   * Front view, seen from the front and a little above: the smokebox's face (its marker-lamp eyes, its mouth), the
   * headlight on it, the stack's foot on the boiler behind, the whistle by the cab, the cylinders either side.
   */
  front: {
    smoke: { y: -160, r: 88 },
    eyes: [{ x: -40, y: -186 }, { x: 40, y: -186 }] as readonly { x: number; y: number }[],
    mouth: { y: -122 },
    lamp: { x: 0, y: -248 },
    stack: { x: 0, y: -258, s: 0.72 },
    whistle: { x: 40, y: -292 },
    cyl: 110,
    cylY: -67,
  },
  /** Front and back: the wheels' tyres either side, their coupling rods outside them. */
  wheelFX: 126,
  rodX: 154,
  /**
   * Back view, from behind and a little above: the cab's windows, its tail lamps and reversing lamp, the coal, the
   * domes on the boiler beyond the roof, the whistle, the stack far off at the front.
   */
  back: {
    win: [{ x: -56, y: -168 }, { x: 56, y: -168 }] as readonly { x: number; y: number }[],
    tail: [{ x: -122, y: -86 }, { x: 122, y: -86 }] as readonly { x: number; y: number }[],
    coal: { y: -136 },
    lamp: { x: 0, y: -212 },
    domes: [-272, -254] as readonly number[],
    stack: { x: 0, y: -284, s: 0.55 },
    whistle: { x: -32, y: -246 },
  },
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
  // Seen from the front and a little above, as the camera looks: the smokebox's face nearest, the boiler running
  // back up the screen from it with the stack and domes standing on it, the cab at the far end.
  const F = LO.front;
  // A drive wheel end-on: a dark tyre with its red flange and tread ridges (two frames, swapped as it rolls).
  for (const [key, off] of [['wheelF', 0], ['wheelF2', 6]] as const) {
    add(key, 34, 92, 0.5, 1, (ctx, w, h) => {
      rr(ctx, 4, 4, w - 8, h - 8, 9);
      fillLine(ctx, lgrad(ctx, 4, 0, w - 4, 0, [[0, hex('#6a7392')], [0.45, hex('#2c3248')], [1, hex('#11131e')]]), INK, 3.5);
      ctx.save();
      rr(ctx, 4, 4, w - 8, h - 8, 9);
      ctx.clip();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 2.5;
      for (let y = 8 + off; y < h - 4; y += 12) {
        ctx.beginPath();
        ctx.moveTo(4, y);
        ctx.lineTo(w - 4, y + 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(6, 6, 5, h - 12);
      ctx.restore();
      ctx.fillStyle = rgba(CRIMSON);
      ctx.fillRect(w / 2 + 3, 10, 4, h - 20);
    });
  }
  // The cab at the far end (its front wall either side of the boiler, windows lit by the fire), and the boiler
  // running back to it: lit along its crown, its bands curving round it, handrails, the domes on top.
  at(add, 'topF', -156, -330, 156, -150, (ctx) => {
    rr(ctx, -144, -300, 288, 76, 8);
    fillLine(ctx, metal(ctx, CRIMSON, -144, -300, 144, -224), INK, LW);
    for (const s of [-1, 1]) {
      rr(ctx, s * 114 - 22, -292, 44, 38, 7);
      fillLine(ctx, radial(ctx, s * 114, -273, 2, 34, [[0, hex('#ffd890')], [0.6, hex('#e0602a')], [1, hex('#601010')]]), INK, 3.5);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(s * 114, -292);
      ctx.lineTo(s * 114, -254);
      ctx.stroke();
      rivets(ctx, s * 136, -292, s * 136, -236, 4, 2.2, LIGHT);
    }
    ctx.beginPath();
    ctx.moveTo(-156, -296);
    ctx.quadraticCurveTo(0, -334, 156, -296);
    ctx.lineTo(156, -286);
    ctx.quadraticCurveTo(0, -322, -156, -286);
    ctx.closePath();
    fillLine(ctx, metal(ctx, STEEL, -156, -330, 156, -286), INK, LW);
    // The boiler, a cylinder running away from us.
    rr(ctx, -90, -300, 180, 150, 26);
    fillLine(ctx, lgrad(ctx, -90, 0, 90, 0, [[0, shade(STEEL, -0.55)], [0.3, shade(STEEL, 0.35)], [0.45, shade(STEEL, 0.5)], [0.7, STEEL], [1, shade(STEEL, -0.6)]]), INK, LW);
    for (const y of [-218, -252, -282]) {
      const k = (y + 300) / 150;
      ctx.beginPath();
      ctx.ellipse(0, y, 89, 6 + k * 10, 0, 0, Math.PI);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.strokeStyle = rgba(shade(LIGHT, -0.1));
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    for (const s of [-1, 1]) {
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(s * 78, -296);
      ctx.lineTo(s * 84, -170);
      ctx.stroke();
      ctx.strokeStyle = rgba(BRASS);
      ctx.lineWidth = 2.5;
      ctx.stroke();
      rivets(ctx, s * 58, -292, s * 64, -190, 6, 2, LIGHT);
    }
    // The steam dome, far back by the cab (the stack stands in front of it).
    ctx.beginPath();
    ctx.moveTo(-34, -284);
    ctx.quadraticCurveTo(-28, -318, 0, -318);
    ctx.quadraticCurveTo(28, -318, 34, -284);
    ctx.closePath();
    fillLine(ctx, metal(ctx, BRASS, -30, -318, 30, -284), INK, 3.5);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ellipse(ctx, -12, -306, 8, 4, -0.4);
    ctx.fill();
  });
  // The smokebox's face: the round door with its dogs, the grinning furnace mouth, brows over its marker lamps,
  // a brass dart for a nose; the running board, the saddle, the cylinders either side, the headlight on top.
  at(add, 'faceF', -160, -278, 160, -30, (ctx) => {
    rr(ctx, -150, -112, 300, 18, 5);
    fillLine(ctx, metal(ctx, STEEL, -150, -112, 150, -94), INK, LW);
    ctx.fillStyle = rgba(RED);
    ctx.fillRect(-146, -98, 292, 3);
    // The saddle under the smokebox.
    ctx.beginPath();
    ctx.moveTo(-70, -112);
    ctx.lineTo(70, -112);
    ctx.lineTo(84, -84);
    ctx.lineTo(-84, -84);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, -84, -112, 84, -84), INK, 3);
    for (const s of [-1, 1]) {
      const x = s * F.cyl;
      rr(ctx, x - 28, -96, 56, 54, 12);
      fillLine(ctx, metal(ctx, STEEL, x - 28, -96, x + 28, -42), INK, LW);
      ctx.beginPath();
      ctx.arc(x, F.cylY, 17, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, BRASS, x - 17, F.cylY - 17, x + 17, F.cylY + 17), INK, 3);
      ctx.beginPath();
      ctx.arc(x, F.cylY, 8, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, LIGHT, x - 8, F.cylY - 8, x + 8, F.cylY + 8), INK, 2.5);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        rivet(ctx, x + Math.cos(a) * 13, F.cylY + Math.sin(a) * 13, 1.8, shade(BRASS, -0.3));
      }
      // The steam chest on top and the cylinder cock under it.
      rr(ctx, x - 20, -110, 40, 14, 4);
      fillLine(ctx, metal(ctx, IRON, x - 20, -110, x + 20, -96), INK, 2.5);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x + s * 8, -42);
      ctx.lineTo(x + s * 12, -36);
      ctx.stroke();
    }
    const { y: cy, r } = F.smoke;
    ctx.beginPath();
    ctx.arc(0, cy, r, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, -30, cy - 30, 10, r + 10, [[0, shade(STEEL, 0.45)], [0.6, STEEL], [1, shade(STEEL, -0.55)]]), INK, LW);
    // Handrail round its top.
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, cy, r + 8, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.strokeStyle = rgba(BRASS);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, cy, r - 14, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, -24, cy - 24, 6, r, [[0, shade(IRON, 0.55)], [1, IRON]]), INK, 3.5);
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      rivet(ctx, Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6), 2.8, LIGHT);
    }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.26;
      ctx.save();
      ctx.translate(Math.cos(a) * (r - 18), cy + Math.sin(a) * (r - 18));
      ctx.rotate(a);
      rr(ctx, -10, -5, 20, 10, 3);
      fillLine(ctx, metal(ctx, BRASS, -10, -5, 10, 5), INK, 2);
      ctx.restore();
    }
    // The mouth: a furnace grille with steel fangs, low in the door.
    const my = F.mouth.y;
    ctx.beginPath();
    ctx.moveTo(-52, my - 20);
    ctx.lineTo(52, my - 20);
    ctx.lineTo(40, my + 16);
    ctx.lineTo(-40, my + 16);
    ctx.closePath();
    fillLine(ctx, radial(ctx, 0, my, 4, 60, [[0, hex('#fff0a0')], [0.45, hex('#ff8a20')], [1, hex('#90180a')]]), INK, 3.5);
    for (let k = -3; k <= 3; k++) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(k * 14.5, my - 20);
      ctx.lineTo(k * 11.5, my + 16);
      ctx.stroke();
      ctx.strokeStyle = rgba(LIGHT);
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    for (let k = 0; k < 6; k++) {
      const x = -44 + k * 17.6;
      ctx.beginPath();
      ctx.moveTo(x - 7, my - 22);
      ctx.lineTo(x + 7, my - 22);
      ctx.lineTo(x, my - 8);
      ctx.closePath();
      fillLine(ctx, metal(ctx, LIGHT, x - 7, my - 22, x + 7, my - 8, 1.3), INK, 2);
    }
    // The nose: a brass dart across the door's middle.
    rr(ctx, -26, cy - 4, 52, 9, 4);
    fillLine(ctx, metal(ctx, BRASS, -26, cy - 4, 26, cy + 5), INK, 2.5);
    ctx.beginPath();
    ctx.arc(0, cy, 8, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, LIGHT, -8, cy - 8, 8, cy + 8), INK, 2.5);
    // Marker lamps for eyes, under angry crimson brows.
    for (const e of F.eyes) {
      const s = Math.sign(e.x);
      lensF(ctx, e.x, e.y, 12, RED);
      ctx.beginPath();
      ctx.moveTo(e.x - s * 28, e.y - 8);
      ctx.lineTo(e.x + s * 24, e.y - 28);
      ctx.lineTo(e.x + s * 28, e.y - 16);
      ctx.lineTo(e.x - s * 24, e.y + 2);
      ctx.closePath();
      fillLine(ctx, metal(ctx, CRIMSON, e.x - 28, e.y - 28, e.x + 28, e.y + 2), INK, 3);
    }
    // The headlight on top, on its bracket.
    rr(ctx, -26, F.lamp.y + 16, 52, 12, 4);
    fillLine(ctx, metal(ctx, STEEL, -26, F.lamp.y + 16, 26, F.lamp.y + 28), INK, 2.5);
    rr(ctx, -27, F.lamp.y - 24, 54, 44, 12);
    fillLine(ctx, metal(ctx, STEEL, -27, F.lamp.y - 24, 27, F.lamp.y + 20), INK, LW);
    lensF(ctx, F.lamp.x, F.lamp.y - 2, 15, LAMP);
    rr(ctx, -18, F.lamp.y - 30, 36, 8, 3);
    fillLine(ctx, metal(ctx, CRIMSON, -18, F.lamp.y - 30, 18, F.lamp.y - 22), INK, 2);
  });
  // The cowcatcher from the front: a wide V of bars on the buffer beam.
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
    // (Narrower than the beam, so the wheels and their rods show either side.)
    ctx.moveTo(-100, -88);
    ctx.lineTo(100, -88);
    ctx.lineTo(112, -2);
    ctx.lineTo(0, 4);
    ctx.lineTo(-112, -2);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, -112, -88, 112, 4), INK, LW);
    ctx.save();
    ctx.clip();
    for (let k = -4; k <= 4; k++) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(k * 23, -88);
      ctx.lineTo(k * 26.5, 4);
      ctx.stroke();
      ctx.strokeStyle = rgba(k % 2 ? LIGHT : RED);
      ctx.lineWidth = 4.5;
      ctx.stroke();
    }
    ctx.fillStyle = lgrad(ctx, -112, 0, 112, 0, [[0, [0, 0, 0], 0.4], [0.5, [255, 255, 255], 0.2], [1, [0, 0, 0], 0.4]]);
    ctx.fillRect(-160, -90, 320, 100);
    ctx.restore();
    ctx.strokeStyle = rgba(LIGHT);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -86);
    ctx.lineTo(0, 2);
    ctx.stroke();
    // Ramming spikes along its foot.
    for (const x of [-84, -40, 40, 84]) {
      ctx.beginPath();
      ctx.moveTo(x - 9, -4);
      ctx.lineTo(x + 9, -4);
      ctx.lineTo(x, 12);
      ctx.closePath();
      fillLine(ctx, metal(ctx, LIGHT, x - 9, -4, x + 9, 12, 1.3), INK, 2.5);
    }
  });
  // The furnace mouth's glow (white, tinted).
  at(add, 'mouthF', -70, F.mouth.y - 40, 70, F.mouth.y + 36, (ctx) => {
    glow(ctx, 0, F.mouth.y, 66, [255, 255, 255], 0.7);
    ctx.beginPath();
    ctx.moveTo(-48, F.mouth.y - 18);
    ctx.lineTo(48, F.mouth.y - 18);
    ctx.lineTo(38, F.mouth.y + 14);
    ctx.lineTo(-38, F.mouth.y + 14);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fill();
  });
  // The coupling rod's end beside a wheel, seen end-on (front and back): a polished block on its crank pin.
  add('rodF', 26, 34, 0.5, 0.5, (ctx, w, h) => {
    rr(ctx, 5, 3, w - 10, h - 6, 5);
    fillLine(ctx, polished(ctx, 3, h - 3), INK, 3);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 6, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, LIGHT, w / 2 - 6, h / 2 - 6, w / 2 + 6, h / 2 + 6), INK, 2);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 2.5, 0, Math.PI * 2);
    fillLine(ctx, rgba(CRIMSON), INK, 1);
  });

  // ---- Back view (charging up, away from us) -----------------------------------------------------------------
  // Seen from behind and a little above: the cab's back wall nearest, its roof, and beyond it the boiler running
  // away up the screen with its domes, the whistle and, far off at the front, the stack.
  const B = LO.back;
  at(add, 'boilB', -100, -300, 100, -226, (ctx) => {
    rr(ctx, -84, -296, 168, 70, 22);
    fillLine(ctx, lgrad(ctx, -84, 0, 84, 0, [[0, shade(STEEL, -0.55)], [0.3, shade(STEEL, 0.35)], [0.45, shade(STEEL, 0.5)], [0.7, STEEL], [1, shade(STEEL, -0.6)]]), INK, LW);
    for (const y of [-252, -276]) {
      const k = (y + 296) / 70;
      ctx.beginPath();
      ctx.ellipse(0, y, 83, 5 + k * 6, 0, 0, Math.PI);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = rgba(shade(LIGHT, -0.1));
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }
    for (const s of [-1, 1]) rivets(ctx, s * 54, -290, s * 58, -236, 4, 2, LIGHT);
  });
  // The domes on the boiler (brass, then steel, nearer the cab).
  at(add, 'domesB', -50, -310, 50, -244, (ctx) => {
    for (const [y, r, c] of [[B.domes[0]!, 20, BRASS], [B.domes[1]!, 17, STEEL]] as const) {
      ctx.beginPath();
      ctx.moveTo(-r - 6, y);
      ctx.quadraticCurveTo(-r, y - r * 1.5, 0, y - r * 1.5);
      ctx.quadraticCurveTo(r, y - r * 1.5, r + 6, y);
      ctx.quadraticCurveTo(0, y + 6, -r - 6, y);
      ctx.closePath();
      fillLine(ctx, metal(ctx, c, -r, y - r * 1.5, r, y), INK, 3.5);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ellipse(ctx, -r * 0.4, y - r * 0.9, r * 0.35, r * 0.2, -0.4);
      ctx.fill();
    }
  });
  // A drive wheel's tyre from behind is the front's; the cab's back wall, its roof, the coal bunker, the rear
  // buffer beam with its buffers, the hook and the brake hoses.
  at(add, 'backB', -160, -254, 160, -20, (ctx) => {
    // The roof, seen from above behind: its top surface curving away, a vent hatch, the reversing lamp's housing.
    ctx.beginPath();
    ctx.moveTo(-152, -210);
    ctx.quadraticCurveTo(0, -252, 152, -210);
    ctx.lineTo(152, -200);
    ctx.lineTo(-152, -200);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, -246, 0, -200, [[0, shade(STEEL, 0.5)], [0.6, STEEL], [1, shade(STEEL, -0.4)]]), INK, LW);
    rr(ctx, -64, -232, 34, 12, 3);
    fillLine(ctx, metal(ctx, IRON, -64, -232, -30, -220), INK, 2.5);
    rr(ctx, 32, -230, 26, 10, 3);
    fillLine(ctx, metal(ctx, IRON, 32, -230, 58, -220), INK, 2.5);
    // The back wall.
    rr(ctx, -136, -204, 272, 108, 8);
    fillLine(ctx, metal(ctx, CRIMSON, -136, -204, 136, -96), INK, LW);
    ctx.save();
    rr(ctx, -136, -204, 272, 108, 8);
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 0, -204, 0, -96, [[0, [255, 255, 255], 0.22], [0.3, [255, 255, 255], 0], [1, [40, 0, 0], 0.45]]);
    ctx.fillRect(-140, -210, 280, 120);
    ctx.restore();
    rivets(ctx, -128, -196, 128, -196, 13, 2.4, LIGHT);
    seam(ctx, -130, -150, 130, -150);
    for (const wv of B.win) {
      rr(ctx, wv.x - 26, wv.y - 20, 52, 40, 8);
      fillLine(ctx, radial(ctx, wv.x, wv.y, 2, 36, [[0, hex('#ffd890')], [0.6, hex('#e0602a')], [1, hex('#601010')]]), INK, 3.5);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(wv.x - 26, wv.y);
      ctx.lineTo(wv.x + 26, wv.y);
      ctx.stroke();
      // A sun visor over it.
      ctx.beginPath();
      ctx.moveTo(wv.x - 32, wv.y - 22);
      ctx.lineTo(wv.x + 32, wv.y - 22);
      ctx.lineTo(wv.x + 26, wv.y - 30);
      ctx.lineTo(wv.x - 26, wv.y - 30);
      ctx.closePath();
      fillLine(ctx, metal(ctx, STEEL, wv.x - 32, wv.y - 30, wv.x + 32, wv.y - 22), INK, 2.5);
    }
    // Grab rails either side.
    for (const s of [-1, 1]) {
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(s * 124, -190);
      ctx.lineTo(s * 124, -112);
      ctx.stroke();
      ctx.strokeStyle = rgba(BRASS);
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    // The coal bunker and its heap, embers glowing in it.
    rr(ctx, -106, -148, 212, 52, 8);
    fillLine(ctx, metal(ctx, STEEL, -106, -148, 106, -96), INK, LW);
    ctx.beginPath();
    ctx.moveTo(-96, -136);
    ctx.quadraticCurveTo(-60, -162, -20, -146);
    ctx.quadraticCurveTo(10, -168, 50, -148);
    ctx.quadraticCurveTo(80, -160, 96, -136);
    ctx.lineTo(96, -122);
    ctx.lineTo(-96, -122);
    ctx.closePath();
    fillLine(ctx, '#151520', INK, 3);
    ctx.fillStyle = 'rgba(255,140,60,0.85)';
    for (const [x, y] of [[-62, -142], [-34, -136], [8, -152], [38, -140], [70, -142], [-8, -130], [26, -128], [-80, -130]] as const) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const x of [-14, 14]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, -122);
      ctx.lineTo(x, -98);
      ctx.stroke();
    }
    for (let y = -118; y < -98; y += 8) {
      ctx.beginPath();
      ctx.moveTo(-14, y);
      ctx.lineTo(14, y);
      ctx.stroke();
    }
    rivets(ctx, -96, -104, 96, -104, 9, 2.4, LIGHT);
    // The rear buffer beam: hazard stripes, two sprung buffers, the coupling hook, brake hoses hanging.
    rr(ctx, -152, -100, 304, 28, 6);
    fillLine(ctx, metal(ctx, IRON, -152, -100, 152, -72), INK, LW);
    hazard(ctx, -56, -94, 112, 14);
    for (const s of [-1, 1]) {
      rr(ctx, s * 84 - 8, -92, 16, 14, 3);
      fillLine(ctx, metal(ctx, STEEL, s * 84 - 8, -92, s * 84 + 8, -78), INK, 2.5);
      ctx.beginPath();
      ctx.arc(s * 84, -85, 14, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, s * 84 - 4, -89, 1, 15, [[0, hex('#ffffff')], [0.4, LIGHT], [1, hex('#5f6884')]]), INK, 3);
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(s * 34, -74);
      ctx.bezierCurveTo(s * 38, -54, s * 50, -50, s * 46, -34);
      ctx.stroke();
      ctx.strokeStyle = rgba(s < 0 ? CRIMSON : hex('#3a72c8'));
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    rr(ctx, -13, -76, 26, 20, 5);
    fillLine(ctx, metal(ctx, LIGHT, -13, -76, 13, -56), INK, 3);
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, -50, 8, Math.PI * 1.1, Math.PI * 0.2, true);
    ctx.stroke();
    ctx.strokeStyle = rgba(LIGHT);
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const t of B.tail) lensF(ctx, t.x, t.y, 9, RED);
    // The reversing lamp on the roof's edge.
    rr(ctx, B.lamp.x - 16, B.lamp.y - 12, 32, 22, 6);
    fillLine(ctx, metal(ctx, STEEL, B.lamp.x - 16, B.lamp.y - 12, B.lamp.x + 16, B.lamp.y + 10), INK, 3);
    lensF(ctx, B.lamp.x, B.lamp.y, 7, LAMP);
  });
  // The cab windows' and the coal's glow (white, tinted).
  at(add, 'glowB', -90, -210, 90, -110, (ctx) => {
    for (const wv of B.win) {
      glow(ctx, wv.x, wv.y, 36, [255, 255, 255], 0.55);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      rr(ctx, wv.x - 22, wv.y - 16, 44, 32, 6);
      ctx.fill();
    }
    glow(ctx, 0, B.coal.y, 64, [255, 255, 255], 0.35);
  });

  void DARK;
  return out;
}

function lerpN(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
