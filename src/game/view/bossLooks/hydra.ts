// The Hydra Array's rig (owner, 2026-12-18): three of the game's bots fused into one heavy four-legged hull, their
// heads on armoured cables. Drawn from the front, the back and the profile (mirrored for left); the view swaps at once
// as it turns, and each head turns on its own the same way (the laser head to its lines, the claw to its lane).
// The charger's ram head rears and shoots out along its lane on a taut cable, straight back at the end; the laser head
// turns, charges and fires three pulses, a beam from its lens to each line; the walker's claw head flies out on its
// cable, snaps shut on a cadet and reels them in; then a leg goes up, trembling, and stomps.
// Enraged it shakes, its welds glow white and it tears apart: three giant bots (walker, laser, charger) hop out, each
// its own rig at its own place, facing its own way, and each plays its own short death.
import Phaser from 'phaser';
import { type Dir, DX, DY } from '../../../core/types';
import type { BossState, Telegraph, World } from '../../../core/world';
import { HY } from '../../art/bossArt/hydra';
import { ORIGINS } from '../../art/textures';
import { BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth, T, type View } from './look';

type XY = { x: number; y: number };
type G = Phaser.GameObjects.Graphics;
type Kind = 'ch' | 'lz' | 'wk';

const KINDS: readonly Kind[] = ['ch', 'lz', 'wk'];
const COL: Record<Kind, number> = { ch: 0xff8a1f, lz: 0xff3d4f, wk: 0xffd23a };
const FAR_TINT = 0x8a8fa8;

const viewOf = (d: Dir): View => (d === 2 ? 'front' : d === 0 ? 'back' : 'side');

/** Sets an image's texture and the pivot painted with it. */
function skin(img: Img, key: string): Img {
  if (img.texture.key !== key) {
    img.setTexture(key);
    const o = ORIGINS.get(key);
    if (o) img.setOrigin(o.ox, o.oy);
  }
  return img;
}

function bez(a: XY, c1: XY, c2: XY, b: XY, n: number): XY[] {
  const out: XY[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const u = 1 - t;
    out.push({
      x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
      y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
    });
  }
  return out;
}

function poly(g: G, pts: XY[]): void {
  g.beginPath();
  g.moveTo(pts[0]!.x, pts[0]!.y);
  for (let k = 1; k < pts.length; k++) g.lineTo(pts[k]!.x, pts[k]!.y);
  g.strokePath();
}

/** An armoured cable along the points: ink, a dark sheath, a coloured stripe, a sheen and ribs. */
function cable(g: G, pts: XY[], col: number, w: number, alpha = 1): void {
  if (pts.length < 2) return;
  for (const [lw, c, a] of [[w + 8, 0x060612, 0.96], [w, 0x3a4060, 1], [w * 0.42, col, 1]] as const) {
    g.lineStyle(lw, c, a * alpha);
    poly(g, pts);
    g.fillStyle(c, a * alpha);
    for (const p of pts) g.fillCircle(p.x, p.y, lw / 2);
  }
  // Ribs every so often across it, and a sheen.
  let acc = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1]!;
    const b = pts[k]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d < 0.01) continue;
    const nx = -(b.y - a.y) / d;
    const ny = (b.x - a.x) / d;
    for (acc += d; acc >= 15; acc -= 15) {
      const t = 1 - (acc - 15) / d;
      const px = lerp(a.x, b.x, Math.min(1, Math.max(0, t)));
      const py = lerp(a.y, b.y, Math.min(1, Math.max(0, t)));
      g.lineStyle(3, 0x10121e, 0.75 * alpha).lineBetween(px - nx * w * 0.55, py - ny * w * 0.55, px + nx * w * 0.55, py + ny * w * 0.55);
    }
  }
  g.lineStyle(2.5, 0xffffff, 0.28 * alpha);
  poly(g, pts.map((p) => ({ x: p.x - 3, y: p.y - 4 })));
}

interface Leg {
  box: Box;
  up: Img;
  rod: Img;
  boot: Img;
  far: boolean;
}

interface Head {
  kind: Kind;
  box: Box;
  img: Img;
  /** Visor slit (charger), lens (laser), eye (walker). */
  light: Img;
  /** The laser's muzzle flash; the walker's antenna. */
  extra: Img | null;
  jaws: Img[];
  dir: Dir;
  pos: XY;
}

interface Bot {
  kind: 'walker' | 'laser' | 'charger';
  c: Box;
  body: Box;
  g: G;
  shadow: Img;
  imgs: Img[];
  main: Img;
  light: Img;
  glow2: Img | null;
  legs: Leg[];
  arms: Box[];
  jaws: Img[];
  ant: Img | null;
  wheels: Img[];
  base: Img | null;
  fly: Box | null;
  flyJaws: Img[];
  dir: Dir;
  dirAt: number;
  last: XY | null;
  vel: XY;
  prevAction: string;
  actionAt: number;
  gait: number;
  fired: Set<number>;
  flashAt: number;
  hadHit: boolean;
  liftK: number;
}

export class HydraLook extends BossLook {
  private rig!: Box;
  private farBox!: Box;
  private bodyBox!: Box;
  private nearBox!: Box;
  private hull!: Img;
  private core!: Img;
  private cracks!: Img;
  private legs: Leg[] = [];
  private neckG!: G;
  private headsBox!: Box;
  private heads: Head[] = [];
  private bots: Bot[] = [];
  private farTinted: Img[] = [];
  private gait = 0;
  private body = { x: 0, y: 0, r: 0 };
  private lastView: View | null = null;
  private fired = new Set<number>();
  private flashAt = -9;
  private hadHit = false;
  private chPhase = 0;
  private slamAt = -9;
  private apartAt = -1;
  private liftK = 0;
  private chBack = false;

  protected build(): void {
    this.blush = false;
    this.rig = this.box();
    this.farBox = this.box(this.rig);
    this.bodyBox = this.box(this.rig);
    this.hull = this.part('bhy_hull_front', this.bodyBox);
    this.core = this.glow(this.bodyBox, 0xff4060, 0.6, 'bhy_glow');
    this.cracks = this.part('bhy_cracks_front', this.bodyBox, false).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    this.nearBox = this.box(this.rig);
    for (let k = 0; k < 2; k++) this.legs.push(this.leg(this.farBox, true));
    for (let k = 0; k < 2; k++) this.legs.push(this.leg(this.nearBox, false));
    this.neckG = this.scene.add.graphics();
    this.root.add(this.neckG);
    this.headsBox = this.box();
    for (const k of KINDS) this.heads.push(this.head(k));
    for (const kind of ['walker', 'laser', 'charger'] as const) this.bots.push(this.makeBot(kind));
  }

  /** A leg: the piston rod, the hip casing, the boot (far legs darkened). */
  private leg(parent: Box, far: boolean, tinted = !far): Leg {
    const box = this.box(parent);
    const rod = this.part('bhy_rod', box, tinted);
    const up = this.part('bhy_legUp', box, tinted);
    const boot = this.part('bhy_boot_front', box, tinted);
    if (far) this.farTinted.push(rod, up, boot);
    return { box, up, rod, boot, far };
  }

  private head(kind: Kind): Head {
    const box = this.box(this.headsBox).setScale(HY.head);
    let extra: Img | null = null;
    if (kind === 'wk') extra = this.part('bhy_ant', box);
    const jaws: Img[] = [];
    if (kind === 'wk') for (let k = 0; k < 2; k++) jaws.push(this.part('bhy_jaw', box));
    const img = this.part(`bhy_${kind}_front`, box);
    const light = kind === 'wk' ? this.part('bhy_wk_eye', box, false) : this.glow(box, kind === 'ch' ? 0xffd040 : 0xff4060, 1, 'bhy_glow');
    if (kind === 'lz') extra = this.glow(box, 0xff6bc0, 1, 'bhy_glow');
    return { kind, box, img, light, extra, jaws, dir: 2, pos: { x: 0, y: 0 } };
  }

  // ---- The giant bots -----------------------------------------------------------------------------------------

