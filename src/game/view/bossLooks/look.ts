// The redesigned bosses' rigs (owner, 2026-12-18: "bosses are the pinnacle of this game, they need to LOOK GOOD"):
// each boss is many painted parts posed in code every frame from its state in the world (what it is doing, how far
// along, its claw, its bolts), with its own particles. One subclass per boss (this folder); this is their shared kit.
import Phaser from 'phaser';
import type { Dir } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { T } from '../../config';
import { ORIGINS } from '../../art/textures';

export type Img = Phaser.GameObjects.Image;
/** The three drawn views; facing left is the side view mirrored (as the cadets and robots do). */
export type View = 'front' | 'back' | 'side';
export type Box = Phaser.GameObjects.Container;

/** Where the boss's 2x2 footprint is, from the rig's root (the root sits a little under the footprint's middle). */
export const FOOT_Y = -T * 0.55;
export { T };

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** Smooth 0..1 (ease in and out). */
export const smooth = (k: number): number => {
  const c = clamp01(k);
  return c * c * (3 - 2 * c);
};
/** Fast out, settling (an overshooting spring). */
export const backOut = (k: number): number => {
  const c = clamp01(k) - 1;
  return 1 + 2.70158 * c * c * c + 1.70158 * c * c;
};
/** A 0..1..0 hump over k in 0..1. */
export const hump = (k: number): number => Math.sin(clamp01(k) * Math.PI);

interface Particle {
  img: Img;
  vx: number;
  vy: number;
  /** Gravity (px/s²) and drag (per second, 0 none). */
  g: number;
  drag: number;
  life: number;
  age: number;
  s0: number;
  s1: number;
  a0: number;
  spin: number;
  /** In the world (left behind when the boss moves) or riding along with the rig. */
  world: boolean;
}

export interface PuffOpts {
  vx?: number;
  vy?: number;
  g?: number;
  drag?: number;
  life?: number;
  s0?: number;
  s1?: number;
  alpha?: number;
  tint?: number;
  add?: boolean;
  spin?: number;
  /** Behind the boss rather than in front. */
  back?: boolean;
  /** Stays where it was made in the world (dust, smoke) instead of moving with the boss. */
  world?: boolean;
  rot?: number;
}

export abstract class BossLook {
  readonly root: Box;
  protected readonly scene: Phaser.Scene;
  protected readonly shadow: Img;
  /** Parts that flash white when hit and blush when enraged. */
  protected readonly tinted: Img[] = [];
  /** Particles behind and in front of the body. */
  protected readonly backFx: Box;
  protected readonly frontFx: Box;
  /** Free drawing over the body (chains, arcs, beams). */
  protected readonly gfx: Phaser.GameObjects.Graphics;
  protected readonly under: Phaser.GameObjects.Graphics;
  private readonly parts: Particle[] = [];
  private readonly worldParts: Particle[] = [];
  private readonly worldFx: Box;
  private lastTime = -1;
  /** The rig's alpha this frame (a subclass may fade it: teleports, flickering out). */
  protected fade = 1;
  /** Seconds since the last frame (capped). */
  protected dt = 0;
  /** Whether the enraged blush is shown (a subclass with its own rage look may turn it off). */
  protected blush = true;
  private prevAction = '';
  /** World time the current action started (by the rig's clock). */
  protected actionAt = 0;
  /**
   * Which way it faces (owner, 2026-12-18: four sides, turning the way a cadet or a robot does): 0 up (its back to
   * us), 1 right, 2 down (facing us), 3 left. It switches at once, never through a squash or a spin.
   */
  protected dir: Dir = 2;
  /** It turned this frame (swap the view's parts now). */
  protected turned = true;
  /** Its velocity, world px/s, from how the root moved (smoothed). */
  protected vel = { x: 0, y: 0 };
  private lastRoot: { x: number; y: number } | null = null;
  private dirAt = -1;

  constructor(scene: Phaser.Scene, b: BossState, shadow = 2.6) {
    this.scene = scene;
    this.root = scene.add.container(0, 0);
    this.worldFx = scene.add.container(0, 0);
    this.under = scene.add.graphics();
    this.shadow = scene.add.image(0, 6, 'shadow_blob').setScale(shadow, shadow * 0.8);
    this.backFx = scene.add.container(0, 0);
    this.frontFx = scene.add.container(0, 0);
    this.gfx = scene.add.graphics();
    this.root.add([this.under, this.shadow, this.backFx]);
  }

