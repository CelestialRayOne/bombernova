// The cadet rig: jointed legs and arms, weight shift instead of a bounce, a lagging head, a swaying jetpack with
// thrusters,. On death the suit jolts, then bursts into loose parts that scatter,
// bounce and lie crumpled on the floor (owner: metal parts scatter and crumble).
import Phaser from 'phaser';
import type { Dir } from '../../core/types';
import { CADET_LIMBS } from '../art/cadet';
import { ORIGINS } from '../art/textures';

type Img = Phaser.GameObjects.Image;
type Ctr = Phaser.GameObjects.Container;
type Facing = 'front' | 'back' | 'side';

export interface CadetPose {
  dir: Dir;
  moving: boolean;
  anim: number;
  kick: number;
  flash: number;
  ghost: boolean;
  dead: boolean;
  deadT: number;
  /** Which death (owner): kinetic bursts apart, shutdown powers down, burn carbonises then crumbles to ash. */
  deathKind?: 'burn' | 'kinetic' | 'shutdown';
  won: boolean;
  wonT: number;
  time: number;
  /** Co-op: down and waiting for a teammate (owner: the wreck sits there powered down until it is revived). */
  downed?: boolean;
  /**
   * A kick driven from outside, 0-1 of the way through it (the void twin's swing, timed to its hit). Without it, a
   * kick starts when `kick` (the cadet's kick timer) jumps up, and plays on the rig's own clock.
   */
  kickK?: number;
  /**
   * Fallen into a Nano Hive's trench (owner, 2026-12-20: "fall on one side with arms slightly in the air, like someone
   * who sits in a bath tub"), 0-1 of the way down (eased by the caller both ways, so getting up is the fall backwards).
   */
  tub?: number;
}

/** Two-segment limb: `root` sits at the hip/shoulder, `joint` at the knee/elbow. */
interface Limb {
  root: Ctr;
  a: Img;
  joint: Ctr;
  b: Img;
}

interface Piece {
  img: Img;
  vx: number;
  vy: number;
  vr: number;
  ground: number;
  bounced: boolean;
  t: number;
  sy: number;
}

/** A square of the charred cadet that breaks off and falls into the ash heap. */
interface AshPiece {
  img: Img;
  /** Seconds after the crumble starts that it lets go. */
  delay: number;
  t: number;
  vx: number;
  vy: number;
  vr: number;
  y0: number;
  ground: number;
  loose: boolean;
  landed: number;
  /** Glows like an ember for a moment before it breaks off (about half of them). */
  glow: boolean;
}

const HIP_Y = -26;
/** Burn death: flare-up, then it stands charred until the crumble starts; the crumble runs top to bottom. */
const BURN_FLARE = 0.22;
const BURN_CRUMBLE = 1.1;
const ASH_CELL = 5;
/** Power-down: how far it bends forward at the waist in side view (radians). */
const SHUTDOWN_LEAN = 0.42;
/** The downed wreck: how far it slumps (s to go down, s to get back up), its forward bend and how low it sinks. */
const WRECK_DOWN = 0.45;
const WRECK_UP = 0.35;
const WRECK_LEAN = 0.55;
const WRECK_SINK = 10;
/** How dark the wreck's lights are (the power-down death goes on from here to fully dark). */
const WRECK_DARK = 0.55;
/** The kick's length on screen (s): a touch longer than the game's 0.3, for the pull back and the follow-through. */
export const KICK_ANIM = 0.36;

const smooth = (a: number, b: number, x: number): number => {
  const u = Phaser.Math.Clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};

/**
 * The kick (owner, 2026-12-18: livelier, bent slightly forward, the leg out further), `k` 0-1 through it: how much
 * it takes over from the walk (`w`), the quick pull back with the knee up (`wind`), and the leg snapping out straight
 * with a little overshoot, held a moment, then back (`ext`).
 */
export function kickShape(k: number): { w: number; wind: number; ext: number } {
  const w = smooth(0, 0.1, k) * (1 - smooth(0.72, 1, k));
  const wind = smooth(0, 0.17, k) * (1 - smooth(0.17, 0.3, k));
  const ext = Phaser.Math.Easing.Back.Out(Phaser.Math.Clamp((k - 0.18) / 0.16, 0, 1)) * (1 - smooth(0.6, 0.95, k));
  return { w, wind, ext };
}

function facingOf(d: Dir): Facing {
  return d === 2 ? 'front' : d === 0 ? 'back' : 'side';
}

function fill(imgs: Img[], color: number | null): void {
  for (const i of imgs) {
    if (color === null) {
      i.clearTint();
      i.setTintMode(Phaser.TintModes.MULTIPLY);
    } else {
      i.setTint(color);
      i.setTintMode(Phaser.TintModes.FILL);
    }
  }
}

export class CadetRig {
  readonly root: Ctr;
  base = 1;
  private readonly scene: Phaser.Scene;
  private readonly prefix: string;
  private facing: Facing | null = null;
  private readonly imgs: Img[] = [];
  private readonly shadow: Img;
  private readonly torso: Img;
  private readonly pelvis: Img;
  private readonly head: Img;
  private readonly crack: Img;
  private readonly pack: Img;
  private readonly padN: Img;
  private readonly padF: Img;
  private readonly jets: Img[];
  private readonly legN: Limb;
  private readonly legF: Limb;
  private readonly armN: Limb;
  private readonly armF: Limb;
  private headLag = 0;
  /** Seconds standing still (idle routines start after a while) and the previous frame's time. */
  private idleT = 0;
  private lastT = -1;
  private readonly debris: Piece[] = [];
  private broken = false;
  private lastDeadT = 0;
  /** Burn death: smoke puffs, the ash heap left behind and where it lies. */
  private smoke: { img: Img; vx: number; vy: number; t: number }[] = [];
  private ash: Phaser.GameObjects.Graphics | null = null;
  private smokeAcc = 0;
  private ashX = 0;
  private ashY = 0;
  /** The charred figure cut into small squares that crumble away one by one (burn death), and their texture. */
  private ashPieces: AshPiece[] | null = null;
  private ashKey: string | null = null;
  private ashLanded = 0;
  /** Every part's pose at the moment of death: the death animations work from it (nothing drifts frame to frame). */
  private deathBase: { o: Img | Ctr; x: number; y: number; r: number; sx: number; sy: number }[] | null = null;
  private static ashSeq = 0;
  /** How far into the downed slump it is (0 standing, 1 slumped), and whether its death started from the slump. */
  private downK = 0;
  private fromWreck = false;
  /**
   * The kick being played: how far into it (0-1; -1 none), the way it kicks, and the kick timer last seen (a jump
   * up is a new kick). It runs to its end whatever else happens (owner, 2026-12-18: walking on, turning or stopping
   * never cuts it short); only dying, going down or winning do.
   */
  private kickK = -1;
  private kickDir: Dir = 2;
  private lastKick = 0;
  /** The way it faced as it fell into a trench (it sits side on, facing that way: right unless it was facing left). */
  private tubDir: Dir = 1;