  private makeBot(kind: Bot['kind']): Bot {
    const c = this.scene.add.container(0, 0).setVisible(false);
    const shadow = this.scene.add.image(0, 4, 'shadow_blob').setScale(2.5, 1.9).setAlpha(0.5);
    const g = this.scene.add.graphics();
    const body = this.scene.add.container(0, 0);
    c.add([shadow, body, g]);
    const imgs: Img[] = [];
    const img = (key: string, parent: Box = body) => {
      const i = this.scene.add.image(0, 0, key);
      const o = ORIGINS.get(key);
      if (o) i.setOrigin(o.ox, o.oy);
      parent.add(i);
      imgs.push(i);
      return i;
    };
    const glowImg = (tint: number) => {
      const i = this.scene.add.image(0, 0, 'bhy_glow').setBlendMode(Phaser.BlendModes.ADD).setTint(tint);
      body.add(i);
      return i;
    };
    const bot: Bot = {
      kind, c, body, g, shadow, imgs, main: null as unknown as Img, light: null as unknown as Img, glow2: null, legs: [], arms: [],
      jaws: [], ant: null, wheels: [], base: null, fly: null, flyJaws: [], dir: 2, dirAt: -1, last: null, vel: { x: 0, y: 0 },
      prevAction: '', actionAt: 0, gait: 0, fired: new Set(), flashAt: -9, hadHit: false, liftK: 0,
    };
    const mkLeg = (far: boolean): Leg => {
      const box = this.scene.add.container(0, 0);
      body.add(box);
      const rod = img('bhy_rod', box);
      const up = img('bhy_legUp', box);
      const boot = img('bhy_boot_front', box);
      return { box, up, rod, boot, far };
    };
    if (kind === 'walker') {
      bot.legs.push(mkLeg(true), mkLeg(false));
      bot.ant = img('bhy_ant');
      const arm = (front: boolean) => {
        const a = this.scene.add.container(0, 0);
        body.add(a);
        img('bhy_arm', a);
        for (let k = 0; k < 2; k++) bot.jaws.push(img('bhy_jaw', a).setPosition(k ? 8 : -8, 70).setScale(k ? 1 : -1, 1));
        bot.arms.push(a);
        return front;
      };
      arm(false);
      bot.main = img('bhy_wk_front');
      bot.light = img('bhy_wk_eye');
      arm(true);
      // The claw in flight (unmirrored, in the bot's own space).
      const fly = this.scene.add.container(0, 0).setVisible(false);
      c.add(fly);
      for (let k = 0; k < 2; k++) {
        const j = this.scene.add.image(0, 0, 'bhy_jaw');
        const o = ORIGINS.get('bhy_jaw')!;
        j.setOrigin(o.ox, o.oy).setScale(k ? 1 : -1, 1).setPosition(k ? 8 : -8, 6);
        fly.add(j);
        imgs.push(j);
        bot.flyJaws.push(j);
      }
      const hub = this.scene.add.image(0, 0, 'bhy_hub');
      fly.add(hub);
      imgs.push(hub);
      bot.fly = fly;
    } else if (kind === 'laser') {
      bot.base = img('bhy_lzBase_front');
      for (let k = 0; k < 4; k++) bot.wheels.push(img('bhy_wheel'));
      bot.main = img('bhy_lz_front');
      bot.light = glowImg(0xff4060);
      bot.glow2 = glowImg(0xff6bc0);
    } else {
      bot.glow2 = glowImg(0xffa040);
      bot.base = img('bhy_chTread_front');
      bot.main = img('bhy_ch_front');
      bot.light = glowImg(0xffd040);
    }
    return bot;
  }

  // ---- Facing -------------------------------------------------------------------------------------------------

  protected override forcedFacing(b: BossState, w: World): Dir | null {
    const f = super.forcedFacing(b, w);
    if (f !== null) return f;
    const m = b.mem ?? {};
    if (b.action === 'hookAim' && b.dashDir !== null) return b.dashDir;
    if (b.action === 'headOut' || (b.action === 'cast' && this.chPhase === 3)) return (m.chDir ?? 1) as Dir;
    if (b.action === 'lift' || b.action === 'stomp' || b.action === 'split' || b.action === 'apart' || b.dead) return this.dir;
    return null;
  }

  // ---- Posing -------------------------------------------------------------------------------------------------

  protected pose(b: BossState, w: World, time: number): void {
    if (b.bodies) {
      this.fade = 1;
      this.rig.setVisible(false);
      this.headsBox.setVisible(false);
      this.shadow.setVisible(false);
      this.neckG.clear();
      if (this.apartAt < 0) this.apartAt = time;
      this.poseBots(b, w, time);
      return;
    }
    for (const q of this.bots) q.c.setVisible(false);
    this.rig.setVisible(true);
    this.headsBox.setVisible(true);
    this.shadow.setVisible(true);
    this.poseHydra(b, w, time);
  }

