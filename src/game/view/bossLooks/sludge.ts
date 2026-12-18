// The Sludge Titan's rig: a jelly-heavy golem lumbering on two sludge legs in iron boots (feet planted, a splash at
// every footfall, its whole mass wobbling on a spring), a vat of toxic fluid sloshing in its chest, goo strands
// stretching and snapping off it, fumes pouring from its tanks. The fling: it rears back, the goo gathers in its great
// hand (drawn from the vat, which drains), then the overhead throw. Enraged it boils; dying, it melts into a puddle.
import Phaser from 'phaser';
import type { BossState, World } from '../../../core/world';
import { SL_ARM, SL_LEG } from '../../art/bossArt/sludge';
import { BossLook, type Box, clamp01, hump, type Img, lerp, smooth } from './look';

const BODY_Y = -78;
const VAT_Y = -152;
const HEAD_Y = -280;
const HIP = { x: 60, y: -100 };
const STANCE_X = 70;
/** The ankle over the foot's sole. */
const ANKLE = 48;
const SHOULDER = { x: 128, y: -234 };
const CANNON = { x: -126, y: -214 };
const TANKS = [{ x: -92, y: -196 }, { x: 72, y: -206 }];
const FLING = 0.55;

const LIME = 0x9cff4a;
const PINK = 0xff3fa4;
const FUME = 0x8aa860;

interface Foot {
  x: number;
  y: number;
  sw: { fx: number; fy: number; tx: number; ty: number; t: number; dur: number } | null;
}

interface Strand {
  img: Img;
  t: number;
  dur: number;
  /** Where it hangs (body px, unmirrored) or -1 for the hand's. */
  x: number;
  y: number;
}

interface Drop {
  x: number;
  y: number;
  at: number;
  lime: boolean;
}

export class SludgeLook extends BossLook {
  private back!: Box;
  private body!: Box;
  private legs!: Box;
  private aura!: Img;
  private tanks: Img[] = [];
  private cannon!: Img;
  private cannonGlow!: Img;
  private legImg: Img[] = [];
  private boots: Img[] = [];
  private torso!: Img;
  private veins!: Img;
  private vatBack!: Img;
  private fluid!: Img;
  private vatGfx!: Phaser.GameObjects.Graphics;
  private vatGlass!: Img;
  private vatGlow!: Img;
  private head!: Img;
  private lenses: Img[] = [];
  private lensGlow: Img[] = [];
  private upper!: Img;
  private fore!: Img;
  private hand!: Img;
  private blob!: Img;
  private strands: Strand[] = [];
  private feet: Foot[] = [];
  private drops: Drop[] = [];
  private bubbles: { x: number; y: number; r: number; v: number }[] = [];
  private face = 1;
  private faceGoal = 1;
  private lastX = 0;
  private lastY = 0;
  private vx = 0;
  private vy = 0;
  /** The jelly spring: squash (+ down) and its speed. */
  private sq = 0;
  private sv = 0;
  private sway = 0;
  private level = 0.78;
  private slosh = 0;
  private sloshV = 0;
  private raise = 0.25;
  private bend = 0.3;
  private throwT = 9;
  private fumeT = 0;
  private dripT = 0;
  private boilT = 0;
  private cracked = false;
  private lean = 0;

