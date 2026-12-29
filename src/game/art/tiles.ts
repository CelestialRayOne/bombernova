// Arena painters: floors, hard walls, crates, border, and special-type features. All at T px per tile.
import { T, WALL_RISE } from '../config';
import {
  type C2D, type RGB, chamfer, ellipse, fillLine, glow, lgrad, mix, radial, rgba, rivet, rng, rr, shade, stripes, vgrad,
} from './paint';
import { BRICK_RISE, paintBrick, paintSolid } from './blocks';
import { type BorderPart, FLOORS, paintBorderFront, paintBorderTop, sideRunsOn } from './ground';
import type { Theme } from './themes';

const R = WALL_RISE;
const INK = 'rgba(6,8,22,0.95)';

// ---- Floors ----------------------------------------------------------------------------------------------

export function paintFloor(ctx: C2D, th: Theme, odd: boolean, variant: number): void {
  const r = rng(1000 + variant * 31 + (odd ? 7 : 0) + th.id.length * 101);
  const base = odd ? th.floorB : th.floorA;
  const w = T;
  const h = T;
  ctx.fillStyle = lgrad(ctx, 0, 0, w, h, [[0, shade(base, 0.08)], [1, shade(base, -0.1)]]);
  ctx.fillRect(0, 0, w, h);
  if (th.id !== 'regular' && th.id !== 'ice') {
    FLOORS[th.id](ctx, th, base, variant, r);
    return;
  }
  switch (th.id) {
    case 'regular': {
      // Inset deck plate with chamfered corners and a faint hex weave.
      ctx.save();
      chamfer(ctx, 5, 5, w - 10, h - 10, 12);
      ctx.clip();
      ctx.fillStyle = lgrad(ctx, 0, 0, 0, h, [[0, shade(base, 0.12)], [1, shade(base, -0.05)]]);
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = rgba(shade(base, 0.22), 0.35);
      ctx.lineWidth = 1.5;
      const s = 14;
      for (let y = -s; y < h + s; y += s * 1.5) {
        for (let x = -s; x < w + s; x += s * 1.732) {
          const ox = (Math.round(y / (s * 1.5)) % 2) * s * 0.866;
          hexPath(ctx, x + ox, y, s * 0.58);
          ctx.stroke();
        }
      }
      ctx.restore();
      chamfer(ctx, 5, 5, w - 10, h - 10, 12);
      ctx.strokeStyle = rgba(shade(base, -0.45), 0.9);
      ctx.lineWidth = 2;
      ctx.stroke();
      // Light seam on two edges (gives the deck a soft neon grid).
      ctx.fillStyle = rgba(th.glow, 0.16);
      ctx.fillRect(14, 2, w - 28, 2);
      ctx.fillRect(2, 14, 2, h - 28);
      if (variant === 1) {
        // Floor light.
        glow(ctx, w / 2, h / 2, 18, th.glow, 0.18);
        ctx.fillStyle = rgba(th.glow, 0.5);
        rr(ctx, w / 2 - 9, h / 2 - 2, 18, 4, 2);
        ctx.fill();
      }
      for (const [x, y] of [[11, 11], [w - 11, 11], [11, h - 11], [w - 11, h - 11]] as const) rivet(ctx, x, y, 2.4, shade(base, 0.25));
      break;
    }
    case 'ice': {
      ctx.fillStyle = radial(ctx, w * 0.3, h * 0.25, 4, w, [[0, shade(base, 0.35)], [1, base]]);
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        let x = r() * w;
        let y = r() * h;
        ctx.moveTo(x, y);
        for (let s = 0; s < 4; s++) {
          x += (r() - 0.5) * 40;
          y += (r() - 0.5) * 40;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ellipse(ctx, w * 0.32, h * 0.28, 22, 6, -0.6);
      ctx.fill();
      ctx.strokeStyle = rgba(th.seam, 0.7);
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, w - 2, h - 2);
      for (let k = 0; k < 5; k++) sparkle(ctx, r() * w, r() * h, 2 + r() * 3);
      break;
    }
  }
}

