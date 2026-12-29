// Power-up icons (owner, 2026-12-17): the classic style, a square panel with a picture of what the power-up does, that
// lies still on the floor, brighter and more contrasted than the rest of the game. One look everywhere: on the floor
// in every mode (the campaign's hidden upgrades and boss specials, Battle's bricks, Survival's drops), in the Gear
// Shop, on the HUD and on the cards. Each picture is painted in a 100 x 100 box: alone (a glyph, for buttons and small
// HUD marks) or on its panel.
import { BASIC_UPGRADES, type BasicUpgrade, SPECIAL_IDS, type SpecialId } from '../../core/types';
import { scrapPile } from './icons';
import { type C2D, type RGB, at, ellipse, glow, hex, lgrad, radial, rgba, rr, shade, star } from './paint';

/** Everything with a power-up picture: the six upgrades, the specials, the curse, scraps (a maxed-out hidden upgrade)
 * and a hidden upgrade not found yet (the HUD). */
export type PowerArt = BasicUpgrade | SpecialId | 'curse' | 'scraps' | 'hidden';
export const POWER_ARTS: readonly PowerArt[] = [...BASIC_UPGRADES, ...SPECIAL_IDS, 'curse', 'scraps', 'hidden'];
/** A panel's texture size: painted large so it stays crisp on the floor and in the shop. */
export const PANEL = 128;

const INK = '#0a0c1e';
const TAU = Math.PI * 2;

/** Outline the current path in ink. */
function ink(ctx: C2D, width: number): void {
  ctx.lineWidth = width;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function fillInk(ctx: C2D, fill: string | CanvasGradient, width = 3.2): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ink(ctx, width);
}

function line(ctx: C2D, pts: readonly (readonly [number, number])[], color: string, width: number, outline = 0): void {
  ctx.beginPath();
  pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (outline) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = width + outline * 2;
    ctx.stroke();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

// ---- Shared pictures ----

/** A lit fuse's spark: a bright four-point star in an orange glow. */
function spark(ctx: C2D, x: number, y: number, s: number): void {
  glow(ctx, x, y, s * 1.5, hex('#ffb02e'), 0.95);
  ctx.fillStyle = '#fff3b0';
  star(ctx, x, y, s * 0.28, s, 4, 0.25);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, s * 0.26, 0, TAU);
  ctx.fill();
}

/** The classic round bomb: its body colour, a short collar and (unless `lit` is false) a fuse with a spark. */
function bomb(ctx: C2D, x: number, y: number, r: number, body: RGB = hex('#2a3048'), lit = true): void {
  const a = -Math.PI * 0.3;
  const cx = x + Math.cos(a) * r * 0.9;
  const cy = y + Math.sin(a) * r * 0.9;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  fillInk(ctx, radial(ctx, x - r * 0.35, y - r * 0.4, r * 0.05, r * 1.3, [[0, shade(body, 0.6)], [0.45, body], [1, shade(body, -0.6)]]), r * 0.13);
  at(ctx, cx, cy, a + Math.PI / 2, 1, 1, () => {
    rr(ctx, -r * 0.3, -r * 0.24, r * 0.6, r * 0.42, r * 0.1);
    fillInk(ctx, lgrad(ctx, -r * 0.3, 0, r * 0.3, 0, [[0, hex('#e6ecf8')], [1, hex('#6a7494')]]), r * 0.1);
  });
  if (lit) {
    const tx = x + Math.cos(a) * r * 1.12;
    const ty = y + Math.sin(a) * r * 1.12;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + r * 0.15, ty - r * 0.5, tx + r * 0.55, ty - r * 0.55);
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.2;
    ctx.stroke();
    ctx.strokeStyle = '#e8c48a';
    ctx.lineWidth = r * 0.08;
    ctx.stroke();
    spark(ctx, tx + r * 0.58, ty - r * 0.56, r * 0.42);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ellipse(ctx, x - r * 0.38, y - r * 0.4, r * 0.28, r * 0.15, -0.7);
  ctx.fill();
}

