// The space cadet: a chibi soldier in blue power armour (owner: mostly blue). Angular helmet with a chevron visor
// and swept fins, armoured chest, two-segment limbs and a jetpack. Painted as rig parts
// per facing; src/game/view/rigs.ts animates them. All sizes in world px (T = 96 per tile).
import { type C2D, type RGB, ellipse, fillLine, glow, hex, lgrad, radial, rgba, rr, shade } from './paint';

export type Facing = 'front' | 'back' | 'side';
const INK = 'rgba(8,10,26,0.95)';
const LW = 3;

export interface CadetColors {
  /** Main armour. */
  suit: RGB;
  /** Raised armour plates (lighter blue). */
  plate: RGB;
  /** Undersuit, joints, gloves, boots (deep navy-blue). */
  under: RGB;
  visor: RGB;
  /** Glow accents (visor band, core, thrusters, scarf). */
  light: RGB;
  /** Small white trim. */
  trim: RGB;
}

export const CADET_BLUE: CadetColors = {
  suit: hex('#2468f0'), plate: hex('#4f9bff'), under: hex('#14287a'), visor: hex('#0a1238'), light: hex('#3ee8ff'),
  trim: hex('#e6f2ff'),
};

/**
 * Every player's suit (owner, 2026-12-16): blue is player 1; co-op adds yellow, red and orange; Battle adds green,
 * purple, white and pink. Each keeps the cadet's dark visor and gets a glow that stands out against its suit.
 */
export const CADET_COLORS: readonly CadetColors[] = [
  CADET_BLUE,
  { suit: hex('#f0bc14'), plate: hex('#ffe066'), under: hex('#6a4606'), visor: hex('#1e1404'), light: hex('#fff7a8'), trim: hex('#fffbe8') },
  { suit: hex('#e03038'), plate: hex('#ff6a6e'), under: hex('#5e0c14'), visor: hex('#240408'), light: hex('#ffb070'), trim: hex('#ffe8e8') },
  { suit: hex('#ff7418'), plate: hex('#ffa64e'), under: hex('#6e2a06'), visor: hex('#241004'), light: hex('#ffe46a'), trim: hex('#fff0e0') },
  { suit: hex('#28b448'), plate: hex('#5ce07a'), under: hex('#0c541c'), visor: hex('#041e0a'), light: hex('#c4ff6a'), trim: hex('#e8ffe8') },
  { suit: hex('#8848e6'), plate: hex('#b48cff'), under: hex('#341274'), visor: hex('#120828'), light: hex('#f0b4ff'), trim: hex('#f4ecff') },
  { suit: hex('#dfe6f2'), plate: hex('#ffffff'), under: hex('#56658a'), visor: hex('#0e1628'), light: hex('#62e4ff'), trim: hex('#ffffff') },
  { suit: hex('#ff58b4'), plate: hex('#ff9ad6'), under: hex('#741656'), visor: hex('#28081e'), light: hex('#ffd8f2'), trim: hex('#fff0fa') },
];
/** Their names and a solid colour for each (HUD markers, lobby slots). */
export const PLAYER_COLOR_NAMES = ['BLUE', 'YELLOW', 'RED', 'ORANGE', 'GREEN', 'PURPLE', 'WHITE', 'PINK'] as const;
export const PLAYER_TINTS: readonly number[] = [0x2468f0, 0xf0bc14, 0xe03038, 0xff7418, 0x28b448, 0x8848e6, 0xdfe6f2, 0xff58b4];
/** The texture prefix of player colour i's cadet parts. */
export const cadetPrefix = (i: number): string => (i === 0 ? 'cadet' : `cadet${i}`);

/** Void bots (owner): an evil version of the cadet. Black armour, blood-red eyes and lights. */
export const CADET_VOID: CadetColors = {
  suit: hex('#1c1622'), plate: hex('#3a2e44'), under: hex('#07050b'), visor: hex('#14000a'), light: hex('#ff2a3a'),
  trim: hex('#7a2a34'),
};

export interface PartSpec {
  key: string;
  w: number;
  h: number;
  /** Pivot inside the texture (0..1). */
  ox: number;
  oy: number;
  paint: (ctx: C2D, w: number, h: number) => void;
}

/** Limb segment lengths (pivot to next joint), shared with the rig. */
export const CADET_LIMBS = { thigh: 11, upperArm: 15 };