function hexPath(ctx: C2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

export function sparkle(ctx: C2D, x: number, y: number, s: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.moveTo(x, y - s * 2);
  ctx.lineTo(x + s * 0.4, y);
  ctx.lineTo(x, y + s * 2);
  ctx.lineTo(x - s * 0.4, y);
  ctx.closePath();
  ctx.moveTo(x - s * 2, y);
  ctx.lineTo(x, y + s * 0.4);
  ctx.lineTo(x + s * 2, y);
  ctx.lineTo(x, y - s * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---- Hard walls (T x T+R): top face y in [0, T), front face y in [T, T+R) ----------------------------------

export function paintWall(ctx: C2D, th: Theme): void {
  // Every special level type has its own (owner, 2026-12-29: blocks.ts).
  if (th.id !== 'regular') {
    paintSolid(ctx, th.id);
    return;
  }
  // The plain arena's: a heavy, dark steel block. Solid, matte, bolted down; nothing about it looks like it could break.
  const w = T;
  // Always reads as steel: the theme colour is only a tint (bricks keep the strong colour).
  const top = mix(th.wallTop, [150, 160, 182], 0.5);
  const front = mix(th.wallFront, [70, 78, 100], 0.5);
  // Front face: tall and dark with two steel bands.
  ctx.fillStyle = vgrad(ctx, T - 8, T + R, [[0, shade(front, 0.05)], [1, shade(front, -0.5)]]);
  rr(ctx, 1, T - 10, w - 2, R + 9, 5);
  fillLine(ctx, ctx.fillStyle, INK, 3);
  ctx.fillStyle = rgba(shade(front, -0.45), 0.95);
  ctx.fillRect(5, T + R * 0.28, w - 10, 5);
  ctx.fillRect(5, T + R * 0.62, w - 10, 5);
  ctx.fillStyle = rgba(shade(front, 0.25), 0.5);
  ctx.fillRect(5, T + R * 0.28 - 2, w - 10, 2);
  ctx.fillRect(5, T + R * 0.62 - 2, w - 10, 2);
  // Top face: thick slab with a deep bevel.
  chamfer(ctx, 1, 1, w - 2, T - 2, 10);
  fillLine(ctx, lgrad(ctx, 0, 0, w, T, [[0, shade(top, 0.22)], [1, shade(top, -0.28)]]), INK, 3);
  // Bevel: light upper-left edge, dark lower-right edge.
  ctx.lineWidth = 5;
  ctx.strokeStyle = rgba(shade(top, 0.45), 0.7);
  ctx.beginPath();
  ctx.moveTo(8, T - 14);
  ctx.lineTo(8, 14);
  ctx.lineTo(14, 8);
  ctx.lineTo(w - 14, 8);
  ctx.stroke();
  ctx.strokeStyle = rgba(shade(top, -0.5), 0.75);
  ctx.beginPath();
  ctx.moveTo(w - 8, 14);
  ctx.lineTo(w - 8, T - 14);
  ctx.lineTo(w - 14, T - 8);
  ctx.lineTo(14, T - 8);
  ctx.stroke();
  // Recessed centre plate with a brushed finish.
  chamfer(ctx, 20, 20, w - 40, T - 40, 6);
  ctx.fillStyle = lgrad(ctx, 0, 20, 0, T - 20, [[0, shade(top, -0.2)], [1, shade(top, -0.02)]]);
  ctx.fill();
  ctx.strokeStyle = rgba(shade(top, -0.55), 0.9);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = rgba(shade(top, 0.3), 0.12);
  ctx.lineWidth = 1;
  for (let k = 0; k < 12; k++) {
    ctx.beginPath();
    ctx.moveTo(20, 24 + k * 4.5);
    ctx.lineTo(w - 20, 22 + k * 4.5);
    ctx.stroke();
  }
  ctx.restore();
  // Big corner bolts.
  for (const [x, y] of [[15, 15], [w - 15, 15], [15, T - 15], [w - 15, T - 15]] as const) rivet(ctx, x, y, 4.5, shade(top, 0.05));
}

export function paintBorder(ctx: C2D, th: Theme, variant: number, part: BorderPart = 'h'): void {
  if (th.id !== 'regular') {
    if (sideRunsOn(th.id, part)) {
      ctx.save();
      ctx.translate(0, R);
      borderPanel(ctx, th, 0, 'v');
      ctx.restore();
    } else paintBorderFront(ctx, th.id, th);
    borderPanel(ctx, th, variant, part);
    return;
  }
  const b = th.border;
  ctx.fillStyle = vgrad(ctx, T - 6, T + R, [[0, shade(b, 0.05)], [1, shade(b, -0.4)]]);
  ctx.fillRect(0, T - 8, T, R + 8);
  stripes(ctx, 0, T + 4, T, R * 0.45, shade(b, -0.5), [255, 196, 46], 9);
  borderPanel(ctx, th, variant);
}

/** A border tile's top face, T x T from the current origin: the plain arena's bolted steel panel, or the level type's own. */
function borderPanel(ctx: C2D, th: Theme, variant: number, part: BorderPart = 'h'): void {
  if (th.id !== 'regular') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, T, T);
    ctx.clip();
    paintBorderTop(ctx, th.id, th, variant === 1, part);
    ctx.restore();
    return;
  }
  const w = T;
  const b = th.border;
  ctx.fillStyle = lgrad(ctx, 0, 0, 0, T, [[0, shade(b, 0.25)], [1, shade(b, -0.1)]]);
  ctx.fillRect(0, 0, w, T);
  ctx.fillStyle = rgba(shade(b, -0.35));
  ctx.fillRect(0, 0, w, 3);
  ctx.fillRect(0, T - 3, w, 3);
  // Panel lines and bolts.
  ctx.strokeStyle = rgba(shade(b, 0.35), 0.5);
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, w - 16, T - 16);
  if (variant === 1) {
    ctx.fillStyle = rgba(th.wallAccent, 0.85);
    ctx.fillRect(w / 2 - 14, T / 2 - 2, 28, 4);
    glow(ctx, w / 2, T / 2, 22, th.wallAccent, 0.3);
  }
  for (const [x, y] of [[14, 14], [w - 14, 14], [14, T - 14], [w - 14, T - 14]] as const) rivet(ctx, x, y, 3, shade(b, 0.3));
}

