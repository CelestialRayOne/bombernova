// Gearhead's rig: a walker on two IK legs whose feet plant on the floor and step as it moves, a grapple launcher that
// aims down its lane with a laser sight and fires a claw on a real chain, a leap and a ground-shaking stomp.
// Four sides (owner, 2026-12-18), turning the way a cadet does: a front view (walking down, the eye on us), a back
// view (walking up, the great gear turning over the engine bay) and a profile (walking right; left is it mirrored).
// The view swaps at once; its feet then step round to their new stance. The claw always leaves the view facing its
// lane: thrown down it comes at us out of the front view, thrown up it goes off out of the back view.
import Phaser from 'phaser';
import { type Dir, DX, DY } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { GH_LEG, GH_MUZZLE } from '../../art/bossArt/gearhead';
import { BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth, T, type View } from './look';

const HIP_Y = -150;
const EYE_Y = -232;
const LINKS = 52;
const LINK_GAP = 19;
/** The fist's reach from its shoulder to its wrist. */
const FOREARM = 104;

type XY = { x: number; y: number };

/**
 * Where everything is in each view (x along the view, +x forward in the profile). Leg 0 is its right leg: on the
 * screen's left from the front, on the right from behind, the near one in profile. Stances are from the root (x in
 * the view, y on the floor: the profile's far foot is a little up the screen).
 */
interface Layout {
  hips: [XY, XY];
  stance: [XY, XY];
  /** Which way each knee bends (outward from the front and back, forward in profile). */
  bend: [number, number];
  /** The launcher's shoulder, its hanging angle and the side its spool sits (1: above the barrel). */
  shoulder: XY;
  armIdle: number;
  droop: number;
  spool: number;
  /** The fist's shoulder and the sense its arm raises in (into the screen's -x or +x). */
  fist: XY;
  fistSign: number;
  stacks: XY[];
  /** How far its weight shifts sideways onto the planted foot. */
  sway: number;
  eye: XY | null;
}

const LAYOUT: Record<View, Layout> = {
  front: {
    hips: [{ x: -46, y: HIP_Y }, { x: 46, y: HIP_Y }],
    stance: [{ x: -66, y: -4 }, { x: 66, y: -4 }],
    bend: [1, -1],
    shoulder: { x: -98, y: -252 },
    armIdle: Math.PI / 2 + 0.14,
    droop: 0.35,
    spool: -1,
    fist: { x: 104, y: -238 },
    fistSign: -1,
    stacks: [{ x: -74, y: -296 }, { x: -44, y: -306 }],
    sway: 10,
    eye: { x: 0, y: EYE_Y },
  },
  back: {
    hips: [{ x: 46, y: HIP_Y }, { x: -46, y: HIP_Y }],
    stance: [{ x: 66, y: -4 }, { x: -66, y: -4 }],
    bend: [-1, 1],
    shoulder: { x: 98, y: -252 },
    armIdle: Math.PI / 2 - 0.14,
    droop: -0.35,
    spool: 1,
    fist: { x: -104, y: -238 },
    fistSign: 1,
    stacks: [{ x: 74, y: -296 }, { x: 44, y: -306 }],
    sway: -10,
    eye: null,
  },
  side: {
    hips: [{ x: 5, y: HIP_Y + 3 }, { x: -5, y: HIP_Y - 4 }],
    stance: [{ x: 12, y: 8 }, { x: -12, y: -14 }],
    bend: [-1, -1],
    shoulder: { x: 8, y: -250 },
    armIdle: 0.55,
    droop: 0.65,
    spool: 1,
    fist: { x: -8, y: -244 },
    fistSign: -1,
    stacks: [{ x: -40, y: -300 }, { x: -64, y: -308 }],
    sway: 0,
    eye: { x: 92, y: EYE_Y },
  },
};

