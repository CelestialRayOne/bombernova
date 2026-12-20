// The Nano Hive's rig: an amber honeycomb tower with a great nanite eye, turning on a heavy plinth that crawls on
// insect legs, with four armoured pillars on its corners. The tower is drawn from the front (the eye and the maw), the
// back (reactor, capacitor tubes) and the side (the eye's hood forward, the spine behind; mirrored for left) and turns
// at once like a cadet; the plinth, the pillars and the arms are the same seen from anywhere (they don't turn: they're
// the four targets on its corners). A pillar breaks open on a crackling tesla coil that glows up as its bolt charges.
// Drinking a flame, the eye gulps light, a green pulse runs through the comb and the crown's hatches spit out bots.
// Its arms fold out of the side it faces and telescope along their lines, razor blades spinning at their tips, sparks
// and grit where they bite the floor.
import Phaser from 'phaser';
import { HIVE } from '../../../core/bossBrains2';
import type { Dir } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { HV_DOOR, HV_EYE, HV_EYE_S, HV_HATCH, HV_MAW, HV_PILLAR_H, HV_SPIRE, HV_TOP, HV_TORUS } from '../../art/bossArt/hive';
import { backOut, BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth, T, type View } from './look';

const PINK = 0xff5fc0;
const PINK_HOT = 0xffb0e6;
const RAGE = 0xff3a5a;
const GREEN = 0x7dff9a;
const CYAN = 0x7ff6ff;
const SPARK = 0xffb04a;
/** Where the tower stands in its box (its foot on the plinth's bearing ring). */
const TOWER_Y = -21;
const CROWN_Y = TOWER_Y + HV_TOP + 6;
/** The pillars' places (tiles from the middle, as the core has them), and where their feet stand below a cell's middle. */
const PILLARS = [{ x: -1.5, y: -1.5 }, { x: 1.5, y: -1.5 }, { x: -1.5, y: 1.5 }, { x: 1.5, y: 1.5 }] as const;
const FEET = 40;
/** The arms: where a housing sits (tiles from the middle along its way), where it bends onto its line. */
const ROOT_A = 1.75;
const ELBOW_A = 2.4;

type Tile = Phaser.GameObjects.TileSprite;

interface TView {
  box: Box;
  cells: Img[];
  tubes: Img | null;
  eye: Img | null;
  eyeGlow: Img;
  /** Light over the lens (it radiates). */
  hot: Img | null;
  eyeAt: { x: number; y: number };
  brows: Img[];
  lid: Img | null;
  maw: Img;
  holes: Img[];
  holeGlow: Img[];
  doors: Img[];
  spireGlow: Img;
  stacks: Img[];
}

interface Pillar {
  box: Box;
  shell: Img[];
  crack: Img;
  beacon: Img;
  stump: Img;
  coil: Img;
  coilGlow: Img;
  feet: Img[];
  arcs: Phaser.GameObjects.Graphics;
  dead: boolean;
  /** The bolt it's charging (telegraph id) and how far along; a flash once it fires. */
  zap: number;
  charge: number;
  flash: number;
}

interface Arm {
  box: Box;
  housH: Img;
  housV: Img;
  elbow: Tile;
  shaftH: Tile;
  shaftV: Tile;
  rim: Img;
  blur: Img;
  blade: Img;
  hub: Img;
  spin: number;
  prevLen: number;
}

export class HiveLook extends BossLook {
  private body!: Box;
  private aura!: Img;
  private pool!: Img;
  private armsBack!: Box;
  private armsFront!: Box;
  /** The arms' housings: under the near pillars (or behind it all, with the arms going up). */
  private housFront!: Box;
  private cablesBack!: Phaser.GameObjects.Graphics;
  private cablesFront!: Phaser.GameObjects.Graphics;
  private legs: Img[] = [];
  /** Its door (owner, 2026-12-20): the doorway's light, the two panels, the light it spills on the floor. */
  private door!: { lit: Img; left: Img; right: Img; spill: Img };
  private views!: Record<View, TView>;
  private pillars: Pillar[] = [];
  private arms: Arm[] = [];
  private armMode: 'none' | 'aim' | 'out' | 'fold' = 'none';
  private armSide: 'front' | 'back' = 'front';
  private gait = 0;
  private blinkAt = 2;
  private prevAbsorb = 0;
  private absorbAt = -10;
  private dying = false;
  private burst2 = false;
  private moteT = 0;

  constructor(scene: Phaser.Scene, b: BossState) {
    super(scene, b, 5);
  }

  protected build(): void {
    this.body = this.box();
    // The light it throws on the floor round it, and its aura.
    this.pool = this.glow(this.body, PINK, 1, 'bhv_glow').setPosition(0, FOOT_Y + 20).setScale(4.6, 3.4).setAlpha(0.2);
    this.aura = this.glow(this.body, PINK, 4.6, 'bhv_glow').setPosition(0, -190).setAlpha(0.2);
    this.armsBack = this.box(this.body);
    for (const k of [0, 1]) this.pillars.push(this.buildPillar(k));
    this.cablesBack = this.scene.add.graphics();
    this.body.add(this.cablesBack);
    // Crawler legs under the plinth: two pairs at the front (the far ones hidden by it).
    for (const [x, y] of [[-128, 18], [-54, 30], [54, 30], [128, 18]] as const) {
      const leg = this.part('bhv_leg', this.body).setPosition(x, y);
      if (x < 0) leg.setScale(-1, 1);
      this.legs.push(leg);
    }
    this.part('bhv_plinth', this.body).setPosition(0, FOOT_Y);
    this.views = { front: this.buildView('front'), back: this.buildView('back'), side: this.buildView('side') };
    // The door, in the plinth's front (in front of the tower, which stands back on the deck).
    const dy = FOOT_Y + HV_DOOR.foot;
    this.part('bhv_pdoor', this.body).setPosition(0, dy);
    const sill = dy - 6;
    this.door = {
      lit: this.part('bhv_pdoorLit', this.body, false).setPosition(0, sill).setAlpha(0),
      left: this.part('bhv_pdoorP', this.body).setPosition(-HV_DOOR.w / 2, sill),
      right: this.part('bhv_pdoorP', this.body).setPosition(HV_DOOR.w / 2, sill).setScale(-1, 1),
      spill: this.glow(this.body, GREEN, 1, 'bhv_glow').setPosition(0, dy + 14).setScale(1.2, 0.5).setAlpha(0),
    };
    this.cablesFront = this.scene.add.graphics();
    this.body.add(this.cablesFront);
    this.housFront = this.box(this.body);
    for (const k of [2, 3]) this.pillars.push(this.buildPillar(k));
    this.armsFront = this.box(this.body);
    for (let k = 0; k < 5; k++) this.arms.push(this.buildArm());
  }

