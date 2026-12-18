// The Sludge Titan's rig: a jelly-heavy golem lumbering on two sludge legs in iron boots (feet planted, a splash at
// every footfall, its whole mass wobbling on a spring), a vat of toxic fluid sloshing in its chest, goo strands
// stretching and snapping off it, fumes pouring from the waste tanks on its back. Drawn from four sides (owner,
// 2026-12-18): from the front (the vat, the gas mask), from behind (the tanks, the spine, the vat's porthole) and in
// profile (the vat standing out of its chest, the near hand, the cannon held out beyond it), mirrored for the left;
// it turns at once, as a cadet does. The fling: it faces the cadet, rears back and gathers the goo in its great hand
// (drawn from the vat, which drains), then the overhead throw. Enraged it boils; dying, it melts into a puddle.
import Phaser from 'phaser';
import type { Dir } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { SL_ARM, SL_LEG } from '../../art/bossArt/sludge';
import { BossLook, type Box, clamp01, hump, type Img, lerp, smooth, type View } from './look';

const BODY_Y = -78;
/** The ankle over the foot's sole. */
const ANKLE = 48;
const FLING = 0.55;
const THROW = 0.45;

const LIME = 0x9cff4a;
const PINK = 0xff3fa4;
const FUME = 0x8aa860;

interface P {
  x: number;
  y: number;
}

/** Where everything is in one view (body px from the root, unmirrored: the side view faces +x). */
interface Geo {
  hips: [P, P];
  /** The feet's rest spots (the first is the far one in profile). */
  feet: [P, P];
  head: P;
  /** Lens sockets from the head. */
  lenses: P[];
  vat: P | null;
  /** The vat's width for its bubbles, and its fluid's width scale. */
  vatW: number;
  fluidX: number;
  /** Tanks: spot (their foot), lean, texture, stack height, in front of the body or behind it. */
  tanks: { x: number; y: number; a: number; key: string; h: number; front: boolean }[];
  strands: P[];
  /** The goo cannon: shoulder, the angle it hangs at, whether its image is flipped, the far side's texture. */
  cannon: P;
  cannonA: number;
  cannonFlip: boolean;
  cannonKey: string;
  /** The great arm: shoulder; the wrist hanging, raised for the fling and at the release; the fingers' angles; elbow side. */
  shoulder: P;
  hang: P;
  wind: P;
  rel: P;
  hangA: number;
  windA: number;
  relA: number;
  /** The fingers' angle once the throw has followed through (the same as hanging, the long way round). */
  endA: number;
  relS: number;
  bend: number;
  torso: string;
  veins: string;
  headKey: string;
  boot: [string, string];
  leg: [string, string];
}

