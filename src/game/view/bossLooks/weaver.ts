// Warp Weaver's rig: a floating cosmic loom with four sides (owner, 2026-12-18): its front (the galaxy eye), its back
// (the loom's machinery: a warp beam whose reel turns, spools, vents) and its profile (the rings nearly edge-on, the
// legs in depth), mirrored for left. It turns at once, the way a cadet does, and faces the cadet to warp at them and
// to let its threads down on them. Two loom rings turn against each other round its core, four shuttles orbit it
// trailing threads of light, six needle legs knit under it, and a ring of motes circles it (the nova: gone while its
// bolts are out, back one by one as they return). Its warp folds it into a vortex that implodes with its threads
// pulled to where it will land; it bursts out there with a ring and a flash.
import Phaser from 'phaser';
import type { Dir } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { WV_HIPS_S, WV_LEG } from '../../art/bossArt/weaver';
import { ORIGINS } from '../../art/textures';
import { backOut, BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth, T, type View } from './look';

/** The eye (the core's middle), from the root. */
const CY = -178;
const MOTES = 20;
const SPINDLES = 4;
const ORBS = 13;
const NODES = 6;
const PURPLE = 0xc74bff;
const PINK = 0xff6bd8;
const CYAN = 0x7ff6ff;
/** Hips of the six legs from the front and back, from the eye (left side; the right mirrors). */
const HIPS = [{ x: -70, y: 60 }, { x: -52, y: 82 }, { x: -34, y: 98 }];
/** In profile: each near leg's spread (fore or aft) and how far; the far legs a little different, behind. */
const SIDE_LEGS = [{ o: -1, sp: 0.8 }, { o: -1, sp: 0.2 }, { o: 1, sp: 0.72 }];
const SIDE_FAR = [{ o: -1, sp: 0.6 }, { o: 1, sp: 0.12 }, { o: 1, sp: 0.95 }];
/** In profile the great ring rides behind the eye, the gimbal ring round it, at these x. */
const RING_SX = -22;
const EYE_SX = 56;

type G = Phaser.GameObjects.Graphics;

interface Pt {
  x: number;
  y: number;
}

function setTex(img: Img, key: string): void {
  if (img.texture.key === key) return;
  img.setTexture(key);
  const o = ORIGINS.get(key);
  if (o) img.setOrigin(o.ox, o.oy);
}

/** The way to face for a vector (its longer axis). */
function dirOf(dx: number, dy: number): Dir {
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 1 : 3) : dy >= 0 ? 2 : 0;
}

export class WeaverLook extends BossLook {
  /** Behind the body (back threads, aura, far shuttles and motes), the body (mirrored with its facing), in front. */
  private orbitBack!: Box;
  private rig!: Box;
  private orbitFront!: Box;
  private backGfx!: G;
  private ringA!: Img;
  private ringSB!: Img;
  private ringSF!: Img;
  private nodes: Img[] = [];
  /** Which half of the edge-on ring each clamp is drawn with (null: not placed yet). */
  private nodeFront: (boolean | null)[] = [];
  private ringB!: Img;
  private hull!: Img;
  private reel!: Img;
  private aura!: Img;
  private coreGlow!: Img;
  private eyeBox!: Box;
  private eye!: Img;
  private pupil!: Img;
  private lidTop!: Img;
  private lidBot!: Img;
  private collarS!: Img;
  private crown!: Img;
  private gem!: Img;
  private gemGlow!: Img;
  private needle!: Img;
  private tipGlow!: Img;
  private spindles: Img[] = [];
  private spinGlow: Img[] = [];
  private spinFront: boolean[] = [];
  private upper: Img[] = [];
  private lower: Img[] = [];
  private motes: Img[] = [];
  private moteFront: boolean[] = [];
  /** When each mote came back (its pop), or -1 while it's out as a bolt. */
  private moteBack: number[] = [];
  private orbs: Img[] = [];
  private view: View = 'front';
  private lastX = 0;
  private lastY = 0;
  private vx = 0;
  private vy = 0;
  private spinA = 0;
  private ringAA = 0;
  private ringBA = 0;
  private moteA = 0;
  private blink = 0;
  private nextBlink = 2.5;
  private lastAct = '';
  /** What its current cast is for: the orb volley, or threads let down (strikes, a summons). */
  private castKind: 'volley' | 'strike' = 'strike';
  /** Seconds it keeps facing the cadet after warping in. */
  private warpHold = 0;
  /** The orbs' last ring (for the release burst). */
  private orbR = 0;
  /** The warp-in's expanding ring (0..1, -1 off). */
  private wave = -1;
  private flash = 0;
  private sparkT = 0;