  constructor(scene: Phaser.Scene, prefix = 'cadet') {
    this.scene = scene;
    this.prefix = prefix;
    this.root = scene.add.container(0, 0);
    this.shadow = this.img('shadow');
    this.torso = this.img('torso_front');
    this.pelvis = this.img('pelvis');
    this.head = this.img('head_front');
    this.crack = this.img('crack');
    this.pack = this.img('pack_front');
    this.padN = this.img('pad');
    this.padF = this.img('pad');
    this.jets = [this.img('jet'), this.img('jet')];
    for (const j of this.jets) j.setBlendMode(Phaser.BlendModes.ADD);
    this.legN = this.limb('thigh', 'shin', CADET_LIMBS.thigh);
    this.legF = this.limb('thigh', 'shin', CADET_LIMBS.thigh);
    this.armN = this.limb('upper', 'fore', CADET_LIMBS.upperArm);
    this.armF = this.limb('upper', 'fore', CADET_LIMBS.upperArm);
    this.root.add([this.shadow, this.pack, ...this.jets, this.legF.root, this.legN.root, this.pelvis, this.torso,
      this.armF.root, this.armN.root, this.padF, this.padN, this.head, this.crack]);
  }

  private img(key: string): Img {
    const k = `${this.prefix}_${key}`;
    const i = this.scene.add.image(0, 0, k);
    const o = ORIGINS.get(k);
    if (o) i.setOrigin(o.ox, o.oy);
    this.imgs.push(i);
    return i;
  }

  private limb(a: string, b: string, len: number): Limb {
    const root = this.scene.add.container(0, 0);
    const ia = this.img(a);
    const joint = this.scene.add.container(0, len);
    const ib = this.img(b);
    joint.add(ib);
    root.add([ia, joint]);
    return { root, a: ia, joint, b: ib };
  }

  private tex(img: Img, key: string): void {
    const k = `${this.prefix}_${key}`;
    if (img.texture.key === k) return;
    img.setTexture(k);
    const o = ORIGINS.get(k);
    if (o) img.setOrigin(o.ox, o.oy);
  }

  private arrange(f: Facing): void {
    if (this.facing === f) return;
    this.facing = f;
    const side = f === 'side';
    this.tex(this.torso, `torso_${f}`);
    this.tex(this.head, `head_${f}`);
    this.tex(this.pack, `pack_${f}`);
    const dark = side ? '_dark' : '';
    this.tex(this.legN.a, 'thigh');
    this.tex(this.legN.b, side ? 'shin_side' : 'shin');
    this.tex(this.legF.a, `thigh${dark}`);
    this.tex(this.legF.b, side ? 'shin_side_dark' : 'shin');
    this.tex(this.armN.a, 'upper');
    this.tex(this.armN.b, 'fore');
    this.tex(this.armF.a, `upper${dark}`);
    this.tex(this.armF.b, `fore${dark}`);
    this.tex(this.padF, side ? 'pad_dark' : 'pad');
    const order: Phaser.GameObjects.GameObject[] =
      f === 'front'
        ? [this.shadow, this.pack, ...this.jets, this.legF.root, this.legN.root, this.pelvis, this.torso,
          this.armF.root, this.armN.root, this.padF, this.padN, this.head, this.crack]
        : f === 'back'
          ? [this.shadow, ...this.jets, this.legF.root, this.legN.root, this.pelvis, this.armF.root, this.armN.root, this.torso,
            this.padF, this.padN, this.pack, this.head, this.crack]
          : [this.shadow, this.armF.root, this.padF, this.legF.root, ...this.jets, this.pack, this.pelvis, this.torso,
            this.legN.root, this.head, this.crack, this.armN.root, this.padN];
    for (const o of order) this.root.bringToTop(o);
    this.crack.setVisible(false);
  }

