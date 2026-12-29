// How a brick breaks on each special level type (owner, 2026-12-29). Every type has a script of its own, sharing nothing
// with the others: not how it starts, how long it takes, how it moves or how it ends (owner: "the animation between wall
// breaks is very similar and that's not okay"). Only a picture: when the cell opens is the game's (core/bombs.ts), so what
// comes to rest lies on the floor, under cadets, bombs and power-ups. The brick must look gone at once: one that takes its
// time reads as not destroyed (owner, 2026-12-29), so apart from the ice's shards they are over within about half a second.
import Phaser from 'phaser';
import { BRICK_RISE, type SpecialType } from '../art/blocks';
import { LUMPS, ROCKS } from '../art/debris';
import { PIECES } from '../art/textures';
import { T } from '../config';

const H = T + BRICK_RISE;
type Img = Phaser.GameObjects.Image;
const ADD = Phaser.BlendModes.ADD;
const TAU = Math.PI * 2;

/** Over the walls of the rows below: for what is thrown far. */
const D_AIR = 9100;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** How far t is from a to b, 0..1. */
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const out = (t: number) => 1 - (1 - t) * (1 - t);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <X>(list: readonly X[]): X => list[Math.floor(Math.random() * list.length)]!;

/** A piece of the brick: its picture, and its middle in px from the brick's. */
interface Bit {
  img: Img;
  x: number;
  y: number;
  w: number;
  h: number;
  k: number;
}

interface Stage {
  /** The brick's middle, and the middle of the floor it stands on. */
  cx: number;
  cy: number;
  gy: number;
  /** Just over the brick; on the floor. */
  up: number;
  floor: number;
  add: (key: string, depth?: number) => Img;
  bits: () => Bit[];
}

/** A break under way: how long it takes (s), and everything in its place at a moment of it. */
interface Break {
  time: number;
  pose: (t: number) => void;
}

/** The reef's break plays this much faster than first made (owner, 2026-12-29: slightly faster). */
const WATER_PACE = 1.35;

