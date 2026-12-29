// Bombs, flames, pickups, portal, hazards, projectiles and particles.
import { T } from '../config';
import { scrapGear, scrapNut, scrapPile, scrapPlate } from './icons';
import { type C2D, type RGB, chamfer, ellipse, fillLine, glow, hex, lgrad, radial, rng, rr, shade, star, vgrad } from './paint';

const INK = 'rgba(6,8,22,0.95)';

// ---- Bombs ----

/** Bomb colours from Cosmetics (owner, 2026-12-17): the shell of a normal bomb, and of a remote one (a shade lighter). */
export const BOMB_SHELLS: Record<'blue' | 'red' | 'orange' | 'white', [RGB, RGB]> = {
  blue: [hex('#1f5fe0'), hex('#3a7cf4')],
  red: [hex('#c81e32'), hex('#e03a4c')],
  orange: [hex('#f06a12'), hex('#ff8a3a')],
  white: [hex('#dfe5f0'), hex('#f2f5fb')],
};

export function paintBomb(ctx: C2D, kind: 'normal' | 'golden' | 'remote' | 'golden_remote' | 'boss' | 'boss_remote' | 'boss_hot' | 'boss_hot_remote', shell?: RGB): void {
  // The Inferno Core's remote bombs (owner, 2026-12-18): its spiked bomb with a detonator on top (antenna, red eye).
  if (kind === 'boss_remote' || kind === 'boss_hot_remote') {
    paintBomb(ctx, kind === 'boss_remote' ? 'boss' : 'boss_hot');
    const cx = T / 2;
    const cy = T * 0.56;
    rr(ctx, cx - 14, cy - 10, 28, 16, 4);
    fillLine(ctx, '#12030c', INK, 2.5);
    glow(ctx, cx, cy - 2, 12, hex('#ff2a3a'), 0.8);
    ctx.fillStyle = '#ff5a6a';
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + 16, cy - 24);
    ctx.lineTo(cx + 24, cy - 46);
    ctx.stroke();
    ctx.strokeStyle = '#c9a0d8';
    ctx.lineWidth = 2;
    ctx.stroke();
    glow(ctx, cx + 24, cy - 47, 9, hex('#ff2a3a'), 0.95);
    return;
  }
  const w = T;
  const cx = w / 2;
  const cy = w * 0.56;
  const r = 31;
  const gold = kind === 'golden' || kind === 'golden_remote';
  const body: RGB = shell ?? (gold ? hex('#ffc93c') : kind === 'remote' ? hex('#2b3a66') : kind === 'boss' ? hex('#5a1050') : kind === 'boss_hot' ? hex('#3a0a0c') : hex('#1c2446'));
  const core: RGB = kind === 'golden' ? hex('#fff6c0') : kind === 'boss' ? hex('#ff3fa4') : kind === 'remote' ? hex('#ff4a5a') : hex('#3ee8ff');
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,16,0.45)';
  ellipse(ctx, cx, cy + r * 0.85, r * 0.95, r * 0.32);
  ctx.fill();
  const hot = kind === 'boss_hot';
  if (kind === 'boss' || hot) {
    // Spikes; longer and red-hot on an enraged Inferno Core's (owner, 2026-12-29).
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a - 0.2) * r * 0.9, cy + Math.sin(a - 0.2) * r * 0.9);
      ctx.lineTo(cx + Math.cos(a) * r * (hot ? 1.5 : 1.35), cy + Math.sin(a) * r * (hot ? 1.5 : 1.35));
      ctx.lineTo(cx + Math.cos(a + 0.2) * r * 0.9, cy + Math.sin(a + 0.2) * r * 0.9);
      ctx.closePath();
      fillLine(ctx, hot ? radial(ctx, cx, cy, r * 0.8, r * 1.5, [[0, hex('#d81e10')], [0.6, hex('#ff7a1a')], [1, hex('#fff0a0')]]) : '#c9a0d8', INK, 2.5);
    }
  }
  // Sphere.
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, cx - r * 0.35, cy - r * 0.4, 2, r * 1.3, [[0, shade(body, 0.55)], [0.5, body], [1, shade(body, -0.6)]]), INK, 3.5);
  // Plain sphere: no ring or band around it (owner).
  void core;
  if (hot) {
    // Its shell cracked, molten inside; the middle stays dark for the count.
    for (const pts of [[[-30, -4], [-20, -9], [-17, -18], [-8, -25]], [[29, -8], [20, -12], [17, -21]], [[-27, 12], [-17, 14], [-11, 23], [-13, 28]], [[27, 13], [17, 15], [12, 22], [3, 21], [1, 30]]] as const) {
      for (const [lw, col] of [[7, 'rgba(255,60,10,0.55)'], [3.6, '#ff8a1e'], [1.5, '#fff2a8']] as const) {
        ctx.beginPath();
        for (const [x, y] of pts) ctx.lineTo(cx + x, cy + y);
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.stroke();
      }
    }
  }
  if (kind === 'remote' || kind === 'golden_remote') {
    // LED display panel (the frozen red timer text is drawn on top by the view).
    rr(ctx, cx - 20, cy - 12, 40, 20, 4);
    fillLine(ctx, '#0a0306', INK, 2.5);
    // Antenna.
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.55, cy - r * 0.75);
    ctx.lineTo(cx + r * 0.85, cy - r * 1.35);
    ctx.stroke();
    glow(ctx, cx + r * 0.85, cy - r * 1.38, 8, hex('#ff4a5a'), 0.9);
  } else {
    // Fuse collar (the fuse itself is drawn live by the view and burns down).
    rr(ctx, cx - 9, cy - r - 6, 18, 11, 4);
    fillLine(ctx, lgrad(ctx, 0, cy - r - 6, 0, cy - r + 5, [[0, hex('#c3cadc')], [1, hex('#5d6680')]]), INK, 2.5);
  }
  // Highlight.
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ellipse(ctx, cx - r * 0.38, cy - r * 0.42, r * 0.28, r * 0.16, -0.6);
  ctx.fill();
}

