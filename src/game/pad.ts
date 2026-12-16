// Controllers, through the browser's Gamepad API (Steam Input presents any controller as an Xbox one). Buttons use
// the "standard" layout. Pure apart from `pollPads`, so the mapping is unit-tested.

export const PAD = {
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
} as const;
export type PadButton = keyof typeof PAD;
const BUTTONS = Object.keys(PAD) as PadButton[];

/** The parts of a browser Gamepad this reads (tests pass plain objects). */
export interface GamepadLike {
  readonly connected: boolean;
  readonly mapping?: string;
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
  readonly axes: readonly number[];
}

export interface PadState {
  /** Buttons held on any connected controller. */
  held: Set<PadButton>;
  /** Left stick, -1..1 per axis; 0 inside the dead zone. */
  x: number;
  y: number;
  /** Something is being pressed or pushed right now (a button, a trigger, the stick). */
  active: boolean;
  connected: number;
}

/** Stick dead zone (radial) and how far a trigger must go to count as pressed. */
export const STICK_DEAD = 0.3;
export const TRIGGER_ON = 0.4;

export function emptyPads(): PadState {
  return { held: new Set(), x: 0, y: 0, active: false, connected: 0 };
}

/** Every connected controller merged into one: any of them can play and steer the menus. */
export function readPads(list: readonly (GamepadLike | null | undefined)[]): PadState {
  const out = emptyPads();
  let bx = 0;
  let by = 0;
  for (const gp of list) {
    if (!gp || !gp.connected) continue;
    out.connected++;
    BUTTONS.forEach((name) => {
      const b = gp.buttons[PAD[name]];
      if (!b) return;
      const on = name === 'LT' || name === 'RT' ? b.value >= TRIGGER_ON || (b.pressed && b.value === 0) : b.pressed;
      if (on) out.held.add(name);
    });
    const x = gp.axes[0] ?? 0;
    const y = gp.axes[1] ?? 0;
    // The stick pushed furthest wins (two controllers, two players later; for now any one steers).
    if (Math.hypot(x, y) > Math.hypot(bx, by)) {
      bx = x;
      by = y;
    }
  }
  const mag = Math.hypot(bx, by);
  if (mag >= STICK_DEAD) {
    out.x = Math.max(-1, Math.min(1, bx));
    out.y = Math.max(-1, Math.min(1, by));
  }
  out.active = out.held.size > 0 || out.x !== 0 || out.y !== 0;
  return out;
}

/** One controller (by its Gamepad API index) on its own: a player's in local multiplayer. */
export function pollPadAt(index: number): PadState {
  try {
    const nav = globalThis.navigator as Navigator | undefined;
    if (!nav?.getGamepads) return emptyPads();
    return readPads([nav.getGamepads()[index] ?? null]);
  } catch {
    return emptyPads();
  }
}

/** The indexes of the controllers connected now, and which of them have A (or Start) held. */
export function padsPressing(): { index: number; a: boolean; b: boolean }[] {
  try {
    const nav = globalThis.navigator as Navigator | undefined;
    if (!nav?.getGamepads) return [];
    const out: { index: number; a: boolean; b: boolean }[] = [];
    for (const gp of nav.getGamepads()) {
      if (!gp || !gp.connected) continue;
      out.push({ index: gp.index, a: !!(gp.buttons[PAD.A]?.pressed || gp.buttons[PAD.START]?.pressed), b: !!gp.buttons[PAD.B]?.pressed });
    }
    return out;
  } catch {
    return [];
  }
}

/** The current state of the controllers (none outside a browser, or before a button was pressed). */
export function pollPads(): PadState {
  try {
    const nav = globalThis.navigator as Navigator | undefined;
    if (!nav?.getGamepads) return emptyPads();
    return readPads([...nav.getGamepads()]);
  } catch {
    return emptyPads();
  }
}

/**
 * Movement from a controller, 8-way like the keyboard (the arena moves in 8 directions): the D-pad when held,
 * otherwise the stick in eight equal 45° sectors. `dir` is the direction faced (the D-pad's last axis, or the
 * stick's stronger one). Null when nothing is pushed.
 */
export function padMove(p: PadState): { mx: number; my: number; dir: 0 | 1 | 2 | 3 } | null {
  let mx = (p.held.has('RIGHT') ? 1 : 0) - (p.held.has('LEFT') ? 1 : 0);
  let my = (p.held.has('DOWN') ? 1 : 0) - (p.held.has('UP') ? 1 : 0);
  if (mx === 0 && my === 0 && (p.x !== 0 || p.y !== 0)) {
    const sector = Math.round(Math.atan2(p.y, p.x) / (Math.PI / 4));
    mx = Math.round(Math.cos((sector * Math.PI) / 4)) || 0;
    my = Math.round(Math.sin((sector * Math.PI) / 4)) || 0;
  }
  if (mx === 0 && my === 0) return null;
  const vertical = my !== 0 && (mx === 0 || Math.abs(p.y) > Math.abs(p.x));
  const dir = vertical ? (my < 0 ? 0 : 2) : mx > 0 ? 1 : 3;
  return { mx, my, dir };
}

/** The menu direction a controller is pushing: the D-pad (up/down first), else the stick's stronger axis. */
export function padNavDir(p: PadState): 'up' | 'down' | 'left' | 'right' | null {
  if (p.held.has('UP')) return 'up';
  if (p.held.has('DOWN')) return 'down';
  if (p.held.has('LEFT')) return 'left';
  if (p.held.has('RIGHT')) return 'right';
  if (Math.max(Math.abs(p.x), Math.abs(p.y)) < 0.5) return null;
  return Math.abs(p.y) >= Math.abs(p.x) ? (p.y < 0 ? 'up' : 'down') : p.x < 0 ? 'left' : 'right';
}
