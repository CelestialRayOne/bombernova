// The Inferno Core (level 100, the last of the ten): a massive bomb-factory reactor on caterpillar tracks. A molten core
// turning in a riveted iron cage, three mortar tubes on top that fire its bombs, a hopper heaped with bombs feeding a
// conveyor, a detonator antenna for its remote bombs, and a great mechanical kicker leg that forges and kicks bombs.
import { armour, type C2D, DARK, DEEP, ellipse, fillLine, gear, glow, hex, INK, lgrad, LW, metal, partList, piston, radial, type RGB, rgba, rivet, rivets, rr, seam, shade, softGlow, STEEL } from './kit';
import { rng, star, stripes } from '../paint';

export const IC_FIRE: RGB = hex('#ff5a1a');
export const IC_GOLD: RGB = hex('#ffd23a');
export const IC_IRON: RGB = hex('#5a5f78');
const HOT: RGB = hex('#ff9a2a');
const SOOT: RGB = hex('#2a2c3a');

/** The kicker leg's bones (hip to knee, knee to ankle), shared with the rig. */
export const IC_LEG = { thigh: 80, shin: 80 } as const;
/** The tracks' wheel row and capsule, shared with the rig (part-local px from the tracks' centre). */
export const IC_TRACK = { w: 300, h: 64, r: 30 } as const;
/** A track unit seen end on (front and back views): its size, and the belt's run the rig draws the cleats on. */
export const IC_TRACK_END = { w: 84, h: 104, belt0: 26, belt1: 100 } as const;
const TF = IC_TRACK_END;

/** A painter, then the same darkened (the far side's parts in profile). */
function dark(paint: (ctx: C2D, w: number, h: number) => void, k = 0.4): (ctx: C2D, w: number, h: number) => void {
  return (ctx, w, h) => {
    ctx.save();
    paint(ctx, w, h);
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(10,10,22,${k})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  };
}

function hazard(ctx: C2D, x: number, y: number, w: number, h: number): void {
  stripes(ctx, x, y, w, h, IC_GOLD, hex('#1a1a26'), 10);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x, y, w, h);
}

function vents(ctx: C2D, x: number, y: number, w: number, h: number, n: number): void {
  rr(ctx, x, y, w, h, 4);
  fillLine(ctx, rgba(DEEP), INK, 2.5);
  for (let k = 0; k < n; k++) {
    const yy = y + 4 + ((h - 8) * (k + 0.5)) / n;
    ctx.strokeStyle = rgba(HOT, 0.75);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 4, yy);
    ctx.lineTo(x + w - 4, yy);
    ctx.stroke();
  }
}

/** Soot and heat scorch on iron. */
function scorch(ctx: C2D, x: number, y: number, w: number, h: number, seed: number): void {
  const r = rng(seed);
  ctx.save();
  for (let k = 0; k < 7; k++) {
    const sx = x + r() * w;
    const sy = y + r() * h;
    ctx.fillStyle = radial(ctx, sx, sy, 0, 14 + r() * 14, [[0, SOOT, 0.35], [1, SOOT, 0]]);
    ctx.fillRect(sx - 30, sy - 30, 60, 60);
  }
  ctx.restore();
}

/** A round bomb (black iron, a gold band, a fuse). */
function bomb(ctx: C2D, x: number, y: number, r: number, lw = 2.5): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.35, y - r * 0.35, 0, r * 1.1, [[0, hex('#5a5a70')], [0.5, hex('#24242e')], [1, hex('#0a0a10')]]), INK, lw);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = rgba(IC_FIRE);
  ctx.fillRect(x - r, y - r * 0.12, r * 2, r * 0.26);
  ctx.restore();
  rr(ctx, x - r * 0.32, y - r * 1.2, r * 0.64, r * 0.36, 2);
  fillLine(ctx, metal(ctx, IC_GOLD, x - r * 0.32, y - r * 1.2, x + r * 0.32, y - r * 0.84), INK, lw * 0.7);
  ctx.strokeStyle = rgba(hex('#c8a878'));
  ctx.lineWidth = lw * 0.8;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.2);
  ctx.quadraticCurveTo(x + r * 0.3, y - r * 1.6, x + r * 0.5, y - r * 1.5);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ellipse(ctx, x - r * 0.4, y - r * 0.42, r * 0.22, r * 0.13, -0.6);
  ctx.fill();
}

