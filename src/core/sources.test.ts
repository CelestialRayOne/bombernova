import { describe, expect, it } from 'vitest';
import { explode } from './bombs';
import { defaultProgress, loadoutOf } from './progress';
import { createLevel, step } from './sim';
import { Tile } from './types';
import { type Bomb, NO_INPUT, type World } from './world';

/** An empty level with the cadet on (5, 5). */
function open(): World {
  const w = createLevel(1, loadoutOf(defaultProgress()));
  for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
  w.robots = w.robots.slice(0, 1);
  Object.assign(w.robots[0]!, { x: 15, y: 15, tx: 15, ty: 15, awake: false, speed: 0 });
  Object.assign(w.player, { x: 5, y: 5, hp: 1e6, maxHp: 1e6 });
  return w;
}
/** Steps `s` seconds, the cadet put back on (x, y) each step; how many times it was hurt. */
function hits(w: World, s: number, x: number, y: number): number {
  let n = 0;
  for (let i = 0; i < Math.round(s * 60); i++) {
    Object.assign(w.player, { x, y });
    step(w, NO_INPUT);
    n += w.events.filter((e) => e.e === 'playerHurt').length;
    w.events.length = 0;
  }
  return n;
}
const beam = (w: World, x0: number, y0: number, x1: number, y1: number) => {
  w.hazards.beams.push({ x0, y0, x1, y1 });
  const cells = (w.hazards.beamCells ??= new Uint8Array(w.W * w.H));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x !== x0 || y !== y0) && (x !== x1 || y !== y1)) cells[y * w.W + x] = 1;
};

describe('different sources never wait for each other (owner, 2026-12-29)', () => {
  it('a second laser hurts at once; the same one again only after 0.5 s, stepped out of or not', () => {
    const w = open();
    beam(w, 5, 2, 5, 9);
    beam(w, 7, 2, 7, 9);
    expect(hits(w, 0.1, 5, 5)).toBe(1);
    expect(hits(w, 0.1, 7, 5)).toBe(1);
    expect(hits(w, 0.1, 5, 5)).toBe(0);
    expect(hits(w, 0.4, 5, 5)).toBe(1);
  });

  it('two lasers crossing on a cell both hurt', () => {
    const w = open();
    beam(w, 5, 2, 5, 9);
    beam(w, 2, 5, 9, 5);
    expect(hits(w, 0.1, 5, 5)).toBe(2);
  });

  it('two sludge pools are two sources, one pool is one however many of its cells you cross', () => {
    const w = open();
    const toxic = (w.hazards.toxic = new Uint8Array(w.W * w.H));
    for (const x of [4, 5, 7]) toxic[5 * w.W + x] = 1;
    expect(hits(w, 0.1, 4, 5)).toBe(1);
    expect(hits(w, 0.1, 5, 5)).toBe(0);
    expect(hits(w, 0.1, 7, 5)).toBe(1);
  });

  it("a boss's bomb hurts right after your own; two of your own in a row still hurt once", () => {
    const bomb = (w: World, over: Partial<Bomb>): Bomb => ({
      id: w.nextId++, x: 4, y: 5, fuse: 0, maxFuse: 2, kind: 'normal', golden: false, range: 3, damage: 10, owner: 'player', by: 0,
      slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0, ...over,
    });
    const pair = (over: Partial<Bomb>) => {
      const w = open();
      const hp = w.player.hp;
      explode(w, bomb(w, {}));
      Object.assign(w.player, { x: 5, y: 5 });
      explode(w, bomb(w, over));
      return hp - w.player.hp;
    };
    expect(pair({})).toBe(10);
    expect(pair({ owner: 'boss' })).toBe(20);
  });
});
