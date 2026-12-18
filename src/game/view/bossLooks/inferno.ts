// The Inferno Core's rig: a reactor on caterpillar tracks (cleats running as it rolls), its molten core churning in an
// iron cage, bombs riding a conveyor from the hopper to the kicker. Drawn from four sides (owner, 2026-12-18): in
// profile (the long tracks and their wheels, the conveyor along its flank), head-on (the tracks end on, the dozer plate
// and its headlights, the kicker leg out in front of the left track) and from behind (the engine's glowing radiator,
// tail lamps, the hopper, the stacks and the detonator antenna), mirrored for the left; it turns at once, as a robot
// does. The scatter: its three mortar tubes fire in turn, recoiling with muzzle fire and smoke, bombs flying up off
// the screen. The kick: it faces the cadet, the great leg draws back while a bomb is forged red-hot at its toe, then
// kicks it at them. Its detonator antenna sparks and pings its remote bombs. Enraged the core goes white-hot and fire
// pours out of its cage.
import Phaser from 'phaser';
import type { Dir } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { IC_LEG, IC_TRACK, IC_TRACK_END } from '../../art/bossArt/inferno';
import { BossLook, type Box, clamp01, hump, type Img, lerp, smooth, type View } from './look';

const CORE_Y = -186;
const CHASSIS_Y = -56;
const TRACK_CY = -34;
const TUBE_LEN = 80;
const BELT = { x0: -60, x1: 60, y: -86 };
const SHOTS = 10;
const SHOT_GAP = 0.06;
const KICK_OUT = 0.4;

const FIRE = 0xff5a1a;
const GOLD = 0xffd23a;
const ORANGE = 0xff9a3a;
const PI = Math.PI;

interface P {
  x: number;
  y: number;
}

interface TubeSpot {
  x: number;
  y: number;
  a: number;
  key: string;
  /** Foreshortening: a tube leaning towards or away from us looks shorter. */
  sy: number;
}

/** Where everything is in one view (root px, unmirrored: the side view faces +x). */
interface Geo {
  tubes: TubeSpot[];
  hopper: { x: number; y: number; a: number };
  stacks: { x: number; y: number; a: number; key: string }[];
  antenna: { x: number; y: number; key: string };
  /** The kicker: hip, the ankle at rest, drawn back, at full stretch; the boot's size there; the forged bomb's spot. */
  hip: P;
  rest: P;
  wind: P;
  hit: P;
  windS: number;
  hitS: number;
  forge: P;
  /** The front and back views' leg is seen end on (a straight column, foreshortened). */
  endOn: boolean;
  boot: string;
  /** Lamps (headlights or tail lamps) and their colour. */
  lamps: P[];
  lampTint: number;
  /** Where the conveyor's end is (front and back), or null in profile (the belt runs along the chassis). */
  chute: P | null;
}

/** The tubes fan out across its width: seen as a fan head-on and behind, one behind the other in profile. */
const FAN: TubeSpot[] = [
  { x: -64, y: -276, a: -0.36, key: 'bin_tube', sy: 1 },
  { x: 0, y: -284, a: 0, key: 'bin_tube', sy: 1 },
  { x: 64, y: -276, a: 0.36, key: 'bin_tube', sy: 1 },
];

const GEO: Record<View, Geo> = {
  side: {
    // Left (far) behind, the middle, right (near) in front, leaning a little towards and away from us.
    tubes: [
      { x: -16, y: -292, a: -0.1, key: 'bin_tube_d', sy: 0.84 },
      { x: 0, y: -284, a: 0, key: 'bin_tube', sy: 1 },
      { x: 18, y: -268, a: 0.12, key: 'bin_tube', sy: 0.86 },
    ],
    hopper: { x: -92, y: -236, a: -0.12 },
    stacks: [{ x: -122, y: -196, a: -0.14, key: 'bin_stack' }, { x: -150, y: -180, a: -0.24, key: 'bin_stack' }],
    antenna: { x: -146, y: -124, key: 'bin_antenna_d' },
    hip: { x: 108, y: -150 },
    rest: { x: 164, y: -62 },
    wind: { x: 92, y: -112 },
    hit: { x: 222, y: -90 },
    windS: 1,
    hitS: 1,
    forge: { x: 262, y: -28 },
    endOn: false,
    boot: 'bin_boot',
    lamps: [],
    lampTint: 0,
    chute: null,
  },
  // Head-on: its right side (the kicker, the conveyor, the stacks behind) on our left.
  front: {
    tubes: FAN,
    hopper: { x: 0, y: -240, a: 0 },
    stacks: [{ x: -84, y: -198, a: -0.06, key: 'bin_stack' }, { x: -122, y: -184, a: -0.16, key: 'bin_stack' }],
    antenna: { x: 132, y: -132, key: 'bin_antenna' },
    hip: { x: -140, y: -156 },
    rest: { x: -142, y: -64 },
    wind: { x: -142, y: -116 },
    hit: { x: -148, y: -4 },
    windS: 0.86,
    hitS: 1.3,
    forge: { x: -146, y: 16 },
    endOn: true,
    boot: 'bin_bootF',
    lamps: [{ x: -58, y: -80 }, { x: 58, y: -80 }, { x: -112, y: -91 }, { x: 112, y: -91 }],
    lampTint: 0xfff0b0,
    chute: { x: -70, y: -150 },
  },
  // From behind: its right side on our right; the kicker far off at the front, kicking away up the screen.
  back: {
    tubes: FAN,
    hopper: { x: 0, y: -232, a: 0 },
    stacks: [{ x: 84, y: -198, a: 0.06, key: 'bin_stack' }, { x: 122, y: -184, a: 0.16, key: 'bin_stack' }],
    antenna: { x: -132, y: -132, key: 'bin_antenna' },
    hip: { x: 140, y: -156 },
    rest: { x: 142, y: -64 },
    wind: { x: 142, y: -80 },
    hit: { x: 158, y: -238 },
    windS: 1.05,
    hitS: 0.76,
    forge: { x: 150, y: -156 },
    endOn: true,
    boot: 'bin_bootB',
    lamps: [{ x: -78, y: -103 }, { x: 78, y: -103 }, { x: -112, y: -91 }, { x: 112, y: -91 }],
    lampTint: 0xff3030,
    chute: { x: 70, y: -150 },
  },
};

