// Robot rigs. Every kind moves its own way (no shared bounce): the walker waddles with a springy antenna, a
// roving eye and snapping pincers; the hunter scuttles on four jointed legs in diagonal pairs; laser and charger
// bots roll on spinning wheels (radar dish, recoil, exhaust puffs); the phantom's tendrils ripple; splitters
// wobble like jelly with a sloshing core. Melee attacks wind up, strike and follow through. Death breaks the
// robot into debris that fades (owner: leftovers disappear after a short time).
import Phaser from 'phaser';
import { MELEE_WINDUP } from '../../core/robots';
import type { Dir, RobotKind } from '../../core/types';
import type { Robot } from '../../core/world';
import { ORIGINS } from '../art/textures';
import { CadetRig } from './cadetRig';

type Img = Phaser.GameObjects.Image;
type Ctr = Phaser.GameObjects.Container;
type Facing = 'front' | 'back' | 'side';

export interface Debris {
  img: Img;
  vx: number;
  vy: number;
  vr: number;
  ground: number;
  bounced: boolean;
  t: number;
}

function facingOf(d: Dir): Facing {
  return d === 2 ? 'front' : d === 0 ? 'back' : 'side';
}

function fill(imgs: Img[], color: number | null): void {
  for (const i of imgs) {
    if (color === null) {
      i.clearTint();
      i.setTintMode(Phaser.TintModes.MULTIPLY);
    } else {
      i.setTint(color);
      i.setTintMode(Phaser.TintModes.FILL);
    }
  }
}

interface Chain {
  root: Ctr;
  a: Img;
  joint: Ctr;
  b: Img;
}

export class RobotRig {
  readonly root: Ctr;
  readonly kind: RobotKind;
  dying = false;
  deathT = 0;
  base = 1;
  debris: Debris[] = [];
  private readonly scene: Phaser.Scene;
  private readonly imgs: Img[] = [];
  private readonly p: Record<string, Img> = {};
  /** Void bots (owner): an evil twin of the cadet, the player's own model in black with red eyes. */
  private twin: CadetRig | null = null;
  private popped = false;
  /** Body group: the body and everything attached to it (eye, antenna, arms...). */
  private readonly bodyC: Ctr;
  private readonly chains: Chain[] = [];
  private facing: Facing | null = null;
  private lastTime = -1;
  private antA = 0;
  private antV = 0;
  private wheelA = 0;
  private coreX = 0;
  /** Rest scale of each part (mirrored jaws, smaller tendril tips). */
  private readonly baseScale = new Map<Img, [number, number]>();

