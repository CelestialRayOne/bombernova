// UI icons (64 px): buttons, HUD marks, the shop's category headings. The power-ups' own pictures are in powerIcons.ts.
import { type C2D, type RGB, chamfer, ellipse, fillLine, glow, hex, lgrad, radial, rgba, rr, star } from './paint';

export const ICON = 64;

/** A hex nut (steel), centred on x, y. */
export function scrapNut(ctx: C2D, x: number, y: number, r: number, c: RGB = hex('#c9d3e6')): void {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, x - r, y - r, x + r, y + r, [[0, [255, 255, 255]], [0.4, c], [1, [90, 100, 125]]]), INK, Math.max(1.5, r * 0.16));
  ctx.beginPath();
  ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
  fillLine(ctx, '#2a3048', INK, Math.max(1, r * 0.1));
}

/** A small gear (copper). */
export function scrapGear(ctx: C2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  const teeth = 8;
  for (let k = 0; k < teeth * 2; k++) {
    const a = (k / (teeth * 2)) * Math.PI * 2;
    const rr2 = k % 2 ? r * 0.78 : r;
    ctx.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
  }
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, x - r, y - r, x + r, y + r, [[0, hex('#ffd2a0')], [0.5, hex('#d9823a')], [1, hex('#7a3a14')]]), INK, Math.max(1.5, r * 0.14));
  ctx.beginPath();
  ctx.arc(x, y, r * 0.32, 0, Math.PI * 2);
  fillLine(ctx, '#3a1c0a', INK, Math.max(1, r * 0.1));
}

/** A bent steel plate with a rivet. */
export function scrapPlate(ctx: C2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x - r, y - r * 0.3);
  ctx.lineTo(x + r * 0.5, y - r * 0.7);
  ctx.lineTo(x + r, y + r * 0.1);
  ctx.lineTo(x - r * 0.2, y + r * 0.6);
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, x - r, y - r, x + r, y + r, [[0, hex('#e6eefc')], [1, hex('#6e7a96')]]), INK, Math.max(1.5, r * 0.14));
  ctx.fillStyle = '#5a6480';
  ctx.beginPath();
  ctx.arc(x + r * 0.1, y - r * 0.05, r * 0.14, 0, Math.PI * 2);
  ctx.fill();
}

/** Plate, gear and nut heaped together. */
export function scrapPile(ctx: C2D, x: number, y: number, r: number): void {
  scrapPlate(ctx, x - r * 0.3, y + r * 0.25, r * 0.6);
  scrapGear(ctx, x + r * 0.35, y + r * 0.05, r * 0.5);
  scrapNut(ctx, x - r * 0.15, y - r * 0.3, r * 0.38);
}
const INK = 'rgba(6,8,22,0.95)';

function miniBomb(ctx: C2D, x: number, y: number, r: number, core: RGB = hex('#3ee8ff'), body: RGB = hex('#1c2446')): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.3, y - r * 0.3, 1, r * 1.3, [[0, [90, 110, 170]], [1, body]]), INK, 2.5);
  ctx.strokeStyle = rgba(core);
  ctx.lineWidth = Math.max(2, r * 0.22);
  ellipse(ctx, x, y + r * 0.1, r, r * 0.3);
  ctx.stroke();
  ctx.fillStyle = '#8f98b5';
  ctx.fillRect(x - r * 0.25, y - r - 3, r * 0.5, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ellipse(ctx, x - r * 0.35, y - r * 0.4, r * 0.25, r * 0.15, -0.6);
  ctx.fill();
}

function flame(ctx: C2D, x: number, y: number, s: number, a: RGB, b: RGB): void {
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.bezierCurveTo(x + s * 0.7, y - s * 0.3, x + s * 0.7, y + s * 0.6, x, y + s * 0.7);
  ctx.bezierCurveTo(x - s * 0.7, y + s * 0.6, x - s * 0.7, y - s * 0.2, x - s * 0.15, y - s * 0.45);
  ctx.bezierCurveTo(x - s * 0.1, y - s * 0.1, x + s * 0.05, y - s * 0.5, x, y - s);
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, 0, y - s, 0, y + s, [[0, b], [1, a]]), INK, 2.5);
  ctx.beginPath();
  ctx.ellipse(x, y + s * 0.25, s * 0.25, s * 0.35, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,250,220,0.9)';
  ctx.fill();
}

