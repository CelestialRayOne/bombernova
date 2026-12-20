// Owner's round of 2026-12-20: robots, bosses and the rules behind them.
import { describe, expect, it } from 'vitest';
import { defaultProgress, loadoutOf } from './progress';
import { makeRobot, MELEE_COOLDOWN, updateRobots } from './robots';
import { createLevel } from './sim';
import { Tile } from './types';
import type { World } from './world';

const load = loadoutOf(defaultProgress());

function open(level = 5): World {
  const w = createLevel(level, load);
  for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
  w.robots = [];
  w.player.hp = w.player.maxHp = 1e9;
  w.viewX0 = 0;
  w.viewX1 = w.W;
  return w;
}

describe('melee bots (owner, 2026-12-20: "they need to stand still and keep attacking if they\'re in range")', () => {
  it('a bot in reach of the cadet stays where it is between swings, and swings again', () => {
    for (const kind of ['walker', 'hunter', 'charger', 'phantom'] as const) {
      const w = open();
      w.player.x = 8;
      w.player.y = 5;
      // Half a cell off the cadet, coming at it from the left (mid-step, where a walking bot swings).
      const r = makeRobot(w, kind, 7.4, 5, false);
      r.tx = 8;
      r.awake = true;
      r.cooldown = 99;
      r.meleeCd = 0;
      r.dir = 1;
      w.robots = [r];
      let swings = 0;
      let wasAttack = false;
      const spots = new Set<string>();
      const dt = 1 / 60;
      for (let t = 0; t < MELEE_COOLDOWN * 5; t += dt) {
        updateRobots(w, dt);
        const attack = r.state === 'attack';
        if (attack && !wasAttack) swings++;
        wasAttack = attack;
        spots.add(`${r.x.toFixed(4)},${r.y.toFixed(4)}`);
      }
      expect(spots.size, `${kind} moved between swings`).toBe(1);
      expect(swings, kind).toBeGreaterThanOrEqual(3);
    }
  });

  it('it walks on once the cadet is out of its reach', () => {
    const w = open();
    w.player.x = 8;
    w.player.y = 5;
    const r = makeRobot(w, 'walker', 7.4, 5, false);
    r.tx = 8;
    r.awake = true;
    r.cooldown = 99;
    r.dir = 1;
    w.robots = [r];
    for (let t = 0; t < 2 && !r.hold; t += 1 / 60) updateRobots(w, 1 / 60);
    expect(r.hold).toBe(true);
    w.player.x = 13;
    const x0 = r.x;
    for (let t = 0; t < 0.5; t += 1 / 60) updateRobots(w, 1 / 60);
    expect(r.hold).toBeUndefined();
    expect(r.x).toBeGreaterThan(x0);
  });
});
