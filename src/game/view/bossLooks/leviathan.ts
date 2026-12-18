// Leviathan's rig: a colossal armoured sea-beast machine swimming in the flooded arena, seen from the side, the front
// or the back (turning through a squash). It sways, paddles and swishes its reared tail fluke; ripples spread round it.
// Its charge: rearing back with its jaw open, the horns charging up with light and arcs, water swirling round it;
// then a surge with a bow wave, spray, a wake, its stern thruster blazing, a cadet held on its horns (mem.carry).
// Into a wall it is stunned: slumped, dazed stars circling, its dome split open over a glowing core, cracks, steam.
import { DX, DY } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { LV } from '../../art/bossArt/leviathan';
import { BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth, T } from './look';
import Phaser from 'phaser';

type View = 'side' | 'front' | 'back';
const STARS = 4;
/** The whole rig's scale: it is colossal. */
const SIZE = 1.14;
/** The horns' set (rad): forward, the tips curling up; the far one a little higher. */
const HORN_SET = [0.3, 0.42] as const;

interface Dome {
  a: Img;
  b: Img;
}

export class LeviathanLook extends BossLook {
  private turner!: Box;
  private side!: Box;
  private front!: Box;
  private back!: Box;
  private views!: Record<View, Box>;
  // Side.
  private sBody!: Box;
  private tail1!: Img;
  private tail2!: Img;
  private fluke!: Img;
  private jetGlow!: Img;
  private core!: Img;
  private domeR!: Img;
  private domeFr!: Img;
  private cracks!: Img;
  private fin!: Img;
  private head!: Box;
  private jaw!: Img;
  private eye!: Img;
  private horns: Img[] = [];
  private hornGlows: Img[] = [];
  // Front.
  private fBody!: Box;
  private tailF!: Img;
  private domeF!: Dome;
  private coreF!: Img;
  private finsF: Img[] = [];
  private jawF!: Img;
  private eyesF: Img[] = [];
  private hornsF: Img[] = [];
  private hornGlowsF: Img[] = [];
  // Back.
  private bBody!: Box;
  private tailB!: Img;
  private domeB!: Dome;
  private coreB!: Img;
  private jetsB: Img[] = [];
  private stars: Img[] = [];
  private orbs: Img[] = [];

  private view: View = 'side';
  private face = 1;
  private squash = 1;
  /** Seconds before it may turn again (no flickering between views). */
  private viewLock = 0;
  private lastX = 0;
  private lastY = 0;
  private vx = 0;
  private vy = 0;
  private charge = 0;
  private open = 0;
  private blink = 0;
  private nextBlink = 2;
  private ripple = 0;
  private wakeT = 0;
  private bubbleT = 0;
  private afterDash = false;

  protected build(): void {
    this.turner = this.box();
    this.side = this.box(this.turner);
    this.front = this.box(this.turner);
    this.back = this.box(this.turner);
    this.views = { side: this.side, front: this.front, back: this.back };
    this.buildSide();
    this.buildFront();
    this.buildBack();
    for (let k = 0; k < STARS; k++) this.stars.push(this.part('blv_star', this.turner, false).setVisible(false));
    this.front.setVisible(false);
    this.back.setVisible(false);
  }

  /** An additive glow from a painted part (keeping its pivot), coloured by the rig. */
  private lit(parent: Box, key: string, tint: number): Img {
    return this.part(key, parent, false).setBlendMode(Phaser.BlendModes.ADD).setTint(tint);
  }

