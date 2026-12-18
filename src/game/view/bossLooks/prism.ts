// Prism's rig: a ruby prism between two emitter pylons on a hover plinth, four mirror vanes orbiting it. Light
// splits through it into a rainbow and glints run along its edges. Its lasers charge in its lenses (a feed beam
// reaching for the warned line) and fire with a flash; for the cross the mirrors lock into a plus. Building its
// cage it raises its mirrors and pours light from its heart off each mirror onto the four pillars until they light.
import Phaser from 'phaser';
import type { BossState, Telegraph, World } from '../../../core/world';
import { PR_CRYSTAL } from '../../art/bossArt/prism';
import { BossLook, type Box, clamp01, FOOT_Y, type Img, lerp, smooth, T } from './look';

const CRY = -214;
const BASE_Y = -78;
const PYLON_X = 90;
/** The vanes beside the pylons: how far out, and the upper and lower one's height. */
const VANE_X = 146;
const VANE_Y = [CRY - 44, CRY + 46];
const LENS_Y = -272;
const MIRRORS = 4;
const RED = 0xff3a4a;
const HOT = 0xfff0f2;
const SPECTRUM = [0xff3a4a, 0xff9a2a, 0xffe83a, 0x4aff7a, 0x3ac8ff, 0x7a5aff, 0xd05aff];
const NOZZLES = [-62, 0, 62];

interface Shot {
  /** Where its line is, from the root (a row's y or a column's x), and which it is. */
  at: number;
  row: boolean;
  cross: boolean;
  t: number;
}

