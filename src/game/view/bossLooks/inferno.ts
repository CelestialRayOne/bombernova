// The Inferno Core's rig: a reactor on caterpillar tracks (wheels turning, cleats running as it rolls), its molten core
// churning in an iron cage, bombs riding a conveyor from the hopper to the kicker. The scatter: its three mortar tubes
// fire in turn, recoiling with muzzle fire and smoke, bombs flying up off the screen. The kick: the great leg draws
// back while a bomb is forged red-hot at its toe, then kicks it at the cadet. Its detonator antenna sparks and pings
// its remote bombs. Enraged the core goes white-hot and fire pours out of its cage.
import Phaser from 'phaser';
import type { BossState, World } from '../../../core/world';
import { IC_LEG, IC_TRACK } from '../../art/bossArt/inferno';
import { BossLook, type Box, clamp01, hump, type Img, lerp, smooth } from './look';

const CORE_Y = -186;
const CHASSIS_Y = -56;
const TRACK_CY = -34;
const TUBES = [{ x: -64, y: -276, a: -0.36 }, { x: 0, y: -284, a: 0 }, { x: 64, y: -276, a: 0.36 }];
const TUBE_LEN = 80;
const HIP = { x: 108, y: -150 };
/** The ankle's rest spot, its sole on the floor. */
const REST = { x: 164, y: -62 };
const BELT = { x0: -60, x1: 60, y: -86 };
const ANTENNA = { x: -140, y: -112 };
const STACKS = [{ x: 84, y: -214, a: 0.1 }, { x: 114, y: -196, a: 0.22 }];
const SHOTS = 10;
const SHOT_GAP = 0.06;

const FIRE = 0xff5a1a;
const GOLD = 0xffd23a;
const ORANGE = 0xff9a3a;

/** Two-bone IK: the knee between hip and ankle (bend picks the side). */
function knee(hx: number, hy: number, fx: number, fy: number, bend: number): { x: number; y: number } {
  const L1 = IC_LEG.thigh;
  const L2 = IC_LEG.shin;
  const dx = fx - hx;
  const dy = fy - hy;
  const d = Math.max(Math.abs(L1 - L2) + 1, Math.min(L1 + L2 - 0.5, Math.hypot(dx, dy)));
  const a = Math.atan2(dy, dx);
  const A = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  return { x: hx + Math.cos(a + bend * A) * L1, y: hy + Math.sin(a + bend * A) * L1 };
}

export class InfernoLook extends BossLook {
  private back!: Box;
  private body!: Box;
  private heat!: Img;
  private hopper!: Img;
  private stacks: Img[] = [];
  private steamT = 0;
  private antenna!: Img;
  private bulb!: Img;
  private tracks!: Img;
  private treadGfx!: Phaser.GameObjects.Graphics;
  private wheels: Img[] = [];
  private chassis!: Img;
  private belt: Img[] = [];
  private chamber!: Img;
  private coreGlow!: Img;
  private core!: Img;
  private swirl!: Img;
  private cage!: Img;
  private cageHeat!: Img;
  private tubes: Img[] = [];
  private flashes: Img[] = [];
  private recoil = [0, 0, 0];
  private hip!: Img;
  private thigh!: Img;
  private shin!: Img;
  private boot!: Img;
  private forge!: Img;
  private forgeGlow!: Img;
  private face = 1;
  private faceGoal = 1;
  private lastX = 0;
  private lastY = 0;
  private vx = 0;
  private vy = 0;
  private tread = 0;
  private beltT = 0;
  private castT = 9;
  private shots = SHOTS;
  private kickT = 9;
  private kickDir = 1;
  private prevKick = false;
  private ankle = { x: REST.x, y: REST.y };
  private bootA = 0;
  private pulse = 0;
  private fireT = 0;
  private smokeT = 0;
  private pingT = 0;
  private spark = 0;
  private remotes = new Map<number, number>();
  private sag = 0;
  private boom = false;

