import { describe, expect, it } from 'vitest';
import { defaultProgress, loadoutOf } from './progress';
import { createLevel, step } from './sim';
import { Tile } from './types';
import { NO_INPUT } from './world';

describe('your own bombs never hurt you separately (owner, 2026-12-29: "under any circumstances")', () => {
  it('a line going off in your face is one hit: any length, range, end lit first, echoing or not', () => {
    const bad: string[] = [];
    for (const echo of [false, true]) for (const n of [2, 4, 6, 11]) for (const range of [3, 5, 13]) for (const lit of [0, n - 1]) {
      const lo = loadoutOf(defaultProgress());
      if (echo) lo.specials = { bomb: 'echo' };
      const w = createLevel(20, lo);
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = y === 5 ? Tile.Floor : Tile.Hard;
      w.robots = [];
      Object.assign(w.player, { x: 1, y: 5, hp: 1e6, maxHp: 1e6 });
      for (let k = 0; k < n; k++) w.bombs.push({
        id: 900 + k, x: 2 + k, y: 5, fuse: k === lit ? 0.05 : 9, maxFuse: 9, kind: 'normal', golden: false, range, damage: 20, owner: 'player', by: 0,
        slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0,
      });
      let hits = 0;
      for (let i = 0; i < 240; i++) {
        step(w, NO_INPUT);
        hits += w.events.filter((e) => e.e === 'playerHurt').length;
        w.events.length = 0;
      }
      expect(w.bombs.length).toBe(0);
      if (hits !== 1) bad.push(`${n} bombs, range ${range}, lit ${lit}, echo ${echo}: ${hits} hits`);
    }
    expect(bad).toEqual([]);
  });
});