  protected build(): void {
    const s = this.scene;
    this.blush = false;
    this.back = this.box();
    this.aura = this.glow(this.back, LIME, 3.4, 'bsl_glow').setPosition(0, -170).setAlpha(0);
    for (const t of TANKS) this.tanks.push(this.part('bsl_tank', this.back).setPosition(t.x, t.y).setRotation(t.x < 0 ? -0.12 : 0.1));
    this.cannon = this.part('bsl_cannon', this.back).setPosition(CANNON.x, CANNON.y);
    this.cannonGlow = this.glow(this.back, LIME, 0.4, 'bsl_glow');
    this.legs = this.box();
    for (let k = 0; k < 2; k++) {
      this.legImg.push(this.part('bsl_leg', this.legs));
      this.boots.push(this.part('bsl_boot', this.legs));
    }
    this.body = this.box();
    for (const [x, y] of [[-52, -66], [34, -62], [92, -86]] as const) this.addStrand(this.body, x, y);
    this.torso = this.part('bsl_body', this.body).setPosition(0, BODY_Y);
    this.veins = this.part('bsl_veins', this.body, false).setPosition(0, BODY_Y).setBlendMode(Phaser.BlendModes.ADD);
    this.vatBack = this.part('bsl_vatBack', this.body).setPosition(0, VAT_Y);
    this.fluid = this.part('bsl_fluid', this.body, false).setPosition(0, VAT_Y + 42);
    this.vatGfx = s.add.graphics();
    this.body.add(this.vatGfx);
    this.vatGlow = this.glow(this.body, LIME, 0.9, 'bsl_glow').setPosition(0, VAT_Y);
    this.vatGlass = this.part('bsl_vatGlass', this.body).setPosition(0, VAT_Y);
    this.head = this.part('bsl_head', this.body).setPosition(0, HEAD_Y);
    for (const sx of [-23, 23]) {
      this.lensGlow.push(this.glow(this.body, PINK, 0.35, 'bsl_glow'));
      this.lenses.push(this.part('bsl_lens', this.body, false).setPosition(sx, HEAD_Y - 17).setScale(1.2));
    }
    this.upper = this.part('bsl_upper', this.body);
    this.fore = this.part('bsl_fore', this.body);
    this.addStrand(this.body, -1, 0);
    this.hand = this.part('bsl_hand', this.body);
    this.blob = this.part('bsl_blob', this.body, false).setVisible(false);
  }

