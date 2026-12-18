// Flicker's rig: a glitching crystal wraith with four sides (owner, 2026-12-18): its front (the pink heart, the slit
// visor), its back (a crystal spine, shoulder-blade shards, cables) and its profile, mirrored for left. It turns at
// once, the way a cadet does, and faces the cadet while it throws. Red and blue ghosts of it never quite line up,
// slices of its hull slip sideways, a scan band runs down it, static crackles off it and afterimages trail it. Its
// emitter claw winds up and fires; hurt, it flickers out (a faint shimmer of static that keeps moving); calling its
// bolts home it raises its arms in a vortex, tethers reaching out to them, and the first one back heals it.
import Phaser from 'phaser';
import type { Dir } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { FL_ARM, FL_TORSO, FL_TORSO_S } from '../../art/bossArt/flicker';
import { ORIGINS } from '../../art/textures';
import { BossLook, type Box, clamp01, FOOT_Y, hump, type Img, lerp, smooth, T, type View } from './look';

const CHEST = -200;
const HEAD_Y = -282;
const ICE = 0xc9f7ff;
const PINK = 0xff3fa4;
const RED = 0xff3040;
const BLUE = 0x3a7bff;
const SLICES = 3;

interface Pt {
  x: number;
  y: number;
}

/** A tail shard's place in a view (from the root), its lean and its width. */
interface Shard {
  x: number;
  y: number;
  r: number;
  sx: number;
}

/** Where each view puts its parts. E is the emitter arm (its right), O the other. */
interface Lay {
  torso: string;
  head: string;
  pauldron: string;
  halo: string;
  /** The torso texture's width (for the glitch slices) and its outline (for the scan band). */
  w: number;
  outline: readonly [number, number][];
  shE: Pt;
  shO: Pt;
  pE: Pt;
  pO: Pt | null;
  haloX: number;
  tail: Shard[];
}

const TAIL_FB: Shard[] = [
  { x: -30, y: -118, r: 0.3, sx: 1 }, { x: 30, y: -118, r: -0.3, sx: 1 }, { x: 0, y: -100, r: 0, sx: 1 },
  { x: -20, y: -60, r: 0.18, sx: 1 }, { x: 20, y: -60, r: -0.18, sx: 1 },
];

const LAY: Record<View, Lay> = {
  front: {
    torso: 'bfl_torso', head: 'bfl_head', pauldron: 'bfl_pauldron', halo: 'bfl_halo', w: 176, outline: FL_TORSO,
    shE: { x: -64, y: -240 }, shO: { x: 64, y: -240 }, pE: { x: -70, y: -250 }, pO: { x: 70, y: -250 }, haloX: 0, tail: TAIL_FB,
  },
  back: {
    torso: 'bfl_torsoB', head: 'bfl_headB', pauldron: 'bfl_pauldronB', halo: 'bfl_halo', w: 176, outline: FL_TORSO,
    shE: { x: 64, y: -240 }, shO: { x: -64, y: -240 }, pE: { x: 70, y: -250 }, pO: { x: -70, y: -250 }, haloX: 0, tail: TAIL_FB,
  },
  side: {
    torso: 'bfl_torsoS', head: 'bfl_headS', pauldron: 'bfl_pauldronS', halo: 'bfl_haloS', w: 124, outline: FL_TORSO_S,
    shE: { x: 4, y: -238 }, shO: { x: -8, y: -246 }, pE: { x: 0, y: -234 }, pO: null, haloX: -30,
    tail: [
      { x: -16, y: -118, r: 0.42, sx: 0.8 }, { x: 12, y: -116, r: 0.14, sx: 0.8 }, { x: -2, y: -100, r: 0.26, sx: 0.85 },
      { x: -18, y: -60, r: 0.34, sx: 0.8 }, { x: 4, y: -58, r: 0.12, sx: 0.8 },
    ],
  },
};

interface Arm {
  upper: Img;
  fore: Img;
  hand: Img;
  /** The hand's angle (smoothed). */
  d: number;
}

/** How a hand shows: the claw side-on, its lens pointed at us, or the back of its casing. */
type HandMode = 'side' | 'face' | 'back';

