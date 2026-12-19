// Omega Prime's rig: a colossal white-and-gold war titan, drawn from the front, the back and the side (mirrored for
// left), turning at once the way the core faces it (mem.face). Its weak spots are drawn exactly where omegaLayout puts
// them in each view (where the flames hit them): the gauntlets' cuffs, the knee cells, the helm.
// Heavy steps on IK legs (a foot lifts, swings and slams down, the planted one stays put), a sumo-high leg for the
// shockwave stomp, palm lasers charging and recoiling, a telescoping grab arm with a claw out of a broken wrist, the
// slam on a caught cadet, a missile launched from its shoulder pods once its head is gone, the second lower legs
// unfolding when both knees are down, a halo turning behind it, enraged red light, and a death in sparks and smoke.
import Phaser from 'phaser';
import { omegaLayout } from '../../../core/bossBrains2';
import type { Dir } from '../../../core/types';
import type { BossPart, BossState, World } from '../../../core/world';
import { OM_LIMB } from '../../art/bossArt/omega';
import { BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth, T, type View } from './look';

type XY = { x: number; y: number };
type Spot = BossPart['kind'];

const SEGS = 12;
const NUKES = 2;
const CYAN = 0x3ee8ff;
const MAG = 0xff3fa4;
const RAGE = 0xff3a50;
/** How far above its weak spot's tile centre each part is drawn (the world's target ring sits 0.35 tile up). */
const LIFT = { head: 32, knee: 32 } as const;

interface Leg {
  thigh: Img;
  shin: Img;
  shin2: Img;
  foot: Img;
  knee: Img;
  wreck: Img;
}

interface Arm {
  upper: Img;
  fore: Img;
  hand: Img;
  wreck: Img;
  palm: Img;
}

interface OView {
  box: Box;
  legs: Leg[];
  arms: Arm[];
  wings: Img[];
  halo: Box;
  haloImg: Img;
  haloGlow: Img;
  torso: Img;
  core: Img | null;
  head: Img;
  headX: Img;
  visor: Img | null;
  pauldrons: Img[];
  pods: { pod: Img; lid: Img }[];
  jets: Img[];
}

/** Where each view's fixed joints are (slot 0: the left one, or the far one in profile). */
interface Geo {
  hips: XY[];
  ankles: XY[];
  shoulders: XY[];
  pauldrons: XY[];
  pods: XY[];
  wings: XY[];
  halo: XY;
  core: XY;
  jets: XY[];
}

const GEO: Record<View, Geo> = {
  front: {
    hips: [{ x: -72, y: -92 }, { x: 72, y: -92 }], ankles: [{ x: -156, y: 62 }, { x: 156, y: 62 }],
    shoulders: [{ x: -178, y: -228 }, { x: 178, y: -228 }], pauldrons: [{ x: -185, y: -258 }, { x: 185, y: -258 }],
    pods: [{ x: -150, y: -296 }, { x: 150, y: -296 }], wings: [{ x: -110, y: -258 }, { x: 110, y: -258 }],
    halo: { x: 0, y: -300 }, core: { x: 0, y: -182 }, jets: [],
  },
  back: {
    hips: [{ x: -72, y: -92 }, { x: 72, y: -92 }], ankles: [{ x: -156, y: 62 }, { x: 156, y: 62 }],
    shoulders: [{ x: -178, y: -228 }, { x: 178, y: -228 }], pauldrons: [{ x: -185, y: -258 }, { x: 185, y: -258 }],
    pods: [{ x: -150, y: -296 }, { x: 150, y: -296 }], wings: [{ x: -100, y: -250 }, { x: 100, y: -250 }],
    halo: { x: 0, y: -300 }, core: { x: 0, y: -182 }, jets: [{ x: -64, y: -156 }, { x: 64, y: -156 }],
  },
  side: {
    hips: [{ x: -6, y: -96 }, { x: 6, y: -92 }], ankles: [{ x: -104, y: 56 }, { x: 78, y: 62 }],
    shoulders: [{ x: -40, y: -236 }, { x: -26, y: -214 }], pauldrons: [{ x: -46, y: -252 }, { x: -36, y: -240 }],
    pods: [{ x: -60, y: -292 }], wings: [{ x: -70, y: -264 }, { x: -92, y: -252 }],
    halo: { x: -44, y: -300 }, core: { x: 92, y: -194 }, jets: [{ x: -123, y: -104 }],
  },
};

/** Two-bone IK: the middle joint between a and c (bones l1, l2), on the side nearer `prefer`. */
function ik(a: XY, c: XY, l1: number, l2: number, prefer: XY): XY {
  const dx = c.x - a.x;
  const dy = c.y - a.y;
  const d = Math.max(Math.abs(l1 - l2) + 1, Math.min(l1 + l2 - 0.5, Math.hypot(dx, dy)));
  const ang = Math.atan2(dy, dx);
  const A = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const p1 = { x: a.x + Math.cos(ang + A) * l1, y: a.y + Math.sin(ang + A) * l1 };
  const p2 = { x: a.x + Math.cos(ang - A) * l1, y: a.y + Math.sin(ang - A) * l1 };
  return Math.hypot(p1.x - prefer.x, p1.y - prefer.y) < Math.hypot(p2.x - prefer.x, p2.y - prefer.y) ? p1 : p2;
}

const dist = (a: XY, b: XY) => Math.hypot(b.x - a.x, b.y - a.y);

/** A bone painted along +y from its joint, laid from a to c. */
function boneY(img: Img, a: XY, c: XY, len: number, max = 1.35): void {
  img.setPosition(a.x, a.y).setRotation(Math.atan2(c.y - a.y, c.x - a.x) - Math.PI / 2).setScale(1, Math.min(max, Math.max(0.55, dist(a, c) / len)));
}

/** A bone painted along +x from its joint, laid from a to c. */
function boneX(img: Img, a: XY, c: XY, len: number): void {
  img.setPosition(a.x, a.y).setRotation(Math.atan2(c.y - a.y, c.x - a.x)).setScale(Math.min(1.3, Math.max(0.6, dist(a, c) / len)), 1);
}

interface FootMove {
  from: XY;
  to: XY;
  t: number;
  dur: number;
  lift: number;
}

interface Nuke {
  img: Img;
  fire: Img;
  t: number;
  x: number;
  y: number;
  /** Seconds before it leaves (the second of an enraged pair). */
  wait: number;
}

export class OmegaLook extends BossLook {
  private rig!: Box;
  private views!: Record<View, OView>;
  /** The profile's far side, in shade (tinted after the base's tint). */
  private far: Img[] = [];
  private fly!: Box;
  private segs: Img[] = [];
  private claw!: Box;
  private fingers: Img[] = [];
  private nukes: Nuke[] = [];
  private nukeCue = 0;