  private addStrand(box: Box, x: number, y: number): void {
    const img = this.part('bsl_strand', box);
    this.strands.push({ img, t: Math.random(), dur: 1.4 + Math.random() * 1.2, x, y });
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    this.now = time;
    const p = w.players.reduce((a, q) => (!q.dead && Math.hypot(q.x - b.x, q.y - b.y) < Math.hypot(a.x - b.x, a.y - b.y) ? q : a), w.player);
    if (dt > 0) {
      this.vx = lerp(this.vx, (this.root.x - this.lastX) / dt, Math.min(1, dt * 8));
      this.vy = lerp(this.vy, (this.root.y - this.lastY) / dt, Math.min(1, dt * 8));
    }
    this.lastX = this.root.x;
    this.lastY = this.root.y;
    if (Math.abs(p.x - b.x) > 0.5 && b.action !== 'fling') this.faceGoal = p.x > b.x ? 1 : -1;
    this.face = lerp(this.face, this.faceGoal, Math.min(1, dt * 4));
    const face = Math.abs(this.face) < 0.1 ? Math.sign(this.face || 1) * 0.1 : this.face;
    const fs = Math.sign(face);
    const rage = b.enraged && !b.dead;
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;

    // --- The fling: rear back and gather (k 0..1), then the throw when it lets go.
    const flinging = b.action === 'fling';
    const k = flinging ? clamp01(1 - b.timer / FLING) : 0;
    if (!flinging && this.prevFling) this.release(fs);
    this.prevFling = flinging;
    this.throwT += dt;
    const thr = this.throwT < 0.45 ? this.throwT / 0.45 : 1;
    const throwing = thr < 1;

    // --- Feet: planted, stepping slowly and heavily.
    const moving = Math.hypot(this.vx, this.vy);
    if (!this.feet.length) for (const s of [-1, 1]) this.feet.push({ x: this.root.x + s * STANCE_X, y: this.root.y - 2, sw: null });
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]!;
      const s = i ? 1 : -1;
      const wantX = this.root.x + s * STANCE_X + this.vx * 0.22;
      const wantY = this.root.y - 2 + this.vy * 0.22;
      const other = this.feet[1 - i]!;
      const far = Math.hypot(f.x - wantX, f.y - wantY);
      if (far > 260) {
        f.x = wantX;
        f.y = wantY;
        f.sw = null;
      } else if (!f.sw && !other.sw && !b.dead && far > (moving > 15 ? 34 : 14)) {
        f.sw = { fx: f.x, fy: f.y, tx: wantX + this.vx * 0.2, ty: wantY + this.vy * 0.2, t: 0, dur: 0.5 };
      }
      if (f.sw) {
        f.sw.t += dt / f.sw.dur;
        const t = smooth(f.sw.t);
        f.x = lerp(f.sw.fx, f.sw.tx, t);
        f.y = lerp(f.sw.fy, f.sw.ty, t);
        if (f.sw.t >= 1) {
          f.x = f.sw.tx;
          f.y = f.sw.ty;
          f.sw = null;
          this.footfall(f.x - this.root.x, f.y - this.root.y);
        }
      }
    }

    // --- The jelly spring: footfalls squash it, it wobbles back.
    this.sv += (-60 * this.sq - 7 * this.sv) * dt;
    this.sq += this.sv * dt;
    const swing = this.feet.findIndex((f) => f.sw);
    const swayGoal = swing < 0 ? 0 : swing === 0 ? 12 : -12;
    this.sway = lerp(this.sway, swayGoal, Math.min(1, dt * 3));
    const swingT = swing < 0 ? 0 : this.feet[swing]!.sw!.t;
    // Lifting a foot raises it a little; rearing back it rises and leans away; the throw lurches it forward.
    const rear = smooth(k / 0.75);
    const lurch = throwing ? hump(thr) : 0;
    const leanGoal = b.dead ? 0 : -fs * rear * 0.16 + fs * lurch * 0.14 + Math.max(-1, Math.min(1, this.vx / 100)) * 0.05 - this.sway * 0.004;
    this.lean = lerp(this.lean, leanGoal, Math.min(1, dt * (flinging || throwing ? 10 : 4)));
    const melt = smooth(dk);
    const bodyY = -hump(swingT) * 8 + this.sq * 12 + Math.sin(time * 1.6) * 3 - rear * 10 + lurch * 12 + melt * 70;
    const bodyX = this.sway + -fs * rear * 10 + fs * lurch * 16;
    const sy = (1 - this.sq * 0.07 + Math.sin(time * 1.6) * 0.012) * (1 - melt * 0.6);
    const sx = (1 + this.sq * 0.05 - Math.sin(time * 1.6) * 0.008) * (1 + melt * 0.35);
    for (const box of [this.body, this.back]) box.setPosition(bodyX, bodyY).setScale(face * sx, sy).setRotation(this.lean);
    this.shadow.setPosition(bodyX * 0.5, 2).setScale(3.3 + melt * 1.2, 1.3 + melt * 0.4).setAlpha(0.6);

    // --- Legs: sludge columns stretched hip to ankle; boots on the floor.
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]!;
      const s = i ? 1 : -1;
      const fx = f.x - this.root.x;
      const fy = f.y - this.root.y - (f.sw ? hump(f.sw.t) * 26 : 0);
      // The hip, on the body (which leans and squashes).
      const hx0 = s * HIP.x * sx;
      const hy0 = HIP.y * sy;
      const hx = bodyX + hx0 * Math.cos(this.lean) - hy0 * Math.sin(this.lean);
      const hy = bodyY + hx0 * Math.sin(this.lean) + hy0 * Math.cos(this.lean);
      const ax = fx;
      const ay = fy - ANKLE;
      const len = Math.max(10, Math.hypot(ax - hx, ay - hy));
      const leg = this.legImg[i]!;
      leg.setPosition(hx, hy).setRotation(Math.atan2(ay - hy, ax - hx) - Math.PI / 2).setScale(1 + melt * 0.3 + (SL_LEG - len) * 0.004, (len + 10) / SL_LEG);
      this.boots[i]!.setPosition(ax, ay + 10).setRotation(f.sw ? Math.sin(f.sw.t * Math.PI) * 0.16 * s * fs : 0).setScale(1, 1 - melt * 0.2);
    }

    // --- The vat: the fluid sloshes with its steps, drains as the goo gathers, boils enraged.
    this.sloshV += (-40 * this.slosh - 4 * this.sloshV - this.sv * 2 - (this.vx - this.prevVx) * 0.02) * dt;
    this.prevVx = this.vx;
    this.slosh += this.sloshV * dt;
    const levelGoal = b.dead ? Math.max(0.02, 0.78 - dk * 2) : flinging ? lerp(0.78, 0.36, smooth(k)) : 0.78;
    this.level = lerp(this.level, levelGoal, Math.min(1, dt * (flinging || b.dead ? 6 : 0.8)));
    const glowC = b.dead ? 0x304020 : rage ? (Math.floor(time * 10) % 2 ? 0xd8ff60 : LIME) : LIME;
    this.fluid.setScale(1, this.level / 0.78 * 0.86).setRotation(this.slosh * 0.12).setTint(rage ? 0xe0ff80 : 0xffffff);
    this.vatGlow.setTint(glowC).setScale(0.8 + (rage ? 0.25 : 0) + Math.sin(time * 4) * 0.05 + k * 0.2).setAlpha(b.dead ? 0.15 * (1 - dk) : 0.55 + (rage ? 0.2 : 0));
    this.drawVat(dt, rage, b.dead);
    if (b.dead && !this.cracked && dk > 0.25) this.crack();

    // --- The head: sunk in the muck, peering at the cadet; pink lenses, flashing enraged; going dark at death.
    const look = Math.max(-1, Math.min(1, (p.x - b.x) / 6)) * fs;
    this.head.setPosition(look * 4 - rear * 6, HEAD_Y + rear * 4 + melt * 20).setRotation(-rear * 0.1 + lurch * 0.1);
    const lensA = b.dead ? Math.max(0, 1 - dk * 2) : rage ? 0.75 + 0.25 * Math.sin(time * 16) : 0.85 + 0.15 * Math.sin(time * 3);
    this.lenses.forEach((l, i) => {
      const x = this.head.x + (i ? 23 : -23) + look * 2;
      const y = this.head.y - 17;
      l.setPosition(x, y).setTint(b.dead ? 0x402030 : 0xff8ac8).setAlpha(lensA);
      this.lensGlow[i]!.setPosition(x, y).setScale(0.28 + (rage ? 0.12 : 0) + k * 0.1).setAlpha(lensA * 0.9);
    });

    // --- The great hand: hanging heavy, swinging with the gait; up and back for the fling; the overhead throw.
    const gait = swing < 0 ? 0 : Math.sin(swingT * Math.PI) * (swing === 1 ? 0.2 : -0.12);
    let raise = 0.18 + gait + Math.sin(time * 1.6 + 1) * 0.04 - this.vx * fs * 0.0008;
    let bend = 0.35;
    if (flinging) {
      // Swung up fast, then held high behind its head while the goo swells.
      raise = lerp(0.2, 3.05, smooth(k / 0.38)) + Math.max(0, k - 0.4) * 0.25;
      bend = lerp(0.35, 0.95, smooth(k / 0.5));
    } else if (throwing) {
      raise = thr < 0.3 ? lerp(3.1, 1.2, smooth(thr / 0.3)) : lerp(1.2, 0.3, smooth((thr - 0.3) / 0.7));
      bend = lerp(0.1, 0.35, thr);
    }
    if (b.dead) {
      raise = 0.05;
      bend = 0.1;
    }
    this.raise = lerp(this.raise, raise, Math.min(1, dt * (flinging ? 10 : throwing ? 22 : 4)));
    this.bend = lerp(this.bend, bend, Math.min(1, dt * 8));
    const sh = { x: SHOULDER.x, y: SHOULDER.y + melt * 30 };
    const r1 = -this.raise;
    const ex = sh.x - Math.sin(r1) * SL_ARM.upper;
    const ey = sh.y + Math.cos(r1) * SL_ARM.upper;
    // The forearm folds in towards the body hanging, back behind its head raised.
    const r2 = -(this.raise + this.bend * lerp(-1, 1, smooth((this.raise - 0.8) / 1.4)));
    const wx = ex - Math.sin(r2) * SL_ARM.fore;
    const wy = ey + Math.cos(r2) * SL_ARM.fore;
    this.upper.setPosition(sh.x, sh.y).setRotation(r1);
    this.fore.setPosition(ex, ey).setRotation(r2);
    // The fingers curl round the ball as it gathers.
    this.hand.setPosition(wx, wy).setRotation(r2 + 0.15).setScale(1 - k * 0.12, 1 - k * 0.2);
    const palm = { x: wx - Math.sin(r2) * 56, y: wy + Math.cos(r2) * 56 };
    // The ball: swelling in the hand, gone when thrown.
    if (flinging && k > 0.05) {
      const g = smooth((k - 0.05) / 0.85);
      const ball = { x: palm.x - Math.sin(r2) * 8, y: palm.y + Math.cos(r2) * 8 };
      this.blob.setVisible(true).setPosition(ball.x, ball.y).setScale(0.4 + g * 1.05 + Math.sin(time * 20) * 0.05 * g).setRotation(time * 3).setTint(rage ? 0xe8ff90 : 0xffffff);
      // Goo flowing up from the vat into it.
      if (Math.random() < 0.6) {
        const from = { x: (Math.random() - 0.5) * 50, y: VAT_Y - 40 };
        const rx = bodyX + from.x * face;
        const ry = bodyY + from.y;
        const tx = bodyX + ball.x * face;
        const ty = bodyY + ball.y;
        this.puff('bsl_limeDrop', rx, ry, { vx: (tx - rx) * 2.6, vy: (ty - ry) * 2.6, drag: 0.5, life: 0.36, s0: 0.9, s1: 0.4, alpha: 1, rot: Math.atan2(ty - ry, tx - rx) + Math.PI / 2 });
      }
      if (Math.random() < 0.3) this.puff('bsl_glow', bodyX + ball.x * face, bodyY + ball.y, { life: 0.3, s0: 0.3, s1: 0.8, alpha: 0.5, add: true, tint: LIME });
    } else this.blob.setVisible(false);

    // --- The goo cannon: hanging forward, braced out for balance as it rears, bucking with the throw; dripping lime.
    const cannonA = b.dead ? 1.6 : 1.95 - gait * 0.6 + Math.sin(time * 1.6) * 0.04 + rear * 0.6 - lurch * 0.5;
    // It hangs down and out on the far side (flipped so its lit side stays up).
    this.cannon.setRotation(cannonA).setFlipY(true).setPosition(CANNON.x, CANNON.y + melt * 30);
    const nozzle = { x: CANNON.x + Math.cos(cannonA) * 128, y: CANNON.y + Math.sin(cannonA) * 128 };
    this.cannonGlow.setPosition(nozzle.x, nozzle.y).setScale(0.3 + Math.sin(time * 5) * 0.04 + (rage ? 0.1 : 0)).setAlpha(b.dead ? 0 : 0.6);

    // --- Tanks: rattling with each step; fumes from their stacks (thick and many enraged).
    this.tanks.forEach((t, i) => t.setPosition(TANKS[i]!.x, TANKS[i]!.y - Math.abs(this.sq) * 4 * (i ? 1 : -1) + melt * 40));
    this.fumeT -= dt;
    if (this.fumeT <= 0) {
      this.fumeT = b.dead ? 0.1 : rage ? 0.05 : 0.16;
      const t = this.tanks[Math.random() < 0.5 ? 0 : 1]!;
      const tx = bodyX + (t.x + Math.sin(t.rotation) * 140) * face;
      const ty = bodyY + t.y - 142 * sy;
      this.puff('smoke', tx, ty, { vx: (Math.random() - 0.5) * 30 - this.vx * 0.2, vy: -50 - Math.random() * 40, drag: 0.6, life: 1.8, s0: 0.35, s1: 1.7, alpha: 0.5, tint: b.dead ? 0x404838 : rage ? 0xa8d060 : FUME, world: true, spin: 0.5 });
      if (rage || Math.random() < 0.3) this.puff('bsl_glow', tx, ty - 10, { vx: (Math.random() - 0.5) * 20, vy: -70, life: 0.9, s0: 0.2, s1: 0.5, alpha: 0.45, add: true, tint: LIME, world: true });
    }

    // --- Enraged: it boils. Bubbles rise and pop all over its skin, a lime haze round it.
    this.aura.setScale(3.4 + Math.sin(time * 6) * 0.15, 3).setAlpha(b.dead ? 0 : rage ? 0.3 + Math.sin(time * 9) * 0.06 : 0.13);
    // The veins pulse with its heartbeat, racing enraged, flaring as it gathers goo.
    const beat = Math.max(0, Math.sin(time * (rage ? 9 : 3))) ** 3;
    this.veins.setTint(rage ? 0xd8ff70 : LIME).setAlpha(b.dead ? Math.max(0, 0.6 - dk) : 0.25 + beat * 0.45 + k * 0.4 + (rage ? 0.2 : 0));
    this.boilT -= dt;
    if (this.boilT <= 0 && !b.dead) {
      this.boilT = rage ? 0.03 : 0.22;
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random());
      const lx = Math.cos(a) * 120 * d;
      const ly = -190 + Math.sin(a) * 100 * d;
      this.puff('bsl_bubble', bodyX + lx * face, bodyY + ly * sy, { vy: rage ? -40 : -10, life: rage ? 0.35 : 0.5, s0: 0.3, s1: rage ? 1.3 : 0.9, alpha: 0.9 });
      if (rage && Math.random() < 0.3) this.puff('smoke', bodyX + lx * face, bodyY + ly, { vy: -90, life: 0.8, s0: 0.3, s1: 1, alpha: 0.35, tint: 0xc8f090, world: true });
    }

    // --- Goo strands stretching and snapping into drops; drips falling off it and splatting on the floor.
    for (const st of this.strands) {
      st.t += dt / st.dur * (rage ? 1.6 : 1) * (moving > 20 ? 1.4 : 1);
      let x = st.x;
      let y = st.y;
      let rot = -this.lean * 0.8;
      if (st.x === -1) {
        // The hand's: off its middle finger, swinging.
        x = wx - Math.sin(r2) * 118;
        y = wy + Math.cos(r2) * 118;
        rot = r2 * 0.25 - this.lean;
      }
      const len = 0.3 + st.t * 1.3;
      st.img.setPosition(x, y).setScale(1 - st.t * 0.35, len).setRotation(rot + Math.sin(time * 3 + st.dur) * 0.08);
      st.img.setVisible(!(st.x === -1 && (flinging || throwing)) && !b.dead);
      if (st.t >= 1) {
        st.t = 0;
        st.dur = 1.2 + Math.random() * 1.4;
        if (st.img.visible) this.fall(bodyX + x * face, bodyY + (y + 40 * len) * sy, false);
      }
    }
    this.dripT -= dt;
    if (this.dripT <= 0) {
      this.dripT = rage ? 0.12 : 0.3;
      const a = Math.random() < 0.7;
      const x = a ? (Math.random() - 0.5) * 220 : nozzle.x;
      const y = a ? -64 - Math.random() * 30 : nozzle.y;
      this.fall(bodyX + x * face, bodyY + y * sy, !a);
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      if (time < d.at) continue;
      this.drops.splice(i, 1);
      this.puff('bsl_splat', d.x - this.root.x, -2, { life: 1.2, s0: 0.25, s1: 0.45, alpha: 0.9, rot: 0, world: true, back: true, tint: d.lime ? 0xd0ff90 : 0xffffff });
    }

    // --- Death: melting into a spreading puddle, the last fumes going up.
    if (b.dead) {
      this.under.fillStyle(0x2c3826, 0.85).fillEllipse(0, -4, 200 + melt * 240, 60 + melt * 70);
      this.under.fillStyle(LIME, 0.25 * (1 - dk)).fillEllipse(-20, -10, 80 + melt * 120, 16 + melt * 20);
      if (Math.random() < 0.5) this.puff('bsl_bubble', (Math.random() - 0.5) * 240, -20 - Math.random() * 60, { vy: -30, life: 0.4, s0: 0.4, s1: 1.2, alpha: 0.9 });
      if (Math.random() < 0.35) this.puff('smoke', (Math.random() - 0.5) * 200, -120, { vy: -60, life: 1.3, s0: 0.6, s1: 1.8, alpha: 0.5, tint: 0x506040, world: true });
    }
  }

  private prevFling = false;
  private now = 0;
  private prevVx = 0;

  /** A heavy footfall: a splash of sludge, drops flying, the body wobbling. */
  private footfall(x: number, y: number): void {
    this.sv += 2.4;
    this.puff('bsl_splat', x, y - 2, { life: 1.1, s0: 0.5, s1: 1.15, alpha: 0.95, rot: 0, world: true, back: true });
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI * (0.1 + Math.random() * 0.8);
      const v = 160 + Math.random() * 160;
      this.puff('bsl_drop', x + (Math.random() - 0.5) * 50, y - 10, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 1100, life: 0.45, s0: 0.8, s1: 0.6, alpha: 1, world: true, rot: 0 });
    }
    this.puff('smoke', x, y - 6, { vx: 0, vy: -20, drag: 2, life: 0.7, s0: 0.4, s1: 0.9, alpha: 0.3, tint: FUME, world: true });
  }

  /** It lets go: the arm whips over, goo spatters off the hand towards the cadet. */
  private release(fs: number): void {
    this.throwT = 0;
    const hx = this.body.x + this.hand.x * this.body.scaleX;
    const hy = this.body.y + this.hand.y;
    for (let k = 0; k < 10; k++) {
      const a = (fs > 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.2 - 0.4 * fs;
      const v = 260 + Math.random() * 260;
      this.puff('bsl_limeDrop', hx, hy, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 100, g: 900, life: 0.55, s0: 1, s1: 0.6, alpha: 1, rot: 0 });
    }
    this.puff('bsl_glow', hx, hy, { life: 0.3, s0: 0.6, s1: 1.6, alpha: 0.8, add: true, tint: LIME });
    this.sv -= 1.6;
  }

  /** A drop falls from (x, y) (root px) and splats when it reaches the floor. */
  private fall(x: number, y: number, lime: boolean): void {
    const h = Math.max(10, -y);
    const t = Math.sqrt((2 * h) / 1000);
    this.puff(lime ? 'bsl_limeDrop' : 'bsl_drop', x, y, { vy: 0, g: 1000, life: t, s0: 0.8, s1: 0.9, alpha: 1, world: true, rot: 0 });
    this.drops.push({ x: this.root.x + x, y: 0, at: this.now + t, lime });
  }

  /** The vat's bubbles, rising through the fluid (drawn in the body, between the fluid and the glass). */
  private drawVat(dt: number, rage: boolean, dead: boolean): void {
    const g = this.vatGfx.clear();
    const top = VAT_Y + 42 - 92 * this.level / 0.78 * 0.86 + 10;
    const want = dead ? 0 : rage ? 22 : 8;
    while (this.bubbles.length < want) this.bubbles.push({ x: (Math.random() - 0.5) * 66, y: VAT_Y + 40, r: 2 + Math.random() * 4, v: 40 + Math.random() * 60 });
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const q = this.bubbles[i]!;
      q.y -= q.v * dt * (rage ? 2 : 1);
      q.x += Math.sin(q.y * 0.1 + i) * 0.3;
      if (q.y < top || this.bubbles.length > want) {
        this.bubbles.splice(i, 1);
        continue;
      }
      g.lineStyle(1.6, 0xf4ffe0, 0.9).strokeCircle(q.x, q.y, q.r);
      g.fillStyle(0xffffff, 0.8).fillCircle(q.x - q.r * 0.35, q.y - q.r * 0.35, q.r * 0.3);
    }
    // The surface foams when it boils.
    if (rage && !dead) for (let k = 0; k < 6; k++) g.fillStyle(0xf4ffe0, 0.6).fillCircle(-30 + k * 12 + Math.sin(this.now * 9 + k) * 3, top, 3 + Math.random() * 2);
  }

  /** The vat cracks as it dies: glass and toxic fluid burst out. */
  private crack(): void {
    this.cracked = true;
    const x = this.body.x;
    const y = this.body.y + VAT_Y * this.body.scaleY;
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2;
      const v = 200 + Math.random() * 260;
      this.puff('bsl_glass', x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, g: 1100, life: 0.7, s0: 1.2, s1: 0.8, alpha: 1, spin: 12 });
      this.puff('bsl_limeDrop', x, y, { vx: Math.cos(a) * v * 0.7, vy: Math.sin(a) * v * 0.7 - 160, g: 1000, life: 0.6, s0: 1.1, s1: 0.7, alpha: 1 });
    }
    this.puff('bsl_glow', x, y, { life: 0.5, s0: 0.8, s1: 2.6, alpha: 0.9, add: true, tint: LIME });
    this.vatGlass.setAlpha(0.35);
  }
}