/**
 * The Void Reaper's black bomb (owner, 2026-12-18): a bomb of pitch, violet light leaking from its cracks, a pale
 * crescent (its scythe) on its face. Its flames run without end and kill outright, so it has to read at a glance.
 */
export function paintVoidBomb(ctx: C2D): void {
  const cx = T / 2;
  const cy = T * 0.56;
  glow(ctx, cx, cy, 46, hex('#8a3cff'), 0.55);
  paintBomb(ctx, 'normal', hex('#0a0510'));
  const r = rng(91);
  ctx.lineCap = 'round';
  for (let k = 0; k < 5; k++) {
    // Cracks from the middle outward, glowing violet.
    const a = (k / 5) * Math.PI * 2 + r() * 0.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8);
    const m = a + (r() - 0.5) * 0.7;
    ctx.lineTo(cx + Math.cos(m) * 18, cy + Math.sin(m) * 18);
    ctx.lineTo(cx + Math.cos(a) * 27, cy + Math.sin(a) * 27);
    ctx.strokeStyle = 'rgba(164,86,255,0.55)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#e2c8ff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  // The crescent.
  ctx.fillStyle = '#efe4ff';
  ctx.beginPath();
  ctx.arc(cx - 2, cy, 13, Math.PI * 0.35, Math.PI * 1.65);
  ctx.arc(cx + 4, cy - 2, 10, Math.PI * 1.55, Math.PI * 0.45, true);
  ctx.closePath();
  ctx.fill();
  glow(ctx, cx, cy, 10, hex('#c9a0ff'), 0.5);
}