  /**
   * Builds the parts (call once, right after construction: a subclass's own fields are only set up once the base
   * constructor has returned).
   */
  start(b: BossState): this {
    this.build(b);
    this.root.add([this.gfx, this.frontFx]);
    this.prevAction = b.action;
    return this;
  }

  /** Makes the parts (added to the root in order, back to front). */
  protected abstract build(b: BossState): void;
  /** Poses everything for this frame. */
  protected abstract pose(b: BossState, w: World, time: number): void;

  /** A painted part (its pivot from the art), added to `parent` (the root unless given). */
  protected part(key: string, parent: Box = this.root, tint = true): Img {
    const img = this.scene.add.image(0, 0, key);
    const o = ORIGINS.get(key);
    if (o) img.setOrigin(o.ox, o.oy);
    parent.add(img);
    if (tint) this.tinted.push(img);
    return img;
  }

  /** A group of parts moved as one. */
  protected box(parent: Box = this.root, x = 0, y = 0): Box {
    const c = this.scene.add.container(x, y);
    parent.add(c);
    return c;
  }

  /** A glow (additive puff) as a part. */
  protected glow(parent: Box, tint: number, scale = 1, key = 'puff'): Img {
    const img = this.scene.add.image(0, 0, key).setBlendMode(Phaser.BlendModes.ADD).setTint(tint).setScale(scale);
    parent.add(img);
    return img;
  }

  /** A particle at (x, y) from the root. */
  protected puff(key: string, x: number, y: number, o: PuffOpts = {}): void {
    const world = !!o.world;
    const box = world ? this.worldFx : o.back ? this.backFx : this.frontFx;
    const img = this.scene.add.image(world ? this.root.x + x : x, world ? this.root.y + y : y, key);
    if (o.add) img.setBlendMode(Phaser.BlendModes.ADD);
    if (o.tint !== undefined) img.setTint(o.tint);
    img.setRotation(o.rot ?? Math.random() * Math.PI * 2);
    const p: Particle = {
      img, vx: o.vx ?? 0, vy: o.vy ?? 0, g: o.g ?? 0, drag: o.drag ?? 0, life: o.life ?? 0.6, age: 0,
      s0: o.s0 ?? 0.6, s1: o.s1 ?? 1.2, a0: o.alpha ?? 0.8, spin: o.spin ?? 0, world,
    };
    img.setScale(p.s0).setAlpha(p.a0);
    box.add(img);
    (world ? this.worldParts : this.parts).push(p);
  }