  /** Each foot's offset from where it stands (local px) and how high it is lifted. */
  private foot: XY[] = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  private footUp = [0, 0];
  private moves: (FootMove | null)[] = [null, null];
  private stepFrom: XY[] = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  private stepD: XY = { x: 0, y: 0 };
  private stepFoot = 0;
  private stepping = false;
  private slamFoot = 1;
  private slamAt: XY = { x: 0, y: 0 };
  private liftTotal = 1.2;
  private bump = 0;
  private haloA = 0;
  private legs2 = 0;
  private recoil = [0, 0];
  private charge = [0, 0];
  /** Each hand's aim (local rad, profile) at its beam. */
  private aimL = [0, 0];
  private fired: Set<number> = new Set();
  private wasDead: Record<string, boolean> = {};
  private steamT = 0;
  private cracks: { x: number; y: number; t: number }[] = [];

  protected build(): void {
    this.rig = this.box();
    this.views = { front: this.buildFront(), back: this.buildBack(), side: this.buildSide() };
    this.views.back.box.setVisible(false);
    this.views.side.box.setVisible(false);
    this.fly = this.box();
    for (let k = 0; k < SEGS; k++) this.segs.push(this.part('bom_seg', this.fly).setVisible(false));
    this.claw = this.box(this.fly);
    this.fingers.push(this.part('bom_finger', this.claw).setPosition(40, -14));
    this.fingers.push(this.part('bom_finger', this.claw).setPosition(40, 14).setScale(1, -1));
    this.part('bom_claw', this.claw);
    this.claw.setVisible(false);
    for (let k = 0; k < NUKES; k++) {
      const fire = this.lit(this.fly, 'bom_glo', 0xffb040).setVisible(false);
      this.nukes.push({ img: this.part('bom_nuke', this.fly, false).setVisible(false), fire, t: -1, x: 0, y: 0, wait: 0 });
    }
  }

  /** An additive light from a painted part (keeping its pivot), coloured by the rig. */
  private lit(parent: Box, key: string, tint: number): Img {
    return this.part(key, parent, false).setBlendMode(Phaser.BlendModes.ADD).setTint(tint);
  }

  private makeLeg(box: Box, kind: 'F' | 'B' | 'S'): Leg {
    const thigh = this.part(kind === 'S' ? 'bom_thighS' : 'bom_thighF', box);
    const shin2 = this.part(kind === 'S' ? 'bom_shin2S' : 'bom_shin2F', box).setVisible(false);
    const shin = this.part(kind === 'S' ? 'bom_shinS' : kind === 'B' ? 'bom_shinB' : 'bom_shinF', box);
    const foot = this.part(kind === 'S' ? 'bom_footS' : kind === 'B' ? 'bom_footB' : 'bom_footF', box);
    const knee = this.part(kind === 'S' ? 'bom_kneeS' : kind === 'B' ? 'bom_kneeB' : 'bom_kneeF', box);
    const wreck = this.part('bom_wreck', box).setVisible(false);
    return { thigh, shin, shin2, foot, knee, wreck };
  }

  private makeArm(box: Box, kind: 'F' | 'B' | 'S', hand = true): Arm {
    const upper = this.part(kind === 'S' ? 'bom_upperS' : 'bom_upperF', box);
    const fore = this.part(kind === 'S' ? 'bom_foreS' : 'bom_foreF', box);
    const h = hand ? this.handOf(box, kind) : null;
    return { upper, fore, ...(h ?? { hand: upper, wreck: upper, palm: upper }) };
  }

  private handOf(box: Box, kind: 'F' | 'B' | 'S'): { hand: Img; wreck: Img; palm: Img } {
    const hand = this.part(kind === 'S' ? 'bom_handS' : kind === 'B' ? 'bom_handB' : 'bom_handF', box);
    const wreck = this.part('bom_wreck', box).setVisible(false);
    const palm = this.lit(box, 'bom_glo', CYAN).setAlpha(0);
    return { hand, wreck, palm };
  }

  /** Its rage: a red light behind the whole body. */
  private auras: Img[] = [];

  private halo(box: Box, g: Geo, squash = 1): { halo: Box; haloImg: Img; haloGlow: Img } {
    const halo = this.box(box, g.halo.x, g.halo.y).setScale(squash, 1);
    const haloGlow = this.lit(halo, 'bom_haloGlow', 0xffd060).setAlpha(0.35);
    const haloImg = this.part('bom_halo', halo);
    return { halo, haloImg, haloGlow };
  }

  private buildFront(): OView {
    const g = GEO.front;
    const box = this.box(this.rig);
    this.auras.push(this.lit(box, 'bom_glo', RAGE).setPosition(0, -190).setScale(6.5, 6).setAlpha(0));
    const wings = g.wings.map((p, i) => this.part('bom_wingF', box).setPosition(p.x, p.y).setScale(i ? 1 : -1, 1));
    const h = this.halo(box, g);
    const legs = [0, 1].map(() => this.makeLeg(box, 'F'));
    const torso = this.part('bom_torsoF', box);
    const core = this.lit(box, 'bom_glo', CYAN).setPosition(g.core.x, g.core.y);
    const pods = g.pods.map((p, i) => ({ pod: this.part('bom_pod', box).setPosition(p.x, p.y), lid: this.part('bom_lid', box).setPosition(p.x, p.y - 26).setScale(i ? 1 : -1, 1) }));
    const arms = [0, 1].map(() => this.makeArm(box, 'F', false));
    const pauldrons = g.pauldrons.map((p, i) => this.part('bom_pauldron', box).setPosition(p.x, p.y).setScale(i ? 1 : -1, 1));
    for (const a of arms) Object.assign(a, this.handOf(box, 'F'));
    const head = this.part('bom_headF', box);
    const headX = this.part('bom_headXF', box).setVisible(false);
    const visor = this.lit(box, 'bom_visor', CYAN);
    return { box, legs, arms, wings, ...h, torso, core, head, headX, visor, pauldrons, pods, jets: [] };
  }

