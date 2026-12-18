// Gearhead's rig: a walker on two IK legs whose feet plant on the floor and step as it moves, a grapple launcher that
// aims down its lane with a laser sight and fires a claw on a real chain, a leap and a ground-shaking stomp.
import Phaser from 'phaser';
import { DX, DY } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { GH_LEG, GH_MUZZLE } from '../../art/bossArt/gearhead';
import { BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth, T } from './look';

const HIP_Y = -150;
const HIP_X = 46;
const STANCE_X = 66;
const SHOULDER = { x: 98, y: -252 };
const FIST_SHOULDER = { x: -104, y: -238 };
const EYE_Y = -232;
const LINKS = 52;
const LINK_GAP = 19;

interface Foot {
  x: number;
  y: number;
  /** Swinging: from, to (world px), progress. */
  sw: { fx: number; fy: number; tx: number; ty: number; t: number; dur: number } | null;
}

/** Two-bone IK: the knee between hip and foot (bend +1 or -1 picks the side it bends to). */
function knee(hx: number, hy: number, fx: number, fy: number, bend: number): { x: number; y: number } {
  const L1 = GH_LEG.thigh;
  const L2 = GH_LEG.shin;
  const dx = fx - hx;
  const dy = fy - hy;
  const d = Math.max(Math.abs(L1 - L2) + 1, Math.min(L1 + L2 - 0.5, Math.hypot(dx, dy)));
  const a = Math.atan2(dy, dx);
  const A = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  return { x: hx + Math.cos(a + bend * A) * L1, y: hy + Math.sin(a + bend * A) * L1 };
}

export class GearheadLook extends BossLook {
  private back!: Box;
  private legs!: Box;
  private body!: Box;
  private chain!: Box;
  private gearBig!: Img;
  private cog!: Img;
  private stacks: Img[] = [];
  private lamps: Img[] = [];
  private lampGlow: Img[] = [];
  private thighs: Img[] = [];
  private shins: Img[] = [];
  private feetImg: Img[] = [];
  private pelvis!: Img;
  private hull!: Img;
  private iris!: Img;
  private eye!: Img;
  private eyeGlow!: Img;
  private lid!: Img;
  private shoulder!: Img;
  private launcher!: Img;
  private spool!: Img;
  private strut!: Img;
  private fist!: Img;
  /** The claw: docked on the muzzle (in the body) or flying (in the chain box). */
  private dock!: Box;
  private fly!: Box;
  private links: Img[] = [];
  private sight!: Img;
  private feet: Foot[] = [];
  private face = 1;
  private faceGoal = 1;
  private lastX = 0;
  private lastY = 0;
  private vx = 0;
  private vy = 0;
  private bob = 0;
  private gearA = 0;
  private spoolA = 0;
  private spoolV = 0;
  private stompTotal = 1;
  private prevTimer = 0;
  private slam = 0;
  private wave = -1;
  private armA = 0.6;
  private fistA = 0.2;
  private blink = 0;
  private nextBlink = 2;
  private smokeT = 0;
  private hadHit = false;