export function cadetParts(prefix: string, c: CadetColors): PartSpec[] {
  const parts: PartSpec[] = [];
  const add = (key: string, w: number, h: number, ox: number, oy: number, paint: PartSpec['paint']) =>
    parts.push({ key: `${prefix}_${key}`, w, h, ox, oy, paint });

  for (const f of ['front', 'back', 'side'] as const) {
    add(`head_${f}`, 84, 72, 0.5, 0.9, (ctx, w, h) => helmet(ctx, w, h, c, f));
    add(`torso_${f}`, f === 'side' ? 36 : 48, 38, 0.5, 1, (ctx, w, h) => torso(ctx, w, h, c, f));
    add(`pack_${f}`, f === 'side' ? 22 : f === 'front' ? 60 : 50, f === 'front' ? 22 : 42, 0.5, f === 'front' ? 1 : 0.1, (ctx, w, h) => pack(ctx, w, h, c, f));
  }
  add('crack', 84, 72, 0.5, 0.9, (ctx, w, h) => visorCrack(ctx, w, h));
  add('pelvis', 34, 14, 0.5, 0.5, (ctx, w, h) => pelvis(ctx, w, h, c));
  add('pad', 24, 18, 0.5, 0.35, (ctx, w, h) => pad(ctx, w, h, c, 0));
  add('pad_dark', 24, 18, 0.5, 0.35, (ctx, w, h) => pad(ctx, w, h, c, -0.28));
  for (const [k, d] of [['', 0], ['_dark', -0.28]] as const) {
    add(`upper${k}`, 14, 19, 0.5, 0.13, (ctx, w, h) => upperArm(ctx, w, h, c, d));
    add(`fore${k}`, 16, 26, 0.5, 0.08, (ctx, w, h) => forearm(ctx, w, h, c, d));
    add(`thigh${k}`, 16, 15, 0.5, 0.1, (ctx, w, h) => thigh(ctx, w, h, c, d));
    add(`shin${k}`, 20, 20, 0.5, 0.08, (ctx, w, h) => shin(ctx, w, h, c, d, false));
    add(`shin_side${k}`, 24, 20, 0.42, 0.08, (ctx, w, h) => shin(ctx, w, h, c, d, true));
  }
  add('jet', 16, 30, 0.5, 0.05, (ctx, w, h) => {
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, h, [[0, [255, 255, 255], 0.95], [0.25, c.light, 0.9], [1, c.light, 0]]);
    ctx.beginPath();
    ctx.moveTo(w * 0.15, 0);
    ctx.quadraticCurveTo(w / 2, h * 1.1, w * 0.85, 0);
    ctx.closePath();
    ctx.fill();
  });
  // Death debris: loose bolts and bent armour plates.
  add('bolt', 12, 12, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.lineTo(w / 2 + Math.cos(a) * 5, h / 2 + Math.sin(a) * 5);
    }
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, w, h, [[0, [210, 220, 240]], [1, [90, 100, 130]]]), INK, 1.5);
    ctx.fillStyle = rgba([40, 48, 70]);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 1.8, 0, Math.PI * 2);
    ctx.fill();
  });
  add('shard', 18, 14, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(2, 4);
    ctx.lineTo(w - 3, 2);
    ctx.lineTo(w - 1, h - 5);
    ctx.lineTo(5, h - 2);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, 0, h, [[0, shade(c.plate, 0.2)], [1, shade(c.suit, -0.3)]]), INK, 2);
  });
  add('shadow', 64, 22, 0.5, 0.5, (ctx, w, h) => {
    ctx.fillStyle = radial(ctx, w / 2, h / 2, 0, w / 2, [[0, [0, 0, 16], 0.55], [1, [0, 0, 16], 0]]);
    ellipse(ctx, w / 2, h / 2, w / 2, h / 2);
    ctx.fill();
  });
  return parts;
}

// ---- Helmet ----------------------------------------------------------------------------------------------