  update(pose: CadetPose): void {
    if (pose.dead) {
      // Bled out (co-op): the death plays from the slumped wreck, not from standing.
      if (!this.deathBase && !this.broken && this.downK > 0) this.fromWreck = true;
      this.die(pose);
      return;
    }
    // Up again after a power-down (the Void Reaper's cut, then its spirit realm): the pose it had, its parts back in order.
    if (this.deathBase && !this.broken) {
      this.resetToBase();
      this.deathBase = null;
      this.fromWreck = false;
      this.facing = null;
    }
    const t = pose.time;
    const dt = this.lastT < 0 ? 0 : Phaser.Math.Clamp(t - this.lastT, 0, 0.1);
    this.lastT = t;
    // The kick plays on its own clock once it starts (owner: nothing else cuts it short), facing the way it kicked.
    if (pose.kickK !== undefined) {
      if (this.kickK < 0) this.kickDir = pose.dir;
      this.kickK = Phaser.Math.Clamp(pose.kickK, 0, 1);
    } else if (pose.kick > this.lastKick + 1e-4) {
      this.kickK = 0;
      this.kickDir = pose.dir;
    } else if (this.kickK >= 0) {
      this.kickK += dt / KICK_ANIM;
      if (this.kickK >= 1) this.kickK = -1;
    }
    this.lastKick = pose.kick;
    if (pose.won || pose.downed) this.kickK = -1;
    const K = this.kickK >= 0 ? kickShape(this.kickK) : null;
    const kw = K?.w ?? 0;
    const wind = K?.wind ?? 0;
    const ext = K?.ext ?? 0;
    const dir = K ? this.kickDir : pose.dir;
    this.idleT = pose.moving || pose.won || K || pose.downed ? 0 : this.idleT + dt;
    this.downK = pose.downed ? Math.min(1, this.downK + dt / WRECK_DOWN) : Math.max(0, this.downK - dt / WRECK_UP);
    const tub = pose.tub ?? 0;
    if (tub <= 0) this.tubDir = dir === 3 ? 3 : 1;
    let f = facingOf(dir);
    // Standing around for a while: turn to the camera and start fidgeting.
    if (this.idleT > 1.6) f = 'front';
    if (pose.won && pose.wonT >= 0.3) f = 'front';
    if (tub > 0) f = 'side';
    this.arrange(f);
    const r = this.root;
    r.scaleX = (f === 'side' && (tub > 0 ? this.tubDir : dir) === 3 ? -1 : 1) * this.base;
    r.scaleY = this.base;
    r.rotation = 0;
    const mv = pose.moving ? 1 : 0;
    // The limbs' walk gives way to the kick while it plays; a little hop into it, a dip at the pull back.
    const mvL = mv * (1 - kw);
    const hop = 1.8 * wind - 2.8 * ext;
    // Stride clock with a little drift, and swing sizes that wander, so no two steps are quite the same.
    const ph = pose.anim * Math.PI * 2 * 1.7 + Math.sin(t * 1.3) * 0.18;
    const sn = Math.sin(ph);
    const co = Math.cos(ph);
    const swingAmp = 1 + Math.sin(t * 0.9 + 1.7) * 0.15;
    const breathe = Math.sin(t * 2.4);
    let lift = 0;
    let armUp = 0;
    if (pose.won) {
      lift = -Math.abs(Math.sin(pose.wonT * Math.PI * 2.4)) * 22;
      armUp = 1;
    }
    for (const img of this.imgs) {
      img.rotation = 0;
      img.setScale(1);
    }
    for (const l of [this.legN, this.legF, this.armN, this.armF]) {
      l.root.setRotation(0).setScale(1);
      l.joint.setRotation(0);
    }

    if (f === 'side') {
      // Runs leaning into it; weight shift instead of a bounce; shoulders roll with the arms. Kicking: bent forward
      // over the kick (a touch back at the pull back).
      const lean = 0.17 * mv * (1 - kw) + 0.27 * ext - 0.08 * wind;
      const leanX = 31 * Math.sin(lean);
      const bodyY = -mvL * Math.abs(co) * 1.4 + (1 - mv) * breathe * 0.5 + lift + hop;
      const legs: [Limb, number, number][] = [[this.legN, 2, ph], [this.legF, -3, ph + Math.PI]];
      for (const [l, x, p] of legs) {
        l.root.setPosition(x + mv * 1.5, HIP_Y + lift + hop);
        // Thigh swings; the knee folds during the swing so the foot clears the floor, and kicks back at push-off.
        l.root.rotation = -0.62 * Math.sin(p) * mvL;
        l.joint.rotation = mvL * (1.15 * Math.max(0, Math.cos(p)) ** 1.3 + 0.25 * Math.max(0, -Math.sin(p - 0.6)));
      }
      if (K) {
        // The near leg: drawn back with the knee up, then snapped out straight, nearly level; the other one plants
        // and bends to take the weight.
        const N = this.legN;
        const F = this.legF;
        N.root.rotation = Phaser.Math.Linear(N.root.rotation, -0.6 * wind - 1.58 * ext, kw);
        N.joint.rotation = Phaser.Math.Linear(N.joint.rotation, 1.75 * wind - 0.08 * ext, kw);
        F.root.rotation = Phaser.Math.Linear(F.root.rotation, 0.1 * wind + 0.24 * ext, kw);
        F.joint.rotation = Phaser.Math.Linear(F.joint.rotation, 0.3 * wind + 0.24 * ext, kw);
      }
      this.pelvis.setPosition(mv * 1.5, -29 + bodyY).setScale(0.62, 1);
      this.torso.setPosition(mv * 1.5, -27 + bodyY).setRotation(lean);
      // Shoulder roll: the chest narrows as the near shoulder swings back.
      this.torso.scaleX = 1 - 0.05 * Math.abs(sn) * mv;
      this.torso.scaleY = 1 + (1 - mv) * breathe * 0.015;
      const arms: [Limb, number, number][] = [[this.armN, 3, ph], [this.armF, -4, ph + Math.PI]];
      for (const [l, x, p] of arms) {
        const sw = Math.sin(p);
        l.root.setPosition(x + leanX + mv * 1.5 - sw * 1.6 * mvL, -58 + bodyY + Math.abs(sw) * 1.2 * mvL);
        l.root.rotation = 0.68 * swingAmp * sw * mvL + (1 - mv) * (0.06 + breathe * 0.03) - armUp * 2.6;
        l.joint.rotation = -(0.45 + 0.6 * Math.max(0, -sw)) * mvL - (1 - mv) * 0.15 - armUp * 0.3;
      }
      if (K) {
        // Arms fling out for balance: the near one back, the far one forward, elbows bent.
        const N = this.armN;
        const F = this.armF;
        N.root.rotation = Phaser.Math.Linear(N.root.rotation, 1.05 * ext - 0.35 * wind, kw);
        N.joint.rotation = Phaser.Math.Linear(N.joint.rotation, -0.55 * ext - 0.2 * wind, kw);
        F.root.rotation = Phaser.Math.Linear(F.root.rotation, -0.9 * ext + 0.25 * wind, kw);
        F.joint.rotation = Phaser.Math.Linear(F.joint.rotation, -0.75 * ext - 0.2 * wind, kw);
      }
      this.padN.setPosition(this.armN.root.x, -60 + bodyY + Math.abs(Math.sin(ph)) * 1.2 * mvL).setRotation(lean + this.armN.root.rotation * 0.3);
      this.padF.setPosition(this.armF.root.x, -60 + bodyY).setRotation(lean + this.armF.root.rotation * 0.3);
      this.headLag += (bodyY - this.headLag) * 0.25;
      this.head.setPosition(2 + leanX * 1.05 + mv * 1.5, -59 + this.headLag)
        .setRotation(0.06 * mv + Math.sin(ph * 2 - 1) * 0.025 * mvL + (1 - mv) * Math.sin(t * 0.8) * 0.03 + 0.14 * ext);
      this.crack.setPosition(this.head.x, this.head.y).setRotation(this.head.rotation);
      this.pack.setPosition(-17 + leanX * 0.6, -62 + bodyY).setRotation(lean * 0.8 + Math.sin(ph * 2 - 0.8) * 0.035 * mvL);
      // The jetpack puffs as the leg snaps out.
      const puff = Math.max(0, ext - 0.25);
      this.jets.forEach((j, i) => j.setVisible(i === 0 && (mv > 0 || puff > 0)).setPosition(-17 + leanX * 0.3, -26 + bodyY).setRotation(0.6)
        .setScale(0.8 + Math.random() * 0.35 + puff * 0.6, 0.7 + Math.random() * 0.5 + puff * 0.8).setAlpha(0.85));
    } else {
      const back = f === 'back';
      // Limbs swing towards and away from the camera; the hips shift onto the planted foot while the shoulders
      // dip and twist the other way; the head follows a beat later.
      const sway = mvL * sn * 2;
      const bodyY = -mvL * Math.abs(sn) * 1.1 + (1 - mv) * breathe * 0.5 + lift + hop;
      [this.legF, this.legN].forEach((l, i) => {
        const p = ph + i * Math.PI;
        const up = mvL * Math.max(0, Math.sin(p));
        const side = i === 0 ? -1 : 1;
        l.root.setPosition(side * 8 + sway * 0.3, HIP_Y + lift + hop);
        l.a.scaleY = 1 - up * 0.55;
        l.joint.y = CADET_LIMBS.thigh * l.a.scaleY;
        l.b.setScale(1 + up * (back ? -0.06 : 0.1), 1 - up * 0.12);
        l.root.rotation = -side * up * 0.07;
      });
      // Bent forward over the kick: towards the camera kicking down, away from it kicking up.
      const bend = ext * (back ? 2.2 : 3.4);
      if (K) {
        // Kicking down the screen the foot shoots out at the camera (bigger, lower); up the screen it goes away
        // from it (smaller, higher, behind the body). Either way the knee comes up first (the thigh looks short).
        const N = this.legN;
        const near = back ? -1 : 1;
        N.a.scaleY = Phaser.Math.Linear(N.a.scaleY, 1 - 0.5 * wind - (back ? 0.6 : 0.62) * ext, kw);
        N.joint.y = CADET_LIMBS.thigh * N.a.scaleY;
        N.b.setScale(Phaser.Math.Linear(N.b.scaleX, 1 + near * (back ? 0.16 : 0.42) * ext, kw), Phaser.Math.Linear(N.b.scaleY, 1 - 0.3 * wind + near * (back ? 0.25 : 0.3) * ext, kw));
        // The whole leg reaches down the screen at the camera (or up it, away and behind the body).
        N.root.y += (back ? -9 : 9) * ext - 2.5 * wind;
        N.root.x += 2 * ext;
        // The other leg takes the weight, knee bent a little.
        const F = this.legF;
        F.a.scaleY = Phaser.Math.Linear(F.a.scaleY, 1 - 0.1 * (wind + ext), kw);
        F.joint.y = CADET_LIMBS.thigh * F.a.scaleY;
        F.root.x -= 1.5 * ext;
      }
      // Running toward/away from the camera reads as a lean: the chest drops a touch.
      this.pelvis.setPosition(sway, -29 + bodyY).setRotation(sn * 0.06 * mvL).setScale(1);
      this.torso.setPosition(sway * 0.8, -27 + bodyY + mv * 1.5 + bend).setRotation(-sn * 0.06 * mvL);
      this.torso.scaleY = (1 - mv * 0.04 + (1 - mv) * breathe * 0.015) * (1 - 0.09 * ext);
      [this.armF, this.armN].forEach((l, i) => {
        const side = i === 0 ? -1 : 1;
        const fwd = mvL * swingAmp * Math.sin(ph + i * Math.PI + Math.PI);
        const toward = Math.max(0, back ? -fwd : fwd);
        // Shoulders rise and fall against each other with the stride.
        const shoulder = side * sn * 2 * mvL;
        l.root.setPosition(side * 23 + sway * 0.8, -58 + bodyY + mv * 1.5 - toward * 2.5 + shoulder + bend);
        l.a.scaleY = 1 - Math.abs(fwd) * 0.35;
        l.joint.y = CADET_LIMBS.upperArm * l.a.scaleY;
        l.root.rotation = -side * (0.14 + (1 - mv) * breathe * 0.03) + side * Math.max(0, fwd) * 0.14 - side * armUp * 2.7;
        l.b.scaleY = 1 - toward * 0.4;
        l.joint.rotation = side * 0.1 * mvL;
        if (K) {
          // Arms a little out for balance: the kicking side's swung back, the other forward (towards the camera
          // looks longer, away from it shorter).
          l.root.rotation = Phaser.Math.Linear(l.root.rotation, -side * (0.26 * ext + 0.1 * wind), kw);
          l.joint.rotation = Phaser.Math.Linear(l.joint.rotation, -side * 0.35 * ext, kw);
          const toCamera = (i === 1) === back;
          l.a.scaleY *= 1 + (toCamera ? 0.08 : -0.3) * ext;
          l.b.scaleY *= 1 + (toCamera ? 0.1 : -0.25) * ext;
          l.joint.y = CADET_LIMBS.upperArm * l.a.scaleY;
          l.root.y -= (toCamera ? 2 : 0) * ext;
        }
      });
      this.padF.setPosition(-23 + sway * 0.8, -60 + bodyY + mv * 1.5 - sn * 2 * mvL + bend).setRotation(this.armF.root.rotation * 0.3 - sn * 0.06 * mvL);
      this.padN.setPosition(23 + sway * 0.8, -60 + bodyY + mv * 1.5 + sn * 2 * mvL + bend).setRotation(this.armN.root.rotation * 0.3 - sn * 0.06 * mvL);
      this.headLag += (sway - this.headLag) * 0.2;
      this.head.setPosition(this.headLag * 0.7, -59 + bodyY * 0.7 + mv * 1.5 + bend * 1.5)
        .setRotation(-Math.sin(ph - 0.6) * 0.045 * mvL + (1 - mv) * Math.sin(t * 0.8) * 0.03);
      this.crack.setPosition(this.head.x, this.head.y).setRotation(this.head.rotation);
      this.pack.setPosition(sway * 0.8, (back ? -62 : -55) + bodyY + bend).setRotation(back ? Math.sin(ph - 0.7) * 0.04 * mvL : 0);
      const puff = Math.max(0, ext - 0.25);
      this.jets.forEach((j, i) => j.setVisible(back && (mv > 0 || puff > 0)).setPosition(sway * 0.8 + (i ? 11 : -11), -27 + bodyY + bend).setRotation(0)
        .setScale(0.75 + Math.random() * 0.3 + puff * 0.5, 0.6 + Math.random() * 0.5 + puff * 0.7).setAlpha(0.85));
      if (f === 'front' && this.idleT > 2.6) this.fidget(this.idleT - 2.6, t);
    }
    this.shadow.setPosition(0, 2).setScale(1 + lift / 60, 1).setVisible(true);
    this.shadow.alpha = 1;
    r.alpha = pose.ghost ? 0.55 + Math.sin(t * 18) * 0.12 : 1;
    if (pose.flash > 0.12) fill(this.imgs, 0xffffff);
    else if (pose.flash > 0) fill(this.imgs, 0xff6070);
    else if (pose.ghost) {
      for (const img of this.imgs) {
        img.setTint(0x9ff4ff);
        img.setTintMode(Phaser.TintModes.MULTIPLY);
      }
    } else fill(this.imgs, null);
    if (this.downK > 0) this.wreck(Phaser.Math.Easing.Cubic.InOut(this.downK), t, !!pose.downed, pose.flash > 0);
    if (tub > 0) this.sitInTub(tub, t);
  }

