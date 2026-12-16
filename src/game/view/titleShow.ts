// The main menu's show (owner, 2026-12-16): the blue cadet sits against the rooftop wall, facing us and turned a
// little to the left. A bomb digistructs in his hand (built up as a glowing wireframe, then made solid), its fuse
// burns down, and just before it goes off he tosses it over his shoulder into the far distance, where it explodes
// in a nuclear blast. Then the next one. Everything is a pure function of the game clock (no tweens), so coming
// back to the menu or resizing the window picks the show up where it was.
import Phaser from 'phaser';
import type { SfxId } from '../../platform';
import { rng } from '../art/paint';
import { HERO_SCALE } from '../art/textures';

type Img = Phaser.GameObjects.Image;
type V = readonly [number, number];

/** One cycle, in seconds: digistruct, fuse, throw, flight; the blast runs on into the next cycle. */
export const CYCLE = 8.2;
const T_BUILT = 1.15; // digistruct done, fuse lit
const T_WIND = 4.2; // wind-up starts
const T_RELEASE = 4.72; // the bomb leaves his hand
const T_LAND = 6.05; // it lands far away: the blast
const T_REST = 5.75; // the arm is back at rest
const FUSE_LEN = 15;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
const lerpV = (a: V, b: V, t: number): V => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
/** Time `t` between a and b as 0..1. */
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

// The sitting pose, in the cadet rig's own units (y down, the seat on the floor at 0,0). Left/right are the
// viewer's: his right arm (on our left) holds the bomb, his left forearm rests across his knee.
// Seated on the floor, legs out in front in a loose V (knees a little up, boots on the floor nearer to us), the whole
// pose shifted a touch to the left for the 10-degree turn.
const SHOULDER_L: V = [-22, -43];
const SHOULDER_R: V = [22, -43];
const HIP_L: V = [-8, -8];
const HIP_R: V = [8, -8];
const KNEE_L: V = [-24, -12];
const KNEE_R: V = [14, -15];
const FOOT_L: V = [-34, 10];
const FOOT_R: V = [20, 12];
const REST_ELBOW: V = [25, -28];
const REST_HAND: V = [13, -15];
// The bomb arm's keys: holding it at his side, the wind-up, the top of the throw (release), and resting empty.
const HOLD_ELBOW: V = [-29, -28];
const HOLD_HAND: V = [-26, -14];
const WIND_ELBOW: V = [-31, -25];
const WIND_HAND: V = [-34, -9];
const TOP_ELBOW: V = [-28, -57];
const TOP_HAND: V = [-20, -74];
const EMPTY_ELBOW: V = [-28, -28];
const EMPTY_HAND: V = [-23, -13];

export interface ShowLayout {
  /** The seat point on screen and the cadet's scale (screen px per rig unit). */
  x: number;
  y: number;
  scale: number;
  /** Where the bomb lands, far away on the valley floor. */
  landX: number;
  landY: number;
  /** Blast size: screen px for one "unit" (about the cap's radius / 5). */
  blast: number;
  /** Depths: the blast (behind the wall), the flying bomb (behind the cadet), the cadet, the screen flash. */
  depthBlast: number;
  depthFlight: number;
  depthCadet: number;
  depthFlash: number;
}

/** The sitting cadet: the game's own parts (painted 4x larger), posed for sitting against a wall. */
class SittingCadet {
  readonly root: Phaser.GameObjects.Container;
  private readonly k = 1 / HERO_SCALE;
  private readonly head: Img;
  private readonly torso: Img;
  private readonly upperL: Img;
  private readonly foreL: Img;
  private readonly upperR: Img;
  private readonly foreR: Img;
  private readonly padL: Img;
  private readonly padR: Img;
  /** The bomb arm, drawn in front of the head while it holds the bomb out, behind it as it goes over his shoulder. */
  readonly frontArm: Phaser.GameObjects.Container;
  readonly backArm: Phaser.GameObjects.Container;

