// Every boss, fought headlessly: it wakes, uses its moveset, hurts the player, stays in its arena, enrages at half
// HP, dies, and the level can then be won (special pickup for bosses 1-13, portal for 14-15).
import { describe, expect, it } from 'vitest';
import { BOSS_DEATH, BOSS_DEFS, brainOf, damageBoss, flameBoss } from './boss';
import { bodyCells } from './bossKit';
import { breakBrick } from './bombs';
import { damageRobot } from './combat';
import { BOSSES } from './levels';
import { defaultProgress, loadoutOf } from './progress';
import { createLevel, step } from './sim';
import { STEP, Tile } from './types';
import type { World } from './world';

const home = { x: 0, y: 0 };
/** While fighting, the passive test cadet is held at its spot (knockback could carry it out of the boss's reach). */
let pin = true;

function setup(level: number): World {
  const w = createLevel(level, loadoutOf(defaultProgress()));
  pin = true;
  const b = w.boss!;
  // Stand in the arena, a few tiles left of the boss, on a floor cell; tough enough to watch the whole moveset.
  const y = 6;
  let x = Math.max(b.minX, Math.round(b.x) - 5);
  while (w.tiles[y * w.W + x] !== Tile.Floor && x > 1) x--;
  w.player.x = x;
  w.player.y = y;
  w.player.maxHp = w.player.hp = 1e9;
  home.x = x;
  home.y = y;
  return w;
}

function run(w: World, seconds: number, onStep?: () => void): { hurt: number; used: Set<string> } {
  const used = new Set<string>();
  let hurt = 0;
  for (let t = 0; t < seconds; t += STEP) {
    // Keep the arena "on screen" so AI stays awake.
    w.viewX0 = Math.max(0, w.boss!.minX - 6);
    w.viewX1 = w.W;
    // A passive test cadet can't dodge the level's asteroids (a direct hit kills: owner).
    if (w.hazards.asteroids) w.hazards.asteroids.next = 1e9;
    // ...nor swim to air bubbles (later water levels have a small tank).
    if (w.hazards.water) w.hazards.water.left = w.hazards.water.total;
    step(w);
    for (const e of w.events) {
      if (e.e === 'playerHurt') hurt++;
      // The redesigned bosses' moves (bossBrains.ts) are their bossFx events; one-shot attacks kill outright.
      if (e.e === 'bossFx') used.add(e.what);
      if (e.e === 'playerDie' || (e.e === 'playerHurt' && w.player.dead)) hurt++;
    }
    if (w.player.dead) {
      w.player.dead = false;
      w.player.deadT = 0;
      w.player.deathCause = '';
    }
    // Percent-of-max-HP hazards (asteroids) would still wear down a huge HP pool: keep the test cadet topped up.
    w.player.hp = w.player.maxHp;
    // A passive test cadet: knockback may not shove it into flickering quantum cells (instant death).
    // ...nor onto a train track (a train is instant death too).
    const onTrack = w.hazards.trains?.tracks.some((t) => t.next < 1e8 && Math.abs(w.player.y - t.row) < 0.7);
    if (pin || onTrack || w.tiles[Math.round(w.player.y) * w.W + Math.round(w.player.x)] === Tile.Quantum) {
      w.player.x = home.x;
      w.player.y = home.y;
    }
    w.events.length = 0;
    for (const [k, v] of Object.entries(w.boss!.cds)) if (v > 0) used.add(k);
    onStep?.();
    if (w.status !== 'play') break;
  }
  return { hurt, used };
}

