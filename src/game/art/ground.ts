// Each special level type's own floor and arena border (owner, 2026-12-29). Floors stay calm, darker or duller than what
// stands on them, so bombs, bricks and cadets show first (owner: visibility). The ice floor is the owner's as it was, and
// the plain arena keeps its deck (both in tiles.ts).
import { T, WALL_RISE } from '../config';
import type { SpecialType } from './blocks';
import {
  type C2D, type RGB, chamfer, ellipse, fillLine, glow, hex, lgrad, radial, rgba, rivet, rng, rr, shade, star, stripes, vgrad,
} from './paint';
import type { Theme } from './themes';

const R = WALL_RISE;
const INK = 'rgba(6,8,22,0.95)';

type Rnd = () => number;
type FloorPainter = (ctx: C2D, th: Theme, base: RGB, variant: number, r: Rnd) => void;

function stroke(ctx: C2D, pts: readonly (readonly [number, number])[], style: string, width: number): void {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

/** The dark seam around a tile. */
function seam(ctx: C2D, th: Theme, a: number, width: number): void {
  ctx.strokeStyle = rgba(th.seam, a);
  ctx.lineWidth = width;
  ctx.strokeRect(width / 2, width / 2, T - width, T - width);
}

function speckle(ctx: C2D, r: Rnd, n: number, base: RGB, k: number, a: number, size = 2): void {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = rgba(shade(base, r() < 0.5 ? k : -k), a);
    ctx.fillRect(r() * T, r() * T, size, size);
  }
}