  private poseHydra(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const view = this.faceView;
    const flip = this.faceFlip;
    const inA = this.inAction(time);
    const lifting = b.action === 'lift';
    const stomping = b.action === 'stomp';
    const splitting = b.action === 'split';
    const splitK = splitting ? clamp01(inA / 1.1) : 0;
    if (b.action === 'headOut') this.chPhase = 1;
    else if (this.chPhase && b.action === 'cast') this.chPhase = 3;
    else if (b.action !== 'cast') this.chPhase = 0;

    if (view !== this.lastView) {
      this.lastView = view;
      skin(this.hull, `bhy_hull_${view}`);
      skin(this.cracks, view === 'side' ? 'bhy_cracks_side' : 'bhy_cracks_front');
      for (const l of this.legs) skin(l.boot, view === 'side' ? 'bhy_boot_side' : 'bhy_boot_front');
      const order: Kind[] = view === 'side' ? ['wk', 'lz', 'ch'] : ['lz', 'ch', 'wk'];
      for (const k of order) this.headsBox.bringToTop(this.heads[KINDS.indexOf(k)]!.box);
    }
    this.rig.setScale(flip, 1);

    // --- Gait: diagonal pairs stepping while it walks.
    const sp = Math.hypot(this.vel.x, this.vel.y);
    const moving = clamp01(sp / (T * 1.2)) * (lifting || stomping || splitting || b.dead ? 0 : 1);
    this.gait += dt * (4 + sp * 0.02) * (moving > 0.05 ? 1 : 0);
    const bob = -Math.abs(Math.sin(this.gait)) * 5 * moving;

    // --- The body: breathing, swaying with the steps; tilting off the raised leg; slamming; shaking apart.
    const lift = lifting ? smooth(inA / 0.35) : 0;
    this.liftK = lerp(this.liftK, lift, Math.min(1, dt * 14));
    if (stomping) this.liftK = Math.max(0, 1 - inA / 0.08);
    const lk = this.liftK;
    if (this.began(b, 'stomp')) this.slam(b);
    const slamK = Math.max(0, 1 - (time - this.slamAt) / 0.35);
    let bx = 0;
    let by = Math.sin(time * 2.2) * 2.5 + bob + slamK * 10 - lk * 8;
    let rot = Math.sin(this.gait * 0.5) * 0.012 * moving;
    // The raised leg is the near front one: the body leans back off it.
    rot += lk * (view === 'side' ? -0.07 : 0.06);
    if (lifting) rot += Math.sin(time * 46) * 0.006 * lk;
    if (splitting) {
      const s = 3 + splitK * 12;
      bx += (Math.random() - 0.5) * s;
      by += (Math.random() - 0.5) * s * 0.6;
      rot += (Math.random() - 0.5) * 0.02 * splitK;
    }
    if (b.dead) {
      const k = clamp01(b.timer / 1.1);
      by += smooth(k) * 40;
      rot += smooth(k) * 0.08;
      bx += (Math.random() - 0.5) * 8 * (1 - k);
    }
    this.body = { x: bx, y: by, r: rot };
    this.bodyBox.setPosition(bx, by).setRotation(rot);

    // --- Legs.
    const hips = view === 'side' ? HY.hipsS : HY.hipsF;
    const farHips = view === 'side' ? HY.farHipsS : HY.farHipsF;
    this.legs.forEach((l, i) => {
      const far = i < 2;
      const k = i % 2;
      const hip0 = (far ? farHips : hips)[k]!;
      const ph = this.gait + (far ? (k ? 0 : Math.PI) : k ? Math.PI : 0);
      const step = Math.max(0, Math.sin(ph)) * 22 * moving;
      const stride = view === 'side' ? Math.cos(ph) * 24 * moving : 0;
      const raised = !far && k === 0 ? lk : 0;
      this.poseLeg(l, hip0, far ? -HY.farLift : 0, step, stride, raised, view, view === 'side' ? 1 : hip0.x < 0 ? -1 : 1, lifting ? time : -1);
    });
    for (const i of this.farTinted) {
      if (b.flash > 0) i.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else i.setTint(FAR_TINT).setTintMode(Phaser.TintModes.MULTIPLY);
    }

    // --- Reactor glow, cracks as it splits.
    const coreAt = view === 'side' ? HY.coreS : view === 'front' ? HY.core : HY.coreB;
    const pulse = 0.7 + 0.3 * Math.sin(time * 5);
    this.core.setPosition(coreAt.x, coreAt.y).setScale((view === 'side' ? 0.55 : 0.8) * (1 + splitK * 1.5) * pulse)
      .setAlpha(b.dead ? 0.6 * (1 - clamp01(b.timer)) : 0.75 + splitK * 0.25).setTint(splitK > 0.5 ? 0xfff0e0 : 0xff4060);
    const ck = splitting ? smooth(splitK / 0.8) * (0.7 + 0.3 * Math.sin(time * 40)) : 0;
    this.cracks.setAlpha(ck).setTint(splitK > 0.6 ? 0xfff4d8 : 0xffa040);
    if (splitting) {
      if (Math.random() < 0.3 + splitK) {
        const xs = view === 'side' ? [0, -96, 100] : [-48, 48];
        const p = this.bodyToRoot(xs[Math.floor(Math.random() * xs.length)]!, -100 - Math.random() * 120);
        this.burst(p.x, p.y, 3, 300 + splitK * 300, splitK > 0.6 ? 0xfff0c0 : 0xffa040);
      }
      if (Math.random() < 0.25) {
        const p = this.bodyToRoot((Math.random() - 0.5) * 240, -200);
        this.puff('puff', p.x, p.y, { vx: (Math.random() - 0.5) * 80, vy: -140, drag: 1.5, life: 0.8, s0: 0.4, s1: 1.2, alpha: 0.5, tint: 0xe8e8f0, world: true });
      }
      if (splitK > 0.9) {
        const a = (splitK - 0.9) / 0.1;
        this.gfx.fillStyle(0xfff4e0, 0.5 * a).fillCircle(0, -170, 120 + a * 120);
      }
    }
    if (b.dead && Math.random() < 0.5) {
      const p = this.bodyToRoot((Math.random() - 0.5) * 260, -100 - Math.random() * 120);
      if (Math.random() < 0.5) this.burst(p.x, p.y, 3, 240, 0xffc060);
      else this.puff('smoke', p.x, p.y, { vx: (Math.random() - 0.5) * 60, vy: -120, drag: 1, life: 1, s0: 0.5, s1: 1.4, alpha: 0.6, tint: 0x40404c, world: true });
    }

    // --- Heads and their necks.
    this.poseHeads(b, w, time, view, flip, lk, slamK, splitK);

    // --- The stomp's ring on the floor.
    if (slamK > 0) {
      const k = 1 - slamK;
      const r = (0.6 + k * 2.4) * T;
      this.under.lineStyle(16 * slamK + 3, 0xffe9a0, 0.6 * slamK).strokeEllipse(0, FOOT_Y, r * 2, r * 1.3);
      this.under.lineStyle(5, 0xffffff, 0.8 * slamK).strokeEllipse(0, FOOT_Y, r * 1.9, r * 1.24);
    }
    this.shadow.setPosition(0, -6).setScale(view === 'side' ? 3.6 : 3.2, 1.5).setAlpha(0.5);
  }

  /** A point in the body (rig, unflipped) in the root's space. */
  private bodyToRoot(x: number, y: number): XY {
    const c = Math.cos(this.body.r);
    const s = Math.sin(this.body.r);
    return { x: this.faceFlip * (this.body.x + x * c - y * s), y: this.body.y + x * s + y * c };
  }

  /**
   * One leg: its hip on the body, the boot planted (stepping `step` up and `stride` along), raised `raised` (0..1) for
   * the stomp, swinging out to the side head-on or forward in profile, trembling.
   */
  private poseLeg(l: Leg, hip0: XY, ground: number, step: number, stride: number, raised: number, view: View, out: number, tremble: number): void {
    const c = Math.cos(this.body.r);
    const s = Math.sin(this.body.r);
    const hip = { x: this.body.x + hip0.x * c - hip0.y * s, y: this.body.y + hip0.x * s + hip0.y * c };
    l.box.setPosition(hip.x + raised * (view === 'side' ? 14 : 16 * out), hip.y - raised * (view === 'side' ? 58 : 74));
    const swing = raised * (view === 'side' ? -1.05 : 0.45 * -out);
    const shake = tremble >= 0 ? Math.sin(tremble * 50) * 0.03 * raised : 0;
    l.box.setRotation(swing + shake);
    // The ankle in the leg's own space.
    const ay = Math.max(34, ground - HY.ankle - step - hip.y - raised * 30);
    const ax = stride * (1 - raised);
    l.boot.setPosition(ax, ay).setRotation(-swing * 0.55 + (view === 'side' ? -Math.max(0, Math.sin(step * 0.08)) * 0.1 : 0));
    const top = { x: 0, y: 26 };
    const d = Math.hypot(ax - top.x, ay - top.y);
    l.rod.setPosition(top.x, top.y).setRotation(Math.atan2(-(ax - top.x), ay - top.y)).setScale(1, Math.max(0.1, d / 90));
    l.up.setRotation(Math.atan2(-(ax - top.x), ay - top.y) * 0.4);
  }

