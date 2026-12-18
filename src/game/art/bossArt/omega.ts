// Omega Prime (level 150): the last and greatest of them, a colossal white-and-gold war titan on two legs. A deep chest
// round a cyan reactor, a crested helm sunk between towering pauldrons, a gold halo turning behind it, two angel-blade
// wings on its back, missile pods under hatches on its shoulders, heavy gauntlets with palm emitters (its lasers),
// armoured knees, stomping feet. Painted from the front, the back and the side (facing +x; left is it mirrored), the
// same parts in the same places. Its weak spots (wrists, knees, head) are gold-ringed and lit, so they read as targets;
// each has a wrecked look. Its second legs, its telescoping grab arm and claw, and its nuclear missile too.
import {
  type C2D, chamfer, DEEP, ellipse, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba,
  rivet, rivets, rr, seam, shade,
} from './kit';

/** Its colours: white armour, gold trim, a gunmetal frame, cyan energy (magenta on its right). */
export const OM_WHITE: RGB = hex('#e8eefc');
export const OM_GOLD: RGB = hex('#ffc43a');
const GOLD_D: RGB = hex('#b87a10');
const FRAME: RGB = hex('#3d4566');
export const OM_CYAN: RGB = hex('#3ee8ff');
export const OM_MAG: RGB = hex('#ff3fa4');

/** The limbs' painted lengths (joint to joint); the rig stretches them a little to fit. */
export const OM_LIMB = {
  upperF: 66, foreF: 50, thighF: 92, shinF: 98,
  upperS: 100, foreS: 172, thighS: 75, shinS: 104,
  shin2: 132, seg: 46,
} as const;

type Pt = readonly [number, number];

function poly(ctx: C2D, pts: readonly Pt[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** White armour in the current path: brushed, inked, a lit top edge and a shaded foot. */
function white(ctx: C2D, x0: number, y0: number, x1: number, y1: number, c: RGB = OM_WHITE, lw = LW): void {
  fillLine(ctx, metal(ctx, c, x0, y0, x0 + (x1 - x0) * 0.55, y1, 0.8), INK, lw);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = lgrad(ctx, 0, y0, 0, y1, [[0, [255, 255, 255], 0.45], [0.12, [255, 255, 255], 0], [0.8, [20, 30, 70], 0], [1, [20, 30, 70], 0.22]]);
  ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4);
  ctx.restore();
}

/** The dark gunmetal frame under the armour. */
function frame(ctx: C2D, x0: number, y0: number, x1: number, y1: number, lw = 3): void {
  fillLine(ctx, metal(ctx, FRAME, x0, y0, x1, y1), INK, lw);
}

/** A gold trim line (an inked edge round it). */
function trim(ctx: C2D, pts: readonly Pt[], w = 6): void {
  const path = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  path();
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + 4;
  ctx.stroke();
  ctx.strokeStyle = rgba(OM_GOLD);
  ctx.lineWidth = w;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,248,210,0.85)';
  ctx.lineWidth = Math.max(1, w * 0.25);
  ctx.stroke();
}

/** A gold plate in the current path. */
function gold(ctx: C2D, x0: number, y0: number, x1: number, y1: number, lw = 3): void {
  fillLine(ctx, lgrad(ctx, x0, y0, x1, y1, [[0, shade(OM_GOLD, 0.55)], [0.4, OM_GOLD], [1, GOLD_D]]), INK, lw);
}

/** A lit energy slot (cyan, or `c`). */
function slot(ctx: C2D, x: number, y: number, w: number, h: number, c: RGB = OM_CYAN): void {
  rr(ctx, x, y, w, h, Math.min(w, h) / 2);
  fillLine(ctx, rgba(DEEP), INK, 2.5);
  ctx.save();
  rr(ctx, x, y, w, h, Math.min(w, h) / 2);
  ctx.clip();
  glow(ctx, x + w / 2, y + h / 2, Math.max(w, h) * 0.7, c, 0.8);
  ctx.fillStyle = rgba(shade(c, 0.6));
  rr(ctx, x + 2.5, y + 2.5, w - 5, h - 5, Math.max(1, Math.min(w, h) / 2 - 2));
  ctx.fill();
  ctx.restore();
}

/** A round energy cell with a gold ring: the look of its weak spots. */
function cell(ctx: C2D, x: number, y: number, r: number, c: RGB = OM_CYAN): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  gold(ctx, x - r, y - r, x + r, y + r, LW);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    rivet(ctx, x + Math.cos(a) * r * 0.84, y + Math.sin(a) * r * 0.84, Math.max(1.6, r * 0.07), OM_GOLD);
  }
  ctx.beginPath();
  ctx.arc(x, y, r * 0.66, 0, Math.PI * 2);
  fillLine(ctx, '#0a0c1c', INK, 3);
  glow(ctx, x, y, r * 0.8, c, 0.9);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = radial(ctx, x - r * 0.1, y - r * 0.1, 0, r * 0.45, [[0, [255, 255, 255]], [0.5, shade(c, 0.5)], [1, c]]);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(x - r * 0.2, y - r * 0.2, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

function grille(ctx: C2D, x: number, y: number, w: number, h: number, n: number, c: RGB = OM_CYAN): void {
  rr(ctx, x, y, w, h, 5);
  fillLine(ctx, rgba(DEEP), INK, 3);
  ctx.save();
  rr(ctx, x, y, w, h, 5);
  ctx.clip();
  glow(ctx, x + w / 2, y + h / 2, Math.max(w, h) * 0.6, c, 0.45);
  ctx.fillStyle = rgba(shade(FRAME, 0.15));
  for (let k = 0; k < n; k++) ctx.fillRect(x + 2, y + 3 + ((h - 6) * (k + 0.5)) / n - 1.5, w - 4, 3);
  ctx.restore();
}

/** A vertical limb segment from its joint at (0, 0) down to (0, len): frame, armour shell, a gold band, rivets. */
function limb(ctx: C2D, len: number, w0: number, w1: number, o: { band?: number; slots?: boolean; tone?: RGB; pistons?: boolean } = {}): void {
  rr(ctx, -w0 * 0.34, -8, w0 * 0.68, len + 16, 12);
  frame(ctx, -w0 * 0.34, -8, w0 * 0.34, len + 8);
  if (o.pistons) {
    for (const s of [-1, 1]) {
      rr(ctx, s * w1 * 0.5 - 6, len * 0.15, 12, len * 0.7, 5);
      fillLine(ctx, lgrad(ctx, s * w1 * 0.5 - 6, 0, s * w1 * 0.5 + 6, 0, [[0, [244, 247, 255]], [0.5, [200, 208, 228]], [1, [100, 110, 140]]]), INK, 2.5);
    }
  }
  poly(ctx, [[-w0 / 2, 4], [w0 / 2, 4], [w1 / 2, len - 10], [w1 / 2 - 8, len], [-w1 / 2 + 8, len], [-w1 / 2, len - 10]]);
  white(ctx, -w1 / 2, 4, w1 / 2, len, o.tone ?? OM_WHITE);
  seam(ctx, -w0 * 0.3, len * 0.35, w0 * 0.3, len * 0.35);
  seam(ctx, 0, len * 0.42, 0, len * 0.9);
  if (o.slots) slot(ctx, -w1 * 0.32, len * 0.5, 9, len * 0.3);
  if (o.band !== undefined) {
    rr(ctx, -w1 / 2 - 2, o.band, w1 + 4, 12, 4);
    gold(ctx, -w1 / 2, o.band, w1 / 2, o.band + 12);
  }
  rivets(ctx, -w0 * 0.34, 12, w0 * 0.34, 12, 3, 2.6);
}

/** A ball joint (hip, shoulder, elbow). */
function joint(ctx: C2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.35, y - r * 0.35, 0, r * 1.2, [[0, shade(FRAME, 0.55)], [0.6, FRAME], [1, shade(FRAME, -0.5)]]), INK, 3);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
  ctx.strokeStyle = rgba(OM_GOLD);
  ctx.lineWidth = 3;
  ctx.stroke();
  rivet(ctx, x, y, r * 0.22, OM_GOLD);
}

