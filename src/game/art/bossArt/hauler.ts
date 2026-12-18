// Hauler (level 20): an armoured heavy cargo hauler on tank treads. A dozer ram blade at the front, a slewing crane on
// its deck whose magnetic grab lifts crates out of the cargo bin and flings them, two exhaust stacks, headlights.
// Most parts are painted in rig coordinates (the side view faces +x, the root at the ground under its middle), so the
// rig places them at (0, 0) of their box; wheels, the boom and other moving parts are painted round their own pivot.
// Front and back views (driving down and up the screen) have their own hull, blade and tread parts.
import {
  armour, type C2D, DARK, DEEP, ellipse, fillLine, gear, glow, hex, INK, lgrad, LW, metal, partList, plate, radial,
  type RGB, rgba, rivet, rivets, rr, seam, shade, softGlow, STEEL,
} from './kit';
import { stripes } from '../paint';

export const HA_TEAL: RGB = hex('#1fd1c1');
const TEAL = HA_TEAL;
const CYAN: RGB = hex('#7ff6ff');
const AMBER: RGB = hex('#ffb02e');
const RUST: RGB = hex('#ff7a2a');
const HAZ: RGB = hex('#1a1a26');
const GUN: RGB = hex('#3a4258');

/** Geometry shared with the rig (side view, facing +x). */
export const HA = {
  /** The tread loop: its two end centres and radius, the plate pitch, the frames of its scroll. */
  trackA: { x: -92, y: -44 },
  trackB: { x: 80, y: -44 },
  trackR: 40,
  pitch: 0,
  frames: 4,
  sprocket: { x: -92, y: -44, r: 34 },
  idler: { x: 80, y: -44, r: 30 },
  wheels: [-50, -12, 26] as readonly number[],
  wheelY: -26,
  wheelR: 20,
  /** The crane's slewing ring pivot on the deck and its boom's length. */
  crane: { x: -14, y: -222, boom: 130 },
  /** The magnet's pole face below its hook, the crate's height. */
  magnetFace: 36,
  crateH: 42,
  /** The blade's push-arm pivot on the hull. */
  blade: { x: 58, y: -118 },
  /** Exhaust stacks (bottom of each pipe) and the headlights, side view. */
  stacks: [{ x: -114, y: -196 }, { x: -96, y: -200 }] as readonly { x: number; y: number }[],
  lamps: [{ x: 104, y: -168 }, { x: 60, y: -262 }] as readonly { x: number; y: number }[],
  /** The engine vents (where it glows hot), side view. */
  vents: [{ x: -84, y: -150 }, { x: -44, y: -150 }] as readonly { x: number; y: number }[],
  /** Where a fresh crate rises in the cargo bin. */
  bin: { x: -80, y: -246 },
  /** Front view: tread x, lamp positions, crane mast foot. */
  treadFX: 122,
  lampsF: [{ x: -62, y: -148 }, { x: 62, y: -148 }] as readonly { x: number; y: number }[],
  tailB: [{ x: -78, y: -112 }, { x: 78, y: -112 }] as readonly { x: number; y: number }[],
  mastF: { x: 0, y: -228 },
};
const LOOP = 2 * (HA.trackB.x - HA.trackA.x) + 2 * Math.PI * HA.trackR;
const PLATES = 37;
HA.pitch = LOOP / PLATES;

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

function hazard(ctx: C2D, x: number, y: number, w: number, h: number, lw = 2.5): void {
  stripes(ctx, x, y, w, h, AMBER, HAZ, 9);
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.strokeRect(x, y, w, h);
}

function slats(ctx: C2D, x: number, y: number, w: number, h: number, n: number): void {
  rr(ctx, x, y, w, h, 4);
  fillLine(ctx, rgba(DEEP), INK, 3);
  for (let k = 0; k < n; k++) {
    const yy = y + 4 + ((h - 8) * (k + 0.5)) / n;
    ctx.strokeStyle = 'rgba(150,170,190,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x + 4, yy);
    ctx.lineTo(x + w - 4, yy);
    ctx.stroke();
  }
}

/** Scratches and grime on teal paint. */
function wear(ctx: C2D, x: number, y: number, w: number, h: number, seed: number, n = 10): void {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.save();
  ctx.lineCap = 'round';
  for (let k = 0; k < n; k++) {
    const sx = x + r() * w;
    const sy = y + r() * h;
    const l = 5 + r() * 14;
    const a = -0.5 + r();
    ctx.strokeStyle = 'rgba(0,40,40,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy + 1.5);
    ctx.lineTo(sx + Math.cos(a) * l, sy + 1.5 + Math.sin(a) * l);
    ctx.stroke();
  }
  ctx.restore();
}

/** A point on the tread loop `s` px clockwise from the top of its rear end, with its tangent. */
export function loopAt(s: number): { x: number; y: number; a: number } {
  const { trackA: A, trackB: B, trackR: R } = HA;
  const L = B.x - A.x;
  let u = ((s % LOOP) + LOOP) % LOOP;
  if (u < L) return { x: A.x + u, y: A.y - R, a: 0 };
  u -= L;
  if (u < Math.PI * R) {
    const g = -Math.PI / 2 + u / R;
    return { x: B.x + Math.cos(g) * R, y: B.y + Math.sin(g) * R, a: g + Math.PI / 2 };
  }
  u -= Math.PI * R;
  if (u < L) return { x: B.x - u, y: A.y + R, a: Math.PI };
  u -= L;
  const g = Math.PI / 2 + u / R;
  return { x: A.x + Math.cos(g) * R, y: A.y + Math.sin(g) * R, a: g + Math.PI / 2 };
}

function stadium(ctx: C2D, r: number): void {
  const { trackA: A, trackB: B } = HA;
  ctx.beginPath();
  ctx.arc(B.x, B.y, r, -Math.PI / 2, Math.PI / 2);
  ctx.arc(A.x, A.y, r, Math.PI / 2, Math.PI * 1.5);
  ctx.closePath();
}

