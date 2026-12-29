// Player input: rebindable keyboard (KeyboardEvent.code), controllers (owner: full controller support) and touch
// (joystick and buttons fed by the HUD). Two directions on different axes move diagonally; otherwise the most recently
// pressed direction wins; presses between fixed steps are queued so none are lost.
import type { Dir } from '../core/types';
import type { Input } from '../core/world';
import { inputDevice } from './nav';
import { emptyPads, type PadButton, padMove, pollPadAt, pollPads } from './pad';

// No ability key since Wall Passer is always on (owner, 2026-12-17): nothing else needed one.
export type Action = 'up' | 'down' | 'left' | 'right' | 'bomb' | 'special' | 'pause' | 'chat';
export const ACTIONS: readonly Action[] = ['up', 'down', 'left', 'right', 'bomb', 'special', 'pause', 'chat'];
export const ACTION_NAMES: Readonly<Record<Action, string>> = {
  up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', bomb: 'Lay bomb', special: 'Bomb special / detonate',
  pause: 'Pause', chat: 'Chat',
};

const DIR_OF: Partial<Record<Action, Dir>> = { up: 0, right: 1, down: 2, left: 3 };

/** Controller buttons per action (fixed; Steam Input remaps controllers). Settings shows the same layout. */
export const PAD_ACTIONS: Readonly<Record<'bomb' | 'special' | 'pause', readonly PadButton[]>> = {
  bomb: ['A', 'RT'], special: ['B', 'RB'], pause: ['START', 'BACK'],
};
const PAD_PROMPT: Partial<Record<Action, string>> = { bomb: 'A', special: 'B', pause: 'START' };

/** How to do an action with what the player is using right now: a key, or a controller button. */
export function actionPrompt(a: Action, keys: Record<string, string[]>): string {
  const pad = PAD_PROMPT[a];
  if (pad && inputDevice() === 'pad') return pad;
  return keyLabel(keys[a]?.[0] ?? '');
}

