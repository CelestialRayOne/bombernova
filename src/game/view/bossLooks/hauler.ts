// Hauler's rig: a tracked cargo hauler seen from the side, the front or the back as it drives (turning through a
// squash), treads scrolling and road wheels turning with its speed, the body riding its suspension. Its crane lifts a
// crate out of the cargo bin, winds up and flings it as each volley of walls goes (mem.walls jumps). Its charge:
// revving in place (treads spinning, sparks, exhaust fire, the blade dropping, headlights flaring), then raw speed
// with sparks off the blade, dust and streaks; after it, steam and a lurching stop.
import Phaser from 'phaser';
import { DX, DY } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { HA } from '../../art/bossArt/hauler';
import { BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth, T } from './look';

type View = 'side' | 'front' | 'back';
const PIV = { x: HA.crane.x, y: HA.crane.y };
const BOOM = HA.crane.boom;
const MAST = 104;
const PERIOD = 3;
/** The whole rig's scale (the parts are painted a little smaller than it shows). */
const SIZE = 1.1;

/** One view's crane: the magnet on its cable and the crate it holds. */
interface Crane {
  magnet: Img;
  charge: Img;
  cargo: Img;
}

/** A view: its body (riding the suspension) and what moves in it. */
interface Rig {
  box: Box;
  body: Box;
  stacks: Img[];
  flames: Img[];
  crane: Crane;
}

const ease = (a: number, b: number, k: number): number => lerp(a, b, smooth(k));

export class HaulerLook extends BossLook {
  private turner!: Box;
  private side!: Rig;
  private front!: Rig;
  private back!: Rig;
  private sideFront!: Box;
  private treads!: Box;
  private track!: Img;
  private sprocket!: Img;
  private idler!: Img;
  private wheels: Img[] = [];
  private blade!: Box;
  private boom!: Img;
  private vents: Img[] = [];
  private beams: Img[] = [];
  private treadsF: Img[] = [];
  private treadsB: Img[] = [];
  private bladeF!: Img;
  private flares: Img[] = [];
  private beamsF: Img[] = [];
  private tails: Img[] = [];
  private mastF!: Img;
  private mastB!: Img;
  private visors: Img[] = [];
  private printD = 0;

  private view: View = 'side';
  private face = 1;
  private squash = 1;
  /** Seconds before it may turn again (no flickering between views). */
  private viewLock = 0;
  private lastX = 0;
  private lastY = 0;
  private vx = 0;
  private vy = 0;
  private along = 0;
  private alongPrev = 0;
  private accel = 0;
  private trackS = 0;
  private spin = 0;
  private wheelA = 0;
  private lights = 0.2;
  private smokeT = 0;
  private dustT = 0;
  private afterDash = false;
  private prevWalls = -1;
  /** The crate: on the magnet, flung, or rising out of the bin; a volley seen but not let go of yet. */
  private cargo: 'held' | 'gone' | 'bin' = 'held';
  private pending = false;
  private clampT = 1;
  /** The magnet's swing (rad from hanging straight down) and its speed. */
  private swing = 0;
  private swingV = 0;
  private tipPrev = { x: 0, y: 0 };
  private tipV = { x: 0, y: 0 };
  private crackle = 0;

  protected build(): void {
    this.turner = this.box();
    this.side = this.buildSide();
    this.front = this.buildFront();
    this.back = this.buildBack();
    this.front.box.setVisible(false);
    this.back.box.setVisible(false);
  }

  private stackPair(parent: Box, at: readonly { x: number; y: number }[]): { stacks: Img[]; flames: Img[] } {
    const stacks: Img[] = [];
    const flames: Img[] = [];
    for (const s of at) {
      flames.push(this.lit(parent, 'bha_flame', 0xffa040).setPosition(s.x, s.y - 92).setVisible(false));
      stacks.push(this.part('bha_stack', parent).setPosition(s.x, s.y));
    }
    return { stacks, flames };
  }

