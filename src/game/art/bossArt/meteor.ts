// The Meteor Caller (level 70): a floating stone-and-metal colossus, a cosmic summoner. An asteroid for a base, a carved
// chest round a turning star-map disc, a hooded helm under a celestial orb in two armillary rings, a telescope and a
// dish on its back aimed at the sky, rune lines that flare (white overlays the rig tints), small meteors orbiting it.
import { type C2D, DARK, DEEP, ellipse, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba, rivet, rivets, rr, seam, shade, softGlow } from './kit';
import { rng, star } from '../paint';

export const MC_LAV: RGB = hex('#9a86b8');
export const MC_FIRE: RGB = hex('#ffb46b');
const STONE: RGB = hex('#ac9ad0');
const STONE_D: RGB = hex('#8270a8');
const BRONZE: RGB = hex('#e2b062');
const IRON: RGB = hex('#545078');
const SPACE: RGB = hex('#1a1538');

/** Arm bone lengths (shoulder to elbow, elbow to wrist), shared with the rig. */
export const MC_ARM = { upper: 64, fore: 66 } as const;

type Path = (ctx: C2D) => void;

/** Stone: a lavender gradient, speckles and pits, clipped to the current path, then inked. */
function stone(ctx: C2D, path: Path, x0: number, y0: number, x1: number, y1: number, seed: number, c: RGB = STONE, lw = LW): void {
  path(ctx);
  fillLine(ctx, lgrad(ctx, x0, y0, x0 + (x1 - x0) * 0.6, y1, [[0, shade(c, 0.35)], [0.45, c], [1, shade(c, -0.45)]]), INK, 0);
  ctx.save();
  path(ctx);
  ctx.clip();
  const r = rng(seed);
  for (let k = 0; k < ((x1 - x0) * (y1 - y0)) / 160; k++) {
    const x = x0 + r() * (x1 - x0);
    const y = y0 + r() * (y1 - y0);
    ctx.fillStyle = r() < 0.5 ? 'rgba(30,16,50,0.18)' : 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + r() * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Pits: dark crescents with a lit lip.
  for (let k = 0; k < ((x1 - x0) * (y1 - y0)) / 2600; k++) {
    const x = x0 + r() * (x1 - x0);
    const y = y0 + r() * (y1 - y0);
    const rad = 3 + r() * 6;
    ctx.fillStyle = rgba(shade(c, -0.5), 0.6);
    ellipse(ctx, x, y, rad, rad * 0.75);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * 0.75, 0, 0.1, Math.PI * 0.9);
    ctx.stroke();
  }
  // Bottom shade.
  ctx.fillStyle = lgrad(ctx, 0, y0, 0, y1, [[0, [255, 255, 255], 0.18], [0.3, [255, 255, 255], 0], [0.75, [0, 0, 0], 0], [1, [20, 0, 40], 0.35]]);
  ctx.fillRect(x0 - 5, y0 - 5, x1 - x0 + 10, y1 - y0 + 10);
  ctx.restore();
  path(ctx);
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** A crack: a jagged dark line. */
function crack(ctx: C2D, pts: [number, number][], w = 2.5): void {
  ctx.strokeStyle = 'rgba(20,8,36,0.7)';
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

/**
 * Rune lines: painted dim and inlaid on the part itself (`lit` false), and white and glowing on its overlay (`lit` true),
 * which the rig tints and flares.
 */
function runeStroke(ctx: C2D, draw: Path, lit: boolean, w = 3): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (lit) {
    ctx.shadowColor = 'rgba(255,255,255,0.9)';
    ctx.shadowBlur = 10;
    ctx.strokeStyle = 'rgba(255,255,255,1)';
    ctx.lineWidth = w * 1.4;
  } else {
    ctx.strokeStyle = 'rgba(40,14,30,0.9)';
    ctx.lineWidth = w + 2.5;
    draw(ctx);
    ctx.stroke();
    ctx.strokeStyle = rgba(MC_FIRE, 1);
    ctx.lineWidth = w * 0.75;
  }
  draw(ctx);
  ctx.stroke();
  ctx.restore();
}

/** A glyph: a ring with ticks, a triangle and a dot (no letters: the rig mirrors). */
function glyph(ctx: C2D, x: number, y: number, r: number, kind: number): void {
  ctx.beginPath();
  if (kind === 0) {
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.moveTo(x, y - r * 1.4);
    ctx.lineTo(x, y + r * 1.4);
  } else if (kind === 1) {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r * 0.9, y + r * 0.6);
    ctx.lineTo(x - r * 0.9, y + r * 0.6);
    ctx.closePath();
    ctx.moveTo(x - r * 1.2, y);
    ctx.lineTo(x + r * 1.2, y);
  } else {
    ctx.moveTo(x - r, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.moveTo(x + r, y - r);
    ctx.lineTo(x - r, y + r);
    ctx.moveTo(x + r * 1.1, y);
    ctx.arc(x, y, r * 1.1, 0, Math.PI * 2);
  }
}

// --- The geometry shared by the parts and their rune overlays.

const BASE_W = 230;
const BASE_H = 128;
function basePath(ctx: C2D): void {
  const cx = BASE_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 104, 18);
  ctx.lineTo(cx - 70, 6);
  ctx.lineTo(cx - 20, 12);
  ctx.lineTo(cx + 30, 4);
  ctx.lineTo(cx + 84, 10);
  ctx.lineTo(cx + 108, 24);
  ctx.lineTo(cx + 90, 52);
  ctx.lineTo(cx + 70, 66);
  ctx.lineTo(cx + 52, 92);
  ctx.lineTo(cx + 24, 104);
  ctx.lineTo(cx + 8, 124);
  ctx.lineTo(cx - 10, 112);
  ctx.lineTo(cx - 36, 100);
  ctx.lineTo(cx - 62, 80);
  ctx.lineTo(cx - 84, 58);
  ctx.closePath();
}
function baseRunes(ctx: C2D): void {
  const cx = BASE_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 70, 40);
  ctx.lineTo(cx - 40, 56);
  ctx.lineTo(cx - 18, 52);
  ctx.lineTo(cx - 4, 78);
  ctx.lineTo(cx + 4, 104);
  ctx.moveTo(cx - 18, 52);
  ctx.lineTo(cx + 10, 46);
  ctx.lineTo(cx + 44, 58);
  ctx.lineTo(cx + 66, 44);
  ctx.moveTo(cx + 10, 46);
  ctx.lineTo(cx + 22, 78);
  glyph(ctx, cx - 50, 74, 6, 1);
  glyph(ctx, cx + 46, 80, 5, 0);
}

const TORSO_W = 236;
const TORSO_H = 168;
function torsoPath(ctx: C2D): void {
  const cx = TORSO_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 62, 10);
  ctx.lineTo(cx + 62, 10);
  ctx.lineTo(cx + 104, 30);
  ctx.lineTo(cx + 96, 92);
  ctx.lineTo(cx + 64, 140);
  ctx.lineTo(cx + 40, 160);
  ctx.lineTo(cx - 40, 160);
  ctx.lineTo(cx - 64, 140);
  ctx.lineTo(cx - 96, 92);
  ctx.lineTo(cx - 104, 30);
  ctx.closePath();
}
function torsoRunes(ctx: C2D): void {
  const cx = TORSO_W / 2;
  ctx.beginPath();
  // From the star disc out to the shoulders and down to the belt.
  for (const s of [-1, 1]) {
    ctx.moveTo(cx + s * 44, 66);
    ctx.lineTo(cx + s * 66, 50);
    ctx.lineTo(cx + s * 90, 50);
    ctx.moveTo(cx + s * 66, 50);
    ctx.lineTo(cx + s * 74, 30);
    ctx.moveTo(cx + s * 40, 96);
    ctx.lineTo(cx + s * 62, 112);
    ctx.lineTo(cx + s * 60, 132);
    ctx.lineTo(cx + s * 36, 150);
  }
  ctx.moveTo(cx, 122);
  ctx.lineTo(cx, 152);
  glyph(ctx, cx - 76, 84, 6, 2);
  glyph(ctx, cx + 76, 84, 6, 1);
}

