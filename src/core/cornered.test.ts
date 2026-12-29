import { describe, expect, it } from 'vitest';
import { createBattle } from './battle';
import { defaultProgress, loadoutOf } from './progress';
import { Rng } from './rng';
import { createLevel, step } from './sim';
import { Tile } from './types';
import { type Bomb, NO_INPUT, type RobotAi, type World } from './world';

const bomb = (w: World, x: number, y: number, over: Partial<Bomb> = {}): Bomb => ({
  id: w.nextId++, x, y, fuse: 3, maxFuse: 3, kind: 'normal', golden: false, range: 9, damage: 1, owner: 'player', by: 0,
  slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0, ...over,
});

/** One walker in a level walled up but for `floor`, the cadet far off and out of its sight. */
function level(ai: RobotAi, seed: number, floor: (x: number, y: number) => boolean) {
  const w = createLevel(1, loadoutOf(defaultProgress()));
  w.rng = new Rng(seed * 31);
  for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = floor(x, y) ? Tile.Floor : Tile.Hard;
  w.robots = w.robots.slice(0, 1);
  const r = w.robots[0]!;
  Object.assign(r, { kind: 'walker', ai, x: 9, y: 5, tx: 9, ty: 5, dir: 3, wanderDir: 3, wanderT: 3, aggro: Infinity, hp: 1e6, maxHp: 1e6 });
  w.player.hp = w.player.maxHp = 1e6;
  return { w, r };
}
const go = (w: World, s: number, each: () => void = () => {}) => {
  for (let i = 0; i < Math.round(s * 60); i++) {
    w.viewX0 = 0;
    w.viewX1 = w.W;
    step(w, w.players.map(() => NO_INPUT));
    w.events.length = 0;
    each();
  }
};

describe('cornered, they still run (owner, 2026-12-29)', () => {
  it('a careful robot with no safe cell in reach keeps moving until the blast', () => {
    for (let seed = 1; seed <= 8; seed++) {
      // A dead-end corridor, the bomb at one end, the cadet at the other, and flames coming over all of it.
      const { w, r } = level('cautious', seed, (x, y) => y === 5 && x >= 5 && x <= 15);
      Object.assign(w.player, { x: 15, y: 5 });
      w.bombs.push(bomb(w, 5, 5, { range: 30 }));
      let still = 0;
      let worst = 0;
      let [px, py] = [r.x, r.y];
      go(w, 2.5, () => {
        still = r.x === px && r.y === py ? still + 1 : 0;
        worst = Math.max(worst, still);
        [px, py] = [r.x, r.y];
      });
      expect(worst, `seed ${seed}`).toBeLessThan(6);
    }
  });

  it('a careful robot runs for the way out even when it is too far to make it', () => {
    const { w, r } = level('cautious', 3, (x, y) => (y === 5 && x >= 3 && x <= 15) || (x === 15 && y === 4));
    Object.assign(w.player, { x: 3, y: 5 });
    w.bombs.push(bomb(w, 6, 5, { range: 20 }));
    go(w, 2.5);
    expect(r.x).toBeGreaterThan(10.5);
  });

  it('a robot with a bomb laid right on top of it walks off it: standing still, mid-step, between two bombs, beside the cadet', () => {
    for (const ai of ['chaser', 'flanker', 'cautious', 'dodger', 'drifter'] as const) {
      for (const at of [9, 8.7, 8.5, 8.3]) {
        for (const beside of [false, true]) {
          for (const line of [false, true]) {
            const { w, r } = level(ai, 5, (x, y) => x >= 3 && x <= 15 && y >= 3 && y <= 8);
            // On its way from (9, 5) to (8, 5).
            Object.assign(r, { x: at, tx: at === 9 ? 9 : 8 });
            const cx = Math.round(at);
            Object.assign(w.player, beside ? { x: cx, y: 5.6 } : { x: 3, y: 8 });
            w.bombs.push(bomb(w, cx, 5, { fuse: 9, maxFuse: 9 }));
            if (line) w.bombs.push(bomb(w, cx - 1, 5, { fuse: 9, maxFuse: 9 }), bomb(w, cx + 1, 5, { fuse: 9, maxFuse: 9 }));
            let off = false;
            go(w, 2.5, () => {
              off ||= Math.abs(r.x - cx) + Math.abs(r.y - 5) >= 0.9;
            });
            expect(off, `${ai} at ${at}${beside ? ', the cadet beside it' : ''}${line ? ', in a line' : ''}`).toBe(true);
          }
        }
      }
    }
  });

  it('a Battle bot that can not get away in time runs for it all the same, off a bomb laid on top of it too', () => {
    for (const lv of ['easy', 'normal', 'hard'] as const) {
      const w = createBattle({
        type: 'regular', escalating: false, powerups: 0, specials: 0, suddenDeath: false, teams: false,
        seats: [{ bot: null, team: 0 }, { bot: lv, team: 0 }], seed: 4242,
      });
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = y === 7 && x < 28 || x === 1 ? Tile.Floor : Tile.Hard;
      w.tiles[6 * w.W + 27] = Tile.Floor;
      Object.assign(w.players[0]!, { x: 1, y: 1 });
      const b = w.players[1]!;
      Object.assign(b, { x: 12, y: 7 });
      // Its only way out is 15 cells off, the flames there in 1.5 s; the bomb lies right under it.
      const m = bomb(w, 12, 7, { fuse: 1.5, range: 30 });
      w.bombs.push(m);
      b.passBombs.add(m.id);
      go(w, 1.3);
      expect(b.dead, lv).toBe(false);
      expect(Math.abs(b.x - 12), lv).toBeGreaterThan(2);
    }
  });
});
