// Draws a World: static arena sprites built once, dynamic entities synced every frame, plus effects.
import Phaser from 'phaser';
import { bombReach } from '../../core/bombs';
import { reapedFor } from '../../core/bossBrains2';
import { half } from '../../core/bossKit';
import { nearestPlayer, SCRAP_BURST } from '../../core/combat';
import { BLEED_OUT, REVIVE_TIME } from '../../core/coop';
import { inAirAt, oxygenOf } from '../../core/hazards';
import { CURSE_NAMES, isUpgradePower, type PowerId } from '../../core/powers';
import { beamCells } from '../../core/robots';
import { SPECIAL_NUMBERS, SPECIALS } from '../../core/progress';
import type { Look } from '../../core/skins';
import { DX, DY, hasSpecial, Tile } from '../../core/types';
import type { Bomb, BossFx, Explosion, GameEvent, Pickup, Player, Projectile, Robot, Telegraph, World } from '../../core/world';
import { BELT_FRAMES, FLAME_FRAMES, FLOOR_VARIANTS, WALL_VARIANTS } from '../art/textures';
import { CADET_COLORS, cadetPrefix } from '../art/cadet';
import { ASTEROID_TAIL, FLAME_GLOW, type FlameColor } from '../art/fx';
import { CRATE_RISE } from '../art/tiles';
import { PAD_COLORS, padSwirl } from '../art/themes';
import { toInt } from '../art/paint';
import { panelKey, PANEL, type PowerArt } from '../art/powerIcons';
import { CSS, FONT_UI, T, WALL_RISE } from '../config';
import { formatScore } from '../format';
import { BossDeath, DEATH_SHOW } from './bossDeath';
import { breakBrickView } from './brickBreak';
import { type BossView, LOOKS, makeBossView } from './bossLooks';
import { flameColor } from './flameColor';
import { CadetRig, RobotRig } from './rigs';

type Img = Phaser.GameObjects.Image;
/** Falling asteroid: its direction of travel (down and to the left) and speed in px/s (as before: 581 px in 0.77 s). */
const ROCK_DIR = { x: -0.447, y: 0.894 };
const ROCK_SPEED = 760;

export const TOP = WALL_RISE + 8;
/** Room under the last row for the bottom border's front face (the side and bottom borders sit flush on their tiles). */
export const BOTTOM = WALL_RISE;
export const wx = (x: number): number => x * T + T / 2;
export const wy = (y: number): number => y * T + T / 2 + TOP;
const FEET = T * 0.26;
/** A power-up panel's scale on the floor: most of a tile, as in the classic. */
const PICKUP_PANEL = (T * 0.88) / PANEL;

/** Depth bands. */
const D_FLOOR = 0;
const D_OVER = 1;
/** The two rails of a track, up and down from the middle of its row (art/tiles.ts paintTrack). */
const RAILS = [-18, 18] as const;
const row = (y: number) => 10 + wy(y) + T / 2;

/** A boss's warned strike as drawn: its cells, and what some styles add (a falling rock or missile, a bolt, a beam). */
interface TelegraphView {
  imgs: Img[];
  rock: Img | null;
  tail: Img | null;
  lit: boolean;
  ring: Phaser.GameObjects.Graphics | null;
  /** Omega Prime's falling missile. */
  nuke?: Img;
  /** The Inferno Core's bomb in flight (owner, 2026-12-19: thrown onto its marker). */
  lob?: Img;
  /** A beam at an angle (Omega Prime's hands), drawn as one line. */
  beam?: Phaser.GameObjects.Graphics;
  /** How far through its warning it got (a tesla coil's bolt is drawn as its strike ends). */
  k: number;
  style: Telegraph['style'];
  from?: { x: number; y: number };
  at: { x: number; y: number };
}

/** The new bosses' warnings (owner, 2026-12-18), each its own colour. */
const TG_COLOR: Partial<Record<Telegraph['style'], number>> = {
  hook: 0xffb020, lob: 0xff7a2a,
  wave: 0xffa040, blade: 0xff5a3a, zap: 0x7ff6ff, solar: 0xffd23a, sun: 0xffb020, scythe: 0xb56bff, nuke: 0xb4ff3a, foot: 0xff4a2a,
};

interface FlameView {
  imgs: { img: Img; glow: Img; dist: number; part: 'c' | 'arm' | 'tip'; sx: number }[];
  col: FlameColor;
  /** Seconds between one cell lighting up and the next along an arm. */
  per: number;
}

export class WorldView {
  readonly scene: Phaser.Scene;
  readonly w: World;
  readonly widthPx: number;
  readonly heightPx: number;
  private walls = new Map<number, Img>();
  private crates = new Map<number, Img>();
  private quantum = new Map<number, { wall: Img; ghost: Img }>();
  private belts: Img[] = [];
  private beamImgs: Img[] = [];
  private padImgs: { pad: Img; swirl: Img }[] = [];
  private trackWarn = new Map<number, Img[]>();
  private trackImgs: Img[] = [];
  private trackGlow: Phaser.GameObjects.Graphics | null = null;
  private toxicImgs: Img[] = [];
  private blackIceG: Phaser.GameObjects.Graphics | null = null;
  /** Escalating hazards (grow.ts): the growth list as last drawn, what had landed, every cell it touched. */
  private growKey = '';
  private growLanded = new Set<string>();
  private growCells = new Set<number>();
  /** Their warnings, redrawn every frame, and the sprites tinted for them this frame. */
  private growWarnG: Phaser.GameObjects.Graphics | null = null;
  private growTinted: Img[] = [];
  private bombs = new Map<number, { img: Img; label: Phaser.GameObjects.Text | null; spark: Img | null; fuse: Phaser.GameObjects.Graphics | null; halo?: Img; hot?: Img }>();
  private flames = new Map<number, FlameView>();
  private pickups = new Map<number, Img>();
  private robots = new Map<number, RobotRig>();
  private dyingRobots: RobotRig[] = [];
  private hpBars = new Map<number, Phaser.GameObjects.Graphics>();
  private projectiles = new Map<number, Img>();
  private telegraphs = new Map<number, TelegraphView>();
  private trains = new Map<number, Img[]>();
  /** Slime Skates: each cadet's trail, the points it passed and when (world px, view time). */
  private slimeTrails = new Map<number, { x: number; y: number; t: number }[]>();
  /** The trail drawn in three layers: the goo's dark rim, its body and a wet shine. */
  private slimeG: Phaser.GameObjects.Graphics[] | null = null;
  private puddles = new Map<string, Img>();
  private lingers = new Map<string, { scorch: Img; glow: Img; tongues: Img[]; embers: Img[]; born: number; seed: number }>();
  private laserBeams = new Map<number, Img[]>();
  /** Walker hooks: aim line while charging, then the chain and claw. */
  private hooks = new Map<number, Phaser.GameObjects.Graphics>();
  private portalImg: Img;
  private portalSwirl: Img;
  /** Faint hint glow on the portal's brick, 15 s after it unlocks while still hidden (owner). */
  private portalHint: Img;
  private hintGlow: Img | null = null;
  /** A cursed portal (easter egg) glows with a faint, eerie red-violet light (owner). */
  private portalCurse: Img;
  /** Cracks over a destroyed cursed portal (owner: it stays there, slightly cracked). */
  private portalCracks: Img;
  readonly cadet: CadetRig;
  private boss: BossView | null = null;
  /** Its death, played out over its last seconds (bossDeath.ts). */
  private deathShow: BossDeath | null = null;
  /** The bosses' own marks in the world: remote bombs' lines, the Sludge Titan's trail, goo on cadets. */
  private remoteG: Phaser.GameObjects.Graphics | null = null;
  /** How far each cadet has sunk into a trench (0 to 1). */
  private readonly fallK = new Map<number, number>();
  /** The Nano Hive's trenches, the bosses' weak spots, the spirit realm's veil (owner, 2026-12-18). */
  private trenchG: Phaser.GameObjects.Graphics | null = null;
  private partsG: Phaser.GameObjects.Graphics | null = null;
  private realmVeil: Phaser.GameObjects.Rectangle | null = null;
  private realmOn = false;
  private trailG: Phaser.GameObjects.Graphics | null = null;
  private toxicSeen: Uint8Array | null = null;
  /** The level's own toxic pools (the trail is what comes on top). */
  private toxicBase: Uint8Array | null = null;
  private gooFx = new Map<number, Img>();
  /** Outline of the floor cells under the boss (owner: show exactly which squares it stands on). */
  private bossFloor: Phaser.GameObjects.Graphics | null = null;
  private pickupIcons = new Map<number, Img>();
  /** Life bar over the cadet's head (owner): only when hurt, see-through, solid and flashing on a hit. */
  /** Every cadet's rig (cadets[0] is `cadet`), by player id, and their own head bar, wall-passer timer and tag. */
  readonly cadets: CadetRig[] = [];
  private readonly heads: {
    bar: Phaser.GameObjects.Graphics | null; hp: number; hitT: number; tag: Phaser.GameObjects.Text | null;
    down: Phaser.GameObjects.Graphics | null; sparkT: number;
    skull: Phaser.GameObjects.Image | null; ring: Phaser.GameObjects.Graphics | null; air?: Phaser.GameObjects.Graphics;
  }[] = [];
  /** Each player's suit (an index into CADET_COLORS), by player id. */
  private readonly colors: readonly number[];
  /** Each cadet's flames and bombs from Cosmetics (none: the usual). */
  private readonly looks: readonly (Look | null)[];
  private bossMarks: Phaser.GameObjects.Graphics | null = null;
  private bossGone = false;
  private sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  private embers: Phaser.GameObjects.Particles.ParticleEmitter;
  private bubbles: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private caustics: Phaser.GameObjects.TileSprite | null = null;
  private airGlows: Phaser.GameObjects.Graphics[] = [];
  private time = 0;
  private beltT = 0;
  shakeEnabled = true;

  /** Battle: each cadet's tag (P1, CPU...) and team colour (a ring at its feet), by player id. */
  private readonly labels: readonly string[] | null;
  private readonly teamColors: readonly (number | null)[] | null;
  /** Sudden death: the floor marks of steel about to land, by cell. */
  private readonly sdMarks = new Map<number, Phaser.GameObjects.Graphics>();
  /** Survival: the portals robots come out of (a red-lit version of the exit portal). */
  private readonly robotPortals: { img: Img; swirl: Img; glow: Img }[] = [];

  constructor(
    scene: Phaser.Scene, w: World, colors?: readonly number[],
    look: { labels?: readonly string[]; teamColors?: readonly (number | null)[]; looks?: readonly (Look | null)[] } = {},
  ) {
    this.labels = look.labels ?? null;
    this.teamColors = look.teamColors ?? null;
    this.looks = look.looks ?? [];
    this.scene = scene;
    this.w = w;
    this.widthPx = w.W * T;
    this.heightPx = w.H * T + TOP + BOTTOM;
    const type = w.info.type;

    // Floor.
    for (let y = 0; y < w.H; y++) {
      for (let x = 0; x < w.W; x++) {
        const t = w.tiles[y * w.W + x] as Tile;
        if (t === Tile.Border) continue;
        const v = (x * 7 + y * 13 + ((x * y) % 5)) % 7 === 0 ? 1 : (x * 3 + y) % 11 === 0 ? 2 : 0;
        const key = `floor_${type}_${(x + y) % 2 ? 'b' : 'a'}${v % FLOOR_VARIANTS}`;
        scene.add.image(wx(x), wy(y), key).setDepth(D_FLOOR);
      }
    }
    // Special floors.
    const hz = w.hazards;
    if (hz.belt) {
      for (let i = 0; i < hz.belt.dirs.length; i++) {
        const d = hz.belt.dirs[i]!;
        if (d < 0) continue;
        const x = i % w.W;
        const y = (i - x) / w.W;
        const img = scene.add.image(wx(x), wy(y), 'belt_0').setDepth(D_OVER).setAngle([-90, 0, 90, 180][d]!);
        this.belts.push(img);
      }
    }
    this.drawTracks();
    this.drawToxic();
    this.drawPads();
    this.drawBeams();
    // Portal (under its brick; shown when revealed).
    this.portalImg = scene.add.image(wx(w.portal.x), wy(w.portal.y), 'portal_locked').setDepth(D_OVER + 0.3).setVisible(false);
    this.portalSwirl = scene.add.image(wx(w.portal.x), wy(w.portal.y), 'swirl').setDepth(D_OVER + 0.4).setVisible(false).setBlendMode(Phaser.BlendModes.ADD);
    if (!scene.textures.exists('curse_glow')) {
      // A soft violet light, two tiles across, for a cursed portal.
      const S = Math.round(T * 2.4);
      const tex = scene.textures.createCanvas('curse_glow', S, S);
      if (tex) {
        const g = tex.getContext();
        const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
        grad.addColorStop(0, 'rgba(220,150,255,0.95)');
        grad.addColorStop(0.35, 'rgba(160,70,255,0.6)');
        grad.addColorStop(0.7, 'rgba(110,30,220,0.22)');
        grad.addColorStop(1, 'rgba(80,10,180,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, S, S);
        tex.refresh();
      }
    }
    if (!scene.textures.exists('portal_cracks')) {
      const S = T;
      const tex = scene.textures.createCanvas('portal_cracks', S, S);
      if (tex) {
        const g = tex.getContext();
        let seed = 7;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        const c = S / 2;
        const lines: [number, number][][] = [];
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + rnd() * 0.6;
          const pts: [number, number][] = [[c + Math.cos(a) * 3, c + Math.sin(a) * 3]];
          let r = 3;
          let ang = a;
          while (r < S * 0.42) {
            r += 4 + rnd() * 5;
            ang += (rnd() - 0.5) * 0.7;
            pts.push([c + Math.cos(ang) * r, c + Math.sin(ang) * r]);
          }
          lines.push(pts);
        }
        const stroke = (style: string, width: number) => {
          g.strokeStyle = style;
          g.lineWidth = width;
          g.lineJoin = 'round';
          for (const pts of lines) {
            g.beginPath();
            pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
            g.stroke();
          }
        };
        stroke('rgba(255,60,90,0.35)', 5);
        stroke('rgba(10,4,14,0.95)', 2.2);
        stroke('rgba(255,120,140,0.55)', 0.8);
        tex.refresh();
      }
    }
    this.portalCracks = scene.add.image(wx(w.portal.x), wy(w.portal.y), 'portal_cracks').setDepth(D_OVER + 0.32).setVisible(false);
    this.portalCurse = scene.add.image(wx(w.portal.x), wy(w.portal.y), 'curse_glow').setDepth(D_OVER + 0.25).setVisible(false)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.portalHint = scene.add.image(wx(w.portal.x), wy(w.portal.y) - 20, 'puff').setDepth(row(w.portal.y) + 0.5).setVisible(false)
      .setBlendMode(Phaser.BlendModes.ADD).setTint(0x7ff6ff);

    // Walls, crates, quantum.
    for (let i = 0; i < w.tiles.length; i++) {
      if (w.tiles[i] === Tile.Soft) this.addCrate(i % w.W, Math.floor(i / w.W));
      else this.addStatic(i);
    }
    this.drawBlackIce();
    // Air bubbles (owner, later water levels): a glowing dome with bubbles streaming up.
    for (const a of hz.water?.pockets ?? []) {
      const cx = wx(a.x + (a.w - 1) / 2);
      const cy = wy(a.y + (a.h - 1) / 2);
      const glow = scene.add.graphics().setDepth(D_OVER + 0.7).setBlendMode(Phaser.BlendModes.ADD);
      for (let k = 6; k >= 1; k--) glow.fillStyle(0x7ff6ff, 0.06).fillCircle(cx, cy, (T * a.w * 0.62 * k) / 6);
      glow.lineStyle(4, 0xc8ffff, 0.55).strokeCircle(cx, cy, T * a.w * 0.6);
      this.airGlows.push(glow);
      scene.add.particles(0, 0, 'bubble', {
        x: { min: cx - T * 0.8, max: cx + T * 0.8 }, y: { min: cy - T * 0.2, max: cy + T * 0.8 }, lifespan: 1400,
        speedY: { min: -60, max: -120 }, speedX: { min: -15, max: 15 }, scale: { min: 0.6, max: 1.6 }, alpha: { start: 0.95, end: 0 },
        frequency: 70, quantity: 1,
      }).setDepth(row(a.y + a.h) + 1);
    }

    if (type === 'water') {
      this.caustics = scene.add.tileSprite(0, 0, this.widthPx, this.heightPx, 'caustics').setOrigin(0).setDepth(9000).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6);
      this.bubbles = scene.add.particles(0, 0, 'bubble', {
        x: { min: 0, max: this.widthPx }, y: this.heightPx, lifespan: 6000, speedY: { min: -60, max: -110 }, speedX: { min: -10, max: 10 },
        scale: { min: 0.5, max: 1.4 }, alpha: { start: 0.8, end: 0 }, frequency: 220, quantity: 1,
      }).setDepth(9001);
    }

    this.colors = colors ?? w.players.map((p) => p.id);
    this.cadet = new CadetRig(scene, cadetPrefix(this.colors[0] ?? 0));
    this.cadet.base = 1.18;
    this.cadets.push(this.cadet);
    for (const p of w.players.slice(1)) this.addCadet(p.id);
    if (w.boss) this.boss = makeBossView(scene, w.boss);
    this.toxicBase = w.hazards.toxic ? new Uint8Array(w.hazards.toxic) : null;
    this.toxicSeen = w.hazards.toxic;

