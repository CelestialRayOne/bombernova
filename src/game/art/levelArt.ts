// Level-type illustrations for the level map (owner: a small picture of each level's type, not a real preview).
// 96 px square, transparent outside a round badge; drawn in each type's palette.
import type { LevelType } from '../../core/types';
import { T } from '../config';
import { type C2D, type RGB, ellipse, fillLine, glow, hex, lgrad, radial, rgba, rr, shade } from './paint';
import { THEMES } from './themes';
import { paintFloor } from './tiles';

export const LEVEL_ART = 96;
const INK = 'rgba(6,8,22,0.95)';

function badge(ctx: C2D, s: number, a: RGB, b: RGB): void {
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s * 0.46, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, s * 0.4, s * 0.35, 2, s * 0.6, [[0, shade(a, 0.25)], [1, shade(b, -0.25)]]), INK, 3);
}

function clip(ctx: C2D, s: number, fn: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s * 0.44, 0, Math.PI * 2);
  ctx.clip();
  fn();
  ctx.restore();
}

function brick(ctx: C2D, x: number, y: number, w: number, h: number, c: RGB): void {
  rr(ctx, x, y, w, h, 3);
  fillLine(ctx, rgba(shade(c, -0.55)), INK, 2);
  for (let r = 0; r < 3; r++) {
    const off = r % 2 ? w / 4 : 0;
    for (let k = -1; k < 2; k++) {
      const bx = Math.max(x + 1, x + k * (w / 2) + off + 1);
      const ex = Math.min(x + w - 1, x + (k + 1) * (w / 2) + off - 1);
      if (ex - bx < 3) continue;
      ctx.fillStyle = rgba(shade(c, 0.05 - r * 0.06));
      ctx.fillRect(bx, y + 1 + (r * (h - 2)) / 3, ex - bx, (h - 2) / 3 - 1.5);
    }
  }
}

function miniBomb(ctx: C2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.3, y - r * 0.3, 1, r * 1.3, [[0, [110, 120, 160]], [1, [20, 24, 46]]]), INK, 2);
  ctx.strokeStyle = '#b38a5a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * 0.2, y - r * 1.6, x + r * 0.8, y - r * 1.5);
  ctx.stroke();
  glow(ctx, x + r * 0.8, y - r * 1.5, 5, [255, 200, 60], 0.95);
}