/** One view's parts: the body-attached boxes (behind the legs, the body, in front), its legs, its moving parts. */
interface GView {
  box: Box;
  rear: Box;
  body: Box;
  front: Box;
  thighs: Img[];
  shins: Img[];
  feet: Img[];
  gear: Img;
  cog: Img;
  stacks: Img[];
  lamps: Img[];
  lampGlow: Img[];
  eye: { box: Box; lens: Img; iris: Img; lid: Img; glow: Img } | null;
  launcher: Img;
  spool: Img;
  dock: Box;
  /** The muzzle end-on, aimed at us (front view only). */
  bore: Img | null;
  shoulder: Img;
  strut: Img;
  fist: Img;
}

interface Foot {
  x: number;
  y: number;
  /** Swinging: from, to (world px), progress. */
  sw: { fx: number; fy: number; tx: number; ty: number; t: number; dur: number } | null;
}

/**
 * Two-bone IK: the knee between hip and foot (bend +1 or -1 picks the side it bends to), the bones `k` times their
 * length (the rams telescope a little on a long forward step).
 */
function knee(hx: number, hy: number, fx: number, fy: number, bend: number, k = 1): XY {
  const L1 = GH_LEG.thigh * k;
  const L2 = GH_LEG.shin * k;
  const dx = fx - hx;
  const dy = fy - hy;
  const d = Math.max(Math.abs(L1 - L2) + 1, Math.min(L1 + L2 - 0.5, Math.hypot(dx, dy)));
  const a = Math.atan2(dy, dx);
  const A = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  return { x: hx + Math.cos(a + bend * A) * L1, y: hy + Math.sin(a + bend * A) * L1 };
}

