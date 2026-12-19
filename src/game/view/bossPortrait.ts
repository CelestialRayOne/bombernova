// Boss portraits (owner, 2026-12-19: "redesign the boss icons in the world map, they are outdated now"): each boss as
// it looks in the fight, its own rig facing us, standing idle, baked once into a texture (no live rigs on the menus).
// Baked at the rig's own size, then halved down step by step to the size asked for, so it stays crisp when small.
import Phaser from 'phaser';
import { BOSSES } from '../../core/levels';
import { defaultProgress, loadoutOf } from '../../core/progress';
import { createLevel } from '../../core/sim';
import type { BossKind } from '../../core/types';
import type { World } from '../../core/world';
import { LOOKS } from './bossLooks';
import type { BossLook } from './bossLooks/look';

/** Room round the boss's parts (px at the rig's size): glows reach a little past them. */
const PAD = 20;

/**
 * The key of a texture of the boss, `px` canvas px on its longer side (transparent round it, the boss centred). Made
 * the first time it's asked for; the old single picture if the boss has no rig.
 */
export function bossPortrait(scene: Phaser.Scene, kind: BossKind, px: number): string {
  const size = Math.max(16, Math.ceil(px / 8) * 8);
  const key = `bport_${kind}_${size}`;
  const tex = scene.textures;
  if (tex.exists(key)) return key;
  const full = bakeFull(scene, kind);
  if (!full) return `b_${kind}`;
  // Halve (each pixel the mean of four) while that stays at least the size wanted, then one last step down to it.
  let src = full;
  const made: string[] = [];
  for (let n = 0; ; n++) {
    const f = tex.get(src).get();
    const long = Math.max(f.width, f.height);
    const k = long / 2 >= size ? 0.5 : size / long;
    const last = k !== 0.5;
    const out = last ? key : `${key}_h${n}`;
    const w = Math.max(1, Math.round(f.width * k));
    const h = Math.max(1, Math.round(f.height * k));
    const dt = tex.addDynamicTexture(out, w, h);
    if (!dt) break;
    const img = new Phaser.GameObjects.Image(scene, 0, 0, src).setOrigin(0).setScale(w / f.width, h / f.height);
    dt.draw(img, 0, 0).render();
    img.destroy();
    if (last) break;
    made.push(out);
    src = out;
  }
  for (const m of made) tex.remove(m);
  return tex.exists(key) ? key : full;
}

/** The boss's rig at its own size, front view, idle: `bport_<kind>`. */
function bakeFull(scene: Phaser.Scene, kind: BossKind): string | null {
  const key = `bport_${kind}`;
  if (scene.textures.exists(key)) return key;
  const Look = LOOKS[kind];
  const at = BOSSES.findIndex((q) => q.kind === kind);
  if (!Look || at < 0) return null;
  // Its own level's world, as the fight starts (asleep, idle), with the cadet straight in front of it so it faces us.
  const w = createLevel((at + 1) * 10, loadoutOf(defaultProgress()));
  const b = w.boss;
  if (!b || b.kind !== kind) return null;
  const me = { ...w.players[0]!, x: b.x, y: b.y + 8, dead: false };
  const view = { ...w, players: [me], player: me } as World;
  let look: BossLook | null = null;
  try {
    look = new Look(scene, b).start(b);
    look.root.setPosition(0, 0);
    // A moment of standing (springs settle, the idle sway is mid-way).
    for (let t = 0; t <= 0.6; t += 1 / 30) {
      view.time = t;
      look.update(b, view, t);
    }
    // No shadow, no particles: only the machine.
    const bits = look as unknown as { shadow: Phaser.GameObjects.Image; backFx: Phaser.GameObjects.Container; frontFx: Phaser.GameObjects.Container };
    bits.shadow.setVisible(false);
    bits.backFx.setVisible(false);
    bits.frontFx.setVisible(false);
    const r = bounds(look.root);
    if (!r) return null;
    const dt = scene.textures.addDynamicTexture(key, Math.ceil(r.width) + PAD * 2, Math.ceil(r.height) + PAD * 2);
    if (!dt) return null;
    dt.draw(look.root, Math.round(PAD - r.x), Math.round(PAD - r.y)).render();
    feather(scene, dt);
    return key;
  } catch (e) {
    console.warn(`boss portrait ${kind}`, e);
    if (scene.textures.exists(key)) scene.textures.remove(key);
    return null;
  } finally {
    look?.destroy();
  }
}

/** Fades the texture's edges out (a glow cut off by its border would show a straight edge). */
function feather(scene: Phaser.Scene, dt: Phaser.Textures.DynamicTexture): void {
  const { width: w, height: h } = dt;
  const key = `${dt.key}_edge`;
  const cv = scene.textures.createCanvas(key, w, h);
  if (!cv) return;
  const g = cv.getContext();
  const e = PAD;
  const side = (x0: number, y0: number, x1: number, y1: number, x: number, y: number, rw: number, rh: number) => {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x, y, rw, rh);
  };
  side(0, 0, e, 0, 0, 0, e, h);
  side(w, 0, w - e, 0, w - e, 0, e, h);
  side(0, 0, 0, e, 0, 0, w, e);
  side(0, h, 0, h - e, 0, h - e, w, e);
  cv.refresh();
  const img = new Phaser.GameObjects.Image(scene, 0, 0, key).setOrigin(0);
  dt.erase(img, 0, 0).render();
  img.destroy();
  scene.textures.remove(key);
}

/** The box the shown parts cover (glows, which fade out softly, only by their middle). */
function bounds(root: Phaser.GameObjects.Container): Phaser.Geom.Rectangle | null {
  let out: Phaser.Geom.Rectangle | null = null;
  const walk = (c: Phaser.GameObjects.Container) => {
    if (!c.visible || c.alpha <= 0.01) return;
    for (const o of c.list) {
      if (o instanceof Phaser.GameObjects.Container) walk(o);
      else if (o instanceof Phaser.GameObjects.Image && o.visible && o.alpha > 0.05) {
        const r = o.getBounds();
        if (o.blendMode === Phaser.BlendModes.ADD) Phaser.Geom.Rectangle.Inflate(r, -r.width * 0.25, -r.height * 0.25);
        out = out ? Phaser.Geom.Rectangle.Union(out, r, out) : new Phaser.Geom.Rectangle(r.x, r.y, r.width, r.height);
      }
    }
  };
  walk(root);
  return out;
}
