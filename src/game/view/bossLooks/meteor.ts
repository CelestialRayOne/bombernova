// The Meteor Caller's rig: a stone colossus floating on its asteroid over a turning rune circle, a celestial orb above
// its helm in two armillary rings, small meteors orbiting it. Each call is a spectacle that grows with the meteors: the
// small ones (every 2 s) a raised hand and a thin shaft of light into the sky; the 2x2 volley both arms up, a beam and
// rings flaring; the 3x3 volley the apocalypse: a blazing beam, the sky burning, lightning, the ground's stones lifting.
import Phaser from 'phaser';
import { METEOR } from '../../../core/bossBrains';
import type { BossState, World } from '../../../core/world';
import { MC_ARM } from '../../art/bossArt/meteor';
import { BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth } from './look';

const BASE_Y = -122;
const TORSO_Y = -96;
const DISC_Y = -176;
const HEAD_Y = -258;
const CROWN_Y = -292;
const ORB_Y = -336;
const SHOULDER = { x: 100, y: -226 };
/** The floor's rune circle. */
const CIRCLE = { y: -10, rx: 138, ry: 50 };
const ORBIT = { y: -180, rx: 182, ry: 50, tilt: 0.12 };
const SKY = -1250;

const LAV = 0x9a86b8;
const FIRE = 0xffb46b;
const HOT = 0xff6a2a;
const PALE = 0xe8dcff;

interface Rock {
  back: Img;
  front: Img;
  glow: Img;
  a: number;
  r: number;
  spin: number;
  rot: number;
  /** Fallen at death: where it is (root px) and how fast. */
  fx: number;
  fy: number;
  vy: number;
}

interface Arm {
  upper: Img;
  fore: Img;
  hand: Img;
  palm: Img;
  pauldron: Img;
  raise: number;
  bend: number;
}

export class MeteorLook extends BossLook {
  private back!: Box;
  private aura!: Img;
  private body!: Box;
  private backGfx!: Phaser.GameObjects.Graphics;
  private orbitBack!: Box;
  private orbitFront!: Box;
  private base!: Img;
  private baseRunes!: Img;
  private torso!: Img;
  private torsoRunes!: Img;
  private disc!: Img;
  private discGlow!: Img;
  private head!: Img;
  private eyes!: Img;
  private crown!: Img;
  private orb!: Img;
  private orbGlow!: Img;
  private orbHalo!: Img;
  private rings: Img[] = [];
  private scope!: Img;
  private scopeGlow!: Img;
  private dish!: Img;
  private mast!: Img;
  private mastGlow!: Img;
  private beam!: Img;
  private beamCore!: Img;
  private beamWide!: Img;
  private skyGlow!: Img;
  private arms: Arm[] = [];
  private rocks: Rock[] = [];
  private face = 1;
  private faceGoal = 1;
  private lastX = 0;
  private lastY = 0;
  private vx = 0;
  private vy = 0;
  private lean = 0;
  /** The last call's power (1 small, 2 the 2x2 volley, 3 the 3x3) and how far its flare has gone (s). */
  private callPow = 0;
  private callT = 9;
  private prevSmall = -1;
  private prevDue2 = -1;
  private prevDue3 = -1;
  private prevNext3 = -1;
  /** How strongly it is channelling a volley (0..3), eased. */
  private chan = 0;
  private circleA = 0;
  private orbitA = 0;
  private discA = 0;
  private ringA = 0;
  private scopeA = -2.55;
  private shake = 0;
  private wave = -1;
  private wavePow = 1;
  private dustT = 0;
  private fumeT = 0;
  private landed = false;
  private readonly starPts = Array.from({ length: 8 }, () => new Phaser.Math.Vector2());

