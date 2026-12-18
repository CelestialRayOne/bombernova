// The Meteor Caller's rig: a stone colossus floating on its asteroid over a turning rune circle, a celestial orb above
// its helm in two armillary rings, small meteors orbiting it. Three drawn views (owner, 2026-12-18: four sides, turning
// at once the way a cadet does): its front (the star disc in its chest, the visor), its back (shoulder blades, a bronze
// spine and the rack that holds its telescope, mast and dish) and its profile (the disc's rim side-on, the instruments
// jutting behind), mirrored for the left. Each call is a spectacle that grows with the meteors: the small ones (every
// 2 s) a raised hand and a thin shaft of light into the sky; the 2x2 volley both arms up, a beam and rings flaring; the
// 3x3 volley the apocalypse: a blazing beam, the sky burning, lightning, the ground's stones lifting.
import Phaser from 'phaser';
import { METEOR } from '../../../core/bossBrains';
import type { Dir } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { MC_ARM } from '../../art/bossArt/meteor';
import { BossLook, type Box, clamp01, hump, type Img, lerp, smooth, type View } from './look';

const BASE_Y = -122;
const TORSO_Y = -96;
const DISC_Y = -176;
const HEAD_Y = -258;
const CROWN_Y = -292;
const ORB_Y = -336;
/** The floor's rune circle. */
const CIRCLE = { y: -10, rx: 138, ry: 50 };
const ORBIT = { y: -180, rx: 182, ry: 50, tilt: 0.12 };
const SKY = -1250;
/** The mast's lamp, above its foot. */
const MAST_TOP = 110;

const LAV = 0x9a86b8;
const FIRE = 0xffb46b;
const HOT = 0xff6a2a;
const PALE = 0xe8dcff;
/** The far arm side-on, in shadow. */
const FAR = 0x948cae;

interface Pt {
  x: number;
  y: number;
}

/** Where each view puts its parts (rig px; the side view faces +x). */
interface Lay {
  /** Arm 0 and arm 1 (on the screen's left and right; side-on, the far and the near one). */
  shoulders: readonly [Pt, Pt];
  /** The way each arm swings up: out to its side (front, back) or forwards (side-on). */
  swing: readonly [number, number];
  head: Pt;
  /** The visor's glow, from the head's pivot (none from behind). */
  eyes: Pt | null;
  scope: Pt;
  dish: Pt;
  mast: Pt;
  /** The star disc (side-on, squeezed to its edge). */
  disc: { x: number; sx: number } | null;
}

const LAYS: Record<View, Lay> = {
  front: {
    shoulders: [{ x: -100, y: -226 }, { x: 100, y: -226 }], swing: [-1, 1], head: { x: 0, y: HEAD_Y }, eyes: { x: 0, y: 2 },
    scope: { x: -80, y: -232 }, dish: { x: 72, y: -244 }, mast: { x: -58, y: -240 }, disc: { x: 0, sx: 1 },
  },
  back: {
    shoulders: [{ x: -100, y: -226 }, { x: 100, y: -226 }], swing: [-1, 1], head: { x: 0, y: HEAD_Y }, eyes: null,
    scope: { x: 80, y: -232 }, dish: { x: -72, y: -258 }, mast: { x: 58, y: -240 }, disc: null,
  },
  side: {
    shoulders: [{ x: -12, y: -224 }, { x: -4, y: -216 }], swing: [1, 1], head: { x: 14, y: HEAD_Y - 4 }, eyes: { x: 34, y: 2 },
    scope: { x: -60, y: -232 }, dish: { x: -66, y: -250 }, mast: { x: -50, y: -244 }, disc: { x: 64, sx: 0.26 },
  },
};

interface Rock {
  back: Img;
  front: Img;
  glow: Img;
  a: number;
  r: number;
  spin: number;
  rot: number;
  /** Fallen at death: where it is (root px) and how fast. */
  fx: number;
  fy: number;
  vy: number;
}

interface ArmParts {
  upper: Img;
  fore: Img;
  hand: Img;
  palm: Img;
  pauldron: Img;
}

/** One view's parts. */
interface Rig {
  box: Box;
  base: Img;
  baseRunes: Img;
  torso: Img;
  torsoRunes: Img;
  head: Img;
  headRunes: Img | null;
  eyes: Img | null;
  crown: Img;
  orb: Img;
  orbGlow: Img;
  rings: Img[];
  arms: ArmParts[];
  scope: Img;
  scopeGlow: Img;
  dish: Img;
  mast: Img;
  mastGlow: Img;
  discBox: Box | null;
  disc: Img | null;
  discGlow: Img | null;
  /** Parts shaded darker (the far arm side-on). */
  far: Img[];
}

export class MeteorLook extends BossLook {
  private shared!: Box;
  private aura!: Img;
  private orbHalo!: Img;
  private backGfx!: Phaser.GameObjects.Graphics;
  private orbitBack!: Box;
  private orbitFront!: Box;
  private rigs!: Record<View, Rig>;
  private beam!: Img;
  private beamCore!: Img;
  private beamWide!: Img;
  private skyGlow!: Img;
  /** The arms' pose, shared by the views: how far up, how bent. */
  private arms = [{ raise: 0.3, bend: 0.4 }, { raise: 0.3, bend: 0.4 }];
  private rocks: Rock[] = [];
  private lean = 0;
  /** The last call's power (1 small, 2 the 2x2 volley, 3 the 3x3) and how far its flare has gone (s). */
  private callPow = 0;
  private callT = 9;
  private prevSmall = -1;
  private prevDue2 = -1;
  private prevDue3 = -1;
  private prevNext3 = -1;
  /** How strongly it is channelling a volley (0..3), eased. */
  private chan = 0;
  private circleA = 0;
  private orbitA = 0;
  private discA = 0;
  private ringA = 0;
  /** The telescope's angle as the front view shows it (the back mirrors it, the profile tips it back). */
  private scopeA = -2.45;
  private shake = 0;
  private wave = -1;
  private wavePow = 1;
  private dustT = 0;
  private fumeT = 0;
  private landed = false;
  private readonly starPts = Array.from({ length: 8 }, () => new Phaser.Math.Vector2());