// ---- Crates (soft bricks): T x T+R*0.75 ----------------------------------------------------------------

export const CRATE_RISE = BRICK_RISE;

export function paintCrate(ctx: C2D, th: Theme): void {
  if (th.id !== 'regular') {
    paintBrick(ctx, th.id);
    return;
  }
  // The plain arena's: a lower block of loose, cracked bricks in a warm colour. Mortar lines, chips and cracks say "this breaks".
  const w = T;
  const rise = CRATE_RISE;
  const body = th.crate[0] as RGB;
  const mortar = shade(body, -0.62);
  const r = rng(7);
  const inset = 5;
  const x0 = inset;
  const s = w - inset * 2;
  const y0 = inset + 2;
  const sh = T - inset * 2 - 4;
  /** One course of bricks between x0 and x0+s; `off` staggers the joints. */
  const course = (y: number, h: number, off: number, light: number) => {
    const n = 3;
    const bw = s / n;
    for (let k = -1; k <= n; k++) {
      const bx = Math.max(x0, x0 + k * bw + off);
      const ex = Math.min(x0 + s, x0 + (k + 1) * bw + off);
      if (ex - bx < 4) continue;
      const c = shade(body, light + (r() - 0.5) * 0.16);
      rr(ctx, bx + 1.5, y + 1.5, ex - bx - 3, h - 3, 3);
      ctx.fillStyle = lgrad(ctx, 0, y, 0, y + h, [[0, shade(c, 0.18)], [1, shade(c, -0.12)]]);
      ctx.fill();
      ctx.fillStyle = rgba(shade(c, 0.45), 0.55);
      ctx.fillRect(bx + 4, y + 3, ex - bx - 8, 2);
    }
  };
  // Front face.
  rr(ctx, x0, T - 14, s, rise + 12, 4);
  fillLine(ctx, rgba(mortar), INK, 3);
  const fh = (rise + 6) / 2;
  course(T - 10, fh, -s / 6, -0.3);
  course(T - 10 + fh, fh, 0, -0.38);
  // Top face: four staggered courses on mortar.
  rr(ctx, x0, y0, s, sh, 5);
  fillLine(ctx, rgba(mortar), INK, 3);
  const ch = sh / 4;
  for (let k = 0; k < 4; k++) course(y0 + k * ch, ch, k % 2 ? -s / 6 : 0, 0.05 - k * 0.03);
  // Cracks.
  ctx.strokeStyle = rgba(shade(mortar, -0.3), 0.95);
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x0 + s * 0.62, y0 + 2);
  ctx.lineTo(x0 + s * 0.55, y0 + sh * 0.22);
  ctx.lineTo(x0 + s * 0.66, y0 + sh * 0.38);
  ctx.lineTo(x0 + s * 0.58, y0 + sh * 0.56);
  ctx.moveTo(x0 + s * 0.55, y0 + sh * 0.22);
  ctx.lineTo(x0 + s * 0.42, y0 + sh * 0.3);
  ctx.moveTo(x0 + 2, y0 + sh * 0.7);
  ctx.lineTo(x0 + s * 0.16, y0 + sh * 0.64);
  ctx.lineTo(x0 + s * 0.26, y0 + sh * 0.78);
  ctx.stroke();
  // Chipped corner.
  ctx.fillStyle = rgba(mortar);
  ctx.beginPath();
  ctx.moveTo(x0 + s - 16, y0);
  ctx.lineTo(x0 + s, y0);
  ctx.lineTo(x0 + s, y0 + 13);
  ctx.lineTo(x0 + s - 7, y0 + 8);
  ctx.closePath();
  ctx.fill();
  // Pebbles of rubble at the foot.
  ctx.fillStyle = rgba(shade(body, -0.2));
  for (const [px, py, pr] of [[x0 + 8, T + rise - 2, 3], [x0 + s - 10, T + rise - 1, 2.5]] as const) {
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---- Special features --------------------------------------------------------------------------------

/** Quantum wall: crystalline, translucent (drawn with alpha in the view). */
export function paintQuantum(ctx: C2D, th: Theme): void {
  const w = T;
  const c = th.wallAccent;
  ctx.fillStyle = vgrad(ctx, T - 6, T + R, [[0, shade(c, -0.2), 0.8], [1, shade(c, -0.6), 0.9]]);
  rr(ctx, 4, T - 8, w - 8, R + 6, 6);
  fillLine(ctx, ctx.fillStyle, INK, 3);
  chamfer(ctx, 4, 4, w - 8, T - 8, 14);
  fillLine(ctx, lgrad(ctx, 0, 0, w, T, [[0, shade(c, 0.4), 0.85], [0.5, c, 0.7], [1, shade(c, -0.3), 0.85]]), INK, 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(18, 18);
  ctx.lineTo(w / 2, T / 2);
  ctx.lineTo(w - 18, 22);
  ctx.moveTo(w / 2, T / 2);
  ctx.lineTo(w / 2 + 6, T - 16);
  ctx.stroke();
  // Scanlines.
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let y = 10; y < T; y += 6) ctx.fillRect(8, y, w - 16, 2);
  glow(ctx, w / 2, T / 2, 30, c, 0.45);
}

/** Outline left on the floor while a quantum wall is gone. */
export function paintQuantumGhost(ctx: C2D, th: Theme): void {
  const w = T;
  ctx.setLineDash([10, 7]);
  ctx.strokeStyle = rgba(th.wallAccent, 0.75);
  ctx.lineWidth = 3;
  chamfer(ctx, 8, 8, w - 16, T - 16, 12);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = rgba(th.wallAccent, 0.08);
  ctx.fill();
}

export function paintEmitter(ctx: C2D, th: Theme): void {
  paintWall(ctx, th);
  const w = T;
  glow(ctx, w / 2, T / 2, 34, [255, 58, 74], 0.7);
  ctx.fillStyle = radial(ctx, w / 2 - 4, T / 2 - 4, 1, 16, [[0, [255, 230, 230]], [0.5, [255, 60, 80]], [1, [120, 10, 30]]]);
  ctx.beginPath();
  ctx.arc(w / 2, T / 2, 14, 0, Math.PI * 2);
  fillLine(ctx, ctx.fillStyle, INK, 3);
}

/** Conveyor belt tile pointing right; frame shifts the chevrons for animation. */
export function paintBelt(ctx: C2D, th: Theme, frame: number, frames: number): void {
  const w = T;
  const h = T;
  ctx.fillStyle = '#1b1d24';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = lgrad(ctx, 0, 8, 0, h - 8, [[0, [58, 62, 74]], [0.5, [40, 43, 52]], [1, [58, 62, 74]]]);
  ctx.fillRect(0, 8, w, h - 16);
  // Rollers at the edges.
  for (const y of [3, h - 5]) {
    ctx.fillStyle = '#8b93a6';
    ctx.fillRect(0, y - 2, w, 4);
  }
  const shift = (frame / frames) * 32;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 10, w, h - 20);
  ctx.clip();
  for (let x = -32; x < w + 32; x += 32) {
    const cx = x + shift;
    ctx.fillStyle = rgba(th.glow, 0.9);
    ctx.beginPath();
    ctx.moveTo(cx, 22);
    ctx.lineTo(cx + 14, h / 2);
    ctx.lineTo(cx, h - 22);
    ctx.lineTo(cx - 8, h - 22);
    ctx.lineTo(cx + 6, h / 2);
    ctx.lineTo(cx - 8, 22);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 8, w, h - 16);
}