const PI = Math.PI;
const GEO: Record<View, Geo> = {
  // Facing us: the great hand on its right (our left), the cannon on its left; the tanks behind its shoulders.
  front: {
    hips: [{ x: -60, y: -100 }, { x: 60, y: -100 }],
    feet: [{ x: -70, y: -2 }, { x: 70, y: -2 }],
    head: { x: 0, y: -280 },
    lenses: [{ x: -23, y: -17 }, { x: 23, y: -17 }],
    vat: { x: 0, y: -152 },
    vatW: 66,
    fluidX: 1,
    tanks: [{ x: -88, y: -200, a: -0.12, key: 'bsl_tank', h: 142, front: false }, { x: 88, y: -204, a: 0.12, key: 'bsl_tank', h: 142, front: false }],
    strands: [{ x: -52, y: -66 }, { x: 34, y: -62 }, { x: 92, y: -86 }],
    cannon: { x: 126, y: -214 },
    cannonA: 1.3,
    cannonFlip: false,
    cannonKey: 'bsl_cannon',
    shoulder: { x: -128, y: -234 },
    hang: { x: -156, y: -132 },
    wind: { x: -132, y: -320 },
    rel: { x: -52, y: -178 },
    hangA: PI / 2,
    windA: PI * 1.5,
    relA: PI * 2.5,
    endA: PI * 2.5,
    relS: 1.16,
    bend: 1,
    torso: 'bsl_body',
    veins: 'bsl_veins',
    headKey: 'bsl_head',
    boot: ['bsl_boot', 'bsl_boot'],
    leg: ['bsl_leg', 'bsl_leg'],
  },
  // Its back to us: the hand on our right now, the cannon on our left, the big tanks strapped on, the spine.
  back: {
    hips: [{ x: -60, y: -100 }, { x: 60, y: -100 }],
    feet: [{ x: -70, y: -2 }, { x: 70, y: -2 }],
    head: { x: 0, y: -280 },
    lenses: [],
    vat: null,
    vatW: 0,
    fluidX: 1,
    tanks: [{ x: -58, y: -138, a: -0.04, key: 'bsl_tankB', h: 188, front: true }, { x: 58, y: -140, a: 0.04, key: 'bsl_tankB', h: 188, front: true }],
    strands: [{ x: -60, y: -64 }, { x: 20, y: -60 }, { x: 88, y: -84 }],
    cannon: { x: -126, y: -214 },
    cannonA: PI - 1.3,
    cannonFlip: true,
    cannonKey: 'bsl_cannon',
    shoulder: { x: 128, y: -234 },
    hang: { x: 156, y: -132 },
    wind: { x: 132, y: -320 },
    rel: { x: 70, y: -292 },
    hangA: PI / 2,
    windA: -PI / 2,
    relA: -2.5,
    endA: -PI * 1.5,
    relS: 0.86,
    bend: -1,
    torso: 'bsl_body_b',
    veins: 'bsl_veins_b',
    headKey: 'bsl_head_b',
    boot: ['bsl_boot_b', 'bsl_boot_b'],
    leg: ['bsl_leg', 'bsl_leg'],
  },
  // In profile, facing +x: the near hand, the cannon on the far side held out ahead, the vat out of its chest.
  side: {
    hips: [{ x: -14, y: -108 }, { x: 12, y: -98 }],
    feet: [{ x: -22, y: -12 }, { x: 2, y: 6 }],
    head: { x: 16, y: -282 },
    lenses: [{ x: 29, y: -16 }],
    vat: { x: 112, y: -152 },
    vatW: 40,
    fluidX: 0.6,
    tanks: [{ x: -98, y: -206, a: -0.06, key: 'bsl_tankS_d', h: 142, front: false }, { x: -122, y: -190, a: -0.1, key: 'bsl_tankS', h: 142, front: true }],
    strands: [{ x: -80, y: -70 }, { x: 30, y: -62 }, { x: 100, y: -84 }],
    cannon: { x: 46, y: -252 },
    cannonA: 0.12,
    cannonFlip: false,
    cannonKey: 'bsl_cannon_d',
    shoulder: { x: -6, y: -238 },
    hang: { x: -2, y: -128 },
    wind: { x: -100, y: -306 },
    rel: { x: 104, y: -200 },
    hangA: PI / 2,
    windA: PI + 1.15,
    relA: PI * 2 + 0.4,
    endA: PI * 2.5,
    relS: 1.04,
    bend: 1,
    torso: 'bsl_body_s',
    veins: 'bsl_veins_s',
    headKey: 'bsl_head_s',
    boot: ['bsl_boot_sd', 'bsl_boot_s'],
    leg: ['bsl_leg_d', 'bsl_leg'],
  },
};

interface Foot {
  x: number;
  y: number;
  sw: { fx: number; fy: number; tx: number; ty: number; t: number; dur: number } | null;
}

interface Strand {
  img: Img;
  t: number;
  dur: number;
  /** Where it hangs (body px, unmirrored) or the hand's (x = -1). */
  x: number;
  y: number;
}

/** One view's parts. */
interface Rig {
  view: View;
  geo: Geo;
  box: Box;
  body: Box;
  aura: Img;
  tanks: Img[];
  cannon: Img;
  cannonGlow: Img;
  legs: Img[];
  boots: Img[];
  torso: Img;
  veins: Img;
  port: Img | null;
  vat: { back: Img; fluid: Img; gfx: Phaser.GameObjects.Graphics; glow: Img; glass: Img } | null;
  head: Img;
  lenses: Img[];
  lensGlow: Img[];
  upper: Img;
  fore: Img;
  hand: Img;
  blob: Img;
  strands: Strand[];
}

/** Two-bone IK: the elbow between shoulder and wrist (bend picks the side). */
function elbow(sx: number, sy: number, wx: number, wy: number, bend: number): P {
  const L1 = SL_ARM.upper;
  const L2 = SL_ARM.fore;
  const dx = wx - sx;
  const dy = wy - sy;
  const d = Math.max(Math.abs(L1 - L2) + 1, Math.min(L1 + L2 - 0.5, Math.hypot(dx, dy)));
  const a = Math.atan2(dy, dx);
  const A = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  return { x: sx + Math.cos(a + bend * A) * L1, y: sy + Math.sin(a + bend * A) * L1 };
}

const lerpP = (a: P, b: P, k: number): P => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });

export class SludgeLook extends BossLook {
  private rigs!: Record<View, Rig>;
  private feet: Foot[] = [];
  private drops: { x: number; at: number; lime: boolean }[] = [];
  private bubbles: { x: number; y: number; r: number; v: number }[] = [];
  /** The jelly spring: squash (+ down) and its speed. */
  private sq = 0;
  private sv = 0;
  private sway = 0;
  private level = 0.78;
  private slosh = 0;
  private sloshV = 0;
  private armA = PI / 2;
  private wrist: P = { x: 0, y: 0 };
  private handS = 1;
  private throwT = 9;
  private fumeT = 0;
  private dripT = 0;
  private boilT = 0;
  private cracked = false;
  private lean = 0;
  private prevFling = false;
  private now = 0;
  private prevVx = 0;

  protected build(): void {
    this.blush = false;
    this.rigs = { front: this.makeRig('front'), back: this.makeRig('back'), side: this.makeRig('side') };
  }