  protected build(): void {
    const s = this.scene;
    this.backGfx = s.add.graphics();
    this.root.add(this.backGfx);
    this.orbitBack = this.box();
    this.shared = this.box();
    this.aura = this.glow(this.shared, LAV, 3.4, 'bme_glow').setPosition(0, -200);
    this.orbHalo = this.glow(this.shared, LAV, 1.6, 'bme_glow').setPosition(0, ORB_Y);
    this.rigs = { front: this.buildFront(), back: this.buildBack(), side: this.buildSide() };
    this.orbitFront = this.box();
    for (let k = 0; k < 6; k++) {
      const r: Rock = {
        back: this.part('bme_rock', this.orbitBack),
        front: this.part('bme_rock', this.orbitFront),
        glow: this.glow(this.orbitFront, HOT, 0.5, 'bme_glow'),
        a: (k % 3) * ((Math.PI * 2) / 3) + (k >= 3 ? Math.PI / 3 : 0),
        r: k >= 3 ? 1.14 : 1,
        spin: (k % 2 ? 1 : -1) * (1 + k * 0.3),
        rot: k,
        fx: 0,
        fy: 0,
        vy: 0,
      };
      this.rocks.push(r);
    }
    // The beam into the sky and the burning sky (over everything).
    this.skyGlow = s.add.image(0, SKY + 300, 'bme_glow').setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.beam = s.add.image(0, 0, 'bme_beam').setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.beamCore = s.add.image(0, 0, 'bme_beam').setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.beamWide = s.add.image(0, 0, 'bme_beam').setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.root.add([this.skyGlow, this.beamWide, this.beam, this.beamCore]);
  }

  /** An arm's limbs (its pauldron comes later, wherever the view draws it). */
  private limbs(box: Box, hand: string, palmBehind: boolean, far: Img[] | null): ArmParts {
    const t = !far;
    const upper = this.part('bme_upper', box, t);
    const fore = this.part('bme_fore', box, t);
    const palmB = palmBehind ? this.glow(box, FIRE, 0.35, 'bme_glow') : null;
    const h = this.part(hand, box, t);
    const palm = palmB ?? this.glow(box, FIRE, 0.35, 'bme_glow');
    far?.push(upper, fore, h);
    return { upper, fore, hand: h, palm, pauldron: h };
  }

  private pauldron(box: Box, arm: ArmParts, flip: boolean, far: Img[] | null): void {
    arm.pauldron = this.part('bme_pauldron', box, !far).setFlipX(flip);
    far?.push(arm.pauldron);
  }

  /** The orb in its two rings and its glow (the same in every view: a sphere). */
  private orbParts(box: Box): Pick<Rig, 'orb' | 'orbGlow' | 'rings'> {
    const r0 = this.part('bme_ring', box);
    const orbGlow = this.glow(box, PALE, 0.8, 'bme_glow');
    const orb = this.part('bme_orb', box, false);
    const r1 = this.part('bme_ring', box);
    return { orb, orbGlow, rings: [r0, r1] };
  }

  /** A glowing overlay (white, tinted by the rig). */
  private lit(box: Box, key: string): Img {
    return this.part(key, box, false).setBlendMode(Phaser.BlendModes.ADD);
  }

  private buildFront(): Rig {
    const box = this.box();
    // Its back's instruments, peeking out behind it.
    const mast = this.part('bme_mast', box).setScale(0.95);
    const mastGlow = this.glow(box, FIRE, 0.35, 'bme_glow');
    const dish = this.part('bme_dishR', box);
    const scope = this.part('bme_scope', box).setFlipY(true);
    const scopeGlow = this.glow(box, PALE, 0.4, 'bme_glow');
    const base = this.part('bme_base', box).setPosition(0, BASE_Y);
    const baseRunes = this.lit(box, 'bme_baseRunes').setPosition(0, BASE_Y);
    // The arm on the left behind the chest, the right one in front.
    const a0 = this.limbs(box, 'bme_hand', false, null);
    this.pauldron(box, a0, true, null);
    const torso = this.part('bme_torso', box).setPosition(0, TORSO_Y);
    const torsoRunes = this.lit(box, 'bme_torsoRunes').setPosition(0, TORSO_Y);
    const discGlow = this.glow(box, LAV, 0.9, 'bme_glow').setPosition(0, DISC_Y);
    const disc = this.part('bme_disc', box).setPosition(0, DISC_Y);
    const crown = this.part('bme_crown', box);
    const head = this.part('bme_head', box);
    const eyes = this.lit(box, 'bme_eyes');
    const orb = this.orbParts(box);
    const a1 = this.limbs(box, 'bme_hand', false, null);
    this.pauldron(box, a1, false, null);
    return {
      box, base, baseRunes, torso, torsoRunes, head, headRunes: null, eyes, crown, ...orb, arms: [a0, a1], scope, scopeGlow,
      dish, mast, mastGlow, discBox: null, disc, discGlow, far: [],
    };
  }

  private buildBack(): Rig {
    const box = this.box();
    const base = this.part('bme_baseB', box).setPosition(0, BASE_Y);
    const baseRunes = this.lit(box, 'bme_baseBRunes').setPosition(0, BASE_Y);
    // Mirrored: now the right arm is the one behind. The palms face away, their fire spilling round the fingers.
    const a1 = this.limbs(box, 'bme_handB', true, null);
    const torso = this.part('bme_torsoB', box).setPosition(0, TORSO_Y);
    const torsoRunes = this.lit(box, 'bme_torsoBRunes').setPosition(0, TORSO_Y);
    const a0 = this.limbs(box, 'bme_handB', true, null);
    const crown = this.part('bme_crown', box);
    const head = this.part('bme_headB', box);
    const headRunes = this.lit(box, 'bme_headBRunes');
    const orb = this.orbParts(box);
    // The instruments on its back, towards us now, under the shoulders' pauldrons.
    const mast = this.part('bme_mast', box).setScale(0.95);
    const mastGlow = this.glow(box, FIRE, 0.35, 'bme_glow');
    const dish = this.part('bme_dish', box);
    const scope = this.part('bme_scope', box);
    const scopeGlow = this.glow(box, PALE, 0.4, 'bme_glow');
    this.pauldron(box, a0, true, null);
    this.pauldron(box, a1, false, null);
    return {
      box, base, baseRunes, torso, torsoRunes, head, headRunes, eyes: null, crown, ...orb, arms: [a0, a1], scope, scopeGlow,
      dish, mast, mastGlow, discBox: null, disc: null, discGlow: null, far: [],
    };
  }