describe('bosses', () => {
  for (const [i, def] of BOSSES.entries()) {
    const level = (i + 1) * 10;
    it(`${level} ${def.name}: fights, enrages, dies, level completes`, () => {
      const w = setup(level);
      const b = w.boss!;
      expect(b.kind).toBe(def.kind);
      const start = { x: b.x, y: b.y };
      let moved = 0;
      let outOfArena = 0;
      const watch = () => {
        moved = Math.max(moved, Math.abs(b.x - start.x) + Math.abs(b.y - start.y));
        if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.hp)) throw new Error(`NaN boss state at t=${w.time}`);
        // Bosses roam near their arena and dashes run the full outlined lane (owner), but never off the map.
        if (b.x < 1.5 - 0.01 || b.x > w.W - 2.5 + 0.01 || b.y < 1.5 - 0.01 || b.y > w.H - 2.5 + 0.01) outOfArena++;
      };

      // Phase 1.
      const p1 = run(w, 60, watch);
      expect(b.awake).toBe(true);
      expect(moved, 'boss never moved').toBeGreaterThan(0.5);
      expect(p1.hurt, 'boss never hurt the player').toBeGreaterThan(0);
      if (brainOf(def.kind)) {
        // Its own moves: at least two kinds of them in a minute.
        const moves = [...p1.used].filter((k) => !k.includes(':') && k !== 'step');
        // (The Flicker's bolts now fly through the walls near it, so the passive cadet takes them all: none to recall.)
        expect(moves.length, `phase-1 moves: ${moves.join(',')}`).toBeGreaterThanOrEqual(def.kind === 'flicker' ? 1 : 2);
      } else {
        const base = BOSS_DEFS[def.kind].attacks.map((a) => a.a);
        const seen = base.filter((a) => [...p1.used].some((k) => k.startsWith(a)));
        expect(seen.length, `phase-1 attacks used: ${[...p1.used].join(',')}`).toBeGreaterThanOrEqual(Math.min(2, base.length));
      }

      // Enrage at half HP (wait for a hittable moment: bosses phase / teleport).
      // Damage through the real path, waiting out moments when the boss can't be hit (phasing, teleporting).
      // The later bosses (owner, 2026-12-18) are fought their own way: weak spots and pillars first (through flames on
      // their cells), the Hydra's three bots once it has split, the void bots of the Void Reaper's spirit realm.
      const hitTo = (hp: number) => {
        for (let k = 0; k < 8000 && b.hp > hp && !b.dead; k++) {
          const pt = b.parts?.find((q) => q.guard && !q.dead);
          if (b.realm) {
            for (const r of w.robots) if (r.state !== 'dying') damageRobot(w, r, 1e9);
            run(w, STEP);
          } else if (pt && b.visible && !b.invulnerable) flameBoss(w, [{ x: Math.round(pt.x), y: Math.round(pt.y) }], 1e9, 'blast');
          else if (b.bodies) {
            const q = b.bodies.find((o) => !o.dead)!;
            flameBoss(w, bodyCells(q), Math.min(q.hp, b.hp - hp), 'blast');
            run(w, STEP);
          } else if (!b.invulnerable && b.visible) damageBoss(w, b.hp - hp);
          else run(w, STEP);
        }
      };
      hitTo(Math.floor(b.maxHp / 2) - 1);
      expect(b.enraged).toBe(true);
      const p2 = run(w, 45, watch);
      expect(p2.hurt).toBeGreaterThan(0);
      expect(outOfArena, 'boss left its arena').toBe(0);

      // Kill it; from here on the cadet walks to the drop / portal.
      pin = false;
      hitTo(-1);
      expect(b.dead, `status ${w.status} ${w.player.deathCause}`).toBe(true);
      // (Back from the Void Reaper's realm everything holds still a moment: owner, 2026-12-19.)
      if (w.pauseT) run(w, w.pauseT + STEP / 2);
      // Its death plays out first (owner, 2026-12-18: at least 3 s); only then do the scraps and special drop, and
      // the portal can't open before.
      expect(w.pickups.some((p) => p.kind === 'special' || p.kind === 'goldBig')).toBe(false);
      for (const r of w.robots) if (r.state !== 'dying') damageRobot(w, r, 1e9);
      run(w, BOSS_DEATH - 0.5);
      expect(w.pickups.some((p) => p.kind === 'special' || p.kind === 'goldBig')).toBe(false);
      expect(w.portal.open).toBe(false);
      run(w, 0.6);
      // Walking to the drop and the portal: no more trains (the drop may lie on a track).
      if (w.hazards.trains) {
        w.hazards.trains.list = [];
        for (const t of w.hazards.trains.tracks) t.next = 1e9;
      }
      if (def.reward) {
        const pk = w.pickups.find((p) => p.kind === 'special');
        expect(pk, 'special drop').toBeTruthy();
        // Grab the special: unlocked, but the level still ends through the portal (owner).
        w.player.x = pk!.x;
        w.player.y = pk!.y;
        w.player.mvx = w.player.mvy = w.player.kbLeft = 0;
        run(w, 1);
        expect(w.rewardTaken, `special taken (status ${w.status} ${w.player.deathCause} p=${w.player.x.toFixed(1)},${w.player.y.toFixed(1)} pk=${pk!.x},${pk!.y})`).toBe(true);
        expect(w.status).toBe('play');
      } else {
        expect(w.pickups.some((p) => p.kind === 'goldBig')).toBe(true);
      }
      for (const r of w.robots) if (r.state !== 'dying') damageRobot(w, r, 1e9);
      run(w, 2);
      if (!w.portal.revealed) breakBrick(w, w.portal.x, w.portal.y);
      run(w, 0.5);
      expect(w.portal.open).toBe(true);
      w.player.x = w.portal.x;
      w.player.y = w.portal.y;
      w.player.mvx = w.player.mvy = w.player.kbLeft = 0;
      run(w, 4);
      expect(w.status, `died: ${w.player.deathCause}`).toBe('won');
    });
  }
});