  private poseHeads(b: BossState, w: World, time: number, view: View, flip: 1 | -1, lk: number, slamK: number, splitK: number): void {
    const m = b.mem ?? {};
    const dt = this.dt;
    const socks = view === 'side' ? HY.sockS : view === 'front' ? HY.sockF : HY.sockB;
    const rests = view === 'side' ? HY.restS : view === 'front' ? HY.restF : HY.restB;
    const p = nearestTo(w, b.x, b.y);
    const g = this.neckG.clear();
    const beams = beamsOf(w);
    const volley = beams.length > 0;
    for (const id of [...this.fired]) if (!beams.some((t) => t.id === id)) this.fired.delete(id);

    // Necks first (all under the heads), then the heads.
    const necks: { h: Head; pts: XY[] }[] = [];
    this.heads.forEach((h, i) => {
      const ph = i * 2.1;
      const rest0 = this.bodyToRoot(rests[i]!.x, rests[i]!.y);
      const sway = splitK > 0 ? 18 * splitK : 5;
      let pos: XY = {
        x: rest0.x + Math.sin(time * 1.3 + ph) * sway + (splitK ? (Math.random() - 0.5) * 12 * splitK : 0),
        y: rest0.y + Math.sin(time * 2 + ph) * 6 - lk * 22 + slamK * 16,
      };
      let hdir: Dir = this.dir;
      let rot = Math.sin(time * 1.7 + ph) * 0.05 + (splitK ? (Math.random() - 0.5) * 0.3 * splitK : 0);
      let taut = false;
      let light = 0.7 + 0.2 * Math.sin(time * 4 + ph);
      let open = 0.2;
      let size = 1;
      if (h.kind === 'ch') {
        const d = (m.chDir ?? b.dashDir ?? 1) as Dir;
        if (b.action === 'dashAim') {
          // Rearing back, shaking, the visor blazing.
          const k = smooth(clamp01(1 - b.timer / 0.85) / 0.7);
          pos = { x: pos.x - DX[d]! * 40 * k + (Math.random() - 0.5) * 5 * k, y: pos.y - 26 * k - DY[d]! * 30 * k };
          rot -= (DX[d]! * flip >= 0 ? 1 : -1) * 0.18 * k * (d % 2 ? 1 : 0);
          light = 0.8 + k * 0.6;
          hdir = d;
          if (Math.random() < k * 0.5) this.puff('puff', pos.x - DX[d]! * 50, pos.y + 10, { vx: -DX[d]! * 120, vy: -80, drag: 2, life: 0.5, s0: 0.25, s1: 0.7, alpha: 0.6, tint: 0xf0f0f8 });
        } else if (b.action === 'headOut') {
          const len = m.chLen ?? 0;
          const kk = len + 0.5;
          const lane: XY = d % 2 ? { x: DX[d]! * kk * T, y: FOOT_Y - 34 } : { x: 0, y: FOOT_Y + DY[d]! * kk * T - 34 };
          const blend = smooth(Math.min(1, len / 1.6));
          pos = { x: lerp(pos.x, lane.x, blend), y: lerp(pos.y, lane.y, blend) };
          hdir = d;
          taut = true;
          light = 1.4;
          size = 1 + 0.25 * blend;
          rot = (d % 2 ? 0.08 : 0) * (DX[d]! * flip >= 0 ? 1 : -1);
          const back = (m.chPhase ?? 0) === 2;
          if (back && !this.chBack) {
            this.burst(pos.x + DX[d]! * 50, pos.y + DY[d]! * 30, 14, 420, 0xffc060);
            for (let k = 0; k < 6; k++) this.puff('smoke', pos.x, pos.y + 30, { vx: (Math.random() - 0.5) * 300, vy: -60 - Math.random() * 120, drag: 3, life: 0.7, s0: 0.5, s1: 1.2, alpha: 0.6, tint: 0xd8c8a8, world: true });
          }
          this.chBack = back;
          if (Math.random() < 0.6) this.puff('smoke', pos.x - DX[d]! * 40, pos.y + 34, { vx: -DX[d]! * 60, vy: -30, drag: 2, life: 0.6, s0: 0.35, s1: 0.9, alpha: 0.45, tint: 0xd8c8a8, world: true });
          if (Math.random() < 0.5) this.burst(pos.x, pos.y + 34, 1, 200, 0xffc060);
        } else if (this.chPhase === 3) {
          const k = Math.exp(-this.inAction(time) * 6);
          pos.y += Math.sin(this.inAction(time) * 30) * 8 * k;
          hdir = d;
        }
        if (b.action !== 'headOut') this.chBack = false;
      } else if (h.kind === 'lz') {
        if (volley) {
          // Turned to its lines: charging, recoiling at each pulse.
          const rows = (m.lzRows ?? 1) === 1;
          hdir = rows ? (p.x < b.x ? 3 : 1) : p.y < b.y ? 0 : 2;
          pos = { x: pos.x + DX[hdir]! * 22, y: pos.y - 14 + DY[hdir]! * 10 };
          const next = beams.filter((t) => !t.fired).sort((a, c) => a.t - c.t)[0];
          light = 0.8 + (next ? clamp01(1 - next.t / 0.6) : 0) * 1.2;
          for (const t of beams) {
            if (t.fired && !this.fired.has(t.id)) {
              this.fired.add(t.id);
              this.flashAt = time;
            }
          }
          const rk = Math.max(0, 1 - (time - this.flashAt) / 0.18);
          pos = { x: pos.x - DX[hdir]! * 16 * rk, y: pos.y - DY[hdir]! * 12 * rk - 6 * rk };
        }
      } else {
        const hk = b.hook;
        if (b.action === 'hookAim') {
          const d = (b.dashDir ?? 1) as Dir;
          const k = smooth(clamp01(1 - b.timer / 0.75));
          pos = { x: pos.x - DX[d]! * 30 * k * (d % 2 ? 1 : 0), y: pos.y - 18 * k - DY[d]! * 16 * k };
          hdir = d;
          open = 0.2 + k * 0.8;
          light = 0.9 + k * 0.6;
          // The sight down its lane.
          if (k > 0.2) {
            const end = this.laneP(b, p, d, 1 + HY_HOOK);
            const a = (0.3 + 0.35 * Math.abs(Math.sin(time * 22))) * k;
            this.gfx.lineStyle(9, 0xffd23a, a * 0.35).lineBetween(pos.x, pos.y + 20, end.x, end.y);
            this.gfx.lineStyle(3, 0xfff4b0, a).lineBetween(pos.x, pos.y + 20, end.x, end.y);
          }
        } else if (hk) {
          const tip = this.laneP(b, p, hk.dir, 1 + hk.len);
          const reach = jawReach(hk.dir);
          const blend = smooth(Math.min(1, hk.len / 1.4));
          pos = { x: lerp(pos.x, tip.x - reach.x, blend), y: lerp(pos.y, tip.y - reach.y, blend) };
          hdir = hk.dir;
          taut = true;
          open = hk.hit ? 0 : hk.back ? 0.3 : 1;
          light = 1.3;
          if (hk.hit && !this.hadHit) this.burst(tip.x, tip.y, 10, 320, 0xffe080);
          if (hk.hit && Math.random() < 0.4) this.puff('spark', tip.x, tip.y, { vx: (Math.random() - 0.5) * 200, vy: -100, g: 300, life: 0.4, s0: 0.3, s1: 0.1, add: true, tint: 0xffd070 });
          this.hadHit = hk.hit;
        } else this.hadHit = false;
        if (b.action === 'lift') {
          light = 1.2;
          open = 0.6 + Math.sin(time * 30) * 0.2;
        }
      }
      if (b.dead) {
        const k = smooth(clamp01(b.timer / 1));
        pos.y += k * (60 + i * 10);
        rot += k * (i - 1) * 0.5;
        light *= 1 - k;
      }
      h.pos = pos;
      h.dir = hdir;
      this.poseHead(h, rot, light, open, time, b.enraged || splitK > 0, size);
      // The cable from its socket to the back of the head.
      const s0 = this.bodyToRoot(socks[i]!.x, socks[i]!.y);
      const end = { x: pos.x, y: pos.y + 14 };
      let pts: XY[];
      if (taut) {
        const mid = { x: lerp(s0.x, end.x, 0.12), y: Math.min(s0.y, end.y) - 30 };
        pts = bez(s0, { x: s0.x, y: s0.y - 40 }, mid, end, 24);
      } else {
        pts = bez(s0, { x: s0.x, y: s0.y - 46 }, { x: end.x + (s0.x - end.x) * 0.1, y: end.y + 44 }, end, 14);
      }
      necks.push({ h, pts });
    });
    for (const n of necks) cable(g, n.pts, COL[n.h.kind], 18);

    // The laser head's beams: from its lens to each line as it fires.
    const lz = this.heads[1]!;
    const fireing = beams.filter((t) => t.fired);
    if (fireing.length) {
      const mz = this.headPoint(lz, lz.dir === 2 ? { x: 0, y: -8 } : lz.dir === 0 ? { x: 0, y: -40 } : { x: 104, y: -8 });
      for (const t of fireing) this.beamTo(this.gfx, mz, lineTarget(t, b, b, p, { x: 0, y: 0 }), clamp01(t.hold / 0.35));
      this.gfx.fillStyle(0xffd0e8, 0.8).fillCircle(mz.x, mz.y, 18 + Math.random() * 6);
    }
    void dt;
  }

  /** A point of the lane `along` tiles out from its middle, the lane being the one the cadet is in. */
  private laneP(b: BossState, p: XY, d: Dir, along: number): XY {
    const horiz = d === 1 || d === 3;
    const off = horiz ? Math.max(-T / 2, Math.min(T / 2, (p.y - b.y) * T)) : Math.max(-T / 2, Math.min(T / 2, (p.x - b.x) * T));
    return horiz ? { x: DX[d]! * along * T, y: FOOT_Y + off - 14 } : { x: off, y: FOOT_Y + DY[d]! * along * T - 14 };
  }

  /** A point in a head (its own unscaled space) in the root's space. */
  private headPoint(h: Head, q: XY): XY {
    const c = Math.cos(h.box.rotation);
    const s = Math.sin(h.box.rotation);
    const x = q.x * h.box.scaleX;
    const y = q.y * h.box.scaleY;
    return { x: h.pos.x + x * c - y * s, y: h.pos.y + x * s + y * c };
  }

  /** Poses one head: the view it faces, its light, the claw's jaws, the antenna. */
  private poseHead(h: Head, rot: number, light: number, open: number, time: number, rage: boolean, size: number): void {
    const v = viewOf(h.dir);
    const fx = h.dir === 3 ? -1 : 1;
    h.box.setPosition(h.pos.x, h.pos.y).setRotation(rot).setScale(HY.head * size * fx, HY.head * size);
    skin(h.img, `bhy_${h.kind}_${v}`);
    this.dress(h.kind, v, h.img, h.light, h.extra, h.jaws, h.box, light, open, time, rage, h.kind === 'lz' ? this.flashAt : -9);
  }