  constructor(private readonly scene: Phaser.Scene) {
    this.root = scene.add.container(0, 0);
    const img = (key: string, x = 0, y = 0) => scene.add.image(x, y, `hero_${key}`).setScale(this.k);
    const shadow = img('shadow', -6, 4).setScale(this.k * 1.9, this.k * 1.5).setAlpha(0.9);
    const pack = img('pack_front', 0, -35).setOrigin(0.5, 1);
    const pelvis = img('pelvis', 0, -9);
    this.torso = img('torso_front', 0, -13).setOrigin(0.5, 1);
    const limb = (key: string, from: V, to: V, len: number, wide = 1) => {
      const i = img(key, from[0], from[1]).setOrigin(0.5, key.startsWith('fore') ? 0.08 : key.startsWith('upper') ? 0.13 : key.startsWith('thigh') ? 0.1 : 0.08);
      place(i, from, to, len, this.k, wide);
      return i;
    };
    const thighL = limb('thigh', HIP_L, KNEE_L, 11, 1.1);
    const thighR = limb('thigh_dark', HIP_R, KNEE_R, 11, 1.1);
    const shinL = limb('shin', KNEE_L, FOOT_L, 18.4, 1.08);
    const shinR = limb('shin_dark', KNEE_R, FOOT_R, 18.4, 1.08);
    const kneeL = img('pad', KNEE_L[0], KNEE_L[1] + 1).setScale(this.k * 0.62).setRotation(0.25);
    const kneeR = img('pad_dark', KNEE_R[0], KNEE_R[1] + 1).setScale(this.k * 0.62).setRotation(0.15);
    this.upperR = img('upper_dark').setOrigin(0.5, 0.13);
    this.foreR = img('fore_dark').setOrigin(0.5, 0.08);
    this.padR = img('pad_dark', SHOULDER_R[0], SHOULDER_R[1] - 1);
    this.upperL = img('upper').setOrigin(0.5, 0.13);
    this.foreL = img('fore').setOrigin(0.5, 0.08);
    this.padL = img('pad', SHOULDER_L[0], SHOULDER_L[1] - 1);
    this.head = img('head_front', -2, -43).setOrigin(0.5, 0.9);
    this.frontArm = scene.add.container(0, 0);
    this.backArm = scene.add.container(0, 0);
    // Back to front: shadow, jetpack, the bomb arm when it is up behind the head... then body, legs, the resting arm,
    // the head, and the bomb arm held out in front.
    this.root.add([shadow, pack, this.backArm, pelvis, this.torso, thighL, thighR, shinR, shinL, kneeR, kneeL,
      this.upperR, this.padR, this.foreR, this.padL, this.head, this.frontArm]);
  }

  /** The layer the bomb arm (and whatever its hand holds) is in right now. */
  holder(armBehind: boolean): Phaser.GameObjects.Container {
    return armBehind ? this.backArm : this.frontArm;
  }

  /** Bomb arm (elbow and hand), head tilt and the breath. `armBehind`: the arm is up behind the head. */
  pose(elbow: V, hand: V, headTilt: number, headX: number, breathe: number, armBehind: boolean, restSway: number): void {
    this.torso.setScale(this.k, this.k * (1 + breathe * 0.012));
    this.head.setPosition(-2 + headX, -43 + breathe * 0.4 + Math.abs(headTilt) * 6).setRotation(headTilt);
    const holder = this.holder(armBehind);
    if (this.upperL.parentContainer !== holder) {
      for (const o of [this.upperL, this.foreL]) {
        o.parentContainer?.remove(o);
        holder.add(o);
      }
    }
    this.upperL.setPosition(SHOULDER_L[0], SHOULDER_L[1]);
    place(this.upperL, SHOULDER_L, elbow, 15, this.k);
    this.foreL.setPosition(elbow[0], elbow[1]);
    place(this.foreL, elbow, hand, 16.9, this.k);
    const rh: V = [REST_HAND[0] + restSway, REST_HAND[1] + Math.abs(restSway) * 0.3];
    this.upperR.setPosition(SHOULDER_R[0], SHOULDER_R[1]);
    place(this.upperR, SHOULDER_R, REST_ELBOW, 15, this.k);
    this.foreR.setPosition(REST_ELBOW[0], REST_ELBOW[1]);
    place(this.foreR, REST_ELBOW, rh, 16.9, this.k);
    this.padL.setRotation(Math.atan2(elbow[1] - SHOULDER_L[1], elbow[0] - SHOULDER_L[0]) * 0.15);
  }
}