  /**
   * Sitting in a trench like a bath tub, `k` of the way down (side on): the hips drop into it, the body leans back
   * on its far side, the legs come up and forward out of it, knees bent, the arms up a little over its edges (a slow
   * flap, stuck). Applied over the standing pose, so climbing out is the same played backwards.
   */
  private sitInTub(k: number, t: number): void {
    const px = this.pelvis.x;
    const py = HIP_Y;
    const sink = 16 * k;
    const th = -0.95 * k;
    const c = Math.cos(th);
    const sn = Math.sin(th);
    const upper: (Img | Ctr)[] = [this.torso, this.head, this.pack, this.padN, this.padF, this.armN.root, this.armF.root];
    for (const o of upper) {
      const dx = o.x - px;
      const dy = o.y - py;
      o.setPosition(px + dx * c - dy * sn - 4 * k, py + dx * sn + dy * c + sink);
      o.rotation += th;
    }
    this.head.rotation += 0.25 * k;
    const flap = Math.sin(t * 3.1) * 0.12 * k;
    ([[this.armN, -1.95, -0.55, flap], [this.armF, -1.7, -0.7, -flap * 0.7]] as const).forEach(([a, up, el, f]) => {
      a.root.rotation = Phaser.Math.Linear(a.root.rotation, up + f, k);
      a.joint.rotation = Phaser.Math.Linear(a.joint.rotation, el, k);
    });
    this.padN.rotation = this.armN.root.rotation * 0.3 + th;
    this.padF.rotation = this.armF.root.rotation * 0.3 + th;
    ([[this.legN, -1.95, 1.55], [this.legF, -1.75, 1.35]] as const).forEach(([l, thigh, shin]) => {
      l.root.rotation = Phaser.Math.Linear(l.root.rotation, thigh, k);
      l.joint.rotation = Phaser.Math.Linear(l.joint.rotation, shin, k);
      l.root.y += sink;
      l.root.x += 3 * k;
    });
    this.pelvis.y += sink;
    this.pelvis.rotation = th * 0.5;
    for (const j of this.jets) j.setVisible(false);
    this.shadow.setScale(1 + 0.35 * k, 1);
    this.crack.setPosition(this.head.x, this.head.y).setRotation(this.head.rotation);
  }