  private buildSide(): void {
    const body = (this.sBody = this.box(this.side));
    this.tail1 = this.part('blv_tail1', body).setPosition(LV.tail.x, LV.tail.y);
    this.tail2 = this.part('blv_tail2', body);
    this.fluke = this.part('blv_fluke', body);
    this.part('blv_jet', body);
    this.jetGlow = this.glow(body, 0x7fffe0, 0.5, 'blv_glow').setPosition(LV.jet.x - 14, LV.jet.y);
    this.part('blv_body', body);
    this.core = this.lit(body, 'blv_core', 0xffe27a).setPosition(LV.core.x, LV.core.y);
    this.orbs.push(this.part('blv_coreOrb', body, false).setPosition(LV.core.x, LV.core.y));
    this.part('blv_coreCase', body).setPosition(LV.core.x, LV.core.y + 6);
    this.domeR = this.part('blv_domeRear', body).setPosition(LV.domeRear.x, LV.domeRear.y);
    this.domeFr = this.part('blv_domeFront', body).setPosition(LV.domeFront.x, LV.domeFront.y);
    this.cracks = this.lit(body, 'blv_cracks', 0x7fffe0).setAlpha(0);
    this.fin = this.part('blv_fin', body).setPosition(LV.fin.x, LV.fin.y);
    const head = (this.head = this.box(body, LV.neck.x, LV.neck.y));
    this.horns.push(this.part('blv_hornFar', head).setPosition(LV.horn.x - 16, LV.horn.y - 4).setRotation(HORN_SET[0]));
    this.hornGlows.push(this.lit(head, 'blv_hornGlow', 0x7fffe0).setPosition(LV.horn.x - 16, LV.horn.y - 4).setRotation(HORN_SET[0]).setAlpha(0));
    this.jaw = this.part('blv_jaw', head).setPosition(LV.jaw.x, LV.jaw.y);
    this.part('blv_head', head);
    this.eye = this.lit(head, 'blv_eye', 0x7fffe0).setPosition(LV.eye.x, LV.eye.y);
    this.horns.push(this.part('blv_horn', head).setPosition(LV.horn.x, LV.horn.y + 8).setRotation(HORN_SET[1]));
    this.hornGlows.push(this.lit(head, 'blv_hornGlow', 0x7fffe0).setPosition(LV.horn.x, LV.horn.y + 8).setRotation(HORN_SET[1]).setAlpha(0));
  }

  private dome(parent: Box, y: number): Dome {
    const a = this.part('blv_domeF', parent).setPosition(-98, y + 6);
    const b = this.part('blv_domeF', parent).setPosition(98, y + 6).setScale(-1, 1);
    return { a, b };
  }

  private buildFront(): void {
    const body = (this.fBody = this.box(this.front));
    this.tailF = this.part('blv_tailF', body);
    this.orbs.push(this.part('blv_coreOrb', body, false).setPosition(LV.coreF.x, LV.coreF.y));
    this.coreF = this.lit(body, 'blv_core', 0xffe27a).setPosition(LV.coreF.x, LV.coreF.y);
    this.domeF = this.dome(body, LV.domeF.y);
    for (const s of [-1, 1]) this.finsF.push(this.part('blv_finF', body).setPosition(s * LV.finF.x, LV.finF.y).setScale(-s, 1));
    this.part('blv_headF', body);
    this.jawF = this.part('blv_jawF', body);
    for (const e of LV.eyesF) this.eyesF.push(this.lit(body, 'blv_eye', 0x7fffe0).setPosition(e.x, e.y));
    for (const s of [-1, 1]) {
      this.hornsF.push(this.part('blv_hornF', body).setPosition(s * LV.hornF.x, LV.hornF.y).setScale(-s, 1));
      this.hornGlowsF.push(this.lit(body, 'blv_hornGlowF', 0x7fffe0).setPosition(s * LV.hornF.x, LV.hornF.y).setScale(-s, 1).setAlpha(0));
    }
  }

  private buildBack(): void {
    const body = (this.bBody = this.box(this.back));
    for (const s of [-1, 1]) this.part('blv_hornF', body).setPosition(s * LV.hornF.x, LV.hornF.y + 4).setScale(-s, 1);
    this.orbs.push(this.part('blv_coreOrb', body, false).setPosition(LV.coreF.x, LV.coreF.y));
    this.coreB = this.lit(body, 'blv_core', 0xffe27a).setPosition(LV.coreF.x, LV.coreF.y);
    this.domeB = this.dome(body, LV.domeF.y);
    this.part('blv_backB', body);
    this.tailB = this.part('blv_tailB', body);
    for (const j of LV.jetsB) this.jetsB.push(this.glow(body, 0x7fffe0, 0.5, 'blv_glow').setPosition(j.x, j.y));
  }

  private body(): Box {
    return this.view === 'side' ? this.sBody : this.view === 'front' ? this.fBody : this.bBody;
  }