/** Points a limb image (pivot at `from`) at `to`, stretched to the distance (len = its own pivot-to-joint length). */
function place(i: Img, from: V, to: V, len: number, k: number, wide = 1): void {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  i.setRotation(Math.atan2(-dx, dy));
  const d = Math.hypot(dx, dy);
  i.setScale(k * wide, k * Phaser.Math.Clamp(d / len, 0.45, 1.6));
}

/**
 * The far-off nuclear blast: a flash, a fireball that swells and climbs, a ground shockwave and dust, then the
 * mushroom cloud: a column of smoke under a broad, rolling cap that glows from inside at first and cools to smoke
 * lit by the sunset, drifting apart over a few seconds. Sizes in `u` (screen px): the cap ends about 5u wide each
 * side, 9u up.
 */
class Blast {
  private readonly parts: { img: Img; fn: (age: number, img: Img) => void }[] = [];
  readonly done: number = 7.5;

  constructor(scene: Phaser.Scene, x: number, y: number, u: number, depth: number, seed: number) {
    const r = rng(seed);
    const add = (blend: boolean, fn: (age: number, img: Img) => void, key = 'puff') => {
      const img = scene.add.image(x, y, key).setDepth(depth).setVisible(false);
      if (blend) img.setBlendMode(Phaser.BlendModes.ADD);
      this.parts.push({ img, fn });
    };
    const capY = (a: number) => y - u * (1.2 + smooth(span(a, 0.05, 3.2)) * 7.8);
    const capR = (a: number) => u * (1.2 + smooth(span(a, 0.05, 3.4)) * 3.9 + Math.max(0, a - 3.4) * 0.25);
    const fadeOut = (a: number) => 1 - span(a, 3.8, 7.2);
    // The glow it throws over the sky and the valley.
    add(true, (a, i) => {
      const k = a < 0.12 ? a / 0.12 : Math.max(0, 1 - (a - 0.12) / 3.2);
      i.setVisible(k > 0).setPosition(x, y - u * 3).setScale((u * 30) / 64, (u * 18) / 64).setTint(0xff8a4a).setAlpha(0.7 * k);
    });
    // Ground shockwave: a flat ring racing outwards.
    add(true, (a, i) => {
      const k = span(a, 0.05, 1.5);
      i.setVisible(k > 0 && k < 1).setPosition(x, y + u * 0.2).setScale((u * (2 + k * 30)) / 128, (u * (0.4 + k * 5)) / 128).setAlpha(0.95 * (1 - k));
    }, 'shock');
    // Dust rolling out along the ground.
    for (let n = 0; n < 12; n++) {
      const side = n % 2 ? 1 : -1;
      const reach = (1.5 + r() * 6.5) * side;
      const delay = 0.1 + r() * 0.35;
      add(false, (a, i) => {
        const k = span(a, delay, delay + 3.6);
        i.setVisible(k > 0 && k < 1).setPosition(x + u * reach * smooth(Math.min(1, k * 1.8)), y - u * (0.4 + k * 1.2))
          .setScale((u * (2.2 + k * 3)) / 64, (u * (1.5 + k * 2)) / 64).setTint(smokeTint(a, 0.6)).setAlpha(0.85 * (1 - k));
      });
    }
    // The stem: a column of smoke from the ground up into the cap, wider at the bottom, glowing low down at first.
    for (let n = 0; n < 16; n++) {
      const f = n / 15;
      const wob = (r() - 0.5) * 0.45;
      add(false, (a, i) => {
        const vis = span(a, 0.15 + f * 0.5, 0.45 + f * 0.5);
        const fade = fadeOut(a);
        const top = y - capY(a) - capR(a) * 0.2;
        i.setVisible(vis > 0 && fade > 0).setPosition(x + u * wob * (1 + a * 0.25), y - top * f)
          .setScale((u * (2.3 - f * 1.1 + a * 0.16)) / 64).setTint(smokeTint(a - 0.6 * (1 - f), 0.9, 0.15 + f * 0.25))
          .setAlpha(fade * vis);
      });
    }
    // The cap: billows on a rolling ring, plus a few filling its dome.
    for (let n = 0; n < 26; n++) {
      const dome = n >= 18;
      const ang = dome ? Math.PI * (1.15 + (n - 18) * 0.1) : (n / 18) * Math.PI * 2;
      const rr2 = dome ? 0.45 + r() * 0.3 : 0.85 + r() * 0.3;
      const size = 0.9 + r() * 0.5;
      add(false, (a, i) => {
        const roll = ang + a * 0.45;
        const R = capR(a);
        const cx = x + Math.cos(roll) * R * rr2;
        const cy = capY(a) + Math.sin(roll) * R * 0.35 * rr2 - (dome ? R * 0.35 : 0);
        const fade = fadeOut(a) * Math.min(1, span(a, 0.05, 0.3) * 3);
        // Lit by the sky on top, by the fire from below.
        const shade = dome ? 0.95 : 0.55 - Math.sin(roll) * 0.3;
        i.setVisible(fade > 0).setPosition(cx, cy).setScale((R * 1.05 * size) / 64).setTint(smokeTint(a - 0.15 - (Math.sin(roll) + 1) * 0.2, 1, shade))
          .setAlpha(fade);
      });
    }
    // The fire inside: the fireball, then the cap's glowing heart, cooling to nothing.
    for (let n = 0; n < 5; n++) {
      const off = (n - 2) * 0.35;
      add(true, (a, i) => {
        const k = 1 - span(a, 0.3 + n * 0.08, 2.8 + n * 0.1);
        const R = capR(a);
        i.setVisible(k > 0).setPosition(x + off * R, capY(a) + Math.abs(off) * R * 0.15).setScale((R * (1.1 - Math.abs(off) * 0.4)) / 64)
          .setTint(fireTint(a)).setAlpha(k);
      });
    }
    // The condensation ring around the stem a moment after.
    add(true, (a, i) => {
      const k = span(a, 0.6, 2.4);
      i.setVisible(k > 0 && k < 1).setPosition(x, y - u * (3 + k * 3)).setScale((u * (6 + k * 10)) / 128, (u * (1.2 + k * 2)) / 128).setAlpha(0.6 * (1 - k));
    }, 'ring');
    // The flash itself.
    add(true, (a, i) => {
      const k = 1 - span(a, 0, 0.6);
      i.setVisible(k > 0).setPosition(x, y - u * 0.8).setScale((u * (3 + (1 - k) * 12)) / 64).setTint(0xffffff).setAlpha(k);
    });
  }