  /**
   * The downed wreck (owner: it sits there powered down until it is revived), `k` of the way there: it sinks at the
   * knees, bends forward at the waist, head and arms hanging, its lights dim and sputtering; the jets are out. Applied
   * over the standing pose, so getting back up is the same slump played backwards.
   */
  private wreck(k: number, t: number, down: boolean, flashing: boolean): void {
    const f = this.facing ?? 'side';
    const px = this.pelvis.x;
    const py = HIP_Y - 2;
    const upper: (Img | Ctr)[] = [this.torso, this.head, this.pack, this.padN, this.padF, this.armN.root, this.armF.root];
    const sink = WRECK_SINK * k;
    for (const j of this.jets) j.setVisible(false);
    if (f === 'side') {
      // Local +x is forward (the rig is mirrored facing left): it folds the way it faces.
      const th = WRECK_LEAN * k;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      for (const o of upper) {
        const dx = o.x - px;
        const dy = o.y - py;
        o.setPosition(px + dx * c - dy * sn, py + dx * sn + dy * c + sink);
        o.rotation += th;
      }
      this.head.rotation += 0.3 * k;
      for (const a of [this.armN, this.armF]) {
        a.root.rotation = Phaser.Math.Linear(a.root.rotation, -th - 0.05, k);
        a.joint.rotation = Phaser.Math.Linear(a.joint.rotation, 0.1, k);
      }
      // Knees forward, shins back: a crouch the hips sink into.
      ([[this.legN, -0.95, 1.85], [this.legF, -0.75, 1.5]] as const).forEach(([l, thigh, shin]) => {
        l.root.rotation = Phaser.Math.Linear(l.root.rotation, thigh, k);
        l.joint.rotation = Phaser.Math.Linear(l.joint.rotation, shin, k);
        l.root.y += sink;
      });
      this.pelvis.y += sink;
    } else {
      const front = f === 'front';
      const th = 0.6 * k;
      const deep = sink * 1.4;
      for (const o of upper) {
        const h = py - o.y;
        o.y = py - h * Math.cos(th) + h * Math.sin(th) * (front ? 0.3 : 0.08) + deep;
      }
      // Slumped to one side, the head lolling further.
      const tilt = 0.2 * k;
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      for (const o of upper) {
        const dx = o.x - px;
        const dy = o.y - (py + deep);
        o.setPosition(px + dx * ct - dy * st, py + deep + dx * st + dy * ct);
        o.rotation += tilt;
      }
      this.torso.scaleY *= 1 - 0.24 * k;
      this.pack.scaleY *= 1 - (front ? 0.15 : 0.08) * k;
      if (front) this.head.y += 5 * k;
      else this.head.y += 7 * k;
      this.head.rotation += 0.3 * k;
      for (const a of [this.armN, this.armF]) {
        a.root.rotation = Phaser.Math.Linear(a.root.rotation, 0, k);
        a.joint.rotation = Phaser.Math.Linear(a.joint.rotation, 0, k);
        a.root.scaleY *= 1 - 0.12 * k;
      }
      // Knees bend towards (or away from) the camera: the thighs look shorter, the legs splay a little.
      [this.legF, this.legN].forEach((l, i) => {
        l.a.scaleY *= 1 - 0.62 * k;
        l.joint.y = CADET_LIMBS.thigh * l.a.scaleY;
        l.root.x += (i === 0 ? -3.5 : 3.5) * k;
        l.root.y += deep;
      });
      this.pelvis.y += deep;
      if (!front && k > 0.35) {
        this.root.sendToBack(this.head);
        this.root.sendToBack(this.shadow);
      }
    }
    this.crack.setPosition(this.head.x, this.head.y).setRotation(this.head.rotation);
    // Lights dim (the hit that downed it still flashes first); while it's down they sputter now and then.
    if (flashing) return;
    const sputter = down && Math.sin(t * 23) + Math.sin(t * 7.3 + 1) > 1.75 ? 0.35 : 0;
    const dark = Phaser.Math.Clamp(WRECK_DARK * k - sputter, 0, 1);
    const v = Math.round(255 - dark * 155);
    const tint = Phaser.Display.Color.GetColor(v, v, Math.min(255, v + 20));
    for (const i of this.imgs) {
      if (this.jets.includes(i) || i === this.shadow) continue;
      i.setTint(tint);
      i.setTintMode(Phaser.TintModes.MULTIPLY);
    }
  }

  /**
   * Idle routines (owner: more idles, a bit funny), one every few seconds while standing still, facing the camera:
   * look around, a big stretch, impatient foot tapping, scratching the helmet, a wave, checking an imaginary watch.
   */
  private fidget(k: number, t: number): void {
    const LEN = 4.2;
    const which = Math.floor(k / LEN) % 6;
    const u = (k % LEN) / LEN;
    const env = Phaser.Math.Clamp(Math.min(u / 0.15, (1 - u) / 0.15), 0, 1);
    const e = env * env * (3 - 2 * env);
    const R = this.armN;
    const L = this.armF;
    switch (which) {
      case 0: {
        // Look left, look right, shrug.
        const look = Math.sin(u * Math.PI * 2) * e;
        this.head.x += look * 4;
        this.head.rotation += look * 0.16;
        const shrug = Math.max(0, Math.sin((u - 0.75) * Math.PI * 4)) * (u > 0.75 ? 1 : 0) * e;
        for (const a of [R, L]) a.root.y -= shrug * 4;
        this.padN.y -= shrug * 4;
        this.padF.y -= shrug * 4;
        break;
      }
      case 1: {
        // Big stretch on tiptoes, a wobble at the top.
        const up = e;
        R.root.rotation = Phaser.Math.Linear(R.root.rotation, -2.75, up);
        L.root.rotation = Phaser.Math.Linear(L.root.rotation, 2.75, up);
        R.joint.rotation = up * 0.3;
        L.joint.rotation = -up * 0.3;
        const rise = up * 4;
        this.torso.y -= rise;
        this.torso.scaleY *= 1 + up * 0.05;
        this.head.y -= rise + up * 2;
        this.head.rotation += Math.sin(t * 3) * 0.05 * up;
        for (const a of [R, L]) a.root.y -= rise;
        this.padN.y -= rise;
        this.padF.y -= rise;
        this.pack.y -= rise;
        break;
      }
      case 2: {
        // Hands on hips, tapping a foot.
        R.root.rotation = Phaser.Math.Linear(R.root.rotation, -0.75, e);
        L.root.rotation = Phaser.Math.Linear(L.root.rotation, 0.75, e);
        R.joint.rotation = 1.9 * e;
        L.joint.rotation = -1.9 * e;
        const tap = Math.max(0, Math.sin(t * 13)) * e;
        this.legN.a.scaleY = 1 - tap * 0.35;
        this.legN.joint.y = CADET_LIMBS.thigh * this.legN.a.scaleY;
        this.head.rotation += -0.06 * e;
        break;
      }
      case 3: {
        // Scratch the helmet, puzzled head tilt.
        R.root.rotation = Phaser.Math.Linear(R.root.rotation, -2.45, e);
        R.joint.rotation = -1.5 * e + Math.sin(t * 28) * 0.18 * e;
        this.head.rotation += 0.12 * e;
        break;
      }
      case 4: {
        // Wave at the camera.
        R.root.rotation = Phaser.Math.Linear(R.root.rotation, -2.6, e);
        R.joint.rotation = Math.sin(t * 11) * 0.55 * e;
        this.head.rotation += Math.sin(t * 5.5) * 0.05 * e;
        break;
      }
      default: {
        // Check the (imaginary) watch, then a little sigh.
        L.root.rotation = Phaser.Math.Linear(L.root.rotation, 0.55, e);
        L.joint.rotation = -2.1 * e;
        this.head.rotation += -0.18 * e;
        this.head.x -= 3 * e;
        const sigh = Math.max(0, Math.sin((u - 0.6) * Math.PI * 2.5)) * (u > 0.6 ? 1 : 0) * e;
        this.torso.scaleY *= 1 - sigh * 0.04;
        this.head.y += sigh * 2;
        break;
      }
    }
  }

