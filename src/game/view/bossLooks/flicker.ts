// Flicker's rig: a glitching crystal wraith. Red and blue ghosts of it never quite line up, slices of its hull slip
// sideways, a scan band runs down it, static crackles off it and afterimages trail it. Its emitter claw winds up and
// fires at the cadet; hurt, it flickers out (a faint shimmer of static that keeps moving); calling its bolts home
// it raises its arms in a vortex, tethers reaching out to them, and the first one back heals it with a pulse.
import Phaser from 'phaser';
import type { BossState, World } from '../../../core/world';
import { FL_ARM, FL_TORSO } from '../../art/bossArt/flicker';
import { BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth, T } from './look';

const CHEST = -200;
const HEAD_Y = -282;
const SHOULDER = { x: 64, y: -240 };
const ICE = 0xc9f7ff;
const PINK = 0xff3fa4;
const RED = 0xff3040;
const BLUE = 0x3a7bff;
const SLICES = 3;
/** The tail's shards: where each hangs (from the root), its texture, its lean. */
const TAIL: { x: number; y: number; key: string; r: number }[] = [
  { x: -30, y: -118, key: 'bfl_shard1', r: 0.3 }, { x: 30, y: -118, key: 'bfl_shard1', r: -0.3 },
  { x: 0, y: -100, key: 'bfl_shard1', r: 0 }, { x: -20, y: -60, key: 'bfl_shard2', r: 0.18 },
  { x: 20, y: -60, key: 'bfl_shard2', r: -0.18 },
];

interface Arm {
  upper: Img;
  fore: Img;
  hand: Img;
  d: number;
}

/** Half the torso's width at height y (from its pivot), from its outline. */
function torsoHalf(y: number): number {
  let best = 0;
  const n = FL_TORSO.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = FL_TORSO[i]!;
    const [bx, by] = FL_TORSO[(i + 1) % n]!;
    if ((ay - y) * (by - y) > 0 || ay === by) continue;
    const x = ax + ((y - ay) / (by - ay)) * (bx - ax);
    best = Math.max(best, Math.abs(x));
  }
  return best;
}

export class FlickerLook extends BossLook {
  private body!: Box;
  private halo!: Img;
  private haloGlow!: Img;
  private aura!: Img;
  private corrupt: Img[] = [];
  private ghosts: Img[] = [];
  private torso!: Img;
  private slices: Img[] = [];
  private heart!: Img;
  private heartGlow!: Img;
  private head!: Img;
  private visor!: Img;
  private visorGlow!: Img;
  private pauldrons: Img[] = [];
  private tail: Img[] = [];
  private tailGlow!: Img;
  private front!: Arm;
  private rear!: Arm;
  private emitGlow!: Img;
  private hex!: Img;
  private face = 1;
  private lastX = 0;
  private lastY = 0;
  private vx = 0;
  private vy = 0;
  private lastAct = '';
  private prevHp = -1;
  private heal = 0;
  private kick = 0;
  /** A glitch burst: seconds left, and when the next one comes. */
  private glitch = 0;
  private nextGlitch = 1;
  private scan = 0;
  private trailT = 0;
  /** Coming back from a flicker: a scan down it (1 to 0). */
  private remat = 0;
  private haloA = 0;
  private aim = 0;
  private popped = false;

