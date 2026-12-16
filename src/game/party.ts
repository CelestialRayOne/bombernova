// Same-screen play (owner, 2026-12-16): who is playing at this PC, on what, and in which suit. At most two players
// share the keyboard (each with their own set of keys); everyone else, and anyone who likes, plays on a controller.
// The lobby fills this in; it lasts through levels, the map and the Gear Shop until the players leave the campaign.

/** Keyboard key set 1 or 2, or one controller (its Gamepad API index). */
export type PlayDevice = { kind: 'keys'; set: 1 | 2 } | { kind: 'pad'; index: number };

export interface LocalPlayer {
  device: PlayDevice;
  /** Suit colour: an index into CADET_COLORS (blue, yellow, red, orange, then green, purple, white and pink). */
  color: number;
}

export function sameDevice(a: PlayDevice, b: PlayDevice): boolean {
  return a.kind === 'keys' ? b.kind === 'keys' && a.set === b.set : b.kind === 'pad' && a.index === b.index;
}

/** How a device is named in the lobby. */
export function deviceName(d: PlayDevice): string {
  return d.kind === 'keys' ? `KEYBOARD ${d.set}` : `CONTROLLER ${d.index + 1}`;
}