  /** A point in the current view's body, in the root's space. */
  private toRoot(x: number, y: number): { x: number; y: number } {
    const body = this.body();
    const c = Math.cos(body.rotation);
    const s = Math.sin(body.rotation);
    return { x: this.turner.scaleX * (body.x + x * c - y * s), y: this.turner.scaleY * (body.y + x * s + y * c) };
  }

  /** A point in the side view's head, in the root's space. */
  private headToRoot(x: number, y: number): { x: number; y: number } {
    const c = Math.cos(this.head.rotation);
    const s = Math.sin(this.head.rotation);
    return this.toRoot(this.head.x + x * c - y * s, this.head.y + x * s + y * c);
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const m = b.mem ?? {};
    const p = w.players.filter((q) => !q.dead).sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0] ?? w.player;
    if (dt > 0) {
      this.vx = lerp(this.vx, (this.root.x - this.lastX) / dt, Math.min(1, dt * 10));
      this.vy = lerp(this.vy, (this.root.y - this.lastY) / dt, Math.min(1, dt * 10));
    }
    if (Math.hypot(this.root.x - this.lastX, this.root.y - this.lastY) > T * 3) this.vx = this.vy = 0;
    this.lastX = this.root.x;
    this.lastY = this.root.y;
    const aiming = b.action === 'dashAim';
    const dashing = b.action === 'dash';
    const stunned = b.action === 'stun';
    if (this.began(b, 'dash')) this.afterDash = true;
    if (this.began(b, 'idle')) this.afterDash = false;
    const resting = b.action === 'cast';
    const dir = b.dashDir ?? 1;
    const inA = this.inAction(time);
    const aimK = aiming ? clamp01(1 - b.timer / 0.7) : dashing ? 1 : 0;
    const carry = dashing && (m.carry ?? 0) > 0;
    const stunK = stunned ? clamp01(b.timer / 2) : 0;

