// The app icon (build-resources/icon.png, 512 px; electron-builder makes the Windows .ico from it): the game's own
// bomb, lit, on a nova burst. Regenerate: open /dev/icon.html on the dev server and save the canvas
// (scripts/icon.mjs does it headless).
import { paintBomb } from '../src/game/art/fx';
import { T } from '../src/game/config';

const S = 512;
const canvas = document.getElementById('icon') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

function roundRect(x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Tile: deep space, a little lighter in the middle.
roundRect(16, 16, S - 32, S - 32, 104);
const bg = ctx.createRadialGradient(S / 2, S * 0.52, 20, S / 2, S / 2, S * 0.62);
bg.addColorStop(0, '#3a1a6e');
bg.addColorStop(0.55, '#16123e');
bg.addColorStop(1, '#070b1a');
ctx.fillStyle = bg;
ctx.fill();
ctx.save();
roundRect(16, 16, S - 32, S - 32, 104);
ctx.clip();
// Nova burst: rays alternating magenta and cyan, fading out.
const cx = S / 2;
const cy = S * 0.55;
for (let k = 0; k < 16; k++) {
  const a = (k / 16) * Math.PI * 2 + 0.1;
  const len = k % 2 ? S * 0.42 : S * 0.56;
  const g = ctx.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
  const col = k % 2 ? '62,232,255' : '255,63,164';
  g.addColorStop(0, `rgba(${col},0.85)`);
  g.addColorStop(1, `rgba(${col},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a - 0.09) * len, cy + Math.sin(a - 0.09) * len);
  ctx.lineTo(cx + Math.cos(a + 0.09) * len, cy + Math.sin(a + 0.09) * len);
  ctx.closePath();
  ctx.fill();
}
const halo = ctx.createRadialGradient(cx, cy, 30, cx, cy, S * 0.34);
halo.addColorStop(0, 'rgba(255,255,255,0.55)');
halo.addColorStop(0.4, 'rgba(255,120,200,0.25)');
halo.addColorStop(1, 'rgba(255,63,164,0)');
ctx.fillStyle = halo;
ctx.fillRect(0, 0, S, S);
ctx.restore();
// The neon edge of the tile.
roundRect(16, 16, S - 32, S - 32, 104);
ctx.lineWidth = 10;
ctx.strokeStyle = '#ff3fa4';
ctx.stroke();
roundRect(30, 30, S - 60, S - 60, 92);
ctx.lineWidth = 3;
ctx.strokeStyle = 'rgba(62,232,255,0.6)';
ctx.stroke();

// The bomb, painted by the game itself at a bigger scale (vector paths stay crisp).
const k = 330 / T;
ctx.save();
ctx.translate(cx - (T * k) / 2, cy - (T * k) * 0.56);
ctx.scale(k, k);
paintBomb(ctx, 'normal');
// Fuse from the collar, curling up and to the right (like the title's lit bomb).
ctx.lineCap = 'round';
ctx.beginPath();
ctx.moveTo(T / 2, T * 0.56 - 31);
ctx.quadraticCurveTo(T / 2 + 2, T * 0.56 - 45, T / 2 + 16, T * 0.56 - 50);
ctx.lineWidth = 5;
ctx.strokeStyle = '#0b0d1c';
ctx.stroke();
ctx.lineWidth = 2.6;
ctx.strokeStyle = '#b38a5a';
ctx.stroke();
ctx.restore();
// The spark at the fuse tip.
const sx = cx - (T * k) / 2 + (T / 2 + 16) * k;
const sy = cy - (T * k) * 0.56 + (T * 0.56 - 50) * k;
const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 46);
sg.addColorStop(0, 'rgba(255,255,255,1)');
sg.addColorStop(0.25, 'rgba(255,230,120,0.95)');
sg.addColorStop(1, 'rgba(255,150,40,0)');
ctx.fillStyle = sg;
ctx.beginPath();
ctx.arc(sx, sy, 46, 0, Math.PI * 2);
ctx.fill();
ctx.strokeStyle = 'rgba(255,240,180,0.95)';
ctx.lineWidth = 4;
for (let r = 0; r < 8; r++) {
  const a = (r / 8) * Math.PI * 2;
  const l = r % 2 ? 26 : 40;
  ctx.beginPath();
  ctx.moveTo(sx + Math.cos(a) * 10, sy + Math.sin(a) * 10);
  ctx.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l);
  ctx.stroke();
}

// How it reads small (taskbar, file explorer).
const row = document.getElementById('small')!;
for (const n of [16, 24, 32, 48, 64, 128, 256]) {
  const c = document.createElement('canvas');
  c.width = n;
  c.height = n;
  const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(canvas, 0, 0, n, n);
  row.append(c);
}
(window as unknown as { __iconDone: boolean }).__iconDone = true;
