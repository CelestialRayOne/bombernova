// Locomotor's rig: a war-locomotive with three drawn views (owner, 2026-12-18: four sides, turning at once the way a
// cadet does): its side (mirrored for the left), its front (the smokebox's grinning face, the boiler running back to
// the cab) and its back (the cab's back wall, its roof, the boiler and stack beyond). Its drive wheels turn with its
// speed and work real rods: side-on the coupling rod rides the crank pins and the main rod drives a crosshead and
// piston in and out of the cylinder; end-on the rods' ends rise and fall beside the tyres, a quarter turn apart, as a
// real engine's do. The stack chuffs in time with them. As the fight starts and it lays its tracks, and as it aims
// each charge, its whistle shrieks; aiming, its wheels spin in place throwing sparks, steam blasts from the cylinder
// cocks and the headlight flashes. Charging: smoke streaming back, motion lines, sparks off the wheels. Enraged: the
// furnace roars white-hot, black smoke and embers.
import Phaser from 'phaser';
import { DX, DY, type Dir } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { LO } from '../../art/bossArt/locomotor';
import { BossLook, type Box, clamp01, FOOT_Y, type Img, lerp, smooth, type View } from './look';

const MID = 1;
const F = LO.front;
const B = LO.back;
/** The stack's crown, above its foot (at scale 1). */
const STACK_H = LO.stack.y - LO.stackTop;

interface Pt {
  x: number;
  y: number;
}

export class LocomotorLook extends BossLook {
  private bodies!: Record<View, Box>;
  // Side.
  private wheels: Img[] = [];
  private lead!: Img;
  private coupler!: Img;
  private mainRod!: Img;
  private xhead!: Img;
  private stack!: Img;
  private whistle!: Img;
  private furnace!: Img;
  private window!: Img;
  private beam!: Img;
  private lampFlare!: Img;
  private eyeS!: Img;
  // Front.
  private stackF!: Img;
  private whistleF!: Img;
  private tyresF: Img[] = [];
  private rodsF: Img[] = [];
  private rodGF!: Phaser.GameObjects.Graphics;
  private mouthF!: Img;
  private eyesF: Img[] = [];
  private flareF!: Img;
  private haloF!: Img;
  // Back.
  private stackB!: Img;
  private whistleB!: Img;
  private tyresB: Img[] = [];
  private rodsB: Img[] = [];
  private rodGB!: Phaser.GameObjects.Graphics;
  private glowB!: Img;
  private tails: Img[] = [];
  private lampB!: Img;

  private theta = 0;
  private spin = 0;
  private chuff = 0;
  private light = 0.4;
  private fire = 0.5;
  private smokeT = 0;
  private steamT = 0;
  private whistleT = 0;
  private afterDash = false;
  private horn = 0;
  private hornSeen = false;

  protected build(): void {
    this.bodies = { side: this.box(), front: this.box(), back: this.box() };
    this.buildSide(this.bodies.side);
    this.buildFront(this.bodies.front);
    this.buildBack(this.bodies.back);
  }

  /** An additive glow from a painted part (keeping its pivot), coloured by the rig. */
  private lit(parent: Box, key: string, tint: number): Img {
    return this.part(key, parent, false).setBlendMode(Phaser.BlendModes.ADD).setTint(tint);
  }

  private buildSide(body: Box): void {
    this.stack = this.part('blo_stack', body).setPosition(LO.stack.x, LO.stack.y + 4);
    this.whistle = this.part('blo_whistle', body).setPosition(LO.whistle.x, LO.whistle.y + 8);
    this.part('blo_frame', body);
    this.lead = this.part('blo_lead', body).setPosition(LO.lead.x, LO.lead.y);
    for (const x of LO.wheels) this.wheels.push(this.part('blo_wheel', body).setPosition(x, LO.wheelY));
    this.coupler = this.part('blo_coupler', body);
    this.xhead = this.part('blo_xhead', body);
    this.mainRod = this.part('blo_mainRod', body);
    this.part('blo_cyl', body);
    this.part('blo_body', body);
    this.furnace = this.lit(body, 'blo_furnace', 0xff8a30);
    this.window = this.lit(body, 'blo_window', 0xffa040);
    this.eyeS = this.glow(body, 0xff5050, 0.4, 'blo_glow').setPosition(110, -158);
    this.part('blo_lamp', body);
    this.beam = this.lit(body, 'blo_beam', 0xfff2a0).setPosition(LO.lamp.x + 16, LO.lamp.y);
    this.lampFlare = this.glow(body, 0xfff2a0, 0.4, 'blo_flare').setPosition(LO.lamp.x + 12, LO.lamp.y);
    this.part('blo_plow', body);
  }