  protected build(): void {
    const s = this.scene;
    this.backGfx = s.add.graphics();
    this.root.add(this.backGfx);
    this.orbitBack = this.box();
    this.back = this.box();
    this.aura = this.glow(this.back, LAV, 3.4, 'bme_glow').setPosition(0, -200);
    this.orbHalo = this.glow(this.back, LAV, 1.6, 'bme_glow').setPosition(0, ORB_Y);
    this.mast = this.part('bme_mast', this.back).setPosition(-34, -262).setScale(0.85);
    this.mastGlow = this.glow(this.back, FIRE, 0.35, 'bme_glow');
    this.dish = this.part('bme_dish', this.back).setPosition(70, -262);
    this.scope = this.part('bme_scope', this.back).setPosition(-74, -228);
    this.scopeGlow = this.glow(this.back, PALE, 0.4, 'bme_glow');
    this.body = this.box();
    this.base = this.part('bme_base', this.body).setPosition(0, BASE_Y);
    this.baseRunes = this.part('bme_baseRunes', this.body, false).setPosition(0, BASE_Y).setBlendMode(Phaser.BlendModes.ADD);
    // The far arm, behind the chest.
    this.arms.push(this.makeArm(-1));
    this.torso = this.part('bme_torso', this.body).setPosition(0, TORSO_Y);
    this.torsoRunes = this.part('bme_torsoRunes', this.body, false).setPosition(0, TORSO_Y).setBlendMode(Phaser.BlendModes.ADD);
    this.discGlow = this.glow(this.body, LAV, 0.9, 'bme_glow').setPosition(0, DISC_Y);
    this.disc = this.part('bme_disc', this.body).setPosition(0, DISC_Y);
    this.crown = this.part('bme_crown', this.body).setPosition(0, CROWN_Y);
    this.head = this.part('bme_head', this.body).setPosition(0, HEAD_Y);
    this.eyes = this.part('bme_eyes', this.body, false).setPosition(0, HEAD_Y + 2).setBlendMode(Phaser.BlendModes.ADD);
    this.rings.push(this.part('bme_ring', this.body).setPosition(0, ORB_Y));
    this.orbGlow = this.glow(this.body, PALE, 0.8, 'bme_glow').setPosition(0, ORB_Y);
    this.orb = this.part('bme_orb', this.body, false).setPosition(0, ORB_Y);
    this.rings.push(this.part('bme_ring', this.body).setPosition(0, ORB_Y));
    // The near arm, in front.
    this.arms.push(this.makeArm(1));
    this.orbitFront = this.box();
    for (let k = 0; k < 6; k++) {
      const r: Rock = {
        back: this.part('bme_rock', this.orbitBack),
        front: this.part('bme_rock', this.orbitFront),
        glow: this.glow(this.orbitFront, HOT, 0.5, 'bme_glow'),
        a: (k % 3) * ((Math.PI * 2) / 3) + (k >= 3 ? Math.PI / 3 : 0),
        r: k >= 3 ? 1.14 : 1,
        spin: (k % 2 ? 1 : -1) * (1 + k * 0.3),
        rot: k,
        fx: 0,
        fy: 0,
        vy: 0,
      };
      r.back.setScale(k >= 3 ? 0.8 : 1);
      r.front.setScale(k >= 3 ? 0.8 : 1);
      this.rocks.push(r);
    }
    // The beam into the sky and the burning sky (over everything).
    this.skyGlow = s.add.image(0, SKY + 300, 'bme_glow').setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.beam = s.add.image(0, 0, 'bme_beam').setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.beamCore = s.add.image(0, 0, 'bme_beam').setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.beamWide = s.add.image(0, 0, 'bme_beam').setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.root.add([this.skyGlow, this.beamWide, this.beam, this.beamCore]);
  }