/** Omega Prime's nuclear missile, nose down (owner, 2026-12-18: they fall slowly, like asteroids). 64 x 160. */
export function paintNuke(ctx: C2D): void {
  const w = 64;
  const cx = w / 2;
  // Fins.
  ctx.fillStyle = '#3a4256';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 12, 10);
    ctx.lineTo(cx + s * 28, 2);
    ctx.lineTo(cx + s * 28, 26);
    ctx.lineTo(cx + s * 12, 40);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0b0d1c';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  // Body, a hazard band, the warhead.
  rr(ctx, cx - 13, 4, 26, 112, 10);
  fillLine(ctx, '#c9d0dc', '#0b0d1c', 3);
  ctx.fillStyle = '#ffd23a';
  ctx.fillRect(cx - 12, 52, 24, 16);
  ctx.fillStyle = '#1a1a1a';
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    ctx.moveTo(cx - 12 + k * 8, 52);
    ctx.lineTo(cx - 12 + k * 8 + 6, 52);
    ctx.lineTo(cx - 12 + k * 8, 68);
    ctx.lineTo(cx - 12 + k * 8 - 6, 68);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#1b2034';
  ctx.beginPath();
  ctx.moveTo(cx - 13, 110);
  ctx.quadraticCurveTo(cx - 13, 150, cx, 158);
  ctx.quadraticCurveTo(cx + 13, 150, cx + 13, 110);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0b0d1c';
  ctx.lineWidth = 3;
  ctx.stroke();
  glow(ctx, cx, 132, 12, hex('#9cff4a'), 0.75);
  ctx.fillStyle = '#e8ffd0';
  ctx.beginPath();
  ctx.arc(cx, 132, 4, 0, Math.PI * 2);
  ctx.fill();
}

export function paintSpark(ctx: C2D): void {
  const s = 32;
  glow(ctx, s / 2, s / 2, s / 2, hex('#ffd23a'), 0.95);
  ctx.fillStyle = '#ffffff';
  star(ctx, s / 2, s / 2, 3, 10, 4, 0.3);
  ctx.fill();
}

// ---- Flames: centre, arm, tip. colour sets: player (orange plasma), golden, boss (magenta) ----

export type FlameColor = 'fire' | 'gold' | 'boss' | 'echo' | 'red' | 'blue' | 'purple' | 'black';
/** Outer, middle and core colours of each kind of flame. */
export const FLAME: Record<FlameColor, [RGB, RGB, RGB]> = {
  fire: [hex('#ff4a1a'), hex('#ffb02e'), hex('#fff6d0')],
  gold: [hex('#ffa31a'), hex('#ffe14a'), hex('#ffffff')],
  boss: [hex('#a0109a'), hex('#ff3fa4'), hex('#ffd6f0')],
  // Echo Bombs' second burst with the usual flames (choice): cold blue plasma, so it reads as the echo.
  echo: [hex('#1f6bff'), hex('#4fc8ff'), hex('#e8fbff')],
  // Flame colours from Cosmetics (owner, 2026-12-17). Blue is a deep royal blue, apart from the echo's cyan; black
  // burns dark inside a violet rim, so it still shows on any floor.
  red: [hex('#c0101e'), hex('#ff2e3e'), hex('#ffd8d4')],
  blue: [hex('#1c2ee0'), hex('#4a64ff'), hex('#dfe6ff')],
  purple: [hex('#6a16d0'), hex('#a456ff'), hex('#f2e2ff')],
  black: [hex('#7a2cc8'), hex('#24102e'), hex('#050208')],
};

/** The light a flame of each kind throws round it (an additive glow). */
export const FLAME_GLOW: Record<FlameColor, number> = {
  fire: 0xff8a2a, gold: 0xffe14a, boss: 0xff3fa4, echo: 0x4fc8ff, red: 0xff2e3e, blue: 0x4a64ff, purple: 0xa456ff, black: 0x8a3cff,
};