export function infernoParts() {
  const { out, add } = partList('bin');
  const T = IC_TRACK;

  // The caterpillar tracks: a long capsule of rubber round a steel frame (the rig turns the wheels and runs the
  // cleats). Pivot: its bottom middle.
  add('tracks', T.w + 20, T.h + 16, 0.5, 0.92, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    rr(ctx, cx - T.w / 2, cy - T.h / 2, T.w, T.h, T.r);
    fillLine(ctx, lgrad(ctx, 0, cy - T.h / 2, 0, cy + T.h / 2, [[0, hex('#3a3c48')], [0.5, hex('#1c1d26')], [1, hex('#0c0c12')]]), INK, LW);
    rr(ctx, cx - T.w / 2 + 11, cy - T.h / 2 + 11, T.w - 22, T.h - 22, T.r - 11);
    fillLine(ctx, metal(ctx, IC_IRON, cx - T.w / 2, cy - T.h / 2, cx, cy + T.h / 2), INK, 3);
    // A mud guard over the top run, hazard striped.
    rr(ctx, cx - T.w / 2 + 16, cy - T.h / 2 - 6, T.w - 32, 12, 4);
    fillLine(ctx, metal(ctx, shade(IC_IRON, 0.1), 0, cy - T.h / 2 - 6, 0, cy - T.h / 2 + 6), INK, 3);
    hazard(ctx, cx - 60, cy - T.h / 2 - 4, 120, 8);
  });
  // The far track, peeking out behind the chassis in profile.
  add('tracks_d', T.w + 20, T.h + 16, 0.5, 0.92, dark(out[out.length - 1]!.paint, 0.45));
  add('wheel', 40, 40, 0.5, 0.5, (ctx, w, h) => {
    gear(ctx, w / 2, h / 2, 17, 10, hex('#7a7f98'), 4, 2.5);
    ctx.fillStyle = rgba(IC_GOLD);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  // The chassis deck on the tracks: armour skirts, hazard band, vents glowing with heat, a conveyor along its front.
  // Pivot: its bottom middle.
  add('chassis', 300, 92, 0.5, 0.96, (ctx, w, h) => {
    const cx = w / 2;
    ctx.beginPath();
    ctx.moveTo(cx - 140, 30);
    ctx.lineTo(cx - 116, 8);
    ctx.lineTo(cx + 116, 8);
    ctx.lineTo(cx + 140, 30);
    ctx.lineTo(cx + 134, 86);
    ctx.lineTo(cx - 134, 86);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_IRON, cx - 140, 8, cx - 20, 86), INK, LW);
    ctx.save();
    ctx.clip();
    scorch(ctx, cx - 140, 8, 280, 80, 4);
    ctx.restore();
    hazard(ctx, cx - 120, 14, 240, 10);
    for (const s of [-1, 1]) {
      vents(ctx, cx + s * 100 - 18, 34, 36, 40, 4);
      rivets(ctx, cx + s * 128, 36, cx + s * 126, 78, 3, 3, STEEL);
    }
    // The conveyor: rollers in a dark trough.
    rr(ctx, cx - 70, 54, 140, 26, 8);
    fillLine(ctx, metal(ctx, DARK, cx - 70, 54, cx, 80), INK, 3);
    rr(ctx, cx - 64, 58, 128, 14, 6);
    fillLine(ctx, '#15151c', INK, 2);
    for (let x = cx - 56; x <= cx + 56; x += 16) {
      ctx.beginPath();
      ctx.arc(x, 76, 4, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, STEEL, x - 4, 72, x + 4, 80), INK, 1.5);
    }
    seam(ctx, cx - 110, 46, cx - 80, 46);
    seam(ctx, cx + 80, 46, cx + 110, 46);
    void h;
  });

  // The reactor chamber behind the core: a dark iron drum with a fiery inner ring. Pivot: middle.
  add('chamber', 196, 200, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    rr(ctx, 12, 8, w - 24, h - 16, 36);
    fillLine(ctx, metal(ctx, shade(IC_IRON, -0.2), 12, 8, w * 0.6, h), INK, LW);
    ctx.beginPath();
    ctx.arc(cx, cy, 80, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx, cy, 20, 82, [[0, hex('#ffb060')], [0.55, hex('#8a2a10')], [1, hex('#1a0a0a')]]), INK, 3);
    scorch(ctx, 12, 8, w - 24, h - 16, 9);
  });

  // The molten core: a churning ball of fire, painted pale gold so the rig can tint it orange, white-hot enraged.
  add('core', 140, 140, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    glow(ctx, c, h / 2, 70, [255, 240, 200], 0.5);
    ctx.beginPath();
    ctx.arc(c, h / 2, 56, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, c - 12, h / 2 - 12, 4, 60, [[0, [255, 255, 245]], [0.35, [255, 236, 170]], [0.75, [255, 190, 110]], [1, [220, 110, 60]]]);
    ctx.fill();
    // Churning plasma bands.
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, h / 2, 55, 0, Math.PI * 2);
    ctx.clip();
    const r = rng(12);
    for (let k = 0; k < 9; k++) {
      ctx.strokeStyle = `rgba(${200 + r() * 40},${70 + r() * 60},30,${0.35 + r() * 0.3})`;
      ctx.lineWidth = 4 + r() * 6;
      ctx.beginPath();
      const a0 = r() * Math.PI * 2;
      const rad = 14 + r() * 40;
      ctx.arc(c + (r() - 0.5) * 20, h / 2 + (r() - 0.5) * 20, rad, a0, a0 + 1.2 + r() * 1.6);
      ctx.stroke();
    }
    for (let k = 0; k < 14; k++) {
      ctx.fillStyle = 'rgba(255,255,240,0.8)';
      ctx.beginPath();
      ctx.arc(c + (r() - 0.5) * 90, h / 2 + (r() - 0.5) * 90, 1.5 + r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(c, h / 2, 56, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(120,40,10,0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
  });
  // Plasma swirl over the core (white, additive, turning the other way).
  add('swirl', 130, 130, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.lineCap = 'round';
    for (let arm = 0; arm < 4; arm++) {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (let t = 0; t <= 1; t += 0.05) {
        const a = arm * (Math.PI / 2) + t * 3.2;
        const d = 8 + t * 46;
        const x = c + Math.cos(a) * d;
        const y = h / 2 + Math.sin(a) * d;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });

  // The cage: a heavy collar top and bottom, curved iron bars over the core, gold trim, lamps. Pivot: the middle.
  add('cage', 220, 230, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    // Curved bars, as if round a sphere.
    for (const t of [-0.82, -0.42, 0, 0.42, 0.82]) {
      const bx = cx + t * 86;
      const bulge = (1 - Math.abs(t)) * 20 + 6;
      ctx.beginPath();
      ctx.moveTo(bx - 7, cy - 82);
      ctx.quadraticCurveTo(bx - 7 + t * bulge, cy, bx - 7, cy + 82);
      ctx.lineTo(bx + 7, cy + 82);
      ctx.quadraticCurveTo(bx + 7 + t * bulge, cy, bx + 7, cy - 82);
      ctx.closePath();
      fillLine(ctx, lgrad(ctx, bx - 7, 0, bx + 7, 0, [[0, shade(IC_IRON, 0.45)], [0.5, IC_IRON], [1, shade(IC_IRON, -0.5)]]), INK, 3);
      rivet(ctx, bx + t * bulge * 0.5, cy, 3, IC_GOLD);
    }
    // A horizontal band round the middle.
    ctx.beginPath();
    ctx.ellipse(cx, cy, 98, 16, 0, 0.05, Math.PI - 0.05);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.strokeStyle = rgba(shade(IC_IRON, 0.2));
    ctx.lineWidth = 7;
    ctx.stroke();
    // Collars.
    for (const [y, hh, ww] of [[cy - 110, 34, 200], [cy + 80, 34, 210]] as const) {
      armour(ctx, cx - ww / 2, y, ww, hh, IC_IRON, 10, LW);
      ctx.fillStyle = rgba(IC_GOLD);
      ctx.fillRect(cx - ww / 2 + 10, y + hh - 9, ww - 20, 4);
      rivets(ctx, cx - ww / 2 + 18, y + 12, cx + ww / 2 - 18, y + 12, 8, 3, STEEL);
    }
    vents(ctx, cx - 30, cy - 104, 60, 18, 2);
  });

  // A mortar tube: a thick barrel with gold and hazard rings, a dark mouth. Pivot: its base (bottom middle).
  add('tube', 64, 92, 0.5, 0.94, (ctx, w, h) => {
    const cx = w / 2;
    // Mount.
    rr(ctx, cx - 28, h - 26, 56, 22, 6);
    fillLine(ctx, metal(ctx, DARK, cx - 28, h - 26, cx, h - 4), INK, 3);
    rivets(ctx, cx - 18, h - 15, cx + 18, h - 15, 3, 2.6, STEEL);
    // Barrel, flaring at the mouth.
    ctx.beginPath();
    ctx.moveTo(cx - 19, h - 24);
    ctx.lineTo(cx - 19, 22);
    ctx.lineTo(cx - 25, 12);
    ctx.lineTo(cx + 25, 12);
    ctx.lineTo(cx + 19, 22);
    ctx.lineTo(cx + 19, h - 24);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, cx - 25, 0, cx + 25, 0, [[0, shade(IC_IRON, 0.5)], [0.35, IC_IRON], [1, shade(IC_IRON, -0.55)]]), INK, LW);
    hazard(ctx, cx - 19, 36, 38, 10);
    rr(ctx, cx - 22, 54, 44, 9, 3);
    fillLine(ctx, metal(ctx, IC_GOLD, cx - 22, 54, cx, 63), INK, 2.5);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 12, w, h);
    ctx.clip();
    scorch(ctx, cx - 25, 12, 50, 30, 21);
    ctx.restore();
    // Mouth.
    ellipse(ctx, cx, 13, 24, 7);
    fillLine(ctx, metal(ctx, shade(IC_IRON, 0.2), cx - 24, 6, cx + 24, 20), INK, 3);
    ellipse(ctx, cx, 13, 16, 4.5);
    fillLine(ctx, radial(ctx, cx, 14, 0, 16, [[0, hex('#ff8a3a')], [0.5, hex('#3a1408')], [1, hex('#08080c')]]), INK, 1.5);
  });
  // A muzzle flash (white star, tinted by the rig). Pivot: its foot.
  add('flash', 90, 110, 0.5, 0.86, (ctx, w, h) => {
    glow(ctx, w / 2, h * 0.6, 44, [255, 255, 255], 0.8);
    star(ctx, w / 2, h * 0.55, 10, 42, 7, -Math.PI / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    star(ctx, w / 2, h * 0.5, 6, 26, 5, -Math.PI / 2);
    ctx.fillStyle = 'rgba(255,255,230,1)';
    ctx.fill();
  });

  // An exhaust stack: a soot-black pipe with iron bands and a flared, heat-blued cap. Pivot: its foot.
  add('stack', 46, 130, 0.5, 0.98, (ctx, w, h) => {
    const cx = w / 2;
    rr(ctx, cx - 13, 18, 26, h - 20, 6);
    fillLine(ctx, lgrad(ctx, cx - 13, 0, cx + 13, 0, [[0, hex('#6a6e84')], [0.4, hex('#3a3d50')], [1, hex('#15161f')]]), INK, 3.5);
    for (const y of [46, 80, 108]) {
      rr(ctx, cx - 16, y, 32, 8, 3);
      fillLine(ctx, metal(ctx, IC_IRON, cx - 16, y, cx + 16, y + 8), INK, 2.5);
    }
    ctx.fillStyle = rgba(IC_GOLD);
    ctx.fillRect(cx - 13, 62, 26, 4);
    ctx.beginPath();
    ctx.moveTo(cx - 13, 22);
    ctx.lineTo(cx - 20, 6);
    ctx.lineTo(cx + 20, 6);
    ctx.lineTo(cx + 13, 22);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 6, 0, 22, [[0, hex('#4a5a8a')], [0.5, hex('#8a5a3a')], [1, hex('#2a2a36')]]), INK, 3);
    ellipse(ctx, cx, 7, 18, 4.5);
    fillLine(ctx, radial(ctx, cx, 8, 0, 18, [[0, hex('#ff8a3a')], [0.4, hex('#40180c')], [1, hex('#08080c')]]), INK, 2);
  });

  // The hopper: a riveted funnel heaped with bombs, on its back. Pivot: its bottom middle.
  add('hopper', 140, 110, 0.5, 0.95, (ctx, w, h) => {
    const cx = w / 2;
    for (const [x, y, r] of [[-38, 34, 15], [-8, 26, 16], [24, 30, 15], [48, 40, 12], [-22, 14, 13], [10, 8, 13]] as const) bomb(ctx, cx + x, y + 12, r);
    ctx.beginPath();
    ctx.moveTo(cx - 64, 44);
    ctx.lineTo(cx + 64, 44);
    ctx.lineTo(cx + 26, h - 12);
    ctx.lineTo(cx - 26, h - 12);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_IRON, cx - 64, 44, cx, h), INK, LW);
    hazard(ctx, cx - 50, 50, 100, 9);
    rivets(ctx, cx - 40, 68, cx + 40, 68, 5, 2.6, STEEL);
    rr(ctx, cx - 30, h - 16, 60, 14, 4);
    fillLine(ctx, metal(ctx, DARK, cx - 30, h - 16, cx, h - 2), INK, 3);
  });

  // The detonator antenna: a mast with copper coils, a red bulb at the top (its glow is the rig's). Pivot: its foot.
  add('antenna', 46, 180, 0.5, 0.98, (ctx, w, h) => {
    const cx = w / 2;
    rr(ctx, cx - 14, h - 26, 28, 24, 5);
    fillLine(ctx, metal(ctx, DARK, cx - 14, h - 26, cx, h - 2), INK, 3);
    rr(ctx, cx - 4, 20, 8, h - 44, 3);
    fillLine(ctx, metal(ctx, STEEL, cx - 4, 0, cx + 4, 0), INK, 2.5);
    for (let y = 40; y < h - 40; y += 18) {
      ellipse(ctx, cx, y, 12, 4);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = rgba(hex('#e08a40'));
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    for (const y of [30, 60]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 16, y + 8);
      ctx.lineTo(cx, y);
      ctx.lineTo(cx + 16, y + 8);
      ctx.stroke();
      ctx.strokeStyle = rgba(STEEL);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, 14, 10, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 3, 11, 0, 11, [[0, [255, 230, 230]], [0.5, [255, 60, 60]], [1, [120, 10, 20]]]), INK, 3);
  });

  // The kicker leg: a hip housing, a thigh with a piston, a shin, and the great iron kicker boot with a gold toe.
  add('hip', 96, 96, 0.5, 0.5, (ctx, w, h) => {
    gear(ctx, w / 2, h / 2, 42, 14, IC_IRON, 5, 4);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 16, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, IC_GOLD, w / 2 - 16, h / 2 - 16, w / 2 + 16, h / 2 + 16), INK, 3);
    rivet(ctx, w / 2, h / 2, 5, STEEL);
  });
  add('thigh', 70, IC_LEG.thigh + 34, 0.5, 17 / (IC_LEG.thigh + 34), (ctx, w0) => {
    ctx.scale(1.15, 1.15);
    const w = w0 / 1.15;
    const L = IC_LEG.thigh;
    armour(ctx, w / 2 - 24, 4, 48, L - 4, IC_IRON, 10, LW);
    piston(ctx, w / 2 + 12, 16, L + 4, 14, DARK);
    hazard(ctx, w / 2 - 18, 22, 22, 8);
    rivets(ctx, w / 2 - 14, 40, w / 2 - 14, L - 10, 2, 2.6, STEEL);
    ctx.beginPath();
    ctx.arc(w / 2, L + 15, 15, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, w / 2 - 4, L + 11, 0, 16, [[0, shade(IC_GOLD, 0.4)], [1, shade(IC_GOLD, -0.5)]]), INK, LW);
  });
  add('shin', 64, IC_LEG.shin + 30, 0.5, 15 / (IC_LEG.shin + 30), (ctx, w0) => {
    ctx.scale(1.15, 1.15);
    const w = w0 / 1.15;
    const L = IC_LEG.shin;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 20, 6);
    ctx.lineTo(w / 2 + 20, 6);
    ctx.lineTo(w / 2 + 14, L + 8);
    ctx.lineTo(w / 2 - 14, L + 8);
    ctx.closePath();
    fillLine(ctx, metal(ctx, DARK, w / 2 - 20, 0, w / 2 + 20, L), INK, LW);
    piston(ctx, w / 2 - 5, 18, L, 12, IC_IRON);
    vents(ctx, w / 2 + 3, 24, 12, 30, 3);
  });
  // The boot: a massive iron kicker shoe pointing +x from the ankle, a gold toe cap and a heat-glowing sole.
  add('boot', 156, 96, 0.3, 0.3, (ctx, w0, h0) => {
    ctx.scale(1.2, 1.2);
    const h = h0 / 1.2;
    const ay = h * 0.3;
    ctx.beginPath();
    ctx.moveTo(20, ay - 18);
    ctx.lineTo(60, ay - 16);
    ctx.lineTo(96, ay + 4);
    ctx.quadraticCurveTo(126, ay + 10, 124, ay + 34);
    ctx.lineTo(122, ay + 46);
    ctx.lineTo(10, ay + 46);
    ctx.lineTo(8, ay + 10);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_IRON, 8, ay - 18, 80, ay + 46), INK, LW);
    // Toe cap.
    ctx.beginPath();
    ctx.moveTo(84, ay + 2);
    ctx.quadraticCurveTo(126, ay + 8, 124, ay + 34);
    ctx.lineTo(122, ay + 46);
    ctx.lineTo(88, ay + 46);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_GOLD, 84, ay, 124, ay + 46), INK, 3.5);
    rivets(ctx, 100, ay + 18, 100, ay + 38, 2, 2.6, shade(IC_GOLD, 0.4));
    // Sole, glowing hot along its seam.
    rr(ctx, 6, ay + 40, 120, 12, 4);
    fillLine(ctx, metal(ctx, DARK, 6, ay + 40, 60, ay + 52), INK, 3);
    ctx.fillStyle = rgba(HOT, 0.9);
    ctx.fillRect(14, ay + 44, 100, 3);
    hazard(ctx, 24, ay - 2, 50, 9);
    ctx.beginPath();
    ctx.arc(28, ay, 14, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, 24, ay - 4, 0, 15, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, LW);
    rivet(ctx, 28, ay, 5, STEEL);
  });

  // A bomb (on the conveyor, fired from the tubes) and a hot one being forged (pale, tinted).
  add('bomb', 44, 48, 0.5, 0.58, (ctx, w, h) => bomb(ctx, w / 2, h * 0.58, 16, 3));
  add('hotBomb', 52, 56, 0.5, 0.58, (ctx, w, h) => {
    const y = h * 0.58;
    ctx.beginPath();
    ctx.arc(w / 2, y, 19, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, w / 2 - 6, y - 6, 0, 22, [[0, [255, 255, 255]], [0.45, [255, 236, 210]], [1, [200, 150, 130]]]), 'rgba(60,10,0,0.95)', 3);
    // Glowing seams of the forge.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2, y, 12, -2.4, -0.9);
    ctx.stroke();
    rr(ctx, w / 2 - 6, y - 24, 12, 7, 2);
    fillLine(ctx, metal(ctx, IC_GOLD, w / 2 - 6, y - 24, w / 2 + 6, y - 17), INK, 2);
  });
  // A flame tongue (white, tinted; additive) and an ember; scrap for the death.
  add('flame', 40, 56, 0.5, 0.75, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(w / 2, 2);
    ctx.bezierCurveTo(w / 2 + 6, h * 0.35, w - 4, h * 0.55, w / 2 + 12, h - 6);
    ctx.quadraticCurveTo(w / 2, h, w / 2 - 12, h - 6);
    ctx.bezierCurveTo(4, h * 0.55, w / 2 - 6, h * 0.35, w / 2, 2);
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, h, [[0, [255, 255, 255], 0], [0.4, [255, 255, 255], 0.7], [1, [255, 255, 255], 1]]);
    ctx.fill();
  });
  // A cartoon flame (opaque, so it reads on the ice): red-orange with a dark rim, a gold heart, a white core.
  add('fire', 44, 62, 0.5, 0.78, (ctx, w, h) => {
    const tongue = (k: number) => {
      const cx = w / 2;
      ctx.beginPath();
      ctx.moveTo(cx + 3 * k, 3 + (1 - k) * h * 0.35);
      ctx.bezierCurveTo(cx + 8 * k, h * 0.3, cx + 19 * k, h * 0.5, cx + 16 * k, h - 10 * k - 3);
      ctx.quadraticCurveTo(cx, h - 1 - (1 - k) * 4, cx - 16 * k, h - 10 * k - 3);
      ctx.bezierCurveTo(cx - 19 * k, h * 0.55, cx - 4 * k, h * 0.4, cx - 6 * k, h * 0.2 + (1 - k) * h * 0.25);
      ctx.quadraticCurveTo(cx - 1, h * 0.3, cx + 3 * k, 3 + (1 - k) * h * 0.35);
      ctx.closePath();
    };
    tongue(1);
    fillLine(ctx, lgrad(ctx, 0, 0, 0, h, [[0, hex('#ff3a10')], [1, hex('#ff7a1a')]]), 'rgba(110,20,6,0.95)', 2.5);
    tongue(0.62);
    ctx.fillStyle = rgba(IC_GOLD);
    ctx.fill();
    tongue(0.3);
    ctx.fillStyle = '#fff6d0';
    ctx.fill();
  });
  add('scrap', 24, 20, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(2, h - 3);
    ctx.lineTo(8, 2);
    ctx.lineTo(w - 3, 6);
    ctx.lineTo(w - 6, h - 2);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_IRON, 0, 0, w, h), INK, 2);
  });

  // ---- Head-on and from behind.
  // A track unit seen end on: the belt wrapping over its idler (the rig runs the cleats over it), a mud guard with a
  // lamp socket on top, the frame's side plates. Pivot: its bottom middle.
  add('trackF', TF.w, TF.h, 0.5, 1, (ctx, w, h) => {
    const cx = w / 2;
    // The side plates of the frame, either side of the belt.
    rr(ctx, 2, 18, w - 4, h - 26, 12);
    fillLine(ctx, metal(ctx, IC_IRON, 2, 18, w, h), INK, LW);
    // The belt over the idler: dark rubber, lit down its middle like a drum.
    rr(ctx, 10, 14, w - 20, h - 16, 14);
    fillLine(ctx, lgrad(ctx, 10, 0, w - 10, 0, [[0, hex('#0c0c12')], [0.45, hex('#3a3c48')], [0.6, hex('#2a2c38')], [1, hex('#0a0a10')]]), INK, 3);
    // The mud guard over it, hazard striped, the lamp's socket.
    rr(ctx, 0, 4, w, 18, 6);
    fillLine(ctx, metal(ctx, shade(IC_IRON, 0.1), 0, 4, w * 0.6, 22), INK, 3);
    hazard(ctx, 6, 8, w - 12, 7);
    ctx.beginPath();
    ctx.arc(cx, 13, 7, 0, Math.PI * 2);
    fillLine(ctx, '#15151c', INK, 2.5);
    rivets(ctx, 6, h - 14, 6, 30, 3, 2.4, STEEL);
    rivets(ctx, w - 6, h - 14, w - 6, 30, 3, 2.4, STEEL);
  });
  // The armoured front of the hull, between the tracks: a dozer plate with the headlight sockets, a grille breathing
  // the core's heat, hazard bands, the deck's lip on top. Pivot: its bottom middle.
  add('hullF', 236, 124, 0.5, 1, (ctx, w, h) => {
    const cx = w / 2;
    // The deck seen over the plate's top edge.
    rr(ctx, 6, 2, w - 12, 22, 8);
    fillLine(ctx, metal(ctx, shade(IC_IRON, -0.15), 6, 2, w, 24), INK, 3);
    hazard(ctx, 20, 8, w - 40, 8);
    // The plate: a wedge, wide at the top.
    ctx.beginPath();
    ctx.moveTo(4, 20);
    ctx.lineTo(w - 4, 20);
    ctx.lineTo(w - 22, h - 4);
    ctx.lineTo(22, h - 4);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_IRON, 4, 20, cx, h), INK, LW);
    ctx.save();
    ctx.clip();
    scorch(ctx, 4, 20, w - 8, h - 24, 31);
    ctx.restore();
    seam(ctx, 16, 44, w - 16, 44);
    // Headlight sockets (the light is the rig's).
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * 58, 66, 15, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, DARK, cx + s * 58 - 15, 51, cx + s * 58 + 15, 81), INK, 3);
      ctx.beginPath();
      ctx.arc(cx + s * 58, 66, 10, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, cx + s * 58 - 3, 63, 0, 11, [[0, [255, 255, 240]], [0.5, [255, 230, 160]], [1, [180, 120, 60]]]), INK, 2);
    }
    // The heat grille in the middle.
    vents(ctx, cx - 36, 52, 72, 40, 5);
    rivets(ctx, cx - 44, 102, cx + 44, 102, 6, 2.8, STEEL);
    hazard(ctx, 30, h - 18, w - 60, 9);
  });
  // The back of the hull: the engine block, a big radiator glowing with heat, tail lamp sockets, a tow hitch.
  add('hullB', 236, 130, 0.5, 1, (ctx, w, h) => {
    const cx = w / 2;
    rr(ctx, 6, 2, w - 12, 22, 8);
    fillLine(ctx, metal(ctx, shade(IC_IRON, -0.15), 6, 2, w, 24), INK, 3);
    ctx.beginPath();
    ctx.moveTo(6, 18);
    ctx.lineTo(w - 6, 18);
    ctx.lineTo(w - 14, h - 6);
    ctx.lineTo(14, h - 6);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_IRON, 6, 18, cx, h), INK, LW);
    ctx.save();
    ctx.clip();
    scorch(ctx, 6, 18, w - 12, h - 24, 33);
    ctx.restore();
    // The radiator: a deep frame of glowing slats.
    rr(ctx, cx - 58, 30, 116, 58, 8);
    fillLine(ctx, metal(ctx, DARK, cx - 58, 30, cx, 88), INK, 3.5);
    rr(ctx, cx - 50, 36, 100, 46, 5);
    fillLine(ctx, radial(ctx, cx, 60, 6, 60, [[0, hex('#ffb060')], [0.5, hex('#c0401a')], [1, hex('#3a0c08')]]), INK, 2);
    for (let x = cx - 44; x <= cx + 44; x += 11) {
      rr(ctx, x - 3, 38, 6, 42, 2);
      fillLine(ctx, lgrad(ctx, x - 3, 0, x + 3, 0, [[0, shade(SOOT, 0.4)], [1, SOOT]]), INK, 1.5);
    }
    // Tail lamp sockets, exhaust ports, the hitch.
    for (const s of [-1, 1]) {
      rr(ctx, cx + s * 78 - 11, 34, 22, 30, 5);
      fillLine(ctx, metal(ctx, DARK, cx + s * 78 - 11, 34, cx + s * 78 + 11, 64), INK, 3);
      rr(ctx, cx + s * 78 - 7, 38, 14, 22, 3);
      fillLine(ctx, radial(ctx, cx + s * 78, 46, 0, 14, [[0, [255, 200, 200]], [0.5, [230, 40, 40]], [1, [90, 10, 14]]]), INK, 1.5);
      ellipse(ctx, cx + s * 74, 82, 9, 6);
      fillLine(ctx, radial(ctx, cx + s * 74, 82, 0, 9, [[0, hex('#ff8a3a')], [0.5, hex('#30100a')], [1, hex('#08080c')]]), INK, 2.5);
    }
    rr(ctx, cx - 14, 92, 28, 16, 4);
    fillLine(ctx, metal(ctx, STEEL, cx - 14, 92, cx + 14, 108), INK, 3);
    ctx.beginPath();
    ctx.arc(cx, 112, 8, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = rgba(STEEL);
    ctx.lineWidth = 3;
    ctx.stroke();
    hazard(ctx, 24, h - 20, w - 48, 9);
    rivets(ctx, 20, 26, w - 20, 26, 9, 2.6, STEEL);
  });
  // The conveyor's end, seen end on: a trough on a bracket with its roller (the bombs on it are the rig's). At the
  // back the hopper's feed drops into it. Pivot: its middle.
  add('chute', 64, 54, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    // Bracket.
    rr(ctx, cx - 8, h / 2, 16, h / 2 - 2, 4);
    fillLine(ctx, metal(ctx, DARK, cx - 8, h / 2, cx + 8, h), INK, 2.5);
    // The trough (a U), its lip.
    ctx.beginPath();
    ctx.moveTo(4, 8);
    ctx.lineTo(w - 4, 8);
    ctx.lineTo(w - 10, 32);
    ctx.quadraticCurveTo(cx, 40, 10, 32);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_IRON, 4, 8, cx, 40), INK, 3);
    ellipse(ctx, cx, 14, 24, 6);
    fillLine(ctx, '#15151c', INK, 2);
    ellipse(ctx, cx, 17, 18, 3.5);
    fillLine(ctx, metal(ctx, STEEL, cx - 18, 14, cx + 18, 20), INK, 1.5);
    hazard(ctx, 10, 24, w - 20, 6);
  });
  // The kicker boot head-on (its gold toe cap at us) and from behind (the heel, hot along the sole). Pivot: the ankle.
  add('bootF', 104, 84, 0.5, 0.26, (ctx, w, h) => {
    const cx = w / 2;
    // Ankle collar.
    rr(ctx, cx - 22, 4, 44, 26, 8);
    fillLine(ctx, metal(ctx, IC_IRON, cx - 22, 4, cx + 22, 30), INK, 3);
    // Shell.
    ctx.beginPath();
    ctx.moveTo(cx - 30, 22);
    ctx.lineTo(cx + 30, 22);
    ctx.quadraticCurveTo(cx + 50, 40, cx + 48, h - 14);
    ctx.lineTo(cx - 48, h - 14);
    ctx.quadraticCurveTo(cx - 50, 40, cx - 30, 22);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_IRON, cx - 50, 22, cx + 10, h), INK, LW);
    hazard(ctx, cx - 24, 28, 48, 8);
    // The gold toe cap facing us.
    ctx.beginPath();
    ctx.moveTo(cx - 40, h - 14);
    ctx.quadraticCurveTo(cx - 42, 44, cx, 42);
    ctx.quadraticCurveTo(cx + 42, 44, cx + 40, h - 14);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_GOLD, cx - 40, 42, cx + 20, h), INK, 3.5);
    rivets(ctx, cx - 24, h - 24, cx + 24, h - 24, 3, 2.6, shade(IC_GOLD, 0.4));
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ellipse(ctx, cx - 14, 52, 10, 4, -0.3);
    ctx.fill();
    // The sole, glowing hot along its seam.
    rr(ctx, cx - 50, h - 18, 100, 14, 4);
    fillLine(ctx, metal(ctx, DARK, cx - 50, h - 18, cx, h - 4), INK, 3);
    ctx.fillStyle = rgba(HOT, 0.9);
    ctx.fillRect(cx - 42, h - 13, 84, 3);
  });
  add('bootB', 104, 84, 0.5, 0.26, (ctx, w, h) => {
    const cx = w / 2;
    rr(ctx, cx - 22, 4, 44, 26, 8);
    fillLine(ctx, metal(ctx, IC_IRON, cx - 22, 4, cx + 22, 30), INK, 3);
    ctx.beginPath();
    ctx.moveTo(cx - 30, 22);
    ctx.lineTo(cx + 30, 22);
    ctx.lineTo(cx + 44, h - 14);
    ctx.lineTo(cx - 44, h - 14);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IC_IRON, cx - 44, 22, cx + 10, h), INK, LW);
    // The heel: a piston down its back into a round heel plate.
    piston(ctx, cx, 24, h - 26, 16, DARK);
    ctx.beginPath();
    ctx.arc(cx, h - 28, 12, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 3, h - 31, 0, 13, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, 3);
    rivet(ctx, cx, h - 28, 4, STEEL);
    for (const s of [-1, 1]) rivets(ctx, cx + s * 30, 36, cx + s * 36, h - 22, 3, 2.4, STEEL);
    rr(ctx, cx - 48, h - 18, 96, 14, 4);
    fillLine(ctx, metal(ctx, DARK, cx - 48, h - 18, cx, h - 4), INK, 3);
    ctx.fillStyle = rgba(HOT, 0.9);
    ctx.fillRect(cx - 40, h - 13, 80, 3);
    hazard(ctx, cx - 40, h - 22, 80, 4);
  });
  const paintOf = (k: string) => out.find((q) => q.key === `bin_${k}`)!.paint;
  // The far side's antenna and stacks in profile, and its tubes leaning away, darker.
  add('antenna_d', 46, 180, 0.5, 0.98, dark(paintOf('antenna'), 0.35));
  add('stack_d', 46, 130, 0.5, 0.98, dark(paintOf('stack'), 0.35));
  add('tube_d', 64, 92, 0.5, 0.94, dark(paintOf('tube'), 0.32));
  add('glow', 128, 128, 0.5, 0.5, softGlow);
  return out;
}