/** One view's parts. */
interface Rig {
  view: View;
  geo: Geo;
  box: Box;
  heat: Img;
  antenna: Img;
  bulb: Img;
  hopper: Img;
  stacks: Img[];
  tubes: Img[];
  flashes: Img[];
  chamber: Img;
  coreGlow: Img;
  core: Img;
  swirl: Img;
  cage: Img;
  cageHeat: Img;
  /** Profile: the chassis, the tracks, their wheels; head-on and behind: the hull and the two track ends. */
  hull: Img;
  tracks: Img[];
  wheels: Img[];
  treadGfx: Phaser.GameObjects.Graphics;
  belt: Img[];
  chute: Img | null;
  lamps: Img[];
  hip: Img;
  thigh: Img;
  shin: Img;
  boot: Img;
  forge: Img;
  forgeGlow: Img;
}

/** Two-bone IK: the knee between hip and ankle (bend picks the side). */
function knee(hx: number, hy: number, fx: number, fy: number, bend: number): P {
  const L1 = IC_LEG.thigh;
  const L2 = IC_LEG.shin;
  const dx = fx - hx;
  const dy = fy - hy;
  const d = Math.max(Math.abs(L1 - L2) + 1, Math.min(L1 + L2 - 0.5, Math.hypot(dx, dy)));
  const a = Math.atan2(dy, dx);
  const A = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  return { x: hx + Math.cos(a + bend * A) * L1, y: hy + Math.sin(a + bend * A) * L1 };
}

export class InfernoLook extends BossLook {
  private rigs!: Record<View, Rig>;
  private steamT = 0;
  private recoil = [0, 0, 0];
  private tread = 0;
  private beltT = 0;
  private castT = 9;
  private shots = SHOTS;
  private kickT = 9;
  private kickFace: Dir = 2;
  private prevKick = false;
  private ankle: P = { x: 0, y: 0 };
  private bootA = 0;
  private bootS = 1;
  private pulse = 0;
  private fireT = 0;
  private smokeT = 0;
  private pingT = 0;
  private spark = 0;
  private remotes = new Map<number, number>();
  private sag = 0;
  private boom = false;

  protected build(): void {
    this.blush = false;
    this.rigs = { front: this.makeRig('front'), back: this.makeRig('back'), side: this.makeRig('side') };
  }

