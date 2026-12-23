// The Void Reaper's rig: a hooded void-machine floating over the floor, a great scythe in its claw. Drawn from the
// front (the skull mask burning in its cowl, the ribcage round its void core, the robe open onto the stars), the back
// (cowl crest and vent, spine, reactor) and the side (mirrored for left), turning at once like a cadet. Its hem's
// strips sway and trail, void motes sink off it, its arms reach by IK for the scythe's grip.
// Teleports: it collapses into a rift in the floor and rises out of another. Raising the scythe it lifts it high, the
// edge burning brighter, the free claw spread; the swing spins it right round (turning through its views as it goes,
// the scythe orbiting in depth inside a blurred arc of light). Behind the cadet it winds up and cuts (a slash of light
// on them). Stunned it slumps, its scythe planted, its light guttering. Enraged its eyes and veins burn crimson, its
// jaw hangs open and void fire licks off its cowl. Dying it cracks, drops its scythe and dissolves into the dark.
import Phaser from 'phaser';
import { REAPER } from '../../../core/bossBrains2';
import type { Dir } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { RP } from '../../art/bossArt/reaper';
import { BossLook, type Box, clamp01, FOOT_Y, type Img, lerp, smooth, T, type View } from './look';

const VIOLET = 0xb56bff;
const EYE = 0xd8a8ff;
const CRIMSON = 0xff2f62;
const HOT = 0xf4e8ff;
/** The neck: the head's pivot. */
const NECK = -215;
/** The swing: the orbit's radius (the blade's arc), its height on the body and its squash (the floor's tilt). */
const ARC_R = 205;
const ARC_Y = -150;
const ARC_SQ = 0.55;
const SWING = 0.45;
const CUT_AT = REAPER.reap.cut;
const REAP = CUT_AT + REAPER.reap.down;

interface Pt {
  x: number;
  y: number;
}

interface Arm {
  sh: Pt;
  upper: Img;
  fore: Img;
  claw: Img;
  /** Which way its elbow bends (1: clockwise of the reach). */
  bend: number;
}

/** One drawn view's parts. */
interface RView {
  box: Box;
  tats: Img[];
  tatX: readonly number[];
  robe: Img;
  veins: Img;
  /** Its lights: the core (front), the reactor and the vent (back), the core's edge (side). */
  lights: Img[];
  core: Img | null;
  head: Box;
  eyes: Img[];
  eyeAt: Pt[];
  jaw: Img | null;
  mouth: Img | null;
  cracks: Img | null;
  /** 0 holds the scythe. */
  arms: [Arm, Arm];
  sbox: Box;
  scythe: Img;
  edge: Img;
  robeKey: string;
  hoodKey: string;
}

/** The scythe and the free claw: the grip, the scythe's tilt, the free hand. */
interface Pose {
  gx: number;
  gy: number;
  rs: number;
  hx: number;
  hy: number;
}

export class ReaperLook extends BossLook {
  private auraBox!: Box;
  private aura!: Img;
  private sweepBack!: Box;
  private sweepFront!: Box;
  private sweep: { scythe: Img; edge: Img }[] = [];
  private rig!: Box;
  private views!: Record<View, RView>;
  private orbit: Img[] = [];
  private cur: Pose = { gx: 0, gy: 0, rs: 0, hx: 0, hy: 0 };
  private tpTotal = 0.35;
  private slump = 0;
  private jawOpen = 0;
  private swingA0: number | null = null;
  private slashed = false;
  private imploded = false;
  private moteT = 0;

  constructor(scene: Phaser.Scene, b: BossState) {
    super(scene, b, 2.3);
  }

  protected build(): void {
    this.blush = false;
    this.auraBox = this.box();
    this.aura = this.glow(this.auraBox, VIOLET, 3, 'bre_glow').setPosition(0, -200).setAlpha(0.3);
    this.sweepBack = this.box();
    this.sweep.push(this.sweepImgs(this.sweepBack));
    this.rig = this.box();
    const front = this.buildFront();
    const back = this.buildBack();
    const side = this.buildSide();
    this.views = { front, back, side };
    this.sweepFront = this.box();
    this.sweep.push(this.sweepImgs(this.sweepFront));
    for (let k = 0; k < 3; k++) this.orbit.push(this.part('bre_eye', this.root, false).setBlendMode(Phaser.BlendModes.ADD).setVisible(false));
  }