  constructor(scene: Phaser.Scene, kind: RobotKind) {
    this.scene = scene;
    this.kind = kind;
    this.root = scene.add.container(0, 0);
    this.bodyC = scene.add.container(0, 0);
    const shadow = this.img('shadow', 'shadow');
    this.root.add(shadow);
    const body = (name: string) => this.img(name, `${name}_front`);
    switch (kind) {
      case 'void': {
        const aura = this.img('aura', 'aura');
        aura.setBlendMode(Phaser.BlendModes.ADD);
        this.root.add(aura);
        this.twin = new CadetRig(scene, 'voidcadet');
        shadow.setVisible(false);
        break;
      }
      case 'walker': {
        this.legs(['legL', 'legR', 'legBack'], ['leg', 'leg', 'leg_dark']);
        this.bodyC.add([this.img('antenna', 'antenna'), body('body'), this.img('eye', 'eye')]);
        for (const side of [-1, 1]) {
          const arm = this.scene.add.container(0, 0);
          const stick = this.img(side < 0 ? 'armL' : 'armR', 'arm');
          const j1 = this.img(side < 0 ? 'jawL1' : 'jawR1', 'jaw');
          const j2 = this.img(side < 0 ? 'jawL2' : 'jawR2', 'jaw');
          j1.setPosition(0, 19);
          j2.setPosition(0, 19).setScale(-1, 1);
          arm.add([stick, j1, j2]);
          this.bodyC.add(arm);
          this.chains.push({ root: arm, a: stick, joint: arm, b: j1 });
        }
        break;
      }
      case 'laser':
        this.root.add(this.img('base', 'base_front'));
        for (let k = 0; k < 4; k++) this.root.add(this.img(`wheel${k}`, 'wheel'));
        this.bodyC.add([this.img('dish', 'dish'), body('turret'), this.img('charge', 'charge')]);
        this.p.charge!.setBlendMode(Phaser.BlendModes.ADD);
        break;
      case 'hunter':
        for (let i = 0; i < 4; i++) this.chains.push(this.chain(`leg${i}`, 'leg', 'shin', 15));
        this.root.add(this.chains.map((c) => c.root));
        this.bodyC.add([body('body'), this.img('eyes', 'eyes_red')]);
        break;
      case 'charger':
        this.bodyC.add([this.img('flame', 'flame'), body('body')]);
        for (let k = 0; k < 4; k++) this.bodyC.add(this.img(`wheel${k}`, 'wheel'));
        for (let k = 0; k < 3; k++) this.root.add(this.img(`puff${k}`, 'puff'));
        this.p.flame!.setBlendMode(Phaser.BlendModes.ADD);
        break;
      case 'phantom':
        for (let i = 0; i < 3; i++) {
          const c = this.chain(`t${i}`, 'tendril', 'tendril', 18);
          c.a.setScale(1.35, 0.8);
          c.b.setScale(1.05, 0.7);
          this.chains.push(c);
          this.bodyC.add(c.root);
        }
        this.bodyC.add([body('dome'), this.img('eye', 'eye')]);
        break;
      case 'splitter':
      case 'mini':
        this.legs(['legL', 'legR'], ['leg', 'leg']);
        this.bodyC.add([body('body'), this.img('core', 'core')]);
        this.p.core!.setBlendMode(Phaser.BlendModes.ADD);
        break;
    }
    this.root.add(this.bodyC);
    for (const i of this.imgs) this.baseScale.set(i, [i.scaleX, i.scaleY]);
  }

  private key(k: string): string {
    return `r_${this.kind}_${k}`;
  }

  private img(name: string, k: string): Img {
    const key = this.key(k);
    const i = this.scene.add.image(0, 0, key);
    const o = ORIGINS.get(key);
    if (o) i.setOrigin(o.ox, o.oy);
    this.p[name] = i;
    this.imgs.push(i);
    return i;
  }

  private legs(names: string[], keys: string[]): void {
    names.forEach((n, i) => this.root.add(this.img(n, keys[i]!)));
  }

  private chain(name: string, a: string, b: string, len: number): Chain {
    const root = this.scene.add.container(0, 0);
    const ia = this.img(`${name}a`, a);
    const joint = this.scene.add.container(0, len);
    const ib = this.img(`${name}b`, b);
    joint.add(ib);
    root.add([ia, joint]);
    return { root, a: ia, joint, b: ib };
  }

  private tex(img: Img, k: string): void {
    const key = this.key(k);
    if (img.texture.key === key) return;
    img.setTexture(key);
    const o = ORIGINS.get(key);
    if (o) img.setOrigin(o.ox, o.oy);
  }

  private arrange(f: Facing): void {
    if (this.facing === f) return;
    this.facing = f;
    const p = this.p;
    const B = this.bodyC;
    switch (this.kind) {
      case 'void':
        break;
      case 'walker': {
        this.tex(p.body!, `body_${f}`);
        p.legBack!.setVisible(f === 'side');
        p.legR!.setVisible(f !== 'side');
        p.eye!.setVisible(f !== 'back');
        const [aL, aR] = this.chains;
        aR!.root.setVisible(f !== 'side');
        if (f === 'back') {
          B.sendToBack(aL!.root);
          B.sendToBack(aR!.root);
        } else {
          B.bringToTop(aL!.root);
          B.bringToTop(aR!.root);
        }
        B.sendToBack(p.antenna!);
        break;
      }
      case 'laser':
        this.tex(p.base!, f === 'side' ? 'base_side' : 'base_front');
        this.tex(p.turret!, `turret_${f}`);
        for (let k = 0; k < 4; k++) p[`wheel${k}`]!.setVisible(f === 'side');
        B.sendToBack(p.dish!);
        break;
      case 'hunter':
        this.tex(p.body!, `body_${f}`);
        break;
      case 'charger':
        this.tex(p.body!, `body_${f}`);
        for (let k = 0; k < 4; k++) p[`wheel${k}`]!.setVisible(f === 'side');
        if (f === 'front') B.sendToBack(p.flame!);
        else B.bringToTop(p.flame!);
        break;
      case 'phantom':
        this.tex(p.dome!, `dome_${f}`);
        p.eye!.setVisible(f !== 'back');
        break;
      case 'splitter':
      case 'mini':
        this.tex(p.body!, `body_${f}`);
        p.core!.setVisible(true);
        break;
    }
    this.root.sendToBack(p.shadow!);
  }

