// UI kit: neon sci-fi panels, buttons, text, bars. All drawn with Graphics (crisp at any scale). Buttons join the
// screen's navigation layer (src/game/nav.ts) by themselves, so keys and controllers reach every one of them.
import Phaser from 'phaser';
import { CSS, FONT_TITLE, FONT_UI, UI } from './config';
import { type Focusable, NavLayer, type Rect } from './nav';
import { ctx } from './services';

export function text(scene: Phaser.Scene, x: number, y: number, s: string, size: number, color: string = CSS.ink, opts: { title?: boolean; style?: Partial<Phaser.Types.GameObjects.Text.TextStyle> } = {}): Phaser.GameObjects.Text {
  return scene.add.text(x, y, s, {
    fontFamily: opts.title ? FONT_TITLE : FONT_UI,
    fontSize: `${Math.round(size)}px`,
    fontStyle: opts.title ? 'normal' : 'bold',
    color,
    stroke: '#060a1c',
    strokeThickness: Math.max(3, Math.round(size * 0.16)),
    ...opts.style,
  });
}

function chamferPath(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, c: number): Phaser.Math.Vector2[] {
  const k = Math.min(c, w / 2, h / 2);
  return [
    new Phaser.Math.Vector2(x + k, y), new Phaser.Math.Vector2(x + w - k, y), new Phaser.Math.Vector2(x + w, y + k),
    new Phaser.Math.Vector2(x + w, y + h - k), new Phaser.Math.Vector2(x + w - k, y + h), new Phaser.Math.Vector2(x + k, y + h),
    new Phaser.Math.Vector2(x, y + h - k), new Phaser.Math.Vector2(x, y + k),
  ];
}

export function chamferFill(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, c: number): void {
  g.fillPoints(chamferPath(g, x, y, w, h, c), true);
}

export function chamferStroke(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, c: number): void {
  g.strokePoints(chamferPath(g, x, y, w, h, c), true, true);
}

/** Dark glass panel with a neon edge. */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, edge: number = UI.edge, cut = 16): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  drawPanel(g, x, y, w, h, edge, cut);
  return g;
}

export function drawPanel(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, edge: number = UI.edge, cut = 16, fill: number = UI.panel, alpha = 0.94): void {
  g.fillStyle(0x000000, 0.45);
  chamferFill(g, x + 4, y + 7, w, h, cut);
  g.fillStyle(fill, alpha);
  chamferFill(g, x, y, w, h, cut);
  g.fillStyle(0xffffff, 0.05);
  chamferFill(g, x + 3, y + 3, w - 6, Math.min(26, h * 0.3), Math.max(2, cut - 3));
  g.lineStyle(2.5, edge, 1);
  chamferStroke(g, x, y, w, h, cut);
  g.lineStyle(1, 0xffffff, 0.08);
  chamferStroke(g, x + 5, y + 5, w - 10, h - 10, Math.max(2, cut - 4));
}

export interface Button {
  root: Phaser.GameObjects.Container;
  label: Phaser.GameObjects.Text;
  setEnabled(on: boolean): void;
  setText(s: string): void;
  setAccent(c: number): void;
  enabled(): boolean;
  /** Press it as a click would (if enabled). */
  press(): void;
  /** Its entry in the navigation layer (null when made outside one, or with `nav: false`). */
  nav: Focusable | null;
}

export interface ButtonOpts {
  /** Greyed: a tab not picked, something out of reach. Otherwise every button is the same blue (owner, 2026-12-17). */
  muted?: boolean;
  size?: number;
  icon?: string;
  iconScale?: number;
  sound?: boolean;
  fill?: number;
  /** Leave it out of keyboard / controller navigation. */
  nav?: false;
  /** Name used to keep the focus on it when the screen is rebuilt (default: its label). */
  navId?: string;
}