  private makeArm(side: number): Arm {
    const box = this.body;
    const upper = this.part('bme_upper', box);
    const fore = this.part('bme_fore', box);
    const hand = this.part('bme_hand', box);
    const palm = this.glow(box, FIRE, 0.35, 'bme_glow');
    const pauldron = this.part('bme_pauldron', box).setPosition(side * SHOULDER.x, SHOULDER.y).setFlipX(side < 0);
    return { upper, fore, hand, palm, pauldron, raise: 0.3, bend: 0.4 };
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const m = b.mem ?? {};
    const p = w.players.reduce((a, q) => (!q.dead && Math.hypot(q.x - b.x, q.y - b.y) < Math.hypot(a.x - b.x, a.y - b.y) ? q : a), w.player);
    if (dt > 0) {
      this.vx = lerp(this.vx, (this.root.x - this.lastX) / dt, Math.min(1, dt * 8));
      this.vy = lerp(this.vy, (this.root.y - this.lastY) / dt, Math.min(1, dt * 8));
    }
    this.lastX = this.root.x;
    this.lastY = this.root.y;
    if (Math.abs(p.x - b.x) > 0.4) this.faceGoal = p.x > b.x ? 1 : -1;
    this.face = lerp(this.face, this.faceGoal, Math.min(1, dt * 6));
    const face = Math.abs(this.face) < 0.1 ? Math.sign(this.face || 1) * 0.1 : this.face;
    const rage = b.enraged && !b.dead;

    // --- Calls: the small meteors (its clock re-armed), each big meteor (its next one's time moving on).
    const small = m.small ?? 0;
    const due2 = m.due2 ?? 0;
    const due3 = m.due3 ?? 0;
    if (this.prevSmall >= 0 && small > this.prevSmall) this.call(1);
    if (this.prevDue2 >= 0 && due2 !== this.prevDue2) this.call(2);
    if (this.prevDue3 >= 0 && due3 !== this.prevDue3) this.call(3);
    if (this.prevNext3 >= 0 && (m.next3 ?? 0) !== this.prevNext3) this.announce();
    this.prevSmall = small;
    this.prevDue2 = due2;
    this.prevDue3 = due3;
    this.prevNext3 = m.next3 ?? 0;
    this.callT += dt;
    const flare = this.callPow ? Math.max(0, 1 - this.callT / (0.35 + this.callPow * 0.2)) : 0;
    const rise = this.callPow ? clamp01(this.callT / 0.1) : 0;
    const callK = flare * rise;
    // Channelling a volley: from its first meteor until the last has landed.
    const live = (s: 2 | 3) => (m[`left${s}`] ?? 0) > 0 || w.time < (m[`end${s}`] ?? 0) - METEOR.rest;
    const chanGoal = b.dead ? 0 : live(3) ? 3 : live(2) ? 2 : 0;
    this.chan = lerp(this.chan, chanGoal, Math.min(1, dt * (chanGoal > this.chan ? 5 : 2)));
    const c2 = clamp01(this.chan / 2);
    const c3 = clamp01(this.chan - 2);
    const casting = b.action === 'cast';
    const power = Math.max(callK * this.callPow, this.chan);

    // --- Death: the light goes out, it drops to the ground and cracks.
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;

    // --- Hovering: a slow bob, a lean the way it drifts, sinking as it dies.
    const bob = Math.sin(time * 1.7) * 6 + Math.sin(time * 3.1) * 2;
    const drop = b.dead ? Math.min(1, (dk / 0.5) ** 2) * 98 : 0;
    if (b.dead && dk >= 0.5 && !this.landed) {
      this.landed = true;
      // It crashes down: the orb's last light bursts out, the floor rings, stones fly.
      this.shake = 1.4;
      this.wave = 0;
      this.wavePow = 2;
      this.puff('bme_glow', 0, -200, { life: 0.5, s0: 2, s1: 5, alpha: 0.9, add: true, tint: 0xc8b0ff });
      this.burst(0, ORB_Y + 140, 20, 460, PALE);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        this.puff('smoke', Math.cos(a) * 60, -6 + Math.sin(a) * 24, { vx: Math.cos(a) * 280, vy: Math.sin(a) * 120, drag: 3, life: 0.8, s0: 0.6, s1: 1.4, alpha: 0.7, tint: 0xb4a8c8, world: true });
      }
      for (let k = 0; k < 10; k++) this.puff('bme_chip', (Math.random() - 0.5) * 160, -40, { vx: (Math.random() - 0.5) * 360, vy: -200 - Math.random() * 300, g: 1200, life: 0.8, s0: 1, s1: 0.8, alpha: 1, spin: 10, world: true });
    }
    const leanGoal = b.dead ? 0.1 * -Math.sign(face) * smooth(dk) : Math.max(-1, Math.min(1, this.vx / 220)) * 0.09;
    this.lean = lerp(this.lean, leanGoal, Math.min(1, dt * 4));
    this.shake = Math.max(0, this.shake - dt * 3);
    const jit = this.shake * 5 + c3 * 2.5;
    const hover = (b.dead ? 0 : bob) + drop - c2 * 10 - c3 * 14 - callK * 4;
    const jx = (Math.random() - 0.5) * jit;
    const jy = (Math.random() - 0.5) * jit;
    for (const box of [this.body, this.back]) {
      box.setPosition(jx, hover + jy).setScale(face, 1).setRotation(this.lean);
    }
    // The base tilts a little more than the body, trailing.
    this.base.setRotation(-this.vx * 0.0003).setPosition(-this.vx * 0.02, BASE_Y + Math.sin(time * 1.7 + 0.6) * 2);
    this.baseRunes.setRotation(this.base.rotation).setPosition(this.base.x, this.base.y);
    const height = 20 + (b.dead ? 0 : bob) + drop * 0.2;
    this.shadow.setPosition(0, 2).setScale(2.9 - height * 0.006, 1.1 - height * 0.002).setAlpha(b.dead ? 0.55 : 0.4 + c3 * 0.1);

    // --- The rune circle on the floor, turning; flaring with each call, burning red in the 3x3.
    this.circleA += dt * (0.25 + power * 0.8) * (b.dead ? 0.2 : 1);
    this.drawCircle(time, power, c3, rage, b.dead ? 1 - dk : 1);

    // --- Rune lines: a slow breathing glow, flaring with the calls, angry red-orange enraged.
    const breathe = 0.55 + 0.2 * Math.sin(time * 2.4);
    const runeA = b.dead ? Math.max(0, 1 - dk * 1.6) * (Math.random() < 0.3 ? 0.2 : 0.6) : Math.min(1, breathe + power * 0.35 + (rage ? 0.25 + 0.2 * Math.sin(time * 9) : 0));
    const runeC = c3 > 0.3 || rage ? HOT : FIRE;
    for (const r of [this.baseRunes, this.torsoRunes]) r.setTint(runeC).setAlpha(runeA);

    this.aura.setTint(rage || c3 > 0.3 ? 0xff5a2a : LAV).setScale(3.2 + power * 0.5 + Math.sin(time * 1.7) * 0.1, 3.6 + power * 0.5).setAlpha(b.dead ? 0.2 * (1 - dk) : 0.22 + power * 0.08 + (rage ? 0.08 : 0));

    // --- The star disc: turning, faster as it calls.
    this.discA += dt * (0.3 + power * 1.5 + (rage ? 0.6 : 0)) * (b.dead ? 0.1 : 1);
    this.disc.setRotation(this.discA);
    this.discGlow.setTint(rage ? HOT : LAV).setScale(0.75 + power * 0.18 + Math.sin(time * 3) * 0.04).setAlpha(b.dead ? 0 : 0.5 + power * 0.15);

