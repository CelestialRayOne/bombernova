// The Nano Hive (level 120): a colossal amber hive-fortress, 4x4. A honeycomb tower with a great nanite eye turns on a
// heavy octagonal plinth that crawls on insect legs; four tall armoured pillars stand on its corners, each hiding a
// tesla coil; brood hatches crown its dome; five telescoping arms with spinning razor blades fold out of its sides.
// The tower is painted from the front, the back and the side; the plinth, the pillars and the arms are the same from
// every side (they don't turn: the tower does).
import { stripes } from '../paint';
import {
  armour, type C2D, DEEP, ellipse, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba,
  rivet, rivets, rr, seam, shade, softGlow, STEEL,
} from './kit';

export const HV_AMBER: RGB = hex('#ffb02e');
const AMBER_D: RGB = hex('#c46a10');
const COMB: RGB = hex('#3a2410');
export const HV_PINK: RGB = hex('#ff5fc0');
const PINK_L: RGB = hex('#ffd6f0');
const COPPER: RGB = hex('#d9773a');
const CYAN: RGB = hex('#7ff6ff');
const GUN: RGB = hex('#4a4f68');
const BLACK: RGB = [10, 8, 14];

/** The tower's canvas (front and back) and where it stands: its pivot is the middle of its foot. */
export const HV_TW = 260;
export const HV_TH = 320;
const FOOT = 314;
/** The tower's side canvas (wider: the eye's hood and the spine stand out of it). */
export const HV_SW = 300;
/** Where things are on the tower, from its pivot. */
export const HV_EYE = { x: 0, y: 118 - FOOT };
export const HV_MAW = { x: 0, y: 212 - FOOT };
export const HV_TOP = 24 - FOOT;
/** The side view's eye (on the hood's front) and its maw. */
export const HV_EYE_S = { x: 116, y: 118 - FOOT };
/** The crown's hatches and spire, from the crown's pivot (the middle of its collar). */
export const HV_HATCH: readonly { x: number; y: number }[] = [{ x: -62, y: -38 }, { x: 0, y: -58 }, { x: 62, y: -38 }];
export const HV_SPIRE = -94;
/** A pillar's height (feet to the top of its shell) and the coil's toroid (from the feet; the world's bolt starts there). */
export const HV_PILLAR_H = 170;
/** Its door's doorway (px): in the plinth's front, its foot on the plinth's bottom edge. */
export const HV_DOOR = { w: 78, h: 72, foot: 96 } as const;
export const HV_TORUS = -190;

// ---- Brushes ---------------------------------------------------------------------------------------------------

/** A pointy-topped hexagon path. */
function hexPath(ctx: C2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

/** A flat-topped hexagon path. */
function hexFlat(ctx: C2D, x: number, y: number, r: number, sy = 1): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * sy);
  }
  ctx.closePath();
}

interface Cell {
  x: number;
  y: number;
  r: number;
  /** Lit (glowing nanites) and which twinkle group it's in (0..2), or -1 dark. */
  set: number;
}