export function paintTrack(ctx: C2D, th: Theme): void {
  const w = T;
  const h = T;
  ctx.fillStyle = rgba(shade(th.floorA, -0.35));
  ctx.fillRect(0, 0, w, h);
  // Gravel.
  const r = rng(77);
  for (let k = 0; k < 80; k++) {
    ctx.fillStyle = rgba(shade(th.floorA, (r() - 0.5) * 0.6), 0.6);
    ctx.fillRect(r() * w, r() * h, 3, 3);
  }
  // Sleepers.
  for (let x = 6; x < w; x += 24) {
    ctx.fillStyle = '#5a3d27';
    rr(ctx, x, 14, 12, h - 28, 2);
    fillLine(ctx, '#5a3d27', 'rgba(10,6,4,0.9)', 2);
  }
  // Rails.
  for (const y of [30, h - 30]) {
    ctx.fillStyle = vgrad(ctx, y - 4, y + 4, [[0, [230, 235, 245]], [1, [110, 118, 135]]]);
    ctx.fillRect(0, y - 4, w, 8);
  }
}

/** Track warning overlay (red flash). */
export function paintTrackWarn(ctx: C2D): void {
  ctx.fillStyle = 'rgba(255,40,40,0.38)';
  ctx.fillRect(0, 0, T, T);
  ctx.strokeStyle = 'rgba(255,90,90,0.9)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, T - 4, T - 4);
}

