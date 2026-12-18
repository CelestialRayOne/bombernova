// A boss's death (owner, 2026-12-18: "way more spectacular. Lights, micro explosions, big explosions, lasers, chains
// etc. They need to be longer as well and only drop the scraps at the end", at least 3 s). Played over its rig's own
// collapse, timed by the boss's death clock in the core, so it ends as the scraps drop (BOSS_DEATH) and pauses with
// the game.
import Phaser from 'phaser';
import { BOSS_DEATH } from '../../core/boss';
import { half } from '../../core/bossKit';
import type { BossKind } from '../../core/types';
import type { BossState } from '../../core/world';
import { T } from '../config';

type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;

/** What the show borrows from the world view. */
export interface DeathHost {
  scene: Phaser.Scene;
  sparks: Emitter;
  embers: Emitter;
  smoke: Emitter;
  ring(x: number, y: number, color: number, size: number): void;
  shake(intensity: number, duration: number): void;
  bolt(x0: number, y0: number, x1: number, y1: number, color?: number): void;
  wx(x: number): number;
  wy(y: number): number;
}

/**
 * Its beats, in seconds from the killing blow: the throes (lights, small blasts, beams breaking out of it, arcs
 * chaining over it), three big blasts, its own collapse in the last stretch, then the final blast as the rig goes,
 * just before the scraps drop.
 */
export const DEATH_SHOW = { end: BOSS_DEATH - 0.15, big: [1.15, 2.05, 2.85], collapse: 1.15 } as const;

/** Its light: each boss dies in its own colours (its core's, then white-hot). */
const TINT: Readonly<Record<BossKind, number>> = {
  gearhead: 0xffb02e, hauler: 0xff8a2a, weaver: 0xc74bff, flicker: 0x7ff6ff, prism: 0xff4a6a, leviathan: 0x3ff0d0,
  meteor: 0xff7a2a, locomotor: 0xffd23a, sludge: 0x9cff4a, inferno: 0xff5a1a, hydra: 0xff4060, hive: 0xff5ad8,
  solar: 0xffd23a, reaper: 0xb56bff, omega: 0x7ff6ff,
};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Ray {
  a: number;
  spin: number;
  len: number;
  born: number;
}

export class BossDeath {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly halo: Phaser.GameObjects.Image;
  private readonly rays: Ray[] = [];
  private last = 0;
  private nextPop = 0.05;
  private nextArc = 0.3;
  private nextLight = 0.1;
  private readonly tint: number;
  /** Where it dies: its body (or the Hydra Array's bots), and how far its bulk reaches. */
  private readonly pts: { x: number; y: number }[];
  private readonly rx: number;
  private readonly ry: number;
  private readonly lift: number;
  done = false;