  private makeRig(view: View): Rig {
    const g = GEO[view];
    const box = this.box();
    const r = { view, geo: g, box, stacks: [], tubes: [], flashes: [], tracks: [], wheels: [], belt: [], lamps: [], chute: null } as unknown as Rig;
    const glow = (tint: number, s: number) => this.glow(box, tint, s, 'bin_glow');
    r.heat = glow(FIRE, 3.2).setPosition(0, CORE_Y).setAlpha(0.2);
    const antenna = () => {
      r.antenna = this.part(g.antenna.key, box).setPosition(g.antenna.x, g.antenna.y);
      r.bulb = glow(0xff3030, 0.4);
    };
    const hopper = () => {
      r.hopper = this.part('bin_hopper', box).setPosition(g.hopper.x, g.hopper.y).setRotation(g.hopper.a);
    };
    const stacks = () => {
      for (const st of g.stacks) r.stacks.push(this.part(st.key, box).setPosition(st.x, st.y).setRotation(st.a));
    };
    const tubes = () => {
      for (const t of g.tubes) {
        r.flashes.push(this.part('bin_flash', box, false).setBlendMode(Phaser.BlendModes.ADD).setVisible(false));
        r.tubes.push(this.part(t.key, box).setPosition(t.x, t.y).setRotation(t.a).setScale(1, t.sy));
      }
    };
    const core = () => {
      r.chamber = this.part('bin_chamber', box).setPosition(0, CORE_Y);
      r.coreGlow = glow(ORANGE, 1.4).setPosition(0, CORE_Y);
      r.core = this.part('bin_core', box, false).setPosition(0, CORE_Y);
      r.swirl = this.part('bin_swirl', box, false).setPosition(0, CORE_Y).setBlendMode(Phaser.BlendModes.ADD);
      r.cage = this.part('bin_cage', box).setPosition(0, CORE_Y);
      r.cageHeat = glow(FIRE, 1.8).setPosition(0, CORE_Y).setAlpha(0);
    };
    const leg = () => {
      r.forgeGlow = glow(ORANGE, 0.6).setVisible(false);
      // From behind the forged bomb is beyond the boot (further from us): drawn under it.
      if (view === 'back') r.forge = this.part('bin_hotBomb', box, false).setVisible(false);
      r.thigh = this.part('bin_thigh', box);
      r.shin = this.part('bin_shin', box);
      box.bringToTop(r.thigh);
      r.boot = this.part(g.boot, box);
      r.hip = this.part('bin_hip', box).setPosition(g.hip.x, g.hip.y);
      if (view !== 'back') r.forge = this.part('bin_hotBomb', box, false).setVisible(false);
    };
    const lamps = () => {
      for (const l of g.lamps) r.lamps.push(glow(g.lampTint, 0.3).setPosition(l.x, l.y));
    };
    const ends = () => {
      for (const s of [-1, 1]) r.tracks.push(this.part('bin_trackF', box).setPosition(s * 112, 0));
      r.treadGfx = this.scene.add.graphics();
      box.add(r.treadGfx);
    };
    const chute = () => {
      r.chute = this.part('bin_chute', box).setPosition(g.chute!.x, g.chute!.y);
      r.belt.push(this.part('bin_bomb', box));
    };
    if (view === 'side') {
      r.tracks.push(this.part('bin_tracks_d', box).setPosition(0, -14));
      antenna();
      hopper();
      stacks();
      tubes();
      core();
      r.hull = this.part('bin_chassis', box).setPosition(0, CHASSIS_Y);
      for (let k = 0; k < 3; k++) r.belt.push(this.part('bin_bomb', box).setScale(0.62));
      r.tracks.push(this.part('bin_tracks', box));
      r.treadGfx = this.scene.add.graphics();
      box.add(r.treadGfx);
      for (let k = 0; k < 6; k++) r.wheels.push(this.part('bin_wheel', box).setPosition(-120 + k * 48, TRACK_CY));
      leg();
    } else if (view === 'front') {
      antenna();
      stacks();
      hopper();
      tubes();
      core();
      r.hull = this.part('bin_hullF', box).setPosition(0, -22);
      ends();
      lamps();
      chute();
      leg();
    } else {
      leg();
      tubes();
      core();
      hopper();
      r.hull = this.part('bin_hullB', box).setPosition(0, -22);
      ends();
      lamps();
      chute();
      stacks();
      antenna();
    }
    box.setVisible(false);
    return r;
  }

  /** Facing the cadet to kick (the way the bomb goes) until the kick has followed through. */
  protected override forcedFacing(b: BossState, w: World): Dir | null {
    if (b.dead) return null;
    if (b.action === 'kick') {
      const p = w.players.reduce((a, q) => (!q.dead && Math.hypot(q.x - b.x, q.y - b.y) < Math.hypot(a.x - b.x, a.y - b.y) ? q : a), w.player);
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      // Chosen once as the kick starts, as the brain picks the bomb's way.
      if (!this.prevKick) this.kickFace = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
      return this.kickFace;
    }
    if (this.kickT < KICK_OUT) return this.kickFace;
    return super.forcedFacing(b, w);
  }