  private buildFront(body: Box): void {
    // Far to near: the cab and the boiler, the whistle by the cab, the stack, the wheels and their rods, the face.
    this.part('blo_topF', body);
    this.whistleF = this.part('blo_whistle', body).setPosition(F.whistle.x, F.whistle.y);
    this.stackF = this.part('blo_stack', body).setPosition(F.stack.x, F.stack.y).setScale(F.stack.s);
    for (const s of [-1, 1]) this.tyresF.push(this.part('blo_wheelF', body).setPosition(s * LO.wheelFX, 0).setFlipX(s > 0));
    this.rodGF = this.scene.add.graphics();
    body.add(this.rodGF);
    for (let k = 0; k < 2; k++) this.rodsF.push(this.part('blo_rodF', body));
    this.part('blo_faceF', body);
    this.mouthF = this.lit(body, 'blo_mouthF', 0xff8a30);
    for (const e of F.eyes) this.eyesF.push(this.glow(body, 0xff5050, 0.55, 'blo_glow').setPosition(e.x, e.y));
    this.part('blo_plowF', body);
    this.haloF = this.glow(body, 0xfff2a0, 1, 'blo_glow').setPosition(F.lamp.x, F.lamp.y - 2);
    this.flareF = this.glow(body, 0xfff2a0, 0.6, 'blo_flare').setPosition(F.lamp.x, F.lamp.y - 2);
  }

  private buildBack(body: Box): void {
    // Far to near: the boiler beyond the roof, the stack far off at the front, the domes, the whistle, the wheels
    // and their rods, the cab's back.
    this.part('blo_boilB', body);
    this.stackB = this.part('blo_stack', body).setPosition(B.stack.x, B.stack.y).setScale(B.stack.s);
    this.part('blo_domesB', body);
    this.whistleB = this.part('blo_whistle', body).setPosition(B.whistle.x, B.whistle.y);
    for (const s of [-1, 1]) this.tyresB.push(this.part('blo_wheelF', body).setPosition(s * LO.wheelFX, 0).setFlipX(s > 0));
    this.rodGB = this.scene.add.graphics();
    body.add(this.rodGB);
    for (let k = 0; k < 2; k++) this.rodsB.push(this.part('blo_rodF', body));
    this.part('blo_backB', body);
    this.glowB = this.lit(body, 'blo_glowB', 0xffa040);
    for (const t of B.tail) this.tails.push(this.glow(body, 0xff3030, 0.45, 'blo_glow').setPosition(t.x, t.y));
    this.lampB = this.glow(body, 0xfff2a0, 0.3, 'blo_flare').setPosition(B.lamp.x, B.lamp.y);
  }