  protected build(): void {
    const s = this.scene;
    this.back = this.box();
    this.gearBig = this.part('bg_backgear', this.back);
    this.cog = this.part('bg_cog', this.back);
    for (const x of [-74, -44]) this.stacks.push(this.part('bg_stack', this.back).setPosition(x, x === -74 ? -296 : -306));
    this.legs = this.box();
    for (let k = 0; k < 2; k++) {
      this.thighs.push(this.part('bg_thigh', this.legs));
      this.shins.push(this.part('bg_shin', this.legs));
      this.feetImg.push(this.part('bg_foot', this.legs));
    }
    // Shins under the thighs (the knee ball sits on top).
    for (let k = 0; k < 2; k++) this.legs.bringToTop(this.thighs[k]!);
    this.body = this.box();
    this.strut = this.part('bg_strut', this.body);
    this.fist = this.part('bg_fist', this.body);
    this.pelvis = this.part('bg_pelvis', this.body).setPosition(0, HIP_Y);
    this.hull = this.part('bg_hull', this.body).setPosition(0, -168);
    this.eyeGlow = this.glow(this.body, 0xffb02e, 1.4, 'bg_glow');
    this.eye = this.part('bg_eye', this.body, false).setPosition(0, EYE_Y);
    this.iris = this.part('bg_iris', this.body).setPosition(0, EYE_Y);
    this.lid = this.part('bg_lid', this.body).setOrigin(0.5, 0).setFlipY(true).setPosition(0, EYE_Y - 44);
    for (const x of [-58, 58]) {
      this.lamps.push(this.part('bg_lamp', this.body).setPosition(x, -312));
      this.lampGlow.push(this.glow(this.body, 0xffa020, 0.7, 'bg_glow').setPosition(x, -324));
    }
    this.launcher = this.part('bg_launcher', this.body).setPosition(SHOULDER.x, SHOULDER.y);
    this.spool = this.part('bg_spool', this.body);
    this.dock = this.box(this.body);
    this.makeClaw(this.dock);
    this.shoulder = this.part('bg_shoulder', this.body).setPosition(SHOULDER.x - 4, SHOULDER.y - 8);
    this.chain = this.box();
    for (let k = 0; k < LINKS; k++) this.links.push(this.part(k % 2 ? 'bg_link2' : 'bg_link', this.chain).setVisible(false));
    this.fly = this.box(this.chain);
    this.makeClaw(this.fly);
    this.fly.setVisible(false);
    this.sight = s.add.image(0, 0, 'bg_sight').setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.chain.add(this.sight);
  }

  /** A claw: two hooked fingers and a short middle one round a palm. */
  private makeClaw(box: Box): void {
    this.part('bg_finger', box).setPosition(22, 0).setScale(0.8);
    this.part('bg_finger', box).setPosition(18, -8).setFlipY(true);
    this.part('bg_finger', box).setPosition(18, 8);
    this.part('bg_clawhub', box);
  }