export class GearheadLook extends BossLook {
  private views!: Record<View, GView>;
  /** The profile's far side (its far leg, fist and lamp), shaded darker: tinted here, after the base's tint. */
  private far: Img[] = [];
  private chain!: Box;
  /** The claw in flight (in the root's space, over every view). */
  private fly!: Box;
  private links: Img[] = [];
  private sight!: Img;
  private feet: Foot[] = [];
  private bodyX = 0;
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
    this.views = { front: this.buildFront(), back: this.buildBack(), side: this.buildSide() };
    this.views.back.box.setVisible(false);
    this.views.side.box.setVisible(false);
    this.chain = this.box();
    for (let k = 0; k < LINKS; k++) this.links.push(this.part(k % 2 ? 'bg_link2' : 'bg_link', this.chain).setVisible(false));
    this.fly = this.box(this.chain);
    this.makeClaw(this.fly);
    this.fly.setVisible(false);
    this.sight = this.scene.add.image(0, 0, 'bg_sight').setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.chain.add(this.sight);
  }

  /** A leg's three parts, in the order that view draws them (the front's knee guard over the thigh's knee). */
  private leg(v: { thighs: Img[]; shins: Img[]; feet: Img[] }, parent: Box, kind: 'F' | 'B' | 'S', far = false): void {
    const tex = kind === 'F' ? ['bg_thighF', 'bg_shinF', 'bg_foot'] : kind === 'B' ? ['bg_thighB', 'bg_shinB', 'bg_footB'] : ['bg_thigh', 'bg_shin', 'bg_footS'];
    const mk = (key: string) => {
      const i = this.part(key, parent, !far);
      if (far) this.far.push(i);
      return i;
    };
    if (kind === 'F') {
      v.thighs.push(mk(tex[0]!));
      v.shins.push(mk(tex[1]!));
    } else {
      v.shins.push(mk(tex[1]!));
      v.thighs.push(mk(tex[0]!));
    }
    v.feet.push(mk(tex[2]!));
  }

  /** A launcher arm: the barrel, its chain drum, the docked claw and the pauldron over the shoulder. */
  private arm(parent: Box, bore = false): Pick<GView, 'launcher' | 'spool' | 'dock' | 'shoulder' | 'bore'> {
    const launcher = this.part('bg_launcher', parent);
    const spool = this.part('bg_spool', parent);
    const dock = this.box(parent);
    this.makeClaw(dock);
    const b = bore ? this.part('bg_bore', parent).setVisible(false) : null;
    const shoulder = this.part('bg_shoulder', parent);
    return { launcher, spool, dock, shoulder, bore: b };
  }

  /** The eye: a glow, the lens (tinted by the rig), the iris shutter, the lid; squeezed in profile. */
  private eye(parent: Box, at: XY, sx: number): NonNullable<GView['eye']> {
    const box = this.box(parent, at.x, at.y).setScale(sx, 1);
    const glow = this.glow(box, 0xffb02e, 1.4, 'bg_glow');
    const lens = this.part('bg_eye', box, false);
    const iris = this.part('bg_iris', box);
    const lid = this.part('bg_lid', box).setOrigin(0.5, 0).setFlipY(true).setPosition(0, -44);
    return { box, lens, iris, lid, glow };
  }

  private lampPair(parent: Box, at: XY[], far: boolean[] = [false, false], parents: Box[] = [parent, parent]): Pick<GView, 'lamps' | 'lampGlow'> {
    const lamps: Img[] = [];
    const lampGlow: Img[] = [];
    at.forEach((p, i) => {
      const l = this.part('bg_lamp', parents[i]!, !far[i]).setPosition(p.x, p.y);
      if (far[i]) this.far.push(l);
      lamps.push(l);
      lampGlow.push(this.glow(parents[i]!, 0xffa020, 0.7, 'bg_glow').setPosition(p.x, p.y - 12));
    });
    return { lamps, lampGlow };
  }

  private buildFront(): GView {
    const L = LAYOUT.front;
    const box = this.box();
    const rear = this.box(box);
    const gear = this.part('bg_backgear', rear).setPosition(0, -246);
    const cog = this.part('bg_cog', rear).setPosition(-128, -318);
    const stacks = L.stacks.map((s) => this.part('bg_stack', rear).setPosition(s.x, s.y));
    const legs = { thighs: [] as Img[], shins: [] as Img[], feet: [] as Img[] };
    for (let k = 0; k < 2; k++) this.leg(legs, box, 'F');
    const body = this.box(box);
    this.part('bg_pelvis', body).setPosition(0, HIP_Y);
    this.part('bg_hull', body).setPosition(0, -168);
    const eye = this.eye(body, L.eye!, 1);
    const lit = this.lampPair(body, [{ x: -58, y: -312 }, { x: 58, y: -312 }]);
    const front = this.box(box);
    const strut = this.part('bg_strut', front);
    const fist = this.part('bg_fist', front);
    return { box, rear, body, front, ...legs, gear, cog, stacks, ...lit, eye, ...this.arm(front, true), strut, fist };
  }

  private buildBack(): GView {
    const L = LAYOUT.back;
    const box = this.box();
    const rear = this.box(box);
    const legs = { thighs: [] as Img[], shins: [] as Img[], feet: [] as Img[] };
    for (let k = 0; k < 2; k++) this.leg(legs, box, 'B');
    const body = this.box(box);
    this.part('bg_pelvisB', body).setPosition(0, HIP_Y);
    this.part('bg_hullB', body).setPosition(0, -168);
    // The great gear on its back, over the engine bay, its idler meshing on the right; the stacks over both.
    const gear = this.part('bg_backgear', body).setPosition(0, -246);
    const cog = this.part('bg_cog', body).setPosition(128, -318);
    const stacks = L.stacks.map((s) => this.part('bg_stack', body).setPosition(s.x, s.y));
    const lit = this.lampPair(body, [{ x: 58, y: -312 }, { x: -58, y: -312 }]);
    const front = this.box(box);
    const strut = this.part('bg_strut', front);
    const fist = this.part('bg_fistB', front);
    return { box, rear, body, front, ...legs, gear, cog, stacks, ...lit, eye: null, ...this.arm(front), strut, fist };
  }

  private buildSide(): GView {
    const L = LAYOUT.side;
    const box = this.box();
    const rear = this.box(box);
    // The far side first: its fist arm behind the hull, the edge-on gear and idler, the stacks, the far lamp.
    const strut = this.part('bg_strut', rear, false);
    const fist = this.part('bg_fist', rear, false);
    this.far.push(strut, fist);
    const gear = this.part('bg_gearS0', rear).setPosition(-110, -246);
    const cog = this.part('bg_cogS0', rear).setPosition(-118, -318);
    const stacks = L.stacks.map((s) => this.part('bg_stack', rear).setPosition(s.x, s.y));
    const legs = { thighs: [] as Img[], shins: [] as Img[], feet: [] as Img[] };
    // Leg 0 is the near one; the far one is made first (drawn first) and put in its place.
    const farLeg = { thighs: [] as Img[], shins: [] as Img[], feet: [] as Img[] };
    this.leg(farLeg, box, 'S', true);
    const body = this.box(box);
    this.part('bg_pelvisS', body).setPosition(0, HIP_Y);
    this.part('bg_hullS', body).setPosition(0, -168);
    const eye = this.eye(body, L.eye!, 0.42);
    const lit = this.lampPair(body, [{ x: 20, y: -312 }, { x: 30, y: -318 }], [false, true], [body, rear]);
    this.leg(legs, box, 'S');
    legs.thighs.push(farLeg.thighs[0]!);
    legs.shins.push(farLeg.shins[0]!);
    legs.feet.push(farLeg.feet[0]!);
    const front = this.box(box);
    return { box, rear, body, front, ...legs, gear, cog, stacks, ...lit, eye, ...this.arm(front), strut, fist };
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

  /** Facing its lane while it aims (the claw itself, and a charge, by the base's rules). */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    if (b.action === 'hookAim' && b.dashDir !== null) return b.dashDir;
    return super.forcedFacing(b, w);
  }

  override update(b: BossState, w: World, time: number): void {
    super.update(b, w, time);
    // The profile's far side in shade: flashing white with the rest when hit, blushing (darker) when enraged.
    const rage = b.enraged && !b.dead ? 0.5 + Math.sin(time * 7) * 0.5 : 0;
    const g = Math.round(168 * (1 - rage * 0.45));
    for (const i of this.far) {
      if (b.flash > 0) i.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else i.setTint((178 << 16) | (g << 8) | Math.min(255, g + 14)).setTintMode(Phaser.TintModes.MULTIPLY);
    }
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const p = w.players[b.hook?.pid ?? 0] ?? w.player;
    const view = this.faceView;
    const flip = this.faceFlip;
    const side = view === 'side';
    const L = LAYOUT[view];
    const V = this.views[view];
    if (this.turned) for (const k of ['front', 'back', 'side'] as const) this.views[k].box.setVisible(k === view);
    V.box.setScale(flip, 1);
    const vel = this.vel;
    const dir = b.hook?.dir ?? b.dashDir ?? 1;
    const horiz = dir === 1 || dir === 3;
    const aiming = b.action === 'hookAim';
    const hooking = b.action === 'hook' && !!b.hook;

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
        if (this.prevTimer > land) this.landed();
        crouch = lerp(34, 0, smooth(clamp01(1 - b.timer / land)));
      }
      this.prevTimer = b.timer;
    } else this.prevTimer = 0;
    this.slam = Math.max(0, this.slam - dt * 3);

    // --- Death: it sags and tips (forward in profile, onto a side from the front or back), sparks flying.
    let sag = 0;
    let tip = 0;
    if (b.dead) {
      const k = clamp01(b.timer / 1.1);
      sag = smooth(k) * 60;
      tip = smooth(k) * (side ? 0.14 : -0.1);
      if (Math.random() < 0.5) this.burst((Math.random() - 0.5) * 220, -150 - Math.random() * 160, 3, 260, 0xffd060);
      if (Math.random() < 0.3) this.puff('smoke', (Math.random() - 0.5) * 160, -240, { vy: -60, life: 1.2, s0: 0.6, s1: 1.6, alpha: 0.6, tint: 0x302830, world: true });
    }

    // --- Feet: planted on the floor (world px), stepping as the body moves and round to a new stance as it turns.
    const moving = Math.hypot(vel.x, vel.y);
    // It steps a little ahead of where it is going (less so towards or away from us: the legs are seen end-on).
    const lead = Math.min(1, 300 / Math.max(1, moving));
    const want = (k: number, ahead = 1) => ({
      x: this.root.x + L.stance[k]!.x * flip + vel.x * 0.16 * lead * ahead,
      y: this.root.y + L.stance[k]!.y + vel.y * 0.1 * lead * ahead,
    });
    if (!this.feet.length) for (let k = 0; k < 2; k++) this.feet.push({ ...want(k, 0), sw: null });
    if (this.turned) {
      // Turned: each leg takes the foot nearer its new stance (turning round, its right leg is now the other side
      // of the screen: the feet stay where they stand rather than the legs crossing).
      const [f0, f1] = this.feet as [Foot, Foot];
      const d = (f: Foot, k: number) => Math.hypot(f.x - want(k, 0).x, f.y - want(k, 0).y);
      if (d(f1, 0) + d(f0, 1) < d(f0, 0) + d(f1, 1)) this.feet = [f1, f0];
    }
    const planted = aiming || hooking || b.dead;
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k]!;
      const goal = want(k);
      const other = this.feet[1 - k]!;
      const far = Math.hypot(f.x - goal.x, f.y - goal.y);
      if (far > 260) {
        // Moved a long way at once: just stand there.
        const at = want(k, 0);
        f.x = at.x;
        f.y = at.y;
        f.sw = null;
      } else if (!f.sw && !other.sw && (!planted || far > 40) && !b.dead && b.action !== 'stomp' && far > (moving > 20 ? 30 : 12)) {
        // (Braced to aim, it only steps to square up to its lane after turning.)
        const dur = Math.max(0.2, 0.34 - moving * 0.0006);
        f.sw = { fx: f.x, fy: f.y, tx: goal.x + vel.x * 0.12 * lead, ty: goal.y + vel.y * 0.06 * lead, t: 0, dur };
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

    // --- The body: weight over the planted foot, leaning into its stride in profile, bobbing on each step.
    const swing = this.feet.findIndex((f) => f.sw);
    const swayGoal = swing < 0 ? 0 : swing === 0 ? L.sway : -L.sway;
    const lean = side ? Math.max(-1, Math.min(1, (vel.x * flip) / 160)) : 0;
    const idle = Math.sin(time * 2.1) * 3;
    this.bodyX = this.turned ? swayGoal : lerp(this.bodyX, swayGoal + lean * 6, Math.min(1, dt * 6));
    const bodyX = this.bodyX;
    const bodyY = this.bob + crouch + lift + idle + sag + this.slam * 12;
    for (const box of [V.rear, V.body, V.front]) {
      box.setPosition(bodyX, bodyY).setScale(1, 1 - this.slam * 0.07 + Math.sin(time * 2.1) * 0.006);
      box.rotation = lean * 0.05 + tip;
    }
    /** A point in the body (this view's space) in the root's space. */
    const toRoot = (x: number, y: number): XY => ({ x: (bodyX + x) * flip, y: bodyY + y });

    // --- Legs: IK from the hips (on the body) to the feet (on the floor; off it in the leap).
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k]!;
      const hx = bodyX + L.hips[k]!.x;
      const hy = bodyY + L.hips[k]!.y;
      const fx = (f.x - this.root.x) * flip;
      let fy = f.y - this.root.y;
      if (f.sw) fy -= hump(f.sw.t) * 30;
      if (lift < 0) fy += Math.min(0, lift + 40) * 0.9;
      const d = Math.hypot(fx - hx, fy - hy);
      let kn: XY;
      let s1: number;
      let s2: number;
      if (side) {
        // In profile the knee bends forward (IK); the rams telescope a little on a long step.
        const reach = Math.max(1, Math.min(1.25, d / (GH_LEG.thigh + GH_LEG.shin - 2)));
        kn = knee(hx, hy, fx, fy, L.bend[k]!, reach);
        s1 = s2 = reach;
      } else {
        // From the front or back the knee bends towards or away from us: the bones foreshorten as the foot comes
        // up, the knee pushed a little outward and down.
        const bent = Math.max(0, GH_LEG.thigh + GH_LEG.shin - d);
        kn = { x: (hx + fx) / 2 - L.bend[k]! * bent * 0.22, y: (hy + fy) / 2 + bent * 0.12 };
        s1 = Math.max(0.55, Math.min(1.25, Math.hypot(kn.x - hx, kn.y - hy) / GH_LEG.thigh));
        s2 = Math.max(0.55, Math.min(1.25, Math.hypot(fx - kn.x, fy - kn.y) / GH_LEG.shin));
      }
      V.thighs[k]!.setPosition(hx, hy).setRotation(Math.atan2(kn.y - hy, kn.x - hx) - Math.PI / 2).setScale(1, s1);
      V.shins[k]!.setPosition(kn.x, kn.y).setRotation(Math.atan2(fy - kn.y, fx - kn.x) - Math.PI / 2).setScale(1, s2);
      // The swinging foot: its toes lift in profile; from the front and back it rolls a little.
      const roll = f.sw ? Math.sin(f.sw.t * Math.PI) : 0;
      const toe = side ? -roll * 0.3 + (lift < -20 ? 0.25 : 0) : roll * 0.12 * (k ? 1 : -1) * Math.sign(L.sway || 1);
      V.feet[k]!.setPosition(fx, fy).setRotation(toe);
    }
    this.shadow.setPosition(bodyX * flip, 0).setScale((side ? 2.4 : 2.9) + lift * 0.008, 1.4 + lift * 0.004).setAlpha(0.55 + lift * 0.003);

    // --- The great gear and its idler (edge-on in profile: their teeth roll past).
    const gearV = (b.enraged ? 1.6 : 0.5) * (b.action === 'cast' ? 4 : 1) * (b.dead ? 0.2 : 1);
    this.gearA += gearV * dt;
    const cogA = this.gearA * (18 / 11);
    if (side) {
      const fr = (a: number, teeth: number) => ((Math.floor((a / ((Math.PI * 2) / teeth)) * 3) % 3) + 3) % 3;
      V.gear.setTexture(`bg_gearS${fr(this.gearA, 18)}`);
      V.cog.setTexture(`bg_cogS${2 - fr(cogA, 11)}`);
    } else {
      // Seen from behind it turns the other way.
      const s = view === 'front' ? 1 : -1;
      V.gear.setRotation(this.gearA * s);
      V.cog.setRotation(-cogA * s);
    }

    // --- The eye: looks at you, squints to aim, blinks; amber, red when enraged, white-hot aiming.
    const aimK = aiming ? clamp01(1 - b.timer / 0.75) : hooking ? 1 : 0;
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blink = 1;
      this.nextBlink = 2 + Math.random() * 3;
    }
    this.blink = Math.max(0, this.blink - dt * 6);
    if (V.eye) {
      const e = V.eye;
      const lookX = side ? 0 : Math.max(-1, Math.min(1, (p.x - b.x) / 5));
      const lookY = Math.max(-1, Math.min(1, (p.y - b.y) / 5));
      e.lens.setPosition(lookX * 7, lookY * 5);
      const close = Math.max(hump(this.blink), aimK * 0.55, b.dead ? clamp01(b.timer) : 0);
      e.lid.setScale(1, 0.05 + close * 1.65);
      const eyeCol = b.dead ? 0x553322 : aimK > 0 ? 0xff5a2a : b.enraged ? 0xff2a2a : 0xffb02e;
      e.lens.setTint(eyeCol);
      e.glow.setTint(eyeCol).setScale(1.3 + Math.sin(time * 6) * 0.08 + aimK * 0.5).setAlpha(b.dead ? 0.2 : 0.75);
      e.iris.setRotation(time * (b.enraged ? -1.2 : -0.4) + aimK * 2).setScale(1 - aimK * 0.08);
    }

    // --- Lamps: slow amber pulse, a strobe when it summons, red and fast enraged.
    const strobe = b.action === 'cast' ? Math.floor(time * 12) % 2 : 0;
    V.lampGlow.forEach((g, i) => {
      const pulse = b.enraged ? 0.5 + 0.5 * Math.sin(time * 10 + i * Math.PI) : 0.55 + 0.45 * Math.sin(time * 3 + i * Math.PI);
      g.setTint(b.enraged ? 0xff3020 : 0xffa020).setAlpha(b.dead ? 0 : strobe ? 1 : pulse).setScale(0.6 + pulse * 0.35);
    });

    // --- Exhaust: puffs, heavier when it strains, black smoke and embers enraged.
    this.smokeT -= dt;
    if (this.smokeT <= 0 && !b.dead) {
      this.smokeT = b.action === 'cast' || aiming ? 0.05 : b.enraged ? 0.09 : 0.28;
      const st = V.stacks[Math.random() < 0.5 ? 0 : 1]!;
      const s = toRoot(st.x, st.y - 96);
      this.puff('smoke', s.x, s.y, { vx: -vel.x * 0.3 + (Math.random() - 0.5) * 30, vy: -90 - Math.random() * 50, drag: 1.2, life: 1.1, s0: 0.35, s1: 1.3, alpha: 0.55, tint: b.enraged ? 0x2a2228 : 0xb8b4c4, world: true });
      if (b.enraged) this.puff('spark', s.x, s.y, { vx: (Math.random() - 0.5) * 80, vy: -160, g: 120, life: 0.7, s0: 0.35, s1: 0.1, alpha: 1, tint: 0xff8a2a, add: true, world: true });
    }

    // --- The fist arm: swinging with the gait (back and forth in profile, a little from the front), raised high
    // for the stomp (forward in profile, out to its side from the front and back), slammed down as it lands.
    const gaitSwing = swing < 0 ? 0 : swing === 0 ? 0.25 : -0.2;
    const fistGoal = b.dead ? 0.6 : 0.18 + gaitSwing * (side ? 1 : 0.3) + Math.sin(time * 2.1) * 0.04 + fistUp * 2.2 - (b.action === 'stomp' && b.timer <= 0.45 ? 0.3 : 0);
    this.fistA = lerp(this.fistA, fistGoal, Math.min(1, dt * (b.action === 'stomp' ? 14 : 6)));
    const fa = this.fistA * L.fistSign;
    V.strut.setPosition(L.fist.x, L.fist.y).setRotation(fa);
    V.fist.setPosition(L.fist.x - Math.sin(fa) * FOREARM, L.fist.y + Math.cos(fa) * FOREARM).setRotation(fa * 0.7);

    // --- The launcher: idle it hangs; aiming it swings onto the lane (down at us from the front, up over its
    // shoulder from behind, level in profile); firing it kicks back.
    const S = L.shoulder;
    const laneOff = (q: XY) => (horiz ? Math.max(-T / 2, Math.min(T / 2, (q.y - b.y) * T)) : Math.max(-T / 2, Math.min(T / 2, (q.x - b.x) * T)));
    const lane = laneOff(p);
    // Where the claw would fly to along its lane: `along` tiles out from the boss's middle (root space).
    const lanePoint = (along: number): XY => horiz
      ? { x: DX[dir]! * along * T, y: FOOT_Y + lane - 24 }
      : { x: lane, y: FOOT_Y + DY[dir]! * along * T - 24 };
    const idleA = L.armIdle + Math.sin(time * 2.1 + 1) * 0.05 + gaitSwing * (side ? 0.5 : 0.15);
    let armGoal = idleA;
    if (aiming || hooking) {
      const t = lanePoint(hooking ? 1 + b.hook!.len : 1 + (b.hook?.max ?? 9) * 0.5);
      const tx = t.x * flip - bodyX;
      const ty = t.y - bodyY;
      armGoal = Math.atan2(ty - S.y, tx - S.x);
      // (From behind it swings up and out past its side, never across its back.)
      if (!hooking) armGoal = lerp(idleA, armGoal, smooth(aimK * 1.6));
    }
    if (b.dead) armGoal = L.armIdle + L.droop;
    if (this.turned) this.armA = armGoal;
    this.armA = lerp(this.armA, armGoal, Math.min(1, dt * (aiming || hooking ? 16 : 5)));
    const kick = hooking ? Math.max(0, 1 - this.inAction(time) * 6) * 0.12 : 0;
    const armA = this.armA - kick * Math.sign(L.spool);
    const ca = Math.cos(armA);
    const sa = Math.sin(armA);
    // Aimed down its lane from the front or back, the barrel points along the depth: foreshortened.
    const fore = side ? 1 : lerp(1, 0.62, smooth(aimK * 1.4));
    V.launcher.setPosition(S.x - ca * kick * 80, S.y - sa * kick * 80).setRotation(armA).setScale(fore, 1);
    // The spool rides on the barrel's top (outboard from the front and back).
    const so = { x: 12 * ca + 26 * L.spool * sa, y: 12 * sa - 26 * L.spool * ca };
    V.spool.setPosition(V.launcher.x + so.x, V.launcher.y + so.y);
    V.shoulder.setPosition(S.x - 4, S.y - 8);
    // The spool: spinning up to aim, paying out the chain, reeling it in.
    const spoolGoal = aiming ? aimK * 18 : hooking ? (b.hook!.back || b.hook!.hit ? -24 : 30) : 0.6;
    this.spoolV = lerp(this.spoolV, spoolGoal, Math.min(1, dt * 8));
    this.spoolA += this.spoolV * dt;
    V.spool.setRotation(this.spoolA);
    const mz = { x: V.launcher.x + ca * GH_MUZZLE * fore, y: V.launcher.y + sa * GH_MUZZLE * fore };
    // Docked claw: on the muzzle, opening as it aims (from the front, its fingers spread round the bore at us).
    V.dock.setVisible(!hooking).setPosition(mz.x, mz.y).setRotation(armA).setScale(fore, 1);
    this.claw(V.dock, aiming ? smooth(aimK) : 0.15);
    if (V.bore) {
      const k = smooth((aimK - 0.2) * 2);
      V.bore.setVisible(k > 0.02).setPosition(mz.x - ca * 6, mz.y - sa * 6).setScale(0.6 + k * 0.4).setAlpha(k);
    }
    const mRoot = toRoot(mz.x, mz.y);
    if (aiming && aimK > 0.55 && Math.random() < 0.5) this.burst(mRoot.x, mRoot.y, 2, 220, 0xffc040);

    // --- The sight: a laser down its lane while it aims.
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
      const tipP = lanePoint(1 + h.len);
      const ang = Math.atan2(tipP.y - mRoot.y, tipP.x - mRoot.x);
      const dist = Math.hypot(tipP.x - mRoot.x, tipP.y - mRoot.y);
      const n = Math.min(LINKS, Math.floor(dist / LINK_GAP));
      // Slack when coming back empty, taut when it holds someone.
      const slack = h.hit ? 0 : h.back ? 26 : 8;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / Math.max(1, n);
        const l = this.links[k]!;
        const sy = Math.sin(t * Math.PI) * slack;
        const nt = (k + 1.5) / Math.max(1, n);
        const ny = Math.sin(nt * Math.PI) * slack;
        l.setVisible(true).setPosition(lerp(mRoot.x, tipP.x, t), lerp(mRoot.y, tipP.y, t) + sy)
          .setRotation(ang + Math.atan2(ny - sy, dist / Math.max(1, n)) + (h.hit ? Math.sin(time * 40 + k) * 0.05 : 0));
      }
      this.fly.setPosition(tipP.x, tipP.y).setRotation(ang);
      this.claw(this.fly, h.hit ? 0 : h.back ? 0.25 : 0.95);
      if (h.hit && !this.hadHit) this.burst(tipP.x, tipP.y, 10, 320, 0xffe080);
      if (h.hit && Math.random() < 0.4) this.puff('spark', tipP.x, tipP.y, { vx: (Math.random() - 0.5) * 200, vy: -100, g: 300, life: 0.4, s0: 0.3, s1: 0.1, add: true, tint: 0xffd070 });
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
  }

  /** The stomp lands: a shockwave, a ring of dust, debris, sparks from its feet. */
  private landed(): void {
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
  }
}