const BREAKS: Readonly<Record<SpecialType, (s: Stage) => Break>> = {
  /**
   * Shatters like something frozen solid: the pieces drop straight down into a heap over the lower half of the cell (owner:
   * they don't bounce up), lie there a moment, then melt where they lie (owner, like Diablo 2's frozen deaths).
   */
  ice(s) {
    const mist = s.add('puff').setTint(0xe8f8ff);
    const glints = Array.from({ length: 7 }, () => ({ img: s.add('spark').setTint(0xdff6ff).setBlendMode(ADD), a: rnd(0, TAU), d: rnd(30, 62) }));
    // The lower half of the cell, from the brick's middle.
    const half = s.gy - s.cy;
    const bits = s.bits().map((p) => {
      const high = (H / 2 - p.y) / H;
      return {
        ...p, puddle: s.add('dbr_melt', s.floor).setVisible(false), tx: Math.max(-36, Math.min(36, p.x * 1.05 + rnd(-10, 10))),
        ty: Math.max(p.y, half + rnd(6, 36)), lands: 0.13 + high * 0.13 + rnd(0, 0.04), rot: rnd(-1.6, 1.6), melts: rnd(0.8, 0.96), size: rnd(0.62, 0.86),
      };
    });
    return {
      time: 1.55,
      pose: (t) => {
        for (const p of bits) {
          const f = span(t, 0.04, p.lands);
          const m = span(t, p.melts, p.melts + 0.46);
          const landed = f >= 1;
          const crack = t < 0.04 ? rnd(-2, 2) : 0;
          const size = 1 + (p.size - 1) * f;
          // Falling: faster and faster, never up.
          p.img.setPosition(s.cx + p.x + (p.tx - p.x) * f + crack, s.cy + p.y + (p.ty - p.y) * f * f + m * 4)
            .setRotation(p.rot * f).setScale(size * (1 - m * 0.45), size * (1 - m * 0.9)).setAlpha(1 - m ** 3)
            .setDepth(landed ? s.floor + 0.01 : s.up);
          p.puddle.setVisible(landed && m > 0).setPosition(s.cx + p.tx, s.cy + p.ty + p.h * 0.18)
            .setScale(p.size * (0.25 + 0.5 * out(m)) * (p.w / 34), p.size * (0.25 + 0.45 * out(m)) * (p.w / 34)).setAlpha(Math.min(1, m * 4) * (1 - span(t, p.melts + 0.3, 1.55)));
        }
        const g = span(t, 0.03, 0.36);
        for (const q of glints) q.img.setPosition(s.cx + Math.cos(q.a) * q.d * out(g), s.cy + Math.sin(q.a) * q.d * out(g) * 0.8).setScale(0.9 * (1 - g)).setRotation(g * 3);
        mist.setPosition(s.cx, s.gy).setScale(1 + g * 1.4, 0.7 + g * 0.8).setAlpha(0.5 * (1 - g));
      },
    };
  },

  /** Bursts: its planks tumble apart, nails flying, and nothing stays lying about (owner). */
  conveyor(s) {
    const planks = s.bits().map((p) => ({ ...p, a: Math.random(), b: Math.random(), c: Math.random() }));
    const nails = Array.from({ length: 5 }, () => ({ img: s.add('chip_steel'), a: rnd(0, TAU), v: rnd(0.5, 1), spin: rnd(-9, 9) }));
    const dust = Array.from({ length: 4 }, () => ({ img: s.add('puff').setTint(0xc79a6a), a: rnd(0, TAU), v: rnd(0.5, 1) }));
    const flash = s.add('puff').setTint(0xffc060).setBlendMode(ADD);
    return {
      time: 0.5,
      pose: (time) => {
        const t = time / 0.5;
        const e = out(t);
        for (const p of planks) {
          p.img.setPosition(s.cx + p.x + (p.a - 0.5) * 78 * e, s.cy + p.y + (p.k < 5 ? (p.k - 2) * 12 : 14) * e - (30 + p.b * 34) * t + 84 * t * t)
            .setRotation((p.c - 0.5) * 3.4 * t).setScale(1 - t * 0.25).setAlpha(1 - span(t, 0.6, 1));
        }
        for (const n of nails) {
          n.img.setPosition(s.cx + Math.cos(n.a) * 66 * e * n.v, s.cy + Math.sin(n.a) * 46 * e * n.v - 74 * n.v * t + 110 * t * t).setRotation(n.spin * t).setScale(0.75 - t * 0.15)
            .setAlpha(1 - span(t, 0.55, 1));
        }
        for (const q of dust) q.img.setPosition(s.cx + Math.cos(q.a) * 40 * e * q.v, s.cy + Math.sin(q.a) * 28 * e * q.v - 6 * t).setScale(0.5 + 0.7 * t).setAlpha(0.55 * (1 - span(t, 0.1, 1)));
        flash.setScale(1.7 - t * 0.6).setAlpha(0.8 * (1 - t) ** 3);
      },
    };
  },

  /** Swallowed by its own vortex: it curls round into a point and is gone with a blink (the owner likes the curl). */
  teleport(s) {
    const hole = s.add('puff').setTint(0x0b8f7a);
    const bits = s.bits();
    const swirl = s.add('swirl').setBlendMode(ADD).setTint(0x9dffd8);
    const motes = Array.from({ length: 9 }, (_, k) => ({ img: s.add('puff').setTint(k % 2 ? 0xffffff : 0x4dffc0).setBlendMode(ADD), a: rnd(0, TAU), d: rnd(48, 78) }));
    const blink = s.add('spark').setBlendMode(ADD);
    return {
      time: 0.62,
      pose: (t) => {
        const f = clamp(t / 0.5);
        const e = f * f;
        const a = e * 5.2;
        const d = 1 - e;
        for (const p of bits) {
          p.img.setPosition(s.cx + (p.x * Math.cos(a) - p.y * Math.sin(a)) * d, s.cy + (p.x * Math.sin(a) + p.y * Math.cos(a)) * d).setRotation(a).setScale(d);
        }
        for (const m of motes) m.img.setPosition(s.cx + Math.cos(m.a + e * 4) * m.d * d, s.cy + Math.sin(m.a + e * 4) * m.d * d * 0.8).setScale(0.35 * d).setAlpha(Math.min(1, f * 4));
        hole.setScale(0.7 + f * 1.1 * d).setAlpha(0.85 * d);
        swirl.setRotation(f * 12).setScale(1.5 * (1 - e * e)).setAlpha(f < 1 ? 0.95 : 0);
        const b = span(t, 0.46, 0.62);
        blink.setScale(Math.sin(b * Math.PI) * 3).setRotation(b * 0.8).setAlpha(b > 0 ? 1 : 0);
      },
    };
  },

  /** Glitches: its rows jump sideways while its voxels blink out one by one, drifting up (the owner's favourite: keep it). */
  quantum(s) {
    const bits = s.bits().map((p) => ({ ...p, gone: 0.04 + Math.random() * 0.62, b: Math.random() }));
    const motes = Array.from({ length: 9 }, (_, k) => ({ img: s.add('white').setTint([0x3ee8ff, 0xff3fa4, 0xffd23a][k % 3]!), a: rnd(0, TAU), v: rnd(0.5, 1) }));
    const heart = s.add('puff').setTint(0xff6fc0).setBlendMode(ADD).setDepth(s.up - 0.1);
    return {
      time: 0.45,
      pose: (time) => {
        const t = time / 0.45;
        const jump = Math.floor(t * 14);
        for (const p of bits) {
          const shift = t > 0.04 && t < 0.6 ? (((jump * 7 + Math.floor(p.k / 5) * 5) % 5) - 2) * 7 : 0;
          p.img.setPosition(s.cx + p.x + shift, s.cy + p.y - Math.max(0, t - p.gone + 0.2) * 90 * p.b).setScale(clamp((p.gone + 0.12 - t) / 0.12));
        }
        for (const m of motes) {
          m.img.setPosition(s.cx + Math.cos(m.a) * 52 * out(t) * m.v, s.cy + Math.sin(m.a) * 36 * out(t) * m.v - 46 * m.v * t).setScale(2.2 - 1.6 * t).setAlpha(1 - span(t, 0.55, 1));
        }
        heart.setScale(1.7 - t * 0.6).setAlpha(0.6 * (1 - t) ** 2);
      },
    };
  },

  /** The cell's glass bursts: its splinters fly straight out from its middle and are gone (owner: no going up and falling). */
  laser(s) {
    const flare = s.add('puff').setTint(0xc27bff).setBlendMode(ADD);
    const bits = s.bits().map((p) => {
      const d = Math.hypot(p.x, p.y) || 1;
      return { ...p, nx: p.x / d, ny: p.y / d, far: rnd(52, 98), spin: rnd(-4, 4) };
    });
    const ring = s.add('shock').setTint(0xd9a8ff).setBlendMode(ADD);
    return {
      time: 0.42,
      pose: (time) => {
        const t = time / 0.42;
        const e = 1 - (1 - t) ** 2.4;
        for (const p of bits) {
          p.img.setPosition(s.cx + p.x + p.nx * p.far * e, s.cy + p.y + p.ny * p.far * e).setRotation(p.spin * e).setScale(1 - t * 0.5).setAlpha(1 - span(t, 0.45, 1));
        }
        flare.setScale(2.6 - t * 1.6).setAlpha(0.9 * (1 - span(t, 0, 0.35)));
        ring.setScale(0.25 + 0.85 * e).setAlpha(0.55 * (1 - span(t, 0, 0.6)));
      },
    };
  },

  /** The reef gives way like a sand castle: it slumps into a heap the water washes off, its coral and air drifting up. */
  water(s) {
    const heap = s.add('dbr_sand', s.floor);
    const bits = s.bits().map((p) => ({ ...p, ph: rnd(0, TAU) }));
    const coral = [-1, 1].map((k) => ({ k, img: s.add('dbr_coral').setScale(k < 0 ? 0.95 : 0.65), ph: rnd(0, TAU) }));
    const air = Array.from({ length: 16 }, () => ({ img: s.add('bubble', D_AIR), x: rnd(-38, 38), from: rnd(0, 0.35), rise: rnd(70, 165), size: rnd(0.35, 1.15), ph: rnd(0, TAU) }));
    const foot = H / 2 - 8;
    return {
      time: 1.15 / WATER_PACE,
      pose: (now) => {
        const t = now * WATER_PACE;
        const c = span(t, 0.02, 0.42) ** 1.6;
        for (const p of bits) {
          const high = (foot - p.y) / H;
          p.img.setPosition(s.cx + Math.sin(t * 26 + p.ph) * 3.2 * c * (1 - c) * 4, s.cy + foot - (foot - p.y) * (1 - c * 0.88))
            .setScale(1 + c * (0.32 - high * 0.55), 1 - c * 0.72).setAlpha(1 - span(t, 0.28, 0.46)).setDepth(s.up - p.k * 0.01);
        }
        const wash = span(t, 0.55, 1.15);
        heap.setPosition(s.cx + Math.sin(wash * 5) * 9, s.gy + 14).setScale(0.45 + 0.55 * out(c) + wash * 0.4, 0.3 + 0.75 * out(c) - wash * 0.3).setAlpha(Math.min(1, c * 2) * (1 - wash));
        for (const q of coral) {
          q.img.setPosition(s.cx + q.k * (12 + 22 * t) + Math.sin(t * 6 + q.ph) * 6, s.cy - 14 + 6 * c - 52 * out(clamp(t / 1.1)) * (q.k < 0 ? 1 : 0.6))
            .setRotation(q.k * 0.3 + Math.sin(t * 5 + q.ph) * 0.45).setAlpha(Math.min(1, t * 12) * (1 - span(t, 0.7, 1.05)));
        }
        for (const b of air) {
          const u = span(t, b.from, b.from + 0.75);
          b.img.setPosition(s.cx + b.x + Math.sin(u * 9 + b.ph) * 7, s.gy + 10 - b.rise * u).setScale(b.size * (0.5 + 0.5 * u)).setAlpha(u > 0 ? 1 - span(u, 0.85, 1) : 0);
        }
      },
    };
  },

  /** Blown apart: rocks hurled one to two cells out in every direction, bursting into dust where they hit (owner). */
  asteroid(s) {
    const shock = s.add('shock', D_AIR - 1).setTint(0xffd2b0);
    const core = s.add('puff').setTint(0xffc890).setBlendMode(ADD);
    const chunks = s.bits().map((p) => ({ img: p.img.setDepth(D_AIR), x: p.x, y: p.y, size: rnd(0.8, 1) }));
    for (let k = 0; k < 9; k++) chunks.push({ img: s.add(`dbr_rock_${k % ROCKS}`, D_AIR), x: 0, y: 0, size: rnd(0.55, 1) });
    const turn = rnd(0, TAU);
    const rocks = chunks.map((p, k) => {
      const a = turn + ((k * 7) % chunks.length + rnd(-0.35, 0.35)) * (TAU / chunks.length);
      const d = T * rnd(1, 2);
      return {
        ...p, a, tx: Math.cos(a) * d, ty: s.gy - s.cy + Math.sin(a) * d, hits: rnd(0.24, 0.4), spin: rnd(9, 20) * (Math.random() < 0.5 ? -1 : 1), lift: rnd(6, 30),
        trail: s.add('puff', D_AIR - 0.5).setTint(0xcdb8c4), dust: s.add('puff', s.floor + 0.02).setTint(0xb7a6b6),
      };
    });
    return {
      time: 0.68,
      pose: (t) => {
        for (const p of rocks) {
          const f = clamp(t / p.hits);
          const e = 1 - (1 - f) ** 1.7;
          const x = p.x + (p.tx - p.x) * e;
          const y = p.y + (p.ty - p.y) * e - p.lift * 4 * f * (1 - f);
          p.img.setPosition(s.cx + x, s.cy + y).setRotation(p.spin * t).setScale(p.size * (1 - f * 0.25)).setVisible(f < 1);
          p.trail.setPosition(s.cx + x - Math.cos(p.a) * 26, s.cy + y - Math.sin(p.a) * 26).setRotation(p.a).setScale(1.15 * (1 - f * 0.5), 0.3).setAlpha(f < 1 ? 0.6 * (1 - f) : 0);
          const d = span(t, p.hits, p.hits + 0.26);
          p.dust.setPosition(s.cx + p.tx, s.cy + p.ty - d * 8).setScale(0.3 + d * 0.75).setAlpha(d > 0 ? 0.7 * (1 - d) : 0);
        }
        const b = clamp(t / 0.22);
        shock.setScale(0.3 + 1.9 * out(b)).setAlpha(0.8 * (1 - b));
        core.setScale(2.4 - b).setAlpha(1 - b);
      },
    };
  },

  /** The coal wagon bursts: its rim flies up, its side splits in two, the heap of coal spills, its wheels roll off in steam. */
  train(s) {
    const walls = s.bits().map((p) => ({ ...p, vx: [0.12, -1, 1][p.k]!, vy: [-1.1, 0.3, 0.3][p.k]!, spin: [0.45, -0.9, 0.9][p.k]! }));
    // The heap as it lay on the wagon (three rows of it), thrown outwards and down to the floor around the cell.
    const coal = Array.from({ length: 18 }, (_, k) => {
      const row = k % 3;
      const side = (Math.floor(k / 3) / 5) * 2 - 1;
      return { img: s.add(`dbr_coal_${k % LUMPS}`, s.up + 0.05 + row * 0.01), x: side * (15 + row * 9), y: 15 + row * 10 - H / 2, dx: side * rnd(26, 52) + rnd(-10, 10), land: s.gy - s.cy + rnd(-22, 30), hop: rnd(14, 34), rot: rnd(-3, 3), size: rnd(0.8, 1.15) };
    });
    const wheels = [-1, 1].flatMap((side) => [0, 1].map((n) => ({ img: s.add('dbr_wheel', s.up + 0.1 + n * 0.01), side, y: n * 16, v: n ? 92 : 62 })));
    const steam = Array.from({ length: 8 }, (_, k) => ({ img: s.add('puff', s.up + 0.2), side: k % 2 ? 1 : -1, at: k * 0.012, far: rnd(26, 74), up: rnd(4, 40), size: rnd(0.7, 1.2) }));
    return {
      time: 0.56,
      pose: (now) => {
        const t = now / 0.56;
        const e = out(t);
        for (const p of walls) p.img.setPosition(s.cx + p.x + p.vx * 44 * e, s.cy + p.y + p.vy * 44 * e).setRotation(p.spin * e).setScale(1 - t * 0.2).setAlpha(1 - span(t, 0.35, 0.75));
        for (const c of coal) {
          const f = clamp(t / 0.65);
          c.img.setPosition(s.cx + c.x + c.dx * out(f), s.cy + c.y + (c.land - c.y) * f * f - c.hop * 4 * f * (1 - f)).setRotation(c.rot * f).setScale(c.size * (1 - 0.25 * t)).setAlpha(1 - span(t, 0.65, 1));
        }
        for (const w of wheels) w.img.setPosition(s.cx + w.side * (23 + w.v * e), s.cy - H / 2 + 86 + w.y * e).setRotation((w.side * w.v * e) / 14).setScale(0.82).setAlpha(1 - span(t, 0.65, 1));
        for (const q of steam) {
          const f = clamp((now - q.at) / 0.44);
          q.img.setPosition(s.cx + q.side * q.far * out(f), s.gy - q.up * f).setScale(q.size * (0.4 + f)).setAlpha(f > 0 ? 0.75 * (1 - f) : 0);
        }
      },
    };
  },

  /** The drum blows: torn apart in every direction, and a burst of toxic gas (a picture only: it hurts nobody). */
  toxic(s) {
    const [drum] = s.bits();
    const turn = rnd(0, TAU);
    const staves = Array.from({ length: 8 }, (_, k) => ({ img: s.add('dbr_stave', D_AIR).setVisible(false), a: turn + (k / 8) * TAU + rnd(-0.25, 0.25), far: rnd(84, 140), r: rnd(6, 13) * (k % 2 ? 1 : -1), size: rnd(0.65, 1) }));
    const drops = Array.from({ length: 12 }, () => ({ img: s.add('dot_lime', D_AIR), a: rnd(0, TAU), far: rnd(60, 135), size: rnd(0.8, 1.5) }));
    const flare = s.add('puff', s.up + 0.4).setTint(0xe4ff6a).setBlendMode(ADD);
    const shock = s.add('shock', s.up + 0.3).setTint(0xc8ff5a);
    const gas = Array.from({ length: 12 }, (_, k) => ({
      img: s.add('dbr_gas', s.up + 0.2 + k * 0.001).setTint(pick([0xffffff, 0xe4ffb0, 0xa8d890])), a: (k * TAU) / 6 + rnd(-0.4, 0.4), d: k < 6 ? rnd(62, 88) : rnd(8, 38),
      size: rnd(0.6, 1), roll: rnd(-1.6, 1.6),
    }));
    const BANG = 0.05;
    return {
      time: 0.72,
      pose: (t) => {
        const swell = span(t, 0, BANG);
        const gone = t >= BANG;
        drum?.img.setVisible(!gone).setScale(1 + swell * 0.2, 1 + swell * 0.1).setTint(0xe6ff9a);
        const f = span(t, BANG, 0.4);
        const e = 1 - (1 - f) ** 2.2;
        for (const p of staves) p.img.setVisible(gone).setPosition(s.cx + Math.cos(p.a) * p.far * e, s.cy + 6 + Math.sin(p.a) * p.far * 0.85 * e).setRotation(p.r * e).setScale(p.size * (1 - f * 0.35)).setAlpha(1 - span(f, 0.6, 1));
        for (const q of drops) q.img.setPosition(s.cx + Math.cos(q.a) * q.far * e, s.cy + 6 + Math.sin(q.a) * q.far * 0.85 * e).setScale(q.size * (1 - f)).setAlpha(gone ? 1 : 0);
        flare.setScale(1.5 + f * 2.4).setAlpha(gone ? 1 - span(t, BANG, 0.2) : 0);
        const b = span(t, BANG, 0.26);
        shock.setPosition(s.cx, s.gy - 6).setScale(0.25 + 1.25 * out(b)).setAlpha(gone ? 0.8 * (1 - b) : 0);
        const g = span(t, BANG, 0.72);
        const grow = 1 - (1 - g) ** 3;
        for (const q of gas) {
          q.img.setPosition(s.cx + Math.cos(q.a + g * 0.5) * q.d * grow, s.gy - 10 + Math.sin(q.a + g * 0.5) * q.d * 0.7 * grow - 16 * g).setScale(q.size * (0.35 + 0.95 * grow)).setRotation(q.a + q.roll * g)
            .setAlpha(gone ? 0.55 * (1 - span(g, 0.2, 1)) : 0);
        }
      },
    };
  },
};

/** Breaks the brick drawn by `brick` (its picture is destroyed). `floor`: the depth of what lies on the floor. */
export function breakBrickView(scene: Phaser.Scene, type: SpecialType, brick: Img, floor: number): void {
  const cx = brick.x;
  const cy = brick.y - H / 2;
  const up = brick.depth + 2;
  brick.destroy();
  const all: Img[] = [];
  const put = (key: string, frame: string | undefined, depth: number) => {
    const img = scene.add.image(cx, cy, key, frame).setDepth(depth);
    all.push(img);
    return img;
  };
  const sheet = `pieces_${type}`;
  const { time, pose } = BREAKS[type]({
    cx, cy, gy: brick.y - T / 2, up, floor,
    add: (key, depth = up) => put(key, undefined, depth),
    bits: () => (PIECES.get(sheet) ?? []).map((p, k) => ({ img: put(sheet, String(k), up), x: p.cx - T / 2, y: p.cy - H / 2, w: p.w, h: p.h, k })),
  });
  pose(0);
  scene.tweens.addCounter({
    from: 0, to: time, duration: time * 1000,
    onUpdate: (tw) => pose(tw.getValue() ?? 0),
    onComplete: () => {
      for (const i of all) i.destroy();
    },
  });
}