/** A flame standing on (x, y): orange outside, yellow inside, a white-hot core. `cols`: outside, inside, core. */
function flame(ctx: C2D, x: number, y: number, w: number, h: number, cols: readonly [string, string, string] = ['#ff5a14', '#ffc21a', '#fff8d0']): void {
  const shape = (k: number, lift: number) => {
    const f = (u: number, v: number): [number, number] => [x + u * w * k, y - lift - v * h * k];
    ctx.beginPath();
    ctx.moveTo(...f(0.06, 1));
    ctx.bezierCurveTo(...f(0.3, 0.8), ...f(0.5, 0.62), ...f(0.42, 0.42));
    ctx.bezierCurveTo(...f(0.52, 0.48), ...f(0.6, 0.6), ...f(0.6, 0.7));
    ctx.bezierCurveTo(...f(0.82, 0.42), ...f(0.62, 0.02), ...f(0, 0));
    ctx.bezierCurveTo(...f(-0.62, 0.02), ...f(-0.8, 0.36), ...f(-0.52, 0.62));
    ctx.bezierCurveTo(...f(-0.5, 0.48), ...f(-0.44, 0.44), ...f(-0.36, 0.42));
    ctx.bezierCurveTo(...f(-0.44, 0.66), ...f(-0.2, 0.86), ...f(0.06, 1));
    ctx.closePath();
  };
  shape(1, 0);
  fillInk(ctx, lgrad(ctx, 0, y - h, 0, y, [[0, hex(cols[1])], [0.55, hex(cols[0])], [1, shade(hex(cols[0]), -0.25)]]), Math.max(2.4, w * 0.07));
  shape(0.66, h * 0.02);
  ctx.fillStyle = cols[1];
  ctx.fill();
  shape(0.36, h * 0.04);
  ctx.fillStyle = cols[2];
  ctx.fill();
}

function heart(ctx: C2D, x: number, y: number, s: number, c: RGB = hex('#ff2448')): void {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.85);
  ctx.bezierCurveTo(x - s * 1.5, y - s * 0.05, x - s * 0.72, y - s * 1.2, x, y - s * 0.42);
  ctx.bezierCurveTo(x + s * 0.72, y - s * 1.2, x + s * 1.5, y - s * 0.05, x, y + s * 0.85);
  ctx.closePath();
  fillInk(ctx, radial(ctx, x - s * 0.35, y - s * 0.35, s * 0.05, s * 1.4, [[0, shade(c, 0.55)], [0.5, c], [1, shade(c, -0.45)]]), s * 0.13);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ellipse(ctx, x - s * 0.5, y - s * 0.38, s * 0.22, s * 0.13, -0.6);
  ctx.fill();
}

/** A comic blast: a spiky burst, hot inside. */
function burst(ctx: C2D, x: number, y: number, r: number, outer: RGB, inner: RGB, core: RGB, spikes = 11): void {
  const path = (k: number) => {
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / spikes;
      const rr2 = (i % 2 ? 0.58 : i % 4 ? 0.88 : 1) * r * k;
      if (i) ctx.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
      else ctx.moveTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
    }
    ctx.closePath();
  };
  path(1);
  fillInk(ctx, radial(ctx, x, y, r * 0.1, r, [[0, inner], [1, outer]]), r * 0.09);
  path(0.6);
  ctx.fillStyle = rgba(inner);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.24, 0, TAU);
  ctx.fillStyle = rgba(core);
  ctx.fill();
}

/** One of the game's orange bricks, mortar lines and all. */
function brick(ctx: C2D, x: number, y: number, w: number, h: number): void {
  rr(ctx, x, y, w, h, 3);
  fillInk(ctx, lgrad(ctx, 0, y, 0, y + h, [[0, hex('#ffb24a')], [1, hex('#d0601a')]]), 3);
  ctx.strokeStyle = 'rgba(90,30,0,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const rows = 3;
  for (let k = 1; k < rows; k++) {
    ctx.moveTo(x + 2, y + (h * k) / rows);
    ctx.lineTo(x + w - 2, y + (h * k) / rows);
  }
  for (let k = 0; k < rows; k++) {
    const y0 = y + (h * k) / rows;
    const off = k % 2 ? w * 0.25 : w * 0.5;
    for (let bx = x + off; bx < x + w - 2; bx += w * 0.5) {
      ctx.moveTo(bx, y0 + 1);
      ctx.lineTo(bx, y0 + h / rows - 1);
    }
  }
  ctx.stroke();
}

// ---- The pictures ----