  update(r: Robot, time: number, inBrick: boolean, playerDir: { x: number; y: number }): void {
    if (this.dying) return;
    const dt = this.lastTime < 0 ? 1 / 60 : Phaser.Math.Clamp(time - this.lastTime, 0, 0.05);
    this.lastTime = time;
    if (this.twin) {
      this.syncTwin(r, time);
      return;
    }
    const p = this.p;
    const f = facingOf(r.dir);
    this.arrange(f);
    const side = f === 'side';
    this.root.scaleX = (side && r.dir === 3 ? -1 : 1) * this.base;
    this.root.scaleY = this.base;
    const id = r.id * 1.731;
    const walking = r.state === 'walk' && r.awake && !r.hold && Math.abs(r.x - r.tx) + Math.abs(r.y - r.ty) > 1e-3;
    const mv = walking ? 1 : 0;
    const rate = this.kind === 'mini' ? 3 : this.kind === 'hunter' && r.alert > 0 ? 3.2 : this.kind === 'hunter' ? 2.2 : 1.8;
    const ph = r.anim * Math.PI * 2 * rate + id;
    const sw = Math.sin(ph) * mv;
    // Melee: wind-up (pull back), strike (snap forward), then follow-through while the cooldown starts.
    const a = r.state === 'attack' ? Phaser.Math.Clamp(1 - r.timer / (r.stateTotal || MELEE_WINDUP), 0, 1) : 0;
    // Walker hook: the claws wind open while it charges and stay open while the claw is out.
    const aim = r.state === 'aim' ? Phaser.Math.Clamp(1 - r.timer / (r.stateTotal || 0.8), 0, 1) : r.state === 'hook' ? 1 : 0;
    const wind = r.state === 'attack' ? Math.min(1, a / 0.55) : aim;
    const hit = r.state === 'attack' ? Math.max(0, (a - 0.55) / 0.45) : 0;
    const cdMax = r.meleeCdMax || 1;
    const recover = r.state === 'walk' && r.meleeCd > cdMax * 0.75 ? (r.meleeCd - cdMax * 0.75) / (cdMax * 0.25) : 0;
    const strike = r.state === 'attack' ? Math.sin((hit * Math.PI) / 2) : recover;
    const lunge = -5 * wind * (1 - hit) + 13 * strike;
    const lx = playerDir.x * lunge * (side ? 1 : 0.4);
    const ly = playerDir.y * lunge * 0.6;
    for (const img of this.imgs) {
      img.rotation = 0;
      const b = this.baseScale.get(img);
      img.setScale(b?.[0] ?? 1, b?.[1] ?? 1);
    }
    const B = this.bodyC;
    B.setPosition(lx, ly).setRotation(0).setScale(1);
    for (const c of this.chains) c.root.setRotation(0).setScale(1);

    switch (this.kind) {
      case 'walker': {
        // Waddle: the body tips onto the planted foot instead of bouncing.
        const tilt = side ? 0.06 * mv + Math.sin(ph * 2) * 0.025 * mv : sw * 0.08;
        B.x += side ? 0 : sw * 2.5;
        B.y += -18 - Math.abs(sw) * 0.6;
        B.rotation = tilt + (side ? 0.1 * strike - 0.08 * wind : 0);
        p.body!.setPosition(0, 0);
        if (side) {
          p.legL!.setPosition(4, -22).setRotation(sw * 0.6);
          p.legBack!.setPosition(-6, -22).setRotation(-sw * 0.6);
        } else {
          p.legL!.setPosition(-13, -22 - Math.max(0, sw) * 5).setScale(1, 1 - Math.max(0, sw) * 0.15);
          p.legR!.setPosition(13, -22 - Math.max(0, -sw) * 5).setScale(1, 1 - Math.max(0, -sw) * 0.15);
        }
        // Antenna: a damped spring driven by the body's motion.
        const target = -B.rotation * 2.2 - (side ? 0.25 * mv : 0) - lunge * 0.02;
        this.antV += ((target - this.antA) * 120 - this.antV * 9) * dt;
        this.antA += this.antV * dt;
        p.antenna!.setPosition(side ? -6 : 0, -62).setRotation(this.antA);
        // Eye: looks toward the cadet, blinks now and then.
        const blink = (time * 0.37 + id) % 3.1 < 0.12 ? 0.15 : 1;
        const ex = side ? 8 : 0;
        p.eye!.setPosition(ex + (side ? 2 : playerDir.x * 4), -40 + playerDir.y * 2).setScale(1, blink);
        const [aL, aR] = this.chains;
        const open = 0.18 + Math.sin(time * 3 + id) * 0.08 + wind * 0.55 - strike * 0.3;
        // Hook (owner): the throwing arm reaches slowly out along the lane while it charges, stays out while the claw
        // flies, and cranks back hand over hand while it reels you in, the body leaning back into the pull.
        const reach = r.state === 'aim' ? Math.pow(aim, 0.7) : r.state === 'hook' ? 1 : 0;
        const pulling = r.state === 'hook' && !!r.hookHit;
        const crank = pulling ? Math.sin(time * 22) : 0;
        if (pulling) {
          B.rotation += side ? -0.16 + crank * 0.04 : 0;
          B.y += side ? 0 : -2 + crank * 1.5;
          B.x += side ? -4 : 0;
        }
        for (const [i, c] of [aL!, aR!].entries()) {
          const s = i === 0 ? -1 : 1;
          const arm = c.root;
          const thrower = side ? i === 0 : i === 1;
          if (side) {
            arm.setPosition(6, -34);
            arm.rotation = -sw * 0.5 - wind * 0.6 - strike * 1.7;
          } else {
            arm.setPosition(s * 33, -34);
            // Wind out, then pinch in toward the target (foreshortened: the claws come at the camera or go away).
            arm.rotation = -s * (0.25 + sw * s * 0.3) - s * wind * 0.45 + s * strike * 1.0;
            arm.scaleY = 1 - strike * 0.3;
          }
          if (thrower && reach > 0) {
            // Side view: swing up to point straight ahead; front/back: raised up and out toward the lane.
            const target = side ? -Math.PI / 2 : -s * 2.2;
            arm.rotation = arm.rotation + (target - arm.rotation) * reach + crank * 0.35;
            arm.scaleY = 1 + 0.45 * reach - (pulling ? 0.2 + 0.15 * Math.abs(crank) : 0);
          }
          const j1 = p[i === 0 ? 'jawL1' : 'jawR1']!;
          const j2 = p[i === 0 ? 'jawL2' : 'jawR2']!;
          // The throwing hand is empty while its claw is out on the chain.
          const gone = thrower && r.state === 'hook';
          j1.setVisible(!gone).rotation = Math.max(-0.1, open);
          j2.setVisible(!gone).rotation = Math.max(-0.1, open);
        }
        break;
      }
      case 'laser': {
        const charging = r.state === 'charge' ? 1 - r.timer / (r.stateTotal || 0.8) : 0;
        const firing = r.state === 'fire';
        const shake = charging > 0 ? (Math.random() - 0.5) * 3 * charging : 0;
        p.base!.setPosition(0, walking ? Math.sin(time * 38) * 0.4 : 0);
        if (walking) this.wheelA += dt * 9;
        for (let k = 0; k < 4; k++) p[`wheel${k}`]!.setPosition(-24 + k * 16, -10).setRotation(this.wheelA + k);
        // Turret scans side to side; recoils when it fires.
        B.x += shake;
        B.y += -18 + (firing ? 3 : 0);
        B.rotation = (charging > 0 || firing ? 0 : Math.sin(time * 1.3 + id) * 0.05) + (side ? 0.04 * mv : 0);
        p.turret!.setPosition(0, 0).setScale(1, firing ? 0.94 : 1);
        p.dish!.setPosition(side ? -14 : 14, -48).setScale(Math.cos(time * (charging > 0 ? 9 : 3) + id), 1);
        const lensX = side ? 22 : 0;
        const lensY = -56 * 0.95 + 56 * 0.6;
        p.charge!.setVisible((charging > 0 || firing) && f !== 'back').setPosition(lensX, lensY);
        p.charge!.setScale(firing ? 1.6 : 0.3 + charging * 1.1).setAlpha(firing ? 1 : 0.5 + charging * 0.5);
        break;
      }
      case 'hunter': {
        const alert = r.alert > 0 ? 1 : 0;
        // Body low and steady; it rocks a little with the gait and crouches when it has spotted you.
        B.y += -12 + alert * 2 + Math.sin(ph * 2) * 0.6 * mv;
        B.rotation = Math.sin(ph) * 0.03 * mv + (side ? 0.08 * strike - 0.1 * wind : 0);
        p.body!.setPosition(0, 0);
        p.eyes!.setVisible(alert > 0 && f === 'front').setPosition(0, 0);
        const spots = side ? [[-20, -16], [-8, -14], [8, -14], [20, -16]] : [[-26, -18], [-14, -12], [14, -12], [26, -18]];
        this.chains.forEach((c, i) => {
          const sx = spots[i]![0]! < 0 ? -1 : 1;
          // Diagonal pairs (0+3, 1+2) step together.
          const q = ph + (i === 0 || i === 3 ? 0 : Math.PI);
          const up = mv * Math.max(0, Math.sin(q));
          c.root.setPosition(spots[i]![0]! + lx * 0.3, spots[i]![1]! + ly * 0.3);
          if (side) {
            const fwd = sx > 0;
            c.root.rotation = (fwd ? -0.5 : 0.5) - Math.cos(q) * 0.35 * mv - up * 0.2;
            c.joint.rotation = (fwd ? 0.75 : -0.75) + up * (fwd ? 0.35 : -0.35);
          } else {
            c.root.rotation = -sx * (1.05 + up * 0.35);
            c.joint.rotation = sx * (1.15 + up * 0.3);
          }
          c.root.y -= up * 3;
          // Strike: the inner front legs rear up and stab.
          if ((side ? i === 3 : i === 1 || i === 2) && (wind > 0 || strike > 0)) {
            c.root.rotation += (side ? -1 : -sx) * (wind * 1.1 - strike * 1.4);
            c.root.y -= wind * 6;
          }
          this.root.sendToBack(c.root);
        });
        break;
      }
      case 'charger': {
        const rev = r.state === 'rev';
        const dash = r.state === 'dash';
        const stun = r.state === 'stun';
        const shake = rev ? (Math.random() - 0.5) * 5 : 0;
        // Squats back while revving, pitches forward in the dash, wobbles when stunned.
        B.x += shake;
        B.y += walking ? Math.sin(time * 30) * 0.5 : 0;
        B.rotation = side ? (rev ? -0.07 : dash ? 0.12 : 0.03 * mv) + 0.08 * strike - 0.06 * wind : 0;
        if (stun) B.rotation = Math.sin(time * 20) * 0.08;
        p.body!.setPosition(0, 0);
        if (walking || dash) this.wheelA += dt * (dash ? 30 : 8);
        else if (rev) this.wheelA += dt * 22;
        for (let k = 0; k < 4; k++) p[`wheel${k}`]!.setPosition(-28 + k * 18.5, -12).setRotation(this.wheelA + k * 0.7);
        p.flame!.setVisible(rev || dash);
        p.flame!.setPosition(side ? -40 : 0, f === 'back' ? -50 : -28).setScale((rev ? 0.8 : 1.4) + Math.random() * 0.4);
        // Exhaust puffs drift up and fade (more while revving).
        for (let k = 0; k < 3; k++) {
          const u = (time * (rev ? 2.4 : 0.9) + k / 3 + id) % 1;
          const pf = p[`puff${k}`]!;
          const show = (rev || walking || dash) && f !== 'front';
          pf.setVisible(show).setAlpha((1 - u) * (rev ? 0.8 : 0.4)).setScale(0.5 + u * 0.9);
          pf.setPosition(side ? -30 - u * 18 : (k % 2 ? 12 : -12), (side ? -52 : -56) - u * 26);
        }
        break;
      }
      case 'phantom': {
        // Drifts on a slow, lopsided float; tendrils ripple from root to tip and trail behind when moving.
        const fl = Math.sin(time * 2.6 + id) * 4 + Math.sin(time * 1.1 + id) * 2;
        B.y += -26 + fl;
        B.rotation = side ? 0.12 * mv + 0.15 * strike : Math.sin(time * 1.7 + id) * 0.05;
        p.dome!.setPosition(0, 0);
        this.chains.forEach((c, i) => {
          const w = time * 5 + i * 1.7 + id;
          c.root.setPosition((i - 1) * 16, -6);
          c.root.rotation = Math.sin(w) * 0.3 + (side ? 0.5 * mv : 0) - strike * 0.6 * (i - 1);
          c.joint.rotation = Math.sin(w - 1.3) * 0.5;
          B.sendToBack(c.root);
        });
        const pulse = 1 + Math.sin(time * 4 + id) * 0.08 + wind * 0.25;
        p.eye!.setPosition((side ? 11 : 0) + playerDir.x * 3, -22 + playerDir.y * 2).setScale(pulse);
        p.shadow!.setScale(0.8 - fl * 0.02, 0.8);
        break;
      }
      case 'splitter':
      case 'mini': {
        const mini = this.kind === 'mini';
        const s = mini ? 0.72 : 1;
        // Chrome kicker: a stiff waddle, body tipping onto the planted boot; a big swing of one boot to kick bombs.
        const kick = r.kickT > 0 ? Math.sin((1 - r.kickT / 0.35) * Math.PI) : 0;
        B.y += -12 * s - Math.abs(sw) * 0.8;
        B.rotation = side ? 0.07 * mv + 0.12 * strike - 0.15 * kick : Math.sin(ph) * 0.07 * mv;
        p.body!.setPosition(0, 0).setScale(1);
        p.core!.setVisible(f !== 'back').setPosition(side ? 10 * s : 0, -17 * s).setScale(0.8 + Math.sin(time * 6 + id) * 0.12 + kick * 0.5);
        if (side) {
          p.legL!.setPosition(5 * s, -14 * s).setRotation(sw * 0.6 - kick * 1.4);
          p.legR!.setPosition(-5 * s, -14 * s).setRotation(-sw * 0.6);
        } else {
          p.legL!.setPosition(-12 * s, -14 * s - Math.max(0, sw) * 4).setRotation(0);
          p.legR!.setPosition(12 * s, -14 * s - Math.max(0, -sw) * 4 - kick * 10).setScale(1 + kick * 0.25, 1 - kick * 0.2);
        }
        this.root.sendToBack(p.legL!);
        this.root.sendToBack(p.legR!);
        break;
      }
    }
    if (p.aura) {
      // Void bot: a throbbing red aura and a restless jitter (owner: menacing).
      p.aura.setPosition(0, -40).setScale(1 + Math.sin(time * 7 + id) * 0.15).setAlpha(0.7 + Math.sin(time * 11 + id) * 0.2);
      this.root.sendToBack(p.aura);
      B.x += (Math.random() - 0.5) * 1.5;
    }
    this.root.sendToBack(p.shadow!);
    if (this.kind !== 'phantom') p.shadow!.setPosition(0, 2).setScale(1);
    else p.shadow!.setPosition(0, 2);
    // Flash on hit, slime tint, brick phasing alpha.
    if (r.flash > 0.08) fill(this.imgs, 0xffffff);
    else if (r.flash > 0) fill(this.imgs, 0xff5050);
    else if (r.slowed > 0) {
      for (const img of this.imgs) {
        img.setTint(0xfff27a);
        img.setTintMode(Phaser.TintModes.MULTIPLY);
      }
    } else fill(this.imgs, null);
    if (this.kind === 'phantom') this.root.alpha = inBrick ? 0.28 : 0.82;
    else this.root.alpha = 1;
    if (this.kind === 'charger' && r.state === 'stun') this.root.alpha = 0.75 + Math.sin(time * 30) * 0.25;
  }