/** The tread belt, its plates shifted by `off` px along the loop (one frame of the scroll). */
function paintTrack(ctx: C2D, off: number): void {
  const R = HA.trackR;
  // The underbody inside the loop.
  stadium(ctx, R - 10);
  fillLine(ctx, lgrad(ctx, 0, -80, 0, -8, [[0, hex('#1c2236')], [1, hex('#0b0d18')]]), INK, 3);
  // The rubber belt.
  stadium(ctx, R + 2);
  ctx.save();
  stadium(ctx, R - 10);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 17;
  stadium(ctx, R - 4);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(40,44,58,1)';
  ctx.lineWidth = 11;
  ctx.stroke();
  // The plates, each with its grouser bar and two pins.
  const p = HA.pitch;
  for (let k = 0; k < PLATES; k++) {
    const q = loopAt(k * p + off);
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(q.a);
    rr(ctx, -p * 0.46, -4, p * 0.92, 13, 3);
    fillLine(ctx, lgrad(ctx, 0, -4, 0, 9, [[0, hex('#aab3c8')], [0.5, hex('#6b7390')], [1, hex('#3a4058')]]), INK, 2.5);
    rr(ctx, -p * 0.16, -9, p * 0.32, 7, 2);
    fillLine(ctx, lgrad(ctx, 0, -9, 0, -2, [[0, hex('#d5dcec')], [1, hex('#7a829c')]]), INK, 2);
    ctx.fillStyle = 'rgba(10,12,22,0.8)';
    for (const dx of [-p * 0.3, p * 0.3]) {
      ctx.beginPath();
      ctx.arc(dx, 5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** A cargo crate: steel frame, orange panels, cross braces (pivot at its top middle). */
function crate(ctx: C2D, x: number, y: number, w: number, h: number): void {
  rr(ctx, x, y, w, h, 4);
  fillLine(ctx, metal(ctx, RUST, x, y, x + w, y + h), INK, 3.5);
  ctx.save();
  rr(ctx, x, y, w, h, 4);
  ctx.clip();
  // Corrugation.
  for (let k = x + 7; k < x + w - 4; k += 6) {
    ctx.fillStyle = 'rgba(80,20,0,0.28)';
    ctx.fillRect(k, y + 5, 2, h - 10);
    ctx.fillStyle = 'rgba(255,230,190,0.25)';
    ctx.fillRect(k + 2, y + 5, 1.5, h - 10);
  }
  ctx.restore();
  ctx.strokeStyle = rgba(shade(RUST, -0.5));
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 6, y + 6);
  ctx.lineTo(x + w - 6, y + h - 6);
  ctx.moveTo(x + w - 6, y + 6);
  ctx.lineTo(x + 6, y + h - 6);
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
  for (const [cx, cy] of [[x + 5, y + 5], [x + w - 5, y + 5], [x + 5, y + h - 5], [x + w - 5, y + h - 5]] as const) {
    ctx.fillStyle = rgba(DARK);
    ctx.fillRect(cx - 4, cy - 4, 8, 8);
    rivet(ctx, cx, cy, 2.2, STEEL);
  }
  // A teal stencil band.
  ctx.fillStyle = rgba(TEAL, 0.9);
  ctx.fillRect(x + w * 0.3, y + h * 0.42, w * 0.4, h * 0.16);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + w * 0.3, y + h * 0.42, w * 0.4, h * 0.16);
}

/** A lattice truss along +x from 0 to `len`, `t` thick. */
function truss(ctx: C2D, len: number, t: number, c: RGB, lw = 3): void {
  rr(ctx, -t * 0.5, -t * 0.5, len + t, t, t * 0.35);
  fillLine(ctx, rgba(shade(c, -0.55)), INK, lw + 1);
  // Chords.
  for (const y of [-t * 0.36, t * 0.36]) {
    rr(ctx, -t * 0.4, y - t * 0.13, len + t * 0.8, t * 0.26, 2);
    fillLine(ctx, metal(ctx, c, 0, y - t * 0.13, 0, y + t * 0.13), INK, 2);
  }
  // Zig-zag lacing.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  const step = t * 0.95;
  ctx.beginPath();
  for (let x = 0, k = 0; x <= len; x += step, k++) ctx.lineTo(x, k % 2 ? t * 0.3 : -t * 0.3);
  ctx.stroke();
  ctx.strokeStyle = rgba(shade(c, 0.25));
  ctx.lineWidth = 2.2;
  ctx.stroke();
}

function hub(ctx: C2D, x: number, y: number, r: number, c: RGB = TEAL): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.3, y - r * 0.3, 0, r * 1.2, [[0, shade(c, 0.5)], [1, shade(c, -0.35)]]), INK, 2.5);
  rivet(ctx, x, y, r * 0.35, STEEL);
}