  protected build(): void {
    const s = this.scene;
    this.blush = false;
    this.back = this.box();
    this.heat = this.glow(this.back, FIRE, 3.2, 'bin_glow').setPosition(0, CORE_Y).setAlpha(0.2);
    this.antenna = this.part('bin_antenna', this.back).setPosition(ANTENNA.x, ANTENNA.y);
    this.bulb = this.glow(this.back, 0xff3030, 0.4, 'bin_glow');
    this.hopper = this.part('bin_hopper', this.back).setPosition(-92, -236).setRotation(-0.12);
    for (const st of STACKS) this.stacks.push(this.part('bin_stack', this.back).setPosition(st.x, st.y).setRotation(st.a));
    this.body = this.box();
    for (const t of TUBES) {
      this.flashes.push(this.part('bin_flash', this.body, false).setBlendMode(Phaser.BlendModes.ADD).setVisible(false));
      this.tubes.push(this.part('bin_tube', this.body).setPosition(t.x, t.y).setRotation(t.a));
    }
    this.chamber = this.part('bin_chamber', this.body).setPosition(0, CORE_Y);
    this.coreGlow = this.glow(this.body, ORANGE, 1.4, 'bin_glow').setPosition(0, CORE_Y);
    this.core = this.part('bin_core', this.body, false).setPosition(0, CORE_Y);
    this.swirl = this.part('bin_swirl', this.body, false).setPosition(0, CORE_Y).setBlendMode(Phaser.BlendModes.ADD);
    this.cage = this.part('bin_cage', this.body).setPosition(0, CORE_Y);
    this.cageHeat = this.glow(this.body, FIRE, 1.8, 'bin_glow').setPosition(0, CORE_Y).setAlpha(0);
    this.chassis = this.part('bin_chassis', this.body).setPosition(0, CHASSIS_Y);
    for (let k = 0; k < 3; k++) this.belt.push(this.part('bin_bomb', this.body).setScale(0.62));
    this.tracks = this.part('bin_tracks', this.body).setPosition(0, 0);
    this.treadGfx = s.add.graphics();
    this.body.add(this.treadGfx);
    for (let k = 0; k < 6; k++) this.wheels.push(this.part('bin_wheel', this.body).setPosition(-120 + k * 48, TRACK_CY));
    // The kicker leg, in front.
    this.thigh = this.part('bin_thigh', this.body);
    this.shin = this.part('bin_shin', this.body);
    this.body.bringToTop(this.thigh);
    this.boot = this.part('bin_boot', this.body);
    this.hip = this.part('bin_hip', this.body).setPosition(HIP.x, HIP.y);
    this.forgeGlow = this.glow(this.body, ORANGE, 0.6, 'bin_glow').setVisible(false);
    this.forge = this.part('bin_hotBomb', this.body, false).setVisible(false);
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const p = w.players.reduce((a, q) => (!q.dead && Math.hypot(q.x - b.x, q.y - b.y) < Math.hypot(a.x - b.x, a.y - b.y) ? q : a), w.player);
    if (dt > 0) {
      this.vx = lerp(this.vx, (this.root.x - this.lastX) / dt, Math.min(1, dt * 10));
      this.vy = lerp(this.vy, (this.root.y - this.lastY) / dt, Math.min(1, dt * 10));
    }
    this.lastX = this.root.x;
    this.lastY = this.root.y;
    const dx = p.x - b.x;
    const dy = p.y - b.y;
    const kicking = b.action === 'kick';
    if (Math.abs(dx) > 0.4 && !(this.kickT < 0.3)) this.faceGoal = dx > 0 ? 1 : -1;
    this.face = lerp(this.face, this.faceGoal, Math.min(1, dt * 8));
    const face = Math.abs(this.face) < 0.1 ? Math.sign(this.face || 1) * 0.1 : this.face;
    const fs = Math.sign(face);
    const rage = b.enraged && !b.dead;
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;

    // --- The scatter: ten shots from the tubes in turn.
    if (this.began(b, 'cast')) {
      this.castT = 0;
      this.shots = 0;
    }
    this.castT += dt;
    while (this.shots < SHOTS && this.castT >= this.shots * SHOT_GAP) this.fire([1, 0, 2][this.shots % 3]!, fs);
    for (let i = 0; i < 3; i++) this.recoil[i] = Math.max(0, this.recoil[i]! - dt * 7);
    const casting = b.action === 'cast';

    // --- The kick: wind up (k) through the action, then the strike when it lets go.
    if (kicking && this.began(b, 'kick')) this.kickDir = Math.abs(dx) >= Math.abs(dy) ? 1 : dy > 0 ? 2 : 0;
    const k = kicking ? clamp01(1 - b.timer / 0.35) : 0;
    if (!kicking && this.prevKick) this.strike(fs);
    this.prevKick = kicking;
    this.kickT += dt;

    // --- Rolling: the tracks run with its speed, a rumble, snow thrown up behind.
    const speed = Math.hypot(this.vx, this.vy);
    const localV = (Math.abs(this.vx) > Math.abs(this.vy) * 0.5 ? this.vx * fs : speed * 0.6);
    this.tread += localV * dt;
    const rumble = Math.min(1, speed / 150) * Math.sin(time * 40) * 1.2;
    const recoilAll = Math.max(...this.recoil);
    this.sag = lerp(this.sag, b.dead ? 26 * smooth(dk) : 0, Math.min(1, dt * 5));
    const kickLean = kicking ? -smooth(k) * 0.05 : this.kickT < 0.3 ? hump(this.kickT / 0.3) * 0.06 : 0;
    const lean = Math.max(-1, Math.min(1, this.vx / 230)) * 0.03 * fs + kickLean + (b.dead ? smooth(dk) * 0.08 : 0);
    const bodyY = rumble + recoilAll * 5 + this.sag + (casting ? 2 : 0);
    for (const box of [this.body, this.back]) box.setPosition(0, bodyY).setScale(face, 1 - recoilAll * 0.02).setRotation(lean * fs);
    this.tracks.setPosition(0, -bodyY);
    this.wheels.forEach((wh) => wh.setRotation(this.tread / 17).setY(TRACK_CY - bodyY));
    this.drawTread(-bodyY);
    this.shadow.setPosition(0, 2).setScale(3.6, 1.2).setAlpha(0.6);
    if (speed > 40 && Math.random() < 0.35) {
      const sx = -Math.sign(this.vx || 1) * (130 + Math.random() * 20);
      this.puff('smoke', sx, -8, { vx: -this.vx * 0.3 + (Math.random() - 0.5) * 40, vy: -30 - Math.random() * 30, drag: 2, life: 0.7, s0: 0.3, s1: 0.8, alpha: 0.45, tint: 0xe8f4ff, world: true });
    }

    // --- The core: churning, pulsing; flaring as it fires; white-hot enraged; guttering out at death.
    this.pulse += dt * (rage ? 9 : 3.5);
    const flare = Math.max(recoilAll, k * 0.6, this.kickT < 0.2 ? 1 - this.kickT / 0.2 : 0);
    const flick = b.dead ? (Math.random() < 0.4 ? 0.3 : 1) * (1 - dk) : 1;
    const coreS = (1 + Math.sin(this.pulse) * 0.03 + flare * 0.06 + (rage ? 0.05 : 0)) * (b.dead ? 1 - dk * 0.6 : 1);
    this.core.setRotation(time * (rage ? 1.5 : 0.6)).setScale(coreS).setTint(b.dead ? 0x803020 : rage ? 0xffffff : 0xffa860).setAlpha(Math.max(0.15, flick));
    this.swirl.setRotation(-time * (rage ? 2.6 : 1.1)).setScale(coreS * 0.95).setTint(rage ? 0xffffe0 : 0xffd080).setAlpha((rage ? 0.75 : 0.45) * flick);
    this.coreGlow.setTint(rage ? 0xfff0c0 : ORANGE).setScale((1.45 + Math.sin(this.pulse) * 0.08 + flare * 0.3 + (rage ? 0.5 : 0)) * coreS).setAlpha(0.85 * flick);
    this.heat.setTint(rage ? 0xffa040 : FIRE).setScale(3.3 + (rage ? 0.8 : 0) + Math.sin(this.pulse * 0.5) * 0.15).setAlpha(b.dead ? 0.15 * (1 - dk) : rage ? 0.4 : 0.16 + flare * 0.1);
    this.cageHeat.setScale(1.9 + Math.sin(this.pulse) * 0.1).setTint(rage ? 0xff6020 : FIRE).setAlpha(rage ? 0.4 + Math.sin(this.pulse * 1.3) * 0.15 : 0);

    // --- Fire pouring out of the cage enraged; embers rising off it always; heavier smoke as it dies.
    this.fireT -= dt;
    if (this.fireT <= 0) {
      this.fireT = rage ? 0.022 : b.dead ? 0.03 : 0.12;
      const a = -Math.PI / 2 + (Math.random() - 0.5) * (rage ? 3.4 : 1.6);
      const r = 66 + Math.random() * 12;
      const x = Math.cos(a) * r * fs;
      const y = CORE_Y + bodyY + Math.sin(a) * r;
      if (rage || b.dead) {
        this.puff('bin_fire', x, y, { vx: Math.cos(a) * 120 * fs + (Math.random() - 0.5) * 40, vy: Math.sin(a) * 90 - 160, drag: 1.5, life: 0.4 + Math.random() * 0.25, s0: 0.9 + Math.random() * 0.5, s1: 0.25, alpha: 1, rot: (Math.random() - 0.5) * 0.4 });
        if (Math.random() < 0.4) this.puff('bin_flame', x, y, { vx: Math.cos(a) * 100 * fs, vy: -180, drag: 1.5, life: 0.35, s0: 1, s1: 0.4, alpha: 0.8, add: true, tint: GOLD, rot: 0 });
      } else {
        this.puff('spark', x * 0.6, CORE_Y + bodyY - 110, { vx: (Math.random() - 0.5) * 40, vy: -80 - Math.random() * 60, life: 0.9, s0: 0.35, s1: 0.1, alpha: 1, add: true, tint: ORANGE });
      }
    }
    // Flames licking from the tube mouths enraged.
    if (rage && Math.random() < 0.5) {
      const i = Math.floor(Math.random() * 3);
      const m = this.muzzle(i);
      this.puff('bin_fire', m.x * fs, m.y + bodyY, { vx: Math.sin(TUBES[i]!.a) * 60 * fs, vy: -150, drag: 1, life: 0.35, s0: 0.8, s1: 0.25, alpha: 1, rot: TUBES[i]!.a * fs });
    }
    // Its stacks belch smoke (black and fiery enraged, a column as it dies), puffing hard as it fires.
    this.smokeT -= dt;
    if (this.smokeT <= 0) {
      this.smokeT = b.dead ? 0.05 : casting || rage ? 0.07 : 0.2;
      const st = this.stacks[Math.random() < 0.5 ? 0 : 1]!;
      const sx = (st.x + Math.sin(st.rotation) * 124) * fs;
      const sy = st.y - Math.cos(st.rotation) * 124 + bodyY;
      this.puff('smoke', sx, sy, { vx: Math.sin(st.rotation) * 40 * fs - this.vx * 0.3 + (Math.random() - 0.5) * 20, vy: -110 - Math.random() * 50, drag: 1, life: 1.3, s0: 0.35, s1: 1.4, alpha: 0.6, tint: b.dead || rage ? 0x24222a : 0x5a5866, world: true });
      if (rage || casting) this.puff('bin_fire', sx, sy, { vx: Math.sin(st.rotation) * 50 * fs, vy: -170, drag: 1.5, life: 0.3, s0: 0.8, s1: 0.3, alpha: 1, rot: st.rotation * fs });
    }
    this.stacks.forEach((st, i) => st.setScale(1, 1 + (casting ? Math.sin(time * 40 + i) * 0.03 : 0)));
    // The ice melts under it: a glowing wet patch, steam hissing up round its tracks.
    const melt = b.dead ? 1 - dk : 1;
    this.under.fillStyle(0x9ad8f0, 0.35 * melt).fillEllipse(0, -6, 380, 92);
    this.under.fillStyle(rage ? 0xffa040 : 0xff7a2a, (rage ? 0.32 : 0.18) * melt + flare * 0.08).fillEllipse(0, -8, 320, 70);
    this.under.fillStyle(0xffe0a0, (rage ? 0.25 : 0.1) * melt).fillEllipse(0, -10, 180, 34);
    this.steamT -= dt;
    if (this.steamT <= 0 && !b.dead) {
      this.steamT = rage ? 0.08 : 0.2;
      const sx = (Math.random() < 0.5 ? -1 : 1) * (100 + Math.random() * 80);
      this.puff('puff', sx, -6, { vx: (Math.random() - 0.5) * 30, vy: -60 - Math.random() * 40, drag: 1, life: 1, s0: 0.3, s1: 1.1, alpha: 0.5, tint: 0xf4faff, world: true });
    }

    // --- The tubes: recoiling along their axes; muzzle flashes; drooping at death.
    this.tubes.forEach((t, i) => {
      const d = TUBES[i]!;
      const a = d.a + (b.dead ? Math.sign(d.a || 1) * smooth(dk) * 0.4 : 0) + Math.sin(time * 2 + i) * 0.01;
      const r = this.recoil[i]! * 16;
      t.setPosition(d.x - Math.sin(a) * r, d.y + Math.cos(a) * r).setRotation(a);
      const fl = this.flashes[i]!;
      const on = this.recoil[i]! > 0.45;
      fl.setVisible(on && !b.dead);
      if (on) {
        const m = this.muzzle(i);
        const kf = (this.recoil[i]! - 0.45) / 0.55;
        fl.setPosition(m.x, m.y).setRotation(a).setScale(0.6 + kf * 0.7, 0.7 + kf * 0.9).setTint(rage ? 0xffffd0 : GOLD).setAlpha(Math.min(1, kf * 1.6));
      }
    });

    // --- The conveyor: bombs riding from the hopper to the kicker, faster as it winds up a kick.
    this.beltT += dt * (b.dead ? 0 : kicking ? 3 : 0.55);
    this.belt.forEach((bm, i) => {
      const t = (this.beltT * 0.5 + i / 3) % 1;
      bm.setPosition(lerp(BELT.x0, BELT.x1, t), BELT.y - Math.sin(t * Math.PI * 6) * 0.6).setRotation(t * 6).setAlpha(t > 0.92 ? (1 - t) / 0.08 : t < 0.08 ? t / 0.08 : 1);
    });
    this.hopper.setRotation(-0.12 + recoilAll * 0.04 * Math.sin(time * 50));

    // --- The kicker leg: planted; drawn back while the bomb is forged; the kick; recovery.
    let goal = { x: REST.x + Math.sin(time * 2) * 2, y: REST.y };
    let bootGoal = 0;
    const vert = this.kickDir !== 1;
    if (kicking) {
      const wind = smooth(k / 0.85);
      goal = vert ? { x: lerp(REST.x, 120, wind), y: lerp(REST.y, this.kickDir === 2 ? -110 : -150, wind) } : { x: lerp(REST.x, 92, wind), y: lerp(REST.y, -112, wind) };
      bootGoal = -wind * 0.7;
    } else if (this.kickT < 0.4) {
      const t = this.kickT / 0.4;
      const out = t < 0.25 ? smooth(t / 0.25) : 1 - smooth((t - 0.25) / 0.75);
      const hit = vert ? { x: 140, y: this.kickDir === 2 ? -8 : -220 } : { x: 222, y: -90 };
      goal = { x: lerp(REST.x, hit.x, out), y: lerp(REST.y, hit.y, out) };
      bootGoal = out * (vert ? (this.kickDir === 2 ? 0.5 : -1.1) : 0.25);
    }
    if (b.dead) {
      goal = { x: REST.x + 10, y: REST.y + 10 };
      bootGoal = 0.2;
    }
    const fast = kicking || this.kickT < 0.4 ? 26 : 8;
    this.ankle.x = lerp(this.ankle.x, goal.x, Math.min(1, dt * fast));
    this.ankle.y = lerp(this.ankle.y, goal.y, Math.min(1, dt * fast));
    this.bootA = lerp(this.bootA, bootGoal, Math.min(1, dt * fast));
    const hy = HIP.y + (b.dead ? 10 : 0);
    const kn = knee(HIP.x, hy, this.ankle.x, this.ankle.y, -1);
    this.thigh.setPosition(HIP.x, hy).setRotation(Math.atan2(kn.y - hy, kn.x - HIP.x) - Math.PI / 2);
    this.shin.setPosition(kn.x, kn.y).setRotation(Math.atan2(this.ankle.y - kn.y, this.ankle.x - kn.x) - Math.PI / 2);
    this.boot.setPosition(this.ankle.x, this.ankle.y).setRotation(this.bootA).setScale(vert && this.kickDir === 2 && this.kickT < 0.4 ? 1.12 : 1);
    this.hip.setRotation(-this.ankle.x * 0.02);
    // The forge: a bomb glowing at its toe as it winds up (red, then white-hot), gone with the kick.
    const forging = kicking && !vert;
    this.forge.setVisible(forging);
    this.forgeGlow.setVisible(forging);
    if (forging) {
      const g = smooth(k / 0.7);
      const fx = 262;
      const fy = -28;
      this.forge.setPosition(fx, fy).setScale(0.6 + g * 0.6).setTint(g < 0.6 ? 0xff6a30 : 0xffd090).setRotation(time * 4);
      this.forgeGlow.setPosition(fx, fy).setScale(0.7 + g * 0.8 + Math.sin(time * 30) * 0.06).setTint(g < 0.6 ? FIRE : GOLD).setAlpha(0.9);
      if (Math.random() < 0.5) this.puff('spark', fx * fs, fy + bodyY, { vx: (Math.random() - 0.5) * 220, vy: -80 - Math.random() * 160, g: 500, life: 0.4, s0: 0.35, s1: 0.1, alpha: 1, add: true, tint: GOLD });
    }

    // --- The detonator: it pings while its remote bombs are armed, and sparks when one goes off on its signal.
    const top = { x: ANTENNA.x, y: ANTENNA.y - 166 };
    let armed = 0;
    const seen = new Set<number>();
    for (const bm of w.bombs) {
      if (bm.bossRemote === undefined) continue;
      seen.add(bm.id);
      if (w.time >= bm.bossRemote) armed++;
      this.remotes.set(bm.id, bm.fuse);
    }
    for (const [id] of this.remotes) {
      if (!seen.has(id)) {
        this.remotes.delete(id);
        this.signal(top.x * fs, top.y + bodyY);
      }
    }
    this.spark = Math.max(0, this.spark - dt * 3);
    this.pingT -= dt;
    const tx = top.x * fs;
    const ty = top.y + bodyY;
    if (armed > 0 && this.pingT <= 0 && !b.dead) {
      this.pingT = 0.7;
      this.puff('ring', tx, ty, { life: 0.6, s0: 0.15, s1: 0.9, alpha: 0.8, add: true, tint: 0xff4040, rot: 0 });
    }
    const blink = armed > 0 ? Math.floor(time * 8) % 2 : Math.floor(time * 1.5) % 2;
    this.bulb.setPosition(top.x, top.y).setScale(0.35 + blink * 0.15 + this.spark * 0.6).setAlpha(b.dead ? 0 : 0.5 + blink * 0.4 + this.spark * 0.4);
    if (armed > 0 && Math.random() < 0.15) this.arc(tx, ty, tx + (Math.random() - 0.5) * 50, ty + 20 + Math.random() * 30, 0xff8080, 0.7);
    if (this.spark > 0.3) {
      for (let i = 0; i < 2; i++) this.arc(tx, ty, tx + (Math.random() - 0.5) * 160, ty - 40 - Math.random() * 90, 0xffe0e0, this.spark);
    }

    // --- Death: sparks and fire spit from it, the core gutters and bursts; scrap flies.
    if (b.dead) {
      if (Math.random() < 0.55) this.burst((Math.random() - 0.5) * 220, -60 - Math.random() * 240, 3, 260, Math.random() < 0.5 ? GOLD : ORANGE);
      if (Math.random() < 0.3) this.puff('bin_scrap', (Math.random() - 0.5) * 200, -200, { vx: (Math.random() - 0.5) * 360, vy: -260, g: 1200, life: 0.8, s0: 1, s1: 0.8, alpha: 1, spin: 12, world: true });
      if (dk > 0.75 && !this.boom) {
        this.boom = true;
        this.puff('bin_glow', 0, CORE_Y + bodyY, { life: 0.5, s0: 1.5, s1: 5, alpha: 1, add: true, tint: 0xfff0c0 });
        this.puff('shock', 0, CORE_Y + bodyY, { life: 0.5, s0: 0.5, s1: 4, alpha: 0.9, add: true, tint: ORANGE, rot: 0 });
        this.burst(0, CORE_Y + bodyY, 24, 520, GOLD);
      }
    }
  }