  /** A ring of sparks bursting out from (x, y). */
  protected burst(x: number, y: number, n: number, speed: number, tint: number, o: PuffOpts = {}): void {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.4;
      const v = speed * (0.6 + Math.random() * 0.6);
      this.puff(o.add === false ? 'smoke' : 'spark', x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, drag: 3, life: 0.45, s0: 0.5, s1: 0.1, alpha: 1, add: true, tint, ...o });
    }
  }

  /** Did the boss's action change to `a` this frame? */
  protected began(b: BossState, a: string): boolean {
    return b.action === a && this.prevAction !== a;
  }

  /** Seconds since the current action started. */
  protected inAction(time: number): number {
    return time - this.actionAt;
  }

  /** The view for the way it faces. */
  protected get faceView(): View {
    return this.dir === 2 ? 'front' : this.dir === 0 ? 'back' : 'side';
  }

  /** -1 when facing left: the side view is drawn mirrored (scaleX of the body). */
  protected get faceFlip(): 1 | -1 {
    return this.dir === 3 ? -1 : 1;
  }

  /**
   * The way it must face right now whatever its motion, or null to go by its motion (then by where the cadet is).
   * By default: along a charge or a claw. A boss overrides it for its own moves (facing the cadet to throw, say).
   */
  protected forcedFacing(b: BossState, w: World): Dir | null {
    void w;
    if (b.hook) return b.hook.dir;
    if ((b.action === 'dash' || b.action === 'dashAim') && b.dashDir !== null) return b.dashDir;
    return null;
  }

  /** Chooses the way it faces this frame: forced, else the way it walks, else towards the nearest cadet. */
  private pickFacing(b: BossState, w: World, time: number): void {
    const before = this.dir;
    const forced = this.forcedFacing(b, w);
    if (forced !== null) this.dir = forced;
    else if (!b.dead) {
      const sp = Math.hypot(this.vel.x, this.vel.y);
      let v = this.vel;
      if (sp < T * 0.35) {
        // Standing: towards the nearest cadet.
        const q = nearest(w, b);
        v = q ? { x: q.x - b.x, y: q.y - b.y } : { x: 0, y: 1 };
      }
      const want: Dir = Math.abs(v.x) >= Math.abs(v.y) ? (v.x >= 0 ? 1 : 3) : v.y >= 0 ? 2 : 0;
      const across = (want % 2) !== (this.dir % 2);
      // Across to the other axis only when that way clearly wins and not twice within a moment (no flicker on a
      // diagonal); straight back the other way at once.
      const clear = across ? Math.max(Math.abs(v.x), Math.abs(v.y)) > Math.min(Math.abs(v.x), Math.abs(v.y)) * 1.3 : true;
      if (want !== this.dir && clear && (!across || time - this.dirAt > 0.18)) this.dir = want;
    }
    if (this.dir !== before) this.dirAt = time;
    this.turned = this.turned || this.dir !== before;
  }

  update(b: BossState, w: World, time: number): void {
    this.dt = this.lastTime < 0 ? 0 : Math.min(0.05, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    if (b.action !== this.prevAction) this.actionAt = time;
    // A jump of more than a tile in a frame is a teleport (the Void Reaper's, a warp), not a walk: it doesn't set the
    // way it faces.
    if (this.lastRoot && Math.hypot(this.root.x - this.lastRoot.x, this.root.y - this.lastRoot.y) > T * 1.2) this.vel = { x: 0, y: 0 };
    else if (this.lastRoot && this.dt > 0) {
      const k = Math.min(1, this.dt * 10);
      this.vel.x += ((this.root.x - this.lastRoot.x) / this.dt - this.vel.x) * k;
      this.vel.y += ((this.root.y - this.lastRoot.y) / this.dt - this.vel.y) * k;
    }
    this.lastRoot = { x: this.root.x, y: this.root.y };
    this.pickFacing(b, w, time);
    this.fade = !b.visible ? 0 : 1;
    this.gfx.clear();
    this.under.clear();
    this.pose(b, w, time);
    this.turned = false;
    this.prevAction = b.action;
    this.tick(this.parts, this.dt);
    this.tick(this.worldParts, this.dt);
    this.worldFx.setDepth(this.root.depth - 0.5);
    // Hit: white for a moment. Enraged: a pulsing red blush.
    const rage = this.blush && b.enraged && !b.dead ? 0.5 + Math.sin(time * 7) * 0.5 : 0;
    for (const i of this.tinted) {
      if (b.flash > 0) i.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else if (rage > 0.02) {
        const g = Math.round(255 - rage * 110);
        i.setTint((255 << 16) | (g << 8) | g).setTintMode(Phaser.TintModes.MULTIPLY);
      } else i.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    }
    this.root.alpha = this.fade;
  }

  private tick(list: Particle[], dt: number): void {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]!;
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        p.img.destroy();
        list.splice(i, 1);
        continue;
      }
      const d = p.drag ? Math.exp(-p.drag * dt) : 1;
      p.vx *= d;
      p.vy = p.vy * d + p.g * dt;
      p.img.x += p.vx * dt;
      p.img.y += p.vy * dt;
      p.img.rotation += p.spin * dt;
      p.img.setScale(lerp(p.s0, p.s1, k)).setAlpha(p.a0 * (1 - k * k));
    }
  }

  destroy(): void {
    for (const p of [...this.parts, ...this.worldParts]) p.img.destroy();
    this.worldFx.destroy(true);
    this.root.destroy(true);
  }
}

/** The cadet nearest to the boss (alive first). */
function nearest(w: World, b: BossState): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bd = Infinity;
  for (const q of w.players) {
    if (q.dead) continue;
    const d = Math.hypot(q.x - b.x, q.y - b.y);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  return best ?? w.players[0] ?? null;
}

/** Points of a chain of `n` links from (x0, y0) to (x1, y1), sagging `sag` px in the middle. */
export function chainPoints(x0: number, y0: number, x1: number, y1: number, n: number, sag = 0): { x: number; y: number; a: number }[] {
  const out: { x: number; y: number; a: number }[] = [];
  const a = Math.atan2(y1 - y0, x1 - x0);
  for (let k = 0; k <= n; k++) {
    const t = n ? k / n : 0;
    out.push({ x: lerp(x0, x1, t), y: lerp(y0, y1, t) + Math.sin(t * Math.PI) * sag, a });
  }
  return out;
}