  /**
   * The lights and moving bits of a bot's body (the heads and the giant bots share them): the charger's visor, the
   * laser's lens and muzzle flash, the walker's eye, antenna and claw.
   */
  private dress(kind: Kind, v: View, img: Img, lightImg: Img, extra: Img | null, jaws: Img[], box: Box, light: number, open: number, time: number, rage: boolean, flashAt: number): void {
    const back = v === 'back';
    if (kind === 'ch') {
      const at = v === 'side' ? HY.chVisorS : HY.chVisorF;
      lightImg.setVisible(!back).setPosition(at.x, at.y).setScale(v === 'side' ? 0.35 : 1.25, 0.32 + light * 0.08).setAlpha(Math.min(1, light * 0.8))
        .setTint(rage ? 0xff7040 : 0xffd040);
    } else if (kind === 'lz') {
      const at = v === 'side' ? { x: 46, y: -8 } : HY.lzLensF;
      lightImg.setVisible(!back).setPosition(at.x, at.y).setScale(0.45 + light * 0.25).setAlpha(Math.min(1, light * 0.7));
      const fk = Math.max(0, 1 - (time - flashAt) / 0.2);
      if (extra) {
        const mz = v === 'side' ? { x: 104, y: -8 } : v === 'back' ? { x: 0, y: -40 } : HY.lzLensF;
        extra.setVisible(fk > 0).setPosition(mz.x, mz.y).setScale(1 + fk * 1.2).setAlpha(fk);
      }
    } else {
      const at = v === 'side' ? HY.wkEyeS : HY.wkEyeF;
      const look = Math.sin(time * 0.9) * 10;
      lightImg.setVisible(!back).setPosition(at.x + (v === 'side' ? 0 : look), at.y)
        .setScale((v === 'side' ? 0.62 : 1) * (0.9 + light * 0.12), 0.9 + light * 0.12).setTint(rage ? 0xff4a3a : 0x7ff6ff);
      if (extra) extra.setPosition(v === 'side' ? -14 : 0, HY.wkAnt.y).setRotation(Math.sin(time * 3.1) * 0.12);
      // The claw: two jaws under its face head-on, out in front in profile; hidden behind it from the back.
      const jp = v === 'side' ? HY.wkJawS : HY.wkJawF;
      const base = v === 'side' ? -Math.PI / 2 : 0;
      const cl = lerp(0.35, -0.3, open);
      jaws.forEach((j, k) => {
        const s = k ? 1 : -1;
        j.setPosition(jp.x + (v === 'side' ? 0 : s * 14), jp.y + (v === 'side' ? s * 6 : 0)).setScale(s, 1).setRotation(base + s * cl);
      });
      if (box.list.indexOf(jaws[0]!) > box.list.indexOf(img) !== !back) {
        for (const j of jaws) {
          if (back) box.sendToBack(j);
          else box.bringToTop(j);
        }
        box.bringToTop(lightImg);
      }
    }
  }

  /** A pulse of laser from the lens to its line. */
  private beamTo(g: G, a: XY, c: XY, k: number): void {
    g.lineStyle(26, 0xff3fa4, 0.35 * k).lineBetween(a.x, a.y, c.x, c.y);
    g.lineStyle(12, 0xff6bc0, 0.85 * k).lineBetween(a.x, a.y, c.x, c.y);
    g.lineStyle(5, 0xffe6f6, k).lineBetween(a.x, a.y, c.x, c.y);
    g.fillStyle(0xffe6f6, 0.8 * k).fillCircle(c.x, c.y, 14);
  }

