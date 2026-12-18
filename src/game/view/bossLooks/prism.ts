// Prism's rig: a ruby prism clasped by a steel spine up its back, two emitter pylons in front of it either side, on
// a hover plinth riding three thrusters, four mirror vanes orbiting it. Drawn from the front, the back and the side
// (mirrored for left), turning at once like a cadet; the vanes orbit it in depth, passing in front of and behind it,
// glass towards us or their steel backs. Light splits through it into a rainbow and glints run along its edges. It
// turns to fire: its lasers charge in its lenses (a feed beam reaching for the warned line) and fire with a flash and
// a kick; for the cross the mirrors lock into a plus. Building its cage it raises its mirrors and pours light from its
// heart off each mirror onto the four pillars until they light.
import Phaser from 'phaser';
import type { Dir } from '../../../core/types';
import { DX, DY } from '../../../core/types';
import type { BossState, Telegraph, World } from '../../../core/world';
import { PR_CRYSTAL, PR_CRYSTAL_S } from '../../art/bossArt/prism';
import { BossLook, type Box, clamp01, FOOT_Y, type Img, lerp, smooth, T, type View } from './look';

const CRY = -214;
const BASE_Y = -78;
const PYLON_X = 90;
/** The pylons in profile: they stand forward of the crystal. */
const PYS = 50;
/** The barrel's muzzle from its mount (side view). */
const MUZZLE = 65;
const LENS_Y = -272;
/** The vanes' orbit: its radius, and the upper and lower pair's height. */
const ORBIT = 136;
const VANE_X = 146;
const VANE_Y = [CRY - 44, CRY + 46];
const MIRRORS = 4;
const RED = 0xff3a4a;
const HOT = 0xfff0f2;
const SPECTRUM = [0xff3a4a, 0xff9a2a, 0xffe83a, 0x4aff7a, 0x3ac8ff, 0x7a5aff, 0xd05aff];

interface Shot {
  /** Where its line is, from the root (a row's y or a column's x), and which it is. */
  at: number;
  row: boolean;
  cross: boolean;
  t: number;
}

/** A nozzle in a view: where (the farther ones higher and smaller). */
interface Noz {
  x: number;
  y: number;
  s: number;
}

/** One drawn view's parts. */
interface PView {
  box: Box;
  noz: Noz[];
  flames: Img[];
  nozzles: Img[];
  lenses: Img[];
  lensGlow: Img[];
  /** The lenses' muzzles (where its beams leave), in the view's space. */
  lensAt: { x: number; y: number }[];
  crystal: Img;
  hot: Img;
  cracks: Img;
  core: Img;
  star: Img;
  glints: Img[];
  outline: readonly [number, number][];
}

/** A vane: one image behind the body, one in front, the one showing by which side of it the vane is. */
interface Vane {
  back: Img;
  front: Img;
}

export class PrismLook extends BossLook {
  private auraBox!: Box;
  private aura!: Img;
  private vaneBack!: Box;
  private vaneFront!: Box;
  private views!: Record<View, PView>;
  private vanes: Vane[] = [];
  private orbitA = 0;
  private spin = 0;
  private fired = new Set<number>();
  private shots: Shot[] = [];
  private castKind: 'beam' | 'cross' | 'other' = 'other';
  private prevBeam = 0;
  private prevCross = 0;
  private lit = false;
  private litFlash = 0;
  private recoil = 0;
  private sparkT = 0;
  private shattered = false;
  /** The mirrors' pose: 0 orbiting, 1 locked (cross), raised for the cage. */
  private lock = 0;
  private raise = 0;

  protected build(): void {
    this.auraBox = this.box();
    this.aura = this.glow(this.auraBox, RED, 3, 'bpr_glow').setAlpha(0.25);
    this.vaneBack = this.box();
    const front = this.buildFront();
    const back = this.buildBack();
    const side = this.buildSide();
    this.views = { front, back, side };
    this.vaneFront = this.box();
    for (let k = 0; k < MIRRORS; k++) this.vanes.push({ back: this.part('bpr_mirror', this.vaneBack), front: this.part('bpr_mirror', this.vaneFront) });
  }

