// The pure parts of menu navigation (src/game/nav.ts): which item a direction leads to, and held-direction repeat.

export type NavDir = 'up' | 'down' | 'left' | 'right';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Gap between two spans on one axis (0 when they overlap). */
function spanGap(a0: number, aLen: number, b0: number, bLen: number): number {
  return Math.max(0, Math.max(a0, b0) - Math.min(a0 + aLen, b0 + bLen));
}

/**
 * The item to move to from `from` going `dir`: the nearest one whose centre lies that way, strongly preferring items
 * in line with it (overlapping it on the other axis). -1 when there is none. With `wrap`, it comes round from the far
 * side instead (simple lists: down on the last item goes back to the first).
 */
export function pickNext(from: Rect, items: readonly Rect[], dir: NavDir, wrap = false): number {
  const horiz = dir === 'left' || dir === 'right';
  const sign = dir === 'right' || dir === 'down' ? 1 : -1;
  const fcx = from.x + from.w / 2;
  const fcy = from.y + from.h / 2;
  let best = -1;
  let bestScore = Infinity;
  items.forEach((r, i) => {
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const ahead = horiz ? (cx - fcx) * sign : (cy - fcy) * sign;
    if (ahead <= 1) return;
    // How far until the item starts, along the direction (negative when they overlap).
    const edge = horiz
      ? (sign > 0 ? r.x - (from.x + from.w) : from.x - (r.x + r.w))
      : (sign > 0 ? r.y - (from.y + from.h) : from.y - (r.y + r.h));
    const gap = horiz ? spanGap(from.y, from.h, r.y, r.h) : spanGap(from.x, from.w, r.x, r.w);
    const offset = horiz ? Math.abs(cy - fcy) : Math.abs(cx - fcx);
    const score = Math.max(0, edge) + ahead * 0.05 + gap * 3 + offset * 0.1;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  if (best >= 0 || !wrap) return best;
  // Wrap: the item furthest the other way, in line with this one if possible.
  bestScore = Infinity;
  items.forEach((r, i) => {
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const behind = horiz ? (fcx - cx) * sign : (fcy - cy) * sign;
    if (behind <= 1) return;
    const gap = horiz ? spanGap(from.y, from.h, r.y, r.h) : spanGap(from.x, from.w, r.x, r.w);
    const score = -behind + gap * 3;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** A held direction moves once at once, then repeats after a pause (like a held key). */
export class Repeat {
  private held: NavDir | null = null;
  private t = 0;

  constructor(readonly first = 0.38, readonly every = 0.11) {}

  /** `dir` held this frame (null: none); returns the direction to move now, if any. */
  step(dir: NavDir | null, dt: number): NavDir | null {
    if (dir !== this.held) {
      this.held = dir;
      this.t = this.first;
      return dir;
    }
    if (dir === null) return null;
    this.t -= dt;
    if (this.t > 0) return null;
    this.t += this.every;
    return dir;
  }
}
