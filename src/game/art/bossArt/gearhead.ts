// Gearhead (level 10): a gigantic yellow industrial walker. Two hydraulic legs, an armoured hull with a gear-iris eye,
// a grapple launcher with a real chain on one arm, a piston fist on the other, a great gear turning at its back.
import {
  armour, type C2D, DARK, DEEP, ellipse, fillLine, gear, gearPath, glow, hex, INK, lgrad, LW, metal, partList, piston, plate,
  radial, type RGB, rgba, rivet, rivets, rr, seam, shade, softGlow, STEEL,
} from './kit';

export const GEAR_YELLOW: RGB = hex('#ffc21f');
const AMBER: RGB = hex('#ff9a1a');
const HAZ: RGB = hex('#1a1a26');

/** The legs' bone lengths (hip to knee, knee to ankle), shared with the rig. */
export const GH_LEG = { thigh: 84, shin: 84 } as const;
/** The launcher's muzzle, from its shoulder pivot. */
export const GH_MUZZLE = 118;

function hazardBand(ctx: C2D, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = rgba(GEAR_YELLOW);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = rgba(HAZ);
  for (let k = -h; k < w + h; k += 22) {
    ctx.beginPath();
    ctx.moveTo(x + k, y + h);
    ctx.lineTo(x + k + 11, y + h);
    ctx.lineTo(x + k + 11 + h, y);
    ctx.lineTo(x + k + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
}

function grille(ctx: C2D, x: number, y: number, w: number, h: number, n: number): void {
  rr(ctx, x, y, w, h, 5);
  fillLine(ctx, rgba(DEEP), INK, 3);
  for (let k = 0; k < n; k++) {
    const yy = y + 5 + ((h - 10) * (k + 0.5)) / n;
    ctx.strokeStyle = 'rgba(140,150,180,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x + 5, yy);
    ctx.lineTo(x + w - 5, yy);
    ctx.stroke();
  }
}

function scuffs(ctx: C2D, x: number, y: number, w: number, h: number, seed: number): void {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.save();
  ctx.lineCap = 'round';
  for (let k = 0; k < 9; k++) {
    const sx = x + r() * w;
    const sy = y + r() * h;
    const l = 6 + r() * 14;
    const a = -0.4 + r() * 0.8;
    ctx.strokeStyle = 'rgba(70,40,0,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy + 1.5);
    ctx.lineTo(sx + Math.cos(a) * l, sy + 1.5 + Math.sin(a) * l);
    ctx.stroke();
  }
  ctx.restore();
}

export function gearheadParts() {
  const { out, add } = partList('bg');
  const Y = GEAR_YELLOW;

  // The hull: a wide armoured cab, a dark visor band, the eye socket in the middle, hazard stripes at the bottom.
  add('hull', 250, 186, 0.5, 0.86, (ctx, w) => {
    const cx = w / 2;
    // Side armour flaps.
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 92, 44);
      ctx.lineTo(cx + s * 122, 64);
      ctx.lineTo(cx + s * 118, 150);
      ctx.lineTo(cx + s * 90, 162);
      ctx.closePath();
      fillLine(ctx, metal(ctx, shade(Y, -0.22), cx + s * 90, 44, cx + s * 122, 162), INK, LW);
      grille(ctx, cx + s * 106 - 9, 78, 18, 52, 5);
      rivets(ctx, cx + s * 100, 54, cx + s * 100, 150, 2, 3.5);
    }
    // The cab.
    ctx.beginPath();
    ctx.moveTo(cx - 70, 10);
    ctx.lineTo(cx + 70, 10);
    ctx.lineTo(cx + 98, 34);
    ctx.lineTo(cx + 100, 150);
    ctx.lineTo(cx + 82, 174);
    ctx.lineTo(cx - 82, 174);
    ctx.lineTo(cx - 100, 150);
    ctx.lineTo(cx - 98, 34);
    ctx.closePath();
    fillLine(ctx, metal(ctx, Y, cx - 100, 10, cx + 40, 174), INK, LW);
    ctx.save();
    ctx.clip();
    // Shading: lit top, dark lower belly.
    ctx.fillStyle = lgrad(ctx, 0, 10, 0, 174, [[0, [255, 255, 255], 0.28], [0.25, [255, 255, 255], 0], [0.7, [0, 0, 0], 0], [1, [60, 20, 0], 0.35]]);
    ctx.fillRect(0, 0, w, 186);
    scuffs(ctx, cx - 95, 20, 190, 120, 7);
    ctx.restore();
    // Visor band.
    ctx.beginPath();
    ctx.moveTo(cx - 80, 26);
    ctx.lineTo(cx + 80, 26);
    ctx.lineTo(cx + 88, 46);
    ctx.lineTo(cx - 88, 46);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 26, 0, 46, [[0, hex('#3b4a78')], [1, hex('#0d1124')]]), INK, 3);
    ctx.fillStyle = 'rgba(160,220,255,0.55)';
    ctx.fillRect(cx - 60, 30, 26, 3);
    ctx.fillRect(cx - 28, 30, 8, 3);
    // Socket plate around the eye.
    ctx.beginPath();
    ctx.arc(cx, 98, 50, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, shade(Y, -0.35), cx - 50, 48, cx + 50, 148), INK, LW);
    ctx.beginPath();
    ctx.arc(cx, 98, 42, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx, 98, 6, 44, [[0, hex('#0a0c18')], [1, hex('#262b44')]]), INK, 3);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      rivet(ctx, cx + Math.cos(a) * 46, 98 + Math.sin(a) * 46, 3, STEEL);
    }
    // Cheek seams and plates.
    seam(ctx, cx - 96, 58, cx - 54, 58);
    seam(ctx, cx + 54, 58, cx + 96, 58);
    seam(ctx, cx - 60, 140, cx - 96, 140);
    seam(ctx, cx + 60, 140, cx + 96, 140);
    for (const s of [-1, 1]) {
      armour(ctx, cx + s * 76 - 16, 70, 32, 46, shade(Y, 0.08), 8, 3);
      rivets(ctx, cx + s * 76 - 8, 78, cx + s * 76 + 8, 78, 2, 2.5);
    }
    // Hazard band and the chin.
    hazardBand(ctx, cx - 96, 150, 192, 16);
    rr(ctx, cx - 30, 166, 60, 14, 4);
    fillLine(ctx, metal(ctx, DARK, cx - 30, 166, cx + 30, 180), INK, 3);
    void cx;
  });

  // The eye: a lens painted pale so the rig can tint it (amber calm, cyan aiming, red enraged).
  add('eye', 80, 80, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 30, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, w / 2 - 6, h / 2 - 6, 0, 30, [[0, [255, 255, 255]], [0.45, [235, 235, 235]], [1, [150, 150, 150]]]);
    ctx.fill();
    ctx.fillStyle = 'rgba(20,20,20,0.9)';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,60,60,0.7)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.cos(a) * 13, h / 2 + Math.sin(a) * 13);
      ctx.lineTo(w / 2 + Math.cos(a) * 26, h / 2 + Math.sin(a) * 26);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(w / 2 - 11, h / 2 - 11, 5, 0, Math.PI * 2);
    ctx.fill();
  });

  // The iris: a ring of shutter blades (a gear) round the eye, turning, closing to a slit when it aims.
  add('iris', 100, 100, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.save();
    gearPath(ctx, cx, cy, 40, 47, 14);
    ctx.arc(cx, cy, 31, 0, Math.PI * 2, true);
    fillLine(ctx, metal(ctx, hex('#3d4560'), 0, 0, w, h), INK, 3);
    ctx.restore();
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      ctx.fillStyle = k % 2 ? rgba(GEAR_YELLOW) : rgba(HAZ);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 36, cy + Math.sin(a) * 36, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // The lid: a shutter that drops over the eye (aiming, blinking).
  add('lid', 92, 50, 0.5, 1, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(4, h);
    ctx.quadraticCurveTo(w / 2, -h * 0.2, w - 4, h);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(GEAR_YELLOW, -0.3), 0, 0, w, h), INK, 3);
    ctx.fillStyle = rgba(HAZ, 0.8);
    ctx.fillRect(12, h - 7, w - 24, 4);
  });

  // The great gear at its back.
  add('backgear', 280, 280, 0.5, 0.5, (ctx, w, h) => {
    gear(ctx, w / 2, h / 2, 132, 18, hex('#59627e'), 6, 5);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 100, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(GEAR_YELLOW, 0.55);
    ctx.lineWidth = 6;
    ctx.setLineDash([18, 14]);
    ctx.stroke();
    ctx.setLineDash([]);
  });

  // A small idler gear, meshing with the great one.
  add('cog', 110, 110, 0.5, 0.5, (ctx, w, h) => gear(ctx, w / 2, h / 2, 50, 11, shade(GEAR_YELLOW, -0.25), 4, 4));

  // Exhaust stack.
  add('stack', 44, 96, 0.5, 1, (ctx, w, h) => {
    rr(ctx, w / 2 - 12, 14, 24, h - 14, 5);
    fillLine(ctx, metal(ctx, STEEL, w / 2 - 12, 0, w / 2 + 12, 0, 1.2), INK, 3);
    for (const y of [34, 58, 80]) {
      rr(ctx, w / 2 - 15, y, 30, 7, 3);
      fillLine(ctx, metal(ctx, DARK, 0, y, 0, y + 7), INK, 2);
    }
    rr(ctx, w / 2 - 18, 2, 36, 16, 5);
    fillLine(ctx, metal(ctx, hex('#4b5370'), 0, 2, 0, 18), INK, 3);
    ctx.fillStyle = '#05060c';
    ellipse(ctx, w / 2, 7, 12, 4);
    ctx.fill();
  });

  // Warning lamp (its glow is added by the rig).
  add('lamp', 34, 30, 0.5, 1, (ctx, w, h) => {
    rr(ctx, 3, h - 9, w - 6, 9, 3);
    fillLine(ctx, metal(ctx, DARK, 0, h - 9, 0, h), INK, 2.5);
    ctx.beginPath();
    ctx.arc(w / 2, h - 9, 12, Math.PI, 0);
    ctx.closePath();
    fillLine(ctx, radial(ctx, w / 2 - 3, h - 15, 0, 13, [[0, [255, 250, 220]], [0.5, AMBER], [1, shade(AMBER, -0.4)]]), INK, 2.5);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(w / 2 - 6, h - 17, 4, 4);
  });

  // Pelvis block with two hip balls.
  add('pelvis', 170, 70, 0.5, 0.4, (ctx, w, h) => {
    const cx = w / 2;
    armour(ctx, cx - 62, 6, 124, 46, DARK, 14, LW);
    hazardBand(ctx, cx - 40, 14, 80, 10);
    rivets(ctx, cx - 50, 40, cx + 50, 40, 5, 3);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * 48, h * 0.4, 22, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, cx + s * 48 - 6, h * 0.4 - 6, 0, 24, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, LW);
      rivet(ctx, cx + s * 48, h * 0.4, 6, STEEL);
    }
    // Under-slung cable bundle.
    ctx.strokeStyle = 'rgba(20,20,35,0.95)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx - 30, 52);
    ctx.quadraticCurveTo(cx, 70, cx + 30, 52);
    ctx.stroke();
    ctx.strokeStyle = rgba(AMBER, 0.85);
    ctx.lineWidth = 2.5;
    ctx.stroke();
  });

  // Thigh: a yellow armoured casing with its piston, pointing down from the hip.
  add('thigh', 60, GH_LEG.thigh + 30, 0.5, 15 / (GH_LEG.thigh + 30), (ctx, w) => {
    const L = GH_LEG.thigh;
    armour(ctx, w / 2 - 25, 4, 50, L - 6, Y, 10, LW);
    piston(ctx, w / 2 + 13, 18, L + 6, 14, DARK);
    seam(ctx, w / 2 - 18, 30, w / 2 + 2, 30);
    rivets(ctx, w / 2 - 14, 14, w / 2 - 14, L - 14, 3, 3);
    ctx.beginPath();
    ctx.arc(w / 2, L + 15, 15, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, w / 2 - 4, L + 11, 0, 16, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, LW);
  });

  // Shin: a tapered strut with a knee guard.
  add('shin', 58, GH_LEG.shin + 30, 0.5, 14 / (GH_LEG.shin + 30), (ctx, w) => {
    const L = GH_LEG.shin;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 20, 8);
    ctx.lineTo(w / 2 + 20, 8);
    ctx.lineTo(w / 2 + 13, L + 6);
    ctx.lineTo(w / 2 - 13, L + 6);
    ctx.closePath();
    fillLine(ctx, metal(ctx, DARK, w / 2 - 20, 0, w / 2 + 20, L), INK, LW);
    piston(ctx, w / 2 - 6, 20, L - 4, 12, shade(Y, -0.2));
    // Knee guard.
    armour(ctx, w / 2 - 24, 0, 48, 30, Y, 9, LW);
    hazardBand(ctx, w / 2 - 15, 12, 30, 7);
  });

  // Foot: a heavy splayed plate with three claws.
  add('foot', 124, 60, 0.5, 0.3, (ctx, w, h) => {
    const cx = w / 2;
    for (const [dx, r] of [[-40, -0.35], [0, 0], [40, 0.35]] as const) {
      ctx.save();
      ctx.translate(cx + dx, 34);
      ctx.rotate(r);
      ctx.beginPath();
      ctx.moveTo(-11, -6);
      ctx.lineTo(11, -6);
      ctx.lineTo(7, 22);
      ctx.lineTo(0, 27);
      ctx.lineTo(-7, 22);
      ctx.closePath();
      fillLine(ctx, metal(ctx, STEEL, -11, -6, 11, 27, 1.2), INK, 3);
      ctx.restore();
    }
    armour(ctx, cx - 50, 12, 100, 28, shade(Y, -0.12), 10, LW);
    hazardBand(ctx, cx - 36, 22, 72, 8);
    // Ankle joint.
    ctx.beginPath();
    ctx.arc(cx, h * 0.3, 15, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 4, h * 0.3 - 4, 0, 16, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, LW);
    rivet(ctx, cx, h * 0.3, 5, STEEL);
  });

  // Shoulder pauldron.
  add('shoulder', 84, 74, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(8, h - 10);
    ctx.quadraticCurveTo(4, 6, w / 2, 6);
    ctx.quadraticCurveTo(w - 4, 6, w - 8, h - 10);
    ctx.closePath();
    fillLine(ctx, metal(ctx, Y, 0, 0, w, h), INK, LW);
    hazardBand(ctx, 14, h - 26, w - 28, 10);
    rivets(ctx, 18, 22, w - 18, 22, 4, 3);
  });

  // The grapple launcher: a barrel with a chain spool housing; points along +x from its pivot.
  add('launcher', 160, 84, 0.16, 0.5, (ctx, w, h) => {
    const cy = h / 2;
    // Housing.
    armour(ctx, 4, cy - 32, 70, 64, DARK, 12, LW);
    rivets(ctx, 14, cy - 22, 14, cy + 22, 3, 3);
    // Barrel.
    rr(ctx, 60, cy - 17, 82, 34, 8);
    fillLine(ctx, metal(ctx, STEEL, 0, cy - 17, 0, cy + 17, 1.1), INK, LW);
    for (const x of [78, 96, 114]) seam(ctx, x, cy - 15, x, cy + 15);
    // Muzzle ring.
    rr(ctx, 134, cy - 22, 22, 44, 6);
    fillLine(ctx, metal(ctx, Y, 134, cy - 22, 156, cy + 22), INK, LW);
    hazardBand(ctx, 70, cy + 6, 60, 7);
  });

  // The chain drum on the launcher.
  add('spool', 66, 66, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, 30, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, Y, 0, 0, w, h), INK, LW);
    ctx.beginPath();
    ctx.arc(c, h / 2, 21, 0, Math.PI * 2);
    fillLine(ctx, rgba(DEEP), INK, 2);
    // Chain wound round it.
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      ctx.save();
      ctx.translate(c + Math.cos(a) * 15, h / 2 + Math.sin(a) * 15);
      ctx.rotate(a + Math.PI / 2);
      ellipse(ctx, 0, 0, 6, 3.5);
      ctx.strokeStyle = 'rgba(200,210,230,0.95)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(c, h / 2, 7, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, c - 7, h / 2 - 7, c + 7, h / 2 + 7), INK, 2);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      rivet(ctx, c + Math.cos(a) * 25.5, h / 2 + Math.sin(a) * 25.5, 2.5, STEEL);
    }
  });

  // The claw's palm (fingers attach at its right edge).
  add('clawhub', 70, 64, 0.32, 0.5, (ctx, w, h) => {
    const cy = h / 2;
    rr(ctx, 4, cy - 12, 26, 24, 6);
    fillLine(ctx, metal(ctx, STEEL, 0, cy - 12, 0, cy + 12), INK, 3);
    ctx.beginPath();
    ctx.moveTo(22, cy - 26);
    ctx.lineTo(56, cy - 18);
    ctx.lineTo(64, cy);
    ctx.lineTo(56, cy + 18);
    ctx.lineTo(22, cy + 26);
    ctx.closePath();
    fillLine(ctx, metal(ctx, Y, 22, cy - 26, 64, cy + 26), INK, LW);
    hazardBand(ctx, 30, cy - 4, 20, 8);
    ctx.beginPath();
    ctx.arc(52, cy, 6, 0, Math.PI * 2);
    fillLine(ctx, rgba(DEEP), INK, 2);
  });

  // A claw finger: a hooked talon pointing +x from its knuckle.
  add('finger', 84, 34, 0.1, 0.5, (ctx, w, h) => {
    const cy = h / 2;
    ctx.beginPath();
    ctx.moveTo(4, cy - 8);
    ctx.lineTo(50, cy - 9);
    ctx.quadraticCurveTo(76, cy - 6, 80, cy + 12);
    ctx.lineTo(66, cy + 4);
    ctx.lineTo(48, cy + 8);
    ctx.lineTo(4, cy + 8);
    ctx.closePath();
    fillLine(ctx, metal(ctx, STEEL, 0, cy - 9, 0, cy + 9, 1.25), INK, 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, cy - 5);
    ctx.lineTo(48, cy - 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(8, cy, 7, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, DARK, 0, cy - 7, 0, cy + 7), INK, 2.5);
  });

  // A chain link (oval ring, along +x).
  add('link', 30, 18, 0.5, 0.5, (ctx, w, h) => {
    ellipse(ctx, w / 2, h / 2, 12, 6);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(205,214,236,1)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2 - 1, 10, 4, 0, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  });
  // The link seen edge-on (alternating with the ring).
  add('link2', 30, 10, 0.5, 0.5, (ctx, w, h) => {
    rr(ctx, 2, h / 2 - 3, w - 4, 6, 3);
    fillLine(ctx, lgrad(ctx, 0, 0, 0, h, [[0, hex('#eef2ff')], [1, hex('#6a7390')]]), INK, 2.5);
  });

  // The other arm: a piston strut and a great hammer fist.
  add('strut', 56, 120, 0.5, 0.1, (ctx, w) => {
    armour(ctx, w / 2 - 22, 4, 44, 44, Y, 10, LW);
    piston(ctx, w / 2, 38, 116, 24, DARK);
  });
  add('fist', 112, 104, 0.5, 0.16, (ctx, w, h) => {
    const cx = w / 2;
    armour(ctx, cx - 46, 14, 92, 72, DARK, 16, LW);
    // Knuckle plates.
    for (let k = 0; k < 3; k++) {
      armour(ctx, cx - 42 + k * 29, 62, 26, 34, shade(Y, -0.05), 7, 3);
    }
    hazardBand(ctx, cx - 38, 24, 76, 12);
    rivets(ctx, cx - 34, 46, cx + 34, 46, 4, 3);
    ctx.beginPath();
    ctx.arc(cx, 12, 14, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 4, 8, 0, 15, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, LW);
    void h;
  });

  // A shockwave ring and a soft glow for the rig.
  add('glow', 128, 128, 0.5, 0.5, softGlow);
  add('debris', 22, 18, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(2, h - 3);
    ctx.lineTo(7, 2);
    ctx.lineTo(w - 3, 5);
    ctx.lineTo(w - 6, h - 2);
    ctx.closePath();
    fillLine(ctx, metal(ctx, hex('#7d6b55'), 0, 0, w, h), INK, 2);
  });
  // The aiming laser's dot.
  add('sight', 40, 40, 0.5, 0.5, (ctx, w, h) => {
    glow(ctx, w / 2, h / 2, w / 2, [255, 80, 40], 0.9);
    ctx.fillStyle = 'rgba(255,240,220,1)';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 4, 0, Math.PI * 2);
    ctx.fill();
  });
  void plate;
  return out;
}