  constructor(private readonly h: DeathHost, b: BossState) {
    const s = half(b);
    this.tint = TINT[b.kind] ?? 0xffffff;
    this.pts = (b.bodies?.length ? b.bodies : [b]).map((q) => ({ x: q.x, y: q.y }));
    this.rx = T * (0.75 * s + 0.35);
    this.ry = T * (0.9 * s + 0.4);
    this.lift = T * (0.55 + 1.05 * s);
    const sc = h.scene;
    this.g = sc.add.graphics().setDepth(9340).setBlendMode(Phaser.BlendModes.ADD);
    this.glow = sc.add.image(0, 0, 'puff').setDepth(9345).setBlendMode(Phaser.BlendModes.ADD).setTint(this.tint).setAlpha(0);
    this.halo = sc.add.image(0, 0, 'puff').setDepth(9344).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffffff).setAlpha(0);
    // The killing blow: a flash and a ring.
    const c = this.core(0);
    h.ring(c.x, c.y, 0xffffff, 220 * s);
    h.ring(c.x, c.y, this.tint, 320 * s);
    this.flash(c.x, c.y, 3.5 * s, 0xffffff, 260);
    h.shake(0.012, 260);
  }

  /** The middle of the body (the first one, for the Hydra Array's bots), shaking more as it goes. */
  private core(k: number): { x: number; y: number } {
    const p = this.pts[0]!;
    const j = 4 + k * 10;
    return { x: this.h.wx(p.x) + rnd(-j, j), y: this.h.wy(p.y) + T * 0.55 - this.lift + rnd(-j, j) };
  }

  /** Somewhere on it. */
  private spot(): { x: number; y: number } {
    const p = this.pts[Math.floor(Math.random() * this.pts.length)]!;
    return { x: this.h.wx(p.x) + rnd(-this.rx, this.rx), y: this.h.wy(p.y) + T * 0.55 - this.lift + rnd(-this.ry, this.ry) };
  }

  private flash(x: number, y: number, scale: number, tint: number, ms: number): void {
    const f = this.h.scene.add.image(x, y, 'puff').setDepth(9360).setBlendMode(Phaser.BlendModes.ADD).setTint(tint).setScale(scale * 0.3);
    this.h.scene.tweens.add({ targets: f, scale, alpha: 0, duration: ms, ease: 'Cubic.easeOut', onComplete: () => f.destroy() });
  }

  /** A small blast: sparks, embers, a flash, now and then smoke. */
  private pop(x: number, y: number, k: number): void {
    const h = this.h;
    h.sparks.setParticleTint(Math.random() < 0.5 ? this.tint : 0xfff2c0);
    h.sparks.explode(8 + Math.round(k * 8), x, y);
    h.sparks.setParticleTint(0xffffff);
    h.embers.explode(4 + Math.round(k * 5), x, y);
    if (Math.random() < 0.4) h.smoke.explode(2, x, y);
    this.flash(x, y, rnd(1.2, 2.2) * (0.8 + k * 0.6), Math.random() < 0.5 ? 0xffffff : this.tint, 200);
    h.shake(0.003 + k * 0.003, 70);
  }

  /** A big blast, and a chain of blasts racing out of it. */
  private big(n: number): void {
    const h = this.h;
    const c = this.spot();
    const s = this.rx / T;
    this.flash(c.x, c.y, 5 + n * 1.5, 0xffffff, 420);
    this.flash(c.x, c.y, 7 + n * 2, this.tint, 600);
    h.ring(c.x, c.y, 0xffffff, 180 + n * 60);
    h.ring(c.x, c.y, this.tint, 300 + n * 90);
    const shock = h.scene.add.image(c.x, c.y, 'shock').setDepth(9355).setScale(0.4).setTint(this.tint);
    h.scene.tweens.add({ targets: shock, scale: 3 + n, alpha: 0, duration: 520, onComplete: () => shock.destroy() });
    h.sparks.explode(40, c.x, c.y);
    h.embers.explode(26, c.x, c.y);
    h.smoke.explode(12, c.x, c.y);
    h.shake(0.016 + n * 0.004, 380);
    for (const cam of h.scene.cameras.cameras) if (cam.visible) cam.flash(140, 255, 230, 200);
    // The chain: blast after blast running out of it, one way and the other.
    const a = Math.random() * Math.PI * 2;
    for (const side of [1, -1]) {
      for (let i = 1; i <= 5; i++) {
        h.scene.time.delayedCall(i * 75, () => {
          const d = i * T * (0.55 + s * 0.25);
          this.pop(c.x + Math.cos(a) * d * side, c.y + Math.sin(a) * d * side * 0.7, 0.8);
        });
      }
    }
  }

  /** The end: the rig goes in one blast, white light over everything. */
  private final(): void {
    const h = this.h;
    const c = this.core(1);
    const s = this.rx / T;
    for (const cam of h.scene.cameras.cameras) if (cam.visible) cam.flash(480, 255, 255, 255);
    this.flash(c.x, c.y, 10 * s, 0xffffff, 700);
    this.flash(c.x, c.y, 14 * s, this.tint, 1000);
    for (const [col, size, delay] of [[0xffffff, 380, 0], [this.tint, 620, 80], [0xffffff, 900, 180]] as const) {
      h.scene.time.delayedCall(delay, () => h.ring(c.x, c.y, col, size * Math.max(1, s)));
    }
    const shock = h.scene.add.image(c.x, c.y, 'shock').setDepth(9355).setScale(0.5);
    h.scene.tweens.add({ targets: shock, scale: 9 * Math.max(1, s), alpha: 0, duration: 800, ease: 'Cubic.easeOut', onComplete: () => shock.destroy() });
    for (let i = 0; i < 4; i++) {
      const p = this.spot();
      h.sparks.explode(30, p.x, p.y);
      h.embers.explode(20, p.x, p.y);
      h.smoke.explode(10, p.x, p.y);
    }
    h.shake(0.03, 650);
    // The light dies away.
    h.scene.tweens.add({ targets: [this.glow, this.halo, this.g], alpha: 0, duration: 700, onComplete: () => this.destroy() });
  }

  /** Each frame, by its death clock (`t` s since the killing blow). Returns true the moment the rig should go. */
  update(t: number): boolean {
    if (this.done) return false;
    const last = this.last;
    this.last = t;
    const k = Math.min(1, t / DEATH_SHOW.end);
    const c = this.core(k);
    // Its light: a glow at its heart, swelling and throbbing, a white halo flickering on.
    const throb = 0.8 + 0.2 * Math.sin(t * (14 + k * 30));
    this.glow.setPosition(c.x, c.y).setScale((2 + k * 7) * throb * (this.rx / T)).setAlpha(Math.min(0.9, 0.3 + k * 0.6));
    this.halo.setPosition(c.x, c.y).setScale((1 + k * 3.5) * (this.rx / T)).setAlpha((Math.random() < 0.15 + k * 0.4 ? 0.8 : 0.25) * k);
    // Beams of light breaking out of it, more and longer as it goes.
    const want = Math.floor(2 + k * 12);
    while (this.rays.length < want) this.rays.push({ a: Math.random() * Math.PI * 2, spin: rnd(-0.7, 0.7), len: rnd(0.6, 1.3), born: t });
    const g = this.g.clear();
    for (const r of this.rays) {
      const grow = Math.min(1, (t - r.born) / 0.25);
      const a = r.a + r.spin * t;
      const L = r.len * (T * 2.5 + k * T * 7) * grow * (0.85 + Math.random() * 0.25);
      const ex = c.x + Math.cos(a) * L;
      const ey = c.y + Math.sin(a) * L * 0.8;
      for (const [lw, col, al] of [[34 * (0.6 + k), this.tint, 0.22], [14 * (0.6 + k * 0.6), this.tint, 0.55], [5, 0xffffff, 0.95]] as const) {
        g.lineStyle(lw, col, al);
        g.lineBetween(c.x, c.y, ex, ey);
      }
    }
    // Lights strobing over the body.
    while (t >= this.nextLight) {
      this.nextLight += 0.09;
      const p = this.spot();
      this.flash(p.x, p.y, rnd(0.8, 1.6), Math.random() < 0.5 ? this.tint : 0xffffff, 160);
    }
    // Small blasts, quicker and quicker.
    while (t >= this.nextPop && t < DEATH_SHOW.end) {
      this.nextPop += 0.22 - k * 0.17;
      const p = this.spot();
      this.pop(p.x, p.y, k);
    }
    // Arcs chaining over it.
    while (t >= this.nextArc && t < DEATH_SHOW.end) {
      this.nextArc += 0.3 - k * 0.18;
      const p0 = this.spot();
      const p1 = this.spot();
      this.h.bolt(p0.x, p0.y, p1.x, p1.y, this.tint);
    }
    DEATH_SHOW.big.forEach((at, n) => {
      if (last < at && t >= at) this.big(n);
    });
    if (last < DEATH_SHOW.end && t >= DEATH_SHOW.end) {
      this.done = true;
      this.final();
      return true;
    }
    return false;
  }

  destroy(): void {
    this.g.destroy();
    this.glow.destroy();
    this.halo.destroy();
  }
}