export function paintLevelArt(ctx: C2D, type: LevelType): void {
  const s = LEVEL_ART;
  const th = THEMES[type];
  badge(ctx, s, th.floorB, th.floorA);
  clip(ctx, s, () => {
    // Its own floor behind, dimmed, so the picture in front stays clear (owner, 2026-12-29).
    ctx.save();
    ctx.scale(0.5, 0.5);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      ctx.save();
      ctx.translate(x * T, y * T);
      paintFloor(ctx, th, (x + y) % 2 === 1, 0);
      ctx.restore();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(6,8,22,0.3)';
    ctx.fillRect(0, 0, s, s);
    switch (type) {
      case 'regular': {
        // Station deck: a brick wall and a lit bomb.
        brick(ctx, 18, 46, 30, 26, th.crate[0]!);
        brick(ctx, 48, 46, 30, 26, th.crate[0]!);
        miniBomb(ctx, 50, 36, 10);
        break;
      }
      case 'ice': {
        ctx.strokeStyle = '#ffffff';
        ctx.lineCap = 'round';
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(48 - Math.cos(a) * 26, 48 - Math.sin(a) * 26);
          ctx.lineTo(48 + Math.cos(a) * 26, 48 + Math.sin(a) * 26);
          ctx.stroke();
          for (const sgn of [-1, 1]) {
            const bx = 48 + Math.cos(a) * 16 * sgn;
            const by = 48 + Math.sin(a) * 16 * sgn;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(a + 0.8 * sgn) * 8 * sgn, by + Math.sin(a + 0.8 * sgn) * 8 * sgn);
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(a - 0.8 * sgn) * 8 * sgn, by + Math.sin(a - 0.8 * sgn) * 8 * sgn);
            ctx.stroke();
          }
        }
        glow(ctx, 48, 48, 30, [180, 240, 255], 0.35);
        break;
      }
      case 'conveyor': {
        rr(ctx, 8, 34, 80, 28, 6);
        fillLine(ctx, '#2a2d36', INK, 2.5);
        ctx.fillStyle = rgba(th.glow);
        for (let k = 0; k < 4; k++) {
          const x = 16 + k * 18;
          ctx.beginPath();
          ctx.moveTo(x, 40);
          ctx.lineTo(x + 10, 48);
          ctx.lineTo(x, 56);
          ctx.lineTo(x - 5, 56);
          ctx.lineTo(x + 5, 48);
          ctx.lineTo(x - 5, 40);
          ctx.closePath();
          ctx.fill();
        }
        miniBomb(ctx, 56, 26, 9);
        break;
      }
      case 'teleport': {
        for (const [x, y, c] of [[30, 58, [255, 90, 200]], [66, 38, [90, 200, 255]]] as const) {
          ellipse(ctx, x, y, 17, 8);
          fillLine(ctx, rgba(c as unknown as RGB, 0.9), INK, 2);
          glow(ctx, x, y - 6, 16, c as unknown as RGB, 0.7);
          ctx.strokeStyle = 'rgba(255,255,255,0.8)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y - 4, 8, 0.3, Math.PI * 1.5);
          ctx.stroke();
        }
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath();
        ctx.moveTo(34, 50);
        ctx.quadraticCurveTo(48, 20, 62, 32);
        ctx.stroke();
        ctx.setLineDash([]);
        break;
      }
      case 'quantum': {
        // A crystal wall flickering in and out.
        rr(ctx, 26, 24, 44, 48, 6);
        fillLine(ctx, rgba(th.wallAccent, 0.35), rgba(th.wallAccent, 0.95), 3);
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 2;
        rr(ctx, 32, 30, 32, 36, 4);
        ctx.stroke();
        ctx.setLineDash([]);
        glow(ctx, 48, 48, 26, th.wallAccent, 0.5);
        break;
      }
      case 'laser': {
        for (const x of [16, 80]) {
          rr(ctx, x - 9, 34, 18, 28, 4);
          fillLine(ctx, '#5a6078', INK, 2.5);
          glow(ctx, x, 48, 9, [255, 60, 80], 0.95);
        }
        ctx.strokeStyle = 'rgba(255,60,80,0.9)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(24, 48);
        ctx.lineTo(72, 48);
        ctx.stroke();
        ctx.strokeStyle = '#ffe0e4';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        break;
      }
      case 'water': {
        ctx.fillStyle = 'rgba(40,140,220,0.55)';
        ctx.fillRect(0, 44, s, s);
        ctx.strokeStyle = '#bff0ff';
        ctx.lineWidth = 3;
        for (let r = 0; r < 2; r++) {
          ctx.beginPath();
          for (let x = 4; x <= 92; x += 4) ctx.lineTo(x, 46 + r * 14 + Math.sin(x / 7) * 4);
          ctx.stroke();
        }
        for (const [x, y, r] of [[30, 30, 6], [44, 20, 4], [60, 28, 5], [68, 14, 3]] as const) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          fillLine(ctx, 'rgba(220,250,255,0.35)', 'rgba(220,250,255,0.95)', 1.8);
        }
        break;
      }
      case 'asteroid': {
        // A burning rock with a fire tail, aimed at a target ring.
        ctx.strokeStyle = 'rgba(255,90,60,0.9)';
        ctx.lineWidth = 2.5;
        ellipse(ctx, 62, 70, 16, 6);
        ctx.stroke();
        ctx.fillStyle = lgrad(ctx, 16, 14, 46, 46, [[0, [255, 220, 80], 0], [1, [255, 120, 30], 0.9]]);
        ctx.beginPath();
        ctx.moveTo(12, 12);
        ctx.lineTo(50, 40);
        ctx.lineTo(40, 50);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(50, 48, 13, 0, Math.PI * 2);
        fillLine(ctx, radial(ctx, 46, 44, 1, 14, [[0, [170, 150, 140]], [1, [80, 60, 60]]]), INK, 2.5);
        ctx.fillStyle = 'rgba(40,30,30,0.6)';
        for (const [x, y] of [[46, 44], [54, 52]] as const) {
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'train': {
        ctx.fillStyle = '#5a4a3a';
        ctx.fillRect(0, 66, s, 6);
        ctx.fillStyle = '#8a7a6a';
        for (let x = 4; x < s; x += 12) ctx.fillRect(x, 64, 4, 10);
        rr(ctx, 26, 26, 44, 40, 8);
        fillLine(ctx, lgrad(ctx, 0, 26, 0, 66, [[0, hex('#ff5a4a')], [1, hex('#9a1a20')]]), INK, 3);
        rr(ctx, 32, 32, 32, 14, 3);
        fillLine(ctx, '#bfe8ff', INK, 2);
        glow(ctx, 38, 58, 7, [255, 240, 160], 0.9);
        glow(ctx, 58, 58, 7, [255, 240, 160], 0.9);
        break;
      }
      case 'toxic': {
        ellipse(ctx, 48, 62, 30, 13);
        fillLine(ctx, radial(ctx, 44, 58, 2, 30, [[0, [190, 255, 90]], [1, [60, 170, 30]]]), INK, 2.5);
        for (const [x, y, r] of [[38, 36, 6], [56, 26, 8], [62, 44, 5]] as const) {
          ctx.beginPath();
          ctx.moveTo(x, y - r * 1.6);
          ctx.quadraticCurveTo(x + r, y, x, y + r);
          ctx.quadraticCurveTo(x - r, y, x, y - r * 1.6);
          fillLine(ctx, 'rgba(170,255,80,0.9)', INK, 2);
        }
        glow(ctx, 48, 60, 24, [150, 255, 60], 0.35);
        break;
      }
    }
  });
  // Rim shine.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s * 0.42, Math.PI * 1.1, Math.PI * 1.6);
  ctx.stroke();
}
