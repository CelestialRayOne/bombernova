// Menu navigation with the keyboard and controllers (owner: full controller support, menus included).
//
// Every screen puts its buttons (and sliders, selectors, map stops...) in a NavLayer; buttons made while a layer is
// open join it by themselves. Only the top layer listens: the newest one in the highest running scene (overlays are
// brought to the top, and the screens under them pause or sleep). Arrows or the movement keys, the D-pad or the left
// stick move the focus to the nearest item that way; Enter, Space or A press it; Esc, Backspace or B go back; Q/E,
// PageUp/PageDown or LB/RB switch tabs; Start presses too (or does the layer's own Start). Hovering with the mouse
// moves the focus as well, so the two never disagree. The focus ring shows only while keys or a controller are in
// use, and the mouse pointer hides until the mouse moves again.
import type Phaser from 'phaser';
import { type NavDir, pickNext, type Rect, Repeat } from './navCore';
import { padNavDir, type PadButton, pollPads } from './pad';

export type { NavDir, Rect } from './navCore';

export interface Focusable {
  /** Where it is on screen (the scene's coordinates). */
  bounds(): Rect;
  /** `ring`: draw the focus (keys or a controller in use, and this is the top layer). */
  setFocus(on: boolean, ring: boolean): void;
  activate(): void;
  /** Left/right on a slider or a selector change its value; true = handled (the focus stays). */
  adjust?(dir: -1 | 1): boolean;
  /** Enabled and visible. */
  canFocus(): boolean;
  /** A stable name, so a rebuilt screen keeps the focus on the same item. */
  readonly id?: string;
}

export interface LayerOptions {
  /** Esc / Backspace / B. */
  back?: () => void;
  /** Q/E, PageUp/PageDown, LB/RB. */
  tabs?: (dir: -1 | 1) => void;
  /** The controller's Start button (default: press the focused item). */
  start?: () => void;
  /** Lists: down on the last item comes back to the first. */
  wrap?: boolean;
  /** Ignore presses for this long after the layer opens (a bomb button still held must not click straight through). */
  armMs?: number;
  /** Remember the focused item under this name and come back to it when the screen is rebuilt; '' = don't. */
  memory?: string;
}

export type Device = 'mouse' | 'touch' | 'keys' | 'pad';
type Action = NavDir | 'ok' | 'back' | 'tabPrev' | 'tabNext' | 'start';

const layers: NavLayer[] = [];
const remembered = new Map<string, string>();
let seq = 0;
let device: Device = 'mouse';
const deviceListeners = new Set<(d: Device) => void>();
let game: Phaser.Game | null = null;
let lastTop: NavLayer | null = null;
/** A chat message is being typed: menus hear nothing. */
let typing = false;
let bindings: () => Record<string, string[]> = () => ({});

export function setNavTyping(on: boolean): void {
  typing = on;
  refreshRings();
}

/** Keys, the controller or the mouse: whatever was used last (prompts and the focus ring follow it). */
export function inputDevice(): Device {
  return device;
}

export function onDeviceChange(cb: (d: Device) => void): () => void {
  deviceListeners.add(cb);
  return () => {
    deviceListeners.delete(cb);
  };
}

function setDevice(d: Device): void {
  if (d === device) return;
  device = d;
  try {
    document.body.classList.toggle('no-cursor', d === 'keys' || d === 'pad');
  } catch {
    // no DOM (tests)
  }
  refreshRings();
  for (const cb of [...deviceListeners]) {
    try {
      cb(d);
    } catch {
      // ignore
    }
  }
}

const ringOn = () => device === 'keys' || device === 'pad';

export class NavLayer {
  readonly items: Focusable[] = [];
  focused: Focusable | null = null;
  destroyed = false;
  /** Not listening for a moment (a key is being rebound): nothing below listens either. */
  suspended = false;
  /** A dialog, card or menu over its screen (made by NavLayer.modal). */
  modal = false;
  readonly seq = ++seq;
  private readonly opened = performance.now();
  private readonly memory: string;
  /** The item focused when this screen was last open (by id), and whether it came back. */
  private readonly want: string | undefined;
  private restored = false;

