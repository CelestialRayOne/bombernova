// The main menu's show (owner, 2026-12-16): the blue cadet stands on the rooftop with his shoulder against a pillar,
// ankles crossed, facing us and turned a little to the left, a thumb hooked on his belt. A bomb digistructs on his
// other palm, held out a little the way you'd show off a jewel; its fuse burns down, he weighs it, and just before it
// goes off he dips and tosses it back over his shoulder into the far distance. It lands among a patrol of robots
// walking the valley and goes up in a nuclear blast that blows them to bits. Then the next bomb, and the next patrol.
// Everything is a pure function of the game clock (no tweens), so coming back to the menu or resizing the window picks
// the show up where it was.
import Phaser from 'phaser';
import type { RobotKind } from '../../core/types';
import type { Robot } from '../../core/world';
import type { SfxId } from '../../platform';
import { rng } from '../art/paint';
import { HERO_SCALE } from '../art/textures';
import { RobotRig } from './robotRig';

type Img = Phaser.GameObjects.Image;
type V = readonly [number, number];

/** One cycle, in seconds: digistruct, fuse, throw, flight, blast; the cloud drifts on into the next cycle. */
export const CYCLE = 9;
const T_BUILT = 1.15; // digistruct done, fuse lit
const T_WEIGH = 2.55; // he weighs it in his palm: a little toss and catch
const T_COCK = 4.2; // the dip before the throw
const T_SWING = 4.46; // the arm sweeps up
const T_RELEASE = 4.7; // the bomb leaves his hand
const T_FOLLOW = 4.84; // the follow-through ends
const T_REST = 5.32; // his arm hangs at his side
/** The bomb lands far away: the blast. */
export const T_LAND = 6.2;
const T_PRESENT = 8.15; // the palm comes up again for the next one
/** Seconds the blast and the robots' pieces stay on screen. */
const BLAST_LIFE = 7.5;
const DEBRIS_LIFE = 2.6;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
const easeIn = (t: number) => clamp01(t) ** 2;
const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 2;
const lerpV = (a: V, b: V, t: number): V => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
/** Time `t` between a and b as 0..1. */
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
/** A smooth hump: 0 at a, 1 halfway, 0 at b. */
const bump = (t: number, a: number, b: number) => (t <= a || t >= b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)));
/** A curve from a to b that passes through m halfway (k = 0.5). */
const through = (a: V, m: V, b: V, k: number): V => {
  const c: V = [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2];
  const q = 1 - k;
  return [q * q * a[0] + 2 * q * k * c[0] + k * k * b[0], q * q * a[1] + 2 * q * k * c[1] + k * k * b[1]];
};

// The pose, in the cadet rig's own units (y down, between his feet at 0,0, before the lean; the game's standing
// rig). Left/right are the viewer's: the bomb arm is his right (our left); his left shoulder leans on the pillar.
// The hips sit a little low in the pelvis so the crossed leg reaches across.
const HIP_L: V = [-8, -24];
const HIP_R: V = [8, -24];
const SHOULDER_L: V = [-23, -58];
const SHOULDER_R: V = [23, -58];
// Ankles crossed, the way you lean on something: an X under him. He stands on the leg from the hip away from the
// pillar (ours: left), its boot planted a little to the right; the other crosses over in front of it, toe down to the
// left of the planted boot.
const STAND_KNEE: V = [-4, -13.5];
const STAND_FOOT: V = [2, 4];
const CROSS_KNEE: V = [2, -15];
const CROSS_FOOT: V = [-8, 2.5];
// Thumb hooked on his belt, elbow out against the pillar.
const BELT_ELBOW: V = [33, -47];
const BELT_HAND: V = [18, -37];
// The bomb arm's keys: held out palm up, the dip, the upswing, the release beside his helmet, the follow-through,
// hanging at his side.
const PRESENT_E: V = [-31, -45];
const PRESENT_H: V = [-47, -50];
const COCK_E: V = [-29, -44];
const COCK_H: V = [-35, -30];
const SWING_E: V = [-36, -54];
const SWING_H: V = [-47, -66];
const RELEASE_E: V = [-35, -69];
const RELEASE_H: V = [-41, -86];
const FOLLOW_E: V = [-34, -72];
const FOLLOW_H: V = [-45, -89];
const REST_E: V = [-27, -44];
const REST_H: V = [-28, -27];
/** Leaning on the pillar: the whole figure tips this far towards it (radians). */
const LEAN = 0.15;
/** The bomb's radius in rig units (the 2x bomb texture at 0.21). */
const BOMB_K = 0.42 / 2;