    // --- Which way it shows.
    let hx: number;
    let hy: number;
    const speed = Math.hypot(this.vx, this.vy);
    if (aiming || dashing || stunned || resting) {
      hx = DX[dir]!;
      hy = DY[dir]!;
    } else if (speed > 100) {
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
    if (b.dead || stunned) goal = this.view;
    this.viewLock = Math.max(0, this.viewLock - dt);
    if (this.viewLock > 0 && !aiming && !dashing) {
      goal = this.view;
      goalFace = this.face;
    }
    const rate = aiming || dashing ? 12 : 6;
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
    this.turner.setScale((this.view === 'side' ? this.face : 1) * sq * SIZE, (1 + (1 - sq) * 0.05) * SIZE);

    // --- The body: swimming sway, rearing back to aim, the surge, the slump, sinking as it dies.
    const swim = time * (dashing ? 5 : 1.7);
    let bx = 0;
    let by = Math.sin(swim) * 5;
    let rot = Math.sin(swim + 0.6) * 0.02;
    let headRot = Math.sin(swim + 1.2) * 0.04;
    let jawOpen = 0.05 + Math.sin(time * 1.3) * 0.04;
    if (aiming) {
      const rear = smooth(Math.min(1, aimK / 0.75));
      const snap = smooth((aimK - 0.75) / 0.25);
      bx = -22 * rear + 30 * snap;
      by += -10 * rear + 12 * snap;
      rot = -0.12 * rear + 0.16 * snap + Math.sin(time * 40) * 0.006 * aimK;
      headRot = -0.3 * rear + 0.42 * snap;
      jawOpen = 0.45 * rear * (1 - snap) + 0.1;
    }
    if (dashing) {
      bx = 14;
      by += 4;
      rot = 0.05 + Math.sin(time * 18) * 0.012;
      headRot = 0.12;
      jawOpen = carry ? 0.18 : 0.05;
    }
    if (resting) {
      const t = inA;
      rot = 0.05 * Math.exp(-6 * t) * Math.cos(t * 18);
      headRot = Math.sin(t * 22) * 0.12 * Math.exp(-5 * t);
    }
    if (stunned) {
      const t = inA;
      const slump = smooth(Math.min(1, t / 0.25)) * (stunK > 0.12 ? 1 : stunK / 0.12);
      by = 20 * slump + Math.sin(time * 2.4) * 3;
      bx = -10 * slump * Math.exp(-3 * t) - 4;
      rot = 0.1 * slump + Math.sin(time * 3) * 0.02;
      headRot = 0.34 * slump + Math.sin(time * 2.2) * 0.06;
      jawOpen = 0.3 * slump;
    }
    let sink = 0;
    if (b.dead) {
      const k = clamp01(b.timer / 1.1);
      sink = smooth(k) * 60;
      rot = smooth(k) * 0.18;
      headRot = smooth(k) * 0.4;
      jawOpen = 0.4;
    }
    const body = this.body();
    body.setPosition(bx, by + sink).setRotation(this.view === 'side' ? rot : 0);
    if (this.view !== 'side') {
      // Head-on its pitch shows as rising and sinking, and a little swelling as it lunges at us.
      body.y += rot * (this.view === 'front' ? 220 : -220) - bx * 0.3;
      const swell = this.view === 'front' ? 1 + bx * 0.002 : 1 - bx * 0.0015;
      body.setScale(swell, swell).setRotation(Math.sin(swim * 0.5) * 0.015 + (b.dead ? 0.08 : 0));
    }

    // --- The dome splits open over the core while stunned (and as it dies).
    const openGoal = stunned ? (stunK > 0.1 ? 1 : stunK / 0.1) : b.dead ? 1 : 0;
    this.open = lerp(this.open, openGoal, Math.min(1, dt * (openGoal > this.open ? 14 : 5)));
    const op = this.open;
    const coreA = Math.max(op, b.enraged ? 0.18 : 0);
    const pulse = 0.75 + 0.25 * Math.sin(time * 9);
    const coreCol = b.dead ? 0x806040 : 0xffe27a;
    for (const c of [this.core, this.coreF, this.coreB]) c.setAlpha(Math.min(1, coreA * pulse * 1.3) * (b.dead ? 1 - clamp01(b.timer) : 1)).setScale(0.8 + op * 0.75 * pulse).setTint(coreCol);
    this.orbs.forEach((o) => o.setVisible(op > 0.05).setScale(op * (1 + 0.08 * Math.sin(time * 9)) * (b.dead ? 1 - clamp01(b.timer) * 0.7 : 1)).setRotation(time * 0.8));
    this.domeR.setRotation(-0.85 * op + Math.sin(time * 30) * 0.03 * op);
    this.domeFr.setRotation(0.8 * op - Math.sin(time * 30) * 0.03 * op);
    for (const d of [this.domeF, this.domeB]) {
      d.a.setRotation(-0.75 * op);
      d.b.setRotation(0.75 * op);
    }
    if (stunned && op > 0.3) {
      // The weak point laid bare: a shaft of light up from the core and target rings closing on it.
      const at = this.view === 'side' ? this.toRoot(LV.core.x, LV.core.y) : this.toRoot(0, LV.coreF.y);
      const a = op * (0.6 + 0.4 * Math.sin(time * 9));
      this.gfx.fillStyle(0xffe27a, 0.16 * a).fillRect(at.x - 34, at.y - 190, 68, 190);
      this.gfx.fillStyle(0xffffff, 0.22 * a).fillRect(at.x - 12, at.y - 170, 24, 170);
      for (let k = 0; k < 2; k++) {
        const t = (time * 1.6 + k * 0.5) % 1;
        const r = lerp(120, 40, t);
        this.gfx.lineStyle(5, 0xffe27a, a * t).strokeEllipse(at.x, at.y, r * 2, r * 1.1);
      }
      this.gfx.lineStyle(3, 0xffffff, a).strokeEllipse(at.x, at.y, 96, 54);
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2 + time * 1.5;
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        this.gfx.lineStyle(5, 0xffe27a, a).lineBetween(at.x + c * 58, at.y + sn * 32, at.x + c * 80, at.y + sn * 44);
      }
    }
    this.cracks.setAlpha(stunned ? (0.55 + 0.45 * Math.sin(time * 12)) * Math.min(1, stunK * 6) : b.dead ? 0.6 : 0).setTint(0xffe27a);
    if (this.began(b, 'stun')) {
      const at = this.view === 'side' ? this.toRoot(LV.core.x, LV.core.y) : this.toRoot(0, LV.coreF.y);
      this.burst(at.x, at.y, 16, 380, 0xffe27a);
      for (let k = 0; k < 8; k++) {
        this.puff('puff', at.x + (Math.random() - 0.5) * 80, at.y, { vx: (Math.random() - 0.5) * 200, vy: -150 - Math.random() * 120, drag: 2, life: 0.9, s0: 0.5, s1: 1.4, alpha: 0.7, tint: 0xf0ffff, world: true });
      }
    }
    if ((stunned || b.dead) && Math.random() < 0.35) {
      const at = this.view === 'side' ? this.toRoot(LV.core.x + (Math.random() - 0.5) * 120, LV.core.y + 20) : this.toRoot((Math.random() - 0.5) * 150, LV.coreF.y + 10);
      this.puff('puff', at.x, at.y, { vx: (Math.random() - 0.5) * 50, vy: -110 - Math.random() * 60, drag: 1.5, life: 1, s0: 0.35, s1: 1.2, alpha: 0.55, tint: 0xeefcff, world: true });
    }