export const FLOORS: Readonly<Record<Exclude<SpecialType, 'ice'>, FloorPainter>> = {
  /** Factory floor: tread plate, a bolted steel plate or a painted lane mark here and there. */
  conveyor(ctx, th, base, variant, r) {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        ctx.save();
        ctx.translate(6 + x * 12, 6 + y * 12);
        ctx.rotate((x + y) % 2 ? 0.785 : -0.785);
        ctx.fillStyle = rgba(shade(base, 0.2), 0.55);
        ctx.fillRect(-4, -1.3, 8, 2.6);
        ctx.fillStyle = rgba(shade(base, -0.45), 0.5);
        ctx.fillRect(-4, 1.3, 8, 1.3);
        ctx.restore();
      }
    }
    if (variant === 1) {
      rr(ctx, 14, 14, T - 28, T - 28, 5);
      fillLine(ctx, lgrad(ctx, 14, 14, 82, 82, [[0, shade(base, 0.1)], [1, shade(base, -0.12)]]), rgba(th.seam, 0.9), 2.5);
      for (const [x, y] of [[23, 23], [T - 23, 23], [23, T - 23], [T - 23, T - 23]] as const) rivet(ctx, x, y, 3, shade(base, 0.15));
    } else if (variant === 2) {
      stripes(ctx, 8, T - 20, T - 16, 10, shade(base, -0.45), shade(th.glow, -0.32), 8);
    }
    // Oil.
    ctx.fillStyle = radial(ctx, 20 + r() * 56, 20 + r() * 56, 0, 22, [[0, [14, 14, 20], 0.28], [1, [14, 14, 20], 0]]);
    ctx.fillRect(0, 0, T, T);
    seam(ctx, th, 0.95, 3);
  },

  /** A star mosaic: dark violet stone, inlaid stars and the lines of constellations. */
  teleport(ctx, th, base, variant, r) {
    ctx.fillStyle = radial(ctx, 48, 48, 6, 74, [[0, shade(base, 0.1)], [1, shade(base, -0.2)]]);
    ctx.fillRect(0, 0, T, T);
    // Four tesserae round a diamond.
    for (const [x, y] of [[0, 0], [T, 0], [T, T], [0, T]] as const) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(Math.abs(x - 40), y);
      ctx.lineTo(x, Math.abs(y - 40));
      ctx.closePath();
      ctx.fillStyle = rgba(shade(base, -0.28), 0.75);
      ctx.fill();
      ctx.strokeStyle = rgba(shade(th.glow, -0.45), 0.5);
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    const inlay = [226, 190, 255] as RGB;
    if (variant === 1) {
      ellipse(ctx, 48, 48, 29, 29);
      ctx.strokeStyle = rgba(inlay, 0.32);
      ctx.lineWidth = 2;
      ctx.stroke();
      star(ctx, 48, 48, 8, 25, 8);
      ctx.fillStyle = rgba(inlay, 0.26);
      ctx.fill();
    } else {
      const pts = Array.from({ length: 4 }, (_, k) => [18 + k * 20, 26 + r() * 44] as const);
      if (variant === 2) stroke(ctx, pts, rgba(inlay, 0.24), 1.6);
      pts.forEach(([x, y], k) => {
        if (variant === 0 && k % 2) return;
        star(ctx, x, y, 1.6, 5 + (k % 2) * 2.5, 4);
        ctx.fillStyle = rgba(inlay, 0.42);
        ctx.fill();
      });
    }
    seam(ctx, th, 0.7, 2);
  },

  /** A circuit board: copper-blue traces turning at 45 degrees, pads and a chip. */
  quantum(ctx, th, base, variant, r) {
    const trace = rgba([64, 170, 220], 0.32);
    const pad = (x: number, y: number) => {
      ctx.fillStyle = rgba([110, 210, 250], 0.5);
      ctx.beginPath();
      ctx.arc(x, y, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(shade(base, -0.5));
      ctx.beginPath();
      ctx.arc(x, y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    };
    // They leave each tile at the same places, so they run on into the next one.
    if (variant === 0) {
      stroke(ctx, [[0, 24], [30, 24], [48, 42], [48, T]], trace, 2.4);
      stroke(ctx, [[T, 24], [74, 24], [66, 32], [66, 60]], trace, 2.4);
      stroke(ctx, [[0, 72], [22, 72]], trace, 2.4);
      stroke(ctx, [[T, 72], [82, 72], [76, 78]], trace, 2.4);
      stroke(ctx, [[48, 0], [48, 14]], trace, 2.4);
      for (const [x, y] of [[66, 60], [22, 72], [76, 78], [48, 14]] as const) pad(x, y);
    } else if (variant === 1) {
      for (const y of [24, 72]) stroke(ctx, [[0, y], [T, y]], trace, 2.4);
      stroke(ctx, [[48, 0], [48, T]], trace, 2.4);
      rr(ctx, 27, 27, 42, 42, 4);
      fillLine(ctx, lgrad(ctx, 27, 27, 69, 69, [[0, shade(base, 0.12)], [1, shade(base, -0.4)]]), rgba([64, 150, 200], 0.55), 2);
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = rgba([110, 200, 240], 0.45);
        for (const e of [22, 69]) {
          ctx.fillRect(e, 32 + k * 9, 5, 3);
          ctx.fillRect(32 + k * 9, e, 3, 5);
        }
      }
      ctx.fillStyle = rgba(th.glow, 0.4);
      ctx.fillRect(33, 33, 6, 6);
    } else {
      stroke(ctx, [[0, 24], [20, 24], [68, 72], [T, 72]], trace, 2.4);
      stroke(ctx, [[0, 72], [26, 72], [34, 80]], trace, 2.4);
      stroke(ctx, [[48, 0], [48, 20], [66, 38]], trace, 2.4);
      stroke(ctx, [[T, 24], [80, 24]], trace, 2.4);
      stroke(ctx, [[48, T], [48, 82]], trace, 2.4);
      for (const [x, y] of [[34, 80], [66, 38], [80, 24], [48, 82]] as const) pad(x, y);
    }
    if (r() < 0.7) {
      ctx.fillStyle = rgba(th.glow, 0.16);
      ctx.fillRect(8 + r() * 50, 8 + r() * 80, 10 + r() * 20, 2.5);
    }
    seam(ctx, th, 0.9, 2);
  },

  /** Dark fire-proof tiles, scored and burnt by stray beams. */
  laser(ctx, th, base, variant, r) {
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 2; x++) {
        chamfer(ctx, 3 + x * 46, 3 + y * 46, 44, 44, 6);
        fillLine(ctx, lgrad(ctx, x * 46, y * 46, x * 46 + 46, y * 46 + 46, [[0, shade(base, 0.1)], [1, shade(base, -0.12)]]), rgba(th.seam, 0.95), 2.5);
      }
    }
    speckle(ctx, r, 26, base, 0.16, 0.35);
    if (variant > 0) {
      // A beam's scar, still faintly warm at its heart.
      const y0 = 14 + r() * 60;
      const y1 = 14 + r() * 60;
      const scar: [number, number][] = [[variant === 1 ? 0 : 20, y0], [T * 0.5, (y0 + y1) / 2 + 4], [variant === 1 ? 76 : T, y1]];
      stroke(ctx, scar, 'rgba(4,2,6,0.55)', 9);
      stroke(ctx, scar, 'rgba(4,2,6,0.8)', 4);
      stroke(ctx, scar, rgba(th.glow, 0.28), 1.6);
    }
  },

  /** Sea sand in ripples, a starfish or some pebbles. */
  water(ctx, th, base, variant, r) {
    speckle(ctx, r, 70, base, 0.25, 0.35);
    for (let k = 0; k < 6; k++) {
      const y = 8 + k * 16;
      // Every ripple leaves the tile at the height it came in at.
      for (const [dy, c, a] of [[2.5, shade(base, -0.35), 0.45], [0, shade(base, 0.32), 0.42]] as const) {
        ctx.strokeStyle = rgba(c, a);
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(0, y + dy);
        ctx.bezierCurveTo(24, y - 7 + dy, 34, y + 8 + dy, 56, y + 1 + dy);
        ctx.bezierCurveTo(70, y - 5 + dy, 82, y + 5 + dy, T, y + dy);
        ctx.stroke();
      }
    }
    if (variant === 1) {
      star(ctx, 64, 32, 5, 12.5, 5, r() * 2);
      fillLine(ctx, rgba([214, 140, 120], 0.75), rgba([80, 50, 70], 0.6), 1.8);
    } else if (variant === 2) {
      for (let k = 0; k < 5; k++) {
        ellipse(ctx, 22 + r() * 34, 56 + r() * 26, 3 + r() * 4, 2.5 + r() * 2.5);
        fillLine(ctx, rgba(shade(base, 0.38 - r() * 0.3), 0.8), rgba(th.seam, 0.6), 1.4);
      }
    }
  },

  /** Grey moon dust, craters, a boot print. */
  asteroid(ctx, th, base, variant, r) {
    speckle(ctx, r, 80, base, 0.22, 0.35);
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = radial(ctx, r() * T, r() * T, 0, 26, [[0, shade(base, k ? 0.2 : -0.25), 0.35], [1, base, 0]]);
      ctx.fillRect(0, 0, T, T);
    }
    const crater = (x: number, y: number, rad: number) => {
      ellipse(ctx, x, y, rad + 3, rad * 0.84 + 3);
      ctx.fillStyle = rgba(shade(base, 0.2), 0.75);
      ctx.fill();
      ellipse(ctx, x, y + 0.5, rad, rad * 0.8);
      ctx.fillStyle = lgrad(ctx, x, y - rad, x, y + rad, [[0, shade(base, -0.5)], [1, shade(base, -0.12)]]);
      ctx.fill();
    };
    if (variant === 1) {
      crater(36, 38, 19);
      crater(74, 72, 7);
    } else if (variant === 2) {
      // Someone walked here.
      for (const [x, y] of [[32, 60], [58, 34]] as const) {
        ellipse(ctx, x, y, 8, 13, 0.3);
        ctx.fillStyle = rgba(shade(base, -0.38), 0.7);
        ctx.fill();
        for (let k = -2; k <= 2; k++) stroke(ctx, [[x - 6, y + k * 4.6], [x + 6, y + k * 4.6 + 2]], rgba(shade(base, 0.12), 0.7), 1.6);
      }
    } else crater(24 + r() * 48, 24 + r() * 48, 6);
  },

  /** A station platform: pale square tiles, worn, a strip of yellow studs here and there. */
  train(ctx, th, base, variant, r) {
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        rr(ctx, 1.5 + x * 32, 1.5 + y * 32, 29, 29, 2.5);
        const c = shade(base, (r() - 0.5) * 0.14);
        ctx.fillStyle = lgrad(ctx, x * 32, y * 32, x * 32 + 30, y * 32 + 30, [[0, shade(c, 0.1)], [1, shade(c, -0.07)]]);
        ctx.fill();
      }
    }
    if (variant === 1) {
      // Studs for the blind along the platform.
      ctx.fillStyle = 'rgba(196,158,52,0.8)';
      rr(ctx, 1.5, 33.5, T - 3, 29, 2.5);
      ctx.fill();
      for (let x = 0; x < 9; x++) {
        for (let y = 0; y < 3; y++) {
          ctx.fillStyle = 'rgba(110,84,22,0.7)';
          ctx.beginPath();
          ctx.arc(8 + x * 10, 40 + y * 8.6, 2.7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(240,206,104,0.9)';
          ctx.beginPath();
          ctx.arc(7.6 + x * 10, 39.2 + y * 8.6, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (variant === 2) {
      stroke(ctx, [[34, 2], [44, 14], [40, 26], [56, 40]], rgba(shade(base, -0.5), 0.5), 1.6);
    }
    speckle(ctx, r, 16, base, 0.25, 0.3);
    ctx.strokeStyle = rgba(th.seam, 0.35);
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, T - 2, T - 2);
  },

  /** Stained steel grating over the dark, a solid plate or a drain in it. */
  toxic(ctx, th, base, variant, r) {
    ctx.fillStyle = rgba(shade(base, -0.55));
    ctx.fillRect(0, 0, T, T);
    if (variant === 1) {
      glow(ctx, 48, 52, 40, [120, 210, 50], 0.22);
    }
    for (let k = 0; k < 8; k++) {
      ctx.fillStyle = rgba(shade(base, 0.06));
      ctx.fillRect(0, k * 12 + 2, T, 7);
      ctx.fillStyle = rgba(shade(base, 0.2), 0.6);
      ctx.fillRect(0, k * 12 + 2, T, 1.5);
    }
    for (const x of [22, 70]) {
      ctx.fillStyle = rgba(shade(base, -0.06));
      ctx.fillRect(x, 0, 5, T);
    }
    if (variant === 2) {
      rr(ctx, 10, 10, T - 20, T - 20, 5);
      fillLine(ctx, lgrad(ctx, 10, 10, 86, 86, [[0, shade(base, 0.12)], [1, shade(base, -0.12)]]), rgba(th.seam, 0.95), 2.5);
      for (const [x, y] of [[18, 18], [T - 18, 18], [18, T - 18], [T - 18, T - 18]] as const) rivet(ctx, x, y, 2.6, shade(base, 0.2));
    }
    for (let k = 0; k < 2; k++) {
      const x = r() * T;
      const y = r() * T;
      ctx.fillStyle = radial(ctx, x, y, 0, 24, [[0, k ? [104, 124, 30] : [122, 82, 36], 0.36], [1, [110, 90, 30], 0]]);
      ctx.fillRect(0, 0, T, T);
    }
    seam(ctx, th, 0.95, 3);
  },
};

// ---- The arena's frame: a front face (T-8 .. T+R) and a top panel (T x T) ----------------------------------------------

/** A border's top panel, T x T: every one runs on into the next. `lit`: the variant that carries a light. */
export const BORDER_TOPS: Readonly<Record<SpecialType, (ctx: C2D, th: Theme, lit: boolean) => void>> = {
  /** Snow drifted over blue rock. */
  ice(ctx, th, lit) {
    const b = th.border;
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, T, [[0, [244, 250, 255]], [1, [188, 214, 240]]]);
    ctx.fillRect(0, 0, T, T);
    for (const [x, y, rx, ry] of [[22, 30, 26, 9], [70, 62, 30, 10], [30, 82, 18, 6]] as const) {
      ellipse(ctx, x, y, rx, ry);
      ctx.fillStyle = 'rgba(150,186,226,0.35)';
      ctx.fill();
    }
    if (lit) {
      ctx.beginPath();
      ctx.moveTo(30, 58);
      ctx.lineTo(40, 26);
      ctx.lineTo(54, 34);
      ctx.lineTo(66, 28);
      ctx.lineTo(70, 60);
      ctx.closePath();
      fillLine(ctx, lgrad(ctx, 30, 26, 70, 60, [[0, shade(b, 0.35)], [1, shade(b, -0.3)]]), rgba(shade(b, -0.6), 0.8), 2);
    }
  },
  /** Pipes along a steel gantry. */
  conveyor(ctx, th, lit) {
    const b = th.border;
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, T, [[0, shade(b, 0.22)], [1, shade(b, -0.15)]]);
    ctx.fillRect(0, 0, T, T);
    for (const x of [0, T / 2]) {
      rr(ctx, x + 4, 4, T / 2 - 8, T - 8, 3);
      fillLine(ctx, rgba(shade(b, 0.08)), rgba(shade(b, -0.5), 0.9), 2);
    }
    ellipse(ctx, 48, 48, 24, 23);
    fillLine(ctx, lgrad(ctx, 24, 24, 72, 72, [[0, shade(b, 0.45)], [1, shade(b, -0.25)]]), INK, 2.5);
    for (let k = 0; k < 6; k++) rivet(ctx, 48 + Math.cos(k * 1.047) * 18, 48 + Math.sin(k * 1.047) * 17, 2.4, shade(b, 0.4));
    ellipse(ctx, 48, 48, 9, 8.6);
    fillLine(ctx, lit ? 'rgba(255,196,50,1)' : rgba(shade(b, -0.5)), INK, 2);
    if (lit) glow(ctx, 48, 48, 30, th.wallAccent, 0.5);
  },
  /** Violet temple stone with a gold band. */
  teleport(ctx, th, lit) {
    const b = th.border;
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, T, [[0, shade(b, 0.2)], [1, shade(b, -0.12)]]);
    ctx.fillRect(0, 0, T, T);
    rr(ctx, 9, 9, T - 18, T - 18, 2);
    fillLine(ctx, rgba(shade(b, -0.22)), 'rgba(214,170,84,0.75)', 2.5);
    star(ctx, 48, 48, 9, 27, 4);
    fillLine(ctx, lit ? 'rgba(255,140,226,0.95)' : rgba(shade(b, 0.28)), 'rgba(214,170,84,0.8)', 2);
    if (lit) glow(ctx, 48, 48, 40, th.wallAccent, 0.45);
  },
  /** Dark server casing, data lights along it. */
  quantum(ctx, th, lit) {
    const b = th.border;
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, T, [[0, shade(b, 0.14)], [1, shade(b, -0.2)]]);
    ctx.fillRect(0, 0, T, T);
    for (let k = 0; k < 3; k++) {
      rr(ctx, 6, 7 + k * 28.5, T - 12, 24, 3);
      fillLine(ctx, rgba(shade(b, -0.3)), rgba([70, 150, 210], 0.45), 1.8);
      for (let n = 0; n < 6; n++) {
        ctx.fillStyle = (n * 5 + k * 3) % 4 === 0 ? rgba(lit ? th.wallAccent : [90, 200, 250], 0.9) : rgba([90, 130, 180], 0.3);
        ctx.fillRect(14 + n * 12, 16 + k * 28.5, 7, 5);
      }
    }
  },
  /** Armoured plate with a red warning strip. */
  laser(ctx, th, lit) {
    const b = th.border;
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, T, [[0, shade(b, 0.2)], [1, shade(b, -0.15)]]);
    ctx.fillRect(0, 0, T, T);
    chamfer(ctx, 6, 6, T - 12, T - 12, 16);
    fillLine(ctx, lgrad(ctx, 6, 6, 90, 90, [[0, shade(b, 0.12)], [1, shade(b, -0.3)]]), INK, 2.5);
    rr(ctx, 20, 42, T - 40, 12, 6);
    fillLine(ctx, lit ? 'rgba(255,70,88,1)' : 'rgba(110,24,40,1)', INK, 2);
    if (lit) glow(ctx, 48, 48, 38, th.wallAccent, 0.5);
  },
  /** Reef rock with weed and barnacles. */
  water(ctx, th, lit) {
    const rock = shade(th.border, 0.12);
    const r = rng(lit ? 61 : 60);
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, T, [[0, shade(rock, 0.12)], [1, shade(rock, -0.18)]]);
    ctx.fillRect(0, 0, T, T);
    for (let k = 0; k < 9; k++) {
      ellipse(ctx, 12 + r() * 72, 12 + r() * 72, 8 + r() * 10, 6 + r() * 8);
      ctx.fillStyle = rgba(shade(rock, (r() - 0.4) * 0.4), 0.6);
      ctx.fill();
    }
    for (let k = 0; k < 4; k++) {
      const x = 16 + r() * 60;
      const y = 40 + r() * 44;
      ctx.strokeStyle = k % 2 ? '#2f9a62' : '#1f7a5a';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + 9, y - 10, x - 8, y - 18, x + 3, y - 30);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
    if (lit) {
      for (const [x, y, s] of [[60, 58, 11], [74, 70, 7]] as const) {
        ellipse(ctx, x, y, s, s * 0.9);
        fillLine(ctx, '#ff8fa8', INK, 2);
        ellipse(ctx, x, y, s * 0.45, s * 0.4);
        ctx.fillStyle = '#7a2848';
        ctx.fill();
      }
    }
  },
  /** The lip of a crater: broken moon rock. */
  asteroid(ctx, th, lit) {
    const b = shade(th.border, 0.14);
    const r = rng(lit ? 71 : 70);
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, T, [[0, shade(b, 0.16)], [1, shade(b, -0.16)]]);
    ctx.fillRect(0, 0, T, T);
    for (const [x, y, s] of [[26, 28, 20], [70, 30, 17], [30, 72, 17], [72, 70, 21]] as const) {
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const d = s * (0.85 + r() * 0.3);
        ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
      }
      ctx.closePath();
      fillLine(ctx, lgrad(ctx, x - s, y - s, x + s, y + s, [[0, shade(b, 0.3)], [1, shade(b, -0.25)]]), INK, 2.2);
    }
    if (lit) {
      ctx.fillStyle = rgba(th.wallAccent, 0.95);
      rr(ctx, 44, 40, 8, 16, 3);
      ctx.fill();
      glow(ctx, 48, 48, 28, th.wallAccent, 0.6);
    }
  },
  /** The station's wall: glazed tiles with a coloured line. */
  train(ctx, _th, lit) {
    ctx.fillStyle = '#5d6672';
    ctx.fillRect(0, 0, T, T);
    for (let y = 0; y < 6; y++) {
      for (let x = -1; x < 4; x++) {
        const px = x * 32 + (y % 2 ? 16 : 0);
        const line = y === 2 || y === 3;
        const c: RGB = line ? [46, 92, 168] : [176, 186, 196];
        ctx.fillStyle = lgrad(ctx, 0, y * 16, 0, y * 16 + 16, [[0, shade(c, 0.16)], [1, shade(c, -0.12)]]);
        ctx.fillRect(px + 1, y * 16 + 1, 30, 14);
      }
    }
    if (lit) {
      ellipse(ctx, 48, 48, 23, 22);
      fillLine(ctx, '#f4f6fa', INK, 2.5);
      ellipse(ctx, 48, 48, 15, 14.4);
      ctx.strokeStyle = '#e2453c';
      ctx.lineWidth = 6;
      ctx.stroke();
    }
  },
  /** Rusted pipework on a green-grey plate. */
  toxic(ctx, th, lit) {
    const b = th.border;
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, T, [[0, shade(b, 0.2)], [1, shade(b, -0.12)]]);
    ctx.fillRect(0, 0, T, T);
    for (const y of [24, 70]) {
      ctx.fillStyle = INK;
      ctx.fillRect(0, y - 13, T, 26);
      ctx.fillStyle = vgrad(ctx, y - 11, y + 11, [[0, [148, 112, 74]], [0.35, [190, 146, 96]], [1, [72, 50, 36]]]);
      ctx.fillRect(0, y - 11, T, 22);
    }
    rr(ctx, 38, 7, 20, 34, 3);
    fillLine(ctx, lgrad(ctx, 38, 7, 58, 41, [[0, shade(b, 0.45)], [1, shade(b, 0.02)]]), INK, 2.2);
    rr(ctx, 14, 53, 20, 34, 3);
    fillLine(ctx, lgrad(ctx, 14, 53, 34, 87, [[0, shade(b, 0.45)], [1, shade(b, 0.02)]]), INK, 2.2);
    if (lit) {
      ellipse(ctx, 72, 70, 9, 8);
      fillLine(ctx, '#b4ff45', INK, 2);
      glow(ctx, 72, 70, 26, [150, 255, 60], 0.6);
    }
  },
};

