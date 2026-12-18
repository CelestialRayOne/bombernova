// The Solar Tyrant's rig: a living star in iron. A plasma sphere boiling under a corona of flame-tongue rays and
// looping prominences, a spiked iron crown on top, an iron mask clamped on its face, three talons holding it from
// below over a hover emitter, an iron ring with eight emitters orbiting its middle (passing behind it and in front).
// Drawn from the front (the mask), the back (the crown's back, a reactor hatch and conduits) and the side (the mask's
// profile; mirrored for left), turning at once like a cadet. It is clearly a blue star or a yellow one, swapping in a
// burst. Its nova: the ring's emitters lock to the eight ways, light streams in down the eight lines, then eight
// tongues of fire burst out. Its flare: it swells and blazes, its jaw dropping, until it blinds; then the light fades.
import Phaser from 'phaser';
import type { BossState, World } from '../../../core/world';
import { SO_CORE_Y, SO_R, SO_RING } from '../../art/bossArt/solar';
import { BossLook, type Box, clamp01, hump, type Img, lerp, smooth, type View } from './look';

const RAYS = 12;
const PROMS = 3;
const NODES = 8;
/** The star's colours: [its glow, its white heat, its deep fire], blue and yellow. */
const COLS = {
  blue: { col: 0x4aa8ff, hot: 0xd8f2ff, deep: 0x2a5cff, eye: 0xe8fbff, heal: 0x9dff6a },
  yellow: { col: 0xffb428, hot: 0xfff0b0, deep: 0xff6a10, eye: 0xfff6d0, heal: 0x9dff6a },
} as const;
const RAGE_EYE = 0xff3a22;

/** One drawn view's own parts. */
interface SView {
  box: Box;
  eyes: Img[];
  /** Where the eyes sit and how they're turned (front: a pair; side: one, foreshortened). */
  eyeAt: { x: number; y: number; r: number; sx: number }[];
  jaw: Img | null;
  jawY: number;
  mouth: Img | null;
  gem: Img | null;
  gemGlow: Img | null;
  hatch: Img | null;
}

export class SolarLook extends BossLook {
  private body!: Box;
  private pool!: Img;
  private aura!: Img;
  private corona!: Img;
  private rayBox!: Box;
  private rays: Img[] = [];
  private proms: Img[] = [];
  private ringB!: Img;
  private ringF!: Img;
  private nodesBack: Img[] = [];
  private nodesFront: Img[] = [];
  private jet!: Img;
  private sun!: Img;
  private surf: Img[] = [];
  private hot!: Img;
  private views!: Record<View, SView>;
  private novaGlow: Img[] = [];
  private novaSpike: Img[] = [];
  private blind!: Img;

  private star = -1;
  private spin = 0;
  private orbit = 0;
  private prevNova = 0;
  private prevHeal = 0;
  private fire = 0;
  private switchK = 0;
  private healK = 0;
  private burn = 0;
  private emberT = 0;
  private gone = false;