  private buildPillar(k: number): Pillar {
    const p = PILLARS[k]!;
    const box = this.box(this.body, p.x * T, FOOT_Y + p.y * T + FEET);
    const feet = [-30, 30].map((x) => this.part('bhv_pfoot', box, false).setPosition(x, -14));
    const stump = this.part('bhv_stump', box, false).setVisible(false);
    const coil = this.part('bhv_coil', box, false).setPosition(0, HV_TORUS + 156).setScale(1.3, 1).setVisible(false);
    const pillar = this.part('bhv_pillar', box, false);
    const crack = this.part('bhv_pcrack', box, false).setAlpha(0);
    const cap = this.part('bhv_pcap', box, false).setPosition(0, -HV_PILLAR_H + 4);
    const beacon = this.glow(box, PINK, 0.5, 'bhv_glow').setPosition(0, -HV_PILLAR_H - 22);
    const coilGlow = this.glow(box, CYAN, 0.6, 'bhv_glow').setPosition(0, HV_TORUS).setVisible(false);
    const arcs = this.scene.add.graphics();
    box.add(arcs);
    return { box, shell: [pillar, cap], crack, beacon, stump, coil, coilGlow, feet, arcs, dead: false, zap: -1, charge: 0, flash: 0 };
  }

  private buildView(v: View): TView {
    const box = this.box(this.body).setVisible(v === 'front');
    const stacks: Img[] = [];
    // From the front the stacks rise behind the crown.
    if (v === 'front') for (const s of [-1, 1]) stacks.push(this.part('bhv_stack', box).setPosition(s * 74, CROWN_Y - 28));
    const key = v === 'front' ? 'tower' : v === 'back' ? 'towerB' : 'towerS';
    const c = v === 'front' ? 'F' : v === 'back' ? 'B' : 'S';
    this.part(`bhv_${key}`, box).setPosition(0, TOWER_Y);
    const cells = [0, 1, 2].map((k) => this.part(`bhv_cells${c}${k}`, box, false).setPosition(0, TOWER_Y).setBlendMode(Phaser.BlendModes.ADD).setTint(PINK));
    const tubes = v === 'back' ? this.part('bhv_tubes', box, false).setPosition(0, TOWER_Y).setBlendMode(Phaser.BlendModes.ADD).setTint(PINK) : null;
    const eyeAt = v === 'side' ? { x: HV_EYE_S.x + 10, y: TOWER_Y + HV_EYE_S.y } : v === 'front' ? { x: 0, y: TOWER_Y + HV_EYE.y } : { x: 0, y: TOWER_Y + 130 - 314 };
    const maw = this.glow(box, PINK, 0.7, 'bhv_glow').setPosition(v === 'side' ? 134 : 0, TOWER_Y + HV_MAW.y).setAlpha(v === 'back' ? 0 : 0.6);
    const eyeGlow = this.glow(box, PINK, v === 'back' ? 0.7 : 1.1, 'bhv_glow').setPosition(eyeAt.x, eyeAt.y);
    let eye: Img | null = null;
    let lid: Img | null = null;
    let hot: Img | null = null;
    const brows: Img[] = [];
    if (v === 'front') {
      eye = this.part('bhv_iris', box, false).setPosition(eyeAt.x, eyeAt.y);
      hot = this.glow(box, PINK, 0.5, 'bhv_glow').setPosition(eyeAt.x, eyeAt.y);
      lid = this.part('bhv_lidB', box).setPosition(0, eyeAt.y + 56);
      for (const s of [-1, 1]) brows.push(this.part('bhv_brow', box).setPosition(s * 70, eyeAt.y - 56).setScale(-s, 1));
    } else if (v === 'side') {
      eye = this.part('bhv_eyeS', box, false).setPosition(HV_EYE_S.x + 4, eyeAt.y);
      hot = this.glow(box, PINK, 0.4, 'bhv_glow').setPosition(HV_EYE_S.x + 16, eyeAt.y);
    }
    if (v === 'side') stacks.push(this.part('bhv_stack', box).setPosition(-92, CROWN_Y - 6));
    this.part('bhv_crown', box).setPosition(0, CROWN_Y);
    const holes: Img[] = [];
    const holeGlow: Img[] = [];
    const doors: Img[] = [];
    for (const h of HV_HATCH) {
      holes.push(this.part('bhv_hatch', box, false).setPosition(h.x, CROWN_Y + h.y).setTint(0x40303a));
      holeGlow.push(this.glow(box, GREEN, 0.5, 'bhv_glow').setPosition(h.x, CROWN_Y + h.y).setAlpha(0));
      doors.push(this.part('bhv_hdoor', box).setPosition(h.x, CROWN_Y + h.y - 15));
    }
    this.part('bhv_spire', box).setPosition(0, CROWN_Y + HV_SPIRE + 8);
    const spireGlow = this.glow(box, PINK, 0.4, 'bhv_glow').setPosition(0, CROWN_Y + HV_SPIRE + 8 - 72);
    if (v === 'back') for (const s of [-1, 1]) stacks.push(this.part('bhv_stack', box).setPosition(s * 52, CROWN_Y + 2));
    return { box, cells, tubes, eye, eyeGlow, hot, eyeAt, brows, lid, maw, holes, holeGlow, doors, spireGlow, stacks };
  }