  private sweepImgs(box: Box): { scythe: Img; edge: Img } {
    box.setScale(1, ARC_SQ).setVisible(false);
    const scythe = this.part('bre_scythe', box);
    const edge = this.lit(box, 'bre_edge', VIOLET);
    return { scythe, edge };
  }

  /** An additive glow from a painted part (keeping its pivot), coloured by the rig. */
  private lit(parent: Box, key: string, tint: number): Img {
    return this.part(key, parent, false).setBlendMode(Phaser.BlendModes.ADD).setTint(tint);
  }

  private arm(box: Box, sh: Pt, bend: number): Arm {
    const upper = this.part('bre_upper', box).setPosition(sh.x, sh.y);
    const fore = this.part('bre_fore', box);
    const claw = this.part('bre_claw', box);
    return { sh, upper, fore, claw, bend };
  }

  private scytheBox(box: Box, blade: number): { sbox: Box; scythe: Img; edge: Img } {
    const sbox = this.box(box);
    const scythe = this.part('bre_scythe', sbox).setScale(blade, 1);
    const edge = this.lit(sbox, 'bre_edge', VIOLET).setScale(blade, 1);
    return { sbox, scythe, edge };
  }

  private tatters(box: Box, xs: readonly number[]): Img[] {
    const len = [1.3, 1.05, 1.4, 1.1, 1.25];
    return xs.map((x, i) => this.part('bre_tat', box).setPosition(x, RP.hemY + (i % 2) * 4).setScale(i % 2 ? 0.9 : 1.05, len[i % len.length]!));
  }

  /** From the front: the mask burning in its cowl, the core in its ribs, the scythe at its left, blade over its head. */
  private buildFront(): RView {
    const box = this.box(this.rig);
    const tats = this.tatters(box, RP.hemF);
    const robe = this.part('bre_robeF', box);
    const veins = this.lit(box, 'bre_veinsF', CRIMSON).setAlpha(0);
    const coreGlow = this.glow(box, VIOLET, 0.7, 'bre_glow').setPosition(RP.core.x, RP.core.y);
    const core = this.part('bre_core', box, false).setPosition(RP.core.x, RP.core.y);
    const arm2 = this.arm(box, RP.shF[1]!, -1);
    const s = this.scytheBox(box, 1);
    const arm1 = this.arm(box, RP.shF[0]!, 1);
    this.part('bre_paulF', box).setPosition(RP.shF[0]!.x, RP.shF[0]!.y);
    this.part('bre_paulF', box).setPosition(RP.shF[1]!.x, RP.shF[1]!.y).setScale(-1, 1);
    const head = this.box(box, 0, NECK);
    this.part('bre_hoodF', head).setPosition(0, -NECK);
    const mouth = this.glow(head, CRIMSON, 0.35, 'bre_glow').setPosition(RP.jawF.x, RP.jawF.y - NECK + 6).setAlpha(0);
    const jaw = this.part('bre_jawF', head).setPosition(RP.jawF.x, RP.jawF.y - NECK);
    this.part('bre_maskF', head).setPosition(0, -NECK);
    const cracks = this.part('bre_cracks', head, false).setPosition(0, -NECK).setAlpha(0);
    const eyeAt = RP.eyesF.map((e) => ({ x: e.x, y: e.y - NECK }));
    const eyes = eyeAt.map((e, i) => this.lit(head, 'bre_eye', EYE).setPosition(e.x, e.y).setScale(i ? -1 : 1, 1));
    return {
      box, tats, tatX: RP.hemF, robe, veins, lights: [coreGlow], core, head, eyes, eyeAt, jaw, mouth, cracks, arms: [arm1, arm2],
      ...s, robeKey: 'bre_robeF', hoodKey: 'bre_hoodF',
    };
  }