  constructor(readonly scene: Phaser.Scene, readonly opts: LayerOptions = {}) {
    this.memory = opts.memory ?? scene.scene.key;
    this.want = this.memory ? remembered.get(this.memory) : undefined;
    layers.push(this);
    scene.events.once('shutdown', () => this.destroy());
    scene.events.once('destroy', () => this.destroy());
  }

  /** The newest open layer of a scene (where new buttons go). */
  static of(scene: Phaser.Scene): NavLayer | null {
    for (let i = layers.length - 1; i >= 0; i--) if (layers[i]!.scene === scene && !layers[i]!.destroyed) return layers[i]!;
    return null;
  }

  /** A layer that lives as long as a container (dialogs, cards, menus drawn inside a scene). */
  static modal(scene: Phaser.Scene, owner: Phaser.GameObjects.GameObject, opts: LayerOptions = {}): NavLayer {
    const layer = new NavLayer(scene, { memory: '', ...opts });
    layer.modal = true;
    owner.once('destroy', () => layer.destroy());
    return layer;
  }

  add<T extends Focusable>(f: T): T {
    this.items.push(f);
    if (this.want !== undefined && !this.restored && f.id === this.want) {
      this.restored = true;
      this.setFocused(f, false);
    } else if (!this.focused) this.setFocused(f, false);
    return f;
  }

  /** Where the focus starts, unless the screen is coming back to the item it had before. */
  initial(f: Focusable | null): void {
    if (!this.restored && f && this.items.includes(f)) this.setFocused(f, false);
  }

  remove(f: Focusable): void {
    const i = this.items.indexOf(f);
    if (i >= 0) this.items.splice(i, 1);
    if (this.focused === f) this.focused = null;
  }

  /** Move the focus here (the player moved it, or hovered the item with the mouse). */
  focus(f: Focusable | null): void {
    if (f && !this.items.includes(f)) return;
    this.setFocused(f);
  }

  private setFocused(f: Focusable | null, remember = true): void {
    if (this.focused === f) return;
    this.focused?.setFocus(false, false);
    this.focused = f;
    if (remember && f?.id && this.memory) remembered.set(this.memory, f.id);
    this.paint();
  }

  /** Draw the focus as it should look now. */
  paint(): void {
    const top = topLayer() === this;
    this.focused?.setFocus(true, top && ringOn());
  }

  /** The focused item, or the first one that can take the focus. */
  private current(): Focusable | null {
    if (this.focused?.canFocus()) return this.focused;
    const f = this.items.find((i) => i.canFocus()) ?? null;
    this.setFocused(f);
    return f;
  }

  /** `reveal`: the focus wasn't showing (the mouse was in use), so a move only shows it. */
  handle(a: Action, reveal = false): boolean {
    if (this.destroyed) return false;
    const armed = performance.now() - this.opened >= (this.opts.armMs ?? 0);
    if (a === 'back') {
      if (!this.opts.back) return false;
      if (armed) this.opts.back();
      return true;
    }
    if (a === 'tabPrev' || a === 'tabNext') {
      if (!this.opts.tabs) return false;
      if (armed) this.opts.tabs(a === 'tabPrev' ? -1 : 1);
      return true;
    }
    if (!armed) return true;
    if (a === 'start' && this.opts.start) {
      this.opts.start();
      return true;
    }
    const cur = this.current();
    if (!cur) return a !== 'start';
    if (a === 'ok' || a === 'start') {
      cur.activate();
      return true;
    }
    // The first move after using the mouse only shows where the focus is.
    if (reveal) {
      this.paint();
      return true;
    }
    if ((a === 'left' || a === 'right') && cur.adjust?.(a === 'left' ? -1 : 1)) return true;
    const others = this.items.filter((i) => i !== cur && i.canFocus());
    const k = pickNext(cur.bounds(), others.map((o) => o.bounds()), a, this.opts.wrap ?? false);
    if (k >= 0) this.setFocused(others[k]!);
    return true;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    // No unfocusing here: a layer goes with its screen or container, whose items are being destroyed already.
    const i = layers.indexOf(this);
    if (i >= 0) layers.splice(i, 1);
    refreshRings();
  }
}

