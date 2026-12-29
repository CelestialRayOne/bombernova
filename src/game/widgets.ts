// Menu widgets that work with the mouse, keys and controllers alike: setting rows with "◀ value ▶" selectors,
// sliders and section panels. Focused rows light up; left/right change them, pressing steps a selector forward.
import Phaser from 'phaser';
import { CSS, UI } from './config';
import type { Focusable } from './nav';
import { ctx } from './services';
import { bar, chamferFill, chamferStroke, drawPanel, navItem, shown, text } from './ui';

export interface Row {
  root: Phaser.GameObjects.Container;
  nav: Focusable | null;
  setEnabled(on: boolean): void;
}

export interface Selector extends Row {
  index(): number;
  set(i: number): void;
  setValues(values: readonly string[], i: number): void;
}

function rowBack(g: Phaser.GameObjects.Graphics, w: number, h: number, lit: boolean, on: boolean, accent: number): void {
  g.clear();
  g.fillStyle(lit ? UI.panel2 : 0x0b1230, on ? (lit ? 0.95 : 0.6) : 0.35);
  chamferFill(g, 0, 0, w, h, 8);
  if (lit) {
    g.fillStyle(accent, 0.16);
    chamferFill(g, 0, 0, w, h, 8);
  }
  g.lineStyle(lit ? 2.5 : 1.5, lit ? accent : UI.edge, on ? (lit ? 1 : 0.6) : 0.3);
  chamferStroke(g, 0, 0, w, h, 8);
}

/**
 * A setting row at (x, y) (top left), `w` x `h`: the name on the left and "◀ value ▶" on the right. Left/right or the
 * arrows step through the values (round and round); pressing the row, or its value, steps forward.
 */
export function selector(
  scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, values: readonly string[], index: number,
  onChange: (i: number) => void, opts: { id?: string; size?: number; accent?: number; valueW?: number; valueColor?: (i: number) => string } = {},
): Selector {
  const root = scene.add.container(x, y);
  const g = scene.add.graphics();
  const accent = opts.accent ?? UI.cyan;
  const size = opts.size ?? Math.min(17, h * 0.42);
  let list = values;
  let i = Math.max(0, Math.min(list.length - 1, index));
  let on = true;
  let lit = false;
  let hover = false;
  const vw = opts.valueW ?? Math.min(250, w * 0.5);
  const vx = w - vw / 2 - 8;
  const name = text(scene, 14, h / 2, label, size, CSS.ink).setOrigin(0, 0.5);
  const val = text(scene, vx, h / 2, list[i] ?? '', size, CSS.cyan).setOrigin(0.5);
  const la = text(scene, vx - vw / 2 + 10, h / 2, '◀', size, CSS.dim).setOrigin(0.5);
  const ra = text(scene, vx + vw / 2 - 10, h / 2, '▶', size, CSS.dim).setOrigin(0.5);
  root.add([g, name, val, la, ra]);
  // A long value shrinks to fit between its arrows.
  const fit = () => {
    val.setScale(1);
    if (val.width > vw - 48) val.setScale((vw - 48) / val.width);
  };
  const paint = () => {
    if (!root.active) return;
    fit();
    rowBack(g, w, h, on && (lit || hover), on, accent);
    if (opts.valueColor) val.setColor(opts.valueColor(i));
    const a = on ? 1 : 0.4;
    name.setAlpha(a);
    val.setAlpha(a);
    la.setAlpha(on ? 1 : 0.25).setColor(lit || hover ? CSS.ink : CSS.dim);
    ra.setAlpha(on ? 1 : 0.25).setColor(lit || hover ? CSS.ink : CSS.dim);
  };
  const step = (d: -1 | 1) => {
    if (!on || list.length < 2) return;
    i = (i + d + list.length) % list.length;
    val.setText(list[i] ?? '');
    ctx().sfx('uiClick', { vol: 0.6 });
    onChange(i);
    paint();
  };
  const zone = (zx: number, zw: number, d: -1 | 1) => {
    // A row with no label (the value fills it) has no room left of the value: a zone with no width can't be hit-tested
    // (Phaser throws on every pointer event, so no button on the screen would work), so it gets none.
    if (zw < 2) return null;
    const z = scene.add.zone(zx, h / 2, zw, h).setInteractive({ useHandCursor: true });
    z.on('pointerover', () => {
      hover = true;
      paint();
    });
    z.on('pointerout', () => {
      hover = false;
      paint();
    });
    z.on('pointerup', () => step(d));
    root.add(z);
    return z;
  };
  // The row's left part and the value step forward; the left arrow steps back.
  const zones = [zone((vx - vw / 2) / 2, vx - vw / 2, 1), zone(vx - vw / 2 + 18, 36, -1), zone(vx + 18, vw - 36, 1)]
    .filter((z): z is Phaser.GameObjects.Zone => z !== null);
  const nav = navItem(scene, {
    id: opts.id ?? label,
    rect: () => {
      const m = root.getWorldTransformMatrix();
      return { x: m.tx, y: m.ty, w, h };
    },
    activate: () => step(1),
    adjust: (d) => {
      step(d);
      return true;
    },
    canFocus: () => on && shown(root),
    onFocus: (f) => {
      lit = f;
      paint();
    },
    color: accent,
    pad: 4,
    hover: zones,
  });
  paint();
  return {
    root,
    nav,
    index: () => i,
    set(k) {
      i = Math.max(0, Math.min(list.length - 1, k));
      val.setText(list[i] ?? '');
      paint();
    },
    setValues(v, k) {
      list = v;
      i = Math.max(0, Math.min(list.length - 1, k));
      val.setText(list[i] ?? '');
      paint();
    },
    setEnabled(v) {
      on = v;
      paint();
    },
  };
}