    // --- The head: looks at the cadet; tips back to the sky as it calls; the eyes glow (dim to black at death).
    const lookX = Math.max(-1, Math.min(1, (p.x - b.x) / 6)) * Math.sign(face);
    const lookUp = Math.max(callK * (this.callPow >= 2 ? 1 : 0.5), c2);
    this.head.setPosition(lookX * 4, HEAD_Y - lookUp * 4 + dk * 10).setRotation(-lookUp * 0.08 + dk * 0.25);
    this.eyes.setPosition(this.head.x + lookX * 2, this.head.y + 2 - lookUp * 2).setRotation(this.head.rotation);
    const eyeC = b.dead ? 0x302040 : rage || c3 > 0.3 ? 0xff7a3a : power > 0.2 ? FIRE : PALE;
    this.eyes.setTint(eyeC).setAlpha(b.dead ? Math.max(0, 1 - dk * 2) : 0.85 + 0.15 * Math.sin(time * 5)).setScale(1 + power * 0.08);
    this.crown.setPosition(this.head.x * 0.5, CROWN_Y + (this.head.y - HEAD_Y)).setRotation(this.head.rotation * 0.6);

    // --- The orb and its rings: bobbing over the crown, swelling as it calls; enraged it burns.
    const orbBob = Math.sin(time * 2.3) * 4;
    const orbY = ORB_Y + orbBob - c2 * 6 - c3 * 8 + dk * 60;
    const orbS = (1 + power * 0.12 + c3 * 0.2 + (rage ? 0.08 : 0)) * (b.dead ? Math.max(0.2, 1 - dk * 0.8) : 1);
    this.orb.setPosition(0, orbY).setScale(orbS).setRotation(time * (rage ? 1.4 : 0.5));
    const orbC = b.dead ? 0x2a2440 : rage ? (Math.floor(time * 14) % 2 ? 0xffc070 : 0xff8a3a) : c3 > 0.3 ? 0xffd8b0 : 0xffffff;
    this.orb.setTint(orbC);
    this.orbGlow.setPosition(0, orbY).setTint(rage || c3 > 0.3 ? HOT : PALE).setScale((0.7 + power * 0.2 + c3 * 0.15) * orbS + Math.sin(time * 6) * 0.05).setAlpha(b.dead ? 0 : 0.8);
    this.orbHalo.setPosition(0, orbY).setTint(rage ? 0xff5020 : c3 > 0.3 ? 0xff6a30 : LAV).setScale(1.3 + power * 0.6 + c3 * 1.4 + (rage ? 0.5 : 0)).setAlpha(b.dead ? 0 : 0.45 + power * 0.12);
    this.ringA += dt * (0.8 + power * 3 + (rage ? 1.5 : 0)) * (b.dead ? 0 : 1);
    this.rings.forEach((r, i) => {
      const tilt = i ? 0.35 + Math.sin(this.ringA * 0.5) * 0.15 : Math.abs(Math.cos(this.ringA * 0.7)) * 0.8 + 0.12;
      const fall = b.dead ? dk * dk * 200 : 0;
      r.setPosition(i ? fall * 0.3 : -fall * 0.3, orbY + fall).setScale(0.78 + power * 0.06 + c3 * 0.1, (0.78 + power * 0.06) * tilt).setRotation(i ? 0.5 + Math.sin(this.ringA * 0.3) * 0.2 : -0.3 + this.ringA * 0.15 + (b.dead ? dk * 2 : 0));
    });
    // Stars twinkling round its crown (a star map come alive), brighter as it calls.
    if (!b.dead) {
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + time * 0.25;
        const sx = this.body.x + Math.cos(a) * (64 + (i % 3) * 16);
        const sy = this.body.y + orbY + Math.sin(a) * 30 - 8;
        const tw = Math.max(0, Math.sin(time * (2.2 + i * 0.37) + i * 1.7));
        this.star(sx, sy, (3 + (i % 2) * 2.5) * (0.6 + tw * 0.6 + power * 0.15), rage ? 0xffb070 : 0xfff4d0, 0.25 + tw * 0.75);
      }
    }
    // Burning orb: flames licking up off it.
    this.fumeT -= dt;
    if (this.fumeT <= 0 && !b.dead && (rage || c3 > 0.3)) {
      this.fumeT = 0.04;
      const ox = this.body.x + (Math.random() - 0.5) * 30 * orbS;
      const oy = this.body.y + orbY - 10;
      this.puff('puff', ox, oy, { vx: (Math.random() - 0.5) * 40, vy: -140 - Math.random() * 80, drag: 1, life: 0.5, s0: 0.45 * orbS, s1: 0.1, alpha: 0.9, tint: Math.random() < 0.5 ? 0xff8a2a : 0xffd070, add: true });
    }

    // --- Arms: hanging loose, a hand raised to call the small ones, both up high for a volley.
    const sway = Math.sin(time * 1.7 + 1) * 0.06;
    this.arms.forEach((arm, i) => {
      const s = i ? 1 : -1;
      // The near hand calls the small meteors; both rise for a volley.
      const small = this.callPow === 1 ? hump(clamp01(this.callT / 0.6)) * (i ? 1 : 0.35) : 0;
      const shot = this.callPow >= 2 ? callK : 0;
      let raise = 0.28 + sway + small * 1.8 + c2 * 2.1 + c3 * 0.3 + shot * 0.15 - this.vx * s * 0.0006 * Math.sign(face);
      let bend = 0.55 - small * 0.2 + c2 * 0.4;
      if (b.dead) {
        raise = lerp(arm.raise, 0.1, smooth(dk));
        bend = 0.2;
      }
      arm.raise = lerp(arm.raise, raise, Math.min(1, dt * (casting || this.chan > 0.1 ? 12 : 5)));
      arm.bend = lerp(arm.bend, bend, Math.min(1, dt * 6));
      const sx = s * SHOULDER.x;
      const sy = SHOULDER.y + (b.dead ? dk * 12 : 0);
      const r1 = -s * arm.raise;
      const ex = sx - Math.sin(r1) * MC_ARM.upper;
      const ey = sy + Math.cos(r1) * MC_ARM.upper;
      // The forearm folds in towards the body hanging, and in over the head raised.
      const r2 = -s * (arm.raise + arm.bend * lerp(-1, 1, smooth((arm.raise - 0.8) / 1.2)));
      const hx = ex - Math.sin(r2) * MC_ARM.fore;
      const hy = ey + Math.cos(r2) * MC_ARM.fore;
      arm.upper.setPosition(sx, sy).setRotation(r1);
      arm.fore.setPosition(ex, ey).setRotation(r2);
      arm.hand.setPosition(hx, hy).setRotation(r2 + s * 0.1).setFlipX(s < 0);
      arm.pauldron.setPosition(sx, sy - 4).setRotation(-s * Math.max(0, arm.raise - 0.5) * 0.25);
      const palmK = Math.max(small, c2, shot) * (b.dead ? 0 : 1);
      const px = hx - Math.sin(r2) * 30;
      const py = hy + Math.cos(r2) * 30;
      arm.palm.setPosition(px, py).setTint(c3 > 0.3 || rage ? HOT : FIRE).setScale(0.3 + palmK * 0.7 + Math.sin(time * 9 + i) * 0.05).setAlpha(0.45 + palmK * 0.55);
      // Sparks rising from the casting hands.
      if (palmK > 0.4 && Math.random() < 0.25 + c3 * 0.4) {
        const rx = this.body.x + px * face;
        const ry = this.body.y + py;
        this.puff(Math.random() < 0.4 ? 'bme_glyph' : 'spark', rx, ry, { vx: (Math.random() - 0.5) * 60, vy: -120 - Math.random() * 120, drag: 1, life: 0.6, s0: 0.5, s1: 0.1, alpha: 1, add: true, tint: c3 > 0.3 ? HOT : FIRE, rot: 0 });
      }
    });

    // --- The back: the telescope scanning the sky, aimed straight up when it calls; the dish turning; the lamp.
    const scopeGoal = b.dead ? -3.0 : power > 0.3 ? -1.75 : -2.45 + Math.sin(time * 0.6) * 0.25;
    this.scopeA = lerp(this.scopeA, scopeGoal, Math.min(1, dt * (power > 0.3 ? 8 : 2)));
    const recoil = callK * 6;
    this.scope.setRotation(this.scopeA).setPosition(-74 - Math.cos(this.scopeA) * recoil, -228 - Math.sin(this.scopeA) * recoil);
    const tipX = this.scope.x + Math.cos(this.scopeA) * 132;
    const tipY = this.scope.y + Math.sin(this.scopeA) * 132;
    this.scopeGlow.setPosition(tipX, tipY).setTint(c3 > 0.3 ? HOT : PALE).setScale(0.25 + power * 0.25 + Math.sin(time * 4) * 0.03).setAlpha(b.dead ? 0 : 0.5 + power * 0.3);
    this.dish.setScale(0.75 + Math.sin(time * (0.8 + power)) * 0.2, 1).setRotation(Math.sin(time * 0.5) * 0.15 - power * 0.2);
    this.mast.setRotation(Math.sin(time * 1.3) * 0.03 - this.lean);
    const blink = Math.floor(time * (power > 0.3 ? 8 : 1.5)) % 2;
    this.mastGlow.setPosition(this.mast.x, this.mast.y - 100).setTint(rage ? HOT : FIRE).setScale(0.3 + blink * 0.15).setAlpha(b.dead ? 0 : 0.4 + blink * 0.5);

    // --- The orbiting meteors: three calm, six enraged (burning); faster as it calls; they fall when it dies.
    const n = rage ? 6 : b.dead && b.enraged ? 6 : 3;
    this.orbitA += dt * (0.9 + power * 1.4 + (rage ? 0.5 : 0));
    this.backGfx.clear();
    const fx = this.body.x;
    const fy = this.body.y;
    this.rocks.forEach((r, k) => {
      const on = k < n;
      r.back.setVisible(false);
      r.front.setVisible(false);
      r.glow.setVisible(false);
      if (!on) return;
      r.rot += dt * r.spin;
      const a = this.orbitA * (k >= 3 ? -0.8 : 1) + r.a;
      const rx = ORBIT.rx * r.r * (1 + c3 * 0.12);
      const ox = Math.cos(a) * rx;
      const oy = Math.sin(a) * ORBIT.ry * r.r + ox * ORBIT.tilt * (k >= 3 ? -1 : 1);
      const yOff = k >= 3 ? -30 : 0;
      let x = fx + ox;
      let y = fy + ORBIT.y + yOff + oy;
      if (b.dead) {
        // They fall out of orbit to the floor.
        if (r.vy === 0) {
          r.fx = x;
          r.fy = y;
          r.vy = -60;
        }
        r.vy += 1400 * dt;
        r.fy = Math.min(-8, r.fy + r.vy * dt);
        x = r.fx;
        y = r.fy;
      } else r.vy = 0;
      const front = Math.sin(a) > 0 || b.dead;
      const img = front ? r.front : r.back;
      const depthS = 0.85 + Math.sin(a) * 0.15;
      img.setVisible(true).setPosition(x, y).setRotation(r.rot).setScale((k >= 3 ? 1.15 : 1.45) * depthS * (1 + c3 * 0.15));
      img.setTint(rage ? 0xffc0a0 : 0xffffff);
      // Trails: dust motes calm, fire enraged or in the big volley.
      const hotTrail = rage || c3 > 0.3;
      const g = front ? this.gfx : this.backGfx;
      if (!b.dead) {
        for (let t = 1; t <= 6; t++) {
          const ta = a - t * 0.09 * (k >= 3 ? -0.8 : 1);
          const tx = fx + Math.cos(ta) * rx;
          const ty = fy + ORBIT.y + yOff + Math.sin(ta) * ORBIT.ry * r.r + Math.cos(ta) * rx * ORBIT.tilt * (k >= 3 ? -1 : 1);
          g.fillStyle(hotTrail ? (t < 3 ? 0xffd070 : HOT) : 0xc8b4f0, (hotTrail ? 0.6 : 0.4) * (1 - t / 7)).fillCircle(tx, ty, (hotTrail ? 12 : 9) * (1 - t / 8) * depthS);
        }
      }
      if (hotTrail && !b.dead) {
        r.glow.setVisible(true).setPosition(x, y).setScale(0.7 * depthS + Math.sin(time * 12 + k) * 0.05).setAlpha(front ? 0.8 : 0.4);
        if (front) this.orbitFront.bringToTop(r.glow);
      }
    });

    // --- The beam: a shaft of light from the orb up into the sky. Thin for the small ones, sustained through a
    // volley, a blazing column in the 3x3.
    const orbRootY = this.body.y + orbY;
    const orbRootX = this.body.x;
    const beamW = Math.max(callK * (this.callPow === 1 ? 0.6 : this.callPow === 2 ? 1.2 : 1.9), c2 * 0.5 + c3 * 1.1) * (b.dead ? 0 : 1);
    const hot = c3 > 0.3 || this.callPow === 3;
    this.beam.setVisible(beamW > 0.02);
    this.beamCore.setVisible(beamW > 0.02);
    this.beamWide.setVisible(beamW > 0.02);
    this.skyGlow.setVisible(false);
    if (beamW > 0.02) {
      const len = orbRootY - SKY;
      const flick = 0.85 + Math.random() * 0.15;
      this.beamWide.setPosition(orbRootX, orbRootY + 30).setScale(beamW * 4.5 * flick, len / 128).setTint(hot ? 0xff4a1a : 0x8a6ad8).setAlpha(Math.min(0.7, 0.25 + beamW * 0.3));
      this.beam.setPosition(orbRootX, orbRootY + 10).setScale(beamW * 1.6 * flick, len / 128).setTint(hot ? HOT : LAV).setAlpha(Math.min(1, 0.4 + beamW * 0.5));
      this.beamCore.setPosition(orbRootX, orbRootY + 4).setScale(beamW * 0.55, len / 128).setTint(hot ? 0xffe0b0 : 0xf4eeff).setAlpha(Math.min(1, 0.6 + beamW * 0.4));
      // Rings of light climbing the beam.
      const pulses = this.callPow === 3 || c3 > 0.3 ? 5 : 3;
      for (let k = 0; k < pulses; k++) {
        const t = (time * (1.2 + beamW) + k / pulses) % 1;
        const py = lerp(orbRootY - 20, SKY + 200, t * t);
        const pr = (26 + beamW * 34) * (1 - t * 0.5);
        this.gfx.lineStyle(3 + beamW * 3, hot ? 0xffb46b : 0xd8ccff, (1 - t) * Math.min(1, beamW)).strokeEllipse(orbRootX, py, pr * 2, pr * 0.6);
      }
      if (hot) {
        // The sky burns where it goes.
        this.skyGlow.setVisible(true).setPosition(orbRootX, SKY + 260).setTint(0xff4a1a).setScale(8 + c3 * 4 + Math.sin(time * 5) * 0.4, 5).setAlpha(0.35 * Math.min(1, beamW));
      }
    }
    // Lightning in the big volley: from the orb to the hands and the crown.
    if (c3 > 0.2 && !b.dead) {
      for (const arm of this.arms) {
        if (Math.random() < 0.45) this.bolt(orbRootX, orbRootY, this.body.x + arm.palm.x * face, this.body.y + arm.palm.y, 0xffc890, c3);
      }
      if (Math.random() < 0.2) this.bolt(orbRootX, orbRootY - 20, orbRootX + (Math.random() - 0.5) * 300, orbRootY - 260 - Math.random() * 300, 0xffe0c0, c3);
    }
    // Stones lifting off the ground round it in the 3x3; embers drifting down from the burning sky.
    this.dustT -= dt;
    if (this.dustT <= 0 && !b.dead) {
      this.dustT = c3 > 0.3 ? 0.05 : 0.18;
      if (c3 > 0.3) {
        const a = Math.random() * Math.PI * 2;
        const d = 120 + Math.random() * 180;
        this.puff('bme_chip', Math.cos(a) * d, CIRCLE.y + Math.sin(a) * d * 0.4, { vx: -Math.cos(a) * 30, vy: -160 - Math.random() * 160, drag: 0.6, life: 1.1, s0: 0.7 + Math.random() * 0.6, s1: 0.4, alpha: 1, spin: 4, world: true });
        this.puff('spark', (Math.random() - 0.5) * 700, -700 - Math.random() * 300, { vx: (Math.random() - 0.5) * 60, vy: 260, life: 1.4, s0: 0.5, s1: 0.2, alpha: 1, add: true, tint: 0xff9a40 });
      } else if (Math.hypot(this.vx, this.vy) > 40 || Math.random() < 0.3) {
        // Gravel trickling off its base as it drifts, and rune motes rising.
        const bx = this.body.x + (Math.random() - 0.5) * 60;
        this.puff('bme_chip', bx, this.body.y - 20, { vx: -this.vx * 0.2, vy: 30, g: 900, life: 0.35, s0: 0.45, s1: 0.4, alpha: 1, spin: 6, world: true });
        if (Math.random() < 0.6) this.puff('bme_glyph', (Math.random() - 0.5) * CIRCLE.rx * 1.6, CIRCLE.y + (Math.random() - 0.5) * CIRCLE.ry, { vy: -50, life: 1.2, s0: 0.5, s1: 0.2, alpha: 0.7, add: true, tint: rage ? HOT : LAV, rot: 0, back: true });
      }
    }

    // --- The volley's shockwave on the floor.
    if (this.wave >= 0) {
      this.wave += dt / (0.5 + this.wavePow * 0.15);
      const r = smooth(this.wave) * (140 + this.wavePow * 90);
      const a = 1 - this.wave;
      const col = this.wavePow >= 3 ? 0xff7a3a : 0xd8c8ff;
      this.under.lineStyle(14 * a + 3, col, 0.6 * a).strokeEllipse(0, CIRCLE.y, r * 2, r * 0.8);
      this.under.lineStyle(4, 0xffffff, 0.8 * a).strokeEllipse(0, CIRCLE.y, r * 1.9, r * 0.76);
      if (this.wave >= 1) this.wave = -1;
    }

    // --- Death: sparks and smoke as it cracks, the orb guttering out.
    if (b.dead) {
      if (Math.random() < 0.5) this.burst((Math.random() - 0.5) * 200, -120 - Math.random() * 180 + drop, 3, 240, Math.random() < 0.5 ? FIRE : PALE);
      if (Math.random() < 0.35) this.puff('smoke', (Math.random() - 0.5) * 160, -200 + drop, { vy: -60, life: 1.1, s0: 0.6, s1: 1.6, alpha: 0.55, tint: 0x3a3048, world: true });
      if (Math.random() < 0.3) this.puff('bme_chip', (Math.random() - 0.5) * 180, -180 + drop, { vx: (Math.random() - 0.5) * 300, vy: -200, g: 1200, life: 0.7, s0: 1, s1: 0.8, alpha: 1, spin: 10, world: true });
    }
  }

  /** A call goes up: the flare, sparks off the orb, a ring of light; the big ones shake it and ring the floor. */
  private call(pow: number): void {
    this.callPow = pow;
    this.callT = 0;
    const ox = this.body.x;
    const oy = this.body.y + ORB_Y;
    const col = pow >= 3 ? 0xff8a3a : pow === 2 ? FIRE : PALE;
    this.burst(ox, oy, 6 + pow * 4, 200 + pow * 80, col);
    this.puff('ring', ox, oy, { life: 0.35 + pow * 0.1, s0: 0.3, s1: 1 + pow * 0.6, alpha: 0.9, add: true, tint: col, rot: 0 });
    // A flash running up the beam.
    this.puff('bme_glow', ox, oy - 120, { vy: -2400, life: 0.4, s0: 0.5 + pow * 0.3, s1: 0.3, alpha: 1, add: true, tint: col });
    if (pow >= 2) {
      this.shake = pow === 3 ? 1 : 0.5;
      this.wave = 0;
      this.wavePow = pow;
    }
  }

  /** The 3x3 volley begins: a great ring of fire bursting out round it. */
  private announce(): void {
    this.shake = 1.2;
    this.puff('shock', 0, CIRCLE.y, { life: 0.7, s0: 0.5, s1: 5, alpha: 0.8, add: true, tint: 0xff6a2a, rot: 0 });
    this.burst(this.body.x, this.body.y + ORB_Y, 18, 420, 0xffb46b);
  }

  /** A four-pointed twinkle (root px). */
  private star(x: number, y: number, r: number, col: number, a: number): void {
    const pts = this.starPts;
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const d = k % 2 ? r * 0.28 : r;
      pts[k]!.set(x + Math.cos(ang) * d, y + Math.sin(ang) * d);
    }
    this.gfx.fillStyle(col, a).fillPoints(pts, true);
  }

  /** A jagged bolt of lightning between two points (root px). */
  private bolt(x0: number, y0: number, x1: number, y1: number, col: number, k: number): void {
    const n = 7;
    const pts: { x: number; y: number }[] = [];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const nx = -(y1 - y0) / (len || 1);
    const ny = (x1 - x0) / (len || 1);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const off = i === 0 || i === n ? 0 : (Math.random() - 0.5) * len * 0.22;
      pts.push({ x: lerp(x0, x1, t) + nx * off, y: lerp(y0, y1, t) + ny * off });
    }
    for (const [wd, c, a] of [[9, 0xff6a2a, 0.35], [3.5, col, 0.95], [1.5, 0xffffff, 1]] as const) {
      this.gfx.lineStyle(wd, c, a * k);
      this.gfx.beginPath();
      this.gfx.moveTo(pts[0]!.x, pts[0]!.y);
      for (const q of pts.slice(1)) this.gfx.lineTo(q.x, q.y);
      this.gfx.strokePath();
    }
  }

  /** The rune circle on the floor: two rings, ticks, a turning star; brighter and wider with the call's power. */
  private drawCircle(time: number, power: number, c3: number, rage: boolean, life: number): void {
    const g = this.under;
    const grow = 1 + c3 * 0.45 + Math.min(1, power) * 0.06;
    const rx = CIRCLE.rx * grow;
    const ry = CIRCLE.ry * grow;
    const col = c3 > 0.3 || rage ? 0xff7a3a : 0xc0a8f0;
    const a = (0.32 + Math.min(1, power) * 0.4 + Math.sin(time * 2.4) * 0.06) * life;
    const cy = CIRCLE.y;
    g.fillStyle(col, 0.08 * a + c3 * 0.08).fillEllipse(0, cy, rx * 2, ry * 2);
    g.lineStyle(4, col, a).strokeEllipse(0, cy, rx * 2, ry * 2);
    g.lineStyle(2, col, a * 0.8).strokeEllipse(0, cy, rx * 1.72, ry * 1.72);
    const pt = (ang: number, r: number) => ({ x: Math.cos(ang) * rx * r, y: cy + Math.sin(ang) * ry * r });
    // Ticks between the two rings.
    for (let k = 0; k < 24; k++) {
      const ang = this.circleA + (k / 24) * Math.PI * 2;
      const p0 = pt(ang, k % 2 ? 0.88 : 0.86);
      const p1 = pt(ang, 1);
      g.lineStyle(k % 2 ? 2 : 3, col, a * 0.9).lineBetween(p0.x, p0.y, p1.x, p1.y);
    }
    // A six-pointed star turning the other way, and small glyph rings at its points.
    for (const off of [0, Math.PI / 3]) {
      g.lineStyle(2.5, col, a * 0.85);
      g.beginPath();
      for (let k = 0; k <= 3; k++) {
        const q = pt(-this.circleA * 0.7 + off + (k / 3) * Math.PI * 2, 0.8);
        if (k === 0) g.moveTo(q.x, q.y);
        else g.lineTo(q.x, q.y);
      }
      g.strokePath();
    }
    for (let k = 0; k < 6; k++) {
      const q = pt(-this.circleA * 0.7 + (k / 6) * Math.PI * 2, 0.8);
      g.lineStyle(2, col, a).strokeEllipse(q.x, q.y, 14, 6);
    }
    // In the 3x3 an outer ring of fire.
    if (c3 > 0.05) {
      g.lineStyle(6, 0xff5a1a, c3 * 0.6 * life).strokeEllipse(0, cy, rx * 2.5, ry * 2.5);
      for (let k = 0; k < 16; k++) {
        const ang = -this.circleA * 1.5 + (k / 16) * Math.PI * 2;
        const q = { x: Math.cos(ang) * rx * 1.25, y: cy + Math.sin(ang) * ry * 1.25 };
        g.fillStyle(0xffb46b, c3 * 0.8 * life).fillCircle(q.x, q.y, 4);
      }
    }
    void FOOT_Y;
  }
}