  protected pose(b: BossState, w: World, time: number): void {
    const dt = this.dt;
    const view = this.faceView;
    const flip = this.faceFlip;
    const R = this.rigs[view];
    const g = R.geo;
    const side = view === 'side';
    if (this.turned) {
      for (const v of ['front', 'back', 'side'] as const) this.rigs[v].box.setVisible(v === view);
      this.ankle = { ...g.rest };
      this.bootS = 1;
    }
    const kicking = b.action === 'kick';
    const rage = b.enraged && !b.dead;
    const dk = b.dead ? clamp01(b.timer / 1.1) : 0;

    // --- The scatter: ten shots from the tubes in turn.
    if (this.began(b, 'cast')) {
      this.castT = 0;
      this.shots = 0;
    }
    this.castT += dt;
    while (this.shots < SHOTS && this.castT >= this.shots * SHOT_GAP) this.fire(R, [1, 0, 2][this.shots % 3]!);
    for (let i = 0; i < 3; i++) this.recoil[i] = Math.max(0, this.recoil[i]! - dt * 7);
    const casting = b.action === 'cast';

    // --- The kick: wind up (k) through the action, then the strike when it lets go.
    const k = kicking ? clamp01(1 - b.timer / 0.35) : 0;
    if (!kicking && this.prevKick) this.strike(R);
    this.prevKick = kicking;
    this.kickT += dt;

    // --- Rolling: the tracks run with its speed (forwards the way it faces), a rumble, snow thrown up behind.
    const vx = this.vel.x;
    const vy = this.vel.y;
    const speed = Math.hypot(vx, vy);
    const fwd = side ? vx * flip : view === 'front' ? vy : -vy;
    this.tread += fwd * dt;
    const rumble = Math.min(1, speed / 150) * Math.sin(time * 40) * 1.2;
    const recoilAll = Math.max(...this.recoil);
    this.sag = lerp(this.sag, b.dead ? 26 * smooth(dk) : 0, Math.min(1, dt * 5));
    const kickLean = kicking ? -smooth(k) * 0.05 : this.kickT < 0.3 ? hump(this.kickT / 0.3) * 0.06 : 0;
    // It leans into its motion in profile (and rocks back with the kick); head-on it dips and rises instead.
    const lean = side ? Math.max(-1, Math.min(1, fwd / 230)) * 0.03 + kickLean + (b.dead ? smooth(dk) * 0.08 : 0) : 0;
    const dip = side ? 0 : (view === 'front' ? 1 : -1) * Math.max(-1, Math.min(1, fwd / 230)) * 3 - kickLean * 40;
    const bodyY = rumble + recoilAll * 5 + this.sag + (casting ? 2 : 0) + dip;
    R.box.setPosition(0, bodyY).setScale(flip, 1 - recoilAll * 0.02).setRotation(lean);
    // The tracks stay on the ground under the rocking body.
    for (const t of R.tracks) t.setY(-bodyY + (side && t === R.tracks[0] ? -14 : 0));
    R.wheels.forEach((wh) => wh.setRotation(this.tread / 17).setY(TRACK_CY - bodyY));
    if (side) this.drawTread(R, -bodyY);
    else this.drawEnds(R, -bodyY, view === 'back');
    this.shadow.setPosition(0, 2).setScale(side ? 3.6 : 3.2, 1.2).setAlpha(0.6);
    if (speed > 40 && Math.random() < 0.35) {
      // Snow kicked up off the tracks' trailing ends.
      const back = side ? { x: -Math.sign(vx || 1) * (130 + Math.random() * 20), y: -8 } : { x: (Math.random() < 0.5 ? -112 : 112), y: view === 'front' ? -70 : 2 };
      this.puff('smoke', back.x, back.y, { vx: -vx * 0.3 + (Math.random() - 0.5) * 40, vy: -30 - Math.random() * 30 - vy * 0.3, drag: 2, life: 0.7, s0: 0.3, s1: 0.8, alpha: 0.45, tint: 0xe8f4ff, world: true, back: view === 'front' });
    }
    // Lamps: headlights burning, tail lamps glowing; flickering out at death.
    R.lamps.forEach((l, i) => l.setScale((i < 2 ? 0.34 : 0.2) + Math.sin(time * 3 + i) * 0.01).setAlpha(b.dead ? (Math.random() < 0.5 ? 0.2 : 0.8) * (1 - dk) : rage && view === 'back' ? 0.7 + Math.sin(time * 14) * 0.3 : 0.85));

    // --- The core: churning, pulsing; flaring as it fires; white-hot enraged; guttering out at death.
    this.pulse += dt * (rage ? 9 : 3.5);
    const flare = Math.max(recoilAll, k * 0.6, this.kickT < 0.2 ? 1 - this.kickT / 0.2 : 0);
    const flick = b.dead ? (Math.random() < 0.4 ? 0.3 : 1) * (1 - dk) : 1;
    const coreS = (1 + Math.sin(this.pulse) * 0.03 + flare * 0.06 + (rage ? 0.05 : 0)) * (b.dead ? 1 - dk * 0.6 : 1);
    R.core.setRotation(time * (rage ? 1.5 : 0.6)).setScale(coreS).setTint(b.dead ? 0x803020 : rage ? 0xffffff : 0xffa860).setAlpha(Math.max(0.15, flick));
    R.swirl.setRotation(-time * (rage ? 2.6 : 1.1)).setScale(coreS * 0.95).setTint(rage ? 0xffffe0 : 0xffd080).setAlpha((rage ? 0.75 : 0.45) * flick);
    R.coreGlow.setTint(rage ? 0xfff0c0 : ORANGE).setScale((1.45 + Math.sin(this.pulse) * 0.08 + flare * 0.3 + (rage ? 0.5 : 0)) * coreS).setAlpha(0.85 * flick);
    R.heat.setTint(rage ? 0xffa040 : FIRE).setScale(3.3 + (rage ? 0.8 : 0) + Math.sin(this.pulse * 0.5) * 0.15).setAlpha(b.dead ? 0.15 * (1 - dk) : rage ? 0.4 : 0.16 + flare * 0.1);
    R.cageHeat.setScale(1.9 + Math.sin(this.pulse) * 0.1).setTint(rage ? 0xff6020 : FIRE).setAlpha(rage ? 0.4 + Math.sin(this.pulse * 1.3) * 0.15 : 0);

    // --- Fire pouring out of the cage enraged; embers rising off it always; heavier smoke as it dies.
    this.fireT -= dt;
    if (this.fireT <= 0) {
      this.fireT = rage ? 0.022 : b.dead ? 0.03 : 0.12;
      const a = -PI / 2 + (Math.random() - 0.5) * (rage ? 3.4 : 1.6);
      const r = 66 + Math.random() * 12;
      const x = Math.cos(a) * r;
      const y = CORE_Y + bodyY + Math.sin(a) * r;
      if (rage || b.dead) {
        this.puff('bin_fire', x, y, { vx: Math.cos(a) * 120 + (Math.random() - 0.5) * 40, vy: Math.sin(a) * 90 - 160, drag: 1.5, life: 0.4 + Math.random() * 0.25, s0: 0.9 + Math.random() * 0.5, s1: 0.25, alpha: 1, rot: (Math.random() - 0.5) * 0.4 });
        if (Math.random() < 0.4) this.puff('bin_flame', x, y, { vx: Math.cos(a) * 100, vy: -180, drag: 1.5, life: 0.35, s0: 1, s1: 0.4, alpha: 0.8, add: true, tint: GOLD, rot: 0 });
      } else {
        this.puff('spark', x * 0.6, CORE_Y + bodyY - 110, { vx: (Math.random() - 0.5) * 40, vy: -80 - Math.random() * 60, life: 0.9, s0: 0.35, s1: 0.1, alpha: 1, add: true, tint: ORANGE });
      }
    }
    // Flames licking from the tube mouths enraged.
    if (rage && Math.random() < 0.5) {
      const i = Math.floor(Math.random() * 3);
      const m = this.muzzle(R, i);
      const a = R.tubes[i]!.rotation * flip;
      this.puff('bin_fire', m.x * flip, m.y + bodyY, { vx: Math.sin(a) * 60, vy: -150, drag: 1, life: 0.35, s0: 0.8, s1: 0.25, alpha: 1, rot: a });
    }
    // Its stacks belch smoke (black and fiery enraged, a column as it dies), puffing hard as it fires.
    this.smokeT -= dt;
    if (this.smokeT <= 0) {
      this.smokeT = b.dead ? 0.05 : casting || rage ? 0.07 : 0.2;
      const st = R.stacks[Math.random() < 0.5 ? 0 : 1]!;
      const a = st.rotation * flip;
      const sx = st.x * flip + Math.sin(a) * 124;
      const sy = st.y - Math.cos(a) * 124 + bodyY;
      this.puff('smoke', sx, sy, { vx: Math.sin(a) * 40 - vx * 0.3 + (Math.random() - 0.5) * 20, vy: -110 - Math.random() * 50, drag: 1, life: 1.3, s0: 0.35, s1: 1.4, alpha: 0.6, tint: b.dead || rage ? 0x24222a : 0x5a5866, world: true });
      if (rage || casting) this.puff('bin_fire', sx, sy, { vx: Math.sin(a) * 50, vy: -170, drag: 1.5, life: 0.3, s0: 0.8, s1: 0.3, alpha: 1, rot: a });
    }
    R.stacks.forEach((st, i) => st.setScale(1, 1 + (casting ? Math.sin(time * 40 + i) * 0.03 : 0)));
    // The ice melts under it: a glowing wet patch, steam hissing up round its tracks.
    const melt = b.dead ? 1 - dk : 1;
    const patch = side ? 1 : 0.86;
    this.under.fillStyle(0x9ad8f0, 0.35 * melt).fillEllipse(0, -6, 380 * patch, 92);
    this.under.fillStyle(rage ? 0xffa040 : 0xff7a2a, (rage ? 0.32 : 0.18) * melt + flare * 0.08).fillEllipse(0, -8, 320 * patch, 70);
    this.under.fillStyle(0xffe0a0, (rage ? 0.25 : 0.1) * melt).fillEllipse(0, -10, 180, 34);
    this.steamT -= dt;
    if (this.steamT <= 0 && !b.dead) {
      this.steamT = rage ? 0.08 : 0.2;
      const sx = (Math.random() < 0.5 ? -1 : 1) * (side ? 100 + Math.random() * 80 : 70 + Math.random() * 70);
      this.puff('puff', sx, -6, { vx: (Math.random() - 0.5) * 30, vy: -60 - Math.random() * 40, drag: 1, life: 1, s0: 0.3, s1: 1.1, alpha: 0.5, tint: 0xf4faff, world: true });
    }

    // --- The tubes: recoiling along their axes; muzzle flashes; drooping at death.
    R.tubes.forEach((t, i) => {
      const d = g.tubes[i]!;
      const a = d.a + (b.dead ? (side ? (i - 1) * 0.3 + 0.2 : Math.sign(d.a || 1) * 0.4) * smooth(dk) : 0) + Math.sin(time * 2 + i) * 0.01;
      const r = this.recoil[i]! * 16 * d.sy;
      t.setPosition(d.x - Math.sin(a) * r, d.y + Math.cos(a) * r).setRotation(a);
      const fl = R.flashes[i]!;
      const on = this.recoil[i]! > 0.45;
      fl.setVisible(on && !b.dead);
      if (on) {
        const m = this.muzzle(R, i);
        const kf = (this.recoil[i]! - 0.45) / 0.55;
        fl.setPosition(m.x, m.y).setRotation(a).setScale(0.6 + kf * 0.7, (0.7 + kf * 0.9) * d.sy).setTint(rage ? 0xffffd0 : GOLD).setAlpha(Math.min(1, kf * 1.6));
      }
    });

    // --- The conveyor: bombs riding from the hopper to the kicker, faster as it winds up a kick. In profile along
    // its flank; head-on, coming out of the chute at us; from behind, dropping in and riding away.
    this.beltT += dt * (b.dead ? 0 : kicking ? 3 : 0.55);
    if (side) {
      R.belt.forEach((bm, i) => {
        const t = (this.beltT * 0.5 + i / 3) % 1;
        bm.setPosition(lerp(BELT.x0, BELT.x1, t), BELT.y - Math.sin(t * PI * 6) * 0.6).setRotation(t * 6).setAlpha(t > 0.92 ? (1 - t) / 0.08 : t < 0.08 ? t / 0.08 : 1);
      });
    } else {
      const c = g.chute!;
      const t = (this.beltT * 0.5) % 1;
      const toUs = view === 'front' ? t : 1 - t;
      const bm = R.belt[0]!;
      bm.setPosition(c.x, c.y - 10 + toUs * 6 - (view === 'back' ? hump(t * 1.4) * 6 : 0)).setScale(0.34 + toUs * 0.3).setRotation(Math.sin(t * PI * 4) * 0.2);
      bm.setAlpha(view === 'front' ? (t > 0.85 ? (1 - t) / 0.15 : Math.min(1, t / 0.15)) : t > 0.85 ? (1 - t) / 0.15 : Math.min(1, t / 0.1));
      R.chute!.setPosition(c.x, c.y);
    }
    R.hopper.setRotation(g.hopper.a + recoilAll * 0.04 * Math.sin(time * 50));

    // --- The kicker leg: planted; drawn back while the bomb is forged; the kick out the way it faces; recovery.
    let goal: P = { x: g.rest.x + (side ? Math.sin(time * 2) * 2 : 0), y: g.rest.y + (side ? 0 : Math.sin(time * 2) * 1.5) };
    let bootGoal = 0;
    let sGoal = 1;
    if (kicking) {
      const wind = smooth(k / 0.85);
      goal = { x: lerp(g.rest.x, g.wind.x, wind), y: lerp(g.rest.y, g.wind.y, wind) };
      bootGoal = side ? -wind * 0.7 : 0;
      sGoal = lerp(1, g.windS, wind);
    } else if (this.kickT < KICK_OUT) {
      const t = this.kickT / KICK_OUT;
      const out = t < 0.25 ? smooth(t / 0.25) : 1 - smooth((t - 0.25) / 0.75);
      goal = { x: lerp(g.rest.x, g.hit.x, out), y: lerp(g.rest.y, g.hit.y, out) };
      bootGoal = side ? out * 0.25 : 0;
      sGoal = lerp(1, g.hitS, out);
    }
    if (b.dead) {
      goal = { x: g.rest.x + (side ? 10 : 0), y: g.rest.y + 10 };
      bootGoal = side ? 0.2 : 0;
    }
    const fast = kicking || this.kickT < KICK_OUT ? 26 : 8;
    const kf = Math.min(1, dt * fast);
    this.ankle.x = lerp(this.ankle.x, goal.x, kf);
    this.ankle.y = lerp(this.ankle.y, goal.y, kf);
    this.bootA = lerp(this.bootA, bootGoal, kf);
    this.bootS = lerp(this.bootS, sGoal, kf);
    const hy = g.hip.y + (b.dead ? 10 : 0);
    if (g.endOn) {
      // Seen end on the leg is a straight column from the hip to the boot, foreshortened as it reaches at or away.
      const dx = this.ankle.x - g.hip.x;
      const dy = this.ankle.y - hy;
      const len = Math.max(8, Math.hypot(dx, dy));
      const a = Math.atan2(dy, dx) - PI / 2;
      const s = len / (IC_LEG.thigh + IC_LEG.shin);
      const kn = { x: g.hip.x + dx * 0.5, y: hy + dy * 0.5 };
      R.thigh.setPosition(g.hip.x, hy).setRotation(a).setScale(this.bootS * 0.95, s);
      R.shin.setPosition(kn.x, kn.y).setRotation(a).setScale(this.bootS * 0.95, s);
    } else {
      const kn = knee(g.hip.x, hy, this.ankle.x, this.ankle.y, -1);
      R.thigh.setPosition(g.hip.x, hy).setRotation(Math.atan2(kn.y - hy, kn.x - g.hip.x) - PI / 2);
      R.shin.setPosition(kn.x, kn.y).setRotation(Math.atan2(this.ankle.y - kn.y, this.ankle.x - kn.x) - PI / 2);
    }
    R.boot.setPosition(this.ankle.x, this.ankle.y).setRotation(this.bootA).setScale(this.bootS);
    R.hip.setPosition(g.hip.x, hy).setRotation(side ? -this.ankle.x * 0.02 : (this.ankle.y - g.rest.y) * 0.01);
    // The forge: a bomb glowing at its toe as it winds up (red, then white-hot), gone with the kick.
    R.forge.setVisible(kicking);
    R.forgeGlow.setVisible(kicking);
    if (kicking) {
      const gk = smooth(k / 0.7);
      const f = g.forge;
      const fs = view === 'front' ? 1.15 : view === 'back' ? 0.8 : 1;
      R.forge.setPosition(f.x, f.y).setScale((0.6 + gk * 0.6) * fs).setTint(gk < 0.6 ? 0xff6a30 : 0xffd090).setRotation(time * 4);
      R.forgeGlow.setPosition(f.x, f.y).setScale((0.7 + gk * 0.8 + Math.sin(time * 30) * 0.06) * fs).setTint(gk < 0.6 ? FIRE : GOLD).setAlpha(0.9);
      if (Math.random() < 0.5) this.puff('spark', f.x * flip, f.y + bodyY, { vx: (Math.random() - 0.5) * 220, vy: -80 - Math.random() * 160, g: 500, life: 0.4, s0: 0.35, s1: 0.1, alpha: 1, add: true, tint: GOLD, back: view === 'back' });
    }

    // --- The detonator: it pings while its remote bombs are armed, and sparks when one goes off on its signal.
    const top = { x: g.antenna.x, y: g.antenna.y - 166 };
    let armed = 0;
    const seen = new Set<number>();
    for (const bm of w.bombs) {
      if (bm.bossRemote === undefined) continue;
      seen.add(bm.id);
      if (w.time >= bm.bossRemote) armed++;
      this.remotes.set(bm.id, bm.fuse);
    }
    const tx = top.x * flip;
    const ty = top.y + bodyY;
    for (const [id] of this.remotes) {
      if (!seen.has(id)) {
        this.remotes.delete(id);
        this.signal(tx, ty);
      }
    }
    this.spark = Math.max(0, this.spark - dt * 3);
    this.pingT -= dt;
    if (armed > 0 && this.pingT <= 0 && !b.dead) {
      this.pingT = 0.7;
      this.puff('ring', tx, ty, { life: 0.6, s0: 0.15, s1: 0.9, alpha: 0.8, add: true, tint: 0xff4040, rot: 0 });
    }
    const blink = armed > 0 ? Math.floor(time * 8) % 2 : Math.floor(time * 1.5) % 2;
    R.bulb.setPosition(top.x, top.y).setScale(0.35 + blink * 0.15 + this.spark * 0.6).setAlpha(b.dead ? 0 : 0.5 + blink * 0.4 + this.spark * 0.4);
    if (armed > 0 && Math.random() < 0.15) this.arc(tx, ty, tx + (Math.random() - 0.5) * 50, ty + 20 + Math.random() * 30, 0xff8080, 0.7);
    if (this.spark > 0.3) {
      for (let i = 0; i < 2; i++) this.arc(tx, ty, tx + (Math.random() - 0.5) * 160, ty - 40 - Math.random() * 90, 0xffe0e0, this.spark);
    }

    // --- Death: sparks and fire spit from it, the core gutters and bursts; scrap flies.
    if (b.dead) {
      if (Math.random() < 0.55) this.burst((Math.random() - 0.5) * 220, -60 - Math.random() * 240, 3, 260, Math.random() < 0.5 ? GOLD : ORANGE);
      if (Math.random() < 0.3) this.puff('bin_scrap', (Math.random() - 0.5) * 200, -200, { vx: (Math.random() - 0.5) * 360, vy: -260, g: 1200, life: 0.8, s0: 1, s1: 0.8, alpha: 1, spin: 12, world: true });
      if (dk > 0.75 && !this.boom) {
        this.boom = true;
        this.puff('bin_glow', 0, CORE_Y + bodyY, { life: 0.5, s0: 1.5, s1: 5, alpha: 1, add: true, tint: 0xfff0c0 });
        this.puff('shock', 0, CORE_Y + bodyY, { life: 0.5, s0: 0.5, s1: 4, alpha: 0.9, add: true, tint: ORANGE, rot: 0 });
        this.burst(0, CORE_Y + bodyY, 24, 520, GOLD);
      }
    }
  }

