// Locomotor's rig: a war-locomotive seen from the side, the front or the back as it rolls (turning through a squash).
// Its drive wheels turn with its speed and work real rods: the coupling rod rides the crank pins, the main rod drives a
// crosshead and piston in and out of the cylinder, and the stack chuffs in time with them. As the fight starts and it
// lays its tracks, and as it aims each charge, its whistle shrieks; aiming, its wheels spin in place throwing sparks,
// steam blasts from the cylinder cocks and the headlight flashes. Charging: smoke streaming back, motion lines,
// sparks off the wheels. Enraged: the furnace roars white-hot, black smoke and embers.
import Phaser from 'phaser';
import { DX, DY } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { LO } from '../../art/bossArt/locomotor';
import { BossLook, type Box, clamp01, FOOT_Y, type Img, lerp, smooth, T } from './look';

type View = 'side' | 'front' | 'back';
const MID = 1;

export class LocomotorLook extends BossLook {
  private turner!: Box;
  private views!: Record<View, Box>;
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
  private mouthF!: Img;
  private eyesF: Img[] = [];
  private flareF!: Img;
  private beamF!: Img;
  // Back.
  private stackB!: Img;
  private glowB!: Img;
  private tails: Img[] = [];

  private view: View = 'side';
  private face = 1;
  private squash = 1;
  /** Seconds before it may turn again (no flickering between views). */
  private viewLock = 0;
  private lastX = 0;
  private lastY = 0;
  private vx = 0;
  private vy = 0;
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
    this.turner = this.box();
    const side = this.box(this.turner);
    const front = this.box(this.turner);
    const back = this.box(this.turner);
    this.views = { side, front, back };
    this.bodies = { side: this.box(side), front: this.box(front), back: this.box(back) };
    this.buildSide(this.bodies.side);
    this.buildFront(this.bodies.front);
    this.buildBack(this.bodies.back);
    front.setVisible(false);
    back.setVisible(false);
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
    this.stackF = this.part('blo_stack', body).setPosition(LO.stackF.x, LO.stackF.y + 22).setScale(0.86);
    for (const s of [-1, 1]) this.part('blo_wheelF', body).setPosition(s * LO.wheelFX, 0);
    this.part('blo_faceF', body);
    this.mouthF = this.lit(body, 'blo_mouthF', 0xff8a30);
    for (const e of LO.eyesF) this.eyesF.push(this.glow(body, 0xff5050, 0.55, 'blo_glow').setPosition(e.x, e.y));
    this.part('blo_plowF', body);
    this.beamF = this.lit(body, 'blo_beam', 0xfff2a0).setPosition(LO.lampF.x, LO.lampF.y).setRotation(Math.PI / 2).setAlpha(0);
    this.flareF = this.glow(body, 0xfff2a0, 0.6, 'blo_flare').setPosition(LO.lampF.x, LO.lampF.y);
  }

  private buildBack(body: Box): void {
    this.stackB = this.part('blo_stack', body).setPosition(0, -250).setScale(0.86);
    this.part('blo_backB', body);
    this.glowB = this.lit(body, 'blo_glowB', 0xffa040);
    for (const t of LO.tailB) this.tails.push(this.glow(body, 0xff3030, 0.45, 'blo_glow').setPosition(t.x, t.y));
  }

  /** A point in the current view's body, in the root's space. */
  private toRoot(x: number, y: number): { x: number; y: number } {
    const body = this.bodies[this.view];
    const c = Math.cos(body.rotation);
    const s = Math.sin(body.rotation);
    return { x: this.turner.scaleX * (body.x + x * c - y * s), y: this.turner.scaleY * (body.y + x * s + y * c) };
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const p = w.players.filter((q) => !q.dead).sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0] ?? w.player;
    if (dt > 0) {
      this.vx = lerp(this.vx, (this.root.x - this.lastX) / dt, Math.min(1, dt * 12));
      this.vy = lerp(this.vy, (this.root.y - this.lastY) / dt, Math.min(1, dt * 12));
    }
    if (Math.hypot(this.root.x - this.lastX, this.root.y - this.lastY) > T * 3) this.vx = this.vy = 0;
    this.lastX = this.root.x;
    this.lastY = this.root.y;
    const aiming = b.action === 'dashAim';
    const dashing = b.action === 'dash';
    if (this.began(b, 'dash')) this.afterDash = true;
    if (this.began(b, 'idle') || this.began(b, 'dashAim')) this.afterDash = false;
    const braking = b.action === 'cast' && this.afterDash;
    const dir = b.dashDir ?? 1;
    const aimTotal = b.enraged ? 0.81 : 0.9;
    const aimK = aiming ? clamp01(1 - b.timer / aimTotal) : dashing ? 1 : 0;
    const inA = this.inAction(time);

    // --- Which way it shows.
    let hx: number;
    let hy: number;
    const speed = Math.hypot(this.vx, this.vy);
    if (aiming || dashing || braking) {
      hx = DX[dir]!;
      hy = DY[dir]!;
    } else if (speed > 35) {
      hx = this.vx;
      hy = this.vy;
    } else {
      hx = (p.x - b.x) * 1.4;
      hy = p.y - b.y;
    }
    let goal: View = this.view;
    let goalFace = this.face;
    const vert = this.view !== 'side';
    if (Math.abs(hy) > Math.abs(hx) * (vert ? 0.8 : 1.3) && Math.abs(hy) > 1e-3) goal = hy > 0 ? 'front' : 'back';
    else if (Math.abs(hx) > 1e-3) {
      goal = 'side';
      goalFace = hx > 0 ? 1 : -1;
    }
    if (b.dead) goal = this.view;
    this.viewLock = Math.max(0, this.viewLock - dt);
    if (this.viewLock > 0 && !aiming && !dashing) {
      goal = this.view;
      goalFace = this.face;
    }
    const rate = aiming || dashing ? 12 : 7;
    if (goal !== this.view || (goal === 'side' && goalFace !== this.face)) {
      this.squash -= dt * rate;
      if (this.squash <= 0) {
        this.squash = 0;
        this.view = goal;
        this.face = goalFace;
        this.viewLock = 0.5;
        for (const v of ['side', 'front', 'back'] as const) this.views[v].setVisible(v === goal);
      }
    } else this.squash = Math.min(1, this.squash + dt * rate);
    const sq = lerp(0.06, 1, smooth(this.squash));
    this.turner.setScale((this.view === 'side' ? this.face : 1) * sq, 1 + (1 - sq) * 0.04);

    // --- The wheels: rolling with its speed, spinning in place as it aims, locked and sliding as it brakes.
    const along = this.view === 'side' ? this.vx * this.face : this.view === 'front' ? this.vy : -this.vy;
    const spinGoal = b.dead ? 0 : aiming ? 600 + aimK * 1600 : 0;
    this.spin = lerp(this.spin, spinGoal, Math.min(1, dt * 4));
    const roll = braking && inA < 0.35 ? along * 0.1 : along + this.spin;
    this.theta += (roll / LO.wheelR) * dt;
    const th = this.theta;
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

    // --- The body: a rumble, a squat as it strains, a lurch forward as it brakes.
    const rumble = b.dead ? 0 : aiming ? 1 + aimK * 3 : dashing ? 2.2 : 0.5;
    let pitch = Math.sin(th * 2) * 0.004 * Math.min(1, Math.abs(roll) / 100);
    let bx = (Math.random() - 0.5) * rumble;
    let by = (Math.random() - 0.5) * rumble + Math.abs(Math.sin(th * 2)) * Math.min(2, Math.abs(roll) * 0.01);
    if (aiming) {
      pitch = -0.035 * smooth(aimK * 1.4);
      bx -= 8 * smooth(aimK);
    }
    if (dashing) pitch = 0.025;
    if (braking) {
      pitch = 0.07 * Math.exp(-5 * inA) * Math.cos(inA * 14);
      bx += 10 * Math.exp(-6 * inA);
    }
    if (b.dead) {
      const k = clamp01(b.timer / 1.1);
      pitch = smooth(k) * 0.07;
      by += smooth(k) * 14;
    }
    const body = this.bodies[this.view];
    body.setPosition(bx, by).setRotation(this.view === 'side' ? pitch : 0);
    if (this.view !== 'side') {
      body.y += pitch * (this.view === 'front' ? 200 : -200);
      const swell = 1 + (this.view === 'front' ? pitch : -pitch) * 0.8;
      body.setScale(swell, swell);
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
      const at = this.view === 'side' ? this.toRoot(LO.furnace.x + (Math.random() - 0.5) * 50, LO.furnace.y) : this.view === 'front' ? this.toRoot((Math.random() - 0.5) * 80, LO.mouthF.y) : this.toRoot((Math.random() - 0.5) * 160, LO.coalB.y);
      this.puff('spark', at.x, at.y, { vx: (Math.random() - 0.5) * 160, vy: -120 - Math.random() * 160, g: 400, life: 0.6, s0: 0.45, s1: 0.1, alpha: 1, add: true, tint: b.enraged ? 0xfff0c0 : 0xff9a40 });
    }

    // --- Lamps: the headlight dim at rest, strobing as it aims, blazing as it charges; the eyes and tail lamps.
    const strobe = aiming ? (Math.floor(time * 14) % 2 ? 1 : 0.25) : 1;
    const lightGoal = b.dead ? 0 : aiming ? (0.4 + aimK * 0.6) * strobe : dashing ? 1 : braking ? 0.8 : b.enraged ? 0.55 : 0.35;
    this.light = lerp(this.light, lightGoal, Math.min(1, dt * (aiming ? 25 : 6)));
    const deadFlick = b.dead && Math.random() < 0.3 ? 0.6 * (1 - clamp01(b.timer)) : 0;
    const L = Math.max(this.light, deadFlick);
    this.beam.setAlpha(L * 0.6).setScale(0.6 + L * 0.6, 0.6 + L * 0.4);
    this.lampFlare.setAlpha(0.3 + L * 0.7).setScale(0.25 + L * 0.45);
    this.flareF.setAlpha(0.35 + L * 0.65).setScale(0.35 + L * 0.65 + Math.sin(time * 11) * 0.03);
    this.beamF.setAlpha(L * 0.35).setScale(0.45 + L * 0.3, 0.7 + L * 0.3);
    const eye = b.dead ? 0.1 : b.enraged ? 0.75 + 0.25 * Math.sin(time * 10) : 0.5 + aimK * 0.5;
    this.eyesF.forEach((e) => e.setAlpha(eye).setScale(0.4 + eye * 0.3));
    this.eyeS.setAlpha(eye).setScale(0.3 + eye * 0.25);
    const tail = b.dead ? 0 : aiming ? 1 : 0.5;
    this.tails.forEach((t) => t.setAlpha(tail).setScale(0.35 + tail * 0.25));

    // --- Smoke from the stack: a chuff on every quarter turn of the wheels, a stream in the charge.
    const stackTop = this.view === 'side' ? this.toRoot(LO.stack.x, LO.stackTop + 6) : this.view === 'front' ? this.toRoot(0, LO.stackF.y + 22 - 126 * 0.86 + 6) : this.toRoot(0, -250 - 126 * 0.86 + 6);
    const black = b.enraged || b.dead;
    const quarter = Math.floor(th / (Math.PI / 2));
    if (quarter !== this.chuff && !dashing && !b.dead) {
      this.chuff = quarter;
      this.puff(black ? 'smoke' : 'puff', stackTop.x, stackTop.y, {
        vx: (Math.random() - 0.5) * 40 - (this.view === 'side' ? this.face * along * 0.3 : 0), vy: -170 - Math.random() * 60, drag: 1.8,
        life: 1.1, s0: 0.4, s1: 1.4, alpha: black ? 0.75 : 0.55, tint: black ? 0x2a2428 : 0xd0d4e0, world: true,
      });
      this.stack.setScale(1.04, 0.97);
    }
    this.stack.scaleX = lerp(this.stack.scaleX, 1, Math.min(1, dt * 10));
    this.stack.scaleY = lerp(this.stack.scaleY, 1, Math.min(1, dt * 10));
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
        this.puff('puff', stackTop.x + (Math.random() - 0.5) * 30, stackTop.y, {
          vx: (Math.random() - 0.5) * 60, vy: -260 - Math.random() * 120, drag: 2, life: 0.32, s0: 0.55, s1: 0.15, alpha: 0.9,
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
    this.whistle.setScale(shriek ? 1 + Math.sin(time * 80) * 0.06 : 1, shriek ? 1 - Math.sin(time * 80) * 0.04 : 1);
    if (shriek) {
      const wt = this.view === 'side' ? this.toRoot(LO.whistle.x, LO.whistle.y - 32) : this.view === 'front' ? this.toRoot(46, -300) : this.toRoot(-46, -300);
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
    const fwd = this.view === 'side' ? { x: this.face, y: 0 } : this.view === 'front' ? { x: 0, y: 1 } : { x: 0, y: -1 };
    const rails = this.view === 'side' ? LO.wheels.map((x) => this.toRoot(x, -2)) : [this.toRoot(-LO.wheelFX, -2), this.toRoot(LO.wheelFX, -2)];
    const sparks = (n: number, v: number, tint: number) => {
      for (let k = 0; k < n; k++) {
        const r = rails[Math.floor(Math.random() * rails.length)]!;
        this.puff('spark', r.x, r.y, {
          vx: -fwd.x * (v + Math.random() * v) + (Math.random() - 0.5) * 140, vy: -100 - Math.random() * 220 - fwd.y * v * 0.6,
          g: 900, life: 0.45, s0: 0.5, s1: 0.1, alpha: 1, add: true, tint,
        });
      }
    };
    if (aiming && !b.dead) {
      sparks(Math.random() < aimK ? 3 : 1, 260, aimK > 0.6 ? 0xfff2a0 : 0xffb050);
      this.steamT -= dt;
      if (this.steamT <= 0) {
        this.steamT = 0.04;
        const cocks = this.view === 'side' ? [this.toRoot(LO.cyl.x + 52, -58)] : [this.toRoot(-118, -50), this.toRoot(118, -50)];
        for (const c of cocks) {
          const side = this.view === 'side' ? { x: fwd.x * 260, y: 40 } : { x: Math.sign(c.x) * 300, y: this.view === 'front' ? 60 : -20 };
          this.puff('puff', c.x, c.y, { vx: side.x + (Math.random() - 0.5) * 60, vy: side.y - Math.random() * 80, drag: 3, life: 0.7, s0: 0.35, s1: 1.3, alpha: 0.75, tint: 0xf4f8ff, world: true });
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
      const c = this.view === 'side' ? this.toRoot(LO.cyl.x + 30, -70) : this.toRoot(0, -60);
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
    this.shadow.setPosition(0, 0).setScale(this.view === 'side' ? 3.9 : 3.5, 1.5).setAlpha(0.6);
  }
}
