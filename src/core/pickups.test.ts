// Power-ups never lie on top of one another (owner, 2026-12-18): a robot destroyed where one lies drops its own on the
// nearest free cell (Survival); on a belt each keeps a cell behind the one ahead and none is dropped onto a cell one is
// sliding onto; a train or a wall turning solid pushes one onto a free cell; a Battle cadet's power-ups never scatter
// onto a cell another one is sliding into.
import { describe, expect, it } from 'vitest';
import { createBattle } from './battle';
import { breakBrick } from './bombs';
import { killPlayer, killRobot, spawnPickup } from './combat';
import { levelType } from './levels';
import { applyPower, type PowerId } from './powers';
import { defaultProgress, loadoutOf } from './progress';
import { makeRobot } from './robots';
import { Rng } from './rng';
import { createLevel, step } from './sim';
import { createSurvival } from './survival';
import { DRY_MAX } from './survivalRules';
import { Tile } from './types';
import { NO_INPUT, type Pickup, type World } from './world';

const cellOf = (w: World, pk: Pickup) => Math.round(pk.y) * w.W + Math.round(pk.x);
const isPower = (pk: Pickup) => pk.kind !== 'gold' && pk.kind !== 'goldBig';
/** Every power-up on a cell of its own, and on open floor. */
function apart(w: World, note = ''): void {
  const seen = new Map<number, number>();
  for (const pk of w.pickups) {
    if (!isPower(pk)) continue;
    const i = cellOf(w, pk);
    // (Asserted only when wrong: this runs on every step of long tests.)
    if (seen.has(i)) expect.fail(`${note} power-ups ${seen.get(i)} and ${pk.id} on one cell (${i % w.W}, ${Math.floor(i / w.W)})`);
    if (w.tiles[i] !== Tile.Floor) expect.fail(`${note} power-up ${pk.id} not on open floor (tile ${w.tiles[i]})`);
    seen.set(i, pk.id);
  }
}
const run = (w: World, s: number, each?: () => void) => {
  for (let i = 0; i < Math.round(s * 60) && w.status === 'play'; i++) {
    step(w, w.players.map(() => NO_INPUT));
    each?.();
  }
};
const power = (w: World, x: number, y: number, what: PowerId = 'up_damage'): Pickup => {
  const pk = spawnPickup(w, 'power', x, y, 0);
  pk.power = what;
  pk.age = 5;
  return pk;
};
const survival = (seed: number, players = 1) => {
  const w = createSurvival({ type: 'regular', escalating: false, players, seed });
  w.survival!.portals = [];
  for (const p of w.players) p.safeT = 1e9;
  return w;
};
/** Open floor at (x, y) and the four cells around it, at least `far` steps from every cadet. */
function openSpot(w: World, far: number): [number, number] {
  for (let y = 2; y < w.H - 2; y++) {
    for (let x = 2; x < w.W - 2; x++) {
      const open = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => w.tiles[(y + dy!) * w.W + x + dx!] === Tile.Floor);
      if (open && w.players.every((p) => Math.abs(p.x - x) + Math.abs(p.y - y) > far)) return [x, y];
    }
  }
  throw new Error('no open spot');
}