  protected build(): void {
    const s = this.scene;
    this.orbitBack = this.box(this.root, 0, CY);
    this.backGfx = s.add.graphics();
    this.orbitBack.add(this.backGfx);
    this.aura = this.glow(this.orbitBack, PURPLE, 3.2, 'bwe_glow').setAlpha(0.35);
    this.rig = this.box(this.root, 0, CY);
    const R = this.rig;
    this.ringA = this.part('bwe_ringA', R);
    this.ringSB = this.part('bwe_ringSB', R);
    this.ringSF = this.part('bwe_ringSF', R);
    for (let k = 0; k < NODES; k++) {
      this.nodes.push(this.part('bwe_node', R));
      this.nodeFront.push(null);
    }
    for (let k = 0; k < 6; k++) {
      this.lower.push(this.part('bwe_leg2', R));
      this.upper.push(this.part('bwe_leg1', R));
    }
    this.needle = this.part('bwe_needle', R).setPosition(0, 108);
    this.tipGlow = this.glow(R, CYAN, 0.35, 'bwe_glow');
    this.crown = this.part('bwe_crown', R).setScale(0.9);
    this.gemGlow = this.glow(R, PINK, 0.5, 'bwe_glow');
    this.gem = this.part('bwe_gem', R, false).setTint(0xffa8ec);
    this.hull = this.part('bwe_hull', R);
    this.coreGlow = this.glow(R, PURPLE, 1.1, 'bwe_glow');
    this.reel = this.part('bwe_reel', R);
    this.eyeBox = this.box(R);
    this.eye = this.part('bwe_eye', this.eyeBox, false);
    this.pupil = this.part('bwe_pupil', this.eyeBox, false);
    this.lidTop = this.part('bwe_lid', this.eyeBox).setPosition(0, -50);
    this.lidBot = this.part('bwe_lid', this.eyeBox).setFlipY(true).setOrigin(0.5, 1).setPosition(0, 50);
    this.collarS = this.part('bwe_collarS', R);
    this.ringB = this.part('bwe_ringB', R);
    this.orbitFront = this.box(this.root, 0, CY);
    for (let k = 0; k < SPINDLES; k++) {
      this.spinGlow.push(this.glow(this.orbitFront, k % 2 ? PINK : CYAN, 0.6, 'bwe_glow'));
      this.spindles.push(this.part('bwe_spindle', this.orbitFront));
      this.spinFront.push(true);
    }
    for (let k = 0; k < MOTES; k++) {
      const m = s.add.image(0, 0, 'bwe_mote').setBlendMode(Phaser.BlendModes.ADD).setTint([PURPLE, PINK, CYAN][k % 3]!);
      this.orbitFront.add(m);
      this.motes.push(m);
      this.moteFront.push(true);
      this.moteBack.push(0);
    }
    for (let k = 0; k < ORBS; k++) {
      const o = s.add.image(0, 0, 'bwe_orb').setBlendMode(Phaser.BlendModes.ADD).setTint(PINK).setVisible(false);
      this.orbitFront.add(o);
      this.orbs.push(o);
    }
  }

  /** Swaps in a view's textures and draw order, at once (as a cadet turns). */
  private arrange(v: View): void {
    this.view = v;
    const R = this.rig;
    const side = v === 'side';
    setTex(this.hull, v === 'front' ? 'bwe_hull' : v === 'back' ? 'bwe_hullB' : 'bwe_hullS');
    setTex(this.crown, v === 'front' ? 'bwe_crown' : v === 'back' ? 'bwe_crownB' : 'bwe_crownS');
    for (let k = 0; k < 6; k++) {
      // In profile the far three are darker (in shadow behind it).
      const far = side && k >= 3;
      setTex(this.upper[k]!, far ? 'bwe_leg1d' : 'bwe_leg1');
      setTex(this.lower[k]!, far ? 'bwe_leg2d' : 'bwe_leg2');
      const sc = far ? 0.9 : 1;
      this.upper[k]!.setScale(sc);
      this.lower[k]!.setScale(sc);
    }
    this.ringA.setVisible(!side);
    this.ringSB.setVisible(side);
    this.ringSF.setVisible(side);
    for (const n of this.nodes) n.setVisible(side);
    this.reel.setVisible(v === 'back');
    this.eyeBox.setVisible(v !== 'back');
    this.collarS.setVisible(side);
    this.gem.setVisible(v !== 'back');
    this.crown.setPosition(side ? -4 : 0, -70);
    this.gem.setPosition(side ? -3 : 0, -114).setScale(side ? 0.55 : 1, 1);
    this.needle.setPosition(side ? 6 : 0, 108);
    this.eyeBox.setPosition(side ? EYE_SX : 0, 0).setScale(side ? 0.3 : 1, 1);
    this.collarS.setPosition(EYE_SX + 4, 0);
    const legs = (ks: number[]) => ks.flatMap((k) => [this.lower[k]!, this.upper[k]!]);
    const order: Phaser.GameObjects.GameObject[] = v === 'front'
      ? [this.ringA, ...legs([0, 1, 2, 3, 4, 5]), this.needle, this.tipGlow, this.crown, this.gemGlow, this.gem, this.hull, this.coreGlow, this.eyeBox, this.ringB]
      : v === 'back'
        // From behind, the great ring is this side of the core and the gimbal ring beyond it.
        ? [this.ringB, ...legs([2, 1, 0, 5, 4, 3]), this.needle, this.tipGlow, this.crown, this.gemGlow, this.hull, this.coreGlow, this.reel, this.ringA]
        // In profile: the ring's far half and the far legs behind the core, its near half and near legs in front.
        : [this.ringSB, ...legs([3, 4, 5]), this.crown, this.gemGlow, this.gem, this.needle, this.tipGlow, this.hull, this.coreGlow, this.eyeBox, this.collarS,
          this.ringB, this.ringSF, ...legs([0, 1, 2])];
    for (const o of order) R.bringToTop(o);
    this.nodeFront.fill(null);
  }