  private buildSide(): Rig {
    const box = this.box(this.turner);
    const body = this.box(box);
    const { stacks, flames } = this.stackPair(body, HA.stacks);
    const cargo = this.part('bha_cargo', body);
    this.part('bha_bin', body);
    this.part('bha_turret', body);
    this.boom = this.part('bha_boom', body).setPosition(PIV.x, PIV.y);
    this.part('bha_hull', body);
    for (let i = 0; i < HA.vents.length; i++) this.vents.push(this.lit(body, `bha_vent${i}`, 0xff6a20).setAlpha(0));
    this.part('bha_cab', body);
    this.visors.push(this.lit(body, 'bha_visor', 0x7ff6ff));
    this.part('bha_lamps', body);
    const charge = this.glow(body, 0x7ff6ff, 0.5, 'bha_glow').setAlpha(0);
    const magnet = this.part('bha_magnet', body);
    // The treads stay on the ground while the body rides its suspension.
    this.treads = this.box(box);
    this.track = this.part('bha_track0', this.treads);
    this.sprocket = this.part('bha_sprocket', this.treads).setPosition(HA.sprocket.x, HA.sprocket.y);
    this.idler = this.part('bha_idler', this.treads).setPosition(HA.idler.x, HA.idler.y);
    for (const x of HA.wheels) this.wheels.push(this.part('bha_wheel', this.treads).setPosition(x, HA.wheelY));
    this.sideFront = this.box(box);
    this.part('bha_fender', this.sideFront);
    this.blade = this.box(this.sideFront, HA.blade.x, HA.blade.y);
    this.part('bha_blade', this.blade).setPosition(0, 0);
    for (const l of HA.lamps) this.beams.push(this.lit(this.sideFront, 'bha_beam', 0xfff4c0).setPosition(l.x + 6, l.y).setAlpha(0));
    return { box, body, stacks, flames, crane: { magnet, charge, cargo } };
  }

  private buildFront(): Rig {
    const box = this.box(this.turner);
    const body = this.box(box);
    const { stacks, flames } = this.stackPair(body, [{ x: -92, y: -196 }, { x: 92, y: -196 }]);
    this.mastF = this.part('bha_mastF', body).setPosition(HA.mastF.x, HA.mastF.y);
    const charge = this.glow(body, 0x7ff6ff, 0.5, 'bha_glow').setAlpha(0);
    const magnet = this.part('bha_magnet', body);
    const cargo = this.part('bha_cargo', body);
    for (const s of [-1, 1]) this.treadsF.push(this.part('bha_treadF0', box).setPosition(s * HA.treadFX, 0));
    this.part('bha_hullF', body);
    this.visors.push(this.lit(body, 'bha_visorF', 0x7ff6ff));
    for (const l of HA.lampsF) {
      this.beamsF.push(this.lit(body, 'bha_beam', 0xfff4c0).setPosition(l.x, l.y).setRotation(Math.PI / 2).setAlpha(0));
    }
    this.bladeF = this.part('bha_bladeF', body);
    for (const l of HA.lampsF) this.flares.push(this.glow(body, 0xfff4c0, 0.6, 'bha_flare').setPosition(l.x, l.y));
    return { box, body, stacks, flames, crane: { magnet, charge, cargo } };
  }

  private buildBack(): Rig {
    const box = this.box(this.turner);
    const body = this.box(box);
    this.mastB = this.part('bha_mastF', body).setPosition(HA.mastF.x, HA.mastF.y - 6);
    const charge = this.glow(body, 0x7ff6ff, 0.5, 'bha_glow').setAlpha(0);
    const magnet = this.part('bha_magnet', body);
    const cargo = this.part('bha_cargo', body);
    for (const s of [-1, 1]) this.treadsB.push(this.part('bha_treadF0', box).setPosition(s * HA.treadFX, 0));
    this.part('bha_hullB', body);
    const { stacks, flames } = this.stackPair(body, [{ x: -102, y: -190 }, { x: 102, y: -190 }]);
    for (const t of HA.tailB) this.tails.push(this.glow(body, 0xff3020, 0.5, 'bha_glow').setPosition(t.x, t.y));
    return { box, body, stacks, flames, crane: { magnet, charge, cargo } };
  }

  /** An additive glow from a painted part (keeping its pivot), coloured by the rig. */
  private lit(parent: Box, key: string, tint: number): Img {
    return this.part(key, parent, false).setBlendMode(Phaser.BlendModes.ADD).setTint(tint);
  }

  private rig(): Rig {
    return this.view === 'side' ? this.side : this.view === 'front' ? this.front : this.back;
  }

  /** A point in the current view's body, in the root's space (for particles and lines). */
  private toRoot(x: number, y: number): { x: number; y: number } {
    const body = this.rig().body;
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
    const settling = b.action === 'cast' && this.afterDash;
    const dir = b.dashDir ?? 1;
    const aimK = aiming ? clamp01(1 - b.timer / 0.8) : dashing ? 1 : 0;

    // --- Which way it shows: its charge's way, else where it drives, else towards the cadet.
    let hx: number;
    let hy: number;
    const speed = Math.hypot(this.vx, this.vy);
    if (aiming || dashing || settling) {
      hx = DX[dir]!;
      hy = DY[dir]!;
    } else if (speed > 40) {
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
        this.side.box.setVisible(goal === 'side');
        this.front.box.setVisible(goal === 'front');
        this.back.box.setVisible(goal === 'back');
      }
    } else this.squash = Math.min(1, this.squash + dt * rate);
    const sq = lerp(0.06, 1, smooth(this.squash));
    this.turner.setScale((this.view === 'side' ? this.face : 1) * sq * SIZE, (1 + (1 - sq) * 0.04) * SIZE);