  /** Begin the break-apart animation (sparks are spawned by the caller). */
  /** The evil twin: walks like the cadet, and its melee is the cadet's kick. */
  private syncTwin(r: Robot, time: number): void {
    const t = this.twin!;
    const walking = r.state === 'walk' && !r.hold && Math.abs(r.x - r.tx) + Math.abs(r.y - r.ty) > 1e-3;
    const a = r.state === 'attack' ? Phaser.Math.Clamp(1 - r.timer / (r.stateTotal || MELEE_WINDUP), 0, 1) : 0;
    t.base = this.base;
    t.root.setPosition(this.root.x + (Math.random() - 0.5) * 1.2, this.root.y).setDepth(this.root.depth + 0.01);
    t.update({
      // Its kick lands as the swing hits (the leg fully out at the end of the wind-up), then follows through.
      dir: r.dir, moving: walking, anim: r.anim, kick: 0, ...(r.state === 'attack' ? { kickK: 0.42 * a } : {}),
      flash: r.flash, ghost: false, dead: false, deadT: 0, won: false, wonT: 0, time,
    });
    const aura = this.p.aura!;
    aura.setPosition(0, -50).setScale(1.1 + Math.sin(time * 7 + r.id) * 0.15).setAlpha(0.6 + Math.sin(time * 11 + r.id) * 0.2);
    this.root.scaleX = this.root.scaleY = this.base;
  }