  /** Where a tube's mouth is (body px, unmirrored). */
  private muzzle(i: number): { x: number; y: number } {
    const t = this.tubes[i]!;
    return { x: t.x + Math.sin(t.rotation) * TUBE_LEN, y: t.y - Math.cos(t.rotation) * TUBE_LEN };
  }

  /** One mortar shot: the tube kicks, fire and smoke out of its mouth, a bomb flying up off the screen. */
  private fire(i: number, fs: number): void {
    this.shots++;
    this.recoil[i] = 1;
    const m = this.muzzle(i);
    const a = TUBES[i]!.a;
    const x = m.x * fs;
    const y = m.y + this.body.y;
    const ux = Math.sin(a) * fs;
    const uy = -Math.cos(a);
    this.puff('bin_bomb', x, y, { vx: ux * 700, vy: uy * 1300, life: 0.7, s0: 1.1, s1: 0.8, alpha: 1, spin: 10 });
    this.puff('bin_fire', x, y, { vx: ux * 200, vy: uy * 300, drag: 3, life: 0.25, s0: 1.4, s1: 0.4, alpha: 1, rot: a * fs });
    for (let k = 0; k < 3; k++) {
      this.puff('smoke', x + ux * 10, y, { vx: ux * 120 + (Math.random() - 0.5) * 90, vy: uy * 120 - Math.random() * 40, drag: 2.5, life: 0.9, s0: 0.4, s1: 1.3, alpha: 0.6, tint: 0x605860, world: true });
    }
    this.burst(x, y, 5, 260, GOLD);
    this.puff('bin_glow', x, y, { life: 0.15, s0: 0.6, s1: 1.1, alpha: 0.9, add: true, tint: ORANGE });
  }