export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map: Record<string, string> = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Escape: 'Esc', Enter: 'Enter',
    ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt',
    Tab: 'Tab', Backspace: 'Bksp', Slash: '/', Period: '.', Comma: ',', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']',
    Numpad0: 'Num0', Numpad1: 'Num1', Numpad2: 'Num2', Numpad3: 'Num3', Numpad4: 'Num4', Numpad5: 'Num5', Numpad6: 'Num6', Numpad7: 'Num7', Numpad8: 'Num8', Numpad9: 'Num9',
    NumpadDecimal: 'Num .', NumpadEnter: 'NumEnter', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /',
    Delete: 'Del', Insert: 'Ins', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn', Minus: '-', Equal: '=', Backquote: '`', Backslash: 'Bksl',
  };
  return map[code] ?? code;
}

/**
 * The keys held down right now (by code), and the order they went down in: one record for the whole game, kept from
 * its start, that every PlayerInput reads (2026-12-18: a direction pressed while the keys were off, during a pause, a
 * card, the GO! or between rounds, did nothing until it was let go and pressed again; a screen made while a key was
 * held never knew it was).
 */
const physical = new Map<string, number>();
let pressSeq = 0;
let tracking = false;
/** A chat message is being typed: its keys are letters, not presses. */
let typing = false;

/** Typing starts or ends: nothing is held, and until it ends no key counts as pressed. */
export function setTyping(on: boolean): void {
  typing = on;
  physical.clear();
}

function track(): void {
  if (tracking || typeof window === 'undefined') return;
  tracking = true;
  window.addEventListener('keydown', (e) => {
    if (!typing && !physical.has(e.code)) physical.set(e.code, ++pressSeq);
  }, { capture: true });
  window.addEventListener('keyup', (e) => physical.delete(e.code), { capture: true });
  // Keys let go while another window had the keyboard never say so: nothing is held.
  window.addEventListener('blur', () => physical.clear());
}
// From the moment the game loads: a key already held when play starts is known.
track();

export class PlayerInput {
  private keys: Record<string, string[]>;
  touchDir: Dir | null = null;
  /** Touch joystick vector, 8-way (-1..1 per axis), set with touchDir. */
  touchVec: { x: number; y: number } | null = null;
  private bombQ = 0;
  private specialQ = 0;
  specialHeldTouch = false;
  bombHeldTouch = false;
  /**
   * Keys that went down before this (the last time it was cleared: a pause, a card): held, a bomb or special key
   * doesn't count as held until pressed again (holding the button lays a bomb on every cell: not straight after a
   * pause). Directions held always count.
   */
  private armedAt = 0;
  private padPrev = new Set<PadButton>();
  /** Buttons already held when play (re)started: they count only once released and pressed again. */
  private padLatch = new Set<PadButton>();
  private padPolled = 0;
  private padBombHeld = false;
  private padSpecialHeld = false;
  onPause: (() => void) | null = null;
  enabled = true;
  /** Which controller drives this player: any of them (one player), one in particular, or none. */
  private readonly pad: number | 'any' | null;
  /** Keys this player ignores: the other player's set on a shared keyboard. */
  private readonly exclude: ReadonlySet<string>;
  private readonly kd = (e: KeyboardEvent) => this.keyDown(e);
  private readonly blur = () => this.clear();

  /**
   * `keys`: the key set (null: no keyboard). `pad`: 'any' controller (the default, one player), one controller's index,
   * or null. `exclude`: keys that belong to another player on the same keyboard.
   */
  constructor(keys: Record<string, string[]> | null, opts: { pad?: number | 'any' | null; exclude?: ReadonlySet<string> } = {}) {
    track();
    this.keys = keys ?? {};
    this.pad = opts.pad === undefined ? 'any' : opts.pad;
    this.exclude = opts.exclude ?? new Set();
    window.addEventListener('keydown', this.kd);
    window.addEventListener('blur', this.blur);
  }

  setKeys(keys: Record<string, string[]>): void {
    this.keys = keys;
    this.clear();
  }

  private actionOf(code: string): Action | null {
    if (this.exclude.has(code)) return null;
    for (const a of ACTIONS) if (this.keys[a]?.includes(code)) return a;
    return null;
  }

  /** A key press (held keys are read from the shared record): bombs, specials and the pause, as they're pressed. */
  private keyDown(e: KeyboardEvent): void {
    const a = this.actionOf(e.code);
    if (!a || a === 'chat') return;
    e.preventDefault();
    if (e.repeat) return;
    if (a === 'pause') {
      this.onPause?.();
      return;
    }
    // Pressed while the keys are off (a pause, a card): a bomb doesn't count, not even later.
    if (!this.enabled) return;
    if (a === 'bomb') this.bombQ++;
    else if (a === 'special') this.specialQ++;
  }

  /** This player's directions held now, the one pressed last at the end. */
  private heldDirs(): Dir[] {
    const out: { d: Dir; t: number }[] = [];
    for (const [code, t] of physical) {
      const a = this.actionOf(code);
      const d = a ? DIR_OF[a] : undefined;
      if (d === undefined) continue;
      const have = out.find((x) => x.d === d);
      if (have) have.t = Math.max(have.t, t);
      else out.push({ d, t });
    }
    return out.sort((x, y) => x.t - y.t).map((x) => x.d);
  }

  /** A bomb or special key held now, pressed since this was last cleared. */
  private holding(a: 'bomb' | 'special'): boolean {
    return (this.keys[a] ?? []).some((k) => !this.exclude.has(k) && (physical.get(k) ?? 0) > this.armedAt);
  }

  pressBomb(): void {
    if (this.enabled) this.bombQ++;
  }
  pressSpecial(): void {
    if (this.enabled) this.specialQ++;
  }

  /**
   * Presses still to come and touch let go (a pause, a card, losing focus): a bomb or special key held now counts
   * again only once pressed again. Directions held on the keyboard go on counting (read live).
   */
  clear(): void {
    this.touchDir = null;
    this.touchVec = null;
    this.bombQ = 0;
    this.specialQ = 0;
    this.specialHeldTouch = false;
    this.bombHeldTouch = false;
    this.armedAt = pressSeq;
    this.padBombHeld = false;
    this.padSpecialHeld = false;
    this.padPolled = 0;
  }

  /**
   * The controllers, read once per step: presses since the last step are queued like key presses, and the stick or
   * D-pad gives the direction. After a break (pause, a card, a menu) whatever is still held is ignored until released,
   * so the button that closed the menu doesn't lay a bomb.
   */
  private pollPad(): ReturnType<typeof padMove> {
    const now = performance.now();
    const p = this.pad === 'any' ? pollPads() : this.pad === null ? emptyPads() : pollPadAt(this.pad);
    if (now - this.padPolled > 250) this.padLatch = new Set(p.held);
    this.padPolled = now;
    for (const b of [...this.padLatch]) if (!p.held.has(b)) this.padLatch.delete(b);
    const prev = this.padPrev;
    this.padPrev = p.held;
    const live = (b: PadButton) => p.held.has(b) && !this.padLatch.has(b);
    const pressed = (list: readonly PadButton[]) => list.some((b) => live(b) && !prev.has(b));
    if (pressed(PAD_ACTIONS.pause)) this.onPause?.();
    if (!this.enabled) return null;
    if (pressed(PAD_ACTIONS.bomb)) this.bombQ++;
    if (pressed(PAD_ACTIONS.special)) this.specialQ++;
    this.padBombHeld = PAD_ACTIONS.bomb.some(live);
    this.padSpecialHeld = PAD_ACTIONS.special.some(live);
    return padMove(p);
  }

  /** One fixed step's input. Queued presses are released one per step. */
  consume(): Input {
    const pad = this.pollPad();
    const held = this.heldDirs();
    const keyDir = held.length ? (held[held.length - 1] as Dir) : null;
    const dir = this.touchDir ?? keyDir ?? pad?.dir ?? null;
    // Two held directions on different axes = diagonal; on the same axis the latest press wins.
    let mx = 0;
    let my = 0;
    for (const d of held) {
      if (d === 1 || d === 3) mx = d === 1 ? 1 : -1;
      else my = d === 2 ? 1 : -1;
    }
    if (this.touchDir !== null) {
      mx = this.touchVec?.x ?? 0;
      my = this.touchVec?.y ?? 0;
    } else if (keyDir === null && pad) {
      mx = pad.mx;
      my = pad.my;
    }
    const on = this.enabled && dir !== null;
    const out: Input = {
      dir: this.enabled ? dir : null,
      mx: on ? mx : 0,
      my: on ? my : 0,
      bomb: this.bombQ > 0,
      bombHeld: this.enabled && (this.holding('bomb') || this.bombHeldTouch || this.padBombHeld),
      specialDown: this.specialQ > 0,
      specialHeld: this.enabled && (this.holding('special') || this.specialHeldTouch || this.padSpecialHeld),
      specialUp: false,
    };
    if (this.bombQ > 0) this.bombQ--;
    if (this.specialQ > 0) this.specialQ--;
    return out;
  }

  destroy(): void {
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('blur', this.blur);
  }
}