const HEAD_W = 96;
const HEAD_H = 100;
function headPath(ctx: C2D): void {
  const cx = HEAD_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx, 6);
  ctx.quadraticCurveTo(cx + 40, 10, cx + 42, 50);
  ctx.lineTo(cx + 36, 84);
  ctx.lineTo(cx + 18, 94);
  ctx.lineTo(cx - 18, 94);
  ctx.lineTo(cx - 36, 84);
  ctx.lineTo(cx - 42, 50);
  ctx.quadraticCurveTo(cx - 40, 10, cx, 6);
  ctx.closePath();
}

// --- Its back and its profile (owner, 2026-12-18: four sides, like the cadets'). The same parts in the same places,
// seen from behind (left and right swapped) and side-on facing +x (its front).

/** The asteroid from behind: the front's outline mirrored. */
function baseBackPath(ctx: C2D): void {
  ctx.save();
  ctx.translate(BASE_W, 0);
  ctx.scale(-1, 1);
  basePath(ctx);
  ctx.restore();
}
function baseBackRunes(ctx: C2D): void {
  const cx = BASE_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 74, 44);
  ctx.lineTo(cx - 44, 58);
  ctx.lineTo(cx - 8, 50);
  ctx.lineTo(cx + 30, 64);
  ctx.lineTo(cx + 64, 50);
  ctx.moveTo(cx - 8, 50);
  ctx.lineTo(cx - 16, 82);
  ctx.lineTo(cx - 6, 106);
  ctx.moveTo(cx + 30, 64);
  ctx.lineTo(cx + 26, 86);
  glyph(ctx, cx - 46, 76, 5, 2);
  glyph(ctx, cx + 50, 76, 5, 1);
}

/** The asteroid side-on: deeper at the back, a keel of rock under its front. */
function baseSidePath(ctx: C2D): void {
  const cx = BASE_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 96, 22);
  ctx.lineTo(cx - 62, 8);
  ctx.lineTo(cx - 14, 14);
  ctx.lineTo(cx + 36, 6);
  ctx.lineTo(cx + 88, 14);
  ctx.lineTo(cx + 100, 30);
  ctx.lineTo(cx + 84, 52);
  ctx.lineTo(cx + 62, 74);
  ctx.lineTo(cx + 40, 96);
  ctx.lineTo(cx + 18, 110);
  ctx.lineTo(cx + 6, 124);
  ctx.lineTo(cx - 10, 110);
  ctx.lineTo(cx - 40, 94);
  ctx.lineTo(cx - 66, 76);
  ctx.lineTo(cx - 88, 50);
  ctx.closePath();
}
function baseSideRunes(ctx: C2D): void {
  const cx = BASE_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 76, 44);
  ctx.lineTo(cx - 42, 56);
  ctx.lineTo(cx - 8, 50);
  ctx.lineTo(cx + 28, 62);
  ctx.lineTo(cx + 62, 48);
  ctx.moveTo(cx - 8, 50);
  ctx.lineTo(cx + 4, 80);
  ctx.lineTo(cx + 2, 104);
  glyph(ctx, cx - 48, 76, 5, 0);
  glyph(ctx, cx + 40, 80, 5, 2);
}

/** The chest from behind: two carved shoulder blades either side of a bronze spine. */
function torsoBackRunes(ctx: C2D): void {
  const cx = TORSO_W / 2;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    ctx.moveTo(cx + s * 22, 66);
    ctx.lineTo(cx + s * 50, 62);
    ctx.lineTo(cx + s * 72, 46);
    ctx.moveTo(cx + s * 50, 62);
    ctx.lineTo(cx + s * 58, 84);
    ctx.moveTo(cx + s * 22, 108);
    ctx.lineTo(cx + s * 48, 110);
    ctx.lineTo(cx + s * 60, 126);
    ctx.lineTo(cx + s * 40, 146);
  }
  glyph(ctx, cx - 42, 92, 5, 0);
  glyph(ctx, cx + 42, 92, 5, 1);
}

/** The chest side-on, facing +x: the disc's rim bulging at the front, the instrument rack at the back. */
const TORSO_S = { disc: { x: 64, y: 80 } } as const;
function torsoSidePath(ctx: C2D): void {
  const cx = TORSO_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 46, 10);
  ctx.lineTo(cx + 30, 10);
  ctx.lineTo(cx + 60, 28);
  ctx.quadraticCurveTo(cx + 84, 70, cx + 66, 108);
  ctx.lineTo(cx + 44, 142);
  ctx.lineTo(cx + 32, 160);
  ctx.lineTo(cx - 36, 160);
  ctx.lineTo(cx - 52, 140);
  ctx.lineTo(cx - 64, 96);
  ctx.lineTo(cx - 70, 34);
  ctx.closePath();
}
function torsoSideRunes(ctx: C2D): void {
  const cx = TORSO_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx + 52, 56);
  ctx.lineTo(cx + 36, 46);
  ctx.lineTo(cx + 22, 50);
  ctx.moveTo(cx + 52, 104);
  ctx.lineTo(cx + 36, 114);
  ctx.lineTo(cx + 36, 132);
  ctx.lineTo(cx + 24, 148);
  ctx.moveTo(cx - 28, 48);
  ctx.lineTo(cx - 46, 62);
  ctx.lineTo(cx - 52, 98);
  ctx.lineTo(cx - 38, 128);
  glyph(ctx, cx + 38, 80, 5, 1);
  glyph(ctx, cx - 40, 88, 5, 2);
}

/** The helm from behind and side-on (facing +x). */
function headBackRunes(ctx: C2D): void {
  const cx = HEAD_W / 2;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    ctx.moveTo(cx + s * 22, 26);
    ctx.lineTo(cx + s * 28, 44);
    ctx.lineTo(cx + s * 22, 58);
  }
  glyph(ctx, cx - 24, 36, 4, 2);
  glyph(ctx, cx + 24, 36, 4, 0);
}
function headSidePath(ctx: C2D): void {
  const cx = HEAD_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 28, 12);
  ctx.quadraticCurveTo(cx + 6, -2, cx + 30, 14);
  ctx.quadraticCurveTo(cx + 42, 26, cx + 42, 42);
  ctx.lineTo(cx + 40, 70);
  ctx.lineTo(cx + 32, 88);
  ctx.lineTo(cx + 10, 96);
  ctx.lineTo(cx - 22, 94);
  ctx.lineTo(cx - 40, 82);
  ctx.lineTo(cx - 44, 50);
  ctx.quadraticCurveTo(cx - 44, 24, cx - 28, 12);
  ctx.closePath();
}
function headSideRunes(ctx: C2D): void {
  const cx = HEAD_W / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 34, 30);
  ctx.lineTo(cx - 20, 40);
  ctx.lineTo(cx - 16, 52);
  glyph(ctx, cx - 6, 56, 4, 1);
}

/** The asteroid base, its band and its crystals (each view's own outline, cracks and runes). */
function asteroid(ctx: C2D, path: Path, seed: number, band: [number, number, number, number], crystals: readonly (readonly [number, number, number, number])[], cracks: [number, number][][], runes: Path, clasp: number | null): void {
  const cx = BASE_W / 2;
  for (const [x, y, l, a] of crystals) {
    ctx.save();
    ctx.translate(cx + x, y);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(7, 0);
    ctx.lineTo(3, l);
    ctx.lineTo(0, l + 6);
    ctx.lineTo(-3, l);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, -7, 0, 7, l, [[0, hex('#f2e6ff')], [0.5, hex('#b49ae0')], [1, hex('#5e4890')]]), INK, 2.5);
    ctx.restore();
  }
  stone(ctx, path, cx - 108, 4, cx + 108, 124, seed, STONE_D);
  for (const c of cracks) crack(ctx, c.map(([x, y]) => [cx + x, y] as [number, number]));
  const [l, yl, r, yr] = band;
  ctx.beginPath();
  ctx.moveTo(cx + l, yl);
  ctx.lineTo(cx + r, yr);
  ctx.lineTo(cx + r - 8, yr + 14);
  ctx.lineTo(cx + l + 8, yl + 14);
  ctx.closePath();
  fillLine(ctx, metal(ctx, BRONZE, cx + l, yl, cx + l + 40, yl + 14), INK, 3);
  rivets(ctx, cx + l + 16, yl + 8, cx + r - 16, yr + 7, 7, 2.5, shade(BRONZE, 0.2));
  if (clasp !== null) {
    // The band's clasp: an iron block with a bronze star (at the back).
    rr(ctx, cx + clasp - 14, (yl + yr) / 2 - 2, 28, 20, 4);
    fillLine(ctx, metal(ctx, IRON, cx + clasp - 14, yl, cx + clasp + 14, yl + 20), INK, 3);
    star(ctx, cx + clasp, (yl + yr) / 2 + 8, 3, 7, 4, 0);
    fillLine(ctx, metal(ctx, BRONZE, cx + clasp - 7, yl, cx + clasp + 7, yl + 16), INK, 1.8);
  }
  runeStroke(ctx, runes, false, 4);
}