function lampHousing(ctx: C2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r + 5, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, GUN, x - r, y - r, x + r, y + r), INK, 3);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.25, y - r * 0.25, 0, r, [[0, [255, 255, 240]], [0.45, [255, 244, 190]], [1, [210, 170, 90]]]), INK, 2.5);
  ctx.strokeStyle = 'rgba(160,120,50,0.6)';
  ctx.lineWidth = 1.5;
  for (const d of [-r * 0.4, 0, r * 0.4]) {
    ctx.beginPath();
    ctx.moveTo(x + d, y - r * 0.85);
    ctx.lineTo(x + d, y + r * 0.85);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

export function haulerParts() {
  const { out, add } = partList('bha');

  // ---- Side view -------------------------------------------------------------------------------------------
  for (let f = 0; f < HA.frames; f++) {
    at(add, `track${f}`, -140, -92, 128, 4, (ctx) => paintTrack(ctx, (f / HA.frames) * HA.pitch));
  }

  // Drive sprocket (rear), idler (front), road wheels: painted with spokes and bolts so their turning shows.
  add('sprocket', 76, 76, 0.5, 0.5, (ctx, w, h) => {
    gear(ctx, w / 2, h / 2, HA.sprocket.r, 11, GUN, 5, 3.5);
    hub(ctx, w / 2, h / 2, 10);
  });
  add('idler', 68, 68, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, HA.idler.r, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GUN, 0, 0, w, h), INK, 3.5);
    ctx.beginPath();
    ctx.arc(c, h / 2, HA.idler.r - 7, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, 0, 0, w, h), INK, 2.5);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * 14, h / 2 + Math.sin(a) * 14, 4.5, 0, Math.PI * 2);
      fillLine(ctx, rgba(DEEP), INK, 2);
    }
    hub(ctx, c, h / 2, 8);
  });
  add('wheel', 46, 46, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    const r = HA.wheelR;
    ctx.beginPath();
    ctx.arc(c, h / 2, r, 0, Math.PI * 2);
    fillLine(ctx, '#1d2030', INK, 3);
    ctx.beginPath();
    ctx.arc(c, h / 2, r - 6, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, 0, 0, w, h, 1.2), INK, 2.5);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      rivet(ctx, c + Math.cos(a) * 9, h / 2 + Math.sin(a) * 9, 2.2, DARK);
    }
    ctx.fillStyle = rgba(AMBER);
    ctx.beginPath();
    ctx.moveTo(c, h / 2);
    ctx.arc(c, h / 2, r - 7, -0.3, 0.3);
    ctx.closePath();
    ctx.fill();
    hub(ctx, c, h / 2, 5);
  });

  // The fender over the treads: an armoured mudguard, hazard stripes at the nose, mud flaps.
  at(add, 'fender', -146, -114, 134, -78, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-142, -88);
    ctx.lineTo(-136, -108);
    ctx.lineTo(108, -108);
    ctx.lineTo(130, -90);
    ctx.lineTo(124, -82);
    ctx.lineTo(-140, -82);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(TEAL, -0.15), -140, -108, -60, -82), INK, LW);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(-150, -108, 290, 4);
    ctx.restore();
    hazard(ctx, 72, -102, 46, 14);
    rivets(ctx, -126, -95, 56, -95, 9, 3);
    seam(ctx, -40, -106, -40, -84);
    seam(ctx, 30, -106, 30, -84);
  });

  // The hull: a slab-sided armoured body; engine bay with vents at the rear, the cargo bin behind the cab.
  at(add, 'hull', -136, -222, 120, -96, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-130, -196);
    ctx.lineTo(-122, -206);
    ctx.lineTo(4, -206);
    ctx.lineTo(96, -194);
    ctx.lineTo(114, -172);
    ctx.lineTo(114, -112);
    ctx.lineTo(104, -100);
    ctx.lineTo(-126, -100);
    ctx.lineTo(-132, -110);
    ctx.closePath();
    fillLine(ctx, metal(ctx, TEAL, -130, -206, -20, -100), INK, LW);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 0, -206, 0, -100, [[0, [255, 255, 255], 0.3], [0.2, [255, 255, 255], 0], [0.75, [0, 0, 0], 0], [1, [0, 30, 40], 0.4]]);
    ctx.fillRect(-140, -210, 260, 120);
    wear(ctx, -120, -196, 220, 80, 11, 14);
    ctx.restore();
    // Armour panels.
    armour(ctx, -12, -190, 64, 56, shade(TEAL, 0.1), 10, 3);
    armour(ctx, 58, -186, 46, 60, shade(TEAL, 0.06), 9, 3);
    rivets(ctx, -4, -182, 44, -182, 4, 2.5);
    rivets(ctx, -4, -142, 44, -142, 4, 2.5);
    seam(ctx, -120, -126, 108, -126);
    seam(ctx, -16, -196, -16, -128);
    // Engine vents.
    for (const v of HA.vents) slats(ctx, v.x - 18, v.y - 20, 36, 40, 5);
    // A tool locker and the blade's ram mount.
    rr(ctx, 16, -128, 52, 18, 4);
    fillLine(ctx, metal(ctx, GUN, 16, -128, 68, -110), INK, 2.5);
    rivets(ctx, 22, -119, 62, -119, 3, 2);
    ctx.beginPath();
    ctx.arc(HA.blade.x, HA.blade.y, 13, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GUN, HA.blade.x - 13, HA.blade.y - 13, HA.blade.x + 13, HA.blade.y + 13), INK, 3);
    // Hazard band along the skirt.
    hazard(ctx, -124, -114, 120, 10, 2);
    // Grab handles and a ladder up the rear.
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.strokeRect(-128, -176, 10, 60);
    ctx.strokeStyle = rgba(STEEL);
    ctx.lineWidth = 2;
    ctx.strokeRect(-128, -176, 10, 60);
    for (let y = -168; y < -116; y += 12) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-128, y);
      ctx.lineTo(-118, y);
      ctx.stroke();
    }
    // A hose loop from the engine bay forward.
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-60, -176);
    ctx.bezierCurveTo(-40, -200, -24, -160, -14, -176);
    ctx.stroke();
    ctx.strokeStyle = rgba(AMBER);
    ctx.lineWidth = 3;
    ctx.stroke();
  });

  // Hull glows (painted white, tinted by the rig): the vents' heat.
  for (const [i, v] of HA.vents.entries()) {
    at(add, `vent${i}`, v.x - 26, v.y - 28, v.x + 26, v.y + 28, (ctx) => {
      glow(ctx, v.x, v.y, 26, [255, 255, 255], 0.55);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      for (let k = 0; k < 5; k++) ctx.fillRect(v.x - 14, v.y - 16 + k * 7.2 + 2, 28, 2.4);
    });
  }

  // The cab: a slanted windscreen glowing cyan, a roof beacon, an antenna.
  at(add, 'cab', -6, -282, 102, -196, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(2, -200);
    ctx.lineTo(4, -256);
    ctx.lineTo(60, -258);
    ctx.lineTo(92, -222);
    ctx.lineTo(96, -200);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(TEAL, -0.08), 0, -258, 60, -200), INK, LW);
    // Windscreen and side window.
    ctx.beginPath();
    ctx.moveTo(62, -250);
    ctx.lineTo(86, -224);
    ctx.lineTo(70, -222);
    ctx.lineTo(52, -248);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 52, -250, 86, -222, [[0, shade(CYAN, 0.5)], [0.5, CYAN], [1, shade(CYAN, -0.45)]]), INK, 3);
    rr(ctx, 12, -248, 34, 24, 4);
    fillLine(ctx, lgrad(ctx, 12, -248, 46, -224, [[0, shade(CYAN, 0.4)], [0.6, shade(CYAN, -0.1)], [1, shade(CYAN, -0.5)]]), INK, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(16, -244, 12, 3);
    ctx.beginPath();
    ctx.moveTo(60, -246);
    ctx.lineTo(64, -246);
    ctx.lineTo(80, -228);
    ctx.lineTo(76, -228);
    ctx.closePath();
    ctx.fill();
    // A cage guard over the windows.
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    for (const x of [22, 34]) {
      ctx.beginPath();
      ctx.moveTo(x, -248);
      ctx.lineTo(x, -224);
      ctx.stroke();
    }
    hazard(ctx, 6, -214, 84, 8, 2);
    rivets(ctx, 10, -205, 88, -205, 6, 2.2);
    // Roof: beacon, antenna, a lamp bar.
    rr(ctx, 6, -266, 56, 10, 4);
    fillLine(ctx, metal(ctx, GUN, 6, -266, 62, -256), INK, 3);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(14, -266);
    ctx.lineTo(8, -280);
    ctx.stroke();
    ctx.fillStyle = rgba(AMBER);
    ctx.beginPath();
    ctx.arc(8, -280, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(40, -266, 9, Math.PI, 0);
    ctx.closePath();
    fillLine(ctx, radial(ctx, 37, -270, 0, 10, [[0, [255, 250, 220]], [0.5, AMBER], [1, shade(AMBER, -0.4)]]), INK, 2.5);
  });

  // The headlights' housings (side): a lamp on the nose and one on the cab roof.
  at(add, 'lamps', 40, -276, 122, -150, (ctx) => {
    for (const [i, l] of HA.lamps.entries()) {
      const r = i ? 7 : 9;
      rr(ctx, l.x - 14, l.y - r - 4, 18, r * 2 + 8, 4);
      fillLine(ctx, metal(ctx, GUN, l.x - 14, l.y - r, l.x + 4, l.y + r), INK, 3);
      ellipse(ctx, l.x + 4, l.y, 5, r + 1);
      fillLine(ctx, radial(ctx, l.x + 4, l.y, 0, r, [[0, [255, 255, 240]], [1, [240, 210, 130]]]), INK, 2.5);
    }
  });

  // An exhaust stack (pivot at its foot): bands, a heat-blued flared tip, a rain cap.
  add('stack', 40, 100, 0.5, 1, (ctx, w, h) => {
    const c = w / 2;
    rr(ctx, c - 9, 18, 18, h - 18, 4);
    fillLine(ctx, lgrad(ctx, c - 9, 0, c + 9, 0, [[0, hex('#e6ecf8')], [0.45, hex('#9aa4bc')], [1, hex('#4a526c')]]), INK, 3);
    ctx.fillStyle = lgrad(ctx, 0, 18, 0, 50, [[0, [90, 70, 140], 0.55], [1, [90, 70, 140], 0]]);
    ctx.fillRect(c - 7, 20, 14, 30);
    for (const y of [46, 70, 88]) {
      rr(ctx, c - 12, y, 24, 6, 3);
      fillLine(ctx, metal(ctx, DARK, 0, y, 0, y + 6), INK, 2);
    }
    ctx.beginPath();
    ctx.moveTo(c - 10, 22);
    ctx.lineTo(c - 15, 6);
    ctx.lineTo(c + 15, 6);
    ctx.lineTo(c + 10, 22);
    ctx.closePath();
    fillLine(ctx, metal(ctx, GUN, c - 15, 6, c + 15, 22), INK, 3);
    ctx.fillStyle = '#05060c';
    ellipse(ctx, c, 7, 12, 3.5);
    ctx.fill();
  });
  // Exhaust flame (white, tinted): a tongue pointing up from its base.
  add('flame', 40, 80, 0.5, 0.95, (ctx, w, h) => {
    glow(ctx, w / 2, h * 0.7, 20, [255, 255, 255], 0.6);
    ctx.beginPath();
    ctx.moveTo(w / 2 - 11, h - 4);
    ctx.quadraticCurveTo(w / 2 - 14, h * 0.45, w / 2, 4);
    ctx.quadraticCurveTo(w / 2 + 14, h * 0.45, w / 2 + 11, h - 4);
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, 0, 4, 0, h, [[0, [255, 255, 255], 0], [0.4, [255, 255, 255], 0.75], [1, [255, 255, 255], 1]]);
    ctx.fill();
  });

  // The crane's slewing ring and cab.
  at(add, 'turret', -46, -262, 22, -198, (ctx) => {
    const { x, y } = HA.crane;
    rr(ctx, x - 30, -212, 60, 12, 4);
    fillLine(ctx, metal(ctx, GUN, x - 30, -212, x + 30, -200), INK, 3);
    for (let k = 0; k < 9; k++) {
      ctx.fillStyle = rgba(DEEP);
      ctx.fillRect(x - 27 + k * 6.4, -204, 3, 3);
    }
    ctx.beginPath();
    ctx.moveTo(x - 24, -212);
    ctx.lineTo(x - 18, y - 16);
    ctx.lineTo(x + 16, y - 16);
    ctx.lineTo(x + 24, -212);
    ctx.closePath();
    fillLine(ctx, metal(ctx, AMBER, x - 24, y - 16, x + 24, -212), INK, 3.5);
    hazard(ctx, x - 20, -224, 40, 8, 2);
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GUN, x - 11, y - 11, x + 11, y + 11), INK, 3);
    rivet(ctx, x, y, 4, STEEL);
  });
  // The boom (pivot at its root, along +x): a lattice truss, a sheave at its tip.
  add('boom', HA.crane.boom + 36, 34, 18 / (HA.crane.boom + 36), 0.5, (ctx, w, h) => {
    ctx.save();
    ctx.translate(18, h / 2);
    truss(ctx, HA.crane.boom, 24, AMBER);
    hazard(ctx, HA.crane.boom - 22, -6, 20, 12, 2);
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GUN, -10, -10, 10, 10), INK, 3);
    rivet(ctx, 0, 0, 3.5, STEEL);
    ctx.beginPath();
    ctx.arc(HA.crane.boom, 0, 12, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, HA.crane.boom - 12, -12, HA.crane.boom + 12, 12), INK, 3);
    ctx.beginPath();
    ctx.arc(HA.crane.boom, 0, 5, 0, Math.PI * 2);
    fillLine(ctx, rgba(DEEP), INK, 2);
    ctx.restore();
  });
  // The electromagnet (pivot at the cable's hook on top): a coil drum, the pole face glowing underneath.
  add('magnet', 84, 42, 0.5, 4 / 42, (ctx, w) => {
    const c = w / 2;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(c - 18, 18);
    ctx.lineTo(c, 4);
    ctx.lineTo(c + 18, 18);
    ctx.stroke();
    ctx.strokeStyle = rgba(STEEL);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c, 4, 4, 0, Math.PI * 2);
    fillLine(ctx, rgba(STEEL), INK, 2);
    rr(ctx, c - 36, 14, 72, 20, 6);
    fillLine(ctx, metal(ctx, GUN, c - 36, 14, c + 36, 34), INK, 3.5);
    for (let k = 0; k < 7; k++) {
      ctx.fillStyle = k % 2 ? rgba(AMBER) : rgba(HAZ);
      ctx.fillRect(c - 30 + k * 8.6, 17, 6, 4);
    }
    rr(ctx, c - 39, 30, 78, 9, 3);
    fillLine(ctx, lgrad(ctx, 0, 30, 0, 39, [[0, shade(CYAN, 0.6)], [1, shade(CYAN, -0.2)]]), INK, 3);
    rivets(ctx, c - 26, 25, c + 26, 25, 4, 2.2);
  });
  // The magnet's charge (white, tinted), and a crate.
  add('glow', 128, 128, 0.5, 0.5, softGlow);
  add('cargo', 58, HA.crateH + 4, 0.5, 2 / (HA.crateH + 4), (ctx, w, h) => crate(ctx, 3, 2, w - 6, h - 4));
  // The cargo bin on the deck the crates come out of.
  at(add, 'bin', -122, -250, -28, -196, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-118, -246);
    ctx.lineTo(-32, -246);
    ctx.lineTo(-36, -200);
    ctx.lineTo(-114, -200);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(RUST, -0.25), -118, -246, -32, -200), INK, LW);
    ctx.save();
    ctx.clip();
    for (let x = -110; x < -36; x += 8) {
      ctx.fillStyle = 'rgba(60,15,0,0.35)';
      ctx.fillRect(x, -240, 3, 38);
      ctx.fillStyle = 'rgba(255,220,180,0.22)';
      ctx.fillRect(x + 3, -240, 2, 38);
    }
    ctx.restore();
    rr(ctx, -122, -250, 94, 9, 3);
    fillLine(ctx, metal(ctx, GUN, -122, -250, -28, -241), INK, 3);
    hazard(ctx, -112, -214, 74, 8, 2);
    rivets(ctx, -112, -224, -38, -224, 6, 2.4);
  });

  // The dozer blade on its push arm (pivot at the arm's root on the hull): the near end plate with its curved
  // front, the mouldboard's lit face beyond it, a steel cutting edge and teeth.
  at(add, 'blade', -14, -60, 130, 120, (ctx) => {
    // Push arm, from the pivot down to the blade's back.
    ctx.beginPath();
    ctx.moveTo(-8, -12);
    ctx.lineTo(64, 40);
    ctx.lineTo(64, 74);
    ctx.lineTo(-6, 14);
    ctx.closePath();
    fillLine(ctx, metal(ctx, GUN, -6, -12, 64, 74), INK, LW);
    ctx.save();
    ctx.clip();
    hazard(ctx, 14, -6, 34, 60, 0);
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(-8, -12);
    ctx.lineTo(64, 40);
    ctx.lineTo(64, 74);
    ctx.lineTo(-6, 14);
    ctx.closePath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = LW;
    ctx.stroke();
    // The mouldboard's face, seen past the end plate's curve.
    ctx.beginPath();
    ctx.moveTo(98, -52);
    ctx.lineTo(112, -50);
    ctx.quadraticCurveTo(92, 26, 124, 106);
    ctx.lineTo(112, 108);
    ctx.quadraticCurveTo(82, 30, 98, -52);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 90, 0, 124, 0, [[0, shade(TEAL, -0.45)], [0.5, shade(TEAL, 0.15)], [1, shade(TEAL, 0.5)]]), INK, 3);
    // The end plate.
    ctx.beginPath();
    ctx.moveTo(52, -40);
    ctx.lineTo(100, -54);
    ctx.quadraticCurveTo(84, 28, 116, 104);
    ctx.lineTo(118, 116);
    ctx.lineTo(62, 116);
    ctx.quadraticCurveTo(44, 40, 52, -40);
    ctx.closePath();
    fillLine(ctx, metal(ctx, TEAL, 48, -54, 118, 116), INK, LW);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 50, 0, 118, 0, [[0, [0, 0, 0], 0.3], [0.6, [0, 0, 0], 0], [1, [255, 255, 255], 0.3]]);
    ctx.fillRect(40, -60, 90, 180);
    wear(ctx, 54, -30, 50, 130, 5, 10);
    // A raised rib following the curve.
    ctx.strokeStyle = 'rgba(0,30,30,0.5)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(64, -36);
    ctx.quadraticCurveTo(58, 40, 72, 108);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(66, -36);
    ctx.quadraticCurveTo(60, 40, 74, 108);
    ctx.stroke();
    ctx.restore();
    // Hazard lip along the top.
    ctx.save();
    ctx.translate(76, -48);
    ctx.rotate(-0.28);
    hazard(ctx, -24, -4, 50, 12, 3);
    ctx.restore();
    // The cutting edge and its teeth.
    ctx.beginPath();
    ctx.moveTo(62, 100);
    ctx.lineTo(114, 100);
    ctx.lineTo(126, 116);
    ctx.lineTo(62, 116);
    ctx.closePath();
    fillLine(ctx, metal(ctx, STEEL, 62, 100, 126, 116, 1.3), INK, 3);
    for (const x of [84, 104]) {
      ctx.beginPath();
      ctx.moveTo(x, 114);
      ctx.lineTo(x + 16, 114);
      ctx.lineTo(x + 18, 120);
      ctx.lineTo(x + 2, 120);
      ctx.closePath();
      fillLine(ctx, metal(ctx, STEEL, x, 114, x + 18, 120), INK, 2);
    }
    for (const [x, y] of [[62, -20], [58, 30], [64, 80], [90, 2], [96, 60]] as const) rivet(ctx, x, y, 3.2, STEEL);
    // The lift ram's lug and the arm's pin.
    ctx.beginPath();
    ctx.arc(60, -22, 8, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GUN, 52, -30, 68, -14), INK, 3);
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, -12, -12, 12, 12), INK, 3);
    rivet(ctx, 0, 0, 4, DARK);
  });

  // The cab's windows lit (white, tinted by the rig: cyan, red enraged), side and front.
  at(add, 'visor', 4, -258, 92, -216, (ctx) => {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(62, -250);
    ctx.lineTo(86, -224);
    ctx.lineTo(70, -222);
    ctx.lineTo(52, -248);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    rr(ctx, 12, -248, 34, 24, 4);
    ctx.fill();
    ctx.restore();
    glow(ctx, 30, -236, 30, [255, 255, 255], 0.5);
    glow(ctx, 70, -236, 26, [255, 255, 255], 0.5);
  });
  at(add, 'visorF', -60, -262, 60, -204, (ctx) => {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(-44, -214);
    ctx.lineTo(-38, -252);
    ctx.lineTo(38, -252);
    ctx.lineTo(44, -214);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
    glow(ctx, 0, -233, 56, [255, 255, 255], 0.45);
  });
  // A tread print left on the floor.
  add('print', 30, 30, 0.5, 0.5, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(20,18,26,0.9)';
    for (let k = 0; k < 3; k++) ctx.fillRect(3 + k * 9, 4, 5, h - 8);
    void w;
  });

  // A headlight's beam (white, tinted): a soft cone along +x from its narrow end.
  add('beam', 300, 120, 0.02, 0.5, (ctx, w, h) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(4, h / 2 - 6);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h);
    ctx.lineTo(4, h / 2 + 6);
    ctx.closePath();
    ctx.clip();
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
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
  // A lens flare (white, tinted): a star burst for a headlight seen head-on.
  add('flare', 120, 120, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    glow(ctx, c, h / 2, 50, [255, 255, 255], 0.7);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [rx, ry] of [[58, 4], [4, 40]] as const) {
      ellipse(ctx, c, h / 2, rx, ry);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(c, h / 2, 9, 0, Math.PI * 2);
    ctx.fill();
  });
  // A crate's flying shard and a speed streak.
  add('chip', 18, 14, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(2, h - 2);
    ctx.lineTo(6, 2);
    ctx.lineTo(w - 2, 4);
    ctx.lineTo(w - 5, h - 2);
    ctx.closePath();
    fillLine(ctx, metal(ctx, RUST, 0, 0, w, h), INK, 2);
  });

  // ---- Front view (driving down the screen, towards us) -----------------------------------------------------
  // A tread seen end-on: plates bunching up over its curve, one frame per scroll step.
  for (let f = 0; f < HA.frames; f++) {
    at(add, `treadF${f}`, -30, -124, 30, 4, (ctx) => {
      rr(ctx, -26, -118, 52, 118, 22);
      fillLine(ctx, '#1b1f2e', INK, LW);
      ctx.save();
      rr(ctx, -26, -118, 52, 118, 22);
      ctx.clip();
      const n = 12;
      for (let k = 0; k < n; k++) {
        const ph = ((k + f / HA.frames) / n) * Math.PI;
        const y = -59 - Math.cos(ph) * 57;
        const t = Math.sin(ph);
        const hh = Math.max(2, 9 * t);
        rr(ctx, -24, y - hh / 2, 48, hh, 2);
        fillLine(ctx, lgrad(ctx, -24, 0, 24, 0, [[0, hex('#5d6580')], [0.5, hex('#b3bbd0')], [1, hex('#4a5068')]]), INK, 2);
        if (hh > 5) {
          ctx.fillStyle = 'rgba(10,12,22,0.7)';
          ctx.fillRect(-4, y - hh / 2 + 1, 8, hh - 2);
        }
      }
      ctx.fillStyle = lgrad(ctx, -26, 0, 26, 0, [[0, [0, 0, 0], 0.45], [0.4, [0, 0, 0], 0], [1, [0, 0, 0], 0.5]]);
      ctx.fillRect(-26, -118, 52, 118);
      ctx.restore();
      rr(ctx, -26, -118, 52, 118, 22);
      ctx.strokeStyle = INK;
      ctx.lineWidth = LW;
      ctx.stroke();
    });
  }

  // The hull's front: windscreen, armour, the blade's push arms, headlight sockets, fender caps over the treads.
  at(add, 'hullF', -152, -270, 152, -40, (ctx) => {
    // Fenders over both treads.
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 96, -136);
      ctx.lineTo(s * 150, -132);
      ctx.lineTo(s * 148, -112);
      ctx.lineTo(s * 96, -112);
      ctx.closePath();
      fillLine(ctx, metal(ctx, shade(TEAL, -0.15), s * 96, -136, s * 150, -112), INK, LW);
      hazard(ctx, s > 0 ? 112 : -140, -128, 28, 10, 2);
    }
    // The body.
    ctx.beginPath();
    ctx.moveTo(-104, -206);
    ctx.lineTo(104, -206);
    ctx.lineTo(112, -190);
    ctx.lineTo(108, -60);
    ctx.lineTo(-108, -60);
    ctx.lineTo(-112, -190);
    ctx.closePath();
    fillLine(ctx, metal(ctx, TEAL, -112, -206, 20, -60), INK, LW);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 0, -206, 0, -60, [[0, [255, 255, 255], 0.3], [0.25, [255, 255, 255], 0], [0.7, [0, 0, 0], 0], [1, [0, 30, 40], 0.45]]);
    ctx.fillRect(-120, -210, 240, 160);
    wear(ctx, -100, -200, 200, 130, 3, 14);
    ctx.restore();
    // The cab and its windscreen.
    ctx.beginPath();
    ctx.moveTo(-58, -204);
    ctx.lineTo(-50, -262);
    ctx.lineTo(50, -262);
    ctx.lineTo(58, -204);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(TEAL, -0.06), -58, -262, 40, -204), INK, LW);
    ctx.beginPath();
    ctx.moveTo(-44, -214);
    ctx.lineTo(-38, -252);
    ctx.lineTo(38, -252);
    ctx.lineTo(44, -214);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, -40, -252, 40, -214, [[0, shade(CYAN, 0.55)], [0.5, CYAN], [1, shade(CYAN, -0.45)]]), INK, 3);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -252);
    ctx.lineTo(0, -214);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.moveTo(-34, -248);
    ctx.lineTo(-24, -248);
    ctx.lineTo(-32, -220);
    ctx.lineTo(-40, -220);
    ctx.closePath();
    ctx.fill();
    // Wipers.
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-20, -216);
    ctx.lineTo(-34, -236);
    ctx.moveTo(22, -216);
    ctx.lineTo(8, -236);
    ctx.stroke();
    rr(ctx, -40, -270, 80, 10, 4);
    fillLine(ctx, metal(ctx, GUN, -40, -270, 40, -260), INK, 3);
    hazard(ctx, -56, -204, 112, 9, 2);
    // A radiator grille between the lamps, armour plates, rivets.
    rr(ctx, -34, -184, 68, 50, 6);
    fillLine(ctx, rgba(DEEP), INK, 3);
    for (let k = 0; k < 6; k++) {
      ctx.strokeStyle = 'rgba(140,170,190,0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-28, -178 + k * 8);
      ctx.lineTo(28, -178 + k * 8);
      ctx.stroke();
    }
    for (const s of [-1, 1]) {
      armour(ctx, s * 62 - 26, -190, 52, 26, shade(TEAL, 0.1), 7, 3);
      rivets(ctx, s * 62 - 18, -178, s * 62 + 18, -178, 3, 2.5);
      // Headlight sockets.
      lampHousing(ctx, s * 62, -148, 13);
    }
    seam(ctx, -104, -122, 104, -122);
    rivets(ctx, -96, -112, 96, -112, 9, 3);
    // The blade's push arms going down to it.
    for (const s of [-1, 1]) {
      rr(ctx, s * 78 - 10, -112, 20, 64, 5);
      fillLine(ctx, metal(ctx, GUN, s * 78 - 10, -112, s * 78 + 10, -48), INK, 3);
      ctx.fillStyle = lgrad(ctx, s * 78 - 4, 0, s * 78 + 4, 0, [[0, hex('#f4f7ff')], [1, hex('#7a829c')]]);
      ctx.fillRect(s * 78 - 4, -100, 8, 40);
    }
  });

  // The blade seen from the front: a wide curved mouldboard, hazard lip, a toothed cutting edge.
  at(add, 'bladeF', -158, -132, 158, 6, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-150, -118);
    ctx.quadraticCurveTo(0, -132, 150, -118);
    ctx.lineTo(154, -16);
    ctx.lineTo(-154, -16);
    ctx.closePath();
    fillLine(ctx, metal(ctx, TEAL, -150, -128, 40, -16), INK, LW);
    ctx.save();
    ctx.clip();
    // The curve of the mouldboard: dark in its hollow, lit at the lip.
    ctx.fillStyle = lgrad(ctx, 0, -126, 0, -16, [[0, [255, 255, 255], 0.35], [0.2, [0, 0, 0], 0.05], [0.55, [0, 0, 0], 0.32], [1, [0, 0, 0], 0.1]]);
    ctx.fillRect(-160, -132, 320, 120);
    wear(ctx, -140, -110, 280, 80, 17, 16);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-148, -118);
    ctx.quadraticCurveTo(0, -132, 148, -118);
    ctx.lineTo(148, -106);
    ctx.quadraticCurveTo(0, -120, -148, -106);
    ctx.closePath();
    ctx.clip();
    stripes(ctx, -150, -134, 300, 30, AMBER, HAZ, 11);
    ctx.restore();
    // Ribs on its face.
    for (const x of [-90, -30, 30, 90]) seam(ctx, x, -100, x, -24);
    rivets(ctx, -130, -60, 130, -60, 10, 3);
    // The cutting edge and its teeth.
    rr(ctx, -156, -22, 312, 12, 3);
    fillLine(ctx, metal(ctx, STEEL, -156, -22, 156, -10, 1.3), INK, 3);
    for (let k = 0; k < 9; k++) {
      const x = -140 + k * 35;
      ctx.beginPath();
      ctx.moveTo(x - 11, -12);
      ctx.lineTo(x + 11, -12);
      ctx.lineTo(x + 5, 2);
      ctx.lineTo(x - 5, 2);
      ctx.closePath();
      fillLine(ctx, metal(ctx, STEEL, x - 11, -12, x + 11, 2, 1.2), INK, 2.5);
    }
  });

  // The crane seen end-on (front and back views): the boom and its sheave (pivot at its foot, along -y; the rig
  // foreshortens it as it swings towards or away from us), and the slewing block it stands on.
  at(add, 'mastF', -26, -126, 26, 14, (ctx) => {
    ctx.save();
    ctx.rotate(-Math.PI / 2);
    truss(ctx, 104, 26, AMBER);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GUN, -10, -10, 10, 10), INK, 3);
    rivet(ctx, 0, 0, 3.5, STEEL);
    ctx.beginPath();
    ctx.arc(0, -108, 13, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, -13, -121, 13, -95), INK, 3);
    ctx.beginPath();
    ctx.arc(0, -108, 5, 0, Math.PI * 2);
    fillLine(ctx, rgba(DEEP), INK, 2);
  });
  at(add, 'mastFoot', -28, -10, 28, 16, (ctx) => {
    rr(ctx, -24, -6, 48, 18, 5);
    fillLine(ctx, metal(ctx, AMBER, -24, -6, 24, 12), INK, 3);
    hazard(ctx, -18, -2, 36, 8, 2);
    for (const x of [-16, 16]) rivet(ctx, x, 8, 2.5, STEEL);
  });

  // ---- Back view (driving up the screen, away from us) -------------------------------------------------------
  at(add, 'hullB', -152, -262, 152, -40, (ctx) => {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 96, -136);
      ctx.lineTo(s * 150, -132);
      ctx.lineTo(s * 148, -112);
      ctx.lineTo(s * 96, -112);
      ctx.closePath();
      fillLine(ctx, metal(ctx, shade(TEAL, -0.2), s * 96, -136, s * 150, -112), INK, LW);
      // Mud flaps.
      rr(ctx, s * 122 - 16, -114, 32, 40, 4);
      fillLine(ctx, '#20232f', INK, 3);
    }
    // The cab roof peeking over the bin.
    rr(ctx, -46, -258, 92, 26, 6);
    fillLine(ctx, metal(ctx, shade(TEAL, -0.2), -46, -258, 46, -232), INK, LW);
    // The cargo bin's rear doors.
    ctx.beginPath();
    ctx.moveTo(-92, -246);
    ctx.lineTo(92, -246);
    ctx.lineTo(96, -196);
    ctx.lineTo(-96, -196);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(RUST, -0.2), -92, -246, 92, -196), INK, LW);
    ctx.save();
    ctx.clip();
    for (let x = -88; x < 92; x += 9) {
      ctx.fillStyle = 'rgba(60,15,0,0.35)';
      ctx.fillRect(x, -242, 3, 44);
      ctx.fillStyle = 'rgba(255,220,180,0.2)';
      ctx.fillRect(x + 3, -242, 2, 44);
    }
    ctx.restore();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -246);
    ctx.lineTo(0, -196);
    ctx.stroke();
    for (const x of [-30, 30]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x, -244);
      ctx.lineTo(x, -198);
      ctx.stroke();
      ctx.strokeStyle = rgba(STEEL);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // The engine bay's rear: a big radiator, tail lights, a tow hook, chevrons.
    ctx.beginPath();
    ctx.moveTo(-110, -196);
    ctx.lineTo(110, -196);
    ctx.lineTo(108, -60);
    ctx.lineTo(-108, -60);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(TEAL, -0.1), -110, -196, 20, -60), INK, LW);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 0, -196, 0, -60, [[0, [255, 255, 255], 0.2], [0.3, [255, 255, 255], 0], [1, [0, 30, 40], 0.45]]);
    ctx.fillRect(-120, -200, 240, 150);
    wear(ctx, -100, -190, 200, 120, 23, 12);
    ctx.restore();
    rr(ctx, -54, -184, 108, 62, 6);
    fillLine(ctx, rgba(DEEP), INK, 3);
    for (let k = 0; k < 8; k++) {
      ctx.strokeStyle = 'rgba(140,170,190,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-48, -178 + k * 7.4);
      ctx.lineTo(48, -178 + k * 7.4);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, -153, 22, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(30,36,52,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const t of HA.tailB) {
      rr(ctx, t.x - 16, t.y - 11, 32, 22, 5);
      fillLine(ctx, metal(ctx, GUN, t.x - 16, t.y - 11, t.x + 16, t.y + 11), INK, 3);
      rr(ctx, t.x - 11, t.y - 7, 22, 14, 3);
      fillLine(ctx, radial(ctx, t.x - 3, t.y - 3, 0, 14, [[0, [255, 220, 210]], [0.5, [255, 60, 50]], [1, [140, 10, 20]]]), INK, 2);
    }
    hazard(ctx, -100, -92, 200, 14, 2.5);
    rr(ctx, -16, -82, 32, 20, 5);
    fillLine(ctx, metal(ctx, GUN, -16, -82, 16, -62), INK, 3);
    ctx.beginPath();
    ctx.arc(0, -66, 7, 0, Math.PI);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.stroke();
    rivets(ctx, -96, -110, 96, -110, 8, 2.8);
    seam(ctx, -104, -122, 104, -122);
  });

  void plate;
  return out;
}
