// Downed cadets (owner, 2026-12-16): in co-op and Survival a cadet whose HP runs out goes down instead of dying, as long
// as a teammate is still up. Downed, its wreck sits there powered down: it can't move or crawl, and nothing hurts it
// or goes after it (it counts as dead for everything else). A teammate who stays by it for 5 seconds brings it back
// (Borderlands style). In the campaign a downed cadet bleeds out after 10 seconds, every time; in Survival it never
// does. The level is lost when everyone is down. Battle has no downed state.
import { nearestCell, playerBlocked } from './physics';
import type { Player, World } from './world';

/** Seconds a teammate stays by a downed cadet to bring it back (owner). */
export const REVIVE_TIME = 5;
/** Seconds until a downed cadet bleeds out in the campaign (owner: always 10, it never gets shorter). */
export const BLEED_OUT = 10;
/** How close a teammate must be (tiles, centre to centre; choice: the 8 cells around it count). */
export const REVIVE_RANGE = 1.6;
/** Share of max HP a revived cadet comes back with (choice). */
export const REVIVE_HP = 0.4;
/** Seconds a revived cadet can't be hurt while it gets its bearings (choice). */
export const REVIVE_SAFE = 1.5;
/** Share of a full oxygen tank a cadet that drowned comes back with (choice: a few seconds to find air). */
export const REVIVE_AIR = 0.3;

/** The cadet is down, waiting for a teammate. */
export function isDowned(p: Player): boolean {
  return p.downed === true;
}

/** Up and playing: not down, not dead, not through the portal. */
export function isUp(p: Player): boolean {
  return !p.dead && !p.won;
}

/** A cadet at 0 HP goes down instead of dying: co-op and Survival, while a teammate is still up. */
export function canGoDown(w: World, p: Player): boolean {
  return (w.mode === 'coop' || w.mode === 'survival') && w.players.some((q) => q !== p && isUp(q));
}

/** Puts a cadet down (it is already marked dead, with its cause and kind, by killPlayer). */
export function goDown(w: World, p: Player): void {
  p.downed = true;
  p.downT = 0;
  p.revive = 0;
  p.bleed = w.mode === 'survival' ? Infinity : BLEED_OUT;
  w.events.push({ e: 'playerDown', cause: p.deathCause, kind: p.deathKind ?? 'kinetic', pid: p.id });
}

/**
 * A downed cadet's step: a teammate standing by fills the revive (and holds the bleed-out timer, Borderlands style);
 * with nobody there the revive drains back as fast as it filled (choice: a quick dodge doesn't throw it all away)
 * and the bleed-out timer runs.
 */
export function updateDowned(w: World, p: Player, dt: number): void {
  p.downT = (p.downT ?? 0) + dt;
  const helped = w.players.some((q) => q !== p && isUp(q) && Math.hypot(q.x - p.x, q.y - p.y) <= REVIVE_RANGE);
  if (helped) {
    p.revive = (p.revive ?? 0) + dt;
    if (p.revive >= REVIVE_TIME) revivePlayer(w, p);
    return;
  }
  p.revive = Math.max(0, (p.revive ?? 0) - dt);
  p.bleed = (p.bleed ?? BLEED_OUT) - dt;
  if (p.bleed <= 0) bleedOut(w, p);
}

/** Back on its feet: some HP, a moment of safety, air if it drowned, and out of anything that closed over it. */
export function revivePlayer(w: World, p: Player): void {
  p.dead = false;
  p.downed = false;
  p.revive = 0;
  p.deadT = 0;
  p.hp = Math.max(1, Math.round(p.maxHp * REVIVE_HP));
  p.safeT = REVIVE_SAFE;
  p.flash = 0;
  p.kbLeft = 0;
  p.moving = false;
  const water = w.hazards.water;
  if (water) {
    const air = water.total * REVIVE_AIR;
    if (p.id === 0) water.left = Math.max(water.left, air);
    else p.oxygen = Math.max(p.oxygen ?? 0, air);
  }
  const cx = Math.round(p.x);
  const cy = Math.round(p.y);
  if (playerBlocked(w, cx, cy, p)) {
    const spot = nearestCell(w, cx, cy, (x, y) => !playerBlocked(w, x, y, p));
    if (spot) {
      p.x = spot[0];
      p.y = spot[1];
    }
  }
  p.x = Math.round(p.x);
  p.y = Math.round(p.y);
  w.events.push({ e: 'playerRevive', pid: p.id, x: p.x, y: p.y });
}

/** The wreck gives out: the death it went down with plays now. */
export function bleedOut(w: World, p: Player): void {
  p.downed = false;
  p.deadT = 0;
  w.events.push({ e: 'playerDie', cause: p.deathCause, kind: p.deathKind ?? 'kinetic', pid: p.id, fromWreck: true });
}

/** Nobody left up (and nobody through the portal): every wreck gives out, and the level is lost. */
export function checkAllDown(w: World): void {
  if (!w.players.some((p) => p.downed) || w.players.some((p) => !p.dead)) return;
  for (const p of w.players) if (p.downed) bleedOut(w, p);
}