export class PrismLook extends BossLook {
  private back!: Box;
  private body!: Box;
  private front!: Box;
  private aura!: Img;
  private base!: Img;
  private nozzles: Img[] = [];
  private flames: Img[] = [];
  private pylons: Img[] = [];
  private lenses: Img[] = [];
  private lensGlow: Img[] = [];
  private crystal!: Img;
  private hot!: Img;
  private cracks!: Img;
  private core!: Img;
  private coreStar!: Img;
  private collars: Img[] = [];
  private mirrors: Img[] = [];
  private struts: Img[] = [];
  private glints: Img[] = [];
  private lastX = 0;
  private lastY = 0;
  private vx = 0;
  private vy = 0;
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
    this.back = this.box();
    this.aura = this.glow(this.back, RED, 3, 'bpr_glow').setAlpha(0.25);
    this.body = this.box();
    for (const x of NOZZLES) {
      this.flames.push(this.part('bpr_flame', this.body, false).setBlendMode(Phaser.BlendModes.ADD).setPosition(x, BASE_Y + 50));
      this.nozzles.push(this.part('bpr_nozzle', this.body).setPosition(x, BASE_Y + 30));
    }
    for (const s of [-1, 1]) this.pylons.push(this.part('bpr_pylon', this.body).setPosition(s * PYLON_X, BASE_Y - 6).setFlipX(s < 0));
    this.base = this.part('bpr_base', this.body).setPosition(0, BASE_Y);
    this.core = this.glow(this.body, RED, 1.4, 'bpr_glow');
    this.crystal = this.part('bpr_crystal', this.body).setPosition(0, CRY);
    this.hot = this.part('bpr_hot', this.body, false).setPosition(0, CRY).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    this.cracks = this.part('bpr_cracks', this.body, false).setPosition(0, CRY).setAlpha(0);
    this.coreStar = this.part('bpr_glint', this.body, false).setPosition(0, CRY).setBlendMode(Phaser.BlendModes.ADD);
    for (const y of [CRY - 78, CRY + 82]) this.collars.push(this.part('bpr_collar', this.body).setPosition(0, y).setScale(y < CRY ? 0.78 : 0.95, 1));
    for (const s of [-1, 1]) {
      this.lensGlow.push(this.glow(this.body, RED, 0.6, 'bpr_glow').setPosition(s * PYLON_X, LENS_Y));
      this.lenses.push(this.part('bpr_lens', this.body, false).setPosition(s * PYLON_X, LENS_Y));
    }
    for (let k = 0; k < 4; k++) this.glints.push(this.part('bpr_glint', this.body, false).setBlendMode(Phaser.BlendModes.ADD));
    this.front = this.box();
    for (let k = 0; k < MIRRORS; k++) {
      this.struts.push(this.part('bpr_strut', this.body));
      this.mirrors.push(this.part('bpr_mirror', this.body));
    }
    // The vanes and their arms behind the pylons' fronts, the lenses over everything.
    for (const p of this.pylons) this.body.bringToTop(p);
    for (const k of [0, 1]) {
      this.body.bringToTop(this.lensGlow[k]!);
      this.body.bringToTop(this.lenses[k]!);
    }
  }

  /** A point on the crystal's outline, t in 0..1 round it (from its centre). */
  private edge(t: number): { x: number; y: number } {
    const n = PR_CRYSTAL.length;
    const f = (((t % 1) + 1) % 1) * n;
    const i = Math.floor(f);
    const [ax, ay] = PR_CRYSTAL[i % n]!;
    const [bx, by] = PR_CRYSTAL[(i + 1) % n]!;
    return { x: lerp(ax, bx, f - i), y: lerp(ay, by, f - i) };
  }

  /** A glowing beam: a wide soft line, a bright core, a white heart. */
  private beam(x0: number, y0: number, x1: number, y1: number, col: number, a: number, wide = 1): void {
    const g = this.gfx;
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

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    if (dt > 0) {
      this.vx = lerp(this.vx, (this.root.x - this.lastX) / dt, Math.min(1, dt * 8));
      this.vy = lerp(this.vy, (this.root.y - this.lastY) / dt, Math.min(1, dt * 8));
    }
    this.lastX = this.root.x;
    this.lastY = this.root.y;
    const act = b.action;
    const rage = b.enraged && !b.dead;
    const m = b.mem ?? {};
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;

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

    // --- The body: hovering on its thrusters, tilting into its drift; sinking and tipping as it dies.
    const bob = Math.sin(time * 2) * 6 * (1 - dk);
    const lean = Math.max(-1, Math.min(1, this.vx / 220));
    const by = bob + dk * dk * 40 + this.recoil * 4;
    const tilt = lean * 0.06 + dk * 0.12 + (b.dead ? Math.sin(time * 30) * 0.02 : 0);
    for (const box of [this.back, this.body, this.front]) box.setPosition(lean * 4, by).setRotation(tilt);
    this.shadow.setPosition(0, 0).setScale(2.6, 1.2).setAlpha(0.5);
    const toRoot = (x: number, y: number) => {
      const c = Math.cos(tilt);
      const s = Math.sin(tilt);
      return { x: lean * 4 + x * c - y * s, y: by + x * s + y * c };
    };

    // --- Thrusters: steady red-orange flames, white-blue enraged, leaning against its drift; sputtering dead.
    for (let k = 0; k < NOZZLES.length; k++) {
      const f = this.flames[k]!;
      const flick = 0.85 + Math.sin(time * 37 + k * 2) * 0.1 + Math.random() * 0.1;
      const on = b.dead ? (Math.random() < 1 - dk ? 1 : 0) * (1 - dk) : 1;
      const len = (0.55 + (this.recoil + castK * 0.3) * 0.3 + Math.abs(lean) * 0.2) * flick * on;
      f.setScale(0.9 + Math.random() * 0.1, len).setRotation(-lean * 0.5).setTint(rage ? 0xbfe6ff : 0xff7a4a).setAlpha(on ? 0.95 : 0);
      this.nozzles[k]!.setRotation(-lean * 0.35);
    }
    if (!b.dead && Math.random() < 0.3) {
      const x = NOZZLES[Math.floor(Math.random() * 3)]!;
      this.puff('smoke', toRoot(x, BASE_Y + 70).x, toRoot(x, BASE_Y + 70).y, { vx: -this.vx * 0.2 + (Math.random() - 0.5) * 50, vy: 30, drag: 2, life: 0.6, s0: 0.25, s1: 0.8, alpha: 0.3, tint: rage ? 0xd0e8ff : 0xffb090, world: true, back: true });
    }

    // --- The crystal: its heart pulsing (with every charge), white-hot when overcharged; cracking as it dies.
    this.spin += dt * (rage ? 2.5 : 1) * (1 + charge * 4 + (crossing ? 4 : 0));
    const pulse = 0.5 + 0.5 * Math.sin(time * (rage ? 9 : 3));
    const heat = rage ? 0.65 + 0.3 * Math.sin(time * 7) : charge * 0.5 + this.recoil * 0.5 + this.litFlash * 0.6;
    this.hot.setAlpha(clamp01(heat) * (1 - dk));
    this.core.setPosition(0, CRY).setTint(rage || this.recoil > 0.5 ? HOT : RED).setScale(1.3 + pulse * 0.25 + charge * 0.8 + this.recoil * 0.8).setAlpha((0.55 + charge * 0.4) * (1 - dk));
    this.coreStar.setRotation(this.spin).setScale(0.8 + pulse * 0.4 + charge * 1.4 + this.recoil).setTint(rage ? 0xffffff : 0xffd0d4).setAlpha(1 - dk);
    this.cracks.setAlpha(clamp01(dk * 2.2));
    this.crystal.setVisible(!this.shattered);
    this.hot.setVisible(!this.shattered);
    this.cracks.setVisible(!this.shattered);
    this.aura.setPosition(0, CRY).setTint(rage ? 0xffc8d0 : RED).setScale(2.6 + pulse * 0.3 + charge + this.raise).setAlpha((0.2 + charge * 0.25 + this.raise * 0.2 + (rage ? 0.15 : 0)) * (1 - dk));

    // --- Lenses: idle embers, charging up with the warning, flaring as the beam goes.
    for (let k = 0; k < 2; k++) {
      const g = this.lensGlow[k]!;
      g.setTint(charge > 0.7 || this.recoil > 0.3 || rage ? HOT : RED).setScale(0.5 + pulse * 0.1 + charge * 0.9 + this.recoil * 1.2).setAlpha((0.6 + charge * 0.4) * (1 - dk));
      this.lenses[k]!.setScale(1 + this.recoil * 0.15).setTint(b.dead ? 0x664444 : 0xffffff);
    }
    if (charge > 0.2 && Math.random() < 0.8) {
      const k = Math.random() < 0.5 ? 0 : 1;
      const L = toRoot((k ? 1 : -1) * PYLON_X, LENS_Y);
      const a = Math.random() * Math.PI * 2;
      this.puff('spark', L.x + Math.cos(a) * 50, L.y + Math.sin(a) * 50, { vx: -Math.cos(a) * 260, vy: -Math.sin(a) * 260, life: 0.18, s0: 0.45, s1: 0.1, alpha: 1, add: true, tint: Math.random() < 0.5 ? RED : 0xffffff });
    }

    // --- The vanes: mirror panels turning on their arms beside the pylons; locked face-on for the cross; raised and
    // turned to the pillars for the cage.
    this.orbitA += dt * (rage ? 2.4 : 1.1) * (1 + charge * 2) * (1 - this.raise) * (1 - this.lock) * (1 - dk * 0.8);
    const corners = cage ? [[cage.x0, cage.y0], [cage.x0, cage.y1], [cage.x1, cage.y0], [cage.x1, cage.y1]] as const : null;
    const mirrorPts: { x: number; y: number }[] = [];
    for (let k = 0; k < MIRRORS; k++) {
      const img = this.mirrors[k]!;
      const s = k < 2 ? -1 : 1;
      const j = k % 2;
      const phi = this.orbitA + k * 1.3;
      let sx = lerp(Math.cos(phi), 1, this.lock);
      sx = Math.sign(sx || 1) * (0.22 + 0.78 * Math.abs(sx));
      let x = s * (VANE_X + this.lock * 8);
      let y = VANE_Y[j]! + Math.sin(time * 2 + k) * 4 - this.lock * (j ? -10 : 10);
      let rot = s * (j ? -0.18 : 0.18) * (1 - this.lock) + s * this.lock * (j ? 0.4 : -0.4);
      if (corners && this.raise > 0.01) {
        const [cx, cy] = corners[k]!;
        const dx = (cx - b.x) * T - x;
        const dy = (cy - b.y) * T + FOOT_Y - 50 - y;
        x = lerp(x, s * (VANE_X - 6), this.raise);
        y = lerp(y, VANE_Y[j]! - 70 + j * 40, this.raise);
        sx = lerp(sx, 1, this.raise);
        rot = lerp(rot, Math.atan2(dy, dx) - Math.PI / 2 * s, this.raise * 0.35);
      }
      // Its arm keeps to where the vane was: dying, the vane breaks off it.
      const restX = x;
      const restY = y;
      if (b.dead) {
        y += dk * dk * 200;
        x *= 1 + dk * 0.3;
        rot += dk * 2.5 * (k % 2 ? 1 : -1);
      }
      img.setPosition(x, y).setScale(sx * 0.85, 0.85).setRotation(rot);
      // Its arm from the pylon, swinging with it.
      const ax = s * (PYLON_X + 10);
      const ay = VANE_Y[j]! + (restY - VANE_Y[j]!) * 0.4;
      this.struts[k]!.setPosition(ax, ay).setRotation(Math.atan2(restY - ay, restX - ax)).setScale(Math.hypot(restX - ax, restY - ay) / 56, 1);
      mirrorPts.push({ x, y });
    }

    // --- Glints running along its edges, in every colour of the spectrum.
    for (let k = 0; k < this.glints.length; k++) {
      const t = time * (0.12 + k * 0.03) * (rage ? 2 : 1) + k / this.glints.length;
      const e = this.edge(t);
      const tw = 0.5 + 0.5 * Math.sin(time * 6 + k * 2);
      this.glints[k]!.setPosition(e.x, CRY + e.y).setTint(SPECTRUM[(k * 2 + Math.floor(time * 2)) % SPECTRUM.length]!).setScale(0.35 + tw * 0.4).setRotation(time * 2).setAlpha((0.5 + tw * 0.5) * (1 - dk)).setVisible(!this.shattered);
    }

    const g = this.gfx;
    const heart = toRoot(0, CRY);
    // --- Light through the prism: a white ray in, a rainbow fanning out (short: not one of its lasers).
    if (!b.dead) {
      const sway = Math.sin(time * 0.7) * 0.15;
      const inP = toRoot(-40, CRY - 50);
      g.lineStyle(5, 0xffffff, 0.16).lineBetween(inP.x - 70, inP.y - 50, inP.x, inP.y);
      g.lineStyle(2, 0xffffff, 0.45).lineBetween(inP.x - 70, inP.y - 50, inP.x, inP.y);
      const outP = toRoot(44, CRY + 20);
      for (let k = 0; k < SPECTRUM.length; k++) {
        const a = 0.35 + sway + k * 0.07;
        const len = 70 + (rage ? 30 : 0);
        g.lineStyle(4, SPECTRUM[k]!, 0.35 + charge * 0.3).lineBetween(outP.x, outP.y, outP.x + Math.cos(a) * len, outP.y + Math.sin(a) * len);
      }
    }

    // --- Charging: a thin feed beam reaching from its heart for the warned line; the cross charges four ways.
    if (feed && charge > 0.05 && !b.dead) {
      const flick = 0.6 + 0.4 * Math.sin(time * 50);
      if (feed.cross) {
        const r = 40 + charge * 120;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          this.beam(heart.x, heart.y, heart.x + dx * r, heart.y + dy * r * 0.8, RED, charge * flick * 0.8, 0.6 + charge * 0.4);
        }
      } else {
        for (const s of [-1, 1]) {
          const L = toRoot(s * PYLON_X, LENS_Y);
          const ex = feed.row ? L.x : feed.at;
          const ey = feed.row ? feed.at : L.y;
          const t = smooth(charge * 1.4);
          this.beam(L.x, L.y, lerp(L.x, ex, t), lerp(L.y, ey, t), RED, 0.45 * flick, 0.35 + charge * 0.4);
        }
        this.beam(heart.x, heart.y, toRoot(-PYLON_X, LENS_Y).x, toRoot(-PYLON_X, LENS_Y).y, RED, 0.35 * charge, 0.4);
        this.beam(heart.x, heart.y, toRoot(PYLON_X, LENS_Y).x, toRoot(PYLON_X, LENS_Y).y, RED, 0.35 * charge, 0.4);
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
        for (const k of [-1, 1]) {
          const L = toRoot(k * PYLON_X, LENS_Y);
          this.beam(L.x, L.y, s.row ? L.x : s.at, s.row ? s.at : L.y, HOT, a, 1.2);
        }
      }
      if (s.t < dt * 4) {
        for (const k of [-1, 1]) {
          const L = toRoot(k * PYLON_X, LENS_Y);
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

    // --- Enraged: overcharged, arcs crackling between its pylons and its heart, embers off it.
    if (rage) {
      if (Math.random() < 0.5) {
        const s = Math.random() < 0.5 ? -1 : 1;
        const L = toRoot(s * PYLON_X, LENS_Y);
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
    }
    this.sparkT -= dt;
    if (this.sparkT <= 0 && !b.dead) {
      this.sparkT = rage ? 0.05 : 0.3;
      const e = this.edge(Math.random());
      const p0 = toRoot(e.x, CRY + e.y);
      this.puff(rage ? 'spark' : 'bpr_glint', p0.x, p0.y, { vx: e.x * 2, vy: -40 + e.y, life: 0.5, s0: 0.4, s1: 0.1, alpha: 1, add: true, tint: rage ? (Math.random() < 0.5 ? HOT : RED) : SPECTRUM[Math.floor(Math.random() * SPECTRUM.length)], g: rage ? 200 : 0 });
    }

    // --- Death: cracks spread, the light gutters, it sinks; then the crystal bursts into shards.
    if (b.dead) {
      if (Math.random() < 0.5) this.burst(heart.x + (Math.random() - 0.5) * 100, heart.y + (Math.random() - 0.5) * 160, 2, 260, Math.random() < 0.5 ? RED : HOT);
      if (Math.random() < 0.3) this.puff('smoke', (Math.random() - 0.5) * 120, BASE_Y, { vy: -60, life: 1, s0: 0.5, s1: 1.4, alpha: 0.5, tint: 0x302028, world: true });
      if (dk > 0.82 && !this.shattered) {
        this.shattered = true;
        for (let k = 0; k < 22; k++) {
          const a = Math.random() * Math.PI * 2;
          const v = 200 + Math.random() * 400;
          this.puff('bpr_shard', heart.x, heart.y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, g: 900, life: 0.9, s0: 0.8 + Math.random() * 0.6, s1: 0.6, alpha: 1, spin: (Math.random() - 0.5) * 20, world: true });
        }
        this.burst(heart.x, heart.y, 20, 600, HOT);
        this.puff('shock', heart.x, heart.y, { life: 0.4, s0: 0.3, s1: 3.2, alpha: 0.9, add: true, tint: 0xffc0c8, rot: 0, world: true });
        this.puff('bpr_glow', heart.x, heart.y, { life: 0.35, s0: 1, s1: 4, alpha: 1, add: true, tint: 0xffffff, world: true });
      }
      if (this.shattered) {
        this.core.setAlpha(0);
        this.coreStar.setAlpha(0);
      }
    }
  }
}