  /** The stomp lands: dust, debris, sparks from the boot. */
  private slam(b: BossState): void {
    void b;
    this.slamAt = this.lastT();
    const foot = this.legs[2]!;
    const fp = { x: this.faceFlip * (foot.box.x + foot.boot.x), y: -6 };
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      this.puff('smoke', Math.cos(a) * 80, FOOT_Y + 30 + Math.sin(a) * 40, { vx: Math.cos(a) * 360, vy: Math.sin(a) * 220, drag: 3.2, life: 0.9, s0: 0.6, s1: 1.4, alpha: 0.7, tint: 0xd8c8a8, world: true });
    }
    for (let k = 0; k < 8; k++) {
      const a = -Math.PI * (0.15 + Math.random() * 0.7);
      this.puff('bhy_shard', fp.x + (Math.random() - 0.5) * 60, -10, { vx: Math.cos(a) * 260, vy: Math.sin(a) * 420, g: 1300, life: 0.8, s0: 1, s1: 0.8, alpha: 1, spin: 12, world: true });
    }
    this.burst(fp.x, fp.y, 10, 340, 0xfff0b0);
  }

  private clock = 0;
  private lastT(): number {
    return this.clock;
  }

  override update(b: BossState, w: World, time: number): void {
    this.clock = time;
    super.update(b, w, time);
  }

  // ---- The split: three giant bots ----------------------------------------------------------------------------

  private poseBots(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const hop = clamp01((time - this.apartAt) / 0.5);
    if (time - this.apartAt < 0.05 && !this.bots[0]!.c.visible) {
      // The tear: a flash, shards of all three colours flying.
      for (let k = 0; k < 24; k++) {
        const a = Math.random() * Math.PI * 2;
        const v = 300 + Math.random() * 400;
        this.puff(['bhy_shard', 'bhy_shardO', 'bhy_shardR', 'bhy_shardY'][k % 4]!, 0, -150, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, g: 1100, life: 0.9, s0: 1.2, s1: 0.9, alpha: 1, spin: 14, world: true });
      }
      this.burst(0, -150, 24, 600, 0xfff0c0);
      for (let k = 0; k < 10; k++) this.puff('smoke', (Math.random() - 0.5) * 200, -100 - Math.random() * 100, { vx: (Math.random() - 0.5) * 300, vy: -100, drag: 2, life: 1.1, s0: 0.8, s1: 2, alpha: 0.6, tint: 0x505060, world: true });
    }
    const bodies = b.bodies!;
    bodies.forEach((q, i) => {
      const bot = this.bots.find((o) => o.kind === q.bot) ?? this.bots[i]!;
      this.poseBot(bot, q, b, w, time, dt, hop);
    });
  }

  private poseBot(o: Bot, q: BossState, b: BossState, w: World, time: number, dt: number, hop: number): void {
    // Where it is: hopping out of the hull at first, then at its own place.
    const ox = (q.x - b.x) * T;
    const oy = (q.y - b.y) * T;
    const hx = lerp(0, ox, smooth(hop));
    const hy = lerp(0, oy, smooth(hop)) - hump(hop) * 140;
    const x = this.root.x + hx;
    const y = this.root.y + hy;
    // Its death: shaking, sparks, a pop of shards, then gone.
    const dT = q.dead ? (b.dead && q.timer < 0.9 ? Math.max(q.timer, b.timer) : q.timer) : -1;
    const deadK = dT >= 0 ? clamp01(dT / (b.dead ? 1.05 : 0.85)) : 0;
    if (dT >= 0 && deadK >= 1) {
      o.c.setVisible(false);
      return;
    }
    o.c.setVisible(true).setPosition(x, y).setDepth(this.root.depth + (q.y - b.y) * T * (hop >= 1 ? 1 : smooth(hop)));

    // Its velocity (tiles' worth, px/s) from how it moved.
    if (o.last && dt > 0) {
      const k = Math.min(1, dt * 10);
      o.vel.x += ((x - o.last.x) / dt - o.vel.x) * k;
      o.vel.y += ((y - o.last.y) / dt - o.vel.y) * k;
    }
    o.last = { x, y };
    if (q.action !== o.prevAction) o.actionAt = time;
    const inA = time - o.actionAt;
    const began = (a: string) => q.action === a && o.prevAction !== a;
    const p = nearestTo(w, q.x, q.y);

    // --- Facing, as the shared facing does, per bot: its claw, its charge, its lines, its walk, the cadet.
    const before = o.dir;
    const beams = o.kind === 'laser' ? beamsOf(w) : [];
    let forced: Dir | null = null;
    const m = q.mem ?? {};
    if (q.hook) forced = q.hook.dir;
    else if ((q.action === 'dash' || q.action === 'dashAim' || q.action === 'hookAim') && q.dashDir !== null) forced = q.dashDir;
    else if (q.action === 'lift' || q.action === 'stomp' || q.dead || (o.kind === 'charger' && q.action === 'cast')) forced = o.dir;
    else if (beams.length) forced = (m.lzRows ?? 1) === 1 ? (p.x < q.x ? 3 : 1) : p.y < q.y ? 0 : 2;
    if (forced !== null) o.dir = forced;
    else if (hop >= 1) {
      const sp = Math.hypot(o.vel.x, o.vel.y);
      const v = sp < T * 0.35 ? { x: p.x - q.x, y: p.y - q.y } : o.vel;
      const want: Dir = Math.abs(v.x) >= Math.abs(v.y) ? (v.x >= 0 ? 1 : 3) : v.y >= 0 ? 2 : 0;
      const across = want % 2 !== o.dir % 2;
      const clear = across ? Math.max(Math.abs(v.x), Math.abs(v.y)) > Math.min(Math.abs(v.x), Math.abs(v.y)) * 1.3 : true;
      if (want !== o.dir && clear && (!across || time - o.dirAt > 0.18)) o.dir = want;
    }
    if (o.dir !== before) o.dirAt = time;
    const view = viewOf(o.dir);
    const flip = o.dir === 3 ? -1 : 1;
    const S = HY.bot[o.kind];
    o.body.setScale(flip * S, S);
    o.g.clear();

    // --- Hit flash; dying dims.
    const flash = q.flash > 0;
    for (const i of o.imgs) {
      if (flash) i.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else if (deadK > 0) {
        const c = Math.round(255 - deadK * 150);
        i.setTint((c << 16) | (c << 8) | c).setTintMode(Phaser.TintModes.MULTIPLY);
      } else i.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    }
    for (const l of o.legs) if (l.far && !flash && deadK <= 0) for (const i of [l.up, l.rod, l.boot]) i.setTint(FAR_TINT);

    const sp = Math.hypot(o.vel.x, o.vel.y);
    const moving = hop >= 1 && deadK <= 0 ? clamp01(sp / (T * 1.2)) : 0;
    o.gait += dt * (5 + sp * 0.025) * (moving > 0.05 ? 1 : 0);
    let bx = 0;
    let by = Math.sin(time * 2.6 + o.kind.length) * 2.5;
    let rot = 0;
    if (deadK > 0) {
      bx = (Math.random() - 0.5) * 10 * (1 - deadK);
      by += smooth(deadK) * 30;
      rot = smooth(deadK) * 0.12;
      if (Math.random() < 0.6) this.burst(hx + (Math.random() - 0.5) * 120, hy - 60 - Math.random() * 120, 2, 260, 0xffc060);
      if (Math.random() < 0.4) this.puff('smoke', hx + (Math.random() - 0.5) * 100, hy - 100, { vx: (Math.random() - 0.5) * 60, vy: -120, drag: 1, life: 0.9, s0: 0.5, s1: 1.3, alpha: 0.6, tint: 0x40404c, world: true });
      if (dT >= 0.5 && dT - dt < 0.5) {
        const sh = o.kind === 'walker' ? 'bhy_shardY' : o.kind === 'laser' ? 'bhy_shardR' : 'bhy_shardO';
        for (let k = 0; k < 14; k++) {
          const a = Math.random() * Math.PI * 2;
          const v = 250 + Math.random() * 300;
          this.puff(k % 2 ? sh : 'bhy_shard', hx, hy - 110, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, g: 1100, life: 0.8, s0: 1.1, s1: 0.8, alpha: 1, spin: 14, world: true });
        }
        this.burst(hx, hy - 110, 18, 520, 0xfff0c0);
      }
      o.c.setAlpha(dT < 0.5 ? 1 : 1 - clamp01((dT - 0.5) / 0.4));
    } else o.c.setAlpha(1);
    // Rage: a red heat haze under every bot (they are all enraged), steam now and then.
    if (deadK <= 0 && Math.random() < dt * 2.5) this.puff('puff', hx + (Math.random() - 0.5) * 80, hy - 200, { vx: (Math.random() - 0.5) * 40, vy: -90, drag: 1, life: 0.7, s0: 0.3, s1: 0.8, alpha: 0.35, tint: 0xffc0b0, world: true });
    o.shadow.setScale(view === 'side' ? 2.8 : 2.4, 1.4).setAlpha(0.45 * (1 - hump(hop) * 0.6));
    if (deadK <= 0) o.g.fillStyle(0xff2a20, 0.1 + 0.05 * Math.sin(time * 6)).fillEllipse(0, FOOT_Y + 30, 250, 90);

    if (o.kind === 'walker') this.poseWalker(o, q, b, p, view, flip, time, inA, began, moving, deadK, { bx, by, rot });
    else if (o.kind === 'laser') this.poseLaser(o, q, p, view, flip, time, moving, deadK, beams, { bx, by, rot });
    else this.poseCharger(o, q, view, flip, time, inA, moving, deadK, { bx, by, rot });
    o.prevAction = q.action;
  }

  private poseWalker(o: Bot, q: BossState, b: BossState, p: XY, view: View, flip: number, time: number, inA: number, began: (a: string) => boolean, moving: number, deadK: number, t: { bx: number; by: number; rot: number }): void {
    const dt = this.dt;
    const lifting = q.action === 'lift';
    const stomping = q.action === 'stomp';
    o.liftK = lerp(o.liftK, lifting ? smooth(inA / 0.3) : 0, Math.min(1, dt * 14));
    if (stomping) o.liftK = Math.max(0, 1 - inA / 0.07);
    if (began('stomp')) {
      o.flashAt = time;
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        this.puff('smoke', o.c.x - this.root.x + Math.cos(a) * 70, o.c.y - this.root.y + FOOT_Y + 30 + Math.sin(a) * 36, { vx: Math.cos(a) * 340, vy: Math.sin(a) * 200, drag: 3.2, life: 0.8, s0: 0.6, s1: 1.3, alpha: 0.7, tint: 0xd8c8a8, world: true });
      }
    }
    const slamK = stomping ? Math.max(0, 1 - inA / 0.35) : 0;
    if (slamK > 0) {
      const r = (0.6 + (1 - slamK) * 2.2) * T;
      o.g.lineStyle(14 * slamK + 3, 0xffe9a0, 0.6 * slamK).strokeEllipse(0, FOOT_Y, r * 2, r * 1.3);
    }
    const lk = o.liftK;
    const bob = -Math.abs(Math.sin(o.gait)) * 7 * moving;
    const bx = t.bx;
    const by = t.by + bob + slamK * 10 - lk * 10;
    const rot = t.rot + Math.sin(o.gait) * 0.03 * moving + lk * (view === 'side' ? -0.06 : 0.07) + (lifting ? Math.sin(time * 46) * 0.006 : 0);
    const bodyY = -176;
    const body = { x: bx, y: by, r: rot };
    const at = (px: number, py: number): XY => {
      const c = Math.cos(body.r);
      const s = Math.sin(body.r);
      return { x: body.x + px * c - py * s, y: body.y + px * s + py * c };
    };
    const P = at(0, bodyY);
    skin(o.main, `bhy_wk_${view}`).setPosition(P.x, P.y).setRotation(rot);
    // Legs (the far one first, behind).
    o.legs.forEach((l, i) => {
      skin(l.boot, view === 'side' ? 'bhy_boot_side' : 'bhy_boot_front');
      const hip0 = view === 'side' ? { x: i ? 8 : -10, y: -116 + (i ? 0 : -8) } : { x: i ? 46 : -46, y: -116 };
      const ph = o.gait + (i ? Math.PI : 0);
      const step = Math.max(0, Math.sin(ph)) * 26 * moving;
      const stride = view === 'side' ? Math.cos(ph) * 30 * moving : 0;
      const raised = i === 1 ? lk : 0;
      const ground = view === 'side' && !i ? -10 : 0;
      l.far = view === 'side' && i === 0;
      this.legPose(l, at(hip0.x, hip0.y), ground, step, stride, raised, view, view === 'side' ? 1 : hip0.x < 0 ? -1 : 1, lifting ? time : -1, rot);
    });
    // Eye, antenna.
    const eye = view === 'side' ? HY.wkEyeS : HY.wkEyeF;
    const E = at(eye.x + (view === 'side' ? 0 : Math.sin(time * 1.1) * 12), bodyY + eye.y);
    const hooking = !!q.hook;
    const aiming = q.action === 'hookAim';
    const aimK = aiming ? smooth(clamp01(1 - q.timer / 0.55)) : hooking ? 1 : 0;
    o.light.setVisible(view !== 'back' && deadK < 0.6).setPosition(E.x, E.y).setRotation(rot)
      .setScale((view === 'side' ? 0.62 : 1) * (1 + aimK * 0.15), 1 + aimK * 0.15).setTint(0xff4a3a);
    const A = at(view === 'side' ? -14 : 0, bodyY + HY.wkAnt.y);
    o.ant!.setPosition(A.x, A.y).setRotation(rot + Math.sin(time * 3.4) * 0.15 + moving * Math.sin(o.gait * 2) * 0.1);
    // Arms: hanging at its sides, swinging as it walks; the claw arm swung onto its lane to throw.
    const mounts = view === 'side' ? [{ x: 4, y: -10 }, { x: -6, y: -10 }] : [{ x: -80, y: -20 }, { x: 80, y: -20 }];
    o.arms.forEach((a, i) => {
      const M = at(mounts[i]!.x, bodyY + mounts[i]!.y);
      let ang = (view === 'side' ? 0 : i ? -0.12 : 0.12) + Math.sin(o.gait + i * Math.PI) * 0.3 * moving + Math.sin(time * 2 + i) * 0.04;
      if (i === 1 && (aiming || hooking)) {
        // Towards the lane, in the body's (mirrored) space.
        const d = (q.hook?.dir ?? q.dashDir ?? 1) as Dir;
        const tgt = this.botLane(q, p, d, 1 + (q.hook ? q.hook.len : 2));
        const tx = (tgt.x / HY.bot.walker) * flip;
        const ty = tgt.y / HY.bot.walker;
        const goal = Math.atan2(-(tx - M.x), ty - M.y);
        ang = lerp(ang, goal, aiming ? aimK : 1);
      }
      if (lifting) ang += (i ? -1 : 1) * 0.5 * lk;
      a.setPosition(M.x, M.y).setRotation(ang);
      if (view === 'side' && i === 0) a.list.forEach((c) => (c as Img).setTint(FAR_TINT));
    });
    // Arm order: in profile the far arm behind the body, the near one in front.
    const near = o.arms[1]!;
    if (o.body.list.indexOf(near) < o.body.list.indexOf(o.main)) o.body.bringToTop(near);
    const far = o.arms[0]!;
    if (view === 'side' && o.body.list.indexOf(far) > o.body.list.indexOf(o.main)) o.body.moveBelow<Phaser.GameObjects.GameObject>(far, o.main);
    if (view !== 'side' && o.body.list.indexOf(far) < o.body.list.indexOf(o.main)) o.body.bringToTop(far);
    // The near arm's jaws: open to aim, gone while the claw flies.
    o.jaws.forEach((j, k) => {
      const s = k % 2 ? 1 : -1;
      const armI = k < 2 ? 0 : 1;
      const op = armI === 1 ? aimK : 0;
      j.setVisible(!(armI === 1 && hooking)).setRotation(s * lerp(0.3, -0.35, op));
    });
    // The claw in flight on its cable.
    const fly = o.fly!;
    fly.setVisible(hooking);
    if (hooking) {
      const h = q.hook!;
      const tip = this.botLane(q, p, h.dir, 1 + h.len);
      const arm = o.arms[1]!;
      const end = { x: (arm.x - Math.sin(arm.rotation) * 70) * flip * HY.bot.walker, y: (arm.y + Math.cos(arm.rotation) * 70) * HY.bot.walker };
      const ang = Math.atan2(tip.y - end.y, tip.x - end.x);
      const slack = h.hit ? 0 : h.back ? 22 : 6;
      const n = 18;
      const pts: XY[] = [];
      for (let k = 0; k <= n; k++) {
        const tt = k / n;
        pts.push({ x: lerp(end.x, tip.x, tt), y: lerp(end.y, tip.y, tt) + Math.sin(tt * Math.PI) * slack });
      }
      cable(o.g, pts, COL.wk, 12);
      fly.setPosition(tip.x, tip.y).setRotation(ang - Math.PI / 2).setScale(1.1);
      const op = h.hit ? 0 : h.back ? 0.3 : 1;
      o.flyJaws.forEach((j, k) => j.setRotation((k ? 1 : -1) * lerp(0.35, -0.4, op)));
      if (h.hit && !o.hadHit) this.burst(o.c.x - this.root.x + tip.x, o.c.y - this.root.y + tip.y, 10, 320, 0xffe080);
      o.hadHit = h.hit;
    } else o.hadHit = false;
    void b;
  }

  /** The lane point for a bot (in its own container's space), the lane the cadet is in. */
  private botLane(q: BossState, p: XY, d: Dir, along: number): XY {
    const horiz = d === 1 || d === 3;
    const off = horiz ? Math.max(-T / 2, Math.min(T / 2, (p.y - q.y) * T)) : Math.max(-T / 2, Math.min(T / 2, (p.x - q.x) * T));
    return horiz ? { x: DX[d]! * along * T, y: FOOT_Y + off - 14 } : { x: off, y: FOOT_Y + DY[d]! * along * T - 14 };
  }

  /** A bot's leg (the hip already in its body's space). */
  private legPose(l: Leg, hip: XY, ground: number, step: number, stride: number, raised: number, view: View, out: number, tremble: number, bodyRot: number): void {
    l.box.setPosition(hip.x + raised * (view === 'side' ? 14 : 16 * out), hip.y - raised * (view === 'side' ? 58 : 74));
    const swing = raised * (view === 'side' ? -1.05 : 0.45 * -out);
    const shake = tremble >= 0 ? Math.sin(tremble * 50) * 0.03 * raised : 0;
    l.box.setRotation(swing + shake);
    const ay = Math.max(34, ground - HY.ankle - step - hip.y - raised * 30);
    const ax = stride * (1 - raised);
    l.boot.setPosition(ax, ay).setRotation(-swing * 0.55 - bodyRot * 0.5);
    const top = { x: 0, y: 26 };
    const d = Math.hypot(ax - top.x, ay - top.y);
    l.rod.setPosition(top.x, top.y).setRotation(Math.atan2(-(ax - top.x), ay - top.y)).setScale(1, Math.max(0.1, d / 90));
    l.up.setRotation(Math.atan2(-(ax - top.x), ay - top.y) * 0.4);
  }

  private poseLaser(o: Bot, q: BossState, p: XY, view: View, flip: number, time: number, moving: number, deadK: number, beams: Telegraph[], t: { bx: number; by: number; rot: number }): void {
    const dt = this.dt;
    skin(o.base!, view === 'side' ? 'bhy_lzBase_side' : 'bhy_lzBase_front').setPosition(t.bx, t.by * 0.3).setRotation(0);
    // Wheels inside the tread (profile), spinning as it rolls.
    o.gait += dt * moving * 6;
    o.wheels.forEach((wh, k) => wh.setVisible(view === 'side').setPosition(-80 + k * 53, -37).setRotation(o.gait * 2));
    for (const id of [...o.fired]) if (!beams.some((b) => b.id === id)) o.fired.delete(id);
    let charge = 0;
    const next = beams.filter((b) => !b.fired).sort((a, c) => a.t - c.t)[0];
    if (next) charge = clamp01(1 - next.t / 0.6);
    for (const b of beams) {
      if (b.fired && !o.fired.has(b.id)) {
        o.fired.add(b.id);
        o.flashAt = time;
      }
    }
    const rk = Math.max(0, 1 - (time - o.flashAt) / 0.18);
    const sway = Math.sin(time * 1.6) * 0.03 + moving * Math.sin(time * 9) * 0.01;
    const tx = t.bx - (view === 'side' ? rk * 16 : 0);
    const ty = -120 + t.by - (view !== 'side' ? rk * 8 : 0) + (charge > 0 ? Math.sin(time * 50) * charge * 1.5 : 0);
    skin(o.main, `bhy_lz_${view}`).setPosition(tx, ty).setRotation(sway + t.rot);
    const lensAt = view === 'side' ? { x: 46, y: -8 } : HY.lzLensF;
    o.light.setVisible(view !== 'back' && deadK < 0.6).setPosition(tx + lensAt.x, ty + lensAt.y).setScale(0.55 + charge * 0.5 + Math.sin(time * 6) * 0.05).setAlpha(0.6 + charge * 0.4);
    const mzL = view === 'side' ? { x: 104, y: -8 } : view === 'back' ? { x: 0, y: -40 } : HY.lzLensF;
    o.glow2!.setVisible(rk > 0).setPosition(tx + mzL.x, ty + mzL.y).setScale(1.2 + rk).setAlpha(rk);
    const S = HY.bot.laser;
    const mz = { x: (tx + mzL.x) * S * flip, y: (ty + mzL.y) * S };
    for (const b of beams) if (b.fired) this.beamTo(o.g, mz, lineTarget(b, q, q, p, { x: 0, y: 0 }), clamp01(b.hold / 0.35));
    if (charge > 0.3 && Math.random() < charge * 0.5) this.puff('spark', o.c.x - this.root.x + mz.x, o.c.y - this.root.y + mz.y, { vx: (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200, life: 0.3, s0: 0.35, s1: 0.1, add: true, tint: 0xff80b0, world: true });
    if (moving > 0.3 && Math.random() < 0.3) this.puff('smoke', o.c.x - this.root.x + (Math.random() - 0.5) * 160, o.c.y - this.root.y - 10, { vy: -30, drag: 2, life: 0.5, s0: 0.3, s1: 0.7, alpha: 0.4, tint: 0xd8c8a8, world: true });
  }

  private poseCharger(o: Bot, q: BossState, view: View, flip: number, time: number, inA: number, moving: number, deadK: number, t: { bx: number; by: number; rot: number }): void {
    const aiming = q.action === 'dashAim';
    const dashing = q.action === 'dash';
    const resting = q.action === 'cast';
    const aimK = aiming ? smooth(clamp01(1 - q.timer / 0.6)) : 0;
    const d = (q.dashDir ?? 1) as Dir;
    let lean = 0;
    let bx = t.bx;
    let by = t.by;
    if (aiming) {
      // Revving: rocking back on its treads, shaking.
      lean = -0.1 * aimK;
      bx += -14 * aimK + (Math.random() - 0.5) * 6 * aimK;
      by += (Math.random() - 0.5) * 4 * aimK;
    }
    if (dashing) {
      lean = 0.12;
      bx += 10;
      by += Math.sin(time * 40) * 2;
    }
    if (resting) {
      const k = Math.exp(-inA * 6);
      lean = -0.12 * k * Math.cos(inA * 20);
    }
    skin(o.base!, view === 'side' ? 'bhy_chTread_side' : 'bhy_chTread_front').setPosition(0, 0);
    const front = view !== 'side';
    // Head-on the lean shows as the body dipping towards us (or rising, from behind).
    const yLean = front ? lean * (view === 'front' ? 60 : -60) : 0;
    skin(o.main, `bhy_ch_${view}`).setPosition(front ? 0 : bx, -108 + by + yLean).setRotation(front ? 0 : lean + t.rot);
    const vis = view === 'side' ? HY.chVisorS : HY.chVisorF;
    const glowK = aiming ? 0.8 + aimK * 0.8 : dashing ? 1.6 : 0.8 + 0.2 * Math.sin(time * 5);
    o.light.setVisible(view !== 'back' && deadK < 0.6).setPosition(o.main.x + vis.x, o.main.y + vis.y).setScale(view === 'side' ? 0.35 : 1.25, 0.3 + glowK * 0.1).setAlpha(Math.min(1, glowK * 0.75)).setTint(0xff7040);
    // Exhaust fire out of its stacks while it revs and charges.
    const fire = aiming ? aimK : dashing ? 1 : 0;
    const ex = view === 'side' ? { x: o.main.x - 89, y: o.main.y - 70 } : { x: 0, y: o.main.y - 70 };
    o.glow2!.setVisible(fire > 0.05 && view !== 'front').setPosition(ex.x, ex.y).setScale(0.6 + fire * 0.6 + Math.random() * 0.1).setAlpha(fire);
    const S = HY.bot.charger;
    const rx = o.c.x - this.root.x;
    const ry = o.c.y - this.root.y;
    if (fire > 0.1 && Math.random() < 0.6) {
      this.puff('smoke', rx + ex.x * S * flip, ry + ex.y * S, { vx: (Math.random() - 0.5) * 40 - DX[d]! * 80, vy: -160, drag: 1.5, life: 0.7, s0: 0.4, s1: 1.1, alpha: 0.6, tint: 0x505058, world: true });
    }
    if (dashing) {
      // Dust thrown up from the treads, speed lines behind.
      if (Math.random() < 0.8) this.puff('smoke', rx + (Math.random() - 0.5) * 180, ry - 6, { vx: -DX[d]! * 200, vy: -DY[d]! * 200 - 40, drag: 2.5, life: 0.6, s0: 0.5, s1: 1.2, alpha: 0.55, tint: 0xd8c8a8, world: true });
      for (let k = 0; k < 4; k++) {
        const ph = (time * 4 + k * 0.25) % 1;
        const a = 0.5 * (1 - ph);
        if (d % 2) {
          const yy = -60 - k * 40;
          o.g.lineStyle(5, 0xffffff, a).lineBetween(-DX[d]! * (140 + ph * 200), yy, -DX[d]! * (200 + ph * 200), yy);
        } else {
          const xx = -90 + k * 60;
          o.g.lineStyle(5, 0xffffff, a).lineBetween(xx, FOOT_Y - DY[d]! * (130 + ph * 180), xx, FOOT_Y - DY[d]! * (190 + ph * 180));
        }
      }
    }
    if (moving > 0.3 && !dashing && Math.random() < 0.25) this.puff('smoke', rx + (Math.random() - 0.5) * 160, ry - 10, { vy: -30, drag: 2, life: 0.5, s0: 0.3, s1: 0.7, alpha: 0.4, tint: 0xd8c8a8, world: true });
    if (this.began2(o, q, 'cast')) this.burst(rx + DX[d]! * 130, ry - 90 + DY[d]! * 60, 14, 420, 0xffc060);
  }

  private began2(o: Bot, q: BossState, a: string): boolean {
    return q.action === a && o.prevAction !== a;
  }

  override destroy(): void {
    for (const o of this.bots) o.c.destroy(true);
    super.destroy();
  }
}