    // --- Head, jaw, eyes (side) and the front's jaw and eyes.
    this.head.setRotation(headRot);
    this.jaw.setRotation(jawOpen);
    this.jawF.setY(jawOpen * 34);
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blink = 1;
      this.nextBlink = 2.5 + Math.random() * 3;
    }
    this.blink = Math.max(0, this.blink - dt * 7);
    const eyeCol = b.dead ? 0x304040 : stunned ? 0xffe27a : b.enraged ? 0xff3a2a : aimK > 0.2 ? 0xe0fff8 : 0x7fffe0;
    const eyeOpen = stunned ? 0.35 + 0.15 * Math.sin(time * 6) : 1 - hump(this.blink) * 0.9;
    const eyeS = (1 + aimK * 0.35) * (b.dead ? 1 - clamp01(b.timer) * 0.6 : 1);
    this.eye.setTint(eyeCol).setScale(eyeS, eyeS * eyeOpen).setRotation(stunned ? time * 6 : 0);
    this.eyesF.forEach((e) => e.setTint(eyeCol).setScale(eyeS * 1.3, eyeS * 1.3 * eyeOpen).setRotation(stunned ? time * 6 : 0));

    // --- Horns: charging up with light as it aims, blazing in the charge, gold when they hold someone.
    const chargeGoal = b.dead || stunned ? 0 : aiming ? smooth(aimK) : dashing ? 1 : resting ? 0.5 : b.enraged ? 0.25 + 0.2 * Math.sin(time * 6) : 0;
    this.charge = lerp(this.charge, chargeGoal, Math.min(1, dt * 12));
    const hornCol = carry ? 0xffe27a : b.enraged ? 0xff9a7a : 0x7fffe0;
    const flick = 0.85 + Math.random() * 0.15;
    this.hornGlows.forEach((g, i) => g.setAlpha(this.charge * flick * (i ? 1 : 0.6)).setTint(hornCol));
    this.hornGlowsF.forEach((g) => g.setAlpha(this.charge * flick).setTint(hornCol));
    if (this.charge > 0.35 && !b.dead) {
      // Arcs between the horn tips (side: near to far; front: across the head).
      const n = Math.random() < this.charge ? 2 : 1;
      for (let k = 0; k < n; k++) {
        let a: { x: number; y: number };
        let c: { x: number; y: number };
        if (this.view === 'side') {
          a = this.hornTip(1);
          c = this.hornTip(0);
        } else {
          a = this.toRoot(-LV.hornF.x - 70, LV.hornF.y - 118);
          c = this.toRoot(LV.hornF.x + 70, LV.hornF.y - 118);
        }
        this.zap(a, c, hornCol, this.charge);
      }
    }

    // --- Fins paddle, the tail swishes (coiled to rear up, streaming back in the charge).
    const paddle = Math.sin(time * (dashing ? 14 : 3.2)) * (dashing ? 0.25 : 0.35);
    this.fin.setRotation((dashing ? 0.7 : 0.1) + paddle + (stunned ? 0.6 : 0));
    this.finsF.forEach((f, i) => f.setRotation((i ? 1 : -1) * (paddle * 0.8 + (stunned ? -0.4 : 0))));
    let a1 = -1.9 + Math.sin(swim * 1.3) * 0.12;
    let a2 = -1.4 + Math.sin(swim * 1.3 - 0.9) * 0.2;
    if (aiming) {
      a1 = lerp(a1, -1.62, smooth(aimK));
      a2 = lerp(a2, -0.95, smooth(aimK));
    }
    if (dashing) {
      a1 = -2.35 + Math.sin(time * 16) * 0.08;
      a2 = -2.6 + Math.sin(time * 16 - 1) * 0.15;
    }
    if (stunned) {
      a1 = -2.5 + Math.sin(time * 2) * 0.05;
      a2 = -2.9 + Math.sin(time * 2 - 1) * 0.08;
    }
    if (b.dead) {
      a1 = lerp(-1.9, -2.8, clamp01(b.timer));
      a2 = lerp(-1.4, -3, clamp01(b.timer));
    }
    this.tail1.setRotation(a1);
    const e1 = { x: LV.tail.x + Math.cos(a1) * LV.tail.l1, y: LV.tail.y + Math.sin(a1) * LV.tail.l1 };
    this.tail2.setPosition(e1.x, e1.y).setRotation(a2);
    const e2 = { x: e1.x + Math.cos(a2) * LV.tail.l2, y: e1.y + Math.sin(a2) * LV.tail.l2 };
    this.fluke.setPosition(e2.x, e2.y).setRotation(a2 + Math.PI / 2 + Math.sin(swim * 1.3 - 1.6) * 0.2);
    this.tailF.setRotation(Math.sin(swim * 1.3) * 0.04).setY(aiming ? -8 * smooth(aimK) : 0);
    this.tailB.setRotation(Math.sin(swim * 1.3) * 0.05);

    // --- The stern thruster(s): a soft glow, blazing in the charge.
    const jet = b.dead ? 0 : dashing ? 1 : aiming ? 0.3 + aimK * 0.5 : 0.25 + 0.1 * Math.sin(time * 5);
    this.jetGlow.setAlpha(jet).setScale(0.35 + jet * 0.5 + Math.random() * 0.05);
    this.jetsB.forEach((j) => j.setAlpha(jet).setScale(0.35 + jet * 0.55 + Math.random() * 0.05));

    // --- Water: ripples spreading from it, the swirl as it aims, the bow wave and wake of the charge.
    this.poseWater(b, time, aimK, dashing, dir, carry);

    // --- Dazed: stars circling over its head.
    const showStars = stunned && stunK > 0.05;
    const crown = this.view === 'side' ? { x: LV.neck.x + 40, y: -268 } : { x: 0, y: -290 };
    this.stars.forEach((s, i) => {
      const a = time * 4 + (i / STARS) * Math.PI * 2;
      const z = Math.sin(a);
      s.setVisible(showStars).setPosition(crown.x + Math.cos(a) * 70, crown.y + z * 18)
        .setScale((0.75 + z * 0.25) * (this.view === 'side' ? this.face : 1), 0.75 + z * 0.25).setRotation(time * 5 + i).setAlpha(Math.min(1, stunK * 8));
    });
    if (showStars) {
      const c = this.view === 'side' ? { x: crown.x * this.face, y: crown.y } : crown;
      this.gfx.lineStyle(3, 0xffe27a, 0.35).strokeEllipse(c.x, c.y, 140, 36);
    }

    // --- Death: bubbles boiling up, sparks, the light going out.
    if (b.dead) {
      if (Math.random() < 0.6) this.puff('blv_bubble', (Math.random() - 0.5) * 240, -20 - Math.random() * 120, { vy: -160 - Math.random() * 100, life: 0.9, s0: 0.8, s1: 1.6, alpha: 0.9, world: true });
      if (Math.random() < 0.35) this.burst((Math.random() - 0.5) * 200, -100 - Math.random() * 150, 3, 240, 0x7fffe0);
    }
    this.shadow.setPosition(0, -4).setScale(this.view === 'side' ? 3.9 : 3.3, 1.6).setAlpha(0.45).setTint(0x0a2050);
  }

  /** A side-view horn's tip, in the root's space. */
  private hornTip(i: number): { x: number; y: number } {
    const h = this.horns[i]!;
    const c = Math.cos(h.rotation);
    const s = Math.sin(h.rotation);
    return this.headToRoot(h.x + LV.hornTip.x * c - LV.hornTip.y * s, h.y + LV.hornTip.x * s + LV.hornTip.y * c);
  }

  /** A crackling arc of light from a to c. */
  private zap(a: { x: number; y: number }, c: { x: number; y: number }, col: number, k: number): void {
    const pts = [a];
    const n = 5;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      pts.push({ x: lerp(a.x, c.x, t) + (Math.random() - 0.5) * 26, y: lerp(a.y, c.y, t) + (Math.random() - 0.5) * 26 });
    }
    pts.push(c);
    for (const [lw, cc, al] of [[8, col, 0.35 * k], [3, 0xffffff, 0.95 * k]] as const) {
      this.gfx.lineStyle(lw, cc, al).beginPath().moveTo(pts[0]!.x, pts[0]!.y);
      for (const q of pts.slice(1)) this.gfx.lineTo(q.x, q.y);
      this.gfx.strokePath();
    }
  }

  private poseWater(b: BossState, time: number, aimK: number, dashing: boolean, dir: number, carry: boolean): void {
    const dt = this.dt;
    const g = this.under;
    const cy = -10;
    // The waterline: a ring of foam hugging its body.
    const rx = this.view === 'side' ? 175 : 140;
    const bob = Math.sin(time * 1.7) * 4;
    g.fillStyle(0x0a3a6a, 0.25).fillEllipse(0, cy, rx * 2.1, 70);
    g.lineStyle(5, 0xdffcff, 0.55).strokeEllipse(0, cy + bob * 0.3, rx * 1.9 + bob, 52);
    g.lineStyle(2, 0xffffff, 0.8).strokeEllipse(0, cy + bob * 0.3, rx * 1.75 + bob, 44);
    // Ripples rolling outwards.
    this.ripple += dt * (dashing ? 0 : 0.7);
    for (let k = 0; k < 2; k++) {
      const t = (this.ripple + k * 0.5) % 1;
      g.lineStyle(3, 0xcff6ff, 0.45 * (1 - t)).strokeEllipse(0, cy, rx * 2 + t * 160, 56 + t * 50);
    }
    // Aiming: water swirling round it, spray whipped up.
    if (aimK > 0 && b.action === 'dashAim') {
      for (let k = 0; k < 3; k++) {
        const a0 = time * 7 + (k / 3) * Math.PI * 2;
        const r = rx * (1.05 + k * 0.12);
        g.lineStyle(6 - k, 0xe8ffff, 0.6 * aimK).beginPath();
        for (let s = 0; s <= 10; s++) {
          const a = a0 + s * 0.16;
          const rr = r * (1 - s * 0.02);
          if (s) g.lineTo(Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.3);
          else g.moveTo(Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.3);
        }
        g.strokePath();
      }
      if (Math.random() < 0.3 + aimK) {
        const a = time * 7 + Math.random() * 6;
        this.puff('puff', Math.cos(a) * rx * 1.1, cy + Math.sin(a) * 40, { vx: -Math.sin(a) * 260, vy: -160 - Math.random() * 140, g: 600, life: 0.6, s0: 0.25, s1: 0.6, alpha: 0.75, tint: 0xeaffff });
      }
    }
    // The charge: a bow wave ahead, spray thrown up, a wake behind, bubbles from the thruster.
    if (dashing) {
      const d = { x: DX[dir]!, y: DY[dir]! };
      const ahead = d.x ? { x: d.x * 170, y: cy } : { x: 0, y: d.y > 0 ? 30 : FOOT_Y - 60 };
      const span = d.x ? 70 : 150;
      // The bow wave: a crescent of white water.
      g.lineStyle(14, 0xffffff, 0.5);
      g.beginPath();
      for (let s = 0; s <= 12; s++) {
        const t = s / 12 - 0.5;
        const px = d.x ? ahead.x - d.x * Math.abs(t) * 60 : ahead.x + t * span * 2;
        const py = d.x ? ahead.y + t * span : ahead.y - d.y * Math.abs(t) * 40;
        if (s) g.lineTo(px, py);
        else g.moveTo(px, py);
      }
      g.strokePath();
      for (let k = 0; k < 3; k++) {
        const t = Math.random() - 0.5;
        const px = d.x ? ahead.x : ahead.x + t * span * 2;
        const py = d.x ? ahead.y + t * span : ahead.y;
        this.puff('puff', px, py - 10, {
          vx: d.x ? d.x * 120 + (Math.random() - 0.5) * 120 : t * 500, vy: -200 - Math.random() * 220 + (d.y ? d.y * 60 : 0),
          g: 900, life: 0.55, s0: 0.3, s1: 0.75, alpha: 0.85, tint: 0xf4ffff,
        });
      }
      // Wake: foam left behind, V lines trailing.
      this.wakeT -= dt;
      if (this.wakeT <= 0) {
        this.wakeT = 0.035;
        const tail = d.x ? { x: -d.x * 150, y: cy } : { x: 0, y: d.y > 0 ? FOOT_Y - 60 : 20 };
        for (const s of [-1, 1]) {
          const off = d.x ? { x: 0, y: s * 26 } : { x: s * 90, y: 0 };
          this.puff('puff', tail.x + off.x, tail.y + off.y, { vx: (d.x ? 0 : s * 80) - d.x * 40, vy: d.x ? s * 40 : -d.y * 40, drag: 1.6, life: 1.1, s0: 0.45, s1: 1.4, alpha: 0.55, tint: 0xe4fbff, world: true });
        }
      }
      for (let k = 0; k < 5; k++) {
        const ph = (time * 3 + k * 0.2) % 1;
        const a = 0.45 * (1 - ph);
        const back = 120 + ph * 260;
        const spread = 50 + ph * 120;
        for (const s of [-1, 1]) {
          const x0 = d.x ? -d.x * back : s * spread;
          const y0 = d.x ? cy + s * spread * 0.35 : (d.y > 0 ? FOOT_Y - 40 : 0) - d.y * back;
          const x1 = d.x ? -d.x * (back + 40) : s * (spread + 24);
          const y1 = d.x ? cy + s * (spread + 24) * 0.35 : (d.y > 0 ? FOOT_Y - 40 : 0) - d.y * (back + 40);
          g.lineStyle(4, 0xffffff, a).lineBetween(x0, y0, x1, y1);
        }
      }
      this.bubbleT -= dt;
      if (this.bubbleT <= 0) {
        this.bubbleT = 0.05;
        const j = this.view === 'side' ? this.toRoot(LV.jet.x - 18, LV.jet.y) : this.toRoot(LV.jetsB[Math.random() < 0.5 ? 0 : 1]!.x, LV.jetsB[0]!.y);
        this.puff('blv_bubble', j.x, j.y, { vx: -d.x * 260 + (Math.random() - 0.5) * 60, vy: -d.y * 260 - 40, drag: 2, life: 0.6, s0: 0.6, s1: 1.2, alpha: 0.9, world: true });
      }
      // Holding a cadet on its horns: a ring of light round them.
      if (carry) {
        const cx = d.x * 1.42 * T;
        const cyy = FOOT_Y + d.y * 1.42 * T - 30;
        const r = 50 + Math.sin(time * 20) * 4;
        g.lineStyle(10, 0xffe27a, 0.3).strokeEllipse(cx, cyy + 30, r * 2.2, r * 0.9);
        this.gfx.lineStyle(4, 0xffe27a, 0.85).strokeEllipse(cx, cyy + 30, r * 2, r * 0.8);
        if (Math.random() < 0.6) this.burst(cx, cyy, 2, 200, 0xffe27a);
      }
    }
    // Rising bubbles at rest.
    if (!dashing && Math.random() < dt * 3) this.puff('blv_bubble', (Math.random() - 0.5) * rx * 2, cy + (Math.random() - 0.5) * 30, { vy: -40, life: 0.8, s0: 0.5, s1: 0.9, alpha: 0.8, back: true });
  }
}