/** The torso's span (min and max x) at height y (from its pivot), from its outline. */
function span(outline: readonly [number, number][], y: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = outline[i]!;
    const [bx, by] = outline[(i + 1) % n]!;
    if ((ay - y) * (by - y) > 0 || ay === by) continue;
    const x = ax + ((y - ay) / (by - ay)) * (bx - ax);
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  return [lo, hi];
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
  private pauldE!: Img;
  private pauldO!: Img;
  private tail: Img[] = [];
  private tailGlow!: Img;
  private armE!: Arm;
  private armO!: Arm;
  private emitGlow!: Img;
  private hexBox!: Box;
  private hex!: Img;
  /** Afterimages left in the world as it drifts (its own: they keep the view's texture and mirroring). */
  private trails: { img: Img; age: number }[] = [];
  private view: View = 'front';
  private lastAct = '';
  /** Flickered out last frame (it fights on while out: owner, 2026-12-18). */
  private wasOut = false;
  private prevHp = -1;
  private heal = 0;
  private kick = 0;
  /** It keeps facing the way it threw for a moment after. */
  private throwDir: Dir = 2;
  private holdFace = 0;
  /** A glitch burst: seconds left, and when the next one comes. */
  private glitch = 0;
  private nextGlitch = 1;
  private scan = 0;
  private trailT = 0;
  /** Coming back from a flicker: a scan down it (1 to 0). */
  private remat = 0;
  private haloA = 0;
  private aim = 0;
  /** How far the emitter arm reaches out of the picture (1 none; less when it points at us or away). */
  private fs = 1;
  private popped = false;

  protected build(): void {
    this.body = this.box();
    this.aura = this.glow(this.body, ICE, 3, 'bfl_glow').setPosition(0, CHEST - 20).setAlpha(0.25);
    this.haloGlow = this.glow(this.body, ICE, 1.3, 'bfl_glow');
    this.halo = this.part('bfl_halo', this.body, false).setTint(ICE);
    for (let k = 0; k < TAIL_FB.length; k++) this.tail.push(this.part(k < 3 ? 'bfl_shard1' : 'bfl_shard2', this.body));
    this.tailGlow = this.glow(this.body, PINK, 0.5, 'bfl_glow');
    for (const [key, col] of [['bfl_torso', RED], ['bfl_torso', BLUE], ['bfl_head', RED], ['bfl_head', BLUE]] as const) {
      this.ghosts.push(this.part(key, this.body, false).setTint(col).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.5));
    }
    this.torso = this.part('bfl_torso', this.body);
    // Enraged, a pink corruption glowing through its hull and helm (its own rage look: no blush).
    this.corrupt.push(this.part('bfl_torso', this.body, false).setTint(0xff4aa8).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false));
    this.heartGlow = this.glow(this.body, PINK, 0.7, 'bfl_glow');
    this.heart = this.part('bfl_heart', this.body, false);
    this.head = this.part('bfl_head', this.body);
    this.corrupt.push(this.part('bfl_head', this.body, false).setTint(0xff4aa8).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false));
    this.blush = false;
    this.visorGlow = this.glow(this.body, PINK, 0.5, 'bfl_glow');
    this.visor = this.part('bfl_visor', this.body, false).setTint(PINK);
    this.armO = this.makeArm();
    this.armE = this.makeArm();
    this.pauldE = this.part('bfl_pauldron', this.body);
    this.pauldO = this.part('bfl_pauldron', this.body);
    this.emitGlow = this.glow(this.body, PINK, 0.4, 'bfl_glow');
    this.hexBox = this.box(this.body);
    this.hex = this.part('bfl_hexring', this.hexBox, false).setTint(PINK).setBlendMode(Phaser.BlendModes.ADD);
    for (let k = 0; k < SLICES; k++) this.slices.push(this.part('bfl_torso', this.body, false).setVisible(false));
  }

  private makeArm(): Arm {
    return { upper: this.part('bfl_upper', this.body), fore: this.part('bfl_fore', this.body), hand: this.part('bfl_hand', this.body), d: Math.PI / 2 };
  }

  /** Swaps in a view's textures and draw order, at once (as a cadet turns). */
  private arrange(v: View): void {
    this.view = v;
    const L = LAY[v];
    const [gtR, gtB, ghR, ghB] = this.ghosts as [Img, Img, Img, Img];
    const [ct, ch] = this.corrupt as [Img, Img];
    for (const i of [this.torso, ct, gtR, gtB, ...this.slices]) setTex(i, L.torso);
    for (const i of [this.head, ch, ghR, ghB]) setTex(i, L.head);
    setTex(this.halo, L.halo);
    setTex(this.visor, v === 'side' ? 'bfl_visorS' : 'bfl_visor');
    setTex(this.pauldE, L.pauldron);
    setTex(this.pauldO, L.pauldron);
    this.pauldE.setPosition(L.pE.x, L.pE.y).setFlipX(L.pE.x < 0).setScale(v === 'side' ? 0.8 : 1);
    this.pauldO.setVisible(!!L.pO);
    if (L.pO) this.pauldO.setPosition(L.pO.x, L.pO.y).setFlipX(L.pO.x < 0);
    this.heart.setVisible(v !== 'back');
    this.visor.setVisible(v !== 'back');
    for (let k = 0; k < this.tail.length; k++) this.tail[k]!.setScale(L.tail[k]!.sx, 1);
    const arm = (a: Arm) => [a.upper, a.fore, a.hand];
    const core = [this.torso, ct, this.heartGlow, this.heart, this.head, ch];
    const tail = [...this.tail, this.tailGlow, ...this.ghosts];
    const order: Phaser.GameObjects.GameObject[] = v === 'front'
      ? [this.haloGlow, this.halo, ...tail, ...core, this.visorGlow, this.visor, ...arm(this.armO), ...arm(this.armE), this.pauldE, this.pauldO, this.emitGlow, this.hexBox]
      : v === 'back'
        // From behind its arms are beyond its body, and the halo is this side of its helm.
        ? [this.emitGlow, this.hexBox, ...arm(this.armE), ...arm(this.armO), ...tail, ...core, this.visorGlow, this.haloGlow, this.halo, this.pauldE, this.pauldO]
        // In profile the far arm is behind it, the near one (the emitter) in front.
        : [this.haloGlow, this.halo, ...arm(this.armO), ...tail, ...core, this.visorGlow, this.visor, ...arm(this.armE), this.pauldE, this.emitGlow, this.hexBox];
    for (const o of [...order, ...this.slices]) this.body.bringToTop(o);
    this.body.sendToBack(this.aura);
  }

  /** Poses an arm along direction d (radians, 0 = forward), bent by `bend`, with a gap at each joint (it floats). */
  private poseArm(arm: Arm, sx: number, sy: number, d: number, bend: number, handD: number, s: number, fs: number, mode: HandMode, flipY: boolean): Pt {
    const L1 = FL_ARM.upper * s * fs;
    const L2 = FL_ARM.fore * s * fs;
    const gap = 6 * fs;
    arm.upper.setPosition(sx, sy).setRotation(d - Math.PI / 2).setScale(s, s * fs);
    const ex = sx + Math.cos(d) * (L1 + gap);
    const ey = sy + Math.sin(d) * (L1 + gap);
    const d2 = d + bend;
    arm.fore.setPosition(ex, ey).setRotation(d2 - Math.PI / 2).setScale(s, s * fs);
    const wx = ex + Math.cos(d2) * (L2 + gap);
    const wy = ey + Math.sin(d2) * (L2 + gap);
    if (mode === 'side') {
      setTex(arm.hand, 'bfl_hand');
      arm.hand.setPosition(wx, wy).setRotation(handD).setScale(s).setFlipY(flipY);
      // The emitter's lens, along the hand.
      return { x: wx + Math.cos(handD) * 37 * s, y: wy + Math.sin(handD) * 37 * s };
    }
    // Pointed at us (bigger: nearer) or away (smaller): the lens sits at the hand's middle.
    setTex(arm.hand, mode === 'face' ? 'bfl_handF' : 'bfl_handB');
    const hs = s * (mode === 'face' ? 1 + (1 - fs) * 0.7 : 1 - (1 - fs) * 0.4);
    const hx = wx + Math.cos(d2) * 12 * s * fs;
    const hy = wy + Math.sin(d2) * 12 * s * fs;
    arm.hand.setPosition(hx, hy).setRotation((d2 - Math.PI / 2) * 0.25).setScale(hs).setFlipY(false);
    return { x: hx, y: hy };
  }

  /** From the body's space to the root's. */
  private toRoot(x: number, y: number): Pt {
    const B = this.body;
    const c = Math.cos(B.rotation);
    const s = Math.sin(B.rotation);
    const px = x * B.scaleX;
    const py = y * B.scaleY;
    return { x: B.x + px * c - py * s, y: B.y + px * s + py * c };
  }

  /** From the root's space to the body's. */
  private toBody(x: number, y: number): Pt {
    const B = this.body;
    const c = Math.cos(B.rotation);
    const s = Math.sin(B.rotation);
    const dx = x - B.x;
    const dy = y - B.y;
    return { x: (dx * c + dy * s) / (B.scaleX || 1), y: (-dx * s + dy * c) / (B.scaleY || 1) };
  }

  /** It faces the cadet while it throws, and for a moment after. */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    const f = super.forcedFacing(b, w);
    if (f !== null) return f;
    if (b.dead) return null;
    if (b.action === 'throw') {
      if (this.lastAct !== 'throw') this.throwDir = dirOf(w.player.x - b.x, w.player.y - b.y);
      return this.throwDir;
    }
    if (this.lastAct === 'throw' || this.holdFace > 0) return this.throwDir;
    return null;
  }

  protected pose(b: BossState, w: World, time: number): void {
    if (this.turned) this.arrange(this.faceView);
    const v = this.view;
    const L = LAY[v];
    const flip = this.faceFlip;
    const dt = this.dt;
    const p = w.player;
    const act = b.action;
    const rage = b.enraged && !b.dead;
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;
    if (this.prevHp < 0) this.prevHp = b.hp;

    // --- Moments: the bolt let go, the flicker out and back, the heal.
    const released = this.lastAct === 'throw' && act !== 'throw' && !b.dead;
    if (released) {
      this.kick = 1;
      this.holdFace = 0.35;
    }
    this.kick = Math.max(0, this.kick - dt * 5);
    this.holdFace = Math.max(0, this.holdFace - dt);
    const out = !b.visible && !b.dead;
    if (out && !this.wasOut) {
      // It shatters into pixels (left in the world: the rig itself has all but gone).
      for (let k = 0; k < 26; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 120 + Math.random() * 360;
        this.puff('bfl_pix', (Math.random() - 0.5) * 120, CHEST + (Math.random() - 0.5) * 200, {
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 3, life: 0.5 + Math.random() * 0.3, s0: 1 + Math.random(), s1: 0.3, alpha: 1, add: true,
          tint: [ICE, PINK, 0xffffff][k % 3], rot: 0, world: true,
        });
      }
    }
    if (this.wasOut && !out && !b.dead) {
      this.remat = 1;
      for (let k = 0; k < 18; k++) {
        const a = Math.random() * Math.PI * 2;
        this.puff('bfl_pix', Math.cos(a) * 160, CHEST + Math.sin(a) * 160, { vx: -Math.cos(a) * 480, vy: -Math.sin(a) * 480, life: 0.3, s0: 1.2, s1: 0.4, alpha: 1, add: true, tint: k % 2 ? ICE : PINK, rot: 0, world: true });
      }
    }
    this.wasOut = out;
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
    const glitching = this.glitch > 0 || out || (b.dead && dk < 0.6) || this.remat > 0;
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

    // --- The body: a hover, a lean into its drift, the jitter of a glitch. Mirrored at once when it faces left.
    const bob = Math.sin(time * 2.3) * 8;
    const lean = Math.max(-1, Math.min(1, this.vel.x / 240));
    const jx = jit ? (Math.random() - 0.5) * jit : 0;
    const raise = act === 'recall' ? smooth(this.inAction(time) / 0.3) : 0;
    const bx = lean * 8 + jx;
    const by = bob - raise * 12;
    const sxS = flip * (1 + squash * 0.35) * (1 - shrink);
    const syS = 1 - squash * 0.97;
    // Squashed towards its chest, not its feet.
    this.body.setPosition(bx, by + CHEST * (1 - syS)).setScale(sxS, syS).setRotation(lean * 0.09);
    this.shadow.setPosition(bx, 0).setScale(v === 'side' ? 1.6 : 1.9, 0.9).setAlpha(0.4 * (1 - dk));

    // --- Flickered out: only a faint shimmer, crackling.
    if (out) {
      this.fade = 0.1 + Math.random() * 0.06 + (Math.random() < 0.08 ? 0.15 : 0);
      if (Math.random() < 0.7) {
        this.puff('bfl_pix', bx + (Math.random() - 0.5) * 150, CHEST + (Math.random() - 0.5) * 230, { life: 0.08 + Math.random() * 0.08, s0: 0.6 + Math.random() * 1.2, s1: 0.6, alpha: 0.55, add: true, tint: Math.random() < 0.3 ? PINK : ICE, rot: 0, world: true });
      }
    }

    // --- Ghosts: red and blue copies never quite on it (red always to the left), far off in a glitch.
    const off = (glitching ? 10 + Math.random() * 10 : 5 + Math.sin(time * 3) * 2) * (rage ? 1.6 : 1) * flip;
    const gy = glitching ? (Math.random() - 0.5) * 6 : 0;
    const [gtR, gtB, ghR, ghB] = this.ghosts as [Img, Img, Img, Img];
    this.head.setPosition(Math.sin(time * 1.7) * 2, HEAD_Y + Math.sin(time * 2.3 + 1) * 3 - raise * 6);
    gtR.setPosition(-off, CHEST + gy);
    gtB.setPosition(off, CHEST - gy);
    ghR.setPosition(this.head.x - off, this.head.y + gy);
    ghB.setPosition(this.head.x + off, this.head.y - gy);
    this.torso.setPosition(0, CHEST);
    const [ct, ch] = this.corrupt as [Img, Img];
    const cor = rage ? Math.min(1, 0.6 + 0.3 * Math.sin(time * 9) + (glitching ? 0.3 : 0)) : 0;
    ct.setVisible(cor > 0).setPosition((glitching ? (Math.random() - 0.5) * 8 : 0), CHEST).setAlpha(cor);
    ch.setVisible(cor > 0).setPosition(this.head.x, this.head.y).setAlpha(cor);

    // --- Slices of the hull slipping sideways in a glitch.
    for (let k = 0; k < SLICES; k++) {
      const sl = this.slices[k]!;
      if (!glitching || Math.random() < 0.2) {
        sl.setVisible(false);
        continue;
      }
      const y = Math.floor(Math.random() * 170);
      const h = 8 + Math.floor(Math.random() * 22);
      sl.setVisible(true).setCrop(0, y, L.w, h).setPosition((Math.random() - 0.5) * 2 * (16 + jit), CHEST)
        .setTint(Math.random() < (rage ? 0.6 : 0.25) ? PINK : Math.random() < 0.5 ? 0xffffff : ICE);
    }

    // --- Halo: turning in glitchy steps (face-on from the front and back; edge-on in profile, its broken arc
    // jumping round in the same steps).
    this.haloA += dt * (rage ? 1.6 : 0.6);
    const step = Math.floor(this.haloA * 5) / 5;
    const haloX = this.head.x + L.haloX;
    const haloY = HEAD_Y - 14 - raise * 10;
    const haloTint = rage && Math.sin(time * 11) > 0 ? PINK : ICE;
    if (v === 'side') {
      this.halo.setRotation(-0.32 + (glitching ? (Math.random() - 0.5) * 0.12 : 0)).setFlipY(Math.floor(this.haloA * 5) % 2 === 1);
    } else this.halo.setRotation(step + (glitching ? (Math.random() - 0.5) * 0.4 : 0)).setFlipY(false);
    this.halo.setTint(haloTint).setPosition(haloX, haloY).setScale(0.95 + raise * 0.15 + this.heal * 0.15).setAlpha(1 - dk * 0.5);
    this.haloGlow.setPosition(haloX, haloY).setTint(haloTint).setScale(v === 'side' ? 0.8 + raise * 0.2 : 1.25 + raise * 0.3)
      .setAlpha((0.4 + Math.sin(time * 4) * 0.1) * (1 - dk) * (v === 'back' ? 0.6 : 1));
    this.aura.setTint(rage ? PINK : ICE).setScale(2.8 + Math.sin(time * 2) * 0.2 + this.heal).setAlpha((0.16 + (glitching ? 0.1 : 0) + this.heal * 0.3) * (1 - dk));

    // --- Heart and visor: pink, flaring when it fires and heals; deep and fast enraged; dying out. From behind,
    // the heart's light shows through the window in its spine and a node glows at the back of its helm.
    const pulse = 0.5 + 0.5 * Math.sin(time * (rage ? 10 : 3.5));
    const throwK = act === 'throw' ? clamp01(1 - b.timer / 0.3) : 0;
    const heartCol = this.heal > 0.2 ? 0xb8fff0 : rage ? 0xff1e8c : PINK;
    const hp = v === 'side' ? { x: 30, y: CHEST - 6 } : { x: 0, y: v === 'back' ? CHEST - 2 : CHEST - 5 };
    this.heart.setTint(heartCol).setPosition(hp.x, hp.y).setScale((1 + pulse * 0.08 + this.heal * 0.4) * (v === 'side' ? 0.36 : 1), 1 + pulse * 0.08 + this.heal * 0.4);
    this.heartGlow.setTint(heartCol).setPosition(hp.x, hp.y).setScale((0.7 + pulse * 0.25 + this.heal * 1.2 + throwK * 0.3) * (v === 'back' ? 0.7 : 1)).setAlpha((v === 'back' ? 0.55 : 0.8) * (1 - dk));
    const visorCol = this.kick > 0.5 ? 0xffffff : rage ? 0xff1e8c : PINK;
    const vp = v === 'side' ? { x: this.head.x + 27, y: this.head.y } : v === 'back' ? { x: this.head.x, y: this.head.y + 4 } : { x: this.head.x, y: this.head.y + 3 };
    this.visor.setTint(visorCol).setPosition(vp.x, vp.y).setAlpha(b.dead ? 0.4 : 1).setScale(1, 1 + throwK * 0.3);
    this.visorGlow.setTint(visorCol).setPosition(vp.x, vp.y - 1)
      .setScale((v === 'front' ? 0.55 : 0.34) + pulse * 0.15 + (v === 'back' ? 0 : throwK * 0.4 + this.kick * 0.4)).setAlpha((v === 'back' ? 0.55 : 0.85) * (1 - dk));

    // --- The tail: loose shards swaying, trailing behind it as it drifts, rattling in a glitch.
    for (let k = 0; k < this.tail.length; k++) {
      const t = L.tail[k]!;
      const sway = Math.sin(time * 2.6 + k * 1.3) * 0.12;
      const drift = Math.sin(time * 2 + k) * 4 + (k > 2 ? 6 : 0) * Math.sin(time * 1.4 + k);
      this.tail[k]!.setPosition(t.x - lean * flip * (8 + k * 5) + (glitching ? (Math.random() - 0.5) * 8 : 0), t.y + drift + dk * 20)
        .setRotation(t.r + sway - lean * flip * 0.3);
    }
    this.tailGlow.setPosition(v === 'side' ? -2 : 0, -100).setScale(0.6 + pulse * 0.2).setAlpha(0.6 * (1 - dk)).setTint(rage ? PINK : ICE);

    // --- Arms. The emitter aims at the cadet, winds up to fire and kicks back; both rise to call bolts home. In
    // profile it reaches out ahead; from the front it points the emitter at us (the arm foreshortened, the lens
    // big); from behind it reaches away from us (the back of its casing towards us).
    const tb = this.toBody((p.x - b.x) * T, (p.y - b.y) * T + FOOT_Y - 30);
    const shE = L.shE;
    const shO = L.shO;
    const oE = v === 'side' ? 0 : Math.sign(shE.x);
    const oO = v === 'side' ? 0 : Math.sign(shO.x);
    const dx = tb.x - shE.x;
    const dy = tb.y - shE.y;
    const aimD = v === 'side' ? Math.max(-1.2, Math.min(1.3, Math.atan2(dy, Math.max(10, dx))))
      : v === 'front' ? Math.max(0.35, Math.min(Math.PI - 0.35, Math.atan2(Math.max(10, dy), dx)))
        : Math.max(-Math.PI + 0.35, Math.min(-0.35, Math.atan2(Math.min(-10, dy), dx)));
    const near = Math.hypot(p.x - b.x, p.y - b.y) < 9;
    const sway = Math.sin(time * 2.3) * 0.05;
    let goalD: number;
    let handD: number;
    let bend: number;
    let goalFs = 1;
    let mode: HandMode = 'side';
    if (v === 'side') {
      goalD = near ? lerp(1.15, aimD, 0.45) : 1.25;
      handD = goalD - 0.25;
      bend = -0.35;
    } else {
      const rest = Math.PI / 2 - oE * 0.3;
      goalD = near ? lerp(rest, aimD, 0.2) : rest;
      bend = oE * 0.42;
      handD = goalD + bend * 1.2;
    }
    const aiming = act === 'throw' || this.kick > 0;
    if (act === 'throw') {
      const wind = throwK < 0.75 ? smooth(throwK / 0.75) : 1 - smooth((throwK - 0.75) / 0.25);
      if (v === 'side') {
        goalD = aimD - wind * 0.9;
        handD = aimD - wind * 0.4;
        bend = -0.25 - wind * 0.6;
      } else {
        // Drawn back up and out past its shoulder, then thrust at the cadet.
        // From the front it cocks the emitter up over its shoulder; from behind, back and out towards us.
        goalD = v === 'back' ? aimD + oE * wind * 1.3 : aimD - oE * wind * 2.6;
        bend = v === 'back' ? -oE * lerp(0.2, 0.6, wind) : lerp(oE * 0.2, -oE * 0.7, wind);
        handD = goalD + bend;
        goalFs = 1 - (1 - wind) * 0.4;
      }
    }
    if (this.kick > 0) {
      if (v === 'side') {
        goalD = aimD - this.kick * 0.25;
        handD = aimD - this.kick * 0.5;
        bend = -0.1;
      } else {
        goalD = aimD;
        bend = (v === 'back' ? -oE : oE) * (0.1 + this.kick * 0.25);
        handD = goalD + bend;
        // The recoil pulls the emitter back in a little.
        goalFs = 0.6 + this.kick * 0.12;
      }
    }
    if (aiming && v !== 'side') mode = v === 'front' ? 'face' : 'back';
    if (act === 'recall') {
      if (v === 'side') {
        goalD = -1.15 + Math.sin(time * 8) * 0.05;
        handD = -1.5;
        bend = -0.3;
      } else {
        goalD = -Math.PI / 2 + oE * 0.62 + Math.sin(time * 8) * 0.05;
        bend = -oE * 0.3;
        handD = goalD + bend;
      }
    }
    if (b.dead) {
      goalD = v === 'side' ? 1.5 : Math.PI / 2 - oE * 0.12;
      handD = v === 'side' ? 1.7 : goalD;
      bend = 0;
      goalFs = 1;
      mode = 'side';
    }
    const k = Math.min(1, dt * (aiming ? 22 : 7));
    if (this.turned) {
      // A new view: the arm is where that view puts it at once (no swing across).
      this.aim = goalD;
      this.armE.d = handD;
      this.fs = goalFs;
    }
    this.aim = lerp(this.aim, goalD, k);
    this.armE.d = lerp(this.armE.d, handD, Math.min(1, dt * 14));
    this.fs = lerp(this.fs, goalFs, Math.min(1, dt * 16));
    const sE = v === 'side' ? 1 : 0.95;
    const lens = this.poseArm(this.armE, shE.x, shE.y + Math.sin(time * 2.3) * 2, this.aim + sway, bend, this.armE.d + sway, sE, this.fs, mode, oE < 0);
    // The other arm hangs (in profile, behind it), and rises with the emitter to call the bolts home.
    let rearD: number;
    let rearBend: number;
    if (v === 'side') {
      rearD = act === 'recall' ? -2.0 + Math.sin(time * 8 + 1) * 0.05 : b.dead ? 1.8 : 1.75 + Math.sin(time * 2.1) * 0.08 + lean * flip * 0.2;
      rearBend = act === 'recall' ? 0.3 : 0.25;
    } else {
      rearD = act === 'recall' ? -Math.PI / 2 + oO * 0.62 + Math.sin(time * 8 + 1) * 0.05 : Math.PI / 2 - oO * (b.dead ? 0.12 : 0.3) + Math.sin(time * 2.1) * 0.06;
      rearBend = act === 'recall' ? -oO * 0.3 : oO * 0.42;
    }
    if (this.turned) this.armO.d = rearD;
    this.armO.d = lerp(this.armO.d, rearD, Math.min(1, dt * 7));
    const rearHand = v === 'side' ? (act === 'recall' ? -1.6 : this.armO.d + 0.3) : this.armO.d + rearBend * 1.2;
    const rearLens = this.poseArm(this.armO, shO.x, shO.y, this.armO.d, rearBend, rearHand, v === 'side' ? 0.85 : 0.95, 1, 'side', v === 'side' || oO < 0);

    // --- The emitter: charging on the wind-up (a spinning hex, sparks pulled in), a flash when it lets go. Its hex
    // ring stands across the way it points: face-on from the front and back, edge-on in profile.
    const charge = act === 'throw' ? throwK : 0;
    this.emitGlow.setPosition(lens.x, lens.y).setTint(this.kick > 0.6 ? 0xffffff : rage ? 0xff1e8c : PINK)
      .setScale((0.3 + charge * 0.6 + this.kick * 1.1 + pulse * 0.08) * (v === 'back' ? 1.25 : 1)).setAlpha(clamp01(0.5 + charge + this.kick) * (1 - dk));
    this.hexBox.setVisible(charge > 0.05 || this.kick > 0.05).setPosition(lens.x, lens.y);
    if (v === 'side') this.hexBox.setRotation(this.armE.d).setScale(0.38, 1);
    else this.hexBox.setRotation(0).setScale(1);
    this.hex.setRotation(time * 9).setScale(charge > 0 ? lerp(1.1, 0.35, charge) : 0.35 + (1 - this.kick) * 1.4).setAlpha(charge > 0 ? charge : this.kick);
    if (charge > 0.1 && Math.random() < 0.7) {
      const a = Math.random() * Math.PI * 2;
      const Lr = this.toRoot(lens.x, lens.y);
      this.puff('spark', Lr.x + Math.cos(a) * 60, Lr.y + Math.sin(a) * 60, { vx: -Math.cos(a) * 300, vy: -Math.sin(a) * 300, life: 0.18, s0: 0.45, s1: 0.1, alpha: 1, add: true, tint: Math.random() < 0.5 ? PINK : ICE });
    }
    if (released) {
      const Lr = this.toRoot(lens.x, lens.y);
      this.burst(Lr.x, Lr.y, 12, 380, PINK);
      this.puff('bfl_glow', Lr.x, Lr.y, { life: 0.22, s0: 0.5, s1: 1.4, alpha: 1, add: true, tint: 0xffffff, back: v === 'back' });
    }

    // --- Recall: a vortex round it, tethers reaching out to every bolt flying home.
    const g = this.gfx;
    if (act === 'recall') {
      const kk = clamp01(this.inAction(time) / 1.2);
      const c = this.toRoot(0, CHEST);
      for (let arm = 0; arm < 4; arm++) {
        for (const [lw, col, al] of [[9, arm % 2 ? PINK : ICE, 0.2], [3, arm % 2 ? PINK : ICE, 0.85]] as const) {
          g.lineStyle(lw, col, al * hump(kk));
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
      const hands = [this.toRoot(lens.x, lens.y), this.toRoot(rearLens.x, rearLens.y)];
      let n = 0;
      for (const pr of w.projectiles) {
        if (!pr.back) continue;
        const ex = (pr.x - b.x) * T;
        const ey = (pr.y - b.y) * T + FOOT_Y - 30;
        const h = hands[n++ % 2]!;
        const fl = 0.5 + 0.5 * Math.sin(time * 40 + n);
        g.lineStyle(6, PINK, 0.18 * fl).lineBetween(h.x, h.y, ex, ey);
        g.lineStyle(2, 0xffc0e0, 0.7 * fl).lineBetween(h.x, h.y, ex, ey);
      }
      if (Math.random() < 0.8) {
        const a = Math.random() * Math.PI * 2;
        this.puff('bfl_pix', c.x + Math.cos(a) * 220, c.y + Math.sin(a) * 170, { vx: -Math.cos(a) * 600, vy: -Math.sin(a) * 460, life: 0.35, s0: 0.9, s1: 0.3, alpha: 1, add: true, tint: Math.random() < 0.5 ? PINK : ICE, rot: 0 });
      }
      for (const h of hands) this.puff('spark', h.x, h.y, { vx: (Math.random() - 0.5) * 100, vy: -80, life: 0.25, s0: 0.5, s1: 0.1, add: true, tint: PINK });
    }

    // --- Healing: rings of light rolling out from its heart.
    if (this.heal > 0) {
      const c = this.toRoot(hp.x, hp.y);
      for (const d of [0, 0.3]) {
        const kk = clamp01(1 - this.heal - d);
        if (kk <= 0) continue;
        g.lineStyle(10 * (1 - kk) + 2, 0x9cffe4, 0.6 * (1 - kk)).strokeCircle(c.x, c.y, 30 + kk * 170);
        g.lineStyle(3, 0xffffff, 0.8 * (1 - kk)).strokeCircle(c.x, c.y, 28 + kk * 166);
      }
    }

    // --- The scan band running down the hull (and fast on the way back from a flicker).
    this.scan = (this.scan + dt / (this.remat > 0 ? 0.33 : 1.8)) % 1;
    const sy = lerp(-74, 108, this.remat > 0 ? 1 - this.remat : this.scan);
    const [lo, hi] = span(L.outline, sy);
    if (hi - lo > 8 && !b.dead) {
      const mid = (lo + hi) / 2;
      const half = ((hi - lo) / 2) * 0.92;
      const a = this.toRoot(mid - half, CHEST + sy);
      const c2 = this.toRoot(mid + half, CHEST + sy);
      const al = this.remat > 0 ? 1 : 0.55;
      g.lineStyle(9, ICE, 0.22 * al).lineBetween(a.x, a.y, c2.x, c2.y);
      g.lineStyle(2.5, 0xffffff, 0.75 * al).lineBetween(a.x, a.y, c2.x, c2.y);
    }

    // --- Static: little bars crackling round it in a glitch.
    if (glitching && !out) {
      for (let n = 0; n < (rage ? 9 : 5); n++) {
        const x = bx + (Math.random() - 0.5) * 220;
        const y = this.body.y + CHEST + (Math.random() - 0.5) * 260 * syS;
        g.fillStyle(Math.random() < (rage ? 0.6 : 0.3) ? PINK : Math.random() < 0.5 ? 0xffffff : ICE, 0.75).fillRect(x, y, 6 + Math.random() * 26, 2 + Math.random() * 4);
      }
    }

    // --- Afterimages as it drifts: copies of this view's hull and helm, left in the world and fading.
    this.trailT -= dt;
    if (this.trailT <= 0 && Math.hypot(this.vel.x, this.vel.y) > 40 && !out && !b.dead) {
      this.trailT = 0.09;
      const col = rage ? PINK : 0x5ad8ff;
      for (const [key, x, y] of [[L.torso, 0, CHEST], [L.head, this.head.x, this.head.y]] as const) {
        const at = this.toRoot(x, y);
        const img = this.scene.add.image(this.root.x + at.x, this.root.y + at.y, key).setBlendMode(Phaser.BlendModes.ADD).setTint(col)
          .setFlipX(flip < 0).setRotation(this.body.rotation).setAlpha(0.3);
        const o = ORIGINS.get(key);
        if (o) img.setOrigin(o.ox, o.oy);
        this.trails.push({ img, age: 0 });
      }
    }
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const t = this.trails[i]!;
      t.age += dt;
      if (t.age >= 0.35) {
        t.img.destroy();
        this.trails.splice(i, 1);
        continue;
      }
      const kk = t.age / 0.35;
      t.img.setAlpha(0.3 * (1 - kk * kk)).setDepth(this.root.depth - 0.4);
    }

    // --- The CRT line as it dies.
    if (b.dead && squash > 0) {
      const c = this.toRoot(0, CHEST);
      const wLine = 200 * (1 + squash * 0.3) * (1 - shrink) + 6;
      g.fillStyle(ICE, 0.35 * (1 - shrink * 0.5)).fillRect(c.x - wLine / 2 - 10, c.y - 10, wLine + 20, 20);
      g.fillStyle(0xffffff, 0.95).fillRect(c.x - wLine / 2, c.y - 3, wLine, 6);
      if (shrink > 0) g.fillStyle(0xffffff, 1).fillCircle(c.x, c.y, 10 * (1 - shrink) + 4);
    }
    this.lastAct = act;
  }

  override destroy(): void {
    for (const t of this.trails) t.img.destroy();
    this.trails.length = 0;
    super.destroy();
  }
}