/** The hook head's reach from its pivot to its jaws' tips, by the way it faces (root px). */
function jawReach(d: Dir): XY {
  if (d === 1 || d === 3) return { x: DX[d]! * 64, y: 36 };
  return d === 2 ? { x: 0, y: 72 } : { x: 0, y: 4 };
}

const HY_HOOK = 9;

function beamsOf(w: World): Telegraph[] {
  return w.telegraphs.filter((t) => t.style === 'beam' && t.cells.length > 0);
}

/** Where a pulse meets its line: two tiles out towards the cadet, in the space of the one firing (at `q`). */
function lineTarget(t: Telegraph, q: BossState, origin: BossState, p: XY, off: XY): XY {
  const rows = t.cells.every((c) => c.y === t.cells[0]!.y);
  const sx = Math.sign(p.x - q.x) || 1;
  const sy = Math.sign(p.y - q.y) || 1;
  const tx = rows ? q.x + sx * 2.2 : t.cells[0]!.x;
  const ty = rows ? t.cells[0]!.y : q.y + sy * 2.2;
  return { x: (tx - origin.x) * T + off.x, y: (ty - origin.y) * T + FOOT_Y - 14 + off.y };
}

function nearestTo(w: World, x: number, y: number): XY {
  let best: XY | null = null;
  let bd = Infinity;
  for (const q of w.players) {
    if (q.dead) continue;
    const d = Math.hypot(q.x - x, q.y - y);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  return best ?? w.players[0] ?? { x, y: y + 3 };
}