/** The border's front face, under its top panel. */
export function paintBorderFront(ctx: C2D, type: SpecialType, th: Theme): void {
  const b = type === 'train' ? hex('#7b8792') : type === 'ice' ? hex('#5583b8') : th.border;
  ctx.fillStyle = vgrad(ctx, T - 6, T + R, [[0, shade(b, 0.02)], [1, shade(b, -0.48)]]);
  ctx.fillRect(0, T - 8, T, R + 8);
  const y = T + 3;
  const h = R - 8;
  switch (type) {
    case 'ice':
      for (let k = 0; k < 8; k++) {
        const x = 6 + k * 12;
        const len = 8 + ((k * 7) % 5) * 3;
        ctx.beginPath();
        ctx.moveTo(x - 6, T - 2);
        ctx.lineTo(x + 6, T - 2);
        ctx.lineTo(x, T + len);
        ctx.closePath();
        ctx.fillStyle = 'rgba(232,247,255,0.95)';
        ctx.fill();
      }
      break;
    case 'conveyor':
      stripes(ctx, 0, y + 1, T, h * 0.7, shade(b, -0.5), [255, 196, 46], 9);
      break;
    case 'teleport':
      ctx.fillStyle = 'rgba(214,170,84,0.75)';
      for (let k = 0; k < 4; k++) {
        ctx.fillRect(k * 24 + 4, y + 3, 16, 2.5);
        ctx.fillRect(k * 24 + 4, y + 3, 2.5, h - 6);
        ctx.fillRect(k * 24 + 10, y + h - 5, 10, 2.5);
      }
      break;
    case 'quantum':
      ctx.fillStyle = 'rgba(90,200,250,0.7)';
      ctx.fillRect(0, y + h / 2 - 1.5, T, 3);
      ctx.fillStyle = rgba(th.wallAccent, 0.9);
      for (const x of [12, 44, 76]) ctx.fillRect(x, y + h / 2 - 1.5, 10, 3);
      break;
    case 'laser':
      ctx.fillStyle = 'rgba(8,6,12,0.7)';
      for (let k = 0; k < 8; k++) ctx.fillRect(k * 12 + 3, y, 6, h);
      break;
    case 'water':
    case 'asteroid':
      for (const [x, w, d] of [[2, 26, 0.12], [31, 34, -0.12], [68, 26, 0.06]] as const) {
        rr(ctx, x, y - 1, w, h, 6);
        fillLine(ctx, rgba(shade(b, d)), rgba(shade(b, -0.6), 0.9), 2);
      }
      break;
    case 'train':
      for (let k = -1; k < 3; k++) for (let n = 0; n < 2; n++) {
        ctx.fillStyle = rgba(shade(b, n ? -0.15 : 0.12));
        ctx.fillRect(k * 32 + n * 16 + 1, T + 1 + n * 12, 30, 10);
      }
      break;
    case 'toxic':
      stripes(ctx, 0, y + 1, T, h * 0.6, shade(b, -0.5), [168, 206, 44], 9);
      break;
  }
}