  protected build(): void {
    this.body = this.box();
    this.aura = this.glow(this.body, ICE, 3, 'bfl_glow').setPosition(0, CHEST - 20).setAlpha(0.25);
    this.haloGlow = this.glow(this.body, ICE, 1.3, 'bfl_glow').setPosition(0, HEAD_Y - 12).setAlpha(0.5);
    this.halo = this.part('bfl_halo', this.body, false).setPosition(0, HEAD_Y - 10).setScale(1).setTint(ICE);
    this.rear = this.makeArm(-1);
    for (const k of TAIL) this.tail.push(this.part(k.key, this.body).setPosition(k.x, k.y).setRotation(k.r));
    this.tailGlow = this.glow(this.body, PINK, 0.5, 'bfl_glow');
    for (const [key, col] of [['bfl_torso', RED], ['bfl_torso', BLUE], ['bfl_head', RED], ['bfl_head', BLUE]] as const) {
      this.ghosts.push(this.part(key, this.body, false).setTint(col).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.5));
    }
    for (const s of [-1, 1]) this.pauldrons.push(this.part('bfl_pauldron', this.body).setPosition(s * 70, -250).setFlipX(s < 0));
    this.torso = this.part('bfl_torso', this.body).setPosition(0, CHEST);
    this.corrupt.push(this.part('bfl_torso', this.body, false).setTint(0xff4aa8).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false));
    this.heartGlow = this.glow(this.body, PINK, 0.7, 'bfl_glow').setPosition(0, CHEST - 5);
    this.heart = this.part('bfl_heart', this.body, false).setPosition(0, CHEST - 5);
    this.head = this.part('bfl_head', this.body).setPosition(0, HEAD_Y);
    // Enraged, a pink corruption glowing through its hull and helm (its own rage look: no blush).
    this.corrupt.push(this.part('bfl_head', this.body, false).setTint(0xff4aa8).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false));
    this.blush = false;
    this.visorGlow = this.glow(this.body, PINK, 0.5, 'bfl_glow').setPosition(0, HEAD_Y + 2);
    this.visor = this.part('bfl_visor', this.body, false).setPosition(0, HEAD_Y + 3).setTint(PINK);
    // Pauldrons over the arms' tops.
    for (const p of this.pauldrons) this.body.bringToTop(p);
    this.front = this.makeArm(1);
    this.emitGlow = this.glow(this.body, PINK, 0.4, 'bfl_glow');
    this.hex = this.part('bfl_hexring', this.body, false).setTint(PINK).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    for (let k = 0; k < SLICES; k++) this.slices.push(this.part('bfl_torso', this.body, false).setVisible(false));
  }

  private makeArm(side: number): Arm {
    const upper = this.part('bfl_upper', this.body);
    const fore = this.part('bfl_fore', this.body);
    const hand = this.part('bfl_hand', this.body);
    if (side < 0) for (const i of [upper, fore, hand]) i.setScale(0.85);
    return { upper, fore, hand, d: Math.PI / 2 };
  }

  /** Poses an arm along direction d (radians, 0 = forward), bent by `bend`, with a gap at each joint (it floats). */
  private poseArm(arm: Arm, sx: number, sy: number, d: number, bend: number, handD: number, s: number): { x: number; y: number } {
    const L1 = FL_ARM.upper * s;
    const L2 = FL_ARM.fore * s;
    const gap = 6;
    arm.upper.setPosition(sx, sy).setRotation(d - Math.PI / 2);
    const ex = sx + Math.cos(d) * (L1 + gap);
    const ey = sy + Math.sin(d) * (L1 + gap);
    const d2 = d + bend;
    arm.fore.setPosition(ex, ey).setRotation(d2 - Math.PI / 2);
    const wx = ex + Math.cos(d2) * (L2 + gap);
    const wy = ey + Math.sin(d2) * (L2 + gap);
    arm.hand.setPosition(wx, wy).setRotation(handD);
    // The emitter's lens, 26 px along the hand.
    return { x: wx + Math.cos(handD) * 37 * s, y: wy + Math.sin(handD) * 37 * s };
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const p = w.player;
    if (dt > 0) {
      this.vx = lerp(this.vx, (this.root.x - this.lastX) / dt, Math.min(1, dt * 8));
      this.vy = lerp(this.vy, (this.root.y - this.lastY) / dt, Math.min(1, dt * 8));
    }
    this.lastX = this.root.x;
    this.lastY = this.root.y;
    const act = b.action;
    const rage = b.enraged && !b.dead;
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;
    if (this.prevHp < 0) this.prevHp = b.hp;

    // Facing the cadet (it mirrors).
    const goal = Math.abs(p.x - b.x) > 0.3 ? (p.x > b.x ? 1 : -1) : Math.sign(this.face || 1);
    this.face = lerp(this.face, goal, Math.min(1, dt * 10));
    const face = Math.abs(this.face) < 0.15 ? Math.sign(this.face || 1) * 0.15 : this.face;

    // --- Moments: the bolt let go, the flicker out and back, the heal.
    const released = this.lastAct === 'throw' && act !== 'throw' && !b.dead;
    if (released) this.kick = 1;
    this.kick = Math.max(0, this.kick - dt * 5);
    if (this.began(b, 'flick')) {
      // It shatters into pixels (left in the world: the rig itself has all but gone).
      for (let k = 0; k < 26; k++) {
        const a = Math.random() * Math.PI * 2;
        const v = 120 + Math.random() * 360;
        this.puff('bfl_pix', (Math.random() - 0.5) * 120, CHEST + (Math.random() - 0.5) * 200, {
          vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3, life: 0.5 + Math.random() * 0.3, s0: 1 + Math.random(), s1: 0.3, alpha: 1, add: true,
          tint: [ICE, PINK, 0xffffff][k % 3], rot: 0, world: true,
        });
      }
    }
    if (this.lastAct === 'flick' && act !== 'flick' && !b.dead) {
      this.remat = 1;
      for (let k = 0; k < 18; k++) {
        const a = Math.random() * Math.PI * 2;
        this.puff('bfl_pix', Math.cos(a) * 160, CHEST + Math.sin(a) * 160, { vx: -Math.cos(a) * 480, vy: -Math.sin(a) * 480, life: 0.3, s0: 1.2, s1: 0.4, alpha: 1, add: true, tint: k % 2 ? ICE : PINK, rot: 0, world: true });
      }
    }
    this.remat = Math.max(0, this.remat - dt * 3);
    if (b.hp > this.prevHp && !b.dead) {
      this.heal = 1;
      for (let k = 0; k < 10; k++) {
        this.puff('bfl_plus', (Math.random() - 0.5) * 160, CHEST + (Math.random() - 0.3) * 150, { vy: -90 - Math.random() * 60, life: 0.9, s0: 0.5, s1: 0.2, alpha: 1, add: true, tint: 0x9cffe4, rot: 0 });
      }
    }
    this.prevHp = b.hp;
    this.heal = Math.max(0, this.heal - dt * 1.4);

    // --- Glitch bursts: now and then (often enraged, constantly as it dies).
    this.nextGlitch -= dt;
    if (this.nextGlitch <= 0) {
      this.glitch = 0.07 + Math.random() * 0.14;
      this.nextGlitch = rage ? 0.15 + Math.random() * 0.45 : 0.6 + Math.random() * 1.4;
    }
    this.glitch = Math.max(0, this.glitch - dt);
    const glitching = this.glitch > 0 || act === 'flick' || (b.dead && dk < 0.6) || this.remat > 0;
    const jit = glitching ? (rage || b.dead ? 14 : 9) : 0;

    // --- Death: a CRT switching off. Glitching apart, then squashed to a bright line, then a dot, then gone.
    const squash = smooth((dk - 0.5) / 0.28);
    const shrink = smooth((dk - 0.78) / 0.18);
    if (b.dead) {
      if (Math.random() < 0.6) this.puff('bfl_pix', (Math.random() - 0.5) * 200, CHEST + (Math.random() - 0.5) * 220 * (1 - squash), { vx: (Math.random() - 0.5) * 300, vy: (Math.random() - 0.5) * 120, drag: 2, life: 0.4, s0: 1.2, s1: 0.3, alpha: 1, add: true, tint: Math.random() < 0.5 ? ICE : PINK, rot: 0, world: true });
      if (dk > 0.95 && !this.popped) {
        this.popped = true;
        this.burst(0, CHEST, 20, 520, ICE);
        this.burst(0, CHEST, 12, 360, PINK);
      }
    }

    // --- The body: a hover, a lean into its drift, the jitter of a glitch.
    const bob = Math.sin(time * 2.3) * 8;
    const lean = Math.max(-1, Math.min(1, this.vx / 240));
    const jx = jit ? (Math.random() - 0.5) * jit : 0;
    const raise = act === 'recall' ? smooth(this.inAction(time) / 0.3) : 0;
    const bx = lean * 8 + jx;
    const by = bob - raise * 12;
    const sxS = face * (1 + squash * 0.35) * (1 - shrink);
    const syS = 1 - squash * 0.97;
    // Squashed towards its chest, not its feet.
    this.body.setPosition(bx, by + CHEST * (1 - syS)).setScale(sxS, syS).setRotation(lean * 0.09);
    this.shadow.setPosition(bx, 0).setScale(1.9, 0.9).setAlpha(0.4 * (1 - dk));

    // --- Flickered out: only a faint shimmer, crackling.
    if (act === 'flick') {
      this.fade = 0.1 + Math.random() * 0.06 + (Math.random() < 0.08 ? 0.15 : 0);
      if (Math.random() < 0.7) {
        this.puff('bfl_pix', bx + (Math.random() - 0.5) * 150, CHEST + (Math.random() - 0.5) * 230, { life: 0.08 + Math.random() * 0.08, s0: 0.6 + Math.random() * 1.2, s1: 0.6, alpha: 0.55, add: true, tint: Math.random() < 0.3 ? PINK : ICE, rot: 0, world: true });
      }
    }

    // --- Ghosts: red and blue copies never quite on it, far off in a glitch.
    const off = (glitching ? 10 + Math.random() * 10 : 5 + Math.sin(time * 3) * 2) * (rage ? 1.6 : 1);
    const gy = glitching ? (Math.random() - 0.5) * 6 : 0;
    const [gtR, gtB, ghR, ghB] = this.ghosts as [Img, Img, Img, Img];
    gtR.setPosition(-off, CHEST + gy).setAlpha(0.5);
    gtB.setPosition(off, CHEST - gy).setAlpha(0.5);
    ghR.setPosition(-off, HEAD_Y + gy).setAlpha(0.5);
    ghB.setPosition(off, HEAD_Y - gy).setAlpha(0.5);
    this.torso.setPosition(0, CHEST);
    const [ct, ch] = this.corrupt as [Img, Img];
    const cor = rage ? Math.min(1, 0.6 + 0.3 * Math.sin(time * 9) + (glitching ? 0.3 : 0)) : 0;
    ct.setVisible(cor > 0).setPosition((glitching ? (Math.random() - 0.5) * 8 : 0), CHEST).setAlpha(cor);
    this.head.setPosition(Math.sin(time * 1.7) * 2, HEAD_Y + Math.sin(time * 2.3 + 1) * 3 - raise * 6);

    // --- Slices of the hull slipping sideways in a glitch.
    for (let k = 0; k < SLICES; k++) {
      const sl = this.slices[k]!;
      if (!glitching || Math.random() < 0.2) {
        sl.setVisible(false);
        continue;
      }
      const y = Math.floor(Math.random() * 170);
      const h = 8 + Math.floor(Math.random() * 22);
      sl.setVisible(true).setCrop(0, y, 176, h).setPosition((Math.random() - 0.5) * 2 * (16 + jit), CHEST)
        .setTint(Math.random() < (rage ? 0.6 : 0.25) ? PINK : Math.random() < 0.5 ? 0xffffff : ICE);
    }

    // --- Halo: turning in glitchy steps.
    this.haloA += dt * (rage ? 1.6 : 0.6);
    const step = Math.floor(this.haloA * 5) / 5;
    ch.setVisible(cor > 0).setPosition(this.head.x, this.head.y).setAlpha(cor);
    this.halo.setRotation(step + (glitching ? (Math.random() - 0.5) * 0.4 : 0)).setTint(rage && Math.sin(time * 11) > 0 ? PINK : ICE)
      .setPosition(this.head.x, HEAD_Y - 14 - raise * 10).setScale(0.95 + raise * 0.15 + this.heal * 0.15).setAlpha(1 - dk * 0.5);
    this.haloGlow.setPosition(this.head.x, HEAD_Y - 14 - raise * 10).setTint(this.halo.tintTopLeft).setScale(1.25 + raise * 0.3).setAlpha((0.4 + Math.sin(time * 4) * 0.1) * (1 - dk));
    this.aura.setTint(rage ? PINK : ICE).setScale(2.8 + Math.sin(time * 2) * 0.2 + this.heal).setAlpha((0.16 + (glitching ? 0.1 : 0) + this.heal * 0.3) * (1 - dk));

    // --- Heart and visor: pink, flaring when it fires and heals; deep and fast enraged; dying out.
    const pulse = 0.5 + 0.5 * Math.sin(time * (rage ? 10 : 3.5));
    const throwK = act === 'throw' ? clamp01(1 - b.timer / 0.3) : 0;
    const heartCol = this.heal > 0.2 ? 0xb8fff0 : rage ? 0xff1e8c : PINK;
    this.heart.setTint(heartCol).setScale(1 + pulse * 0.08 + this.heal * 0.4);
    this.heartGlow.setTint(heartCol).setScale(0.7 + pulse * 0.25 + this.heal * 1.2 + throwK * 0.3).setAlpha(0.8 * (1 - dk));
    const visorCol = this.kick > 0.5 ? 0xffffff : rage ? 0xff1e8c : PINK;
    this.visor.setTint(visorCol).setPosition(this.head.x, this.head.y + 3).setAlpha(b.dead ? 0.4 : 1).setScale(1, 1 + throwK * 0.3);
    this.visorGlow.setTint(visorCol).setPosition(this.head.x, this.head.y + 2).setScale(0.55 + pulse * 0.15 + throwK * 0.4 + this.kick * 0.4).setAlpha(0.85 * (1 - dk));

    // --- The tail: loose shards swaying, trailing behind it, rattling in a glitch.
    for (let k = 0; k < TAIL.length; k++) {
      const t = TAIL[k]!;
      const sway = Math.sin(time * 2.6 + k * 1.3) * 0.12;
      const drift = Math.sin(time * 2 + k) * 4 + (k > 2 ? 6 : 0) * Math.sin(time * 1.4 + k);
      this.tail[k]!.setPosition(t.x - lean * (8 + k * 5) * Math.sign(face) + (glitching ? (Math.random() - 0.5) * 8 : 0), t.y + drift + dk * 20)
        .setRotation(t.r + sway - lean * 0.3 * Math.sign(face));
    }
    this.tailGlow.setPosition(0, -100).setScale(0.6 + pulse * 0.2).setAlpha(0.6 * (1 - dk)).setTint(rage ? PINK : ICE);

    // --- Arms. The emitter aims at the cadet; it winds up to fire and kicks back; both rise to call bolts home.
    const tx = ((p.x - b.x) * T - bx) / face;
    const ty = (p.y - b.y) * T + FOOT_Y - 30 - this.body.y;
    const aimD = Math.atan2(ty - SHOULDER.y, Math.max(10, tx - SHOULDER.x));
    const near = Math.hypot(p.x - b.x, p.y - b.y) < 9;
    let goalD = near ? lerp(1.15, aimD, 0.45) : 1.25;
    let handD = goalD - 0.25;
    let bend = -0.35;
    if (act === 'throw') {
      const wind = throwK < 0.75 ? smooth(throwK / 0.75) : 1 - smooth((throwK - 0.75) / 0.25);
      goalD = aimD - wind * 0.9;
      handD = aimD - wind * 0.4;
      bend = -0.25 - wind * 0.6;
    }
    if (this.kick > 0) {
      goalD = aimD - this.kick * 0.25;
      handD = aimD - this.kick * 0.5;
      bend = -0.1;
    }
    if (act === 'recall') {
      goalD = -1.15 + Math.sin(time * 8) * 0.05;
      handD = -1.5;
      bend = -0.3;
    }
    if (b.dead) {
      goalD = 1.5;
      handD = 1.7;
    }
    this.aim = lerp(this.aim, goalD, Math.min(1, dt * (act === 'throw' || this.kick > 0 ? 22 : 7)));
    this.front.d = lerp(this.front.d, handD, Math.min(1, dt * 14));
    const sway = Math.sin(time * 2.3) * 0.05;
    const lens = this.poseArm(this.front, SHOULDER.x, SHOULDER.y + Math.sin(time * 2.3) * 2, this.aim + sway, bend, this.front.d + sway, 1);
    const rearD = act === 'recall' ? -2.0 + Math.sin(time * 8 + 1) * 0.05 : b.dead ? 1.8 : 1.75 + Math.sin(time * 2.1) * 0.08 + lean * 0.2;
    this.rear.d = lerp(this.rear.d, rearD, Math.min(1, dt * 7));
    const rearHand = act === 'recall' ? -1.6 : this.rear.d + 0.3;
    const rearLens = this.poseArm(this.rear, -SHOULDER.x, SHOULDER.y, this.rear.d, act === 'recall' ? 0.3 : 0.25, rearHand, 0.85);
    this.rear.hand.setFlipY(true);

    // --- The emitter: charging on the wind-up (a spinning hex, sparks pulled in), a flash when it lets go.
    const charge = act === 'throw' ? throwK : 0;
    this.emitGlow.setPosition(lens.x, lens.y).setTint(this.kick > 0.6 ? 0xffffff : rage ? 0xff1e8c : PINK)
      .setScale(0.3 + charge * 0.6 + this.kick * 1.1 + pulse * 0.08).setAlpha(clamp01(0.5 + charge + this.kick) * (1 - dk));
    this.hex.setVisible(charge > 0.05 || this.kick > 0.05).setPosition(lens.x, lens.y)
      .setRotation(time * 9).setScale(charge > 0 ? lerp(1.1, 0.35, charge) : 0.35 + (1 - this.kick) * 1.4).setAlpha(charge > 0 ? charge : this.kick);
    const toRoot = (x: number, y: number) => ({ x: bx + x * this.body.scaleX, y: this.body.y + y * this.body.scaleY });
    if (charge > 0.1 && Math.random() < 0.7) {
      const a = Math.random() * Math.PI * 2;
      const L = toRoot(lens.x, lens.y);
      this.puff('spark', L.x + Math.cos(a) * 60, L.y + Math.sin(a) * 60, { vx: -Math.cos(a) * 300, vy: -Math.sin(a) * 300, life: 0.18, s0: 0.45, s1: 0.1, alpha: 1, add: true, tint: Math.random() < 0.5 ? PINK : ICE });
    }
    if (released) {
      const L = toRoot(lens.x, lens.y);
      this.burst(L.x, L.y, 12, 380, PINK);
      this.puff('bfl_glow', L.x, L.y, { life: 0.22, s0: 0.5, s1: 1.4, alpha: 1, add: true, tint: 0xffffff });
    }

    // --- Recall: a vortex round it, tethers reaching out to every bolt flying home.
    const g = this.gfx;
    if (act === 'recall') {
      const k = clamp01(this.inAction(time) / 1.2);
      const c = toRoot(0, CHEST);
      for (let arm = 0; arm < 4; arm++) {
        for (const [lw, col, al] of [[9, arm % 2 ? PINK : ICE, 0.2], [3, arm % 2 ? PINK : ICE, 0.85]] as const) {
          g.lineStyle(lw, col, al * hump(k));
          g.beginPath();
          for (let i = 0; i <= 18; i++) {
            const t = i / 18;
            const a = arm * (Math.PI / 2) + t * 3.2 - time * 9;
            const r = 40 + t * 150;
            const x = c.x + Math.cos(a) * r;
            const y = c.y + Math.sin(a) * r * 0.75;
            if (i) g.lineTo(x, y);
            else g.moveTo(x, y);
          }
          g.strokePath();
        }
      }
      const hands = [toRoot(lens.x, lens.y), toRoot(rearLens.x, rearLens.y)];
      let n = 0;
      for (const pr of w.projectiles) {
        if (!pr.back) continue;
        const ex = (pr.x - b.x) * T;
        const ey = (pr.y - b.y) * T + FOOT_Y - 30;
        const h = hands[n++ % 2]!;
        const flick = 0.5 + 0.5 * Math.sin(time * 40 + n);
        g.lineStyle(6, PINK, 0.18 * flick).lineBetween(h.x, h.y, ex, ey);
        g.lineStyle(2, 0xffc0e0, 0.7 * flick).lineBetween(h.x, h.y, ex, ey);
      }
      if (Math.random() < 0.8) {
        const a = Math.random() * Math.PI * 2;
        this.puff('bfl_pix', c.x + Math.cos(a) * 220, c.y + Math.sin(a) * 170, { vx: -Math.cos(a) * 600, vy: -Math.sin(a) * 460, life: 0.35, s0: 0.9, s1: 0.3, alpha: 1, add: true, tint: Math.random() < 0.5 ? PINK : ICE, rot: 0 });
      }
      for (const h of hands) this.puff('spark', h.x, h.y, { vx: (Math.random() - 0.5) * 100, vy: -80, life: 0.25, s0: 0.5, s1: 0.1, add: true, tint: PINK });
    }

    // --- Healing: rings of light rolling out from its heart.
    if (this.heal > 0) {
      const c = toRoot(0, CHEST - 5);
      for (const d of [0, 0.3]) {
        const k = clamp01(1 - this.heal - d);
        if (k <= 0) continue;
        g.lineStyle(10 * (1 - k) + 2, 0x9cffe4, 0.6 * (1 - k)).strokeCircle(c.x, c.y, 30 + k * 170);
        g.lineStyle(3, 0xffffff, 0.8 * (1 - k)).strokeCircle(c.x, c.y, 28 + k * 166);
      }
    }

    // --- The scan band running down the hull (and fast on the way back from a flicker).
    this.scan = (this.scan + dt / (this.remat > 0 ? 0.33 : 1.8)) % 1;
    const sy = lerp(-74, 108, this.remat > 0 ? 1 - this.remat : this.scan);
    const half = torsoHalf(sy) * 0.92;
    if (half > 4 && !b.dead) {
      const a = toRoot(-half, CHEST + sy);
      const c2 = toRoot(half, CHEST + sy);
      const al = this.remat > 0 ? 1 : 0.55;
      g.lineStyle(9, ICE, 0.22 * al).lineBetween(a.x, a.y, c2.x, c2.y);
      g.lineStyle(2.5, 0xffffff, 0.75 * al).lineBetween(a.x, a.y, c2.x, c2.y);
    }

    // --- Static: little bars crackling round it in a glitch.
    if (glitching && act !== 'flick') {
      for (let k = 0; k < (rage ? 9 : 5); k++) {
        const x = bx + (Math.random() - 0.5) * 220;
        const y = this.body.y + CHEST + (Math.random() - 0.5) * 260 * syS;
        g.fillStyle(Math.random() < (rage ? 0.6 : 0.3) ? PINK : Math.random() < 0.5 ? 0xffffff : ICE, 0.75).fillRect(x, y, 6 + Math.random() * 26, 2 + Math.random() * 4);
      }
    }

    // --- Afterimages as it drifts.
    this.trailT -= dt;
    if (this.trailT <= 0 && Math.hypot(this.vx, this.vy) > 40 && act !== 'flick' && !b.dead) {
      this.trailT = 0.09;
      this.puff('bfl_torso', bx, this.body.y + CHEST + 18, { life: 0.35, s0: 1, s1: 1, alpha: 0.3, add: true, tint: rage ? PINK : 0x5ad8ff, rot: lean * 0.09, world: true });
      this.puff('bfl_head', bx, this.body.y + HEAD_Y + 12, { life: 0.35, s0: 1, s1: 1, alpha: 0.3, add: true, tint: rage ? PINK : 0x5ad8ff, rot: 0, world: true });
    }

    // --- The CRT line as it dies.
    if (b.dead && squash > 0) {
      const c = toRoot(0, CHEST);
      const wLine = 200 * (1 + squash * 0.3) * (1 - shrink) + 6;
      g.fillStyle(ICE, 0.35 * (1 - shrink * 0.5)).fillRect(c.x - wLine / 2 - 10, c.y - 10, wLine + 20, 20);
      g.fillStyle(0xffffff, 0.95).fillRect(c.x - wLine / 2, c.y - 3, wLine, 6);
      if (shrink > 0) g.fillStyle(0xffffff, 1).fillCircle(c.x, c.y, 10 * (1 - shrink) + 4);
    }
    this.lastAct = act;
  }
}