  update(age: number): void {
    for (const p of this.parts) p.fn(age, p.img);
  }

  destroy(): void {
    for (const p of this.parts) p.img.destroy();
  }
}

/** A colour along `stops` (time, rgb) at `a`. */
function mixRgb(stops: [number, [number, number, number]][], a: number): number {
  const pack = (c: [number, number, number]) => (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);
  if (a <= stops[0]![0]) return pack(stops[0]![1]);
  for (let i = 1; i < stops.length; i++) {
    const [t1, c1] = stops[i]!;
    const [t0, c0] = stops[i - 1]!;
    if (a <= t1) {
      const k = (a - t0) / (t1 - t0);
      return pack([lerp(c0[0], c1[0], k), lerp(c0[1], c1[1], k), lerp(c0[2], c1[2], k)]);
    }
  }
  return pack(stops[stops.length - 1]![1]);
}

/**
 * Smoke by age: white-hot, fiery, then dark smoke glowing red from inside, cooling to a dusky violet grey.
 * `lit`: how long the fire shows; `light` (0..1): how much of the sky's light the puff catches (tops are brighter).
 */
function smokeTint(a: number, lit: number, light = 0.6): number {
  const base = mixRgb([[0, [255, 246, 214]], [0.3, [255, 190, 100]], [0.8, [214, 96, 70]], [1.6, [128, 62, 70]], [3, [96, 70, 98]], [5, [104, 90, 120]]], a / Math.max(0.3, lit));
  // Brighten towards the lit side.
  const k = 0.75 + light * 0.45;
  const ch = (v: number) => Math.min(255, Math.round(v * k));
  return (ch((base >> 16) & 255) << 16) | (ch((base >> 8) & 255) << 8) | ch(base & 255);
}

/** The fire's colour by age: white-yellow, orange, then a deep red glow. */
function fireTint(a: number): number {
  return mixRgb([[0, [255, 250, 220]], [0.6, [255, 190, 80]], [1.6, [255, 110, 50]], [2.8, [200, 50, 40]]], a);
}