  /** Death: a violent jolt (0-0.5 s), then the suit bursts into parts that scatter and settle on the floor. */
  private die(pose: CadetPose): void {
    if (pose.deathKind === 'shutdown') {
      this.shutDown(pose.deadT);
      return;
    }
    if (pose.deathKind === 'burn') {
      this.burn(pose.deadT);
      return;
    }
    const t = pose.deadT;
    const dt = Phaser.Math.Clamp(t - this.lastDeadT, 0, 0.05);
    this.lastDeadT = t;
    if (t < 0.5 && !this.broken && this.fromWreck) {
      // From the wreck: the same jolt, over the slumped pose.
      if (!this.deathBase) this.captureBase();
      this.resetToBase();
      const j = Math.min(1, t / 0.5);
      this.root.x += (Math.random() - 0.5) * 6 * j;
      this.root.y += -Math.sin(j * Math.PI) * 6;
      this.armN.root.rotation += Math.sin(t * 45) * 0.7;
      this.armF.root.rotation += -Math.sin(t * 41 + 1) * 0.7;
      this.legN.root.rotation += Math.sin(t * 38) * 0.2;
      this.head.rotation += Math.sin(t * 33) * 0.18;
      this.crack.setVisible(t > 0.18 && this.facing !== 'back').setRotation(this.head.rotation);
      fill(this.imgs, t < 0.08 ? 0xffffff : Math.floor(t * 22) % 2 ? 0xff4a5a : 0xffffff);
      return;
    }
    if (t < 0.5 && !this.broken) {
      const j = Math.min(1, t / 0.5);
      this.root.x += (Math.random() - 0.5) * 6 * j;
      this.root.y += -Math.sin(j * Math.PI) * 10;
      this.armN.root.rotation = Math.sin(t * 45) * 0.9;
      this.armF.root.rotation = -Math.sin(t * 41 + 1) * 0.9;
      this.legN.root.rotation = Math.sin(t * 38) * 0.3;
      this.head.rotation = Math.sin(t * 33) * 0.18;
      this.crack.setVisible(t > 0.18 && this.facing !== 'back').setRotation(this.head.rotation);
      fill(this.imgs, t < 0.08 ? 0xffffff : Math.floor(t * 22) % 2 ? 0xff4a5a : 0xffffff);
      return;
    }
    if (!this.broken) this.breakApart();
    for (const d of this.debris) {
      d.t += dt;
      d.vy += 1100 * dt;
      d.img.x += d.vx * dt;
      d.img.y += d.vy * dt;
      d.img.rotation += d.vr * dt;
      if (d.img.y > d.ground && d.vy > 0) {
        d.img.y = d.ground;
        if (!d.bounced) {
          d.bounced = true;
          d.vy *= -0.38;
          d.vx *= 0.55;
          d.vr *= 0.5;
        } else {
          d.vy = 0;
          d.vx *= 0.8;
          d.vr *= 0.75;
        }
      }
      // Crumple: settled parts flatten a little and go dull (they stay on the floor).
      if (d.bounced && d.vy === 0) {
        const k = Phaser.Math.Clamp((d.t - 0.6) / 1.5, 0, 1);
        d.img.scaleY = d.sy * (1 - k * 0.25);
        d.img.setTint(Phaser.Display.Color.GetColor(Math.round(200 - k * 70), Math.round(205 - k * 70), Math.round(225 - k * 60)));
        d.img.setTintMode(Phaser.TintModes.MULTIPLY);
      }
    }
  }

  /** Remember every part's pose at the moment of death (first frame of a death animation). */
  private captureBase(): void {
    const objs: (Img | Ctr)[] = [this.shadow, this.torso, this.pelvis, this.head, this.crack, this.pack, this.padN, this.padF, ...this.jets,
      this.legN.root, this.legN.joint, this.legF.root, this.legF.joint, this.armN.root, this.armN.joint, this.armF.root, this.armF.joint];
    this.deathBase = objs.map((o) => ({ o, x: o.x, y: o.y, r: o.rotation, sx: o.scaleX, sy: o.scaleY }));
  }

  private resetToBase(): void {
    for (const b of this.deathBase ?? []) b.o.setPosition(b.x, b.y).setRotation(b.r).setScale(b.sx, b.sy);
  }

  /**
   * Power-down death (owner): the lights stutter, then it slowly bends forward at the waist, the way it faces, arms
   * hanging limp and knees giving a little, while its lights die down; then it stays there, dark. Side view: the upper
   * body pivots forward at the hips. Facing the camera: it bows towards you (head and shoulders drop, chest
   * foreshortened). Facing away: it bends away, the helmet sinking behind the backpack.
   */
  private shutDown(t: number): void {
    if (!this.deathBase) this.captureBase();
    this.resetToBase();
    const f = this.facing ?? 'side';
    const k = Phaser.Math.Easing.Cubic.InOut(Phaser.Math.Clamp((t - 0.25) / 1.05, 0, 1)) * (this.fromWreck ? 0.35 : 1);
    for (const j of this.jets) j.setVisible(false);
    this.crack.setVisible(false);
    const px = this.pelvis.x;
    const py = HIP_Y - 2;
    const upper: (Img | Ctr)[] = [this.torso, this.head, this.pack, this.padN, this.padF, this.armN.root, this.armF.root];
    const sag = 2.5 * k;
    if (f === 'side') {
      // Local +x is always forward (the rig is mirrored when facing left), so this bends the way it faces.
      const th = SHUTDOWN_LEAN * k;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      for (const o of upper) {
        const dx = o.x - px;
        const dy = o.y - py;
        o.setPosition(px + dx * c - dy * sn, py + dx * sn + dy * c + sag);
        o.rotation += th;
      }
      // The head droops a little further; the arms hang straight down, limp.
      this.head.rotation += 0.2 * k;
      for (const a of [this.armN, this.armF]) {
        a.root.rotation = Phaser.Math.Linear(a.root.rotation, -0.12, Math.min(1, k * 1.4));
        a.joint.rotation = Phaser.Math.Linear(a.joint.rotation, 0.05, k);
      }
      for (const l of [this.legN, this.legF]) {
        l.root.rotation = Phaser.Math.Linear(l.root.rotation, -0.1, k);
        l.joint.rotation = Phaser.Math.Linear(l.joint.rotation, 0.22, k);
        l.root.y += sag;
      }
      this.pelvis.y += sag;
    } else {
      // Bowing towards the camera (front) or away from it (back): everything above the hips drops and the chest is
      // seen shorter; the head comes forward over the chest (front) or sinks behind the backpack (back).
      const th = 0.5 * k;
      const front = f === 'front';
      for (const o of upper) {
        const h = py - o.y;
        o.y = py - h * Math.cos(th) + h * Math.sin(th) * (front ? 0.3 : 0.08) + sag;
      }
      this.torso.scaleY *= 1 - 0.22 * k;
      this.pack.scaleY *= 1 - (front ? 0.15 : 0.08) * k;
      const hs = 1 + (front ? 0.05 : -0.05) * k;
      this.head.setScale(this.head.scaleX * hs, this.head.scaleY * hs * (front ? 1 - 0.06 * k : 1));
      if (!front) this.head.y += 5 * k;
      for (const a of [this.armN, this.armF]) {
        a.root.rotation = Phaser.Math.Linear(a.root.rotation, 0, Math.min(1, k * 1.4));
        a.joint.rotation = Phaser.Math.Linear(a.joint.rotation, 0, k);
        a.root.scaleY *= 1 - 0.12 * k;
      }
      this.pelvis.y += sag;
      for (const l of [this.legN, this.legF]) l.root.y += sag;
      // Seen from behind, the helmet goes behind the backpack once it bends.
      if (!front && k > 0.35) {
        this.root.sendToBack(this.head);
        this.root.sendToBack(this.shadow);
      }
    }
    this.crack.setPosition(this.head.x, this.head.y).setRotation(this.head.rotation);
    // Lights die down: a stutter of flickers, then a slow fade to dark.
    const flick = t < 0.7 && Math.sin(t * 70) > 0.25 ? 0.4 : 0;
    let dark = Phaser.Math.Clamp(Phaser.Math.Clamp((t - 0.15) / 1.2, 0, 1) - flick, 0, 1);
    // From the wreck the lights were dim already: they only go down from there.
    if (this.fromWreck) dark = WRECK_DARK + (1 - WRECK_DARK) * Phaser.Math.Clamp((t - 0.1) / 1.1, 0, 1) - flick * 0.3;
    const v = Math.round(255 - dark * 155);
    const tint = Phaser.Display.Color.GetColor(v, v, Math.min(255, v + 20));
    for (const i of this.imgs) {
      if (this.jets.includes(i) || i === this.shadow) continue;
      i.setTint(tint);
      i.setTintMode(Phaser.TintModes.MULTIPLY);
    }
  }