export interface ShowLayout {
  /** His feet on screen and the cadet's scale (screen px per rig unit). */
  x: number;
  y: number;
  scale: number;
  /** The horizon (the patrol walks the valley floor below it). */
  horizon: number;
  /** How high above his hand and the landing spot the bomb's arc climbs (px). */
  arc: number;
  /** Where the bomb lands, far away on the valley floor. */
  landX: number;
  landY: number;
  /** Blast size: screen px for one "unit" (about the cap's radius / 5). */
  blast: number;
  /** A patrol robot's height on screen at the landing spot. */
  bot: number;
  /** Depths: the blast (behind the wall), the robots, the flying bomb (behind the cadet), the cadet, the flash. */
  depthBlast: number;
  depthBots: number;
  depthFlight: number;
  depthCadet: number;
  depthFlash: number;
}

interface BodyPose {
  lean: number;
  /** The whole figure dips (+) or rises (-), rig units. */
  dip: number;
  /** The bomb shoulder rising with the throw. */
  lift: number;
  torsoRot: number;
  headTilt: number;
  headX: number;
}

/** The leaning cadet: the game's own parts (painted 4x larger), posed standing against the pillar. */
class LeaningCadet {
  /** At his feet; rotated by the lean. */
  readonly root: Phaser.GameObjects.Container;
  /** On the floor under him (not tipped with the lean). */
  readonly shadow: Img;
  private readonly k = 1 / HERO_SCALE;
  private readonly head: Img;
  private readonly torso: Img;
  private readonly pelvis: Img;
  private readonly pack: Img;
  private readonly standThigh: Img;
  private readonly standShin: Img;
  private readonly crossThigh: Img;
  private readonly crossShin: Img;
  private readonly upperL: Img;
  private readonly foreL: Img;
  private readonly upperR: Img;
  private readonly foreR: Img;
  private readonly padL: Img;
  private readonly padR: Img;
  /** The bomb arm, in front of everything (the bomb is held out in front of him and goes up beside his helmet). */
  readonly arm: Phaser.GameObjects.Container;

  /** `prefix`: the hero parts' texture prefix (the suit worn: registerTitleArt). */
  constructor(scene: Phaser.Scene, prefix = 'hero') {
    this.root = scene.add.container(0, 0);
    const img = (key: string, x = 0, y = 0) => scene.add.image(x, y, `${prefix}_${key}`).setScale(this.k);
    this.shadow = scene.add.image(0, 0, `${prefix}_shadow`);
    // Turned a little to our left: the backpack peeks out on the right, the head sits a touch left.
    this.pack = img('pack_front', 4, -55).setOrigin(0.5, 1);
    // The planted leg is behind the crossed one: drawn first, a shade darker.
    this.standThigh = img('thigh_dark').setOrigin(0.5, 0.1);
    this.standShin = img('shin_dark').setOrigin(0.5, 0.08);
    this.crossThigh = img('thigh').setOrigin(0.5, 0.1);
    this.crossShin = img('shin').setOrigin(0.5, 0.08);
    this.pelvis = img('pelvis', 0, -29);
    this.torso = img('torso_front', 0, -27).setOrigin(0.5, 1);
    this.upperR = img('upper_dark').setOrigin(0.5, 0.13);
    this.foreR = img('fore_dark').setOrigin(0.5, 0.08);
    this.padR = img('pad_dark', SHOULDER_R[0], SHOULDER_R[1] - 2);
    this.head = img('head_front', -2, -59).setOrigin(0.5, 0.9);
    this.upperL = img('upper').setOrigin(0.5, 0.13);
    this.foreL = img('fore').setOrigin(0.5, 0.08);
    this.padL = img('pad', SHOULDER_L[0], SHOULDER_L[1] - 2);
    this.arm = scene.add.container(0, 0, [this.upperL, this.foreL, this.padL]);
    // Back to front: backpack, the planted leg, the crossed one, hips and chest, the belt arm, the head, the bomb arm.
    this.root.add([this.pack, this.standThigh, this.standShin, this.crossThigh, this.crossShin, this.pelvis, this.torso,
      this.upperR, this.foreR, this.padR, this.head, this.arm]);
  }