/** Bounds of something drawn at (0, 0) ± w/2, h/2 inside `obj`, in scene coordinates (follows parent containers). */
export function worldRect(obj: Phaser.GameObjects.Container | Phaser.GameObjects.Zone, w: number, h: number): Rect {
  const m = obj.getWorldTransformMatrix();
  const sx = Math.abs(m.scaleX) || 1;
  const sy = Math.abs(m.scaleY) || 1;
  return { x: m.tx - (w * sx) / 2, y: m.ty - (h * sy) / 2, w: w * sx, h: h * sy };
}

/** Visible all the way up its parent containers. */
export function shown(obj: Phaser.GameObjects.GameObject & { visible: boolean }): boolean {
  let o: (Phaser.GameObjects.GameObject & { visible: boolean }) | null = obj;
  while (o) {
    if (!o.visible || !o.active) return false;
    o = o.parentContainer;
  }
  return true;
}

/** The focus ring's outline around `r` (items that aren't buttons: map stops, tabs, sliders). */
function drawRing(g: Phaser.GameObjects.Graphics, r: Rect, color = 0xffffff, cut = 10): void {
  g.clear();
  g.lineStyle(3, color, 1);
  chamferStroke(g, r.x, r.y, r.w, r.h, Math.min(cut, r.w / 2, r.h / 2));
}