export class TitleShow {
  private readonly cadet: SittingCadet;
  private readonly held: Img;
  private readonly wire: Img;
  private readonly fuse: Phaser.GameObjects.Graphics;
  private readonly spark: Img;
  private readonly scan: Img;
  private readonly bits: Img[] = [];
  private readonly burst: Img;
  private readonly flying: Img;
  private readonly flySpark: Img;
  private readonly flash: Phaser.GameObjects.Rectangle;
  /** What his hand holds (the bomb, its wireframe, fuse and spark): it goes wherever the arm goes. */
  private readonly inHand: Phaser.GameObjects.Container;
  private readonly blasts = new Map<number, Blast>();
  private lastT = -1;

  constructor(private readonly scene: Phaser.Scene, private readonly L: ShowLayout, private readonly sfx: (id: SfxId, vol: number, rate?: number) => void) {
    this.cadet = new SittingCadet(scene);
    this.cadet.root.setPosition(L.x, L.y).setScale(L.scale).setDepth(L.depthCadet);
    // The bomb in his hand, its wireframe while it digistructs, and the fuse with its spark (in rig units).
    const bombK = 0.42 / 2; // 26-unit bomb from the 2x bomb texture
    this.held = scene.add.image(0, 0, 'hero_bomb').setOrigin(0.5, 0.56).setScale(bombK);
    this.wire = scene.add.image(0, 0, 'hero_bomb_wire').setOrigin(0.5, 0.56).setScale(bombK).setBlendMode(Phaser.BlendModes.ADD);
    this.fuse = scene.add.graphics();
    this.spark = scene.add.image(0, 0, 'spark').setBlendMode(Phaser.BlendModes.ADD);
    this.scan = scene.add.image(0, 0, 'white').setBlendMode(Phaser.BlendModes.ADD).setTint(0x9ff6ff);
    this.burst = scene.add.image(0, 0, 'ring').setBlendMode(Phaser.BlendModes.ADD).setTint(0x7ff0ff);
    for (let n = 0; n < 12; n++) this.bits.push(scene.add.image(0, 0, 'dot_cyan').setBlendMode(Phaser.BlendModes.ADD));
    this.inHand = scene.add.container(0, 0, [this.held, this.wire, this.scan, this.fuse, this.spark, ...this.bits, this.burst]);
    this.cadet.frontArm.add(this.inHand);
    // The bomb on its way to the horizon, behind him.
    this.flying = scene.add.image(0, 0, 'hero_bomb').setOrigin(0.5, 0.56).setDepth(L.depthFlight).setVisible(false);
    this.flySpark = scene.add.image(0, 0, 'spark').setBlendMode(Phaser.BlendModes.ADD).setDepth(L.depthFlight).setVisible(false);
    this.flash = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0xfff0d8, 1).setOrigin(0)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(L.depthFlash).setAlpha(0);
    scene.events.once('shutdown', () => {
      for (const b of this.blasts.values()) b.destroy();
      this.blasts.clear();
    });
  }

  /** `time`: the game clock in seconds. */
  update(time: number): void {
    const cycle = Math.floor(time / CYCLE);
    const t = time - cycle * CYCLE;
    const prev = this.lastT;
    this.lastT = t;
    const crossed = (at: number) => prev >= 0 && ((prev < at && t >= at) || (prev > t && t >= at));
    const L = this.L;

    // ---- The cadet ----
    const breathe = Math.sin(time * 2.4);
    let elbow: V = HOLD_ELBOW;
    let hand: V = HOLD_HAND;
    if (t >= T_WIND && t < T_RELEASE) {
      const k = span(t, T_WIND, T_RELEASE);
      if (k < 0.45) {
        const w = smooth(k / 0.45);
        elbow = lerpV(HOLD_ELBOW, WIND_ELBOW, w);
        hand = lerpV(HOLD_HAND, WIND_HAND, w);
      } else {
        const w = smooth((k - 0.45) / 0.55);
        elbow = lerpV(WIND_ELBOW, TOP_ELBOW, w);
        hand = lerpV(WIND_HAND, TOP_HAND, w);
      }
    } else if (t >= T_RELEASE && t < T_REST) {
      const w = smooth(span(t, T_RELEASE, T_REST));
      elbow = lerpV(TOP_ELBOW, EMPTY_ELBOW, w);
      hand = lerpV(TOP_HAND, EMPTY_HAND, w);
    } else if (t >= T_REST) {
      // Empty-handed, then reaching out for the next one as the cycle ends.
      const w = smooth(span(t, CYCLE - 0.6, CYCLE));
      elbow = lerpV(EMPTY_ELBOW, HOLD_ELBOW, w);
      hand = lerpV(EMPTY_HAND, HOLD_HAND, w);
    }
    // A little toss of the bomb in the hand while the fuse burns.
    const toss = t > T_BUILT + 0.4 && t < T_WIND - 0.2 ? Math.max(0, Math.sin(((t - T_BUILT - 0.4) / 1.25) * Math.PI * 2)) ** 2 * 5 : 0;
    // Looks at the bomb while it fizzes, a glance at us, then the no-look throw.
    let tilt = 0;
    let headX = 0;
    if (t < T_WIND) {
      const look = t < 2.6 || t > 3.5 ? 1 : 0.15;
      tilt = 0.07 * look;
      headX = -2 * look;
    } else if (t < T_LAND + 0.4) tilt = -0.035;
    const armBehind = hand[1] < -52;
    this.cadet.pose(elbow, hand, tilt, headX, breathe, armBehind, Math.sin(time * 1.3) * 0.6);
    const holder = this.cadet.holder(armBehind);
    if (this.inHand.parentContainer !== holder) {
      this.inHand.parentContainer?.remove(this.inHand);
      holder.add(this.inHand);
    }

    // ---- The bomb in his hand ----
    const inHand = t < T_RELEASE;
    const bomb: V = [hand[0] + 1, hand[1] - 11 - toss];
    const build = span(t, 0.1, 0.95);
    const solid = span(t, 0.3, 1.1);
    this.held.setVisible(inHand && solid > 0).setPosition(bomb[0], bomb[1]);
    cropUp(this.held, solid);
    this.wire.setVisible(inHand && build > 0 && t < T_BUILT + 0.15).setPosition(bomb[0], bomb[1])
      .setAlpha(t < T_BUILT ? 0.95 : 1 - span(t, T_BUILT, T_BUILT + 0.15));
    cropUp(this.wire, build);
    // The scan line sweeping up the bomb as it forms.
    const scanY = bomb[1] + 13 - build * 30;
    const chord = Math.sqrt(Math.max(0, 169 - (scanY - bomb[1]) ** 2)) * 2 + 4;
    this.scan.setVisible(build > 0 && build < 1).setPosition(bomb[0], scanY).setDisplaySize(chord, 1.1).setAlpha(0.95);
    // Motes of light streaming into his palm.
    this.bits.forEach((b, n) => {
      const k = span(t, 0.02 + n * 0.035, 0.45 + n * 0.035);
      const a = n * 2.4 + 0.7;
      const d = 24 * (1 - smooth(k));
      b.setVisible(k > 0 && k < 1).setPosition(bomb[0] + Math.cos(a) * d, bomb[1] + Math.sin(a) * d * 0.8).setScale(0.32 * (1 - k * 0.5)).setAlpha(1 - k * 0.3);
    });
    // Done: a ring of light.
    const ring = span(t, T_BUILT - 0.08, T_BUILT + 0.3);
    this.burst.setVisible(ring > 0 && ring < 1).setPosition(bomb[0], bomb[1]).setScale(0.12 + ring * 0.35).setAlpha(1 - ring);
    // The fuse, burning down from its full length.
    const lit = t >= T_BUILT && inHand;
    const left = 1 - span(t, T_BUILT, T_RELEASE + 0.1) * 0.85;
    this.fuse.clear();
    let tip: V = [bomb[0], bomb[1] - 16];
    if (inHand && solid >= 1) tip = drawFuse(this.fuse, bomb, left);
    this.spark.setVisible(lit).setPosition(tip[0], tip[1]).setScale(0.32 + Math.random() * 0.25).setAngle(Math.random() * 360);

    // ---- In flight: up over his shoulder, then shrinking away into the valley ----
    const fly = span(t, T_RELEASE, T_LAND);
    const flying = t >= T_RELEASE && t < T_LAND;
    const start: V = [L.x + (TOP_HAND[0] + 1) * L.scale, L.y + (TOP_HAND[1] - 11) * L.scale];
    const end: V = [L.landX, L.landY];
    const s = smooth(fly) * 0.35 + fly * 0.65;
    const arc = Math.sin(Math.PI * Math.min(1, fly * 1.15)) * L.scale * 70;
    const fx = lerp(start[0], end[0], s);
    const fy = lerp(start[1], end[1], s) - arc;
    const fs = lerp(0.42 / 2, 0.02, fly ** 0.6) * L.scale;
    this.flying.setVisible(flying).setPosition(fx, fy).setScale(fs).setRotation(fly * 9);
    // The spark at the fuse tip (the collar sits 75 texture px above the bomb's centre).
    this.flySpark.setVisible(flying).setPosition(fx + Math.sin(fly * 9) * fs * 75, fy - Math.cos(fly * 9) * fs * 75)
      .setScale(Math.max(0.12, fs * 2.2) * (0.8 + Math.random() * 0.4));

    // ---- The blast (it runs on into the next cycle) ----
    for (const c of [cycle, cycle - 1]) {
      const age = time - (c * CYCLE + T_LAND);
      if (age < 0 || age > 7.5) continue;
      let b = this.blasts.get(c);
      if (!b) {
        b = new Blast(this.scene, L.landX, L.landY, L.blast, L.depthBlast, 9100 + c);
        this.blasts.set(c, b);
      }
      b.update(age);
    }
    for (const [c, b] of this.blasts) {
      if (time - (c * CYCLE + T_LAND) > b.done || c < cycle - 1) {
        b.destroy();
        this.blasts.delete(c);
      }
    }
    // The whole scene lights up for an instant.
    const fl = span(t, T_LAND, T_LAND + 0.55);
    this.flash.setAlpha(t >= T_LAND ? 0.42 * (1 - fl) ** 2 : 0);

    // ---- Sounds (quiet: this is the menu) ----
    if (crossed(0.05)) this.sfx('teleport', 0.18, 1.25);
    if (crossed(T_BUILT)) this.sfx('fuse', 0.22);
    if (crossed(T_RELEASE - 0.12)) this.sfx('robotSwing', 0.3);
    // Far away: the boom arrives a moment after the flash.
    if (crossed(T_LAND + 0.45)) {
      this.sfx('explodeBig', 0.42, 0.55);
      // A faint rumble only: the menu is on the same camera.
      this.scene.cameras.main.shake(600, 0.0012);
    }
  }
}