  private buildSide(): Rig {
    const box = this.box();
    const far: Img[] = [];
    // Far side: the dish, the far arm (in shadow), the mast behind the chest.
    const dish = this.part('bme_dishS', box);
    const a0 = this.limbs(box, 'bme_handS', false, far);
    this.pauldron(box, a0, false, far);
    const mast = this.part('bme_mast', box).setScale(0.95);
    const mastGlow = this.glow(box, FIRE, 0.35, 'bme_glow');
    const base = this.part('bme_baseS', box).setPosition(0, BASE_Y);
    const baseRunes = this.lit(box, 'bme_baseSRunes').setPosition(0, BASE_Y);
    const torso = this.part('bme_torsoS', box).setPosition(0, TORSO_Y);
    const torsoRunes = this.lit(box, 'bme_torsoSRunes').setPosition(0, TORSO_Y);
    // The star disc in its rim, seen edge-on: a squeezed box, so it still turns.
    const discBox = this.box(box, LAYS.side.disc!.x, DISC_Y).setScale(LAYS.side.disc!.sx, 1);
    const discGlow = this.glow(discBox, LAV, 0.9, 'bme_glow');
    const disc = this.part('bme_disc', discBox);
    // The telescope jutting up and back behind its head.
    const scope = this.part('bme_scope', box).setFlipY(true);
    const scopeGlow = this.glow(box, PALE, 0.4, 'bme_glow');
    const crown = this.part('bme_crown', box);
    const head = this.part('bme_headS', box);
    const headRunes = this.lit(box, 'bme_headSRunes');
    const eyes = this.lit(box, 'bme_eyesS');
    const orb = this.orbParts(box);
    const a1 = this.limbs(box, 'bme_handS', false, null);
    this.pauldron(box, a1, false, null);
    return {
      box, base, baseRunes, torso, torsoRunes, head, headRunes, eyes, crown, ...orb, arms: [a0, a1], scope, scopeGlow,
      dish, mast, mastGlow, discBox, disc, discGlow, far,
    };
  }

  /** Is a volley on (from its first meteor until the last has landed)? */
  private volley(b: BossState, w: World, s?: 2 | 3): boolean {
    const m = b.mem ?? {};
    const live = (k: 2 | 3) => (m[`left${k}`] ?? 0) > 0 || w.time < (m[`end${k}`] ?? 0) - METEOR.rest;
    return s ? live(s) : live(2) || live(3);
  }