  /** Opens (1) or closes (0) a claw's fingers. */
  private claw(box: Box, open: number): void {
    const [mid, top, bot] = box.list as Img[];
    const spread = lerp(0.12, 0.85, open);
    top!.setRotation(-spread);
    bot!.setRotation(spread);
    mid!.setRotation(0);
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const p = w.players[b.hook?.pid ?? 0] ?? w.player;
    // How fast it moves (px/s), from where the view put it.
    if (dt > 0) {
      this.vx = lerp(this.vx, (this.root.x - this.lastX) / dt, Math.min(1, dt * 10));
      this.vy = lerp(this.vy, (this.root.y - this.lastY) / dt, Math.min(1, dt * 10));
    }
    this.lastX = this.root.x;
    this.lastY = this.root.y;
    const dir = b.hook?.dir ?? b.dashDir ?? 1;
    const horiz = dir === 1 || dir === 3;
    const aiming = b.action === 'hookAim';
    const hooking = b.action === 'hook' && !!b.hook;
    // Facing: the way it hooks, else towards you.
    if ((aiming || hooking) && horiz) this.faceGoal = dir === 1 ? 1 : -1;
    else if (Math.abs(p.x - b.x) > 0.4) this.faceGoal = p.x > b.x ? 1 : -1;
    this.face = lerp(this.face, this.faceGoal, Math.min(1, dt * 9));
    const face = Math.abs(this.face) < 0.12 ? Math.sign(this.face || 1) * 0.12 : this.face;

    // --- The stomp: crouch, leap, slam (lands when its timer reaches 0.45, like the strike's warning).
    if (this.began(b, 'stomp')) this.stompTotal = Math.max(0.6, b.timer);
    let lift = 0;
    let crouch = 0;
    let fistUp = 0;
    if (b.action === 'stomp') {
      const land = 0.45;
      if (b.timer > land) {
        const k = clamp01((this.stompTotal - b.timer) / (this.stompTotal - land));
        crouch = k < 0.3 ? smooth(k / 0.3) * 28 : k < 0.5 ? lerp(28, 0, smooth((k - 0.3) / 0.2)) : 0;
        lift = k < 0.3 ? 0 : k < 0.85 ? -smooth((k - 0.3) / 0.55) * 96 : lerp(-96, 0, ((k - 0.85) / 0.15) ** 2);
        fistUp = smooth(k / 0.6);
      } else {
        if (this.prevTimer > land) this.landed(time);
        const r = clamp01(1 - b.timer / land);
        crouch = lerp(34, 0, smooth(r));
        fistUp = lerp(0, 0, r);
      }
      this.prevTimer = b.timer;
    } else this.prevTimer = 0;
    this.slam = Math.max(0, this.slam - dt * 3);

    // --- Death: it sags and tips, sparks flying.
    let sag = 0;
    let tip = 0;
    if (b.dead) {
      const k = clamp01(b.timer / 1.1);
      sag = smooth(k) * 60;
      tip = smooth(k) * 0.14 * -face;
      if (Math.random() < 0.5) this.burst((Math.random() - 0.5) * 220, -150 - Math.random() * 160, 3, 260, 0xffd060);
      if (Math.random() < 0.3) this.puff('smoke', (Math.random() - 0.5) * 160, -240, { vy: -60, life: 1.2, s0: 0.6, s1: 1.6, alpha: 0.6, tint: 0x302830, world: true });
    }

    // --- Feet: planted on the floor, stepping as the body moves.
    const moving = Math.hypot(this.vx, this.vy);
    if (!this.feet.length) for (const s of [-1, 1]) this.feet.push({ x: this.root.x + s * STANCE_X, y: this.root.y - 4, sw: null });
    const planted = aiming || hooking || b.dead;
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k]!;
      const s = k ? 1 : -1;
      const wantX = this.root.x + s * STANCE_X + this.vx * 0.16;
      const wantY = this.root.y - 4 + this.vy * 0.16;
      const other = this.feet[1 - k]!;
      const far = Math.hypot(f.x - wantX, f.y - wantY);
      if (far > 260) {
        // Moved a long way at once: just stand there.
        f.x = wantX;
        f.y = wantY;
        f.sw = null;
      } else if (!f.sw && !other.sw && !planted && b.action !== 'stomp' && far > (moving > 20 ? 30 : 12)) {
        const dur = Math.max(0.2, 0.34 - moving * 0.0006);
        f.sw = { fx: f.x, fy: f.y, tx: wantX + this.vx * 0.12, ty: wantY + this.vy * 0.12, t: 0, dur };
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
          this.bob = 7;
          // A footfall: dust and a clank.
          for (let i = 0; i < 4; i++) {
            this.puff('smoke', f.x - this.root.x + (Math.random() - 0.5) * 60, f.y - this.root.y, {
              vx: (Math.random() - 0.5) * 120, vy: -20 - Math.random() * 30, drag: 2, life: 0.6, s0: 0.35, s1: 0.8, alpha: 0.45, tint: 0xc9b9a0, world: true,
            });
          }
        }
      }
    }
    this.bob = Math.max(0, this.bob - dt * 40);

    // --- The body: weight over the planted foot, a lean the way it goes, bobbing on each step.
    const swing = this.feet.findIndex((f) => f.sw);
    const swayGoal = swing < 0 ? 0 : swing === 0 ? 10 : -10;
    const lean = Math.max(-1, Math.min(1, this.vx / 160));
    const idle = Math.sin(time * 2.1) * 3;
    const bodyX = lerp(this.body.x, swayGoal + lean * 6, Math.min(1, dt * 6));
    const bodyY = this.bob + crouch + lift + idle + sag + this.slam * 12;
    for (const box of [this.body, this.back]) {
      box.setPosition(bodyX, bodyY).setScale(face, 1 - this.slam * 0.07 + Math.sin(time * 2.1) * 0.006);
      box.rotation = lean * 0.04 + tip;
    }

    // --- Legs: IK from the hips (on the body) to the feet (on the floor; off it in the leap).
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k]!;
      const s = k ? 1 : -1;
      const hx = bodyX + s * HIP_X;
      const hy = bodyY + HIP_Y;
      const fx = f.x - this.root.x;
      let fy = f.y - this.root.y;
      if (f.sw) fy -= hump(f.sw.t) * 30;
      if (lift < 0) fy += Math.min(0, lift + 40) * 0.9;
      const kn = knee(hx, hy, fx, fy, s < 0 ? 1 : -1);
      this.thighs[k]!.setPosition(hx, hy).setRotation(Math.atan2(kn.y - hy, kn.x - hx) - Math.PI / 2);
      this.shins[k]!.setPosition(kn.x, kn.y).setRotation(Math.atan2(fy - kn.y, fx - kn.x) - Math.PI / 2);
      this.feetImg[k]!.setPosition(fx, fy).setRotation(f.sw ? Math.sin(f.sw.t * Math.PI) * 0.18 * s : 0);
      void fx;
    }
    this.shadow.setPosition(bodyX, 0).setScale(2.9 + lift * 0.008, 1.4 + lift * 0.004).setAlpha(0.55 + lift * 0.003);

    // --- The great gear and its cog.
    const gearV = (b.enraged ? 1.6 : 0.5) * (b.action === 'cast' ? 4 : 1) * (b.dead ? 0.2 : 1);
    this.gearA += gearV * dt;
    this.gearBig.setPosition(0, -246).setRotation(this.gearA);
    this.cog.setPosition(-128, -318).setRotation(-this.gearA * (18 / 11));

    // --- The eye: looks at you, squints to aim, blinks; amber, red when enraged, white-hot aiming.
    const lookX = Math.max(-1, Math.min(1, (p.x - b.x) / 5)) * face;
    const lookY = Math.max(-1, Math.min(1, (p.y - b.y) / 5));
    this.eye.setPosition(lookX * 7, EYE_Y + lookY * 5);
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blink = 1;
      this.nextBlink = 2 + Math.random() * 3;
    }
    this.blink = Math.max(0, this.blink - dt * 6);
    const aimK = aiming ? clamp01(1 - b.timer / 0.75) : hooking ? 1 : 0;
    const close = Math.max(hump(this.blink), aimK * 0.55, b.dead ? clamp01(b.timer) : 0);
    this.lid.setScale(1, 0.05 + close * 1.65);
    const eyeCol = b.dead ? 0x553322 : aimK > 0 ? 0xff5a2a : b.enraged ? 0xff2a2a : 0xffb02e;
    this.eye.setTint(eyeCol);
    this.eyeGlow.setTint(eyeCol).setPosition(0, EYE_Y).setScale(1.3 + Math.sin(time * 6) * 0.08 + aimK * 0.5).setAlpha(b.dead ? 0.2 : 0.75);
    this.iris.setRotation(time * (b.enraged ? -1.2 : -0.4) + aimK * 2).setScale(1 - aimK * 0.08);

    // --- Lamps: slow amber pulse, a strobe when it summons, red and fast enraged.
    const strobe = b.action === 'cast' ? Math.floor(time * 12) % 2 : 0;
    this.lampGlow.forEach((g, i) => {
      const pulse = b.enraged ? 0.5 + 0.5 * Math.sin(time * 10 + i * Math.PI) : 0.55 + 0.45 * Math.sin(time * 3 + i * Math.PI);
      g.setTint(b.enraged ? 0xff3020 : 0xffa020).setAlpha(b.dead ? 0 : strobe ? 1 : pulse).setScale(0.6 + pulse * 0.35);
    });

    // --- Exhaust: puffs, heavier when it strains, black smoke and embers enraged.
    this.smokeT -= dt;
    if (this.smokeT <= 0 && !b.dead) {
      this.smokeT = b.action === 'cast' || aiming ? 0.05 : b.enraged ? 0.09 : 0.28;
      const st = this.stacks[Math.random() < 0.5 ? 0 : 1]!;
      const sx = bodyX + st.x * face;
      const sy = bodyY + st.y - 96;
      this.puff('smoke', sx, sy, { vx: -this.vx * 0.3 + (Math.random() - 0.5) * 30, vy: -90 - Math.random() * 50, drag: 1.2, life: 1.1, s0: 0.35, s1: 1.3, alpha: 0.55, tint: b.enraged ? 0x2a2228 : 0xb8b4c4, world: true });
      if (b.enraged) this.puff('spark', sx, sy, { vx: (Math.random() - 0.5) * 80, vy: -160, g: 120, life: 0.7, s0: 0.35, s1: 0.1, alpha: 1, tint: 0xff8a2a, add: true, world: true });
    }

    // --- The fist arm: swinging with the gait, raised for the stomp.
    const gaitSwing = swing < 0 ? 0 : swing === 0 ? 0.25 : -0.2;
    const fistGoal = b.dead ? 0.6 : 0.18 + gaitSwing + Math.sin(time * 2.1) * 0.04 + fistUp * 2.2 - (b.action === 'stomp' && b.timer <= 0.45 ? 0.3 : 0);
    this.fistA = lerp(this.fistA, fistGoal, Math.min(1, dt * (b.action === 'stomp' ? 14 : 6)));
    this.strut.setPosition(FIST_SHOULDER.x, FIST_SHOULDER.y).setRotation(this.fistA);
    const fx = FIST_SHOULDER.x - Math.sin(this.fistA) * 104;
    const fy = FIST_SHOULDER.y + Math.cos(this.fistA) * 104;
    this.fist.setPosition(fx, fy).setRotation(this.fistA * 0.7);

    // --- The launcher: idle it hangs forward; aiming it swings onto the lane; firing it kicks back.
    const muzzleOf = (a: number) => ({ x: SHOULDER.x + Math.cos(a) * GH_MUZZLE, y: SHOULDER.y + Math.sin(a) * GH_MUZZLE });
    const toRoot = (x: number, y: number) => ({ x: bodyX + x * face, y: bodyY + y });
    const laneOff = (q: { x: number; y: number }) => (horiz ? Math.max(-T / 2, Math.min(T / 2, (q.y - b.y) * T)) : Math.max(-T / 2, Math.min(T / 2, (q.x - b.x) * T)));
    const lane = laneOff(p);
    // Where the claw would fly to along its lane: `along` tiles out from the boss's middle.
    const lanePoint = (along: number) => horiz
      ? { x: DX[dir]! * along * T, y: FOOT_Y + lane - 24 }
      : { x: lane, y: FOOT_Y + DY[dir]! * along * T - 24 };
    let armGoal = 0.55 + Math.sin(time * 2.1 + 1) * 0.05 + gaitSwing * 0.5;
    if (aiming || hooking) {
      const sh = toRoot(SHOULDER.x, SHOULDER.y);
      const tgt = lanePoint(hooking ? 1 + b.hook!.len : 1 + (b.hook?.max ?? 9) * 0.5);
      armGoal = Math.atan2(tgt.y - sh.y, (tgt.x - sh.x) * Math.sign(face));
      if (!hooking) armGoal = lerp(0.55, armGoal, smooth(aimK * 1.6));
    }
    if (b.dead) armGoal = 1.2;
    this.armA = lerp(this.armA, armGoal, Math.min(1, dt * (aiming || hooking ? 16 : 5)));
    const kick = hooking ? Math.max(0, 1 - this.inAction(time) * 6) * 0.12 : 0;
    const armA = this.armA - kick;
    this.launcher.setPosition(SHOULDER.x - Math.cos(armA) * kick * 80, SHOULDER.y).setRotation(armA);
    const so = { x: 12 * Math.cos(armA) + 26 * Math.sin(armA), y: 12 * Math.sin(armA) - 26 * Math.cos(armA) };
    this.spool.setPosition(this.launcher.x + so.x, this.launcher.y + so.y);
    // The spool: spinning up to aim, paying out the chain, reeling it in.
    const spoolGoal = aiming ? aimK * 18 : hooking ? (b.hook!.back || b.hook!.hit ? -24 : 30) : 0.6;
    this.spoolV = lerp(this.spoolV, spoolGoal, Math.min(1, dt * 8));
    this.spoolA += this.spoolV * dt;
    this.spool.setRotation(this.spoolA);
    const mz = muzzleOf(armA);
    // Docked claw: on the muzzle, opening as it aims.
    this.dock.setVisible(!hooking).setPosition(mz.x, mz.y).setRotation(armA);
    this.claw(this.dock, aiming ? smooth(aimK) : 0.15);
    if (aiming && aimK > 0.55 && Math.random() < 0.5) {
      const m = toRoot(mz.x, mz.y);
      this.burst(m.x, m.y, 2, 220, 0xffc040);
    }

    // --- The sight: a laser down its lane while it aims.
    const mRoot = toRoot(mz.x, mz.y);
    this.sight.setVisible(false);
    if (aiming && aimK > 0.15) {
      const end = lanePoint(1 + (b.hook?.max ?? 9));
      const a = (0.35 + 0.4 * Math.abs(Math.sin(time * 22))) * smooth((aimK - 0.15) * 3);
      this.gfx.lineStyle(10, 0xff3a1a, a * 0.35).lineBetween(mRoot.x, mRoot.y, end.x, end.y);
      this.gfx.lineStyle(3, 0xffc0a0, a).lineBetween(mRoot.x, mRoot.y, end.x, end.y);
      this.sight.setVisible(true).setPosition(end.x, end.y).setScale(0.8 + Math.sin(time * 30) * 0.2).setAlpha(a + 0.2);
    }

    // --- The claw in flight, on its chain.
    for (const l of this.links) l.setVisible(false);
    this.fly.setVisible(hooking);
    if (hooking) {
      const h = b.hook!;
      const tip = lanePoint(1 + h.len);
      const ang = Math.atan2(tip.y - mRoot.y, tip.x - mRoot.x);
      const dist = Math.hypot(tip.x - mRoot.x, tip.y - mRoot.y);
      const n = Math.min(LINKS, Math.floor(dist / LINK_GAP));
      // Slack when coming back empty, taut when it holds someone.
      const sag = h.hit ? 0 : h.back ? 26 : 8;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / Math.max(1, n);
        const l = this.links[k]!;
        const sy = Math.sin(t * Math.PI) * sag;
        const nt = (k + 1.5) / Math.max(1, n);
        const ny = Math.sin(nt * Math.PI) * sag;
        l.setVisible(true).setPosition(lerp(mRoot.x, tip.x, t), lerp(mRoot.y, tip.y, t) + sy)
          .setRotation(ang + Math.atan2(ny - sy, dist / Math.max(1, n)) + (h.hit ? Math.sin(time * 40 + k) * 0.05 : 0));
      }
      this.fly.setPosition(tip.x, tip.y).setRotation(Math.atan2(tip.y - mRoot.y, tip.x - mRoot.x));
      this.claw(this.fly, h.hit ? 0 : h.back ? 0.25 : 0.95);
      if (h.hit && !this.hadHit) this.burst(tip.x, tip.y, 10, 320, 0xffe080);
      if (h.hit && Math.random() < 0.4) this.puff('spark', tip.x, tip.y, { vx: (Math.random() - 0.5) * 200, vy: -100, g: 300, life: 0.4, s0: 0.3, s1: 0.1, add: true, tint: 0xffd070 });
      this.hadHit = h.hit;
    } else this.hadHit = false;

    // --- The stomp's shockwave on the floor.
    if (this.wave >= 0) {
      this.wave += dt / 0.45;
      const r = smooth(this.wave) * 2.75 * T;
      const a = 1 - this.wave;
      this.under.lineStyle(18 * a + 4, 0xffe9a0, 0.55 * a).strokeCircle(0, FOOT_Y, r);
      this.under.lineStyle(6, 0xffffff, 0.8 * a).strokeCircle(0, FOOT_Y, r * 0.96);
      this.under.fillStyle(0xffd060, 0.18 * a).fillCircle(0, FOOT_Y, r);
      if (this.wave >= 1) this.wave = -1;
    }
    // The fade when it's gone.
    this.fade = !b.visible ? 0 : 1;
  }

  /** The stomp lands: a shockwave, a ring of dust, debris, sparks from its feet. */
  private landed(time: number): void {
    this.slam = 1;
    this.wave = 0;
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      this.puff('smoke', Math.cos(a) * 60, FOOT_Y + Math.sin(a) * 40, {
        vx: Math.cos(a) * 340, vy: Math.sin(a) * 240, drag: 3.2, life: 0.9, s0: 0.6, s1: 1.4, alpha: 0.7, tint: 0xd8c8a8, world: true,
      });
    }
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI * (0.15 + Math.random() * 0.7);
      this.puff('bg_debris', (Math.random() - 0.5) * 160, -10, { vx: Math.cos(a) * 260, vy: Math.sin(a) * 420, g: 1300, life: 0.8, s0: 1, s1: 0.8, alpha: 1, spin: 12, world: true });
    }
    for (const f of this.feet) this.burst(f.x - this.root.x, f.y - this.root.y, 6, 300, 0xfff0b0);
    void time;
  }
}
