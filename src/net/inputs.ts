// A cadet's input on the wire (online play): one frame of it in 12 bits, and the guess made for a remote cadet while
// its real input is still on its way. Every peer steps the game on exactly these inputs, the local cadet's included
// (canonical()), so a peer's own cadet behaves on its screen just as it does on everyone else's.
import type { Dir } from '../core/types';
import type { Input } from '../core/world';

// Bits: 0-2 the direction held (0 none, 1-4 up, right, down, left), 3-4 the x of the move (0, 1 = +1, 2 = -1), 5-6 its
// y, then the buttons: 7 bomb pressed this frame, 8 bomb held, 9 special pressed, 10 special held, 11 special released.
const BOMB = 1 << 7;
const BOMB_HELD = 1 << 8;
const SPECIAL_DOWN = 1 << 9;
const SPECIAL_HELD = 1 << 10;
const SPECIAL_UP = 1 << 11;
/** The presses: they happen once, so a guess never repeats them. */
const PRESSES = BOMB | SPECIAL_DOWN | SPECIAL_UP;

/** No input at all: nothing held, nothing pressed. */
export const NEUTRAL = 0;

const axisBits = (v: number | undefined): number => (v === undefined || v === 0 ? 0 : v > 0 ? 1 : 2);
const axisOf = (b: number): number => (b === 1 ? 1 : b === 2 ? -1 : 0);

export function packInput(i: Input): number {
  let n = i.dir === null ? 0 : i.dir + 1;
  n |= axisBits(i.mx) << 3;
  n |= axisBits(i.my) << 5;
  if (i.bomb) n |= BOMB;
  if (i.bombHeld) n |= BOMB_HELD;
  if (i.specialDown) n |= SPECIAL_DOWN;
  if (i.specialHeld) n |= SPECIAL_HELD;
  if (i.specialUp) n |= SPECIAL_UP;
  return n;
}

const cache = new Map<number, Input>();

/** A packed input that stands for something: a direction 0-4 and each axis 0-2 (anything else comes off a bad peer). */
export function validInput(n: number): boolean {
  return Number.isInteger(n) && n >= 0 && n <= 0xfff && (n & 7) <= 4 && ((n >> 3) & 3) !== 3 && ((n >> 5) & 3) !== 3;
}

/** The input a packed number stands for (the same object every time: inputs are never changed once made). */
export function unpackInput(n: number): Input {
  const hit = cache.get(n);
  if (hit) return hit;
  // Never trusted to be valid here either: a bad direction is no direction.
  if (!validInput(n)) return unpackInput(NEUTRAL);
  const d = n & 7;
  const out: Input = Object.freeze({
    dir: d === 0 ? null : ((d - 1) as Dir),
    mx: axisOf((n >> 3) & 3),
    my: axisOf((n >> 5) & 3),
    bomb: (n & BOMB) !== 0,
    bombHeld: (n & BOMB_HELD) !== 0,
    specialDown: (n & SPECIAL_DOWN) !== 0,
    specialHeld: (n & SPECIAL_HELD) !== 0,
    specialUp: (n & SPECIAL_UP) !== 0,
  });
  cache.set(n, out);
  return out;
}

/** The input as every peer will see it (what the game steps on, the local cadet's own included). */
export function canonical(i: Input): Input {
  return unpackInput(packInput(i));
}

/**
 * A remote cadet's next input, guessed from its last one (the guess every rollback netcode makes, GGPO's too): it
 * keeps going the way it was going and keeps holding what it held, but presses nothing new.
 */
export function predictNext(last: number): number {
  return last & ~PRESSES;
}

export const NEUTRAL_INPUT: Input = unpackInput(NEUTRAL);