/** Jagged cracks over a part. */
function cracks(ctx: C2D, x: number, y: number, r: number, n: number, seed: number): void {
  ctx.strokeStyle = 'rgba(10,8,20,0.9)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  for (let k = 0; k < n; k++) {
    let a = seed + k * 2.39;
    let px = x;
    let py = y;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let s = 0; s < 4; s++) {
      a += Math.sin(seed * 7 + k * 3 + s) * 0.6;
      px += Math.cos(a) * r * 0.28;
      py += Math.sin(a) * r * 0.28;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
}

/** Torn wires hanging out of a wreck. */
function wires(ctx: C2D, x: number, y: number, n: number, len: number): void {
  const cols = ['#ff3a4a', '#ffd23a', '#3ee8ff', '#9aa3c0'];
  for (let k = 0; k < n; k++) {
    const a = Math.PI / 2 + (k - (n - 1) / 2) * 0.55;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.6 + 6, y + Math.sin(a) * len * 0.3, x + Math.cos(a) * len, y + Math.sin(a) * len * 0.8 + 8);
    ctx.stroke();
    ctx.strokeStyle = cols[k % cols.length]!;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
}

export function omegaParts() {
  const { out, add: addRaw } = partList('bom');
  /** A part drawn round its pivot at (0, 0), in the box x0..x1, y0..y1. */
  const add = (key: string, x0: number, y0: number, x1: number, y1: number, paint: (ctx: C2D) => void) =>
    addRaw(key, x1 - x0, y1 - y0, -x0 / (x1 - x0), -y0 / (y1 - y0), (ctx) => {
      ctx.save();
      ctx.translate(-x0, -y0);
      paint(ctx);
      ctx.restore();
    });

  // ---------------------------------------------------------------- the front (drawn round the root: its feet's line)
  // The torso from the front: pelvis and hips, the ribbed abdomen, the great chest round its reactor socket, the collar.
  add('torsoF', -170, -305, 170, -40, (ctx) => {
    rr(ctx, -82, -168, 164, 72, 16);
    frame(ctx, -82, -168, 82, -96);
    for (let k = 0; k < 4; k++) {
      const y = -158 + k * 15;
      rr(ctx, -70 + k * 3, y, 140 - k * 6, 10, 5);
      fillLine(ctx, metal(ctx, shade(FRAME, 0.35), -70, y, 70, y + 10), INK, 2);
    }
    // Pelvis: a heavy armoured belt, hip joints at its sides, a gold codpiece.
    for (const s of [-1, 1]) joint(ctx, s * 72, -92, 26);
    poly(ctx, [[-104, -122], [104, -122], [112, -86], [76, -62], [-76, -62], [-112, -86]]);
    white(ctx, -112, -122, 112, -62);
    trim(ctx, [[-104, -118], [104, -118]], 5);
    poly(ctx, [[-36, -114], [36, -114], [28, -58], [0, -42], [-28, -58]]);
    gold(ctx, -36, -114, 36, -42, LW);
    slot(ctx, -6, -104, 12, 36);
    for (const s of [-1, 1]) {
      grille(ctx, s * 76 - 15, -108, 30, 28, 3);
      rivets(ctx, s * 50, -72, s * 96, -84, 3, 2.6);
    }
    // The chest.
    const chest: Pt[] = [[-74, -292], [74, -292], [152, -266], [156, -206], [100, -140], [-100, -140], [-156, -206], [-152, -266]];
    poly(ctx, chest);
    white(ctx, -156, -292, 156, -140);
    // Pectoral plates with their own seams, a gold V and its rivets.
    for (const s of [-1, 1]) {
      poly(ctx, [[s * 30, -270], [s * 138, -252], [s * 140, -210], [s * 92, -160], [s * 44, -160], [s * 30, -200]]);
      ctx.save();
      ctx.clip();
      ctx.fillStyle = lgrad(ctx, 0, -270, 0, -160, [[0, [255, 255, 255], 0.35], [1, [40, 50, 90], 0.18]]);
      ctx.fillRect(-160, -280, 320, 130);
      ctx.restore();
      ctx.strokeStyle = 'rgba(30,36,70,0.55)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      grille(ctx, s * 118 - 13, -228, 26, 40, 4);
      slot(ctx, s * 64 - 22, -256, 44, 9, s < 0 ? OM_CYAN : OM_MAG);
      rivets(ctx, s * 132, -246, s * 100, -168, 4, 2.8);
    }
    trim(ctx, [[-148, -262], [-46, -210], [0, -138], [46, -210], [148, -262]], 7);
    // The reactor socket (its light is a part of its own on top).
    poly(ctx, [[0, -230], [42, -206], [42, -158], [0, -134], [-42, -158], [-42, -206]]);
    gold(ctx, -42, -230, 42, -134, LW);
    poly(ctx, [[0, -218], [31, -200], [31, -164], [0, -146], [-31, -164], [-31, -200]]);
    fillLine(ctx, '#070a18', INK, 3);
    glow(ctx, 0, -182, 40, OM_CYAN, 0.9);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
      rivet(ctx, Math.cos(a) * 37, -182 + Math.sin(a) * 41, 2.6, OM_GOLD);
    }
    // The collar the helm sits in.
    rr(ctx, -78, -302, 156, 30, 12);
    frame(ctx, -78, -302, 78, -272);
    trim(ctx, [[-70, -276], [70, -276]], 4);
  });

  // The helm from the front: a crest of gold blades, a white skull, the visor band, a mouth grille, its ear emitters.
  const helmPath = (ctx: C2D) => {
    ctx.beginPath();
    ctx.moveTo(-50, -50);
    ctx.quadraticCurveTo(0, -78, 50, -50);
    ctx.lineTo(58, -4);
    ctx.lineTo(46, 30);
    ctx.lineTo(28, 50);
    ctx.lineTo(-28, 50);
    ctx.lineTo(-46, 30);
    ctx.lineTo(-58, -4);
    ctx.closePath();
  };
  const crest = (ctx: C2D, back = false) => {
    for (const s of [-1, 1]) {
      poly(ctx, [[s * 20, -52], [s * 86, -96], [s * 68, -66], [s * 50, -40]]);
      gold(ctx, -90, -96, 90, -40, 3.5);
    }
    poly(ctx, [[-12, -60], [0, -104], [12, -60], [0, -50]]);
    gold(ctx, -12, -104, 12, -50, 3.5);
    if (!back) slot(ctx, -4, -92, 8, 26);
  };
  const ears = (ctx: C2D) => {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * 58, -10, 15, 0, Math.PI * 2);
      gold(ctx, s * 58 - 15, -25, s * 58 + 15, 5);
      ctx.beginPath();
      ctx.arc(s * 58, -10, 7, 0, Math.PI * 2);
      fillLine(ctx, rgba(s < 0 ? OM_CYAN : OM_MAG), INK, 2);
    }
  };
  const visorPath = (ctx: C2D) => poly(ctx, [[-42, -24], [42, -24], [40, -6], [8, 0], [0, 6], [-8, 0], [-40, -6]]);
  add('headF', -92, -108, 92, 58, (ctx) => {
    crest(ctx);
    ears(ctx);
    helmPath(ctx);
    white(ctx, -58, -78, 58, 50);
    // The brow and the visor under it (its glow is a part over it).
    poly(ctx, [[-50, -30], [50, -30], [46, -2], [10, 6], [0, 14], [-10, 6], [-46, -2]]);
    fillLine(ctx, '#080a18', INK, 3);
    ctx.fillStyle = lgrad(ctx, -46, 0, 46, 0, [[0, OM_CYAN], [0.5, [255, 255, 255]], [1, OM_MAG]]);
    visorPath(ctx);
    ctx.fill();
    trim(ctx, [[-52, -32], [0, -40], [52, -32]], 4);
    // Cheek plates and the mouth grille.
    for (const s of [-1, 1]) {
      poly(ctx, [[s * 54, 0], [s * 44, 30], [s * 24, 46], [s * 20, 20]]);
      gold(ctx, -54, 0, 54, 46, 3);
    }
    rr(ctx, -16, 18, 32, 28, 6);
    fillLine(ctx, rgba(DEEP), INK, 3);
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = rgba(shade(FRAME, 0.4));
      ctx.fillRect(-12, 22 + k * 6, 24, 3);
    }
    seam(ctx, -40, -46, -30, -34);
    seam(ctx, 40, -46, 30, -34);
  });
  // The visor's light (pale, coloured in the rig).
  add('visor', -60, -40, 60, 20, (ctx) => {
    glow(ctx, 0, -10, 58, [255, 255, 255], 0.45);
    visorPath(ctx);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();
  });
  // The helm wrecked: crest snapped, the visor smashed into a dark, sparking hole, the faceplate cracked.
  const wreckFace = (ctx: C2D) => {
    poly(ctx, [[-46, -30], [-10, -42], [18, -26], [44, -36], [40, 4], [16, 24], [-6, 14], [-30, 26], [-44, 2]]);
    fillLine(ctx, '#05060e', INK, 3);
    ctx.save();
    ctx.clip();
    glow(ctx, 0, -6, 46, hex('#ff7a2a'), 0.7);
    glow(ctx, -14, -10, 18, hex('#ffe08a'), 0.8);
    ctx.restore();
    wires(ctx, 4, 6, 4, 34);
    cracks(ctx, 20, -20, 70, 4, 1.3);
    cracks(ctx, -30, 10, 60, 3, 4.1);
  };
  add('headXF', -92, -108, 92, 58, (ctx) => {
    for (const s of [-1, 1]) {
      poly(ctx, [[s * 20, -52], [s * (s < 0 ? 62 : 86), s < 0 ? -78 : -96], [s * 60, -62], [s * 50, -40]]);
      gold(ctx, -90, -96, 90, -40, 3.5);
    }
    poly(ctx, [[-12, -60], [-4, -76], [8, -70], [12, -60], [0, -50]]);
    gold(ctx, -12, -76, 12, -50, 3.5);
    ears(ctx);
    helmPath(ctx);
    white(ctx, -58, -78, 58, 50, shade(OM_WHITE, -0.25));
    wreckFace(ctx);
  });

  // A pauldron (its right; mirrored for the left), from the front or the back: lames under a great dome.
  const pauldron = (ctx: C2D, back: boolean) => {
    for (let k = 2; k >= 1; k--) {
      const y = 18 + k * 16;
      ctx.beginPath();
      ctx.moveTo(-52, y - 14);
      ctx.quadraticCurveTo(10, y + 20, 70, y - 6);
      ctx.lineTo(66, y + 12);
      ctx.quadraticCurveTo(8, y + 36, -48, y + 6);
      ctx.closePath();
      white(ctx, -52, y - 14, 70, y + 36, shade(OM_WHITE, -0.08 * k));
      trim(ctx, [[-46, y + 4], [8, y + 30], [64, y + 10]], 3.5);
    }
    ctx.beginPath();
    ctx.moveTo(-60, 22);
    ctx.quadraticCurveTo(-56, -40, 6, -58);
    ctx.quadraticCurveTo(66, -60, 74, -2);
    ctx.lineTo(72, 22);
    ctx.quadraticCurveTo(8, 48, -60, 22);
    ctx.closePath();
    white(ctx, -60, -60, 74, 48);
    trim(ctx, [[-56, 18], [8, 42], [70, 18]], 6);
    ctx.beginPath();
    ctx.moveTo(-34, -30);
    ctx.quadraticCurveTo(14, -58, 56, -30);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.strokeStyle = rgba(OM_GOLD);
    ctx.lineWidth = 5;
    ctx.stroke();
    if (!back) slot(ctx, -10, -8, 50, 10, OM_MAG);
    else grille(ctx, 0, -14, 40, 22, 3);
    rivets(ctx, -44, 6, 60, 6, 5, 2.8);
  };
  add('pauldron', -68, -66, 82, 92, (ctx) => pauldron(ctx, false));
  add('pauldronB', -68, -66, 82, 92, (ctx) => pauldron(ctx, true));

  // A missile pod (on a shoulder behind the pauldron's dome): three tubes, warheads in them.
  add('pod', -42, -28, 42, 26, (ctx) => {
    rr(ctx, -38, -22, 76, 44, 8);
    frame(ctx, -38, -22, 38, 22, LW);
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.arc(k * 23, -2, 10, 0, Math.PI * 2);
      fillLine(ctx, '#05060e', INK, 3);
      ctx.beginPath();
      ctx.arc(k * 23, -2, 6, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, k * 23 - 2, -4, 0, 7, [[0, [255, 240, 200]], [0.5, OM_GOLD], [1, GOLD_D]]), INK, 1.5);
    }
    rr(ctx, -36, 12, 72, 8, 3);
    fillLine(ctx, rgba(shade(FRAME, -0.3)), INK, 2);
  });
  // Its hatch (hinged at the top edge).
  add('lid', -42, -4, 42, 40, (ctx) => {
    chamfer(ctx, -40, 0, 80, 34, 10);
    white(ctx, -40, 0, 40, 34);
    trim(ctx, [[-30, 26], [30, 26]], 4);
    rivets(ctx, -30, 8, 30, 8, 4, 2.4);
    seam(ctx, 0, 6, 0, 20);
  });

  // Arms from the front (the forearms reach forward, at us, foreshortened).
  add('upperF', -36, -18, 36, OM_LIMB.upperF + 26, (ctx) => {
    limb(ctx, OM_LIMB.upperF, 50, 58, { band: OM_LIMB.upperF - 16 });
    joint(ctx, 0, OM_LIMB.upperF, 22);
  });
  add('foreF', -46, -12, 46, OM_LIMB.foreF + 14, (ctx) => {
    limb(ctx, OM_LIMB.foreF, 68, 82);
    slot(ctx, -24, 10, 48, 9);
    rivets(ctx, -30, OM_LIMB.foreF - 8, 30, OM_LIMB.foreF - 8, 4, 2.6);
  });
  // A gauntlet from the front: the gold wrist cuff with its energy cells (the weak spot), the palm emitter facing us,
  // heavy fingers curled round it, the thumb inside.
  const cuff = (ctx: C2D, y: number, wd: number) => {
    rr(ctx, -wd / 2, y - 14, wd, 28, 12);
    gold(ctx, -wd / 2, y - 14, wd / 2, y + 14, LW);
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.arc(k * wd * 0.3, y, 7, 0, Math.PI * 2);
      fillLine(ctx, '#0a0c1c', INK, 2);
      glow(ctx, k * wd * 0.3, y, 10, OM_CYAN, 0.9);
      ctx.beginPath();
      ctx.arc(k * wd * 0.3, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#e8fdff';
      ctx.fill();
    }
  };
  const fingersF = (ctx: C2D, y: number) => {
    for (let k = 0; k < 4; k++) {
      const x = -30 + k * 20;
      rr(ctx, x - 9, y, 18, 30 - Math.abs(k - 1.5) * 4, 7);
      white(ctx, x - 9, y, x + 9, y + 30);
      seam(ctx, x - 6, y + 12, x + 6, y + 12);
    }
  };
  add('handF', -62, -56, 62, 66, (ctx) => {
    fingersF(ctx, 26);
    rr(ctx, -56, -4, 22, 40, 9);
    white(ctx, -56, -4, -34, 36);
    chamfer(ctx, -42, -24, 84, 58, 14);
    white(ctx, -42, -24, 42, 34);
    ctx.beginPath();
    ctx.arc(0, 6, 22, 0, Math.PI * 2);
    gold(ctx, -22, -16, 22, 28, LW);
    ctx.beginPath();
    ctx.arc(0, 6, 15, 0, Math.PI * 2);
    fillLine(ctx, '#070a18', INK, 3);
    glow(ctx, 0, 6, 20, OM_CYAN, 0.9);
    ctx.beginPath();
    ctx.arc(0, 6, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#eaffff';
    ctx.fill();
    cuff(ctx, -34, 92);
  });
  // A gauntlet from behind: the armoured knuckles, the cuff.
  add('handB', -62, -56, 62, 66, (ctx) => {
    fingersF(ctx, 22);
    rr(ctx, 34, -4, 22, 40, 9);
    white(ctx, 34, -4, 56, 36);
    chamfer(ctx, -42, -24, 84, 58, 14);
    white(ctx, -42, -24, 42, 34, shade(OM_WHITE, -0.06));
    for (let k = 0; k < 4; k++) {
      rr(ctx, -34 + k * 18, 18, 14, 12, 4);
      gold(ctx, -34 + k * 18, 18, -20 + k * 18, 30, 2.5);
    }
    poly(ctx, [[-26, -12], [26, -12], [20, 10], [-20, 10]]);
    white(ctx, -26, -12, 26, 10, shade(OM_WHITE, 0.1), 3);
    seam(ctx, 0, -10, 0, 8);
    cuff(ctx, -34, 92);
  });

  // ---------------------------------------------------------------- legs from the front (and their backs)
  add('thighF', -42, -24, 42, OM_LIMB.thighF + 14, (ctx) => {
    limb(ctx, OM_LIMB.thighF, 66, 60, { band: 14, slots: true });
  });
  add('shinF', -50, -12, 50, OM_LIMB.shinF + 10, (ctx) => {
    limb(ctx, OM_LIMB.shinF, 70, 88, { pistons: true, band: OM_LIMB.shinF - 22 });
    poly(ctx, [[-22, 30], [22, 30], [14, 62], [-14, 62]]);
    gold(ctx, -22, 30, 22, 62, 3);
    slot(ctx, -4, 36, 8, 20);
  });
  add('shinB', -50, -12, 50, OM_LIMB.shinF + 10, (ctx) => {
    limb(ctx, OM_LIMB.shinF, 70, 84, { pistons: true, band: OM_LIMB.shinF - 22, tone: shade(OM_WHITE, -0.06) });
    rr(ctx, -12, 16, 24, 60, 8);
    frame(ctx, -12, 16, 12, 76);
    rr(ctx, -6, 26, 12, 44, 5);
    fillLine(ctx, lgrad(ctx, -6, 0, 6, 0, [[0, [244, 247, 255]], [1, [110, 118, 150]]]), INK, 2);
    grille(ctx, -30, 24, 14, 36, 4);
    grille(ctx, 16, 24, 14, 36, 4);
  });
  // A knee guard from the front: armour flaps round a big gold-ringed cell (the weak spot).
  add('kneeF', -48, -46, 48, 46, (ctx) => {
    for (const s of [-1, 1]) {
      poly(ctx, [[s * 14, -40], [s * 44, -26], [s * 44, 16], [s * 20, 40]]);
      white(ctx, -44, -40, 44, 40);
    }
    cell(ctx, 0, 0, 30);
  });
  // The back of a knee: the joint's frame, cables, a gold-ringed cell (still a target).
  add('kneeB', -48, -46, 48, 46, (ctx) => {
    rr(ctx, -38, -30, 76, 60, 18);
    frame(ctx, -38, -30, 38, 30, LW);
    for (const s of [-1, 1]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(s * 30, -30);
      ctx.quadraticCurveTo(s * 40, 0, s * 26, 32);
      ctx.stroke();
      ctx.strokeStyle = rgba(s < 0 ? OM_CYAN : OM_MAG);
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    cell(ctx, 0, 0, 24);
  });
  // A foot from the front (toe caps over a wide sole) or the back (the heel), its ankle joint behind.
  const footFront = (ctx: C2D, back: boolean) => {
    joint(ctx, 0, 0, 24);
    rr(ctx, -70, 22, 140, 22, 8);
    frame(ctx, -70, 22, 70, 44, LW);
    if (!back) {
      poly(ctx, [[-50, 16], [-34, -14], [34, -14], [50, 16], [0, 26]]);
      white(ctx, -50, -14, 50, 26);
      slot(ctx, -18, -4, 36, 8);
      for (let k = -1; k <= 1; k++) {
        chamfer(ctx, k * 44 - 20, 12, 40, 28, 8);
        white(ctx, k * 44 - 20, 12, k * 44 + 20, 40);
        trim(ctx, [[k * 44 - 14, 34], [k * 44 + 14, 34]], 3);
      }
    } else {
      chamfer(ctx, -54, -10, 108, 46, 14);
      white(ctx, -54, -10, 54, 36, shade(OM_WHITE, -0.06));
      grille(ctx, -26, 2, 52, 18, 3);
      trim(ctx, [[-46, 30], [46, 30]], 4);
    }
    rivets(ctx, -60, 40, 60, 40, 6, 2.4);
  };
  add('footF', -76, -28, 76, 50, (ctx) => footFront(ctx, false));
  add('footB', -76, -28, 76, 50, (ctx) => footFront(ctx, true));

  // ---------------------------------------------------------------- the back
  add('torsoB', -170, -305, 170, -40, (ctx) => {
    rr(ctx, -82, -168, 164, 72, 16);
    frame(ctx, -82, -168, 82, -96);
    for (const s of [-1, 1]) joint(ctx, s * 72, -92, 26);
    poly(ctx, [[-104, -122], [104, -122], [112, -86], [76, -62], [-76, -62], [-112, -86]]);
    white(ctx, -112, -122, 112, -62, shade(OM_WHITE, -0.05));
    trim(ctx, [[-104, -118], [104, -118]], 5);
    grille(ctx, -40, -110, 80, 30, 4);
    const chest: Pt[] = [[-74, -292], [74, -292], [152, -266], [156, -206], [100, -140], [-100, -140], [-156, -206], [-152, -266]];
    poly(ctx, chest);
    white(ctx, -156, -292, 156, -140, shade(OM_WHITE, -0.05));
    // The spine: vertebrae down the middle, cable runs, two thruster bells, cooling fins.
    for (const s of [-1, 1]) {
      poly(ctx, [[s * 24, -276], [s * 140, -256], [s * 140, -212], [s * 96, -160], [s * 24, -160]]);
      ctx.strokeStyle = 'rgba(30,36,70,0.5)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      for (let k = 0; k < 4; k++) {
        rr(ctx, s * 104 - 14, -244 + k * 12, 28, 6, 3);
        fillLine(ctx, rgba(shade(FRAME, 0.2)), INK, 1.5);
      }
      ctx.strokeStyle = INK;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(s * 30, -270);
      ctx.quadraticCurveTo(s * 70, -214, s * 40, -146);
      ctx.stroke();
      ctx.strokeStyle = rgba(s < 0 ? OM_CYAN : OM_MAG);
      ctx.lineWidth = 4.5;
      ctx.stroke();
      poly(ctx, [[s * 64 - 22, -212], [s * 64 + 22, -212], [s * 64 + 30, -160], [s * 64 - 30, -160]]);
      frame(ctx, s * 64 - 30, -212, s * 64 + 30, -160, LW);
      ellipse(ctx, s * 64, -160, 30, 10);
      fillLine(ctx, '#05060e', INK, 3);
      glow(ctx, s * 64, -160, 30, OM_CYAN, 0.7);
      trim(ctx, [[s * 64 - 22, -204], [s * 64 + 22, -204]], 4);
    }
    for (let k = 0; k < 7; k++) {
      const y = -282 + k * 20;
      chamfer(ctx, -16, y, 32, 16, 5);
      fillLine(ctx, metal(ctx, k % 2 ? OM_GOLD : shade(FRAME, 0.3), -16, y, 16, y + 16), INK, 2.5);
    }
    rr(ctx, -78, -302, 156, 30, 12);
    frame(ctx, -78, -302, 78, -272);
    trim(ctx, [[-70, -296], [70, -296]], 4);
  });
  add('headB', -92, -108, 92, 66, (ctx) => {
    crest(ctx, true);
    ears(ctx);
    helmPath(ctx);
    white(ctx, -58, -78, 58, 50, shade(OM_WHITE, -0.04));
    poly(ctx, [[-8, -66], [8, -66], [12, 30], [0, 44], [-12, 30]]);
    gold(ctx, -12, -66, 12, 44, 3);
    for (const s of [-1, 1]) {
      grille(ctx, s * 32 - 11, -30, 22, 34, 4);
      seam(ctx, s * 50, -40, s * 46, 20);
      for (let k = 0; k < 2; k++) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(s * (18 + k * 12), 26);
        ctx.quadraticCurveTo(s * (24 + k * 14), 44, s * (20 + k * 12), 58);
        ctx.stroke();
        ctx.strokeStyle = rgba(shade(FRAME, 0.4));
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }
    }
  });
  add('headXB', -92, -108, 92, 58, (ctx) => {
    for (const s of [-1, 1]) {
      poly(ctx, [[s * 20, -52], [s * (s > 0 ? 62 : 86), s > 0 ? -78 : -96], [s * 60, -62], [s * 50, -40]]);
      gold(ctx, -90, -96, 90, -40, 3.5);
    }
    ears(ctx);
    helmPath(ctx);
    white(ctx, -58, -78, 58, 50, shade(OM_WHITE, -0.28));
    poly(ctx, [[-30, -40], [6, -54], [36, -30], [26, 10], [-10, 22], [-34, -4]]);
    fillLine(ctx, '#05060e', INK, 3);
    ctx.save();
    ctx.clip();
    glow(ctx, 0, -14, 40, hex('#ff7a2a'), 0.7);
    ctx.restore();
    wires(ctx, 0, 14, 4, 30);
    cracks(ctx, -10, -10, 70, 5, 2.2);
  });

  // ---------------------------------------------------------------- wings (angel blades on its back)
  // One wing seen from the front or the back (its right; mirrored for the left): three blades fanning up and out from
  // a hinge at (0, 0), gold leading edges, a light slot down each.
  const wing = (ctx: C2D, back: boolean) => {
    const blades: [number, number, number][] = [[1.15, 230, 36], [0.8, 262, 40], [0.45, 200, 32]];
    for (const [a, len, wd] of blades) {
      ctx.save();
      ctx.rotate(a);
      poly(ctx, [[-wd * 0.4, 0], [wd * 0.5, 0], [wd * 0.55, -len * 0.75], [0, -len], [-wd * 0.5, -len * 0.7]]);
      white(ctx, -wd, -len, wd, 0, back ? shade(OM_WHITE, -0.1) : OM_WHITE);
      trim(ctx, [[-wd * 0.42, -4], [-wd * 0.5, -len * 0.7], [0, -len + 2]], 4.5);
      if (!back) slot(ctx, -3, -len * 0.66, 9, len * 0.5);
      else {
        for (let k = 0; k < 3; k++) seam(ctx, -wd * 0.4, -len * (0.25 + k * 0.17), wd * 0.45, -len * (0.25 + k * 0.17) - 4);
        slot(ctx, wd * 0.1, -len * 0.5, 7, len * 0.3, OM_MAG);
      }
      ctx.restore();
    }
    chamfer(ctx, -26, -24, 52, 44, 12);
    fillLine(ctx, metal(ctx, FRAME, -26, -24, 26, 20), INK, LW);
    ctx.beginPath();
    ctx.arc(0, -2, 12, 0, Math.PI * 2);
    gold(ctx, -12, -14, 12, 10, 3);
  };
  add('wingF', -40, -250, 270, 30, (ctx) => wing(ctx, false));
  add('wingB', -40, -250, 270, 30, (ctx) => wing(ctx, true));
  // A wing in profile: the blades sweeping up and back (-x) from the hinge.
  add('wingS', -260, -250, 40, 30, (ctx) => {
    const blades: [number, number, number][] = [[-0.3, 210, 24], [-0.6, 262, 28], [-0.95, 210, 24]];
    for (const [a, len, wd] of blades) {
      ctx.save();
      ctx.rotate(a);
      poly(ctx, [[-wd * 0.5, 0], [wd * 0.5, 0], [wd * 0.3, -len * 0.8], [0, -len], [-wd * 0.4, -len * 0.72]]);
      white(ctx, -wd, -len, wd, 0);
      trim(ctx, [[wd * 0.45, -4], [wd * 0.3, -len * 0.78], [0, -len + 2]], 4);
      slot(ctx, -3, -len * 0.62, 7, len * 0.42);
      ctx.restore();
    }
    chamfer(ctx, -26, -24, 52, 44, 12);
    fillLine(ctx, metal(ctx, FRAME, -26, -24, 26, 20), INK, LW);
    ctx.beginPath();
    ctx.arc(0, -2, 12, 0, Math.PI * 2);
    gold(ctx, -12, -14, 12, 10, 3);
  });

  // ---------------------------------------------------------------- the halo
  // A gold ring with eight lit nodes and fine teeth (they show it turning).
  add('halo', -104, -104, 104, 104, (ctx) => {
    ctx.beginPath();
    ctx.arc(0, 0, 98, 0, Math.PI * 2);
    ctx.arc(0, 0, 82, 0, Math.PI * 2, true);
    gold(ctx, -98, -98, 98, 98, LW);
    ctx.beginPath();
    ctx.arc(0, 0, 90, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(GOLD_D);
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 83, Math.sin(a) * 83);
      ctx.lineTo(Math.cos(a) * 88, Math.sin(a) * 88);
      ctx.stroke();
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const x = Math.cos(a) * 90;
      const y = Math.sin(a) * 90;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + Math.PI / 4);
      chamfer(ctx, -11, -11, 22, 22, 6);
      fillLine(ctx, metal(ctx, OM_WHITE, -11, -11, 11, 11), INK, 3);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      fillLine(ctx, rgba(k % 2 ? OM_MAG : OM_CYAN), INK, 2);
    }
  });
  // The halo's light: a soft ring (white, tinted in the rig).
  add('haloGlow', -128, -128, 128, 128, (ctx) => {
    ctx.fillStyle = radial(ctx, 0, 0, 60, 126, [[0, [255, 255, 255], 0], [0.42, [255, 255, 255], 0.75], [1, [255, 255, 255], 0]]);
    ctx.beginPath();
    ctx.arc(0, 0, 126, 0, Math.PI * 2);
    ctx.fill();
  });

  // ---------------------------------------------------------------- the side (facing +x)
  add('torsoS', -175, -310, 120, -40, (ctx) => {
    // The backpack: a reactor housing on its back, cooling fins, a thruster bell pointing down and back.
    chamfer(ctx, -150, -282, 76, 150, 18);
    white(ctx, -150, -282, -74, -132, shade(OM_WHITE, -0.08));
    for (let k = 0; k < 5; k++) {
      rr(ctx, -162, -262 + k * 22, 22, 12, 4);
      fillLine(ctx, metal(ctx, FRAME, -162, 0, -140, 0), INK, 2);
    }
    poly(ctx, [[-138, -150], [-104, -150], [-96, -108], [-150, -108]]);
    frame(ctx, -150, -150, -96, -108, LW);
    ellipse(ctx, -123, -108, 27, 8);
    fillLine(ctx, '#05060e', INK, 3);
    glow(ctx, -123, -108, 26, OM_CYAN, 0.7);
    // Abdomen and pelvis.
    rr(ctx, -70, -170, 120, 72, 16);
    frame(ctx, -70, -170, 50, -98);
    for (let k = 0; k < 4; k++) {
      rr(ctx, -60, -160 + k * 15, 104, 10, 5);
      fillLine(ctx, metal(ctx, shade(FRAME, 0.35), -60, 0, 44, 0), INK, 2);
    }
    poly(ctx, [[-84, -124], [70, -124], [82, -90], [52, -60], [-66, -60], [-90, -92]]);
    white(ctx, -90, -124, 82, -60);
    trim(ctx, [[-80, -120], [68, -120]], 5);
    poly(ctx, [[56, -114], [84, -96], [62, -64], [44, -70]]);
    gold(ctx, 44, -114, 84, -64, 3);
    // The chest in profile, deep and thrust forward, the reactor's edge glowing at its front.
    poly(ctx, [[-96, -292], [30, -296], [78, -270], [100, -226], [96, -186], [66, -142], [-74, -140], [-104, -196]]);
    white(ctx, -104, -296, 100, -140);
    poly(ctx, [[86, -224], [100, -222], [96, -170], [80, -164]]);
    gold(ctx, 80, -224, 100, -164, 3);
    slot(ctx, 86, -214, 8, 40);
    trim(ctx, [[-90, -262], [20, -270], [74, -250]], 6);
    trim(ctx, [[-70, -144], [60, -146]], 4);
    grille(ctx, -10, -232, 54, 30, 4);
    slot(ctx, -70, -214, 50, 10);
    seam(ctx, -40, -190, 60, -196);
    seam(ctx, 10, -282, 30, -150);
    rivets(ctx, -80, -176, 50, -180, 6, 2.6);
    rr(ctx, -60, -306, 104, 28, 12);
    frame(ctx, -60, -306, 44, -278);
  });
  // The helm in profile (facing +x): crest blades swept back, the visor wrapping its face, the jaw, an ear emitter.
  const helmS = (ctx: C2D) => {
    ctx.beginPath();
    ctx.moveTo(-50, -44);
    ctx.quadraticCurveTo(-10, -80, 36, -58);
    ctx.lineTo(56, -24);
    ctx.lineTo(60, 4);
    ctx.lineTo(48, 30);
    ctx.lineTo(24, 50);
    ctx.lineTo(-30, 50);
    ctx.lineTo(-52, 20);
    ctx.closePath();
  };
  const visorSPath = (ctx: C2D) => poly(ctx, [[12, -26], [54, -22], [56, -8], [20, -4], [10, -10]]);
  add('headS', -100, -114, 70, 58, (ctx) => {
    poly(ctx, [[10, -60], [-60, -102], [-40, -70], [-30, -46]]);
    gold(ctx, -60, -102, 10, -46, 3.5);
    poly(ctx, [[30, -54], [-20, -110], [-6, -64]]);
    gold(ctx, -20, -110, 30, -54, 3.5);
    poly(ctx, [[-30, -30], [-96, -50], [-70, -18], [-40, -6]]);
    gold(ctx, -96, -50, -30, -6, 3.5);
    helmS(ctx);
    white(ctx, -52, -80, 60, 50);
    poly(ctx, [[8, -30], [56, -26], [60, -4], [20, 2], [6, -8]]);
    fillLine(ctx, '#080a18', INK, 3);
    ctx.fillStyle = lgrad(ctx, 0, 0, 60, 0, [[0, OM_MAG], [1, [255, 255, 255]]]);
    visorSPath(ctx);
    ctx.fill();
    trim(ctx, [[4, -36], [52, -32]], 4);
    poly(ctx, [[30, 10], [56, 10], [46, 32], [24, 46]]);
    gold(ctx, 24, 10, 56, 46, 3);
    ctx.beginPath();
    ctx.arc(-14, -4, 18, 0, Math.PI * 2);
    gold(ctx, -32, -22, 4, 14);
    ctx.beginPath();
    ctx.arc(-14, -4, 9, 0, Math.PI * 2);
    fillLine(ctx, rgba(OM_MAG), INK, 2);
    grille(ctx, -46, 10, 16, 30, 3);
    seam(ctx, -30, -50, 20, -46);
  });
  add('visorS', -10, -50, 80, 26, (ctx) => {
    glow(ctx, 36, -14, 40, [255, 255, 255], 0.45);
    visorSPath(ctx);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();
  });
  add('headXS', -100, -114, 70, 58, (ctx) => {
    poly(ctx, [[10, -60], [-40, -86], [-30, -60], [-30, -46]]);
    gold(ctx, -40, -86, 10, -46, 3.5);
    poly(ctx, [[-30, -30], [-96, -50], [-70, -18], [-40, -6]]);
    gold(ctx, -96, -50, -30, -6, 3.5);
    helmS(ctx);
    white(ctx, -52, -80, 60, 50, shade(OM_WHITE, -0.25));
    poly(ctx, [[-6, -40], [40, -50], [62, -14], [52, 18], [20, 14], [0, 24], [-12, -8]]);
    fillLine(ctx, '#05060e', INK, 3);
    ctx.save();
    ctx.clip();
    glow(ctx, 26, -10, 40, hex('#ff7a2a'), 0.75);
    glow(ctx, 30, -16, 14, hex('#ffe08a'), 0.8);
    ctx.restore();
    wires(ctx, 30, 10, 3, 30);
    cracks(ctx, -20, -20, 60, 4, 3.3);
  });
  // A pauldron in profile: a great dome over the shoulder, lames under it, a light strip along it.
  add('pauldronS', -80, -70, 80, 84, (ctx) => {
    for (let k = 2; k >= 1; k--) {
      const y = 16 + k * 16;
      ctx.beginPath();
      ctx.moveTo(-62, y - 8);
      ctx.quadraticCurveTo(0, y + 20, 62, y - 8);
      ctx.lineTo(58, y + 12);
      ctx.quadraticCurveTo(0, y + 38, -58, y + 12);
      ctx.closePath();
      white(ctx, -62, y - 8, 62, y + 38, shade(OM_WHITE, -0.08 * k));
      trim(ctx, [[-54, y + 6], [0, y + 30], [54, y + 6]], 3.5);
    }
    ctx.beginPath();
    ctx.moveTo(-72, 20);
    ctx.quadraticCurveTo(-70, -50, 0, -62);
    ctx.quadraticCurveTo(70, -50, 72, 20);
    ctx.quadraticCurveTo(0, 46, -72, 20);
    ctx.closePath();
    white(ctx, -72, -62, 72, 46);
    trim(ctx, [[-68, 16], [0, 40], [68, 16]], 6);
    ctx.beginPath();
    ctx.moveTo(-40, -36);
    ctx.quadraticCurveTo(0, -64, 40, -36);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.strokeStyle = rgba(OM_GOLD);
    ctx.lineWidth = 5;
    ctx.stroke();
    slot(ctx, -30, -10, 60, 10, OM_MAG);
    rivets(ctx, -56, 4, 56, 4, 6, 2.8);
  });
  // Limbs in profile, drawn along +x from their joint.
  const limbX = (ctx: C2D, fn: () => void) => {
    ctx.save();
    ctx.rotate(-Math.PI / 2);
    fn();
    ctx.restore();
  };
  add('upperS', -28, -36, OM_LIMB.upperS + 28, 36, (ctx) => {
    limbX(ctx, () => limb(ctx, OM_LIMB.upperS, 50, 56, { band: OM_LIMB.upperS - 20, slots: true }));
    joint(ctx, 0, 0, 24);
    joint(ctx, OM_LIMB.upperS, 0, 22);
  });
  add('foreS', -16, -46, OM_LIMB.foreS + 14, 46, (ctx) => {
    limbX(ctx, () => limb(ctx, OM_LIMB.foreS, 56, 76, { pistons: true }));
    slot(ctx, 50, -5, 80, 10);
    rivets(ctx, 24, -26, 24, 26, 3, 2.6);
  });
  // The gauntlet in profile: the cuff (weak spot), a heavy hand, fingers curled, the palm emitter facing forward.
  add('handS', -34, -50, 82, 50, (ctx) => {
    for (let k = 0; k < 3; k++) {
      rr(ctx, 30, -30 + k * 20, 38, 18, 8);
      white(ctx, 30, -30 + k * 20, 68, -12 + k * 20, shade(OM_WHITE, -0.05 * k));
    }
    chamfer(ctx, 6, -34, 50, 68, 14);
    white(ctx, 6, -34, 56, 34);
    rr(ctx, 46, -24, 22, 48, 8);
    gold(ctx, 46, -24, 68, 24, 3);
    ellipse(ctx, 66, 0, 9, 18);
    fillLine(ctx, '#070a18', INK, 3);
    glow(ctx, 68, 0, 18, OM_CYAN, 0.9);
    ellipse(ctx, 68, 0, 4, 10);
    ctx.fillStyle = '#eaffff';
    ctx.fill();
    rr(ctx, -22, -40, 32, 80, 12);
    gold(ctx, -22, -40, 10, 40, LW);
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.arc(-6, k * 22, 7, 0, Math.PI * 2);
      fillLine(ctx, '#0a0c1c', INK, 2);
      glow(ctx, -6, k * 22, 10, OM_CYAN, 0.9);
      ctx.beginPath();
      ctx.arc(-6, k * 22, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#e8fdff';
      ctx.fill();
    }
  });
  add('thighS', -42, -24, 42, OM_LIMB.thighS + 14, (ctx) => {
    limb(ctx, OM_LIMB.thighS, 66, 60, { band: 12, slots: true });
  });
  add('shinS', -46, -12, 46, OM_LIMB.shinS + 10, (ctx) => {
    limb(ctx, OM_LIMB.shinS, 66, 76, { pistons: true, band: OM_LIMB.shinS - 22 });
  });
  // The knee in profile: a domed guard facing forward round the cell.
  add('kneeS', -40, -46, 52, 46, (ctx) => {
    poly(ctx, [[-30, -34], [14, -40], [44, -12], [40, 22], [10, 40], [-30, 30]]);
    white(ctx, -30, -40, 44, 40);
    cell(ctx, 10, 0, 27);
  });
  // A foot in profile: heel behind, the toe cap ahead (+x), the ankle joint above.
  add('footS', -72, -30, 98, 50, (ctx) => {
    joint(ctx, 0, 0, 24);
    rr(ctx, -66, 24, 160, 20, 8);
    frame(ctx, -66, 24, 94, 44, LW);
    chamfer(ctx, -62, -8, 72, 38, 12);
    white(ctx, -62, -8, 10, 30, shade(OM_WHITE, -0.06));
    poly(ctx, [[-4, -16], [44, -10], [90, 14], [92, 30], [-4, 30]]);
    white(ctx, -4, -16, 92, 30);
    for (let k = 0; k < 3; k++) seam(ctx, 30 + k * 18, -4 + k * 6, 34 + k * 18, 28);
    trim(ctx, [[8, 24], [86, 24]], 3.5);
    slot(ctx, 4, -2, 30, 8);
    rivets(ctx, -56, 38, 84, 38, 7, 2.4);
  });

  // ---------------------------------------------------------------- wrecks, second legs, the grab arm, the missile
  // A weak spot destroyed: a torn crater, hot edges, broken plates, wires hanging out.
  add('wreck', -46, -46, 46, 56, (ctx) => {
    poly(ctx, [[-36, -18], [-20, -38], [4, -30], [22, -40], [38, -14], [30, 8], [40, 28], [12, 34], [-6, 26], [-30, 34], [-40, 8]]);
    fillLine(ctx, metal(ctx, shade(FRAME, -0.2), -40, -40, 40, 34), INK, 3.5);
    poly(ctx, [[-24, -12], [-8, -24], [16, -18], [24, 2], [12, 20], [-14, 18], [-26, 4]]);
    fillLine(ctx, '#05060e', INK, 3);
    ctx.save();
    ctx.clip();
    glow(ctx, 0, 0, 30, hex('#ff6a1a'), 0.8);
    glow(ctx, -2, -2, 12, hex('#ffe08a'), 0.9);
    ctx.restore();
    poly(ctx, [[-40, -6], [-30, -30], [-22, -26], [-30, -4]]);
    gold(ctx, -40, -30, -22, -4, 2.5);
    poly(ctx, [[28, 14], [42, 22], [36, 34], [24, 26]]);
    gold(ctx, 24, 14, 42, 34, 2.5);
    wires(ctx, 4, 14, 3, 26);
  });
  // Its second lower legs (both knees down): sleek gunmetal blades with magenta-lit rams and a three-toed claw foot.
  const leg2 = (ctx: C2D, side: boolean) => {
    const L = OM_LIMB.shin2;
    rr(ctx, -26, -6, 52, L - 20, 14);
    fillLine(ctx, metal(ctx, shade(FRAME, 0.15), -26, -6, 26, L), INK, LW);
    for (const s of [-1, 1]) {
      rr(ctx, s * 24 - 6, 12, 12, L - 50, 5);
      fillLine(ctx, lgrad(ctx, s * 24 - 6, 0, s * 24 + 6, 0, [[0, [255, 220, 240]], [0.5, OM_MAG], [1, shade(OM_MAG, -0.4)]]), INK, 2.5);
    }
    poly(ctx, [[-18, 4], [18, 4], [14, L - 40], [-14, L - 40]]);
    white(ctx, -18, 4, 18, L - 40, hex('#ffd6ec'));
    slot(ctx, -4, 20, 8, L - 76, OM_MAG);
    const toes: [number, number][] = side ? [[-40, 0.5], [20, -0.3], [52, -0.6]] : [[-44, 0.45], [0, 0], [44, -0.45]];
    for (const [dx, a] of toes) {
      ctx.save();
      ctx.translate(dx, L - 22);
      ctx.rotate(a);
      poly(ctx, [[-11, -6], [11, -6], [9, 16], [0, 26], [-9, 16]]);
      fillLine(ctx, metal(ctx, OM_GOLD, -11, -6, 11, 26), INK, 3);
      ctx.restore();
    }
    rr(ctx, -40, L - 30, 80, 16, 6);
    frame(ctx, -40, L - 30, 40, L - 14);
    joint(ctx, 0, L - 26, 16);
  };
  add('shin2F', -68, -14, 68, OM_LIMB.shin2 + 14, (ctx) => leg2(ctx, false));
  add('shin2S', -68, -14, 76, OM_LIMB.shin2 + 14, (ctx) => leg2(ctx, true));
  // A telescoping segment of the grab arm (along +x from its back end): a gunmetal tube, a white sleeve, a gold band.
  add('seg', -6, -18, OM_LIMB.seg + 10, 18, (ctx) => {
    rr(ctx, -2, -11, OM_LIMB.seg + 8, 22, 8);
    frame(ctx, -2, -11, OM_LIMB.seg + 6, 11);
    rr(ctx, 4, -15, OM_LIMB.seg - 14, 30, 9);
    white(ctx, 4, -15, OM_LIMB.seg - 10, 15, OM_WHITE, 3);
    rr(ctx, OM_LIMB.seg - 12, -15, 10, 30, 3);
    gold(ctx, OM_LIMB.seg - 12, -15, OM_LIMB.seg - 2, 15, 2.5);
    slot(ctx, 10, -3, OM_LIMB.seg - 26, 6);
  });
  // The claw at its end: a palm block with an eye; its fingers are separate (they open and close).
  add('claw', -10, -34, 60, 34, (ctx) => {
    rr(ctx, -6, -14, 24, 28, 6);
    frame(ctx, -6, -14, 18, 14, 3);
    chamfer(ctx, 10, -28, 44, 56, 14);
    white(ctx, 10, -28, 54, 28);
    trim(ctx, [[14, -22], [14, 22]], 4);
    ctx.beginPath();
    ctx.arc(34, 0, 11, 0, Math.PI * 2);
    fillLine(ctx, '#070a18', INK, 3);
    glow(ctx, 34, 0, 14, OM_MAG, 0.95);
    ctx.beginPath();
    ctx.arc(34, 0, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe6f4';
    ctx.fill();
  });
  add('finger', -12, -16, 66, 24, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-4, -10);
    ctx.lineTo(30, -12);
    ctx.quadraticCurveTo(58, -8, 62, 18);
    ctx.lineTo(50, 10);
    ctx.quadraticCurveTo(40, 2, 28, 6);
    ctx.lineTo(-4, 8);
    ctx.closePath();
    fillLine(ctx, metal(ctx, OM_GOLD, -4, -12, 62, 18), INK, 3);
    joint(ctx, 0, -1, 9);
    seam(ctx, 28, -10, 28, 4);
  });
  // The nuclear missile: a white body, a gold nose, a hazard band, a trefoil, fins (points up; pivot at its tail).
  add('nuke', -24, -98, 24, 4, (ctx) => {
    for (const s of [-1, 1]) {
      poly(ctx, [[s * 8, -26], [s * 22, -4], [s * 22, 2], [s * 8, -6]]);
      fillLine(ctx, metal(ctx, OM_MAG, -22, -26, 22, 2), INK, 2.5);
    }
    rr(ctx, -11, -78, 22, 76, 8);
    white(ctx, -11, -78, 11, -2, OM_WHITE, 3);
    ctx.beginPath();
    ctx.moveTo(-11, -70);
    ctx.quadraticCurveTo(-10, -92, 0, -96);
    ctx.quadraticCurveTo(10, -92, 11, -70);
    ctx.closePath();
    gold(ctx, -11, -96, 11, -70, 3);
    ctx.save();
    rr(ctx, -11, -52, 22, 10, 2);
    ctx.clip();
    ctx.fillStyle = '#ffd23a';
    ctx.fillRect(-12, -52, 24, 10);
    ctx.fillStyle = '#14141e';
    for (let k = -3; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 8, -42);
      ctx.lineTo(k * 8 + 4, -42);
      ctx.lineTo(k * 8 + 14, -52);
      ctx.lineTo(k * 8 + 10, -52);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#14141e';
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.arc(0, -26, 8, a - 0.5, a + 0.5);
      ctx.closePath();
      ctx.fill();
    }
  });
  // A soft glow (white, tinted in the rig) and a debris shard.
  add('glo', -40, -40, 40, 40, (ctx) => glow(ctx, 0, 0, 40, [255, 255, 255], 0.9));
  add('shard', -14, -10, 14, 10, (ctx) => {
    poly(ctx, [[-12, -4], [2, -9], [13, -2], [6, 8], [-8, 7]]);
    fillLine(ctx, metal(ctx, OM_WHITE, -12, -9, 13, 8), INK, 2.5);
  });
  return out;
}