  protected build(): void {
    this.blush = false;
    this.pool = this.glow(this.root, COLS.blue.col, 1, 'bso_glow').setPosition(0, -8);
    this.body = this.box(this.root, 0, SO_CORE_Y);
    this.aura = this.glow(this.body, COLS.blue.col, 3, 'bso_glow');
    this.corona = this.glow(this.body, COLS.blue.col, 3, 'bso_glow');
    this.rayBox = this.box(this.body);
    for (let k = 0; k < RAYS; k++) this.rays.push(this.part('bso_rayB', this.rayBox));
    for (let k = 0; k < PROMS; k++) this.proms.push(this.part('bso_promB', this.rayBox));
    const back = this.box(this.body);
    this.ringB = this.part('bso_ringB', back).setPosition(0, SO_RING.y);
    for (let k = 0; k < NODES; k++) this.nodesBack.push(this.part('bso_nodeK', back));
    this.jet = this.glow(this.body, COLS.blue.col, 0.7, 'bso_glow').setPosition(0, 160);
    this.sun = this.part('bso_sunB', this.body);
    for (let k = 0; k < 2; k++) this.surf.push(this.part('bso_surf', this.body, false).setBlendMode(Phaser.BlendModes.ADD));
    this.hot = this.part('bso_hot', this.body, false).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    this.views = { front: this.buildFront(), back: this.buildBack(), side: this.buildSide() };
    const front = this.box(this.body);
    this.ringF = this.part('bso_ringF', front).setPosition(0, SO_RING.y);
    for (let k = 0; k < NODES; k++) this.nodesFront.push(this.part('bso_nodeB', front));
    const nova = this.box(this.body);
    for (let k = 0; k < 8; k++) {
      this.novaSpike.push(this.part('bso_rayB', nova, false).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0));
      this.novaGlow.push(this.glow(nova, 0xffffff, 0.5, 'bso_glow').setAlpha(0));
    }
    this.blind = this.glow(this.body, 0xffffff, 2, 'bso_glow').setAlpha(0);
  }

  private eyeParts(box: Box, at: SView['eyeAt']): Img[] {
    return at.map((e) => this.part('bso_eye', box, false).setBlendMode(Phaser.BlendModes.ADD).setPosition(e.x, e.y).setRotation(e.r));
  }

  /** From the front: the talons, the mask with its eyes and jaw, the crown and its gem. */
  private buildFront(): SView {
    const box = this.box(this.body);
    this.part('bso_keelF', box).setPosition(0, 53);
    this.part('bso_maskF', box).setPosition(0, 6);
    const eyeAt = [{ x: -30, y: -9, r: 0.27, sx: 1 }, { x: 30, y: -9, r: -0.27, sx: 1 }];
    const eyes = this.eyeParts(box, eyeAt);
    const mouth = this.glow(box, 0xffffff, 0.5, 'bso_glow').setPosition(0, 40).setAlpha(0);
    const jawY = 33;
    const jaw = this.part('bso_jawF', box).setPosition(0, jawY);
    this.part('bso_crownF', box);
    const gemGlow = this.glow(box, 0xffffff, 0.35, 'bso_glow').setPosition(0, -75);
    const gem = this.part('bso_gem', box, false).setPosition(0, -75);
    return { box, eyes, eyeAt, jaw, jawY, mouth, gem, gemGlow, hatch: null };
  }

  /** From behind: the talons, the reactor hatch glowing with its heart, the crown's back. */
  private buildBack(): SView {
    const box = this.box(this.body);
    this.part('bso_keelF', box).setPosition(0, 53).setFlipX(true);
    this.part('bso_backF', box).setPosition(0, 4);
    const hatch = this.glow(box, 0xffffff, 0.4, 'bso_glow').setPosition(0, 4);
    this.part('bso_crownB', box);
    return { box, eyes: [], eyeAt: [], jaw: null, jawY: 0, mouth: null, gem: null, gemGlow: null, hatch };
  }

  /** In profile (facing right): the talons, the mask's profile at its edge, one eye, its jaw, the crown edge-on. */
  private buildSide(): SView {
    const box = this.box(this.body);
    this.part('bso_keelS', box).setPosition(0, 53);
    this.part('bso_maskS', box).setPosition(62, 6);
    const eyeAt = [{ x: 83, y: -14, r: -0.18, sx: 0.55 }];
    const eyes = this.eyeParts(box, eyeAt);
    const mouth = this.glow(box, 0xffffff, 0.4, 'bso_glow').setPosition(78, 40).setAlpha(0);
    const jawY = 35;
    const jaw = this.part('bso_jawS', box).setPosition(62, jawY);
    this.part('bso_crownS', box);
    return { box, eyes, eyeAt, jaw, jawY, mouth, gem: null, gemGlow: null, hatch: null };
  }

  /** A point on the ring's middle at angle φ (0 to its right, π/2 nearest us), from the star's centre. */
  private ringAt(phi: number): { x: number; y: number } {
    return { x: Math.cos(phi) * SO_RING.rx, y: SO_RING.y + Math.sin(phi) * SO_RING.ry + SO_RING.h / 2 };
  }

  /** Swaps every plasma part to the star's colour. */
  private paintStar(yellow: boolean): void {
    const s = yellow ? 'Y' : 'B';
    this.sun.setTexture(`bso_sun${s}`);
    for (const r of this.rays) r.setTexture(`bso_ray${s}`);
    for (const p of this.proms) p.setTexture(`bso_prom${s}`);
    for (const n of this.nodesFront) n.setTexture(`bso_node${s}`);
    for (const n of this.novaSpike) n.setTexture(`bso_ray${s}`);
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const m = b.mem ?? {};
    const act = b.action;
    const rage = b.enraged && !b.dead;
    const vw = this.faceView;
    const v = this.views[vw];
    const flip = this.faceFlip;
    if (this.turned) for (const k of ['front', 'back', 'side'] as const) this.views[k].box.setVisible(k === vw);

    // --- Its star: blue or yellow, swapped in a burst.
    const yellow = !!m.star;
    const C = yellow ? COLS.yellow : COLS.blue;
    const starNow = yellow ? 1 : 0;
    if (starNow !== this.star) {
      this.paintStar(yellow);
      if (this.star >= 0 && !b.dead) this.switchK = 1;
      this.star = starNow;
    }

    // --- Its moves: the nova charging (1 s) and going off; the flare (3 s) and the light fading after it (0.6 s).
    const novaAt = m.novaAt ?? 0;
    const nk = novaAt > 0 && !b.dead ? clamp01(1 - (novaAt - w.time) / 1) : 0;
    const fired = this.prevNova > 0 && novaAt <= 0 && !b.dead;
    this.prevNova = novaAt;
    if (fired) this.fire = 1;
    const flareK = act === 'flare' && !b.dead ? clamp01(1 - b.timer / 3) : 0;
    const after = act === 'cast' && novaAt <= 0 && !b.dead ? clamp01(b.timer / 0.6) : 0;
    if (this.began(b, 'cast') && novaAt <= 0 && !b.dead) this.burn = 1;
    const heal = m.healFx ?? 0;
    if (heal !== this.prevHeal && this.prevHeal !== 0 && !b.dead) this.healK = 1;
    this.prevHeal = heal;
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;

    // --- The body: floating, bobbing, leaning into its drift; swelling as it flares; trembling as it dies.
    const flareS = smooth(flareK);
    const shake = flareK * flareK * 4 + (b.dead ? 5 * dk : 0) + nk * 1.5;
    const bob = Math.sin(time * 1.7) * 7 * (1 - dk);
    const lean = Math.max(-1, Math.min(1, this.vel.x / 240));
    const bx = lean * 6 + (Math.random() - 0.5) * shake;
    const by = bob + dk * 30 + (Math.random() - 0.5) * shake;
    const tilt = lean * 0.08;
    const collapse = dk > 0.5 ? lerp(1, 0.3, smooth((dk - 0.5) / 0.2)) : 1;
    const sw = (1 + flareS * 0.14 + after * 0.12 + this.fire * 0.07 + this.switchK * 0.06 + nk * 0.03) * collapse
      * (1 + (b.dead ? Math.sin(time * 40) * 0.03 * dk : 0));
    this.body.setPosition(bx, SO_CORE_Y + by).setRotation(tilt).setScale(flip * sw, sw);
    const c0 = Math.cos(tilt);
    const s0 = Math.sin(tilt);
    /** A point in the body's space (before the mirror), in the root's. */
    const toRoot = (x: number, y: number) => ({ x: bx + c0 * flip * sw * x - s0 * sw * y, y: SO_CORE_Y + by + s0 * flip * sw * x + c0 * sw * y });
    const heart = toRoot(0, 0);

    // --- Its light: an aura round it, a pool of light on the floor under it, a faint shadow.
    const pulse = 0.5 + 0.5 * Math.sin(time * (rage ? 6 : 2.4));
    const bright = 1 + flareS * 1.5 + after * 1.2 + this.fire + this.switchK;
    const live = 1 - dk;
    this.aura.setTint(C.col).setScale(3.1 + pulse * 0.3 + flareS * 1.5 + this.switchK + (rage ? 0.4 : 0)).setAlpha(clamp01((0.3 + pulse * 0.08 + flareS * 0.3 + (rage ? 0.12 : 0)) * live));
    this.pool.setTint(C.col).setScale(3.4 * (1 + flareS * 0.6), 1.1 * (1 + flareS * 0.6)).setAlpha(clamp01(0.3 * bright * live)).setVisible(!this.gone);
    this.shadow.setPosition(0, 4).setScale(2.1, 0.9).setAlpha(0.3 * live);

    // --- The corona: twelve tongues of fire round it, breathing, turning slowly (faster as it flares); drawn in as
    // the nova gathers, flung out as it bursts; streaming back as it drifts.
    this.spin += dt * (0.22 + flareS * 1.6 + (rage ? 0.35 : 0) + nk * 0.6);
    this.rayBox.setPosition(Math.max(-12, Math.min(12, -this.vel.x * 0.04)) * flip, Math.max(-12, Math.min(12, -this.vel.y * 0.04)));
    const reach = (1 + 0.45 * flareS + 0.35 * after + 0.6 * this.fire + 0.3 * this.switchK - 0.5 * smooth(nk)) * (1 - dk * 0.9) * (rage ? 1.1 : 1);
    for (let k = 0; k < RAYS; k++) {
      const a = this.spin + (k / RAYS) * Math.PI * 2;
      const long = k % 2 === 0;
      const flick = 1 + 0.12 * Math.sin(time * (rage ? 13 : 7) + k * 1.7) + (rage ? 0.08 * Math.sin(time * 23 + k * 3) : 0);
      const len = (long ? 0.85 : 0.62) * flick * reach;
      const out = b.dead && Math.random() < dk * 0.6;
      this.rays[k]!.setPosition(Math.cos(a) * SO_R * 0.8, Math.sin(a) * SO_R * 0.8).setRotation(a + Math.PI / 2).setScale(long ? 1.25 : 1.05, Math.max(0.05, len)).setVisible(!out);
    }
    this.corona.setTint(C.col).setScale((SO_R * 2.9 / 128) * (1 + flareS * 0.3 + pulse * 0.04)).setAlpha(clamp01((0.75 + flareS * 0.25) * live));
    // Prominences: loops rising off its limb, swelling and sinking back in turn.
    for (let k = 0; k < PROMS; k++) {
      const ph = (time * (rage ? 0.6 : 0.32) + k / PROMS) % 1;
      const a = [-2.3, -0.7, 2.2][k]! + Math.sin(time * 0.2 + k) * 0.3 + this.spin * 0.3;
      const h = hump(ph);
      this.proms[k]!.setPosition(Math.cos(a) * (SO_R - 4), Math.sin(a) * (SO_R - 4)).setRotation(a + Math.PI / 2)
        .setScale(0.55 + h * 0.4, (0.25 + h * 0.7) * (1 + flareS * 0.4)).setAlpha(clamp01(h * 2) * live);
    }

    // --- The surface: boiling (two layers turning against each other), white-hot as it flares.
    this.surf[0]!.setRotation(time * 0.12).setScale(SO_R / 78).setTint(C.col).setAlpha((0.32 + pulse * 0.08 + flareS * 0.3) * live);
    this.surf[1]!.setRotation(-time * 0.08 + 1).setScale((SO_R / 78) * 0.9).setTint(C.hot).setAlpha((0.14 + flareS * 0.4) * live);
    const flick = b.dead ? (Math.random() < dk ? Math.random() : 0.3) : 0;
    const heat = clamp01(flareS * 0.8 + after * 0.7 + this.fire * 0.5 + this.switchK * 0.8 + this.healK * 0.7 + flick + (rage ? 0.12 + pulse * 0.1 : 0));
    this.hot.setTint(this.healK > 0.3 ? C.heal : C.hot).setScale(SO_R / 98).setAlpha(heat);
    this.sun.setVisible(!this.gone);

    // --- The ring: turning slowly round it, its emitters passing behind it (their finned backs) and in front (their
    // lenses); as the nova gathers they lock to the eight ways.
    const step = Math.PI / 4;
    if (nk > 0 || this.fire > 0.5) this.orbit = lerp(this.orbit, Math.round(this.orbit / step) * step, Math.min(1, dt * 10));
    else this.orbit += dt * (0.5 + (rage ? 0.6 : 0)) * (1 - dk);
    for (let k = 0; k < NODES; k++) {
      const phi = this.orbit + k * step;
      const p = this.ringAt(phi);
      const s = Math.sin(phi);
      const front = s >= 0;
      const sc = 0.86 + 0.14 * s;
      const sx = 0.35 + 0.65 * Math.abs(s);
      const fb = b.dead ? dk * dk * 60 : 0;
      this.nodesFront[k]!.setVisible(front).setPosition(p.x, p.y + fb).setScale(sx * sc, sc);
      this.nodesBack[k]!.setVisible(!front).setPosition(p.x, p.y + fb).setScale(sx * sc, sc);
    }

    // --- The face: eyes burning (white-hot, red with rage), narrowing now and then; the jaw dropping as it flares
    // (its own light pouring out), a snarl when enraged.
    const glare = clamp01(flareS + after + nk * 0.6 + this.fire);
    const open = Math.max(flareS, after, nk * 0.35, this.fire * 0.6, rage ? 0.2 + 0.1 * Math.sin(time * 9) : 0) * live;
    // A slow, menacing narrowing now and then.
    const narrow = Math.sin(time * 0.7) > 0.96 ? 0.35 : 1;
    const eyeA = b.dead ? (Math.random() < dk ? 0 : 1 - dk) : 1;
    for (let k = 0; k < v.eyes.length; k++) {
      const e = v.eyeAt[k]!;
      v.eyes[k]!.setTint(rage ? RAGE_EYE : C.eye).setScale(e.sx * (1 + glare * 0.5), Math.max(0.2, narrow) * (1 + glare * 0.7)).setAlpha(eyeA);
    }
    if (v.jaw) v.jaw.setY(v.jawY + open * 14 + (b.dead ? dk * 18 : 0)).setRotation(b.dead ? dk * 0.25 : 0);
    if (v.mouth) v.mouth.setTint(rage ? 0xffd0b0 : C.hot).setScale(0.45 + open * 0.4, 0.25 + open * 0.4).setAlpha(clamp01(open * 1.4));
    if (v.gem && v.gemGlow) {
      v.gem.setTint(C.col);
      v.gemGlow.setTint(C.col).setScale(0.3 + pulse * 0.1 + glare * 0.4).setAlpha(0.8 * live);
    }
    if (v.hatch) v.hatch.setTint(C.hot).setScale(0.32 + pulse * 0.08 + glare * 0.5).setAlpha((0.75 + glare * 0.25) * live);

    // --- The hover emitter under its talons, and its light dripping to the floor.
    this.jet.setTint(C.col).setScale(0.55 + Math.random() * 0.1 + flareS * 0.3, 0.8 + Math.random() * 0.15).setAlpha(0.85 * live);
    if (!b.dead && Math.random() < 0.2) {
      const p = toRoot((Math.random() - 0.5) * 16, 162);
      this.puff('bso_glow', p.x, p.y, { vy: 120, drag: 2, life: 0.5, s0: 0.2, s1: 0.05, alpha: 0.8, add: true, tint: C.hot, world: true, back: true });
    }
    // Embers trailing behind it as it drifts.
    if (!b.dead && Math.hypot(this.vel.x, this.vel.y) > 30 && Math.random() < 0.5) {
      const a = Math.random() * Math.PI * 2;
      const p = toRoot(Math.cos(a) * SO_R, Math.sin(a) * SO_R);
      this.puff('spark', p.x, p.y, { vx: -this.vel.x * 0.4, vy: -this.vel.y * 0.4 - 20, drag: 1.5, life: 0.6, s0: 0.45, s1: 0.1, alpha: 1, add: true, tint: Math.random() < 0.5 ? C.col : C.hot, world: true });
    }

    const g = this.gfx;
    // --- The nova gathering: the eight emitters lit, light streaming in down the eight lines, a ring closing in.
    for (let k = 0; k < 8; k++) {
      const a = k * step;
      const p = this.ringAt(a);
      const gl = this.novaGlow[k]!;
      gl.setPosition(p.x, p.y).setTint(nk > 0.7 || this.fire > 0 ? 0xffffff : C.col).setScale(0.3 + nk * 0.45 + this.fire * 0.7).setAlpha(clamp01(nk * 0.9 + this.fire));
      const sp = this.novaSpike[k]!;
      // Fired: a tongue of fire bursts out of each emitter along its line (in the screen's own eight ways).
      const f = this.fire;
      sp.setPosition(p.x, p.y).setRotation(a + Math.PI / 2).setScale(1.1 + (1 - f) * 0.6, 0.4 + (1 - f) * 1.8).setAlpha(f > 0 ? clamp01(f * 1.3) : 0).setTint(C.hot);
    }
    if (nk > 0) {
      for (let k = 0; k < 8; k++) {
        const a = k * step;
        const p = toRoot(this.ringAt(a).x, this.ringAt(a).y);
        const ux = Math.cos(a) * flip;
        const uy = Math.sin(a);
        for (let j = 0; j < 3; j++) {
          const u = (time * 1.6 + j / 3 + k * 0.07) % 1;
          const r0 = lerp(330, 10, u);
          const al = nk * hump(u);
          g.lineStyle(16, C.col, 0.3 * al).lineBetween(p.x + ux * r0, p.y + uy * r0, p.x + ux * (r0 + 80), p.y + uy * (r0 + 80));
          g.lineStyle(7, C.col, 0.7 * al).lineBetween(p.x + ux * r0, p.y + uy * r0, p.x + ux * (r0 + 70), p.y + uy * (r0 + 70));
          g.lineStyle(3, 0xffffff, 0.95 * al).lineBetween(p.x + ux * r0, p.y + uy * r0, p.x + ux * (r0 + 60), p.y + uy * (r0 + 60));
        }
      }
      if (Math.random() < 0.6) {
        const a = Math.floor(Math.random() * 8) * step;
        const p = toRoot(this.ringAt(a).x, this.ringAt(a).y);
        const d = 200 + Math.random() * 100;
        this.puff('spark', p.x + Math.cos(a) * flip * d, p.y + Math.sin(a) * d, { vx: -Math.cos(a) * flip * d * 3, vy: -Math.sin(a) * d * 3, life: 0.3, s0: 0.7, s1: 0.3, alpha: 1, add: true, tint: C.hot });
      }
      const rr = lerp(280, 100, smooth(nk));
      g.lineStyle(6, C.col, 0.35 * nk).strokeEllipse(heart.x, heart.y, rr * 2, rr * 1.7);
      g.lineStyle(2, 0xffffff, 0.6 * nk).strokeEllipse(heart.x, heart.y, rr * 2, rr * 1.7);
    }
    if (fired) {
      this.puff('shock', heart.x, heart.y, { life: 0.45, s0: 0.4, s1: 3.6, alpha: 0.9, add: true, tint: C.col, rot: 0, world: true });
      this.puff('bso_glow', heart.x, heart.y, { life: 0.3, s0: 2, s1: 5, alpha: 0.9, add: true, tint: 0xffffff });
      this.burst(heart.x, heart.y, 14, 520, C.hot);
    }
    this.fire = Math.max(0, this.fire - dt * 3);

    // --- The flare: light pulled into it from all round, ever brighter, blinding at the end; then a flash, and the
    // glare fading through the cast.
    if (flareK > 0 && Math.random() < 0.4 + flareK * 0.5) {
      const a = Math.random() * Math.PI * 2;
      const d = 260 + Math.random() * 60;
      this.puff('spark', heart.x + Math.cos(a) * d, heart.y + Math.sin(a) * d * 0.8, { vx: -Math.cos(a) * d * 2.6, vy: -Math.sin(a) * d * 2.1, life: 0.36, s0: 0.2, s1: 0.7, alpha: 1, add: true, tint: Math.random() < 0.5 ? C.hot : C.col });
    }
    if (this.burn === 1) {
      this.puff('bso_glow', heart.x, heart.y, { life: 0.5, s0: 6, s1: 10, alpha: 1, add: true, tint: 0xffffff, world: true });
      this.puff('shock', heart.x, heart.y, { life: 0.5, s0: 0.5, s1: 5, alpha: 1, add: true, tint: C.hot, rot: 0, world: true });
      this.burst(heart.x, heart.y, 20, 700, C.hot);
    }
    this.burn = Math.max(0, this.burn - dt * 2);
    const blindK = Math.max(flareK * flareK * flareK, after * after);
    this.blind.setTint(C.hot).setScale(2 + blindK * 9).setAlpha(clamp01(blindK * 0.85 + flareK * 0.1));

    // --- The star swapping: a ring of its new colour bursting out, a white flash.
    if (this.switchK === 1) {
      this.puff('shock', heart.x, heart.y, { life: 0.5, s0: 0.4, s1: 3.4, alpha: 1, add: true, tint: C.col, rot: 0, world: true });
      this.puff('bso_glow', heart.x, heart.y, { life: 0.35, s0: 2.5, s1: 5, alpha: 0.9, add: true, tint: 0xffffff });
      this.burst(heart.x, heart.y, 18, 480, C.col);
      this.burst(heart.x, heart.y, 8, 300, 0xffffff);
    }
    this.switchK = Math.max(0, this.switchK - dt * 2.2);

    // --- Healed by a bomb (the yellow star): green-gold sparkles drawn into it, rising.
    if (this.healK === 1) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        this.puff('spark', heart.x + Math.cos(a) * 130, heart.y + Math.sin(a) * 110, { vx: -Math.cos(a) * 260, vy: -Math.sin(a) * 220 - 60, drag: 2, life: 0.6, s0: 0.9, s1: 0.3, alpha: 1, add: true, tint: k % 2 ? C.heal : 0xffffff });
      }
    }
    this.healK = Math.max(0, this.healK - dt * 2.5);

    // --- Enraged: a solar storm, embers spat off its surface, arcs crawling over it.
    this.emberT -= dt;
    if (rage && this.emberT <= 0) {
      this.emberT = 0.06;
      const a = Math.random() * Math.PI * 2;
      const p = toRoot(Math.cos(a) * SO_R, Math.sin(a) * SO_R);
      this.puff('spark', p.x, p.y, { vx: Math.cos(a) * 260 * flip, vy: Math.sin(a) * 220 - 120, g: 500, life: 0.7, s0: 0.55, s1: 0.15, alpha: 1, add: true, tint: Math.random() < 0.4 ? 0xffffff : C.col, world: true });
      if (Math.random() < 0.35) {
        const a1 = a + (Math.random() - 0.5) * 1.2;
        g.lineStyle(3, C.hot, 0.8);
        g.beginPath();
        for (let i = 0; i <= 5; i++) {
          const t = lerp(a, a1, i / 5);
          const r = SO_R + 4 + Math.random() * 16;
          const q = toRoot(Math.cos(t) * r, Math.sin(t) * r);
          if (i) g.lineTo(q.x, q.y);
          else g.moveTo(q.x, q.y);
        }
        g.strokePath();
      }
    }

    // --- Death: it destabilises (flickering, its corona failing, smoke off its iron), collapses into itself, and
    // goes supernova, its iron flung away.
    if (b.dead) {
      if (!this.gone && Math.random() < 0.5) this.burst(heart.x + (Math.random() - 0.5) * 140, heart.y + (Math.random() - 0.5) * 140, 2, 300, Math.random() < 0.5 ? C.col : 0xffffff);
      if (!this.gone && Math.random() < 0.35) this.puff('smoke', heart.x + (Math.random() - 0.5) * 120, heart.y + 40, { vy: -70, life: 0.9, s0: 0.5, s1: 1.4, alpha: 0.5, tint: 0x302838, world: true });
      if (dk > 0.5 && !this.gone) this.blind.setTint(0xffffff).setScale(2 + (dk - 0.5) * 12).setAlpha(clamp01((dk - 0.5) * 4));
      if (dk >= 0.7 && !this.gone) {
        this.gone = true;
        this.body.setVisible(false);
        this.shadow.setVisible(false);
        this.puff('bso_glow', heart.x, heart.y, { life: 0.4, s0: 4, s1: 12, alpha: 1, add: true, tint: 0xffffff, world: true });
        this.puff('shock', heart.x, heart.y, { life: 0.4, s0: 0.5, s1: 6, alpha: 1, add: true, tint: C.col, rot: 0, world: true });
        this.puff('shock', heart.x, heart.y, { life: 0.35, s0: 0.3, s1: 3.5, alpha: 1, add: true, tint: 0xffffff, rot: 0, world: true });
        this.burst(heart.x, heart.y, 26, 800, C.col, { world: true });
        this.burst(heart.x, heart.y, 10, 500, 0xffffff, { world: true });
        const junk = ['bso_crownF', 'bso_jawF', 'bso_nodeK', 'bso_nodeK', 'bso_gem', 'bso_nodeK', 'bso_keelS'];
        for (let k = 0; k < junk.length; k++) {
          const a = -Math.PI / 2 + (k / (junk.length - 1) - 0.5) * 2.6;
          const sp = 350 + Math.random() * 250;
          this.puff(junk[k]!, heart.x, heart.y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 1100, life: 0.45, s0: k ? 0.6 : 0.45, s1: 0.5, alpha: 1, spin: (Math.random() - 0.5) * 14, world: true });
        }
      }
    }
  }
}