  /** Where a tube's mouth is (the view's px, unmirrored). */
  private muzzle(R: Rig, i: number): P {
    const t = R.tubes[i]!;
    const L = TUBE_LEN * R.geo.tubes[i]!.sy;
    return { x: t.x + Math.sin(t.rotation) * L, y: t.y - Math.cos(t.rotation) * L };
  }

  /** One mortar shot: the tube kicks, fire and smoke out of its mouth, a bomb flying up off the screen. */
  private fire(R: Rig, i: number): void {
    this.shots++;
    this.recoil[i] = 1;
    const flip = R.box.scaleX;
    const m = this.muzzle(R, i);
    const a = R.geo.tubes[i]!.a * flip;
    const x = m.x * flip;
    const y = m.y + R.box.y;
    const ux = Math.sin(a);
    const uy = -Math.cos(a);
    this.puff('bin_bomb', x, y, { vx: ux * 700, vy: uy * 1300, life: 0.7, s0: 1.1, s1: 0.8, alpha: 1, spin: 10 });
    this.puff('bin_fire', x, y, { vx: ux * 200, vy: uy * 300, drag: 3, life: 0.25, s0: 1.4, s1: 0.4, alpha: 1, rot: a });
    for (let k = 0; k < 3; k++) {
      this.puff('smoke', x + ux * 10, y, { vx: ux * 120 + (Math.random() - 0.5) * 90, vy: uy * 120 - Math.random() * 40, drag: 2.5, life: 0.9, s0: 0.4, s1: 1.3, alpha: 0.6, tint: 0x605860, world: true });
    }
    this.burst(x, y, 5, 260, GOLD);
    this.puff('bin_glow', x, y, { life: 0.15, s0: 0.6, s1: 1.1, alpha: 0.9, add: true, tint: ORANGE });
  }