    // --- Speed along its heading: the treads' scroll, its acceleration (the body pitches with it).
    const along = this.view === 'side' ? this.vx * this.face : this.view === 'front' ? this.vy : -this.vy;
    this.along = along;
    if (dt > 0) this.accel = lerp(this.accel, (along - this.alongPrev) / dt, Math.min(1, dt * 6));
    this.alongPrev = along;
    const spinGoal = b.dead ? 0 : aiming ? 900 + aimK * 1400 : 0;
    this.spin = lerp(this.spin, spinGoal, Math.min(1, dt * (aiming ? 5 : 3)));
    const trackV = b.dead ? along * 0.2 : along + this.spin;
    this.trackS += trackV * dt;
    this.wheelA += (trackV / HA.wheelR) * dt;
    const frame = Math.floor((((this.trackS % HA.pitch) + HA.pitch) % HA.pitch) / HA.pitch * HA.frames) % HA.frames;
    const frameF = Math.floor((((this.trackS / 1.6) % HA.pitch + HA.pitch) % HA.pitch) / HA.pitch * HA.frames) % HA.frames;

    // --- The body on its suspension: idle rumble, pitch with acceleration, the charge's squat and dive, the stop.
    const inA = this.inAction(time);
    const rumble = b.dead ? 0 : (aiming ? 1.5 + aimK * 3.5 : dashing ? 2 : 0.6);
    const shakeX = (Math.random() - 0.5) * rumble;
    const shakeY = (Math.random() - 0.5) * rumble + Math.sin(time * 31) * 0.5;
    let pitch = Math.max(-0.06, Math.min(0.06, -this.accel * 0.00003));
    let lift = Math.sin(this.trackS * 0.09) * Math.min(1.5, Math.abs(trackV) * 0.01);
    if (aiming) pitch = -0.055 * smooth(aimK * 1.5) + Math.sin(time * 40) * 0.006 * aimK;
    if (dashing) pitch = 0.04 + Math.sin(time * 33) * 0.008;
    if (settling) {
      const t = inA;
      pitch = 0.09 * Math.exp(-5 * t) * Math.cos(t * 15);
      lift += 4 * Math.exp(-6 * t) * Math.abs(Math.sin(t * 15));
    }
    if (b.action === 'cast' && !this.afterDash) pitch = -0.035 * Math.exp(-5 * inA) * Math.sin(inA * 16 + 0.6);
    let sag = 0;
    if (b.dead) {
      const k = clamp01(b.timer / 1.1);
      pitch = smooth(k) * 0.08;
      sag = smooth(k) * 14;
    }
    const r = this.rig();
    r.body.setPosition(shakeX, shakeY + lift + sag + (aiming ? smooth(aimK) * 4 : 0)).setRotation(this.view === 'side' ? pitch : 0);
    if (this.view !== 'side') {
      // Seen head-on the pitch shows as the body rising or sinking, and a lean when it turns.
      r.body.y += pitch * (this.view === 'front' ? 160 : -160);
      r.body.setScale(1 + (this.view === 'front' ? pitch : -pitch) * 0.6, 1);
    }
    if (this.view === 'side') {
      this.sideFront.setPosition(r.body.x, r.body.y).setRotation(r.body.rotation);
      this.treads.setPosition(shakeX * 0.3, 0);
      this.track.setTexture(`bha_track${frame}`);
      this.sprocket.setRotation(this.wheelA * (HA.wheelR / HA.sprocket.r));
      this.idler.setRotation(this.wheelA * (HA.wheelR / HA.idler.r));
      this.wheels.forEach((wh, i) => wh.setRotation(this.wheelA + i * 1.3).setY(HA.wheelY + Math.sin(this.trackS * 0.05 + i * 2) * 0.8));
    } else {
      for (const t of [...this.treadsF, ...this.treadsB]) t.setTexture(`bha_treadF${this.view === 'front' ? frameF : (HA.frames - frameF) % HA.frames}`);
    }

    // --- The blade: carried high, dropped to the floor for the charge, raised again as it settles.
    const bladeDown = aiming ? smooth(aimK * 1.4) : dashing ? 1 : settling ? 1 - smooth(inA / 0.6) : 0;
    this.blade.setRotation(lerp(-0.13, 0, bladeDown) + (b.dead ? 0.1 : 0));
    if (this.view === 'side') {
      // The blade's lift ram, from the hull's nose to the lug on the blade.
      const c = Math.cos(this.blade.rotation);
      const sn = Math.sin(this.blade.rotation);
      const lug = { x: HA.blade.x + 60 * c + 22 * sn, y: HA.blade.y + 60 * sn - 22 * c };
      const r0 = this.toRoot(96, -156);
      const r1 = this.toRoot(lug.x, lug.y);
      const mid = { x: lerp(r0.x, r1.x, 0.5), y: lerp(r0.y, r1.y, 0.5) };
      this.gfx.lineStyle(15, 0x06060f, 0.95).lineBetween(r0.x, r0.y, mid.x, mid.y);
      this.gfx.lineStyle(9, 0x3a4258, 1).lineBetween(r0.x, r0.y, mid.x, mid.y);
      this.gfx.lineStyle(9, 0x06060f, 0.95).lineBetween(mid.x, mid.y, r1.x, r1.y);
      this.gfx.lineStyle(4, 0xe8eef8, 1).lineBetween(mid.x, mid.y, r1.x, r1.y);
    }
    this.bladeF.setPosition(0, lerp(-12, 2, bladeDown)).setScale(1 + bladeDown * 0.04, 1);

