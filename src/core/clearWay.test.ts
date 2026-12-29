import { describe, expect, it } from 'vitest';
import { hurtsOnWay } from './clearWay';
import { levelInfo } from './levels';
import { createLevel, step } from './sim';
import { defaultProgress, loadoutOf } from './progress';
import { Tile } from './types';
import { type GameEvent, NO_INPUT, type World } from './world';

/** An open level, its portal found at (30, 8), the cadet at (5, 8), one robot left far off (alive until `clear`). */
const open = (): World => {
  const w = createLevel(1, loadoutOf(defaultProgress()));
  for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
  w.hidden.fill(0);
  w.robots = w.robots.slice(0, 1);
  Object.assign(w.robots[0]!, { x: 38, y: 1, hp: 1e9, stun: 1e9 });
  Object.assign(w.portal, { x: 30, y: 8, revealed: true });
  w.player.x = 5;
  w.player.y = 8;
  return w;
};
const at = (w: World, x: number, y: number) => y * w.W + x;
const beam = (w: World, x: number, y0 = 1, y1 = w.H - 2) => {
  const h = w.hazards;
  h.beamCells ??= new Uint8Array(w.W * w.H);
  w.tiles[at(w, x, y0)] = w.tiles[at(w, x, y1)] = Tile.Emitter;
  for (let y = y0 + 1; y < y1; y++) h.beamCells[at(w, x, y)] = 1;
  h.beams.push({ x0: x, y0, x1: x, y1 });
};
const band = (w: World, x: number) => {
  const t = (w.hazards.toxic ??= new Uint8Array(w.W * w.H));
  for (let y = 1; y < w.H - 1; y++) t[at(w, x, y)] = 1;
};
const run = (w: World, seconds: number): GameEvent[] => {
  const ev: GameEvent[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    step(w, NO_INPUT);
    ev.push(...w.events);
    w.events.length = 0;
  }
  return ev;
};
const beams = (w: World) => w.hazards.beams.map((b) => b.x0);

describe('the way to the portal once every robot is gone (owner, 2026-12-29)', () => {
  it('a beam that can\'t be walked round goes out only when the last robot does, and only those on the way', () => {
    const w = open();
    beam(w, 12);
    // Behind the cadet, and one with a way round it.
    beam(w, 3);
    beam(w, 20, 4, 12);
    run(w, 1);
    expect(beams(w)).toEqual([12, 3, 20]);
    w.robots = [];
    const ev = run(w, 0.1);
    expect(beams(w)).toEqual([3, 20]);
    expect(ev.filter((e) => e.e === 'clearWay')).toHaveLength(1);
    expect(w.hazards.beamCells![at(w, 12, 8)]).toBe(0);
    expect(w.hazards.beamCells![at(w, 3, 8)]).toBe(1);
    expect(w.hazards.beamCells![at(w, 20, 8)]).toBe(1);
    expect(hurtsOnWay(w, at(w, 5, 8), at(w, 30, 8))).toEqual([]);
  });

  it('a band of sludge opens three cells wide, the rest of it stays', () => {
    const w = open();
    band(w, 12);
    w.robots = [];
    run(w, 0.1);
    const wet = Array.from({ length: w.H }, (_, y) => y).filter((y) => w.hazards.toxic![at(w, 12, y)]);
    expect(wet).toHaveLength(w.H - 2 - 3);
    expect(wet).not.toContain(8);
  });

  it('bricks in the only dry way are a way (there is a bomb for them), steel is not', () => {
    const w = open();
    band(w, 12);
    w.hazards.toxic![at(w, 12, 2)] = 0;
    w.tiles[at(w, 12, 2)] = Tile.Soft;
    w.robots = [];
    expect(run(w, 0.1).some((e) => e.e === 'clearWay')).toBe(false);
    w.tiles[at(w, 12, 2)] = Tile.Hard;
    expect(run(w, 1).some((e) => e.e === 'clearWay')).toBe(true);
  });

  it('back across a beam later, looking for the portal: that one goes too; standing in one by choice switches nothing off', () => {
    const w = open();
    beam(w, 3);
    w.robots = [];
    run(w, 1);
    expect(beams(w)).toEqual([3]);
    w.player.x = 3;
    run(w, 1);
    expect(beams(w)).toEqual([3]);
    w.player.x = 2;
    run(w, 1);
    expect(beams(w)).toEqual([]);
  });

  it('a broken cursed portal: nothing more goes, so the void bots keep their level', () => {
    const w = open();
    w.robots = [];
    run(w, 0.1);
    beam(w, 12);
    w.curse = { broken: true, spawnLeft: 0, spawnT: 0 } as unknown as World['curse'];
    w.portal.open = false;
    run(w, 2);
    expect(beams(w)).toEqual([12]);
  });

  it('every laser and toxic level: from the start the portal can be reached unhurt once the robots are gone', () => {
    let opened = 0;
    for (let l = 1; l <= 150; l++) {
      const info = levelInfo(l);
      if ((info.type !== 'laser' && info.type !== 'toxic') || info.boss) continue;
      const w = createLevel(l, loadoutOf(defaultProgress()));
      const from = at(w, w.player.x, w.player.y);
      const to = at(w, w.portal.x, w.portal.y);
      const before = hurtsOnWay(w, from, to);
      expect(before, `level ${l}`).not.toBeNull();
      w.robots = [];
      step(w, NO_INPUT);
      expect(hurtsOnWay(w, from, to), `level ${l}`).toEqual([]);
      if (before!.length) opened++;
      expect(w.events.some((e) => e.e === 'clearWay'), `level ${l}`).toBe(before!.length > 0);
    }
    expect(opened).toBeGreaterThan(5);
  }, 60_000); // generates some thirty levels
});