const GLYPHS: Readonly<Record<PowerArt, (ctx: C2D) => void>> = {
  // Bomb Up: one more bomb - the classic bomb, lit.
  bombs: (ctx) => bomb(ctx, 45, 57, 26),
  // Short Fuse: the bomb goes off sooner - a bomb with a stopwatch's face, most of its time gone.
  fuse: (ctx) => {
    bomb(ctx, 45, 57, 28);
    ctx.beginPath();
    ctx.arc(45, 58, 18, 0, TAU);
    fillInk(ctx, '#ffffff', 3);
    ctx.beginPath();
    ctx.moveTo(45, 58);
    ctx.arc(45, 58, 14.5, -Math.PI / 2, Math.PI * 0.85);
    ctx.closePath();
    ctx.fillStyle = '#ff3a2a';
    ctx.fill();
    line(ctx, [[45, 58], [45, 46]], INK, 3.4);
    line(ctx, [[45, 58], [34, 63.5]], INK, 3.4);
  },
  // Fire Up: flames reach further - a big flame with arrows out to both sides.
  range: (ctx) => {
    flame(ctx, 50, 70, 46, 56);
    const y = 81;
    ctx.beginPath();
    for (const [x, dy] of [[10, 0], [26, -11], [26, -4.5], [74, -4.5], [74, -11], [90, 0], [74, 11], [74, 4.5], [26, 4.5], [26, 11]] as const) ctx.lineTo(x, y + dy);
    ctx.closePath();
    fillInk(ctx, '#ffffff', 3);
  },
  // Speed Up: a roller skate with speed lines.
  speed: (ctx) => {
    for (const [y, l] of [[38, 18], [50, 24], [62, 16]] as const) line(ctx, [[14, y], [14 + l, y]], '#ffffff', 4.5, 1.6);
    ctx.beginPath();
    ctx.moveTo(38, 22);
    ctx.lineTo(60, 22);
    ctx.lineTo(61, 44);
    ctx.quadraticCurveTo(80, 46, 85, 56);
    ctx.lineTo(85, 64);
    ctx.lineTo(36, 64);
    ctx.lineTo(36, 30);
    ctx.closePath();
    fillInk(ctx, lgrad(ctx, 0, 22, 0, 64, [[0, hex('#ffffff')], [1, hex('#c6d6f0')]]), 3.2);
    // Stripe and laces.
    ctx.fillStyle = '#ff3a5a';
    ctx.beginPath();
    ctx.moveTo(37, 46);
    ctx.lineTo(61, 46);
    ctx.lineTo(62, 52);
    ctx.lineTo(37, 54);
    ctx.closePath();
    ctx.fill();
    line(ctx, [[50, 30], [58, 30]], INK, 2.2);
    line(ctx, [[50, 37], [59, 37]], INK, 2.2);
    rr(ctx, 33, 63, 54, 7, 3);
    fillInk(ctx, '#3a4058', 2.6);
    for (const x of [42, 60, 78]) {
      ctx.beginPath();
      ctx.arc(x, 76, 7, 0, TAU);
      fillInk(ctx, radial(ctx, x - 2, 74, 1, 8, [[0, hex('#fff2a0')], [1, hex('#ff9a1a')]]), 2.6);
    }
  },
  // Damage: what each flame takes off a robot - a blast.
  damage: (ctx) => burst(ctx, 50, 52, 36, hex('#ff3a1a'), hex('#ffd21a'), hex('#ffffff')),
  // Max HP: a heart.
  hp: (ctx) => heart(ctx, 50, 50, 34),
  // Remote Control: a detonator, its button and antenna sending.
  remote: (ctx) => {
    at(ctx, 46, 63, -0.2, 1, 1, () => {
      line(ctx, [[10, -18], [16, -38]], '#c9d2e6', 3.5, 1.6);
      ctx.beginPath();
      ctx.arc(16, -40, 4.5, 0, TAU);
      fillInk(ctx, '#ff4a5a', 2.2);
      rr(ctx, -19, -22, 38, 46, 7);
      fillInk(ctx, lgrad(ctx, -19, 0, 19, 0, [[0, hex('#5a6280')], [1, hex('#262b40')]]), 3.2);
      ctx.beginPath();
      ctx.arc(0, -4, 11, 0, TAU);
      fillInk(ctx, radial(ctx, -3, -7, 1, 12, [[0, hex('#ffb0b8')], [0.5, hex('#ff2a3a')], [1, hex('#a0101a')]]), 2.8);
      for (const x of [-9, 0, 9]) {
        rr(ctx, x - 3, 12, 6, 5, 1.5);
        ctx.fillStyle = '#9aa4c0';
        ctx.fill();
      }
    });
    // Signal waves on both sides of the antenna's tip.
    ctx.lineCap = 'round';
    const tx = 46 + 16 * Math.cos(-0.2) + 40 * Math.sin(-0.2);
    const ty = 63 + 16 * Math.sin(-0.2) - 40 * Math.cos(-0.2);
    for (const r of [10, 18]) {
      for (const a0 of [-Math.PI / 3.2, Math.PI - Math.PI / 3.2]) {
        ctx.beginPath();
        ctx.arc(tx, ty, r, a0, a0 + Math.PI / 1.6);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 7.5;
        ctx.stroke();
        ctx.strokeStyle = '#ffe24a';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    }
  },
  // Echo Bombs: every blast bursts twice - a blue blast and its echo.
  echo: (ctx) => {
    ctx.save();
    ctx.globalAlpha = 0.55;
    burst(ctx, 60, 42, 30, hex('#2a7aff'), hex('#8ae8ff'), hex('#ffffff'), 9);
    ctx.restore();
    burst(ctx, 42, 60, 28, hex('#1a5aff'), hex('#6ae0ff'), hex('#ffffff'), 9);
  },
  // Line Bombs: a row of bombs at once.
  line: (ctx) => {
    for (const x of [74, 50, 26]) bomb(ctx, x, 50, 13, hex('#2a3048'), x === 74);
    line(ctx, [[20, 76], [72, 76]], '#ffffff', 5, 2);
    ctx.beginPath();
    ctx.moveTo(86, 76);
    ctx.lineTo(72, 67);
    ctx.lineTo(72, 85);
    ctx.closePath();
    fillInk(ctx, '#ffffff', 2.4);
  },
  // Magnet Skates: grip on ice - a magnet and a snowflake.
  magnet: (ctx) => {
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(44, 46, 20, Math.PI, 0);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 20;
    ctx.stroke();
    ctx.strokeStyle = '#ff3040';
    ctx.lineWidth = 13;
    ctx.stroke();
    for (const x of [24, 64]) {
      rr(ctx, x - 9, 44, 18, 26, 2);
      fillInk(ctx, lgrad(ctx, x - 9, 0, x + 9, 0, [[0, hex('#ffffff')], [1, hex('#9aa8c8')]]), 3);
    }
    rr(ctx, 15, 30, 18, 15, 1);
    ctx.fillStyle = '#ff3040';
    ctx.fill();
    rr(ctx, 55, 30, 18, 15, 1);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(44, 46, 20, Math.PI, 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Snowflake.
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI) / 3;
      const pts: [number, number][] = [[78 - Math.cos(a) * 13, 72 - Math.sin(a) * 13], [78 + Math.cos(a) * 13, 72 + Math.sin(a) * 13]];
      line(ctx, pts, '#ffffff', 3.6, 1.6);
    }
    ctx.beginPath();
    ctx.arc(78, 72, 3.5, 0, TAU);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  },
  // Wall Passer: a ghost slipping through a brick.
  wallpass: (ctx) => {
    brick(ctx, 16, 24, 34, 54);
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(38, 78);
    ctx.lineTo(38, 46);
    ctx.bezierCurveTo(38, 22, 84, 22, 84, 46);
    ctx.lineTo(84, 78);
    ctx.lineTo(76, 71);
    ctx.lineTo(69, 78);
    ctx.lineTo(61, 71);
    ctx.lineTo(53, 78);
    ctx.lineTo(46, 71);
    ctx.closePath();
    fillInk(ctx, lgrad(ctx, 0, 24, 0, 78, [[0, hex('#ffffff')], [1, hex('#bfe8ff')]]), 3.2);
    ctx.restore();
    ctx.fillStyle = INK;
    for (const x of [56, 70]) {
      ellipse(ctx, x, 46, 4.5, 6);
      ctx.fill();
    }
  },
  // Slime Skates: a sticky trail - a boot pulling its heel out of the slime it walks in, strands and all (owner,
  // 2026-12-29: redesigned; it was a plain blob).
  slime: (ctx) => {
    const goo = lgrad(ctx, 0, 60, 0, 92, [[0, hex('#c8ff6a')], [0.45, hex('#66ee2c')], [1, hex('#1f8a10')]]);
    // Strands from the raised heel down to the puddle, each thin in the middle.
    for (const [x0, x1, y0, w] of [[25, 20, 60, 5.5], [38, 36, 66, 4.5], [50, 51, 70, 3.5]] as const) {
      ctx.beginPath();
      ctx.moveTo(x0 - w, y0);
      ctx.quadraticCurveTo((x0 + x1) / 2 - 1, (y0 + 82) / 2, x1 - w - 2, 84);
      ctx.lineTo(x1 + w + 2, 84);
      ctx.quadraticCurveTo((x0 + x1) / 2 + 1.5, (y0 + 82) / 2, x0 + w, y0);
      ctx.closePath();
      fillInk(ctx, goo, 2.8);
    }
    // The puddle, trailing off behind.
    ctx.beginPath();
    ctx.moveTo(7, 85);
    ctx.bezierCurveTo(8, 77, 22, 80, 30, 79);
    ctx.bezierCurveTo(44, 77, 52, 78, 62, 77);
    ctx.bezierCurveTo(78, 74, 94, 77, 94, 84);
    ctx.bezierCurveTo(94, 93, 74, 92, 58, 92);
    ctx.bezierCurveTo(36, 93, 7, 94, 7, 85);
    ctx.closePath();
    fillInk(ctx, goo, 3.2);
    // The boot, heel up, on its toes.
    at(ctx, 76, 74, 0.3, 1, 1, () => {
      ctx.beginPath();
      ctx.moveTo(-48, -52);
      ctx.lineTo(-20, -52);
      ctx.lineTo(-18, -28);
      ctx.quadraticCurveTo(8, -28, 13, -10);
      ctx.lineTo(13, 0);
      ctx.lineTo(-48, 0);
      ctx.closePath();
      fillInk(ctx, lgrad(ctx, -48, -52, 0, 0, [[0, hex('#ffffff')], [1, hex('#a9b6e6')]]), 3.2);
      // Its cuff and laces.
      rr(ctx, -52, -59, 36, 11, 5);
      fillInk(ctx, lgrad(ctx, 0, -59, 0, -48, [[0, hex('#ffb35a')], [1, hex('#f0661a')]]), 2.8);
      line(ctx, [[-31, -39], [-20, -39]], INK, 2.6);
      line(ctx, [[-31, -31], [-20, -31]], INK, 2.6);
      // Slime up over the sole, running down.
      ctx.beginPath();
      ctx.moveTo(-50, -14);
      ctx.quadraticCurveTo(-42, -22, -36, -14);
      ctx.quadraticCurveTo(-30, -7, -24, -14);
      ctx.quadraticCurveTo(-16, -22, -9, -13);
      ctx.quadraticCurveTo(-3, -7, 3, -13);
      ctx.quadraticCurveTo(16, -16, 16, -2);
      ctx.quadraticCurveTo(16, 7, 6, 6);
      ctx.lineTo(-44, 6);
      ctx.quadraticCurveTo(-54, 5, -50, -14);
      ctx.closePath();
      fillInk(ctx, lgrad(ctx, 0, -20, 0, 6, [[0, hex('#d6ff86')], [0.5, hex('#6cf030')], [1, hex('#2a9a14')]]), 3);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ellipse(ctx, -42, -11, 4, 2, -0.5);
      ctx.fill();
      ellipse(ctx, 7, -7, 4, 2, 0.4);
      ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ellipse(ctx, 22, 84, 6, 1.8, -0.05);
    ctx.fill();
  },
  // Golden Flame: now and then a golden bomb - endless flames, robots gone in one hit.
  golden: (ctx) => {
    bomb(ctx, 46, 58, 25, hex('#ffc21a'));
    ctx.fillStyle = '#ffffff';
    for (const [x, y, s] of [[20, 26, 7], [80, 70, 6], [24, 82, 4.5]] as const) {
      glow(ctx, x, y, s * 1.8, hex('#ffe680'), 0.8);
      star(ctx, x, y, s * 0.25, s, 4, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
  },
  // Piercing Flame: flames burn through bricks - a flame driven through one.
  pierce: (ctx) => {
    at(ctx, 30, 50, Math.PI / 2, 1, 1, () => flame(ctx, 0, 14, 30, 34));
    brick(ctx, 38, 30, 26, 40);
    ctx.beginPath();
    ctx.moveTo(64, 43);
    ctx.lineTo(76, 43);
    ctx.lineTo(76, 35);
    ctx.lineTo(92, 50);
    ctx.lineTo(76, 65);
    ctx.lineTo(76, 57);
    ctx.lineTo(64, 57);
    ctx.closePath();
    fillInk(ctx, lgrad(ctx, 64, 0, 92, 0, [[0, hex('#ffd21a')], [1, hex('#ff5a14')]]), 3);
  },
  // Lingering Flame: the ground keeps burning - flames on the floor and an hourglass.
  linger: (ctx) => {
    rr(ctx, 12, 74, 76, 10, 4);
    fillInk(ctx, lgrad(ctx, 0, 74, 0, 84, [[0, hex('#7a5a4a')], [1, hex('#3a2418')]]), 2.8);
    flame(ctx, 28, 75, 24, 30);
    flame(ctx, 70, 75, 24, 30);
    flame(ctx, 49, 76, 30, 42);
    // Hourglass.
    at(ctx, 76, 26, 0, 1, 1, () => {
      ctx.beginPath();
      ctx.moveTo(-9, -12);
      ctx.lineTo(9, -12);
      ctx.lineTo(1.5, 0);
      ctx.lineTo(9, 12);
      ctx.lineTo(-9, 12);
      ctx.lineTo(-1.5, 0);
      ctx.closePath();
      fillInk(ctx, 'rgba(220,245,255,0.95)', 2.6);
      ctx.fillStyle = '#ffb02e';
      ctx.beginPath();
      ctx.moveTo(-6, 11);
      ctx.lineTo(6, 11);
      ctx.lineTo(0, 4);
      ctx.closePath();
      ctx.fill();
      for (const y of [-13, 13]) {
        rr(ctx, -12, y - 2.5, 24, 5, 2);
        fillInk(ctx, '#c98a3a', 2);
      }
    });
  },
  // Kick: a boot sending a bomb flying.
  kick: (ctx) => {
    bomb(ctx, 68, 58, 17, hex('#2a3048'), false);
    at(ctx, 34, 54, -0.35, 1, 1, () => {
      ctx.beginPath();
      ctx.moveTo(-16, -30);
      ctx.lineTo(2, -30);
      ctx.lineTo(4, -8);
      ctx.quadraticCurveTo(22, -6, 26, 6);
      ctx.lineTo(26, 12);
      ctx.lineTo(-16, 12);
      ctx.closePath();
      fillInk(ctx, lgrad(ctx, 0, -30, 0, 12, [[0, hex('#ff6a5a')], [1, hex('#c4141e')]]), 3.2);
      rr(ctx, -18, 10, 46, 7, 3);
      fillInk(ctx, '#2a2a3a', 2.6);
      line(ctx, [[-8, -18], [0, -18]], '#ffffff', 2.4);
      line(ctx, [[-8, -10], [1, -10]], '#ffffff', 2.4);
    });
    // The bomb flies off: speed lines behind it, a star where it was struck.
    for (const [y, x0, x1] of [[48, 84, 94], [60, 87, 96], [70, 84, 92]] as const) line(ctx, [[x0, y], [x1, y]], '#ffffff', 3.6, 1.4);
    ctx.fillStyle = '#ffffff';
    star(ctx, 52, 62, 2.5, 8, 4, 0.3);
    ctx.fill();
  },
  // Flame Shield: your own flames hurt you less - a shield the flame breaks on.
  shield: (ctx) => {
    at(ctx, 20, 50, Math.PI / 2, 1, 1, () => flame(ctx, 0, 8, 34, 32));
    at(ctx, 9, 0, 0, 1, 1, () => {
      ctx.beginPath();
      ctx.moveTo(56, 16);
      ctx.lineTo(82, 25);
      ctx.quadraticCurveTo(83, 66, 56, 85);
      ctx.quadraticCurveTo(29, 66, 30, 25);
      ctx.closePath();
      fillInk(ctx, lgrad(ctx, 30, 16, 82, 85, [[0, hex('#ffffff')], [0.5, hex('#bcd0f0')], [1, hex('#6a80b0')]]), 3.4);
      ctx.beginPath();
      ctx.moveTo(56, 25);
      ctx.lineTo(74, 31);
      ctx.quadraticCurveTo(74, 62, 56, 75);
      ctx.quadraticCurveTo(38, 62, 38, 31);
      ctx.closePath();
      ctx.fillStyle = lgrad(ctx, 38, 25, 74, 75, [[0, hex('#5af0ff')], [1, hex('#1a6aff')]]);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ellipse(ctx, 50, 37, 7, 4, -0.5);
      ctx.fill();
    });
    // Sparks where the flame breaks on it.
    ctx.fillStyle = '#fff3b0';
    for (const [x, y, r] of [[38, 30, 4.5], [36, 70, 4], [44, 50, 3.5]] as const) {
      star(ctx, x, y, r * 0.3, r, 4, 0.3);
      ctx.fill();
    }
  },
  // Regeneration: slow healing - a heart with a green cross.
  regen: (ctx) => {
    heart(ctx, 44, 56, 25);
    ctx.beginPath();
    ctx.arc(72, 28, 15, 0, TAU);
    fillInk(ctx, radial(ctx, 68, 24, 1, 16, [[0, hex('#d8ffb0')], [1, hex('#2ab83a')]]), 3);
    ctx.fillStyle = '#ffffff';
    rr(ctx, 69, 18, 6, 20, 1.5);
    ctx.fill();
    rr(ctx, 62, 25, 20, 6, 1.5);
    ctx.fill();
  },
  // Battle's curse: the classic skull.
  curse: (ctx) => {
    const cx = 50;
    ctx.beginPath();
    ctx.ellipse(cx, 44, 28, 26, 0, Math.PI * 0.86, Math.PI * 2.14);
    ctx.lineTo(cx + 18, 70);
    ctx.lineTo(cx + 13, 80);
    ctx.lineTo(cx - 13, 80);
    ctx.lineTo(cx - 18, 70);
    ctx.closePath();
    fillInk(ctx, lgrad(ctx, 0, 18, 0, 80, [[0, hex('#ffffff')], [1, hex('#c8b4e0')]]), 3.4);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + s * 12, 47, 8.5, 9.5, s * 0.2, 0, TAU);
      ctx.fillStyle = '#2a0a3e';
      ctx.fill();
      glow(ctx, cx + s * 12, 48, 6, hex('#e070ff'), 1);
    }
    ctx.beginPath();
    ctx.moveTo(cx, 57);
    ctx.lineTo(cx - 4.5, 65);
    ctx.lineTo(cx + 4.5, 65);
    ctx.closePath();
    ctx.fillStyle = '#2a0a3e';
    ctx.fill();
    for (const k of [-1, 0, 1]) line(ctx, [[cx + k * 6.5, 71], [cx + k * 6.5, 79]], '#2a0a3e', 2.4);
  },
  // A maxed-out hidden upgrade pays scraps instead.
  scraps: (ctx) => scrapPile(ctx, 50, 56, 36),
  // The HUD's mark for a level's hidden upgrade not found yet (owner: a gold "+").
  hidden: (ctx) => {
    ctx.beginPath();
    for (const [x, y] of [[42, 18], [58, 18], [58, 42], [82, 42], [82, 58], [58, 58], [58, 82], [42, 82], [42, 58], [18, 58], [18, 42], [42, 42]] as const) ctx.lineTo(x, y);
    ctx.closePath();
    fillInk(ctx, lgrad(ctx, 0, 18, 0, 82, [[0, hex('#fff2a8')], [1, hex('#e0920a')]]), 3.4);
  },
};

type Tier = 'basic' | 'special' | 'curse' | 'gold' | 'dim';

/** Each panel's field colours (top, bottom) and frame. */
const LOOKS: Readonly<Record<PowerArt, { field: readonly [string, string]; tier: Tier }>> = {
  bombs: { field: ['#4aa2ff', '#1440b8'], tier: 'basic' },
  fuse: { field: ['#ffe45a', '#b88a10'], tier: 'basic' },
  range: { field: ['#c8203a', '#5a0a1a'], tier: 'basic' },
  speed: { field: ['#40d860', '#127a30'], tier: 'basic' },
  damage: { field: ['#9a48e8', '#3a1080'], tier: 'basic' },
  hp: { field: ['#ffe4ee', '#ff8cb4'], tier: 'basic' },
  remote: { field: ['#22c8b8', '#0a6058'], tier: 'special' },
  echo: { field: ['#26306e', '#0a0e30'], tier: 'special' },
  line: { field: ['#ffaa30', '#c85a00'], tier: 'special' },
  magnet: { field: ['#c4f0ff', '#58a8e8'], tier: 'special' },
  wallpass: { field: ['#c460ff', '#5a1aa0'], tier: 'special' },
  slime: { field: ['#3a2a78', '#140c38'], tier: 'special' },
  golden: { field: ['#3a2a5a', '#0e0818'], tier: 'special' },
  pierce: { field: ['#3a8aa8', '#0e3448'], tier: 'special' },
  linger: { field: ['#8a3418', '#2e0e06'], tier: 'special' },
  kick: { field: ['#ffe060', '#e09000'], tier: 'special' },
  shield: { field: ['#5a6aff', '#1a2090'], tier: 'special' },
  regen: { field: ['#60f0c0', '#0a8a64'], tier: 'special' },
  curse: { field: ['#5a1a80', '#16061e'], tier: 'curse' },
  scraps: { field: ['#ffd860', '#c98a12'], tier: 'gold' },
  hidden: { field: ['#4a5270', '#1e2236'], tier: 'dim' },
};

const FRAMES: Readonly<Record<Tier, readonly [string, string]>> = {
  basic: ['#ffffff', '#8a98c0'],
  special: ['#fff4a0', '#c87a08'],
  curse: ['#e8b8ff', '#6a1a9a'],
  gold: ['#fff4a0', '#c87a08'],
  dim: ['#aab2cc', '#545c78'],
};

/** A power-up's picture alone, `s` pixels square. */
export function paintPowerGlyph(ctx: C2D, s: number, id: PowerArt): void {
  ctx.save();
  ctx.scale(s / 100, s / 100);
  GLYPHS[id](ctx);
  ctx.restore();
}

/** A power-up's square panel, `s` pixels square: a raised bevelled frame, a bright field, the picture, a glassy shine. */
export function paintPowerPanel(ctx: C2D, s: number, id: PowerArt): void {
  const look = LOOKS[id];
  const [hi, lo] = FRAMES[look.tier];
  ctx.save();
  ctx.scale(s / 100, s / 100);
  // Frame: lit from the top left.
  rr(ctx, 3, 3, 94, 94, 17);
  fillInk(ctx, lgrad(ctx, 3, 3, 97, 97, [[0, hex(hi)], [0.5, mixHex(hi, lo, 0.45)], [1, hex(lo)]]), 4.5);
  rr(ctx, 6.5, 6.5, 87, 87, 14);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Field.
  rr(ctx, 12, 12, 76, 76, 10);
  fillInk(ctx, lgrad(ctx, 0, 12, 0, 88, [[0, hex(look.field[0])], [1, hex(look.field[1])]]), 2.8);
  ctx.save();
  rr(ctx, 12, 12, 76, 76, 10);
  ctx.clip();
  glow(ctx, 34, 30, 46, shade(hex(look.field[0]), 0.5), 0.35);
  ctx.restore();
  // The picture, a little smaller than alone so it sits inside the field.
  at(ctx, 50, 50, 0, 0.84, 0.84, () => {
    ctx.translate(-50, -50);
    GLYPHS[id](ctx);
  });
  // A glassy sheen over the top of the field.
  ctx.save();
  rr(ctx, 12, 12, 76, 76, 10);
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(12, 12);
  ctx.lineTo(88, 12);
  ctx.lineTo(88, 30);
  ctx.quadraticCurveTo(50, 44, 12, 34);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function mixHex(a: string, b: string, t: number): RGB {
  const x = hex(a);
  const y = hex(b);
  return [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
}

/** The texture key of a power-up's panel. */
export function panelKey(id: PowerArt): string {
  return `pw_${id}`;
}