  private buildBack(): OView {
    const g = GEO.back;
    const box = this.box(this.rig);
    this.auras.push(this.lit(box, 'bom_glo', RAGE).setPosition(0, -190).setScale(6.5, 6).setAlpha(0));
    const arms = [0, 1].map(() => this.makeArm(box, 'B'));
    const legs = [0, 1].map(() => this.makeLeg(box, 'B'));
    const torso = this.part('bom_torsoB', box);
    const jets = g.jets.map((p) => this.lit(box, 'bom_glo', CYAN).setPosition(p.x, p.y));
    const head = this.part('bom_headB', box);
    const headX = this.part('bom_headXB', box).setVisible(false);
    const h = this.halo(box, g);
    const pods = g.pods.map((p, i) => ({ pod: this.part('bom_pod', box).setPosition(p.x, p.y), lid: this.part('bom_lid', box).setPosition(p.x, p.y - 26).setScale(i ? 1 : -1, 1) }));
    const pauldrons = g.pauldrons.map((p, i) => this.part('bom_pauldronB', box).setPosition(p.x, p.y).setScale(i ? 1 : -1, 1));
    const wings = g.wings.map((p, i) => this.part('bom_wingB', box).setPosition(p.x, p.y).setScale(i ? 1 : -1, 1));
    return { box, legs, arms, wings, ...h, torso, core: null, head, headX, visor: null, pauldrons, pods, jets };
  }

  private buildSide(): OView {
    const g = GEO.side;
    const box = this.box(this.rig);
    this.auras.push(this.lit(box, 'bom_glo', RAGE).setPosition(0, -190).setScale(6.5, 6).setAlpha(0));
    const farWing = this.part('bom_wingS', box).setPosition(g.wings[0]!.x, g.wings[0]!.y);
    const farArm = this.makeArm(box, 'S');
    const farPauldron = this.part('bom_pauldronS', box).setPosition(g.pauldrons[0]!.x, g.pauldrons[0]!.y);
    const farLeg = this.makeLeg(box, 'S');
    this.far.push(farWing, farArm.upper, farArm.fore, farArm.hand, farPauldron, farLeg.thigh, farLeg.shin, farLeg.shin2, farLeg.foot, farLeg.knee);
    const torso = this.part('bom_torsoS', box);
    const jets = g.jets.map((p) => this.lit(box, 'bom_glo', CYAN).setPosition(p.x, p.y));
    const core = this.lit(box, 'bom_glo', CYAN).setPosition(g.core.x, g.core.y);
    const h = this.halo(box, g, 0.24);
    const nearLeg = this.makeLeg(box, 'S');
    const nearWing = this.part('bom_wingS', box).setPosition(g.wings[1]!.x, g.wings[1]!.y);
    const pods = g.pods.map((p) => ({ pod: this.part('bom_pod', box).setPosition(p.x, p.y).setScale(0.8, 1), lid: this.part('bom_lid', box).setPosition(p.x, p.y - 26).setScale(0.8, 1) }));
    const nearPauldron = this.part('bom_pauldronS', box).setPosition(g.pauldrons[1]!.x, g.pauldrons[1]!.y);
    // The helm over the near pauldron's front edge: its face stays clear.
    const head = this.part('bom_headS', box);
    const headX = this.part('bom_headXS', box).setVisible(false);
    const visor = this.lit(box, 'bom_visorS', CYAN);
    const nearArm = this.makeArm(box, 'S');
    return {
      box, legs: [farLeg, nearLeg], arms: [farArm, nearArm], wings: [farWing, nearWing], ...h, torso, core, head, headX, visor,
      pauldrons: [farPauldron, nearPauldron], pods, jets,
    };
  }