  /** Charging, and braking at the end of a charge, it keeps facing along its lane. */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    const f = super.forcedFacing(b, w);
    if (f !== null) return f;
    if (b.action === 'cast' && this.afterDash && b.dashDir !== null) return b.dashDir;
    return null;
  }

  /** A point in the shown view's body, in the root's space. */
  private toRoot(x: number, y: number): Pt {
    const body = this.bodies[this.faceView];
    const c = Math.cos(body.rotation);
    const s = Math.sin(body.rotation);
    const X = x * body.scaleX;
    const Y = y * body.scaleY;
    return { x: body.x + X * c - Y * s, y: body.y + X * s + Y * c };
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const view = this.faceView;
    const flip = this.faceFlip;
    const side = view === 'side';
    if (this.turned) for (const v of ['side', 'front', 'back'] as const) this.bodies[v].setVisible(v === view);
    const vx = this.vel.x;
    const vy = this.vel.y;
    const aiming = b.action === 'dashAim';
    const dashing = b.action === 'dash';
    if (this.began(b, 'dash')) this.afterDash = true;
    if (this.began(b, 'idle') || this.began(b, 'dashAim')) this.afterDash = false;
    const braking = b.action === 'cast' && this.afterDash;
    const dir = b.dashDir ?? 1;
    const aimTotal = b.enraged ? 0.81 : 0.9;
    const aimK = aiming ? clamp01(1 - b.timer / aimTotal) : dashing ? 1 : 0;
    const inA = this.inAction(time);

    // --- The wheels: rolling with its speed along the way it faces, spinning in place as it aims, locked and
    // sliding as it brakes.
    const along = side ? vx * flip : view === 'front' ? vy : -vy;
    const spinGoal = b.dead ? 0 : aiming ? 600 + aimK * 1600 : 0;
    this.spin = lerp(this.spin, spinGoal, Math.min(1, dt * 4));
    const roll = braking && inA < 0.35 ? along * 0.1 : along + this.spin;
    this.theta += (roll / LO.wheelR) * dt;
    const th = this.theta;
    if (side) {
      this.wheels.forEach((wh) => wh.setRotation(th));
      this.lead.setRotation(th * (LO.wheelR / LO.lead.r));
      const pinX = (x: number) => x + Math.cos(th) * LO.crank;
      const pinY = LO.wheelY + Math.sin(th) * LO.crank;
      this.coupler.setPosition(pinX(LO.wheels[MID]!), pinY);
      const pm = { x: pinX(LO.wheels[MID]!), y: pinY };
      const dy = pm.y - LO.guideY;
      const xc = pm.x + Math.sqrt(Math.max(0, LO.rod * LO.rod - dy * dy));
      this.xhead.setPosition(xc, LO.guideY);
      this.mainRod.setPosition(xc, LO.guideY).setRotation(Math.atan2(pm.y - LO.guideY, pm.x - xc));
    } else {
      // End-on: the tyres' treads roll by (two frames), the rods' ends rise and fall a quarter turn apart.
      const front = view === 'front';
      const tread = Math.floor((th * LO.wheelR) / 6) & 1 ? 'blo_wheelF2' : 'blo_wheelF';
      for (const t of front ? this.tyresF : this.tyresB) if (t.texture.key !== tread) t.setTexture(tread);
      const rods = front ? this.rodsF : this.rodsB;
      const g = front ? this.rodGF : this.rodGB;
      g.clear();
      [-1, 1].forEach((s, k) => {
        // Its right crank leads its left by a quarter turn (seen from behind, left and right swap).
        const ph = th + (s * (front ? 1 : -1) > 0 ? 0 : Math.PI / 2);
        const ry = LO.wheelY + Math.sin(ph) * LO.crank;
        const rx = s * LO.rodX;
        rods[k]!.setPosition(rx, ry);
        // The main rod: from the crank pin to the crosshead behind the cylinder (front), or on under the cab (back).
        const to = front ? { x: s * (F.cyl + 12), y: F.cylY + 10 } : { x: s * (LO.rodX - 8), y: -104 };
        g.lineStyle(13, 0x06060f, 0.96).lineBetween(rx, ry, to.x, to.y);
        g.lineStyle(7, 0xc9d2e6, 1).lineBetween(rx, ry, to.x, to.y);
        g.lineStyle(2.5, 0xffffff, 0.8).lineBetween(rx - 2, ry - 2, to.x - 2, to.y - 2);
      });
    }

    // --- The body: a rumble, a squat as it strains, a lurch forward as it brakes (side-on a pitch; front and back
    // a dip and a swell towards us or away, never a turn).
    const rumble = b.dead ? 0 : aiming ? 1 + aimK * 3 : dashing ? 2.2 : 0.5;
    let pitch = Math.sin(th * 2) * 0.004 * Math.min(1, Math.abs(roll) / 100);
    let bx = (Math.random() - 0.5) * rumble;
    let by = (Math.random() - 0.5) * rumble + Math.abs(Math.sin(th * 2)) * Math.min(2, Math.abs(roll) * 0.01);
    if (aiming) {
      pitch = -0.035 * smooth(aimK * 1.4);
      if (side) bx -= 8 * smooth(aimK);
    }
    if (dashing) pitch = 0.025;
    if (braking) {
      pitch = 0.07 * Math.exp(-5 * inA) * Math.cos(inA * 14);
      if (side) bx += 10 * Math.exp(-6 * inA);
    }
    if (b.dead) {
      const k = clamp01(b.timer / 1.1);
      pitch = smooth(k) * 0.07;
      by += smooth(k) * 14;
    }
    const body = this.bodies[view];
    if (side) body.setPosition(bx, by).setRotation(pitch * flip).setScale(flip, 1);
    else {
      // Pitching forward the front view dips at us and swells; the back view rises away.
      const sw = 1 + (view === 'front' ? pitch : -pitch) * 0.6;
      body.setPosition(bx, by + pitch * (view === 'front' ? 160 : -160)).setRotation(0).setScale(sw, sw);
    }

    // --- The furnace: a breathing glow, roaring as it strains, white-hot and fierce enraged.
    const fireGoal = b.dead ? 0.6 * (1 - clamp01(b.timer)) : b.enraged ? 1 : aiming ? 0.6 + aimK * 0.4 : dashing ? 0.9 : 0.55;
    this.fire = lerp(this.fire, fireGoal, Math.min(1, dt * 6));
    const flick = 0.82 + Math.random() * 0.18 + Math.sin(time * 7) * 0.06;
    const fireCol = b.enraged ? (Math.random() < 0.5 ? 0xfff4d8 : 0xffd890) : this.fire > 0.85 ? 0xffb040 : 0xff8a30;
    this.furnace.setAlpha(this.fire * flick).setTint(fireCol);
    this.window.setAlpha(this.fire * 0.8 * flick).setTint(fireCol);
    this.mouthF.setAlpha(this.fire * flick).setTint(fireCol);
    this.glowB.setAlpha(this.fire * 0.8 * flick).setTint(fireCol);
    if ((b.enraged || aimK > 0.6) && !b.dead && Math.random() < 0.5) {
      const at = side ? this.toRoot(LO.furnace.x + (Math.random() - 0.5) * 50, LO.furnace.y) : view === 'front' ? this.toRoot((Math.random() - 0.5) * 80, F.mouth.y) : this.toRoot((Math.random() - 0.5) * 160, B.coal.y);
      this.puff('spark', at.x, at.y, { vx: (Math.random() - 0.5) * 160, vy: -120 - Math.random() * 160, g: 400, life: 0.6, s0: 0.45, s1: 0.1, alpha: 1, add: true, tint: b.enraged ? 0xfff0c0 : 0xff9a40 });
    }

    // --- Lamps: the headlight dim at rest, strobing as it aims, blazing as it charges; the eyes and tail lamps.
    const strobe = aiming ? (Math.floor(time * 14) % 2 ? 1 : 0.25) : 1;
    const lightGoal = b.dead ? 0 : aiming ? (0.4 + aimK * 0.6) * strobe : dashing ? 1 : braking ? 0.8 : b.enraged ? 0.55 : 0.35;
    this.light = lerp(this.light, lightGoal, Math.min(1, dt * (aiming ? 25 : 6)));
    const deadFlick = b.dead && Math.random() < 0.3 ? 0.6 * (1 - clamp01(b.timer)) : 0;
    const L = Math.max(this.light, deadFlick);
    this.beam.setAlpha(L * 0.6).setScale(0.6 + L * 0.6, 0.6 + L * 0.4);
    this.lampFlare.setAlpha(b.dead ? L : 0.3 + L * 0.7).setScale(0.25 + L * 0.45);
    // Head-on the headlight blazes straight at us: a flare and a wide halo instead of a beam.
    this.flareF.setAlpha(b.dead ? L : 0.35 + L * 0.65).setScale(0.35 + L * 0.75 + Math.sin(time * 11) * 0.03).setRotation(dashing ? time * 0.6 : 0);
    this.haloF.setAlpha(L * 0.5).setScale(0.6 + L * 1.6);
    const eye = b.dead ? 0.1 : b.enraged ? 0.75 + 0.25 * Math.sin(time * 10) : 0.5 + aimK * 0.5;
    this.eyesF.forEach((e) => e.setAlpha(eye).setScale(0.4 + eye * 0.3));
    this.eyeS.setAlpha(eye).setScale(0.3 + eye * 0.25);
    const tail = b.dead ? 0 : aiming ? (Math.floor(time * 8) % 2 ? 1 : 0.4) : dashing ? 1 : 0.5;
    this.tails.forEach((t) => t.setAlpha(tail).setScale(0.35 + tail * 0.25));
    this.lampB.setAlpha(b.dead ? 0 : 0.3 + L * 0.4).setScale(0.18 + L * 0.2);

    // --- Smoke from the stack: a chuff on every quarter turn of the wheels, a stream in the charge.
    const stk = side ? this.stack : view === 'front' ? this.stackF : this.stackB;
    const s0 = side ? 1 : view === 'front' ? F.stack.s : B.stack.s;
    const stackTop = side ? this.toRoot(LO.stack.x, LO.stackTop + 6) : view === 'front' ? this.toRoot(F.stack.x, F.stack.y - STACK_H * F.stack.s + 4) : this.toRoot(B.stack.x, B.stack.y - STACK_H * B.stack.s + 4);
    const black = b.enraged || b.dead;
    const quarter = Math.floor(th / (Math.PI / 2));
    if (quarter !== this.chuff && !dashing && !b.dead) {
      this.chuff = quarter;
      this.puff(black ? 'smoke' : 'puff', stackTop.x, stackTop.y, {
        vx: (Math.random() - 0.5) * 40 - (side ? flip * along * 0.3 : 0), vy: -170 - Math.random() * 60 + (side ? 0 : view === 'front' ? -along * 0.3 : along * 0.3), drag: 1.8,
        life: 1.1, s0: 0.4 * (0.6 + s0 * 0.4), s1: 1.4, alpha: black ? 0.75 : 0.55, tint: black ? 0x2a2428 : 0xd0d4e0, world: true,
      });
      stk.setScale(s0 * 1.05, s0 * 0.96);
    }
    stk.scaleX = lerp(stk.scaleX, s0, Math.min(1, dt * 10));
    stk.scaleY = lerp(stk.scaleY, s0, Math.min(1, dt * 10));
    this.smokeT -= dt;
    if (this.smokeT <= 0 && !(b.dead && b.timer > 0.9)) {
      this.smokeT = dashing ? 0.025 : b.enraged ? 0.08 : aiming ? 0.06 : b.dead ? 0.05 : 0.5;
      const back = dashing ? { x: -DX[dir]! * 360, y: -DY[dir]! * 360 } : { x: 0, y: 0 };
      this.puff(black || dashing ? 'smoke' : 'puff', stackTop.x, stackTop.y, {
        vx: back.x + (Math.random() - 0.5) * 50, vy: back.y - 140 - Math.random() * 60, drag: 1.2,
        life: dashing ? 1.0 : 1.3, s0: 0.45, s1: dashing ? 1.6 : 1.5, alpha: black ? 0.8 : dashing ? 0.6 : 0.5,
        tint: black ? 0x221c20 : dashing ? 0x5a5866 : 0xd0d4e0, world: true,
      });
      if (b.enraged && Math.random() < 0.7) {
        this.puff('spark', stackTop.x, stackTop.y, { vx: back.x * 0.5 + (Math.random() - 0.5) * 160, vy: -260 - Math.random() * 140, g: 300, life: 0.9, s0: 0.45, s1: 0.1, alpha: 1, tint: 0xff8a2a, add: true, world: true });
      }
    }
    if (b.enraged && !b.dead) {
      // Flames licking out of the stack.
      for (let k = 0; k < 2; k++) {
        this.puff('puff', stackTop.x + (Math.random() - 0.5) * 30 * s0, stackTop.y, {
          vx: (Math.random() - 0.5) * 60, vy: -260 - Math.random() * 120, drag: 2, life: 0.32, s0: 0.55 * s0, s1: 0.15, alpha: 0.9,
          tint: Math.random() < 0.5 ? 0xff6a18 : 0xffc040, add: true,
        });
      }
    }

    // --- The whistle: shrieking with steam as it aims, and its horn blast as it lays its tracks.
    const laying = (w.hazards.growth ?? []).some((g) => g.kind === 'track' && w.time - g.from < 1.6);
    if (laying && !this.hornSeen) {
      this.hornSeen = true;
      this.horn = 1.4;
    }
    if (!laying) this.hornSeen = false;
    this.horn = Math.max(0, this.horn - dt);
    const shriek = !b.dead && (aiming || this.horn > 0 || (braking && inA < 0.25));
    const wh = side ? this.whistle : view === 'front' ? this.whistleF : this.whistleB;
    wh.setScale(shriek ? 1 + Math.sin(time * 80) * 0.06 : 1, shriek ? 1 - Math.sin(time * 80) * 0.04 : 1);
    if (shriek) {
      const wt = side ? this.toRoot(LO.whistle.x, LO.whistle.y - 32) : view === 'front' ? this.toRoot(F.whistle.x, F.whistle.y - 40) : this.toRoot(B.whistle.x, B.whistle.y - 40);
      this.whistleT -= dt;
      if (this.whistleT <= 0) {
        this.whistleT = 0.03;
        this.puff('puff', wt.x, wt.y, { vx: (Math.random() - 0.5) * 60, vy: -360 - Math.random() * 160, drag: 3, life: 0.7, s0: 0.25, s1: 1.1, alpha: 0.85, tint: 0xffffff, world: true });
      }
      // Sound rings rolling out from it.
      for (let k = 0; k < 3; k++) {
        const t = (time * 2.4 + k / 3) % 1;
        const r = 30 + t * 120;
        this.gfx.lineStyle(5 - t * 3, 0xffffff, 0.55 * (1 - t)).beginPath().arc(wt.x, wt.y, r, -Math.PI * 0.9, -Math.PI * 0.1).strokePath();
      }
    }

    // --- Aiming: wheels slipping in a shower of sparks, steam blasting from the cylinder cocks.
    const fwd = side ? { x: flip, y: 0 } : view === 'front' ? { x: 0, y: 1 } : { x: 0, y: -1 };
    const rails = side ? LO.wheels.map((x) => this.toRoot(x, -2)) : [this.toRoot(-LO.wheelFX, -2), this.toRoot(LO.wheelFX, -2)];
    const sparks = (n: number, v: number, tint: number) => {
      for (let k = 0; k < n; k++) {
        const r = rails[Math.floor(Math.random() * rails.length)]!;
        this.puff('spark', r.x + (Math.random() - 0.5) * (side ? 0 : 20), r.y, {
          vx: -fwd.x * (v + Math.random() * v) + (Math.random() - 0.5) * 140, vy: -100 - Math.random() * 220 - fwd.y * v * 0.6,
          g: 900, life: 0.45, s0: 0.5, s1: 0.1, alpha: 1, add: true, tint,
        });
      }
    };
    // The cylinder cocks: side-on at the cylinder's front, end-on either side (under the cab from behind).
    const cocks = (): Pt[] => (side ? [this.toRoot(LO.cyl.x + 52, -58)] : view === 'front' ? [this.toRoot(-F.cyl - 10, -40), this.toRoot(F.cyl + 10, -40)] : [this.toRoot(-132, -60), this.toRoot(132, -60)]);
    // Dying, the boiler lets go: steam roaring out of the cocks.
    if (b.dead && b.timer < 0.7 && Math.random() < 0.5) {
      for (const c of cocks()) {
        const out = side ? { x: flip * 200, y: 20 } : { x: Math.sign(c.x - body.x) * 240, y: -40 };
        this.puff('puff', c.x, c.y, { vx: out.x + (Math.random() - 0.5) * 80, vy: out.y - Math.random() * 120, drag: 2.5, life: 0.9, s0: 0.5, s1: 1.8, alpha: 0.85, tint: 0xf4f8ff, world: true });
      }
    }
    if (aiming && !b.dead) {
      sparks(Math.random() < aimK ? 3 : 1, 260, aimK > 0.6 ? 0xfff2a0 : 0xffb050);
      this.steamT -= dt;
      if (this.steamT <= 0) {
        this.steamT = 0.04;
        for (const c of cocks()) {
          const out = side ? { x: fwd.x * 260, y: 40 } : { x: Math.sign(c.x - body.x) * 300, y: view === 'front' ? 60 : -20 };
          this.puff('puff', c.x, c.y, { vx: out.x + (Math.random() - 0.5) * 60, vy: out.y - Math.random() * 80, drag: 3, life: 0.7, s0: 0.35, s1: 1.3, alpha: 0.75, tint: 0xf4f8ff, world: true });
        }
      }
    }

    // --- Charging: sparks off the wheels, motion lines along its lane.
    if (dashing) {
      sparks(2, 320, 0xffe080);
      const d = DX[dir]!;
      const e = DY[dir]!;
      for (let k = 0; k < 9; k++) {
        const ph = (time * 6 + k * 0.29) % 1;
        const off = (((k * 37) % 9) - 4) * 30;
        const len = 140 + ((k * 13) % 5) * 40;
        const x0 = d ? -d * (110 + ph * 240) : off;
        const y0 = e ? FOOT_Y - e * (110 + ph * 240) : FOOT_Y - 120 + off * 0.9;
        const a = 0.55 * (1 - ph);
        this.gfx.lineStyle(6, 0xffffff, a).lineBetween(x0, y0, x0 - d * len, y0 - e * len);
        this.gfx.lineStyle(2, 0xff8a8a, a).lineBetween(x0, y0, x0 - d * len, y0 - e * len);
      }
    }
    // --- Braking: locked wheels sliding in sparks, a gust of steam.
    if (braking && inA < 0.4) sparks(3, 200, 0xffd070);
    if (this.began(b, 'cast') && this.afterDash) {
      const c = side ? this.toRoot(LO.cyl.x + 30, -70) : this.toRoot(0, -60);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        this.puff('puff', c.x, c.y, { vx: Math.cos(a) * 260, vy: Math.sin(a) * 120 - 60, drag: 3, life: 0.9, s0: 0.5, s1: 1.5, alpha: 0.7, tint: 0xf4f8ff, world: true });
      }
    }

    // --- Death: a boiler bursting in steam, sparks, smoke, the fire dying.
    if (this.began(b, 'dead') || (b.dead && b.timer < 0.05 && this.fade > 0 && Math.random() < 0.2)) this.burst(0, -170, 20, 420, 0xfff2a0);
    if (b.dead) {
      if (Math.random() < 0.5) this.burst((Math.random() - 0.5) * 240, -60 - Math.random() * 200, 3, 280, 0xffc060);
      if (Math.random() < 0.6) {
        this.puff('puff', (Math.random() - 0.5) * 220, -120 - Math.random() * 100, { vx: (Math.random() - 0.5) * 300, vy: -160, drag: 2, life: 1, s0: 0.5, s1: 1.6, alpha: 0.7, tint: 0xeef2ff, world: true });
      }
    }
    this.shadow.setPosition(0, 0).setScale(side ? 3.9 : 3.5, 1.5).setAlpha(0.6);
  }
}