/** The layer that gets input: the newest one in the highest running (not paused or asleep) scene. */
export function topLayer(): NavLayer | null {
  if (!game) return null;
  let best: NavLayer | null = null;
  let bestIdx = -1;
  for (const l of layers) {
    if (l.destroyed) continue;
    const sys = l.scene.sys;
    if (!sys.isActive() || !sys.isVisible()) continue;
    const idx = game.scene.getIndex(l.scene);
    if (idx > bestIdx || (idx === bestIdx && best !== null && l.seq > best.seq)) {
      best = l;
      bestIdx = idx;
    }
  }
  return best && !best.suspended ? best : null;
}

function refreshRings(): void {
  for (const l of layers) l.paint();
}

const MOVE_KEYS: Record<string, NavDir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

function keyAction(code: string): Action | null {
  if (MOVE_KEYS[code]) return MOVE_KEYS[code]!;
  if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') return 'ok';
  if (code === 'Escape' || code === 'Backspace') return 'back';
  if (code === 'KeyQ' || code === 'PageUp') return 'tabPrev';
  if (code === 'KeyE' || code === 'PageDown') return 'tabNext';
  // The player's own movement, bomb and pause keys work in menus too.
  const k = bindings();
  for (const d of ['up', 'down', 'left', 'right'] as const) if (k[d]?.includes(code)) return d;
  if (k.bomb?.includes(code)) return 'ok';
  if (k.pause?.includes(code)) return 'back';
  return null;
}

function onKey(e: KeyboardEvent): void {
  if (typing) return;
  if (e.code.startsWith('Shift') || e.code.startsWith('Control') || e.code.startsWith('Alt') || e.code.startsWith('Meta')) return;
  const reveal = !ringOn();
  setDevice('keys');
  const l = topLayer();
  if (!l) return;
  const a = keyAction(e.code);
  if (!a) return;
  if (e.repeat && !(a === 'up' || a === 'down' || a === 'left' || a === 'right')) {
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  if (l.handle(a, reveal)) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}

let px = -1;
let py = -1;
function onPointer(e: PointerEvent): void {
  if (e.pointerType === 'touch') {
    setDevice('touch');
    return;
  }
  // Tiny jitters (or a pointer event without any movement) don't count.
  if (e.type === 'pointermove' && Math.abs(e.clientX - px) + Math.abs(e.clientY - py) < 3) return;
  px = e.clientX;
  py = e.clientY;
  setDevice('mouse');
}

const repeat = new Repeat();
let prevPad = new Set<PadButton>();

function poll(_time: number, delta: number): void {
  const pads = pollPads();
  const reveal = !ringOn();
  // A slightly drifting stick must not count as using the controller.
  if (pads.held.size > 0 || Math.hypot(pads.x, pads.y) > 0.6) setDevice('pad');
  const l = topLayer();
  if (l !== lastTop) {
    lastTop = l;
    refreshRings();
  }
  const pressed = (b: PadButton) => pads.held.has(b) && !prevPad.has(b);
  const move = repeat.step(padNavDir(pads), delta / 1000);
  const presses = (['A', 'B', 'LB', 'RB', 'START'] as const).filter(pressed);
  prevPad = pads.held;
  if (!l || typing) return;
  if (move) l.handle(move, reveal);
  for (const b of presses) {
    if (l.destroyed) break;
    l.handle(b === 'A' ? 'ok' : b === 'B' ? 'back' : b === 'LB' ? 'tabPrev' : b === 'RB' ? 'tabNext' : 'start');
  }
}

/** Starts listening (once, from the composition root). `keys`: the player's key bindings. */
export function attachNav(g: Phaser.Game, keys: () => Record<string, string[]>): void {
  game = g;
  bindings = () => {
    try {
      return keys();
    } catch {
      return {};
    }
  };
  // Capture phase: a key a menu uses never reaches the game's own key handlers.
  window.addEventListener('keydown', onKey, { capture: true });
  window.addEventListener('pointermove', onPointer, { capture: true, passive: true });
  window.addEventListener('pointerdown', onPointer, { capture: true, passive: true });
  g.events.on('prestep', poll);
}