  /**
   * Own-fire death (owner): it flares up, stands charred and smoking for about a second, then crumbles to ash bit by
   * bit: the figure is cut into small squares that break off from the top down, glow for a moment, and fall into a
   * growing heap at its feet.
   */
  private burn(t: number): void {
    const dt = Phaser.Math.Clamp(t - this.lastDeadT, 0, 0.05);
    this.lastDeadT = t;
    if (!this.deathBase) this.captureBase();
    for (const j of this.jets) j.setVisible(false);
    this.crack.setVisible(false);
    if (t < BURN_CRUMBLE) {
      this.resetToBase();
      if (t < BURN_FLARE) this.root.x += (Math.random() - 0.5) * 3;
      for (const i of this.imgs) {
        if (this.jets.includes(i) || i === this.shadow) continue;
        if (t < BURN_FLARE) {
          i.setTint(Math.floor(t * 30) % 2 ? 0xffa040 : 0xfff0c0);
          i.setTintMode(Phaser.TintModes.FILL);
        } else {
          // Charred black, embers glowing through here and there.
          i.setTint(Math.random() < 0.05 ? 0x8a3814 : 0x2e2622);
          i.setTintMode(Phaser.TintModes.MULTIPLY);
        }
      }
    } else if (!this.ashPieces) {
      this.disintegrate();
    }
    this.updateSmoke(t, dt);
    this.updateAsh(t, dt);
  }

  private updateSmoke(t: number, dt: number): void {
    const crumbling = !!this.ashPieces;
    this.smokeAcc += dt * (crumbling ? 7 : t < BURN_FLARE ? 4 : 12);
    const x0 = crumbling ? this.ashX : this.root.x;
    const y0 = crumbling ? this.ashY - 12 : this.root.y - 50;
    while (this.smokeAcc >= 1) {
      this.smokeAcc -= 1;
      if (t > 3) continue;
      const img = this.scene.add.image(x0 + (Math.random() - 0.5) * (crumbling ? 40 : 34), y0 - Math.random() * (crumbling ? 16 : 50), 'smoke')
        .setDepth(this.root.depth + 2).setScale(0.3 + Math.random() * 0.3).setAlpha(0.6);
      this.smoke.push({ img, vx: (Math.random() - 0.5) * 18, vy: -38 - Math.random() * 40, t: 0 });
    }
    for (const p of this.smoke) {
      p.t += dt;
      p.img.x += p.vx * dt;
      p.img.y += p.vy * dt;
      p.img.setScale(p.img.scale + dt * 0.55).setAlpha(Math.max(0, 0.6 - p.t * 0.5));
    }
    this.smoke = this.smoke.filter((p) => {
      if (p.img.alpha > 0.01) return true;
      p.img.destroy();
      return false;
    });
  }