  /** Thrusters: flames and nozzles, the farthest first. */
  private thrusters(box: Box, noz: Noz[]): { flames: Img[]; nozzles: Img[] } {
    const flames: Img[] = [];
    const nozzles: Img[] = [];
    for (const n of noz) {
      flames.push(this.part('bpr_flame', box, false).setBlendMode(Phaser.BlendModes.ADD).setPosition(n.x, BASE_Y + 50 + n.y));
      nozzles.push(this.part('bpr_nozzle', box).setPosition(n.x, BASE_Y + 30 + n.y).setScale(n.s));
    }
    return { flames, nozzles };
  }

  /** The crystal and what lies on it: its heart's glow, the overcharge, the cracks, the star, its collars, glints. */
  private crystalSet(box: Box, key: string, hot: string, collar: string, crackSx: number, collarSx: [number, number]): Pick<PView, 'crystal' | 'hot' | 'cracks' | 'core' | 'star' | 'glints'> {
    const core = this.glow(box, RED, 1.4, 'bpr_glow').setPosition(0, CRY);
    const crystal = this.part(key, box).setPosition(0, CRY);
    const hotI = this.part(hot, box, false).setPosition(0, CRY).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    const cracks = this.part('bpr_cracks', box, false).setPosition(0, CRY).setAlpha(0).setScale(crackSx, 1);
    const star = this.part('bpr_glint', box, false).setPosition(0, CRY).setBlendMode(Phaser.BlendModes.ADD);
    this.part(collar, box).setPosition(0, CRY - 78).setScale(collarSx[0], 1);
    this.part(collar, box).setPosition(0, CRY + 82).setScale(collarSx[1], 1);
    const glints: Img[] = [];
    for (let k = 0; k < 4; k++) glints.push(this.part('bpr_glint', box, false).setBlendMode(Phaser.BlendModes.ADD));
    return { crystal, hot: hotI, cracks, core, star, glints };
  }

  /** From the front: the lenses on their pylons stare at us, the crystal's table blazing between them. */
  private buildFront(): PView {
    const box = this.box();
    const noz = [{ x: 0, y: -8, s: 0.88 }, { x: -62, y: 0, s: 1 }, { x: 62, y: 0, s: 1 }];
    const t = this.thrusters(box, noz);
    this.part('bpr_base', box).setPosition(0, BASE_Y);
    const c = this.crystalSet(box, 'bpr_crystal', 'bpr_hot', 'bpr_collar', 1, [0.78, 0.95]);
    for (const s of [-1, 1]) this.part('bpr_pylon', box).setPosition(s * PYLON_X, BASE_Y - 6).setFlipX(s < 0);
    const lensAt = [-1, 1].map((s) => ({ x: s * PYLON_X, y: LENS_Y }));
    const lensGlow = lensAt.map((p) => this.glow(box, RED, 0.6, 'bpr_glow').setPosition(p.x, p.y));
    const lenses = lensAt.map((p) => this.part('bpr_lens', box, false).setPosition(p.x, p.y));
    return { box, noz, ...t, lenses, lensGlow, lensAt, ...c, outline: PR_CRYSTAL };
  }

  /** From behind: the pylons' finned backs and lens caps beyond the crystal, its spine, the plinth's grilles. */
  private buildBack(): PView {
    const box = this.box();
    const noz = [{ x: -62, y: -8, s: 0.9 }, { x: 62, y: -8, s: 0.9 }, { x: 0, y: 0, s: 1 }];
    const t = this.thrusters(box, noz);
    this.part('bpr_baseB', box).setPosition(0, BASE_Y);
    const lensAt = [-1, 1].map((s) => ({ x: s * PYLON_X, y: LENS_Y }));
    // The lenses' light spills round their caps (they face away).
    const lensGlow = lensAt.map((p) => this.glow(box, RED, 0.6, 'bpr_glow').setPosition(p.x, p.y));
    for (const s of [-1, 1]) this.part('bpr_pylonB', box).setPosition(s * PYLON_X, BASE_Y - 6).setFlipX(s < 0);
    const lenses = lensAt.map((p) => this.part('bpr_lensB', box, false).setPosition(p.x, p.y));
    const c = this.crystalSet(box, 'bpr_crystalB', 'bpr_hot', 'bpr_collarB', -1, [0.78, 0.95]);
    return { box, noz, ...t, lenses, lensGlow, lensAt, ...c, outline: PR_CRYSTAL };
  }

