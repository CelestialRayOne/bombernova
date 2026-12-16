// Player input: rebindable keyboard (KeyboardEvent.code), controllers (owner: full controller support) and touch
// (joystick and buttons fed by the HUD). Two directions on different axes move diagonally; otherwise the most recently
// pressed direction wins; presses between fixed steps are queued so none are lost.
import type { Dir } from '../core/types';
import type { Input } from '../core/world';
import { inputDevice } from './nav';
import { emptyPads, type PadButton, padMove, pollPadAt, pollPads } from './pad';

export type Action = 'up' | 'down' | 'left' | 'right' | 'bomb' | 'special' | 'ability' | 'pause';
export const ACTIONS: readonly Action[] = ['up', 'down', 'left', 'right', 'bomb', 'special', 'ability', 'pause'];
export const ACTION_NAMES: Readonly<Record<Action, string>> = {
  up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', bomb: 'Lay bomb', special: 'Bomb special / detonate',
  ability: 'Movement ability', pause: 'Pause',
};

const DIR_OF: Partial<Record<Action, Dir>> = { up: 0, right: 1, down: 2, left: 3 };

/** Controller buttons per action (fixed; Steam Input remaps controllers). Settings shows the same layout. */
export const PAD_ACTIONS: Readonly<Record<'bomb' | 'special' | 'ability' | 'pause', readonly PadButton[]>> = {
  bomb: ['A', 'RT'], special: ['B', 'RB'], ability: ['X', 'LB'], pause: ['START', 'BACK'],
};
const PAD_PROMPT: Partial<Record<Action, string>> = { bomb: 'A', special: 'B', ability: 'X', pause: 'START' };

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

export class PlayerInput {
  private keys: Record<string, string[]>;
  private held: Dir[] = [];
  private down = new Set<string>();
  touchDir: Dir | null = null;
  /** Touch joystick vector, 8-way (-1..1 per axis), set with touchDir. */
  touchVec: { x: number; y: number } | null = null;
  private bombQ = 0;
  private specialQ = 0;
  private abilityQ = 0;
  private specialHeldKey = false;
  specialHeldTouch = false;
  private bombHeldKey = false;
  bombHeldTouch = false;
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
  private readonly ku = (e: KeyboardEvent) => this.keyUp(e);
  private readonly blur = () => this.clear();

  /**
   * `keys`: the key set (null: no keyboard). `pad`: 'any' controller (the default, one player), one controller's index,
   * or null. `exclude`: keys that belong to another player on the same keyboard.
   */
  constructor(keys: Record<string, string[]> | null, opts: { pad?: number | 'any' | null; exclude?: ReadonlySet<string> } = {}) {
    this.keys = keys ?? {};
    this.pad = opts.pad === undefined ? 'any' : opts.pad;
    this.exclude = opts.exclude ?? new Set();
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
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

  private keyDown(e: KeyboardEvent): void {
    const a = this.actionOf(e.code);
    if (!a) return;
    e.preventDefault();
    if (this.down.has(e.code)) return; // auto-repeat
    this.down.add(e.code);
    if (a === 'pause') {
      this.onPause?.();
      return;
    }
    if (!this.enabled) return;
    const d = DIR_OF[a];
    if (d !== undefined) {
      this.held = this.held.filter((x) => x !== d);
      this.held.push(d);
    } else if (a === 'bomb') {
      this.bombQ++;
      this.bombHeldKey = true;
    }
    else if (a === 'special') {
      this.specialQ++;
      this.specialHeldKey = true;
    } else if (a === 'ability') this.abilityQ++;
  }

  private keyUp(e: KeyboardEvent): void {
    this.down.delete(e.code);
    const a = this.actionOf(e.code);
    if (!a) return;
    const d = DIR_OF[a];
    if (d !== undefined) {
      // Only release if no other key bound to the same direction is still held.
      const still = (this.keys[a] ?? []).some((k) => this.down.has(k));
      if (!still) this.held = this.held.filter((x) => x !== d);
    } else if (a === 'special') {
      this.specialHeldKey = (this.keys.special ?? []).some((k) => this.down.has(k));
    } else if (a === 'bomb') {
      this.bombHeldKey = (this.keys.bomb ?? []).some((k) => this.down.has(k));
    }
  }

  pressBomb(): void {
    if (this.enabled) this.bombQ++;
  }
  pressSpecial(): void {
    if (this.enabled) this.specialQ++;
  }
  pressAbility(): void {
    if (this.enabled) this.abilityQ++;
  }

  clear(): void {
    this.held = [];
    this.down.clear();
    this.touchDir = null;
    this.touchVec = null;
    this.bombQ = 0;
    this.specialQ = 0;
    this.abilityQ = 0;
    this.specialHeldKey = false;
    this.specialHeldTouch = false;
    this.bombHeldKey = false;
    this.bombHeldTouch = false;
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
    if (pressed(PAD_ACTIONS.ability)) this.abilityQ++;
    this.padBombHeld = PAD_ACTIONS.bomb.some(live);
    this.padSpecialHeld = PAD_ACTIONS.special.some(live);
    return padMove(p);
  }

  /** One fixed step's input. Queued presses are released one per step. */
  consume(): Input {
    const pad = this.pollPad();
    const keyDir = this.held.length ? (this.held[this.held.length - 1] as Dir) : null;
    const dir = this.touchDir ?? keyDir ?? pad?.dir ?? null;
    // Two held directions on different axes = diagonal; on the same axis the latest press wins.
    let mx = 0;
    let my = 0;
    for (const d of this.held) {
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
      bombHeld: this.enabled && (this.bombHeldKey || this.bombHeldTouch || this.padBombHeld),
      specialDown: this.specialQ > 0,
      specialHeld: this.specialHeldKey || this.specialHeldTouch || this.padSpecialHeld,
      specialUp: false,
      ability: this.abilityQ > 0,
    };
    if (this.bombQ > 0) this.bombQ--;
    if (this.specialQ > 0) this.specialQ--;
    if (this.abilityQ > 0) this.abilityQ--;
    return out;
  }

  destroy(): void {
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('keyup', this.ku);
    window.removeEventListener('blur', this.blur);
  }
}