/** A small deterministic hash 0..1. */
function hash(i: number, j: number, seed: number): number {
  const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** The honeycomb cells of a panel (fully inside the rect). */
function cellsIn(x: number, y: number, w: number, h: number, r: number, seed: number, lit = 0.32): Cell[] {
  const out: Cell[] = [];
  const dx = r * Math.sqrt(3);
  const dy = r * 1.5;
  for (let j = 0; y + r + j * dy <= y + h - r * 0.95; j++) {
    for (let i = 0; ; i++) {
      const cx = x + r * 0.9 + i * dx + (j % 2 ? dx / 2 : 0);
      if (cx > x + w - r * 0.9) break;
      const cy = y + r + j * dy;
      const v = hash(i, j, seed);
      out.push({ x: cx, y: cy, r, set: v < lit ? Math.floor(v * 997) % 3 : -1 });
    }
  }
  return out;
}

/** Paints a honeycomb panel: a dark tray, the cells' walls, the lit ones as rosy sockets (the overlays glow on them). */
function combPanel(ctx: C2D, x: number, y: number, w: number, h: number, cells: Cell[], base: RGB = AMBER_D): void {
  rr(ctx, x - 3, y - 3, w + 6, h + 6, 6);
  fillLine(ctx, rgba(shade(COMB, -0.4)), INK, 3);
  for (const c of cells) {
    hexPath(ctx, c.x, c.y, c.r * 0.96);
    ctx.fillStyle = rgba(shade(base, -0.1));
    ctx.fill();
    hexPath(ctx, c.x, c.y + 0.6, c.r * 0.7);
    ctx.fillStyle = c.set >= 0
      ? radial(ctx, c.x, c.y, 0, c.r, [[0, PINK_L], [0.6, HV_PINK], [1, shade(HV_PINK, -0.45)]])
      : radial(ctx, c.x - c.r * 0.2, c.y - c.r * 0.3, 0, c.r, [[0, shade(COMB, 0.25)], [1, shade(COMB, -0.3)]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,170,0.35)';
    ctx.lineWidth = 1;
    hexPath(ctx, c.x, c.y, c.r * 0.96);
    ctx.stroke();
  }
}

/** The glowing fill of one twinkle group of cells (white, tinted in the rig). */
function combGlow(ctx: C2D, cells: Cell[], set: number): void {
  for (const c of cells) {
    if (c.set !== set) continue;
    glow(ctx, c.x, c.y, c.r * 1.7, [255, 255, 255], 0.35);
    hexPath(ctx, c.x, c.y + 0.6, c.r * 0.7);
    ctx.fillStyle = radial(ctx, c.x, c.y, 0, c.r * 0.8, [[0, [255, 255, 255], 1], [1, [255, 255, 255], 0.6]]);
    ctx.fill();
  }
}

/** Fills the current path with amber armour, lit from the top-left (k: how much light this face gets). */
function amberFill(ctx: C2D, x0: number, y0: number, x1: number, y1: number, k = 0, lw = LW): void {
  fillLine(ctx, metal(ctx, shade(HV_AMBER, k), x0, y0, x1, y1), INK, lw);
}

/** A polygon path. */
function poly(ctx: C2D, pts: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** Hazard stripes in amber and ink, outlined. */
function hazard(ctx: C2D, x: number, y: number, w: number, h: number): void {
  stripes(ctx, x, y, w, h, hex('#ffcf3a'), hex('#1b1420'), 7);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x, y, w, h);
}

/** A ring of hazard stripes (a blade's face). */
function hazardRing(ctx: C2D, x: number, y: number, r0: number, r1: number): void {
  for (let i = 0; i < 16; i++) {
    const a0 = (i / 16) * Math.PI * 2;
    const a1 = a0 + Math.PI / 16;
    ctx.beginPath();
    ctx.arc(x, y, r1, a0, a1);
    ctx.arc(x, y, r0, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = '#1b1420';
    ctx.fill();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  for (const r of [r0, r1]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** A pink lamp with its glow. */
function lamp(ctx: C2D, x: number, y: number, r: number, c: RGB = HV_PINK): void {
  glow(ctx, x, y, r * 2.4, c, 0.55);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.3, y - r * 0.3, 0, r, [[0, [255, 245, 250]], [0.5, c], [1, shade(c, -0.5)]]), INK, 2);
}

/** A slatted vent. */
function vent(ctx: C2D, x: number, y: number, w: number, h: number, ember = HV_PINK): void {
  rr(ctx, x, y, w, h, 4);
  fillLine(ctx, rgba(DEEP), INK, 2.5);
  ctx.save();
  rr(ctx, x, y, w, h, 4);
  ctx.clip();
  glow(ctx, x + w / 2, y + h / 2, Math.max(w, h) * 0.6, ember, 0.5);
  ctx.fillStyle = rgba(shade(GUN, -0.2));
  for (let yy = y + 3; yy < y + h - 1; yy += 5) ctx.fillRect(x + 1, yy, w - 2, 2.5);
  ctx.restore();
}

/** A steel rib (a vertical edge between two faces of a prism). */
function rib(ctx: C2D, x0: number, y0: number, x1: number, y1: number, w: number): void {
  poly(ctx, [[x0 - w / 2, y0], [x0 + w / 2, y0], [x1 + w / 2, y1], [x1 - w / 2, y1]]);
  fillLine(ctx, lgrad(ctx, x0 - w / 2, 0, x0 + w / 2, 0, [[0, shade(GUN, 0.35)], [0.5, GUN], [1, shade(GUN, -0.4)]]), INK, 2.5);
  rivets(ctx, x0, y0 - 14, x1, y1 + 14, 5, 2.2, STEEL);
}

/** A horizontal steel band across the tower between x0..x1 (at y, h tall). */
function band(ctx: C2D, x0: number, x1: number, y: number, h: number): void {
  rr(ctx, x0, y, x1 - x0, h, 3);
  fillLine(ctx, lgrad(ctx, 0, y, 0, y + h, [[0, shade(GUN, 0.45)], [0.5, GUN], [1, shade(GUN, -0.4)]]), INK, 3);
  rivets(ctx, x0 + 8, y + h / 2, x1 - 8, y + h / 2, Math.max(2, Math.round((x1 - x0) / 26)), 2.3, STEEL);
}

// ---- The tower's shapes ----------------------------------------------------------------------------------------

/** Front and back share a silhouette: a tapering hexagonal prism, three faces seen. */
const T_L: readonly (readonly [number, number])[] = [[14, FOOT], [70, FOOT], [80, 24], [34, 24], [3, 168]];
const T_C: readonly (readonly [number, number])[] = [[70, FOOT], [190, FOOT], [180, 24], [80, 24]];
const T_R: readonly (readonly [number, number])[] = [[190, FOOT], [246, FOOT], [257, 168], [226, 24], [180, 24]];

/** The honeycomb panels of each view's tower (shared with the glow overlays, so they line up). */
const CELLS_F = [
  ...cellsIn(30, 52, 40, 226, 8.5, 1),
  ...cellsIn(190, 52, 40, 226, 8.5, 2),
  ...cellsIn(88, 254, 84, 28, 7, 3, 0.55),
];
const CELLS_B = [
  ...cellsIn(30, 52, 40, 226, 8.5, 4),
  ...cellsIn(190, 52, 40, 226, 8.5, 5),
  ...cellsIn(88, 52, 84, 30, 7, 6, 0.55),
];
const CELLS_S = [
  ...cellsIn(66, 52, 76, 226, 8.5, 7),
  ...cellsIn(160, 190, 64, 90, 8.5, 8),
];
/** The back's capacitor tubes. */
const TUBES = [104, 130, 156];

/** The tower's lower hazard band and foot ring, across three faces. */
function towerFoot(ctx: C2D, x0: number, x1: number): void {
  band(ctx, x0 + 2, x1 - 2, 288, 26);
  hazard(ctx, (x0 + x1) / 2 - 50, 294, 100, 12);
}

function towerFront(ctx: C2D): void {
  glow(ctx, 130, 118, 120, HV_PINK, 0.18);
  // Side faces in shadow, the centre face lit.
  poly(ctx, T_L);
  amberFill(ctx, 8, 24, 80, FOOT, -0.22);
  poly(ctx, T_R);
  amberFill(ctx, 180, 24, 252, FOOT, -0.38);
  poly(ctx, T_C);
  amberFill(ctx, 70, 24, 190, FOOT, 0.05);
  combPanel(ctx, 30, 52, 40, 226, cellsIn(30, 52, 40, 226, 8.5, 1));
  combPanel(ctx, 190, 52, 40, 226, cellsIn(190, 52, 40, 226, 8.5, 2), shade(AMBER_D, -0.15));
  // The centre face's plating: seams, a brow over the eye, the maw.
  for (const y of [62, 178, 246]) seam(ctx, 82, y, 178, y);
  combPanel(ctx, 88, 254, 84, 28, cellsIn(88, 254, 84, 28, 7, 3, 0.55));
  // The eye's bezel: a heavy hex ring of steel with bolts.
  hexFlat(ctx, 130, 118, 60);
  fillLine(ctx, metal(ctx, GUN, 70, 58, 190, 178), INK, LW);
  hexFlat(ctx, 130, 118, 49);
  fillLine(ctx, rgba(BLACK), INK, 3);
  glow(ctx, 130, 118, 50, HV_PINK, 0.5);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    rivet(ctx, 130 + Math.cos(a) * 55, 118 + Math.sin(a) * 52, 3, STEEL);
  }
  // The maw: a grille the bots crawl out of, its jaws on either side.
  poly(ctx, [[88, 190], [172, 190], [182, 214], [166, 238], [94, 238], [78, 214]]);
  fillLine(ctx, metal(ctx, GUN, 78, 190, 182, 238), INK, 3.5);
  ctx.save();
  poly(ctx, [[96, 197], [164, 197], [172, 214], [160, 232], [100, 232], [88, 214]]);
  fillLine(ctx, rgba(DEEP), INK, 2.5);
  ctx.clip();
  glow(ctx, 130, 214, 52, HV_PINK, 0.65);
  ctx.fillStyle = rgba(shade(GUN, -0.25));
  for (let x = 92; x < 170; x += 10) ctx.fillRect(x, 196, 4, 40);
  ctx.restore();
  for (const s of [-1, 1]) {
    poly(ctx, [[130 + s * 52, 188], [130 + s * 64, 196], [130 + s * 58, 240], [130 + s * 44, 236]]);
    amberFill(ctx, 70, 188, 190, 240, 0.15, 2.5);
  }
  // Ribs on the prism's edges, the shoulder collar, the foot.
  rib(ctx, 70, FOOT - 26, 80, 30, 9);
  rib(ctx, 190, FOOT - 26, 180, 30, 9);
  band(ctx, 26, 234, 20, 22);
  towerFoot(ctx, 8, 252);
  // Small lamps and vents on the side faces.
  for (const x of [50, 210]) lamp(ctx, x, 40, 4);
  for (const s of [-1, 1]) vent(ctx, 130 + s * 74 - 8, 150, 16, 24);
  // A highlight down the lit face.
  ctx.save();
  poly(ctx, T_C);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  poly(ctx, [[84, 30], [100, 30], [92, FOOT], [76, FOOT]]);
  ctx.fill();
  ctx.restore();
}

function towerBack(ctx: C2D): void {
  glow(ctx, 130, 160, 120, HV_PINK, 0.14);
  poly(ctx, T_L);
  amberFill(ctx, 8, 24, 80, FOOT, -0.3);
  poly(ctx, T_R);
  amberFill(ctx, 180, 24, 252, FOOT, -0.42);
  poly(ctx, T_C);
  amberFill(ctx, 70, 24, 190, FOOT, -0.1);
  combPanel(ctx, 30, 52, 40, 226, cellsIn(30, 52, 40, 226, 8.5, 4));
  combPanel(ctx, 190, 52, 40, 226, cellsIn(190, 52, 40, 226, 8.5, 5), shade(AMBER_D, -0.15));
  combPanel(ctx, 88, 52, 84, 30, cellsIn(88, 52, 84, 30, 7, 6, 0.55));
  // Brood plates: ribbed armour down the back, a reactor behind a round grille, three capacitor tubes.
  for (const y of [94, 248]) seam(ctx, 80, y, 180, y);
  ctx.beginPath();
  ctx.arc(130, 130, 32, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, GUN, 96, 96, 164, 164), INK, LW);
  ctx.beginPath();
  ctx.arc(130, 130, 23, 0, Math.PI * 2);
  fillLine(ctx, rgba(DEEP), INK, 2.5);
  glow(ctx, 130, 130, 26, HV_PINK, 0.8);
  ctx.strokeStyle = rgba(shade(GUN, -0.2));
  ctx.lineWidth = 3;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(130 + Math.cos(a) * 22, 130 + Math.sin(a) * 22);
    ctx.lineTo(130 - Math.cos(a) * 22, 130 - Math.sin(a) * 22);
    ctx.stroke();
  }
  rivet(ctx, 130, 130, 5, STEEL);
  // The tubes in their cradle.
  rr(ctx, 88, 170, 84, 112, 8);
  fillLine(ctx, metal(ctx, GUN, 88, 170, 172, 282), INK, 3.5);
  for (const x of TUBES) {
    rr(ctx, x - 9, 176, 18, 100, 9);
    fillLine(ctx, lgrad(ctx, x - 9, 0, x + 9, 0, [[0, shade(HV_PINK, -0.3)], [0.35, PINK_L], [1, shade(HV_PINK, -0.5)]]), INK, 2.5);
    for (const y of [176, 270]) {
      rr(ctx, x - 11, y - 2, 22, 8, 3);
      fillLine(ctx, rgba(STEEL), INK, 2);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(x - 5, 186, 2.5, 80);
  }
  // Cables down the side faces into the foot.
  for (const s of [-1, 1]) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(130 + s * 48, 100);
    ctx.bezierCurveTo(130 + s * 62, 150, 130 + s * 44, 220, 130 + s * 56, 288);
    ctx.stroke();
    ctx.strokeStyle = rgba(shade(COMB, 0.2));
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = rgba(HV_PINK, 0.8);
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  rib(ctx, 70, FOOT - 26, 80, 30, 9);
  rib(ctx, 190, FOOT - 26, 180, 30, 9);
  band(ctx, 26, 234, 20, 22);
  towerFoot(ctx, 8, 252);
  for (const s of [-1, 1]) vent(ctx, 130 + s * 40 - 9, 104, 18, 26);
}

/** The side canvas's profile: a ridge in the middle (two faces), the eye's hood forward (+x), the spine behind. */
function towerSide(ctx: C2D): void {
  const L: readonly (readonly [number, number])[] = [[44, FOOT], [150, FOOT], [150, 24], [60, 24], [30, 168]];
  const R: readonly (readonly [number, number])[] = [[150, FOOT], [256, FOOT], [270, 168], [240, 24], [150, 24]];
  glow(ctx, 230, 118, 110, HV_PINK, 0.16);
  // The capacitor spine on its back.
  rr(ctx, 16, 150, 34, 132, 10);
  fillLine(ctx, metal(ctx, GUN, 16, 150, 50, 282), INK, 3.5);
  rr(ctx, 22, 160, 14, 112, 7);
  fillLine(ctx, lgrad(ctx, 22, 0, 36, 0, [[0, shade(HV_PINK, -0.3)], [0.4, PINK_L], [1, shade(HV_PINK, -0.5)]]), INK, 2);
  poly(ctx, L);
  amberFill(ctx, 40, 24, 150, FOOT, -0.28);
  poly(ctx, R);
  amberFill(ctx, 150, 24, 260, FOOT, 0.02);
  combPanel(ctx, 66, 52, 76, 226, cellsIn(66, 52, 76, 226, 8.5, 7), shade(AMBER_D, -0.1));
  combPanel(ctx, 160, 190, 64, 90, cellsIn(160, 190, 64, 90, 8.5, 8));
  for (const y of [62, 178]) seam(ctx, 156, y, 238, y);
  // Cable from the spine into the back face.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(33, 150);
  ctx.bezierCurveTo(30, 110, 50, 80, 62, 60);
  ctx.stroke();
  ctx.strokeStyle = rgba(shade(COMB, 0.2));
  ctx.lineWidth = 5;
  ctx.stroke();
  // The eye's hood, standing out of the front face.
  poly(ctx, [[192, 62], [250, 58], [280, 84], [280, 156], [250, 180], [192, 176]]);
  fillLine(ctx, metal(ctx, HV_AMBER, 192, 58, 280, 180), INK, LW);
  const inner: [number, number][] = [[200, 70], [248, 66], [272, 88], [272, 150], [248, 172], [200, 168]];
  poly(ctx, inner);
  fillLine(ctx, radial(ctx, 262, 118, 4, 80, [[0, shade(HV_PINK, -0.35)], [0.4, DEEP], [1, BLACK]]), INK, 3);
  ctx.save();
  poly(ctx, inner);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,95,192,0.35)';
  ctx.lineWidth = 1.5;
  for (const c of cellsIn(196, 62, 80, 112, 8, 13)) {
    hexPath(ctx, c.x, c.y, 7.5);
    ctx.stroke();
  }
  ctx.restore();
  // The socket's mouth, facing forward.
  ellipse(ctx, 266, 118, 12, 44);
  fillLine(ctx, rgba(BLACK), INK, 3);
  glow(ctx, 268, 118, 44, HV_PINK, 0.6);
  // A brow over the hood.
  poly(ctx, [[188, 52], [250, 46], [286, 70], [280, 84], [250, 62], [192, 66]]);
  fillLine(ctx, metal(ctx, shade(HV_AMBER, 0.15), 188, 46, 286, 84), INK, 3.5);
  rivets(ctx, 210, 56, 262, 56, 4, 2.4, STEEL);
  // The maw in profile: a jaw jutting forward under the eye.
  poly(ctx, [[210, 190], [270, 194], [282, 214], [270, 238], [210, 238]]);
  fillLine(ctx, metal(ctx, GUN, 210, 190, 282, 238), INK, 3.5);
  ctx.save();
  poly(ctx, [[248, 198], [268, 200], [276, 214], [266, 232], [248, 232]]);
  fillLine(ctx, rgba(DEEP), INK, 2);
  ctx.clip();
  glow(ctx, 272, 214, 30, HV_PINK, 0.7);
  ctx.restore();
  poly(ctx, [[204, 186], [262, 186], [276, 196], [250, 200], [206, 198]]);
  amberFill(ctx, 204, 186, 276, 200, 0.1, 2.5);
  rib(ctx, 150, FOOT - 26, 150, 30, 10);
  band(ctx, 54, 246, 20, 22);
  towerFoot(ctx, 40, 260);
  vent(ctx, 166, 110, 18, 40);
  lamp(ctx, 100, 40, 4);
}

/** The crown: a honeycomb dome on a collar, three brood hatches' frames round it. */
function crown(ctx: C2D, w: number): void {
  const cx = w / 2;
  ellipse(ctx, cx, 104, 114, 15);
  fillLine(ctx, metal(ctx, GUN, cx - 114, 90, cx + 114, 118), INK, LW);
  ctx.beginPath();
  ctx.ellipse(cx, 102, 104, 86, 0, Math.PI, Math.PI * 2);
  ctx.closePath();
  fillLine(ctx, radial(ctx, cx - 30, 40, 10, 130, [[0, shade(HV_AMBER, 0.35)], [0.5, HV_AMBER], [1, shade(AMBER_D, -0.35)]]), INK, LW);
  // Comb across the dome, fading to its rim.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, 102, 100, 82, 0, Math.PI, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(60,30,8,0.5)';
  ctx.lineWidth = 2;
  for (const c of cellsIn(cx - 104, 14, 208, 90, 11, 9)) {
    hexPath(ctx, c.x, c.y, 10.5);
    ctx.stroke();
    if (c.set === 0) {
      hexPath(ctx, c.x, c.y, 6);
      ctx.fillStyle = rgba(HV_PINK, 0.7);
      ctx.fill();
    }
  }
  ctx.fillStyle = lgrad(ctx, 0, 14, 0, 104, [[0, [255, 255, 255], 0.2], [0.4, [255, 255, 255], 0], [1, [0, 0, 0], 0.3]]);
  ctx.fillRect(0, 0, w, 110);
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(cx, 102, 104, 86, 0, Math.PI, Math.PI * 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = LW;
  ctx.stroke();
  // The hatches' frames.
  for (const h of HV_HATCH) {
    hexFlat(ctx, cx + h.x, 112 + h.y, 23, 0.8);
    fillLine(ctx, metal(ctx, GUN, cx + h.x - 23, 112 + h.y - 18, cx + h.x + 23, 112 + h.y + 18), INK, 3);
  }
  rivets(ctx, cx - 100, 106, cx + 100, 106, 9, 2.4, STEEL);
}

// ---- Parts -----------------------------------------------------------------------------------------------------

export function hiveParts() {
  const { out, add } = partList('bhv');

  add('glow', 128, 128, 0.5, 0.5, (ctx, w, h) => softGlow(ctx, w, h));

  // The tower from the front, the back and the side, and the glowing nanites of each (three twinkle groups).
  add('tower', HV_TW, HV_TH, 0.5, FOOT / HV_TH, (ctx) => towerFront(ctx));
  add('towerB', HV_TW, HV_TH, 0.5, FOOT / HV_TH, (ctx) => towerBack(ctx));
  add('towerS', HV_SW, HV_TH, 0.5, FOOT / HV_TH, (ctx) => towerSide(ctx));
  for (let k = 0; k < 3; k++) {
    add(`cellsF${k}`, HV_TW, HV_TH, 0.5, FOOT / HV_TH, (ctx) => combGlow(ctx, CELLS_F, k));
    add(`cellsB${k}`, HV_TW, HV_TH, 0.5, FOOT / HV_TH, (ctx) => combGlow(ctx, CELLS_B, k));
    add(`cellsS${k}`, HV_SW, HV_TH, 0.5, FOOT / HV_TH, (ctx) => combGlow(ctx, CELLS_S, k));
  }
  // The back's capacitor tubes' glow (white, tinted).
  add('tubes', HV_TW, HV_TH, 0.5, FOOT / HV_TH, (ctx) => {
    for (const x of TUBES) {
      glow(ctx, x, 226, 34, [255, 255, 255], 0.35);
      rr(ctx, x - 6, 180, 12, 92, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
    }
    glow(ctx, 130, 130, 30, [255, 255, 255], 0.9);
  });

  // The eye's iris: a six-bladed aperture round a slit pupil (pale: tinted pink, green or red).
  add('iris', 96, 96, 0.5, 0.5, (ctx) => {
    const c = 48;
    ctx.beginPath();
    ctx.arc(c, c, 42, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 10, c - 12, 2, 44, [[0, [255, 255, 255]], [0.5, [235, 225, 235]], [1, [120, 110, 125]]]), INK, 3);
    ctx.strokeStyle = 'rgba(40,30,50,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 14, c + Math.sin(a) * 14);
      ctx.quadraticCurveTo(c + Math.cos(a + 0.6) * 30, c + Math.sin(a + 0.6) * 30, c + Math.cos(a + 1.1) * 41, c + Math.sin(a + 1.1) * 41);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(c, c, 30, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(40,30,50,0.4)';
    ctx.stroke();
    // The pupil: a tall slit.
    ellipse(ctx, c, c, 7, 20);
    fillLine(ctx, '#140818', INK, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(c - 15, c - 16, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c + 13, c + 14, 3, 0, Math.PI * 2);
    ctx.fill();
  });
  // The eye in profile: a domed lens looking forward (pale, tinted).
  add('eyeS', 40, 96, 0.2, 0.5, (ctx) => {
    ctx.beginPath();
    ctx.ellipse(8, 48, 26, 40, 0, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    fillLine(ctx, radial(ctx, 18, 34, 2, 40, [[0, [255, 255, 255]], [0.6, [225, 215, 228]], [1, [120, 110, 125]]]), INK, 3);
    ellipse(ctx, 26, 48, 4, 13);
    ctx.fillStyle = '#140818';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ellipse(ctx, 18, 30, 3, 7);
    ctx.fill();
  });
  // Armoured brows (the left one; mirrored for the right), hinged at their outer ends, and the lower lid.
  add('brow', 76, 40, 0.08, 0.45, (ctx) => {
    poly(ctx, [[4, 8], [64, 14], [74, 26], [70, 34], [8, 30], [2, 20]]);
    amberFill(ctx, 2, 8, 74, 34, 0.1, 3.5);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    poly(ctx, [[8, 11], [62, 16], [64, 19], [8, 15]]);
    ctx.fill();
    rivets(ctx, 14, 22, 54, 25, 3, 2.4, STEEL);
  });
  add('lidB', 112, 30, 0.5, 0.35, (ctx) => {
    poly(ctx, [[8, 6], [104, 6], [96, 24], [16, 24]]);
    fillLine(ctx, metal(ctx, GUN, 8, 6, 104, 24), INK, 3);
    hazard(ctx, 30, 12, 52, 7);
  });

  // The crown and its brood hatches (the hole glows pale, tinted green when they open), the spire, the stacks.
  add('crown', 240, 120, 0.5, 112 / 120, (ctx, w) => crown(ctx, w));
  add('hatch', 42, 34, 0.5, 0.5, (ctx) => {
    hexFlat(ctx, 21, 17, 19, 0.8);
    fillLine(ctx, radial(ctx, 21, 19, 1, 20, [[0, [255, 255, 255]], [0.5, [190, 190, 190]], [1, [40, 40, 50]]]), INK, 2.5);
  });
  add('hdoor', 46, 40, 0.5, 0.1, (ctx) => {
    hexFlat(ctx, 23, 20, 20, 0.8);
    fillLine(ctx, metal(ctx, HV_AMBER, 3, 4, 43, 36), INK, 3);
    hexFlat(ctx, 23, 20, 11, 0.8);
    ctx.strokeStyle = 'rgba(60,30,8,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
    rivet(ctx, 23, 20, 3, STEEL);
  });
  add('spire', 36, 84, 0.5, 1, (ctx) => {
    poly(ctx, [[12, 84], [24, 84], [20, 18], [16, 18]]);
    fillLine(ctx, metal(ctx, GUN, 12, 18, 24, 84), INK, 2.5);
    for (const [y, r] of [[70, 13], [52, 10], [36, 7]] as const) {
      ellipse(ctx, 18, y, r, r * 0.35);
      fillLine(ctx, metal(ctx, STEEL, 18 - r, y - 4, 18 + r, y + 4), INK, 2);
    }
    lamp(ctx, 18, 12, 7);
  });
  add('stack', 40, 86, 0.5, 1, (ctx) => {
    rr(ctx, 8, 14, 24, 72, 5);
    fillLine(ctx, metal(ctx, GUN, 8, 14, 32, 86), INK, 3);
    hazard(ctx, 9, 52, 22, 8);
    ellipse(ctx, 20, 14, 15, 6);
    fillLine(ctx, metal(ctx, STEEL, 5, 8, 35, 20), INK, 3);
    ellipse(ctx, 20, 13, 9, 3.5);
    fillLine(ctx, rgba(BLACK), INK, 1.5);
    rivets(ctx, 13, 30, 13, 76, 3, 2, STEEL);
  });

  // The plinth the tower turns on: an octagon seen from a little above, its skirt ported for the arms.
  add('plinth', 340, 170, 0.5, 60 / 170, (ctx, w) => {
    const cx = w / 2;
    const top: [number, number][] = [[-150, -20], [-105, -52], [105, -52], [150, -20], [150, 20], [105, 50], [-105, 50], [-150, 20]];
    // The skirt: three faces below the front edges.
    const sk = 44;
    const faces: [number, number, number, number, number][] = [[-150, 20, -105, 50, -0.3], [-105, 50, 105, 50, 0], [105, 50, 150, 20, -0.45]];
    for (const [ax, ay, bx, by, k] of faces) {
      poly(ctx, [[cx + ax, 60 + ay], [cx + bx, 60 + by], [cx + bx, 60 + by + sk], [cx + ax, 60 + ay + sk]]);
      fillLine(ctx, metal(ctx, shade(GUN, k), cx + ax, 60 + ay, cx + bx, 60 + by + sk), INK, LW);
    }
    // Amber armour across the front face, hazard stripes, the arm ports, a lamp strip.
    poly(ctx, [[cx - 105, 112], [cx + 105, 112], [cx + 105, 132], [cx - 105, 132]]);
    amberFill(ctx, cx - 105, 112, cx + 105, 132, 0, 3);
    for (const x of [-48, 48]) {
      rr(ctx, cx + x - 15, 116, 30, 34, 4);
      fillLine(ctx, rgba(DEEP), INK, 2.5);
      glow(ctx, cx + x, 140, 16, HV_PINK, 0.5);
    }
    hazard(ctx, cx - 30, 136, 60, 10);
    for (const s of [-1, 1]) {
      hazard(ctx, cx + s * 128 - 12, 104, 24, 10);
      vent(ctx, cx + s * 80 - 12, 136, 24, 12);
    }
    // The top: a grated deck round the tower's bearing ring.
    poly(ctx, top.map(([x, y]) => [cx + x, 60 + y] as [number, number]));
    fillLine(ctx, lgrad(ctx, 0, 8, 0, 110, [[0, shade(STEEL, 0.15)], [1, shade(STEEL, -0.2)]]), INK, LW);
    ctx.save();
    poly(ctx, top.map(([x, y]) => [cx + x, 60 + y] as [number, number]));
    ctx.clip();
    ctx.strokeStyle = 'rgba(20,20,40,0.35)';
    ctx.lineWidth = 1.5;
    for (const c of cellsIn(cx - 160, 0, 320, 120, 9, 10)) {
      hexFlat(ctx, c.x, c.y, 8, 0.6);
      ctx.stroke();
    }
    ctx.restore();
    ellipse(ctx, cx, 60, 128, 42);
    fillLine(ctx, metal(ctx, GUN, cx - 128, 18, cx + 128, 102), INK, LW);
    ellipse(ctx, cx, 58, 112, 34);
    fillLine(ctx, rgba(shade(GUN, -0.45)), INK, 2.5);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      rivet(ctx, cx + Math.cos(a) * 120, 60 + Math.sin(a) * 38, 2.6, STEEL);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    poly(ctx, [[cx - 104, 10], [cx + 104, 10], [cx + 98, 14], [cx - 98, 14]]);
    ctx.fill();
  });

  // Its door (owner, 2026-12-20: chargers leave through it, one at a time): an armoured frame in the plinth's front,
  // rising a little over its deck, round a doorway (dark; lit green inside while it's open) and two sliding panels.
  add('pdoor', HV_DOOR.w + 28, HV_DOOR.h + 26, 0.5, 1, (ctx, w, h) => {
    const x0 = 14;
    const y0 = 20;
    // The housing over the deck, then the jambs and lintel.
    poly(ctx, [[6, h - 4], [6, 16], [18, 4], [w - 18, 4], [w - 6, 16], [w - 6, h - 4]]);
    fillLine(ctx, metal(ctx, HV_AMBER, 6, 4, w - 6, h), INK, LW);
    rivets(ctx, 12, 22, 12, h - 12, 4, 2.4, STEEL);
    rivets(ctx, w - 12, 22, w - 12, h - 12, 4, 2.4, STEEL);
    hazard(ctx, 24, 7, w - 48, 9);
    // The doorway.
    rr(ctx, x0, y0, HV_DOOR.w, HV_DOOR.h, 4);
    fillLine(ctx, lgrad(ctx, 0, y0, 0, y0 + HV_DOOR.h, [[0, [8, 6, 12]], [1, [34, 22, 30]]]), INK, 3);
    // Its threshold.
    ctx.fillStyle = 'rgba(255,207,58,0.85)';
    ctx.fillRect(x0 + 2, y0 + HV_DOOR.h - 5, HV_DOOR.w - 4, 4);
  });
  add('pdoorLit', HV_DOOR.w, HV_DOOR.h, 0.5, 1, (ctx, w, h) => {
    rr(ctx, 0, 0, w, h, 4);
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, h, [[0, [40, 120, 70]], [0.6, [125, 255, 154]], [1, [210, 255, 220]]]);
    ctx.fill();
  });
  // One sliding panel (the left one; mirrored for the right), anchored on its jamb: it slides into the frame.
  add('pdoorP', HV_DOOR.w / 2, HV_DOOR.h, 0, 1, (ctx, w, h) => {
    ctx.beginPath();
    ctx.rect(1, 1, w - 1, h - 2);
    fillLine(ctx, metal(ctx, GUN, 0, 0, w, h), INK, 2.5);
    stripes(ctx, 4, h - 16, w - 7, 10, hex('#ffcf3a'), hex('#1b1420'), 6);
    for (const y of [14, 30, 46]) {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(4, y, w - 8, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(4, y + 2, w - 8, 2);
    }
    // The seam where the two meet, a light on its edge.
    ctx.fillStyle = 'rgba(10,8,14,0.8)';
    ctx.fillRect(w - 3, 2, 2, h - 4);
    lamp(ctx, w - 8, 8, 3, HV_PINK);
  });

  // A crawler leg under the plinth (facing right; mirrored for the left): hip, armoured thigh, claw.
  add('leg', 72, 84, 0.14, 0.12, (ctx) => {
    poly(ctx, [[8, 4], [50, 24], [46, 40], [4, 18]]);
    fillLine(ctx, metal(ctx, HV_AMBER, 4, 4, 50, 40), INK, 3);
    poly(ctx, [[42, 28], [56, 30], [62, 76], [56, 82], [50, 76]]);
    fillLine(ctx, metal(ctx, GUN, 42, 28, 62, 82), INK, 3);
    ctx.beginPath();
    ctx.arc(48, 32, 8, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, 40, 24, 56, 40), INK, 2.5);
    ctx.beginPath();
    ctx.arc(10, 10, 8, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, 2, 2, 18, 18), INK, 2.5);
    rivet(ctx, 48, 32, 2.5, STEEL);
  });

  // A pillar: a tall armoured hex column on a striped collar, plates between steel ribs, a honeycomb window.
  add('pillar', 104, 196, 0.5, 190 / 196, (ctx) => {
    const col: [number, number][] = [[14, 162], [90, 162], [84, 20], [20, 20]];
    poly(ctx, col);
    amberFill(ctx, 14, 20, 90, 162, 0);
    ctx.save();
    poly(ctx, col);
    ctx.clip();
    // Its three faces: shadowed flanks.
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    poly(ctx, [[14, 162], [32, 162], [34, 20], [20, 20]]);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    poly(ctx, [[72, 162], [90, 162], [84, 20], [70, 20]]);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    poly(ctx, [[36, 20], [44, 20], [42, 162], [34, 162]]);
    ctx.fill();
    ctx.restore();
    for (const [x0, x1] of [[33, 34], [71, 72]] as const) {
      ctx.strokeStyle = 'rgba(40,20,6,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0, 162);
      ctx.lineTo(x1, 20);
      ctx.stroke();
    }
    // Steel ribs between the plates.
    for (const y of [62, 108]) {
      rr(ctx, 12, y, 80, 8, 3);
      fillLine(ctx, lgrad(ctx, 0, y, 0, y + 8, [[0, shade(GUN, 0.45)], [1, shade(GUN, -0.4)]]), INK, 2.5);
      rivets(ctx, 20, y + 4, 84, y + 4, 4, 2, STEEL);
    }
    // The window of nanites, a conduit up its flank, a lamp.
    combPanel(ctx, 38, 74, 28, 30, cellsIn(38, 74, 28, 30, 6.5, 11, 0.6));
    rr(ctx, 76, 28, 6, 30, 3);
    fillLine(ctx, rgba(HV_PINK), INK, 1.5);
    rr(ctx, 76, 118, 6, 38, 3);
    fillLine(ctx, rgba(HV_PINK), INK, 1.5);
    vent(ctx, 40, 28, 24, 26);
    vent(ctx, 40, 116, 24, 34);
    // The collar it stands on.
    poly(ctx, [[4, 190], [100, 190], [92, 158], [12, 158]]);
    fillLine(ctx, metal(ctx, GUN, 4, 158, 100, 190), INK, LW);
    hazard(ctx, 14, 168, 76, 12);
    rivets(ctx, 12, 184, 92, 184, 6, 2.2, STEEL);
  });
  // Its damage: cracks across the plates, glowing hot inside.
  add('pcrack', 104, 196, 0.5, 190 / 196, (ctx) => {
    ctx.scale(1, 0.82);
    const r = (s: number) => hash(s, s * 3, 12);
    const crack = (x: number, y: number, a: number, len: number, seed: number) => {
      const pts: [number, number][] = [[x, y]];
      let cx = x;
      let cy = y;
      for (let k = 0; k < 5; k++) {
        const aa = a + (r(seed + k) - 0.5) * 1.2;
        cx += Math.cos(aa) * (len / 5);
        cy += Math.sin(aa) * (len / 5);
        pts.push([cx, cy]);
      }
      for (const [lw, col] of [[5, 'rgba(10,6,14,0.9)'], [1.8, 'rgba(255,160,60,0.95)']] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.stroke();
      }
    };
    crack(30, 40, 0.9, 46, 1);
    crack(70, 54, 2.3, 40, 2);
    crack(52, 100, 1.4, 50, 3);
    crack(24, 150, 0.4, 44, 4);
    crack(80, 168, 2.6, 36, 5);
    crack(50, 60, -1.7, 30, 6);
  });
  // The pillar's cap: a wide hex crown, a beacon dome, two prongs (the coil's terminals peek out).
  add('pcap', 112, 70, 0.5, 62 / 70, (ctx) => {
    for (const s of [-1, 1]) {
      poly(ctx, [[56 + s * 26, 40], [56 + s * 34, 6], [56 + s * 38, 8], [56 + s * 32, 42]]);
      fillLine(ctx, metal(ctx, COPPER, 56 + s * 26, 6, 56 + s * 38, 42), INK, 2.5);
      ctx.beginPath();
      ctx.arc(56 + s * 36, 6, 4, 0, Math.PI * 2);
      fillLine(ctx, rgba(shade(CYAN, 0.4)), INK, 2);
    }
    poly(ctx, [[10, 46], [102, 46], [94, 62], [18, 62]]);
    fillLine(ctx, metal(ctx, GUN, 10, 46, 102, 62), INK, 3.5);
    hexFlat(ctx, 56, 42, 44, 0.24);
    fillLine(ctx, metal(ctx, HV_AMBER, 12, 32, 100, 52), INK, 3.5);
    ctx.beginPath();
    ctx.ellipse(56, 40, 16, 22, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    fillLine(ctx, radial(ctx, 50, 26, 1, 22, [[0, PINK_L], [0.5, HV_PINK], [1, shade(HV_PINK, -0.5)]]), INK, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ellipse(ctx, 50, 28, 3, 6);
    ctx.fill();
    rivets(ctx, 22, 56, 90, 56, 5, 2, STEEL);
  });
  // A pillar burst open: the collar and the lower shell, torn, its plates peeled back, dark and scorched inside.
  add('stump', 124, 130, 0.5, 124 / 130, (ctx) => {
    const cx = 62;
    // The inside, then the torn shell round it.
    poly(ctx, [[cx - 34, 96], [cx + 34, 96], [cx + 30, 52], [cx - 30, 52]]);
    fillLine(ctx, rgba(BLACK), INK, 3);
    glow(ctx, cx, 64, 34, CYAN, 0.45);
    poly(ctx, [[cx - 38, 96], [cx - 34, 52], [cx - 24, 62], [cx - 14, 46], [cx - 4, 60], [cx - 4, 96]]);
    amberFill(ctx, cx - 38, 46, cx, 96, -0.1, 3);
    poly(ctx, [[cx + 6, 96], [cx + 6, 58], [cx + 16, 48], [cx + 22, 60], [cx + 34, 50], [cx + 38, 96]]);
    amberFill(ctx, cx, 46, cx + 38, 96, -0.35, 3);
    // Petals peeled out and down.
    poly(ctx, [[cx - 36, 64], [cx - 58, 36], [cx - 60, 50], [cx - 44, 80]]);
    amberFill(ctx, cx - 60, 36, cx - 36, 80, 0.15, 3);
    poly(ctx, [[cx + 36, 64], [cx + 56, 28], [cx + 62, 44], [cx + 44, 82]]);
    amberFill(ctx, cx + 36, 28, cx + 62, 82, -0.3, 3);
    poly(ctx, [[cx - 12, 92], [cx + 14, 92], [cx + 20, 112], [cx - 18, 112]]);
    amberFill(ctx, cx - 18, 92, cx + 20, 112, 0.1, 3);
    // Scorch and soot.
    ctx.fillStyle = 'rgba(20,10,10,0.45)';
    for (const [x, y, rr0] of [[cx - 22, 70, 9], [cx + 20, 64, 8], [cx, 88, 7]] as const) {
      ellipse(ctx, x, y, rr0, rr0 * 0.7);
      ctx.fill();
    }
    poly(ctx, [[cx - 58, 124], [cx + 58, 124], [cx + 50, 92], [cx - 50, 92]]);
    fillLine(ctx, metal(ctx, GUN, cx - 58, 92, cx + 58, 124), INK, LW);
    hazard(ctx, cx - 40, 102, 80, 12);
    rivets(ctx, cx - 48, 118, cx + 48, 118, 6, 2.2, STEEL);
  });
  // The tesla coil: copper windings between ceramic discs, up to a chrome toroid and its terminal.
  add('coil', 80, 200, 0.5, 1, (ctx) => {
    const cx = 40;
    rr(ctx, cx - 18, 172, 36, 28, 5);
    fillLine(ctx, metal(ctx, GUN, cx - 18, 172, cx + 18, 200), INK, 3);
    rr(ctx, cx - 11, 56, 22, 120, 4);
    fillLine(ctx, lgrad(ctx, cx - 11, 0, cx + 11, 0, [[0, shade(COPPER, 0.45)], [0.45, COPPER], [1, shade(COPPER, -0.5)]]), INK, 3);
    ctx.strokeStyle = rgba(shade(COPPER, -0.45), 0.8);
    ctx.lineWidth = 1;
    for (let y = 60; y < 174; y += 3) {
      ctx.beginPath();
      ctx.moveTo(cx - 10, y);
      ctx.lineTo(cx + 10, y + 1.5);
      ctx.stroke();
    }
    for (const y of [80, 112, 144, 170]) {
      ellipse(ctx, cx, y, 18, 5);
      fillLine(ctx, lgrad(ctx, cx - 18, 0, cx + 18, 0, [[0, [255, 255, 250]], [0.5, [226, 226, 218]], [1, [140, 140, 150]]]), INK, 2.5);
    }
    // Toroid.
    ellipse(ctx, cx, 46, 36, 14);
    fillLine(ctx, radial(ctx, cx - 12, 38, 2, 40, [[0, [255, 255, 255]], [0.4, shade(STEEL, 0.4)], [1, shade(STEEL, -0.35)]]), INK, 3.5);
    ellipse(ctx, cx, 43, 14, 4.5);
    fillLine(ctx, rgba(shade(STEEL, -0.55)), INK, 2);
    rr(ctx, cx - 3, 22, 6, 22, 3);
    fillLine(ctx, rgba(STEEL), INK, 2);
    ctx.beginPath();
    ctx.arc(cx, 20, 7, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 2, 18, 0, 8, [[0, [255, 255, 255]], [1, CYAN]]), INK, 2.5);
  });
  // A pillar's claw foot.
  add('pfoot', 48, 40, 0.5, 0.15, (ctx) => {
    poly(ctx, [[10, 2], [38, 2], [42, 20], [30, 32], [18, 32], [6, 20]]);
    fillLine(ctx, metal(ctx, GUN, 6, 2, 42, 32), INK, 3);
    for (const x of [16, 32]) {
      poly(ctx, [[x - 6, 26], [x + 6, 26], [x + 2, 38], [x - 2, 38]]);
      fillLine(ctx, rgba(shade(STEEL, 0.2)), INK, 2);
    }
    hazard(ctx, 12, 8, 24, 7);
  });
  // A honeycomb shard (death).
  add('shard', 30, 30, 0.5, 0.5, (ctx) => {
    hexPath(ctx, 15, 15, 12);
    fillLine(ctx, metal(ctx, HV_AMBER, 3, 3, 27, 27), INK, 2.5);
    hexPath(ctx, 15, 15, 6);
    ctx.fillStyle = rgba(COMB);
    ctx.fill();
  });

  // The arms: a telescoping shaft (tiled along it: side-on and from above), a housing, a razor blade and its hub.
  add('armH', 96, 36, 0, 0.5, (ctx) => {
    ctx.fillStyle = lgrad(ctx, 0, 4, 0, 32, [[0, shade(STEEL, 0.55)], [0.35, STEEL], [1, shade(GUN, -0.4)]]);
    ctx.fillRect(0, 5, 96, 26);
    ctx.fillStyle = INK;
    ctx.fillRect(0, 2, 96, 4);
    ctx.fillRect(0, 30, 96, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(0, 9, 96, 2);
    // A collar where one section slides into the next.
    rr(ctx, 70, 0, 20, 36, 4);
    fillLine(ctx, lgrad(ctx, 0, 0, 0, 36, [[0, shade(HV_AMBER, 0.3)], [0.5, HV_AMBER], [1, shade(AMBER_D, -0.4)]]), INK, 3);
    rivet(ctx, 80, 10, 2, STEEL);
    rivet(ctx, 80, 26, 2, STEEL);
    ctx.strokeStyle = rgba(HV_PINK, 0.8);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.lineTo(70, 22);
    ctx.stroke();
  });
  add('armV', 36, 96, 0.5, 0, (ctx) => {
    ctx.fillStyle = lgrad(ctx, 4, 0, 32, 0, [[0, shade(STEEL, 0.55)], [0.35, STEEL], [1, shade(GUN, -0.4)]]);
    ctx.fillRect(5, 0, 26, 96);
    ctx.fillStyle = INK;
    ctx.fillRect(2, 0, 4, 96);
    ctx.fillRect(30, 0, 4, 96);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(9, 0, 2, 96);
    rr(ctx, 0, 70, 36, 20, 4);
    fillLine(ctx, lgrad(ctx, 0, 0, 36, 0, [[0, shade(HV_AMBER, 0.3)], [0.5, HV_AMBER], [1, shade(AMBER_D, -0.4)]]), INK, 3);
    rivet(ctx, 10, 80, 2, STEEL);
    rivet(ctx, 26, 80, 2, STEEL);
    ctx.strokeStyle = rgba(HV_PINK, 0.8);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(22, 70);
    ctx.stroke();
  });
  const housing = (ctx: C2D, horiz: boolean) => {
    // Painted pointing +x, turned for the vertical one.
    if (!horiz) {
      ctx.translate(64, 0);
      ctx.rotate(Math.PI / 2);
    }
    armour(ctx, 6, 8, 88, 48, HV_AMBER, 10, 3.5);
    hazard(ctx, 16, 14, 50, 9);
    vent(ctx, 18, 30, 40, 18);
    rr(ctx, 90, 12, 24, 40, 6);
    fillLine(ctx, metal(ctx, GUN, 90, 12, 114, 52), INK, 3.5);
    rivets(ctx, 102, 18, 102, 46, 3, 2.2, STEEL);
    lamp(ctx, 76, 40, 4.5);
  };
  add('housH', 120, 64, 100 / 120, 0.5, (ctx) => housing(ctx, true));
  add('housV', 64, 120, 0.5, 100 / 120, (ctx) => housing(ctx, false));
  add('blade', 124, 124, 0.5, 0.5, (ctx) => {
    const c = 62;
    // A saw ring of hooked teeth.
    ctx.beginPath();
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = a + (Math.PI * 2) / n;
      ctx.lineTo(c + Math.cos(a) * 46, c + Math.sin(a) * 46);
      ctx.lineTo(c + Math.cos(a + 0.12) * 60, c + Math.sin(a + 0.12) * 60);
      ctx.lineTo(c + Math.cos(b - 0.05) * 47, c + Math.sin(b - 0.05) * 47);
    }
    ctx.closePath();
    fillLine(ctx, radial(ctx, c - 16, c - 16, 6, 64, [[0, [255, 255, 255]], [0.6, shade(STEEL, 0.3)], [1, shade(STEEL, -0.3)]]), INK, 3);
    ctx.beginPath();
    ctx.arc(c, c, 44, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 10, c - 10, 4, 46, [[0, shade(HV_AMBER, 0.3)], [0.7, HV_AMBER], [1, shade(AMBER_D, -0.3)]]), INK, 3);
    hazardRing(ctx, c, c, 36, 42);
    // Three curved razors across the disc, edged in hot red.
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-6, -10);
      ctx.quadraticCurveTo(24, -22, 44, -4);
      ctx.quadraticCurveTo(26, -6, 8, 8);
      ctx.closePath();
      fillLine(ctx, lgrad(ctx, 0, -20, 0, 8, [[0, [255, 255, 255]], [0.5, shade(STEEL, 0.35)], [1, STEEL]]), INK, 2.5);
      ctx.strokeStyle = 'rgba(255,90,58,0.95)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -11);
      ctx.quadraticCurveTo(24, -22, 43, -5);
      ctx.stroke();
      ctx.restore();
    }
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 1;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * 30, c + Math.sin(a) * 30, 5, 0, Math.PI * 2);
      fillLine(ctx, rgba(BLACK), INK, 2);
    }
  });
  add('hub', 46, 46, 0.5, 0.5, (ctx) => {
    hexFlat(ctx, 23, 23, 19);
    fillLine(ctx, metal(ctx, HV_AMBER, 4, 4, 42, 42), INK, 3);
    ctx.beginPath();
    ctx.arc(23, 23, 8, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, 21, 21, 0, 9, [[0, PINK_L], [0.6, HV_PINK], [1, shade(HV_PINK, -0.5)]]), INK, 2);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      rivet(ctx, 23 + Math.cos(a) * 14, 23 + Math.sin(a) * 14, 1.8, STEEL);
    }
  });

  return out;
}