  /** One view's parts, back to front in its own draw order. */
  private makeRig(view: View): Rig {
    const g = GEO[view];
    const box = this.box();
    const body = this.box(box);
    const aura = this.glow(body, LIME, 3.4, 'bsl_glow').setPosition(0, -170).setAlpha(0);
    const tanks: Img[] = [];
    const legs: Img[] = [];
    const boots: Img[] = [];
    const tank = (i: number) => tanks.push(this.part(g.tanks[i]!.key, body).setPosition(g.tanks[i]!.x, g.tanks[i]!.y).setRotation(g.tanks[i]!.a));
    const leg = (i: number) => {
      legs[i] = this.part(g.leg[i]!, box);
      boots[i] = this.part(g.boot[i]!, box);
    };
    const r = { view, geo: g, box, body, aura, tanks, legs, boots, port: null, vat: null, lenses: [], lensGlow: [], strands: [] } as unknown as Rig;
    const cannon = () => {
      r.cannon = this.part(g.cannonKey, body).setFlipY(g.cannonFlip);
      r.cannonGlow = this.glow(body, LIME, 0.4, 'bsl_glow');
    };
    const arm = () => {
      r.upper = this.part('bsl_upper', body);
      r.fore = this.part('bsl_fore', body);
      this.addStrand(r, body, -1, 0);
      r.hand = this.part('bsl_hand', body);
      r.blob = this.part('bsl_blob', body, false).setVisible(false);
    };
    const torso = () => {
      for (const s of g.strands) this.addStrand(r, body, s.x, s.y);
      r.torso = this.part(g.torso, body).setPosition(0, BODY_Y);
      r.veins = this.part(g.veins, body, false).setPosition(0, BODY_Y).setBlendMode(Phaser.BlendModes.ADD);
    };
    const vat = () => {
      const v = g.vat!;
      const side = view === 'side';
      const back = this.part(side ? 'bsl_vatBack_s' : 'bsl_vatBack', body).setPosition(v.x, v.y);
      const fluid = this.part('bsl_fluid', body, false).setPosition(v.x, v.y + 42);
      const gfx = this.scene.add.graphics();
      body.add(gfx);
      const glow = this.glow(body, LIME, 0.9, 'bsl_glow').setPosition(v.x, v.y);
      const glass = this.part(side ? 'bsl_vatGlass_s' : 'bsl_vatGlass', body).setPosition(v.x, v.y);
      r.vat = { back, fluid, gfx, glow, glass };
    };
    const head = () => {
      r.head = this.part(g.headKey, body).setPosition(g.head.x, g.head.y);
      for (const l of g.lenses) {
        r.lensGlow.push(this.glow(body, PINK, 0.35, 'bsl_glow'));
        r.lenses.push(this.part('bsl_lens', body, false).setPosition(g.head.x + l.x, g.head.y + l.y).setScale(view === 'side' ? 1.05 : 1.2));
      }
    };
    if (view === 'front') {
      tank(0);
      tank(1);
      leg(0);
      leg(1);
      torso();
      vat();
      head();
      cannon();
      arm();
    } else if (view === 'back') {
      leg(0);
      leg(1);
      torso();
      r.port = this.glow(body, LIME, 0.5, 'bsl_glow').setPosition(0, -104);
      cannon();
      arm();
      tank(0);
      tank(1);
      head();
    } else {
      cannon();
      tank(0);
      leg(0);
      leg(1);
      torso();
      tank(1);
      vat();
      head();
      arm();
    }
    // The legs belong to the view, not the body: they reach from the hips on the swaying body to the planted feet.
    // Under the body, the far leg first, each boot over its leg.
    box.sendToBack(boots[1]!).sendToBack(legs[1]!).sendToBack(boots[0]!).sendToBack(legs[0]!);
    box.setVisible(false);
    return r;
  }

  private addStrand(r: Rig, box: Box, x: number, y: number): void {
    const img = this.part('bsl_strand', box);
    r.strands.push({ img, t: Math.random(), dur: 1.4 + Math.random() * 1.2, x, y });
  }