  /** Through a volley it faces the cadet it rains on (it may drift away from them, back turned, between). */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    const f = super.forcedFacing(b, w);
    if (f !== null || b.dead || !this.volley(b, w)) return f;
    const q = w.players.filter((c) => !c.dead).sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0] ?? w.player;
    const dx = q.x - b.x;
    const dy = q.y - b.y;
    const want: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 1 : 3) : dy >= 0 ? 2 : 0;
    // Round to the other axis only when that way clearly wins (no flicker on a diagonal).
    const across = want % 2 !== this.dir % 2;
    if (across && Math.max(Math.abs(dx), Math.abs(dy)) < Math.min(Math.abs(dx), Math.abs(dy)) * 1.3) return this.dir;
    return want;
  }

  /** A point in the shown view's box, in the root's space. */
  private toRoot(x: number, y: number): Pt {
    const bx = this.rigs[this.faceView].box;
    const c = Math.cos(bx.rotation);
    const s = Math.sin(bx.rotation);
    const X = x * bx.scaleX;
    return { x: bx.x + X * c - y * s, y: bx.y + X * s + y * c };
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const m = b.mem ?? {};
    const p = w.players.reduce((a, q) => (!q.dead && Math.hypot(q.x - b.x, q.y - b.y) < Math.hypot(a.x - b.x, a.y - b.y) ? q : a), w.player);
    const view = this.faceView;
    const lay = LAYS[view];
    const side = view === 'side';
    if (this.turned) for (const v of ['front', 'back', 'side'] as const) this.rigs[v].box.setVisible(v === view);
    const R = this.rigs[view];
    const rage = b.enraged && !b.dead;
    const vx = this.vel.x;
    const vy = this.vel.y;
    const speed = Math.hypot(vx, vy);
    const moveK = clamp01((speed - 20) / 120);

    // --- Calls: the small meteors (its clock re-armed), each big meteor (its next one's time moving on).
    const small = m.small ?? 0;
    const due2 = m.due2 ?? 0;
    const due3 = m.due3 ?? 0;
    if (this.prevSmall >= 0 && small > this.prevSmall) this.call(1);
    if (this.prevDue2 >= 0 && due2 !== this.prevDue2) this.call(2);
    if (this.prevDue3 >= 0 && due3 !== this.prevDue3) this.call(3);
    if (this.prevNext3 >= 0 && (m.next3 ?? 0) !== this.prevNext3) this.announce();
    this.prevSmall = small;
    this.prevDue2 = due2;
    this.prevDue3 = due3;
    this.prevNext3 = m.next3 ?? 0;
    this.callT += dt;
    const flare = this.callPow ? Math.max(0, 1 - this.callT / (0.35 + this.callPow * 0.2)) : 0;
    const rise = this.callPow ? clamp01(this.callT / 0.1) : 0;
    const callK = flare * rise;
    const chanGoal = b.dead ? 0 : this.volley(b, w, 3) ? 3 : this.volley(b, w, 2) ? 2 : 0;
    this.chan = lerp(this.chan, chanGoal, Math.min(1, dt * (chanGoal > this.chan ? 5 : 2)));
    const c2 = clamp01(this.chan / 2);
    const c3 = clamp01(this.chan - 2);
    const casting = b.action === 'cast';
    const power = Math.max(callK * this.callPow, this.chan);

    // --- Death: the light goes out, it drops to the ground and cracks.
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;

    // --- Hovering: a slow bob, a lean the way it drifts, sinking as it dies.
    const bob = Math.sin(time * 1.7) * 6 + Math.sin(time * 3.1) * 2;
    const drop = b.dead ? Math.min(1, (dk / 0.5) ** 2) * 98 : 0;
    if (b.dead && dk >= 0.5 && !this.landed) {
      this.landed = true;
      // It crashes down: the orb's last light bursts out, the floor rings, stones fly.
      this.shake = 1.4;
      this.wave = 0;
      this.wavePow = 2;
      this.puff('bme_glow', 0, -200, { life: 0.5, s0: 2, s1: 5, alpha: 0.9, add: true, tint: 0xc8b0ff });
      this.burst(0, ORB_Y + 140, 20, 460, PALE);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        this.puff('smoke', Math.cos(a) * 60, -6 + Math.sin(a) * 24, { vx: Math.cos(a) * 280, vy: Math.sin(a) * 120, drag: 3, life: 0.8, s0: 0.6, s1: 1.4, alpha: 0.7, tint: 0xb4a8c8, world: true });
      }
      for (let k = 0; k < 10; k++) this.puff('bme_chip', (Math.random() - 0.5) * 160, -40, { vx: (Math.random() - 0.5) * 360, vy: -200 - Math.random() * 300, g: 1200, life: 0.8, s0: 1, s1: 0.8, alpha: 1, spin: 10, world: true });
    }
    // Side-on it leans into its drift (screen space, so the mirrored view leans the right way too); dying it tips
    // over backwards.
    const leanGoal = b.dead ? 0.1 * -this.faceFlip * smooth(dk) : side ? Math.max(-1, Math.min(1, vx / 220)) * 0.09 : 0;
    this.lean = lerp(this.lean, leanGoal, Math.min(1, dt * 4));
    this.shake = Math.max(0, this.shake - dt * 3);
    const jit = this.shake * 5 + c3 * 2.5;
    // Drifting towards us it sinks a touch and away it rises (a hint of depth in the views that can't lean).
    const depth = view === 'front' ? clamp01(vy / 200) * 6 : view === 'back' ? -clamp01(-vy / 200) * 6 : 0;
    const hover = (b.dead ? 0 : bob) + drop - c2 * 10 - c3 * 14 - callK * 4 + depth;
    const jx = (Math.random() - 0.5) * jit;
    const jy = (Math.random() - 0.5) * jit;
    R.box.setPosition(jx, hover + jy).setScale(this.faceFlip, 1).setRotation(this.lean);
    this.shared.setPosition(jx, hover + jy).setRotation(this.lean);
    // The base hangs like a pendulum, trailing the drift (side-on) or swaying (front and back).
    const along = side ? Math.abs(vx) : 0;
    R.base.setRotation(side ? -along * 0.0003 : Math.sin(time * 1.1) * 0.015).setPosition(-along * 0.02, BASE_Y + Math.sin(time * 1.7 + 0.6) * 2);
    R.baseRunes.setRotation(R.base.rotation).setPosition(R.base.x, R.base.y);
    const height = 20 + (b.dead ? 0 : bob) + drop * 0.2;
    this.shadow.setPosition(0, 2).setScale((side ? 2.7 : 2.9) - height * 0.006, 1.1 - height * 0.002).setAlpha(b.dead ? 0.55 : 0.4 + c3 * 0.1);

    // --- The rune circle on the floor, turning; flaring with each call, burning red in the 3x3.
    this.circleA += dt * (0.25 + power * 0.8) * (b.dead ? 0.2 : 1);
    this.drawCircle(time, power, c3, rage, b.dead ? 1 - dk : 1);

    // --- Rune lines: a slow breathing glow, flaring with the calls, angry red-orange enraged.
    const breathe = 0.55 + 0.2 * Math.sin(time * 2.4);
    const runeA = b.dead ? Math.max(0, 1 - dk * 1.6) * (Math.random() < 0.3 ? 0.2 : 0.6) : Math.min(1, breathe + power * 0.35 + (rage ? 0.25 + 0.2 * Math.sin(time * 9) : 0));
    const runeC = c3 > 0.3 || rage ? HOT : FIRE;
    for (const r of [R.baseRunes, R.torsoRunes, R.headRunes]) r?.setTint(runeC).setAlpha(runeA);

    this.aura.setTint(rage || c3 > 0.3 ? 0xff5a2a : LAV).setScale(3.2 + power * 0.5 + Math.sin(time * 1.7) * 0.1, 3.6 + power * 0.5).setAlpha(b.dead ? 0.2 * (1 - dk) : 0.22 + power * 0.08 + (rage ? 0.08 : 0));

    // --- The star disc: turning, faster as it calls (side-on its edge turns in the rim).
    this.discA += dt * (0.3 + power * 1.5 + (rage ? 0.6 : 0)) * (b.dead ? 0.1 : 1);
    R.disc?.setRotation(this.discA);
    R.discGlow?.setTint(rage ? HOT : LAV).setScale(0.75 + power * 0.18 + Math.sin(time * 3) * 0.04).setAlpha(b.dead ? 0 : 0.5 + power * 0.15);

    // --- The head: looks at the cadet; tips back to the sky as it calls; the eyes glow (dim to black at death).
    const lookX = view === 'front' ? Math.max(-1, Math.min(1, (p.x - b.x) / 6)) : 0;
    const lookUp = Math.max(callK * (this.callPow >= 2 ? 1 : 0.5), c2);
    const headR = (side ? -lookUp * 0.2 : view === 'front' ? -lookUp * 0.08 : 0) + dk * 0.25;
    R.head.setPosition(lay.head.x + lookX * 4, lay.head.y - lookUp * (side ? 2 : 4) + dk * 10).setRotation(headR);
    R.headRunes?.setPosition(R.head.x, R.head.y).setRotation(headR);
    const rot = (o: Pt): Pt => ({ x: R.head.x + o.x * Math.cos(headR) - o.y * Math.sin(headR), y: R.head.y + o.x * Math.sin(headR) + o.y * Math.cos(headR) });
    if (R.eyes && lay.eyes) {
      const e = rot({ x: lay.eyes.x + lookX * 2, y: lay.eyes.y - (side ? 0 : lookUp * 2) });
      const eyeC = b.dead ? 0x302040 : rage || c3 > 0.3 ? 0xff7a3a : power > 0.2 ? FIRE : PALE;
      R.eyes.setPosition(e.x, e.y).setRotation(headR).setTint(eyeC).setAlpha(b.dead ? Math.max(0, 1 - dk * 2) : 0.85 + 0.15 * Math.sin(time * 5)).setScale(1 + power * 0.08);
    }
    // The crown rides the helm's top (round its pivot as the helm tips back).
    const cr = rot({ x: -lay.head.x * 0.5, y: CROWN_Y - HEAD_Y });
    R.crown.setPosition(cr.x - lookX * 2, cr.y).setRotation(headR * 0.8);

    // --- The orb and its rings: bobbing over the crown, swelling as it calls; enraged it burns.
    const orbBob = Math.sin(time * 2.3) * 4;
    const orbY = ORB_Y + orbBob - c2 * 6 - c3 * 8 + dk * 60;
    const orbS = (1 + power * 0.12 + c3 * 0.2 + (rage ? 0.08 : 0)) * (b.dead ? Math.max(0.2, 1 - dk * 0.8) : 1);
    R.orb.setPosition(0, orbY).setScale(orbS).setRotation(time * (rage ? 1.4 : 0.5));
    const orbC = b.dead ? 0x2a2440 : rage ? (Math.floor(time * 14) % 2 ? 0xffc070 : 0xff8a3a) : c3 > 0.3 ? 0xffd8b0 : 0xffffff;
    R.orb.setTint(orbC);
    R.orbGlow.setPosition(0, orbY).setTint(rage || c3 > 0.3 ? HOT : PALE).setScale((0.7 + power * 0.2 + c3 * 0.15) * orbS + Math.sin(time * 6) * 0.05).setAlpha(b.dead ? 0 : 0.8);
    this.orbHalo.setPosition(0, orbY).setTint(rage ? 0xff5020 : c3 > 0.3 ? 0xff6a30 : LAV).setScale(1.3 + power * 0.6 + c3 * 1.4 + (rage ? 0.5 : 0)).setAlpha(b.dead ? 0 : 0.45 + power * 0.12);
    this.ringA += dt * (0.8 + power * 3 + (rage ? 1.5 : 0)) * (b.dead ? 0 : 1);
    R.rings.forEach((r, i) => {
      const tilt = i ? 0.35 + Math.sin(this.ringA * 0.5) * 0.15 : Math.abs(Math.cos(this.ringA * 0.7)) * 0.8 + 0.12;
      const fall = b.dead ? dk * dk * 200 : 0;
      r.setPosition(i ? fall * 0.3 : -fall * 0.3, orbY + fall).setScale(0.78 + power * 0.06 + c3 * 0.1, (0.78 + power * 0.06) * tilt).setRotation(i ? 0.5 + Math.sin(this.ringA * 0.3) * 0.2 : -0.3 + this.ringA * 0.15 + (b.dead ? dk * 2 : 0));
    });
    // Stars twinkling round its crown (a star map come alive), brighter as it calls.
    if (!b.dead) {
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + time * 0.25;
        const sx = R.box.x + Math.cos(a) * (64 + (i % 3) * 16);
        const sy = R.box.y + orbY + Math.sin(a) * 30 - 8;
        const tw = Math.max(0, Math.sin(time * (2.2 + i * 0.37) + i * 1.7));
        this.star(sx, sy, (3 + (i % 2) * 2.5) * (0.6 + tw * 0.6 + power * 0.15), rage ? 0xffb070 : 0xfff4d0, 0.25 + tw * 0.75);
      }
    }
    const orbRoot = this.toRoot(0, orbY);
    // Burning orb: flames licking up off it.
    this.fumeT -= dt;
    if (this.fumeT <= 0 && !b.dead && (rage || c3 > 0.3)) {
      this.fumeT = 0.04;
      this.puff('puff', orbRoot.x + (Math.random() - 0.5) * 30 * orbS, orbRoot.y - 10, { vx: (Math.random() - 0.5) * 40, vy: -140 - Math.random() * 80, drag: 1, life: 0.5, s0: 0.45 * orbS, s1: 0.1, alpha: 0.9, tint: Math.random() < 0.5 ? 0xff8a2a : 0xffd070, add: true });
    }

    // --- Arms: hanging loose (swinging as it drifts), a hand raised to call the small ones, both up for a volley.
    const sway = Math.sin(time * 1.7 + 1) * 0.06;
    const palms: Pt[] = [];
    this.arms.forEach((arm, i) => {
      const s = lay.swing[i]!;
      // The right (near) hand calls the small meteors; both rise for a volley.
      const smallK = this.callPow === 1 ? hump(clamp01(this.callT / 0.6)) * (i ? 1 : 0.35) : 0;
      const shot = this.callPow >= 2 ? callK : 0;
      const stride = Math.sin(time * 4.2) * (i ? 1 : -1) * moveK * (side ? 0.26 : 0.07);
      const trail = side ? -Math.abs(vx) * 0.0007 : 0;
      let raise = 0.28 + sway + stride + trail + smallK * 1.8 + c2 * 2.1 + c3 * 0.3 + shot * 0.15;
      let bend = 0.55 - smallK * 0.2 + c2 * 0.4;
      if (b.dead) {
        raise = lerp(arm.raise, 0.1, smooth(dk));
        bend = 0.2;
      }
      arm.raise = lerp(arm.raise, raise, Math.min(1, dt * (casting || this.chan > 0.1 ? 12 : 5)));
      arm.bend = lerp(arm.bend, bend, Math.min(1, dt * 6));
      const A = R.arms[i]!;
      const sh = lay.shoulders[i]!;
      const sx = sh.x;
      const sy = sh.y + (b.dead ? dk * 12 : 0);
      // Front and back the arm swings out to its side and the forearm folds in towards the body hanging, in over
      // the head raised. Side-on it swings forwards and the elbow bends the forearm forwards; raised, the upper arm
      // stops at the shoulder's height and the forearm stands up in front of the helm (its face stays clear).
      const up = smooth((arm.raise - 0.8) / 1.2);
      const lift = side && arm.raise > 1.2 ? 1.2 + (arm.raise - 1.2) * 0.25 : arm.raise;
      const r1 = -s * lift;
      const ex = sx - Math.sin(r1) * MC_ARM.upper;
      const ey = sy + Math.cos(r1) * MC_ARM.upper;
      const r2 = side ? -(lift + lerp(arm.bend * 0.7, 1.1, up)) : -s * (arm.raise + arm.bend * lerp(-1, 1, up));
      const hx = ex - Math.sin(r2) * MC_ARM.fore;
      const hy = ey + Math.cos(r2) * MC_ARM.fore;
      A.upper.setPosition(sx, sy).setRotation(r1);
      A.fore.setPosition(ex, ey).setRotation(r2);
      A.hand.setPosition(hx, hy).setRotation(r2 + s * 0.1).setFlipX(!side && s < 0);
      A.pauldron.setPosition(sx, sy - 4).setRotation(-s * Math.max(0, arm.raise - 0.5) * 0.25).setScale(side ? 0.88 : 1);
      const palmK = Math.max(smallK, c2, shot) * (b.dead ? 0 : 1);
      // The palm: in front of the hand facing us, its fire spilling round it from behind, at its front side-on.
      const d = view === 'back' ? 22 : 30;
      const fwd = side ? 13 : 0;
      const px = hx - Math.sin(r2) * d + Math.cos(r2) * fwd;
      const py = hy + Math.cos(r2) * d + Math.sin(r2) * fwd;
      const big = view === 'back' ? 1.35 : 1;
      A.palm.setPosition(px, py).setTint(c3 > 0.3 || rage ? HOT : FIRE).setScale((0.3 + palmK * 0.7 + Math.sin(time * 9 + i) * 0.05) * big).setAlpha((0.45 + palmK * 0.55) * (side && !i ? 0.7 : 1));
      const pr = this.toRoot(px, py);
      palms.push(pr);
      // Sparks rising from the casting hands.
      if (palmK > 0.4 && Math.random() < 0.25 + c3 * 0.4) {
        this.puff(Math.random() < 0.4 ? 'bme_glyph' : 'spark', pr.x, pr.y, { vx: (Math.random() - 0.5) * 60, vy: -120 - Math.random() * 120, drag: 1, life: 0.6, s0: 0.5, s1: 0.1, alpha: 1, add: true, tint: c3 > 0.3 ? HOT : FIRE, rot: 0 });
      }
    });
    this.shadeFar(R.far, b, time);

    // --- The back's instruments: the telescope scanning the sky, aimed straight up when it calls; the dish
    // nodding; the mast's lamp blinking.
    const scopeGoal = b.dead ? -3.0 : power > 0.3 ? -1.75 : -2.45 + Math.sin(time * 0.6) * 0.25;
    this.scopeA = lerp(this.scopeA, scopeGoal, Math.min(1, dt * (power > 0.3 ? 8 : 2)));
    const sa = view === 'back' ? Math.PI - this.scopeA : side ? this.scopeA - 0.2 : this.scopeA;
    const recoil = callK * 6;
    const sp = { x: lay.scope.x - Math.cos(sa) * recoil, y: lay.scope.y - Math.sin(sa) * recoil };
    R.scope.setRotation(sa).setPosition(sp.x, sp.y);
    R.scopeGlow.setPosition(sp.x + Math.cos(sa) * 132, sp.y + Math.sin(sa) * 132).setTint(c3 > 0.3 ? HOT : PALE).setScale(0.25 + power * 0.25 + Math.sin(time * 4) * 0.03).setAlpha(b.dead ? 0 : 0.5 + power * 0.3);
    const nod = Math.sin(time * 0.5) * 0.15 - power * 0.2 + (b.dead ? dk * 0.6 : 0);
    R.dish.setPosition(lay.dish.x, lay.dish.y).setRotation(view === 'back' ? -nod : side ? -0.3 + nod : nod);
    const mr = Math.sin(time * 1.3) * 0.03 - this.lean * this.faceFlip;
    R.mast.setPosition(lay.mast.x, lay.mast.y).setRotation(mr);
    const blink = Math.floor(time * (power > 0.3 ? 8 : 1.5)) % 2;
    R.mastGlow.setPosition(lay.mast.x + Math.sin(mr) * MAST_TOP, lay.mast.y - Math.cos(mr) * MAST_TOP).setTint(rage ? HOT : FIRE).setScale(0.3 + blink * 0.15).setAlpha(b.dead ? 0 : 0.4 + blink * 0.5);

    // --- The orbiting meteors: three calm, six enraged (burning); faster as it calls; they fall when it dies.
    const n = rage ? 6 : b.dead && b.enraged ? 6 : 3;
    this.orbitA += dt * (0.9 + power * 1.4 + (rage ? 0.5 : 0));
    this.backGfx.clear();
    const fx = R.box.x;
    const fy = R.box.y;
    this.rocks.forEach((r, k) => {
      const on = k < n;
      r.back.setVisible(false);
      r.front.setVisible(false);
      r.glow.setVisible(false);
      if (!on) return;
      r.rot += dt * r.spin;
      const a = this.orbitA * (k >= 3 ? -0.8 : 1) + r.a;
      const rx = ORBIT.rx * r.r * (1 + c3 * 0.12);
      const ox = Math.cos(a) * rx;
      const oy = Math.sin(a) * ORBIT.ry * r.r + ox * ORBIT.tilt * (k >= 3 ? -1 : 1);
      const yOff = k >= 3 ? -30 : 0;
      let x = fx + ox;
      let y = fy + ORBIT.y + yOff + oy;
      if (b.dead) {
        // They fall out of orbit to the floor.
        if (r.vy === 0) {
          r.fx = x;
          r.fy = y;
          r.vy = -60;
        }
        r.vy += 1400 * dt;
        r.fy = Math.min(-8, r.fy + r.vy * dt);
        x = r.fx;
        y = r.fy;
      } else r.vy = 0;
      const front = Math.sin(a) > 0 || b.dead;
      const img = front ? r.front : r.back;
      const depthS = 0.85 + Math.sin(a) * 0.15;
      img.setVisible(true).setPosition(x, y).setRotation(r.rot).setScale((k >= 3 ? 1.15 : 1.45) * depthS * (1 + c3 * 0.15));
      img.setTint(rage ? 0xffc0a0 : 0xffffff);
      // Trails: dust motes calm, fire enraged or in the big volley.
      const hotTrail = rage || c3 > 0.3;
      const g = front ? this.gfx : this.backGfx;
      if (!b.dead) {
        for (let t = 1; t <= 6; t++) {
          const ta = a - t * 0.09 * (k >= 3 ? -0.8 : 1);
          const tx = fx + Math.cos(ta) * rx;
          const ty = fy + ORBIT.y + yOff + Math.sin(ta) * ORBIT.ry * r.r + Math.cos(ta) * rx * ORBIT.tilt * (k >= 3 ? -1 : 1);
          g.fillStyle(hotTrail ? (t < 3 ? 0xffd070 : HOT) : 0xc8b4f0, (hotTrail ? 0.6 : 0.4) * (1 - t / 7)).fillCircle(tx, ty, (hotTrail ? 12 : 9) * (1 - t / 8) * depthS);
        }
      }
      if (hotTrail && !b.dead) {
        r.glow.setVisible(true).setPosition(x, y).setScale(0.7 * depthS + Math.sin(time * 12 + k) * 0.05).setAlpha(front ? 0.8 : 0.4);
        if (front) this.orbitFront.bringToTop(r.glow);
      }
    });

    // --- The beam: a shaft of light from the orb up into the sky (whichever way it faces). Thin for the small
    // ones, sustained through a volley, a blazing column in the 3x3.
    const beamW = Math.max(callK * (this.callPow === 1 ? 0.6 : this.callPow === 2 ? 1.2 : 1.9), c2 * 0.5 + c3 * 1.1) * (b.dead ? 0 : 1);
    const hot = c3 > 0.3 || this.callPow === 3;
    this.beam.setVisible(beamW > 0.02);
    this.beamCore.setVisible(beamW > 0.02);
    this.beamWide.setVisible(beamW > 0.02);
    this.skyGlow.setVisible(false);
    if (beamW > 0.02) {
      const len = orbRoot.y - SKY;
      const flick = 0.85 + Math.random() * 0.15;
      this.beamWide.setPosition(orbRoot.x, orbRoot.y + 30).setScale(beamW * 4.5 * flick, len / 128).setTint(hot ? 0xff4a1a : 0x8a6ad8).setAlpha(Math.min(0.7, 0.25 + beamW * 0.3));
      this.beam.setPosition(orbRoot.x, orbRoot.y + 10).setScale(beamW * 1.6 * flick, len / 128).setTint(hot ? HOT : LAV).setAlpha(Math.min(1, 0.4 + beamW * 0.5));
      this.beamCore.setPosition(orbRoot.x, orbRoot.y + 4).setScale(beamW * 0.55, len / 128).setTint(hot ? 0xffe0b0 : 0xf4eeff).setAlpha(Math.min(1, 0.6 + beamW * 0.4));
      // Rings of light climbing the beam.
      const pulses = this.callPow === 3 || c3 > 0.3 ? 5 : 3;
      for (let k = 0; k < pulses; k++) {
        const t = (time * (1.2 + beamW) + k / pulses) % 1;
        const py = lerp(orbRoot.y - 20, SKY + 200, t * t);
        const pr = (26 + beamW * 34) * (1 - t * 0.5);
        this.gfx.lineStyle(3 + beamW * 3, hot ? 0xffb46b : 0xd8ccff, (1 - t) * Math.min(1, beamW)).strokeEllipse(orbRoot.x, py, pr * 2, pr * 0.6);
      }
      if (hot) {
        // The sky burns where it goes.
        this.skyGlow.setVisible(true).setPosition(orbRoot.x, SKY + 260).setTint(0xff4a1a).setScale(8 + c3 * 4 + Math.sin(time * 5) * 0.4, 5).setAlpha(0.35 * Math.min(1, beamW));
      }
    }
    // Lightning in the big volley: from the orb to the hands and into the sky.
    if (c3 > 0.2 && !b.dead) {
      for (const q of palms) if (Math.random() < 0.45) this.bolt(orbRoot.x, orbRoot.y, q.x, q.y, 0xffc890, c3);
      if (Math.random() < 0.2) this.bolt(orbRoot.x, orbRoot.y - 20, orbRoot.x + (Math.random() - 0.5) * 300, orbRoot.y - 260 - Math.random() * 300, 0xffe0c0, c3);
    }
    // Stones lifting off the ground round it in the 3x3; embers drifting down from the burning sky.
    this.dustT -= dt;
    if (this.dustT <= 0 && !b.dead) {
      this.dustT = c3 > 0.3 ? 0.05 : 0.18;
      if (c3 > 0.3) {
        const a = Math.random() * Math.PI * 2;
        const d = 120 + Math.random() * 180;
        this.puff('bme_chip', Math.cos(a) * d, CIRCLE.y + Math.sin(a) * d * 0.4, { vx: -Math.cos(a) * 30, vy: -160 - Math.random() * 160, drag: 0.6, life: 1.1, s0: 0.7 + Math.random() * 0.6, s1: 0.4, alpha: 1, spin: 4, world: true });
        this.puff('spark', (Math.random() - 0.5) * 700, -700 - Math.random() * 300, { vx: (Math.random() - 0.5) * 60, vy: 260, life: 1.4, s0: 0.5, s1: 0.2, alpha: 1, add: true, tint: 0xff9a40 });
      } else if (speed > 40 || Math.random() < 0.3) {
        // Gravel trickling off its base as it drifts, and rune motes rising.
        const bx = R.box.x + (Math.random() - 0.5) * 60;
        this.puff('bme_chip', bx, R.box.y - 20, { vx: -vx * 0.2, vy: 30 - vy * 0.2, g: 900, life: 0.35, s0: 0.45, s1: 0.4, alpha: 1, spin: 6, world: true });
        if (Math.random() < 0.6) this.puff('bme_glyph', (Math.random() - 0.5) * CIRCLE.rx * 1.6, CIRCLE.y + (Math.random() - 0.5) * CIRCLE.ry, { vy: -50, life: 1.2, s0: 0.5, s1: 0.2, alpha: 0.7, add: true, tint: rage ? HOT : LAV, rot: 0, back: true });
      }
    }

    // --- The volley's shockwave on the floor.
    if (this.wave >= 0) {
      this.wave += dt / (0.5 + this.wavePow * 0.15);
      const r = smooth(this.wave) * (140 + this.wavePow * 90);
      const a = 1 - this.wave;
      const col = this.wavePow >= 3 ? 0xff7a3a : 0xd8c8ff;
      this.under.lineStyle(14 * a + 3, col, 0.6 * a).strokeEllipse(0, CIRCLE.y, r * 2, r * 0.8);
      this.under.lineStyle(4, 0xffffff, 0.8 * a).strokeEllipse(0, CIRCLE.y, r * 1.9, r * 0.76);
      if (this.wave >= 1) this.wave = -1;
    }

    // --- Death: sparks and smoke as it cracks, the orb guttering out.
    if (b.dead) {
      if (Math.random() < 0.5) this.burst((Math.random() - 0.5) * 200, -120 - Math.random() * 180 + drop, 3, 240, Math.random() < 0.5 ? FIRE : PALE);
      if (Math.random() < 0.35) this.puff('smoke', (Math.random() - 0.5) * 160, -200 + drop, { vy: -60, life: 1.1, s0: 0.6, s1: 1.6, alpha: 0.55, tint: 0x3a3048, world: true });
      if (Math.random() < 0.3) this.puff('bme_chip', (Math.random() - 0.5) * 180, -180 + drop, { vx: (Math.random() - 0.5) * 300, vy: -200, g: 1200, life: 0.7, s0: 1, s1: 0.8, alpha: 1, spin: 10, world: true });
    }
  }

  /** The far arm side-on: in shadow, still flashing when hit and blushing enraged like the rest. */
  private shadeFar(imgs: Img[], b: BossState, time: number): void {
    const rage = b.enraged && !b.dead ? 0.5 + Math.sin(time * 7) * 0.5 : 0;
    const r = 0x94;
    const g = Math.round(0x8c * (1 - rage * 0.43));
    const bl = Math.round(0xae * (1 - rage * 0.43));
    const col = rage > 0.02 ? (r << 16) | (g << 8) | bl : FAR;
    for (const i of imgs) {
      if (b.flash > 0) i.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else i.setTint(col).setTintMode(Phaser.TintModes.MULTIPLY);
    }
  }

  /** A call goes up: the flare, sparks off the orb, a ring of light; the big ones shake it and ring the floor. */
  private call(pow: number): void {
    this.callPow = pow;
    this.callT = 0;
    const o = this.toRoot(0, ORB_Y);
    const col = pow >= 3 ? 0xff8a3a : pow === 2 ? FIRE : PALE;
    this.burst(o.x, o.y, 6 + pow * 4, 200 + pow * 80, col);
    this.puff('ring', o.x, o.y, { life: 0.35 + pow * 0.1, s0: 0.3, s1: 1 + pow * 0.6, alpha: 0.9, add: true, tint: col, rot: 0 });
    // A flash running up the beam.
    this.puff('bme_glow', o.x, o.y - 120, { vy: -2400, life: 0.4, s0: 0.5 + pow * 0.3, s1: 0.3, alpha: 1, add: true, tint: col });
    if (pow >= 2) {
      this.shake = pow === 3 ? 1 : 0.5;
      this.wave = 0;
      this.wavePow = pow;
    }
  }

  /** The 3x3 volley begins: a great ring of fire bursting out round it. */
  private announce(): void {
    this.shake = 1.2;
    this.puff('shock', 0, CIRCLE.y, { life: 0.7, s0: 0.5, s1: 5, alpha: 0.8, add: true, tint: 0xff6a2a, rot: 0 });
    const o = this.toRoot(0, ORB_Y);
    this.burst(o.x, o.y, 18, 420, 0xffb46b);
  }

  /** A four-pointed twinkle (root px). */
  private star(x: number, y: number, r: number, col: number, a: number): void {
    const pts = this.starPts;
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const d = k % 2 ? r * 0.28 : r;
      pts[k]!.set(x + Math.cos(ang) * d, y + Math.sin(ang) * d);
    }
    this.gfx.fillStyle(col, a).fillPoints(pts, true);
  }

  /** A jagged bolt of lightning between two points (root px). */
  private bolt(x0: number, y0: number, x1: number, y1: number, col: number, k: number): void {
    const n = 7;
    const pts: Pt[] = [];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const nx = -(y1 - y0) / (len || 1);
    const ny = (x1 - x0) / (len || 1);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const off = i === 0 || i === n ? 0 : (Math.random() - 0.5) * len * 0.22;
      pts.push({ x: lerp(x0, x1, t) + nx * off, y: lerp(y0, y1, t) + ny * off });
    }
    for (const [wd, c, a] of [[9, 0xff6a2a, 0.35], [3.5, col, 0.95], [1.5, 0xffffff, 1]] as const) {
      this.gfx.lineStyle(wd, c, a * k);
      this.gfx.beginPath();
      this.gfx.moveTo(pts[0]!.x, pts[0]!.y);
      for (const q of pts.slice(1)) this.gfx.lineTo(q.x, q.y);
      this.gfx.strokePath();
    }
  }

  /** The rune circle on the floor: two rings, ticks, a turning star; brighter and wider with the call's power. */
  private drawCircle(time: number, power: number, c3: number, rage: boolean, life: number): void {
    const g = this.under;
    const grow = 1 + c3 * 0.45 + Math.min(1, power) * 0.06;
    const rx = CIRCLE.rx * grow;
    const ry = CIRCLE.ry * grow;
    const col = c3 > 0.3 || rage ? 0xff7a3a : 0xc0a8f0;
    const a = (0.32 + Math.min(1, power) * 0.4 + Math.sin(time * 2.4) * 0.06) * life;
    const cy = CIRCLE.y;
    g.fillStyle(col, 0.08 * a + c3 * 0.08).fillEllipse(0, cy, rx * 2, ry * 2);
    g.lineStyle(4, col, a).strokeEllipse(0, cy, rx * 2, ry * 2);
    g.lineStyle(2, col, a * 0.8).strokeEllipse(0, cy, rx * 1.72, ry * 1.72);
    const pt = (ang: number, r: number) => ({ x: Math.cos(ang) * rx * r, y: cy + Math.sin(ang) * ry * r });
    // Ticks between the two rings.
    for (let k = 0; k < 24; k++) {
      const ang = this.circleA + (k / 24) * Math.PI * 2;
      const p0 = pt(ang, k % 2 ? 0.88 : 0.86);
      const p1 = pt(ang, 1);
      g.lineStyle(k % 2 ? 2 : 3, col, a * 0.9).lineBetween(p0.x, p0.y, p1.x, p1.y);
    }
    // A six-pointed star turning the other way, and small glyph rings at its points.
    for (const off of [0, Math.PI / 3]) {
      g.lineStyle(2.5, col, a * 0.85);
      g.beginPath();
      for (let k = 0; k <= 3; k++) {
        const q = pt(-this.circleA * 0.7 + off + (k / 3) * Math.PI * 2, 0.8);
        if (k === 0) g.moveTo(q.x, q.y);
        else g.lineTo(q.x, q.y);
      }
      g.strokePath();
    }
    for (let k = 0; k < 6; k++) {
      const q = pt(-this.circleA * 0.7 + (k / 6) * Math.PI * 2, 0.8);
      g.lineStyle(2, col, a).strokeEllipse(q.x, q.y, 14, 6);
    }
    // In the 3x3 an outer ring of fire.
    if (c3 > 0.05) {
      g.lineStyle(6, 0xff5a1a, c3 * 0.6 * life).strokeEllipse(0, cy, rx * 2.5, ry * 2.5);
      for (let k = 0; k < 16; k++) {
        const ang = -this.circleA * 1.5 + (k / 16) * Math.PI * 2;
        const q = { x: Math.cos(ang) * rx * 1.25, y: cy + Math.sin(ang) * ry * 1.25 };
        g.fillStyle(0xffb46b, c3 * 0.8 * life).fillCircle(q.x, q.y, 4);
      }
    }
  }
}