  /** From behind: the scythe beyond it, the spine and reactor, the cowl's crest with its vent. */
  private buildBack(): RView {
    const box = this.box(this.rig);
    const s = this.scytheBox(box, -1);
    const arm1 = this.arm(box, { x: -RP.shF[0]!.x, y: RP.shF[0]!.y }, -1);
    const arm2 = this.arm(box, { x: -RP.shF[1]!.x, y: RP.shF[1]!.y }, 1);
    const tats = this.tatters(box, RP.hemF);
    const robe = this.part('bre_robeB', box);
    const veins = this.lit(box, 'bre_veinsB', CRIMSON).setAlpha(0);
    const reactor = this.glow(box, VIOLET, 0.7, 'bre_glow').setPosition(RP.reactor.x, RP.reactor.y);
    const core = this.part('bre_core', box, false).setPosition(RP.reactor.x, RP.reactor.y).setScale(1.2);
    this.part('bre_paulB', box).setPosition(-RP.shF[0]!.x, RP.shF[0]!.y).setScale(-1, 1);
    this.part('bre_paulB', box).setPosition(-RP.shF[1]!.x, RP.shF[1]!.y);
    const head = this.box(box, 0, NECK);
    this.part('bre_hoodB', head).setPosition(0, -NECK);
    const vent = this.lit(head, 'bre_eye', VIOLET).setPosition(RP.vent.x, RP.vent.y - NECK).setRotation(Math.PI / 2).setScale(1.6, 0.7);
    return {
      box, tats, tatX: RP.hemF, robe, veins, lights: [reactor, vent], core, head, eyes: [], eyeAt: [], jaw: null, mouth: null, cracks: null,
      arms: [arm1, arm2], ...s, robeKey: 'bre_robeB', hoodKey: 'bre_hoodB',
    };
  }

  /** In profile (facing +x): the far arm behind, the scythe held out in front, the mask's profile in the cowl. */
  private buildSide(): RView {
    const box = this.box(this.rig);
    const arm2 = this.arm(box, RP.shS[1]!, -1);
    const tats = this.tatters(box, RP.hemS);
    const robe = this.part('bre_robeS', box);
    const veins = this.lit(box, 'bre_veinsS', CRIMSON).setAlpha(0);
    const coreGlow = this.glow(box, VIOLET, 0.4, 'bre_glow').setPosition(46, RP.core.y);
    const head = this.box(box, 0, NECK);
    this.part('bre_hoodS', head).setPosition(0, -NECK);
    const mouth = this.glow(head, CRIMSON, 0.3, 'bre_glow').setPosition(RP.jawS.x + 12, RP.jawS.y - NECK + 6).setAlpha(0);
    const jaw = this.part('bre_jawS', head).setPosition(RP.jawS.x, RP.jawS.y - NECK);
    this.part('bre_maskS', head).setPosition(0, -NECK);
    const eyeAt = [{ x: RP.eyeS.x, y: RP.eyeS.y - NECK }];
    const eyes = eyeAt.map((e) => this.lit(head, 'bre_eye', EYE).setPosition(e.x, e.y).setScale(0.8, 1));
    // The near arm and its scythe are nearer us than the cowl.
    const s = this.scytheBox(box, 1);
    const arm1 = this.arm(box, RP.shS[0]!, -1);
    this.part('bre_paulS', box).setPosition(RP.shS[0]!.x - 10, RP.shS[0]!.y + 4).setScale(0.92);
    return {
      box, tats, tatX: RP.hemS, robe, veins, lights: [coreGlow], core: null, head, eyes, eyeAt, jaw, mouth, cracks: null,
      arms: [arm1, arm2], ...s, robeKey: 'bre_robeS', hoodKey: 'bre_hoodS',
    };
  }

  /** Two-bone IK: the shoulder to the hand at (px, py). */
  private reach(a: Arm, px: number, py: number, handRot?: number): void {
    const L1 = RP.upper;
    const L2 = RP.fore;
    const dx = px - a.sh.x;
    const dy = py - a.sh.y;
    const d = Math.max(12, Math.min(L1 + L2 - 0.5, Math.hypot(dx, dy)));
    const base = Math.atan2(dy, dx);
    const c = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
    const a1 = base - a.bend * Math.acos(c);
    const ex = a.sh.x + Math.cos(a1) * L1;
    const ey = a.sh.y + Math.sin(a1) * L1;
    const a2 = Math.atan2(py - ey, px - ex);
    const hx = ex + Math.cos(a2) * L2;
    const hy = ey + Math.sin(a2) * L2;
    a.upper.setPosition(a.sh.x, a.sh.y).setRotation(a1);
    a.fore.setPosition(ex, ey).setRotation(a2);
    a.claw.setPosition(hx, hy).setRotation(handRot ?? a2);
  }