  /** The kick lands: a burst of sparks off the boot, a ring of air, the bomb sent on its way. */
  private strike(fs: number): void {
    this.kickT = 0;
    const vert = this.kickDir !== 1;
    const x = vert ? 150 * fs : 270 * fs;
    const y = this.body.y + (vert ? (this.kickDir === 2 ? -20 : -190) : -40);
    this.burst(x, y, 12, 360, GOLD);
    this.puff('ring', x, y, { life: 0.3, s0: 0.3, s1: 1.4, alpha: 0.9, add: true, tint: 0xfff0d0, rot: 0 });
    this.puff('bin_glow', x, y, { life: 0.2, s0: 0.6, s1: 1.4, alpha: 0.8, add: true, tint: ORANGE });
    for (let k = 0; k < 3; k++) this.puff('smoke', x, y + 20, { vx: fs * (80 + Math.random() * 120), vy: -20, drag: 2, life: 0.6, s0: 0.3, s1: 0.9, alpha: 0.5, tint: 0xe8f0ff, world: true });
  }

  /** A remote bomb goes off on its signal: the antenna crackles, rings of signal pulse out. */
  private signal(x: number, y: number): void {
    this.spark = 1;
    this.burst(x, y, 10, 300, 0xff8080);
    this.puff('ring', x, y, { life: 0.4, s0: 0.2, s1: 1.6, alpha: 1, add: true, tint: 0xff5050, rot: 0 });
    this.puff('ring', x, y, { life: 0.6, s0: 0.2, s1: 2.4, alpha: 0.7, add: true, tint: 0xffa0a0, rot: 0 });
  }