function shellPath(ctx: C2D, cx: number, cy: number, r: number, f: Facing): void {
  ctx.beginPath();
  if (f === 'side') {
    ctx.moveTo(cx - r * 0.9, cy + r * 0.3);
    ctx.quadraticCurveTo(cx - r * 1.02, cy - r * 0.98, cx + r * 0.1, cy - r * 1.0);
    ctx.quadraticCurveTo(cx + r * 0.95, cy - r * 0.95, cx + r * 1.02, cy - r * 0.12);
    ctx.lineTo(cx + r * 0.92, cy + r * 0.6);
    ctx.lineTo(cx + r * 0.42, cy + r * 0.94);
    ctx.lineTo(cx - r * 0.55, cy + r * 0.9);
  } else {
    ctx.moveTo(cx, cy - r);
    ctx.quadraticCurveTo(cx + r * 0.98, cy - r * 0.98, cx + r, cy - r * 0.08);
    ctx.lineTo(cx + r * 0.9, cy + r * 0.56);
    ctx.lineTo(cx + r * 0.48, cy + r * 0.94);
    ctx.lineTo(cx - r * 0.48, cy + r * 0.94);
    ctx.lineTo(cx - r * 0.9, cy + r * 0.56);
    ctx.lineTo(cx - r, cy - r * 0.08);
    ctx.quadraticCurveTo(cx - r * 0.98, cy - r * 0.98, cx, cy - r);
  }
  ctx.closePath();
}

function fin(ctx: C2D, pts: [number, number][], c: CadetColors, k = 0): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, pts[0]![0], pts[0]![1], pts[2]![0], pts[2]![1], [[0, shade(c.plate, 0.25 + k)], [1, shade(c.suit, -0.25 + k)]]), INK, 2.5);
}

