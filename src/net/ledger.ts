// Sounds and effects once each, though rolling back plays frames again. An event is shown the first time a frame
// makes it; the same event from the same frame played again is the one already shown, and so is one a frame or two
// either side (the frame a remote player's bomb lands on moves when its input turns out late). One shown from a guess
// that turned out wrong stays shown (it can't be unplayed); what is drawn from the game's state corrects itself.
import type { GameEvent } from '../core/world';

/** How far either side of its frame an event still counts as the one already shown. */
const SHIFT = 2;
/** Frames remembered (more than any roll back). */
const KEEP = 90;

/** An event shown, and the frame whose event it stands for now (-1: none, since that frame was played again). */
interface Shown {
  key: string;
  owner: number;
}

export class EventLedger {
  private shown = new Map<number, Shown[]>();
  /** The newest frame ever played, and the last one played (a roll back goes back from there). */
  private newest = -1;
  private last = -1;

  /** The events of frame `f` (just played, maybe again) that are new to the screen. */
  present(f: number, events: readonly GameEvent[]): GameEvent[] {
    const again = f <= this.newest;
    const back = f <= this.last;
    this.last = f;
    this.newest = Math.max(this.newest, f);
    if (!again) {
      if (events.length) this.shown.set(f, events.map((e) => ({ key: keyOf(e), owner: f })));
      this.prune();
      return [...events];
    }
    // A roll back starts here: everything shown for this frame on is up for grabs (an event may now come a frame
    // earlier or later). Then each event claims a match (its own frame first, then the nearest), or it is new.
    if (back) for (const [g, list] of this.shown) if (g >= f - SHIFT) for (const s of list) if (s.owner >= f) s.owner = -1;
    const out: GameEvent[] = [];
    for (const e of events) {
      const key = keyOf(e);
      const claim = this.claim(f, key, 0) ?? (shiftable(e) ? this.near(f, key) : null);
      if (claim) {
        claim.owner = f;
        continue;
      }
      out.push(e);
      const list = this.shown.get(f) ?? [];
      list.push({ key, owner: f });
      this.shown.set(f, list);
    }
    return out;
  }

  private claim(f: number, key: string, d: number): Shown | null {
    for (const s of this.shown.get(f + d) ?? []) if (s.owner === -1 && s.key === key) return s;
    return null;
  }

  private near(f: number, key: string): Shown | null {
    for (let d = 1; d <= SHIFT; d++) {
      const hit = this.claim(f, key, -d) ?? this.claim(f, key, d);
      if (hit) return hit;
    }
    return null;
  }

  /** Forget everything. */
  clear(): void {
    this.shown.clear();
    this.newest = -1;
    this.last = -1;
  }

  private prune(): void {
    for (const k of this.shown.keys()) if (k < this.newest - KEEP) this.shown.delete(k);
  }
}

function keyOf(e: GameEvent): string {
  return JSON.stringify(e);
}

/**
 * Only an event that says where or who (a bomb on a cell, a robot by id) can be the same one moved a frame: a
 * footstep, say, is just another footstep.
 */
function shiftable(e: GameEvent): boolean {
  return Object.keys(e).length > 1;
}
