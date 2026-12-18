// Escalating hazards (owner, 2026-12-16): in Battle and Survival a special level type can stay at its simplest all
// round (Classic) or grow along the campaign's own progression, up to its hardest campaign version (Escalating): after
// 3 minutes in Battle, after 500 seconds in Survival. The arena starts as the type's simplest version (no gates across
// it; choice), and what can change while you play grows: belt and train speed, how often trains and meteors come and
// how big the meteors are, ice grip, how fast quantum walls switch, the oxygen tank; and the arena gains the black ice,
// quantum walls, beams, pads, pools and tracks of the levels they have reached (grow.ts; owner, 2026-12-18).
import { trainSpeed, waterTank } from './gen';
import { growHazards } from './grow';
import { TYPE_INTRO, typeIntensity } from './levels';
import type { LevelType } from './types';
import type { World } from './world';

/** A type's hardest campaign version (choice: the last regular level, 149). */
export const HARDEST_LEVEL = 149;

/**
 * Where a type's hazards start from, Classic and Escalating alike: its first campaign level (the simplest version).
 * Water starts at level 50, its first version with air bubbles (choice, 2026-12-17: a round or a run has no end, so
 * the tank needs somewhere to refill; the earlier versions only last because a campaign level does end).
 */
export function hazardStart(type: LevelType): number {
  return type === 'water' ? 50 : TYPE_INTRO[type];
}

/** Sets what can change of the type's hazards to campaign level `level`'s version of it. */
export function setHazardLevel(w: World, level: number): void {
  const lv = Math.max(1, Math.min(HARDEST_LEVEL, level));
  w.hazardLevel = lv;
  const I = typeIntensity(lv, w.info.type);
  const hz = w.hazards;
  if (hz.ice) {
    hz.ice.accel = 8.5 - 2.5 * I;
    hz.ice.decel = 3.8 - 1.2 * I;
  }
  if (hz.belt) hz.belt.speed = 1.1 + 0.9 * I;
  if (hz.quantum) {
    const period = 8 - 3 * I;
    for (const g of hz.quantum.groups) {
      if (Math.abs(g.period - period) < 1e-9) continue;
      // Keep each group at the same point of its cycle, so nothing switches early or late.
      const u = ((((w.time + g.phase) % g.period) + g.period) % g.period) / g.period;
      g.phase = u * period - w.time;
      g.period = period;
    }
  }
  if (hz.water) {
    const total = waterTank(lv, w.W);
    if (total !== hz.water.total) {
      hz.water.total = total;
      hz.water.left = Math.min(hz.water.left, total);
      for (const p of w.players) if (p.oxygen !== undefined) p.oxygen = Math.min(p.oxygen, total);
    }
  }
  if (hz.asteroids) hz.asteroids.interval = 6.5 - 2.5 * I;
  if (hz.trains) {
    const lo = 9 - 4 * I;
    hz.trains.interval = [lo, lo + 5];
    hz.trains.speed = trainSpeed(lv);
  }
}

/** Escalating: the hazards `k` of the way (0..1) from `from` to the hardest version. */
export function escalate(w: World, from: number, k: number): void {
  const lv = Math.round(from + (HARDEST_LEVEL - from) * Math.max(0, Math.min(1, k)));
  if (lv !== w.hazardLevel) setHazardLevel(w, lv);
  // And the arena gains what those levels have more of (owner, 2026-12-18): grow.ts.
  growHazards(w, from);
}