function helmet(ctx: C2D, w: number, h: number, c: CadetColors, f: Facing): void {
  const cx = w / 2;
  const cy = h * 0.54;
  const r = 27;
  // Swept-back side fins (behind the shell).
  if (f === 'side') {
    fin(ctx, [[cx - r * 0.05, cy - r * 0.2], [cx - r * 1.2, cy - r * 0.62], [cx - r * 0.95, cy + r * 0.02], [cx - r * 0.1, cy + r * 0.32]], c);
  } else {
    for (const s of [-1, 1]) {
      fin(ctx, [[cx + s * r * 0.9, cy - r * 0.3], [cx + s * r * 1.45, cy - r * 0.78], [cx + s * r * 1.3, cy - r * 0.05], [cx + s * r * 0.92, cy + r * 0.32]], c, -0.05);
    }
  }
  // Shell.
  shellPath(ctx, cx, cy, r, f);
  fillLine(ctx, radial(ctx, cx - r * 0.3, cy - r * 0.5, 2, r * 1.6, [[0, shade(c.plate, 0.35)], [0.45, c.suit], [1, shade(c.suit, -0.42)]]), INK, LW);
  // Panel line around the jaw.
  ctx.save();
  shellPath(ctx, cx, cy, r, f);
  ctx.clip();
  ctx.strokeStyle = rgba(shade(c.under, -0.1), 0.6);
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (f === 'side') {
    ctx.moveTo(cx - r * 0.9, cy + r * 0.35);
    ctx.lineTo(cx + r * 0.1, cy + r * 0.5);
  } else {
    ctx.moveTo(cx - r, cy + r * 0.5);
    ctx.lineTo(cx + r, cy + r * 0.5);
  }
  ctx.stroke();
  ctx.restore();
  // Crest ridge with a light strip (front to back over the top).
  if (f === 'side') {
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.45, cy - r * 0.92);
    ctx.quadraticCurveTo(cx - r * 0.3, cy - r * 1.28, cx - r * 1.22, cy - r * 0.86);
    ctx.lineTo(cx - r * 0.92, cy - r * 0.66);
    ctx.quadraticCurveTo(cx - r * 0.3, cy - r * 0.98, cx + r * 0.45, cy - r * 0.92);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, cy - r * 1.3, 0, cy - r * 0.6, [[0, shade(c.plate, 0.35)], [1, shade(c.plate, -0.2)]]), INK, 2.5);
    ctx.strokeStyle = rgba(c.light, 0.95);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.2, cy - r * 1.0);
    ctx.quadraticCurveTo(cx - r * 0.3, cy - r * 1.15, cx - r * 0.9, cy - r * 0.86);
    ctx.stroke();
  } else {
    rr(ctx, cx - r * 0.15, cy - r * 1.1, r * 0.3, f === 'back' ? r * 1.6 : r * 0.82, 4);
    fillLine(ctx, lgrad(ctx, cx - r * 0.15, 0, cx + r * 0.15, 0, [[0, shade(c.plate, 0.35)], [1, shade(c.plate, -0.25)]]), INK, 2.5);
    ctx.fillStyle = rgba(c.light, 0.95);
    ctx.fillRect(cx - 1.5, cy - r * 1.02, 3, f === 'back' ? r * 1.4 : r * 0.6);
  }
  if (f === 'back') {
    for (let k = 0; k < 3; k++) {
      for (const s of [-1, 1]) {
        ctx.fillStyle = rgba(shade(c.under, -0.2));
        rr(ctx, cx + s * r * 0.55 - 7, cy + r * 0.05 + k * 6, 14, 3, 1.5);
        ctx.fill();
      }
    }
    return;
  }
  // Chevron visor.
  ctx.beginPath();
  if (f === 'side') {
    ctx.moveTo(cx + r * 0.18, cy - r * 0.3);
    ctx.lineTo(cx + r * 1.03, cy - r * 0.3);
    ctx.lineTo(cx + r * 0.94, cy + r * 0.38);
    ctx.lineTo(cx + r * 0.55, cy + r * 0.64);
    ctx.lineTo(cx + r * 0.18, cy + r * 0.42);
  } else {
    ctx.moveTo(cx - r * 0.84, cy - r * 0.3);
    ctx.lineTo(cx + r * 0.84, cy - r * 0.3);
    ctx.lineTo(cx + r * 0.66, cy + r * 0.36);
    ctx.lineTo(cx + r * 0.16, cy + r * 0.66);
    ctx.lineTo(cx - r * 0.16, cy + r * 0.66);
    ctx.lineTo(cx - r * 0.66, cy + r * 0.36);
  }
  ctx.closePath();
  const vx0 = f === 'side' ? cx + r * 0.18 : cx - r * 0.84;
  const vx1 = f === 'side' ? cx + r * 1.03 : cx + r * 0.84;
  fillLine(ctx, lgrad(ctx, vx0, cy - r * 0.3, vx1, cy + r * 0.6, [[0, shade(c.visor, 0.35)], [0.5, c.visor], [1, shade(c.visor, -0.4)]]), INK, LW);
  ctx.save();
  ctx.clip();
  // Glowing eye band with two brighter slits.
  const by = cy - r * 0.02;
  glow(ctx, (vx0 + vx1) / 2, by, r * 0.9, c.light, 0.35);
  ctx.fillStyle = rgba(c.light, 0.85);
  rr(ctx, vx0 + 4, by - 3, vx1 - vx0 - 8, 6, 3);
  ctx.fill();
  ctx.fillStyle = rgba(shade(c.light, 0.7));
  if (f === 'side') {
    rr(ctx, cx + r * 0.6, by - 2.5, 10, 5, 2.5);
    ctx.fill();
  } else {
    for (const s of [-1, 1]) {
      rr(ctx, cx + s * r * 0.36 - 6, by - 2.5, 12, 5, 2.5);
      ctx.fill();
    }
  }
  // Reflection streak.
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(vx0, cy - r * 0.12);
  ctx.lineTo(vx0 + (vx1 - vx0) * 0.35, cy - r * 0.3);
  ctx.lineTo(vx0 + (vx1 - vx0) * 0.45, cy - r * 0.3);
  ctx.lineTo(vx0, cy - r * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Chin vents.
  if (f === 'front') {
    ctx.fillStyle = rgba(shade(c.under, -0.2));
    for (let k = 0; k < 3; k++) ctx.fillRect(cx - 9 + k * 7, cy + r * 0.76, 4, 4);
  }
}

function visorCrack(ctx: C2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h * 0.54;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 4, cy);
  ctx.lineTo(cx - 16, cy - 7);
  ctx.moveTo(cx - 4, cy);
  ctx.lineTo(cx + 10, cy - 7);
  ctx.lineTo(cx + 17, cy - 3);
  ctx.moveTo(cx - 4, cy);
  ctx.lineTo(cx + 1, cy + 13);
  ctx.moveTo(cx - 4, cy);
  ctx.lineTo(cx - 19, cy + 6);
  ctx.stroke();
}

// ---- Body ------------------------------------------------------------------------------------------------

