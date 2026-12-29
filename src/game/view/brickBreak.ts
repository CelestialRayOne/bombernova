// How a brick breaks on each special level type (owner, 2026-12-29). Every type has a script of its own, sharing nothing
// with the others: not how it starts, how long it takes, how it moves or how it ends (owner: "the animation between wall
// breaks is very similar and that's not okay"). Only a picture: when the cell opens is the game's (core/bombs.ts), so what
// comes to rest lies on the floor, under cadets, bombs and power-ups.
import Phaser from 'phaser';
import { BRICK_RISE, GLYPH_COUNT, type SpecialType } from '../art/blocks';
import { ROCKS } from '../art/debris';
import { PIXELS } from '../art/pieces';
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

const BREAKS: Readonly<Record<SpecialType, (s: Stage) => Break>> = {
  /**
   * Shatters like something frozen solid: the pieces fall, bounce once, lie there, then melt where they lie (owner: "lay
   * on the ground for ~0.5-1 seconds before MELTING").
   */
  ice(s) {
    const mist = s.add('puff').setTint(0xe8f8ff);
    const glints = Array.from({ length: 7 }, () => ({ img: s.add('spark').setTint(0xdff6ff).setBlendMode(ADD), a: rnd(0, TAU), d: rnd(30, 62) }));
    const bits = s.bits().map((p) => {
      const a = Math.atan2(p.y, p.x) + rnd(-0.5, 0.5);
      const d = 66 * Math.sqrt(rnd(0.06, 1));
      return {
        ...p, puddle: s.add('dbr_melt', s.floor).setVisible(false), tx: Math.cos(a) * d, ty: s.gy - s.cy + Math.sin(a) * d * 0.66, lift: rnd(18, 52),
        lands: rnd(0.26, 0.36), rot: rnd(-2.6, 2.6), melts: rnd(1.02, 1.2), size: rnd(0.62, 0.86),
      };
    });
    return {
      time: 1.85,
      pose: (t) => {
        for (const p of bits) {
          const f = span(t, 0.05, p.lands);
          const hop = span(t, p.lands, p.lands + 0.12);
          const m = span(t, p.melts, p.melts + 0.5);
          const landed = f >= 1;
          const crack = t < 0.05 ? rnd(-2, 2) : 0;
          const size = 1 + (p.size - 1) * f;
          p.img.setPosition(s.cx + p.x + (p.tx - p.x) * f + crack, s.cy + p.y + (p.ty - p.y) * f - p.lift * 4 * f * (1 - f) - 7 * 4 * hop * (1 - hop) + m * 4)
            .setRotation(p.rot * f + 0.12 * hop).setScale(size * (1 - m * 0.45), size * (1 - m * 0.9)).setAlpha(1 - m ** 3)
            .setDepth(landed ? s.floor + 0.01 : s.up);
          p.puddle.setVisible(landed && m > 0).setPosition(s.cx + p.tx, s.cy + p.ty + p.h * 0.18)
            .setScale(p.size * (0.25 + 0.5 * out(m)) * (p.w / 34), p.size * (0.25 + 0.45 * out(m)) * (p.w / 34)).setAlpha(Math.min(1, m * 4) * (1 - span(t, p.melts + 0.32, 1.85)));
        }
        const g = span(t, 0.04, 0.4);
        for (const q of glints) q.img.setPosition(s.cx + Math.cos(q.a) * q.d * out(g), s.cy + Math.sin(q.a) * q.d * out(g) * 0.8).setScale(0.9 * (1 - g)).setRotation(g * 3);
        mist.setPosition(s.cx, s.gy).setScale(1 + g * 1.4, 0.7 + g * 0.8).setAlpha(0.5 * (1 - g));
      },
    };
  },

  /** The lid's planks fly up, and the four sides fall open outwards, flat on the floor. */
  conveyor(s) {
    const sides = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((a) => ({ img: s.add('dbr_side', s.floor).setOrigin(0.5, 0).setRotation(a), a, from: rnd(0, 0.05) }));
    const planks = s.bits().map((p) => ({ ...p, vx: (p.k % 2 ? 1 : -1) * rnd(40, 150), vy: -rnd(300, 470), spin: rnd(3, 8) * (p.k % 2 ? 1 : -1) }));
    const nails = Array.from({ length: 6 }, () => ({ img: s.add('chip_steel').setScale(0.55), vx: rnd(-190, 190), vy: -rnd(180, 380), spin: rnd(-14, 14) }));
    const dust = [-1, 0, 1].map((k) => ({ k, img: s.add('puff', s.floor + 0.02).setTint(0xd9b184) }));
    return {
      time: 0.95,
      pose: (t) => {
        const end = 1 - span(t, 0.68, 0.95);
        for (const q of sides) {
          // Falling faster and faster, a small knock back as it hits the floor.
          const f = span(t, q.from, q.from + 0.24) ** 2;
          const knock = Math.sin(span(t, q.from + 0.24, q.from + 0.36) * Math.PI) * 0.12;
          const r = 31;
          q.img.setPosition(s.cx - Math.sin(q.a) * r, s.gy + Math.cos(q.a) * r).setScale(0.92, Math.max(0.04, f - knock)).setAlpha(end).setTint(f < 1 ? 0xffffff : 0xe6d8c8);
        }
        for (const p of planks) p.img.setPosition(s.cx + p.x + p.vx * t, s.cy + p.y + p.vy * t + 950 * t * t).setRotation(p.spin * t)
          .setScale(0.9 - t * 0.3).setAlpha(1 - span(t, 0.42, 0.62));
        for (const n of nails) n.img.setPosition(s.cx + n.vx * t, s.cy + n.vy * t + 900 * t * t).setRotation(n.spin * t).setAlpha(1 - span(t, 0.4, 0.55));
        const d = span(t, 0.2, 0.62);
        for (const q of dust) q.img.setPosition(s.cx + q.k * 40 * (0.6 + d), s.gy + 12 - d * 8).setScale(0.6 + d).setAlpha(d > 0 ? 0.5 * (1 - d) : 0);
      },
    };
  },

  /** Swallowed by its own vortex: it curls round into a point and is gone with a blink (the owner likes the curl). */
  teleport(s) {
    const hole = s.add('puff').setTint(0x7a3cff);
    const bits = s.bits();
    const swirl = s.add('swirl').setBlendMode(ADD).setTint(0xd9a0ff);
    const motes = Array.from({ length: 9 }, (_, k) => ({ img: s.add('puff').setTint(k % 2 ? 0xffc65a : 0xc48aff).setBlendMode(ADD), a: rnd(0, TAU), d: rnd(48, 78) }));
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

  /** Read out and wiped: down every column its pixels turn into code that runs on down the screen and goes dark. */
  quantum(s) {
    const [nx] = PIXELS;
    const from = Array.from({ length: nx }, () => rnd(0, 0.2));
    const bits = s.bits().map((p) => {
      const col = p.k % nx;
      return { ...p, on: 0.04 + from[col]! + Math.floor(p.k / nx) * 0.05, code: false, falls: rnd(70, 120), sign: Math.floor(Math.random() * GLYPH_COUNT) };
    });
    return {
      time: 0.98,
      pose: (t) => {
        for (const p of bits) {
          const u = t - p.on;
          if (u < 0) {
            // The row about to go lights up.
            p.img.setPosition(s.cx + p.x, s.cy + p.y).setTint(u > -0.05 ? 0x9dffc8 : 0xffffff);
            continue;
          }
          if (!p.code) {
            p.code = true;
            p.img.setTexture(`dbr_glyph_${p.sign}`).setDepth(D_AIR);
          } else if (Math.random() < 0.12) p.img.setTexture(`dbr_glyph_${Math.floor(Math.random() * GLYPH_COUNT)}`);
          const g = clamp(u / 0.46);
          // In steps, as on an old screen.
          p.img.setPosition(s.cx + p.x, s.cy + p.y + Math.floor((p.falls * g) / 9) * 9).setTint(g < 0.14 ? 0xe6ffee : g < 0.6 ? 0x2dff7c : 0x17a84c).setAlpha(1 - g * g);
        }
      },
    };
  },

  /** The cell's glass bursts: dozens of splinters spraying up, glinting as they spin, falling away. */
  laser(s) {
    const flare = s.add('puff').setTint(0xc27bff).setBlendMode(ADD);
    const arcs = [0, 1, 2].map((k) => ({ img: s.add('white').setBlendMode(ADD).setTint(0xf0dcff), a: rnd(0, Math.PI) + k }));
    const bits = s.bits().map((p) => {
      const a = Math.atan2(p.y, p.x) + rnd(-0.6, 0.6);
      const v = rnd(110, 400);
      return { ...p, size: rnd(0.95, 1.3), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8 - rnd(90, 260), spin: rnd(-9, 9), turn: rnd(14, 26), at: rnd(0, TAU) };
    });
    const sparks = Array.from({ length: 14 }, () => ({ img: s.add('puff').setTint(pick([0xffffff, 0xd9a8ff, 0xff9ae6])).setBlendMode(ADD), a: rnd(0, TAU), v: rnd(120, 330) }));
    return {
      time: 0.7,
      pose: (t) => {
        for (const p of bits) {
          const f = span(t, 0.03, 0.7);
          const u = f * 0.67;
          p.img.setPosition(s.cx + p.x + p.vx * u, s.cy + p.y + p.vy * u + 620 * u * u).setRotation(p.spin * u)
            .setScale(p.size * Math.cos(u * p.turn + p.at * f) * (1 - f * 0.3), p.size * (1 - f * 0.3)).setAlpha(1 - span(t, 0.45, 0.7));
        }
        for (const q of sparks) q.img.setPosition(s.cx + Math.cos(q.a) * q.v * out(t), s.cy + Math.sin(q.a) * q.v * out(t) * 0.8).setScale(0.28 * (1 - t / 0.7));
        flare.setScale(2.6 - t * 2).setAlpha(0.9 * (1 - span(t, 0, 0.2)));
        for (const a of arcs) a.img.setRotation(a.a).setScale(30 * (0.6 + 0.4 * Math.random()), 0.8).setAlpha(t < 0.11 && Math.random() < 0.75 ? 1 : 0);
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
      time: 1.15,
      pose: (t) => {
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

  /** Crushed: three blows squash the container flat, sparks at each; the scrap lies a moment and is gone. */
  train(s) {
    const blows = [0.02, 0.17, 0.32];
    const heights = [1, 0.68, 0.38, 0.13];
    const bits = s.bits().map((p) => ({ ...p, lean: rnd(0.5, 1) * (p.k % 2 ? 1 : -1) }));
    const sparks = blows.flatMap((at) => Array.from({ length: 7 }, () => ({
      img: s.add('dot').setTint(pick([0xffffff, 0xffd86a, 0xff9a3a])).setBlendMode(ADD), at, side: Math.random() < 0.5 ? -1 : 1, vx: rnd(60, 260), vy: -rnd(40, 240), y: rnd(-10, 20),
    })));
    const bolts = Array.from({ length: 5 }, () => ({ img: s.add('chip_steel').setTint(0x86ecf5), vx: rnd(-170, 170), vy: -rnd(160, 300), spin: rnd(-12, 12) }));
    const foot = H / 2 - 6;
    return {
      time: 0.92,
      pose: (t) => {
        let h = 1;
        blows.forEach((at, k) => {
          const f = span(t, at, at + 0.05);
          h += (heights[k + 1]! - heights[k]!) * f;
        });
        const crushed = 1 - h;
        // It jolts with each blow, and creaks between them.
        const jolt = blows.some((at) => t > at && t < at + 0.07) ? rnd(-4, 4) : 0;
        const end = 1 - span(t, 0.66, 0.92);
        for (const p of bits) {
          p.img.setPosition(s.cx + p.x * (1 + crushed * 0.2) + jolt, s.cy + foot - (foot - p.y) * h + p.lean * crushed * 5)
            .setScale(1 + crushed * 0.5, h).setRotation(p.lean * 0.3 * crushed).setAlpha(end).setDepth(h < 0.2 ? s.floor : s.up)
            .setTint(crushed > 0.8 ? 0xa9b8ae : 0xffffff);
        }
        for (const q of sparks) {
          const u = t - q.at;
          q.img.setPosition(s.cx + q.side * (34 + q.vx * u), s.gy + q.y + q.vy * u + 700 * u * u).setScale(0.6 * (1 - clamp(u / 0.34))).setAlpha(u > 0 && u < 0.34 ? 1 : 0);
        }
        for (const b of bolts) {
          const u = Math.max(0, t - blows[0]!);
          b.img.setPosition(s.cx + b.vx * u, s.gy - 20 + b.vy * u + 760 * u * u).setRotation(b.spin * u).setScale(0.8).setAlpha(1 - span(t, 0.38, 0.55));
        }
      },
    };
  },

  /** The drum swells and blows: its lid spins off upwards and toxic gas rolls out (a picture only: it hurts nobody). */
  toxic(s) {
    const [drum] = s.bits();
    const lid = s.add('dbr_lid', D_AIR).setVisible(false);
    const spin = rnd(-1, 1) < 0 ? -1 : 1;
    const staves = [-1, 0, 1].map((k) => ({ img: s.add('dbr_stave').setVisible(false), vx: k * rnd(150, 210) + rnd(-30, 30), vy: -rnd(120, 230), r: rnd(5, 9) * (k || 1) }));
    const flare = s.add('puff').setTint(0xd8ff5a).setBlendMode(ADD);
    const gas = Array.from({ length: 12 }, (_, k) => ({
      img: s.add('dbr_gas', s.up + 0.2 + k * 0.001).setTint(pick([0xffffff, 0xe4ffb0, 0xa8d890])), a: (k * TAU) / 6 + rnd(-0.4, 0.4), d: k < 6 ? rnd(52, 78) : rnd(8, 34),
      from: 0.12 + k * 0.01, size: rnd(0.55, 0.95), turn: rnd(0.4, 1), roll: rnd(-1.4, 1.4),
    }));
    const BANG = 0.13;
    return {
      time: 1.3,
      pose: (t) => {
        const swell = span(t, 0, BANG);
        const gone = t >= BANG;
        drum?.img.setVisible(!gone).setScale(1 + swell * 0.16 + Math.sin(t * 110) * 0.025, 1 + swell * 0.07).setTint(swell > 0.5 ? 0xe6ff9a : 0xffffff);
        const u = Math.max(0, t - BANG);
        lid.setVisible(gone).setPosition(s.cx + spin * 58 * u, s.cy - 24 - 520 * u + 760 * u * u).setRotation(spin * 5 * u).setScale(0.95, 0.95 * Math.cos(u * 13)).setAlpha(1 - span(t, 0.62, 0.82));
        for (const p of staves) p.img.setVisible(gone).setPosition(s.cx + p.vx * u, s.cy + 4 + p.vy * u + 640 * u * u).setRotation(p.r * u).setAlpha(1 - span(t, 0.42, 0.62));
        flare.setScale(1.4 + u * 7).setAlpha(gone ? 0.9 * (1 - clamp(u / 0.16)) : 0);
        for (const g of gas) {
          const f = span(t, g.from, 1.3);
          const a = g.a + g.turn * f;
          const d = g.d * out(clamp(f * 1.6));
          g.img.setPosition(s.cx + Math.cos(a) * d, s.gy - 10 + Math.sin(a) * d * 0.7 - 30 * f).setScale(g.size * (0.35 + 0.9 * out(clamp(f * 1.5)))).setRotation(g.a + g.roll * f)
            .setAlpha(f > 0 ? 0.5 * Math.min(1, f * 8) * (1 - span(f, 0.3, 1)) : 0);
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