  private buildArm(): Arm {
    const box = this.box(this.armsFront).setVisible(false);
    const housH = this.part('bhv_housH', this.housFront).setVisible(false);
    const housV = this.part('bhv_housV', this.housFront).setVisible(false);
    const elbow = this.scene.add.tileSprite(0, 0, 10, 36, 'bhv_armH').setOrigin(0, 0.5);
    const shaftH = this.scene.add.tileSprite(0, 0, 10, 36, 'bhv_armH').setOrigin(0, 0.5);
    const shaftV = this.scene.add.tileSprite(0, 0, 36, 10, 'bhv_armV').setOrigin(0.5, 0);
    box.add([elbow, shaftH, shaftV]);
    const rim = this.part('bhv_blade', box, false).setTint(0x2a1a14);
    const blur = this.glow(box, SPARK, 0.9, 'bhv_glow').setAlpha(0);
    const blade = this.part('bhv_blade', box);
    const hub = this.part('bhv_hub', box);
    return { box, housH, housV, elbow, shaftH, shaftV, rim, blur, blade, hub, spin: 0, prevLen: 0 };
  }

  /** It faces the way its arms go while they're out (and as they fold back). */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    if (b.dead) return null;
    const m = b.mem ?? {};
    if ((b.action === 'armsAim' || b.action === 'arms' || this.armMode === 'fold') && m.armD !== undefined) return m.armD as Dir;
    return super.forcedFacing(b, w);
  }

  /** A jagged bolt of light between two points (in a graphics' space). */
  private zag(g: Phaser.GameObjects.Graphics, x0: number, y0: number, x1: number, y1: number, col: number, a: number, wide = 1): void {
    const n = 6;
    const pts: { x: number; y: number }[] = [{ x: x0, y: y0 }];
    const len = Math.hypot(x1 - x0, y1 - y0);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      pts.push({ x: lerp(x0, x1, t) + (Math.random() - 0.5) * len * 0.3, y: lerp(y0, y1, t) + (Math.random() - 0.5) * len * 0.3 });
    }
    pts.push({ x: x1, y: y1 });
    for (const [lw, c, al] of [[7 * wide, col, 0.3 * a], [2.5 * wide, 0xffffff, 0.95 * a]] as const) {
      g.lineStyle(lw, c, al);
      g.beginPath();
      g.moveTo(pts[0]!.x, pts[0]!.y);
      for (const p of pts) g.lineTo(p.x, p.y);
      g.strokePath();
    }
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const m = b.mem ?? {};
    const rage = b.enraged && !b.dead;
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;
    const vw = this.faceView;
    const flip = this.faceFlip;
    const v = this.views[vw];
    if (this.turned) for (const k of ['front', 'back', 'side'] as const) this.views[k].box.setVisible(k === vw);

    // --- Its crawl: the plinth's legs step in a slow ripple, the whole machine rolls a little with each step.
    const sp = Math.hypot(this.vel.x, this.vel.y);
    const moving = sp > 6 && !b.dead;
    this.gait += dt * (moving ? 3.2 + sp / 30 : 0) * (rage ? 1.4 : 1);
    const roll = moving ? Math.sin(this.gait * 2) : 0;
    const quake = b.dead ? (Math.random() - 0.5) * 8 * (1 - dk * 0.5) : 0;
    this.body.setPosition(roll * 1.5 + quake, Math.abs(roll) * -2 + Math.sin(time * 1.3) * 1.5);
    this.shadow.setPosition(0, FOOT_Y + 30).setScale(5.6, 13).setAlpha(0.32);
    this.legs.forEach((leg, i) => {
      const ph = this.gait * 2 + i * Math.PI * 0.5;
      const lift = moving ? Math.max(0, Math.sin(ph)) : 0;
      leg.setRotation((Math.cos(ph) * 0.18 * (moving ? 1 : 0) - lift * 0.15) * Math.sign(leg.scaleX) + (b.dead ? dk * 0.5 * Math.sign(leg.scaleX) : 0));
      leg.y = (i === 0 || i === 3 ? 18 : 30) - lift * 6;
      if (moving && lift > 0.95 && Math.random() < 0.15) this.puff('smoke', leg.x + Math.sign(leg.scaleX) * 50, leg.y + 70, { vy: -10, vx: (Math.random() - 0.5) * 30, life: 0.7, s0: 0.3, s1: 0.8, alpha: 0.35, tint: 0xb0a090, world: true, back: true });
    });

    // --- The tower: a slow sway, sinking and tilting as it dies.
    const tilt = roll * 0.006 + (b.dead ? dk * dk * 0.08 : 0) + (b.dead ? Math.sin(time * 40) * 0.01 : 0);
    v.box.setPosition(0, dk * dk * 70).setRotation(tilt).setScale(flip, 1);
    const toRoot = (x: number, y: number) => ({
      x: this.body.x + flip * x * Math.cos(tilt) - y * Math.sin(tilt),
      y: this.body.y + dk * dk * 70 + flip * x * Math.sin(tilt) + y * Math.cos(tilt),
    });

    // --- Absorbing a flame: the eye gulps the light, a green pulse runs down the comb, the hatches spit bots out.
    const absorb = m.absorb ?? 0;
    if (absorb !== this.prevAbsorb && absorb > w.time) this.absorbAt = time;
    this.prevAbsorb = absorb;
    const ak = (time - this.absorbAt) / 1.8;
    const absorbing = ak >= 0 && ak < 1 && !b.dead;
    const gulp = absorbing ? hump(clamp01(ak / 0.3)) : 0;
    const green = absorbing ? clamp01(1 - Math.abs(ak - 0.35) / 0.35) : 0;
    const open = absorbing ? clamp01(Math.min((ak - 0.18) / 0.12, (0.95 - ak) / 0.2)) : 0;

    // --- The arms' moment: unfolding (aim), out, folding back.
    const act = b.action;
    if (this.began(b, 'armsAim')) this.armMode = 'aim';
    if (act === 'arms') this.armMode = 'out';
    if (this.began(b, 'cast') && this.armMode === 'out') this.armMode = 'fold';
    if (this.armMode === 'fold' && (act !== 'cast' || this.inAction(time) > 0.55)) this.armMode = 'none';
    if (this.armMode === 'aim' && act !== 'armsAim' && act !== 'arms') this.armMode = 'none';
    const aimK = act === 'armsAim' ? clamp01(this.inAction(time) / Math.max(0.3, this.inAction(time) + b.timer)) : 0;
    const armHeat = this.armMode === 'aim' ? aimK : this.armMode === 'out' ? 1 : 0;

    // --- Nanites: the comb twinkles in three groups, a wave climbing it; hot red enraged, green as it drinks.
    const speed = rage ? 2.4 : 1;
    const baseTint = green > 0.05 ? GREEN : rage ? RAGE : armHeat > 0.3 ? 0xff7a60 : PINK;
    for (let k = 0; k < 3; k++) {
      const tw = 0.5 + 0.5 * Math.sin(time * 2.2 * speed + k * 2.1);
      const fl = rage && Math.random() < 0.08 ? 0.3 : 1;
      v.cells[k]!.setTint(baseTint).setAlpha(clamp01((0.35 + tw * 0.5 + green * 0.6 + armHeat * 0.25) * fl * (1 - dk * (0.6 + Math.random() * 0.4))));
    }
    v.tubes?.setTint(baseTint).setAlpha(clamp01(0.55 + 0.3 * Math.sin(time * 3 * speed) + green * 0.5 + gulp * 0.4) * (1 - dk));
    const glowPulse = 0.5 + 0.5 * Math.sin(time * 1.6 * speed);
    this.aura.setTint(green > 0.05 ? GREEN : rage ? RAGE : PINK).setScale(4.4 + glowPulse * 0.4 + green * 1.2).setAlpha((0.16 + glowPulse * 0.06 + green * 0.2 + (rage ? 0.08 : 0)) * (1 - dk));
    this.pool.setTint(green > 0.05 ? GREEN : rage ? RAGE : PINK).setAlpha((0.14 + glowPulse * 0.06 + green * 0.2 + armHeat * 0.08) * (1 - dk));
    v.maw.setTint(baseTint).setAlpha(vw === 'back' ? 0 : (0.45 + glowPulse * 0.3 + armHeat * 0.3) * (1 - dk));
    v.spireGlow.setTint(rage ? RAGE : PINK).setScale(0.35 + (Math.sin(time * 5 * speed) > 0.6 ? 0.25 : 0)).setAlpha(1 - dk);

    // --- The eye: tracking the cadet, blinking, scowling enraged; it gulps (shrinks to a point, then flares green).
    const p = w.players.find((q) => !q.dead) ?? w.player;
    const ex = p.x - b.x;
    const ey = p.y - b.y;
    const el = Math.max(1, Math.hypot(ex, ey));
    if (time > this.blinkAt) this.blinkAt = time + 2.5 + Math.random() * 3;
    const blink = this.blinkAt - time > 0 && this.blinkAt - time < 0.16 ? hump((0.16 - (this.blinkAt - time)) / 0.16) : 0;
    const shut = Math.max(blink, b.dead ? smooth(dk * 1.4) : 0);
    const eyeTint = b.dead ? 0x553344 : green > 0.05 || gulp > 0.05 ? GREEN : rage ? RAGE : armHeat > 0.3 ? 0xff6a50 : 0xff8ad8;
    if (vw === 'front' && v.eye) {
      const look = 11;
      v.eye.setPosition(v.eyeAt.x + (ex / el) * look, v.eyeAt.y + (ey / el) * look * 0.7).setTint(eyeTint).setScale(1 - gulp * 0.35 + armHeat * 0.08).setRotation(time * (rage ? 2 : 0.4) + gulp * 4);
      const scowl = rage ? 0.3 : armHeat * 0.22;
      for (const [i, br] of v.brows.entries()) {
        const s = i === 0 ? -1 : 1;
        br.setPosition(s * 70, v.eyeAt.y - 56 + shut * 44 + (rage ? 8 : 0)).setRotation(-s * (scowl + shut * 0.05));
      }
      v.lid?.setY(v.eyeAt.y + 56 - shut * 40);
    } else if (vw === 'side' && v.eye) {
      v.eye.setTint(eyeTint).setScale(1.15 * (1 - shut * 0.6), 1.15 * (1 - shut * 0.8));
    }
    const eg = gulp > 0 ? 1.1 - gulp * 0.9 + (ak > 0.25 ? 1.2 * (1 - ak) : 0) : 1;
    v.eyeGlow.setTint(eyeTint).setScale((vw === 'back' ? 0.7 : 1.05) * (eg + armHeat * 0.4 + glowPulse * 0.1)).setAlpha((0.75 + armHeat * 0.25) * (1 - shut * 0.8));
    v.hot?.setTint(eyeTint).setScale(0.45 + armHeat * 0.2 + gulp * 0.6).setAlpha((0.3 + armHeat * 0.35 + (rage ? 0.25 : 0) + gulp * 0.5) * (1 - shut));
    const eyeR = toRoot(v.eyeAt.x, v.eyeAt.y);
    if (gulp > 0.05) {
      // Light pulled in from all round into the eye.
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + time * 3;
        const r0 = 260 * (1 - ((ak * 3 + k * 0.13) % 1));
        const r1 = r0 + 60;
        this.gfx.lineStyle(5, GREEN, 0.35 * gulp).lineBetween(eyeR.x + Math.cos(a) * r1, eyeR.y + Math.sin(a) * r1 * 0.8, eyeR.x + Math.cos(a) * r0, eyeR.y + Math.sin(a) * r0 * 0.8);
        this.gfx.lineStyle(2, 0xffffff, 0.7 * gulp).lineBetween(eyeR.x + Math.cos(a) * r1, eyeR.y + Math.sin(a) * r1 * 0.8, eyeR.x + Math.cos(a) * r0, eyeR.y + Math.sin(a) * r0 * 0.8);
      }
    }

    // --- The crown's hatches: open as it drinks, a green glow inside, a bot shooting out of each.
    for (let k = 0; k < 3; k++) {
      v.doors[k]!.setScale(1, 1 - open * 0.85).setY(CROWN_Y + HV_HATCH[k]!.y - 15 - open * 6);
      v.holes[k]!.setTint(open > 0.05 ? GREEN : 0x40303a);
      v.holeGlow[k]!.setAlpha(open * 0.9).setScale(0.45 + open * 0.3);
    }
    if (absorbing && ak > 0.22 && ak < 0.22 + dt / 1.8 + 0.001) {
      for (let k = 0; k < 3; k++) {
        const h = toRoot(HV_HATCH[k]!.x, CROWN_Y + HV_HATCH[k]!.y);
        const a = -Math.PI / 2 + (k - 1) * 0.9;
        this.puff('bhv_glow', h.x, h.y, { vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, g: 900, life: 0.8, s0: 0.5, s1: 0.2, alpha: 1, add: true, tint: GREEN, world: true });
        this.burst(h.x, h.y, 6, 220, GREEN);
      }
      this.puff('shock', eyeR.x, eyeR.y, { life: 0.5, s0: 0.3, s1: 2.6, alpha: 0.8, add: true, tint: GREEN, rot: 0 });
    }
    if (open > 0.3 && Math.random() < 0.5) {
      const h = toRoot(HV_HATCH[Math.floor(Math.random() * 3)]!.x, CROWN_Y - 40);
      this.puff('dot', h.x, h.y, { vx: (Math.random() - 0.5) * 120, vy: -120 - Math.random() * 80, life: 0.6, s0: 0.5, s1: 0.1, alpha: 1, add: true, tint: GREEN });
    }

    // --- Its door: sliding open when it's hit with its pillars up, three chargers out one by one, then shut.
    const dk2 = hiveDoorOpen(m.doorAt === undefined ? -1 : w.time - m.doorAt);
    this.door.left.setScale(1 - 0.92 * dk2, 1);
    this.door.right.setScale(-(1 - 0.92 * dk2), 1);
    this.door.lit.setAlpha(dk2 * (0.8 + 0.2 * Math.sin(time * 9)));
    this.door.spill.setAlpha(dk2 * 0.55);

    // --- Stacks: lazy pink-grey smoke (thick and red enraged, black as it dies).
    for (const st of v.stacks) {
      if (Math.random() < (rage ? 0.4 : 0.12) + dk * 0.4) {
        const top = toRoot(st.x, st.y - 84);
        this.puff('smoke', top.x, top.y, { vx: (Math.random() - 0.5) * 20 - this.vel.x * 0.3, vy: -60, drag: 1, life: 1.2, s0: 0.3, s1: 1.1, alpha: 0.35, tint: b.dead ? 0x201820 : rage ? 0xa05060 : 0xb8a0b0, world: true, back: true });
      }
    }

    // --- Nanite motes swarming round it.
    this.moteT -= dt;
    if (this.moteT <= 0 && !b.dead) {
      this.moteT = rage ? 0.05 : 0.14;
      const a = Math.random() * Math.PI * 2;
      const r = 150 + Math.random() * 80;
      this.puff('dot', Math.cos(a) * r, -200 + Math.sin(a) * r * 0.7, { vx: -Math.sin(a) * 90, vy: Math.cos(a) * 60 - 20, life: 1, s0: 0.35, s1: 0.1, alpha: 0.9, add: true, tint: rage ? RAGE : green > 0.05 ? GREEN : PINK_HOT });
    }

    // --- Pillars: cracking with damage, flashing when hit; broken open on a coil that crackles and charges its bolts.
    const zaps = w.telegraphs.filter((t) => t.style === 'zap' && t.from);
    this.cablesBack.clear();
    this.cablesFront.clear();
    for (let k = 0; k < 4; k++) this.posePillar(k, b, time, zaps, rage, dk);

    // --- Its arms.
    this.poseArms(b, w, time, dk);

    // --- Enraged: arcs crackle over the tower, the spire spits sparks.
    if (rage && Math.random() < 0.25) {
      const a = toRoot((Math.random() - 0.5) * 200, -60 - Math.random() * 220);
      const c = toRoot((Math.random() - 0.5) * 200, -60 - Math.random() * 220);
      this.zag(this.gfx, a.x, a.y, c.x, c.y, RAGE, 0.8, 0.7);
    }
    if (rage && Math.random() < 0.3) {
      const s = toRoot(0, CROWN_Y + HV_SPIRE - 64);
      this.burst(s.x, s.y, 2, 200, Math.random() < 0.5 ? RAGE : 0xffffff, { g: 400 });
    }

    // --- Death: the comb goes dark, sparks and smoke pour out, it sinks; then it bursts into a cloud of nanites.
    if (b.dead) {
      if (!this.dying) {
        this.dying = true;
        this.burst(eyeR.x, eyeR.y, 16, 400, PINK);
      }
      if (Math.random() < 0.6) {
        const at = toRoot((Math.random() - 0.5) * 220, -40 - Math.random() * 300);
        this.burst(at.x, at.y, 3, 300, Math.random() < 0.5 ? PINK : SPARK, { g: 500 });
      }
      if (Math.random() < 0.4) this.puff('smoke', (Math.random() - 0.5) * 300, -80 - Math.random() * 200, { vy: -70, life: 1.1, s0: 0.6, s1: 1.8, alpha: 0.5, tint: 0x2a2028, world: true });
      // Blasts bursting out of its seams.
      if (Math.random() < 0.12 + dk * 0.3) {
        const at = toRoot((Math.random() - 0.5) * 240, -30 - Math.random() * 320);
        this.puff('bhv_glow', at.x, at.y, { life: 0.3, s0: 0.3, s1: 1.2, alpha: 1, add: true, tint: Math.random() < 0.5 ? 0xffb040 : PINK_HOT, world: true });
        this.puff('smoke', at.x, at.y, { vy: -90, life: 0.9, s0: 0.5, s1: 1.4, alpha: 0.6, tint: 0x1a1418, world: true });
      }
      if (dk > 0.84) this.fade = Math.max(0, 1 - (dk - 0.84) / 0.12);
      if (dk > 0.8 && !this.burst2) {
        this.burst2 = true;
        const c = toRoot(0, -200);
        for (let k = 0; k < 26; k++) {
          const a = Math.random() * Math.PI * 2;
          const s2 = 250 + Math.random() * 500;
          this.puff('bhv_shard', c.x + Math.cos(a) * 60, c.y + Math.sin(a) * 100, { vx: Math.cos(a) * s2, vy: Math.sin(a) * s2 - 250, g: 900, life: 1, s0: 0.8 + Math.random() * 0.8, s1: 0.6, alpha: 1, spin: (Math.random() - 0.5) * 16, world: true });
        }
        for (let k = 0; k < 30; k++) {
          const a = Math.random() * Math.PI * 2;
          this.puff('dot', c.x, c.y, { vx: Math.cos(a) * 500, vy: Math.sin(a) * 400, drag: 2, life: 1, s0: 0.6, s1: 0.1, alpha: 1, add: true, tint: PINK_HOT, world: true });
        }
        this.puff('shock', c.x, c.y, { life: 0.5, s0: 0.4, s1: 5, alpha: 0.9, add: true, tint: 0xffc0e8, rot: 0, world: true });
        this.puff('bhv_glow', c.x, c.y, { life: 0.4, s0: 1.5, s1: 6, alpha: 1, add: true, tint: 0xffffff, world: true });
      }
    }
  }

  private posePillar(k: number, b: BossState, time: number, zaps: World['telegraphs'], rage: boolean, dk: number): void {
    const pl = this.pillars[k]!;
    const pt = b.parts?.[k];
    const P = PILLARS[k]!;
    const dead = !!pt?.dead;
    const dt = this.dt;
    const g = pl.arcs.clear();
    // The moment it breaks: armour bursting off, a flash, the coil standing up out of the wreck.
    if (dead && !pl.dead) {
      const x = pl.box.x;
      const y = pl.box.y - 110;
      for (let i = 0; i < 12; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
        const s = 300 + Math.random() * 400;
        this.puff('bhv_shard', x, y + Math.random() * 80, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 1100, life: 0.9, s0: 0.9 + Math.random() * 0.6, s1: 0.7, alpha: 1, spin: (Math.random() - 0.5) * 18, world: true });
      }
      this.burst(x, y, 14, 420, SPARK);
      this.puff('bhv_glow', x, y, { life: 0.35, s0: 1, s1: 3.4, alpha: 1, add: true, tint: 0xfff0c0 });
      for (let i = 0; i < 5; i++) this.puff('smoke', x + (Math.random() - 0.5) * 60, y + Math.random() * 60, { vy: -80, vx: (Math.random() - 0.5) * 80, life: 1.2, s0: 0.6, s1: 1.6, alpha: 0.55, tint: 0x302830, world: true });
    }
    pl.dead = dead;
    for (const i of pl.shell) i.setVisible(!dead);
    pl.crack.setVisible(!dead);
    pl.beacon.setVisible(!dead);
    pl.stump.setVisible(dead);
    pl.coil.setVisible(dead);
    pl.coilGlow.setVisible(dead);
    const hit = (pt?.flash ?? 0) > 0;
    for (const i of [...pl.shell, pl.stump, pl.coil]) {
      if (hit || (b.flash > 0 && b.dead)) i.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      // The far pair a shade darker, so the four read as four.
      else i.setTint(rage ? 0xffc8c8 : k < 2 ? 0xd6d0dc : 0xffffff).setTintMode(Phaser.TintModes.MULTIPLY);
    }
    const dmg = pt ? 1 - pt.hp / Math.max(1, pt.maxHp) : 0;
    pl.crack.setAlpha(clamp01(dmg * 1.5 - 0.1));
    const jig = hit ? (Math.random() - 0.5) * 6 : 0;
    pl.shell[0]!.x = jig;
    pl.shell[1]!.x = jig;
    pl.crack.x = jig;
    // Its feet shuffle with the crawl.
    pl.feet.forEach((f, i) => f.setY(-14 - Math.max(0, Math.sin(this.gait * 2 + k + i * Math.PI)) * (Math.hypot(this.vel.x, this.vel.y) > 6 ? 7 : 0)));
    // Dying: each pillar buckles outward and sinks, shaking.
    pl.box.y = FOOT_Y + P.y * T + FEET + dk * dk * 40;
    pl.box.x = P.x * T + (b.dead ? (Math.random() - 0.5) * 4 * dk + Math.sign(P.x) * dk * dk * 30 : 0);
    pl.box.rotation = b.dead ? Math.sign(P.x) * dk * dk * 0.35 : 0;
    const beat = 0.5 + 0.5 * Math.sin(time * (rage ? 8 : 3) + k * 1.7);
    const failing = dmg > 0.6 && Math.random() < 0.15;
    pl.beacon.setTint(rage ? RAGE : PINK).setScale(0.35 + beat * 0.2).setAlpha((failing ? 0.2 : 0.6 + beat * 0.4) * (1 - dk));
    if (!dead && dmg > 0.5 && Math.random() < dmg * 0.12) {
      this.puff('spark', pl.box.x + (Math.random() - 0.5) * 60, pl.box.y - 40 - Math.random() * 140, { vx: (Math.random() - 0.5) * 160, vy: -120, g: 600, life: 0.4, s0: 0.4, s1: 0.1, alpha: 1, add: true, tint: SPARK });
    }

    // Its cable to the tower: from the cap to the tower's shoulder; severed when it's broken.
    const cg = k < 2 ? this.cablesBack : this.cablesFront;
    const sx = Math.sign(P.x);
    const top = { x: pl.box.x - sx * 20, y: pl.box.y - HV_PILLAR_H + 10 };
    const tw = { x: sx * 96, y: k < 2 ? -280 : -150 };
    const pulseU = (time * 0.7 + k * 0.25) % 1;
    if (!dead) {
      const mx = (top.x + tw.x) / 2;
      const my = Math.max(top.y, tw.y) + 40;
      const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(top.x, top.y), new Phaser.Math.Vector2(mx, my), new Phaser.Math.Vector2(tw.x, tw.y));
      const pts = curve.getPoints(12);
      cg.lineStyle(11, 0x06060e, 0.95).strokePoints(pts);
      cg.lineStyle(6, 0x5a3a20, 1).strokePoints(pts);
      cg.lineStyle(2, PINK, 0.8).strokePoints(pts);
      const q = curve.getPoint(1 - pulseU);
      cg.fillStyle(0xffffff, 0.9 * (1 - dk)).fillCircle(q.x, q.y, 3.5);
      cg.fillStyle(PINK, 0.4 * (1 - dk)).fillCircle(q.x, q.y, 8);
    } else {
      // A torn stub swinging from the tower, sparking.
      const end = { x: tw.x + sx * 22 + Math.sin(time * 2 + k) * 6, y: tw.y + 50 };
      cg.lineStyle(11, 0x06060e, 0.95).lineBetween(tw.x, tw.y, end.x, end.y);
      cg.lineStyle(6, 0x5a3a20, 1).lineBetween(tw.x, tw.y, end.x, end.y);
      if (Math.random() < 0.2) this.puff('spark', end.x, end.y, { vx: (Math.random() - 0.5) * 150, vy: -60, g: 700, life: 0.35, s0: 0.35, s1: 0.1, alpha: 1, add: true, tint: CYAN });
    }

    if (!dead) {
      pl.zap = -1;
      pl.charge = 0;
      return;
    }
    // The coil: charging as its bolt is warned (brighter to the end), a blinding flash as it fires.
    const wx = b.x + P.x;
    const wy = b.y + P.y;
    const mine = zaps.find((t) => Math.abs(t.from!.x - wx) < 0.6 && Math.abs(t.from!.y - wy) < 0.6 && !t.fired);
    if (mine) {
      pl.zap = mine.id;
      pl.charge = clamp01(1 - mine.t / Math.max(0.01, mine.total));
    } else if (pl.zap >= 0) {
      pl.zap = -1;
      pl.charge = 0;
      pl.flash = 1;
      this.burst(pl.box.x, pl.box.y + HV_TORUS, 12, 360, CYAN);
      this.puff('bhv_glow', pl.box.x, pl.box.y + HV_TORUS, { life: 0.3, s0: 1, s1: 3, alpha: 1, add: true, tint: 0xffffff });
    }
    pl.flash = Math.max(0, pl.flash - dt * 3);
    const c = pl.charge;
    const hum = 0.5 + 0.5 * Math.sin(time * 20 + k);
    pl.coilGlow.setScale(0.85 + c * 1.6 + pl.flash * 1.5 + hum * 0.1).setAlpha(clamp01(0.65 + c * 0.35 + pl.flash) * (1 - dk)).setTint(c > 0.75 || pl.flash > 0.2 ? 0xe0ffff : CYAN);
    pl.coil.setTint(c > 0.85 ? 0xd8ffff : 0xffffff).setTintMode(Phaser.TintModes.MULTIPLY);
    // Arcs: crackling from the toroid down to the wreck; more and longer as it charges.
    const n = Math.random() < 0.6 + c * 0.4 ? 1 + Math.floor(c * 3) : 0;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 28 + Math.random() * (24 + c * 40);
      this.zag(g, 0, HV_TORUS, Math.cos(a) * r, HV_TORUS + 20 + Math.abs(Math.sin(a)) * r * 0.9, CYAN, 0.9 * (1 - dk), 0.6 + c * 0.5);
    }
    if (c > 0.6 && Math.random() < 0.6) {
      // Reaching up for the bolt.
      this.zag(g, 0, HV_TORUS, (Math.random() - 0.5) * 30, HV_TORUS - 40 - c * 50, CYAN, c, 0.8);
    }
    if (c > 0.3 && Math.random() < 0.4) this.puff('spark', pl.box.x + (Math.random() - 0.5) * 50, pl.box.y + HV_TORUS + (Math.random() - 0.5) * 20, { vx: (Math.random() - 0.5) * 200, vy: -100, g: 400, life: 0.3, s0: 0.35, s1: 0.1, alpha: 1, add: true, tint: CYAN });
  }

  private poseArms(b: BossState, w: World, time: number, dk: number): void {
    void w;
    const m = b.mem ?? {};
    const dt = this.dt;
    const mode = this.armMode;
    if (mode === 'none' || m.armD === undefined || b.dead) {
      for (const a of this.arms) {
        a.box.setVisible(false);
        a.housH.setVisible(false);
        a.housV.setVisible(false);
      }
      return;
    }
    const d = m.armD as Dir;
    const horiz = d === 1 || d === 3;
    const s = d === 1 || d === 2 ? 1 : -1;
    // Arms going up run behind it, the rest in front.
    const side = d === 0 ? 'back' : 'front';
    if (side !== this.armSide) {
      this.armSide = side;
      const to = side === 'back' ? this.armsBack : this.armsFront;
      for (const a of this.arms) to.add(a.box);
      for (const a of this.arms) (side === 'back' ? this.armsBack : this.housFront).add([a.housH, a.housV]);
    }
    const perp0 = horiz ? b.y : b.x;
    const tIn = this.inAction(time);
    const u = mode === 'aim' ? backOut(clamp01(tIn / 0.5)) : mode === 'fold' ? 1 - smooth(tIn / 0.5) : 1;
    const back = m.armBack ?? 0;
    const armT = m.armT ?? 0;
    /** A point (tiles along its way, tiles across) in the root's space. */
    const at = (al: number, pp: number) => (horiz ? { x: s * al * T, y: FOOT_Y + pp * T } : { x: pp * T, y: FOOT_Y + s * al * T });
    for (let k = 0; k < 5; k++) {
      const a = this.arms[k]!;
      const n = m[`armN${k}`] ?? 0;
      const line = m[`armL${k}`];
      if (line === undefined || n <= 0) {
        a.box.setVisible(false);
        a.housH.setVisible(false);
        a.housV.setVisible(false);
        continue;
      }
      a.box.setVisible(true);
      const perp = line - perp0;
      const ap = Math.abs(perp);
      const rootP = Math.sign(perp) * (ap <= 1.5 ? ap : 1.5 + (ap - 1.5) * 0.25);
      const len = mode === 'out' ? (back > 0 ? Math.max(0, n - back * HIVE.arms.back) : Math.min(n, armT * HIVE.arms.v)) : 0;
      const R = at(lerp(1.1, ROOT_A, u), rootP);
      const E = at(ELBOW_A, perp);
      const tipA = Math.max(ELBOW_A, 2 + len);
      const tip = u < 1 ? { x: lerp(R.x, E.x, u), y: lerp(R.y, E.y, u) } : at(tipA, perp);
      // The housing, pointing its way.
      a.housH.setVisible(horiz).setPosition(R.x, R.y).setScale(s, 1);
      a.housV.setVisible(!horiz).setPosition(R.x, R.y).setScale(1, s);
      // The elbow: from the housing onto its line.
      const ea = u < 1 ? tip : E;
      const el = Math.hypot(ea.x - R.x, ea.y - R.y);
      a.elbow.setVisible(el > 4).setPosition(R.x, R.y).setRotation(Math.atan2(ea.y - R.y, ea.x - R.x));
      a.elbow.width = Math.max(1, el);
      // The telescoping shaft along its line, its sections anchored at the tip (they slide out of the elbow).
      const L = u < 1 ? 0 : Math.hypot(tip.x - E.x, tip.y - E.y);
      a.shaftH.setVisible(horiz && L > 2).setPosition(E.x, E.y).setScale(s, 1);
      a.shaftV.setVisible(!horiz && L > 2).setPosition(E.x, E.y).setScale(1, s);
      if (horiz) {
        a.shaftH.width = Math.max(1, L);
        a.shaftH.tilePositionX = -L;
      } else {
        a.shaftV.height = Math.max(1, L);
        a.shaftV.tilePositionY = -L;
      }
      // The blade: spinning up through the aim, a blur at speed; it lifts as it unfolds and bites as it runs.
      const want = mode === 'aim' ? 6 + 26 * clamp01(tIn / 0.8) : mode === 'out' ? 34 : 34 * (1 - clamp01(tIn / 0.4));
      a.spin += dt * want * (k % 2 ? 1 : -1);
      const lift = mode === 'out' ? 2 : 10 * (1 - u) + 6;
      const by = tip.y - lift;
      const sc = 0.62 + u * 0.38;
      a.rim.setPosition(tip.x, by + 8).setRotation(a.spin).setScale(sc);
      a.blade.setPosition(tip.x, by).setRotation(a.spin).setScale(sc);
      a.blur.setPosition(tip.x, by).setScale(0.9 * sc).setAlpha(clamp01(want / 34) * 0.45 * (1 - dk));
      a.hub.setPosition(tip.x, by - 2);
      // Sparks and grit where it bites, thrown back along its path.
      const running = mode === 'out' && len > a.prevLen + 1e-4;
      a.prevLen = len;
      if (running || (mode === 'out' && Math.random() < 0.3)) {
        for (let i = 0; i < (running ? 2 : 1); i++) {
          const bx = horiz ? -s : (Math.random() - 0.5) * 2;
          const byv = horiz ? (Math.random() - 0.5) : -s;
          this.puff('spark', tip.x + (Math.random() - 0.5) * 40, tip.y + 10, { vx: bx * (200 + Math.random() * 250) + (Math.random() - 0.5) * 150, vy: byv * 200 - 160 - Math.random() * 120, g: 900, life: 0.35, s0: 0.5, s1: 0.1, alpha: 1, add: true, tint: Math.random() < 0.6 ? SPARK : 0xffffff, world: true });
        }
        if (running && Math.random() < 0.4) this.puff('smoke', tip.x, tip.y + 12, { vx: (Math.random() - 0.5) * 60, vy: -40, life: 0.7, s0: 0.3, s1: 0.9, alpha: 0.45, tint: 0x8a7a70, world: true, back: true });
      }
      if (mode === 'aim' && Math.random() < 0.15) this.burst(tip.x, by, 1, 160, SPARK);
    }
  }
}

/** How open its door is (0 shut, 1 open), `t` seconds after it started opening (negative: not opening). */
export function hiveDoorOpen(t: number): number {
  const g = HIVE.guarded;
  if (t < 0) return 0;
  const shut = g.open + g.n * g.every;
  if (t < g.open) return smooth(t / g.open);
  if (t < shut) return 1;
  return smooth(1 - (t - shut) / g.close);
}