/** Shows only the bottom `k` (0..1) of a bomb image (digistruct builds it from the bottom up). */
function cropUp(img: Img, k: number): void {
  const fw = img.frame.width;
  const fh = img.frame.height;
  if (k >= 1) {
    img.setCrop();
    return;
  }
  // The bomb spans 0.17 (collar top) to 0.88 (bottom of the sphere) of its texture's height.
  const top = fh * (0.88 - (0.88 - 0.17) * k);
  img.setCrop(0, top, fw, fh - top);
}

/** The fuse from the bomb's collar, `left` (0..1) of its length still to burn. Returns its tip. */
function drawFuse(g: Phaser.GameObjects.Graphics, bomb: V, left: number): V {
  const p0: V = [bomb[0], bomb[1] - 16];
  const c: V = [bomb[0] - 2, bomb[1] - 23];
  const p1: V = [bomb[0] - 12, bomb[1] - 26];
  const pts: V[] = [];
  const n = 10;
  const len = Math.max(0.08, left);
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * len;
    pts.push([
      (1 - u) * (1 - u) * p0[0] + 2 * (1 - u) * u * c[0] + u * u * p1[0],
      (1 - u) * (1 - u) * p0[1] + 2 * (1 - u) * u * c[1] + u * u * p1[1],
    ]);
  }
  for (const [w, col] of [[2.6, 0x0b0d1c], [1.4, 0xb38a5a]] as const) {
    g.lineStyle(w, col, 1);
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokePath();
  }
  void FUSE_LEN;
  return pts[pts.length - 1]!;
}