  /** It faces the way the core decides (mem.face): its weak spots are laid out by it. */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    void w;
    return ((b.mem?.face ?? 2) as Dir);
  }

  /** A weak spot's place in the rig's own (mirrored) space, `lift` px over its tile's centre. */
  private spotAt(lay: ReturnType<typeof omegaLayout>, k: Spot, lift: number): XY {
    return { x: lay[k].x * T * this.faceFlip, y: FOOT_Y + lay[k].y * T - lift };
  }

  /** A point in the rig's space, in the root's. */
  private toRoot(p: XY): XY {
    return { x: p.x * this.faceFlip, y: p.y };
  }

  override update(b: BossState, w: World, time: number): void {
    super.update(b, w, time);
    // The profile's far side in shade; a weak spot just hit flashes on its own.
    const rage = b.enraged && !b.dead ? 0.5 + Math.sin(time * 7) * 0.5 : 0;
    const g = Math.round(170 * (1 - rage * 0.4));
    for (const i of this.far) {
      if (b.flash > 0) i.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else i.setTint((182 << 16) | (g << 8) | Math.min(255, g + 18)).setTintMode(Phaser.TintModes.MULTIPLY);
    }
    const V = this.views[this.faceView];
    for (const pt of b.parts ?? []) {
      if (pt.flash <= 0 || pt.dead) continue;
      for (const img of this.spotImgs(V, pt.kind, b)) img.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    }
  }

  /** The images that make up a weak spot in a view. */
  private spotImgs(V: OView, k: Spot, b: BossState): Img[] {
    if (k === 'head') return [V.head];
    const lay = omegaLayout(this.dir);
    if (k === 'wristL' || k === 'wristR') {
      const i = this.armSlot(lay, k);
      return [V.arms[i]!.hand];
    }
    if (k === 'kneeL' || k === 'kneeR') return [V.legs[this.legSlot(lay, k)]!.knee];
    void b;
    return [];
  }

  /** Which arm slot a wrist is in this view (0: left on screen, or the far one in profile). */
  private armSlot(lay: ReturnType<typeof omegaLayout>, k: 'wristL' | 'wristR'): number {
    const o = k === 'wristL' ? 'wristR' : 'wristL';
    if (this.faceView === 'side') return lay[k].y < lay[o].y ? 0 : 1;
    return lay[k].x * this.faceFlip < lay[o].x * this.faceFlip ? 0 : 1;
  }

  private legSlot(lay: ReturnType<typeof omegaLayout>, k: 'kneeL' | 'kneeR'): number {
    const o = k === 'kneeL' ? 'kneeR' : 'kneeL';
    return lay[k].x * this.faceFlip < lay[o].x * this.faceFlip ? 0 : 1;
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const m = b.mem ?? {};
    const view = this.faceView;
    const flip = this.faceFlip;
    const side = view === 'side';
    const V = this.views[view];
    const G = GEO[view];
    const lay = omegaLayout(this.dir);
    const dead = (k: Spot) => !!b.parts?.find((pt) => pt.kind === k)?.dead;
    const rage = b.enraged && !b.dead;
    const energy = rage ? RAGE : CYAN;
    const inA = this.inAction(time);
    if (this.turned) {
      for (const k of ['front', 'back', 'side'] as const) this.views[k].box.setVisible(k === view);
      this.foot = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
      this.moves = [null, null];
    }
    this.rig.setScale(flip, 1);
    // Dying, it keels over a little as it sinks.
    V.box.setRotation(b.dead ? smooth(clamp01(b.timer / 1.1)) * 0.07 : 0);

    // --- Weak spots destroyed this frame: a blast of sparks, shards and smoke where it was.
    for (const pt of b.parts ?? []) {
      if (pt.dead && !this.wasDead[pt.kind]) {
        const at = this.toRoot(this.spotAt(lay, pt.kind, pt.kind === 'head' ? LIFT.head : 40));
        this.burst(at.x, at.y, 18, 460, 0xffd070);
        for (let k = 0; k < 6; k++) this.puff('bom_shard', at.x, at.y, { vx: (Math.random() - 0.5) * 520, vy: -200 - Math.random() * 260, g: 900, life: 0.8, s0: 1, s1: 0.8, alpha: 1, spin: 9, world: true });
        for (let k = 0; k < 4; k++) this.puff('smoke', at.x, at.y, { vx: (Math.random() - 0.5) * 120, vy: -80, drag: 1.5, life: 1, s0: 0.5, s1: 1.4, alpha: 0.7, tint: 0x40384a, world: true });
        this.puff('bom_glo', at.x, at.y, { life: 0.35, s0: 1.2, s1: 3, alpha: 1, add: true, tint: 0xffc060 });
      }
      this.wasDead[pt.kind] = pt.dead;
    }

    // --- Moves.
    const stepping = b.action === 'step';
    const lifting = b.action === 'lift';
    const stomping = b.action === 'stomp';
    const slamming = b.action === 'slam';
    const grabbing = b.action === 'grab';
    if (this.began(b, 'lift')) this.liftTotal = Math.max(0.5, b.timer);
    // The body: breathing, the step's swing and bob, leaning off the raised leg, a jolt on each landing, sagging dead.
    let bx = 0;
    let by = Math.sin(time * 1.7) * 3;
    this.bump = Math.max(0, this.bump - dt * 5);
    by += this.bump * 14;

    // Steps: the lifting foot swings ahead, the planted one stays where it is on the floor.
    if (this.began(b, 'step')) {
      const d = { x: ((m.stx ?? 0) - (m.sx ?? 0)) * T * flip, y: ((m.sty ?? 0) - (m.sy ?? 0)) * T };
      this.stepD = d;
      this.stepFoot = (m.foot ?? 0) ? 1 : 0;
      this.stepFrom = this.foot.map((f) => ({ ...f }));
      this.moves = [null, null];
      this.stepping = true;
    }
    if (stepping && this.stepping) {
      const k = clamp01(1 - b.timer / Math.max(0.05, m.stepT ?? 0.35));
      const i = this.stepFoot;
      const j = 1 - i;
      const d = this.stepD;
      this.foot[i] = { x: lerp(this.stepFrom[i]!.x, d.x / 2, smooth(k)), y: lerp(this.stepFrom[i]!.y, d.y / 2, smooth(k)) };
      this.footUp[i] = hump(k) * (m.legs ? 50 : 70);
      this.foot[j] = { x: this.stepFrom[j]!.x - d.x * k, y: this.stepFrom[j]!.y - d.y * k };
      this.footUp[j] = 0;
      // Its weight rolls onto the planted leg; it rises with the lift.
      const sj = side ? 0 : (j ? 1 : -1);
      bx += sj * 12 * hump(k);
      by -= 8 * hump(k);
    } else if (this.stepping) {
      this.stepping = false;
      this.footUp = [0, 0];
      this.land(this.stepFoot, view, 0.9);
    }

    // The shockwave stomp: one leg raised high (out to the side from the front, forward in profile), trembling.
    // The raised leg: the right one on screen, the near one in profile.
    const raise = 1;
    if (lifting) {
      const k = clamp01(1 - b.timer / this.liftTotal);
      const up = smooth(Math.min(1, k / 0.55));
      const shake = k > 0.5 ? Math.sin(time * 60) * 3 * k : 0;
      // A knee raised high: forward in profile, up at us from the front (the foot comes in under it).
      this.foot[raise] = side ? { x: 64 * up, y: shake } : { x: -34 * up + shake, y: 0 };
      this.footUp[raise] = (side ? 130 : 118) * up;
      bx += side ? -14 * up : -18 * up;
      by += -6 * up;
      // Dust and grit lifted off the floor, light gathering at its sole.
      if (Math.random() < 0.3 * up) {
        const a = this.toRoot(this.ankle(G, raise));
        this.puff('smoke', a.x + (Math.random() - 0.5) * 60, 90, { vy: -40, life: 0.8, s0: 0.3, s1: 0.9, alpha: 0.4, tint: 0xb0a8c0, world: true });
      }
    }
    if (this.began(b, 'stomp')) {
      this.foot[raise] = { x: 0, y: 0 };
      this.footUp[raise] = 0;
      this.land(raise, view, 2.4);
    }
    if (stomping) {
      const k = clamp01(inA / 0.6);
      by += 16 * (1 - k) * (1 - k);
    }

    // The slam on a caught cadet: a foot raised over them, held, brought down, then back.
    if (this.began(b, 'slam')) {
      const q = this.nearest(w, b);
      const tp = q ? { x: (q.x - b.x) * T * flip, y: (q.y - b.y) * T - T * 0.55 + 6 } : { x: 0, y: 140 };
      const s0 = this.ankle(G, 0);
      const s1 = this.ankle(G, 1);
      this.slamFoot = dist(s0, tp) < dist(s1, tp) ? 0 : 1;
      const s = this.slamFoot ? s1 : s0;
      // As far as the leg can carry it.
      const off = { x: tp.x - s.x, y: tp.y - s.y };
      const len = Math.hypot(off.x, off.y);
      const max = 150;
      this.slamAt = len > max ? { x: (off.x / len) * max, y: (off.y / len) * max } : off;
    }
    if (slamming) {
      const i = this.slamFoot;
      const t = inA;
      const up = t < 0.5 ? smooth(t / 0.5) : t < 0.66 ? 1 : t < 0.71 ? 1 - (t - 0.66) / 0.05 : 0;
      const out = t < 0.85 ? smooth(Math.min(1, t / 0.45)) : 1 - smooth((t - 0.85) / 0.15);
      this.foot[i] = { x: this.slamAt.x * out, y: this.slamAt.y * out };
      this.footUp[i] = 150 * up + (t > 0.5 && t < 0.66 ? Math.sin(time * 50) * 4 : 0);
      bx += (side ? this.slamAt.x : this.slamAt.x) * 0.12 * out;
      if (t >= 0.69 && t - dt < 0.69) this.land(i, view, 2);
    }

    // Shuffles: a foot left far out of place steps back under it.
    if (!stepping && !lifting && !slamming && !b.dead) {
      for (const i of [0, 1]) {
        const mv = this.moves[i];
        if (!mv && Math.hypot(this.foot[i]!.x, this.foot[i]!.y) > 62 && !this.moves[1 - i]) {
          this.moves[i] = { from: { ...this.foot[i]! }, to: { x: 0, y: 0 }, t: 0, dur: 0.32, lift: 34 };
        }
        const mm = this.moves[i];
        if (mm) {
          mm.t += dt;
          const k = clamp01(mm.t / mm.dur);
          this.foot[i] = { x: lerp(mm.from.x, mm.to.x, smooth(k)), y: lerp(mm.from.y, mm.to.y, smooth(k)) };
          this.footUp[i] = hump(k) * mm.lift;
          if (k >= 1) {
            this.moves[i] = null;
            this.footUp[i] = 0;
            this.land(i, view, 0.5);
          }
        }
      }
    }

    // Death: it sags, tilts and sinks to its knees.
    let sink = 0;
    if (b.dead) {
      const k = clamp01(b.timer / 1.1);
      sink = smooth(k) * 48;
      bx += Math.sin(time * 40) * 3 * k;
    }
    by += sink;

    // --- Legs: hips ride the body; IK down to the feet (the knees sit at their weak spots at rest).
    const legsOn = !!m.legs;
    if (legsOn) this.legs2 = Math.min(1, this.legs2 + dt / 0.8);
    if (legsOn && this.legs2 > 0 && this.legs2 - dt / 0.8 <= 0) {
      for (const i of [0, 1]) {
        const a = this.toRoot(this.ankle(G, i));
        this.burst(a.x, a.y - 60, 14, 380, 0xff70c0);
        for (let k = 0; k < 4; k++) this.puff('bom_shard', a.x, a.y - 40, { vx: (Math.random() - 0.5) * 400, vy: -260 - Math.random() * 200, g: 900, life: 0.9, s0: 1.1, s1: 0.8, alpha: 1, spin: 8, world: true });
      }
    }
    for (const i of [0, 1]) {
      const L = V.legs[i]!;
      const kneeKind = this.kneeKindAt(lay, i);
      const knee0 = this.spotAt(lay, kneeKind, LIFT.knee);
      const hip0 = G.hips[i]!;
      const ank0 = G.ankles[i]!;
      const l1 = dist(hip0, knee0);
      const l2 = dist(knee0, ank0);
      const hip = { x: hip0.x + bx, y: hip0.y + by };
      const ank = { x: ank0.x + this.foot[i]!.x, y: ank0.y + this.foot[i]!.y - this.footUp[i]! + (b.dead ? sink * 0.2 : 0) };
      const prefer = { x: knee0.x + bx * 0.5 + this.foot[i]!.x * 0.3 + (side ? this.footUp[i]! * 0.6 : (i ? 1 : -1) * this.footUp[i]! * 0.15), y: knee0.y + by * 0.5 - this.footUp[i]! * (side ? 0.5 : 1) };
      const knee = ik(hip, ank, l1, l2, prefer);
      boneY(L.thigh, hip, knee, side ? OM_LIMB.thighS : OM_LIMB.thighF);
      const gone = dead(kneeKind);
      const k2 = this.legs2;
      // The second legs: the old shins drop away and the new ones telescope out of the broken knees.
      const oldA = legsOn ? clamp01(1 - k2 / 0.35) : 1;
      L.shin.setVisible(oldA > 0).setAlpha(oldA);
      L.foot.setVisible(oldA > 0).setAlpha(oldA);
      boneY(L.shin, knee, { x: ank.x, y: ank.y + (1 - oldA) * 60 }, side ? OM_LIMB.shinS : OM_LIMB.shinF);
      L.foot.setScale(side ? 1 : 1 + (this.footUp[i]! / 118) * 0.14).setPosition(ank.x, ank.y + (1 - oldA) * 70).setRotation((side ? -0.25 : 0) * (this.footUp[i]! / 165) + (1 - oldA) * (i ? 0.6 : -0.6));
      L.shin2.setVisible(legsOn && k2 > 0.2);
      if (legsOn) {
        const ext = smooth((k2 - 0.2) / 0.8);
        const d = dist(knee, ank);
        L.shin2.setPosition(knee.x, knee.y).setRotation(Math.atan2(ank.y - knee.y, ank.x - knee.x) - Math.PI / 2).setScale(1.3, Math.max(0.1, (d / (OM_LIMB.shin2 - 26)) * ext));
      }
      L.knee.setVisible(!gone).setPosition(knee.x, knee.y).setRotation(0);
      L.wreck.setVisible(gone).setPosition(knee.x, knee.y).setRotation(i ? 0.4 : -0.3);
      if (gone && Math.random() < 0.12) this.sparkAt(this.toRoot(knee), 0xffa040);
      if (gone && Math.random() < 0.05) this.smokeAt(this.toRoot(knee));
    }

    // --- The upper body rides the body offset.
    const up = (p: XY): XY => ({ x: p.x + bx, y: p.y + by });
    V.torso.setPosition(bx, by);
    V.pauldrons.forEach((p, i) => p.setPosition(G.pauldrons[i]!.x + bx, G.pauldrons[i]!.y + by + (lifting ? -6 : 0)));
    const wingFlex = Math.sin(time * 1.3) * 0.03 + (rage ? Math.sin(time * 9) * 0.03 : 0) + (lifting ? -0.12 * smooth(1 - b.timer / this.liftTotal) : 0) + (b.dead ? clamp01(b.timer) * 0.5 : 0);
    V.wings.forEach((wg, i) => {
      const s = view === 'side' ? 1 : i ? 1 : -1;
      const p = up(G.wings[i]!);
      wg.setPosition(p.x, p.y).setRotation(s * (side ? -wingFlex : wingFlex) * (view === 'side' ? 1 : 1));
    });
    const headDead = dead('head');
    const headP = up(this.spotAt(lay, 'head', LIFT.head));
    if (side) headP.x += 20;
    V.head.setVisible(!headDead).setPosition(headP.x, headP.y);
    V.headX.setVisible(headDead).setPosition(headP.x, headP.y).setRotation(b.dead ? 0 : Math.sin(time * 23) * 0.01);
    if (headDead && Math.random() < 0.18) this.sparkAt(this.toRoot({ x: headP.x + (Math.random() - 0.5) * 50, y: headP.y }), 0xffb050);
    if (headDead && Math.random() < 0.08) this.smokeAt(this.toRoot(headP));

    // --- Lights: the reactor, the visor, the halo, the jets (red when enraged, out as it dies).
    const out = b.dead ? 1 - clamp01(b.timer / 0.9) : 1;
    const pulse = 0.8 + 0.2 * Math.sin(time * (rage ? 9 : 3));
    if (V.core) V.core.setPosition(G.core.x + bx, G.core.y + by).setTint(energy).setAlpha(out * pulse).setScale((side ? 0.5 : 1.05) * (0.9 + 0.1 * pulse) * (rage ? 1.15 : 1));
    if (V.visor) {
      const scan = 0.75 + 0.25 * Math.sin(time * 5);
      V.visor.setVisible(!headDead).setPosition(headP.x, headP.y).setTint(rage ? RAGE : CYAN).setAlpha(out * scan * 0.6);
    }
    V.jets.forEach((j, i) => {
      const p = up(G.jets[i]!);
      const burn = (lifting ? 0.9 : 0.4) + Math.random() * 0.15;
      j.setPosition(p.x, p.y).setTint(energy).setAlpha(out * burn).setScale(side ? 0.6 : 0.75);
    });
    this.haloA += dt * (rage ? 2.6 : 0.5) * out;
    const hp = up(G.halo);
    V.halo.setPosition(hp.x, hp.y - 4 * Math.sin(time * 1.1) + (b.dead ? clamp01(b.timer) * 80 : 0));
    V.haloImg.setRotation(this.haloA);
    V.haloGlow.setTint(rage ? RAGE : 0xffd060).setAlpha(out * (0.3 + 0.15 * Math.sin(time * 2.2) + (rage ? 0.25 : 0)));
    V.halo.setAngle(b.dead ? clamp01(b.timer) * 25 : 0);

    const aura = rage ? 0.4 + 0.15 * Math.sin(time * 7) : 0;
    this.auras.forEach((a) => a.setAlpha(aura).setScale(6.5 + aura * 2, 6 + aura * 2));
    // --- Its missiles launch out of its neck once its head is gone (owner, 2026-12-19: not its shoulders, so the
    // shoulder pods stay shut away).
    V.pods.forEach((pd, i) => {
      const p = up(G.pods[i]!);
      pd.pod.setPosition(p.x, p.y).setVisible(false);
      pd.lid.setVisible(false);
      const open = headDead ? 1 : 0;
      const s = side ? 0.8 : i ? 1 : -1;
      pd.lid.setPosition(p.x + (side ? -14 : s * 10) * open, p.y - 26 - 22 * open).setRotation((side ? -0.9 : s * 0.9) * open);
    });
    // One launch per missile called in (two at once enraged).
    const cue = m.nukeN ?? 0;
    for (let k = this.nukeCue; k < cue; k++) this.launch(V, G, bx, by, k - this.nukeCue);
    this.nukeCue = cue;
    this.poseNukes(dt);

    // --- Arms: shoulders on the body, hands at their wrists' weak spots; lasers charge in a palm and recoil.
    this.poseLasers(b, w, lay, dt);
    for (const i of [0, 1]) {
      const A = V.arms[i]!;
      const wk = this.wristKindAt(lay, i);
      const spot = this.spotAt(lay, wk, 0);
      const gone = dead(wk);
      const sh = up(G.shoulders[i]!);
      const rc = this.recoil[i]!;
      // The hand's place: the cuff on the spot's ring, the palm where the world's beam starts.
      const hand = side ? { x: spot.x - 40 - rc * 20, y: spot.y - 50 + by * 0.4 } : { x: spot.x + bx * 0.4, y: spot.y - 20 - rc * 14 + by * 0.4 };
      const grabOut = grabbing && (m.gSide ?? 0) === (wk === 'wristR' ? 1 : 0) && (m.gLen ?? 0) > 0.05;
      const wristEnd = side ? { x: hand.x - 12, y: hand.y } : { x: hand.x, y: hand.y - 40 };
      const s = i ? 1 : -1;
      const sh0 = G.shoulders[i]!;
      const end0 = side ? { x: spot.x - 52, y: spot.y - 50 } : { x: spot.x, y: spot.y - 60 };
      // In profile the upper arm hangs and the forearm points ahead (a gunfighter's guard); from the front the elbows
      // go out and down.
      const elbow0 = side ? { x: sh0.x + 34, y: sh0.y + (i ? 96 : 84) } : { x: sh0.x + s * 56, y: sh0.y + 42 };
      const l1 = dist(sh0, elbow0);
      const l2 = dist(elbow0, end0);
      const elbow = ik(sh, wristEnd, l1, l2, elbow0);
      if (side) {
        boneX(A.upper, sh, elbow, OM_LIMB.upperS);
        boneX(A.fore, elbow, wristEnd, OM_LIMB.foreS);
      } else {
        boneY(A.upper, sh, elbow, OM_LIMB.upperF, 1.5);
        boneY(A.fore, elbow, wristEnd, OM_LIMB.foreF, 1.6);
      }
      // The hand turns towards its beam in profile; a broken one hangs, limp (or flies off as the grab's claw).
      const aim = side ? this.aimL[i]! * this.charge[i]! : 0;
      A.hand.setVisible(!grabOut).setPosition(hand.x, hand.y).setRotation(gone ? (side ? 0.5 : s * 0.25) + Math.sin(time * 3 + i) * 0.04 : aim);
      A.wreck.setVisible(gone && !grabOut).setPosition(side ? hand.x - 4 : hand.x, side ? hand.y : hand.y - 34).setRotation(i * 0.7);
      if (gone && Math.random() < 0.12) this.sparkAt(this.toRoot(side ? hand : { x: hand.x, y: hand.y - 34 }), 0xffb050);
      if (gone && Math.random() < 0.04) this.smokeAt(this.toRoot(hand));
      const palm = side ? { x: hand.x + Math.cos(aim) * 68, y: hand.y + Math.sin(aim) * 68 } : { x: hand.x, y: hand.y + 6 };
      const c = this.charge[i]!;
      const idle = gone ? 0 : 0.25 + 0.1 * Math.sin(time * 4 + i * 2);
      A.palm.setVisible(!grabOut && view !== 'back').setPosition(palm.x, palm.y).setTint(c > 0.02 ? (rage ? 0xff8090 : 0xd8ffff) : energy)
        .setAlpha(out * Math.min(1, idle + c)).setScale(0.45 + c * 0.9 + rc * 0.8 + Math.random() * 0.05 * c);
      if (c > 0.15 && Math.random() < c * 0.8) {
        // Light drawn into the palm.
        const pr = this.toRoot(palm);
        const a = Math.random() * Math.PI * 2;
        const r = 70 + Math.random() * 40;
        this.puff('spark', pr.x + Math.cos(a) * r, pr.y + Math.sin(a) * r, { vx: -Math.cos(a) * r * 3.5, vy: -Math.sin(a) * r * 3.5, life: 0.28, s0: 0.5, s1: 0.15, alpha: 1, add: true, tint: rage ? 0xff7080 : 0x9ff8ff });
      }
      if (side && view === 'side' && i === 0) A.palm.setAlpha(A.palm.alpha * 0.7);
    }

    // --- The grab: a telescoping arm out of the broken wrist, a claw at its end.
    this.poseGrab(b, grabbing, time);

    // --- Enraged: steam venting off its back and shoulders, embers.
    this.steamT -= dt;
    if (rage && this.steamT <= 0 && !b.dead) {
      this.steamT = 0.09;
      const p = this.toRoot(up(G.pauldrons[Math.random() < 0.5 ? 0 : 1]!));
      this.puff('smoke', p.x, p.y - 40, { vx: (Math.random() - 0.5) * 60, vy: -140, drag: 1, life: 0.9, s0: 0.4, s1: 1.3, alpha: 0.45, tint: 0xffd0d8, world: true });
      if (Math.random() < 0.5) this.puff('spark', p.x + (Math.random() - 0.5) * 80, p.y - 20, { vy: -180, g: -60, life: 0.7, s0: 0.4, s1: 0.1, alpha: 1, add: true, tint: 0xff6040, world: true });
    }

    // --- Floor cracks glowing where a foot came down hard.
    for (let k = this.cracks.length - 1; k >= 0; k--) {
      const c = this.cracks[k]!;
      c.t += dt;
      if (c.t > 0.9) {
        this.cracks.splice(k, 1);
        continue;
      }
      const a = 1 - c.t / 0.9;
      const x = c.x - this.root.x;
      const y = c.y - this.root.y;
      for (let r = 0; r < 6; r++) {
        const ang = r * 1.05 + 0.3;
        this.under.lineStyle(5, 0x14101c, 0.6 * a).lineBetween(x, y, x + Math.cos(ang) * 70, y + Math.sin(ang) * 26);
        this.under.lineStyle(2, rage ? 0xff5040 : 0xffc060, 0.9 * a).lineBetween(x, y, x + Math.cos(ang) * 64, y + Math.sin(ang) * 24);
      }
    }

    // --- Death: blasts popping all over it, smoke pouring out, the light going out.
    if (b.dead) {
      if (Math.random() < 0.5) {
        const x = (Math.random() - 0.5) * 360;
        const y = -60 - Math.random() * 280;
        this.burst(x, y, 6, 320, Math.random() < 0.5 ? 0xffd070 : 0xff7040);
        this.puff('bom_glo', x, y, { life: 0.3, s0: 0.8, s1: 2.2, alpha: 0.9, add: true, tint: 0xffb050 });
      }
      if (Math.random() < 0.4) this.puff('smoke', (Math.random() - 0.5) * 300, -100 - Math.random() * 200, { vy: -90, drag: 1, life: 1.2, s0: 0.6, s1: 1.8, alpha: 0.6, tint: 0x302838, world: true });
    }
    this.shadow.setPosition(0, 96).setScale(side ? 5.4 : 6.2, 2.2).setAlpha(0.5);
  }

  /** Which knee is in leg slot i this view. */
  private kneeKindAt(lay: ReturnType<typeof omegaLayout>, i: number): 'kneeL' | 'kneeR' {
    return this.legSlot(lay, 'kneeL') === i ? 'kneeL' : 'kneeR';
  }

  private wristKindAt(lay: ReturnType<typeof omegaLayout>, i: number): 'wristL' | 'wristR' {
    return this.armSlot(lay, 'wristL') === i ? 'wristL' : 'wristR';
  }

  /** A foot's ankle at rest in this view. */
  private ankle(G: Geo, i: number): XY {
    return { x: G.ankles[i]!.x + this.foot[i]!.x, y: G.ankles[i]!.y + this.foot[i]!.y };
  }

  /** A foot comes down: dust thrown out, a jolt through the body, grit and (hard) glowing cracks. */
  private land(i: number, view: View, k: number): void {
    const G = GEO[view];
    const a = this.toRoot(this.ankle(G, i));
    const y = a.y + 40;
    this.bump = Math.min(1.4, this.bump + 0.35 * k);
    const n = Math.round(3 + k * 3);
    for (let s = 0; s < n; s++) {
      const dir = (s / n) * Math.PI * 2;
      this.puff('smoke', a.x + Math.cos(dir) * 30, y, { vx: Math.cos(dir) * 220 * Math.min(2, k), vy: Math.sin(dir) * 50 - 20, drag: 3, life: 0.7 + k * 0.15, s0: 0.4 + k * 0.12, s1: 1 + k * 0.3, alpha: 0.55, tint: 0xc0b8cc, world: true });
    }
    if (k >= 0.9) this.burst(a.x, y - 6, Math.round(4 + k * 3), 300, 0xffd890, { world: true });
    if (k >= 2) {
      this.cracks.push({ x: this.root.x + a.x, y: this.root.y + y, t: 0 });
      this.puff('shock', a.x, y, { life: 0.45, s0: 0.6, s1: 3.2, alpha: 0.7, rot: 0, world: true });
      for (let s = 0; s < 5; s++) this.puff('bom_shard', a.x, y - 10, { vx: (Math.random() - 0.5) * 500, vy: -200 - Math.random() * 300, g: 1000, life: 0.7, s0: 0.8, s1: 0.6, alpha: 1, spin: 10, world: true });
    }
  }

  private sparkAt(p: XY, tint: number): void {
    this.puff('spark', p.x + (Math.random() - 0.5) * 30, p.y + (Math.random() - 0.5) * 20, { vx: (Math.random() - 0.5) * 260, vy: -120 - Math.random() * 160, g: 700, life: 0.45, s0: 0.45, s1: 0.1, alpha: 1, add: true, tint });
  }

  private smokeAt(p: XY): void {
    this.puff('smoke', p.x, p.y, { vx: (Math.random() - 0.5) * 30, vy: -70, drag: 0.8, life: 1.1, s0: 0.3, s1: 1, alpha: 0.5, tint: 0x3a3442, world: true });
  }

  private nearest(w: World, b: BossState): XY | null {
    let best: XY | null = null;
    let bd = Infinity;
    for (const q of w.players) {
      if (q.dead) continue;
      const d = Math.hypot(q.x - b.x, q.y - b.y);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return best;
  }

  /** Its hand lasers: the beams the world warns of start at a wrist; that palm charges, then kicks back as it fires. */
  private poseLasers(b: BossState, w: World, lay: ReturnType<typeof omegaLayout>, dt: number): void {
    const goal = [0, 0];
    for (const t of w.telegraphs) {
      if (t.style !== 'beam' || !t.from) continue;
      let wk: 'wristL' | 'wristR' = 'wristL';
      let bd = Infinity;
      for (const k of ['wristL', 'wristR'] as const) {
        const d = Math.hypot(b.x + lay[k].x - t.from.x, b.y + lay[k].y - t.from.y);
        if (d < bd) {
          bd = d;
          wk = k;
        }
      }
      if (bd > 1.6) continue;
      const slot = this.armSlot(lay, wk);
      const last = t.cells[t.cells.length - 1];
      if (last) {
        const a = Math.atan2(last.y - t.from.y, (last.x - t.from.x) * this.faceFlip);
        this.aimL[slot] = Math.max(-0.9, Math.min(0.9, a));
      }
      if (!t.fired) goal[slot] = Math.max(goal[slot]!, clamp01(1 - t.t / Math.max(0.05, t.total)));
      else {
        goal[slot] = Math.max(goal[slot]!, 0.6);
        if (!this.fired.has(t.id)) {
          this.fired.add(t.id);
          this.recoil[slot] = 1;
          const V = this.views[this.faceView];
          const A = V.arms[slot]!;
          const p = this.toRoot({ x: A.palm.x, y: A.palm.y });
          this.burst(p.x, p.y, 12, 420, b.enraged ? 0xff8090 : 0xbff8ff);
          this.puff('bom_glo', p.x, p.y, { life: 0.25, s0: 1.2, s1: 2.6, alpha: 1, add: true, tint: b.enraged ? 0xff5060 : 0x9ff4ff });
        }
      }
    }
    if (this.fired.size > 40) this.fired.clear();
    for (const i of [0, 1]) {
      this.charge[i] = lerp(this.charge[i]!, goal[i]!, Math.min(1, dt * 14));
      this.recoil[i] = Math.max(0, this.recoil[i]! - dt * 3.5);
    }
  }

  /** The grab arm: segments telescoping from the broken wrist to the claw, a cable along them. */
  private poseGrab(b: BossState, on: boolean, time: number): void {
    const m = b.mem ?? {};
    const len = (m.gLen ?? 0) * T;
    const show = on && len > 4 && !b.dead;
    this.claw.setVisible(show);
    if (!show) {
      for (const s of this.segs) s.setVisible(false);
      return;
    }
    const base = { x: ((m.gx ?? b.x) - b.x) * T, y: ((m.gy ?? b.y) - b.y) * T + FOOT_Y - 45 };
    const a = m.gA ?? 0;
    const tip = { x: base.x + Math.cos(a) * len, y: base.y + Math.sin(a) * len };
    const n = Math.min(SEGS, Math.max(1, Math.ceil(len / (OM_LIMB.seg * 0.8))));
    const step = len / n;
    const mirror = Math.cos(a) < 0 ? -1 : 1;
    // The cable, sagging a little, under the segments.
    const sag = 18 + Math.sin(time * 6) * 4;
    this.gfx.lineStyle(12, 0x06060e, 0.95).beginPath().moveTo(base.x, base.y);
    for (let k = 1; k <= 10; k++) {
      const t = k / 10;
      this.gfx.lineTo(lerp(base.x, tip.x, t), lerp(base.y, tip.y, t) + Math.sin(t * Math.PI) * sag);
    }
    this.gfx.strokePath();
    this.gfx.lineStyle(6, MAG, 0.9).beginPath().moveTo(base.x, base.y);
    for (let k = 1; k <= 10; k++) {
      const t = k / 10;
      this.gfx.lineTo(lerp(base.x, tip.x, t), lerp(base.y, tip.y, t) + Math.sin(t * Math.PI) * sag);
    }
    this.gfx.strokePath();
    this.segs.forEach((s, k) => {
      s.setVisible(k < n);
      if (k >= n) return;
      const t = k / n;
      const sc = 1.15 - t * 0.3;
      s.setPosition(base.x + Math.cos(a) * step * k, base.y + Math.sin(a) * step * k).setRotation(a)
        .setScale(Math.max(0.6, (step / OM_LIMB.seg) * 1.18), sc * mirror * 1.45);
    });
    const phase = m.gPhase ?? 0;
    const open = phase === 2 ? 0.05 : phase === 1 ? 0.55 + Math.sin(time * 12) * 0.08 : 0.7;
    this.claw.setPosition(tip.x - Math.cos(a) * 30, tip.y - Math.sin(a) * 30).setRotation(a).setScale(1.5, 1.5 * mirror);
    this.fingers[0]!.setRotation(-open);
    this.fingers[1]!.setRotation(open);
    if (Math.random() < 0.3) this.sparkAt(base, 0xff80c0);
    if (phase === 2 && Math.random() < 0.5) this.sparkAt(tip, 0xffd070);
  }

  /** A missile out of its neck, straight up and off the screen (the world draws its fall); `k` the second of a pair. */
  private launch(V: OView, G: Geo, bx: number, by: number, k = 0): void {
    const nk = this.nukes.find((n) => n.t < 0) ?? this.nukes[0]!;
    // The neck: under where its head sat, between its halo and its core.
    const p = this.toRoot({ x: G.halo.x + bx, y: G.halo.y + 46 + by });
    nk.t = 0;
    nk.wait = 0.28 * k;
    nk.x = p.x;
    nk.y = p.y;
    this.burst(p.x, p.y - 10, 12, 360, 0xffc060);
    for (let k = 0; k < 6; k++) this.puff('smoke', p.x + (Math.random() - 0.5) * 50, p.y, { vx: (Math.random() - 0.5) * 220, vy: -40 + Math.random() * 60, drag: 2, life: 1.2, s0: 0.5, s1: 1.6, alpha: 0.7, tint: 0xd8d0e0, world: true });
    void V;
  }

  private poseNukes(dt: number): void {
    for (const n of this.nukes) {
      if (n.t < 0 || (n.wait ?? 0) > 0) {
        if (n.wait) n.wait = Math.max(0, n.wait - dt);
        n.img.setVisible(false);
        n.fire.setVisible(false);
        continue;
      }
      n.t += dt;
      const y = n.y - 20 - 900 * n.t * n.t - 120 * n.t;
      n.img.setVisible(true).setPosition(n.x, y).setRotation(Math.sin(n.t * 30) * 0.02);
      n.fire.setVisible(true).setPosition(n.x, y + 10).setScale(0.7 + Math.random() * 0.25, 1.2 + Math.random() * 0.4).setAlpha(1);
      if (Math.random() < 0.8) this.puff('smoke', n.x + (Math.random() - 0.5) * 10, y + 16, { vx: (Math.random() - 0.5) * 40, vy: 60, drag: 1.5, life: 1.1, s0: 0.35, s1: 1.2, alpha: 0.6, tint: 0xe0d8e8, world: true });
      if (Math.random() < 0.6) this.puff('spark', n.x, y + 12, { vx: (Math.random() - 0.5) * 80, vy: 260, life: 0.3, s0: 0.5, s1: 0.1, alpha: 1, add: true, tint: 0xffb040, world: true });
      if (n.t > 1.1) n.t = -1;
    }
  }
}