/**
 * Train tunnel in a side border, T x T+R. It is drawn raised like a wall so its mouth is as tall as a train, while the
 * side borders around it sit flush on their tiles: the top R px repeat the bottom of the plain panel above it (track
 * rows are never row 1 or next to each other) and the rest is the tunnel's own panel, so every seam stays on the
 * floor grid and the mouth reaches up into the panel above.
 */
export function paintTunnel(ctx: C2D, th: Theme): void {
  const w = T;
  for (const top of [R - T, R]) {
    ctx.save();
    ctx.translate(0, top);
    borderPanel(ctx, th, 0, 'v');
    ctx.restore();
  }
  ctx.fillStyle = '#05060a';
  rr(ctx, 8, 10, w - 16, T + R - 10, 30);
  ctx.fill();
  ctx.strokeStyle = rgba([255, 196, 46]);
  ctx.lineWidth = 5;
  ctx.stroke();
  glow(ctx, w / 2, T / 2, 30, [255, 60, 40], 0.25);
}

/** Teleport pad: white, tinted per pair in the view. */
export function paintPad(ctx: C2D): void {
  const w = T;
  const c = w / 2;
  ctx.fillStyle = radial(ctx, c, c, 4, 44, [[0, [255, 255, 255], 0.9], [0.6, [200, 200, 200], 0.6], [1, [120, 120, 120], 0]]);
  ellipse(ctx, c, c, 40, 36);
  ctx.fill();
  ellipse(ctx, c, c + 3, 34, 30);
  fillLine(ctx, '#5c6378', INK, 3);
  ellipse(ctx, c, c, 30, 26);
  fillLine(ctx, '#d9dde8', INK, 2);
  for (let k = 0; k < 3; k++) {
    ctx.strokeStyle = `rgba(255,255,255,${0.9 - k * 0.25})`;
    ctx.lineWidth = 3;
    ellipse(ctx, c, c, 22 - k * 7, 18 - k * 6);
    ctx.stroke();
  }
}

/** Toxic pool cell: an oversized blob so neighbours merge. */
export function paintToxic(ctx: C2D, variant: number): void {
  const s = T * 1.3;
  const c = s / 2;
  const r = rng(300 + variant);
  ctx.fillStyle = radial(ctx, c, c, 4, c, [[0, [210, 255, 120]], [0.55, [120, 230, 40]], [0.85, [60, 150, 20], 0.9], [1, [40, 90, 10], 0]]);
  ctx.beginPath();
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const rad = c * (0.82 + r() * 0.12);
    const x = c + Math.cos(a) * rad;
    const y = c + Math.sin(a) * rad;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = 'rgba(235,255,190,0.6)';
    ctx.beginPath();
    ctx.arc(c + (r() - 0.5) * c, c + (r() - 0.5) * c, 3 + r() * 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Ice sheen overlay / water caustics etc. are made in fx.ts. */
export function paintShadowBlob(ctx: C2D, w: number, h: number): void {
  ctx.fillStyle = radial(ctx, w / 2, h / 2, 0, w / 2, [[0, [0, 0, 20], 0.55], [0.7, [0, 0, 20], 0.3], [1, [0, 0, 20], 0]]);
  ellipse(ctx, w / 2, h / 2, w / 2, h / 2);
  ctx.fill();
}

/** Mix helper re-exported for other painters. */
export { mix };