function boot(ctx: C2D, x: number, y: number, s: number, c: RGB): void {
  ctx.beginPath();
  ctx.moveTo(x - s * 0.5, y - s);
  ctx.lineTo(x + s * 0.15, y - s);
  ctx.lineTo(x + s * 0.2, y - s * 0.1);
  ctx.lineTo(x + s, y + s * 0.15);
  ctx.lineTo(x + s, y + s * 0.55);
  ctx.lineTo(x - s * 0.55, y + s * 0.55);
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, 0, y - s, 0, y + s, [[0, [230, 240, 255]], [1, c]]), INK, 3);
}

/** UI icons. The power-ups' pictures (the upgrades, specials and the curse) are in powerIcons.ts. */
export type IconId =
  | 'gold' | 'pause' | 'sound' | 'music' | 'check' | 'robot' | 'bombBtn' | 'portal' | 'boss' | 'oxygen' | 'mystery' | 'upgradeGot'
  | 'plus' | 'cat_bomb' | 'cat_move' | 'cat_flame' | 'cat_util' | 'keys' | 'back' | 'trophy';

export const ICONS: Record<IconId, (ctx: C2D, s: number) => void> = {
  // Currency: a little pile of metal scraps (owner: "Scraps").
  gold: (ctx, s) => scrapPile(ctx, s / 2, s * 0.56, s * 0.42),
  pause: (ctx, s) => {
    for (const x of [s * 0.3, s * 0.56]) {
      rr(ctx, x, s * 0.24, s * 0.14, s * 0.52, 3);
      fillLine(ctx, '#eaf4ff', INK, 3);
    }
  },
  sound: (ctx, s) => {
    ctx.beginPath();
    ctx.moveTo(s * 0.16, s * 0.4);
    ctx.lineTo(s * 0.3, s * 0.4);
    ctx.lineTo(s * 0.48, s * 0.22);
    ctx.lineTo(s * 0.48, s * 0.78);
    ctx.lineTo(s * 0.3, s * 0.6);
    ctx.lineTo(s * 0.16, s * 0.6);
    ctx.closePath();
    fillLine(ctx, '#eaf4ff', INK, 3);
    ctx.strokeStyle = '#eaf4ff';
    ctx.lineWidth = 4;
    for (const r of [0.14, 0.26]) {
      ctx.beginPath();
      ctx.arc(s * 0.5, s * 0.5, s * r, -0.8, 0.8);
      ctx.stroke();
    }
  },
  music: (ctx, s) => {
    ctx.fillStyle = '#eaf4ff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    for (const x of [0.3, 0.66]) {
      ellipse(ctx, s * x, s * 0.72, s * 0.11, s * 0.08, -0.4);
      fillLine(ctx, '#eaf4ff', INK, 3);
    }
    ctx.fillRect(s * 0.38, s * 0.2, s * 0.05, s * 0.52);
    ctx.fillRect(s * 0.74, s * 0.16, s * 0.05, s * 0.52);
    ctx.beginPath();
    ctx.moveTo(s * 0.38, s * 0.2);
    ctx.lineTo(s * 0.79, s * 0.12);
    ctx.lineTo(s * 0.79, s * 0.24);
    ctx.lineTo(s * 0.38, s * 0.32);
    ctx.closePath();
    ctx.fill();
  },
  // Level map: this level's hidden upgrade has been found (owner: a bold gold "+").
  plus: (ctx, s) => {
    const t = s * 0.2;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(s / 2 - t / 2, s * 0.14);
      ctx.lineTo(s / 2 + t / 2, s * 0.14);
      ctx.lineTo(s / 2 + t / 2, s / 2 - t / 2);
      ctx.lineTo(s * 0.86, s / 2 - t / 2);
      ctx.lineTo(s * 0.86, s / 2 + t / 2);
      ctx.lineTo(s / 2 + t / 2, s / 2 + t / 2);
      ctx.lineTo(s / 2 + t / 2, s * 0.86);
      ctx.lineTo(s / 2 - t / 2, s * 0.86);
      ctx.lineTo(s / 2 - t / 2, s / 2 + t / 2);
      ctx.lineTo(s * 0.14, s / 2 + t / 2);
      ctx.lineTo(s * 0.14, s / 2 - t / 2);
      ctx.lineTo(s / 2 - t / 2, s / 2 - t / 2);
      ctx.closePath();
    };
    glow(ctx, s / 2, s / 2, s * 0.45, hex('#ffd23a'), 0.55);
    path();
    fillLine(ctx, lgrad(ctx, 0, s * 0.14, 0, s * 0.86, [[0, hex('#fff2a8')], [1, hex('#e0920a')]]), INK, 3.5);
  },
  // The level's hidden upgrade, found: a gold block with an up arrow.
  upgradeGot: (ctx, s) => {
    chamfer(ctx, s * 0.14, s * 0.14, s * 0.72, s * 0.72, s * 0.12);
    fillLine(ctx, lgrad(ctx, 0, s * 0.14, 0, s * 0.86, [[0, hex('#ffe58a')], [1, hex('#c98a12')]]), INK, 3);
    ctx.beginPath();
    ctx.moveTo(s / 2, s * 0.26);
    ctx.lineTo(s * 0.72, s * 0.5);
    ctx.lineTo(s * 0.58, s * 0.5);
    ctx.lineTo(s * 0.58, s * 0.74);
    ctx.lineTo(s * 0.42, s * 0.74);
    ctx.lineTo(s * 0.42, s * 0.5);
    ctx.lineTo(s * 0.28, s * 0.5);
    ctx.closePath();
    fillLine(ctx, '#3a2400', '#3a2400', 1);
  },
  // The level's hidden upgrade, not found yet: a gold "?" block.
  mystery: (ctx, s) => {
    chamfer(ctx, s * 0.14, s * 0.14, s * 0.72, s * 0.72, s * 0.12);
    fillLine(ctx, lgrad(ctx, 0, s * 0.14, 0, s * 0.86, [[0, hex('#ffe58a')], [1, hex('#c98a12')]]), INK, 3);
    ctx.fillStyle = '#3a2400';
    ctx.font = `bold ${Math.round(s * 0.52)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', s / 2, s * 0.53);
  },
  check: (ctx, s) => {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s * 0.22, s * 0.52);
    ctx.lineTo(s * 0.42, s * 0.72);
    ctx.lineTo(s * 0.78, s * 0.3);
    ctx.stroke();
    ctx.strokeStyle = '#9bff4a';
    ctx.lineWidth = 6;
    ctx.stroke();
  },
  robot: (ctx, s) => {
    rr(ctx, s * 0.22, s * 0.26, s * 0.56, s * 0.5, 8);
    fillLine(ctx, lgrad(ctx, 0, s * 0.26, 0, s * 0.76, [[0, hex('#ffe680')], [1, hex('#d8a010')]]), INK, 3);
    ctx.beginPath();
    ctx.arc(s / 2, s * 0.48, s * 0.12, 0, Math.PI * 2);
    fillLine(ctx, '#0b0f22', INK, 2);
    glow(ctx, s / 2, s * 0.48, s * 0.1, hex('#7ff6ff'), 1);
  },
  bombBtn: (ctx, s) => miniBomb(ctx, s / 2, s * 0.55, s * 0.3),
  portal: (ctx, s) => {
    ellipse(ctx, s / 2, s / 2, s * 0.36, s * 0.3);
    fillLine(ctx, radial(ctx, s / 2, s / 2, 1, s * 0.36, [[0, hex('#ffffff')], [0.4, hex('#7ff6ff')], [1, hex('#3a2aa0')]]), INK, 3);
  },
  boss: (ctx, s) => {
    star(ctx, s / 2, s / 2, s * 0.2, s * 0.42, 8, 0);
    fillLine(ctx, lgrad(ctx, 0, 0, 0, s, [[0, hex('#ff8a8a')], [1, hex('#a0102a')]]), INK, 3);
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.13, 0, Math.PI * 2);
    fillLine(ctx, '#ffd23a', INK, 2);
  },
  oxygen: (ctx, s) => {
    rr(ctx, s * 0.32, s * 0.18, s * 0.36, s * 0.66, 10);
    fillLine(ctx, lgrad(ctx, s * 0.32, 0, s * 0.68, 0, [[0, hex('#bff6ff')], [1, hex('#2a8acf')]]), INK, 3);
    rr(ctx, s * 0.42, s * 0.08, s * 0.16, s * 0.12, 3);
    fillLine(ctx, '#8f98b5', INK, 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(s * 0.22)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('O₂', s / 2, s * 0.52);
  },
  cat_bomb: (ctx, s) => miniBomb(ctx, s / 2, s * 0.54, s * 0.28, hex('#ff3fa4')),
  cat_move: (ctx, s) => boot(ctx, s * 0.48, s * 0.52, s * 0.32, hex('#9bff4a')),
  cat_flame: (ctx, s) => flame(ctx, s / 2, s * 0.52, s * 0.38, hex('#ff4a1a'), hex('#ffd23a')),
  cat_util: (ctx, s) => {
    ctx.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const r = k % 2 ? s * 0.3 : s * 0.38;
      ctx.lineTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r);
    }
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, 0, s, [[0, hex('#c9d2e6')], [1, hex('#5c6382')]]), INK, 3);
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.12, 0, Math.PI * 2);
    fillLine(ctx, '#3ee8ff', INK, 2.5);
  },
  keys: (ctx, s) => {
    for (const [x, y] of [[0.36, 0.22], [0.12, 0.52], [0.36, 0.52], [0.6, 0.52]] as const) {
      rr(ctx, s * x, s * y, s * 0.22, s * 0.22, 4);
      fillLine(ctx, lgrad(ctx, 0, s * y, 0, s * (y + 0.22), [[0, hex('#eaf4ff')], [1, hex('#8ea3cf')]]), INK, 2.5);
    }
  },
  // Round wins in Battle.
  trophy: (ctx, s) => {
    const cx = s / 2;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.26, s * 0.18);
    ctx.lineTo(cx + s * 0.26, s * 0.18);
    ctx.quadraticCurveTo(cx + s * 0.25, s * 0.55, cx, s * 0.6);
    ctx.quadraticCurveTo(cx - s * 0.25, s * 0.55, cx - s * 0.26, s * 0.18);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, s * 0.18, 0, s * 0.6, [[0, hex('#fff2a0')], [1, hex('#e89a10')]]), INK, 3);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#e8a41a';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + sx * s * 0.26, s * 0.3, s * 0.09, sx > 0 ? -Math.PI / 2 : Math.PI / 2, sx > 0 ? Math.PI / 2 : Math.PI * 1.5);
      ctx.stroke();
    }
    rr(ctx, cx - s * 0.06, s * 0.58, s * 0.12, s * 0.14, 2);
    fillLine(ctx, '#e89a10', INK, 2.5);
    rr(ctx, cx - s * 0.2, s * 0.72, s * 0.4, s * 0.1, 3);
    fillLine(ctx, '#c47a10', INK, 2.5);
    glow(ctx, cx - s * 0.08, s * 0.3, s * 0.08, hex('#ffffff'), 0.7);
  },
  back: (ctx, s) => {
    ctx.beginPath();
    ctx.moveTo(s * 0.2, s / 2);
    ctx.lineTo(s * 0.5, s * 0.22);
    ctx.lineTo(s * 0.5, s * 0.38);
    ctx.lineTo(s * 0.8, s * 0.38);
    ctx.lineTo(s * 0.8, s * 0.62);
    ctx.lineTo(s * 0.5, s * 0.62);
    ctx.lineTo(s * 0.5, s * 0.78);
    ctx.closePath();
    fillLine(ctx, '#eaf4ff', INK, 3);
  },
};