  /** The kick lands: a burst of sparks off the boot, a ring of air, the bomb sent on its way (the way it faces). */
  private strike(R: Rig): void {
    this.kickT = 0;
    const flip = R.box.scaleX;
    const h = R.geo.hit;
    const x = (R.view === 'side' ? 270 : h.x) * flip;
    const y = R.box.y + (R.view === 'side' ? -40 : h.y + 20);
    const dx = R.view === 'side' ? flip : 0;
    const dy = R.view === 'front' ? 1 : R.view === 'back' ? -1 : 0;
    this.burst(x, y, 12, 360, GOLD, { back: R.view === 'back' });
    this.puff('ring', x, y, { life: 0.3, s0: 0.3, s1: 1.4, alpha: 0.9, add: true, tint: 0xfff0d0, rot: 0 });
    this.puff('bin_glow', x, y, { life: 0.2, s0: 0.6, s1: 1.4, alpha: 0.8, add: true, tint: ORANGE });
    for (let k = 0; k < 3; k++) this.puff('smoke', x, y + 20, { vx: dx * (80 + Math.random() * 120) + (Math.random() - 0.5) * 60, vy: -20 + dy * (60 + Math.random() * 80), drag: 2, life: 0.6, s0: 0.3, s1: 0.9, alpha: 0.5, tint: 0xe8f0ff, world: true });
  }