  /** It faces the cadet to warp at them, as it lands, and to let its threads down on them. */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    const f = super.forcedFacing(b, w);
    if (f !== null) return f;
    if (b.dead) return null;
    const p = w.player;
    const m = b.mem ?? {};
    if (b.action === 'cast' && this.lastAct !== 'cast') this.castKind = this.lastAct === 'charge' ? 'volley' : 'strike';
    if (b.action === 'warpAim' && m.tx !== undefined && m.ty !== undefined) {
      const dx = m.tx - b.x;
      const dy = m.ty - b.y;
      return Math.hypot(dx, dy) > 0.5 ? dirOf(dx, dy) : dirOf(p.x - b.x, p.y - b.y);
    }
    if (b.action === 'warpIn' || this.warpHold > 0 || (b.action === 'cast' && this.castKind === 'strike')) return dirOf(p.x - b.x, p.y - b.y);
    return null;
  }

  protected pose(b: BossState, w: World, time: number): void {
    if (this.turned) this.arrange(this.faceView);
    const v = this.view;
    const side = v === 'side';
    const back = v === 'back';
    const flip = this.faceFlip;
    const dt = this.dt;
    const p = w.player;
    // How it moves, from where the view put it (a warp's jump is not a speed).
    if (dt > 0) {
      const jx = this.root.x - this.lastX;
      const jy = this.root.y - this.lastY;
      if (Math.hypot(jx, jy) < 60) {
        this.vx = lerp(this.vx, jx / dt, Math.min(1, dt * 8));
        this.vy = lerp(this.vy, jy / dt, Math.min(1, dt * 8));
      }
    }
    this.lastX = this.root.x;
    this.lastY = this.root.y;
    const act = b.action;
    const rage = b.enraged && !b.dead;
    const sp = rage ? 1.8 : 1;
    const m = b.mem ?? {};
    this.warpHold = act === 'warpIn' ? 0.6 : Math.max(0, this.warpHold - dt);

    // --- The warp: folding (the last part of the aim implodes it), then bursting out at the target.
    const aimK = act === 'warpAim' ? clamp01(1 - b.timer / 2) : 0;
    const fold = smooth((aimK - 0.55) / 0.45);
    const inK = act === 'warpIn' ? clamp01(1 - b.timer / 0.45) : 1;
    if (this.began(b, 'warpIn')) {
      this.wave = 0;
      this.flash = 1;
      this.burst(0, CY, 18, 520, PINK);
      this.burst(0, CY, 12, 380, CYAN);
      this.puff('shock', 0, CY, { life: 0.5, s0: 0.4, s1: 4, alpha: 0.9, add: true, tint: 0xf0b0ff, rot: 0 });
    }
    // Charging its orb volley, and the cast that follows.
    const chargeK = act === 'charge' ? clamp01(1 - b.timer / 0.65) : 0;
    const volley = act === 'cast' && this.lastAct === 'charge';
    if (volley) {
      this.flash = 0.8;
      const n = rage ? 13 : 10;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + this.spinA;
        this.puff('bwe_mote', Math.cos(a) * this.orbR, CY + Math.sin(a) * this.orbR * 0.8, { vx: Math.cos(a) * 520, vy: Math.sin(a) * 420, drag: 4, life: 0.35, s0: 1.1, s1: 0.3, alpha: 1, add: true, tint: PINK });
      }
    }
    const castK = act === 'cast' ? hump(clamp01(this.inAction(time) / 0.7)) : 0;

    // --- Death: it unravels. The rings wobble and slow, the shuttles drop, the legs curl, the light goes out.
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;
    if (b.dead) {
      if (Math.random() < 0.5) this.burst((Math.random() - 0.5) * 200, CY + (Math.random() - 0.5) * 200, 2, 260, Math.random() < 0.5 ? PINK : CYAN);
      if (Math.random() < 0.25) this.puff('smoke', (Math.random() - 0.5) * 140, CY, { vy: -50, life: 1.1, s0: 0.5, s1: 1.5, alpha: 0.5, tint: 0x2a1840, world: true });
      if (dk > 0.86 && this.flash < 0.5) {
        this.flash = 1;
        this.burst(0, CY, 22, 600, 0xffffff);
        this.burst(0, CY, 14, 420, PINK);
        this.puff('shock', 0, CY, { life: 0.45, s0: 0.3, s1: 3.6, alpha: 0.9, add: true, tint: 0xf0b0ff, rot: 0, world: true });
      }
      // The threads snapping as it comes apart.
      if (Math.random() < 0.35) {
        const a = Math.random() * Math.PI * 2;
        this.puff('bwe_star', Math.cos(a) * 120, CY + Math.sin(a) * 90, { vx: Math.cos(a) * 200, vy: Math.sin(a) * 200, g: 300, life: 0.5, s0: 0.6, s1: 0.1, alpha: 1, add: true, tint: CYAN });
      }
    }

    // --- The body: hovering, leaning into its drift; folded and spun in the warp; popping out of it. The body is
    // mirrored (at once) when it faces left; its orbits are not (they turn round it the same way whichever way it faces).
    const bob = Math.sin(time * 1.9) * 7 * (1 - dk);
    const lean = Math.max(-1, Math.min(1, this.vx / 260));
    const rise = Math.max(-1, Math.min(1, this.vy / 260));
    const leanL = lean * flip;
    const popS = act === 'warpIn' ? backOut(inK) : 1;
    const scale = (1 - fold * 0.92) * (act === 'warpIn' ? lerp(0.15, 1, popS) : 1) * (1 - smooth((dk - 0.8) / 0.2) * 0.9);
    const twist = fold * 5 + (act === 'warpIn' ? (1 - inK) * -3 : 0);
    const by = CY + bob + dk * 40 + castK * -10 + chargeK * -6;
    const bx = lean * 6;
    const tilt = lean * 0.1 + Math.sin(time * 1.3) * 0.02 + (b.dead ? Math.sin(time * 18) * 0.05 * dk : 0);
    for (const bx2 of [this.orbitBack, this.rig, this.orbitFront]) bx2.setPosition(bx, by).setScale(scale).setRotation(tilt);
    this.rig.setScale(scale * flip, scale).setRotation(tilt + twist * 0.15 * Math.sin(time * 30) * fold);
    this.orbitBack.rotation = tilt + twist;
    this.orbitFront.rotation = tilt + twist * 0.6;
    this.shadow.setPosition(bx, 0).setScale((side ? 2.1 : 2.4) * Math.max(0.2, scale), 1.1 * Math.max(0.2, scale)).setAlpha(0.45 * (1 - dk * 0.6));
    const rc = Math.cos(this.rig.rotation);
    const rs = Math.sin(this.rig.rotation);
    /** From the body's space (mirrored) to the root's. */
    const rigToRoot = (x: number, y: number): Pt => {
      const px = x * flip * scale;
      const py = y * scale;
      return { x: bx + px * rc - py * rs, y: by + px * rs + py * rc };
    };

    // --- The rings: counter-rotating, a gimbal sway; spun up by the warp and the charge; wobbling dead. From behind
    // they turn the other way (seen from the other side); in profile the great ring's clamps ride round its edge.
    const spinV = sp * (1 + aimK * 9 + chargeK * 3 + castK * 2) * (1 - dk * 0.85);
    this.ringAA += 0.35 * spinV * dt;
    this.ringBA -= 0.8 * spinV * dt;
    this.spinA += 0.9 * spinV * dt;
    this.moteA += 0.7 * sp * (1 + aimK * 4) * dt;
    const tiltA = Math.sin(time * 0.9) * 0.08;
    const ringSY = 0.9 + Math.sin(time * 0.7) * 0.06 + castK * 0.08;
    const drop = dk * dk * 120;
    const turnA = back ? -this.ringAA : this.ringAA;
    if (side) {
      for (const h of [this.ringSB, this.ringSF]) h.setPosition(RING_SX, drop).setScale(1, ringSY).setRotation(dk * 0.5 + Math.sin(time * 0.8) * 0.03);
      for (let k = 0; k < NODES; k++) {
        const a = this.ringAA + (k / NODES) * Math.PI * 2;
        const c = Math.cos(a);
        const front = c > 0;
        if (front !== this.nodeFront[k]) {
          this.nodeFront[k] = front;
          this.rig.moveAbove(this.nodes[k]!, front ? this.ringSF : this.ringSB);
        }
        // Turning towards us as it comes round (wider), edge-on at the top and bottom.
        this.nodes[k]!.setPosition(RING_SX + c * 24.5, drop + Math.sin(a) * 129 * ringSY).setScale(0.55 + 0.45 * Math.abs(c), 0.8 + 0.2 * Math.abs(c))
          .setRotation(dk * 0.5);
      }
    } else {
      this.ringA.setRotation(turnA + dk * 1.2).setScale(1, ringSY).setPosition(0, drop);
    }
    if (side) this.ringB.setPosition(EYE_SX, 0).setRotation(tiltA).setScale(0.2 + 0.32 * Math.abs(Math.sin(time * 0.8 * sp)), 1);
    else {
      this.ringB.setPosition(0, 0).setRotation((back ? -this.ringBA : this.ringBA) + tiltA).setScale(0.82 + 0.18 * Math.abs(Math.cos(time * 0.8 * sp)), 1);
    }
    // The beam's reel turning (fast in a warp or a charge).
    this.reel.setRotation(-this.spinA * 1.6);

    // --- The aura and core glow: purple, corrupted pink enraged, a flash on the warp-in and the volley.
    this.flash = Math.max(0, this.flash - dt * 3);
    const pulse = 0.5 + 0.5 * Math.sin(time * (rage ? 9 : 3));
    const auraCol = rage ? (Math.sin(time * 13) > 0.6 ? 0xff2a9a : PINK) : PURPLE;
    this.aura.setTint(auraCol).setScale(3 + pulse * 0.3 + aimK * 1.2 + this.flash * 2).setAlpha((0.28 + pulse * 0.12 + this.flash * 0.6 + aimK * 0.3) * (1 - dk));
    const coreS = (1.2 + pulse * 0.2 + chargeK * 0.8 + aimK * 0.6 + this.flash) * (side ? 0.62 : back ? 0.85 : 1);
    this.coreGlow.setPosition(side ? EYE_SX : 0, 0).setTint(this.flash > 0.3 ? 0xffffff : rage ? PINK : PURPLE).setScale(coreS)
      .setAlpha((0.7 + this.flash * 0.3) * (1 - dk) * (back ? 0.75 : 1));

    // --- The eye: looks at you, blinks, widens to warp and cast, narrows for the volley; dims in death. In profile
    // it is the same lens seen from the side (its box squashed), looking ahead.
    const lx = side ? 0 : Math.max(-1, Math.min(1, (p.x - b.x) / 6));
    const ly = Math.max(-1, Math.min(1, (p.y - b.y) / 6));
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blink = 1;
      this.nextBlink = 2.5 + Math.random() * 3;
    }
    this.blink = Math.max(0, this.blink - dt * 5);
    const wide = Math.max(aimK, castK, act === 'warpIn' ? 1 - inK : 0);
    const close = Math.max(hump(this.blink), chargeK * 0.45, dk) * (1 - wide);
    this.lidTop.setScale(1, 0.1 + close * 0.9).setY(-50 - wide * 4);
    this.lidBot.setScale(1, 0.08 + close * 0.9).setY(50 + wide * 4);
    const eyeCol = b.dead ? 0x6a5a80 : rage ? 0xff86e0 : wide > 0.3 ? 0xe9fbff : 0xe2b4ff;
    this.eye.setTint(eyeCol).setPosition(lx * 4, ly * 3);
    this.pupil.setPosition(lx * 14, ly * 10).setRotation(time * 0.8 * sp).setScale((0.95 + wide * 0.35 - chargeK * 0.25) * (1 + Math.sin(time * 5) * 0.03));

    // --- Crown gem and needle tip.
    const gemX = side ? -3 : 0;
    this.gemGlow.setPosition(gemX, -114).setScale((0.55 + pulse * 0.2 + castK * 0.5) * (back ? 0.8 : 1)).setAlpha((back ? 0.55 : 0.8) * (1 - dk)).setTint(rage ? 0xff3aa8 : PINK);
    this.gem.setTint(b.dead ? 0x806080 : 0xffb0ee);
    const needleSwing = Math.sin(time * 1.7) * 0.1 - leanL * 0.35 + dk * 0.6;
    const nX = side ? 6 : 0;
    this.needle.setRotation(needleSwing);
    const tip = { x: nX - Math.sin(needleSwing) * 92, y: 108 + Math.cos(needleSwing) * 92 };
    this.tipGlow.setPosition(tip.x, tip.y).setScale(0.35 + pulse * 0.15 + castK * 0.5 + chargeK * 0.3).setAlpha(1 - dk).setTint(rage ? PINK : CYAN);

    // --- Legs: six needle legs knitting slowly, trailing as it drifts; curling up as it dies. From the front and
    // back three spread to each side; in profile the near three reach fore and aft, the far three behind them.
    for (let k = 0; k < 6; k++) {
      const i = k % 3;
      let hipX: number;
      let hipY: number;
      let s: number;
      let spread: number;
      if (side) {
        const far = k >= 3;
        const L = (far ? SIDE_FAR : SIDE_LEGS)[i]!;
        const [hx, hy] = WV_HIPS_S[i]!;
        hipX = hx + (far ? 10 : 0);
        hipY = hy - (far ? 8 : 0);
        s = L.o;
        spread = L.sp;
      } else {
        s = k < 3 ? -1 : 1;
        hipX = s < 0 ? HIPS[i]!.x : -HIPS[i]!.x;
        hipY = HIPS[i]!.y;
        spread = 0.95 - i * 0.28;
      }
      const knit = Math.sin(time * 2.6 * sp + k * 1.7) * 0.16 + (rage ? Math.sin(time * 17 + k) * 0.06 : 0);
      spread += castK * 0.35 + aimK * 0.5;
      const curl = dk * 1.6 + fold * 0.6;
      // Angles from straight down (+ is outwards for this leg's side).
      const a1 = (spread + knit - curl * 0.7) * -s - leanL * 0.45 + rise * 0.1;
      const a2 = a1 + (-0.9 - knit * 0.6 + curl) * -s;
      const sc = side && k >= 3 ? 0.9 : 1;
      const kx = hipX + Math.sin(-a1) * WV_LEG.upper * sc;
      const ky = hipY + Math.cos(a1) * WV_LEG.upper * sc;
      this.upper[k]!.setPosition(hipX, hipY).setRotation(a1);
      this.lower[k]!.setPosition(kx, ky).setRotation(a2);
    }

    // --- The shuttles: orbiting on a tilted ellipse, behind and in front of it; drawn in by the warp and the
    // charge, raised for a cast, dropping when it dies.
    const ringOut = w.projectiles.filter((pr) => pr.ring);
    const sR = (150 + castK * 20) * (1 - aimK * 0.55) * (1 - chargeK * 0.25);
    const spinPts: { x: number; y: number; front: boolean }[] = [];
    for (let k = 0; k < SPINDLES; k++) {
      const a = this.spinA + (k / SPINDLES) * Math.PI * 2;
      const depth = Math.sin(a);
      let x = Math.cos(a) * sR - lean * 30 * (1 - depth * 0.3);
      let y = depth * 42 - 6 + Math.sin(time * 2.2 + k * 2) * 8 - castK * 40;
      if (b.dead) {
        x *= 1 + dk * 0.4;
        y += dk * dk * 300;
      }
      const front = depth > 0;
      if (front !== this.spinFront[k]) {
        this.spinFront[k] = front;
        (front ? this.orbitFront : this.orbitBack).add([this.spinGlow[k]!, this.spindles[k]!]);
      }
      const sc = 0.82 + depth * 0.16;
      this.spindles[k]!.setPosition(x, y).setScale(sc * (0.75 + 0.25 * Math.abs(Math.cos(a))), sc)
        .setRotation(-Math.cos(a) * 0.5 + lean * 0.4 + (b.dead ? dk * 3 * (k % 2 ? 1 : -1) : 0));
      this.spinGlow[k]!.setPosition(x, y).setScale(0.7 + pulse * 0.2 + castK * 0.4).setAlpha((0.55 + depth * 0.2) * (1 - dk)).setTint(rage ? PINK : k % 2 ? PINK : CYAN);
      spinPts.push({ x, y, front });
    }

    // --- Threads of light: between the shuttles round it, from each to the crown and the needle; wild enraged.
    this.backGfx.clear();
    const wild = rage ? 2.2 : 1;
    const oc = Math.cos(this.orbitFront.rotation);
    const os = Math.sin(this.orbitFront.rotation);
    const thread = (g: G, x0: number, y0: number, x1: number, y1: number, col: number, alpha: number, wave: number, phase: number, bend = 0) => {
      const toRoot = g === this.gfx;
      const N = 16;
      const mx = (x0 + x1) / 2 - (y1 - y0) * bend;
      const my = (y0 + y1) / 2 + (x1 - x0) * bend;
      const len = Math.hypot(x1 - x0, y1 - y0) || 1;
      const nx = -(y1 - y0) / len;
      const ny = (x1 - x0) / len;
      const pts: Pt[] = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const u = 1 - t;
        let x = u * u * x0 + 2 * u * t * mx + t * t * x1;
        let y = u * u * y0 + 2 * u * t * my + t * t * y1;
        const off = Math.sin(t * Math.PI * 3 + phase) * wave * Math.sin(t * Math.PI) + (rage ? (Math.random() - 0.5) * 3 : 0);
        x += nx * off;
        y += ny * off;
        if (toRoot) pts.push({ x: bx + (x * oc - y * os) * scale, y: by + (x * os + y * oc) * scale });
        else pts.push({ x, y });
      }
      for (const [lw, c, a] of [[11, col, alpha * 0.22], [4, col, alpha * 0.9], [1.6, 0xffffff, alpha * 0.85]] as const) {
        g.lineStyle(lw, c, a);
        g.beginPath();
        g.moveTo(pts[0]!.x, pts[0]!.y);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i]!.x, pts[i]!.y);
        g.strokePath();
      }
    };
    const thA = (0.75 + 0.25 * Math.sin(time * 4)) * (1 - dk) * (1 - fold * 0.6);
    // The crown's gem and the needle's tip, from the body's (mirrored) space into the orbits'.
    const gemP = { x: gemX * flip, y: -114 };
    const tipP = { x: tip.x * flip, y: tip.y };
    for (let k = 0; k < SPINDLES; k++) {
      const a = spinPts[k]!;
      const n = spinPts[(k + 1) % SPINDLES]!;
      const col = rage ? (k % 2 ? PINK : 0xff3a9a) : k % 2 ? PINK : CYAN;
      const ph = time * 3 * sp * wild + k * 1.3;
      thread(a.front && n.front ? this.gfx : this.backGfx, a.x, a.y, n.x, n.y, col, thA * 0.8, 6 * wild, ph, 0.12);
      thread(a.front ? this.gfx : this.backGfx, a.x, a.y, gemP.x, gemP.y, PURPLE, thA * 0.55, 5 * wild, ph + 2, 0.2 * (a.x > 0 ? 1 : -1));
      thread(a.front ? this.gfx : this.backGfx, a.x, a.y, tipP.x, tipP.y, CYAN, thA * 0.55, 5 * wild, ph + 4, -0.2 * (a.x > 0 ? 1 : -1));
    }

    // --- The motes: the nova's ring, orbiting it. Out as bolts, they're gone from here; each one back pops in.
    const out = Math.min(MOTES, ringOut.length);
    const mR = 168 * (1 - aimK * 0.6);
    for (let k = 0; k < MOTES; k++) {
      const img = this.motes[k]!;
      const shown = k >= out && !b.dead;
      if (!shown) {
        this.moteBack[k] = -1;
        img.setVisible(false);
        continue;
      }
      if (this.moteBack[k]! < 0) {
        this.moteBack[k] = time;
        this.puff('bwe_star', img.x, CY + img.y, { life: 0.3, s0: 0.9, s1: 0.2, alpha: 1, add: true, tint: 0xffffff });
      }
      const a = this.moteA + (k / MOTES) * Math.PI * 2;
      const depth = Math.sin(a);
      const front = depth > -0.05;
      if (front !== this.moteFront[k]) {
        this.moteFront[k] = front;
        (front ? this.orbitFront : this.orbitBack).add(img);
      }
      const pop = backOut(clamp01((time - this.moteBack[k]!) / 0.35));
      const x = Math.cos(a) * mR;
      const y = depth * 46 + 20 + Math.sin(time * 3 + k) * 3;
      img.setVisible(true).setPosition(x, y).setScale((0.72 + depth * 0.18 + Math.sin(time * 7 + k) * 0.06) * pop * (rage ? 1.15 : 1)).setAlpha(0.6 + depth * 0.35);
    }
    // The motes' orbit, a faint track (only while they are home).
    if (out < MOTES && !b.dead) {
      const al = (1 - out / MOTES) * 0.35 * (1 - aimK);
      for (const [g, a0, a1] of [[this.backGfx, Math.PI, Math.PI * 2], [this.gfx, 0, Math.PI]] as const) {
        g.lineStyle(3, rage ? PINK : PURPLE, al);
        g.beginPath();
        for (let i = 0; i <= 24; i++) {
          const a = a0 + ((a1 - a0) * i) / 24;
          const lx2 = Math.cos(a) * mR;
          const ly2 = Math.sin(a) * 46 + 20;
          const x = g === this.gfx ? bx + lx2 * scale : lx2;
          const y = g === this.gfx ? by + ly2 * scale : ly2;
          if (i) g.lineTo(x, y);
          else g.moveTo(x, y);
        }
        g.strokePath();
      }
    }
    // While the nova is out: a faint web woven between its bolts, and spokes reaching out to them.
    if (ringOut.length > 2) {
      const pts = ringOut.map((pr) => ({ a: Math.atan2(pr.y - b.y, pr.x - b.x), x: (pr.x - b.x) * T, y: (pr.y - b.y) * T + FOOT_Y - 30 }))
        .sort((u, q) => u.a - q.a);
      const wa = 0.2 + 0.1 * Math.sin(time * 6);
      this.gfx.lineStyle(2, rage ? PINK : PURPLE, wa);
      this.gfx.beginPath();
      pts.forEach((q, i) => (i ? this.gfx.lineTo(q.x, q.y) : this.gfx.moveTo(q.x, q.y)));
      this.gfx.closePath();
      this.gfx.strokePath();
      for (const q of pts) {
        const d = Math.hypot(q.x, q.y - by) || 1;
        const r = Math.min(d, 2.2 * T);
        const ex = (q.x / d) * r;
        const ey = by + ((q.y - by) / d) * r;
        this.gfx.lineStyle(2, CYAN, 0.35).lineBetween(bx, by, lerp(bx, ex, 0.55), lerp(by, ey, 0.55));
        this.gfx.lineStyle(1.5, CYAN, 0.15).lineBetween(lerp(bx, ex, 0.55), lerp(by, ey, 0.55), ex, ey);
      }
    }

    // --- The orb volley charging: a ring of orbs gathering in on it.
    const n = rage ? 13 : 10;
    for (let k = 0; k < ORBS; k++) {
      const o = this.orbs[k]!;
      if (act !== 'charge' || k >= n) {
        o.setVisible(false);
        continue;
      }
      const a = this.spinA + (k / n) * Math.PI * 2;
      const r = lerp(250, 112, smooth(chargeK));
      this.orbR = r;
      o.setVisible(true).setPosition(Math.cos(a) * r, Math.sin(a) * r * 0.8).setScale(0.6 + chargeK * 0.6 + Math.sin(time * 20 + k) * 0.08).setAlpha(clamp01(chargeK * 3));
      if (Math.random() < 0.25) this.puff('spark', bx + Math.cos(a) * r, by + Math.sin(a) * r * 0.8, { vx: -Math.cos(a) * 200, vy: -Math.sin(a) * 160, life: 0.25, s0: 0.4, s1: 0.1, add: true, tint: PINK });
    }

    if (act === 'charge') {
      const r = this.orbR;
      const al = clamp01(chargeK * 2.5);
      const ring = (lw: number, col: number, a: number) => {
        this.gfx.lineStyle(lw, col, a);
        this.gfx.beginPath();
        for (let k = 0; k <= n; k++) {
          const a2 = this.spinA + (k / n) * Math.PI * 2;
          const x = bx + Math.cos(a2) * r * scale;
          const y = by + Math.sin(a2) * r * 0.8 * scale;
          if (k) this.gfx.lineTo(x, y);
          else this.gfx.moveTo(x, y);
        }
        this.gfx.strokePath();
      };
      ring(10, PINK, 0.2 * al);
      ring(3, PINK, 0.8 * al);
      ring(1.2, 0xffffff, 0.8 * al);
      for (let k = 0; k < n; k++) {
        const a2 = this.spinA + (k / n) * Math.PI * 2;
        this.gfx.lineStyle(2, PURPLE, 0.5 * al).lineBetween(bx + Math.cos(a2) * 62 * scale, by + Math.sin(a2) * 50 * scale, bx + Math.cos(a2) * r * scale, by + Math.sin(a2) * r * 0.8 * scale);
      }
    }

    // --- The warp: a vortex of threads pulled to the target, a spiral there, light sucked into the core.
    if (act === 'warpAim' && m.tx !== undefined && m.ty !== undefined) {
      const tx = (m.tx - b.x) * T;
      const ty = (m.ty - b.y) * T + FOOT_Y - 40;
      const strands = 3 + Math.floor(aimK * 6);
      for (let k = 0; k < strands; k++) {
        const a0 = this.spinA * 2 + (k / strands) * Math.PI * 2;
        const sx = bx + Math.cos(a0) * 70 * scale;
        const sy = by + Math.sin(a0) * 70 * scale;
        const reach = smooth(clamp01(aimK * 1.6 - k * 0.05));
        const ex = lerp(sx, tx, reach);
        const ey = lerp(sy, ty, reach);
        const g = this.gfx;
        const N = 18;
        const col = k % 2 ? PINK : CYAN;
        for (const [lw, c, al] of [[6, col, 0.25], [2, col, 0.85], [1, 0xffffff, 0.8]] as const) {
          g.lineStyle(lw, c, al * (0.5 + aimK * 0.5));
          g.beginPath();
          for (let i = 0; i <= N; i++) {
            const t = i / N;
            const sw = Math.sin(t * Math.PI) * 60 * (1 - aimK * 0.5);
            const x = lerp(sx, ex, t) + Math.cos(a0 + t * 4 + time * 6) * sw;
            const y = lerp(sy, ey, t) + Math.sin(a0 + t * 4 + time * 6) * sw * 0.6;
            if (i) g.lineTo(x, y);
            else g.moveTo(x, y);
          }
          g.strokePath();
        }
      }
      // The spiral opening where it will land.
      for (let arm = 0; arm < 3; arm++) {
        this.gfx.lineStyle(3, arm % 2 ? PINK : PURPLE, 0.75 * aimK);
        this.gfx.beginPath();
        for (let i = 0; i <= 20; i++) {
          const t = i / 20;
          const a = arm * (Math.PI * 2 / 3) + t * 5 - time * 8;
          const r = t * 80 * smooth(aimK * 1.4);
          const x = tx + Math.cos(a) * r;
          const y = ty + Math.sin(a) * r * 0.6;
          if (i) this.gfx.lineTo(x, y);
          else this.gfx.moveTo(x, y);
        }
        this.gfx.strokePath();
      }
      this.gfx.fillStyle(0xffffff, 0.5 * aimK).fillCircle(tx, ty, 6 + aimK * 8);
      // Light pulled into the core.
      if (Math.random() < 0.6) {
        const a = Math.random() * Math.PI * 2;
        const r = 180 + Math.random() * 60;
        this.puff('spark', bx + Math.cos(a) * r, by + Math.sin(a) * r, { vx: -Math.cos(a) * r * 3, vy: -Math.sin(a) * r * 3, life: 0.32, s0: 0.5, s1: 0.1, alpha: 1, add: true, tint: Math.random() < 0.5 ? PINK : CYAN });
      }
      // The core's swirl as it implodes.
      for (let arm = 0; arm < 4; arm++) {
        this.gfx.lineStyle(4, arm % 2 ? PINK : CYAN, 0.7 * smooth(aimK * 2) * (1 - fold * 0.5));
        this.gfx.beginPath();
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          const a = arm * (Math.PI / 2) + t * 4 + time * 10;
          const r = (1 - t) * 200 * (1 - fold * 0.8) + 10;
          const x = bx + Math.cos(a) * r;
          const y = by + Math.sin(a) * r * 0.75;
          if (i) this.gfx.lineTo(x, y);
          else this.gfx.moveTo(x, y);
        }
        this.gfx.strokePath();
      }
      if (aimK > 0.92) this.gfx.fillStyle(0xffffff, (aimK - 0.92) * 10).fillCircle(bx, by, 26);
    }

    // --- The warp-in's ring rolling out over the floor.
    if (this.wave >= 0) {
      this.wave += dt / 0.55;
      const r = smooth(this.wave) * 2.6 * T;
      const a = 1 - this.wave;
      this.under.lineStyle(16 * a + 3, PINK, 0.5 * a).strokeEllipse(0, FOOT_Y, r * 2, r * 1.4);
      this.under.lineStyle(5, 0xffffff, 0.8 * a).strokeEllipse(0, FOOT_Y, r * 1.92, r * 1.34);
      this.under.fillStyle(PURPLE, 0.2 * a).fillEllipse(0, FOOT_Y, r * 2, r * 1.4);
      if (this.wave >= 1) this.wave = -1;
    }
    if (act === 'warpIn') {
      const r = (1 - inK) * 60 + 20;
      this.gfx.fillStyle(0xffffff, (1 - inK) * 0.8).fillCircle(bx, by, r);
    }

    // --- Casting: threads let down from the needle onto every cell it strikes.
    if (act === 'cast' && !volley) {
      const nt = rigToRoot(tip.x, tip.y);
      for (const tg of w.telegraphs) {
        if (tg.style !== 'strike' || tg.fired) continue;
        const c = tg.cells[0]!;
        const ex = (c.x - b.x) * T;
        const ey = (c.y - b.y) * T + FOOT_Y + T * 0.55;
        const k = clamp01(this.inAction(time) / 0.35);
        const tx = lerp(nt.x, ex, smooth(k));
        const ty = lerp(nt.y, ey, smooth(k));
        const mx = (nt.x + tx) / 2;
        const my = Math.min(nt.y, ty) - 60;
        for (const [lw, col, al] of [[6, PURPLE, 0.25], [2, CYAN, 0.9], [1, 0xffffff, 0.9]] as const) {
          this.gfx.lineStyle(lw, col, al * (1 - clamp01((this.inAction(time) - 0.5) / 0.3)));
          this.gfx.beginPath();
          for (let i = 0; i <= 12; i++) {
            const t = i / 12;
            const u = 1 - t;
            const x = u * u * nt.x + 2 * u * t * mx + t * t * tx;
            const y = u * u * nt.y + 2 * u * t * my + t * t * ty;
            if (i) this.gfx.lineTo(x, y);
            else this.gfx.moveTo(x, y);
          }
          this.gfx.strokePath();
        }
      }
      if (Math.random() < 0.5) this.puff('bwe_star', nt.x, nt.y, { vx: (Math.random() - 0.5) * 80, vy: -40, life: 0.4, s0: 0.5, s1: 0.1, alpha: 1, add: true, tint: CYAN });
    }

    // --- Enraged: pink lightning crackling from the great ring's clamps onto the core (round its edge in profile).
    if (rage && Math.random() < 0.55) {
      const k = Math.floor(Math.random() * NODES);
      const a = (side ? this.ringAA : turnA) + (k / NODES) * Math.PI * 2;
      const s0 = side ? { x: RING_SX + Math.cos(a) * 24.5, y: drop + Math.sin(a) * 129 * ringSY } : { x: Math.cos(a) * 129, y: drop + Math.sin(a) * 129 * ringSY };
      const e0 = side ? { x: EYE_SX * 0.4 + Math.cos(a) * 12, y: Math.sin(a) * 60 } : { x: Math.cos(a) * 60, y: Math.sin(a) * 60 };
      const S = rigToRoot(s0.x, s0.y);
      const E = rigToRoot(e0.x, e0.y);
      for (const [lw, col, al] of [[7, 0xff2a9a, 0.3], [2.5, PINK, 0.95], [1, 0xffffff, 0.9]] as const) {
        this.gfx.lineStyle(lw, col, al);
        this.gfx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const t = i / 6;
          const j = i > 0 && i < 6 ? (Math.random() - 0.5) * 22 * scale : 0;
          const x = lerp(S.x, E.x, t) + j;
          const y = lerp(S.y, E.y, t) + j;
          if (i) this.gfx.lineTo(x, y);
          else this.gfx.moveTo(x, y);
        }
        this.gfx.strokePath();
      }
    }

    // --- Glitter: stars twinkling off it now and then; pink sparks enraged.
    this.sparkT -= dt;
    if (this.sparkT <= 0 && !b.dead) {
      this.sparkT = rage ? 0.06 : 0.22;
      const a = Math.random() * Math.PI * 2;
      const r = 60 + Math.random() * 110;
      this.puff('bwe_star', bx + Math.cos(a) * r, by + Math.sin(a) * r * 0.9, { vy: -20, life: 0.5, s0: 0.2, s1: 0.6, alpha: 0.9, add: true, tint: rage ? PINK : [PURPLE, CYAN, 0xffffff][Math.floor(Math.random() * 3)], spin: 2, back: Math.random() < 0.5 });
      if (rage) this.puff('spark', bx + Math.cos(a) * r, by + Math.sin(a) * r, { vx: Math.cos(a) * 120, vy: Math.sin(a) * 120 - 60, g: 200, life: 0.5, s0: 0.4, s1: 0.1, add: true, tint: 0xff3aa8 });
    }
    this.lastAct = act;
  }
}