function torso(ctx: C2D, w: number, h: number, c: CadetColors, f: Facing): void {
  // Undersuit block, then the armoured chest.
  rr(ctx, 4, 3, w - 8, h - 5, 9);
  fillLine(ctx, lgrad(ctx, 0, 0, 0, h, [[0, shade(c.under, 0.2)], [1, shade(c.under, -0.2)]]), INK, LW);
  if (f === 'side') {
    ctx.beginPath();
    ctx.moveTo(w * 0.35, 3);
    ctx.lineTo(w - 3, 5);
    ctx.lineTo(w - 6, h * 0.66);
    ctx.lineTo(w * 0.45, h * 0.78);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, w, h, [[0, shade(c.plate, 0.2)], [1, shade(c.suit, -0.25)]]), INK, 2.5);
    ctx.fillStyle = rgba(c.light, 0.95);
    rr(ctx, w - 12, 12, 4, 9, 2);
    ctx.fill();
    // Abs plates.
    ctx.fillStyle = rgba(shade(c.suit, -0.1));
    rr(ctx, w * 0.45, h * 0.8, w * 0.42, 5, 2);
    ctx.fill();
    return;
  }
  if (f === 'back') {
    // Spine plate.
    rr(ctx, w / 2 - 8, 4, 16, h - 10, 5);
    fillLine(ctx, lgrad(ctx, 0, 0, 0, h, [[0, shade(c.suit, 0.2)], [1, shade(c.suit, -0.3)]]), INK, 2.5);
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = rgba(shade(c.suit, -0.45));
      ctx.fillRect(w / 2 - 6, 10 + k * 8, 12, 2.5);
    }
    return;
  }
  // Chest plate: wide V with a glowing core.
  ctx.beginPath();
  ctx.moveTo(4, 4);
  ctx.lineTo(w - 4, 4);
  ctx.lineTo(w - 8, h * 0.55);
  ctx.lineTo(w / 2, h * 0.78);
  ctx.lineTo(8, h * 0.55);
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, 0, 0, 0, h * 0.8, [[0, shade(c.plate, 0.25)], [0.6, c.suit], [1, shade(c.suit, -0.25)]]), INK, 2.5);
  ctx.strokeStyle = rgba(c.trim, 0.8);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(9, 8);
  ctx.lineTo(w / 2 - 6, 8);
  ctx.stroke();
  // Core.
  glow(ctx, w / 2, h * 0.36, 11, c.light, 0.9);
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
    ctx.lineTo(w / 2 + Math.cos(a) * 5.5, h * 0.36 + Math.sin(a) * 5.5);
  }
  ctx.closePath();
  fillLine(ctx, rgba(shade(c.light, 0.55)), INK, 2);
  // Abs segments.
  ctx.fillStyle = rgba(shade(c.suit, -0.05));
  for (const s of [-1, 1]) {
    rr(ctx, w / 2 + s * 7 - 5, h * 0.8, 10, 5, 2);
    ctx.fill();
  }
}

function pelvis(ctx: C2D, w: number, h: number, c: CadetColors): void {
  rr(ctx, 2, 2, w - 4, h - 4, 4);
  fillLine(ctx, lgrad(ctx, 0, 0, 0, h, [[0, shade(c.suit, 0.1)], [1, shade(c.under, -0.1)]]), INK, 2.5);
  ctx.fillStyle = rgba(c.light, 0.95);
  rr(ctx, w / 2 - 4, h / 2 - 2.5, 8, 5, 2);
  ctx.fill();
}