  pose(b: BodyPose, elbow: V, hand: V, breathe: number): void {
    const k = this.k;
    this.root.setRotation(b.lean);
    const dy = b.dip;
    const hip = (p: V): V => [p[0], p[1] + dy];
    // Legs from the hips (which dip with the body) to the feet (planted).
    const kneeDy = dy * 0.5;
    const kS: V = [STAND_KNEE[0], STAND_KNEE[1] + kneeDy];
    const kC: V = [CROSS_KNEE[0], CROSS_KNEE[1] + kneeDy];
    this.standThigh.setPosition(...hip(HIP_L));
    place(this.standThigh, hip(HIP_L), kS, 11, k, 1.05);
    this.standShin.setPosition(kS[0], kS[1]);
    place(this.standShin, kS, STAND_FOOT, 18.4, k, 0.86);
    this.crossThigh.setPosition(...hip(HIP_R));
    place(this.crossThigh, hip(HIP_R), kC, 11, k, 1.05);
    this.crossShin.setPosition(kC[0], kC[1]);
    place(this.crossShin, kC, CROSS_FOOT, 18.4, k, 0.86);
    this.pelvis.setPosition(0, -29 + dy);
    this.torso.setPosition(0, -27 + dy).setRotation(b.torsoRot).setScale(k * 0.96, k * (1 + breathe * 0.012));
    this.pack.setPosition(4, -55 + dy + breathe * 0.3);
    this.head.setPosition(-2 + b.headX, -59 + dy + breathe * 0.4 + Math.abs(b.headTilt) * 4).setRotation(b.headTilt);
    // The belt arm.
    const sR: V = [SHOULDER_R[0], SHOULDER_R[1] + dy];
    const eR: V = [BELT_ELBOW[0], BELT_ELBOW[1] + dy];
    const hR: V = [BELT_HAND[0], BELT_HAND[1] + dy * 0.8];
    this.upperR.setPosition(sR[0], sR[1]);
    place(this.upperR, sR, eR, 15, k);
    this.foreR.setPosition(eR[0], eR[1]);
    place(this.foreR, eR, hR, 16.9, k);
    this.padR.setPosition(sR[0], sR[1] - 2);
    // The bomb arm (its shoulder rises with the throw).
    const sL: V = [SHOULDER_L[0], SHOULDER_L[1] + dy - b.lift * 2.5];
    this.upperL.setPosition(sL[0], sL[1]);
    place(this.upperL, sL, elbow, 15, k);
    this.foreL.setPosition(elbow[0], elbow[1]);
    place(this.foreL, elbow, hand, 16.9, k);
    this.padL.setPosition(sL[0], sL[1] - 2).setRotation(Math.atan2(elbow[1] - sL[1], elbow[0] - sL[0]) * 0.15 - 0.15);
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

/** Where the body is at time t of the cycle: the lean, the dip before the throw, the shoulder and head with it. */
function bodyAt(t: number): BodyPose {
  // Dips and comes off the pillar a little (anticipation), then rises and leans back into it with the throw.
  const cock = bump(t, T_COCK - 0.05, T_SWING + 0.08);
  const throwUp = bump(t, T_SWING - 0.05, T_REST);
  const lean = LEAN - cock * 0.035 + throwUp * 0.03;
  const dip = cock * 2.2 - throwUp * 1.2;
  const lift = bump(t, T_SWING - 0.1, T_REST - 0.1);
  const torsoRot = -lift * 0.05 + cock * 0.02;
  // The head: admiring the bomb on his palm, a glance at us ("see this?"), back to the fizzing fuse; through the
  // no-look throw it tips the other way (cool), then settles.
  let headTilt: number;
  let headX: number;
  if (t < T_COCK) {
    const atUs = smooth(span(t, 3.0, 3.25)) * (1 - smooth(span(t, 3.75, 4.0)));
    const admire = t < 0.2 ? smooth(span(t, 0, 0.2)) : 1;
    headTilt = lerp(-0.075, 0.015, atUs) * admire;
    headX = lerp(-3, 0, atUs) * admire;
  } else if (t < T_REST + 0.4) {
    headTilt = lerp(-0.075, 0.06, smooth(span(t, T_COCK, T_RELEASE)));
    headX = lerp(-3, 1.5, smooth(span(t, T_COCK, T_RELEASE)));
  } else {
    const back = smooth(span(t, T_PRESENT - 0.2, CYCLE));
    headTilt = lerp(0.04 + Math.sin(t * 0.9) * 0.01, -0.075, back);
    headX = lerp(1, -3, back);
  }
  // A little nod when the boom rolls in.
  headTilt += bump(t, T_LAND + 0.35, T_LAND + 0.9) * 0.03;
  return { lean, dip, lift, torsoRot, headTilt, headX };
}

/** The bomb arm at time t: elbow, hand, and how much the bomb is gripped (0 resting on the palm, 1 held to throw). */
function armAt(t: number): { e: V; h: V; grip: number } {
  if (t < T_COCK) return { e: PRESENT_E, h: PRESENT_H, grip: 0 };
  if (t < T_SWING) {
    const k = smooth(span(t, T_COCK, T_SWING));
    return { e: lerpV(PRESENT_E, COCK_E, k), h: lerpV(PRESENT_H, COCK_H, k), grip: k };
  }
  if (t < T_RELEASE) {
    // The upswing speeds up into the release.
    const k = easeIn(span(t, T_SWING, T_RELEASE));
    return { e: through(COCK_E, SWING_E, RELEASE_E, k), h: through(COCK_H, SWING_H, RELEASE_H, k), grip: 1 };
  }
  if (t < T_FOLLOW) {
    const k = easeOut(span(t, T_RELEASE, T_FOLLOW));
    return { e: lerpV(RELEASE_E, FOLLOW_E, k), h: lerpV(RELEASE_H, FOLLOW_H, k), grip: 1 };
  }
  if (t < T_PRESENT) {
    // Down to his side in a loose arc, then a little sway while he waits.
    const k = smooth(span(t, T_FOLLOW, T_REST));
    const mid: V = [-40, -60];
    const sway = Math.sin(t * 1.4) * 0.8 * smooth(span(t, T_REST, T_REST + 0.5));
    const h = through(FOLLOW_H, mid, REST_H, k);
    return { e: lerpV(FOLLOW_E, REST_E, k), h: [h[0] + sway, h[1]], grip: 0 };
  }
  const k = smooth(span(t, T_PRESENT, CYCLE));
  return { e: lerpV(REST_E, PRESENT_E, k), h: lerpV(REST_H, PRESENT_H, k), grip: 0 };
}

/** The bomb in his hand: resting on the palm, or gripped at the end of the hand for the throw (rig units). */
function bombAt(e: V, h: V, grip: number, toss: number): V {
  const fx = h[0] - e[0];
  const fy = h[1] - e[1];
  const d = Math.hypot(fx, fy) || 1;
  const palm: V = [h[0] - 2, h[1] - 16 - toss];
  const held: V = [h[0] + (fx / d) * 9, h[1] + (fy / d) * 9 - 3];
  return lerpV(palm, held, grip);
}

/** Weighing it: a little toss off the palm and the catch (rig units up; negative while the hand gives a little). */
function tossAt(t: number): number {
  const u = span(t, T_WEIGH, T_WEIGH + 0.62);
  if (u <= 0 || u >= 1) return 0;
  if (u < 0.8) return Math.sin((u / 0.8) * Math.PI) * 10;
  return -Math.sin(((u - 0.8) / 0.2) * Math.PI) * 1.5;
}

/**
 * The far-off nuclear blast: a flash, a fireball that swells and climbs, a ground shockwave and dust, then the
 * mushroom cloud: a column of smoke under a broad, rolling cap that glows from inside at first and cools to smoke
 * lit by the sunset, drifting apart over a few seconds. Sizes in `u` (screen px): the cap ends about 5u wide each
 * side, 9u up.
 */
class Blast {
  private readonly parts: { img: Img; fn: (age: number, img: Img) => void }[] = [];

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

/** The patrol's mix: mostly the yellow walkers, with the pink chargers, green hunters and orange laser bots. */
const PATROL: readonly RobotKind[] = ['walker', 'charger', 'walker', 'hunter', 'laser', 'walker'];
/** What each kind breaks into (its own parts, plus bolts and plates from anywhere). */
const PIECES: Readonly<Partial<Record<RobotKind, string[]>>> = {
  walker: ['body_side', 'leg', 'leg_dark', 'antenna', 'arm', 'jaw', 'eye'],
  charger: ['body_side', 'wheel', 'wheel', 'flame'],
  hunter: ['body_side', 'leg', 'shin', 'leg', 'shin', 'eyes_red'],
  laser: ['turret_side', 'base_side', 'wheel', 'wheel', 'dish'],
};

interface Piece {
  img: Img;
  /** Start offset from the robot's feet (px), velocity (px/s), spin, rest scale. */
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  vr: number;
  r0: number;
  s: number;
  spark: boolean;
}

interface PatrolBot {
  rig: RobotRig;
  pose: Robot;
  side: number;
  x0: number;
  x1: number;
  y: number;
  size: number;
  t0: number;
  tStop: number;
  tHit: number;
  pieces: Piece[];
}

/**
 * One cycle's patrol: a few robots walking the valley floor towards where the bomb will land, a couple standing
 * about by then; the blast blows them to bits (owner: they go to smithereens, every loop). The game's own robot rigs,
 * small with the distance; their pieces fly out of the fireball and rain back down.
 */
class Patrol {
  readonly bots: PatrolBot[] = [];

  constructor(scene: Phaser.Scene, L: ShowLayout, cycle: number) {
    const r = rng(7300 + cycle * 13);
    const impact = cycle * CYCLE + T_LAND;
    const n = 4;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const kind = PATROL[(cycle * 3 + i) % PATROL.length]!;
      // Some a little nearer (lower on screen, bigger), some further off.
      const near = 0.78 + r() * 0.42;
      const y = L.horizon + (L.landY - L.horizon) * near;
      const size = L.bot * near;
      const x1 = L.landX + side * (0.25 + i * 0.55 + r() * 0.5) * L.blast;
      const speed = size * (1.2 + r() * 0.6);
      const walk = 2.4 + r() * 1.6;
      const stopEarly = r() < 0.4 ? 0.3 + r() * 0.8 : 0;
      const tStop = impact - stopEarly;
      const t0 = tStop - walk;
      const rig = new RobotRig(scene, kind);
      // The rigs are about 90 px tall at scale 1.
      rig.base = size / 90;
      rig.root.setDepth(L.depthBots).setVisible(false);
      const pose = {
        id: 900 + i, dir: side < 0 ? 1 : 3, state: 'walk', awake: true, x: 0, y: 0, tx: 0, ty: 0, anim: 0, timer: 0,
        stateTotal: 1, alert: 0, flash: 0, meleeCd: 0, meleeCdMax: 1, kickT: 0, slowed: 0, hookHit: false,
      } as unknown as Robot;
      const pieces: Piece[] = [];
      const u = L.blast;
      const keys = [...(PIECES[kind] ?? []).map((k) => `r_${kind}_${k}`), 'cadet_bolt', 'cadet_bolt', 'cadet_shard', 'cadet_shard']
        .filter((k) => scene.textures.exists(k));
      const away = Math.sign(x1 - L.landX) || side;
      for (const key of keys) {
        const img = scene.add.image(0, 0, key).setDepth(L.depthBots + 0.1).setVisible(false);
        pieces.push({
          img, dx: (r() - 0.5) * size * 0.6, dy: -size * (0.15 + r() * 0.7),
          vx: away * (1.2 + r() * 4.5) * u + (r() - 0.5) * 2 * u, vy: -(6 + r() * 7) * u,
          vr: (r() - 0.5) * 18, r0: r() * 6, s: (size / 90) * (key.startsWith('cadet_') ? 1.2 : 0.8) * (0.85 + r() * 0.3), spark: false,
        });
      }
      for (let k = 0; k < 5; k++) {
        const img = scene.add.image(0, 0, 'dot').setDepth(L.depthBots + 0.2).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
        pieces.push({
          img, dx: (r() - 0.5) * size * 0.4, dy: -size * (0.3 + r() * 0.4),
          vx: away * (2 + r() * 6) * u + (r() - 0.5) * 3 * u, vy: -(4 + r() * 8) * u, vr: 0, r0: 0, s: (size / 90) * (0.5 + r() * 0.5), spark: true,
        });
      }
      // The shockwave reaches it a moment after the flash.
      const tHit = impact + Math.abs(x1 - L.landX) / (u * 30);
      this.bots.push({ rig, pose, side, x0: x1 + side * speed * walk, x1, y, size, t0, tStop, tHit, pieces });
    }
  }

  /** The time span this patrol is on screen. */
  static window(cycle: number): [number, number] {
    const impact = cycle * CYCLE + T_LAND;
    return [impact - 5.2, impact + DEBRIS_LIFE + 0.2];
  }

  update(time: number, L: ShowLayout): void {
    const g = 15 * L.blast;
    for (const b of this.bots) {
      const alive = time >= b.t0 && time < b.tHit;
      b.rig.root.setVisible(alive);
      if (alive) {
        // Walking in towards the middle, then (for some) standing about until the end.
        const w = Math.min(time, b.tStop) - b.t0;
        const x = lerp(b.x0, b.x1, w / (b.tStop - b.t0));
        b.pose.tx = time < b.tStop ? 1 : 0;
        b.pose.anim = w * 0.9;
        b.pose.dir = (time < b.tStop ? (b.side < 0 ? 1 : 3) : 2) as Robot['dir'];
        b.rig.root.setPosition(x, b.y).setAlpha(smooth(span(time, b.t0, b.t0 + 0.6)));
        b.rig.update(b.pose, time, false, { x: -b.side, y: 0 });
      }
      const a = time - b.tHit;
      const flying = a >= 0 && a < DEBRIS_LIFE;
      for (const p of b.pieces) {
        p.img.setVisible(flying);
        if (!flying) continue;
        // Thrown out of the fireball, spinning, and raining back down onto the valley floor.
        // Up out of the fireball and back down: it lands (2 px below its robot's feet) at tl, then lies there.
        const tl = (-p.vy + Math.sqrt(p.vy * p.vy - 2 * g * (p.dy - 2))) / g;
        const at = Math.min(a, tl);
        const x = b.x1 + p.dx + p.vx * at;
        const y = b.y + p.dy + p.vy * at + 0.5 * g * at * at;
        if (p.spark) {
          p.img.setPosition(x, y).setScale(p.s * (1 - span(a, 0, 0.7))).setAlpha(1 - span(a, 0.2, 0.7));
          continue;
        }
        // White-hot for an instant, then charred.
        const heat = 1 - span(a, 0.05, 0.6);
        const c = Math.round(lerp(0x40, 0xff, heat));
        p.img.setPosition(x, y).setRotation(p.r0 + p.vr * at).setScale(p.s)
          .setTint((c << 16) | (Math.round(lerp(0x34, 0xe0, heat)) << 8) | Math.round(lerp(0x48, 0xc0, heat)))
          .setAlpha(1 - span(a, DEBRIS_LIFE - 0.9, DEBRIS_LIFE));
      }
    }
  }

  /** How many robots are walking, and how many pieces are flying (for the tests). */
  count(): { walking: number; pieces: number } {
    let walking = 0;
    let pieces = 0;
    for (const b of this.bots) {
      if (b.rig.root.visible) walking++;
      for (const p of b.pieces) if (p.img.visible && !p.spark) pieces++;
    }
    return { walking, pieces };
  }

  destroy(): void {
    for (const b of this.bots) {
      b.rig.destroy();
      for (const p of b.pieces) p.img.destroy();
    }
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
  private readonly cadet: LeaningCadet;
  private readonly held: Img;
  private readonly wire: Img;
  private readonly fuse: Phaser.GameObjects.Graphics;
  private readonly spark: Img;
  private readonly scan: Img;
  private readonly bits: Img[] = [];
  private readonly burst: Img;
  private readonly flying: Img;
  private readonly flySpark: Img;
  private readonly trail: Img[] = [];
  private readonly flash: Phaser.GameObjects.Rectangle;
  /** What his hand holds (the bomb, its wireframe, fuse and spark): it goes wherever the arm goes. */
  private readonly inHand: Phaser.GameObjects.Container;
  private readonly blasts = new Map<number, Blast>();
  private readonly patrols = new Map<number, Patrol>();
  private lastT = -1;

  /** `art`: the hero's suit and bomb (registerTitleArt: the looks worn from Cosmetics). */
  constructor(
    private readonly scene: Phaser.Scene, private readonly L: ShowLayout, private readonly sfx: (id: SfxId, vol: number, rate?: number) => void,
    art: { prefix: string; bomb: string } = { prefix: 'hero', bomb: 'hero_bomb' },
  ) {
    this.cadet = new LeaningCadet(scene, art.prefix);
    this.cadet.root.setPosition(L.x, L.y).setScale(L.scale).setDepth(L.depthCadet);
    this.cadet.shadow.setPosition(L.x + 4 * L.scale, L.y + 2 * L.scale).setScale(L.scale * 0.34, L.scale * 0.22).setAlpha(0.85).setDepth(L.depthCadet - 0.5);
    // The bomb in his hand, its wireframe while it digistructs, and the fuse with its spark (in rig units).
    this.held = scene.add.image(0, 0, art.bomb).setOrigin(0.5, 0.56).setScale(BOMB_K);
    this.wire = scene.add.image(0, 0, 'hero_bomb_wire').setOrigin(0.5, 0.56).setScale(BOMB_K).setBlendMode(Phaser.BlendModes.ADD);
    this.fuse = scene.add.graphics();
    this.spark = scene.add.image(0, 0, 'spark').setBlendMode(Phaser.BlendModes.ADD);
    this.scan = scene.add.image(0, 0, 'white').setBlendMode(Phaser.BlendModes.ADD).setTint(0x9ff6ff);
    this.burst = scene.add.image(0, 0, 'ring').setBlendMode(Phaser.BlendModes.ADD).setTint(0x7ff0ff);
    for (let n = 0; n < 12; n++) this.bits.push(scene.add.image(0, 0, 'dot_cyan').setBlendMode(Phaser.BlendModes.ADD));
    this.inHand = scene.add.container(0, 0, [this.held, this.wire, this.scan, this.fuse, this.spark, ...this.bits, this.burst]);
    this.cadet.arm.add(this.inHand);
    // The bomb on its way into the valley, and the sparks it trails.
    for (let n = 0; n < 7; n++) this.trail.push(scene.add.image(0, 0, 'spark').setBlendMode(Phaser.BlendModes.ADD).setDepth(L.depthFlight).setVisible(false));
    this.flying = scene.add.image(0, 0, art.bomb).setOrigin(0.5, 0.56).setDepth(L.depthFlight).setVisible(false);
    this.flySpark = scene.add.image(0, 0, 'spark').setBlendMode(Phaser.BlendModes.ADD).setDepth(L.depthFlight).setVisible(false);
    this.flash = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0xfff0d8, 1).setOrigin(0)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(L.depthFlash).setAlpha(0);
    scene.events.once('shutdown', () => {
      for (const b of this.blasts.values()) b.destroy();
      this.blasts.clear();
      for (const p of this.patrols.values()) p.destroy();
      this.patrols.clear();
    });
  }

  /** Rig units in the cadet's (leaning) frame to screen px. */
  private toScreen(p: V, lean: number): V {
    const c = Math.cos(lean);
    const s = Math.sin(lean);
    return [this.L.x + (p[0] * c - p[1] * s) * this.L.scale, this.L.y + (p[0] * s + p[1] * c) * this.L.scale];
  }

  /**
   * The flight: from his hand up in a high arc against the sky and down onto the landing spot, quick at first and
   * slowing as it goes into the distance, shrinking all the way. u: 0..1 along the flight. Returns x, y and the scale.
   */
  private flightAt(u: number, from: V): [number, number, number] {
    const L = this.L;
    const s = 1 - (1 - u) ** 1.5;
    const c: V = [lerp(from[0], L.landX, 0.35), Math.min(from[1], L.landY) - L.arc];
    const q = 1 - s;
    const x = q * q * from[0] + 2 * q * s * c[0] + s * s * L.landX;
    const y = q * q * from[1] + 2 * q * s * c[1] + s * s * L.landY;
    return [x, y, 1 / (1 + 16 * u ** 1.15)];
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
    const body = bodyAt(t);
    const arm = armAt(t);
    const toss = tossAt(t);
    // The hand gives a little as it catches the bomb.
    const hand: V = [arm.h[0], arm.h[1] + Math.max(0, -toss) * 1.2];
    this.cadet.pose(body, arm.e, hand, breathe);

    // ---- The bomb in his hand ----
    const inHand = t < T_RELEASE;
    const bomb = bombAt(arm.e, hand, arm.grip, Math.max(0, toss));
    const build = span(t, 0.1, 0.95);
    const solid = span(t, 0.3, 1.1);
    this.held.setVisible(inHand && solid > 0).setPosition(bomb[0], bomb[1]).setRotation(arm.grip * 0.5);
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
    if (inHand && solid >= 1) tip = drawFuse(this.fuse, bomb, left, arm.grip * 0.5);
    this.spark.setVisible(lit).setPosition(tip[0], tip[1]).setScale(0.32 + Math.random() * 0.25).setAngle(Math.random() * 360);

    // ---- In flight: up and back over his shoulder, shrinking away into the valley ----
    const fly = span(t, T_RELEASE, T_LAND);
    const flying = t >= T_RELEASE && t < T_LAND;
    const relArm = armAt(T_RELEASE);
    const from = this.toScreen(bombAt(relArm.e, relArm.h, relArm.grip, 0), bodyAt(T_RELEASE).lean);
    const [fx, fy, fz] = this.flightAt(fly, from);
    const fs = BOMB_K * L.scale * fz;
    // Next to his helmet it is drawn in front of him; once clear of him, behind (it is on its way into the distance).
    const depth = fly < 0.08 ? L.depthCadet + 0.5 : L.depthFlight;
    const spin = 0.6 + fly * 10;
    this.flying.setVisible(flying).setPosition(fx, fy).setScale(fs).setRotation(spin).setDepth(depth);
    // The spark at the fuse tip (the collar sits 75 texture px above the bomb's centre).
    this.flySpark.setVisible(flying).setPosition(fx + Math.sin(spin) * fs * 75, fy - Math.cos(spin) * fs * 75)
      .setScale(Math.max(0.14, fs * 2.2) * (0.8 + Math.random() * 0.4)).setDepth(depth);
    this.trail.forEach((s, n) => {
      const u = fly - (n + 1) * 0.02;
      if (!flying || u <= 0) {
        s.setVisible(false);
        return;
      }
      const [tx, ty, tz] = this.flightAt(u, from);
      s.setVisible(true).setPosition(tx, ty).setScale(Math.max(0.08, tz * L.scale * 0.09) * (1 - n / 8)).setAlpha(0.7 * (1 - n / 7)).setDepth(depth);
    });

    // ---- The blast (it runs on into the next cycle) ----
    for (const c of [cycle, cycle - 1]) {
      const age = time - (c * CYCLE + T_LAND);
      if (age < 0 || age > BLAST_LIFE) continue;
      let b = this.blasts.get(c);
      if (!b) {
        b = new Blast(this.scene, L.landX, L.landY, L.blast, L.depthBlast, 9100 + c);
        this.blasts.set(c, b);
      }
      b.update(age);
    }
    for (const [c, b] of this.blasts) {
      if (time - (c * CYCLE + T_LAND) > BLAST_LIFE || c < cycle - 1) {
        b.destroy();
        this.blasts.delete(c);
      }
    }

    // ---- The patrol in the valley (the next one walks in while the last cloud drifts away) ----
    for (const c of [cycle - 1, cycle, cycle + 1]) {
      const [a, b] = Patrol.window(c);
      if (time < a || time > b) continue;
      let p = this.patrols.get(c);
      if (!p) {
        p = new Patrol(this.scene, L, c);
        this.patrols.set(c, p);
      }
      p.update(time, L);
    }
    for (const [c, p] of this.patrols) {
      if (time > Patrol.window(c)[1] || c < cycle - 1) {
        p.destroy();
        this.patrols.delete(c);
      }
    }

    // The whole scene lights up for an instant.
    const fl = span(t, T_LAND, T_LAND + 0.55);
    this.flash.setAlpha(t >= T_LAND ? 0.42 * (1 - fl) ** 2 : 0);

    // ---- Sounds (quiet: this is the menu). No sound for the throw itself (owner). ----
    if (crossed(0.05)) this.sfx('teleport', 0.18, 1.25);
    if (crossed(T_BUILT)) this.sfx('fuse', 0.22);
    // Far away: the boom (the Golden Flame's blast: owner) arrives a moment after the flash.
    if (crossed(T_LAND + 0.35)) {
      this.sfx('explodeBig', 0.6);
      // A faint rumble only: the menu is on the same camera.
      this.scene.cameras.main.shake(600, 0.0012);
    }
  }

  /** What's on screen now (for the tests): the bomb in flight, blast parts, robots walking, pieces flying. */
  stats(): { flying: boolean; blast: number; walking: number; pieces: number } {
    let blast = 0;
    for (const o of this.scene.children.list) if ((o as Img).depth === this.L.depthBlast && (o as Img).visible) blast++;
    let walking = 0;
    let pieces = 0;
    for (const p of this.patrols.values()) {
      const c = p.count();
      walking += c.walking;
      pieces += c.pieces;
    }
    return { flying: this.flying.visible, blast, walking, pieces };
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

/** The fuse from the bomb's collar, `left` (0..1) of its length still to burn, tipped `rot` with the bomb. */
function drawFuse(g: Phaser.GameObjects.Graphics, bomb: V, left: number, rot: number): V {
  const c0 = Math.cos(rot);
  const s0 = Math.sin(rot);
  const at = (dx: number, dy: number): V => [bomb[0] + dx * c0 - dy * s0, bomb[1] + dx * s0 + dy * c0];
  const p0 = at(0, -16);
  const c = at(-2, -23);
  const p1 = at(-12, -26);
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
  return pts[pts.length - 1]!;
}