  /** A remote bomb goes off on its signal: the antenna crackles, rings of signal pulse out. */
  private signal(x: number, y: number): void {
    this.spark = 1;
    this.burst(x, y, 10, 300, 0xff8080);
    this.puff('ring', x, y, { life: 0.4, s0: 0.2, s1: 1.6, alpha: 1, add: true, tint: 0xff5050, rot: 0 });
    this.puff('ring', x, y, { life: 0.6, s0: 0.2, s1: 2.4, alpha: 0.7, add: true, tint: 0xffa0a0, rot: 0 });
  }

  /** A crackling arc (root px). */
  private arc(x0: number, y0: number, x1: number, y1: number, col: number, k: number): void {
    const n = 5;
    const pts: P[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const off = i === 0 || i === n ? 0 : (Math.random() - 0.5) * 22;
      pts.push({ x: lerp(x0, x1, t) + off, y: lerp(y0, y1, t) + off * 0.5 });
    }
    for (const [wd, c, a] of [[6, 0xff3030, 0.35], [2, col, 1]] as const) {
      this.gfx.lineStyle(wd, c, a * k);
      this.gfx.beginPath();
      this.gfx.moveTo(pts[0]!.x, pts[0]!.y);
      for (const q of pts.slice(1)) this.gfx.lineTo(q.x, q.y);
      this.gfx.strokePath();
    }
  }