function pack(ctx: C2D, w: number, h: number, c: CadetColors, f: Facing): void {
  if (f === 'front') {
    // Thruster tops peeking over the shoulders.
    for (const s of [-1, 1]) {
      rr(ctx, w / 2 + s * 20 - 7, 2, 14, h - 3, 5);
      fillLine(ctx, lgrad(ctx, 0, 0, 0, h, [[0, shade(c.plate, 0.1)], [1, shade(c.suit, -0.35)]]), INK, 2.5);
      ctx.fillStyle = rgba(c.light, 0.9);
      ctx.fillRect(w / 2 + s * 20 - 2, 5, 4, 3);
    }
    return;
  }
  if (f === 'side') {
    rr(ctx, 3, 3, w - 6, h - 10, 6);
    fillLine(ctx, lgrad(ctx, 0, 0, w, 0, [[0, shade(c.suit, -0.35)], [1, shade(c.plate, 0.05)]]), INK, LW);
    rr(ctx, 5, h - 11, w - 10, 9, 3);
    fillLine(ctx, rgba(shade(c.under, 0.15)), INK, 2.5);
    ctx.fillStyle = rgba(c.light, 0.9);
    ctx.fillRect(w / 2 - 2, 10, 4, 12);
    return;
  }
  // Back: armoured jetpack with twin nozzles.
  rr(ctx, 4, 3, w - 8, h - 12, 9);
  fillLine(ctx, lgrad(ctx, 0, 0, 0, h, [[0, shade(c.plate, 0.15)], [1, shade(c.suit, -0.35)]]), INK, LW);
  for (const s of [-1, 1]) {
    rr(ctx, w / 2 + s * 11 - 7, h - 13, 14, 11, 3);
    fillLine(ctx, rgba(shade(c.under, 0.15)), INK, 2.5);
  }
  ctx.fillStyle = rgba(c.light);
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    ctx.arc(w / 2, 10 + k * 7, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
  glow(ctx, w / 2, 17, 11, c.light, 0.4);
}

function pad(ctx: C2D, w: number, h: number, c: CadetColors, k: number): void {
  ctx.beginPath();
  ctx.moveTo(2, h - 3);
  ctx.quadraticCurveTo(1, 2, w / 2, 2);
  ctx.quadraticCurveTo(w - 1, 2, w - 2, h - 3);
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, 0, 0, 0, h, [[0, shade(c.plate, 0.3 + k)], [1, shade(c.suit, -0.25 + k)]]), INK, 2.5);
  ctx.strokeStyle = rgba(shade(c.trim, k), 0.85);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(5, h - 6);
  ctx.lineTo(w - 5, h - 6);
  ctx.stroke();
}

function upperArm(ctx: C2D, w: number, h: number, c: CadetColors, k: number): void {
  rr(ctx, 2.5, 1, w - 5, h - 2, 5);
  fillLine(ctx, lgrad(ctx, 0, 0, w, 0, [[0, shade(c.under, 0.3 + k)], [1, shade(c.under, -0.15 + k)]]), INK, 2.5);
}

function forearm(ctx: C2D, w: number, h: number, c: CadetColors, k: number): void {
  // Armoured bracer.
  rr(ctx, 1.5, 1, w - 3, h - 10, 5);
  fillLine(ctx, lgrad(ctx, 0, 0, w, 0, [[0, shade(c.plate, 0.15 + k)], [1, shade(c.suit, -0.3 + k)]]), INK, 2.5);
  ctx.fillStyle = rgba(c.light, k < 0 ? 0.5 : 0.95);
  ctx.fillRect(w / 2 - 1.5, 4, 3, 5);
  // Glove.
  ctx.beginPath();
  ctx.arc(w / 2, h - 7, 6, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, w / 2 - 2, h - 9, 1, 7, [[0, shade(c.under, 0.45 + k)], [1, shade(c.under, -0.1 + k)]]), INK, 2.5);
}

function thigh(ctx: C2D, w: number, h: number, c: CadetColors, k: number): void {
  rr(ctx, 2, 1, w - 4, h - 2, 5);
  fillLine(ctx, lgrad(ctx, 0, 0, w, 0, [[0, shade(c.under, 0.3 + k)], [1, shade(c.under, -0.15 + k)]]), INK, 2.5);
}

function shin(ctx: C2D, w: number, h: number, c: CadetColors, k: number, side: boolean): void {
  // Armoured shin.
  rr(ctx, side ? 3 : 3, 0, side ? 14 : w - 6, h - 7, 4);
  fillLine(ctx, lgrad(ctx, 0, 0, w, 0, [[0, shade(c.plate, 0.1 + k)], [1, shade(c.suit, -0.3 + k)]]), INK, 2.5);
  // Boot.
  if (side) rr(ctx, 1, h - 9, w - 2, 8, 4);
  else rr(ctx, 1, h - 9, w - 2, 8, 4);
  fillLine(ctx, lgrad(ctx, 0, h - 9, 0, h, [[0, shade(c.under, 0.3 + k)], [1, shade(c.under, -0.2 + k)]]), INK, 2.5);
  ctx.fillStyle = rgba(c.light, k < 0 ? 0.45 : 0.9);
  ctx.fillRect(side ? w - 9 : w / 2 - 3, h - 4, 6, 1.6);
}
