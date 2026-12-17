// Small living pictures for the menu cards: the cadet, rivals, robots and portals, animated by the real rigs.
import Phaser from 'phaser';
import type { Dir, RobotKind } from '../core/types';
import type { Robot } from '../core/world';
import { CadetRig, RobotRig } from './view/rigs';
import { FLAME_GLOW, type FlameColor } from './art/fx';
import { FLAME_FRAMES } from './art/textures';
import { T } from './config';

type Ctr = Phaser.GameObjects.Container;

/** Runs `fn(t)` every frame while the scene lives (t: game clock, seconds). */
function everyFrame(scene: Phaser.Scene, fn: (t: number) => void): void {
  const cb = () => fn(scene.game.loop.time / 1000);
  scene.events.on('update', cb);
  scene.events.once('shutdown', () => scene.events.off('update', cb));
}

/** A cadet standing (or running on the spot) with its feet at (x, y), about `h` px tall. */
export function cadet(scene: Phaser.Scene, cont: Ctr, x: number, y: number, h: number, opts: { dir?: Dir; run?: boolean; prefix?: string; phase?: number } = {}): CadetRig {
  const rig = new CadetRig(scene, opts.prefix ?? 'cadet');
  rig.base = h / 150;
  rig.root.setPosition(x, y);
  cont.add(rig.root);
  const dir = opts.dir ?? 1;
  everyFrame(scene, (t) => {
    rig.update({
      dir, moving: opts.run ?? false, anim: t * 1.4 + (opts.phase ?? 0), kick: 0, flash: 0, ghost: false, dead: false, deadT: 0,
      won: false, wonT: 0, time: t + (opts.phase ?? 0),
    });
  });
  return rig;
}

/** A robot walking on the spot with its feet at (x, y). */
export function robot(scene: Phaser.Scene, cont: Ctr, kind: RobotKind, x: number, y: number, h: number, dir: Dir = 3, phase = 0): RobotRig {
  const rig = new RobotRig(scene, kind);
  rig.base = h / 110;
  rig.root.setPosition(x, y);
  cont.add(rig.root);
  everyFrame(scene, (t) => {
    const fake = { kind, x: 0, y: 0, tx: 1, ty: 0, dir, state: 'walk', anim: t + phase, awake: true, alert: 1, flash: 0, slowed: 0, timer: 0, id: 0, meleeCd: 0 } as unknown as Robot;
    rig.update(fake, t + phase, false, { x: dir === 1 ? 1 : -1, y: 0 });
  });
  return rig;
}

/** A bomb with a fizzing spark, pulsing like one about to go (`key`: its texture, a colour from Cosmetics). */
export function bomb(scene: Phaser.Scene, cont: Ctr, x: number, y: number, size: number, key = 'bomb_normal'): void {
  const b = scene.add.image(x, y, key).setScale(size / 96);
  const spark = scene.add.image(x + size * 0.18, y - size * 0.42, 'spark').setBlendMode(Phaser.BlendModes.ADD);
  cont.add([b, spark]);
  everyFrame(scene, (t) => {
    b.setScale((size / 96) * (1 + Math.sin(t * 9) * 0.05));
    spark.setScale(0.5 + Math.random() * 0.6).setAngle(Math.random() * 360);
  });
}

/** A blast in one kind of flame, burning on the spot: a cross two cells out each way, `size` px across. */
export function blast(scene: Phaser.Scene, cont: Ctr, x: number, y: number, size: number, col: FlameColor): void {
  const cs = size / 5;
  const k = cs / T;
  const cells: { img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; part: 'c' | 'arm' | 'tip'; dist: number }[] = [];
  const add = (dx: number, dy: number, part: 'c' | 'arm' | 'tip', ang: number, dist: number) => {
    const glow = scene.add.image(x + dx * cs, y + dy * cs, 'puff').setBlendMode(Phaser.BlendModes.ADD).setTint(FLAME_GLOW[col]).setScale(1.6 * k * (T / 64));
    const img = scene.add.image(x + dx * cs, y + dy * cs, `flame_${col}_${part}_0`).setAngle(ang).setScale(k);
    cont.add([glow, img]);
    cells.push({ img, glow, part, dist });
  };
  add(0, 0, 'c', 0, 0);
  [[0, -1, -90], [1, 0, 0], [0, 1, 90], [-1, 0, 180]].forEach(([dx, dy, ang]) => {
    add(dx!, dy!, 'arm', ang!, 1);
    add(dx! * 2, dy! * 2, 'tip', ang!, 2);
  });
  everyFrame(scene, (t) => {
    const frame = Math.floor(t * 22) % FLAME_FRAMES;
    // It flares up now and then, as a blast would, and burns on; a little fuller than in play, to read this small
    // (the arms overlapping a touch, so no seams show).
    const flare = 1 + Math.max(0, Math.sin(t * 2.4)) * 0.08;
    for (const c of cells) {
      c.img.setTexture(`flame_${col}_${c.part}_${frame}`);
      if (c.part === 'c') c.img.setScale(k * 1.15 * flare * (1 + Math.sin(t * 40) * 0.04));
      else c.img.setScale(k * 1.06, k * 1.3 * flare);
      c.glow.setAlpha(0.42 + Math.sin(t * 5 + c.dist) * 0.08);
    }
  });
}

/** A spinning portal. */
export function portal(scene: Phaser.Scene, cont: Ctr, x: number, y: number, size: number): void {
  const p = scene.add.image(x, y, 'portal_open').setScale(size / 96);
  const s = scene.add.image(x, y, 'swirl').setScale(size / 96).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.8);
  cont.add([p, s]);
  everyFrame(scene, (t) => s.setRotation(t * 2.5));
}

/** Linked dots: "online". */
export function network(scene: Phaser.Scene, cont: Ctr, x: number, y: number, r: number, color = 0x3ee8ff): void {
  const g = scene.add.graphics();
  cont.add(g);
  const nodes = [0, 1, 2, 3, 4].map((k) => ({ a: (k / 5) * Math.PI * 2 - Math.PI / 2, d: k % 2 ? r : r * 0.8 }));
  everyFrame(scene, (t) => {
    g.clear();
    const pts = nodes.map((n) => ({ x: x + Math.cos(n.a + t * 0.25) * n.d, y: y + Math.sin(n.a + t * 0.25) * n.d * 0.62 }));
    g.lineStyle(3, color, 0.55);
    for (const p of pts) g.lineBetween(x, y, p.x, p.y);
    for (let k = 0; k < pts.length; k++) g.lineBetween(pts[k]!.x, pts[k]!.y, pts[(k + 1) % pts.length]!.x, pts[(k + 1) % pts.length]!.y);
    for (const [k, p] of pts.entries()) {
      const pulse = 0.6 + Math.max(0, Math.sin(t * 3 + k * 1.3)) * 0.4;
      g.fillStyle(color, pulse).fillCircle(p.x, p.y, 7);
    }
    g.fillStyle(0xffffff, 1).fillCircle(x, y, 9);
  });
}