  /** Facing the cadet while it flings and throws the goo. */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    if (!b.dead && (b.action === 'fling' || this.throwT < THROW)) {
      const p = w.players.reduce((a, q) => (!q.dead && Math.hypot(q.x - b.x, q.y - b.y) < Math.hypot(a.x - b.x, a.y - b.y) ? q : a), w.player);
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 1 : 3) : dy >= 0 ? 2 : 0;
    }
    return super.forcedFacing(b, w);
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    this.now = time;
    const view = this.faceView;
    const flip = this.faceFlip;
    const R = this.rigs[view];
    const g = R.geo;
    const side = view === 'side';
    if (this.turned) {
      for (const v of ['front', 'back', 'side'] as const) this.rigs[v].box.setVisible(v === view);
      // The feet take the new view's stance at once (the boss turned on the spot).
      this.feet = g.feet.map((f) => ({ x: this.root.x + f.x * flip, y: this.root.y + f.y, sw: null }));
    }
    R.box.setScale(flip, 1);
    const p = w.players.reduce((a, q) => (!q.dead && Math.hypot(q.x - b.x, q.y - b.y) < Math.hypot(a.x - b.x, a.y - b.y) ? q : a), w.player);
    // Its velocity, capped (a teleport or a shove mustn't fling its feet across the arena).
    const vx = Math.max(-180, Math.min(180, this.vel.x));
    const vy = Math.max(-180, Math.min(180, this.vel.y));
    // Its motion in the view's own terms: forwards in profile (+x the way it faces).
    const fwd = side ? vx * flip : 0;
    const rage = b.enraged && !b.dead;
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;

    // --- The fling: rear back and gather (k 0..1), then the throw when it lets go.
    const flinging = b.action === 'fling';
    const k = flinging ? clamp01(1 - b.timer / FLING) : 0;
    if (!flinging && this.prevFling) this.release(R);
    this.prevFling = flinging;
    this.throwT += dt;
    const thr = this.throwT < THROW ? this.throwT / THROW : 1;
    const throwing = thr < 1;

    // --- Feet: planted, stepping slowly and heavily (in profile they step one before the other).
    const moving = Math.hypot(vx, vy);
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]!;
      const wantX = this.root.x + g.feet[i]!.x * flip + vx * 0.22;
      const wantY = this.root.y + g.feet[i]!.y + vy * 0.22;
      const other = this.feet[1 - i]!;
      const far = Math.hypot(f.x - wantX, f.y - wantY);
      if (far > 260) {
        f.x = wantX;
        f.y = wantY;
        f.sw = null;
      } else if (!f.sw && !other.sw && !b.dead && far > (moving > 15 ? 34 : 14)) {
        f.sw = { fx: f.x, fy: f.y, tx: wantX + vx * 0.2, ty: wantY + vy * 0.2, t: 0, dur: 0.5 };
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

    // --- The jelly spring: footfalls squash it, it wobbles back; it sways over the foot it stands on.
    this.sv += (-60 * this.sq - 7 * this.sv) * dt;
    this.sq += this.sv * dt;
    const swing = this.feet.findIndex((f) => f.sw);
    const swayGoal = side || swing < 0 ? 0 : swing === 0 ? 12 : -12;
    this.sway = lerp(this.sway, swayGoal, Math.min(1, dt * 3));
    const swingT = swing < 0 ? 0 : this.feet[swing]!.sw!.t;
    // Rearing back it rises (and in profile leans away); the throw lurches it forward and down.
    const rear = smooth(k / 0.75);
    const lurch = throwing ? hump(thr) : 0;
    const leanGoal = b.dead
      ? 0
      : side
        ? -rear * 0.16 + lurch * 0.14 + Math.max(-1, Math.min(1, fwd / 100)) * 0.06 + hump(swingT) * 0.02
        : -this.sway * 0.004;
    this.lean = lerp(this.lean, leanGoal, Math.min(1, dt * (flinging || throwing ? 10 : 4)));
    const melt = smooth(dk);
    const bob = Math.sin(time * 1.6);
    const bodyY = -hump(swingT) * 8 + this.sq * 12 + bob * 3 - rear * (side ? 10 : 16) + lurch * 12 + melt * 70;
    const bodyX = this.sway + (side ? -rear * 10 + lurch * 16 : 0);
    // Seen from the front or behind, rearing up stretches it tall and the throw squashes it.
    const stretch = side ? 0 : rear * 0.05 - lurch * 0.05;
    const sy = (1 - this.sq * 0.07 + bob * 0.012 + stretch) * (1 - melt * 0.6);
    const sx = (1 + this.sq * 0.05 - bob * 0.008 - stretch * 0.6) * (1 + melt * 0.35);
    R.body.setPosition(bodyX, bodyY).setScale(sx, sy).setRotation(this.lean);
    this.shadow.setPosition(0, 2).setScale((side ? 3.0 : 3.3) + melt * 1.2, 1.3 + melt * 0.4).setAlpha(0.6);
    const toRoot = (lx: number, ly: number): P => {
      const c = Math.cos(this.lean);
      const s = Math.sin(this.lean);
      const x = bodyX + lx * sx * c - ly * sy * s;
      return { x: x * flip, y: bodyY + lx * sx * s + ly * sy * c };
    };

    // --- Legs: sludge columns stretched hip to ankle; boots on the floor.
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]!;
      const fx = (f.x - this.root.x) * flip;
      const fy = f.y - this.root.y - (f.sw ? hump(f.sw.t) * 26 : 0);
      const hip = toRoot(g.hips[i]!.x, g.hips[i]!.y);
      const hx = hip.x * flip;
      const hy = hip.y;
      const ax = fx;
      const ay = fy - ANKLE;
      const len = Math.max(10, Math.hypot(ax - hx, ay - hy));
      R.legs[i]!.setPosition(hx, hy).setRotation(Math.atan2(ay - hy, ax - hx) - PI / 2).setScale(1 + melt * 0.3 + (SL_LEG - len) * 0.004, (len + 10) / SL_LEG);
      // A lifted boot tips: toe up in profile, rocking a little seen from the front or behind.
      const tip = f.sw ? Math.sin(f.sw.t * PI) : 0;
      R.boots[i]!.setPosition(ax, ay + 10).setRotation(side ? -tip * 0.22 : tip * 0.1 * (i ? 1 : -1)).setScale(1, 1 - melt * 0.2);
    }
    // Front and back, the nearer foot (lower on the screen) is drawn over the other.
    if (!side) {
      const near = this.feet[0]!.y > this.feet[1]!.y ? 0 : 1;
      if (R.box.getIndex(R.boots[near]!) < R.box.getIndex(R.boots[1 - near]!)) {
        R.box.moveAbove(R.legs[near]!, R.boots[1 - near]!);
        R.box.moveAbove(R.boots[near]!, R.legs[near]!);
      }
    }

    // --- The vat: the fluid sloshes with its steps, drains as the goo gathers, boils enraged.
    this.sloshV += (-40 * this.slosh - 4 * this.sloshV - this.sv * 2 - (vx - this.prevVx) * 0.02) * dt;
    this.prevVx = vx;
    this.slosh += this.sloshV * dt;
    const levelGoal = b.dead ? Math.max(0.02, 0.78 - dk * 2) : flinging ? lerp(0.78, 0.36, smooth(k)) : 0.78;
    this.level = lerp(this.level, levelGoal, Math.min(1, dt * (flinging || b.dead ? 6 : 0.8)));
    const glowC = b.dead ? 0x304020 : rage ? (Math.floor(time * 10) % 2 ? 0xd8ff60 : LIME) : LIME;
    if (R.vat) {
      R.vat.fluid.setScale(g.fluidX, this.level / 0.78 * 0.86).setRotation(this.slosh * (side ? 0.2 : 0.12)).setTint(rage ? 0xe0ff80 : 0xffffff);
      R.vat.glow.setTint(glowC).setScale((0.8 + (rage ? 0.25 : 0) + Math.sin(time * 4) * 0.05 + k * 0.2) * (side ? 0.8 : 1)).setAlpha(b.dead ? 0.15 * (1 - dk) : 0.55 + (rage ? 0.2 : 0));
      this.drawVat(R, dt, rage, b.dead);
    }
    // From behind, the vat glows through its porthole.
    if (R.port) R.port.setTint(glowC).setScale(0.42 + Math.sin(time * 4) * 0.04 + k * 0.15 + (rage ? 0.12 : 0)).setAlpha(b.dead ? 0.1 * (1 - dk) : 0.6 + (rage ? 0.25 : 0));
    if (b.dead && !this.cracked && dk > 0.25) this.crack(toRoot(g.vat?.x ?? 0, g.vat?.y ?? -104));

    // --- The head: sunk in the muck, peering at the cadet; pink lenses, flashing enraged; going dark at death.
    const look = side ? 0 : Math.max(-1, Math.min(1, (p.x - b.x) / 6));
    const hd = { x: g.head.x + look * 4 - (side ? rear * 6 : 0), y: g.head.y + rear * 4 + melt * 20 };
    R.head.setPosition(hd.x, hd.y).setRotation(side ? -rear * 0.1 + lurch * 0.1 : 0);
    const lensA = b.dead ? Math.max(0, 1 - dk * 2) : rage ? 0.75 + 0.25 * Math.sin(time * 16) : 0.85 + 0.15 * Math.sin(time * 3);
    R.lenses.forEach((l, i) => {
      const o = g.lenses[i]!;
      const c = Math.cos(R.head.rotation);
      const s = Math.sin(R.head.rotation);
      const x = hd.x + o.x * c - o.y * s + look * 2;
      const y = hd.y + o.x * s + o.y * c;
      l.setPosition(x, y).setTint(b.dead ? 0x402030 : 0xff8ac8).setAlpha(lensA);
      R.lensGlow[i]!.setPosition(x + (side ? 4 : 0), y).setScale(0.28 + (rage ? 0.12 : 0) + k * 0.1).setAlpha(lensA * 0.9);
    });

    // --- The great hand: hanging heavy, swinging with the gait; up and back for the fling; the overhead throw.
    const gait = swing < 0 ? 0 : Math.sin(swingT * PI) * (swing === 1 ? 1 : -0.6);
    let wt: P = { x: g.hang.x + (side ? gait * 22 - fwd * 0.08 : 0), y: g.hang.y + (side ? 0 : gait * 6) + bob * 3 };
    let at = g.hangA + (side ? gait * 0.2 : 0);
    let hs = 1;
    if (flinging) {
      // Swung up fast, then held high while the goo swells.
      const u = smooth(k / 0.38);
      wt = lerpP(wt, g.wind, u);
      wt.y -= Math.max(0, k - 0.4) * 12;
      at = lerp(g.hangA, g.windA, u);
    } else if (throwing) {
      if (thr < 0.3) {
        const u = smooth(thr / 0.3);
        wt = lerpP(g.wind, g.rel, u);
        at = lerp(g.windA, g.relA, u);
        hs = lerp(1, g.relS, u);
      } else {
        const u = smooth((thr - 0.3) / 0.7);
        wt = lerpP(g.rel, wt, u);
        at = lerp(g.relA, g.endA, u);
        hs = lerp(g.relS, 1, u);
      }
    } else if (this.armA > PI * 1.75 || this.armA < -PI) at = g.endA;
    if (b.dead) {
      wt = { x: g.hang.x * 1.05, y: g.hang.y + 40 };
      at = g.hangA;
    }
    const fastArm = flinging ? 14 : throwing ? 30 : 5;
    const ka = Math.min(1, dt * fastArm);
    if (this.turned) {
      this.wrist = { ...wt };
      this.armA = at;
      this.handS = hs;
    }
    this.wrist.x = lerp(this.wrist.x, wt.x, ka);
    this.wrist.y = lerp(this.wrist.y, wt.y, ka);
    this.armA = lerp(this.armA, at, ka);
    this.handS = lerp(this.handS, hs, ka);
    // Back to hanging the long way round: the angle settles to its plain value.
    if (!flinging && !throwing && Math.abs(this.armA - g.endA) < 0.05 && g.endA !== g.hangA) this.armA = g.hangA;
    const sh = { x: g.shoulder.x, y: g.shoulder.y + melt * 30 };
    const el = elbow(sh.x, sh.y, this.wrist.x, this.wrist.y, g.bend);
    const r1 = Math.atan2(el.y - sh.y, el.x - sh.x) - PI / 2;
    const ex = el.x;
    const ey = el.y;
    const wd = Math.atan2(this.wrist.y - ey, this.wrist.x - ex);
    const wx = ex + Math.cos(wd) * SL_ARM.fore;
    const wy = ey + Math.sin(wd) * SL_ARM.fore;
    R.upper.setPosition(sh.x, sh.y).setRotation(r1);
    R.fore.setPosition(ex, ey).setRotation(wd - PI / 2);
    // The fingers curl round the ball as it gathers.
    const hr = this.armA - PI / 2;
    R.hand.setPosition(wx, wy).setRotation(hr).setScale(this.handS * (1 - k * 0.12), this.handS * (1 - k * 0.2));
    const ux = Math.cos(this.armA);
    const uy = Math.sin(this.armA);
    const palm = { x: wx + ux * 56 * this.handS, y: wy + uy * 56 * this.handS };
    // The ball: swelling in the hand, gone when thrown.
    if (flinging && k > 0.05) {
      const gk = smooth((k - 0.05) / 0.85);
      const ball = { x: palm.x + ux * 8, y: palm.y + uy * 8 };
      R.blob.setVisible(true).setPosition(ball.x, ball.y).setScale(0.4 + gk * 1.05 + Math.sin(time * 20) * 0.05 * gk).setRotation(time * 3).setTint(rage ? 0xe8ff90 : 0xffffff);
      // Goo flowing up into it: out of the vat (from behind, out of the tanks' tops).
      if (Math.random() < 0.6) {
        const src = g.vat ? { x: g.vat.x + (Math.random() - 0.5) * g.vatW * 0.7, y: g.vat.y - 40 } : { x: (Math.random() < 0.5 ? -58 : 58), y: -300 };
        const a = toRoot(src.x, src.y);
        const t = toRoot(ball.x, ball.y);
        this.puff('bsl_limeDrop', a.x, a.y, { vx: (t.x - a.x) * 2.6, vy: (t.y - a.y) * 2.6, drag: 0.5, life: 0.36, s0: 0.9, s1: 0.4, alpha: 1, rot: Math.atan2(t.y - a.y, t.x - a.x) + PI / 2, back: view === 'back' });
      }
      if (Math.random() < 0.3) {
        const t = toRoot(ball.x, ball.y);
        this.puff('bsl_glow', t.x, t.y, { life: 0.3, s0: 0.3, s1: 0.8, alpha: 0.5, add: true, tint: LIME });
      }
    } else R.blob.setVisible(false);

    // --- The goo cannon: hanging at its side (in profile held out ahead), braced as it rears, bucking with the throw.
    const brace = rear * 0.6 - lurch * 0.5;
    const out = view === 'back' ? -1 : 1;
    const cannonA = b.dead ? g.cannonA + 0.3 * out : g.cannonA + (side ? -gait * 0.06 + bob * 0.03 - rear * 0.45 + lurch * 0.3 : out * (-gait * 0.12 + bob * 0.04 + brace * 0.5));
    R.cannon.setRotation(cannonA).setPosition(g.cannon.x, g.cannon.y + melt * 30);
    const nozzle = { x: g.cannon.x + Math.cos(cannonA) * 128, y: g.cannon.y + melt * 30 + Math.sin(cannonA) * 128 };
    R.cannonGlow.setPosition(nozzle.x, nozzle.y).setScale(0.3 + Math.sin(time * 5) * 0.04 + (rage ? 0.1 : 0)).setAlpha(b.dead ? 0 : side ? 0.5 : 0.6);

    // --- Tanks: rattling with each step; fumes from their stacks (thick and many enraged).
    R.tanks.forEach((t, i) => t.setPosition(g.tanks[i]!.x, g.tanks[i]!.y - Math.abs(this.sq) * 4 * (i ? 1 : -1) + melt * 40));
    this.fumeT -= dt;
    if (this.fumeT <= 0) {
      this.fumeT = b.dead ? 0.1 : rage ? 0.05 : 0.16;
      const i = Math.random() < 0.5 ? 0 : 1;
      const t = R.tanks[i]!;
      const h = g.tanks[i]!.h;
      const top = toRoot(t.x + Math.sin(t.rotation) * h, t.y - Math.cos(t.rotation) * h);
      this.puff('smoke', top.x, top.y, { vx: (Math.random() - 0.5) * 30 - vx * 0.2, vy: -50 - Math.random() * 40, drag: 0.6, life: 1.8, s0: 0.35, s1: 1.7, alpha: 0.5, tint: b.dead ? 0x404838 : rage ? 0xa8d060 : FUME, world: true, spin: 0.5 });
      if (rage || Math.random() < 0.3) this.puff('bsl_glow', top.x, top.y - 10, { vx: (Math.random() - 0.5) * 20, vy: -70, life: 0.9, s0: 0.2, s1: 0.5, alpha: 0.45, add: true, tint: LIME, world: true });
    }

    // --- Enraged: it boils. Bubbles rise and pop all over its skin, a lime haze round it.
    R.aura.setScale(3.4 + Math.sin(time * 6) * 0.15, 3).setAlpha(b.dead ? 0 : rage ? 0.3 + Math.sin(time * 9) * 0.06 : 0.13);
    // The veins pulse with its heartbeat, racing enraged, flaring as it gathers goo.
    const beat = Math.max(0, Math.sin(time * (rage ? 9 : 3))) ** 3;
    R.veins.setTint(rage ? 0xd8ff70 : LIME).setAlpha(b.dead ? Math.max(0, 0.6 - dk) : 0.25 + beat * 0.45 + k * 0.4 + (rage ? 0.2 : 0));
    this.boilT -= dt;
    if (this.boilT <= 0 && !b.dead) {
      this.boilT = rage ? 0.03 : 0.22;
      const a = Math.random() * PI * 2;
      const d = Math.sqrt(Math.random());
      const q = toRoot(Math.cos(a) * 120 * d, -190 + Math.sin(a) * 100 * d);
      this.puff('bsl_bubble', q.x, q.y, { vy: rage ? -40 : -10, life: rage ? 0.35 : 0.5, s0: 0.3, s1: rage ? 1.3 : 0.9, alpha: 0.9 });
      if (rage && Math.random() < 0.3) this.puff('smoke', q.x, q.y, { vy: -90, life: 0.8, s0: 0.3, s1: 1, alpha: 0.35, tint: 0xc8f090, world: true });
    }

    // --- Goo strands stretching and snapping into drops; drips falling off it and splatting on the floor.
    for (const st of R.strands) {
      st.t += dt / st.dur * (rage ? 1.6 : 1) * (moving > 20 ? 1.4 : 1);
      let x = st.x;
      let y = st.y;
      let rot = -this.lean * 0.8;
      if (st.x === -1) {
        // The hand's: off its middle finger, swinging.
        x = wx + ux * 118 * this.handS;
        y = wy + uy * 118 * this.handS;
        rot = (this.armA - PI / 2) * 0.25 - this.lean;
      }
      const len = 0.3 + st.t * 1.3;
      st.img.setPosition(x, y).setScale(1 - st.t * 0.35, len).setRotation(rot + Math.sin(time * 3 + st.dur) * 0.08);
      st.img.setVisible(!(st.x === -1 && (flinging || throwing)) && !b.dead);
      if (st.t >= 1) {
        st.t = 0;
        st.dur = 1.2 + Math.random() * 1.4;
        if (st.img.visible) {
          const q = toRoot(x, y + 40 * len);
          this.fall(q.x, q.y, false);
        }
      }
    }
    this.dripT -= dt;
    if (this.dripT <= 0) {
      this.dripT = rage ? 0.12 : 0.3;
      const a = Math.random() < 0.7;
      const q = a ? toRoot((Math.random() - 0.5) * 220, -64 - Math.random() * 30) : toRoot(nozzle.x, nozzle.y);
      this.fall(q.x, q.y, !a);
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

  /** A heavy footfall: a splash of sludge, drops flying, the body wobbling. */
  private footfall(x: number, y: number): void {
    this.sv += 2.4;
    this.puff('bsl_splat', x, y - 2, { life: 1.1, s0: 0.5, s1: 1.15, alpha: 0.95, rot: 0, world: true, back: true });
    for (let k = 0; k < 6; k++) {
      const a = -PI * (0.1 + Math.random() * 0.8);
      const v = 160 + Math.random() * 160;
      this.puff('bsl_drop', x + (Math.random() - 0.5) * 50, y - 10, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 1100, life: 0.45, s0: 0.8, s1: 0.6, alpha: 1, world: true, rot: 0 });
    }
    this.puff('smoke', x, y - 6, { vx: 0, vy: -20, drag: 2, life: 0.7, s0: 0.4, s1: 0.9, alpha: 0.3, tint: FUME, world: true });
  }

  /** It lets go: the arm whips over, goo spatters off the hand the way it faces (at the cadet). */
  private release(R: Rig): void {
    this.throwT = 0;
    const flip = R.box.scaleX;
    const hx = (R.body.x + R.hand.x * R.body.scaleX) * flip;
    const hy = R.body.y + R.hand.y * R.body.scaleY;
    // The way it throws, on the screen: towards us, away up the screen, or ahead in profile.
    const base = R.view === 'front' ? PI / 2 : R.view === 'back' ? -PI / 2 : flip > 0 ? -0.3 : PI + 0.3;
    for (let k = 0; k < 10; k++) {
      const a = base + (Math.random() - 0.5) * 1.2;
      const v = 260 + Math.random() * 260;
      this.puff('bsl_limeDrop', hx, hy, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 100, g: 900, life: 0.55, s0: 1, s1: 0.6, alpha: 1, rot: 0, back: R.view === 'back' });
    }
    this.puff('bsl_glow', hx, hy, { life: 0.3, s0: 0.6, s1: 1.6, alpha: 0.8, add: true, tint: LIME });
    this.sv -= 1.6;
  }

  /** A drop falls from (x, y) (root px) and splats when it reaches the floor. */
  private fall(x: number, y: number, lime: boolean): void {
    const h = Math.max(10, -y);
    const t = Math.sqrt((2 * h) / 1000);
    this.puff(lime ? 'bsl_limeDrop' : 'bsl_drop', x, y, { vy: 0, g: 1000, life: t, s0: 0.8, s1: 0.9, alpha: 1, world: true, rot: 0 });
    this.drops.push({ x: this.root.x + x, at: this.now + t, lime });
  }

  /** The vat's bubbles, rising through the fluid (drawn between the fluid and the glass). */
  private drawVat(R: Rig, dt: number, rage: boolean, dead: boolean): void {
    const v = R.geo.vat!;
    const gfx = R.vat!.gfx.clear();
    const top = v.y + 42 - 92 * this.level / 0.78 * 0.86 + 10;
    const want = dead ? 0 : rage ? 22 : 8;
    const half = R.geo.vatW / 2;
    while (this.bubbles.length < want) this.bubbles.push({ x: (Math.random() - 0.5) * 2, y: v.y + 40, r: 2 + Math.random() * 4, v: 40 + Math.random() * 60 });
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const q = this.bubbles[i]!;
      q.y -= q.v * dt * (rage ? 2 : 1);
      if (q.y < top || this.bubbles.length > want) {
        this.bubbles.splice(i, 1);
        continue;
      }
      // x is kept -1..1 across the vat, so the bubbles fit whichever view's vat they're in.
      const x = v.x + q.x * half + Math.sin(q.y * 0.1 + i) * 2;
      gfx.lineStyle(1.6, 0xf4ffe0, 0.9).strokeCircle(x, q.y, q.r);
      gfx.fillStyle(0xffffff, 0.8).fillCircle(x - q.r * 0.35, q.y - q.r * 0.35, q.r * 0.3);
    }
    // The surface foams when it boils.
    if (rage && !dead) for (let k = 0; k < 6; k++) gfx.fillStyle(0xf4ffe0, 0.6).fillCircle(v.x - half * 0.9 + k * half * 0.36 + Math.sin(this.now * 9 + k) * 3, top, 3 + Math.random() * 2);
  }

  /** The vat cracks as it dies: glass and toxic fluid burst out (from the porthole, seen from behind). */
  private crack(at: P): void {
    this.cracked = true;
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * PI * 2;
      const v = 200 + Math.random() * 260;
      this.puff('bsl_glass', at.x, at.y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, g: 1100, life: 0.7, s0: 1.2, s1: 0.8, alpha: 1, spin: 12 });
      this.puff('bsl_limeDrop', at.x, at.y, { vx: Math.cos(a) * v * 0.7, vy: Math.sin(a) * v * 0.7 - 160, g: 1000, life: 0.6, s0: 1.1, s1: 0.7, alpha: 1 });
    }
    this.puff('bsl_glow', at.x, at.y, { life: 0.5, s0: 0.8, s1: 2.6, alpha: 0.9, add: true, tint: LIME });
    for (const v of ['front', 'side'] as const) this.rigs[v].vat!.glass.setAlpha(0.35);
  }
}