export function paintFlame(ctx: C2D, part: 'c' | 'arm' | 'tip', col: FlameColor, frame: number): void {
  const [outer, mid, core] = FLAME[col];
  const w = T;
  const r = rng(50 + frame * 13 + part.length);
  const wob = () => (r() - 0.5) * 6;
  ctx.save();
  if (part === 'c') {
    for (const [c, s, a] of [[outer, 46, 0.9], [mid, 37, 0.95], [core, 22, 1]] as const) {
      ctx.fillStyle = radial(ctx, w / 2, w / 2, 0, s, [[0, c, a], [0.8, c, a * 0.9], [1, c, 0]]);
      ctx.beginPath();
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        const rad = s * (k % 2 ? 0.82 : 1) + wob();
        ctx.lineTo(w / 2 + Math.cos(ang) * rad, w / 2 + Math.sin(ang) * rad);
      }
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Horizontal band; tip is rounded on the right.
    const tip = part === 'tip';
    for (const [c, hh, a] of [[outer, 30, 0.9], [mid, 22, 0.95], [core, 11, 1]] as const) {
      ctx.fillStyle = lgrad(ctx, 0, w / 2 - hh, 0, w / 2 + hh, [[0, c, 0], [0.25, c, a], [0.75, c, a], [1, c, 0]]);
      ctx.beginPath();
      ctx.moveTo(0, w / 2 - hh + wob());
      for (let x = 12; x <= (tip ? w * 0.62 : w); x += 12) ctx.lineTo(x, w / 2 - hh + wob());
      if (tip) ctx.quadraticCurveTo(w * 0.95, w / 2 + wob(), w * 0.62, w / 2 + hh + wob());
      for (let x = tip ? w * 0.62 : w; x >= 0; x -= 12) ctx.lineTo(x, w / 2 + hh + wob());
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

export function paintPuff(ctx: C2D, c: RGB): void {
  const s = 64;
  ctx.fillStyle = radial(ctx, s / 2, s / 2, 0, s / 2, [[0, c, 0.8], [0.6, c, 0.45], [1, c, 0]]);
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
  ctx.fill();
}

export function paintDot(ctx: C2D, c: RGB, s: number): void {
  glow(ctx, s / 2, s / 2, s / 2, c, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

// ---- Pickups ----

/** Scraps on the floor (owner: metal scraps, not coins): a nut, or a heap for the big drops. */
export function paintCoin(ctx: C2D, big: boolean): void {
  const cx = T / 2;
  const cy = T / 2;
  // Owner: twice the size they were.
  ctx.fillStyle = 'rgba(0,0,16,0.35)';
  ellipse(ctx, cx, cy + (big ? 34 : 30), big ? 42 : 34, big ? 11 : 10);
  ctx.fill();
  glow(ctx, cx, cy, big ? 46 : 40, [200, 220, 255], 0.35);
  if (big) scrapPile(ctx, cx, cy + 2, 46);
  else {
    scrapNut(ctx, cx - 8, cy + 4, 24);
    scrapGear(ctx, cx + 18, cy - 14, 16);
  }
}

/**
 * Scrap pickups (owner: three sizes, a few looks each, picked at random; the bigger the heap, the more it's worth).
 * tier 0: a piece or two; 1: a handful; 2: a big glinting heap.
 */
export function paintScrap(ctx: C2D, tier: 0 | 1 | 2, variant: number): void {
  const cx = T / 2;
  const cy = T / 2;
  const sh = [30, 36, 44][tier]!;
  ctx.fillStyle = 'rgba(0,0,16,0.35)';
  ellipse(ctx, cx, cy + sh - 4, sh, 10 + tier);
  ctx.fill();
  glow(ctx, cx, cy, [36, 42, 50][tier]!, tier === 2 ? [255, 220, 140] : [200, 220, 255], [0.3, 0.38, 0.5][tier]!);
  if (tier === 0) {
    if (variant === 0) {
      scrapNut(ctx, cx - 8, cy + 4, 22);
      scrapGear(ctx, cx + 16, cy - 12, 14);
    } else if (variant === 1) {
      scrapGear(ctx, cx, cy, 24);
    } else {
      scrapPlate(ctx, cx - 2, cy + 6, 24);
      scrapNut(ctx, cx + 14, cy - 10, 12);
    }
  } else if (tier === 1) {
    if (variant === 0) {
      scrapPlate(ctx, cx - 10, cy + 12, 22);
      scrapGear(ctx, cx + 14, cy + 6, 18);
      scrapNut(ctx, cx - 6, cy - 12, 15);
    } else if (variant === 1) {
      scrapGear(ctx, cx - 12, cy + 8, 20);
      scrapGear(ctx, cx + 14, cy - 4, 15);
      scrapNut(ctx, cx + 4, cy + 18, 12);
    } else {
      scrapNut(ctx, cx - 14, cy + 10, 16);
      scrapPlate(ctx, cx + 10, cy + 10, 20);
      scrapNut(ctx, cx + 2, cy - 12, 14);
      scrapGear(ctx, cx + 22, cy - 16, 10);
    }
  } else {
    // Big heaps: a pile plus extra bits around it and a few glints.
    const r = rng(31 + variant * 7);
    scrapPile(ctx, cx, cy + 6, 46);
    if (variant === 0) {
      scrapGear(ctx, cx - 30, cy + 18, 14);
      scrapNut(ctx, cx + 30, cy + 20, 12);
    } else if (variant === 1) {
      scrapPlate(ctx, cx + 28, cy + 16, 16);
      scrapGear(ctx, cx - 26, cy - 14, 12);
      scrapNut(ctx, cx - 30, cy + 22, 10);
    } else {
      scrapGear(ctx, cx + 26, cy - 18, 15);
      scrapGear(ctx, cx - 28, cy + 16, 13);
      scrapNut(ctx, cx + 30, cy + 22, 11);
    }
    ctx.fillStyle = 'rgba(255,250,220,0.95)';
    for (let k = 0; k < 4; k++) {
      const s = 5 + r() * 4;
      star(ctx, cx + (r() - 0.5) * 70, cy + (r() - 0.5) * 50, s * 0.35, s, 4);
      ctx.fill();
    }
  }
}

// ---- Portal ----

export function paintPortal(ctx: C2D, open: boolean): void {
  const w = T;
  const c = w / 2;
  ellipse(ctx, c, c + 4, 42, 36);
  fillLine(ctx, '#2a3150', INK, 3);
  ellipse(ctx, c, c, 40, 34);
  fillLine(ctx, lgrad(ctx, 0, 0, 0, w, [[0, hex('#8f98b5')], [1, hex('#3d4560')]]), INK, 3);
  ellipse(ctx, c, c, 31, 26);
  if (open) {
    fillLine(ctx, radial(ctx, c, c, 2, 32, [[0, hex('#ffffff')], [0.35, hex('#7ff6ff')], [0.75, hex('#3a5aff')], [1, hex('#160a4a')]]), INK, 3);
  } else {
    fillLine(ctx, radial(ctx, c, c, 2, 32, [[0, hex('#5a2030')], [1, hex('#16080e')]]), INK, 3);
    // Lock bars.
    ctx.strokeStyle = '#ff4a5a';
    ctx.lineWidth = 4;
    for (const dx of [-12, 0, 12]) {
      ctx.beginPath();
      ctx.moveTo(c + dx, c - 22);
      ctx.lineTo(c + dx, c + 22);
      ctx.stroke();
    }
  }
  // Chevron lights around the rim.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const x = c + Math.cos(a) * 36;
    const y = c + Math.sin(a) * 30;
    ctx.fillStyle = open ? '#7ff6ff' : '#ff4a5a';
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function paintSwirl(ctx: C2D): void {
  const w = T;
  const c = w / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 3;
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    for (let t = 0; t < 1; t += 0.02) {
      const a = t * Math.PI * 3 + (k * Math.PI * 2) / 3;
      const r = 4 + t * 26;
      ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r * 0.85);
    }
    ctx.stroke();
  }
}

// ---- Hazards ----

/** Telegraph tile: rounded red warning plate (tinted per style in the view). */
export function paintWarn(ctx: C2D): void {
  const w = T;
  rr(ctx, 6, 6, w - 12, w - 12, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', w / 2, w / 2 + 2);
}

export function paintTarget(ctx: C2D): void {
  const w = T;
  const c = w / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 5;
  ellipse(ctx, c, c, 40, 34);
  ctx.stroke();
  ctx.lineWidth = 3;
  ellipse(ctx, c, c, 24, 20);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ellipse(ctx, c, c, 40, 34);
  ctx.fill();
}

export function paintAsteroid(ctx: C2D): void {
  const w = T;
  const c = w / 2;
  // The rock alone (its burning tail is a separate image that trails behind it: owner, no spinning tail).
  glow(ctx, c, c, 34, hex('#ff7a2a'), 0.55);
  ctx.beginPath();
  const pts = 12;
  const r = rng(77);
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rad = 20 + r() * 5;
    ctx.lineTo(c + Math.cos(a) * rad, c + Math.sin(a) * rad);
  }
  ctx.closePath();
  fillLine(ctx, radial(ctx, c + 6, c - 8, 2, 28, [[0, hex('#fff0b0')], [0.3, hex('#ff9a3c')], [0.65, hex('#7a3a2a')], [1, hex('#2a1a20')]]), INK, 3);
  // Craters.
  ctx.fillStyle = 'rgba(40,20,20,0.55)';
  for (const [x, y, rr2] of [[-7, 5, 4], [6, 8, 3], [-2, -6, 3]] as const) {
    ctx.beginPath();
    ctx.arc(c + x, c + y, rr2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Size of the asteroid's burning tail texture; the rock sits at (W/2, H - W/2), the flames stream upwards. */
export const ASTEROID_TAIL = { w: 96, h: 340 };

export function paintAsteroidTail(ctx: C2D): void {
  const { w, h } = ASTEROID_TAIL;
  const cx = w / 2;
  const base = h - w / 2;
  // Flame tongues: several wavy layers, wide and red outside, narrow and white-hot at the core (owner: flamier).
  const layers: [number, number, RGB, number][] = [
    [44, h * 0.98, hex('#ff3a1a'), 0.55],
    [34, h * 0.85, hex('#ff7a1a'), 0.75],
    [24, h * 0.66, hex('#ffb02e'), 0.85],
    [14, h * 0.45, hex('#ffe680'), 0.95],
    [7, h * 0.25, hex('#ffffff'), 0.95],
  ];
  const r = rng(13);
  for (const [half, len, col, alpha] of layers) {
    ctx.fillStyle = lgrad(ctx, cx, base, cx, base - len, [[0, col, alpha], [0.55, col, alpha * 0.7], [1, col, 0]]);
    ctx.beginPath();
    ctx.moveTo(cx - half, base);
    const steps = 9;
    // Left edge up to the tip, wobbling like flame tongues.
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const wob = Math.sin(t * 9 + half) * half * 0.22 * t + (r() - 0.5) * half * 0.25;
      ctx.lineTo(cx - half * (1 - t) ** 0.8 + wob, base - len * t);
    }
    for (let i = steps; i >= 1; i--) {
      const t = i / steps;
      const wob = Math.sin(t * 8 + half * 2) * half * 0.22 * t + (r() - 0.5) * half * 0.25;
      ctx.lineTo(cx + half * (1 - t) ** 0.8 + wob, base - len * t);
    }
    ctx.lineTo(cx + half, base);
    ctx.arc(cx, base, half, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
  }
  // Embers flying off the tail.
  for (let i = 0; i < 26; i++) {
    const t = r();
    const x = cx + (r() - 0.5) * 60 * (0.3 + t);
    const y = base - t * h * 0.9;
    ctx.fillStyle = `rgba(255,${Math.round(150 + r() * 100)},60,${(0.9 - t * 0.7).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + r() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function paintBeamSeg(ctx: C2D, c: RGB): void {
  const w = T;
  ctx.fillStyle = lgrad(ctx, 0, w / 2 - 16, 0, w / 2 + 16, [[0, c, 0], [0.3, c, 0.55], [0.5, [255, 255, 255], 1], [0.7, c, 0.55], [1, c, 0]]);
  ctx.fillRect(0, w / 2 - 16, w, 32);
}

export function paintProjectile(ctx: C2D, style: 'bolt' | 'orb' | 'shard' | 'goo' | 'spark' | 'warp' | 'hex'): void {
  const s = 48;
  const c = s / 2;
  if (style === 'warp') {
    // The Warp Weaver's nova bolt: a four-point star of violet light round a white-hot heart.
    glow(ctx, c, c, c, hex('#c74bff'), 0.85);
    glow(ctx, c, c, c * 0.55, hex('#7ff6ff'), 0.7);
    star(ctx, c, c, 4, 19, 4, 0);
    fillLine(ctx, radial(ctx, c, c, 1, 18, [[0, hex('#ffffff')], [0.45, hex('#f0c8ff')], [1, hex('#c74bff')]]), INK, 2);
    star(ctx, c, c, 2.5, 9, 4, Math.PI / 4);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    return;
  }
  if (style === 'hex') {
    // The Flicker's bolt: a pink crystal shard with a cyan ghost of itself (it glitches), pointing along +x.
    glow(ctx, c, c, c, hex('#ff3fa4'), 0.8);
    const shard = (dx: number, dy: number) => {
      ctx.beginPath();
      ctx.moveTo(c + 17 + dx, c + dy);
      ctx.lineTo(c + 2 + dx, c - 8 + dy);
      ctx.lineTo(c - 15 + dx, c - 3 + dy);
      ctx.lineTo(c - 11 + dx, c + 5 + dy);
      ctx.lineTo(c + 2 + dx, c + 8 + dy);
      ctx.closePath();
    };
    shard(-3, -2);
    ctx.fillStyle = 'rgba(80,240,255,0.55)';
    ctx.fill();
    shard(0, 0);
    fillLine(ctx, lgrad(ctx, c - 15, c - 8, c + 17, c + 8, [[0, hex('#ff3fa4')], [0.5, hex('#ffd6f0')], [1, hex('#ffffff')]]), INK, 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(c - 10, c);
    ctx.lineTo(c + 12, c);
    ctx.stroke();
    return;
  }
  const col = style === 'bolt' ? hex('#ff4a5a') : style === 'orb' ? hex('#c74bff') : style === 'shard' ? hex('#7ff6ff') : style === 'goo' ? hex('#9bff4a') : hex('#ffb02e');
  glow(ctx, c, c, c, col, 0.8);
  if (style === 'shard') {
    ctx.beginPath();
    ctx.moveTo(c, c - 14);
    ctx.lineTo(c + 7, c);
    ctx.lineTo(c, c + 14);
    ctx.lineTo(c - 7, c);
    ctx.closePath();
    fillLine(ctx, '#ffffff', INK, 2);
  } else {
    ctx.beginPath();
    ctx.arc(c, c, style === 'orb' ? 11 : 8, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 2, c - 2, 1, 12, [[0, hex('#ffffff')], [1, col]]), INK, 2);
  }
}

/**
 * Lingering fire (owner, 2026-12-16: like an actual fire): one flame tongue rising from its base, w x h - a red-orange
 * outside, a hotter yellow inside and a white heart low down, soft-edged for additive drawing. The view stands three
 * of them on each burning cell and makes them flicker.
 */
export function paintFireTongue(ctx: C2D, w: number, h: number): void {
  const cx = w / 2;
  const layer = (cw: number, top: number, c0: RGB, c1: RGB, a: number, blur: number) => {
    ctx.save();
    ctx.filter = `blur(${blur}px)`;
    ctx.beginPath();
    ctx.moveTo(cx, h * top);
    ctx.bezierCurveTo(cx + w * cw * 0.35, h * (top + 0.22), cx + w * cw, h * 0.6, cx + w * cw * 0.82, h * 0.84);
    ctx.quadraticCurveTo(cx, h * 1.02, cx - w * cw * 0.82, h * 0.84);
    ctx.bezierCurveTo(cx - w * cw, h * 0.6, cx - w * cw * 0.35, h * (top + 0.22), cx, h * top);
    ctx.closePath();
    ctx.fillStyle = vgrad(ctx, h * top, h, [[0, c0, 0], [0.35, c0, a * 0.8], [1, c1, a]]);
    ctx.fill();
    ctx.restore();
  };
  layer(0.44, 0.04, hex('#ff2a0a'), hex('#ff6a14'), 0.95, 2.5);
  layer(0.3, 0.26, hex('#ff8a1a'), hex('#ffc83a'), 1, 1.8);
  layer(0.15, 0.52, hex('#ffe070'), hex('#fffbe6'), 1, 1.2);
}

/** The soot a lingering fire leaves under it, darkest in the middle. */
export function paintScorch(ctx: C2D): void {
  const s = T;
  const r = rng(77);
  for (let k = 0; k < 8; k++) {
    const x = s / 2 + (r() - 0.5) * s * 0.3;
    const y = s / 2 + (r() - 0.5) * s * 0.22;
    const rad = s * (0.16 + r() * 0.16);
    ctx.fillStyle = radial(ctx, x, y, 0, rad, [[0, [14, 8, 12], 0.5], [1, [14, 8, 12], 0]]);
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function paintPuddle(ctx: C2D): void {
  const s = T;
  ctx.fillStyle = radial(ctx, s / 2, s / 2, 4, s / 2, [[0, hex('#d2ff8a'), 0.9], [0.7, hex('#6ad21a'), 0.75], [1, hex('#3a8a10'), 0]]);
  ellipse(ctx, s / 2, s / 2, s * 0.46, s * 0.4);
  ctx.fill();
}

export function paintBubble(ctx: C2D): void {
  const s = 24;
  ctx.strokeStyle = 'rgba(220,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s / 2 - 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.arc(s / 2 - 3, s / 2 - 3, 2.5, 0, Math.PI * 2);
  ctx.fill();
}

export function paintCaustics(ctx: C2D, w: number, h: number): void {
  const r = rng(4);
  ctx.strokeStyle = 'rgba(160,255,240,0.16)';
  ctx.lineWidth = 3;
  for (let k = 0; k < 26; k++) {
    ctx.beginPath();
    const x = r() * w;
    const y = r() * h;
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + 30, y - 20, x + 50, y + 25, x + 80, y);
    ctx.stroke();
  }
}

export function paintTrainCar(ctx: C2D, head: boolean): void {
  const w = T;
  const h = T + 30;
  const y0 = 10;
  rr(ctx, 2, y0, w - 4, h - y0 - 6, head ? 20 : 8);
  fillLine(ctx, lgrad(ctx, 0, y0, 0, h, [[0, hex('#ff6a5a')], [0.5, hex('#d8243a')], [1, hex('#6a0a18')]]), INK, 3.5);
  // Roof.
  rr(ctx, 8, y0 + 4, w - 16, 26, 8);
  fillLine(ctx, lgrad(ctx, 0, y0, 0, y0 + 30, [[0, hex('#eef4ff')], [1, hex('#8f98b5')]]), INK, 2.5);
  // Windows.
  for (let k = 0; k < 2; k++) {
    rr(ctx, 12 + k * 38, y0 + 40, 30, 22, 5);
    fillLine(ctx, lgrad(ctx, 0, y0 + 40, 0, y0 + 62, [[0, hex('#bff6ff')], [1, hex('#2a6aa0')]]), INK, 2.5);
  }
  ctx.fillStyle = '#ffe14a';
  ctx.fillRect(6, h - 30, w - 12, 6);
  if (head) {
    glow(ctx, 10, h - 40, 26, hex('#fff2a0'), 0.9);
    ctx.fillStyle = '#fff6c0';
    ctx.beginPath();
    ctx.arc(10, h - 40, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const x of [20, w - 20]) {
    ctx.beginPath();
    ctx.arc(x, h - 8, 7, 0, Math.PI * 2);
    fillLine(ctx, '#3d4560', INK, 2.5);
  }
}

/** Generic debris chip (robot parts use their own textures). */
export function paintChip(ctx: C2D, c: RGB): void {
  const s = 18;
  chamfer(ctx, 2, 2, s - 4, s - 6, 4);
  fillLine(ctx, lgrad(ctx, 0, 0, s, s, [[0, shade(c, 0.3)], [1, shade(c, -0.4)]]), INK, 2);
}

export function paintRing(ctx: C2D): void {
  const s = 128;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s / 2 - 6, 0, Math.PI * 2);
  ctx.stroke();
}

export function paintShock(ctx: C2D): void {
  const s = 128;
  ctx.fillStyle = radial(ctx, s / 2, s / 2, 0, s / 2, [[0, [255, 255, 255], 0], [0.7, [255, 255, 255], 0.1], [0.9, [255, 255, 255], 0.7], [1, [255, 255, 255], 0]]);
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
  ctx.fill();
}