    // --- Headlights: dim at rest, flaring and strobing as it aims, full on through the charge.
    const strobe = aiming && aimK > 0.55 ? (Math.floor(time * 16) % 2 ? 1 : 0.55) : 1;
    const lightGoal = b.dead ? 0 : aiming ? (0.3 + aimK * 0.7) * strobe : dashing ? 1 : settling ? 0.7 : b.enraged ? 0.45 : 0.25;
    this.lights = lerp(this.lights, lightGoal, Math.min(1, dt * (aiming ? 20 : 6)));
    const deadFlick = b.dead ? (Math.random() < 0.3 ? 0.6 : 0) * (1 - clamp01(b.timer)) : 0;
    const L = Math.max(this.lights, deadFlick);
    const beamCol = b.enraged ? 0xffd0a0 : 0xfff4c0;
    this.beams.forEach((bm, i) => bm.setAlpha(L * (i ? 0.45 : 0.6)).setScale(0.7 + L * 0.5, (i ? 0.5 : 0.7) + L * 0.3).setTint(beamCol).setRotation(i ? 0.05 : 0.02));
    this.flares.forEach((f, i) => f.setAlpha(0.35 + L * 0.65).setScale(0.35 + L * 0.55 + Math.sin(time * 9 + i) * 0.03).setTint(beamCol));
    this.beamsF.forEach((bm) => bm.setAlpha(L * 0.4).setScale(0.5 + L * 0.3, 0.6 + L * 0.3).setTint(beamCol));
    // The cab's windows: cyan, red and pulsing enraged, white-hot as it charges, flickering out as it dies.
    const vis = b.dead ? (Math.random() < 0.4 ? 0.5 : 0.1) * (1 - clamp01(b.timer)) : b.enraged ? 0.75 + 0.25 * Math.sin(time * 9) : 0.55 + aimK * 0.45;
    this.visors.forEach((v) => v.setAlpha(vis).setTint(b.enraged ? 0xff4030 : aimK > 0.5 ? 0xd8ffff : 0x7ff6ff));
    // Brake lights blaze while it revs against them.
    const brake = aiming ? 1 : settling ? 1 - smooth(inA / 0.6) : 0.3;
    this.tails.forEach((t) => t.setAlpha(b.dead ? 0 : 0.35 + brake * 0.65).setScale(0.35 + brake * 0.35));

    // --- Exhaust: idle puffs, fire as it revs and runs, black smoke and embers enraged.
    const fire = b.dead ? 0 : aiming ? 0.5 + aimK * 0.6 : dashing ? 0.75 : b.enraged ? 0.35 : 0;
    r.flames.forEach((f, i) => {
      const flick = 0.75 + Math.random() * 0.4;
      f.setVisible(fire > 0.02).setAlpha(Math.min(1, fire * 1.2)).setScale(0.6 + fire * 0.4, (0.4 + fire * 0.9) * flick)
        .setTint(b.enraged ? 0xff5a20 : aimK > 0.7 ? 0xffe070 : 0xffa040)
        .setPosition(r.stacks[i]!.x, r.stacks[i]!.y - 92);
      if (this.view === 'side') f.setRotation(dashing ? -0.5 : aiming ? -0.15 : 0);
    });
    this.smokeT -= dt;
    if (this.smokeT <= 0 && !(b.dead && b.timer > 0.9)) {
      const busy = aiming || dashing || settling;
      this.smokeT = b.dead ? 0.06 : busy ? 0.045 : b.enraged ? 0.07 : Math.abs(along) > 40 ? 0.16 : 0.3;
      const st = r.stacks[Math.random() < 0.5 ? 0 : 1]!;
      const top = this.toRoot(st.x, st.y - 96);
      const back = this.view === 'side' ? -this.face : 0;
      const black = b.enraged || b.dead;
      this.puff(black ? 'smoke' : 'puff', top.x, top.y, {
        vx: back * (dashing ? 260 : 60) + (Math.random() - 0.5) * 40, vy: -110 - Math.random() * 60 - aimK * 60, drag: 1.4,
        life: black ? 1.4 : 0.9, s0: 0.3, s1: black ? 1.6 : 1.1, alpha: black ? 0.75 : 0.4, tint: black ? 0x2a2026 : 0xd8dce8, world: true,
      });
      if ((b.enraged || aimK > 0.6) && Math.random() < 0.6) {
        this.puff('spark', top.x, top.y, { vx: (Math.random() - 0.5) * 120, vy: -220 - Math.random() * 100, g: 260, life: 0.7, s0: 0.4, s1: 0.1, alpha: 1, tint: 0xff9a3a, add: true, world: true });
      }
    }