    this.sparks = scene.add.particles(0, 0, 'dot', {
      lifespan: { min: 250, max: 600 }, speed: { min: 120, max: 420 }, angle: { min: 0, max: 360 }, scale: { start: 0.9, end: 0 },
      blendMode: 'ADD', gravityY: 500, emitting: false,
    }).setDepth(9500);
    this.smoke = scene.add.particles(0, 0, 'smoke', {
      lifespan: { min: 500, max: 1000 }, speed: { min: 20, max: 80 }, angle: { min: 0, max: 360 }, scale: { start: 0.6, end: 1.6 },
      alpha: { start: 0.55, end: 0 }, emitting: false,
    }).setDepth(9400);
    this.embers = scene.add.particles(0, 0, 'puff', {
      lifespan: { min: 200, max: 420 }, speed: { min: 10, max: 60 }, scale: { start: 1.3, end: 0.2 }, alpha: { start: 0.7, end: 0 },
      tint: [0xffb02e, 0xff6a1a, 0xffe08a], blendMode: 'ADD', emitting: false,
    }).setDepth(9450);
  }

  /** The steel, frame, emitter or quantum wall on cell i, as the tiles have it now (the cell's old sprites go). */
  private addStatic(i: number): void {
    const w = this.w;
    const scene = this.scene;
    const type = w.info.type;
    const x = i % w.W;
    const y = (i - x) / w.W;
    this.walls.get(i)?.destroy();
    this.walls.delete(i);
    const q = this.quantum.get(i);
    if (q) {
      q.wall.destroy();
      q.ghost.destroy();
      this.quantum.delete(i);
    }
    const t = w.tiles[i] as Tile;
    const bx = wx(x);
    const by = wy(y) + T / 2;
    if (t === Tile.Border) {
      const tunnel = this.tunnelAt(x, y);
      // The frame lines up with the floor grid (owner): the top border keeps the 3/4 rise, so its front face ends
      // where the first row starts, but the side and bottom borders sit flush on their tiles. Their panels match
      // the rows, and the bottom wall no longer covers part of the last row. Train tunnels keep the rise: they
      // hide a train that stands as tall as a wall.
      const flush = y > 0 && !tunnel;
      this.walls.set(i, scene.add.image(bx, flush ? by + WALL_RISE : by, tunnel ? 'tunnel' : this.borderKey(x, y))
        .setOrigin(0.5, 1).setDepth(row(y)));
    } else if (t === Tile.Hard) {
      this.walls.set(i, scene.add.image(bx, by, `wall_${type}_${(x * 5 + y * 3) % WALL_VARIANTS}`).setOrigin(0.5, 1).setDepth(row(y)));
    } else if (t === Tile.Emitter) {
      this.walls.set(i, scene.add.image(bx, by, 'emitter').setOrigin(0.5, 1).setDepth(row(y)));
    } else if (t === Tile.Quantum) {
      const ghost = scene.add.image(wx(x), wy(y), 'quantum_ghost').setDepth(D_OVER);
      const wall = scene.add.image(bx, by, 'quantum').setOrigin(0.5, 1).setDepth(row(y));
      this.quantum.set(i, { wall, ghost });
    }
  }

  /** The border's picture there: along the top and bottom, down a side (turned a quarter), or a corner. */
  private borderKey(x: number, y: number): string {
    const lr = x === 0 ? 'l' : x === this.w.W - 1 ? 'r' : '';
    const tb = y === 0 ? 't' : y === this.w.H - 1 ? 'b' : '';
    const part = lr && tb ? tb + lr : lr ? 'v' : 'h';
    return `border_${this.w.info.type}_${part}${part.length === 1 && (x + y) % 5 === 0 ? 1 : 0}`;
  }

  private tunnelAt(x: number, y: number): boolean {
    return (x === 0 || x === this.w.W - 1) && !!this.w.hazards.trains?.tracks.some((tr) => tr.row === y);
  }

  /** Cell i's sprites match its tile (a sudden-death drop or a growth may have changed it, a rollback undone it). */
  private refreshStatic(i: number): void {
    const t = this.w.tiles[i] as Tile;
    const wall = this.walls.get(i);
    const key = wall?.texture.key ?? '';
    const have = this.quantum.has(i) ? Tile.Quantum : !wall ? Tile.Floor : key === 'emitter' ? Tile.Emitter
      : key.startsWith('wall_') ? Tile.Hard : Tile.Border;
    const want = t === Tile.Soft ? Tile.Floor : t;
    const x = i % this.w.W;
    if (have === want && (t !== Tile.Border || (key === 'tunnel') === this.tunnelAt(x, (i - x) / this.w.W))) return;
    this.addStatic(i);
  }

  private drawTracks(): void {
    const w = this.w;
    for (const img of this.trackImgs) img.destroy();
    this.trackImgs = [];
    for (const imgs of this.trackWarn.values()) for (const img of imgs) img.destroy();
    this.trackWarn.clear();
    for (const tr of w.hazards.trains?.tracks ?? []) {
      for (let x = 1; x < w.W - 1; x++) this.trackImgs.push(this.scene.add.image(wx(x), wy(tr.row), 'track').setDepth(D_OVER));
      this.trackWarn.set(tr.row, Array.from({ length: w.W - 2 }, (_, k) => this.scene.add.image(wx(k + 1), wy(tr.row), 'track_warn').setDepth(D_OVER + 0.5).setVisible(false)));
    }
  }

  private drawPads(): void {
    for (const p of this.padImgs) {
      p.pad.destroy();
      p.swirl.destroy();
    }
    this.padImgs = [];
    for (const pd of this.w.hazards.pads) {
      const col = PAD_COLORS[pd.pair % PAD_COLORS.length]!;
      const pad = this.scene.add.image(wx(pd.x), wy(pd.y), 'pad').setTint(toInt(col)).setDepth(D_OVER);
      const swirl = this.scene.add.image(wx(pd.x), wy(pd.y), 'swirl').setTint(toInt(padSwirl(col))).setDepth(D_OVER + 0.2);
      this.padImgs.push({ pad, swirl });
    }
  }

  private drawBeams(): void {
    for (const img of this.beamImgs) img.destroy();
    this.beamImgs = [];
    for (const b of this.w.hazards.beams) {
      const horiz = b.y0 === b.y1;
      const n = horiz ? Math.abs(b.x1 - b.x0) - 1 : Math.abs(b.y1 - b.y0) - 1;
      for (let k = 1; k <= n; k++) {
        const x = horiz ? Math.min(b.x0, b.x1) + k : b.x0;
        const y = horiz ? b.y0 : Math.min(b.y0, b.y1) + k;
        this.beamImgs.push(this.scene.add.image(wx(x), wy(y) - 18, 'beam_red').setAngle(horiz ? 0 : 90).setDepth(row(y) + 5).setBlendMode(Phaser.BlendModes.ADD));
      }
    }
  }

  private drawToxic(pools: Uint8Array | null = this.w.hazards.toxic): void {
    for (const img of this.toxicImgs) {
      const key = img.texture.key;
      img.destroy();
      this.scene.textures.remove(key);
    }
    this.toxicImgs = [];
    if (pools) this.drawToxicPools(pools);
  }

  /** Beams and sludge between a cadet and the open portal went out (clearWay.ts): redrawn without them, fizzling away. */
  private clearWay(cells: readonly number[]): void {
    const w = this.w;
    this.drawBeams();
    const tox = w.hazards.toxic;
    if (tox && this.toxicBase) {
      // The level's own pools, and a boss's trail apart, as before.
      this.toxicBase = this.toxicBase.map((v, i) => (tox[i] ? v : 0));
      this.drawToxic(this.toxicBase);
      this.toxicSeen = tox;
      this.drawTrail(tox);
    }
    const sludge = w.info.type === 'toxic';
    this.sparks.setParticleTint(sludge ? 0x9cff4a : 0xff4a4a);
    for (const c of cells) {
      const x = wx(c % w.W);
      const y = wy(Math.floor(c / w.W)) - (sludge ? 0 : 18);
      this.sparks.explode(5, x, y);
      this.smoke.explode(1, x, y);
    }
    this.sparks.setParticleTint(0xffffff);
  }

  /** Black ice (owner, later ice levels): dark, glossy patches. */
  private drawBlackIce(): void {
    this.blackIceG?.destroy();
    this.blackIceG = null;
    const w = this.w;
    const bi = w.hazards.blackIce;
    if (!bi) return;
    const g = (this.blackIceG = this.scene.add.graphics().setDepth(D_OVER + 0.2));
    for (let i = 0; i < bi.length; i++) {
      if (!bi[i]) continue;
      const x = i % w.W;
      const y = (i - x) / w.W;
      const px = wx(x) - T / 2;
      const py = wy(y) - T / 2;
      g.fillStyle(0x070b18, 0.82).fillRect(px, py, T, T);
      g.lineStyle(3, 0xbfe6ff, 0.28);
      g.lineBetween(px + T * 0.15, py + T * 0.55, px + T * 0.45, py + T * 0.25);
      g.lineBetween(px + T * 0.5, py + T * 0.85, px + T * 0.85, py + T * 0.5);
      g.lineStyle(2, 0x6fa8ff, 0.18).strokeRect(px + 1, py + 1, T - 2, T - 2);
    }
  }

  /**
   * Escalating hazards (grow.ts): when the growth list changes, the arena's features are drawn again from the world
   * (so a rollback that takes one back takes its sprites too), and what has just landed gets its burst.
   */
  private syncGrowth(): void {
    const w = this.w;
    const list = w.hazards.growth ?? [];
    this.drawGrowWarnings(list);
    const id = (it: (typeof list)[number]) => `${it.kind}:${it.cells[0]}:${it.cells.length}`;
    const key = list.map((it) => `${id(it)}${it.done ? '+' : '-'}`).join(',');
    if (key === this.growKey) return;
    this.growKey = key;
    const landed = new Set<string>();
    const kinds = new Set<string>();
    for (const it of list) {
      for (const c of it.cells) this.growCells.add(c);
      if (it.kind === 'track' && it.row !== undefined) {
        this.growCells.add(it.row * w.W);
        this.growCells.add(it.row * w.W + w.W - 1);
      }
      if (!it.done) continue;
      landed.add(id(it));
      if (!this.growLanded.has(id(it))) this.growBurst(it);
    }
    for (const it of list) kinds.add(it.kind);
    // Kinds landed before and maybe taken back.
    for (const k of this.growLanded) kinds.add(k.split(':')[0]!);
    this.growLanded = landed;
    if (kinds.has('blackIce')) this.drawBlackIce();
    if (kinds.has('toxic')) this.drawToxic();
    if (kinds.has('pads')) this.drawPads();
    if (kinds.has('beam')) this.drawBeams();
    if (kinds.has('track')) this.drawTracks();
    for (const c of this.growCells) this.refreshStatic(c);
  }

  /** The moment a feature lands: sparks (and dust for steel giving way to rails) over its cells. */
  private growBurst(it: { kind: string; cells: number[] }): void {
    const w = this.w;
    const tint: Record<string, number> = { blackIce: 0xbfe6ff, quantum: 0xb48cff, beam: 0xff4a4a, pads: 0x7ff6ff, toxic: 0x9cff4a, track: 0xffd23a };
    const step = Math.max(1, Math.floor(it.cells.length / 12));
    for (let k = 0; k < it.cells.length; k += step) {
      const c = it.cells[k]!;
      const x = wx(c % w.W);
      const y = wy(Math.floor(c / w.W));
      this.sparks.setParticleTint(tint[it.kind] ?? 0xffffff);
      this.sparks.explode(4, x, y);
      if (it.kind === 'track' || it.kind === 'quantum') this.smoke.explode(2, x, y);
    }
    this.sparks.setParticleTint(0xffffff);
    if (it.kind === 'track') this.shake(0.004, 260);
  }

  /** What is on its way: its cells pulse in the feature's colour, quicker as it gets closer (GROW_WARN). */
  private drawGrowWarnings(list: readonly { kind: string; cells: number[]; from: number; at: number; done: boolean }[]): void {
    for (const img of this.growTinted) img.clearTint();
    this.growTinted = [];
    const pend = list.filter((it) => !it.done);
    if (!pend.length) {
      this.growWarnG?.clear();
      return;
    }
    const w = this.w;
    // Over bricks and walls too: what is coming must always show (below the effects).
    const g = (this.growWarnG ??= this.scene.add.graphics().setDepth(8800));
    g.clear();
    const tint = (img: Img | undefined, col: number, on: boolean) => {
      if (!img || !on) return;
      img.setTint(col);
      this.growTinted.push(img);
    };
    for (const it of pend) {
      const k = Phaser.Math.Clamp((w.time - it.from) / Math.max(0.01, it.at - it.from), 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(w.time * (7 + 12 * k));
      const on = pulse > 0.5;
      const at = (c: number) => [wx(c % w.W), wy(Math.floor(c / w.W))] as const;
      if (it.kind === 'blackIce' || it.kind === 'toxic' || it.kind === 'track') {
        const [fill, edge] = it.kind === 'blackIce' ? [0x0a1430, 0xbfe6ff] : it.kind === 'toxic' ? [0x60c822, 0xcdff82] : [0xffd23a, 0xfff2b0];
        for (const c of it.cells) {
          const [x, y] = at(c);
          g.fillStyle(fill, (0.18 + 0.5 * k) * (0.55 + 0.45 * pulse)).fillRect(x - T / 2, y - T / 2, T, T);
          g.lineStyle(3, edge, 0.25 + 0.6 * pulse * (0.4 + 0.6 * k)).strokeRect(x - T / 2 + 4, y - T / 2 + 4, T - 8, T - 8);
          // Rails come across steel and bricks too: they flash as well.
          if (it.kind === 'track') {
            tint(this.walls.get(c), 0xffc060, on);
            tint(this.quantum.get(c)?.wall, 0xffc060, on);
            tint(this.crates.get(c), 0xffc060, on);
          }
        }
      } else if (it.kind === 'beam') {
        const [a, b] = [at(it.cells[0]!), at(it.cells[it.cells.length - 1]!)];
        g.lineStyle(16, 0xff3a4a, (0.25 + 0.35 * k) * (0.5 + 0.5 * pulse)).lineBetween(a[0], a[1] - 18, b[0], b[1] - 18);
        g.lineStyle(5, 0xffd0d0, 0.45 + 0.5 * pulse).lineBetween(a[0], a[1] - 18, b[0], b[1] - 18);
        tint(this.walls.get(it.cells[0]!), 0xff6a6a, on);
        tint(this.walls.get(it.cells[it.cells.length - 1]!), 0xff6a6a, on);
      } else if (it.kind === 'pads') {
        for (const c of it.cells) {
          const [x, y] = at(c);
          g.lineStyle(5, 0x7ff6ff, 0.35 + 0.55 * pulse).strokeCircle(x, y, T * (0.95 - 0.5 * k));
          g.fillStyle(0x7ff6ff, 0.1 + 0.3 * k).fillCircle(x, y, T * 0.4);
        }
      } else if (it.kind === 'quantum') {
        for (const c of it.cells) tint(this.walls.get(c), 0xc8a0ff, on);
      }
    }
  }

  private addCrate(x: number, y: number): void {
    const i = y * this.w.W + x;
    if (this.crates.has(i)) return;
    this.crates.set(i, this.scene.add.image(wx(x), wy(y) + T / 2, `crate_${this.w.info.type}`).setOrigin(0.5, 1).setDepth(row(y) - 1));
  }

  /**
   * Toxic pools (owner: each pool one single blob, not a cluster of small ones): every connected group of toxic
   * cells is painted as one merged shape, a dark rim, the green body and a lighter heart, with bubbles.
   */
  private drawToxicPools(toxic: Uint8Array): void {
    const w = this.w;
    const seen = new Uint8Array(toxic.length);
    let n = 0;
    for (let i = 0; i < toxic.length; i++) {
      if (!toxic[i] || seen[i]) continue;
      const cells: [number, number][] = [];
      const q = [i];
      seen[i] = 1;
      while (q.length) {
        const c = q.pop()!;
        const x = c % w.W;
        const y = (c - x) / w.W;
        cells.push([x, y]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const k = (y + dy) * w.W + x + dx;
          if (toxic[k] && !seen[k]) {
            seen[k] = 1;
            q.push(k);
          }
        }
      }
      const xs = cells.map((c) => c[0]);
      const ys = cells.map((c) => c[1]);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const pad = T * 0.25;
      const cw = (Math.max(...xs) - minX + 1) * T + pad * 2;
      const chh = (Math.max(...ys) - minY + 1) * T + pad * 2;
      const key = `toxicpool_${w.info.level}_${n++}_${this.scene.time.now | 0}`;
      const tex = this.scene.textures.createCanvas(key, Math.ceil(cw), Math.ceil(chh));
      if (!tex) continue;
      const g = tex.getContext();
      const at = (x: number, y: number) => [pad + (x - minX + 0.5) * T, pad + (y - minY + 0.5) * T] as const;
      const has = (x: number, y: number) => toxic[y * w.W + x] === 1;
      // One merged shape per layer: discs on every cell plus bridges to the neighbours.
      const layer = (r: number, bridge: number, fill: string) => {
        g.fillStyle = fill;
        g.beginPath();
        for (const [x, y] of cells) {
          const [px, py] = at(x, y);
          g.moveTo(px + r, py);
          g.arc(px, py, r, 0, Math.PI * 2);
          if (has(x + 1, y)) g.rect(px, py - bridge / 2, T, bridge);
          if (has(x, y + 1)) g.rect(px - bridge / 2, py, bridge, T);
          // Fill the hole in the middle of a 2x2 block.
          if (has(x + 1, y) && has(x, y + 1) && has(x + 1, y + 1)) g.rect(px, py, T, T);
        }
        g.fill();
      };
      layer(T * 0.62, T * 1.0, 'rgba(40,96,14,0.95)');
      layer(T * 0.55, T * 0.9, 'rgba(96,200,34,1)');
      layer(T * 0.4, T * 0.62, 'rgba(150,236,70,1)');
      layer(T * 0.2, T * 0.26, 'rgba(205,255,130,0.85)');
      // Bubbles.
      let seed = w.info.level * 97 + n * 13;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (const [x, y] of cells) {
        const [px, py] = at(x, y);
        for (let k = 0; k < 2; k++) {
          g.fillStyle = 'rgba(235,255,190,0.65)';
          g.beginPath();
          g.arc(px + (rnd() - 0.5) * T * 0.6, py + (rnd() - 0.5) * T * 0.6, 3 + rnd() * 5, 0, Math.PI * 2);
          g.fill();
        }
      }
      tex.refresh();
      this.toxicImgs.push(this.scene.add.image(wx(minX) - T / 2 - pad, wy(minY) - T / 2 - pad, key).setOrigin(0, 0).setDepth(D_OVER));
    }
  }

  /** Feet position of a cadet in world px (the first one unless given). */
  playerPx(id = 0): { x: number; y: number } {
    const p = this.w.players[id] ?? this.w.player;
    return { x: wx(p.x), y: wy(p.y) + FEET };
  }

  handle(ev: GameEvent): void {
    switch (ev.e) {
      case 'brick': {
        const i = ev.y * this.w.W + ev.x;
        const img = this.crates.get(i);
        if (img) {
          this.crates.delete(i);
          this.shatter(img, ev.x, ev.y);
        }
        break;
      }
      case 'explode': {
        const x = wx(ev.x);
        const y = wy(ev.y);
        // An Echo Bomb's second burst: a lighter pulse in its flames' colour (the first one had the sparks, smoke and the big shake).
        const echo = !!ev.echo;
        const its = echo ? this.w.explosions.find((q) => q.id === ev.id) : undefined;
        const col = its ? flameColor(its, this.looks[its.by ?? 0]) : 'echo';
        if (!echo) {
          this.sparks.explode(ev.golden ? 26 : 14, x, y);
          this.smoke.explode(6, x, y);
        }
        const flash = this.scene.add.image(x, y, 'puff').setBlendMode(Phaser.BlendModes.ADD).setDepth(9300)
          .setTint(ev.owner === 'boss' ? 0xff3fa4 : echo ? FLAME_GLOW[col] : ev.golden ? 0xffe14a : 0xffb02e).setScale(echo ? 1.6 : 2.2);
        this.scene.tweens.add({ targets: flash, scale: echo ? 3.4 : 4.5, alpha: 0, duration: 260, onComplete: () => flash.destroy() });
        const ring = this.scene.add.image(x, y, 'shock').setDepth(9300).setScale(0.3).setAlpha(0.8);
        if (echo) ring.setTint(col === 'echo' ? 0x8fe4ff : FLAME_GLOW[col]);
        this.scene.tweens.add({ targets: ring, scale: 2.2, alpha: 0, duration: 340, onComplete: () => ring.destroy() });
        this.shake(ev.golden ? 0.012 : echo ? 0.003 : 0.006, ev.golden ? 260 : echo ? 110 : 150);
        break;
      }
      case 'robotDie': {
        const rig = this.robots.get(ev.id);
        if (rig) {
          this.robots.delete(ev.id);
          rig.startDeath();
          this.dyingRobots.push(rig);
          this.sparks.explode(10, wx(ev.x), wy(ev.y) - 30);
        }
        this.hpBars.get(ev.id)?.destroy();
        this.hpBars.delete(ev.id);
        break;
      }
      case 'robotHurt':
        this.floatText(wx(ev.x), wy(ev.y) - 70, `${ev.dmg}`, CSS.ink, 20);
        break;
      case 'playerHurt':
        this.floatText(wx(ev.x), wy(ev.y) - 110, `-${ev.dmg}`, CSS.red, 26);
        this.shake(0.008, 160);
        break;
      case 'playerDown': {
        const p = this.w.players[ev.pid];
        if (p) {
          this.floatText(wx(p.x), wy(p.y) - 120, 'DOWN!', CSS.red, 28);
          this.sparks.explode(10, wx(p.x), wy(p.y) - 30);
        }
        break;
      }
      case 'power': {
        const name = ev.power === 'curse' ? null : WorldView.powerName(ev.power, ev.levels);
        const basic = ev.power === 'bomb' || ev.power === 'flame' || ev.power === 'speed' || isUpgradePower(ev.power);
        if (name) this.floatText(wx(ev.x), wy(ev.y) - 120, name, basic ? CSS.cyan : CSS.gold, 30);
        this.sparks.explode(8, wx(ev.x), wy(ev.y) - 30);
        break;
      }
      case 'cursed': {
        const p = this.w.players[ev.pid];
        if (p && ev.curse) {
          this.floatText(wx(p.x), wy(p.y) - 130, `CURSED: ${CURSE_NAMES[ev.curse]}`, '#d070ff', 30);
          this.ring(wx(p.x), wy(p.y), 0xb04aff, 80);
        }
        break;
      }
      case 'powerBurn':
        this.sparks.explode(6, wx(ev.x), wy(ev.y) - 20);
        this.smoke.explode(3, wx(ev.x), wy(ev.y) - 20);
        break;
      case 'wallWarn':
        this.markFall(ev.x, ev.y);
        break;
      case 'survivalPortal':
        this.ring(wx(ev.x), wy(ev.y), 0xff3a4a, 140);
        this.sparks.explode(14, wx(ev.x), wy(ev.y));
        this.shake(0.006, 260);
        break;
      case 'wallDrop':
        this.dropWall(ev.x, ev.y);
        break;
      case 'playerRevive':
        this.ring(wx(ev.x), wy(ev.y), 0x3ee8ff, 90);
        this.floatText(wx(ev.x), wy(ev.y) - 120, 'REVIVED!', CSS.cyan, 28);
        this.sparks.explode(12, wx(ev.x), wy(ev.y) - 30);
        break;
      case 'score':
        // Survival: what the robot was worth (owner, 2026-12-17), over its wreck, big enough to read on a wide arena.
        this.scorePop(wx(ev.x), wy(ev.y) - 150, `+${formatScore(ev.points)}`);
        break;
      case 'gold':
        this.floatText(wx(ev.x), wy(ev.y) - 40, `+${ev.amount}`, CSS.gold, 24);
        this.sparks.explode(6, wx(ev.x), wy(ev.y));
        break;
      case 'reveal':
        if (ev.what === 'portal') this.ring(wx(ev.x), wy(ev.y), 0x7ff6ff);
        break;
      case 'clearWay':
        this.clearWay(ev.cells);
        break;
      case 'portalOpen':
        // A hidden portal stays hidden (owner): no burst at its brick.
        if (this.w.portal.revealed) {
          this.ring(wx(ev.x), wy(ev.y), 0x7ff6ff);
          this.ring(wx(ev.x), wy(ev.y), 0xffffff, 120);
        }
        break;
      case 'curseBreak': {
        const x = wx(ev.x);
        const y = wy(ev.y);
        this.ring(x, y, 0xff2a3a, 220);
        this.ring(x, y, 0x1b1622, 160);
        const flash = this.scene.add.image(x, y, 'puff').setTint(0x200008).setScale(2).setDepth(9300);
        this.scene.tweens.add({ targets: flash, scale: 7, alpha: 0, duration: 700, onComplete: () => flash.destroy() });
        this.smoke.explode(18, x, y);
        break;
      }
      case 'voidSpawn':
        this.ring(wx(ev.x), wy(ev.y), 0xff2a3a, 90);
        this.smoke.explode(6, wx(ev.x), wy(ev.y));
        break;
      case 'teleport':
        this.ring(wx(ev.fromX), wy(ev.fromY), toInt(PAD_COLORS[ev.pair % PAD_COLORS.length]!));
        this.ring(wx(ev.toX), wy(ev.toY), toInt(PAD_COLORS[ev.pair % PAD_COLORS.length]!));
        break;
      case 'impact': {
        const x = wx(ev.x);
        const y = wy(ev.y);
        if (ev.style === 'asteroid' || ev.style === 'meteor' || ev.style === 'stomp') {
          this.smoke.explode(10, x, y);
          this.embers.explode(8, x, y);
          this.sparks.explode(12, x, y);
          this.shake(ev.style === 'stomp' ? 0.012 : 0.01, 220);
          const ring = this.scene.add.image(x, y, 'shock').setDepth(9300).setScale(0.4);
          this.scene.tweens.add({ targets: ring, scale: ev.style === 'stomp' ? 4 : 2, alpha: 0, duration: 400, onComplete: () => ring.destroy() });
        } else if (ev.style === 'crate' || ev.style === 'lob') {
          this.smoke.explode(6, x, y);
        } else if (ev.style === 'strike' || ev.style === 'bubble') {
          this.sparks.explode(10, x, y);
        }
        break;
      }
      case 'bossDie':
        // Its death plays out over the next seconds, by its clock (syncBoss, bossDeath.ts).
        break;
      case 'bossFx':
        this.bossFx(ev.what, ev.x, ev.y);
        break;
      case 'bossHurt':
        if (this.w.boss) this.floatText(wx(this.w.boss.x), wy(this.w.boss.y) - 180, `${ev.dmg}`, CSS.ink, 26);
        break;
      case 'summon':
        this.ring(wx(ev.x), wy(ev.y), 0xff3fa4, 60);
        this.sparks.explode(8, wx(ev.x), wy(ev.y));
        break;
      case 'ghost': {
        // Wall Passer: a faint ring as the cadet slips into a brick.
        const p = this.w.players[ev.pid ?? 0] ?? this.w.player;
        if (ev.on) this.ring(wx(p.x), wy(p.y), 0x9ff4ff, 60);
        break;
      }
      case 'kick':
        this.sparks.explode(5, wx(ev.x), wy(ev.y));
        break;
      default:
        break;
    }
  }

  /**
   * A brick burning away on the plain arena (owner). Like Atomic Bomberman's own "xbrick" animation (FPC Atomic plays it on the brick's
   * cell only, with no flame drawn there meanwhile): the block becomes a smooth, very bright yellow glow (white at
   * the heart), flickers, then fades out evenly everywhere at once, never past its own square.
   */
  private shatter(img: Img, x: number, y: number): void {
    // Every special level type breaks its bricks its own way (owner, 2026-12-29).
    const type = this.w.info.type;
    if (type !== 'regular') {
      breakBrickView(this.scene, type, img, D_OVER + 0.2);
      return;
    }
    const cx = wx(x);
    const bottom = wy(y) + T / 2;
    if (!this.scene.textures.exists('brick_burn')) {
      const w = T - 6;
      const h = T + CRATE_RISE - 6;
      const tex = this.scene.textures.createCanvas('brick_burn', w, h);
      const c = tex!.getContext();
      const g = c.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, Math.max(w, h) * 0.62);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,250,190,1)');
      g.addColorStop(0.75, 'rgba(255,222,70,1)');
      g.addColorStop(1, 'rgba(255,170,20,1)');
      c.fillStyle = g;
      const r = 10;
      c.beginPath();
      c.moveTo(r, 0);
      c.arcTo(w, 0, w, h, r);
      c.arcTo(w, h, 0, h, r);
      c.arcTo(0, h, 0, 0, r);
      c.arcTo(0, 0, w, 0, r);
      c.closePath();
      c.fill();
      tex!.refresh();
    }
    const burn = this.scene.add.image(cx, bottom - 3, 'brick_burn').setOrigin(0.5, 1).setDepth(row(y) + 1);
    img.destroy();
    this.scene.tweens.addCounter({
      from: 0, to: 1, duration: 460,
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0;
        // Full blaze with a flicker, then an even fade to nothing.
        const a = t < 0.3 ? 1 : 1 - ((t - 0.3) / 0.7) ** 1.3;
        burn.setAlpha(a * (0.9 + Math.random() * 0.1));
      },
      onComplete: () => burn.destroy(),
    });
  }

  ring(x: number, y: number, color: number, size = 90): void {
    const r = this.scene.add.image(x, y, 'ring').setTint(color).setDepth(9350).setScale(0.2).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({ targets: r, scale: size / 64, alpha: 0, duration: 450, onComplete: () => r.destroy() });
  }

  /** What was moving on its own when everything froze (sparks, tweens), to go on after. */
  private frozen: { resume(): unknown }[] | null = null;
  private dropWrecks = false;

  /** Everything on screen stops with the world (owner, 2026-12-29: "this second, EVERYTHING IS PAUSED"), until pauseT is over. */
  private freeze(): void {
    this.thaw();
    const held: { resume(): unknown }[] = [];
    for (const t of this.scene.tweens.getTweens()) if (t.isPlaying()) held.push(t.pause());
    const walk = (list: Phaser.GameObjects.GameObject[]) => {
      for (const o of list) {
        if (o instanceof Phaser.GameObjects.Particles.ParticleEmitter && o.active) held.push(o.pause());
        else if (o instanceof Phaser.GameObjects.Container) walk(o.list);
      }
    };
    walk(this.scene.children.list);
    this.frozen = held;
    this.dropWrecks = true;
  }

  private thaw(): void {
    for (const h of this.frozen ?? []) h.resume();
    this.frozen = null;
  }

  /**
   * Points a cadet out for `time` seconds (owner, 2026-12-29: hard to find on coming back from the spirit realm): rings
   * closing in on it one after another, and an arrow bobbing over its head.
   */
  private hereIAm(x: number, y: number, time: number, color: number): void {
    const s = this.scene;
    const turn = (time * 1000) / 3;
    for (let k = 0; k < 3; k++) {
      const r = s.add.image(x, y - 18, 'ring').setTint(color).setDepth(9350).setScale(4.4).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
      s.tweens.add({ targets: r, scale: 0.95, alpha: { from: 0.15, to: 1 }, delay: k * turn, duration: turn, ease: 'Cubic.easeOut', onComplete: () => r.destroy() });
    }
    const a = s.add.graphics({ x, y: y - 146 }).setDepth(9360);
    a.fillStyle(color, 1).lineStyle(6, 0x060a1c, 1);
    const pts = [[-10, -34], [10, -34], [10, -8], [26, -8], [0, 22], [-26, -8], [-10, -8]].map(([px, py]) => new Phaser.Math.Vector2(px, py));
    a.strokePoints(pts, true, true).fillPoints(pts, true);
    s.tweens.add({ targets: a, y: a.y + 16, duration: 230, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    s.tweens.add({ targets: a, alpha: 0, delay: time * 1000, duration: 250, onComplete: () => { s.tweens.killTweensOf(a); a.destroy(); } });
  }

  /** Points scored, floating up off a wreck: held a moment before they fade. */
  private scorePop(x: number, y: number, s: string): void {
    const t = this.scene.add.text(x, y, s, {
      fontFamily: FONT_UI, fontSize: '54px', fontStyle: 'bold', color: CSS.gold, stroke: '#060a1c', strokeThickness: 9,
    }).setOrigin(0.5).setDepth(9800).setScale(0.6);
    this.scene.tweens.add({ targets: t, scale: 1, duration: 180, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: t, y: y - 80, duration: 1200, ease: 'Cubic.easeOut' });
    this.scene.tweens.add({ targets: t, alpha: 0, delay: 700, duration: 500, onComplete: () => t.destroy() });
  }

  floatText(x: number, y: number, s: string, color: string, size: number): void {
    const t = this.scene.add.text(x, y, s, {
      fontFamily: FONT_UI, fontSize: `${size}px`, fontStyle: 'bold', color, stroke: '#060a1c', strokeThickness: 5,
    }).setOrigin(0.5).setDepth(9800);
    this.scene.tweens.add({ targets: t, y: y - 50, alpha: 0, duration: 800, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  /** Survival's portals: open, lit red, their swirl turning; a new one opens with a burst. */
  private syncRobotPortals(time: number): void {
    const list = this.w.survival?.portals ?? [];
    list.forEach((q, k) => {
      let v = this.robotPortals[k];
      if (!v) {
        const x = wx(q.x);
        const y = wy(q.y);
        v = {
          glow: this.scene.add.image(x, y, 'curse_glow').setDepth(D_OVER + 0.25).setBlendMode(Phaser.BlendModes.ADD).setTint(0xff3a4a),
          img: this.scene.add.image(x, y, 'portal_open').setDepth(D_OVER + 0.3).setTint(0xff8a8a),
          swirl: this.scene.add.image(x, y, 'swirl').setDepth(D_OVER + 0.4).setBlendMode(Phaser.BlendModes.ADD).setTint(0xff5a5a),
        };
        this.robotPortals[k] = v;
        for (const o of [v.img, v.swirl, v.glow]) {
          o.setScale(0.1);
          this.scene.tweens.add({ targets: o, scale: 1, duration: 450, ease: 'Back.easeOut' });
        }
      }
      if (!this.scene.tweens.isTweening(v.swirl)) v.swirl.setRotation(time * 3 + k).setScale(1 + Math.sin(time * 4 + k) * 0.08);
      if (!this.scene.tweens.isTweening(v.glow)) v.glow.setAlpha(0.45 + Math.sin(time * 2.4 + k) * 0.15).setScale(0.8 + Math.sin(time * 1.7 + k) * 0.05);
    });
  }

  /** Sudden death: a red mark on the floor where steel is about to land, darkening as it comes. */
  private markFall(x: number, y: number): void {
    const i = y * this.w.W + x;
    const g = this.scene.add.graphics().setDepth(D_OVER + 0.5);
    this.sdMarks.set(i, g);
    const px = wx(x);
    const py = wy(y);
    const state = { k: 0 };
    this.scene.tweens.add({
      targets: state, k: 1, duration: 750, onUpdate: () => {
        g.clear();
        g.fillStyle(0x000000, 0.2 + 0.4 * state.k).fillRect(px - T / 2, py - T / 2, T, T);
        g.lineStyle(5, 0xff3a4a, 0.5 + 0.5 * state.k).strokeRect(px - T / 2 + 4, py - T / 2 + 4, T - 8, T - 8);
        const s = (T / 2) * (1.4 - 0.4 * state.k);
        g.lineStyle(3, 0xff8a8a, 0.4 + 0.4 * state.k).strokeRect(px - s, py - s, s * 2, s * 2);
      },
    });
  }

  /** Sudden death: a block of steel drops onto its cell with a thud (whatever was there is gone). */
  private dropWall(x: number, y: number): void {
    const i = y * this.w.W + x;
    this.sdMarks.get(i)?.destroy();
    this.sdMarks.delete(i);
    const crate = this.crates.get(i);
    if (crate) {
      crate.destroy();
      this.crates.delete(i);
    }
    const q = this.quantum.get(i);
    if (q) {
      q.wall.destroy();
      q.ghost.destroy();
      this.quantum.delete(i);
    }
    const bx = wx(x);
    const by = wy(y) + T / 2;
    const img = this.scene.add.image(bx, by - 700, `wall_${this.w.info.type}_${(x * 5 + y * 3) % WALL_VARIANTS}`).setOrigin(0.5, 1).setDepth(row(y));
    this.walls.set(i, img);
    this.scene.tweens.add({
      targets: img, y: by, duration: 200, ease: 'Quad.easeIn', onComplete: () => {
        this.smoke.explode(4, bx, by - 20);
        this.sparks.explode(3, bx, by - 10);
        this.shake(0.002, 60);
      },
    });
  }

  shake(intensity: number, duration: number): void {
    if (!this.shakeEnabled) return;
    // Every view of a split screen shakes.
    for (const c of this.scene.cameras.cameras) if (c.visible) c.shake(duration, intensity);
  }

  /** The last update's dt (s). */
  private lastDt = 0;

  update(dt: number): void {
    if (this.frozen && !this.w.pauseT) this.thaw();
    this.time += dt;
    this.lastDt = dt;
    const w = this.w;
    const time = this.time;

    // Belts.
    if (this.belts.length) {
      // Arrows scroll at the belt's real speed (tiles/s -> px -> frames of 32 / BELT_FRAMES px).
      this.beltT += dt * (w.hazards.belt?.speed ?? 1) * T / (32 / BELT_FRAMES);
      const f = Math.floor(this.beltT) % BELT_FRAMES;
      for (const b of this.belts) b.setTexture(`belt_${f}`);
    }
    for (const b of this.beamImgs) b.setAlpha(0.75 + Math.sin(time * 30 + b.x) * 0.25);
    for (const p of this.padImgs) p.swirl.rotation = time * 2.5;
    if (this.caustics) {
      this.caustics.tilePositionX = time * 14;
      this.caustics.tilePositionY = Math.sin(time * 0.5) * 20;
    }

    this.syncGrowth();
    // Quantum walls.
    const q = w.hazards.quantum;
    if (q) {
      for (const [i, v] of this.quantum) {
        const g = q.groups[q.group[i]!]!;
        if (g.solid && (g.fade ?? 0) > 0) {
          // Fading out (still solid): dissolves and flickers faster and faster, so you know your cover is going.
          const f = g.fade ?? 0;
          const flick = Math.sin(time * (10 + f * 30)) * 0.12 * f;
          v.wall.setVisible(true).setAlpha(Math.max(0.2, 0.95 - f * 0.6 + flick));
          v.ghost.setVisible(true).setAlpha(f * 0.8);
        } else if (g.solid) {
          v.wall.setVisible(true).setAlpha(0.95);
          v.ghost.setVisible(false);
        } else if (g.warning) {
          v.wall.setVisible(true).setAlpha(0.15 + Math.abs(Math.sin(time * 14)) * 0.4);
          v.ghost.setVisible(true).setAlpha(1);
        } else {
          v.wall.setVisible(false);
          v.ghost.setVisible(true).setAlpha(0.4 + Math.sin(time * 3) * 0.15);
        }
      }
    }

    // Crates placed by bosses.
    if (w.info.boss) {
      for (let i = 0; i < w.tiles.length; i++) {
        if (w.tiles[i] === Tile.Soft && !this.crates.has(i)) this.addCrate(i % w.W, Math.floor(i / w.W));
      }
    }

    this.syncRobotPortals(time);
    // Portal.
    const cursed = !!w.curse && !w.curse.broken && w.portal.revealed;
    this.portalCurse.setVisible(cursed);
    // Slight, slow breathing (owner: glows slightly with a special light).
    if (cursed) this.portalCurse.setAlpha(0.55 + Math.sin(time * 2.2) * 0.15).setScale(1 + Math.sin(time * 1.6) * 0.06);
    const dead = !!w.curse?.broken && w.portal.revealed;
    this.portalCracks.setVisible(dead);
    if (dead) {
      // Destroyed: still there, dark and cracked, the cracks fading in and out like dying embers.
      this.portalImg.setVisible(true).setTexture('portal_locked').setTint(0x6a6070);
      this.portalSwirl.setVisible(false);
      this.portalCracks.setAlpha(0.75 + Math.sin(time * 1.7) * 0.2);
    } else if (w.portal.revealed) {
      this.portalImg.setVisible(true).setTexture(w.portal.open ? 'portal_open' : 'portal_locked');
      this.portalSwirl.setVisible(w.portal.open).setRotation(-time * 3).setScale(1 + Math.sin(time * 4) * 0.08);
    } else {
      // Not found yet, or a cursed portal that has been destroyed.
      this.portalImg.setVisible(false);
      this.portalSwirl.setVisible(false);
    }
    // Straight away once the robots are dead (owner), as a smooth glow over the brick rather than a blink.
    const hint = !w.portal.revealed && !w.curse?.broken && w.portal.open;
    this.portalHint.setVisible(hint);
    // Owner: more obvious. A strong pulsing glow, and the brick itself flashes cyan.
    const hintBrick = this.crates.get(w.portal.y * w.W + w.portal.x);
    if (hint) {
      const k = (Math.sin(time * 4) + 1) / 2;
      this.portalHint.setAlpha(0.35 + k * 0.45).setScale(1.6 + k * 0.35);
      if (hintBrick) {
        // The brick stays as it is; an additive cyan copy over it breathes in and out (owner: smooth).
        if (!this.hintGlow || this.hintGlow.texture.key !== hintBrick.texture.key) {
          this.hintGlow?.destroy();
          this.hintGlow = this.scene.add.image(hintBrick.x, hintBrick.y, hintBrick.texture.key, hintBrick.frame.name)
            .setOrigin(hintBrick.originX, hintBrick.originY).setBlendMode(Phaser.BlendModes.ADD).setTint(0x7ff6ff);
        }
        this.hintGlow.setVisible(hintBrick.visible).setPosition(hintBrick.x, hintBrick.y).setScale(hintBrick.scaleX, hintBrick.scaleY)
          .setDepth(hintBrick.depth + 0.01).setAlpha(0.15 + k * 0.55);
      } else this.hintGlow?.setVisible(false);
    } else this.hintGlow?.setVisible(false);

    this.syncBombs(time);
    this.syncFlames(dt);
    this.syncPickups(time);
    this.syncRobots(dt, time);
    this.syncPlayer(time);
    this.syncBoss(time);
    this.syncProjectiles(time);
    this.syncTelegraphs(time);
    this.syncBossExtras(time);
    this.syncTrains(time);
    this.syncGround(time);
    for (const [k, g] of this.airGlows.entries()) g.setAlpha(0.75 + Math.sin(time * 3 + k) * 0.25);
  }

  private syncBombs(time: number): void {
    const seen = new Set<number>();
    for (const b of this.w.bombs) {
      seen.add(b.id);
      let v = this.bombs.get(b.id);
      if (!v) {
        // A golden bomb is golden from the moment it's laid (owner), remote bombs included; a bomb colour from
        // Cosmetics only if its cadet lets the gold win (owner, 2026-12-17: the colour wins by default).
        const lk = b.owner === 'player' ? this.looks[b.by ?? 0] : null;
        const skin = lk && lk.bomb !== 'black' ? lk.bomb : null;
        const gold = b.golden && !(skin && !lk!.goldOverBomb);
        const key = b.bossVoid ? 'bomb_void' : b.kind === 'boss' ? `bomb_boss${b.bossHot ? '_hot' : ''}${b.bossRemote !== undefined ? '_remote' : ''}` : b.kind === 'remote' ? (gold ? 'bomb_golden_remote' : skin ? `bomb_remote_${skin}` : 'bomb_remote')
          : gold ? 'bomb_golden' : skin ? `bomb_normal_${skin}` : 'bomb_normal';
        const img = this.scene.add.image(0, 0, key);
        // The Inferno Core's bombs count down like a cadet's remote bomb (owner, 2026-12-19).
        const label = b.kind === 'remote' || (b.kind === 'boss' && !b.bossVoid) ? this.scene.add.text(0, 0, '2.2', { fontFamily: FONT_UI, fontSize: '20px', fontStyle: 'bold', color: '#ff2a3a', stroke: '#120004', strokeThickness: 3 }).setOrigin(0.5) : null;
        const spark = b.kind !== 'remote' ? this.scene.add.image(0, 0, 'spark').setBlendMode(Phaser.BlendModes.ADD) : null;
        // The Inferno Core's remote bombs have a detonator, no fuse: the spark is their blinking antenna light.
        const fuse = b.kind !== 'remote' && b.bossRemote === undefined ? this.scene.add.graphics() : null;
        v = { img, label, spark, fuse };
        // A black bomb (the Void Reaper's) is ringed by a pulsing violet halo, so it shows on its dark floor.
        if (b.bossVoid) v.halo = this.scene.add.image(0, 0, 'ring').setTint(0xc070ff).setBlendMode(Phaser.BlendModes.ADD);
        // An enraged Inferno Core's glows red-hot: it reaches further (owner, 2026-12-29). Drawn solid, not added on: its floor is ice.
        if (b.bossHot) v.hot = this.scene.add.image(0, 0, 'puff').setTint(0xff3a0a);
        this.bombs.set(b.id, v);
        img.setScale(0.4);
        this.scene.tweens.add({ targets: img, scale: 1, duration: 140, ease: 'Back.easeOut' });
      }
      const x = wx(b.x);
      const y = wy(b.y) - 4;
      const left = b.fuse === Infinity ? 1 : Math.max(0, b.fuse / b.maxFuse);
      const rate = b.fuse === Infinity ? 3 : 6 + (1 - left) * 22;
      const pulse = 1 + Math.sin(b.age * rate) * (b.fuse === Infinity ? 0.03 : 0.06 + (1 - left) * 0.06);
      v.img.setPosition(x, y).setDepth(row(b.y) - 30);
      if (v.halo) {
        const ph = (time * 1.6) % 1;
        v.halo.setPosition(x, y + 6).setDepth(row(b.y) - 31).setScale(0.75 + ph * 0.7).setAlpha(0.95 * (1 - ph));
      }
      v.hot?.setPosition(x, y + 6).setDepth(row(b.y) - 31).setScale(2 + Math.sin(time * 7 + b.id) * 0.22).setAlpha(0.72 + Math.sin(time * 7 + b.id) * 0.2);
      if (v.img.scale >= 0.99 || !this.scene.tweens.isTweening(v.img)) v.img.setScale(pulse);
      if (b.fuse !== Infinity && left < 0.3 && Math.floor(time * 16) % 2 === 0) {
        v.img.setTint(0xff6060);
        v.img.setTintMode(Phaser.TintModes.MULTIPLY);
      } else v.img.clearTint();
      if (v.label) v.label.setPosition(x, y + 4).setDepth(row(b.y) - 29).setText(b.fuse === Infinity ? '2.2' : (Math.max(0, b.fuse)).toFixed(1));
      if (v.spark && !v.fuse) {
        const armed = b.bossRemote !== undefined && this.w.time >= b.bossRemote;
        const on = armed ? Math.floor(time * 10) % 2 === 0 : Math.floor(time * 3) % 2 === 0;
        v.spark.setPosition(x + 24 * v.img.scale, y + (T * 0.06 - 47) * v.img.scale).setDepth(row(b.y) - 29).setTint(0xff3a4a).setScale(on ? 0.9 : 0.45).setAlpha(on ? 1 : 0.5);
      }
      if (v.spark && v.fuse) {
        // A real fuse: a curled cord from the collar that burns down to nothing as the timer runs out (owner).
        const s = v.img.scale;
        const r = 31;
        const fx = x;
        const fy = y + (T * 0.06 - r - 6) * s;
        const len = 1;
        const u = b.fuse === Infinity ? 1 : left;
        const pt = (k: number) => {
          // Cubic curve: up, then curling over to the right.
          const q = 1 - k;
          const p0 = [0, 0], p1 = [2, -22], p2 = [22, -34], p3 = [34, -20];
          return [
            (q * q * q * p0[0]! + 3 * q * q * k * p1[0]! + 3 * q * k * k * p2[0]! + k * k * k * p3[0]!) * len * s,
            (q * q * q * p0[1]! + 3 * q * q * k * p1[1]! + 3 * q * k * k * p2[1]! + k * k * k * p3[1]!) * len * s,
          ] as const;
        };
        const g = v.fuse;
        g.clear().setDepth(row(b.y) - 29.5);
        const pts: (readonly [number, number])[] = [];
        const n = 14;
        for (let i = 0; i <= n; i++) pts.push(pt((i / n) * u));
        const stroke = (width: number, color: number) => {
          g.lineStyle(width, color, 1);
          g.beginPath();
          g.moveTo(fx + pts[0]![0], fy + pts[0]![1]);
          for (const [px, py] of pts) g.lineTo(fx + px, fy + py);
          g.strokePath();
        };
        if (u > 0.02) {
          stroke(7 * s, 0x0b0d1c);
          stroke(4 * s, 0xb38a5a);
          stroke(1.5 * s, 0xe8c99a);
        }
        const tip = pts[pts.length - 1]!;
        // Charred, glowing end.
        g.fillStyle(0xff7a1a, 1).fillCircle(fx + tip[0], fy + tip[1], 3.5 * s);
        v.spark.setPosition(fx + tip[0] + Math.sin(time * 40) * 1.5, fy + tip[1]).setDepth(row(b.y) - 28)
          .setScale(0.55 + Math.random() * 0.55).setAngle(Math.random() * 360);
      }
    }
    for (const [id, v] of this.bombs) {
      if (seen.has(id)) continue;
      v.img.destroy();
      v.halo?.destroy();
      v.hot?.destroy();
      v.label?.destroy();
      v.spark?.destroy();
      v.fuse?.destroy();
      this.bombs.delete(id);
    }
  }

  private syncFlames(dt: number): void {
    void dt;
    const seen = new Set<number>();
    for (const ex of this.w.explosions) {
      seen.add(ex.id);
      let v = this.flames.get(ex.id);
      if (!v) v = this.makeFlame(ex);
      const age = ex.life - ex.t;
      const frame = Math.floor(age * 22) % FLAME_FRAMES;
      for (const f of v.imgs) {
        const appear = Phaser.Math.Clamp((age - f.dist * v.per) / 0.045, 0, 1);
        const vanish = Phaser.Math.Clamp(ex.t / 0.15, 0, 1);
        const s = appear * (0.55 + vanish * 0.45);
        f.img.setTexture(`flame_${v.col}_${f.part}_${frame}`);
        if (f.part === 'c') f.img.setScale(s * (1 + Math.sin(age * 40) * 0.05));
        else f.img.setScale(f.sx, s);
        f.img.setAlpha(appear);
        f.glow.setAlpha(appear * vanish * 0.55).setScale(1.6 * s);
      }
    }
    for (const [id, v] of this.flames) {
      if (seen.has(id)) continue;
      for (const f of v.imgs) {
        f.img.destroy();
        f.glow.destroy();
      }
      this.flames.delete(id);
    }
  }

  private makeFlame(ex: Explosion): FlameView {
    const col = flameColor(ex, ex.owner === 'player' ? this.looks[ex.by ?? 0] : null);
    // The flames shoot out quicker than they used to (owner): 12 ms a cell, and however long an arm is (a golden
    // bomb's runs to the walls) it is all alight within 0.15 s, well inside the 0.45 s the flames burn.
    const reach = ex.cells.reduce((m, c) => Math.max(m, c.dist), 1);
    const v: FlameView = { imgs: [], col, per: Math.min(0.012, 0.15 / reach) };
    for (const c of ex.cells) {
      const part = c.part === 'c' ? 'c' : c.end ? 'tip' : 'arm';
      // A diagonal beam (the Solar Tyrant's nova): turned its way and stretched to reach the next cell's corner.
      const ang = c.ang ?? (c.dir === -1 ? 0 : [-90, 0, 90, 180][c.dir]!);
      const sx = c.ang !== undefined && c.ang % 90 !== 0 && part !== 'c' ? Math.SQRT2 : 1;
      const x = wx(c.x);
      const y = wy(c.y) - 6;
      const img = this.scene.add.image(x, y, `flame_${col}_${part}_0`).setAngle(ang).setScale(sx, 1).setDepth(row(c.y) - 20);
      const glow = this.scene.add.image(x, y, 'puff').setBlendMode(Phaser.BlendModes.ADD).setDepth(row(c.y) - 19).setTint(FLAME_GLOW[col]);
      v.imgs.push({ img, glow, dist: c.dist, part, sx });
    }
    this.flames.set(ex.id, v);
    return v;
  }

  /**
   * Pickups. Power-ups (owner, 2026-12-17): the classic square panel showing what it is, popping up out of its brick
   * or wreck and then lying still on its tile (no bobbing, spinning or pulsing). Scraps: their size shows their worth,
   * the look within a size is random (owner), and they bob a little.
   */
  private syncPickups(time: number): void {
    const seen = new Set<number>();
    for (const pk of this.w.pickups) {
      seen.add(pk.id);
      const art = this.pickupArt(pk);
      let img = this.pickups.get(pk.id);
      if (!img) {
        img = this.scene.add.image(0, 0, art ? panelKey(art) : `scrap_${pk.tier ?? (pk.kind === 'goldBig' ? 2 : 0)}_${(pk.id * 7) % 3}`);
        this.pickups.set(pk.id, img);
        if (art) this.pickupIcons.set(pk.id, this.scene.add.image(0, 0, 'shadow_blob'));
      }
      const pop = Math.min(1, pk.age / 0.25);
      let hop = pk.age < 0.4 ? -Math.sin((pk.age / 0.4) * Math.PI) * 30 : 0;
      // Scraps (and a second Survival drop) burst out of a wreck in an arc onto their tiles (owner).
      let px = pk.x;
      let py = pk.y;
      let spin = 0;
      const flight = pk.flight ?? SCRAP_BURST;
      if (pk.fromX !== undefined && pk.fromY !== undefined && pk.age < flight && !pk.homing) {
        const k = pk.age / flight;
        const e = 1 - (1 - k) * (1 - k);
        px = pk.fromX + (pk.x - pk.fromX) * e;
        py = pk.fromY + (pk.y - pk.fromY) * e;
        // A long flight (a Battle cadet's power-ups scattering over the arena) arcs no higher than a few tiles.
        hop = -Math.sin(k * Math.PI) * Math.min(T * 3, 40 + Math.hypot(pk.x - pk.fromX, pk.y - pk.fromY) * 30);
        spin = k * Math.PI * 2 * (pk.id % 2 ? 1 : -1);
      }
      if (art) {
        // What it is can be settled a moment after it appears (the hidden upgrade, when its reveal is handled).
        if (img.texture.key !== panelKey(art)) img.setTexture(panelKey(art));
        // Out of its brick with a little overshoot, then still.
        const back = pop < 1 ? 1 + 2.70158 * (pop - 1) ** 3 + 1.70158 * (pop - 1) ** 2 : 1;
        img.setPosition(wx(px), wy(py) + hop - 8).setDepth(row(pk.y) - 25).setScale(PICKUP_PANEL * back).setRotation(spin);
        this.pickupIcons.get(pk.id)?.setPosition(wx(px), wy(py) + 30).setDepth(row(pk.y) - 25.5)
          .setScale(PICKUP_PANEL * 1.5 * pop, PICKUP_PANEL * 1.2 * pop).setAlpha(0.55 * pop);
        continue;
      }
      const bob = Math.sin(time * 4 + pk.id) * 3;
      img.setPosition(wx(px), wy(py) + hop + bob).setDepth(row(pk.y) - 25).setScale(pop * 0.85).setRotation(spin);
    }
    for (const [id, img] of this.pickups) {
      if (seen.has(id)) continue;
      img.destroy();
      this.pickups.delete(id);
      this.pickupIcons.get(id)?.destroy();
      this.pickupIcons.delete(id);
    }
  }

  /** A pickup's power-up picture: the level's hidden upgrade (scraps once everything is maxed), a boss special, a Battle or Survival power-up; null for scraps. */
  private pickupArt(pk: Pickup): PowerArt | null {
    if (pk.kind === 'upgrade') return pk.upgrade ?? 'scraps';
    if (pk.kind === 'special') return this.w.info.reward ?? 'scraps';
    if (pk.kind === 'power' && pk.power) return WorldView.powerArt(pk.power);
    return null;
  }

  private syncRobots(dt: number, time: number): void {
    const w = this.w;
    for (const r of w.robots) {
      if (r.state === 'dying') continue;
      let rig = this.robots.get(r.id);
      if (!rig) {
        rig = new RobotRig(this.scene, r.kind);
        rig.base = 1.12;
        this.robots.set(r.id, rig);
        if (r.minion) {
          rig.root.setScale(0.2);
          this.scene.tweens.add({ targets: rig.root, scale: 1, duration: 300, ease: 'Back.easeOut' });
        }
      }
      const x = wx(r.x);
      const y = wy(r.y) + FEET;
      rig.root.setPosition(x, y).setDepth(row(r.y) - 12 + (r.y % 1) * 0);
      const near = nearestPlayer(w, r.x, r.y);
      const pdx = near.x - r.x;
      const pdy = near.y - r.y;
      const len = Math.hypot(pdx, pdy) || 1;
      const inBrick = w.tiles[Math.round(r.y) * w.W + Math.round(r.x)] === Tile.Soft;
      rig.update(r, time, inBrick, { x: pdx / len, y: pdy / len });
      this.updateLaser(r);
      this.updateHook(r, time);
      this.updateHpBar(r, x, y);
    }
    for (const [id, g] of this.hooks) {
      if (w.robots.some((r) => r.id === id && r.state !== 'dying')) continue;
      g.destroy();
      this.hooks.delete(id);
    }
    for (const [id, rig] of this.robots) {
      if (w.robots.some((r) => r.id === id && r.state !== 'dying')) continue;
      // Removed without a death event (e.g. boss minions cleared): break apart anyway.
      this.robots.delete(id);
      rig.startDeath();
      this.dyingRobots.push(rig);
    }
    this.dyingRobots = this.dyingRobots.filter((rig) => {
      const alive = rig.updateDeath(dt, () => {
        this.sparks.explode(14, rig.root.x, rig.root.y - 30);
        this.embers.explode(6, rig.root.x, rig.root.y - 30);
        this.smoke.explode(4, rig.root.x, rig.root.y - 20);
        const flash = this.scene.add.image(rig.root.x, rig.root.y - 30, 'puff').setBlendMode(Phaser.BlendModes.ADD).setDepth(9300).setTint(0xffd08a).setScale(1.2);
        this.scene.tweens.add({ targets: flash, scale: 2.6, alpha: 0, duration: 220, onComplete: () => flash.destroy() });
      });
      if (!alive) rig.destroy();
      return alive;
    });
    // Back from the spirit realm: its last void bots stay there (frozen mid-flash they looked like more cadets).
    if (this.dropWrecks) {
      for (const rig of this.dyingRobots) rig.destroy();
      this.dyingRobots = [];
      this.dropWrecks = false;
    }
    for (const [id, imgs] of this.laserBeams) {
      if (w.robots.some((r) => r.id === id && (r.state === 'fire' || r.state === 'charge'))) continue;
      for (const i of imgs) i.destroy();
      this.laserBeams.delete(id);
    }
  }

  private updateHook(r: Robot, time: number): void {
    let g = this.hooks.get(r.id);
    if (r.state !== 'aim' && r.state !== 'hook') {
      g?.clear();
      return;
    }
    if (!g) {
      g = this.scene.add.graphics();
      this.hooks.set(r.id, g);
    }
    g.clear();
    const dx = DX[r.dir]!;
    const dy = DY[r.dir]!;
    const sx = wx(Math.round(r.x));
    const sy = wy(Math.round(r.y)) - 34;
    g.setDepth(row(r.y) + (dy > 0 ? 7 : 5));
    if (r.state === 'aim') {
      // Charging: a thin, continuous yellow aim line out to its reach (owner: like the laser bot's), stopped by walls,
      // bricks and bombs, brightening as it's about to throw.
      const k = 1 - r.timer / (r.stateTotal || 0.8);
      let n = 0;
      const cx = Math.round(r.x);
      const cy = Math.round(r.y);
      for (let s = 1; s <= (r.hookMax ?? 4); s++) {
        const x = cx + dx * s;
        const y = cy + dy * s;
        const t = this.w.tiles[y * this.w.W + x];
        if (t === undefined || t === Tile.Hard || t === Tile.Border || t === Tile.Soft || t === Tile.Emitter || (t === Tile.Quantum && this.w.qSolid[y * this.w.W + x])) break;
        if (this.w.bombs.some((b) => Math.round(b.x) === x && Math.round(b.y) === y)) break;
        n = s;
      }
      const len = (n + 0.4) * T;
      g.lineStyle(6, 0xffd23a, 0.25 + 0.45 * k).lineBetween(sx + dx * 30, sy + dy * 30, sx + dx * len, sy + dy * len);
      g.lineStyle(2, 0xfff6c0, 0.4 + 0.5 * k).lineBetween(sx + dx * 30, sy + dy * 30, sx + dx * len, sy + dy * len);
      void time;
      return;
    }
    // The chain: dark links from the robot to the claw.
    const len = Math.max(0, r.hookLen ?? 0) * T;
    const ex = sx + dx * len;
    const ey = sy + dy * len;
    g.lineStyle(14, 0x14182c, 0.95).lineBetween(sx, sy, ex, ey);
    for (let d = 16; d < len - 16; d += 22) {
      g.fillStyle(0x14182c, 1).fillCircle(sx + dx * d, sy + dy * d, 12);
      g.fillStyle(0xb8c2d6, 1).fillCircle(sx + dx * d, sy + dy * d, 9);
      g.fillStyle(0x4a5268, 1).fillCircle(sx + dx * d, sy + dy * d, 4);
    }
    // The claw: two hooked prongs facing along the throw, closed once it has caught you.
    const a = Math.atan2(dy, dx);
    const spread = r.hookHit ? 0.35 : 0.85;
    g.fillStyle(0xffd23a, 1).fillCircle(ex, ey, 22);
    g.lineStyle(4, 0x14182c, 1).strokeCircle(ex, ey, 22);
    for (const s of [-1, 1]) {
      const b = a + s * spread;
      const mx = ex + Math.cos(b) * 42;
      const my = ey + Math.sin(b) * 42;
      const tx = mx + Math.cos(a - s * 0.9) * 26;
      const ty = my + Math.sin(a - s * 0.9) * 26;
      g.lineStyle(18, 0x14182c, 1).beginPath().moveTo(ex, ey).lineTo(mx, my).lineTo(tx, ty).strokePath();
      g.lineStyle(11, 0xdfe6f0, 1).beginPath().moveTo(ex, ey).lineTo(mx, my).lineTo(tx, ty).strokePath();
    }
  }

  private updateLaser(r: Robot): void {
    const old = this.laserBeams.get(r.id);
    if (r.state !== 'fire' && r.state !== 'charge') {
      if (old) {
        for (const i of old) i.destroy();
        this.laserBeams.delete(r.id);
      }
      return;
    }
    if (old) for (const i of old) i.destroy();
    const imgs: Img[] = [];
    const horiz = r.dir === 1 || r.dir === 3;
    if (r.state === 'fire' && r.beam) {
      for (const c of r.beam) {
        imgs.push(this.scene.add.image(wx(c.x), wy(c.y) - 30, 'beam_red').setAngle(horiz ? 0 : 90).setBlendMode(Phaser.BlendModes.ADD).setDepth(row(c.y) + 6).setScale(1, 1.3));
      }
    } else {
      // Aim line while charging: the very cells the shot will cover if it went off now (robots.ts beamCells), so the
      // outline and the beam always match (owner, 2026-12-18: the line stopped 2 tiles short of the beam).
      for (const { x, y } of beamCells(this.w, r, r.dir)) {
        imgs.push(this.scene.add.image(wx(x), wy(y) - 30, 'beam_red').setAngle(horiz ? 0 : 90).setBlendMode(Phaser.BlendModes.ADD).setDepth(row(y) + 6).setScale(1, 0.18).setAlpha(0.6));
      }
    }
    this.laserBeams.set(r.id, imgs);
  }

  private updateHpBar(r: Robot, x: number, y: number): void {
    let g = this.hpBars.get(r.id);
    if (r.hp >= r.maxHp) {
      g?.setVisible(false);
      return;
    }
    if (!g) {
      g = this.scene.add.graphics();
      this.hpBars.set(r.id, g);
    }
    g.setVisible(true).setDepth(9700);
    g.clear();
    const bw = 54;
    g.fillStyle(0x060a1c, 0.85);
    g.fillRoundedRect(x - bw / 2 - 2, y - 104, bw + 4, 10, 4);
    g.fillStyle(0xff4a5a, 1);
    g.fillRoundedRect(x - bw / 2, y - 102, bw * (r.hp / r.maxHp), 6, 3);
  }

  /** A rig for another cadet (co-op, Battle, Survival), in its player's suit. */
  private addCadet(id: number): void {
    const rig = new CadetRig(this.scene, cadetPrefix(this.colors[id] ?? id));
    rig.base = 1.18;
    this.cadets[id] = rig;
  }

  /**
   * Online: how far each cadet is drawn off where the game has it (tiles), after a roll back moved it: the jump is
   * taken up here and fades out over a few frames, so a correction is a quick glide, not a jump (choice, 2026-12-18).
   */
  private eased = new Map<number, { x: number; y: number }>();
  /** A correction's glide: most of it gone in 60 ms. */
  private static readonly EASE_MS = 60;

  /** A roll back moved cadet `id` by (dx, dy) tiles: draw it where it was, gliding over. Big jumps (a pad) don't. */
  nudge(id: number, dx: number, dy: number): void {
    if (Math.abs(dx) + Math.abs(dy) > 1.5) return;
    const e = this.eased.get(id) ?? { x: 0, y: 0 };
    e.x -= dx;
    e.y -= dy;
    // Never drawn more than a tile from where it is.
    e.x = Math.max(-1, Math.min(1, e.x));
    e.y = Math.max(-1, Math.min(1, e.y));
    this.eased.set(id, e);
  }

  /** Online: seats whose players' PCs can't be heard just now (their cadets wait for them). */
  away: ReadonlySet<number> = new Set();

  private syncPlayer(time: number): void {
    const many = this.w.players.length > 1;
    const fade = Math.exp(-(this.lastDt * 1000) / WorldView.EASE_MS);
    for (const p of this.w.players) {
      if (!this.cadets[p.id]) this.addCadet(p.id);
      const rig = this.cadets[p.id]!;
      const px = this.playerPx(p.id);
      const e = this.eased.get(p.id);
      if (e) {
        e.x *= fade;
        e.y *= fade;
        if (Math.abs(e.x) + Math.abs(e.y) < 0.002) this.eased.delete(p.id);
      }
      const x = px.x + (e?.x ?? 0) * T;
      const y = px.y + (e?.y ?? 0) * T;
      // Carried on the Leviathan's horns: drawn in front of it.
      const bs = this.w.boss;
      const carried = !!bs && !bs.dead && bs.action === 'dash' && bs.mem?.carry === p.id + 1;
      // Carried on a charge: in front of the boss, except charging away from us (up), when the cadet is held at its far
      // side, behind it.
      const behind = carried && bs.dashDir === 0;
      rig.root.setPosition(x, y).setDepth(carried ? row(bs.y + half(bs) - 0.5) + (behind ? -12 : 2) : row(p.y) - 11);
      const downed = p.downed === true;
      // Fallen into a Nano Hive's trench (owner, 2026-12-20): it sits down in it like in a bath tub, side on, arms up a
      // little, and climbs back out once it closes; both ways eased (rig.sitInTub).
      const fk = this.fallK.get(p.id) ?? 0;
      const tub = p.fallen !== undefined && !p.dead ? Math.min(1, fk + this.lastDt / 0.4) : Math.max(0, fk - this.lastDt / 0.45);
      this.fallK.set(p.id, tub);
      // Cut down by the Void Reaper (owner, 2026-12-23): it powers down as in that death, then is in the spirit realm.
      const cutT = p.dead ? -1 : reapedFor(this.w);
      rig.update({
        dir: p.facing, moving: p.moving, anim: p.anim, kick: p.kickT, flash: p.flash, ghost: !!p.phasing, dead: (p.dead && !downed) || cutT >= 0,
        deadT: cutT >= 0 ? cutT : p.deadT, deathKind: cutT >= 0 ? 'shutdown' : p.deathKind, won: p.won, wonT: p.wonT, time, downed, ...(tub > 0 ? { tub: tub * tub * (3 - 2 * tub) } : {}),
      });
      if (tub > 0) rig.root.setPosition(x, y + 14 * tub * tub * (3 - 2 * tub));
      if (p.won && p.wonT < 0.05) this.ring(x, y - 40, 0x7ff6ff, 120);
      const h = (this.heads[p.id] ??= { bar: null, hp: -1, hitT: 0, tag: null, down: null, sparkT: 0, skull: null, ring: null });
      this.syncHeadBar(x, y, time, p, h);
      this.syncDowned(x, y, time, p, h);
      this.syncBattleMarks(x, y, time, p, h);
      this.syncAirPointer(x, y, time, p, h);
      // With several cadets, each has its player's tag over its head in its suit's colour.
      if (many) {
        if (!h.tag) {
          const col = CADET_COLORS[this.colors[p.id] ?? p.id]!.plate;
          h.tag = this.scene.add.text(0, 0, this.labels?.[p.id] ?? `P${p.id + 1}`, { fontFamily: FONT_UI, fontSize: '44px', fontStyle: 'bold', color: `rgb(${col[0]},${col[1]},${col[2]})`, stroke: '#060a1c', strokeThickness: 6 })
            .setOrigin(0.5, 1).setDepth(9601);
        }
        // Online, a player whose PC can't be heard just now: their cadet stands waiting for them, and says so.
        const away = this.away.has(p.id);
        if (h.tag.getData('away') !== away) {
          const name = this.labels?.[p.id] ?? `P${p.id + 1}`;
          h.tag.setText(away ? `${name} (NO SIGNAL)` : name).setAlpha(away ? 0.6 : 1).setData('away', away);
        }
        // Kept below the top edge, so a cadet on the first row still shows its tag.
        h.tag.setPosition(x, Math.max(T * 0.72, downed ? y - 216 : y - 196)).setVisible((!p.dead || downed) && !p.won);
      }
    }
  }

  /**
   * Water: a person's cadet down to half its air gets an arrow by it pointing at the nearest air bubble (choice,
   * 2026-12-17: the owner ran out of air with none in sight, and on a wide arena it may well be off the screen); red
   * below a quarter. Bots find their own way.
   */
  private syncAirPointer(x: number, y: number, time: number, p: Player, h: { air?: Phaser.GameObjects.Graphics }): void {
    const water = this.w.hazards.water;
    const pockets = water?.pockets ?? [];
    const f = water ? oxygenOf(this.w, p) / water.total : 1;
    const show = !!water && pockets.length > 0 && !p.bot && !p.dead && !p.won && f < 0.5 && !inAirAt(this.w, Math.round(p.x), Math.round(p.y));
    if (!show) {
      h.air?.setVisible(false);
      return;
    }
    h.air ??= this.scene.add.graphics().setDepth(9603);
    let best = pockets[0]!;
    let bd = Infinity;
    for (const a of pockets) {
      const d = Math.hypot(a.x + (a.w - 1) / 2 - p.x, a.y + (a.h - 1) / 2 - p.y);
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    const ang = Math.atan2(best.y + (best.h - 1) / 2 - p.y, best.x + (best.w - 1) / 2 - p.x);
    const cx = x;
    const cy = y - 70;
    // A dart (a long arrowhead with a notch at its back), so it can only be read one way.
    const r = 108 + Math.sin(time * 6) * 7;
    const at = (d: number, off = 0) => ({ x: cx + Math.cos(ang + off) * d, y: cy + Math.sin(ang + off) * d });
    const tip = at(r + 78);
    const notch = at(r + 22);
    const a = at(r, 0.26);
    const b = at(r, -0.26);
    const color = f < 0.25 ? 0xff5a6a : 0x7ff6ff;
    const g = h.air.clear().setVisible(true);
    const dart = [tip, a, notch, b].map((q) => new Phaser.Math.Vector2(q.x, q.y));
    g.lineStyle(10, 0x060a1c, 0.75).strokePoints(dart, true, true);
    g.fillStyle(color, 0.85 + Math.sin(time * 6) * 0.15);
    g.fillTriangle(tip.x, tip.y, a.x, a.y, notch.x, notch.y);
    g.fillTriangle(tip.x, tip.y, notch.x, notch.y, b.x, b.y);
  }

  /** Battle: the team ring at a cadet's feet, and the curse's skull bobbing over its head. */
  private syncBattleMarks(x: number, y: number, time: number, p: Player, h: { skull: Phaser.GameObjects.Image | null; ring: Phaser.GameObjects.Graphics | null }): void {
    const team = this.teamColors?.[p.id] ?? null;
    if (team !== null) {
      if (!h.ring) h.ring = this.scene.add.graphics();
      h.ring.clear().setDepth(row(p.y) - 11.5).setVisible(!p.dead);
      h.ring.lineStyle(7, team, 0.85).strokeEllipse(x, y - 6, 92, 34);
      h.ring.lineStyle(3, 0xffffff, 0.35).strokeEllipse(x, y - 6, 92, 34);
    }
    if (p.curse && !p.dead) {
      if (!h.skull) h.skull = this.scene.add.image(0, 0, 'icon_curse').setDepth(9602);
      const left = p.curseT ?? 0;
      const blink = left < 3 && Math.floor(time * 8) % 2 === 0;
      h.skull.setVisible(!blink).setPosition(x, y - 250 + Math.sin(time * 4) * 8).setScale(1.25 + Math.sin(time * 9) * 0.06);
    } else h.skull?.setVisible(false);
  }

  /** A power-up's picture: Battle's basic ones are the Gear Shop's upgrades (bombs, range, speed). */
  static powerArt(power: PowerId): PowerArt {
    if (isUpgradePower(power)) return power.slice(3) as PowerArt;
    if (power === 'bomb') return 'bombs';
    if (power === 'flame') return 'range';
    return power;
  }

  /**
   * What a power-up is called when it is picked up. `levels`: what a Survival upgrade added, or the level a Survival
   * special is at now (each levels by itself).
   */
  static powerName(power: PowerId, levels?: number): string {
    if (isUpgradePower(power)) {
      const names = { damage: 'DAMAGE', hp: 'MAX HP', range: 'RANGE', speed: 'SPEED', bombs: 'BOMBS' } as const;
      const n = levels ?? 1;
      return n > 0 ? `+${n} ${names[power.slice(3) as keyof typeof names]}` : 'MAXED OUT';
    }
    if (power === 'bomb') return '+1 BOMB';
    if (power === 'flame') return 'FLAME UP';
    if (power === 'speed') return 'SPEED UP';
    if (power === 'curse') return 'CURSED!';
    return `${SPECIALS[power].name.toUpperCase()}${levels ? ` LV ${levels}` : ''}`;
  }

  /**
   * Over a downed cadet: a medic cross in a ring that fills cyan as a teammate revives it, inside a red ring that runs
   * down to the bleed-out (campaign; Survival has none). Now and then a spark jumps off the wreck.
   */
  private syncDowned(x: number, y: number, time: number, p: Player, h: { down: Phaser.GameObjects.Graphics | null; sparkT: number }): void {
    if (!h.down) h.down = this.scene.add.graphics().setDepth(9600);
    const g = h.down.clear();
    if (!p.downed) return;
    const cx = x;
    const cy = y - 158;
    const R = 40;
    const bleed = Number.isFinite(p.bleed ?? Infinity) ? Math.max(0, (p.bleed ?? 0) / BLEED_OUT) : null;
    const rev = Math.min(1, (p.revive ?? 0) / REVIVE_TIME);
    // The last 3 seconds blink.
    const urgent = bleed !== null && (p.bleed ?? 0) < 3 && rev === 0 && Math.floor(time * 8) % 2 === 0;
    g.fillStyle(0x060a1c, 0.8).fillCircle(cx, cy, R + 10);
    if (bleed !== null) {
      g.lineStyle(8, 0x3a0c14, 0.9).strokeCircle(cx, cy, R + 4);
      g.lineStyle(8, urgent ? 0xffffff : 0xff3a4a, 1);
      g.beginPath().arc(cx, cy, R + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * bleed, false).strokePath();
    }
    if (rev > 0) {
      g.fillStyle(0x3ee8ff, 0.9);
      g.slice(cx, cy, R - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rev, false).fillPath();
    }
    const pulse = rev > 0 ? 1 : 0.75 + Math.sin(time * 5) * 0.25;
    g.fillStyle(rev > 0 ? 0xffffff : 0x7ff6ff, pulse);
    g.fillRect(cx - 7, cy - 22, 14, 44).fillRect(cx - 22, cy - 7, 44, 14);
    h.sparkT -= 1 / 60;
    if (h.sparkT <= 0) {
      h.sparkT = 0.5 + Math.random() * 1.4;
      this.sparks.explode(2 + Math.floor(Math.random() * 3), x + (Math.random() - 0.5) * 30, y - 40 - Math.random() * 30);
    }
  }

  private syncHeadBar(x: number, y: number, time: number, p: Player, h: { bar: Phaser.GameObjects.Graphics | null; hp: number; hitT: number }): void {
    if (!h.bar) h.bar = this.scene.add.graphics();
    const g = h.bar.clear();
    if (h.hp >= 0 && p.hp < h.hp) h.hitT = 0.9;
    h.hp = p.hp;
    h.hitT = Math.max(0, h.hitT - 1 / 60);
    if (p.dead || p.won || p.hp >= p.maxHp) return;
    const hit = h.hitT;
    const flash = hit > 0 && Math.floor(time * 16) % 2 === 0;
    const alpha = hit > 0 ? 1 : 0.42;
    const bw = 76;
    const bh = 10;
    const bx = x - bw / 2;
    const by = y - 172;
    const frac = Math.max(0, p.hp / p.maxHp);
    g.setDepth(9600);
    g.fillStyle(0x060a1c, 0.85 * alpha).fillRoundedRect(bx - 3, by - 3, bw + 6, bh + 6, 5);
    const col = flash ? 0xffffff : frac > 0.5 ? 0x5dff6a : frac > 0.25 ? 0xffc93c : 0xff4a5a;
    g.fillStyle(col, alpha).fillRoundedRect(bx, by, Math.max(4, bw * frac), bh, 4);
    g.lineStyle(1.5, 0xffffff, 0.35 * alpha).strokeRoundedRect(bx - 3, by - 3, bw + 6, bh + 6, 5);
  }

  private syncBoss(time: number): void {
    const b = this.w.boss;
    // Its death (owner, 2026-12-18): lights, blasts, beams and arcs by its death clock; the rig goes at the end.
    if (b?.dead && this.boss && !this.bossGone) {
      this.deathShow ??= new BossDeath({
        scene: this.scene, sparks: this.sparks, embers: this.embers, smoke: this.smoke,
        ring: (x, y, c, s) => this.ring(x, y, c, s), shake: (i, d) => this.shake(i, d), bolt: (a, bb, c, d, col) => this.bolt(a, bb, c, d, col),
        wx, wy,
      }, b);
      if (this.deathShow.update(b.timer)) {
        this.boss.destroy();
        this.boss = null;
        this.bossGone = true;
      }
    } else if (this.deathShow && b && !b.dead && !this.bossGone) {
      // A rollback took the killing blow back.
      this.deathShow.destroy();
      this.deathShow = null;
    }
    if (!b || !this.boss || this.bossGone) {
      this.bossFloor?.clear();
      this.bossMarks?.clear();
      return;
    }
    if (!this.bossFloor) this.bossFloor = this.scene.add.graphics().setDepth(D_OVER + 0.6);
    if (!this.bossMarks) this.bossMarks = this.scene.add.graphics().setDepth(9250);
    const g = this.bossFloor.clear();
    const m = this.bossMarks.clear();
    // Each body it has (the Hydra Array's three bots once it splits), sized as it is (the 4x4 bosses).
    for (const q of b.bodies ? b.bodies.filter((o) => !o.dead) : b.visible && !b.dead ? [b] : []) {
      // Cells it covers (the same test the flames use).
      const h = half(q);
      const xs: number[] = [];
      const ys: number[] = [];
      for (let x = Math.floor(q.x) - 3; x <= Math.ceil(q.x) + 3; x++) if (Math.abs(x - q.x) < h) xs.push(x);
      for (let y = Math.floor(q.y) - 3; y <= Math.ceil(q.y) + 3; y++) if (Math.abs(y - q.y) < h) ys.push(y);
      if (xs.length && ys.length) {
        const x0 = wx(xs[0]!) - T / 2;
        const y0 = wy(ys[0]!) - T / 2;
        const w = xs.length * T;
        const h = ys.length * T;
        const a = 0.55 + Math.sin(time * 5) * 0.25;
        g.fillStyle(0xff3fa4, 0.22).fillRect(x0, y0, w, h);
        g.lineStyle(4, 0xff3fa4, 0.9).strokeRect(x0 + 2, y0 + 2, w - 4, h - 4);
        // Corner brackets drawn over the boss, so the squares it occupies stay readable.
        const L = 26;
        m.lineStyle(7, 0x1a0010, 0.8);
        const corners = (lw: number, col: number, al: number) => {
          m.lineStyle(lw, col, al);
          for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x0 + w, y0, -1, 1], [x0, y0 + h, 1, -1], [x0 + w, y0 + h, -1, -1]] as const) {
            m.beginPath();
            m.moveTo(cx + sx * L, cy);
            m.lineTo(cx, cy);
            m.lineTo(cx, cy + sy * L);
            m.strokePath();
          }
        };
        corners(9, 0x1a0010, 0.7);
        corners(5, 0xff3fa4, a + 0.2);
      }
    }
    // Drawn by its bottom row (the 4x4 bosses reach two rows below their middle).
    this.boss.root.setPosition(wx(b.x), wy(b.y) + T * 0.55).setDepth(row(b.y + half(b) - 0.5) - 5);
    if (b.dead) {
      // Dying: thrashing and strobing white through the throes; its own collapse plays in the last stretch.
      const throes = DEATH_SHOW.end - DEATH_SHOW.collapse;
      this.boss.update({ ...b, timer: Math.max(0, b.timer - throes), flash: Math.random() < 0.14 ? 0.1 : 0 }, this.w, time);
      const k = Math.min(1, b.timer / DEATH_SHOW.end);
      const j = 3 + k * 11;
      this.boss.root.x += (Math.random() - 0.5) * 2 * j;
      this.boss.root.y += (Math.random() - 0.5) * j;
      if (!LOOKS[b.kind]) this.boss.root.alpha = 1 - k * 0.5;
    } else this.boss.update(b, this.w, time);
  }

  /**
   * What the redesigned bosses leave in the world (owner, 2026-12-18): the Inferno Core's armed remote bombs show
   * the lines they watch; the Sludge Titan's trail is drawn as the toxic levels' pools; goo on a cadet drips.
   */
  private syncBossExtras(time: number): void {
    const w = this.w;
    this.syncTrench(time);
    this.syncRealm(time);
    this.syncParts(time);
    // Remote bombs: once armed, their blast lines pulse red (step in and they go off).
    const g = (this.remoteG ??= this.scene.add.graphics().setDepth(D_OVER + 0.75));
    g.clear();
    for (const b of w.bombs) {
      if (b.bossRemote === undefined || b.fuse <= 0) continue;
      const armed = w.time >= b.bossRemote;
      const a = armed ? 0.2 + 0.14 * Math.abs(Math.sin(time * 7 + b.id)) : 0.08;
      for (const c of bombReach(w, b)) {
        if (c.x === b.x && c.y === b.y) continue;
        g.fillStyle(0xff1a2e, a).fillRect(wx(c.x) - T * 0.42, wy(c.y) - T * 0.42, T * 0.84, T * 0.84);
        g.lineStyle(3, 0xff1a2e, a * 2).strokeRect(wx(c.x) - T * 0.42, wy(c.y) - T * 0.42, T * 0.84, T * 0.84);
      }
      if (armed) g.lineStyle(4, 0xff4a5a, 0.5 + 0.4 * Math.sin(time * 10 + b.id)).strokeCircle(wx(b.x), wy(b.y) - 4, T * 0.48);
    }
    // The Sludge Titan's trail: toxic cells that weren't there when the level began, drawn like its pools.
    const tox = w.hazards.toxic;
    if (tox !== this.toxicSeen) {
      this.toxicSeen = tox;
      this.drawTrail(tox);
    }
    // Slowed by goo: green drips and a sickly glow.
    for (const p of w.players) {
      let fx = this.gooFx.get(p.id);
      const on = (p.slowT ?? 0) > 0 && !p.dead;
      if (!on) {
        fx?.setVisible(false);
        continue;
      }
      if (!fx) {
        fx = this.scene.add.image(0, 0, 'puff').setTint(0x9cff4a).setBlendMode(Phaser.BlendModes.ADD);
        this.gooFx.set(p.id, fx);
      }
      const px = this.playerPx(p.id);
      fx.setVisible(true).setPosition(px.x, px.y - 40).setDepth(row(p.y) - 10).setScale(1.1 + Math.sin(time * 8) * 0.08).setAlpha(0.35 * Math.min(1, p.slowT!));
      if (Math.random() < 0.25) {
        const d = this.scene.add.image(px.x + (Math.random() - 0.5) * 40, px.y - 50, 'dot_lime').setDepth(row(p.y) - 9).setScale(0.5);
        this.scene.tweens.add({ targets: d, y: px.y - 4, alpha: 0, scale: 0.25, duration: 420, ease: 'Quad.easeIn', onComplete: () => d.destroy() });
      }
    }
  }

  /**
   * The Nano Hive's trenches (owner, 2026-12-18: the ground torn up for 2 s, like an actual trench): a dark gash with
   * broken lips and rubble, closing up in its last moments.
   */
  private syncTrench(time: number): void {
    const tr = this.w.hazards.trench;
    const g = (this.trenchG ??= this.scene.add.graphics().setDepth(D_OVER + 0.05));
    g.clear();
    if (!tr) return;
    const W = this.w.W;
    for (let i = 0; i < tr.length; i++) {
      const t = tr[i]!;
      if (t <= 0) continue;
      const x = i % W;
      const y = (i - x) / W;
      const cx = wx(x);
      const cy = wy(y);
      const open = Math.min(1, t / 0.35);
      // A groove along the blade's line (the cells beside it in that line are trench too), narrow across it, so five
      // blades side by side leave five cuts.
      const on = (k: number) => (tr[k] ?? 0) > 0;
      const horiz = (x > 0 && on(i - 1)) || (x < W - 1 && on(i + 1)) || !((y > 0 && on(i - W)) || on(i + W));
      const hw = horiz ? T * 0.52 : T * 0.2 * (0.3 + 0.7 * open);
      const hh = horiz ? T * 0.2 * (0.3 + 0.7 * open) : T * 0.52;
      const j = (k: number) => Math.sin(i * 12.9898 + k * 78.233) * 5;
      // The lips: floor plates thrown up along both sides.
      g.fillStyle(0x5a4a3e, 0.95);
      if (horiz) {
        g.fillRect(cx - hw, cy - hh - 9 + j(1) * 0.4, hw * 2, 9);
        g.fillRect(cx - hw, cy + hh, hw * 2, 8 + j(2) * 0.4);
      } else {
        g.fillRect(cx - hw - 9 + j(1) * 0.4, cy - hh, 9, hh * 2);
        g.fillRect(cx + hw, cy - hh, 8 + j(2) * 0.4, hh * 2);
      }
      // The pit, darker in its middle, its far lip lit.
      g.fillStyle(0x120a08, 1).fillRect(cx - hw, cy - hh, hw * 2, hh * 2);
      g.fillStyle(0x040201, 1).fillRect(cx - hw * (horiz ? 1 : 0.5), cy - hh * (horiz ? 0.45 : 1), hw * (horiz ? 2 : 1), hh * (horiz ? 1 : 2));
      g.fillStyle(0x9a8070, 1).fillRect(cx - hw, cy - hh, horiz ? hw * 2 : 3, horiz ? 3 : hh * 2);
      // Hot for a moment after the blade.
      const hot = Math.max(0, t - 1.6) / 0.4;
      if (hot > 0) g.fillStyle(0xff7a2a, 0.7 * hot).fillRect(cx - hw * (horiz ? 1 : 0.3), cy - hh * (horiz ? 0.25 : 1), hw * (horiz ? 2 : 0.6), hh * (horiz ? 0.5 : 2));
      // Rubble on the lips.
      g.fillStyle(0x7a6352, 1);
      for (let k = 0; k < 2; k++) g.fillRect(cx + (horiz ? j(10 + k) * 6 : hw + 2), cy + (horiz ? hh + 2 : j(10 + k) * 6), 6, 5);
    }
    void time;
  }

  /**
   * The Void Reaper's spirit realm (owner, 2026-12-18): every wall gone, steel too. The cells are redrawn as the tiles
   * now have them (going in and coming back), and a violet veil hangs over the floor while you're there.
   */
  /** Every cell redrawn as its tile now is, bricks too (a boss that sweeps walls away, or brings them back). */
  private resyncTiles(): void {
    const w = this.w;
    for (let i = 0; i < w.tiles.length; i++) {
      this.refreshStatic(i);
      if (w.tiles[i] !== Tile.Soft) {
        const c = this.crates.get(i);
        if (c) {
          c.destroy();
          this.crates.delete(i);
        }
      } else if (!this.crates.has(i)) this.addCrate(i % w.W, Math.floor(i / w.W));
    }
  }

  private syncRealm(time: number): void {
    const on = !!this.w.boss?.realm;
    if (on !== this.realmOn) {
      this.realmOn = on;
      this.resyncTiles();
      // (No flash over the screen: owner, 2026-12-19.)
    }
    if (on && !this.realmVeil) {
      const w = this.w;
      this.realmVeil = this.scene.add.rectangle(wx(w.W / 2 - 0.5), wy(w.H / 2 - 0.5), w.W * T, w.H * T, 0x2a0850, 0.5)
        .setDepth(D_OVER + 0.02).setBlendMode(Phaser.BlendModes.MULTIPLY);
    }
    if (this.realmVeil) {
      this.realmVeil.setVisible(on).setAlpha(0.75 + Math.sin(time * 1.7) * 0.1);
      if (on && Math.random() < 0.3) {
        // Wisps rising off the floor.
        const cam = this.scene.cameras.main.worldView;
        const d = this.scene.add.image(cam.x + Math.random() * cam.width, cam.y + cam.height * (0.4 + Math.random() * 0.6), 'puff')
          .setTint(0xa456ff).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.25).setScale(0.8).setDepth(D_OVER + 0.03);
        this.scene.tweens.add({ targets: d, y: d.y - 160, alpha: 0, scale: 1.6, duration: 1600, onComplete: () => d.destroy() });
      }
    }
  }

  /**
   * The weak spots a boss must lose before it can be hurt (owner, 2026-12-18): the Nano Hive's pillars, Omega Prime's
   * wrists, knees and head. Each one standing shows its HP, and a target that pulses.
   */
  private syncParts(time: number): void {
    const g = (this.partsG ??= this.scene.add.graphics().setDepth(9260));
    g.clear();
    const b = this.w.boss;
    if (!b?.parts || b.dead || !b.visible) return;
    for (const pt of b.parts) {
      if (pt.dead) continue;
      const x = wx(pt.x);
      const y = wy(pt.y) - T * 0.35;
      const r = T * (0.34 + Math.max(pt.hw, pt.hh) * 0.2) + Math.sin(time * 5) * 3;
      const col = pt.flash > 0 ? 0xffffff : 0xffd23a;
      g.lineStyle(6, 0x1a0a00, 0.6).strokeCircle(x, y, r);
      g.lineStyle(3, col, 0.85).strokeCircle(x, y, r);
      for (const a of [0, 1, 2, 3]) {
        const ang = a * Math.PI / 2 + time * 0.8;
        g.lineBetween(x + Math.cos(ang) * (r - 8), y + Math.sin(ang) * (r - 8), x + Math.cos(ang) * (r + 8), y + Math.sin(ang) * (r + 8));
      }
      // Its HP.
      const bw = T * 0.7;
      const f = Math.max(0, pt.hp / pt.maxHp);
      g.fillStyle(0x0b0d1c, 0.9).fillRect(x - bw / 2 - 2, y - r - 20, bw + 4, 12);
      g.fillStyle(f > 0.5 ? 0xffd23a : f > 0.25 ? 0xff9a3c : 0xff3a4a, 1).fillRect(x - bw / 2, y - r - 18, bw * f, 8);
    }
  }

  /** The cells of `tox` beyond the level's own pools, in the pools' layers (one shape per layer). */
  private drawTrail(tox: Uint8Array | null): void {
    const g = (this.trailG ??= this.scene.add.graphics().setDepth(D_OVER + 0.01));
    g.clear();
    const base = this.toxicBase;
    if (!tox) return;
    const w = this.w;
    const extra: number[] = [];
    for (let i = 0; i < tox.length; i++) if (tox[i] && !base?.[i]) extra.push(i);
    if (!extra.length) return;
    const has = (x: number, y: number) => tox[y * w.W + x] === 1;
    const layer = (r: number, bridge: number, col: number, a: number) => {
      g.fillStyle(col, a);
      for (const i of extra) {
        const x = i % w.W;
        const y = (i - x) / w.W;
        const px = wx(x);
        const py = wy(y);
        g.fillCircle(px, py, r);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          if (!has(x + dx, y + dy)) continue;
          if (dx) g.fillRect(dx > 0 ? px : px - T, py - bridge / 2, T, bridge);
          else g.fillRect(px - bridge / 2, dy > 0 ? py : py - T, bridge, T);
        }
        if (has(x + 1, y) && has(x, y + 1) && has(x + 1, y + 1)) g.fillRect(px, py, T, T);
      }
    };
    layer(T * 0.62, T * 1.0, 0x28600e, 0.95);
    layer(T * 0.55, T * 0.9, 0x60c822, 1);
    layer(T * 0.4, T * 0.62, 0x96ec46, 1);
    layer(T * 0.2, T * 0.26, 0xcdff82, 0.85);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.fillStyle(0xebffbe, 0.65);
    for (const i of extra) {
      const x = i % w.W;
      const y = (i - x) / w.W;
      seed = i * 97 + 13;
      for (let k = 0; k < 2; k++) g.fillCircle(wx(x) + (rnd() - 0.5) * T * 0.6, wy(y) + (rnd() - 0.5) * T * 0.6, 3 + rnd() * 5);
    }
  }

  private syncProjectiles(time: number): void {
    const seen = new Set<number>();
    for (const pr of this.w.projectiles) {
      seen.add(pr.id);
      let img = this.projectiles.get(pr.id);
      if (!img) {
        img = this.scene.add.image(0, 0, `proj_${pr.style}`).setBlendMode(Phaser.BlendModes.NORMAL);
        this.projectiles.set(pr.id, img);
      }
      img.setPosition(wx(pr.x), wy(pr.y) - 30).setDepth(row(pr.y) + 4).setRotation(pr.style === 'shard' ? Math.atan2(pr.vy, pr.vx) + Math.PI / 2 : time * 6);
      this.styleProjectile(pr, img, time);
    }
    for (const [id, img] of this.projectiles) {
      if (seen.has(id)) continue;
      img.destroy();
      this.projectiles.delete(id);
    }
    void (null as unknown as Projectile);
  }

  /** The world's side of the redesigned bosses' moves: shakes, bursts, rings (their rigs do the rest). */
  private bossFx(what: BossFx, x: number, y: number): void {
    const px = wx(x);
    const py = wy(y);
    const burst = (n: number, tint: number, oy = 0) => {
      this.sparks.setParticleTint(tint);
      this.sparks.explode(n, px, py + oy);
      this.sparks.setParticleTint(0xffffff);
    };
    switch (what) {
      case 'hooked':
        burst(10, 0xffe080, -30);
        this.shake(0.004, 120);
        break;
      case 'smash':
        this.shake(0.012, 220);
        this.smoke.explode(8, px, py + 40);
        break;
      case 'stun':
        burst(14, 0x7fffe0, -120);
        break;
      case 'warp':
        this.ring(px, py, 0xc74bff, 260);
        this.ring(px, py, 0x7ff6ff, 160);
        this.shake(0.008, 180);
        break;
      case 'nova':
        this.ring(px, py, 0xff6bd8, 340);
        break;
      case 'flicker':
        burst(8, 0xc9f7ff, -60);
        break;
      case 'boltStick':
        burst(4, 0xff3fa4, -30);
        break;
      case 'heal':
        burst(16, 0x7dff9a, -100);
        this.floatText(px, py - 210, '+0.5%', '#7dff9a', 26);
        break;
      case 'cageWarn':
        // Every wall inside the cage goes as it rises (owner, 2026-12-18).
        this.resyncTiles();
        this.ring(px, py, 0xff4a4a, 420);
        this.smoke.explode(16, px, py);
        break;
      case 'cage':
        this.shake(0.008, 260);
        break;
      case 'wallGone': {
        // The Hydra's opening shock breaking a steel wall (owner, 2026-12-19).
        const i = Math.round(y) * this.w.W + Math.round(x);
        this.refreshStatic(i);
        this.smoke.explode(3, px, py);
        this.sparks.explode(4, px, py);
        break;
      }
      case 'fall':
        this.smoke.explode(6, px, py + 20);
        break;
      case 'climb':
        this.smoke.explode(4, px, py + 20);
        break;
      case 'clearStomp':
        // Its opening stomp: a shock rolling out over the whole level (no flash: owner, 2026-12-19).
        this.ring(px, py, 0xffc070, 900);
        this.ring(px, py, 0xffffff, 600);
        this.smoke.explode(24, px, py);
        this.shake(0.02, 700);
        break;
      case 'channel':
        // The Flicker gathering its nova for 2 s (owner, 2026-12-19: plainly channelling): rings drawing in on it,
        // faster and brighter towards the burst.
        for (let k = 0; k < 7; k++) {
          const r = this.scene.add.image(px, py, 'ring').setTint(0x7ff6ff).setDepth(9350).setBlendMode(Phaser.BlendModes.ADD).setScale(4.2).setAlpha(0);
          this.scene.tweens.add({
            targets: r, scale: 0.35, alpha: { from: 0.25 + k * 0.1, to: 0.95 }, delay: k * 260, duration: 520 - k * 30, ease: 'Quad.easeIn',
            onComplete: () => r.destroy(),
          });
        }
        break;
      case 'flickerNova':
        this.ring(px, py, 0x7ff6ff, 420);
        this.sparks.explode(14, px, py);
        break;
      case 'cageEnd':
        // Its 15 s are up: the lasers and pillars go.
        this.resyncTiles();
        this.ring(px, py, 0xffffff, 380);
        this.shake(0.006, 200);
        break;
      case 'big3':
        this.shake(0.006, 400);
        break;
      case 'tracks':
        this.shake(0.006, 300);
        break;
      case 'gooHit':
        burst(12, 0x9cff4a, -40);
        this.smoke.explode(3, px, py - 20);
        break;
      case 'remote':
        this.ring(px, py, 0xff2a3a, 120);
        break;
      // Bosses 11 to 15 (owner, 2026-12-18).
      case 'split':
        this.shake(0.012, 420);
        this.ring(px, py, 0xffd23a, 260);
        this.ring(px, py, 0xff5a3a, 200);
        this.smoke.explode(14, px, py - 40);
        break;
      case 'lift':
        this.shake(0.003, 900);
        break;
      case 'wave':
      case 'shock':
        this.shake(0.016, 520);
        this.ring(px, py, 0xffa040, 420);
        this.smoke.explode(12, px, py + 30);
        break;
      case 'footfall':
        this.shake(0.006, 140);
        this.smoke.explode(5, px, py + 30);
        break;
      case 'absorb':
        this.ring(px, py, 0x7dff9a, 220);
        burst(18, 0x7dff9a, -120);
        this.floatText(px, py - 260, 'ABSORBED', '#7dff9a', 30);
        break;
      case 'pillar':
      case 'partBreak':
        this.shake(0.012, 300);
        burst(26, 0xffd23a, -60);
        this.smoke.explode(10, px, py - 40);
        this.ring(px, py, 0xffd23a, 160);
        break;
      case 'immune':
        this.floatText(px, py - 240, 'IMMUNE', '#ffd23a', 26);
        break;
      case 'arms':
        this.shake(0.006, 260);
        break;
      case 'blue':
        this.ring(px, py, 0x4a9cff, 300);
        this.floatText(px, py - 260, 'BLUE STAR', '#7fc4ff', 30);
        break;
      case 'yellow':
        this.ring(px, py, 0xffe14a, 300);
        this.floatText(px, py - 260, 'YELLOW STAR: IT DRINKS FIRE', '#ffe14a', 30);
        break;
      case 'nova8':
        this.shake(0.01, 260);
        this.ring(px, py, 0xffe14a, 360);
        break;
      case 'flare':
        this.ring(px, py, 0xfff0a0, 500);
        this.floatText(px, py - 280, 'HIDE BEHIND STEEL!', '#fff0a0', 34);
        break;
      case 'sunburn':
        this.shake(0.014, 400);
        break;
      case 'tpOut':
      case 'tpIn':
        this.ring(px, py, 0xa456ff, 180);
        burst(12, 0xa456ff, -80);
        break;
      case 'reapWarn':
        this.ring(px, py, 0xb56bff, 250);
        break;
      case 'reap':
        this.shake(0.01, 240);
        burst(20, 0xd8b8ff, -60);
        break;
      case 'chaos':
        this.ring(px, py, 0x6a16d0, 300);
        break;
      case 'behind':
        this.floatText(px, py - 260, 'BEHIND YOU', '#c9a0ff', 32);
        break;
      case 'realm':
        this.shake(0.02, 600);
        this.floatText(px, py - 300, 'THE SPIRIT REALM: DESTROY THEM ALL', '#c9a0ff', 36);
        break;
      case 'realmEnd':
        this.freeze();
        for (const p of this.w.players) {
          // Several cadets: each in its own colour.
          const col = this.w.players.length > 1 ? CADET_COLORS[this.colors[p.id] ?? p.id]!.plate : 0x3ee8ff;
          if (!p.dead) this.hereIAm(wx(p.x), wy(p.y), this.w.pauseT ?? 1, typeof col === 'number' ? col : toInt(col));
        }
        break;
      case 'nuke':
        this.floatText(px, py - 200, 'NUKE INCOMING', '#b4ff3a', 30);
        break;
      case 'nukeHit':
        // No flash (owner, 2026-12-19): a blast ring, then a mushroom cloud that rises and lingers a while.
        this.shake(0.03, 700);
        this.ring(px, py, 0xb4ff3a, 700);
        this.smoke.explode(18, px, py);
        burst(30, 0xb4ff3a, 0);
        this.mushroom(px, py);
        break;
      case 'grab':
        burst(12, 0xffe080, -30);
        this.shake(0.006, 160);
        break;
      default:
        break;
    }
  }

  /**
   * Omega Prime's missile cloud (owner, 2026-12-19): a stem of smoke rising off the blast into a rolling cap, glowing
   * from inside at first, that drifts up and thins away over a few seconds.
   */
  private mushroom(x: number, y: number): void {
    const s = this.scene;
    const life = 4200;
    const parts: Img[] = [];
    const add = (dx: number, dy: number, sc: number, tint: number, alpha: number, delay: number, rise: number) => {
      const img = s.add.image(x + dx, y + dy, 'puff').setDepth(9340).setTint(tint).setAlpha(0).setScale(sc * 0.3);
      parts.push(img);
      s.tweens.add({ targets: img, alpha, scale: sc, y: y + dy - rise * 0.35, duration: 500, delay, ease: 'Cubic.easeOut' });
      s.tweens.add({ targets: img, alpha: 0, y: y + dy - rise, scale: sc * 1.25, delay: delay + 500, duration: life - delay - 500, ease: 'Sine.easeIn', onComplete: () => img.destroy() });
    };
    // The skirt of dust on the ground.
    for (let k = 0; k < 9; k++) add((k - 4) * T * 0.6, T * 0.2, 3, 0x8a8478, 0.75, 0, 40);
    // The stem.
    for (let k = 0; k < 7; k++) add(Math.sin(k * 1.7) * 14, -k * T * 0.6, 2.4 - k * 0.1, 0x9a9080, 0.9, 80 + k * 60, 140);
    // The cap: a ring of billows round a big crown, hot underneath.
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      add(Math.cos(a) * T * 1.9, -T * 4.4 + Math.sin(a) * T * 0.6, 3.4, k % 2 ? 0xb8ad98 : 0xa49882, 0.92, 380 + k * 20, 180);
    }
    add(0, -T * 4.7, 5, 0xc8bca6, 0.92, 420, 190);
    add(0, -T * 3.9, 3.6, 0x8a7f6e, 0.9, 400, 180);
    // Its glow, fading out of the cap as it cools.
    const glow = s.add.image(x, y - T * 4.1, 'puff').setDepth(9341).setTint(0xb4ff3a).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setScale(4.5);
    s.tweens.add({ targets: glow, alpha: 0.7, duration: 400, delay: 350, yoyo: true, hold: 500, onComplete: () => glow.destroy() });
    void parts;
  }

  /** A jagged bolt of lightning from (x0, y0) to (x1, y1), flashing and gone in a moment. */
  private bolt(x0: number, y0: number, x1: number, y1: number, color = 0x7ff6ff): void {
    const g = this.scene.add.graphics().setDepth(9300).setBlendMode(Phaser.BlendModes.ADD);
    const n = 9;
    const pts: [number, number][] = [];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const nx = -(y1 - y0) / Math.max(1, len);
    const ny = (x1 - x0) / Math.max(1, len);
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const j = i === 0 || i === n ? 0 : (Math.random() - 0.5) * Math.min(90, len * 0.12);
      pts.push([x0 + (x1 - x0) * k + nx * j, y0 + (y1 - y0) * k + ny * j]);
    }
    for (const [lw, col, a] of [[22, color, 0.3], [10, color, 0.8], [4, 0xffffff, 1]] as const) {
      g.lineStyle(lw, col, a);
      g.beginPath();
      g.moveTo(pts[0]![0], pts[0]![1]);
      for (const [x, y] of pts) g.lineTo(x, y);
      g.strokePath();
    }
    this.sparks.setParticleTint(color);
    this.sparks.explode(12, x1, y1);
    this.sparks.setParticleTint(0xffffff);
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 260, ease: 'Quad.easeIn', onComplete: () => g.destroy() });
  }

  /** The redesigned bosses' projectiles (owner, 2026-12-18): each its own way of moving and glowing. */
  private styleProjectile(pr: Projectile, img: Img, time: number): void {
    const trail = (tint: number, every: number) => {
      if (Math.random() > every) return;
      this.sparks.setParticleTint(tint);
      this.sparks.explode(1, img.x, img.y);
      this.sparks.setParticleTint(0xffffff);
    };
    if (pr.style === 'warp') {
      // The nova: spinning stars, brighter on the way back.
      img.setBlendMode(Phaser.BlendModes.ADD).setScale(1.7 + Math.sin(time * 14 + pr.id) * 0.2).setRotation(time * 5 + pr.id);
      if (pr.ring?.back) img.setTint(0xffd6ff);
      trail(0xc74bff, 0.25);
    } else if (pr.style === 'hex') {
      if (pr.stuck) {
        // Stuck in a wall, twitching, waiting to be called home. Owner, 2026-12-20: easier to see in the wall: drawn over
        // it, nearly full bright and pulsing, sparking now and then.
        const g = Math.sin(time * 9 + pr.id * 1.7);
        img.setDepth(row(pr.y) + 30).setScale(1.4 + g * 0.08).setAlpha(0.88 + g * 0.12).setRotation((pr.id % 7) * 0.9).setX(img.x + (g > 0.92 ? 3 : 0));
        img.setTint(g > 0.6 ? 0xffffff : 0xff6ac8);
        trail(0xff3fa4, 0.08);
      } else {
        img.setAlpha(1).setScale(1.15).setRotation(Math.atan2(pr.vy, pr.vx)).clearTint();
        trail(pr.back ? 0x7ff6ff : 0xff3fa4, pr.back ? 0.6 : 0.35);
      }
    } else if (pr.style === 'goo' && pr.home) {
      // The Sludge Titan's homing goo: a big wobbling blob dripping as it goes.
      const s = 1.7 + Math.sin(time * 11 + pr.id) * 0.12;
      img.setScale(s, 3.4 - s).setRotation(0);
      trail(0x9cff4a, 0.3);
    }
  }

  private syncTelegraphs(time: number): void {
    const seen = new Set<number>();
    for (const t of this.w.telegraphs) {
      seen.add(t.id);
      let v = this.telegraphs.get(t.id);
      if (!v) v = this.makeTelegraph(t);
      const k = 1 - Math.max(0, t.t) / t.total;
      v.k = k;
      const blink = 0.35 + Math.abs(Math.sin(time * (6 + k * 18))) * 0.55;
      if (!t.fired) {
        // The Solar Tyrant's flare marks the whole screen: fainter, so the fight under it still reads.
        const a = t.style === 'sun' ? 0.4 + k * 0.45 : 1;
        for (const i of v.imgs) i.setAlpha(blink * a);
        if (v.nuke) {
          // It comes down from above the screen, slowly (owner: like an asteroid), straight onto its mark.
          const top = this.scene.cameras.main.worldView.y - 200;
          const y = v.at.y - (v.at.y - top) * Math.max(0, t.t) / t.total;
          v.nuke.setPosition(v.at.x + Math.sin(time * 3) * 3, y).setDepth(9200).setVisible(true);
          v.ring?.setAlpha(0.3 + 0.7 * k);
        }
        // Knockback reach rings grow brighter as the strike nears.
        v.ring?.setAlpha(0.45 + 0.55 * k);
        if (v.lob && v.from) {
          // Thrown in a high arc from its hands onto the marker, turning over as it flies.
          const x0 = wx(v.from.x);
          const y0 = wy(v.from.y);
          const x = x0 + (v.at.x - x0) * k;
          const y = y0 + (v.at.y - 4 - y0) * k - T * 2.2 * 4 * k * (1 - k);
          v.lob.setVisible(true).setPosition(x, y).setScale(0.7 + 0.5 * Math.sin(Math.PI * k) * 0.6).setRotation(k * Math.PI * 2.5);
        }
        if (v.rock) {
          // Owner: it falls from the very top of the screen, at the same speed as before, its burning tail streaming
          // behind it (no spinning).
          // Big rocks (owner): sprite sized to the 2x2 / 3x3 footprint, falling on its centre.
          const size = Math.round(Math.sqrt(t.cells.length));
          const ix = wx(t.cells.reduce((a, c) => a + c.x, 0) / t.cells.length);
          const iy = wy(t.cells.reduce((a, c) => a + c.y, 0) / t.cells.length);
          const top = this.scene.cameras.main.worldView.y - 80;
          const path = Math.max(0, (iy - top) / ROCK_DIR.y);
          const left = Math.max(0, t.t) * ROCK_SPEED;
          const on = left <= path;
          const d = Math.min(left, path);
          const x = ix - ROCK_DIR.x * d;
          const y = iy - ROCK_DIR.y * d;
          const near = path > 0 ? 1 - d / path : 1;
          const grow = (0.85 + near * 0.35) * (size > 1 ? size * 0.95 : 1);
          v.rock.setVisible(on).setPosition(x, y).setScale(grow).setRotation(0);
          v.tail?.setVisible(on).setPosition(x, y).setRotation(Math.atan2(-ROCK_DIR.x, ROCK_DIR.y))
            .setScale((0.85 + Math.random() * 0.25) * grow, (0.9 + Math.sin(time * 40) * 0.08 + Math.random() * 0.1) * grow)
            .setAlpha(0.85 + Math.random() * 0.15);
        }
      } else {
        if (v.rock) v.rock.setVisible(false);
        v.lob?.setVisible(false);
        v.tail?.setVisible(false);
        v.ring?.setVisible(false);
        if (t.style === 'beam') {
          // Beam hold: the warning strip becomes a laser along the row/column, flickering.
          if (!v.lit) this.lightBeam(t, v.imgs);
          for (const i of v.imgs) i.setAlpha(0.8 + Math.random() * 0.2);
          v.beam?.setAlpha(0.8 + Math.random() * 0.2);
        } else {
          for (const i of v.imgs) i.setVisible(false);
        }
      }
    }
    for (const [id, v] of this.telegraphs) {
      if (seen.has(id)) continue;
      // A tesla coil's strike: its bolt, from the coil to where it lands.
      if (v.style === 'zap' && v.from && v.k > 0.85) this.bolt(wx(v.from.x), wy(v.from.y) - 150, v.at.x, v.at.y);
      for (const i of v.imgs) i.destroy();
      v.nuke?.destroy();
      v.lob?.destroy();
      v.beam?.destroy();
      v.rock?.destroy();
      v.tail?.destroy();
      v.ring?.destroy();
      this.telegraphs.delete(id);
    }
  }

  private makeTelegraph(t: Telegraph): TelegraphView {
    const color = TG_COLOR[t.style] ?? (t.style === 'warp' ? 0xc74bff : t.lethal ? 0xff4a2a : t.style === 'beam' ? 0xff3fa4 : t.style === 'crate' ? 0xffd23a : t.style === 'bubble' ? 0x7fffe0 : t.style === 'asteroid' || t.style === 'meteor' ? 0xff9a3c : t.style === 'dash' ? 0xff5050 : 0xff3a4a);
    const imgs: Img[] = [];
    const round = t.style === 'asteroid' || t.style === 'meteor' || t.style === 'lob';
    const bigRock = round && t.cells.length > 1;
    if (bigRock) {
      // One big target over the whole footprint (owner: 2x2 and 3x3 asteroids).
      const n = Math.round(Math.sqrt(t.cells.length));
      const cx = t.cells.reduce((a, c) => a + c.x, 0) / t.cells.length;
      const cy = t.cells.reduce((a, c) => a + c.y, 0) / t.cells.length;
      imgs.push(this.scene.add.image(wx(cx), wy(cy), 'target').setTint(color).setDepth(D_OVER + 0.8).setBlendMode(Phaser.BlendModes.ADD).setScale(n));
    }
    for (const c of bigRock ? [] : t.cells) {
      const key = round ? 'target' : 'warn';
      const img = this.scene.add.image(wx(c.x), wy(c.y), key).setTint(color).setDepth(D_OVER + 0.8).setBlendMode(Phaser.BlendModes.ADD);
      if (t.style === 'beam' || t.style === 'dash') img.setTexture('white').setDisplaySize(T * 0.96, T * 0.7).setDepth(row(c.y) + 6);
      if (t.style === 'lob') {
        // Where a thrown bomb lands: a solid mark with a dark rim, plain on the palest floor (ice washed an added glow out).
        imgs.push(this.scene.add.image(wx(c.x), wy(c.y), key).setTint(0x1a0600).setDepth(D_OVER + 0.79).setScale(1.12));
        img.setBlendMode(Phaser.BlendModes.NORMAL);
      }
      imgs.push(img);
    }
    const rock = round && t.style !== 'lob' ? this.scene.add.image(0, 0, 'asteroid').setDepth(9200).setVisible(false) : null;
    // Knockback reach (owner): rings out to the shockwave's radius, fainter the further from the impact.
    let ring: Phaser.GameObjects.Graphics | null = null;
    if (t.knockback && t.kbRadius !== undefined && t.cells.length) {
      const cx = wx(t.cells.reduce((a, c) => a + c.x, 0) / t.cells.length);
      const cy = wy(t.cells.reduce((a, c) => a + c.y, 0) / t.cells.length);
      const R = t.kbRadius * T;
      ring = this.scene.add.graphics().setDepth(D_OVER + 0.7).setBlendMode(Phaser.BlendModes.ADD);
      const n = 6;
      for (let i = n; i >= 1; i--) {
        const f = i / n;
        ring.fillStyle(color, 0.05 * (1 - f) + 0.02);
        ring.fillCircle(cx, cy, R * f);
        ring.lineStyle(3, color, 0.5 * (1 - f) + 0.08);
        ring.strokeCircle(cx, cy, R * f);
      }
    }
    const tail = round && t.style !== 'lob' ? this.scene.add.image(0, 0, 'asteroid_tail').setOrigin(0.5, (ASTEROID_TAIL.h - ASTEROID_TAIL.w / 2) / ASTEROID_TAIL.h).setDepth(9199).setBlendMode(Phaser.BlendModes.ADD).setVisible(false) : null;
    const at = t.cells.length ? { x: wx(t.cells.reduce((a, c) => a + c.x, 0) / t.cells.length), y: wy(t.cells.reduce((a, c) => a + c.y, 0) / t.cells.length) } : { x: 0, y: 0 };
    const v: TelegraphView = { imgs, rock, tail, lit: false, ring, k: 0, style: t.style, at, ...(t.from ? { from: t.from } : {}) };
    if (t.lob) v.lob = this.scene.add.image(0, 0, `bomb_boss${this.w.boss?.enraged ? '_hot' : ''}${t.lob.arm !== undefined ? '_remote' : ''}`).setDepth(9200).setVisible(false);
    if (t.style === 'hook' && t.cells.length) {
      // Gearhead's claw (owner, 2026-12-18: a clearer warning of its path): its whole lane boxed in bold, with
      // chevrons running the way it will fly, over walls and all.
      const xs = t.cells.map((c) => c.x);
      const ys = t.cells.map((c) => c.y);
      const x0 = Math.min(...xs) * T;
      const x1 = (Math.max(...xs) + 1) * T;
      const y0 = wy(Math.min(...ys)) - T / 2;
      const y1 = wy(Math.max(...ys)) + T / 2;
      const bs = this.w.boss;
      const horiz = x1 - x0 > y1 - y0;
      const s = bs ? (horiz ? Math.sign((x0 + x1) / 2 - wx(bs.x)) : Math.sign((y0 + y1) / 2 - wy(bs.y))) || 1 : 1;
      // Over the bricks and steel it will pass through.
      const g = this.scene.add.graphics().setDepth(9150).setAlpha(0.9);
      g.fillStyle(color, 0.16).fillRect(x0, y0, x1 - x0, y1 - y0);
      g.lineStyle(12, 0x1a0800, 0.75).strokeRect(x0 + 4, y0 + 4, x1 - x0 - 8, y1 - y0 - 8);
      g.lineStyle(6, color, 1).strokeRect(x0 + 4, y0 + 4, x1 - x0 - 8, y1 - y0 - 8);
      const len = horiz ? x1 - x0 : y1 - y0;
      const mid = horiz ? (y0 + y1) / 2 : (x0 + x1) / 2;
      const across = (horiz ? y1 - y0 : x1 - x0) * 0.28;
      for (let a = T * 0.6; a < len - T * 0.3; a += T * 0.9) {
        const along = s > 0 ? (horiz ? x0 : y0) + a : (horiz ? x1 : y1) - a;
        const tip = along + s * T * 0.28;
        for (const [lw, col, al] of [[14, 0x1a0800, 0.6], [7, color, 1]] as const) {
          g.lineStyle(lw, col, al);
          g.beginPath();
          if (horiz) {
            g.moveTo(along, mid - across);
            g.lineTo(tip, mid);
            g.lineTo(along, mid + across);
          } else {
            g.moveTo(mid - across, along);
            g.lineTo(mid, tip);
            g.lineTo(mid + across, along);
          }
          g.strokePath();
        }
      }
      v.beam = g;
    }
    if (t.style === 'nuke') {
      v.nuke = this.scene.add.image(at.x, -400, 'nuke').setOrigin(0.5, 1).setScale(1.3).setVisible(false);
      // Its blast's reach: rings out to the 5 cells (the cells blink as well). This takes the knockback rings' place:
      // those were left on the floor after the blast (owner, 2026-12-19: its warning stayed behind).
      v.ring?.destroy();
      v.ring = this.scene.add.graphics().setDepth(D_OVER + 0.7).setBlendMode(Phaser.BlendModes.ADD);
      const R = Math.sqrt(t.cells.length / Math.PI) * T;
      v.ring.lineStyle(6, color, 0.9).strokeCircle(at.x, at.y, R);
      v.ring.lineStyle(3, color, 0.6).strokeCircle(at.x, at.y, R * 0.66).strokeCircle(at.x, at.y, R * 0.33);
      v.ring.lineStyle(4, color, 0.8).lineBetween(at.x - R, at.y, at.x + R, at.y).lineBetween(at.x, at.y - R, at.x, at.y + R);
    }
    this.telegraphs.set(t.id, v);
    return v;
  }

  private lightBeam(t: Telegraph, imgs: Img[]): void {
    const v0 = this.telegraphs.get(t.id);
    const xs = new Set(t.cells.map((c) => c.x));
    const ys = new Set(t.cells.map((c) => c.y));
    if (t.from && xs.size > 2 && ys.size > 2 && v0) {
      // At an angle (Omega Prime's hand lasers): one straight beam from the hand to its last cell.
      const last = t.cells[t.cells.length - 1]!;
      const x0 = wx(t.from.x);
      const y0 = wy(t.from.y) - 60;
      const x1 = wx(last.x);
      const y1 = wy(last.y) - 14;
      const g = this.scene.add.graphics().setDepth(D_OVER + 5).setBlendMode(Phaser.BlendModes.ADD);
      g.lineStyle(34, 0xff3fa4, 0.35).lineBetween(x0, y0, x1, y1);
      g.lineStyle(18, 0xff6bc0, 0.85).lineBetween(x0, y0, x1, y1);
      g.lineStyle(7, 0xffe6f6, 1).lineBetween(x0, y0, x1, y1);
      v0.beam = g;
      for (const i of imgs) i.setVisible(false);
      v0.lit = true;
      return;
    }
    const at = new Set(t.cells.map((c) => c.y * this.w.W + c.x));
    t.cells.forEach((c, k) => {
      // Beams can be 2 tiles thick: orient each cell along its longer run of beam cells.
      const run = (dx: number, dy: number) => {
        let n = 0;
        for (let x = c.x + dx, y = c.y + dy; at.has(y * this.w.W + x); x += dx, y += dy) n++;
        return n;
      };
      const horiz = run(-1, 0) + run(1, 0) >= run(0, -1) + run(0, 1);
      imgs[k]!.setTexture('beam_red').setTint(0xffc0ec).setAngle(horiz ? 0 : 90).setScale(1.05, 1.5).setY(wy(c.y) - 14);
    });
    const v = this.telegraphs.get(t.id);
    if (v) v.lit = true;
  }

  private syncTrains(time: number): void {
    const tr = this.w.hazards.trains;
    if (!tr) return;
    const warnRows = new Set<number>();
    const seen = new Set<number>();
    for (const t of tr.list) {
      if (t.warn > 0) {
        warnRows.add(t.row);
        continue;
      }
      seen.add(t.id);
      let cars = this.trains.get(t.id);
      if (!cars) {
        cars = Array.from({ length: t.length }, (_, k) => this.scene.add.image(0, 0, k === 0 ? 'train_head' : 'train_car').setOrigin(0.5, 1));
        this.trains.set(t.id, cars);
      }
      cars.forEach((c, k) => c.setPosition(wx(t.x + k), wy(t.row) + T / 2 + 4).setDepth(row(t.row) - 2));
    }
    for (const [id, cars] of this.trains) {
      if (seen.has(id)) continue;
      for (const c of cars) c.destroy();
      this.trains.delete(id);
    }
    // A train on its way (owner): after the flashing warning, the rails ahead of it glow with electricity (owner,
    // 2026-12-29: no arcs; it was a red glow over the whole track), until it has gone by, so you never forget which track it's on.
    const coming = new Map<number, number>();
    for (const t of tr.list) if (t.warn <= 0) coming.set(t.row, Math.min(coming.get(t.row) ?? Infinity, t.x));
    for (const [r, imgs] of this.trackWarn) {
      const warning = warnRows.has(r);
      const blink = warning && Math.floor(time * 6) % 2 === 0;
      for (const img of imgs) img.setVisible(blink);
    }
    this.syncTrackGlow(coming, time);
  }

  /** The rails a train is coming down glow with current: a soft electric light, wavering, brighter pulses running ahead of it. */
  private syncTrackGlow(coming: ReadonlyMap<number, number>, time: number): void {
    if (!coming.size) {
      this.trackGlow?.clear();
      return;
    }
    const g = (this.trackGlow ??= this.scene.add.graphics().setDepth(D_OVER + 0.5)).clear();
    const cut = T / 4;
    for (const [r, head] of coming) {
      const x0 = wx(1) - T / 2;
      const x1 = wx(Math.min(this.w.W - 2, head - 0.5)) + (head - 0.5 > this.w.W - 2 ? T / 2 : 0);
      for (const rail of RAILS) {
        const y = wy(r) + rail;
        for (let x = x0; x < x1; x += cut) {
          const to = Math.min(x + cut, x1);
          // Pulses run the way the train does (to the left), over a quick faint waver.
          const wave = Math.max(0, Math.sin((x / T) * 1.1 + time * 15 + (rail > 0 ? 1.3 : 0))) ** 5;
          const k = 0.5 + 0.1 * Math.sin(time * 41 + x * 0.3) + 0.4 * wave;
          g.lineStyle(34, 0x1a78ff, 0.2 * k).lineBetween(x, y, to, y);
          g.lineStyle(18, 0x2ba8ff, 0.5 * k).lineBetween(x, y, to, y);
          g.lineStyle(8, 0x6fe0ff, 0.5 + 0.5 * k).lineBetween(x, y, to, y);
        }
      }
    }
  }

  private syncGround(time: number): void {
    const sync = (map: Map<string, Img>, list: { x: number; y: number; t: number }[], key: string, life: number, depth: number, extra?: (img: Img) => void) => {
      const seen = new Set<string>();
      for (const s of list) {
        const k = `${s.x},${s.y}`;
        seen.add(k);
        let img = map.get(k);
        if (!img) {
          img = this.scene.add.image(wx(s.x), wy(s.y), key).setDepth(depth);
          map.set(k, img);
        }
        img.setAlpha(Math.min(1, s.t / (life * 0.4)));
        extra?.(img);
      }
      for (const [k, img] of map) {
        if (seen.has(k)) continue;
        img.destroy();
        map.delete(k);
      }
    };
    sync(this.puddles, this.w.hazards.puddles, 'puddle', 6, D_OVER + 0.6);
    this.syncSlime(time);
    this.syncFire(time);
  }

  /** Slime Skates' trail (owner, 2026-12-16: a better look): golden goo that splats down, wobbles, bubbles, dries up. */
  /**
   * Slime Skates (owner, 2026-12-17: one continuous path, not a puddle per cell): a ribbon of goo along the way the
   * cadet went, drying up from its far end, gone after the slime's life (as the slowing cells are).
   */
  private syncSlime(time: number): void {
    const life = SPECIAL_NUMBERS.slimeLife;
    for (const p of this.w.players) {
      let pts = this.slimeTrails.get(p.id);
      if (hasSpecial(p.load, 'slime') && !p.dead && !p.won) {
        if (!pts) this.slimeTrails.set(p.id, (pts = []));
        const x = wx(p.x);
        const y = wy(p.y) + FEET * 0.4;
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(last.x - x, last.y - y) >= 7) pts.push({ x, y, t: time });
      }
      if (pts) {
        while (pts.length && time - pts[0]!.t > life) pts.shift();
        if (!pts.length) this.slimeTrails.delete(p.id);
      }
    }
    if (!this.slimeG) {
      this.slimeG = [0.5, 0.72, 0.45, 0.8].map((a, k) => this.scene.add.graphics().setDepth(D_OVER + 0.6 + k * 0.01).setAlpha(a));
    }
    const [rim, body, shine, drops] = this.slimeG;
    for (const g of this.slimeG) g.clear();
    // A goo ribbon: a darker rim, the see-through green body, a wet streak of light along it, and a few droplets.
    const widths = [T * 0.66, T * 0.5, T * 0.13];
    const colors = [0x1d7a0c, 0x86ff3a, 0xf0ffc8];
    for (const pts of this.slimeTrails.values()) {
      // Full width while fresh; it dries up and thins away over its last 0.45 s. Each point bulges a little.
      const size = (q: { t: number }, i: number) => Math.sqrt(Phaser.Math.Clamp((life - (time - q.t)) / 0.45, 0, 1)) *
        Math.min(1, (time - q.t) / 0.06 + 0.6) * (0.88 + 0.12 * Math.sin(i * 1.7 + q.t * 3));
      [rim, body, shine].forEach((g, k) => {
        const off = k === 2 ? -T * 0.07 : 0;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i]!;
          const wa = widths[k]! * size(a, i);
          if (wa < 1) continue;
          g!.fillStyle(colors[k]!, 1).fillCircle(a.x, a.y + off, wa / 2);
          const n = pts[i + 1];
          // A jump (a teleport pad) starts a new stretch.
          if (!n || Math.hypot(n.x - a.x, n.y - a.y) > T * 1.5) continue;
          const wn = widths[k]! * size(n, i + 1);
          g!.lineStyle((wa + wn) / 2, colors[k]!, 1).lineBetween(a.x, a.y + off, n.x, n.y + off);
        }
      });
      for (let i = 3; i < pts.length; i += 5) {
        const a = pts[i]!;
        const f = size(a, i);
        if (f < 0.3) continue;
        const side = (i * 7919) % 2 ? 1 : -1;
        const r = T * (0.045 + ((i * 31) % 5) * 0.008) * f;
        drops!.fillStyle(0x9dff5a, 1).fillCircle(a.x + side * T * 0.34 * f, a.y + ((i * 13) % 7 - 3) * 2, r);
        drops!.fillStyle(0xf0ffc8, 1).fillCircle(a.x + side * T * 0.34 * f - r * 0.3, a.y + ((i * 13) % 7 - 3) * 2 - r * 0.3, r * 0.35);
      }
    }
  }

  /**
   * Lingering fire (owner, 2026-12-16: like an actual fire; 2026-12-17: far less in the way, the cells just slightly on
   * fire): a light scorch, a faint warm glow, four little flames licking low along the floor of each burning cell and
   * now and then a spark; it flares up and dies down over its last 0.6 s.
   */
  private syncFire(time: number): void {
    const seen = new Set<string>();
    for (const l of this.w.lingers) {
      const k = `${l.x},${l.y}`;
      seen.add(k);
      let v = this.lingers.get(k);
      const x = wx(l.x);
      const y = wy(l.y);
      if (!v) {
        const seed = ((l.x * 92837111) ^ (l.y * 689287499)) >>> 0;
        const add = this.scene.add;
        v = {
          scorch: add.image(x, y, 'scorch').setDepth(D_OVER + 0.62).setRotation((seed % 628) / 100),
          glow: add.image(x, y + 14, 'puff').setBlendMode(Phaser.BlendModes.ADD).setTint(0xff7a2a).setDepth(D_OVER + 0.63),
          tongues: [0, 1, 2, 3].map((i) => add.image(x + (i - 1.5) * 22 + ((seed >> i) % 9) - 4, y + 30 + ((seed >> (i + 3)) % 3) * 4, 'fire_tongue')
            .setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD).setDepth(D_OVER + 0.64 + i * 0.001)),
          embers: [add.image(x, y, 'dot').setBlendMode(Phaser.BlendModes.ADD).setDepth(D_OVER + 0.65)],
          born: time,
          seed,
        };
        this.lingers.set(k, v);
      }
      // A boss's fire (the enraged Inferno Core's) burns magenta, like its flames, so it reads as dangerous to you.
      if (l.boss && !v.glow.getData('boss')) {
        // Drawn solid, not added on, so it shows on the brightest floors (the Inferno Core's is ice). The Solar
        // Tyrant's burns as sunfire, gold and orange like its beams.
        const sun = this.w.boss?.kind === 'solar';
        v.glow.setTint(sun ? 0xff9a1a : 0xff2a6a).setBlendMode(Phaser.BlendModes.NORMAL).setData('boss', true);
        for (const t of v.tongues) t.setTint(sun ? 0xffb52a : 0xff3a8a).setBlendMode(Phaser.BlendModes.NORMAL);
        v.scorch.setTint(0x40001a);
      }
      const grow = Phaser.Math.Clamp((time - v.born) / 0.15, 0, 1);
      const dying = Phaser.Math.Clamp(l.t / 0.6, 0, 1);
      const f = grow * dying;
      v.scorch.setAlpha(0.4 * Math.min(1, (time - v.born) * 5) * (0.4 + 0.6 * dying));
      // A boss's fire stands taller and brighter: it burns you.
      const big = l.boss ? 1.9 : 1;
      v.glow.setScale((0.95 + Math.sin(time * 9 + v.seed) * 0.06) * (0.5 + 0.5 * f)).setAlpha((l.boss ? 0.3 : 0.16) * f);
      v.tongues.forEach((img, i) => {
        const ph = (v.seed % 100) * 0.37 + i * 1.7;
        const base = [0.3, 0.38, 0.34, 0.27][i]!;
        const flick = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(time * 12 + ph)) + 0.1 * Math.sin(time * 25 + ph * 1.7);
        img.setScale(base * 1.1 * (0.85 + 0.15 * f) * big, base * flick * f * big)
          .setRotation(0.1 * Math.sin(time * 4.7 + ph)).setAlpha((0.42 + 0.12 * Math.sin(time * 17 + ph)) * Math.min(1, f * 1.5));
      });
      v.embers.forEach((img) => {
        const ph = (time * 0.6 + (v.seed % 10) / 10) % 1;
        img.setPosition(x + Math.sin(ph * 6 + v.seed) * 14, y + 26 - ph * 44).setScale(0.18 * (1 - ph * 0.5)).setAlpha(0.45 * (1 - ph) * f);
      });
    }
    for (const [k, v] of this.lingers) {
      if (seen.has(k)) continue;
      for (const img of [v.scorch, v.glow, ...v.tongues, ...v.embers]) img.destroy();
      this.lingers.delete(k);
    }
  }
}

export type { Bomb };