  startDeath(): void {
    if (this.dying) return;
    this.dying = true;
    this.deathT = 0;
  }

  /** Returns false when finished. */
  updateDeath(dt: number, onPop: () => void): boolean {
    this.deathT += dt;
    const t = this.deathT;
    if (this.twin) {
      // Dies the way the cadet does (shakes, flashes, breaks apart), then the pieces fade away.
      this.p.aura!.setVisible(false);
      this.twin.root.setPosition(this.root.x, this.root.y);
      this.twin.update({ dir: 2, moving: false, anim: 0, kick: 0, flash: 0, ghost: false, dead: true, deadT: t, won: false, wonT: 0, time: t });
      if (t >= 0.5 && !this.popped) {
        this.popped = true;
        onPop();
      }
      this.twin.fadeDebris(1 - Phaser.Math.Clamp((t - 1.3) / 0.6, 0, 1));
      return t < 1.9;
    }
    const imgs = this.imgs.filter((i) => i.visible && (!i.parentContainer || i.parentContainer.visible));
    if (t < 0.32) {
      // Malfunction: shake, flash, wobble.
      this.root.x += (Math.random() - 0.5) * 6;
      fill(imgs, Math.floor(t * 30) % 2 ? 0xffffff : 0xff4040);
      for (const i of imgs) i.rotation = (Math.random() - 0.5) * 0.25;
      return true;
    }
    if (!this.debris.length) {
      onPop();
      fill(imgs, null);
      // Parts fly apart: each visible part becomes debris in world space.
      for (const img of imgs) {
        if (img === this.p.shadow || img.blendMode === Phaser.BlendModes.ADD) {
          img.setVisible(false);
          continue;
        }
        const m = img.getWorldTransformMatrix();
        img.parentContainer?.remove(img);
        this.scene.add.existing(img);
        img.setPosition(m.tx, m.ty);
        img.setScale(m.scaleX, m.scaleY);
        img.setRotation(m.rotation);
        img.setDepth(this.root.depth + 1);
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
        const sp = 160 + Math.random() * 220;
        this.debris.push({
          img, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vr: (Math.random() - 0.5) * 14,
          ground: this.root.y + (Math.random() - 0.3) * 30, bounced: false, t: 0,
        });
        img.setTint(0x8890a8);
        img.setTintMode(Phaser.TintModes.MULTIPLY);
      }
      this.root.setVisible(false);
    }
    let alive = false;
    for (const d of this.debris) {
      d.t += dt;
      d.vy += 900 * dt;
      d.img.x += d.vx * dt;
      d.img.y += d.vy * dt;
      d.img.rotation += d.vr * dt;
      if (d.img.y > d.ground && d.vy > 0) {
        d.img.y = d.ground;
        if (!d.bounced) {
          d.bounced = true;
          d.vy *= -0.35;
          d.vx *= 0.5;
          d.vr *= 0.4;
        } else {
          d.vy = 0;
          d.vx *= 0.85;
          d.vr *= 0.8;
        }
      }
      const fade = Phaser.Math.Clamp((d.t - 0.7) / 0.5, 0, 1);
      d.img.alpha = 1 - fade;
      d.img.setScale(d.img.scaleX * (1 - dt * 0.2), d.img.scaleY * (1 - dt * 0.2));
      if (fade < 1) alive = true;
    }
    return alive;
  }

  destroy(): void {
    for (const d of this.debris) d.img.destroy();
    this.twin?.destroy();
    this.root.destroy();
  }
}