  /**
   * Cuts the charred cadet into ASH_CELL-sized squares: draws every visible part, with its exact on-screen transform,
   * into a canvas, darkens it, and makes one image per square that has anything in it.
   */
  private disintegrate(): void {
    const scene = this.scene;
    this.ashX = this.root.x;
    this.ashY = this.root.y;
    this.ashPieces = [];
    const W = 200;
    const H = 260;
    const ox = Math.round(this.root.x - W / 2);
    const oy = Math.round(this.root.y - H + 40);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.root.setVisible(false);
      return;
    }
    const draw = (o: Phaser.GameObjects.GameObject): void => {
      if (o instanceof Phaser.GameObjects.Container) {
        if (o.visible) for (const c of o.list) draw(c);
        return;
      }
      if (!(o instanceof Phaser.GameObjects.Image) || !o.visible || o.alpha <= 0) return;
      if (o === this.shadow || o === this.crack || this.jets.includes(o)) return;
      const m = o.getWorldTransformMatrix();
      const fr = o.frame;
      ctx.setTransform(m.a, m.b, m.c, m.d, m.tx - ox, m.ty - oy);
      ctx.globalAlpha = o.alpha;
      ctx.drawImage(fr.source.image as CanvasImageSource, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight,
        -o.displayOriginX, -o.displayOriginY, fr.cutWidth, fr.cutHeight);
    };
    draw(this.root);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    // Charred: dark over everything drawn, with a few embers still glowing in it.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(40, 32, 29, 0.93)';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 46; i++) {
      ctx.fillStyle = `rgba(255, ${Math.round(110 + Math.random() * 90)}, 40, ${(0.45 + Math.random() * 0.5).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(W / 2 + (Math.random() - 0.5) * 80, H - 40 - Math.random() * 150, 0.8 + Math.random() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    const data = ctx.getImageData(0, 0, W, H).data;
    const cells: { gx: number; gy: number }[] = [];
    let top = H;
    let bottom = 0;
    for (let gy = 0; gy < H; gy += ASH_CELL) {
      for (let gx = 0; gx < W; gx += ASH_CELL) {
        let n = 0;
        for (let y = gy; y < Math.min(H, gy + ASH_CELL); y++) for (let x = gx; x < Math.min(W, gx + ASH_CELL); x++) if (data[(y * W + x) * 4 + 3]! > 70) n++;
        if (n < 4) continue;
        cells.push({ gx, gy });
        top = Math.min(top, gy);
        bottom = Math.max(bottom, gy + ASH_CELL);
      }
    }
    const key = `cadet_ash_${++CadetRig.ashSeq}`;
    const tex = scene.textures.addCanvas(key, canvas);
    if (!tex) {
      this.root.setVisible(false);
      return;
    }
    this.ashKey = key;
    const span = Math.max(1, bottom - top);
    const depth = this.root.depth;
    cells.forEach((c, i) => {
      tex.add(`p${i}`, 0, c.gx, c.gy, ASH_CELL, ASH_CELL);
      const x = ox + c.gx + ASH_CELL / 2;
      const y = oy + c.gy + ASH_CELL / 2;
      const img = scene.add.image(x, y, key, `p${i}`).setDepth(depth + 0.5);
      // Height on the figure: 1 at the top of the helmet, 0 at the feet. The top lets go first.
      const h = (bottom - (c.gy + ASH_CELL / 2)) / span;
      this.ashPieces!.push({
        img, delay: 0.03 + (1 - h) * 0.6 + Math.random() * 0.24, t: 0, vx: 0, vy: 0, vr: 0, y0: y,
        ground: this.ashY - 3 - Math.random() * 4, loose: false, landed: -1, glow: Math.random() < 0.5,
      });
    });
    this.ash = scene.add.graphics().setDepth(depth + 0.4);
    this.root.setVisible(false);
  }

  private updateAsh(t: number, dt: number): void {
    const pieces = this.ashPieces;
    if (!pieces) return;
    const ashCol = (k: number) => Phaser.Display.Color.GetColor(Math.round(44 + 96 * k), Math.round(36 + 92 * k), Math.round(32 + 90 * k));
    for (const pc of pieces) {
      if (pc.landed >= 0) {
        // Settled into the heap: fades into it.
        pc.landed += dt;
        pc.img.setAlpha(Math.max(0, 1 - pc.landed / 0.3));
        continue;
      }
      pc.t += dt;
      if (pc.t < pc.delay) {
        // Just before it breaks off, its edge glows like a cooling ember.
        if (pc.glow && pc.delay - pc.t < 0.08) {
          pc.img.setTint(0x40180a);
          pc.img.setTintMode(Phaser.TintModes.ADD);
        }
        continue;
      }
      if (!pc.loose) {
        pc.loose = true;
        // Drifts in towards the heap as it falls.
        pc.vx = (this.ashX - pc.img.x) * 1.1 + (Math.random() - 0.5) * 34;
        pc.vy = -12 - Math.random() * 26;
        pc.vr = (Math.random() - 0.5) * 7;
      }
      pc.vy += 950 * dt;
      pc.img.x += pc.vx * dt;
      pc.img.y += pc.vy * dt;
      pc.img.rotation += pc.vr * dt;
      const k = Phaser.Math.Clamp((pc.img.y - pc.y0) / Math.max(10, pc.ground - pc.y0), 0, 1);
      pc.img.setTint(ashCol(k));
      pc.img.setTintMode(Phaser.TintModes.FILL);
      pc.img.setScale(1 - 0.4 * k);
      if (pc.img.y >= pc.ground) {
        pc.img.y = pc.ground;
        pc.landed = 0;
        this.ashLanded++;
      }
    }
    // The heap grows as the ash lands.
    const g = this.ash;
    if (g) {
      const f = Phaser.Math.Clamp(this.ashLanded / Math.max(1, pieces.length), 0, 1);
      const e = Math.sqrt(f);
      const x = this.ashX;
      const y = this.ashY;
      g.clear();
      g.fillStyle(0x0e0c0b, 0.55).fillEllipse(x, y + 1, 30 + 44 * e, 8 + 10 * e);
      g.fillStyle(0x2b2725, 1).fillEllipse(x, y - 2 * e, 20 + 38 * e, 6 + 13 * e);
      g.fillStyle(0x4a4542, 1).fillEllipse(x - 2, y - 5 * e, 12 + 26 * e, 4 + 9 * e);
      g.fillStyle(0x6e6864, 1).fillEllipse(x - 5, y - 7 * e, 5 + 12 * e, 2 + 4 * e);
      // Embers dying out in the heap.
      for (let i = 0; i < 6; i++) {
        const a = Math.max(0, 1 - Math.max(0, t - BURN_CRUMBLE - 0.6) * 0.45) * (0.45 + 0.55 * Math.sin(t * (7 + i) + i * 2)) * e;
        if (a > 0.02) g.fillStyle(0xff7a2a, a).fillCircle(x - 15 * e + i * 6 * e, y - 3 * e + (i % 2) * 3 * e - 1, 1.6 + e);
      }
    }
    // Once every piece has settled, the squares and their texture can go.
    if (pieces.length && pieces.every((pc) => pc.landed > 0.3)) {
      for (const pc of pieces) pc.img.destroy();
      pieces.length = 0;
      this.dropAshTexture();
    }
  }

  private dropAshTexture(): void {
    if (this.ashKey && this.scene.textures.exists(this.ashKey)) this.scene.textures.remove(this.ashKey);
    this.ashKey = null;
  }

  private breakApart(): void {
    this.broken = true;
    const scene = this.scene;
    const cx = this.root.x;
    const ground = this.root.y;
    const depth = this.root.depth;
    fill(this.imgs, null);
    for (const img of this.imgs) {
      if (!img.visible || img === this.shadow || this.jets.includes(img) || img === this.crack) continue;
      const m = img.getWorldTransformMatrix();
      img.parentContainer?.remove(img);
      scene.add.existing(img);
      img.setPosition(m.tx, m.ty).setScale(m.scaleX, m.scaleY).setRotation(m.rotation).setDepth(depth + 1);
      const dx = m.tx - cx;
      const big = img === this.head || img === this.torso || img === this.pack;
      const sp = big ? 120 + Math.random() * 90 : 170 + Math.random() * 200;
      const ang = -Math.PI / 2 + Phaser.Math.Clamp(dx / 30, -1, 1) * 0.9 + (Math.random() - 0.5) * 0.9;
      this.debris.push({
        img, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - (big ? 60 : 0), vr: (Math.random() - 0.5) * (big ? 8 : 16),
        ground: ground + (Math.random() - 0.4) * 26, bounced: false, t: 0, sy: m.scaleY,
      });
    }
    // Loose bolts and bent plates.
    for (let k = 0; k < 12; k++) {
      const img = scene.add.image(cx + (Math.random() - 0.5) * 30, ground - 40 - Math.random() * 30, `${this.prefix}_${k % 3 ? 'bolt' : 'shard'}`)
        .setDepth(depth + 1).setScale(this.base);
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
      const sp = 180 + Math.random() * 260;
      this.debris.push({
        img, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vr: (Math.random() - 0.5) * 24, ground: ground + (Math.random() - 0.4) * 34,
        bounced: false, t: 0, sy: this.base,
      });
    }
    this.root.setVisible(false);
  }

  /** Fades the broken-off pieces (used by the void bots' evil twins, whose remains don't stay). */
  fadeDebris(alpha: number): void {
    for (const d of this.debris) d.img.setAlpha(alpha);
  }

  destroy(): void {
    for (const d of this.debris) d.img.destroy();
    for (const p of this.smoke) p.img.destroy();
    for (const pc of this.ashPieces ?? []) pc.img.destroy();
    this.ash?.destroy();
    this.dropAshTexture();
    this.root.destroy();
  }
}