describe('power-ups never overlap (owner, 2026-12-18)', () => {
  it('a robot destroyed where a power-up lies drops its own on the nearest free cell, hopping out of the wreck (Survival)', () => {
    const w = survival(7);
    const [x, y] = openSpot(w, 6);
    const old = power(w, x, y);
    // The next robot drops one for sure.
    w.survival!.dry = DRY_MAX;
    killRobot(w, makeRobot(w, 'walker', x, y, false));
    const dropped = w.pickups.filter((pk) => pk !== old);
    expect(dropped.length).toBe(1);
    apart(w);
    expect(Math.abs(dropped[0]!.x - x) + Math.abs(dropped[0]!.y - y)).toBe(1);
    expect([dropped[0]!.fromX, dropped[0]!.fromY]).toEqual([x, y]);
    // A free cell keeps its drop where the robot was, as before.
    const [x2, y2] = [x + 3, y];
    if (w.tiles[y2 * w.W + x2] === Tile.Floor) {
      w.survival!.dry = DRY_MAX;
      killRobot(w, makeRobot(w, 'walker', x2, y2, false));
      const own = w.pickups.find((pk) => pk.x === x2 && pk.y === y2);
      expect(own?.fromX).toBeUndefined();
    }
  });

  it('however many go down, on power-ups, side by side or inside bricks (phantoms), one to a cell, alone or four of you', () => {
    for (const players of [1, 4]) {
      const w = survival(20 + players, players);
      const rnd = new Rng(players);
      const floor: number[] = [];
      const bricks: number[] = [];
      for (let i = 0; i < w.tiles.length; i++) {
        if (w.tiles[i] === Tile.Floor) floor.push(i);
        else if (w.tiles[i] === Tile.Soft) bricks.push(i);
      }
      let onTop = 0;
      let inBrick = 0;
      for (let k = 0; k < 400; k++) {
        const lying = w.pickups.filter(isPower);
        const r = rnd.next();
        let i: number;
        if (r < 0.45 && lying.length) {
          i = cellOf(w, lying[rnd.int(0, lying.length - 1)]!);
          onTop++;
        } else if (r < 0.65) {
          i = bricks[rnd.int(0, bricks.length - 1)]!;
          if (w.tiles[i] === Tile.Soft) inBrick++;
        } else i = floor[rnd.int(0, floor.length - 1)]!;
        const x = i % w.W;
        const y = (i - x) / w.W;
        killRobot(w, makeRobot(w, w.tiles[i] === Tile.Soft ? 'phantom' : 'walker', x, y, false));
        apart(w, `${players} players, robot ${k}:`);
      }
      expect(onTop).toBeGreaterThan(100);
      expect(inBrick).toBeGreaterThan(40);
      expect(w.pickups.filter(isPower).length).toBeGreaterThan(players === 1 ? 150 : 300);
      // What the bricks hide comes out where nothing lies either (no drop went into a brick).
      for (const b of bricks) if (w.tiles[b] === Tile.Soft) breakBrick(w, b % w.W, Math.floor(b / w.W));
      apart(w, `${players} players, bricks broken:`);
    }
  });

  it('robots destroyed on a belt loop as power-ups ride it: none lands on a cell one is sliding onto, none closes up on another', () => {
    // Every level's belts are loops (none ends at a wall). The cadet starts off them and stands still: nothing is
    // picked up off a belt.
    const s = createSurvival({ type: 'conveyor', escalating: false, players: 1, seed: 11 });
    s.survival!.portals = [];
    for (const p of s.players) p.safeT = 1e9;
    const dirs = s.hazards.belt!.dirs;
    const loop: number[] = [];
    for (let i = 0; i < dirs.length; i++) if (dirs[i]! >= 0) loop.push(i);
    expect(loop.length).toBeGreaterThan(40);
    const rnd = new Rng(9);
    let dropped = 0;
    for (let k = 0; k < 60 * 40; k++) {
      if (k % 7 === 0) {
        const i = loop[rnd.int(0, loop.length - 1)]!;
        s.survival!.dry = DRY_MAX;
        const before = s.pickups.length;
        killRobot(s, makeRobot(s, 'walker', i % s.W, Math.floor(i / s.W), false));
        dropped += s.pickups.length - before;
      }
      step(s, s.players.map(() => NO_INPUT));
      apart(s, `step ${k}:`);
    }
    expect(dropped).toBeGreaterThan(200);
  });

  it('on a belt that ends at a wall, power-ups queue up a cell apart instead of piling onto its last cell', () => {
    const w = survival(3);
    const p = w.player;
    const y = p.y < w.H / 2 ? w.H - 3 : 2;
    for (let x = 2; x <= 9; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.tiles[y * w.W + 10] = Tile.Hard;
    const dirs = new Int8Array(w.W * w.H).fill(-1);
    for (let x = 2; x <= 9; x++) dirs[y * w.W + x] = 1;
    w.hazards.belt = { dirs, speed: 2.5 };
    power(w, 4, y);
    power(w, 2, y);
    run(w, 0.3, () => apart(w));
    // A third, less than a cell behind the second.
    power(w, 2, y);
    run(w, 6, () => apart(w));
    expect(w.pickups.map((pk) => pk.x).sort((a, b) => a - b)).toEqual([7, 8, 9]);
    // The one at the end taken, the queue moves up.
    w.pickups = w.pickups.filter((pk) => pk.x !== 9);
    run(w, 2, () => apart(w));
    expect(w.pickups.map((pk) => pk.x).sort((a, b) => a - b)).toEqual([8, 9]);
  });

  it('two belts feeding one cell: of two power-ups reaching it at the same moment, one goes on and the other waits', () => {
    const w = survival(5);
    const p = w.player;
    const y = p.y < w.H / 2 ? w.H - 3 : 2;
    for (let x = 2; x <= 6; x++) w.tiles[y * w.W + x] = Tile.Floor;
    const dirs = new Int8Array(w.W * w.H).fill(-1);
    // 3 runs right and 5 left, both into 4 (no belt: they stop there).
    dirs[y * w.W + 3] = 1;
    dirs[y * w.W + 5] = 3;
    w.hazards.belt = { dirs, speed: 2.5 };
    power(w, 3, y);
    power(w, 5, y);
    run(w, 2, () => apart(w));
    expect(w.pickups.map((pk) => pk.x).sort((a, b) => a - b)).toEqual(w.pickups[0]!.x === 4 ? [4, 5] : [3, 4]);
  });

  it('a train pushes a power-up off its track onto a free cell, not onto another lying beside the track', () => {
    let l = 31;
    while (levelType(l) !== 'train') l++;
    const w = createLevel(l, loadoutOf(defaultProgress()));
    w.player.hp = w.player.maxHp = 1e9;
    const tr = w.hazards.trains!;
    tr.list = [];
    for (const t of tr.tracks) t.next = 1e9;
    const row = tr.tracks[0]!.row;
    const x = Math.round(w.player.x) < 12 ? 16 : 6;
    for (const yy of [row - 1, row, row + 1]) w.tiles[yy * w.W + x] = Tile.Floor;
    const onTrack = power(w, x, row, 'bomb');
    power(w, x, row - 1, 'bomb');
    power(w, x, row + 1, 'bomb');
    tr.list.push({ id: 901, row, x: x + 6, speed: 10, length: 5, warn: 0 });
    run(w, 1.5, () => apart(w));
    expect(Math.round(onTrack.y)).not.toBe(row);
    expect(w.pickups.filter(isPower).length).toBe(3);
  });

  it('a wall turning solid pushes a power-up inside it onto a free cell, not onto one beside it', () => {
    let l = 1;
    while (levelType(l) !== 'quantum') l++;
    const w = createLevel(l, loadoutOf(defaultProgress()));
    w.player.hp = w.player.maxHp = 1e9;
    const q = w.hazards.quantum!;
    let qi = -1;
    for (let i = 0; i < w.tiles.length && qi < 0; i++) if (w.tiles[i] === Tile.Quantum && Math.abs((i % w.W) - w.player.x) > 5) qi = i;
    const g = q.groups[q.group[qi]!]!;
    for (let i = 0; i < 60 * 30 && g.solid; i++) step(w, NO_INPUT);
    expect(g.solid).toBe(false);
    const x = qi % w.W;
    const y = (qi - x) / w.W;
    const inside = power(w, x, y, 'bomb');
    let around = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (w.tiles[(y + dy) * w.W + x + dx] === Tile.Floor) {
        power(w, x + dx, y + dy, 'bomb');
        around++;
      }
    }
    expect(around).toBeGreaterThan(0);
    for (let i = 0; i < 60 * 30 && !g.solid; i++) step(w, NO_INPUT);
    expect(g.solid).toBe(true);
    apart(w);
    expect(cellOf(w, inside)).not.toBe(qi);
  });

  it("a Battle cadet's power-ups never scatter onto a cell another power-up is sliding into", () => {
    const w = createBattle({
      type: 'regular', escalating: false, powerups: 0.5, specials: 0.1, suddenDeath: false, teams: false,
      seats: [{ bot: null, team: 0 }, { bot: 'normal', team: 1 }, { bot: 'normal', team: 0 }, { bot: 'normal', team: 1 }], seed: 4242,
    });
    for (const p of w.players) delete p.bot;
    const b = w.players[1]!;
    applyPower(w, b, 'bomb');
    expect(b.carried).toEqual(['bomb']);
    // Every open cell taken by a power-up but one, and the power-up beside that one is sliding into it.
    const stood = new Set(w.players.filter((p) => p !== b).map((p) => Math.round(p.y) * w.W + Math.round(p.x)));
    const openCell = (i: number) => w.tiles[i] === Tile.Floor && !stood.has(i);
    let free = -1;
    for (let i = 0; i < w.tiles.length; i++) {
      if (!openCell(i)) continue;
      if (free < 0 && openCell(i - 1)) free = i;
      else power(w, i % w.W, Math.floor(i / w.W), 'bomb');
    }
    const sliding = w.pickups.find((pk) => cellOf(w, pk) === free - 1)!;
    sliding.slideDir = 1;
    sliding.x += 0.2;
    const before = w.pickups.length;
    killPlayer(w, 'a test', 'kinetic', b);
    run(w, 3.2);
    expect(w.pickups.length).toBe(before);
    expect(w.pickups.some((pk) => pk !== sliding && cellOf(w, pk) === free)).toBe(false);
  });
});