    // --- Overheating: the vents glow, heat shimmer of sparks enraged; steam after a charge.
    const heat = b.dead ? 0.6 * (1 - clamp01(b.timer)) : b.enraged ? 0.55 + 0.45 * Math.sin(time * 8) : aiming ? aimK * 0.5 : settling ? 0.6 * (1 - inA / 0.6) : 0;
    this.vents.forEach((v, i) => v.setAlpha(heat * (0.8 + 0.2 * Math.sin(time * 13 + i))).setTint(b.enraged ? 0xff4a18 : 0xff8a30));
    if (settling || (b.enraged && Math.random() < 0.1)) {
      if (Math.random() < (settling ? 0.7 : 1)) {
        const v = this.view === 'side' ? HA.vents[Math.random() < 0.5 ? 0 : 1]! : { x: (Math.random() - 0.5) * 160, y: -200 };
        const at = this.toRoot(v.x, v.y - 20);
        this.puff('puff', at.x, at.y, { vx: (Math.random() - 0.5) * 80, vy: -150 - Math.random() * 80, drag: 2, life: 0.8, s0: 0.3, s1: 1.2, alpha: 0.6, tint: 0xf0f8ff, world: true });
      }
    }

    // --- Spinning in place: sparks and grit thrown back off the treads.
    const fwd = this.view === 'side' ? { x: this.face, y: 0 } : this.view === 'front' ? { x: 0, y: 1 } : { x: 0, y: -1 };
    if (aiming && !b.dead) {
      const n = Math.random() < aimK ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const base = this.view === 'side' ? { x: -112 * this.face, y: -4 } : { x: (Math.random() < 0.5 ? -1 : 1) * HA.treadFX, y: this.view === 'front' ? -4 : -10 };
        this.puff('spark', base.x, base.y, {
          vx: -fwd.x * (300 + Math.random() * 300) + (Math.random() - 0.5) * 120, vy: -120 - Math.random() * 240 - fwd.y * 200,
          g: 900, life: 0.45, s0: 0.45, s1: 0.1, alpha: 1, tint: aimK > 0.6 ? 0xfff0a0 : 0xffb050, add: true,
        });
      }
      this.dustT -= dt;
      if (this.dustT <= 0) {
        this.dustT = 0.05;
        const base = this.view === 'side' ? { x: -100 * this.face, y: -6 } : { x: (Math.random() < 0.5 ? -1 : 1) * HA.treadFX, y: 0 };
        this.puff('puff', base.x, base.y, { vx: -fwd.x * 200 + (Math.random() - 0.5) * 60, vy: -30 - fwd.y * 140, drag: 2.5, life: 0.7, s0: 0.4, s1: 1.1, alpha: 0.45, tint: 0xb8b0a0, world: true });
      }
    }

    // --- The charge: sparks off the blade, dust behind the treads, speed streaks.
    if (dashing) {
      const edge = this.view === 'side' ? this.toRoot(HA.blade.x + 100, -2) : this.view === 'front' ? { x: (Math.random() - 0.5) * 280, y: 6 } : { x: (Math.random() - 0.5) * 200, y: -10 };
      for (let k = 0; k < 2; k++) {
        this.puff('spark', edge.x, edge.y, {
          vx: -fwd.x * (200 + Math.random() * 300) + (Math.random() - 0.5) * 260, vy: -160 - Math.random() * 260 - fwd.y * 100,
          g: 1000, life: 0.4, s0: 0.5, s1: 0.1, alpha: 1, tint: 0xffe080, add: true,
        });
      }
      this.dustT -= dt;
      if (this.dustT <= 0) {
        this.dustT = 0.03;
        const tail = this.view === 'side' ? [{ x: -130 * this.face, y: -4 }] : [{ x: -HA.treadFX, y: this.view === 'front' ? -100 : 0 }, { x: HA.treadFX, y: this.view === 'front' ? -100 : 0 }];
        for (const t of tail) {
          this.puff('puff', t.x, t.y, { vx: (Math.random() - 0.5) * 50, vy: -20 - Math.random() * 30, drag: 2, life: 1.0, s0: 0.5, s1: 1.5, alpha: 0.5, tint: 0xc0b8a8, world: true });
        }
      }
      // Streaks behind it, along the lane.
      const d = DX[dir]!;
      const e = DY[dir]!;
      for (let k = 0; k < 7; k++) {
        const ph = (time * 5 + k * 0.37) % 1;
        const off = ((k * 53) % 7 - 3) * 34;
        const len = 120 + ((k * 31) % 5) * 30;
        const x0 = d ? -d * (100 + ph * 200) : off;
        const y0 = e ? FOOT_Y - e * (100 + ph * 200) : FOOT_Y - 110 + off * 0.8;
        const a = 0.5 * (1 - ph);
        this.gfx.lineStyle(5, 0xffffff, a).lineBetween(x0, y0, x0 - d * len, y0 - e * len);
        this.gfx.lineStyle(2, 0x7ff6ff, a).lineBetween(x0, y0, x0 - d * len, y0 - e * len);
      }
    }

    // --- Tread prints on the floor behind it.
    this.printD += Math.abs(along) * dt;
    if (this.printD > 26 && !b.dead) {
      this.printD = 0;
      const rot = this.view === 'side' ? 0 : Math.PI / 2;
      const at = this.view === 'side' ? [{ x: -60 * this.face * SIZE, y: -2 }, { x: 40 * this.face * SIZE, y: -2 }] : [{ x: -HA.treadFX * SIZE, y: -4 }, { x: HA.treadFX * SIZE, y: -4 }];
      for (const q of at) this.puff('bha_print', q.x, q.y, { life: dashing ? 1.2 : 2, s0: SIZE, s1: SIZE, alpha: dashing ? 0.45 : 0.3, rot, world: true, back: true });
    }

    // --- The crane: a crate up from the bin, onto the magnet, wound up and flung as each volley goes.
    this.poseCrane(b, w, p, time);

    // --- Death: sparks, smoke, the lights going out.
    if (b.dead) {
      if (Math.random() < 0.5) this.burst((Math.random() - 0.5) * 220, -60 - Math.random() * 180, 3, 260, 0x7ff6ff);
      if (Math.random() < 0.3) this.puff('smoke', (Math.random() - 0.5) * 180, -200, { vy: -70, life: 1.2, s0: 0.6, s1: 1.8, alpha: 0.6, tint: 0x302830, world: true });
    }
    this.shadow.setPosition(0, 0).setScale(this.view === 'side' ? 3.6 : 3.4, 1.5).setAlpha(0.6);
    // Its dust ring where the blade meets the floor as the charge ends.
    if (this.began(b, 'cast') && this.afterDash) {
      const front = this.view === 'side' ? { x: 150 * this.face, y: -6 } : this.view === 'front' ? { x: 0, y: 4 } : { x: 0, y: -40 };
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        this.puff('puff', front.x + Math.cos(a) * 30, front.y + Math.sin(a) * 16, { vx: Math.cos(a) * 260, vy: Math.sin(a) * 120 - 40, drag: 3, life: 0.8, s0: 0.5, s1: 1.3, alpha: 0.55, tint: 0xd0c8b8, world: true });
      }
      this.burst(front.x, front.y - 20, 10, 360, 0xffe080);
    }
    void hump;
  }

  /** The crane's cycle, read from when the next volley is due. */
  private poseCrane(b: BossState, w: World, p: { x: number; y: number }, time: number): void {
    const dt = this.dt;
    const m = b.mem ?? {};
    const due = m.walls;
    // Seconds since the last volley as a 0..1 phase (held wound up while it is overdue).
    const k = due === undefined ? 1 : clamp01(1 - (due - w.time) / PERIOD);
    const fling = due !== undefined && this.prevWalls >= 0 && due > this.prevWalls + 1;
    this.prevWalls = due ?? -1;
    if (fling) this.pending = true;
    // The crate: on the magnet, gone (flung), or rising out of the bin to be picked up.
    if (this.cargo === 'gone' && k >= 0.28 && k < 0.6) this.cargo = 'bin';
    if (this.cargo !== 'held' && k >= 0.6 && !this.pending) {
      this.cargo = 'held';
      this.clampT = 0;
    }
    this.clampT += this.dt;
    const holding = this.cargo === 'held';
    const throwSide = Math.sign(p.x - b.x) || 1;
    const crane = this.rig().crane;
    const dead = b.dead ? smooth(clamp01(b.timer / 0.9)) : 0;

    if (this.view === 'side') {
      // Boom angle (0 along the front, -pi/2 straight up): over the bin, lifted, whipped forward, back.
      const BIN = -2.104;
      const HIGH = -1.8;
      const WHIP = -0.8;
      let beta: number;
      let cable: number;
      if (k < 0.1) {
        beta = lerp(HIGH, WHIP, 1 - (1 - k / 0.1) ** 3);
        cable = 6;
      } else if (k < 0.42) {
        beta = ease(WHIP, BIN, (k - 0.1) / 0.32);
        cable = 6;
      } else if (k < 0.6) {
        beta = BIN;
        cable = ease(6, 14, (k - 0.48) / 0.12);
      } else if (k < 0.8) {
        beta = ease(BIN, HIGH, (k - 0.6) / 0.2);
        cable = ease(14, 6, (k - 0.6) / 0.15);
      } else {
        beta = HIGH + Math.sin(time * 30) * 0.008 * (k - 0.8) * 5;
        cable = 6;
      }
      beta = lerp(beta, -0.35, dead);
      cable += dead * 40;
      this.boom.setRotation(beta);
      const tip = { x: PIV.x + Math.cos(beta) * BOOM, y: PIV.y + Math.sin(beta) * BOOM };
      // The magnet swings on its cable as the tip and the whole hauler move.
      if (dt > 0) {
        const vx = (tip.x - this.tipPrev.x) / dt + this.along;
        const vy = (tip.y - this.tipPrev.y) / dt;
        const ax = Math.max(-9000, Math.min(9000, (vx - this.tipV.x) / dt));
        const ay = Math.max(-9000, Math.min(9000, (vy - this.tipV.y) / dt));
        this.tipV = { x: vx, y: vy };
        const len = cable + 30;
        for (let s = 0; s < 2; s++) {
          const h = dt / 2;
          const acc = (-(1500 + ay) * Math.sin(this.swing) - ax * Math.cos(this.swing)) / len - this.swingV * 3.2;
          this.swingV += acc * h;
          this.swing += this.swingV * h;
        }
        this.swing = Math.max(-1.1, Math.min(1.1, this.swing));
      }
      this.tipPrev = tip;
      const sx = Math.sin(this.swing);
      const sy = Math.cos(this.swing);
      const mag = { x: tip.x + sx * cable, y: tip.y + sy * cable };
      crane.magnet.setPosition(mag.x, mag.y).setRotation(-this.swing);
      const face = { x: mag.x + sx * HA.magnetFace, y: mag.y + sy * HA.magnetFace };
      // The luffing ram and the cable.
      const ram0 = this.toRoot(PIV.x + 20, PIV.y + 14);
      const ram1 = this.toRoot(PIV.x + Math.cos(beta) * 58, PIV.y + Math.sin(beta) * 58);
      const mid = { x: lerp(ram0.x, ram1.x, 0.55), y: lerp(ram0.y, ram1.y, 0.55) };
      this.gfx.lineStyle(13, 0x06060f, 0.95).lineBetween(ram0.x, ram0.y, mid.x, mid.y);
      this.gfx.lineStyle(8, 0x3a4258, 1).lineBetween(ram0.x, ram0.y, mid.x, mid.y);
      this.gfx.lineStyle(8, 0x06060f, 0.95).lineBetween(mid.x, mid.y, ram1.x, ram1.y);
      this.gfx.lineStyle(4, 0xe8eef8, 1).lineBetween(mid.x, mid.y, ram1.x, ram1.y);
      const c0 = this.toRoot(tip.x, tip.y);
      const c1 = this.toRoot(mag.x, mag.y);
      this.gfx.lineStyle(5, 0x06060f, 0.95).lineBetween(c0.x, c0.y, c1.x, c1.y);
      this.gfx.lineStyle(2, 0xc9d2e6, 1).lineBetween(c0.x, c0.y, c1.x, c1.y);
      // The crate: rising out of the bin, then on the magnet.
      if (this.pending && k >= 0.04) this.fling(face, b, p);
      if (this.cargo === 'held') crane.cargo.setVisible(true).setPosition(face.x, face.y).setRotation(-this.swing);
      else {
        const rise = smooth((k - 0.28) / 0.22);
        crane.cargo.setVisible(this.cargo === 'bin').setPosition(HA.bin.x, lerp(HA.bin.y + 6, HA.bin.y - 36, rise)).setRotation(0);
      }
      if (this.clampT < 0.05 && holding) this.burst(this.toRoot(face.x, face.y).x, this.toRoot(face.x, face.y).y, 8, 220, 0x9ff8ff);
      if (dead && holding) crane.cargo.setRotation(-this.swing + dead * 0.5);
      // Wound up: the magnet crackles with its charge.
      this.crackle = k >= 0.6 && holding && !dead ? clamp01((k - 0.6) / 0.35) : 0;
      crane.charge.setPosition(face.x, face.y - 4).setAlpha(this.crackle * (0.5 + Math.random() * 0.3)).setScale(0.5 + this.crackle * 0.4);
      if (this.crackle > 0.3 && Math.random() < this.crackle * 0.5) this.arc(face, 30);
    } else {
      // Seen end-on: the mast leans to whichever side it throws to, the crate pops back onto the magnet with a spark.
      const mast = this.view === 'front' ? this.mastF : this.mastB;
      let lean = 0;
      if (k < 0.1) lean = throwSide * 0.5 * (1 - (1 - k / 0.1) ** 3);
      else if (k < 0.42) lean = throwSide * 0.5 * (1 - smooth((k - 0.1) / 0.32));
      else if (k > 0.8) lean = -throwSide * 0.12 * smooth((k - 0.8) / 0.2);
      lean = lerp(lean, 0.6, dead);
      if (this.view === 'back') lean = -lean;
      mast.setRotation(lean + Math.sin(time * 1.7) * 0.02);
      const foot = { x: mast.x, y: mast.y };
      const tip = { x: foot.x + Math.sin(lean) * MAST, y: foot.y - Math.cos(lean) * MAST };
      if (dt > 0) {
        const vx = (tip.x - this.tipPrev.x) / dt;
        const ax = Math.max(-9000, Math.min(9000, (vx - this.tipV.x) / dt));
        this.tipV = { x: vx, y: 0 };
        const acc = (-1500 * Math.sin(this.swing) - ax * Math.cos(this.swing)) / 40 - this.swingV * 3.2;
        this.swingV += acc * dt;
        this.swing = Math.max(-1, Math.min(1, this.swing + this.swingV * dt));
      }
      this.tipPrev = tip;
      const cable = 8 + dead * 30;
      const mag = { x: tip.x + Math.sin(this.swing) * cable, y: tip.y + Math.cos(this.swing) * cable };
      crane.magnet.setPosition(mag.x, mag.y).setRotation(-this.swing);
      const face = { x: mag.x + Math.sin(this.swing) * HA.magnetFace, y: mag.y + Math.cos(this.swing) * HA.magnetFace };
      const c0 = this.toRoot(tip.x, tip.y);
      const c1 = this.toRoot(mag.x, mag.y);
      this.gfx.lineStyle(5, 0x06060f, 0.95).lineBetween(c0.x, c0.y, c1.x, c1.y);
      this.gfx.lineStyle(2, 0xc9d2e6, 1).lineBetween(c0.x, c0.y, c1.x, c1.y);
      if (this.pending && k >= 0.04) this.fling(face, b, p);
      const pop = smooth(this.clampT / 0.12);
      crane.cargo.setVisible(holding).setPosition(face.x, face.y).setRotation(-this.swing).setScale(0.5 + pop * 0.5);
      if (this.clampT < 0.05 && holding) this.burst(this.toRoot(face.x, face.y).x, this.toRoot(face.x, face.y).y, 8, 220, 0x9ff8ff);
      this.crackle = k >= 0.6 && holding && !dead ? clamp01((k - 0.6) / 0.35) : 0;
      crane.charge.setPosition(face.x, face.y - 4).setAlpha(this.crackle * (0.5 + Math.random() * 0.3)).setScale(0.5 + this.crackle * 0.4);
      if (this.crackle > 0.3 && Math.random() < this.crackle * 0.5) this.arc(face, 30);
    }
  }

  /** Lets go of the crate: it flies off high towards the cadet, where the volley falls. */
  private fling(face: { x: number; y: number }, b: BossState, p: { x: number; y: number }): void {
    this.pending = false;
    this.cargo = 'gone';
    const at = this.toRoot(face.x, face.y + HA.crateH / 2);
    const dx = Math.max(-1, Math.min(1, (p.x - b.x) / 8));
    this.puff('bha_cargo', at.x, at.y - HA.crateH / 2, { vx: dx * 700, vy: -1250, life: 0.55, s0: 1, s1: 0.45, alpha: 1, spin: dx * 6 || 3, rot: 0, world: true });
    this.burst(at.x, at.y - HA.crateH, 10, 300, 0x9ff8ff);
    for (let k = 0; k < 3; k++) {
      this.puff('bha_chip', at.x, at.y, { vx: (Math.random() - 0.5) * 300, vy: -200 - Math.random() * 200, g: 900, life: 0.6, s0: 1, s1: 0.8, alpha: 1, spin: 10, world: true });
    }
  }

  /** A crackle of lightning round the magnet's face. */
  private arc(face: { x: number; y: number }, r: number): void {
    const a0 = Math.random() * Math.PI * 2;
    const p0 = this.toRoot(face.x + Math.cos(a0) * r, face.y + Math.sin(a0) * r * 0.6);
    const p1 = this.toRoot(face.x + Math.cos(a0 + 2) * r, face.y + Math.sin(a0 + 2) * r * 0.6);
    const mid = { x: (p0.x + p1.x) / 2 + (Math.random() - 0.5) * 24, y: (p0.y + p1.y) / 2 + (Math.random() - 0.5) * 24 };
    this.gfx.lineStyle(6, 0x1fd1c1, 0.5).beginPath().moveTo(p0.x, p0.y).lineTo(mid.x, mid.y).lineTo(p1.x, p1.y).strokePath();
    this.gfx.lineStyle(2, 0xe8ffff, 1).beginPath().moveTo(p0.x, p0.y).lineTo(mid.x, mid.y).lineTo(p1.x, p1.y).strokePath();
  }
}