  /** A crackling arc (root px). */
  private arc(x0: number, y0: number, x1: number, y1: number, col: number, k: number): void {
    const n = 5;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const off = i === 0 || i === n ? 0 : (Math.random() - 0.5) * 22;
      pts.push({ x: lerp(x0, x1, t) + off, y: lerp(y0, y1, t) + off * 0.5 });
    }
    for (const [wd, c, a] of [[6, 0xff3030, 0.35], [2, col, 1]] as const) {
      this.gfx.lineStyle(wd, c, a * k);
      this.gfx.beginPath();
      this.gfx.moveTo(pts[0]!.x, pts[0]!.y);
      for (const q of pts.slice(1)) this.gfx.lineTo(q.x, q.y);
      this.gfx.strokePath();
    }
  }

  /** The cleats on the track belt, running round its capsule by how far it has rolled (body px). */
  private drawTread(oy: number): void {
    const g = this.treadGfx.clear();
    const half = IC_TRACK.w / 2 - IC_TRACK.r;
    const r = IC_TRACK.r;
    const cy = TRACK_CY + oy;
    const L = 4 * half + 2 * Math.PI * r;
    const gap = 17;
    const n = Math.floor(L / gap);
    const off = ((this.tread % gap) + gap) % gap;
    for (let i = 0; i < n; i++) {
      let s = (i * gap + off) % L;
      let x: number;
      let y: number;
      let nx: number;
      let ny: number;
      if (s < 2 * half) {
        // The top run, going forwards.
        x = -half + s;
        y = cy - r;
        nx = 0;
        ny = -1;
      } else if ((s -= 2 * half) < Math.PI * r) {
        const a = -Math.PI / 2 + s / r;
        x = half + Math.cos(a) * r;
        y = cy + Math.sin(a) * r;
        nx = Math.cos(a);
        ny = Math.sin(a);
      } else if ((s -= Math.PI * r) < 2 * half) {
        x = half - s;
        y = cy + r;
        nx = 0;
        ny = 1;
      } else {
        s -= 2 * half;
        const a = Math.PI / 2 + s / r;
        x = -half + Math.cos(a) * r;
        y = cy + Math.sin(a) * r;
        nx = Math.cos(a);
        ny = Math.sin(a);
      }
      g.lineStyle(6, 0x08080e, 0.95).lineBetween(x - nx * 9, y - ny * 9, x + nx * 1, y + ny * 1);
      g.lineStyle(3, 0x6a6e84, 1).lineBetween(x - nx * 8, y - ny * 8, x, y);
    }
  }
}