  /** In profile (facing +x): the slim crystal, the spine at its back, the pylons forward with their barrels aimed. */
  private buildSide(): PView {
    const box = this.box();
    const noz = [{ x: 30, y: -6, s: 0.9 }, { x: -52, y: 0, s: 1 }, { x: 40, y: 0, s: 1 }];
    const t = this.thrusters(box, noz);
    const far = { x: PYS + 8 + MUZZLE, y: LENS_Y - 6 };
    const near = { x: PYS + MUZZLE, y: LENS_Y };
    this.part('bpr_pylonS', box).setPosition(PYS + 8, BASE_Y - 12);
    const farGlow = this.glow(box, RED, 0.6, 'bpr_glow').setPosition(far.x, far.y);
    const farLens = this.part('bpr_lensS', box, false).setPosition(PYS + 8, LENS_Y - 6);
    this.part('bpr_baseS', box).setPosition(0, BASE_Y);
    const c = this.crystalSet(box, 'bpr_crystalS', 'bpr_hotS', 'bpr_collarS', 0.72, [0.85, 1]);
    this.part('bpr_pylonS', box).setPosition(PYS, BASE_Y - 6);
    const nearGlow = this.glow(box, RED, 0.6, 'bpr_glow').setPosition(near.x, near.y);
    const nearLens = this.part('bpr_lensS', box, false).setPosition(PYS, LENS_Y);
    return { box, noz, ...t, lenses: [farLens, nearLens], lensGlow: [farGlow, nearGlow], lensAt: [far, near], ...c, outline: PR_CRYSTAL_S };
  }

  /** A point on the crystal's outline, t in 0..1 round it (from its centre). */
  private edge(t: number, pts: readonly [number, number][]): { x: number; y: number } {
    const n = pts.length;
    const f = (((t % 1) + 1) % 1) * n;
    const i = Math.floor(f);
    const [ax, ay] = pts[i % n]!;
    const [bx, by] = pts[(i + 1) % n]!;
    return { x: lerp(ax, bx, f - i), y: lerp(ay, by, f - i) };
  }

  /** A glowing beam: a wide soft line, a bright core, a white heart. */
  private beam(x0: number, y0: number, x1: number, y1: number, col: number, a: number, wide = 1, g = this.gfx): void {
    g.lineStyle(16 * wide, col, 0.18 * a).lineBetween(x0, y0, x1, y1);
    g.lineStyle(6 * wide, col, 0.75 * a).lineBetween(x0, y0, x1, y1);
    g.lineStyle(2 * wide, 0xffffff, 0.95 * a).lineBetween(x0, y0, x1, y1);
  }

  /** Where a beam telegraph's line is from the root: a row (its y) or a column (its x); or a cross. */
  private lineOf(t: Telegraph, b: BossState): Shot {
    const c = t.cells;
    const first = c[0]!;
    const row = c.every((q) => q.y === first.y);
    const col = c.every((q) => q.x === first.x);
    if (!row && !col) return { at: 0, row: true, cross: true, t: 0 };
    return { at: row ? (first.y - b.y) * T + FOOT_Y : (first.x - b.x) * T, row, cross: false, t: 0 };
  }

  /** Towards the nearest cadet: along one axis, or whichever is the longer way. */
  private toCadet(b: BossState, w: World, axis?: 'x' | 'y'): Dir {
    let q = w.player;
    let bd = Infinity;
    for (const c of w.players) {
      const d = Math.hypot(c.x - b.x, c.y - b.y);
      if (!c.dead && d < bd) {
        bd = d;
        q = c;
      }
    }
    const dx = q.x - b.x;
    const dy = q.y - b.y;
    if (axis === 'x' || (!axis && Math.abs(dx) >= Math.abs(dy))) return dx >= 0 ? 1 : 3;
    return dy >= 0 ? 2 : 0;
  }