/** A stone finger with an iron knuckle band and a bronze claw (pointing +y from (x, y)); `dark` for the far one. */
function finger(ctx: C2D, x: number, y: number, a: number, l: number, dark = false): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  rr(ctx, -6.5, 0, 13, l, 6.5);
  fillLine(ctx, metal(ctx, dark ? STONE_D : STONE, -6.5, 0, 6.5, l), INK, 3);
  ctx.fillStyle = rgba(shade(IRON, 0.15));
  ctx.fillRect(-6.5, l * 0.4, 13, 4);
  ctx.beginPath();
  ctx.moveTo(-5, l - 4);
  ctx.lineTo(5, l - 4);
  ctx.lineTo(0, l + 9);
  ctx.closePath();
  fillLine(ctx, metal(ctx, BRONZE, -5, l - 4, 5, l + 9), INK, 2.2);
  ctx.restore();
}

export function meteorParts() {
  const { out, add } = partList('bme');

  // The asteroid base it floats on: a hanging rock with bronze bands, crystals and inlaid runes. Pivot: top middle.
  add('base', BASE_W, BASE_H, 0.5, 0.1, (ctx) => {
    const cx = BASE_W / 2;
    // Crystals hanging under it.
    for (const [x, y, l, a] of [[-40, 84, 30, -0.3], [36, 88, 26, 0.35], [-4, 104, 22, 0.05]] as const) {
      ctx.save();
      ctx.translate(cx + x, y);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 0);
      ctx.lineTo(3, l);
      ctx.lineTo(0, l + 6);
      ctx.lineTo(-3, l);
      ctx.closePath();
      fillLine(ctx, lgrad(ctx, -7, 0, 7, l, [[0, hex('#f2e6ff')], [0.5, hex('#b49ae0')], [1, hex('#5e4890')]]), INK, 2.5);
      ctx.restore();
    }
    stone(ctx, basePath, cx - 108, 4, cx + 108, 124, 11, STONE_D);
    crack(ctx, [[cx - 92, 30], [cx - 74, 34], [cx - 70, 46]]);
    crack(ctx, [[cx + 80, 26], [cx + 70, 38], [cx + 76, 50]]);
    // A bronze band round its top, riveted.
    ctx.beginPath();
    ctx.moveTo(cx - 100, 18);
    ctx.lineTo(cx + 104, 22);
    ctx.lineTo(cx + 96, 36);
    ctx.lineTo(cx - 92, 32);
    ctx.closePath();
    fillLine(ctx, metal(ctx, BRONZE, cx - 100, 18, cx - 60, 36), INK, 3);
    rivets(ctx, cx - 84, 26, cx + 88, 29, 7, 2.5, shade(BRONZE, 0.2));
    runeStroke(ctx, baseRunes, false, 4);
  });
  add('baseRunes', BASE_W, BASE_H, 0.5, 0.1, (ctx) => runeStroke(ctx, baseRunes, true, 4));

  // The chest: carved stone between iron frames, bronze collar, a socket for the star disc. Pivot: bottom middle.
  add('torso', TORSO_W, TORSO_H, 0.5, 0.95, (ctx) => {
    const cx = TORSO_W / 2;
    stone(ctx, torsoPath, cx - 104, 10, cx + 104, 160, 23);
    ctx.save();
    torsoPath(ctx);
    ctx.clip();
    // Iron side frames.
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 104, 30);
      ctx.lineTo(cx + s * 86, 26);
      ctx.lineTo(cx + s * 80, 96);
      ctx.lineTo(cx + s * 54, 146);
      ctx.lineTo(cx + s * 66, 150);
      ctx.lineTo(cx + s * 98, 92);
      ctx.closePath();
      fillLine(ctx, metal(ctx, IRON, cx + s * 104, 26, cx + s * 60, 150), INK, 3);
      rivets(ctx, cx + s * 92, 40, cx + s * 88, 88, 4, 2.5);
    }
    ctx.restore();
    // Collar.
    ctx.beginPath();
    ctx.moveTo(cx - 66, 8);
    ctx.lineTo(cx + 66, 8);
    ctx.lineTo(cx + 54, 26);
    ctx.lineTo(cx - 54, 26);
    ctx.closePath();
    fillLine(ctx, metal(ctx, BRONZE, cx - 66, 8, cx - 30, 26), INK, 3);
    rivets(ctx, cx - 48, 17, cx + 48, 17, 6, 2.5, shade(BRONZE, 0.3));
    // Belt of iron with a bronze clasp.
    ctx.beginPath();
    ctx.moveTo(cx - 62, 132);
    ctx.lineTo(cx + 62, 132);
    ctx.lineTo(cx + 46, 152);
    ctx.lineTo(cx - 46, 152);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, cx - 62, 132, cx, 152), INK, 3);
    star(ctx, cx, 142, 5, 11, 4, 0);
    fillLine(ctx, metal(ctx, BRONZE, cx - 11, 131, cx + 11, 153), INK, 2.5);
    // The disc's socket: a deep ring with eight bronze studs.
    ctx.beginPath();
    ctx.arc(cx, 80, 46, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, BRONZE, cx - 46, 34, cx + 46, 126), INK, LW);
    ctx.beginPath();
    ctx.arc(cx, 80, 38, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx, 80, 4, 40, [[0, DEEP], [1, shade(SPACE, 0.2)]]), INK, 3);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      rivet(ctx, cx + Math.cos(a) * 42, 80 + Math.sin(a) * 42, 2.8, shade(BRONZE, 0.25));
    }
    seam(ctx, cx - 70, 116, cx - 44, 116);
    seam(ctx, cx + 44, 116, cx + 70, 116);
    crack(ctx, [[cx - 40, 30], [cx - 30, 40], [cx - 34, 50]], 2);
    crack(ctx, [[cx + 56, 120], [cx + 46, 128]], 2);
    runeStroke(ctx, torsoRunes, false, 4);
  });
  add('torsoRunes', TORSO_W, TORSO_H, 0.5, 0.95, (ctx) => runeStroke(ctx, torsoRunes, true, 4));

  // The star-map disc turning in its chest: deep space, stars, constellation lines, a bronze ecliptic ring.
  add('disc', 80, 80, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, 37, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, c - 8, h / 2 - 8, 2, 40, [[0, hex('#4a3a8a')], [0.6, SPACE], [1, hex('#0a0820')]]);
    ctx.fill();
    const r = rng(5);
    for (let k = 0; k < 40; k++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 34;
      ctx.fillStyle = `rgba(255,${230 + r() * 25},${200 + r() * 55},${0.5 + r() * 0.5})`;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * d, h / 2 + Math.sin(a) * d, 0.6 + r() * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Constellations.
    ctx.strokeStyle = 'rgba(255,214,160,0.85)';
    ctx.lineWidth = 1.4;
    for (const pts of [[[-22, -14], [-10, -22], [4, -16], [10, -26]], [[8, 6], [20, 14], [16, 26], [4, 22]], [[-24, 10], [-14, 18], [-18, 28]]]) {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(c + x!, h / 2 + y!) : ctx.moveTo(c + x!, h / 2 + y!)));
      ctx.stroke();
      for (const [x, y] of pts) {
        star(ctx, c + x!, h / 2 + y!, 1.2, 3, 4, 0);
        ctx.fillStyle = '#fff4dc';
        ctx.fill();
      }
    }
    ctx.beginPath();
    ctx.ellipse(c, h / 2, 33, 12, -0.4, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(BRONZE, 0.9);
    ctx.lineWidth = 2;
    ctx.stroke();
    // Pointer arms (an astrolabe's rete).
    ctx.strokeStyle = rgba(shade(BRONZE, 0.2));
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(c - 34, h / 2);
    ctx.lineTo(c + 34, h / 2);
    ctx.moveTo(c, h / 2 - 34);
    ctx.lineTo(c, h / 2 + 34);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c, h / 2, 6, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, BRONZE, c - 6, h / 2 - 6, c + 6, h / 2 + 6), INK, 2);
    ctx.beginPath();
    ctx.arc(c, h / 2, 37, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();
  });

  // The helm: a stone cowl with iron cheek guards and a dark visor (its eyes are a glow the rig adds). Pivot: middle.
  add('head', HEAD_W * 1.18, HEAD_H * 1.18, 0.5, 0.55, (ctx) => {
    ctx.scale(1.18, 1.18);
    const cx = HEAD_W / 2;
    stone(ctx, headPath, cx - 42, 6, cx + 42, 94, 31);
    // Visor recess.
    ctx.beginPath();
    ctx.moveTo(cx - 30, 44);
    ctx.lineTo(cx + 30, 44);
    ctx.lineTo(cx + 24, 66);
    ctx.lineTo(cx, 72);
    ctx.lineTo(cx - 24, 66);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 44, 0, 72, [[0, hex('#0c0a1e')], [1, hex('#2a2048')]]), INK, 3);
    // Brow ridge in bronze, a star on the forehead.
    ctx.beginPath();
    ctx.moveTo(cx - 36, 40);
    ctx.quadraticCurveTo(cx, 28, cx + 36, 40);
    ctx.lineTo(cx + 34, 46);
    ctx.quadraticCurveTo(cx, 36, cx - 34, 46);
    ctx.closePath();
    fillLine(ctx, metal(ctx, BRONZE, cx - 36, 28, cx, 46), INK, 2.5);
    star(ctx, cx, 22, 3, 8, 4, 0);
    fillLine(ctx, radial(ctx, cx, 22, 0, 8, [[0, [255, 250, 230]], [1, MC_FIRE]]), INK, 2);
    // Iron jaw guards.
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 40, 58);
      ctx.lineTo(cx + s * 34, 86);
      ctx.lineTo(cx + s * 16, 94);
      ctx.lineTo(cx + s * 20, 76);
      ctx.closePath();
      fillLine(ctx, metal(ctx, IRON, cx + s * 40, 58, cx + s * 16, 94), INK, 2.5);
      rivet(ctx, cx + s * 30, 74, 2.5, hex('#9c98b8'));
    }
    ctx.strokeStyle = 'rgba(20,8,36,0.6)';
    ctx.lineWidth = 2;
    for (const x of [-8, 0, 8]) {
      ctx.beginPath();
      ctx.moveTo(cx + x, 78);
      ctx.lineTo(cx + x, 90);
      ctx.stroke();
    }
  });

  // The visor's eyes: two slanted slits, white (tinted by the rig).
  add('eyes', 84, 36, 0.5, 0.5, (ctx, w0, h0) => {
    ctx.scale(1.2, 1.2);
    const w = w0 / 1.2;
    const h = h0 / 1.2;
    ctx.save();
    ctx.shadowColor = 'white';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#ffffff';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + s * 6, h / 2 - 1);
      ctx.lineTo(w / 2 + s * 22, h / 2 - 5);
      ctx.lineTo(w / 2 + s * 20, h / 2 + 2);
      ctx.lineTo(w / 2 + s * 7, h / 2 + 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  });

  // The crown: a ring of standing bronze spikes with star-tipped points, behind the orb. Pivot: its base middle.
  add('crown', 150, 96, 0.5, 0.92, (ctx, w, h) => {
    const cx = w / 2;
    const base = h - 10;
    for (const [dx, l, a] of [[-56, 44, -0.7], [-34, 64, -0.36], [-12, 78, -0.1], [12, 78, 0.1], [34, 64, 0.36], [56, 44, 0.7]] as const) {
      ctx.save();
      ctx.translate(cx + dx * 0.7, base);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-2.5, -l);
      ctx.lineTo(2.5, -l);
      ctx.lineTo(6, 0);
      ctx.closePath();
      fillLine(ctx, metal(ctx, BRONZE, -6, -l, 6, 0), INK, 2.5);
      star(ctx, 0, -l - 4, 2.5, 7, 4, 0);
      fillLine(ctx, radial(ctx, 0, -l - 4, 0, 7, [[0, [255, 255, 240]], [1, MC_FIRE]]), INK, 1.8);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(cx, base, 46, 10, 0, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, BRONZE, cx - 46, base - 10, cx, base + 10), INK, 3);
    rivets(ctx, cx - 34, base, cx + 34, base, 5, 2.2, shade(BRONZE, 0.3));
  });

  // The celestial orb: a swirling galaxy in glass. Painted pale-violet so the rig can tint it burning orange.
  add('orb', 80, 80, 0.5, 0.5, (ctx, w0, h0) => {
    ctx.scale(1.25, 1.25);
    const w = w0 / 1.25;
    const h = h0 / 1.25;
    const c = w / 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, 27, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, c - 6, h / 2 - 6, 1, 30, [[0, [255, 255, 255]], [0.35, hex('#e6dcff')], [0.75, hex('#9a86d8')], [1, hex('#4a3a88')]]);
    ctx.fill();
    // Spiral arms.
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, h / 2, 26, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2.5;
    for (let arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      for (let t = 0; t < 1; t += 0.05) {
        const a = arm * ((Math.PI * 2) / 3) + t * 4.2;
        const d = 3 + t * 24;
        const x = c + Math.cos(a) * d;
        const y = h / 2 + Math.sin(a) * d * 0.8;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    const r = rng(9);
    for (let k = 0; k < 18; k++) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(c + (r() - 0.5) * 46, h / 2 + (r() - 0.5) * 46, 0.8 + r(), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(c, h / 2, 27, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ellipse(ctx, c - 10, h / 2 - 11, 6, 3.5, -0.6);
    ctx.fill();
  });

  // An armillary ring: a bronze band with tick marks (the rig squashes and turns it to fake its tilt in 3D).
  add('ring', 140, 140, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, 64, 0, Math.PI * 2);
    ctx.arc(c, h / 2, 56, 0, Math.PI * 2, true);
    fillLine(ctx, metal(ctx, BRONZE, 0, 0, w, h), INK, 3);
    ctx.strokeStyle = rgba(shade(BRONZE, -0.5));
    ctx.lineWidth = 2;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 57, h / 2 + Math.sin(a) * 57);
      ctx.lineTo(c + Math.cos(a) * (k % 3 ? 61 : 63), h / 2 + Math.sin(a) * (k % 3 ? 61 : 63));
      ctx.stroke();
    }
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * 60, h / 2 + Math.sin(a) * 60, 4.5, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, c + Math.cos(a) * 60, h / 2 + Math.sin(a) * 60, 0, 5, [[0, [255, 250, 230]], [1, MC_FIRE]]), INK, 1.5);
    }
  });

  // A pauldron: a heavy stone shoulder in an iron rim with a bronze boss. Pivot: the shoulder joint.
  add('pauldron', 96, 84, 0.5, 0.55, (ctx, w, h) => {
    const cx = w / 2;
    const p: Path = (c) => {
      c.beginPath();
      c.moveTo(8, 56);
      c.quadraticCurveTo(4, 8, cx, 8);
      c.quadraticCurveTo(w - 4, 8, w - 8, 56);
      c.lineTo(w - 20, 74);
      c.lineTo(20, 74);
      c.closePath();
    };
    stone(ctx, p, 4, 8, w - 4, 74, 41);
    ctx.beginPath();
    ctx.moveTo(10, 58);
    ctx.lineTo(w - 10, 58);
    ctx.lineTo(w - 20, 76);
    ctx.lineTo(20, 76);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, 10, 58, 40, 76), INK, 3);
    rivets(ctx, 24, 67, w - 24, 67, 5, 2.4, hex('#a6a2c4'));
    ctx.beginPath();
    ctx.arc(cx, 34, 12, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, BRONZE, cx - 12, 22, cx + 12, 46), INK, 2.5);
    runeStroke(ctx, (c) => glyph(c, cx, 34, 5, 1), false, 2);
    void h;
  });

  // The upper arm (stone, hanging down from the shoulder pivot) and the forearm (an iron bracer).
  add('upper', 46, MC_ARM.upper + 26, 0.5, 13 / (MC_ARM.upper + 26), (ctx, w) => {
    const L = MC_ARM.upper;
    const p: Path = (c) => {
      c.beginPath();
      c.moveTo(w / 2 - 18, 6);
      c.lineTo(w / 2 + 18, 6);
      c.lineTo(w / 2 + 14, L + 6);
      c.lineTo(w / 2 - 14, L + 6);
      c.closePath();
    };
    stone(ctx, p, w / 2 - 18, 6, w / 2 + 18, L + 6, 51, STONE_D, 3.5);
    ctx.beginPath();
    ctx.arc(w / 2, L + 13, 13, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, w / 2 - 4, L + 9, 0, 14, [[0, shade(BRONZE, 0.5)], [1, shade(BRONZE, -0.4)]]), INK, 3);
  });
  add('fore', 50, MC_ARM.fore + 22, 0.5, 10 / (MC_ARM.fore + 22), (ctx, w) => {
    const L = MC_ARM.fore;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 15, 4);
    ctx.lineTo(w / 2 + 15, 4);
    ctx.lineTo(w / 2 + 21, L);
    ctx.lineTo(w / 2 - 21, L);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, w / 2 - 21, 0, w / 2 + 21, L), INK, 3.5);
    for (const y of [20, 40]) seam(ctx, w / 2 - 15, y, w / 2 + 15, y);
    rr(ctx, w / 2 - 23, L - 14, 46, 14, 4);
    fillLine(ctx, metal(ctx, BRONZE, w / 2 - 23, L - 14, w / 2, L), INK, 3);
    rivets(ctx, w / 2 - 14, L - 7, w / 2 + 14, L - 7, 3, 2.2, shade(BRONZE, 0.3));
    runeStroke(ctx, (c) => {
      c.beginPath();
      c.moveTo(w / 2, 10);
      c.lineTo(w / 2, L - 20);
    }, false, 2);
  });

  // The hand: a broad stone palm, four long fingers fanned wide with bronze claw tips, a fire rune in the palm.
  // Pivot: the wrist; the fingers point down (+y) from it.
  add('hand', 96, 96, 0.5, 0.1, (ctx, w) => {
    const cx = w / 2;
    const finger = (x: number, y: number, a: number, l: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      rr(ctx, -6.5, 0, 13, l, 6.5);
      fillLine(ctx, metal(ctx, STONE, -6.5, 0, 6.5, l), INK, 3);
      ctx.fillStyle = rgba(shade(IRON, 0.15));
      ctx.fillRect(-6.5, l * 0.4, 13, 4);
      // Claw tip.
      ctx.beginPath();
      ctx.moveTo(-5, l - 4);
      ctx.lineTo(5, l - 4);
      ctx.lineTo(0, l + 9);
      ctx.closePath();
      fillLine(ctx, metal(ctx, BRONZE, -5, l - 4, 5, l + 9), INK, 2.2);
      ctx.restore();
    };
    for (const [a, l] of [[0.95, 30], [0.32, 40], [-0.32, 40], [-0.95, 30]] as const) finger(cx - Math.sin(a) * 22, 38 + Math.cos(a) * 14, a, l);
    finger(cx - 26, 20, 1.5, 24);
    const p: Path = (c) => {
      c.beginPath();
      c.moveTo(cx - 20, 6);
      c.lineTo(cx + 20, 6);
      c.lineTo(cx + 30, 34);
      c.quadraticCurveTo(cx, 62, cx - 30, 34);
      c.closePath();
    };
    stone(ctx, p, cx - 30, 6, cx + 30, 52, 61, STONE, 3.5);
    ctx.beginPath();
    ctx.arc(cx, 30, 12, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx, 30, 0, 13, [[0, [255, 252, 236]], [0.45, MC_FIRE], [1, shade(MC_FIRE, -0.55)]]), INK, 2.5);
    runeStroke(ctx, (c) => glyph(c, cx, 30, 5, 2), false, 1.5);
    // Bronze wrist cuff.
    rr(ctx, cx - 18, 2, 36, 10, 4);
    fillLine(ctx, metal(ctx, BRONZE, cx - 18, 2, cx, 12), INK, 2.5);
  });

  // The telescope on its back: a bronze tube in iron rings, a lens at the end. Points +x from its pivot.
  add('scope', 150, 44, 0.12, 0.5, (ctx, w, h) => {
    const cy = h / 2;
    rr(ctx, 6, cy - 11, 50, 22, 5);
    fillLine(ctx, metal(ctx, IRON, 0, cy - 11, 0, cy + 11), INK, 3);
    rr(ctx, 48, cy - 14, 74, 28, 6);
    fillLine(ctx, lgrad(ctx, 0, cy - 14, 0, cy + 14, [[0, shade(BRONZE, 0.5)], [0.4, BRONZE], [1, shade(BRONZE, -0.5)]]), INK, 3);
    for (const x of [62, 86, 108]) {
      rr(ctx, x - 3, cy - 16, 7, 32, 2);
      fillLine(ctx, metal(ctx, IRON, x - 3, cy - 16, x + 4, cy + 16), INK, 2);
    }
    rr(ctx, 118, cy - 19, 28, 38, 6);
    fillLine(ctx, metal(ctx, IRON, 118, cy - 19, 146, cy + 19), INK, 3);
    ellipse(ctx, 144, cy, 5, 15);
    fillLine(ctx, radial(ctx, 144, cy - 4, 0, 16, [[0, [255, 255, 255]], [0.4, hex('#b8a8ff')], [1, hex('#2a2060')]]), INK, 2);
    // Finder scope on top.
    rr(ctx, 70, cy - 24, 36, 9, 3);
    fillLine(ctx, metal(ctx, BRONZE, 70, cy - 24, 106, cy - 15), INK, 2);
  });

  // The dish: a radio dish on a yoke, a feed horn in front.
  add('dish', 86, 86, 0.5, 0.86, (ctx, w, h) => {
    const cx = w / 2;
    rr(ctx, cx - 5, h - 34, 10, 30, 3);
    fillLine(ctx, metal(ctx, IRON, cx - 5, 0, cx + 5, 0), INK, 2.5);
    ctx.beginPath();
    ctx.ellipse(cx, 36, 36, 30, 0, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 10, 26, 2, 40, [[0, hex('#e8e4f4')], [0.6, hex('#a8a2c0')], [1, hex('#5a5474')]]), INK, 3);
    ctx.strokeStyle = 'rgba(60,50,90,0.5)';
    ctx.lineWidth = 1.5;
    for (const r of [12, 22]) {
      ctx.beginPath();
      ctx.ellipse(cx, 36, r * 1.2, r, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 24, 18);
    ctx.lineTo(cx, 36);
    ctx.lineTo(cx + 24, 18);
    ctx.moveTo(cx, 60);
    ctx.lineTo(cx, 36);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, 36, 6, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx, 36, 0, 6, [[0, [255, 250, 230]], [1, MC_FIRE]]), INK, 2);
  });

  // An antenna mast: a lattice spar with three prongs and a lamp at the top. Pivot: its foot.
  add('mast', 40, 130, 0.5, 0.98, (ctx, w, h) => {
    const cx = w / 2;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx - 7, h - 2);
    ctx.lineTo(cx - 2, 20);
    ctx.moveTo(cx + 7, h - 2);
    ctx.lineTo(cx + 2, 20);
    ctx.stroke();
    ctx.strokeStyle = rgba(shade(IRON, 0.4));
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgba(shade(IRON, 0.2));
    ctx.beginPath();
    for (let y = h - 12; y > 26; y -= 14) {
      const k = (h - y) / h;
      ctx.moveTo(cx - 7 + k * 5, y);
      ctx.lineTo(cx + 7 - k * 5, y - 14);
    }
    ctx.stroke();
    for (const [y, l] of [[44, 14], [30, 10]] as const) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - l, y);
      ctx.lineTo(cx + l, y);
      ctx.stroke();
      ctx.strokeStyle = rgba(BRONZE);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, 14, 7, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 2, 12, 0, 8, [[0, [255, 255, 255]], [1, MC_FIRE]]), INK, 2.5);
  });

  // A small meteor: a pitted rock with molten cracks and a hot lit side.
  add('rock', 56, 56, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    glow(ctx, c, h / 2, 27, MC_FIRE, 0.35);
    const p: Path = (cx) => {
      cx.beginPath();
      const r = rng(77);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const d = 16 + r() * 6;
        cx.lineTo(c + Math.cos(a) * d, h / 2 + Math.sin(a) * d);
      }
      cx.closePath();
    };
    stone(ctx, p, c - 22, h / 2 - 22, c + 22, h / 2 + 22, 71, hex('#9484b4'), 3);
    ctx.save();
    p(ctx);
    ctx.clip();
    ctx.fillStyle = radial(ctx, c + 14, h / 2 + 12, 0, 22, [[0, MC_FIRE, 0.75], [1, MC_FIRE, 0]]);
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    const cracks: Path = (cx) => {
      cx.beginPath();
      cx.moveTo(c - 12, h / 2 - 6);
      cx.lineTo(c - 1, h / 2 + 2);
      cx.lineTo(c + 10, h / 2 - 5);
      cx.moveTo(c - 1, h / 2 + 2);
      cx.lineTo(c + 3, h / 2 + 14);
    };
    runeStroke(ctx, cracks, false, 2.4);
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = rgba(shade(MC_FIRE, 0.5));
    ctx.lineWidth = 1.4;
    cracks(ctx);
    ctx.stroke();
    ctx.restore();
  });
  // ---- Its back ----------------------------------------------------------------------------------------------
  // The asteroid from behind: the band's iron clasp, its own cracks, crystals and runes.
  add('baseB', BASE_W, BASE_H, 0.5, 0.1, (ctx) => asteroid(ctx, baseBackPath, 13, [-104, 22, 100, 18],
    [[40, 84, 28, 0.3], [-34, 90, 26, -0.35], [6, 104, 22, -0.05], [-64, 68, 16, -0.5]],
    [[[-80, 30], [-70, 42], [-76, 54]], [[58, 40], [72, 36], [86, 46]], [[-22, 74], [-12, 88]]], baseBackRunes, 0));
  add('baseBRunes', BASE_W, BASE_H, 0.5, 0.1, (ctx) => runeStroke(ctx, baseBackRunes, true, 4));

  // The chest from behind: carved shoulder blades, a bronze spine, the rack that holds its instruments.
  add('torsoB', TORSO_W, TORSO_H, 0.5, 0.95, (ctx) => {
    const cx = TORSO_W / 2;
    stone(ctx, torsoPath, cx - 104, 10, cx + 104, 160, 27);
    ctx.save();
    torsoPath(ctx);
    ctx.clip();
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 104, 30);
      ctx.lineTo(cx + s * 86, 26);
      ctx.lineTo(cx + s * 80, 96);
      ctx.lineTo(cx + s * 54, 146);
      ctx.lineTo(cx + s * 66, 150);
      ctx.lineTo(cx + s * 98, 92);
      ctx.closePath();
      fillLine(ctx, metal(ctx, IRON, cx + s * 104, 26, cx + s * 60, 150), INK, 3);
      rivets(ctx, cx + s * 92, 40, cx + s * 88, 88, 4, 2.5);
      // A shoulder blade and a lower back plate, carved.
      const blade: Path = (c) => {
        c.beginPath();
        c.moveTo(cx + s * 16, 40);
        c.lineTo(cx + s * 72, 40);
        c.lineTo(cx + s * 78, 74);
        c.lineTo(cx + s * 58, 98);
        c.lineTo(cx + s * 18, 92);
        c.closePath();
      };
      stone(ctx, blade, cx - 80, 40, cx + 80, 98, 34 + s, STONE, 3);
      const low: Path = (c) => {
        c.beginPath();
        c.moveTo(cx + s * 18, 102);
        c.lineTo(cx + s * 56, 104);
        c.lineTo(cx + s * 64, 126);
        c.lineTo(cx + s * 44, 146);
        c.lineTo(cx + s * 18, 146);
        c.closePath();
      };
      stone(ctx, low, cx - 66, 102, cx + 66, 146, 38 + s, STONE_D, 3);
    }
    ctx.restore();
    // The spine: bronze vertebrae down the middle.
    for (let y = 36; y < 140; y += 15) {
      rr(ctx, cx - 11, y, 22, 11, 4);
      fillLine(ctx, metal(ctx, BRONZE, cx - 11, y, cx + 11, y + 11), INK, 2.5);
      rivet(ctx, cx, y + 5.5, 2, shade(BRONZE, 0.3));
    }
    // The collar, from behind.
    ctx.beginPath();
    ctx.moveTo(cx - 66, 8);
    ctx.lineTo(cx + 66, 8);
    ctx.lineTo(cx + 54, 26);
    ctx.lineTo(cx - 54, 26);
    ctx.closePath();
    fillLine(ctx, metal(ctx, BRONZE, cx - 66, 8, cx - 30, 26), INK, 3);
    rivets(ctx, cx - 48, 17, cx + 48, 17, 6, 2.5, shade(BRONZE, 0.3));
    // The rack: a bronze bar over the shoulders, iron sockets for the dish, the mast and the telescope.
    rr(ctx, cx - 96, 24, 192, 12, 5);
    fillLine(ctx, metal(ctx, BRONZE, cx - 96, 24, cx - 40, 36), INK, 3);
    for (const x of [-72, 58, 82]) {
      rr(ctx, cx + x - 10, 12, 20, 26, 4);
      fillLine(ctx, metal(ctx, IRON, cx + x - 10, 12, cx + x + 10, 38), INK, 2.5);
      rivet(ctx, cx + x, 30, 2.4, hex('#a6a2c4'));
    }
    // Cables from the rack down its back, into the belt.
    for (const s of [-1, 1]) {
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(cx + s * 30, 36);
      ctx.bezierCurveTo(cx + s * 26, 70, cx + s * 14, 100, cx + s * 18, 134);
      ctx.stroke();
      ctx.strokeStyle = rgba(shade(IRON, 0.25));
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    // The belt and its rear plate.
    ctx.beginPath();
    ctx.moveTo(cx - 62, 132);
    ctx.lineTo(cx + 62, 132);
    ctx.lineTo(cx + 46, 152);
    ctx.lineTo(cx - 46, 152);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, cx - 62, 132, cx, 152), INK, 3);
    rr(ctx, cx - 20, 129, 40, 26, 5);
    fillLine(ctx, metal(ctx, BRONZE, cx - 20, 129, cx + 20, 155), INK, 2.5);
    rivets(ctx, cx - 12, 142, cx + 12, 142, 3, 2.4, shade(BRONZE, 0.3));
    crack(ctx, [[cx + 40, 46], [cx + 30, 56], [cx + 36, 66]], 2);
    crack(ctx, [[cx - 54, 116], [cx - 44, 124]], 2);
    runeStroke(ctx, torsoBackRunes, false, 4);
  });
  add('torsoBRunes', TORSO_W, TORSO_H, 0.5, 0.95, (ctx) => runeStroke(ctx, torsoBackRunes, true, 4));

  // The back of the helm: an iron neck guard of lames, a bronze crest, cable sockets, two glyphs.
  add('headB', HEAD_W * 1.18, HEAD_H * 1.18, 0.5, 0.55, (ctx) => {
    ctx.scale(1.18, 1.18);
    const cx = HEAD_W / 2;
    stone(ctx, headPath, cx - 42, 6, cx + 42, 94, 35);
    ctx.beginPath();
    ctx.moveTo(cx - 41, 58);
    ctx.lineTo(cx + 41, 58);
    ctx.lineTo(cx + 36, 84);
    ctx.lineTo(cx + 18, 94);
    ctx.lineTo(cx - 18, 94);
    ctx.lineTo(cx - 36, 84);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, cx - 40, 58, cx, 94), INK, 2.5);
    seam(ctx, cx - 38, 70, cx + 38, 70);
    seam(ctx, cx - 34, 81, cx + 34, 81);
    rivets(ctx, cx - 32, 64, cx + 32, 64, 5, 2.2, hex('#a6a2c4'));
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * 18, 88, 4.5, 0, Math.PI * 2);
      fillLine(ctx, rgba(DEEP), INK, 2);
    }
    ctx.beginPath();
    ctx.moveTo(cx - 5, 7);
    ctx.quadraticCurveTo(cx, 3, cx + 5, 7);
    ctx.lineTo(cx + 6, 58);
    ctx.lineTo(cx - 6, 58);
    ctx.closePath();
    fillLine(ctx, metal(ctx, BRONZE, cx - 6, 4, cx + 6, 58), INK, 2.5);
    rivets(ctx, cx, 16, cx, 50, 4, 1.8, shade(BRONZE, 0.3));
    runeStroke(ctx, headBackRunes, false, 2.5);
  });
  add('headBRunes', HEAD_W * 1.18, HEAD_H * 1.18, 0.5, 0.55, (ctx) => {
    ctx.scale(1.18, 1.18);
    runeStroke(ctx, headBackRunes, true, 2.5);
  });

  // The back of the hand: knuckle plates, a bronze star boss (no fire rune: that's in the palm).
  add('handB', 96, 96, 0.5, 0.1, (ctx, w) => {
    const cx = w / 2;
    const fan = [[0.95, 30], [0.32, 40], [-0.32, 40], [-0.95, 30]] as const;
    for (const [a, l] of fan) finger(ctx, cx - Math.sin(a) * 22, 38 + Math.cos(a) * 14, a, l);
    finger(ctx, cx + 26, 20, -1.5, 24, true);
    const p: Path = (c) => {
      c.beginPath();
      c.moveTo(cx - 20, 6);
      c.lineTo(cx + 20, 6);
      c.lineTo(cx + 30, 34);
      c.quadraticCurveTo(cx, 60, cx - 30, 34);
      c.closePath();
    };
    stone(ctx, p, cx - 30, 6, cx + 30, 52, 65, STONE_D, 3.5);
    for (const [a] of fan) {
      const x = cx - Math.sin(a) * 19;
      const y = 36 + Math.cos(a) * 9;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      rr(ctx, -7, -5, 14, 10, 3);
      fillLine(ctx, metal(ctx, IRON, -7, -5, 7, 5), INK, 2);
      ctx.restore();
    }
    star(ctx, cx, 22, 4, 9, 4, 0);
    fillLine(ctx, metal(ctx, BRONZE, cx - 9, 13, cx + 9, 31), INK, 2);
    rr(ctx, cx - 18, 2, 36, 10, 4);
    fillLine(ctx, metal(ctx, BRONZE, cx - 18, 2, cx, 12), INK, 2.5);
  });

  // The rear of the radio dish (seen from the front, behind its shoulder): a ribbed shell round an iron hub.
  add('dishR', 86, 86, 0.5, 0.86, (ctx, w, h) => {
    const cx = w / 2;
    rr(ctx, cx - 5, h - 34, 10, 30, 3);
    fillLine(ctx, metal(ctx, IRON, cx - 5, 0, cx + 5, 0), INK, 2.5);
    ctx.beginPath();
    ctx.ellipse(cx, 36, 36, 30, 0, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx - 12, 24, 2, 42, [[0, hex('#c4bed8')], [0.6, hex('#8a84a4')], [1, hex('#4a4464')]]), INK, 3);
    ctx.strokeStyle = 'rgba(30,20,60,0.55)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 9, 36 + Math.sin(a) * 8);
      ctx.lineTo(cx + Math.cos(a) * 34, 36 + Math.sin(a) * 28);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(cx, 36, 22, 18, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, 36, 9, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, IRON, cx - 9, 27, cx + 9, 45), INK, 2.5);
    rivet(ctx, cx, 36, 3, hex('#a6a2c4'));
  });

  // ---- Its profile (facing +x) ---------------------------------------------------------------------------------
  add('baseS', BASE_W, BASE_H, 0.5, 0.1, (ctx) => asteroid(ctx, baseSidePath, 17, [-94, 24, 98, 20],
    [[-34, 86, 30, -0.25], [26, 94, 26, 0.3], [56, 70, 16, 0.55], [-2, 106, 20, 0.08]],
    [[[84, 28], [74, 40], [80, 52]], [[-84, 34], [-70, 42], [-66, 54]], [[30, 76], [40, 86]]], baseSideRunes, null));
  add('baseSRunes', BASE_W, BASE_H, 0.5, 0.1, (ctx) => runeStroke(ctx, baseSideRunes, true, 4));

  // The chest side-on: the iron frame down its flank, the disc's bronze rim at the front, the rack at the back.
  add('torsoS', TORSO_W, TORSO_H, 0.5, 0.95, (ctx) => {
    const cx = TORSO_W / 2;
    const d = TORSO_S.disc;
    // The rack, behind its back: a bronze box with an iron socket, a cable looping down to the belt.
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx - 70, 60);
    ctx.bezierCurveTo(cx - 88, 92, cx - 76, 126, cx - 46, 138);
    ctx.stroke();
    ctx.strokeStyle = rgba(shade(IRON, 0.25));
    ctx.lineWidth = 4;
    ctx.stroke();
    rr(ctx, cx - 84, 12, 34, 54, 6);
    fillLine(ctx, metal(ctx, BRONZE, cx - 84, 12, cx - 50, 66), INK, 3);
    rr(ctx, cx - 80, 16, 24, 18, 4);
    fillLine(ctx, metal(ctx, IRON, cx - 80, 16, cx - 56, 34), INK, 2.5);
    rivets(ctx, cx - 76, 46, cx - 58, 46, 3, 2.2, shade(BRONZE, 0.3));
    rivets(ctx, cx - 76, 58, cx - 58, 58, 3, 2.2, shade(BRONZE, 0.3));
    stone(ctx, torsoSidePath, cx - 70, 10, cx + 82, 160, 37);
    ctx.save();
    torsoSidePath(ctx);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(cx - 20, 22);
    ctx.lineTo(cx + 14, 22);
    ctx.lineTo(cx + 20, 96);
    ctx.lineTo(cx + 6, 150);
    ctx.lineTo(cx - 26, 150);
    ctx.lineTo(cx - 24, 96);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, cx - 24, 22, cx + 20, 150), INK, 3);
    rivets(ctx, cx - 4, 40, cx - 2, 92, 4, 2.5);
    seam(ctx, cx - 22, 104, cx + 16, 104);
    // The lower back plate, carved.
    const low: Path = (c) => {
      c.beginPath();
      c.moveTo(cx - 30, 104);
      c.lineTo(cx - 60, 100);
      c.lineTo(cx - 52, 136);
      c.lineTo(cx - 30, 140);
      c.closePath();
    };
    stone(ctx, low, cx - 60, 100, cx - 30, 140, 41, STONE_D, 3);
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(cx - 48, 8);
    ctx.lineTo(cx + 32, 8);
    ctx.lineTo(cx + 26, 26);
    ctx.lineTo(cx - 42, 26);
    ctx.closePath();
    fillLine(ctx, metal(ctx, BRONZE, cx - 48, 8, cx - 10, 26), INK, 3);
    rivets(ctx, cx - 34, 17, cx + 18, 17, 4, 2.5, shade(BRONZE, 0.3));
    ctx.beginPath();
    ctx.moveTo(cx - 52, 132);
    ctx.lineTo(cx + 46, 132);
    ctx.lineTo(cx + 34, 152);
    ctx.lineTo(cx - 38, 152);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, cx - 52, 132, cx, 152), INK, 3);
    star(ctx, cx + 36, 142, 4, 9, 4, 0);
    fillLine(ctx, metal(ctx, BRONZE, cx + 27, 133, cx + 45, 151), INK, 2.2);
    // The star disc's socket, bulging from the chest: a studded bronze rim round a deep well.
    ellipse(ctx, cx + d.x, d.y, 17, 47);
    fillLine(ctx, metal(ctx, BRONZE, cx + d.x - 17, d.y - 47, cx + d.x + 17, d.y + 47), INK, LW);
    ellipse(ctx, cx + d.x + 2, d.y, 10, 39);
    fillLine(ctx, radial(ctx, cx + d.x + 2, d.y, 2, 40, [[0, DEEP], [1, shade(SPACE, 0.2)]]), INK, 3);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      if (Math.cos(a) < -0.5) continue;
      rivet(ctx, cx + d.x + Math.cos(a) * 13.5, d.y + Math.sin(a) * 43, 2.6, shade(BRONZE, 0.25));
    }
    crack(ctx, [[cx - 50, 40], [cx - 40, 48], [cx - 44, 58]], 2);
    crack(ctx, [[cx + 40, 120], [cx + 30, 128]], 2);
    runeStroke(ctx, torsoSideRunes, false, 4);
  });
  add('torsoSRunes', TORSO_W, TORSO_H, 0.5, 0.95, (ctx) => runeStroke(ctx, torsoSideRunes, true, 4));

  // The helm side-on: the bronze brow jutting over the visor, an ear boss, the jaw guard, the neck lames.
  add('headS', HEAD_W * 1.18, HEAD_H * 1.18, 0.5, 0.55, (ctx) => {
    ctx.scale(1.18, 1.18);
    const cx = HEAD_W / 2;
    stone(ctx, headSidePath, cx - 44, 4, cx + 42, 96, 39);
    ctx.beginPath();
    ctx.moveTo(cx + 14, 46);
    ctx.lineTo(cx + 42, 44);
    ctx.lineTo(cx + 40, 68);
    ctx.lineTo(cx + 20, 66);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 44, 0, 68, [[0, hex('#0c0a1e')], [1, hex('#2a2048')]]), INK, 3);
    ctx.beginPath();
    ctx.moveTo(cx + 2, 40);
    ctx.quadraticCurveTo(cx + 24, 30, cx + 48, 37);
    ctx.lineTo(cx + 47, 45);
    ctx.quadraticCurveTo(cx + 24, 40, cx + 4, 48);
    ctx.closePath();
    fillLine(ctx, metal(ctx, BRONZE, cx + 2, 30, cx + 30, 48), INK, 2.5);
    star(ctx, cx + 34, 22, 3, 8, 4, 0);
    fillLine(ctx, radial(ctx, cx + 34, 22, 0, 8, [[0, [255, 250, 230]], [1, MC_FIRE]]), INK, 2);
    // Crest along the dome.
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx - 36, 22);
    ctx.quadraticCurveTo(cx - 4, -1, cx + 26, 12);
    ctx.stroke();
    ctx.strokeStyle = rgba(BRONZE);
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 8, 66);
    ctx.lineTo(cx + 40, 70);
    ctx.lineTo(cx + 32, 88);
    ctx.lineTo(cx + 12, 94);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, cx + 8, 66, cx + 40, 94), INK, 2.5);
    rivet(ctx, cx + 24, 80, 2.5, hex('#9c98b8'));
    ctx.strokeStyle = 'rgba(20,8,36,0.6)';
    ctx.lineWidth = 2;
    for (const x of [18, 26]) {
      ctx.beginPath();
      ctx.moveTo(cx + x, 76);
      ctx.lineTo(cx + x + 2, 88);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - 44, 58);
    ctx.lineTo(cx - 20, 64);
    ctx.lineTo(cx - 20, 94);
    ctx.lineTo(cx - 40, 82);
    ctx.closePath();
    fillLine(ctx, metal(ctx, IRON, cx - 44, 58, cx - 20, 94), INK, 2.5);
    seam(ctx, cx - 41, 70, cx - 21, 74);
    seam(ctx, cx - 40, 80, cx - 21, 84);
    ctx.beginPath();
    ctx.arc(cx - 6, 56, 11, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, BRONZE, cx - 17, 45, cx + 5, 67), INK, 2.5);
    runeStroke(ctx, headSideRunes, false, 2.5);
  });
  add('headSRunes', HEAD_W * 1.18, HEAD_H * 1.18, 0.5, 0.55, (ctx) => {
    ctx.scale(1.18, 1.18);
    runeStroke(ctx, headSideRunes, true, 2.5);
  });
  // The visor's eye side-on: one slanted slit (white, tinted).
  add('eyesS', 44, 30, 0.5, 0.5, (ctx, w, h) => {
    ctx.save();
    ctx.shadowColor = 'white';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 11, h / 2 - 1);
    ctx.lineTo(w / 2 + 12, h / 2 - 6);
    ctx.lineTo(w / 2 + 11, h / 2 + 1);
    ctx.lineTo(w / 2 - 9, h / 2 + 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

  // The hand side-on, its palm (and the fire rune in it) to the front, the fingers curling forward.
  add('handS', 80, 96, 0.5, 0.1, (ctx, w) => {
    const cx = w / 2;
    finger(ctx, cx + 2, 40, -0.12, 40, true);
    finger(ctx, cx + 8, 42, -0.34, 36);
    const p: Path = (c) => {
      c.beginPath();
      c.moveTo(cx - 14, 6);
      c.lineTo(cx + 12, 6);
      c.lineTo(cx + 20, 30);
      c.quadraticCurveTo(cx + 18, 50, cx + 2, 52);
      c.lineTo(cx - 14, 46);
      c.quadraticCurveTo(cx - 20, 26, cx - 14, 6);
      c.closePath();
    };
    stone(ctx, p, cx - 20, 6, cx + 20, 52, 63, STONE, 3.5);
    rr(ctx, cx - 19, 20, 9, 24, 3);
    fillLine(ctx, metal(ctx, IRON, cx - 19, 20, cx - 10, 44), INK, 2);
    ellipse(ctx, cx + 16, 30, 4.5, 12);
    fillLine(ctx, radial(ctx, cx + 16, 30, 0, 12, [[0, [255, 252, 236]], [0.5, MC_FIRE], [1, shade(MC_FIRE, -0.55)]]), INK, 2);
    finger(ctx, cx + 8, 18, -1.0, 22);
    rr(ctx, cx - 15, 2, 30, 10, 4);
    fillLine(ctx, metal(ctx, BRONZE, cx - 15, 2, cx, 12), INK, 2.5);
  });

  // The dish side-on: the bowl seen edge-on, its face lit, the feed on its struts.
  add('dishS', 86, 86, 0.5, 0.86, (ctx, w, h) => {
    const cx = w / 2;
    rr(ctx, cx - 5, h - 42, 10, 38, 3);
    fillLine(ctx, metal(ctx, IRON, cx - 5, 0, cx + 5, 0), INK, 2.5);
    ctx.beginPath();
    ctx.moveTo(cx - 38, 30);
    ctx.quadraticCurveTo(cx, 70, cx + 38, 30);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 30, 0, 52, [[0, hex('#a8a2c0')], [1, hex('#4a4464')]]), INK, 3);
    ellipse(ctx, cx, 30, 38, 7);
    fillLine(ctx, lgrad(ctx, cx - 38, 0, cx + 38, 0, [[0, hex('#5a5474')], [0.5, hex('#e8e4f4')], [1, hex('#8a84a4')]]), INK, 2.5);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 28, 30);
    ctx.lineTo(cx, 8);
    ctx.lineTo(cx + 28, 30);
    ctx.moveTo(cx, 30);
    ctx.lineTo(cx, 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, 7, 5.5, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx, 7, 0, 6, [[0, [255, 250, 230]], [1, MC_FIRE]]), INK, 2);
  });

  add('glow', 128, 128, 0.5, 0.5, softGlow);
  // A soft vertical shaft of light (white, tinted; the rig stretches it up off the screen). Pivot: its foot.
  add('beam', 64, 128, 0.5, 1, (ctx, w, h) => {
    ctx.fillStyle = lgrad(ctx, 0, 0, w, 0, [[0, [255, 255, 255], 0], [0.3, [255, 255, 255], 0.45], [0.5, [255, 255, 255], 1], [0.7, [255, 255, 255], 0.45], [1, [255, 255, 255], 0]]);
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = lgrad(ctx, 0, 0, 0, h, [[0, [0, 0, 0], 0], [0.85, [0, 0, 0], 0], [1, [0, 0, 0], 0.7]]);
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  });
  // A rune glyph (white, tinted), for the sparks rising round it.
  add('glyph', 30, 30, 0.5, 0.5, (ctx, w, h) => {
    ctx.save();
    ctx.shadowColor = 'white';
    ctx.shadowBlur = 5;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.2;
    glyph(ctx, w / 2, h / 2, 7, 1);
    ctx.stroke();
    ctx.restore();
  });
  add('chip', 22, 18, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.moveTo(2, h - 3);
    ctx.lineTo(8, 2);
    ctx.lineTo(w - 3, 6);
    ctx.lineTo(w - 6, h - 2);
    ctx.closePath();
    fillLine(ctx, metal(ctx, STONE, 0, 0, w, h), INK, 2);
  });
  void DARK;
  void glow;
  return out;
}
