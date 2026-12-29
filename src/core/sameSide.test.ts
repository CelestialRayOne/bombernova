import { describe, expect, it } from 'vitest';
import { explode } from './bombs';
import { defaultProgress, loadoutOf } from './progress';
import { createLevel, step } from './sim';
import { Tile } from './types';
import { type Bomb, NO_INPUT, type World } from './world';

/** An empty level, one robot on (x, y) that stands where it is put. */
function open(x: number, y: number, echo = false) {
  const lo = loadoutOf(defaultProgress());
  if (echo) lo.specials = { bomb: 'echo' };
  const w = createLevel(1, lo);
  for (let j = 1; j < w.H - 1; j++) for (let i = 1; i < w.W - 1; i++) w.tiles[j * w.W + i] = Tile.Floor;
  Object.assign(w.player, { x: 1, y: 1, hp: 1e6, maxHp: 1e6 });
  w.robots = w.robots.slice(0, 1);
  const r = w.robots[0]!;
  Object.assign(r, { kind: 'walker', x, y, tx: x, ty: y, hp: 1e6, maxHp: 1e6, speed: 0 });
  return { w, r };
}
const bomb = (w: World, x: number, y: number, over: Partial<Bomb> = {}): Bomb => ({
  id: w.nextId++, x, y, fuse: 9, maxFuse: 9, kind: 'normal', golden: false, range: 6, damage: 10, owner: 'player', by: 0,
  slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0, ...over,
});
/** Runs `s` seconds with the robot held on (x, y); how often it was hurt. */
const hold = (w: World, r: World['robots'][number], s: number, x: number, y: number) => {
  let n = 0;
  for (let i = 0; i < Math.round(s * 60); i++) {
    Object.assign(r, { x, y, tx: x, ty: y });
    step(w, NO_INPUT);
    n += w.events.filter((e) => e.e === 'robotHurt').length;
    w.events.length = 0;
  }
  return n;
};

describe("one cadet's bombs only add up from different sides (owner, 2026-12-29)", () => {
  it('a robot hurt by one bomb of a row steps along into the flames beside it unhurt, whichever end was lit', () => {
    for (const lit of [3, 6, 9]) for (const way of [-1, 1]) {
      const { w, r } = open(6, 8);
      for (let x = 3; x <= 9; x++) w.bombs.push(bomb(w, x, 5, x === lit ? { fuse: 0.01 } : {}));
      let n = 0;
      for (let i = 0; i < 60; i++) n += hold(w, r, 1 / 60, 6 + way * Math.min(3, Math.floor(i / 6)), 8);
      expect(w.bombs.length).toBe(0);
      expect(n, `lit ${lit}, way ${way}`).toBe(1);
    }
  });

  it('bombs on different sides each hurt it, together or as it walks from one into the other', () => {
    const { w, r } = open(6, 8);
    for (const [x, y] of [[6, 5], [6, 11], [3, 8], [9, 8]] as const) w.bombs.push(bomb(w, x, y, { fuse: 0.01 }));
    expect(hold(w, r, 0.3, 6, 8)).toBe(4);
    const b = open(6, 8);
    b.w.bombs.push(bomb(b.w, 6, 5, { fuse: 0.01 }), bomb(b.w, 3, 9, { fuse: 0.01 }));
    expect(hold(b.w, b.r, 0.1, 6, 8)).toBe(1);
    expect(hold(b.w, b.r, 0.1, 6, 9)).toBe(1);
  });

  it("another cadet's bomb, a bomb's echo and a later bomb hurt it from the same side", () => {
    const { w, r } = open(6, 8);
    explode(w, bomb(w, 6, 5));
    Object.assign(r, { x: 7 });
    explode(w, bomb(w, 7, 5, { by: 1 }));
    expect(1e6 - r.hp).toBe(20);
    const e = open(6, 8, true);
    e.w.bombs.push(bomb(e.w, 6, 5, { fuse: 0.01 }));
    expect(hold(e.w, e.r, 0.6, 6, 8)).toBe(2);
    const l = open(6, 8);
    l.w.bombs.push(bomb(l.w, 6, 5, { fuse: 0.01, range: 4 }), bomb(l.w, 11, 5, { fuse: 0.5 }));
    expect(hold(l.w, l.r, 0.45, 6, 8)).toBe(1);
    expect(hold(l.w, l.r, 0.3, 11, 8)).toBe(1);
  });
});