  /**
   * It turns to fire: to a row ahead of it or behind it (front or back view, its lenses aimed at it), to a column
   * beside it (in profile, its barrels on it); facing the cadet for the cross, a summons, or while it builds its cage.
   */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    if (b.dead) return null;
    let best: Telegraph | null = null;
    for (const t of w.telegraphs) {
      if (t.style !== 'beam') continue;
      if (!best || (best.fired && !t.fired) || (best.fired === t.fired && t.t < best.t)) best = t;
    }
    // A beam it has just fired holds it until it fades; then the next warned line.
    const shot = this.shots.find((s) => s.t < 0.8);
    if (shot) return this.facingFor(shot, b, w);
    if (best) return this.facingFor(this.lineOf(best, b), b, w);
    if (b.action === 'cast' || (b.cage && w.time < b.cage.at)) return this.toCadet(b, w);
    return null;
  }

  /** Which way to face to fire on a line: at a row ahead or behind, a column beside, else at the cadet. */
  private facingFor(s: Shot, b: BossState, w: World): Dir {
    if (s.cross) return this.toCadet(b, w);
    if (s.row) return Math.abs(s.at - FOOT_Y) > T * 0.6 ? (s.at > FOOT_Y ? 2 : 0) : this.toCadet(b, w, 'x');
    return Math.abs(s.at) > T * 0.6 ? (s.at > 0 ? 1 : 3) : this.toCadet(b, w, 'y');
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const act = b.action;
    const rage = b.enraged && !b.dead;
    const m = b.mem ?? {};
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;
    const flip = this.faceFlip;
    const vw = this.faceView;
    const v = this.views[vw];
    if (this.turned) for (const k of ['front', 'back', 'side'] as const) this.views[k].box.setVisible(k === vw);

    // --- Which cast this is: the line (its clock re-armed), the cross, or a summons.
    if (this.began(b, 'cast')) {
      this.castKind = (m.cross ?? 0) !== this.prevCross ? 'cross' : (m.beam ?? 0) !== this.prevBeam ? 'beam' : 'other';
    }
    this.prevBeam = m.beam ?? 0;
    this.prevCross = m.cross ?? 0;
    const castK = act === 'cast' ? clamp01(this.inAction(time) / (this.castKind === 'cross' ? 1.5 : 0.9)) : 0;

    // --- Its beams: charging while their warnings run, a flash as each fires.
    let charge = 0;
    let feed: Shot | null = null;
    const live = new Set<number>();
    for (const t of w.telegraphs) {
      if (t.style !== 'beam') continue;
      live.add(t.id);
      if (!t.fired) {
        const k = 1 - t.t / Math.max(0.01, t.total);
        if (k > charge) {
          charge = k;
          feed = this.lineOf(t, b);
        }
      } else if (!this.fired.has(t.id)) {
        this.fired.add(t.id);
        this.shots.push({ ...this.lineOf(t, b), t: 0 });
        this.recoil = 1;
      }
    }
    for (const id of this.fired) if (!live.has(id)) this.fired.delete(id);
    this.recoil = Math.max(0, this.recoil - dt * 4);
    const crossing = (act === 'cast' && this.castKind === 'cross') || !!feed?.cross;

    // --- The cage: mirrors raised, light poured onto the pillars until they light, a flash when they do.
    const cage = b.cage;
    const building = !!cage && w.time < cage.at && !b.dead;
    if (cage && w.time >= cage.at && !this.lit) {
      this.lit = true;
      this.litFlash = 1;
    }
    this.litFlash = Math.max(0, this.litFlash - dt * 2.5);
    this.raise = lerp(this.raise, building ? 1 : 0, Math.min(1, dt * 5));
    this.lock = lerp(this.lock, crossing ? 1 : 0, Math.min(1, dt * 8));

    // --- The body: hovering on its thrusters, tilting into its drift, kicked back as it fires; sinking as it dies.
    const bob = Math.sin(time * 2) * 6 * (1 - dk);
    const lean = Math.max(-1, Math.min(1, this.vel.x / 220));
    const kick = this.recoil * this.recoil;
    const bx = lean * 4 - DX[this.dir]! * kick * 10;
    const by = bob + dk * dk * 40 - DY[this.dir]! * kick * 6 + kick * 3;
    const tilt = lean * 0.06 + dk * 0.12 + (b.dead ? Math.sin(time * 30) * 0.02 : 0);
    for (const box of [this.auraBox, this.vaneBack, this.vaneFront, v.box]) box.setPosition(bx, by).setRotation(tilt).setScale(flip, 1);
    this.shadow.setPosition(0, 0).setScale(2.6, 1.2).setAlpha(0.5);
    const c0 = Math.cos(tilt);
    const s0 = Math.sin(tilt);
    /** A point in the view's space (before the mirror), in the root's. */
    const toRoot = (x: number, y: number) => ({ x: bx + flip * x * c0 - y * s0, y: by + flip * x * s0 + y * c0 });

    // --- Thrusters: steady red-orange flames, white-blue enraged, leaning against its drift; sputtering dead.
    for (let k = 0; k < v.noz.length; k++) {
      const f = v.flames[k]!;
      const n = v.noz[k]!;
      const flick = 0.85 + Math.sin(time * 37 + k * 2) * 0.1 + Math.random() * 0.1;
      const on = b.dead ? (Math.random() < 1 - dk ? 1 : 0) * (1 - dk) : 1;
      const len = (0.55 + (this.recoil + castK * 0.3) * 0.3 + Math.abs(lean) * 0.2) * flick * on * n.s;
      f.setScale((0.9 + Math.random() * 0.1) * n.s, len).setRotation(-lean * 0.5 * flip).setTint(rage ? 0xbfe6ff : 0xff7a4a).setAlpha(on ? 0.95 : 0);
      v.nozzles[k]!.setRotation(-lean * 0.35 * flip);
    }
    if (!b.dead && Math.random() < 0.3) {
      const n = v.noz[Math.floor(Math.random() * v.noz.length)]!;
      const at = toRoot(n.x, BASE_Y + 70 + n.y);
      this.puff('smoke', at.x, at.y, { vx: -this.vel.x * 0.2 + (Math.random() - 0.5) * 50, vy: 30, drag: 2, life: 0.6, s0: 0.25, s1: 0.8, alpha: 0.3, tint: rage ? 0xd0e8ff : 0xffb090, world: true, back: true });
    }

    // --- The crystal: its heart pulsing (with every charge), white-hot when overcharged; cracking as it dies. From
    // behind its fire is dimmer, through the steel.
    this.spin += dt * (rage ? 2.5 : 1) * (1 + charge * 4 + (crossing ? 4 : 0));
    const pulse = 0.5 + 0.5 * Math.sin(time * (rage ? 9 : 3));
    const heat = rage ? 0.65 + 0.3 * Math.sin(time * 7) : charge * 0.5 + this.recoil * 0.5 + this.litFlash * 0.6;
    const dim = vw === 'back' ? 0.7 : 1;
    v.hot.setAlpha(clamp01(heat) * (1 - dk) * dim);
    v.core.setTint(rage || this.recoil > 0.5 ? HOT : RED).setScale(1.3 + pulse * 0.25 + charge * 0.8 + this.recoil * 0.8).setAlpha((0.55 + charge * 0.4) * (1 - dk));
    v.star.setRotation(this.spin).setScale((0.8 + pulse * 0.4 + charge * 1.4 + this.recoil) * dim).setTint(rage ? 0xffffff : 0xffd0d4).setAlpha((1 - dk) * dim);
    v.cracks.setAlpha(clamp01(dk * 2.2));
    for (const i of [v.crystal, v.hot, v.cracks]) i.setVisible(!this.shattered);
    this.aura.setPosition(0, CRY).setTint(rage ? 0xffc8d0 : RED).setScale(2.6 + pulse * 0.3 + charge + this.raise).setAlpha((0.2 + charge * 0.25 + this.raise * 0.2 + (rage ? 0.15 : 0)) * (1 - dk));

    // --- Lenses: idle embers, charging up with the warning, flaring as the beam goes (a halo round the caps from behind).
    for (let k = 0; k < 2; k++) {
      const g = v.lensGlow[k]!;
      const s = vw === 'back' ? 1.25 : 1;
      g.setTint(charge > 0.7 || this.recoil > 0.3 || rage ? HOT : RED).setScale((0.5 + pulse * 0.1 + charge * 0.9 + this.recoil * 1.2) * s).setAlpha((0.6 + charge * 0.4) * (1 - dk));
      v.lenses[k]!.setScale(1 + this.recoil * 0.15, 1 + this.recoil * 0.15).setTint(b.dead ? 0x664444 : 0xffffff);
    }
    const lensRoot = v.lensAt.map((p) => toRoot(p.x, p.y));
    if (charge > 0.2 && Math.random() < 0.8) {
      const L = lensRoot[Math.random() < 0.5 ? 0 : 1]!;
      const a = Math.random() * Math.PI * 2;
      this.puff('spark', L.x + Math.cos(a) * 50, L.y + Math.sin(a) * 50, { vx: -Math.cos(a) * 260, vy: -Math.sin(a) * 260, life: 0.18, s0: 0.45, s1: 0.1, alpha: 1, add: true, tint: Math.random() < 0.5 ? RED : 0xffffff });
    }

    // --- The vanes: orbiting it in depth (glass towards us, or their steel backs), the far side a little higher;
    // locked face-on into a plus for the cross; raised and turned to the pillars for the cage.
    this.orbitA += dt * (rage ? 2.4 : 1.1) * (1 + charge * 2) * (1 - this.raise) * (1 - this.lock) * (1 - dk * 0.8);
    const corners = cage ? [[cage.x0, cage.y0], [cage.x0, cage.y1], [cage.x1, cage.y0], [cage.x1, cage.y1]] as const : null;
    const mirrorPts: { x: number; y: number; front: boolean }[] = [];
    const heartL = { x: 0, y: CRY };
    for (let k = 0; k < MIRRORS; k++) {
      const vn = this.vanes[k]!;
      const s = k < 2 ? -1 : 1;
      const j = k % 2;
      // Its place on the orbit (forward f, to its left l) and the way its glass faces.
      const th = this.orbitA + [0, 0.5, 1, 1.5][k]! * Math.PI;
      const f = Math.cos(th) * ORBIT;
      const l = Math.sin(th) * ORBIT;
      const psi = th + 0.45 + Math.sin(time * 0.8 + k) * 0.3;
      let ox: number;
      let od: number;
      let face: number;
      if (vw === 'front') [ox, od, face] = [l, f, Math.cos(psi)];
      else if (vw === 'back') [ox, od, face] = [-l, -f, -Math.cos(psi)];
      else [ox, od, face] = [f, l, Math.sin(psi)];
      const hold = Math.max(this.lock, this.raise);
      // In the screen's own terms while locked or raised (the cross and the cage don't turn with it).
      const lx = flip * s * (VANE_X + this.lock * 8);
      const ly = VANE_Y[j]! - this.lock * (j ? -10 : 10);
      let x = lerp(ox, lx, this.lock);
      let y = lerp(VANE_Y[j]! + od * 0.14, ly, this.lock) + Math.sin(time * 2 + k) * 4;
      let sx = lerp(Math.max(0.16, Math.abs(face)), 1, hold);
      let rot = flip * s * this.lock * (j ? 0.4 : -0.4);
      const depth = lerp(od, ORBIT, hold);
      const glass = hold > 0.5 || face > 0;
      if (corners && this.raise > 0.01) {
        const [cx, cy] = corners[k]!;
        const rx = flip * s * (VANE_X - 6);
        const ry = VANE_Y[j]! - 70 + j * 40;
        const dx = (cx - b.x) * T - flip * rx;
        const dy = (cy - b.y) * T + FOOT_Y - 50 - ry;
        x = lerp(x, rx, this.raise);
        y = lerp(y, ry, this.raise);
        sx = lerp(sx, 1, this.raise);
        rot = lerp(rot, flip * (Math.atan2(dy, dx) - (Math.PI / 2) * s) * 0.35, this.raise);
      }
      if (b.dead) {
        y += dk * dk * 200;
        x *= 1 + dk * 0.3;
        rot += dk * 2.5 * (k % 2 ? 1 : -1);
      }
      const sc = 0.85 * (1 + (depth / ORBIT) * 0.07);
      const inFront = depth > 0;
      const tex = glass ? 'bpr_mirror' : 'bpr_mirrorB';
      for (const [img, on] of [[vn.front, inFront], [vn.back, !inFront]] as const) {
        img.setVisible(on);
        if (!on) continue;
        if (img.texture.key !== tex) img.setTexture(tex);
        img.setPosition(x, y).setScale(sx * sc, sc).setRotation(rot);
      }
      mirrorPts.push({ x, y, front: inFront });
      // A faint thread of light holds it to the heart (behind the crystal for the far ones).
      if (!b.dead && hold < 0.5) {
        const a = toRoot(heartL.x, heartL.y);
        const e = toRoot(x, y);
        const g = inFront ? this.gfx : this.under;
        g.lineStyle(5, RED, 0.12).lineBetween(a.x, a.y, e.x, e.y);
        g.lineStyle(1.5, 0xffd0d4, 0.35).lineBetween(a.x, a.y, e.x, e.y);
      }
    }

    // --- Glints running along its edges, in every colour of the spectrum.
    for (let k = 0; k < v.glints.length; k++) {
      const t = time * (0.12 + k * 0.03) * (rage ? 2 : 1) + k / v.glints.length;
      const e = this.edge(t, v.outline);
      const tw = 0.5 + 0.5 * Math.sin(time * 6 + k * 2);
      v.glints[k]!.setPosition(e.x, CRY + e.y).setTint(SPECTRUM[(k * 2 + Math.floor(time * 2)) % SPECTRUM.length]!).setScale(0.35 + tw * 0.4).setRotation(time * 2).setAlpha((0.5 + tw * 0.5) * (1 - dk) * dim).setVisible(!this.shattered);
    }

    const g = this.gfx;
    const heart = toRoot(0, CRY);
    // --- Light through the prism: a white ray in, a rainbow fanning out (short: not one of its lasers).
    if (!b.dead) {
      const sway = Math.sin(time * 0.7) * 0.15;
      const inP = toRoot(-40 * (vw === 'side' ? 0.72 : 1), CRY - 50);
      g.lineStyle(5, 0xffffff, 0.16).lineBetween(inP.x - 70 * flip, inP.y - 50, inP.x, inP.y);
      g.lineStyle(2, 0xffffff, 0.45).lineBetween(inP.x - 70 * flip, inP.y - 50, inP.x, inP.y);
      const outP = toRoot(44 * (vw === 'side' ? 0.72 : 1), CRY + 20);
      for (let k = 0; k < SPECTRUM.length; k++) {
        const a = 0.35 + sway + k * 0.07;
        const len = 70 + (rage ? 30 : 0);
        g.lineStyle(4, SPECTRUM[k]!, (0.35 + charge * 0.3) * dim).lineBetween(outP.x, outP.y, outP.x + Math.cos(a) * len * flip, outP.y + Math.sin(a) * len);
      }
    }

    // --- Charging: a thin feed beam reaching from its lenses for the warned line; the cross charges four ways.
    if (feed && charge > 0.05 && !b.dead) {
      const flick = 0.6 + 0.4 * Math.sin(time * 50);
      if (feed.cross) {
        const r = 40 + charge * 120;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          this.beam(heart.x, heart.y, heart.x + dx * r, heart.y + dy * r * 0.8, RED, charge * flick * 0.8, 0.6 + charge * 0.4);
        }
      } else {
        for (const L of lensRoot) {
          const ex = feed.row ? L.x : feed.at;
          const ey = feed.row ? feed.at : L.y;
          const t = smooth(charge * 1.4);
          this.beam(L.x, L.y, lerp(L.x, ex, t), lerp(L.y, ey, t), RED, 0.45 * flick, 0.35 + charge * 0.4);
          // The heart feeding its lenses (behind the crystal from the back).
          this.beam(heart.x, heart.y, L.x, L.y, RED, 0.35 * charge * dim, 0.4, vw === 'back' ? this.under : g);
        }
      }
    }
    // --- Firing: bright beams from the lenses onto the line (or four rays for the cross), fading.
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]!;
      s.t += dt / 0.3;
      if (s.t >= 1) {
        this.shots.splice(i, 1);
        continue;
      }
      const a = 1 - s.t;
      if (s.cross) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) this.beam(heart.x, heart.y, heart.x + dx * 220, heart.y + dy * 180, HOT, a, 1.4);
      } else {
        for (const L of lensRoot) this.beam(L.x, L.y, s.row ? L.x : s.at, s.row ? s.at : L.y, HOT, a, 1.2);
      }
      if (s.t < dt * 4) {
        for (const L of s.cross ? [heart] : lensRoot) {
          this.burst(L.x, L.y, 8, 300, RED);
          this.puff('bpr_glow', L.x, L.y, { life: 0.25, s0: 0.5, s1: 1.4, alpha: 1, add: true, tint: 0xffffff });
        }
      }
    }

    // --- The cage: light from its heart off each raised mirror onto a pillar, until they light.
    if (corners && (building || this.litFlash > 0)) {
      const k0 = building ? clamp01(1 - (cage!.at - w.time) / 1.6) : 1;
      const al = building ? 0.5 + 0.5 * smooth(k0) : this.litFlash;
      for (let k = 0; k < 4; k++) {
        const [cx, cy] = corners[k]!;
        const mp = toRoot(mirrorPts[k]!.x, mirrorPts[k]!.y);
        const px = (cx - b.x) * T;
        const py = (cy - b.y) * T + FOOT_Y - 50;
        const flick = 0.75 + 0.25 * Math.sin(time * 45 + k);
        this.beam(heart.x, heart.y, mp.x, mp.y, RED, al * flick, 0.6 + k0 * 0.4);
        // The beam grows out to its pillar over the build.
        const reach = smooth(Math.min(1, k0 * 1.6));
        this.beam(mp.x, mp.y, lerp(mp.x, px, reach), lerp(mp.y, py, reach), RED, al * flick, 0.5 + k0 * 0.6);
        if (reach >= 1) {
          g.fillStyle(0xffffff, 0.6 * al).fillCircle(px, py, 10 + Math.sin(time * 30 + k) * 3);
          g.fillStyle(RED, 0.3 * al).fillCircle(px, py, 24);
        }
        // Pulses running down each beam.
        const u = (time * 2.2 + k * 0.25) % 1;
        g.fillStyle(0xffffff, 0.9 * al).fillCircle(lerp(mp.x, px, u * reach), lerp(mp.y, py, u * reach), 5);
      }
      if (building && Math.random() < 0.5) this.burst(heart.x, heart.y, 2, 240, RED);
    }

    // --- Enraged: overcharged, arcs crackling between its lenses and its heart, embers off it.
    if (rage && Math.random() < 0.5) {
      const L = lensRoot[Math.random() < 0.5 ? 0 : 1]!;
      for (const [lw, col, al] of [[7, RED, 0.3], [2.5, HOT, 0.95]] as const) {
        g.lineStyle(lw, col, al);
        g.beginPath();
        g.moveTo(L.x, L.y);
        for (let i = 1; i < 6; i++) {
          const t = i / 6;
          g.lineTo(lerp(L.x, heart.x, t) + (Math.random() - 0.5) * 26, lerp(L.y, heart.y, t) + (Math.random() - 0.5) * 26);
        }
        g.lineTo(heart.x, heart.y);
        g.strokePath();
      }
    }
    this.sparkT -= dt;
    if (this.sparkT <= 0 && !b.dead) {
      this.sparkT = rage ? 0.05 : 0.3;
      const e = this.edge(Math.random(), v.outline);
      const p0 = toRoot(e.x, CRY + e.y);
      this.puff(rage ? 'spark' : 'bpr_glint', p0.x, p0.y, { vx: e.x * 2 * flip, vy: -40 + e.y, life: 0.5, s0: 0.4, s1: 0.1, alpha: 1, add: true, tint: rage ? (Math.random() < 0.5 ? HOT : RED) : SPECTRUM[Math.floor(Math.random() * SPECTRUM.length)], g: rage ? 200 : 0 });
    }

    // --- Death: cracks spread, the light gutters, it sinks; then the crystal bursts into shards.
    if (b.dead) {
      if (Math.random() < 0.5) this.burst(heart.x + (Math.random() - 0.5) * 100, heart.y + (Math.random() - 0.5) * 160, 2, 260, Math.random() < 0.5 ? RED : HOT);
      if (Math.random() < 0.3) this.puff('smoke', (Math.random() - 0.5) * 120, BASE_Y, { vy: -60, life: 1, s0: 0.5, s1: 1.4, alpha: 0.5, tint: 0x302028, world: true });
      if (dk > 0.82 && !this.shattered) {
        this.shattered = true;
        for (let k = 0; k < 22; k++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 200 + Math.random() * 400;
          this.puff('bpr_shard', heart.x, heart.y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 200, g: 900, life: 0.9, s0: 0.8 + Math.random() * 0.6, s1: 0.6, alpha: 1, spin: (Math.random() - 0.5) * 20, world: true });
        }
        this.burst(heart.x, heart.y, 20, 600, HOT);
        this.puff('shock', heart.x, heart.y, { life: 0.4, s0: 0.3, s1: 3.2, alpha: 0.9, add: true, tint: 0xffc0c8, rot: 0, world: true });
        this.puff('bpr_glow', heart.x, heart.y, { life: 0.35, s0: 1, s1: 4, alpha: 1, add: true, tint: 0xffffff, world: true });
      }
      if (this.shattered) {
        v.core.setAlpha(0);
        v.star.setAlpha(0);
      }
    }
  }
}