/** A pulsing focus ring graphic (hidden until shown). */
function pulsingRing(scene: Phaser.Scene): { g: Phaser.GameObjects.Graphics; show(on: boolean): void } {
  const g = scene.add.graphics().setVisible(false);
  let tween: Phaser.Tweens.Tween | null = null;
  return {
    g,
    show(on) {
      if (on === g.visible) return;
      g.setVisible(on);
      tween?.remove();
      tween = null;
      if (on) {
        g.setAlpha(1);
        tween = scene.tweens.add({ targets: g, alpha: 0.5, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
    },
  };
}

/**
 * Something on screen that isn't a button but takes the focus (a map stop, a tab, a slider): joins the scene's
 * current navigation layer and draws a pulsing ring around `rect()` while focused.
 */
export function navItem(scene: Phaser.Scene, spec: {
  rect: () => Rect;
  activate: () => void;
  adjust?: (dir: -1 | 1) => boolean;
  canFocus?: () => boolean;
  onFocus?: (on: boolean) => void;
  id?: string;
  color?: number;
  pad?: number;
  /** A round ring (map stops) instead of the chamfered box. */
  round?: boolean;
  /** Hovering these with the mouse moves the focus here too. */
  hover?: readonly Phaser.GameObjects.Zone[];
}): Focusable | null {
  const layer = NavLayer.of(scene);
  if (!layer) return null;
  const ring = pulsingRing(scene);
  ring.g.setDepth(1000);
  const pad = spec.pad ?? 6;
  // `onFocus` hears only when the shown focus changes: with the mouse the focus is never shown, so hover effects
  // (the level map's info strip) are left to the mouse.
  let lit = false;
  const f: Focusable = {
    id: spec.id,
    bounds: spec.rect,
    setFocus(on, show) {
      if (!ring.g.active) return;
      if (show) {
        const r = spec.rect();
        if (spec.round) {
          ring.g.clear().lineStyle(3, spec.color ?? 0xffffff, 1).strokeCircle(r.x + r.w / 2, r.y + r.h / 2, Math.max(r.w, r.h) / 2 + pad);
        } else drawRing(ring.g, { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 }, spec.color ?? 0xffffff);
      }
      ring.show(on && show);
      if (lit !== (on && show)) {
        lit = on && show;
        spec.onFocus?.(lit);
      }
    },
    activate: spec.activate,
    ...(spec.adjust ? { adjust: spec.adjust } : {}),
    canFocus: spec.canFocus ?? (() => true),
  };
  layer.add(f);
  for (const z of spec.hover ?? []) z.on('pointerover', () => layer.focus(f));
  scene.events.once('shutdown', () => layer.remove(f));
  return f;
}

/** Chamfered neon button. Fires on release only if the press started on it. */
export function button(scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, onClick: () => void, opts: ButtonOpts = {}): Button {
  const root = scene.add.container(x, y);
  const g = scene.add.graphics();
  // Every button the same colour (owner, 2026-12-17: "all menu buttons should have the same size and color", the blue
  // of SETTINGS and CREDITS); grey when muted.
  let accent: number = opts.muted ? UI.mute : UI.cyan;
  let on = true;
  let armed = false;
  let hover = false;
  /** Focused with keys or a controller (drawn like a hover, plus a pulsing ring). */
  let navOn = false;
  const cut = Math.min(14, h * 0.3);
  const ring = pulsingRing(scene);
  ring.g.lineStyle(3, 0xffffff, 1);
  chamferStroke(ring.g, -w / 2 - 6, -h / 2 - 6, w + 12, h + 12, cut + 4);
  const draw = (pressed: boolean) => {
    g.clear();
    const lit = hover || navOn;
    const dy = pressed ? 2 : 0;
    g.fillStyle(0x000000, 0.5);
    chamferFill(g, -w / 2 + 2, -h / 2 + 5, w, h, cut);
    g.fillStyle(on ? (opts.fill ?? UI.panel2) : 0x141a30, 1);
    chamferFill(g, -w / 2, -h / 2 + dy, w, h, cut);
    if (on) {
      g.fillStyle(accent, lit ? 0.28 : 0.16);
      chamferFill(g, -w / 2, -h / 2 + dy, w, h, cut);
      g.fillStyle(0xffffff, 0.1);
      g.fillRect(-w / 2 + cut, -h / 2 + 3 + dy, w - cut * 2, 2);
    }
    g.lineStyle(lit ? 3.5 : 2.5, on ? accent : UI.mute, on ? 1 : 0.6);
    chamferStroke(g, -w / 2, -h / 2 + dy, w, h, cut);
  };
  draw(false);
  root.add(ring.g);
  const size = opts.size ?? Math.min(26, h * 0.42);
  const t = text(scene, 0, 0, label, size, CSS.ink).setOrigin(0.5);
  root.add([g, t]);
  let icon: Phaser.GameObjects.Image | null = null;
  if (opts.icon) {
    icon = scene.add.image(0, 0, opts.icon).setScale((opts.iconScale ?? 0.6) * (h / 64));
    root.add(icon);
    if (label) {
      const iw = icon.displayWidth;
      const total = iw + 8 + t.width;
      icon.x = -total / 2 + iw / 2;
      t.x = icon.x + iw / 2 + 8 + t.width / 2;
    }
  }
  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
  root.add(zone);
  const press = () => {
    if (!on) return;
    if (opts.sound !== false) ctx().sfx('uiClick');
    onClick();
  };
  // Keyboard and controller navigation: buttons made while a layer is open join it.
  const layer = opts.nav === false ? null : NavLayer.of(scene);
  const nav: Focusable | null = layer ? {
    id: opts.navId ?? label,
    bounds: () => worldRect(root, w, h),
    setFocus(f, show) {
      if (!root.active) return;
      navOn = f && show;
      ring.show(navOn);
      draw(false);
    },
    activate: press,
    canFocus: () => on && shown(root),
  } : null;
  if (layer && nav) {
    layer.add(nav);
    root.once('destroy', () => layer.remove(nav));
  }
  zone.on('pointerover', () => {
    hover = true;
    draw(false);
    if (layer && nav) layer.focus(nav);
  });
  zone.on('pointerdown', () => {
    if (!on) return;
    armed = true;
    draw(true);
    t.y = 2;
    if (icon) icon.y = 2;
  });
  zone.on('pointerout', () => {
    armed = false;
    hover = false;
    draw(false);
    t.y = 0;
    if (icon) icon.y = 0;
  });
  zone.on('pointerup', () => {
    const go = armed && on;
    armed = false;
    draw(false);
    t.y = 0;
    if (icon) icon.y = 0;
    if (!go) return;
    press();
  });
  return {
    root,
    label: t,
    nav,
    press,
    setEnabled(v) {
      on = v;
      t.setAlpha(v ? 1 : 0.5);
      icon?.setAlpha(v ? 1 : 0.45);
      draw(false);
    },
    setText(s) {
      t.setText(s);
    },
    setAccent(c) {
      accent = c;
      draw(false);
    },
    enabled: () => on,
  };
}

/** Full-screen dim layer that swallows input. */
export function dimmer(scene: Phaser.Scene, alpha = 0.7): Phaser.GameObjects.Rectangle {
  const { width, height } = scene.scale;
  return scene.add.rectangle(0, 0, width, height, 0x03050f, alpha).setOrigin(0).setInteractive();
}

/** Horizontal bar with a frame. */
export function bar(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, frac: number, color: number, back = 0x0b1022): void {
  g.fillStyle(0x000000, 0.5);
  g.fillRoundedRect(x - 2, y - 2, w + 4, h + 4, h / 2 + 2);
  g.fillStyle(back, 1);
  g.fillRoundedRect(x, y, w, h, h / 2);
  const f = Math.max(0, Math.min(1, frac));
  if (f > 0) {
    g.fillStyle(color, 1);
    g.fillRoundedRect(x, y, Math.max(h, w * f), h, h / 2);
    g.fillStyle(0xffffff, 0.3);
    g.fillRoundedRect(x + 3, y + 2, Math.max(0, w * f - 6), Math.max(1, h * 0.28), h * 0.14);
  }
}

/** m:ss (h:mm:ss past an hour). */
export function clockOf(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function formatGold(n: number): string {
  // Millions and billions without the trailing zeros (2.7M, 12M, 270M: the Boutique's prices).
  const trim = (s: string) => s.replace(/\.0+$|(\.\d*[1-9])0+$/, '$1');
  if (n >= 1e9) return `${trim((n / 1e9).toFixed(n >= 1e11 ? 0 : n >= 1e10 ? 1 : 2))}B`;
  if (n >= 1e6) return `${trim((n / 1e6).toFixed(n >= 1e8 ? 0 : n >= 1e7 ? 1 : 2))}M`;
  if (n >= 1e4) return `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K`;
  return String(Math.round(n));
}

/** Background used by menus: animated starfield plus a neon horizon grid. */
export function menuBackdrop(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const { width, height } = scene.scale;
  const c = scene.add.container(0, 0);
  const sky = scene.add.tileSprite(0, 0, width, height, 'sky_regular').setOrigin(0).setTileScale(1.2);
  c.add(sky);
  const g = scene.add.graphics();
  c.add(g);
  // Driven by the game clock, not a per-scene timer, so switching menus never restarts the animation.
  const onUpdate = () => {
    const t = scene.game.loop.time / 1000;
    sky.tilePositionX = (t * 6) % 100000;
    g.clear();
    const hy = height * 0.68;
    g.fillGradientStyle(0x2a0f5a, 0x2a0f5a, 0x070b1a, 0x070b1a, 0.0, 0.0, 0.95, 0.95);
    g.fillRect(0, hy, width, height - hy);
    g.lineStyle(2, UI.magenta, 0.35);
    for (let k = 0; k < 14; k++) {
      const p = ((k + (t * 0.6) % 1) / 14) ** 2;
      const y = hy + p * (height - hy);
      g.lineBetween(0, y, width, y);
    }
    for (let k = -12; k <= 12; k++) {
      g.lineBetween(width / 2 + k * 40, hy, width / 2 + k * 260, height);
    }
    g.lineStyle(3, UI.cyan, 0.7);
    g.lineBetween(0, hy, width, hy);
  };
  onUpdate();
  scene.events.on('update', onUpdate);
  scene.events.once('shutdown', () => scene.events.off('update', onUpdate));
  return c;
}