  /** The swing's angle (screen space, 0 = right, clockwise), or null. */
  private swingAngle(b: BossState): number | null {
    if (b.action !== 'swing' || b.dead) return null;
    if (this.swingA0 === null) this.swingA0 = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][this.dir]!;
    const k = clamp01(1 - b.timer / SWING);
    return this.swingA0 + Math.PI * 2 * (0.25 * k + 0.75 * smooth(k));
  }

  /** Spinning, it faces its blade: a real turn through its views as the scythe goes round. */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    const a = this.swingAngle(b);
    if (a === null) {
      this.swingA0 = null;
      return super.forcedFacing(b, w);
    }
    const c = Math.cos(a);
    const s = Math.sin(a);
    return Math.abs(c) >= Math.abs(s) ? (c >= 0 ? 1 : 3) : s >= 0 ? 2 : 0;
  }

  /** Where the scythe and the free claw want to be, in the front view's or the side view's terms. */
  private target(b: BossState, side: boolean, time: number, raiseK: number): Pose {
    const act = b.action;
    const sway = Math.sin(time * 1.6) * 0.05;
    const idle: Pose = side
      ? { gx: 64, gy: -124 + Math.sin(time * 2.2) * 3, rs: 0.12 + sway, hx: -24 + Math.sin(time * 1.7) * 6, hy: -106 }
      : { gx: 104, gy: -134 + Math.sin(time * 2.2) * 3, rs: -0.2 + sway, hx: -94 + Math.sin(time * 1.7) * 5, hy: -108 };
    const raised: Pose = side
      ? { gx: -26, gy: -246, rs: -1.05, hx: 48, hy: -190 }
      : { gx: 112, gy: -228, rs: -0.35, hx: -136, hy: -252 };
    if (b.dead) return idle;
    if (act === 'raise') {
      const p = { ...raised };
      // Trembling with the strain as the edge charges.
      p.gx += Math.sin(time * 47) * 2.5 * raiseK;
      p.rs += Math.sin(time * 31) * 0.02 * raiseK;
      return p;
    }
    if (act === 'reap') {
      const t = REAP - b.timer;
      if (t < CUT_AT) return raised;
      return side ? { gx: 74, gy: -168, rs: 1.9, hx: 40, hy: -150 } : { gx: -40, gy: -150, rs: 2.3, hx: -120, hy: -200 };
    }
    if (act === 'stun') return side ? { gx: 78, gy: -92, rs: 0.5, hx: -18, hy: -96 } : { gx: 104, gy: -94, rs: 0.42, hx: -90, hy: -92 };
    return idle;
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const act = b.action;
    const rage = b.enraged && !b.dead;
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;
    const flip = this.faceFlip;
    const vw = this.faceView;
    const v = this.views[vw];
    if (this.turned) for (const k of ['front', 'back', 'side'] as const) this.views[k].box.setVisible(k === vw);

    // --- Teleports: collapsing into a rift, rising out of one.
    if (this.began(b, 'tpOut') || this.began(b, 'tpIn')) {
      this.tpTotal = Math.max(0.1, b.timer + dt);
      this.puff('bre_rift', 0, -6, { life: this.tpTotal + 0.25, s0: 0.35, s1: 1.25, alpha: 0.95, rot: 0, world: true });
      if (act === 'tpOut') this.afterimage(v, vw, flip);
    }
    const tping = act === 'tpOut' || act === 'tpIn';
    const tpK = tping ? clamp01(this.inAction(time) / this.tpTotal) : 0;
    const gone = act === 'tpOut' ? tpK * tpK : act === 'tpIn' ? (1 - tpK) * (1 - tpK) : 0;
    if (act === 'tpOut') this.fade = Math.pow(1 - tpK, 1.5);
    else if (act === 'tpIn') this.fade = smooth(tpK);
    if (tping && Math.random() < 0.7) {
      // Motes drawn into the rift going, flung out of it arriving.
      const a = Math.random() * Math.PI * 2;
      const r = 90 + Math.random() * 60;
      const out = act === 'tpIn';
      this.puff('bre_mote', Math.cos(a) * (out ? 20 : r), -10 + Math.sin(a) * (out ? 8 : r * 0.4), {
        vx: Math.cos(a) * (out ? 300 : -300), vy: Math.sin(a) * (out ? 120 : -120), drag: 2, life: 0.35, s0: 0.9, s1: 0.3, alpha: 0.9, rot: 0, world: true,
      });
    }

    // --- The body: floating, bobbing, leaning into its glide; slumped stunned; shuddering as it dies.
    this.slump = lerp(this.slump, act === 'stun' ? 1 : 0, Math.min(1, dt * 5));
    const bob = Math.sin(time * 2.2) * 7 * (1 - this.slump * 0.8);
    const speed = Math.hypot(this.vel.x, this.vel.y);
    const lean = Math.max(-1, Math.min(1, this.vel.x / 200));
    const shudder = b.dead && dk < 0.7 ? (Math.random() - 0.5) * 10 : 0;
    const rx = Math.sin(time * 70) * 12 * gone + shudder;
    const ry = bob + this.slump * 24 + gone * 34 + dk * 26;
    const sx = 1 - 0.72 * gone;
    const sy = 1 + 0.3 * gone;
    const rr = lean * 0.07 + this.slump * 0.04 * flip;
    this.rig.setPosition(rx, ry).setScale(sx, sy).setRotation(rr);
    v.box.setScale(flip, 1);
    this.shadow.setPosition(0, 4).setScale(2.3 - bob * 0.015, 1).setAlpha(0.42);
    const c0 = Math.cos(rr);
    const s0 = Math.sin(rr);
    /** A point in the view's space (before the mirror), in the root's. */
    const toRoot = (x: number, y: number): Pt => {
      const qx = flip * x * sx;
      const qy = y * sy;
      return { x: rx + qx * c0 - qy * s0, y: ry + qx * s0 + qy * c0 };
    };

    // --- The head: drooping stunned, sagging as it dies.
    v.head.setPosition(0, NECK + this.slump * 12 + Math.sin(time * 2.2 - 0.6) * 1.5).setRotation(this.slump * 0.12 + (b.dead ? dk * 0.25 : 0));

    // --- The hem: its strips swaying, trailing back as it glides; limp stunned; fluttering enraged.
    const fwd = Math.min(1, speed / 180);
    for (let i = 0; i < v.tats.length; i++) {
      const fl = Math.sin(time * (rage ? 5.2 : 2.6) + i * 1.3) * (0.12 + fwd * 0.08 + (rage ? 0.08 : 0)) * (1 - this.slump * 0.75);
      const trail = vw === 'side' ? fwd * 0.45 : -lean * flip * 0.3;
      v.tats[i]!.setRotation(fl + trail);
    }

    // --- Lights: eyes, core, reactor, vent. Violet; crimson enraged; flaring as it raises; guttering stunned or dying.
    const raiseK = act === 'raise' ? clamp01(this.inAction(time) / 1) : 0;
    const pulse = 0.5 + 0.5 * Math.sin(time * (rage ? 7 : 3));
    const gutter = act === 'stun' ? (Math.random() < 0.25 ? 0.15 : 0.6 + Math.random() * 0.4) : 1;
    const dying = b.dead ? clamp01(1 - dk * 2.2) * (Math.random() < 0.3 ? 0.3 : 1) : 1;
    const lightA = gutter * dying;
    const eyeTint = rage ? CRIMSON : raiseK > 0.6 || (act === 'reap' && REAP - b.timer > CUT_AT) ? HOT : EYE;
    for (let i = 0; i < v.eyes.length; i++) {
      const e = v.eyes[i]!;
      const s = 1 + pulse * 0.12 + raiseK * 0.5 + (rage ? 0.25 : 0);
      e.setTint(eyeTint).setAlpha(lightA).setScale((i && vw === 'front' ? -1 : 1) * s * (vw === 'side' ? 0.8 : 1), s);
    }
    for (const g of v.lights) g.setTint(rage ? CRIMSON : VIOLET).setAlpha((0.55 + pulse * 0.35 + raiseK * 0.3) * lightA);
    if (v.lights[0]) v.lights[0].setScale(0.6 + pulse * 0.15 + raiseK * 0.4 + (rage ? 0.2 : 0));
    v.core?.setTint(rage ? 0xffb0c4 : 0xe6d4ff).setAlpha(lightA).setScale((vw === 'back' ? 1.2 : 1) * (0.9 + pulse * 0.15));
    this.aura.setTint(rage ? CRIMSON : VIOLET).setScale(2.8 + pulse * 0.25 + raiseK * 0.8).setAlpha((0.22 + pulse * 0.08 + raiseK * 0.25 + (rage ? 0.12 : 0)) * (1 - dk));
    this.auraBox.setPosition(rx, ry);
    v.veins.setAlpha(rage ? 0.5 + 0.4 * Math.sin(time * 5) : 0);
    // A hungry jaw: hanging open enraged, gaping as it raises and cuts.
    const jawWant = rage ? 0.55 + 0.45 * Math.abs(Math.sin(time * 4)) : raiseK * 0.6 + (act === 'reap' ? 1 : 0);
    this.jawOpen = lerp(this.jawOpen, b.dead ? 1 : jawWant, Math.min(1, dt * 10));
    if (v.jaw) {
      if (vw === 'front') v.jaw.setY(RP.jawF.y - NECK + this.jawOpen * 8);
      else v.jaw.setRotation(this.jawOpen * 0.4);
    }
    v.mouth?.setAlpha(this.jawOpen * (rage ? 1 : 0.6) * lightA).setTint(rage ? CRIMSON : VIOLET);
    v.cracks?.setAlpha(b.dead ? clamp01(dk * 3) : act === 'stun' ? 0.5 : 0);

    // --- The scythe and the arms.
    const side = vw === 'side';
    const mir = vw === 'back' ? -1 : 1;
    const t0 = this.target(b, side, time, raiseK);
    const want: Pose = { gx: t0.gx * mir, gy: t0.gy, rs: t0.rs * mir, hx: t0.hx * mir, hy: t0.hy };
    const rate = act === 'reap' ? 24 : act === 'raise' ? 9 : 7;
    if (this.turned) this.cur = { ...want };
    else {
      const k = Math.min(1, dt * rate);
      this.cur.gx = lerp(this.cur.gx, want.gx, k);
      this.cur.gy = lerp(this.cur.gy, want.gy, k);
      this.cur.rs = lerp(this.cur.rs, want.rs, k);
      this.cur.hx = lerp(this.cur.hx, want.hx, k);
      this.cur.hy = lerp(this.cur.hy, want.hy, k);
    }
    const p = this.cur;
    const gx = p.gx;
    let gy = p.gy;
    let rs = p.rs;
    if (b.dead) {
      // It lets go: the scythe topples and falls.
      const f = smooth(dk * 1.6);
      rs += f * 1.5 * (vw === 'back' ? -1 : 1);
      gy += f * f * 90;
    }
    const swingA = this.swingAngle(b);
    const spinning = swingA !== null;
    v.sbox.setVisible(!spinning).setPosition(gx, gy).setRotation(rs);
    const edgeA = (rage ? 0.6 : 0.25) + raiseK * 0.75 + (act === 'reap' ? 0.7 : 0);
    const flick = 0.85 + Math.sin(time * 40) * 0.15;
    const edgeTint = rage ? CRIMSON : raiseK > 0.5 || act === 'reap' ? HOT : VIOLET;
    v.edge.setAlpha(clamp01(edgeA) * flick * dying).setTint(edgeTint);
    if (spinning) {
      const h = side ? [{ x: 74, y: -160 }, { x: 62, y: -150 }] : [{ x: 26, y: -150 }, { x: -26, y: -150 }];
      this.reach(v.arms[0], h[0]!.x, h[0]!.y);
      this.reach(v.arms[1], h[1]!.x, h[1]!.y);
    } else {
      this.reach(v.arms[0], gx, gy);
      this.reach(v.arms[1], p.hx, p.hy);
    }

    // --- Raising: the edge burning brighter, sparks and motes drawn into the blade.
    const bladeAt = (u: number): Pt => {
      const blade = vw === 'back' ? -1 : 1;
      const lx = blade * RP.bladeTip.x * u;
      const ly = -RP.shaftUp + 10 + u * u * 70;
      const cr = Math.cos(rs);
      const sr = Math.sin(rs);
      return toRoot(gx + lx * cr - ly * sr, gy + lx * sr + ly * cr);
    };
    if ((act === 'raise' || rage) && !spinning && Math.random() < (act === 'raise' ? 0.4 + raiseK * 0.5 : 0.2)) {
      const e = bladeAt(0.2 + Math.random() * 0.8);
      const a = Math.random() * Math.PI * 2;
      const r = 50 + Math.random() * 40;
      this.puff('spark', e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, { vx: -Math.cos(a) * r * 5, vy: -Math.sin(a) * r * 5, life: 0.2, s0: 0.45, s1: 0.1, alpha: 1, add: true, tint: rage ? CRIMSON : Math.random() < 0.5 ? VIOLET : HOT });
    }

    // --- The swing: the scythe orbiting it in depth, a blurred arc of light behind the blade.
    for (const [i, s] of this.sweep.entries()) {
      const box = i === 0 ? this.sweepBack : this.sweepFront;
      if (swingA === null) {
        box.setVisible(false);
        continue;
      }
      const near = Math.sin(swingA) >= 0;
      box.setVisible(near === (i === 1)).setPosition(rx, ry + ARC_Y);
      for (const img of [s.scythe, s.edge]) img.setPosition(Math.cos(swingA) * 18, Math.sin(swingA) * 18).setRotation(swingA + Math.PI / 2);
      s.edge.setAlpha(1).setTint(rage ? CRIMSON : HOT);
    }
    if (swingA !== null && this.swingA0 !== null) {
      const n = 26;
      for (let j = 0; j < n; j++) {
        const a1 = swingA - j * 0.12;
        const a2 = a1 - 0.12;
        if (a2 < this.swingA0) break;
        const fa = 1 - j / n;
        const g = Math.sin((a1 + a2) / 2) >= 0 ? this.gfx : this.under;
        const P = (a: number, r: number) => ({ x: rx + Math.cos(a) * r, y: ry + ARC_Y + Math.sin(a) * r * ARC_SQ });
        // The swept disc, blurred: a wedge of light from the blade's root out to its edge.
        const w1 = P(a1, ARC_R * 0.45);
        const w2 = P(a2, ARC_R * 0.45);
        const e1 = P(a1, ARC_R + 8);
        const e2 = P(a2, ARC_R + 8);
        g.fillStyle(rage ? CRIMSON : VIOLET, 0.2 * fa * fa);
        g.fillTriangle(w1.x, w1.y, e1.x, e1.y, e2.x, e2.y);
        g.fillTriangle(w1.x, w1.y, e2.x, e2.y, w2.x, w2.y);
        for (const [lw, col, al, r] of [[30, rage ? CRIMSON : VIOLET, 0.3, ARC_R - 6], [14, rage ? 0xff90b0 : 0xd8b8ff, 0.7, ARC_R], [5, 0xffffff, 1, ARC_R + 6]] as const) {
          const q1 = P(a1, r);
          const q2 = P(a2, r);
          g.lineStyle(lw * (0.4 + fa * 0.6), col, al * fa).lineBetween(q1.x, q1.y, q2.x, q2.y);
        }
      }
      if (Math.random() < 0.8) {
        const tip = { x: rx + Math.cos(swingA) * ARC_R, y: ry + ARC_Y + Math.sin(swingA) * ARC_R * ARC_SQ };
        this.puff('spark', tip.x, tip.y, { vx: -Math.sin(swingA) * 300, vy: Math.cos(swingA) * 160, drag: 3, life: 0.3, s0: 0.6, s1: 0.1, alpha: 1, add: true, tint: rage ? CRIMSON : HOT, world: true });
      }
    }

    // --- The reap: behind the cadet it winds up and cuts, a slash of light across them.
    if (this.began(b, 'reap')) this.slashed = false;
    if (act === 'reap' && !this.slashed && REAP - b.timer >= CUT_AT) {
      this.slashed = true;
      const q = this.cadet(w, b);
      const cx = (q.x - b.x) * T;
      const cy = (q.y - b.y) * T + FOOT_Y - 30;
      const tint = rage ? 0xffb0c8 : 0xe0c8ff;
      this.puff('bre_slash', cx, cy, { life: 0.4, s0: 0.7, s1: 1.25, alpha: 1, add: true, tint, rot: -0.6 * flip });
      this.puff('bre_slash', cx, cy, { life: 0.3, s0: 0.5, s1: 0.95, alpha: 0.9, add: true, tint: 0xffffff, rot: -0.6 * flip });
      this.puff('bre_glow', cx, cy, { life: 0.3, s0: 0.6, s1: 1.8, alpha: 0.9, add: true, tint: VIOLET });
      this.burst(cx, cy, 14, 420, HOT);
    }

    // --- Stunned: dazed motes circling its cowl.
    const dazed = act === 'stun' && !b.dead;
    for (let k = 0; k < this.orbit.length; k++) {
      const o = this.orbit[k]!;
      o.setVisible(dazed);
      if (!dazed) continue;
      const a = time * 3 + (k / this.orbit.length) * Math.PI * 2;
      const hp = toRoot(0, -300 + this.slump * 12);
      o.setPosition(hp.x + Math.cos(a) * 70, hp.y + Math.sin(a) * 20).setTint(k % 2 ? VIOLET : HOT).setScale(0.6 + 0.2 * Math.sin(time * 9 + k)).setAlpha(0.9);
    }
    if (dazed && Math.random() < 0.12) {
      const e = toRoot((Math.random() - 0.5) * 120, -150 - Math.random() * 120);
      this.burst(e.x, e.y, 3, 200, VIOLET);
    }

    // --- Void motes sinking off its hem; void fire off its cowl and shoulders enraged.
    this.moteT -= dt;
    if (this.moteT <= 0 && !b.dead && act !== 'realm') {
      this.moteT = rage ? 0.04 : 0.08;
      const xs = v.tatX;
      const hx = xs[Math.floor(Math.random() * xs.length)]! + (Math.random() - 0.5) * 20;
      const at = toRoot(hx, RP.hemY + 50);
      this.puff('bre_mote', at.x, at.y, { vx: (Math.random() - 0.5) * 30 - this.vel.x * 0.2, vy: 25 + Math.random() * 25, drag: 1.5, life: 0.9, s0: 0.5, s1: 1.4, alpha: 0.75 * this.fade, rot: 0, world: true, back: true });
    }
    if (rage && Math.random() < 0.45 * this.fade) {
      const spots = [[0, -340], [-70, -228], [70, -228]] as const;
      const [fx, fy] = spots[Math.floor(Math.random() * spots.length)]!;
      const at = toRoot(fx + (Math.random() - 0.5) * 30, fy);
      this.puff('bre_flame', at.x, at.y, { vx: (Math.random() - 0.5) * 40, vy: -140 - Math.random() * 60, life: 0.45, s0: 0.9, s1: 0.2, alpha: 0.85, add: true, tint: Math.random() < 0.5 ? CRIMSON : 0x9a3aff, rot: 0 });
    }

    // --- Death: cracking, sparks, the light going out; then dissolving upward into the dark, and a last implosion.
    if (!b.dead) this.imploded = false;
    if (b.dead) {
      if (dk > 0.4) this.fade = 1 - smooth((dk - 0.4) / 0.5);
      if (Math.random() < 0.6) {
        const e = toRoot((Math.random() - 0.5) * 180, -60 - Math.random() * 270);
        this.puff('bre_mote', e.x, e.y, { vx: (Math.random() - 0.5) * 80, vy: -90 - Math.random() * 120, drag: 1, life: 0.8, s0: 0.8, s1: 1.6, alpha: 0.85, rot: 0, world: true });
      }
      if (dk < 0.6 && Math.random() < 0.35) {
        const e = toRoot((Math.random() - 0.5) * 140, -100 - Math.random() * 200);
        this.burst(e.x, e.y, 4, 260, Math.random() < 0.5 ? VIOLET : HOT, { world: true });
      }
      if (dk > 0.8 && !this.imploded) {
        this.imploded = true;
        const c = toRoot(0, -200);
        this.puff('bre_glow', c.x, c.y, { life: 0.35, s0: 4, s1: 0.2, alpha: 1, add: true, tint: VIOLET, world: true });
        this.puff('bre_glow', c.x, c.y, { life: 0.25, s0: 1.2, s1: 3, alpha: 1, add: true, tint: 0xffffff, world: true });
        this.puff('shock', c.x, c.y + 150, { life: 0.45, s0: 0.3, s1: 3, alpha: 0.9, add: true, tint: 0xc9a0ff, rot: 0, world: true });
        this.burst(c.x, c.y, 22, 600, HOT, { world: true });
      }
    }
  }

  /** The nearest cadet (alive first). */
  private cadet(w: World, b: BossState): Pt {
    let best: Pt = w.player;
    let bd = Infinity;
    for (const q of w.players) {
      const d = Math.hypot(q.x - b.x, q.y - b.y) + (q.dead ? 1e3 : 0);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return best;
  }

  /** A violet ghost of its robe and cowl left where it was (front and back: the side view would show unmirrored). */
  private afterimage(v: RView, vw: View, flip: number): void {
    if (vw === 'side' && flip < 0) return;
    const robe = vw === 'side' ? RP.robeS : RP.robe;
    const hood = vw === 'side' ? RP.hoodS : RP.hood;
    for (const [key, bx] of [[v.robeKey, robe], [v.hoodKey, hood]] as const) {
      const x = (bx.x0 + bx.x1) / 2;
      const y = (bx.y0 + bx.y1) / 2;
      this.puff(key, this.rig.x + x, this.rig.y + y, { vy: -40, life: 0.45, s0: 1, s1: 1.12, alpha: 0.55, tint: 0x8a4aff, add: true, rot: 0, world: true });
    }
  }
}