/**
 * A slider row: name on the left, the bar, the value on the right. Drag it, or left/right in `step`s. `onChange` while
 * it moves, `onRelease` once it stops (drag released, or a key/stick step). `bare`: the bar alone, across the row.
 */
export function slider(
  scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, v0: number, onChange: (v: number) => void,
  opts: { id?: string; step?: number; format?: (v: number) => string; onRelease?: () => void; accent?: number; size?: number; bare?: boolean } = {},
): Row {
  const root = scene.add.container(x, y);
  const g = scene.add.graphics();
  const bg = scene.add.graphics();
  const accent = opts.accent ?? UI.cyan;
  const size = opts.size ?? Math.min(17, h * 0.42);
  const format = opts.format ?? ((v: number) => `${Math.round(v * 100)}%`);
  const stepSize = opts.step ?? 0.05;
  let v = Phaser.Math.Clamp(v0, 0, 1);
  let on = true;
  let lit = false;
  const name = text(scene, 14, h / 2, opts.bare ? '' : label, size, CSS.ink).setOrigin(0, 0.5);
  const valW = 64;
  // The bar starts after the name (long names push it right).
  const bx = opts.bare ? 16 : Math.max(Math.min(w * 0.45, 230), name.width + 34);
  const bw = opts.bare ? w - 32 : Math.max(60, w - bx - valW - 16);
  const val = text(scene, w - 12, h / 2, opts.bare ? '' : format(v), size, CSS.cyan).setOrigin(1, 0.5);
  root.add([bg, g, name, val]);
  const paint = () => {
    if (!root.active) return;
    rowBack(bg, w, h, on && lit, on, accent);
    g.clear();
    bar(g, bx, h / 2 - 5, bw, 10, v, accent);
    g.fillStyle(0xffffff, 1).fillCircle(bx + bw * v, h / 2, 10);
    g.lineStyle(3, accent, 1).strokeCircle(bx + bw * v, h / 2, 10);
    if (!opts.bare) val.setText(format(v));
    root.setAlpha(on ? 1 : 0.45);
  };
  const set = (nv: number) => {
    const c = Phaser.Math.Clamp(Math.round(nv / stepSize) * stepSize, 0, 1);
    if (c === v) return false;
    v = c;
    onChange(v);
    paint();
    return true;
  };
  const z = scene.add.zone(bx + bw / 2, h / 2, bw + 30, h).setInteractive({ useHandCursor: true });
  root.add(z);
  const nav = navItem(scene, {
    id: opts.id ?? label,
    rect: () => {
      const m = root.getWorldTransformMatrix();
      return { x: m.tx, y: m.ty, w, h };
    },
    activate: () => {},
    adjust: (d) => {
      if (on && set(v + d * stepSize)) opts.onRelease?.();
      return true;
    },
    canFocus: () => on && shown(root),
    onFocus: (f) => {
      lit = f;
      paint();
    },
    color: accent,
    pad: 4,
    hover: [z],
  });
  let drag = false;
  const apply = (p: Phaser.Input.Pointer) => {
    const m = root.getWorldTransformMatrix();
    set((p.x - m.tx - bx) / bw);
  };
  z.on('pointerdown', (p: Phaser.Input.Pointer) => {
    if (!on) return;
    drag = true;
    apply(p);
  });
  const move = (p: Phaser.Input.Pointer) => {
    if (drag && p.isDown) apply(p);
  };
  const up = () => {
    if (!drag) return;
    drag = false;
    opts.onRelease?.();
  };
  scene.input.on('pointermove', move);
  scene.input.on('pointerup', up);
  // Let go past the edge of the game: that counts too.
  scene.input.on('pointerupoutside', up);
  root.once('destroy', () => {
    scene.input.off('pointermove', move);
    scene.input.off('pointerup', up);
    scene.input.off('pointerupoutside', up);
  });
  paint();
  return {
    root,
    nav,
    setEnabled(b) {
      on = b;
      paint();
    },
  };
}

/** A titled panel (x, y top left). Returns the y where its content starts. */
export function section(scene: Phaser.Scene, x: number, y: number, w: number, h: number, title: string, accent: number = UI.edge): number {
  const g = scene.add.graphics();
  drawPanel(g, x, y, w, h, accent, 18, UI.panel, 0.9);
  text(scene, x + 18, y + 14, title, 15, CSS.cyan, { title: true });
  return y + 44;
}