  /** The cleats on the track belt in profile, running round its capsule by how far it has rolled. */
  private drawTread(R: Rig, oy: number): void {
    const g = R.treadGfx.clear();
    const half = IC_TRACK.w / 2 - IC_TRACK.r;
    const r = IC_TRACK.r;
    const cy = TRACK_CY + oy;
    const L = 4 * half + 2 * PI * r;
    const gap = 17;
    const n = Math.floor(L / gap);
    const off = ((this.tread % gap) + gap) % gap;
    for (let i = 0; i < n; i++) {
      let s = (i * gap + off) % L;
      let x: number;
      let y: number;
      let nx: number;
      let ny: number;
      if (s < 2 * half) {
        // The top run, going forwards.
        x = -half + s;
        y = cy - r;
        nx = 0;
        ny = -1;
      } else if ((s -= 2 * half) < PI * r) {
        const a = -PI / 2 + s / r;
        x = half + Math.cos(a) * r;
        y = cy + Math.sin(a) * r;
        nx = Math.cos(a);
        ny = Math.sin(a);
      } else if ((s -= PI * r) < 2 * half) {
        x = half - s;
        y = cy + r;
        nx = 0;
        ny = 1;
      } else {
        s -= 2 * half;
        const a = PI / 2 + s / r;
        x = -half + Math.cos(a) * r;
        y = cy + Math.sin(a) * r;
        nx = Math.cos(a);
        ny = Math.sin(a);
      }
      g.lineStyle(6, 0x08080e, 0.95).lineBetween(x - nx * 9, y - ny * 9, x + nx * 1, y + ny * 1);
      g.lineStyle(3, 0x6a6e84, 1).lineBetween(x - nx * 8, y - ny * 8, x, y);
    }
  }

  /**
   * The cleats on the two track ends, seen head-on or from behind: bars across the belt where it wraps the idler,
   * running down at us as it rolls forwards (up, away, seen from behind), squeezed where the belt curves away.
   */
  private drawEnds(R: Rig, oy: number, back: boolean): void {
    const g = R.treadGfx.clear();
    const E = IC_TRACK_END;
    const y0 = oy - E.h + E.belt0;
    const y1 = oy - E.h + E.belt1;
    const span = y1 - y0;
    const gap = 13;
    const off = ((this.tread % gap) + gap) % gap;
    const hw = E.w / 2 - 14;
    for (const cx of [-112, 112]) {
      for (let s = -gap + off; s < span; s += gap) {
        const u = clamp01((back ? span - s : s) / span);
        // Curving: the bars bunch up towards the top and bottom of the drum.
        const y = y0 + (0.5 - Math.cos(u * PI) * 0.5) * span;
        const edge = Math.sin(u * PI);
        if (edge < 0.15) continue;
        g.lineStyle(5, 0x08080e, 0.95).lineBetween(cx - hw, y, cx + hw, y);
        g.lineStyle(2.5, 0x6a6e84, 0.6 + edge * 0.4).lineBetween(cx - hw + 2, y - 1, cx + hw - 2, y - 1);
      }
    }
  }
}
