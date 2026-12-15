// Pieces shared by the menu screens: the title bar with BACK, big mode cards, "coming soon" badges.
import Phaser from 'phaser';
import { CSS, UI } from './config';
import { type Button, button, chamferFill, text } from './ui';

/** Screen title (and a BACK button top left when `back` is given). Returns the y below the title bar. */
export function header(scene: Phaser.Scene, title: string, back?: () => void, sub?: string): number {
  const { width, height } = scene.scale;
  const compact = height < 560;
  const y = compact ? 30 : 42;
  text(scene, width / 2, y, title, compact ? 30 : 40, CSS.ink, { title: true }).setOrigin(0.5);
  if (back) button(scene, 76, y, 124, compact ? 40 : 46, 'BACK', back, { icon: 'icon_back', iconScale: 0.5, navId: 'back' });
  if (sub) text(scene, width / 2, y + (compact ? 30 : 38), sub, compact ? 14 : 17, CSS.dim).setOrigin(0.5);
  return y + (sub ? (compact ? 48 : 64) : compact ? 30 : 42);
}

/** A small slanted tag, e.g. COMING SOON, drawn into `cont` at (x, y) (its centre). */
export function badge(scene: Phaser.Scene, cont: Phaser.GameObjects.Container, x: number, y: number, label: string, color: number = UI.magenta): void {
  const t = text(scene, x, y, label, 13, CSS.ink, { title: true }).setOrigin(0.5);
  const g = scene.add.graphics();
  const w = t.width + 22;
  g.fillStyle(color, 0.9);
  chamferFill(g, x - w / 2, y - 12, w, 24, 6);
  cont.add([g, t]);
}

export interface CardSpec {
  id: string;
  title: string;
  desc: string;
  accent: number;
  /** Draws the card's picture into `cont`, centred on (cx, cy), at most `w` x `h`. */
  art?: (cont: Phaser.GameObjects.Container, cx: number, cy: number, w: number, h: number) => void;
  /** What the card opens; none = not available yet. */
  go?: () => void;
  /** Shown on cards that aren't available yet. */
  soon?: string;
  /** A line at the bottom (e.g. LEVEL 12 · ICE). */
  foot?: string;
}

/** A big card button (x, y = centre): picture on top, title, description, optional footer or badge. */
export function card(scene: Phaser.Scene, x: number, y: number, w: number, h: number, spec: CardSpec): Button {
  const b = button(scene, x, y, w, h, '', () => spec.go?.(), { accent: spec.accent, navId: spec.id });
  const artH = Math.min(h * 0.44, w * 0.62);
  const top = -h / 2;
  const parts = scene.add.container(0, 0);
  b.root.add(parts);
  spec.art?.(parts, 0, top + 18 + artH / 2, w - 30, artH);
  const ty = top + 30 + artH + 8;
  parts.add(text(scene, 0, ty, spec.title, Math.min(30, w * 0.1), CSS.ink, { title: true }).setOrigin(0.5));
  parts.add(text(scene, 0, ty + 30, spec.desc, 15, CSS.dim, { style: { align: 'center', wordWrap: { width: w - 36 } } }).setOrigin(0.5, 0));
  if (spec.foot) parts.add(text(scene, 0, h / 2 - 26, spec.foot, 15, CSS.gold).setOrigin(0.5));
  if (!spec.go) {
    b.setEnabled(false);
    parts.setAlpha(0.55);
    badge(scene, b.root, 0, h / 2 - 26, spec.soon ?? 'COMING SOON');
  }
  return b;
}

/** Lays out `n` cards of at most `maxW` in a centred row; returns their centres' x and the card width. */
export function cardRow(width: number, n: number, maxW: number, gap = 26): { xs: number[]; w: number } {
  const w = Math.min(maxW, (width - 120 - gap * (n - 1)) / n);
  const total = n * w + (n - 1) * gap;
  const x0 = (width - total) / 2 + w / 2;
  return { xs: Array.from({ length: n }, (_, i) => x0 + i * (w + gap)), w };
}

/** A gently bobbing, glowing image for card art. */
export function floatArt(scene: Phaser.Scene, cont: Phaser.GameObjects.Container, key: string, x: number, y: number, size: number, tint?: number): Phaser.GameObjects.Image {
  const glow = scene.add.image(x, y, 'puff').setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.35).setScale((size * 1.6) / 64);
  if (tint !== undefined) glow.setTint(tint);
  const img = scene.add.image(x, y, key);
  img.setScale(size / Math.max(img.width, img.height));
  cont.add([glow, img]);
  scene.tweens.add({ targets: [img, glow], y: y - 6, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  return img;
}
