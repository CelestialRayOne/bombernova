import { describe, expect, it } from 'vitest';
import { addBomb, breakBrick, explode, FUSE, GOLDEN_BOSS_MULT, playerLayBomb, updateBombs } from './bombs';
import { damagePlayer, damageRobot, deathKindOf, killPlayer, killRobot, knockPlayer, nearestPlayer, SCRAP_BURST, scrapTier } from './combat';
import { BLEED_OUT, REVIVE_AIR, REVIVE_HP, REVIVE_SAFE, REVIVE_TIME } from './coop';
import { trainSpeed, waterTank } from './gen';
import { updatePlayer } from './player';
import { asteroidKnockRadius, asteroidSize } from './hazards';
import { updateAttacks } from './boss';
import { BOSS_DEATH, damageBoss, updateBoss } from './boss';
import { beamCells, dangerMap, HOOK_RANGE, inView, LASER_RANGE, laserRange, makeRobot, robotAnimPace, updateRobots } from './robots';
import { aiSmarts, isBossLevel, levelInfo, levelType, robotWits, TYPE_INTRO } from './levels';
import { regions } from './grow';
import { moveAlong, moveAxis, PLAYER_R, robotBlocked } from './physics';
import { BASIC, CATEGORY_MAX, defaultProgress, frontier, lastOpenLevel, loadoutOf, pickHiddenUpgrade, SPECIAL_NUMBERS, toggleCheat } from './progress';
import { Rng } from './rng';
import { createSurvival } from './survival';
import { addPlayer, BURN_DEATH_TIME, coopScale, createLevel, DEATH_TIME, refreshLoadouts, step } from './sim';
import { BASIC_UPGRADES, CATEGORIES, DX, DY, hasSpecial, LEVEL_COUNT, ROWS, SPECIAL_IDS, SPECIAL_TYPES, Tile, type Dir, type Loadout, STEP } from './types';
import { NO_INPUT, type Input, type World } from './world';

const baseLoad = (): Loadout => loadoutOf(defaultProgress());

function openCells(w: World): number[] {
  const out: number[] = [];
  for (let i = 0; i < w.tiles.length; i++) {
    const t = w.tiles[i];
    if (t !== Tile.Hard && t !== Tile.Border && t !== Tile.Emitter) out.push(i);
  }
  return out;
}

/** Reachability from the start, ignoring soft bricks; quantum walls count as open (owner); pads link pairs. */
function reachable(w: World): Set<number> {
  const seen = new Set<number>();
  const start = w.startY * w.W + w.startX;
  const q = [start];
  seen.add(start);
  const open = (i: number) => {
    const t = w.tiles[i];
    return t !== Tile.Hard && t !== Tile.Border && t !== Tile.Emitter;
  };
  while (q.length) {
    const c = q.pop()!;
    const x = c % w.W;
    const y = (c - x) / w.W;
    const next: number[] = [];
    for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) next.push((y + dy!) * w.W + x + dx!);
    for (const pad of w.hazards.pads) {
      if (pad.y * w.W + pad.x === c) {
        const to = w.hazards.pads.find((p) => p.id === pad.partner)!;
        next.push(to.y * w.W + to.x);
      }
    }
    for (const n of next) {
      if (n < 0 || n >= w.tiles.length || seen.has(n) || !open(n)) continue;
      seen.add(n);
      q.push(n);
    }
  }
  return seen;
}

describe('level table', () => {
  it('levels 1-9 are regular, level 10 is ice, boss every 10th, types introduced in order', () => {
    for (let l = 1; l <= 9; l++) expect(levelType(l)).toBe('regular');
    expect(levelType(10)).toBe('ice');
    for (let l = 1; l <= LEVEL_COUNT; l++) expect(levelInfo(l).boss !== null).toBe(isBossLevel(l));
    for (const t of SPECIAL_TYPES) {
      const first = Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1).find((l) => levelType(l) === t);
      expect(first).toBe(TYPE_INTRO[t]);
    }
  });
  it('after level 10: every other level special (some runs of three) up to 30, every level special after 30', () => {
    let runs = 0;
    let streak = 0;
    for (let l = 10; l <= 30; l++) {
      const special = levelType(l) !== 'regular';
      if (isBossLevel(l) || l % 2 === 0) expect(special, `level ${l}`).toBe(true);
      streak = special ? streak + 1 : 0;
      if (streak === 3) runs++;
      expect(streak, `level ${l}`).toBeLessThanOrEqual(3);
    }
    for (let l = 31; l <= LEVEL_COUNT; l++) expect(levelType(l), `level ${l}`).not.toBe('regular');
    // All nine special types are in by level 30.
    for (const t of SPECIAL_TYPES) expect(TYPE_INTRO[t]).toBeLessThanOrEqual(30);
    void runs;
  });
  it('special slots rotate types: no back-to-back repeats, every type returns in 101-150', () => {
    let prev: string | null = null;
    const late = new Set<string>();
    for (let l = 11; l <= LEVEL_COUNT; l++) {
      if (isBossLevel(l) || levelType(l) === 'regular') continue;
      const t = levelType(l);
      if (l > 22) expect(t, `level ${l}`).not.toBe(prev);
      if (l > 100) late.add(t);
      prev = t;
    }
    for (const t of SPECIAL_TYPES) expect(late.has(t), t).toBe(true);
  });
  it('width grows and robots scale', () => {
    expect(levelInfo(1).width).toBe(17);
    expect(levelInfo(100 - 1).width).toBeGreaterThan(55);
    expect(levelInfo(150 - 1).width).toBeGreaterThan(levelInfo(99).width);
    expect(levelInfo(99).hpScale).toBeGreaterThan(levelInfo(9).hpScale);
  });
});

describe('generator', () => {
  for (let l = 1; l <= LEVEL_COUNT; l++) {
    it(`level ${l}: connected, portal hidden, robots placed`, () => {
      const w = createLevel(l, baseLoad());
      expect(w.H).toBe(ROWS);
      const seen = reachable(w);
      for (const i of openCells(w)) expect(seen.has(i), `cell ${i % w.W},${Math.floor(i / w.W)} unreachable`).toBe(true);
      const info = w.info;
      // Every level has a hidden portal, boss levels included.
      const pi = w.portal.y * w.W + w.portal.x;
      expect(w.portal.revealed || (w.tiles[pi] === Tile.Soft && w.hidden[pi] === 2)).toBe(true);
      expect(w.robots.length).toBeGreaterThanOrEqual(Math.min(info.robots, 2));
      for (const r of w.robots) expect(w.tiles[r.y * w.W + r.x]).not.toBe(Tile.Soft);
      expect(w.tiles[w.startY * w.W + w.startX]).toBe(Tile.Floor);
      if (info.boss) expect(w.boss).not.toBeNull();
    });
  }
  it('is deterministic', () => {
    const a = createLevel(37, baseLoad());
    const b = createLevel(37, baseLoad());
    expect(Array.from(a.tiles)).toEqual(Array.from(b.tiles));
  });
  it('is not a checkerboard: some 2x1 walls exist', () => {
    let pairs = 0;
    for (let l = 1; l <= 20; l++) {
      const w = createLevel(l, baseLoad());
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 2; x++) {
        if (w.tiles[y * w.W + x] === Tile.Hard && w.tiles[y * w.W + x + 1] === Tile.Hard) pairs++;
      }
    }
    expect(pairs).toBeGreaterThan(20);
  });
});

describe('movement', () => {
  const wall = new Set(['2,1']);
  const blocked = (x: number, y: number) => wall.has(`${x},${y}`) || x < 0 || y < 0;
  it('moves along a free lane', () => {
    const m = { x: 1, y: 2 };
    moveAlong(m, 1, 0.5, 0.6, blocked);
    expect(m.x).toBeCloseTo(1.5);
  });
  it('stops at a wall at the cell centre', () => {
    const m = { x: 1, y: 1 };
    moveAlong(m, 1, 0.9, 0.6, blocked);
    expect(m.x).toBe(1);
  });
  it('corner-slides into an open lane', () => {
    // At (2, 1.3) moving down... use horizontal: player at x=1, y=1.3 moving right; row 1 blocked at x=2, row 2 free.
    const m = { x: 1, y: 1.6 };
    moveAlong(m, 1, 0.5, 0.62, blocked);
    expect(m.y).toBe(2);
    expect(m.x).toBeGreaterThan(1);
  });
  it('free mover: stops flush against a wall, slides round corners from up to 0.8 tiles off', () => {
    const m = { x: 1, y: 1 };
    moveAxis(m, 'x', 0.9, 0.8, blocked);
    expect(m.x).toBeCloseTo(1.5 - PLAYER_R);
    // 0.75 off the free lane (row 2) and pressing right into the wall at (2,1): glides down into row 2.
    const n = { x: 1.1, y: 1.25 };
    for (let i = 0; i < 20; i++) moveAxis(n, 'x', 0.06, 0.8, blocked);
    expect(n.y).toBeGreaterThan(1.85); // clear of the wall row; the box fits the lane with 0.1 slack
    expect(n.x).toBeGreaterThan(1.5);
    // Too far off (0.85): no glide.
    const o = { x: 1.1, y: 1.15 };
    moveAxis(o, 'x', 0.06, 0.8, blocked);
    expect(o.y).toBe(1.15);
  });
  it('corners are cut on a slant at full speed: no step without headway, nothing lost (owner, 2026-12-18: smoother)', () => {
    // Row 1 is walled off at column 2, row 2 is open; 0.25 off row 2 (straddling both), heading right.
    const m = { x: 0, y: 1.75 };
    let stalls = 0;
    let slow = 0;
    for (let i = 0; i < 60; i++) {
      const x0 = m.x;
      const y0 = m.y;
      moveAxis(m, 'x', 0.05, 0.8, blocked);
      if (m.x - x0 < 1e-6) stalls++;
      // The whole step is travelled (forwards plus across), and the corner is turned on the way.
      if (Math.abs(m.x - x0) + Math.abs(m.y - y0) < 0.05 - 1e-9 || Math.hypot(m.x - x0, m.y - y0) < 0.04) slow++;
    }
    // It used to walk into the wall and slide down it with no headway for 3 steps.
    expect(stalls).toBe(0);
    expect(slow).toBe(0);
    // Into row 2 (clear of the wall's row), all the way past the wall.
    expect(m.y).toBeGreaterThanOrEqual(1.9 - 1e-9);
    expect(m.x).toBeGreaterThan(2.8);
    // Up against the wall already: the slide along it, and what is left of the step once clear goes on forwards.
    const n = { x: 1.1, y: 1.6 };
    moveAxis(n, 'x', 0.05, 0.8, blocked);
    expect(n.y).toBeCloseTo(1.65);
    expect(n.x).toBeCloseTo(1.1);
    const o = { x: 1.1, y: 1.87 };
    moveAxis(o, 'x', 0.05, 0.8, blocked);
    expect(o.y).toBeCloseTo(1.9);
    expect(o.x).toBeCloseTo(1.12);
    // Far from the corner nothing tugs it across.
    const q = { x: 0, y: 1.75 };
    moveAxis(q, 'x', 0.05, 0.8, blocked);
    expect(q.y).toBe(1.75);
  });
  it('a sliver of the box still over a bomb behind it never holds the press up (owner, 2026-12-18: stuck till the key was let go)', () => {
    // A bomb at (2,8), solid now (70% off it, no longer walk-through), the box still over its corner by 0.003.
    const bomb = new Set(['2,8']);
    const solid = (x: number, y: number) => bomb.has(`${x},${y}`) || x < 0 || y < 0;
    const m = { x: 2.684, y: 7.103 };
    for (let i = 0; i < 5; i++) moveAxis(m, 'x', -0.05, 0.8, solid);
    // Off it at once, along row 7, at full speed.
    expect(m.x).toBeLessThan(2.684 - 0.2);
    expect(m.y).toBeCloseTo(7.1, 5);
    // Further over it (0.2 into its row): slides off it the same way, as round any corner.
    const n = { x: 2.7, y: 7.3 };
    for (let i = 0; i < 10; i++) moveAxis(n, 'x', -0.05, 0.8, solid);
    expect(n.y).toBeLessThanOrEqual(7.1 + 1e-9);
    expect(n.x).toBeLessThan(2.5);
    // In the game: slow, the bomb laid and left on the slant, then a straight press past it.
    const w = createLevel(1, baseLoad());
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.player.hp = w.player.maxHp = 1e9;
    w.player.load.speed = 2.5;
    w.player.x = 4;
    w.player.y = 8;
    step(w, { ...NO_INPUT, bomb: true });
    for (const b of w.bombs) b.fuse = 99;
    let k = 0;
    while (w.player.passBombs.size && k++ < 200) step(w, { ...NO_INPUT, dir: 0, mx: 1, my: -1 });
    const x0 = w.player.x;
    for (let i = 0; i < 20; i++) step(w, { ...NO_INPUT, dir: 3 });
    expect(x0 - w.player.x).toBeGreaterThan(0.6);
  });

  it('round a corner a straight press keeps facing the way pressed, and ice keeps its speed (owner, 2026-12-18)', () => {
    const run = (ice: boolean, from = 3) => {
      const w = createLevel(1, baseLoad());
      w.robots = [];
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
      w.hazards.ice = ice ? { accel: 8.5, decel: 3.8 } : null;
      // A gap at row 5 in a wall down column 7; the cadet 0.25 off row 5, running right.
      for (let y = 1; y < w.H - 1; y++) if (y !== 5) w.tiles[y * w.W + 7] = Tile.Hard;
      const p = w.player;
      p.x = from;
      p.y = 5.25;
      p.mvx = p.load.speed;
      const facings = new Set<number>();
      let frames = 0;
      while (p.x < 9 && frames < 400) {
        step(w, { dir: 1, mx: 1, my: 0, bomb: false, specialDown: false, specialHeld: false, specialUp: false });
        facings.add(p.facing);
        frames++;
      }
      return { frames, facings: [...facings], speed: p.load.speed };
    };
    for (const ice of [false, true]) {
      const r = run(ice);
      expect(r.facings).toEqual([1]);
      // No slower than walking the 6 tiles straight (ice crept round the corner for 50 steps: 175).
      expect(r.frames).toBeLessThanOrEqual(Math.ceil((6 / r.speed) * 60) + 2);
    }
    // Sliding into the wall already (flush against it): on ice it slides along it without losing its speed.
    const flush = run(true, 7 - 0.5 - PLAYER_R);
    expect(flush.frames).toBeLessThanOrEqual(Math.ceil(((9 - 6.1 + 0.15) / flush.speed) * 60) + 2);
  });
  it('free mover: a cell already overlapped never traps the player (its own bomb)', () => {
    const bomb = new Set(['1,1']);
    const m = { x: 1, y: 1 };
    moveAxis(m, 'x', 0.3, 0.8, (x, y) => bomb.has(`${x},${y}`));
    expect(m.x).toBeCloseTo(1.3);
  });
  it('beside bricks a cadet without Wall Passer moves freely, off the middle of its tile too (owner, 2026-12-17: it ran on the spot)', () => {
    const w = createLevel(1, baseLoad());
    w.robots = [];
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    // Bricks all down column 4, on the cadet's left; the cell above it is free.
    for (let y = 1; y < w.H - 1; y++) w.tiles[y * w.W + 4] = Tile.Soft;
    const p = w.player;
    expect(hasSpecial(p.load, 'wallpass')).toBe(false);
    p.x = 5;
    p.y = 8;
    const press = (mx: number, my: number, frames: number) => {
      const dir = mx || my ? ((my < 0 ? 0 : my > 0 ? 2 : mx > 0 ? 1 : 3) as Dir) : null;
      for (let i = 0; i < frames; i++) step(w, { dir, mx, my, bomb: false, specialDown: false, specialHeld: false, specialUp: false });
    };
    // Up and left at once, the bricks on the left: it goes up at full speed (it was snapped back every other step).
    press(-1, -1, 30);
    expect(8 - p.y).toBeGreaterThan(0.45 * p.load.speed);
    // Off the middle (against the bricks) and going straight down: never pulled back to the middle of its tile.
    p.x = 4.9;
    p.y = 4.2;
    let last = p.y;
    for (let i = 0; i < 20; i++) {
      press(0, 1, 1);
      expect(p.y).toBeGreaterThan(last);
      expect(p.x).toBeCloseTo(4.9);
      last = p.y;
    }
    // One whose box really is in a brick (a boss's crate landed on it, or it lost Wall Passer in one) is put out of it.
    p.x = 5;
    p.y = 8;
    w.tiles[8 * w.W + 5] = Tile.Soft;
    w.tiles[8 * w.W + 6] = Tile.Floor;
    press(0, 0, 1);
    expect(w.tiles[Math.round(p.y) * w.W + Math.round(p.x)]).toBe(Tile.Floor);
  });
});

describe('bombs', () => {
  it('cross stops at hard walls, breaks the first brick, chains bombs', () => {
    const w = createLevel(1, baseLoad());
    // Clear a plus around (5,5) and set up: brick at (7,5), brick at (8,5), hard at (5,3), bomb at (5,7).
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.tiles[5 * w.W + 7] = Tile.Soft;
    w.tiles[5 * w.W + 8] = Tile.Soft;
    w.tiles[3 * w.W + 5] = Tile.Hard;
    w.bombs.push({ id: 900, x: 5, y: 7, fuse: 5, maxFuse: 5, kind: 'normal', golden: false, range: 3, damage: 20, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    w.bombs.push({ id: 901, x: 5, y: 5, fuse: 0, maxFuse: 2, kind: 'normal', golden: false, range: 3, damage: 20, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    explode(w, w.bombs[1]!);
    const ex = w.explosions[0]!;
    const has = (x: number, y: number) => ex.cells.some((c) => c.x === x && c.y === y);
    expect(has(5, 5)).toBe(true);
    // The brick at (7,5) breaks but swallows its flame: no fire on its cell.
    expect(has(6, 5)).toBe(true);
    expect(has(7, 5) || has(8, 5)).toBe(false);
    expect(w.tiles[5 * w.W + 7]).toBe(Tile.Floor);
    expect(w.tiles[5 * w.W + 8]).toBe(Tile.Soft);
    expect(has(5, 4)).toBe(true);
    expect(has(5, 3)).toBe(false);
    expect(has(5, 6) && has(5, 7)).toBe(true);
    expect(w.bombs[0]!.fuse).toBeCloseTo(0.1);
    expect(has(3, 5) && has(4, 5)).toBe(true);
    expect(has(2, 5)).toBe(false); // range 3 = centre + 2
  });
  it('a breaking brick absorbs every flame: walking into its cell, or a second bomb, never hurts', () => {
    const w = createLevel(1, baseLoad());
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.tiles[5 * w.W + 7] = Tile.Soft;
    const bomb = (id: number, x: number, fuse: number) => ({ id, x, y: 5, fuse, maxFuse: 2, kind: 'normal' as const, golden: false, range: 4, damage: 20, owner: 'player' as const, slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    w.bombs.push(bomb(1, 5, 0), bomb(2, 9, 0.05));
    w.player.x = 7;
    w.player.y = 6;
    const hp = w.player.hp;
    step(w, NO_INPUT);
    expect(w.tiles[5 * w.W + 7]).toBe(Tile.Floor);
    // Step into the collapsing brick's cell while both bombs' flames burn around it.
    w.player.y = 5;
    for (let i = 0; i < 40; i++) step(w, NO_INPUT);
    expect(w.player.hp).toBe(hp);
  });
  it('a broken brick blocks the way for ~0.3 s while it crumbles', () => {
    const w = createLevel(1, baseLoad());
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.tiles[5 * w.W + 7] = Tile.Soft;
    w.player.x = 6;
    w.player.y = 5;
    breakBrick(w, 7, 5);
    const input: Input = { dir: 1, mx: 1, my: 0, bomb: false, specialDown: false, specialHeld: false, specialUp: false };
    for (let i = 0; i < 12; i++) step(w, input); // 0.2 s
    expect(w.player.x).toBeLessThan(6.2);
    for (let i = 0; i < 30; i++) step(w, input);
    expect(w.player.x).toBeGreaterThan(6.5);
  });
  it('own flames hurt the player as much as robots', () => {
    const w = createLevel(1, baseLoad());
    const hp = w.player.hp;
    playerLayBomb(w);
    for (let i = 0; i < 200; i++) step(w, NO_INPUT);
    expect(hp - w.player.hp).toBe(w.load.damage);
  });
});

describe('fuzz: every level runs with a random player', () => {
  for (let l = 1; l <= LEVEL_COUNT; l += 1) {
    it(`level ${l}`, () => {
      const prog = defaultProgress();
      prog.basic.bombs = 3;
      const specials = ['remote', 'echo', 'line', 'magnet', 'wallpass', 'slime', 'golden', 'pierce', 'linger', 'kick', 'shield', 'regen'] as const;
      prog.owned = [...specials];
      const r = new Rng(l * 7);
      prog.equipped = { bomb: r.pick(['remote', 'echo', 'line'] as const), move: r.pick(['magnet', 'wallpass', 'slime'] as const), flame: r.pick(['golden', 'pierce', 'linger'] as const), util: r.pick(['kick', 'shield', 'regen'] as const) };
      prog.basic.hp = 40;
      const w = createLevel(l, loadoutOf(prog));
      let dir: Dir | null = 1;
      let mx = 0;
      let my = 0;
      for (let i = 0; i < 60 * 40 && w.status === 'play'; i++) {
        if (i % 20 === 0) {
          dir = r.chance(0.15) ? null : (r.int(0, 3) as Dir);
          mx = dir === null ? 0 : dir === 1 ? 1 : dir === 3 ? -1 : 0;
          my = dir === null ? 0 : dir === 2 ? 1 : dir === 0 ? -1 : 0;
          // Some diagonals.
          if (dir !== null && r.chance(0.4)) {
            if (mx === 0) mx = r.chance(0.5) ? 1 : -1;
            else my = r.chance(0.5) ? 1 : -1;
          }
        }
        const input: Input = { dir, mx, my, bomb: r.chance(0.02), specialDown: r.chance(0.01), specialHeld: r.chance(0.3), specialUp: false };
        w.viewX0 = w.player.x - 10;
        w.viewX1 = w.player.x + 10;
        step(w, input);
        w.events.length = 0;
        expect(Number.isFinite(w.player.x) && Number.isFinite(w.player.y)).toBe(true);
        // The collision box never overlaps a wall.
        for (const [ax, ay] of [[-0.39, -0.39], [0.39, -0.39], [-0.39, 0.39], [0.39, 0.39]] as const) {
          const t = w.tiles[Math.round(w.player.y + ay) * w.W + Math.round(w.player.x + ax)];
          expect(t === Tile.Hard || t === Tile.Border || t === Tile.Emitter).toBe(false);
        }
      }
    });
  }
});

describe('level layout (owner rules)', () => {
  const blocks = (w: World, i: number, toxic: boolean) => {
    const t = w.tiles[i];
    return t === Tile.Hard || t === Tile.Border || t === Tile.Emitter || t === Tile.Quantum || (toxic && w.hazards.toxic?.[i] === 1);
  };
  const reach = (w: World, block: (i: number) => boolean, goalX: number): boolean => {
    const seen = new Uint8Array(w.W * w.H);
    const s0 = w.startY * w.W + w.startX;
    seen[s0] = 1;
    const q = [s0];
    for (let h = 0; h < q.length; h++) {
      const c = q[h]!;
      const x = c % w.W;
      if (x >= goalX) return true;
      const y = (c - x) / w.W;
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
        const n = (y + dy) * w.W + x + dx;
        if (seen[n] || block(n)) continue;
        seen[n] = 1;
        q.push(n);
      }
    }
    return false;
  };
  const gatedType = (w: World) => w.info.level >= 50 && (w.info.type === 'teleport' || w.info.type === 'quantum' || w.info.type === 'toxic');
  it('level 50+: teleport, quantum, toxic and laser levels make you cross a rift, gate, moat or beam (owner)', () => {
    for (const type of ['teleport', 'quantum', 'toxic', 'laser'] as const) {
      let l = 50;
      while (levelType(l) !== type || isBossLevel(l)) l++;
      const w = createLevel(l, loadoutOf(defaultProgress()));
      const goalX = w.W - 3;
      // Not across without using the feature (beam cells count as blocked for this check)...
      expect(reach(w, (i) => blocks(w, i, true) || w.hazards.beamCells?.[i] === 1, goalX), `${type} ${l}`).toBe(false);
      // ...but across with it.
      const seen = reachable(w);
      expect([...seen].some((i) => i % w.W >= goalX), `${type} ${l} reachable`).toBe(true);
    }
  });
  it('only a full-height gate is ever in the way: no other laser beam cuts anything off (owner, 2026-12-29: level 108)', () => {
    let seen = 0;
    for (let l = 1; l <= LEVEL_COUNT; l++) {
      if (levelType(l) !== 'laser') continue;
      const w = createLevel(l, loadoutOf(defaultProgress()));
      const gate = new Uint8Array(w.W * w.H);
      const gates = w.hazards.beams.filter((b) => b.x0 === b.x1 && b.y0 === 1 && b.y1 === w.H - 2);
      for (const b of gates) for (let y = 2; y < w.H - 2; y++) gate[y * w.W + b.x0] = 1;
      expect(w.hazards.beams.length, `level ${l}: beams besides the gates`).toBeGreaterThan(gates.length);
      const now = regions(w);
      w.hazards.beamCells = gate;
      expect(now, `level ${l}: separate areas`).toBeLessThanOrEqual(regions(w));
      seen++;
    }
    expect(seen).toBeGreaterThan(10);
  }, 60_000);
  it('level 50+: conveyor layouts vary from level to level (owner)', () => {
    const shapes = new Set<string>();
    for (let l = 50; l <= 120; l++) {
      if (levelType(l) !== 'conveyor' || isBossLevel(l)) continue;
      const w = createLevel(l, loadoutOf(defaultProgress()));
      shapes.add(Array.from(w.hazards.belt!.dirs).join(','));
    }
    expect(shapes.size).toBeGreaterThan(2);
  });
  it('every level: two ways across (no single-cell chokepoint), pads can be stepped off, pools block nothing', () => {
    for (let l = 1; l <= LEVEL_COUNT; l++) {
      const w = createLevel(l, loadoutOf(defaultProgress()));
      const goalX = w.info.boss ? w.W - 14 : w.W - 3;
      const block = (i: number) => blocks(w, i, true);
      // Owner (level 50+): teleport, quantum and toxic levels are cut by a rift / gate / moat you have to use. There,
      // every open cell must still be reachable (through pads, gates and sludge).
      if (gatedType(w)) {
        const seen = reachable(w);
        for (let i = 0; i < w.W * w.H; i++) {
          const t = w.tiles[i];
          if (t === Tile.Hard || t === Tile.Border || t === Tile.Emitter) continue;
          expect(seen.has(i), `level ${l}: (${i % w.W},${Math.floor(i / w.W)}) reachable`).toBe(true);
        }
        for (const pd of w.hazards.pads) {
          const free = [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => w.tiles[(pd.y + dy!) * w.W + pd.x + dx!] === Tile.Floor);
          expect(free, `level ${l} pad ${pd.id}`).toBe(true);
        }
        continue;
      }
      expect(reach(w, block, goalX), `level ${l} reachable`).toBe(true);
      for (let i = 0; i < w.W * w.H; i++) {
        const x = i % w.W;
        const y = Math.floor(i / w.W);
        if (block(i) || x >= goalX || Math.abs(x - w.startX) + Math.abs(y - w.startY) <= 1) continue;
        expect(reach(w, (k) => k === i || block(k), goalX), `level ${l}: (${x},${y}) is the only way across`).toBe(true);
      }
      for (const pd of w.hazards.pads) {
        const free = [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => w.tiles[(pd.y + dy!) * w.W + pd.x + dx!] === Tile.Floor);
        expect(free, `level ${l} pad ${pd.id}`).toBe(true);
      }
    }
  }, 120_000);
});

describe('robot AI', () => {
  it('a cautious robot facing a cadet on a bomb never steps into the blast line (it may wander about)', () => {
    const w = createLevel(1, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = w.robots.slice(0, 1);
    const r = w.robots[0]!;
    Object.assign(r, { kind: 'hunter', ai: 'cautious', x: 9, y: 5, tx: 9, ty: 5, aggro: Infinity, alert: 99 });
    w.player.x = 5;
    w.player.y = 5;
    w.player.hp = w.player.maxHp = 1e6;
    w.bombs.push({ id: 77, x: 5, y: 5, fuse: Infinity, maxFuse: 2, kind: 'remote', golden: false, range: 3, damage: 1, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    w.player.passBombs.add(77);
    let turns = 0;
    let lastDx = 0;
    let px = r.x;
    for (let i = 0; i < 60 * 8; i++) {
      w.viewX0 = 0;
      w.viewX1 = w.W;
      step(w, NO_INPUT);
      w.events.length = 0;
      const dx = Math.sign(r.x - px);
      if (dx !== 0 && lastDx !== 0 && dx !== lastDx) turns++;
      if (dx !== 0) lastDx = dx;
      px = r.x;
      // Never steps into the bomb's blast cross.
      expect(Math.round(r.y) === 5 && Math.abs(Math.round(r.x) - 5) <= 2).toBe(false);
    }
    void turns;
  });
  it('robots only lock on up close, and chase for good once damaged', () => {
    const w = createLevel(30, loadoutOf(defaultProgress()));
    const r = w.robots[w.robots.length - 1]!;
    expect(r.aggro).toBe(0);
    damageRobot(w, r, 1);
    expect(r.aggro).toBe(Infinity);
  });
});

describe('dodger robots', () => {
  it('usually jump out of a blast line, but not always (still killable)', () => {
    const survive = (ai: 'dodger' | 'drifter') => {
      let alive = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const w = createLevel(1, loadoutOf(defaultProgress()));
        w.rng = new Rng(seed * 31);
        // A corridor along row 5 with one side pocket at (8,4): the only cover from the blast.
        for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = y === 5 ? Tile.Floor : Tile.Hard;
        w.tiles[4 * w.W + 8] = Tile.Floor;
        w.robots = w.robots.slice(0, 1);
        const r = w.robots[0]!;
        // Heading and wandering towards the bomb (set here: a robot's starting direction and wander come from the level
        // it was made in).
        Object.assign(r, { kind: 'walker', ai, x: 9, y: 5, tx: 9, ty: 5, dir: 3, wanderDir: 3, wanderT: 3, aggro: 0, hp: 1, maxHp: 1 });
        w.player.x = 1;
        w.player.y = 5;
        w.player.hp = w.player.maxHp = 1e6;
        w.bombs.push({ id: 5, x: 6, y: 5, fuse: 1.6, maxFuse: 2, kind: 'normal', golden: false, range: 4, damage: 50, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
        for (let i = 0; i < 60 * 2.5; i++) {
          w.viewX0 = 0;
          w.viewX1 = w.W;
          step(w, NO_INPUT);
          w.events.length = 0;
        }
        if (w.robots.some((q) => q.state !== 'dying')) alive++;
      }
      return alive;
    };
    const dodger = survive('dodger');
    const drifter = survive('drifter');
    // Measured: 31/40 vs 8/40.
    expect(dodger).toBeGreaterThan(drifter + 15);
    expect(dodger).toBeLessThan(38);
  });
});

describe('kick and leaving your bomb', () => {
  const setup = () => {
    const w = createLevel(1, { ...baseLoad(), specials: { ...baseLoad().specials, util: 'kick' } });
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.player.x = 5;
    w.player.y = 5;
    return w;
  };
  const press = (mx: number): Input => ({ dir: mx > 0 ? 1 : 3, mx, my: 0, bomb: false, specialDown: false, specialHeld: false, specialUp: false });
  it('70% off the bomb counts as having left it; pushing back into it then kicks it', () => {
    const w = setup();
    playerLayBomb(w);
    const b = w.bombs[0]!;
    while (Math.abs(w.player.x - b.x) < 0.68) step(w, press(1));
    expect(w.player.passBombs.has(b.id)).toBe(false);
    expect(w.player.x - b.x).toBeLessThan(0.8); // still partly over its cell
    step(w, press(-1));
    step(w, press(-1));
    expect(b.slideDir).toBe(3);
  });
  it("walking into a brick's cell as it crumbles away is no Wall Passer phasing without Wall Passer (owner, 2026-12-18)", () => {
    for (const wallpass of [false, true]) {
      const w = createLevel(1, { ...baseLoad(), specials: { ...baseLoad().specials, ...(wallpass ? { move: 'wallpass' } : {}) } });
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
      w.robots = [];
      w.player.x = 5;
      w.player.y = 5;
      w.tiles[5 * w.W + 6] = Tile.Soft;
      let ghosts = 0;
      const right: Input = { dir: 1, mx: 1, my: 0, bomb: false, specialDown: false, specialHeld: false, specialUp: false };
      for (let i = 0; i < 90; i++) {
        // Pressing into it the whole time; it breaks a quarter second in and crumbles away.
        if (i === 15) breakBrick(w, 6, 5);
        step(w, right);
        ghosts += w.events.filter((e) => e.e === 'ghost').length;
        w.events.length = 0;
        if (!wallpass) expect(w.player.phasing ?? false, `step ${i}`).toBe(false);
      }
      expect(w.player.x).toBeGreaterThan(6);
      if (!wallpass) expect(ghosts).toBe(0);
      else expect(ghosts).toBeGreaterThan(0);
    }
  });
  it('no kick (and no kick event) when the bomb is up against a wall', () => {
    const w = setup();
    w.tiles[5 * w.W + 3] = Tile.Hard;
    w.bombs.push({ id: 9, x: 4, y: 5, fuse: 3, maxFuse: 3, kind: 'normal', golden: false, range: 2, damage: 1, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    let kicks = 0;
    for (let i = 0; i < 30; i++) {
      step(w, press(-1));
      kicks += w.events.filter((e) => e.e === 'kick').length;
      w.events.length = 0;
    }
    expect(kicks).toBe(0);
    expect(w.bombs[0]!.slideDir).toBe(null);
  });
  const bomb9 = (w: World, x: number, y: number) =>
    w.bombs.push({ id: 9, x, y, fuse: 9, maxFuse: 9, kind: 'normal', golden: false, range: 2, damage: 1, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
  it('pressing into a bomb up to half a tile off its line kicks it and puts the cadet on its line (owner, 2026-12-18)', () => {
    for (const y of [5.4, 5.5, 4.5]) {
      const w = setup();
      w.player.y = y;
      bomb9(w, 4, 5);
      for (let i = 0; i < 12; i++) step(w, press(-1));
      expect(w.bombs[0]!.slideDir).toBe(3);
      // Stepped across onto the bomb's line, following it.
      expect(w.player.y).toBeCloseTo(5);
      expect(w.player.x).toBeLessThan(4.9);
    }
    // More than half off: it is in the next lane, and goes round the bomb along it (no kick).
    const w = setup();
    w.player.y = 5.55;
    bomb9(w, 4, 5);
    for (let i = 0; i < 30; i++) step(w, press(-1));
    expect(w.bombs[0]!.slideDir).toBe(null);
    expect(w.player.y).toBeGreaterThanOrEqual(5.9 - 1e-9);
    expect(w.player.x).toBeLessThan(3.9);
  });
  it("the owner's example: down a column, halfway into the row with a bomb on its right, pressing right kicks it", () => {
    const right = (holdDown: boolean): Input => ({ dir: 1, mx: 1, my: holdDown ? 1 : 0, bomb: false, specialDown: false, specialHeld: false, specialUp: false });
    for (const holdDown of [false, true]) {
      const w = setup();
      bomb9(w, 4, 5);
      const p = w.player;
      p.x = 3;
      p.y = 3;
      // Down the column until halfway into row 5 (its centre half a tile off the bomb's line).
      while (p.y < 4.5 - 1e-9) step(w, { dir: 2, mx: 0, my: 1, bomb: false, specialDown: false, specialHeld: false, specialUp: false });
      let kicked = -1;
      for (let i = 0; i < 6; i++) {
        step(w, right(holdDown));
        if (kicked < 0 && w.bombs[0]!.slideDir === 1) kicked = i;
      }
      // Kicked within a few steps of the press (the cadet walks the 0.1 to touch it), and put in the row behind it.
      expect(kicked).toBeGreaterThanOrEqual(0);
      expect(kicked).toBeLessThanOrEqual(3);
      expect(p.y).toBeGreaterThanOrEqual(5 - 1e-9);
      expect(p.x).toBeGreaterThan(3.1);
    }
    // Just short of halfway, a straight press is a turn into the row it is mostly in.
    const w = setup();
    bomb9(w, 4, 5);
    w.player.x = 3;
    w.player.y = 4.45;
    for (let i = 0; i < 12; i++) step(w, right(false));
    expect(w.bombs[0]!.slideDir).toBe(null);
    expect(w.player.y).toBeLessThanOrEqual(4.1 + 1e-9);
  });
  it('kicking never stops the cadet: it walks on behind the bomb at full speed (owner, 2026-12-18)', () => {
    const w = setup();
    bomb9(w, 8, 5);
    const p = w.player;
    let last = p.x;
    let kicked = false;
    for (let i = 0; i < 80; i++) {
      step(w, press(1));
      // It stopped for a step at the kick, then twice more behind the bomb still leaving its cell.
      expect(p.x - last).toBeCloseTo(p.load.speed / 60, 6);
      last = p.x;
      kicked ||= w.bombs[0]!.slideDir === 1;
    }
    expect(kicked).toBe(true);
    // A cadet coming at a kicked bomb from the side is still stopped by it.
    const v = setup();
    v.bombs.push({ id: 9, x: 6.3, y: 5, fuse: 9, maxFuse: 9, kind: 'normal', golden: false, range: 2, damage: 1, owner: 'player', slideDir: 1, slideSpeed: 0.01, kicked: true, chained: false, age: 0 });
    v.player.x = 6;
    v.player.y = 4;
    for (let i = 0; i < 20; i++) step(v, { dir: 2, mx: 0, my: 1, bomb: false, specialDown: false, specialHeld: false, specialUp: false });
    expect(v.player.y).toBeCloseTo(4.1);
  });
  it('your own bomb can be kicked once your middle is off its tile, more than 0.5 off (owner, 2026-12-18: 0.3 was too soon)', () => {
    const at = (d: number, bot = false) => {
      const w = setup();
      const p = w.player;
      if (bot) p.bot = { level: 'normal', think: 1e9, path: [], goal: 'idle', layAtEnd: false, fled: false };
      playerLayBomb(w, p);
      const b = w.bombs[0]!;
      const drive = (i: Input) => (bot ? updatePlayer(w, i, 1 / 60, p) : step(w, i));
      while (p.x - b.x < d - 1e-9) drive(press(1));
      drive(press(-1));
      return { kicked: b.slideDir === 3, still: p.passBombs.has(b.id) };
    };
    expect(at(0.3)).toEqual({ kicked: false, still: true });
    expect(at(0.45)).toEqual({ kicked: false, still: true });
    // Exactly on the edge of its tile: not yet.
    expect(at(0.5).kicked).toBe(false);
    expect(at(0.55).kicked).toBe(true);
    expect(at(0.6).kicked).toBe(true);
    // Bots walk back over theirs instead (their escapes count on it staying put).
    expect(at(0.6, true)).toEqual({ kicked: false, still: true });
  });
  it('a bomb you lay walking along is never kicked by walking on: holding the button, or laid at the very edge of its tile (owner, 2026-12-18)', () => {
    for (const dir of [1, 3] as const) {
      const w = setup();
      const p = w.player;
      p.x = dir === 1 ? 2 : 12;
      // Holding the button (after the first press) lays a bomb on every tile walked onto: a row of them, none kicked.
      const go = (bomb: boolean): Input => ({ ...press(dir === 1 ? 1 : -1), bomb, bombHeld: true });
      step(w, go(true));
      let kicks = 0;
      for (let i = 0; i < 150; i++) {
        step(w, go(false));
        kicks += w.events.filter((e) => e.e === 'kick').length;
        w.events.length = 0;
        // Room for every bomb: plenty in hand, none going off.
        p.load.bombs = 20;
        for (const b of w.bombs) b.fuse = 99;
      }
      expect(w.bombs.length).toBeGreaterThan(5);
      expect(kicks).toBe(0);
      for (const b of w.bombs) expect(b.kicked).toBe(false);
    }
    // Laid with the cadet's middle exactly on the edge between two tiles (it goes on the tile ahead): walking on
    // doesn't kick it either.
    for (const x of [4.5, 4.5 + 1e-12, 4.5 - 1e-12]) {
      const w = setup();
      const p = w.player;
      p.x = x;
      playerLayBomb(w, p);
      const b = w.bombs[0]!;
      for (let i = 0; i < 30; i++) step(w, press(1));
      expect(b.kicked, `laid at ${x}`).toBe(false);
      expect(p.x).toBeGreaterThan(b.x + 0.5);
    }
  });
  it('a bomb riding a belt can be kicked; a kicked bomb sliding into flames goes off', () => {
    const w = setup();
    w.bombs.push({ id: 9, x: 4, y: 5, fuse: 3, maxFuse: 3, kind: 'normal', golden: false, range: 2, damage: 1, owner: 'player', slideDir: 2, slideSpeed: 1, kicked: false, chained: false, age: 0 });
    for (let i = 0; i < 4 && w.bombs[0]!.slideDir !== 3; i++) step(w, press(-1));
    expect(w.bombs[0]!.kicked).toBe(true);
    const b = w.bombs[0]!;
    w.explosions.push({ id: 99, x: 2, y: Math.round(b.y), damage: 1, owner: 'player', golden: false, t: 5, life: 5, cells: [{ x: 2, y: Math.round(b.y), part: 'c', end: false, dir: -1, dist: 0 }], hit: new Set(), playerHit: true });
    for (let i = 0; i < 30 && w.bombs.length; i++) step(w, NO_INPUT);
    expect(w.bombs.length).toBe(0);
  });
  it('a kicked bomb on a belt follows the belt: faster with it, turned across it', () => {
    const w = setup();
    const dirs = new Int8Array(w.W * w.H).fill(-1);
    for (let x = 2; x <= 3; x++) dirs[5 * w.W + x] = 3; // belt running left under the bomb's path
    dirs[5 * w.W + 1] = 2; // then turning down
    w.hazards.belt = { dirs, speed: 2 };
    w.bombs.push({ id: 9, x: 4, y: 5, fuse: 9, maxFuse: 9, kind: 'normal', golden: false, range: 2, damage: 1, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    for (let i = 0; i < 6 && w.bombs[0]!.slideDir !== 3; i++) step(w, press(-1));
    const b = w.bombs[0]!;
    const k = b.kickSpeed!;
    for (let i = 0; i < 30 && Math.round(b.x) > 2; i++) step(w, NO_INPUT);
    expect(b.slideSpeed).toBeCloseTo(k + 2);
    for (let i = 0; i < 60 && b.slideDir !== 2; i++) step(w, NO_INPUT);
    expect(b.slideDir).toBe(2);
  });
  it('a kicked bomb stops at a robot instead of exploding', () => {
    const w = setup();
    const r = makeRobot(w, 'walker', 9, 5, false);
    r.speed = 0;
    w.robots.push(r);
    w.bombs.push({ id: 9, x: 4, y: 5, fuse: 3, maxFuse: 3, kind: 'normal', golden: false, range: 2, damage: 1, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    for (let i = 0; i < 10; i++) step(w, press(-1));
    expect(w.bombs[0]!.slideDir).toBe(3);
    w.bombs[0]!.slideDir = 1;
    w.bombs[0]!.kickDir = 1;
    w.bombs[0]!.x = 6;
    for (let i = 0; i < 60; i++) step(w, NO_INPUT);
    expect(w.bombs.length).toBe(1);
    expect(w.bombs[0]!.x).toBe(8);
  });
});

describe('hidden level upgrade', () => {
  it('exactly one brick per level hides it, never the portal brick', () => {
    for (let l = 1; l <= LEVEL_COUNT; l++) {
      const w = createLevel(l, loadoutOf(defaultProgress()));
      let n = 0;
      for (let i = 0; i < w.hidden.length; i++) if (w.hidden[i] === 3) {
        n++;
        expect(w.tiles[i]).toBe(Tile.Soft);
      }
      expect(n, `level ${l}`).toBe(1);
    }
  }, 60_000);
  it('picks only upgrades that are not maxed, range/speed/bombs rarer', () => {
    const p = defaultProgress();
    p.basic.damage = BASIC.damage.max;
    p.basic.hp = BASIC.hp.max;
    const got = new Set<string>();
    for (let k = 0; k < 100; k++) got.add(pickHiddenUpgrade(p, k / 100)!);
    expect([...got].sort()).toEqual(['bombs', 'fuse', 'range', 'speed']);
    for (const id of BASIC_UPGRADES) p.basic[id] = BASIC[id].max;
    expect(pickHiddenUpgrade(p, 0.5)).toBe(null);
    const q = defaultProgress();
    const count: Record<string, number> = {};
    for (let k = 0; k < 1000; k++) {
      const id = pickHiddenUpgrade(q, k / 1000)!;
      count[id] = (count[id] ?? 0) + 1;
    }
    expect(count.range!).toBeLessThan(count.damage! / 3);
  });
  it('breaking its brick drops it; walking over it raises an upgrade event', () => {
    const w = createLevel(5, loadoutOf(defaultProgress()));
    const i = w.hidden.indexOf(3);
    const x = i % w.W;
    const y = Math.floor(i / w.W);
    breakBrick(w, x, y);
    const pk = w.pickups.find((q) => q.kind === 'upgrade')!;
    expect(pk).toBeTruthy();
    pk.age = 1;
    w.player.x = x;
    w.player.y = y;
    w.events.length = 0;
    step(w, NO_INPUT);
    expect(w.events.some((e) => e.e === 'upgrade')).toBe(true);
    expect(w.pickups.some((q) => q.kind === 'upgrade')).toBe(false);
  });
});

describe('boss rewards', () => {
  it('a boss whose special you already own drops extra scraps instead', () => {
    const fresh = createLevel(20, loadoutOf(defaultProgress()));
    const owned = createLevel(20, loadoutOf(defaultProgress()));
    owned.rewardOwned = true;
    for (const w of [fresh, owned]) {
      w.boss!.invulnerable = false;
      w.boss!.visible = true;
      damageBoss(w, 1e9);
      updateBoss(w, BOSS_DEATH);
    }
    const total = (w: World) => w.pickups.filter((p) => p.kind !== 'special').reduce((a, p) => a + p.amount, 0);
    expect(fresh.pickups.some((p) => p.kind === 'special')).toBe(true);
    expect(owned.pickups.some((p) => p.kind === 'special')).toBe(false);
    expect(total(owned)).toBeGreaterThan(total(fresh) * 2);
  });

  it('a special never drops where it hurts: the nearest open cell without a laser, toxic, goo, boss fire or track (owner, 2026-12-29)', () => {
    // The boss dies in the middle of an open arena, everything within 2 cells of it hurting in one way.
    const drop = (hurt: (w: World, x: number, y: number) => void) => {
      const w = createLevel(20, loadoutOf(defaultProgress()));
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
      Object.assign(w.hazards, { beamCells: null, toxic: null, trains: null, puddles: [] });
      const b = w.boss!;
      b.x = 12.5;
      b.y = 7.5;
      for (let y = 5; y <= 9; y++) for (let x = 10; x <= 14; x++) if (Math.abs(x - 12) + Math.abs(y - 7) <= 2) hurt(w, x, y);
      b.invulnerable = false;
      b.visible = true;
      damageBoss(w, 1e9);
      updateBoss(w, BOSS_DEATH);
      const pk = w.pickups.find((p) => p.kind === 'special')!;
      return [pk.x, pk.y, Math.abs(pk.x - 12) + Math.abs(pk.y - 7)] as const;
    };
    expect(drop(() => {})[2]).toBe(0);
    expect(drop((w, x, y) => { (w.hazards.beamCells ??= new Uint8Array(w.W * w.H))[y * w.W + x] = 1; })[2], 'laser').toBe(3);
    expect(drop((w, x, y) => { (w.hazards.toxic ??= new Uint8Array(w.W * w.H))[y * w.W + x] = 1; })[2], 'toxic').toBe(3);
    expect(drop((w, x, y) => { w.hazards.puddles.push({ x, y, t: 9 }); })[2], 'goo').toBe(3);
    expect(drop((w, x, y) => { w.lingers.push({ x, y, t: 9, tick: 9, damage: 1, boss: true }); })[2], 'boss fire').toBe(3);
    // Your own fire never hurts you: it may lie in that.
    expect(drop((w, x, y) => { w.lingers.push({ x, y, t: 9, tick: 9, damage: 1 }); })[2], 'own fire').toBe(0);
    const [, y, d] = drop((w, _x, y) => {
      w.hazards.trains ??= { tracks: [], list: [], interval: [9, 9], speed: 1 };
      if (y === 7 && !w.hazards.trains.tracks.length) w.hazards.trains.tracks.push({ row: 7, next: 99 });
    });
    expect([y !== 7, d], 'track').toEqual([true, 1]);
  });
});

describe('scrap pickups', () => {
  const open = () => {
    const w = createLevel(1, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.player.x = 6;
    w.player.y = 6;
    return w;
  };
  it('scraps within 2 tiles (diagonals too) fly to the cadet; 3 tiles away they stay', () => {
    const w = open();
    w.pickups.push({ id: 1, kind: 'gold', x: 8, y: 8, amount: 5, age: 1, slideDir: null });
    w.pickups.push({ id: 2, kind: 'gold', x: 9, y: 6, amount: 7, age: 1, slideDir: null });
    for (let i = 0; i < 60; i++) step(w, NO_INPUT);
    expect(w.roundGold).toBe(5);
    expect(w.pickups.some((p) => p.id === 2)).toBe(true);
  });
  it('a robot scatters its scraps over its cell and the cells around it', () => {
    const w = open();
    const r = makeRobot(w, 'hunter', 10, 6, false);
    w.robots.push(r);
    damageRobot(w, r, 1e9);
    const drops = w.pickups.filter((p) => p.kind === 'gold');
    expect(drops.length).toBeGreaterThan(1);
    for (const p of drops) expect(Math.max(Math.abs(p.x - 10), Math.abs(p.y - 6))).toBeLessThanOrEqual(1);
  });
});

describe('robot rework (round 10)', () => {
  const open = () => {
    const w = createLevel(1, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.player.hp = w.player.maxHp = 1e6;
    return w;
  };
  const bomb = (id: number, x: number, y: number) => ({ id, x, y, fuse: 9, maxFuse: 9, kind: 'normal' as const, golden: false, range: 2, damage: 1, owner: 'player' as const, slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
  it('bombs stop every robot, phantoms too; bricks stop all but phantoms (owner, 2026-12-29)', () => {
    const w = open();
    w.bombs.push(bomb(1, 5, 5));
    w.tiles[5 * w.W + 7] = Tile.Soft;
    for (const kind of ['phantom', 'walker'] as const) expect(robotBlocked(w, 5, 5, kind)).toBe(true);
    expect(robotBlocked(w, 7, 5, 'phantom')).toBe(false);
    expect(robotBlocked(w, 7, 5, 'walker')).toBe(true);
  });
  /**
   * A phantom in the dead end of a corridor (x 4-6), a bomb by it whose flames reach all of it, the only cell out
   * of them past the bomb (9, 4), and the cadet beyond; the furthest along the corridor it got in 4 s.
   */
  const deadEnd = (startle: boolean, seed: number) => {
    const w = open();
    w.rng = new Rng(seed);
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) {
      w.tiles[y * w.W + x] = (y === 5 && x >= 4) || (x === 9 && y === 4) ? Tile.Floor : Tile.Hard;
    }
    Object.assign(w.player, { x: 14, y: 5 });
    const r = makeRobot(w, 'phantom', 6, 5, false);
    Object.assign(r, { hp: 1e6, maxHp: 1e6, aggro: Infinity });
    w.robots.push(r);
    w.bombs.push({ ...bomb(1, 7, 5), fuse: 99, maxFuse: 99, range: 12 });
    if (startle) damageRobot(w, r, 1);
    let far = 0;
    for (let i = 0; i < 240; i++) {
      w.viewX0 = 0;
      w.viewX1 = w.W;
      step(w, NO_INPUT);
      far = Math.max(far, r.x);
    }
    return far;
  };
  it('a phantom never walks through a bomb, not even to get out of its blast; startled, it rushes through (owner, 2026-12-29)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      expect(deadEnd(false, seed), `calm, seed ${seed}`).toBeLessThanOrEqual(6);
      expect(deadEnd(true, seed), `startled, seed ${seed}`).toBeGreaterThan(7.5);
    }
  });
  it('a phantom whose rush ends on a bomb walks off it, and is stopped by it again', () => {
    const w = open();
    Object.assign(w.player, { x: 12, y: 5 });
    const r = makeRobot(w, 'phantom', 7, 5, false);
    Object.assign(r, { hp: 1e6, maxHp: 1e6, aggro: Infinity, rushT: 0.01 });
    w.robots.push(r);
    w.bombs.push({ ...bomb(1, 7, 5), fuse: 99, maxFuse: 99, range: 1 });
    let left = false;
    for (let i = 0; i < 240; i++) {
      w.viewX0 = 0;
      w.viewX1 = w.W;
      step(w, NO_INPUT);
      const on = Math.round(r.x) === 7 && Math.round(r.y) === 5;
      if (left) expect(on).toBe(false);
      else left = !on;
    }
    expect(left).toBe(true);
  });
  it('a splitter kicks an adjacent bomb at the cadet when lined up', () => {
    const w = open();
    w.player.x = 12;
    w.player.y = 5;
    const r = makeRobot(w, 'splitter', 4, 5, false);
    r.kickCd = 0;
    r.aggro = 0;
    w.robots.push(r);
    w.bombs.push(bomb(1, 5, 5));
    w.viewX0 = 0;
    w.viewX1 = w.W;
    step(w, NO_INPUT);
    expect(w.bombs[0]!.slideDir).toBe(1);
    expect(r.kickCd).toBeGreaterThan(0);
  });
  it('kicking a bomb that rides a belt between cells snaps it to its cell (no sliding through walls)', () => {
    const w = createLevel(1, { ...loadoutOf(defaultProgress()), specials: { util: 'kick' } });
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    const b = bomb(1, 4, 5.4);
    w.bombs.push(b);
    w.player.x = 5;
    w.player.y = 5.4;
    const left: Input = { dir: 3, mx: -1, my: 0, bomb: false, specialDown: false, specialHeld: false, specialUp: false };
    for (let i = 0; i < 10 && b.slideDir === null; i++) step(w, left);
    expect(b.slideDir).toBe(3);
    for (let i = 0; i < 120; i++) step(w, NO_INPUT);
    expect(b.x).toBe(1);
    expect(Number.isInteger(b.y)).toBe(true);
  });
});

describe('cursed portal (easter egg)', () => {
  it('blast it: warning, grace period, then it breaks, 40 void bots come out one every 0.25 s, the last drops a win', () => {
    const w = createLevel(3, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.portal = { x: 8, y: 5, revealed: true, open: true };
    w.curse = { hp: 100, maxHp: 100, warned: false, broken: false, spawnLeft: 0, spawnT: 0, rewarded: false };
    w.player.x = 2;
    w.player.y = 9;
    w.player.hp = w.player.maxHp = 1e9;
    const blast = (id: number) => {
      w.bombs.push({ id, x: 8, y: 5, fuse: 0, maxFuse: 2, kind: 'normal', golden: false, range: 2, damage: 40, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
      step(w, NO_INPUT);
    };
    const seen: string[] = [];
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        step(w, NO_INPUT);
        for (const e of w.events) seen.push(e.e);
        w.events.length = 0;
        w.player.hp = w.player.maxHp;
      }
    };
    blast(1);
    for (const e of w.events) seen.push(e.e);
    w.events.length = 0;
    run(40);
    blast(2);
    for (const e of w.events) seen.push(e.e);
    w.events.length = 0;
    expect(w.curse.warned).toBe(true);
    // Grace period: a blast straight after the warning does nothing.
    const hpAfterWarn = w.curse.hp;
    run(10);
    blast(3);
    expect(w.curse.hp).toBe(hpAfterWarn);
    expect(w.curse.broken).toBe(false);
    run(60 * 3);
    blast(4);
    for (const e of w.events) seen.push(e.e);
    w.events.length = 0;
    expect(w.curse.broken).toBe(true);
    // It stays there, cracked, but shut (owner).
    expect(w.portal.revealed).toBe(true);
    expect(w.portal.open).toBe(false);
    run(60 * 2);
    const early = w.robots.filter((r) => r.kind === 'void').length;
    // One every 0.25 s after a 1.2 s pause (owner).
    expect(early).toBeGreaterThanOrEqual(3);
    expect(early).toBeLessThanOrEqual(5);
    run(60 * 10);
    expect(w.robots.filter((r) => r.kind === 'void').length).toBe(40);
    // A very few cut you off instead of chasing (owner).
    const amb = w.robots.filter((r) => r.kind === 'void' && r.ai === 'ambusher').length;
    expect(amb).toBeGreaterThan(0);
    expect(amb).toBeLessThanOrEqual(6);
    const gold0 = w.pickups.filter((p) => p.kind === 'gold').length;
    for (const r of w.robots) if (r.state !== 'dying') damageRobot(w, r, 1e12);
    // Void bots pay scraps like regular robots (owner).
    expect(w.pickups.filter((p) => p.kind === 'gold').length).toBeGreaterThan(gold0);
    const reward = w.pickups.find((p) => p.kind === 'upgrade' && p.wins)!;
    expect(reward).toBeTruthy();
    run(5);
    expect(w.portal.open, 'a destroyed portal never reopens').toBe(false);
    // A scrap far off, out of reach: taking the reward banks it with the rest (owner, 2026-12-19).
    const far = { ...w.pickups.find((p) => p.kind === 'gold')!, id: w.nextId++, x: 1, y: 1, homing: false, amount: 77 };
    w.pickups.push(far);
    const owed = w.roundGold + w.pickups.filter((p) => p.kind === 'gold' || p.kind === 'goldBig').reduce((a, p) => a + p.amount, 0);
    reward.age = 1;
    w.player.x = reward.x;
    w.player.y = reward.y;
    run(1);
    expect(w.player.won).toBe(true);
    expect(w.pickups.some((p) => p.kind === 'gold' || p.kind === 'goldBig')).toBe(false);
    expect(w.roundGold).toBe(owed);
    run(119);
    expect(seen).toContain('curseWarn');
    expect(w.status).toBe('won');
  });
  it('cannot be damaged while any regular robot is alive (owner)', () => {
    const w = createLevel(3, loadoutOf(defaultProgress()));
    w.portal.revealed = true;
    w.curse = { hp: 100, maxHp: 100, warned: false, broken: false, spawnLeft: 0, spawnT: 0, rewarded: false };
    w.robots = w.robots.slice(0, 1);
    w.robots[0]!.x = w.robots[0]!.tx = 1;
    w.player.hp = w.player.maxHp = 1e9;
    w.bombs.push({ id: 1, x: w.portal.x, y: w.portal.y, fuse: 0, maxFuse: 2, kind: 'normal', golden: false, range: 2, damage: 40, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    step(w, NO_INPUT);
    expect(w.curse.hp).toBe(100);
  });
  it('an ordinary portal shrugs off blasts', () => {
    const w = createLevel(3, loadoutOf(defaultProgress()));
    w.portal.revealed = true;
    expect(w.curse).toBe(null);
    w.bombs.push({ id: 1, x: w.portal.x, y: w.portal.y, fuse: 0, maxFuse: 2, kind: 'normal', golden: false, range: 2, damage: 1e9, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    step(w, NO_INPUT);
    expect(w.portal.revealed).toBe(true);
  });
});

describe('trains', () => {
  it('a train running over a bomb sets it off', () => {
    let l = 31;
    while (levelType(l) !== 'train') l++;
    const w = createLevel(l, loadoutOf(defaultProgress()));
    const tr = w.hazards.trains!;
    const row = tr.tracks[0]!.row;
    w.player.y = row === 6 ? 5 : 6;
    w.player.hp = w.player.maxHp = 1e9;
    w.bombs.push({ id: 900, x: 10, y: row, fuse: 99, maxFuse: 99, kind: 'normal', golden: false, range: 2, damage: 1, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    tr.list.push({ id: 901, row, x: 14, speed: 10, length: 5, warn: 0 });
    let exploded = false;
    for (let i = 0; i < 60 && !exploded; i++) {
      step(w, NO_INPUT);
      exploded = w.events.some((e) => e.e === 'explode');
      w.events.length = 0;
    }
    expect(exploded).toBe(true);
  });

  it('tracks never run along the first row or next to each other (each tunnel is drawn over a plain side panel)', () => {
    let levels = 0;
    for (let l = 1; l <= LEVEL_COUNT; l++) {
      if (levelType(l) !== 'train') continue;
      levels++;
      const rows = createLevel(l, loadoutOf(defaultProgress())).hazards.trains!.tracks.map((t) => t.row).sort((a, b) => a - b);
      expect(rows[0]).toBeGreaterThanOrEqual(2);
      expect(rows[rows.length - 1]).toBeLessThanOrEqual(ROWS - 2);
      for (let k = 1; k < rows.length; k++) expect(rows[k]! - rows[k - 1]!).toBeGreaterThanOrEqual(2);
    }
    expect(levels).toBeGreaterThan(10);
  });
});

describe('level progression (owner: no jumping ahead)', () => {
  it('you are on the first level not cleared; a level opens only once every level before it is cleared', () => {
    expect(frontier([])).toBe(1);
    expect(frontier([1, 2, 3])).toBe(4);
    expect(frontier([3, 1, 2])).toBe(4);
    expect(frontier([1, 2, 4, 77])).toBe(3);
    expect(frontier([2, 3])).toBe(1);
    expect(frontier(Array.from({ length: LEVEL_COUNT - 1 }, (_, i) => i + 1))).toBe(LEVEL_COUNT);
    expect(frontier(Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1))).toBe(LEVEL_COUNT);
  });
});

describe('boss dash', () => {
  it('Locomotor charges the whole outlined lane, whatever is in front of it', () => {
    const w = createLevel(80, loadoutOf(defaultProgress()));
    const b = w.boss!;
    w.player.hp = w.player.maxHp = 1e9;
    w.player.x = b.x - 6;
    w.player.y = 6;
    let checked = 0;
    for (let i = 0; i < 60 * 60 && checked < 2; i++) {
      w.viewX0 = 0;
      w.viewX1 = w.W;
      w.player.hp = w.player.maxHp;
      step(w, NO_INPUT);
      w.events.length = 0;
      // Its charge kills (owner, 2026-12-18): back up at once.
      w.player.dead = false;
      if (b.action === 'dash') {
        const to = b.mem!.to!;
        const d = b.dashDir!;
        while (b.action === 'dash') {
          step(w, NO_INPUT);
          w.events.length = 0;
          w.player.hp = w.player.maxHp;
          w.player.dead = false;
        }
        const at = d === 1 || d === 3 ? b.x : b.y;
        expect(Math.abs(at - to)).toBeLessThan(0.6);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('remote bombs (owner rework)', () => {
  const setup = (lv: number) => {
    const prog = defaultProgress();
    prog.owned = ['remote'];
    prog.equipped.bomb = 'remote';
    prog.cat.bomb = lv;
    const w = createLevel(3, loadoutOf(prog));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.load.bombs = 3;
    w.player.hp = w.player.maxHp = 1e9;
    return w;
  };
  const tap = (over: Partial<Input>): Input => ({ ...NO_INPUT, ...over });
  it('every bomb is a remote bomb that ticks down by itself, 4 s at every level (owner, 2026-12-29)', () => {
    for (const lv of [0, 3, 5]) {
      const w = setup(lv);
      step(w, tap({ bomb: true }));
      const b = w.bombs[0]!;
      expect(b.kind).toBe('remote');
      expect(b.maxFuse).toBe(4);
      let t = 0;
      while (w.bombs.length && t < 20) {
        step(w, NO_INPUT);
        w.events.length = 0;
        t += 1 / 60;
      }
      expect(Math.abs(t - 4)).toBeLessThan(0.1);
    }
  });
  it('deals 75% of your damage, +5% a level, all of it at level 5; other bombs always all of it (owner, 2026-12-29)', () => {
    const dealt = (lv: number, remote: boolean) => {
      const w = setup(lv);
      if (!remote) w.load.specials = {};
      w.load.damage = 1000;
      w.robots = [{ ...createLevel(3, loadoutOf(defaultProgress())).robots[0]!, x: 5, y: 3, hp: 1e6, maxHp: 1e6, state: 'walk' }];
      addBomb(w, 3, 3, 'normal').fuse = 0.05;
      for (let i = 0; i < 20; i++) step(w, NO_INPUT);
      return 1e6 - w.robots[0]!.hp;
    };
    const full = dealt(0, false);
    expect(full).toBeGreaterThan(0);
    for (let lv = 0; lv <= 5; lv++) expect(dealt(lv, true) / full).toBeCloseTo(0.75 + 0.05 * lv, 6);
    expect(dealt(5, false)).toBe(full);
  });
  it('the special button detonates them all instantly and never lays a bomb', () => {
    const w = setup(0);
    step(w, tap({ bomb: true }));
    w.player.x = 7;
    w.player.y = 7;
    step(w, tap({ bomb: true }));
    expect(w.bombs.length).toBe(2);
    w.player.x = 12;
    w.player.y = 3;
    w.events.length = 0;
    step(w, tap({ specialDown: true, specialHeld: true }));
    expect(w.bombs.length).toBe(0);
    expect(w.events.filter((e) => e.e === 'explode').length).toBe(2);
    // Pressing it with no bombs out does nothing, and lays nothing.
    for (let i = 0; i < 30; i++) step(w, tap({ specialDown: i === 0, specialHeld: true }));
    expect(w.bombs.length).toBe(0);
  });
});

describe('kicker bot AI (owner: goes out of its way to kick)', () => {
  it('walks to the spot behind a bomb lined up with the cadet and kicks it', () => {
    const w = createLevel(55, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    // Three steps from the kicking spot (9, 5), not next to the bomb.
    w.robots = [makeRobot(w, 'splitter', 11, 6, false)];
    const r = w.robots[0]!;
    r.aggro = Infinity;
    r.kickCd = 0;
    w.player.x = 3;
    w.player.y = 5;
    w.player.hp = w.player.maxHp = 1e9;
    w.bombs.push({ id: 500, x: 8, y: 5, fuse: 2.2, maxFuse: 2.2, kind: 'normal', golden: false, range: 2, damage: 1, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    let kicked = false;
    for (let i = 0; i < 60 * 2 && !kicked; i++) {
      w.viewX0 = 0;
      w.viewX1 = w.W;
      step(w, NO_INPUT);
      kicked = w.events.some((e) => e.e === 'kick');
      w.events.length = 0;
    }
    expect(kicked).toBe(true);
  });
});

describe('piercing flames and a crumbling brick (owner report, 2026-12-29)', () => {
  // A brick at (9, 5) another blast has just broken, bricks still standing behind it at 10 and 11; a bomb at (7, 5).
  const setup = (pierce: boolean, belt: boolean) => {
    const prog = defaultProgress();
    prog.basic.range = 5;
    if (pierce) {
      prog.owned = ['pierce'];
      prog.equipped.flame = 'pierce';
    }
    const w = createLevel(1, loadoutOf(prog));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.player.x = 20;
    w.player.y = 9;
    for (const x of [10, 11]) w.tiles[5 * w.W + x] = Tile.Soft;
    w.collapse.set(5 * w.W + 9, 0.5);
    const b = addBomb(w, 7, 5, 'normal', { by: 0, golden: false });
    if (belt) {
      // Carried down to its row by a belt, 0.1 s before it goes off.
      const dirs = new Int8Array(w.W * w.H).fill(-1);
      for (let y = 2; y < 5; y++) dirs[y * w.W + 7] = 2;
      w.hazards.belt = { dirs, speed: 1.6 };
      b.y = 4.4;
      b.slideDir = 2;
      b.slideSpeed = 1.6;
    }
    b.fuse = 0.1;
    return w;
  };
  for (const belt of [false, true]) {
    it(`${belt ? 'off a belt' : 'lying still'}: they go on through it and break the next one, as through a standing brick`, () => {
      const w = setup(true, belt);
      for (let k = 0; k < 9; k++) updateBombs(w, STEP);
      expect(w.bombs.length).toBe(0);
      expect([10, 11].map((x) => w.tiles[5 * w.W + x])).toEqual([Tile.Floor, Tile.Soft]);
      // The crumbling cell itself still holds no fire.
      expect(w.explosions[0]!.cells.some((c) => c.y === 5 && c.x === 9)).toBe(false);
    });
  }
  it('ordinary flames still stop at it', () => {
    const w = setup(false, false);
    for (let k = 0; k < 9; k++) updateBombs(w, STEP);
    expect([10, 11].map((x) => w.tiles[5 * w.W + x])).toEqual([Tile.Soft, Tile.Soft]);
  });
  it('robots know: the cell behind the crumbling brick is no cover', () => {
    const at = (pierce: boolean) => {
      const w = setup(pierce, false);
      w.tiles[5 * w.W + 10] = Tile.Floor;
      return dangerMap(w)[5 * w.W + 10];
    };
    expect([at(true), at(false)]).toEqual([1, 0]);
  });
});

describe('robots read piercing flames (owner)', () => {
  it('a brick the blast will pierce is no cover in the robots danger map', () => {
    const make = (pierce: boolean) => {
      const prog = defaultProgress();
      if (pierce) {
        prog.owned = ['pierce'];
        prog.equipped.flame = 'pierce';
      }
      const w = createLevel(1, loadoutOf(prog));
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
      w.tiles[5 * w.W + 7] = Tile.Soft;
      w.bombs.push({ id: 600, x: 5, y: 5, fuse: 2.2, maxFuse: 2.2, kind: 'normal', golden: false, range: 5, damage: 1, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
      return { w, map: dangerMap(w) };
    };
    const plain = make(false);
    expect(plain.map[5 * plain.w.W + 8]).toBe(0);
    const pierced = make(true);
    expect(pierced.map[5 * pierced.w.W + 8]).toBe(1);
    expect(pierced.map[5 * pierced.w.W + 7]).toBe(0);
  });
});

describe('this round (owner)', () => {
  it('robots have no moment of invulnerability after a hit (owner, 2026-12-29)', () => {
    const w = createLevel(5, loadoutOf(defaultProgress()));
    const r = w.robots[0]!;
    r.hp = r.maxHp = 100;
    damageRobot(w, r, 10);
    damageRobot(w, r, 10);
    expect(r.hp).toBe(80);
  });
  it('a laser beam no longer sets a bomb off (owner, 2026-12-19); it keeps its own fuse', () => {
    let l = 31;
    while (levelType(l) !== 'laser') l++;
    const w = createLevel(l, loadoutOf(defaultProgress()));
    const beam = w.hazards.beams[0]!;
    const horiz = beam.y0 === beam.y1;
    const bx = horiz ? Math.min(beam.x0, beam.x1) + 1 : beam.x0;
    const by = horiz ? beam.y0 : Math.min(beam.y0, beam.y1) + 1;
    w.bombs.push({ id: 700, x: bx, y: by, fuse: 99, maxFuse: 99, kind: 'normal', golden: false, range: 2, damage: 1, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    w.player.hp = w.player.maxHp = 1e9;
    for (let i = 0; i < 30; i++) step(w, NO_INPUT);
    expect(w.bombs.find((b) => b.id === 700)?.fuse).toBeGreaterThan(98);
  });
});

describe('round: toxic, held bombs, kicker reach, asteroids, smarter robots (owner)', () => {
  const open = (level = 1) => {
    const w = createLevel(level, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.player.hp = w.player.maxHp = 1e9;
    w.viewX0 = 0;
    w.viewX1 = w.W;
    return w;
  };
  const bomb = (id: number, x: number, y: number, fuse = 3) =>
    ({ id, x, y, fuse, maxFuse: fuse, kind: 'normal' as const, golden: false, range: 2, damage: 1, owner: 'player' as const, slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });

  it('kicked bombs slide at half speed through toxic sludge', () => {
    const run = (toxic: boolean) => {
      const w = open();
      if (toxic) {
        w.hazards.toxic = new Uint8Array(w.W * w.H);
        for (let x = 1; x < w.W - 1; x++) w.hazards.toxic[5 * w.W + x] = 1;
      }
      w.player.y = 9;
      const b = { ...bomb(800, 3, 5, 9), slideDir: 1 as Dir, slideSpeed: 6, kicked: true, kickDir: 1 as Dir, kickSpeed: 6 };
      w.bombs.push(b);
      for (let i = 0; i < 30; i++) step(w, NO_INPUT);
      return b.x - 3;
    };
    const ratio = run(true) / run(false);
    expect(ratio).toBeGreaterThan(0.4);
    expect(ratio).toBeLessThan(0.6);
  });

  it('sludge slows the cadet by a third', () => {
    const run = (toxic: boolean) => {
      const w = open();
      if (toxic) w.hazards.toxic = new Uint8Array(w.W * w.H).fill(1);
      // No robots left: the way to the portal would dry up (clearWay.ts).
      w.portal.lookAt = Infinity;
      w.player.x = 3;
      w.player.y = 5;
      for (let i = 0; i < 30; i++) step(w, { ...NO_INPUT, dir: 1 });
      return w.player.x - 3;
    };
    expect(run(true) / run(false)).toBeCloseTo(0.67, 1);
  });

  it('holding the bomb button keeps laying bombs: a 0.25 s wait for the first, then at once', () => {
    const w = open();
    w.load.bombs = 5;
    w.player.x = 5;
    w.player.y = 5;
    step(w, { ...NO_INPUT, bomb: true, bombHeld: true });
    expect(w.bombs.length).toBe(1);
    w.player.x = 9;
    w.player.y = 7;
    let t = 0;
    while (w.bombs.length < 2 && t < 2) {
      step(w, { ...NO_INPUT, bombHeld: true });
      t += 1 / 60;
    }
    expect(w.bombs.length).toBe(2);
    expect(t).toBeGreaterThan(0.2);
    expect(t).toBeLessThan(0.3);
    // After that first wait, each new free cell gets a bomb straight away.
    w.player.x = 11;
    step(w, { ...NO_INPUT, bombHeld: true });
    expect(w.bombs.length).toBe(3);
    // Standing on its own bomb, a held button never fires the double tap.
    for (let i = 0; i < 60; i++) step(w, { ...NO_INPUT, bombHeld: true });
    expect(w.bombs.length).toBe(3);
  });

  it('the kicker reaches a bomb two tiles off and kicks it your general way, not only when lined up', () => {
    const w = open(55);
    w.robots = [makeRobot(w, 'splitter', 10, 5, false)];
    const r = w.robots[0]!;
    r.kickCd = 0;
    r.aggro = Infinity;
    w.player.x = 4;
    w.player.y = 7; // two rows off the bomb's lane
    w.bombs.push(bomb(801, 8, 5));
    step(w, NO_INPUT);
    expect(w.bombs[0]!.kicked).toBe(true);
    expect(w.bombs[0]!.slideDir).toBe(3);
  });

  it('the kicker does not kick a bomb away from you', () => {
    const w = open(55);
    w.robots = [makeRobot(w, 'splitter', 10, 5, false)];
    w.robots[0]!.kickCd = 0;
    w.player.x = 13;
    w.player.y = 5;
    w.bombs.push(bomb(802, 8, 5));
    step(w, NO_INPUT);
    expect(w.bombs[0]!.kicked).toBe(false);
  });

  it('asteroid shockwaves reach further on later levels, pushing harder near the impact', () => {
    expect(asteroidKnockRadius(140)).toBeGreaterThan(asteroidKnockRadius(24));
    const push = (d: number) => {
      const w = open();
      w.player.x = 5 + d;
      w.player.y = 5;
      knockPlayer(w, 5, 5, asteroidKnockRadius(100), 3);
      return w.player.kbLeft;
    };
    expect(push(3)).toBeGreaterThan(0);
    expect(push(1)).toBeGreaterThan(push(3));
  });

  it('the green hunter has half its wits up to level 50, in every mode, and all of them from 60 (owner, 2026-12-18)', () => {
    expect(robotWits('hunter', 20)).toBe(0.5);
    expect(robotWits('hunter', 50)).toBe(0.5);
    expect(robotWits('hunter', 55)).toBeCloseTo(0.75);
    expect(robotWits('hunter', 60)).toBe(1);
    expect(robotWits('walker', 20)).toBe(1);
    // Careful hunters (who keep out of every blast line) are half as common on level 20 as on level 70.
    const careful = (level: number) => {
      const w = open(level);
      let n = 0;
      for (let i = 0; i < 4000; i++) if (makeRobot(w, 'hunter', 5, 5, false).ai === 'cautious') n++;
      return n / 4000;
    };
    // Half as common on level 20 as from level 60 on (35% plus the general pool's share, 44% in all).
    expect(careful(70)).toBeGreaterThan(0.4);
    expect(careful(20)).toBeGreaterThan(0.19);
    expect(careful(20)).toBeLessThan(0.26);
    // In Survival too: its robots are those of the level they stand for.
    const sw = createSurvival({ type: 'regular', escalating: false, players: 1, seed: 3, difficulty: 'hard' });
    sw.info.level = 20;
    let n = 0;
    for (let i = 0; i < 4000; i++) if (makeRobot(sw, 'hunter', 5, 5, false).ai === 'cautious') n++;
    expect(n / 4000).toBeLessThan(0.26);
    // A hunter that would dodge a blast about to go off does so half as often: about 35% of the time.
    const dodges = (kind: 'hunter' | 'walker') => {
      const w = open(20);
      let k = 0;
      for (let i = 0; i < 2000; i++) {
        w.bombs = [{ id: 1, x: 7, y: 5, fuse: 0.05, maxFuse: 2, kind: 'normal', golden: false, range: 4, damage: 20, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 }];
        const r = makeRobot(w, kind, 5, 5, false);
        r.ai = 'dodger';
        r.awake = true;
        r.cooldown = 99;
        w.robots = [r];
        updateRobots(w, 1 / 60);
        if (r.ty !== 5) k++;
      }
      return k / 2000;
    };
    // (One that doesn't dodge still walks out of the line now and then: 70% plus a share, against 35% plus more.)
    const walker = dodges('walker');
    const hunter = dodges('hunter');
    expect(walker).toBeGreaterThan(0.75);
    expect(hunter).toBeLessThan(walker - 0.1);
  });

  it('robots get smarter with the level: hurt robots back off sometimes late on, never on level 1', () => {
    expect(aiSmarts(1)).toBe(0);
    expect(aiSmarts(150)).toBe(1);
    const backOff = (level: number) => {
      const w = open(level);
      let n = 0;
      for (let i = 0; i < 40; i++) {
        const r = makeRobot(w, 'walker', 5, 5, false);
        r.hp = r.maxHp = 1000;
        damageRobot(w, r, 1);
        if ((r.retreatT ?? 0) > 0) n++;
      }
      return n;
    };
    expect(backOff(1)).toBe(0);
    expect(backOff(140)).toBeGreaterThan(5);
  });
});

describe('round: hook, charger overrun, scrap piles (owner)', () => {
  const open = (level: number) => {
    const w = createLevel(level, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.hazards.pads = [];
    w.player.hp = w.player.maxHp = 1e9;
    w.viewX0 = 0;
    w.viewX1 = w.W;
    return w;
  };
  it("a charger's dash hits whoever is in its way however fast it goes (Survival's robots never stop speeding up)", () => {
    const w = createLevel(1, baseLoad());
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.info = { ...w.info, speedScale: 10 };
    const r = makeRobot(w, 'charger', 5, 5, false);
    w.robots = [r];
    Object.assign(r, { state: 'dash', dir: 1, dashLeft: 8, dashHit: false, tx: 6, ty: 5 });
    // 100 tiles/s: well over a tile and a half in a step, past the cadet standing between two of them.
    w.player.x = 5.9;
    w.player.y = 5;
    const hp = w.player.hp;
    step(w, NO_INPUT);
    expect(r.x).toBeGreaterThan(6.4);
    expect(w.player.hp).toBeLessThan(hp);
  });

  it('past level 10 a yellow walker lined up with you hooks you and reels you in', () => {
    const w = open(41);
    w.robots = [makeRobot(w, 'walker', 12, 5, false)];
    const r = w.robots[0]!;
    r.cooldown = 0;
    r.aggro = Infinity;
    w.player.x = 8;
    w.player.y = 5;
    let hooked = false;
    for (let i = 0; i < 90 && !hooked; i++) {
      step(w, NO_INPUT);
      hooked = w.events.some((e) => e.e === 'hooked');
      w.events.length = 0;
    }
    expect(hooked).toBe(true);
    // Reeled in next to it within a second (where it walks after that is up to its AI).
    let closest = Infinity;
    for (let i = 0; i < 60; i++) {
      step(w, NO_INPUT);
      closest = Math.min(closest, Math.abs(w.player.x - r.x));
    }
    expect(closest).toBeLessThan(1.6);
  });
  it('the hook reaches as far as the laser bot\'s beam (owner), which grows with the level: short early on (owner, 2026-12-18)', () => {
    expect(HOOK_RANGE).toBe(LASER_RANGE);
    // 4 tiles to level 14, one more every 15 levels, 10 from level 90.
    expect([1, 10, 14, 15, 30, 45, 60, 75, 89, 90, 150].map(laserRange)).toEqual([4, 4, 4, 5, 6, 7, 8, 9, 9, 10, 10]);
    const aimsFrom = (gap: number, level: number, kind: 'walker' | 'laser') => {
      const w = open(level);
      w.robots = [makeRobot(w, kind, 4 + gap, 5, false)];
      const r = w.robots[0]!;
      r.cooldown = 0;
      r.aggro = Infinity;
      w.player.x = 4;
      w.player.y = 5;
      // The first decision at its starting cell, before it has walked any closer.
      for (let i = 0; i < 3; i++) {
        step(w, NO_INPUT);
        if (w.events.some((e) => e.e === (kind === 'walker' ? 'hookAim' : 'laserCharge'))) return Math.abs(r.x - w.player.x);
        w.events.length = 0;
      }
      return null;
    };
    for (const level of [30, 90]) {
      expect(aimsFrom(laserRange(level), level, 'walker')).toBe(laserRange(level));
      expect(aimsFrom(laserRange(level) + 1, level, 'walker')).toBeNull();
    }
    for (const level of [5, 10, 60, 100]) {
      expect(aimsFrom(laserRange(level), level, 'laser')).toBe(laserRange(level));
      expect(aimsFrom(laserRange(level) + 1, level, 'laser')).toBeNull();
    }
  });
  it('a laser shot covers exactly the cells it aims over, up to its reach, and walls stop it', () => {
    for (const level of [5, 100]) {
      const w = open(level);
      const r = makeRobot(w, 'laser', 2, 5, false);
      const cells = beamCells(w, r, 1);
      const free = cells.length;
      expect(free).toBeLessThanOrEqual(laserRange(level));
      for (const c of cells) expect(c.y).toBe(5);
    }
  });
  it('robot animations run 80% as fast on level 1, back to full pace by level 50 (owner, 2026-12-18), the walk itself unchanged', () => {
    expect([1, 25, 50, 100].map((l) => Math.round(robotAnimPace(l) * 1000) / 1000)).toEqual([0.8, 0.898, 1, 1]);
  });
  it('walkers on level 10 and below never hook', () => {
    const w = open(10);
    w.robots = [makeRobot(w, 'walker', 12, 5, false)];
    w.robots[0]!.cooldown = 0;
    w.player.x = 8;
    w.player.y = 5;
    for (let i = 0; i < 120; i++) {
      step(w, NO_INPUT);
      expect(w.events.some((e) => e.e === 'hookAim')).toBe(false);
      w.events.length = 0;
    }
  });
  it('the charger stops 3 tiles past where you stood', () => {
    const w = open(30);
    w.robots = [makeRobot(w, 'charger', 25, 5, false)];
    const r = w.robots[0]!;
    r.cooldown = 0;
    r.aggro = Infinity;
    w.player.x = 15;
    w.player.y = 5;
    let dashed = false;
    for (let i = 0; i < 240; i++) {
      step(w, NO_INPUT);
      if (r.state === 'dash') {
        dashed = true;
        w.player.y = 9; // out of the way: it runs on past
      }
      w.events.length = 0;
      if (dashed && r.state !== 'dash') break;
    }
    expect(dashed).toBe(true);
    expect(r.x).toBe(12);
  });
  it('bigger scrap drops look bigger', () => {
    expect(scrapTier(60, 1)).toBe(0);
    expect(scrapTier(60, 15)).toBe(1);
    expect(scrapTier(60, 300)).toBe(2);
  });
});

describe('held bomb delay (owner)', () => {
  it('the second tile you walk onto always gets a bomb, at any speed', async () => {
    const { bombRepeat } = await import('./player');
    for (let lv = 0; lv <= 10; lv++) {
      const speed = 3 + 0.3 * lv;
      expect(bombRepeat(speed)).toBeCloseTo(Math.min(0.25 - 0.01 * lv, 0.95 / speed), 5);
      // Pressed just before leaving the first tile: about a tile of walking before the second one is left behind.
      expect(bombRepeat(speed) * speed).toBeLessThan(1);
    }
  });
});

describe('round: air bubbles, big asteroids, black ice, deaths, scrap bursts (owner)', () => {
  const firstOf = (type: string, from = 50) => {
    let l = from;
    while (levelType(l) !== type || isBossLevel(l)) l++;
    return l;
  };
  const open = (level: number) => {
    const w = createLevel(level, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.player.hp = w.player.maxHp = 1e9;
    w.viewX0 = 0;
    w.viewX1 = w.W;
    return w;
  };

  it('later water levels: a much smaller tank, and reachable air bubbles that refill it', () => {
    expect(waterTank(30, 40)).toBeGreaterThan(150);
    expect(waterTank(50, 60)).toBe(60);
    expect(waterTank(150, 60)).toBe(35);
    const w = createLevel(firstOf('water'), loadoutOf(defaultProgress()));
    const pockets = w.hazards.water!.pockets!;
    expect(pockets.length).toBeGreaterThan(2);
    const seen = reachable(w);
    for (const a of pockets) expect(seen.has(a.y * w.W + a.x)).toBe(true);
    w.robots = [];
    w.player.hp = w.player.maxHp = 1e9;
    w.hazards.water!.left = 5;
    w.player.x = pockets[0]!.x;
    w.player.y = pockets[0]!.y;
    for (let i = 0; i < 60; i++) step(w, NO_INPUT);
    expect(w.hazards.water!.left).toBeGreaterThan(20);
  });

  it("one OXYGEN LOW warning on a tank's way down, at a quarter, and another only after a refill past it (owner, 2026-12-17: far too many)", () => {
    const w = open(firstOf('water'));
    const water = w.hazards.water!;
    const p2 = addPlayer(w, loadoutOf(defaultProgress()), 3, 3);
    const pocket = water.pockets![0]!;
    const away = (p: typeof p2) => {
      p.x = pocket.x > 6 ? 2 : w.W - 3;
      p.y = 2;
    };
    away(w.player);
    away(p2);
    const lows: number[] = [];
    const runFor = (sec: number) => {
      for (let i = 0; i < Math.round(sec * 60); i++) {
        step(w, [NO_INPUT, NO_INPUT]);
        for (const e of w.events) if (e.e === 'oxygenLow') lows.push(e.pid);
        w.events.length = 0;
      }
    };
    // From a third of the tank down to almost nothing: one each, the second cadet's too.
    water.left = water.total * 0.33;
    p2.oxygen = water.total * 0.33;
    runFor(water.total * 0.3);
    expect(lows.sort()).toEqual([0, 1]);
    // Topped up past a quarter in a bubble, then away again: one more as it runs down past a quarter.
    w.player.x = pocket.x;
    w.player.y = pocket.y;
    runFor(1.5);
    expect(water.left).toBeGreaterThan(water.total * 0.4);
    away(w.player);
    p2.oxygen = water.total;
    runFor(water.total * 0.35);
    expect(lows.sort()).toEqual([0, 0, 1]);
  });

  it('later asteroid levels: 2x2 and 3x3 rocks, rarer than 1x1', () => {
    const count = (level: number) => {
      const n: number[] = [0, 0, 0, 0];
      for (let i = 0; i < 1000; i++) n[asteroidSize(level, i / 1000)]! += 1;
      return n;
    };
    expect(count(40)).toEqual([0, 1000, 0, 0]);
    const late = count(120);
    expect(late[3]).toBeGreaterThan(0);
    expect(late[2]).toBeGreaterThan(0);
    expect(late[1]).toBeGreaterThan(late[2]! + late[3]!);
  });

  it('a big rock kills anywhere in its footprint; a wall between you and the impact blocks its shockwave', () => {
    const w = open(120);
    const cells = [{ x: 10, y: 5 }, { x: 11, y: 5 }, { x: 10, y: 6 }, { x: 11, y: 6 }];
    const strike = () => w.telegraphs.push({ id: 900, cells, t: 0, total: 1.7, damage: 0, style: 'asteroid', hpFraction: 0.45, knockback: true, hold: 0, fired: false, kbRadius: 6, kbDist: 3, kbWalls: true });
    // Out in the open, 3 tiles away: pushed.
    w.player.x = 14;
    w.player.y = 5;
    strike();
    updateAttacks(w, 1 / 60);
    expect(w.player.kbLeft).toBeGreaterThan(0);
    // Behind a wall: not pushed.
    w.telegraphs = [];
    w.player.kbLeft = 0;
    w.tiles[5 * w.W + 13] = Tile.Hard;
    strike();
    updateAttacks(w, 1 / 60);
    expect(w.player.kbLeft).toBe(0);
    // In the footprint (not its first cell): dead.
    w.telegraphs = [];
    w.player.x = 11;
    w.player.y = 6;
    strike();
    updateAttacks(w, 1 / 60);
    expect(w.player.dead).toBe(true);
  });

  it('black ice: no control, you slide straight across; magnet skates make it plain ice', () => {
    const run = (magnet: boolean) => {
      const prog = defaultProgress();
      if (magnet) {
        prog.owned = ['magnet'];
        prog.equipped.move = 'magnet';
      }
      const w = createLevel(firstOf('ice'), loadoutOf(prog));
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
      w.robots = [];
      w.hazards.pads = [];
      w.hazards.ice = null;
      w.player.hp = w.player.maxHp = 1e9;
      w.hazards.blackIce = new Uint8Array(w.W * w.H);
      for (let x = 5; x <= 12; x++) w.hazards.blackIce[5 * w.W + x] = 1;
      w.player.x = 3;
      w.player.y = 5;
      for (let i = 0; i < 60 && w.player.x < 5.2; i++) step(w, { ...NO_INPUT, dir: 1 });
      // On the black ice now: press the other way.
      const x0 = w.player.x;
      for (let i = 0; i < 20; i++) step(w, { ...NO_INPUT, dir: 3 });
      return w.player.x - x0;
    };
    expect(run(false)).toBeGreaterThan(1); // kept sliding right, ignoring the input
    expect(run(true)).toBeLessThan(1); // magnet: plain ice, it can brake and turn
    expect(createLevel(firstOf('ice'), loadoutOf(defaultProgress())).hazards.blackIce?.some((v) => v === 1)).toBe(true);
  });

  it('death kinds: own fire burns, lasers and sludge power down, hits smash', () => {
    expect(deathKindOf('your own bomb')).toBe('burn');
    expect(deathKindOf('a laser beam')).toBe('shutdown');
    expect(deathKindOf('a laser bot')).toBe('shutdown');
    expect(deathKindOf('toxic sludge')).toBe('shutdown');
    expect(deathKindOf('running out of oxygen')).toBe('shutdown');
    expect(deathKindOf('a walker bot')).toBe('kinetic');
    expect(deathKindOf('an asteroid')).toBe('kinetic');
    expect(deathKindOf('a train')).toBe('kinetic');
  });

  it('scraps burst out of a wreck and land before they can be picked up', () => {
    const w = open(30);
    const r = makeRobot(w, 'walker', 8, 5, false);
    w.robots = [r];
    w.player.x = 8;
    w.player.y = 5;
    w.player.x = 20;
    killRobot(w, r);
    const scraps = w.pickups.filter((p) => p.kind === 'gold');
    expect(scraps.length).toBeGreaterThan(0);
    for (const pk of scraps) {
      expect(pk.fromX).toBe(8);
      expect(pk.fromY).toBe(5);
    }
    // Standing right on one: not collected mid-flight.
    w.player.x = scraps[0]!.x;
    w.player.y = scraps[0]!.y;
    const n = w.pickups.length;
    for (let t = 0; t < SCRAP_BURST - 0.05; t += 1 / 60) step(w, NO_INPUT);
    expect(w.pickups.length).toBe(n);
  });
});

describe('round: golden flame, kicker intercepts, trains, burn timing (owner)', () => {
  const open = (level: number) => {
    const w = createLevel(level, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.hazards.pads = [];
    w.player.hp = w.player.maxHp = 1e9;
    w.viewX0 = 0;
    w.viewX1 = w.W;
    return w;
  };
  const bomb = (id: number, x: number, y: number, golden: boolean, damage = 20) =>
    ({ id, x, y, fuse: 0, maxFuse: 2, kind: 'normal' as const, golden, range: 2, damage, owner: 'player' as const, slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });

  it('a golden flame destroys any robot in one hit, even right after another hit; a normal one does not', () => {
    for (const golden of [false, true]) {
      const w = open(80);
      w.player.x = 1;
      w.player.y = 1;
      const r = makeRobot(w, 'hunter', 8, 5, false);
      r.hp = r.maxHp = 5000;
      w.robots = [r];
      damageRobot(w, r, 1); // just hit
      explode(w, bomb(1, 7, 5, golden));
      expect(r.state === 'dying', `golden ${golden}`).toBe(golden);
    }
  });

  it('a golden flame deals bosses double damage', () => {
    const loss = (golden: boolean) => {
      const w = createLevel(30, loadoutOf(defaultProgress()));
      w.robots = [];
      const b = w.boss!;
      Object.assign(b, { visible: true, invulnerable: false, awake: true, hp: 1e6, maxHp: 1e6, enraged: true });
      w.player.x = 1;
      w.player.y = 1;
      const before = b.hp;
      explode(w, bomb(1, Math.round(b.x), Math.round(b.y), golden, 40));
      return before - b.hp;
    };
    expect(loss(false)).toBe(40);
    expect(loss(true)).toBe(40 * GOLDEN_BOSS_MULT);
  });

  it('golden bombs are rolled when laid, remote bombs included, so they can be drawn golden at once', () => {
    const prog = defaultProgress();
    prog.owned = ['remote', 'golden'];
    prog.equipped.bomb = 'remote';
    prog.equipped.flame = 'golden';
    const w = createLevel(80, loadoutOf(prog));
    w.load.cat.flame = 15; // a 100% chance, to make it certain here
    const b = addBomb(w, 3, 6, 'normal');
    expect(b.kind).toBe('remote');
    expect(b.golden).toBe(true);
  });

  it('the kicker steps into the lane of a bomb you kicked, stops it and kicks it straight back', () => {
    const w = open(55);
    const r = makeRobot(w, 'splitter', 12, 6, false);
    r.kickCd = 0;
    r.aggro = Infinity;
    w.robots = [r];
    w.player.x = 3;
    w.player.y = 5;
    w.bombs.push({ ...bomb(7, 5, 5, false), fuse: 6, maxFuse: 6, slideDir: 1 as Dir, slideSpeed: 6, kicked: true, kickedBy: 'player' as const, kickDir: 1 as Dir, kickSpeed: 6 });
    const b = w.bombs[0]!;
    let enteredLane = false;
    let kickedBack = false;
    for (let i = 0; i < 60 * 3 && !kickedBack; i++) {
      step(w, NO_INPUT);
      if (Math.round(r.y) === 5) enteredLane = true;
      kickedBack = b.kickedBy === 'robot' && b.slideDir === 3;
      w.events.length = 0;
    }
    expect(enteredLane).toBe(true);
    expect(kickedBack).toBe(true);
    // It never got past the kicker.
    expect(b.x).toBeLessThan(12);
  });

  it('the kicker ignores bombs it kicked itself: it goes into their line no more than it wanders there anyway', () => {
    // How often it is on the bomb's line after 20 steps, over 100 random streams (one stream was luck: it wanders).
    const rate = (by: 'robot' | 'player' | null) => {
      let n = 0;
      for (let k = 0; k < 100; k++) {
        const w = open(55);
        for (let j = 0; j < k; j++) w.rng.next();
        const r = makeRobot(w, 'splitter', 12, 6, false);
        r.kickCd = 0;
        w.robots = [r];
        w.player.x = 3;
        w.player.y = 9;
        if (by) w.bombs.push({ ...bomb(8, 5, 5, false), fuse: 6, maxFuse: 6, slideDir: 1 as Dir, slideSpeed: 6, kicked: true, kickedBy: by, kickDir: 1 as Dir, kickSpeed: 6 });
        for (let i = 0; i < 20; i++) step(w, NO_INPUT);
        if (Math.round(r.y) === 5) n++;
      }
      return n / 100;
    };
    const own = rate('robot');
    expect(Math.abs(own - rate(null))).toBeLessThan(0.1);
    expect(own).toBeLessThan(0.45);
    // One you kicked it goes after.
    expect(rate('player')).toBeGreaterThan(0.9);
  });


  it('trains get faster level by level, all through the campaign', () => {
    expect(trainSpeed(26)).toBe(13);
    expect(trainSpeed(146)).toBe(20);
    expect(trainSpeed(120)).toBeGreaterThan(trainSpeed(100));
    expect(trainSpeed(100)).toBeGreaterThan(trainSpeed(60));
  });

  it('burning to ash plays out a little longer before the level is lost', () => {
    const lostAfter = (cause: string) => {
      const w = open(5);
      killRobotsOff(w);
      w.player.hp = 1;
      damagePlayerFor(w, cause);
      let t = 0;
      while (w.status === 'play' && t < 5) {
        step(w, NO_INPUT);
        t += 1 / 60;
      }
      return t;
    };
    expect(lostAfter('your own bomb')).toBeCloseTo(BURN_DEATH_TIME, 1);
    expect(lostAfter('a walker bot')).toBeCloseTo(DEATH_TIME, 1);
  });
});

function killRobotsOff(w: World): void {
  w.robots = [];
}

function damagePlayerFor(w: World, cause: string): void {
  w.player.hp = 0;
  w.player.dead = true;
  w.player.deadT = 0;
  w.player.deathCause = cause;
  w.player.deathKind = deathKindOf(cause);
}

describe('round: Echo Bombs, kick damage, golden and shield numbers, the cheat (owner, 2026-12-16)', () => {
  const open = (bomb: 'echo' | 'line' | null = 'echo', util: 'kick' | 'shield' | null = null, lv = 0) => {
    const load = loadoutOf(defaultProgress());
    load.specials = { ...(bomb ? { bomb } : {}), ...(util ? { util } : {}) };
    load.cat = { bomb: lv, move: 0, flame: 0, util: lv };
    const w = createLevel(1, load);
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.hazards.pads = [];
    w.player.x = 1;
    w.player.y = 1;
    w.player.hp = w.player.maxHp = 1e9;
    w.viewX0 = 0;
    w.viewX1 = w.W;
    return w;
  };
  const bomb = (id: number, x: number, y: number, damage = 20) =>
    ({ id, x, y, fuse: 0, maxFuse: 2, kind: 'normal' as const, golden: false, range: 3, damage, owner: 'player' as const, slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
  const sturdy = (w: World, x: number, y: number) => {
    const r = makeRobot(w, 'walker', x, y, false);
    r.hp = r.maxHp = 5000;
    r.speed = 0;
    w.robots.push(r);
    return r;
  };

  it('an echo bursts on the same cells 0.3 s later for its share of the damage', () => {
    for (const lv of [0, 5]) {
      const w = open('echo', null, lv);
      const r = sturdy(w, 8, 5);
      explode(w, bomb(1, 7, 5, 100));
      const first = w.explosions[0]!;
      expect(r.hp).toBe(5000 - 100);
      expect(w.echoes.length).toBe(1);
      let t = 0;
      while (!w.explosions.some((e) => e.echo) && t < 1) {
        step(w, NO_INPUT);
        t += 1 / 60;
      }
      // Within a frame of 0.3 s, on exactly the blast's cells.
      expect(Math.abs(t - SPECIAL_NUMBERS.echoDelay)).toBeLessThan(1 / 60 + 1e-9);
      const echo = w.explosions.find((e) => e.echo)!;
      expect(echo.cells.map((c) => `${c.x},${c.y}`)).toEqual(first.cells.map((c) => `${c.x},${c.y}`));
      // 30% with no upgrade, 100% at the top level (owner), even though the robot was hit 0.3 s ago.
      expect(SPECIAL_NUMBERS.echo(lv)).toBeCloseTo(lv === 0 ? 0.3 : 1);
      expect(r.hp).toBe(5000 - 100 - Math.round(100 * SPECIAL_NUMBERS.echo(lv)));
    }
  });

  it("a robot burning in lingering fire still takes every bomb's blast in full, whenever it lands (owner, 2026-12-18)", () => {
    // A bomb at every moment of the burn's half-second cycle: each one hurts for all its damage.
    for (let k = 0; k < 30; k++) {
      const load = loadoutOf(defaultProgress());
      load.specials = { flame: 'linger' };
      const w = createLevel(1, load);
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
      w.robots = [];
      w.hazards.pads = [];
      w.player.x = 1;
      w.player.y = 1;
      w.player.hp = w.player.maxHp = 1e9;
      const r = sturdy(w, 8, 5);
      // Burning ground under it, ticking away.
      w.lingers.push({ x: 8, y: 5, t: 30, tick: 0.5, damage: 7 });
      for (let i = 0; i < 60 + k; i++) step(w, NO_INPUT);
      const before = r.hp;
      explode(w, bomb(100 + k, 7, 5, 100));
      expect(before - r.hp, `bomb ${k} frames into the cycle`).toBeGreaterThanOrEqual(100);
      // And the burn goes on as before, tick after tick.
      const mid = r.hp;
      for (let i = 0; i < 61; i++) step(w, NO_INPUT);
      expect(mid - r.hp).toBeGreaterThanOrEqual(7 * 2);
    }
  });

  it('no echo without Echo Bombs; an echo sets off bombs in its way; robots keep out of an echo still to come', () => {
    const plain = open('line');
    explode(plain, bomb(1, 7, 5));
    expect(plain.echoes.length).toBe(0);
    const w = open('echo');
    explode(w, bomb(1, 7, 5));
    expect(dangerMap(w)[5 * w.W + 9]).toBe(1);
    // A bomb laid on the blast's cells after it went off.
    w.explosions = [];
    w.bombs.push({ ...bomb(2, 9, 5), fuse: 5, maxFuse: 5 });
    for (let i = 0; i < 25; i++) step(w, NO_INPUT);
    expect(w.bombs.find((b) => b.id === 2)?.chained ?? true).toBe(true);
  });

  it('an echo stops where a wall stands now', () => {
    const w = open('echo');
    explode(w, bomb(1, 7, 5));
    w.tiles[5 * w.W + 8] = Tile.Hard;
    for (let i = 0; i < 25 && !w.explosions.some((e) => e.echo); i++) step(w, NO_INPUT);
    const echo = w.explosions.find((e) => e.echo)!;
    expect(echo.cells.some((c) => c.y === 5 && c.x >= 8)).toBe(false);
    expect(echo.cells.some((c) => c.y === 5 && c.x === 6)).toBe(true);
  });

  it('kick: always 6 tiles/s (owner, 2026-12-18: 2 slower than 8); a kicked bomb still sliding deals 50% damage with no upgrade, 100% at the top level; one come to rest deals all of it', () => {
    expect(SPECIAL_NUMBERS.kickSpeed).toBe(6);
    for (const lv of [0, 3, 5]) {
      const w = open(null, 'kick', lv);
      const r = sturdy(w, 8, 5);
      explode(w, { ...bomb(1, 7, 5, 100), kickedByPlayer: true, slideDir: 1, slideSpeed: 6 });
      expect(r.hp).toBe(5000 - [50, 80, 100][[0, 3, 5].indexOf(lv)]!);
    }
    {
      // Stopped after the kick (owner, 2026-12-19): full damage.
      const w = open(null, 'kick', 0);
      const r = sturdy(w, 8, 5);
      explode(w, { ...bomb(1, 7, 5, 100), kickedByPlayer: true, slideDir: null });
      expect(r.hp).toBe(5000 - 100);
    }
    // The kick itself.
    const w = open(null, 'kick', 5);
    w.player.x = 5;
    w.player.y = 5;
    w.bombs.push({ ...bomb(9, 4, 5), fuse: 3, maxFuse: 3 });
    const press: Input = { dir: 3, mx: -1, my: 0, bomb: false, specialDown: false, specialHeld: false, specialUp: false };
    for (let i = 0; i < 12 && w.bombs[0]!.slideDir === null; i++) step(w, press);
    expect(w.bombs[0]!.slideSpeed).toBe(6);
    expect(w.bombs[0]!.kickedByPlayer).toBe(true);
  });

  it('golden flame 20-60% and flame shield 30-70% at category levels 1-5 (owner)', () => {
    expect([1, 2, 3, 4, 5].map((lv) => Math.round(SPECIAL_NUMBERS.goldenChance(lv) * 100))).toEqual([20, 30, 40, 50, 60]);
    expect([1, 2, 3, 4, 5].map((lv) => Math.round(SPECIAL_NUMBERS.shield(lv) * 100))).toEqual([30, 40, 50, 60, 70]);
  });

  it('the cheat opens every level and maxes everything; typed again, the save is back as it was', () => {
    const p = defaultProgress();
    p.gold = 1234;
    p.cleared = [1, 2, 3];
    p.unlocked = 4;
    p.owned = ['kick'];
    p.equipped.util = 'kick';
    const before = JSON.stringify(p);
    expect(toggleCheat(p)).toBe(true);
    expect(lastOpenLevel(p)).toBe(LEVEL_COUNT);
    for (const id of BASIC_UPGRADES) expect(p.basic[id]).toBe(BASIC[id].max);
    for (const c of CATEGORIES) {
      expect(p.cat[c]).toBe(CATEGORY_MAX);
      expect(p.equipped[c]).not.toBeNull();
    }
    expect(p.owned.length).toBe(SPECIAL_IDS.length);
    expect(p.equipped.util).toBe('kick');
    // Playing on with it: a new setting is kept when it is switched off, everything else goes back.
    p.gold = 99;
    p.settings.music = 0.1;
    expect(toggleCheat(p)).toBe(false);
    expect(p.cheat).toBeUndefined();
    expect(p.settings.music).toBe(0.1);
    p.settings.music = JSON.parse(before).settings.music;
    expect(JSON.stringify(p)).toBe(before);
    expect(lastOpenLevel(p)).toBe(4);
  });
});

describe('round: echoes through broken bricks, line bombs, lingering fire, bosses hit once per bomb (owner, 2026-12-16)', () => {
  const arena = (bomb: 'echo' | 'line' | null, flame: 'golden' | 'linger' | null = null, lv = 0, level = 1) => {
    const load = loadoutOf(defaultProgress());
    load.specials = { ...(bomb ? { bomb } : {}), ...(flame ? { flame } : {}) };
    load.cat = { bomb: lv, move: 0, flame: lv, util: 0 };
    load.bombs = 11;
    const w = createLevel(level, load);
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.hazards.pads = [];
    w.player.x = 1;
    w.player.y = 1;
    w.player.hp = w.player.maxHp = 1e9;
    w.viewX0 = 0;
    w.viewX1 = w.W;
    return w;
  };
  const bomb = (id: number, x: number, y: number, range = 4, golden = false) =>
    ({ id, x, y, fuse: 0, maxFuse: 2, kind: 'normal' as const, golden, range, damage: 20, owner: 'player' as const, slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
  const untilEcho = (w: World) => {
    for (let i = 0; i < 30 && !w.explosions.some((e) => e.echo); i++) step(w, NO_INPUT);
    return w.explosions.find((e) => e.echo)!;
  };

  it('the first blast breaks the first brick, the echo burns through it and breaks the one behind (owner)', () => {
    const w = arena('echo');
    w.tiles[5 * w.W + 9] = Tile.Soft;
    w.tiles[5 * w.W + 10] = Tile.Soft;
    explode(w, bomb(1, 7, 5));
    expect(w.tiles[5 * w.W + 9]).toBe(Tile.Floor);
    expect(w.tiles[5 * w.W + 10]).toBe(Tile.Soft);
    const echo = untilEcho(w);
    // Its flames are drawn on the broken brick's cell, and the brick behind goes too.
    expect(echo.cells.some((c) => c.x === 9 && c.y === 5)).toBe(true);
    expect(w.tiles[5 * w.W + 10]).toBe(Tile.Floor);
  });

  it("a golden bomb's echo is golden: endless reach, robots destroyed outright", () => {
    const w = arena('echo', 'golden');
    const r = makeRobot(w, 'hunter', w.W - 3, 5, false);
    r.hp = r.maxHp = 5000;
    r.speed = 0;
    w.robots.push(r);
    explode(w, bomb(1, 3, 5, 3, true));
    expect(r.state).toBe('dying');
    const r2 = makeRobot(w, 'hunter', w.W - 4, 5, false);
    r2.hp = r2.maxHp = 5000;
    r2.speed = 0;
    w.robots.push(r2);
    const echo = untilEcho(w);
    expect(echo.golden).toBe(true);
    expect(Math.max(...echo.cells.filter((c) => c.y === 5).map((c) => c.x))).toBe(w.W - 2);
    expect(r2.state).toBe('dying');
  });

  it('a line holds 50-100% of your bombs by level (owner, 2026-12-17), and robots in the way are skipped, not a stop (owner)', () => {
    const lay = (lv: number, bombs = 11) => {
      const w = arena('line', null, lv);
      w.player.load.bombs = bombs;
      w.player.x = 2;
      w.player.y = 5;
      w.player.facing = 1;
      const r = makeRobot(w, 'walker', 6, 5, false);
      r.speed = 0;
      w.robots.push(r);
      const press = { ...NO_INPUT, bomb: true };
      step(w, press);
      step(w, NO_INPUT);
      step(w, press);
      // None under the robot: the line goes on past it.
      expect(w.bombs.some((b) => Math.round(b.x) === 6)).toBe(false);
      return w.bombs.length;
    };
    // 11 bombs: 50/60/70/80/90/100% of them, the one underfoot included.
    expect([0, 1, 2, 3, 4, 5].map((lv) => lay(lv))).toEqual([6, 7, 8, 9, 10, 11]);
    // With few bombs a line still lays one.
    expect(lay(0, 2)).toBe(2);
    // No damage bonus (owner): a line's bombs hit like any other.
    const w = arena('line', null, 5);
    const r = makeRobot(w, 'hunter', 8, 5, false);
    r.hp = r.maxHp = 1000;
    w.robots = [r];
    explode(w, { ...bomb(1, 6, 5), line: true, by: 0 });
    expect(1000 - r.hp).toBe(20);
  });

  it('a line burns as long as any bomb (owner, 2026-12-29: strong enough without the shorter fuse), the first one on from where it was', () => {
    const w = arena('line', null, 5);
    w.player.load.bombs = 4;
    w.player.x = 2;
    w.player.y = 5;
    w.player.facing = 1;
    playerLayBomb(w);
    const first = w.bombs[0]!;
    first.fuse -= 0.4;
    playerLayBomb(w);
    expect(w.bombs.length).toBe(4);
    expect([first.fuse, first.maxFuse]).toEqual([FUSE - 0.4, FUSE]);
    for (const b of w.bombs.slice(1)) expect([b.fuse, b.maxFuse]).toEqual([FUSE, FUSE]);
  });

  it('no line bomb from a press while a direction is held (owner, 2026-12-18: "I died so many times because of this")', () => {
    const second = (held: Partial<typeof NO_INPUT>) => {
      const w = arena('line', null, 5);
      w.player.load.bombs = 6;
      w.player.x = 2;
      w.player.y = 5;
      w.player.facing = 1;
      step(w, { ...NO_INPUT, bomb: true });
      step(w, NO_INPUT);
      // Pressed again on the bomb at the very moment of moving off it (the cadet hasn't left its cell yet).
      step(w, { ...NO_INPUT, ...held, bomb: true });
      return w.bombs.length;
    };
    expect(second({})).toBe(6);
    expect(second({ dir: 1 })).toBe(1);
    expect(second({ dir: 3 })).toBe(1);
    expect(second({ dir: null, mx: 0.7, my: -0.7 })).toBe(1);
  });

  it('a cadet hurt by a flame has a grace of 0.45 s (owner, 2026-12-18): a line going off in its face hurts once', () => {
    const hurt = (gap: number) => {
      const w = arena('line', null, 5);
      w.player.x = 3;
      w.player.y = 5;
      const hp = w.player.hp;
      // Two of your own bombs right by you, going off `gap` s apart (one tile out: neither sets the other off).
      w.bombs.push({ ...bomb(1, 4, 5, 2), fuse: 0.05, by: 0 }, { ...bomb(2, 2, 5, 2), fuse: 0.05 + gap, by: 0 });
      for (let t = 0; t < 1.5; t += 1 / 60) step(w, NO_INPUT);
      return (hp - w.player.hp) / 20;
    };
    expect(hurt(0.1)).toBe(1);
    expect(hurt(0.4)).toBe(1);
    expect(hurt(0.6)).toBe(2);
    // The very line: six bombs chained off in its face, one hit.
    const w = arena('line', null, 5);
    w.player.x = 2;
    w.player.y = 5;
    w.player.facing = 1;
    w.player.load.bombs = 6;
    const hp = w.player.hp;
    step(w, { ...NO_INPUT, bomb: true });
    step(w, NO_INPUT);
    step(w, { ...NO_INPUT, bomb: true });
    expect(w.bombs.length).toBe(6);
    for (let t = 0; t < 4; t += 1 / 60) step(w, NO_INPUT);
    expect(w.bombs.length).toBe(0);
    expect(hp - w.player.hp).toBe(w.player.load.damage);
  });

  it('lingering fire burns 2 s, never hurts you, and provokes no one: a phantom in it does not rush you (owner)', () => {
    const w = arena(null, 'linger', 5);
    const ph = makeRobot(w, 'phantom', 9, 5, false);
    ph.hp = ph.maxHp = 5000;
    ph.speed = 0;
    w.robots.push(ph);
    explode(w, bomb(1, 7, 5, 2));
    w.player.x = 8;
    w.player.y = 5;
    const hp = w.player.hp;
    const hurtAt = ph.hp;
    // Let the blast end, then stand in the fire.
    for (let i = 0; i < 30; i++) step(w, NO_INPUT);
    w.player.hp = hp;
    ph.rushT = 0;
    ph.aggro = 0;
    ph.x = 8;
    ph.y = 6;
    w.player.x = 8;
    w.player.y = 5;
    for (let i = 0; i < 60; i++) step(w, NO_INPUT);
    expect(w.lingers.length).toBeGreaterThan(0);
    expect(w.player.hp).toBe(hp);
    expect(SPECIAL_NUMBERS.lingerTime).toBe(2);
    // Top level: half the flame damage per second.
    expect(SPECIAL_NUMBERS.lingerTick(5) * 2).toBeCloseTo(0.5);
    void hurtAt;
    // A phantom burning in it is hurt but not provoked.
    ph.x = 7;
    ph.y = 5;
    const before = ph.hp;
    for (let i = 0; i < 40; i++) step(w, NO_INPUT);
    expect(ph.hp).toBeLessThan(before);
    expect(ph.rushT ?? 0).toBe(0);
    expect(ph.aggro).not.toBe(Infinity);
    // Gone after 2 s.
    for (let i = 0; i < 150; i++) step(w, NO_INPUT);
    expect(w.lingers.length).toBe(0);
  });

  it('a boss burns as one in lingering fire: one tick at a time however many burning cells it covers', () => {
    const w = createLevel(30, (() => {
      const l = loadoutOf(defaultProgress());
      l.specials = { flame: 'linger' };
      l.cat = { bomb: 0, move: 0, flame: 5, util: 0 };
      return l;
    })());
    w.robots = [];
    const b = w.boss!;
    Object.assign(b, { visible: true, invulnerable: false, awake: true, hp: 1e6, maxHp: 1e6, enraged: false });
    const cx = Math.round(b.x);
    const cy = Math.round(b.y);
    // Burning cells all over the boss, all ticking together.
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) w.lingers.push({ x: cx + dx, y: cy + dy, t: 2, tick: 0.01, damage: 100 });
    w.player.x = 1;
    w.player.y = 1;
    w.player.hp = w.player.maxHp = 1e9;
    const hp0 = b.hp;
    step(w, NO_INPUT);
    expect(hp0 - b.hp).toBeLessThanOrEqual(50 + 1e-6);
    expect(hp0 - b.hp).toBeGreaterThan(0);
  });
});

describe('several cadets in one level (game modes, milestone 1)', () => {
  const open = (level = 1) => {
    const w = createLevel(level, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.hazards.pads = [];
    w.viewX0 = 0;
    w.viewX1 = w.W;
    return w;
  };
  const go = (dir: Dir): Input => ({ ...NO_INPUT, dir, mx: DX[dir], my: DY[dir] });

  it('each cadet moves with its own input, lays its own bombs up to its own capacity', () => {
    const w = open();
    const second = { ...loadoutOf(defaultProgress()), bombs: 2 };
    const p2 = addPlayer(w, second, 6, 5);
    expect(p2.id).toBe(1);
    w.player.x = 2;
    w.player.y = 5;
    for (let i = 0; i < 20; i++) step(w, [go(1), go(3)]);
    expect(w.player.x).toBeGreaterThan(2.5);
    expect(p2.x).toBeLessThan(5.5);
    // Player 2 has two bombs, player 1 one: three bombs in all after everyone presses on fresh cells.
    const press = { ...NO_INPUT, bomb: true };
    step(w, [press, press]);
    for (let i = 0; i < 25; i++) step(w, [go(2), go(0)]);
    step(w, [press, press]);
    expect(w.bombs.filter((b) => (b.by ?? 0) === 0).length).toBe(1);
    expect(w.bombs.filter((b) => b.by === 1).length).toBe(2);
  });

  it("every flame hurts every cadet, a teammate's too; Flame Shield only softens your own", () => {
    const w = open();
    const shielded = { ...loadoutOf(defaultProgress()), specials: { util: 'shield' as const }, cat: { bomb: 0, move: 0, flame: 0, util: 5 } };
    w.player.load = shielded;
    w.player.x = 5;
    w.player.y = 5;
    const p2 = addPlayer(w, { ...shielded }, 6, 5);
    w.player.hp = w.player.maxHp = 1000;
    p2.hp = p2.maxHp = 1000;
    explode(w, { id: 1, x: 5, y: 5, fuse: 0, maxFuse: 2, kind: 'normal', golden: false, range: 3, damage: 100, owner: 'player', by: 0, slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    // Player 1's own bomb: 70% off with the shield; player 2 takes it in full.
    expect(1000 - w.player.hp).toBe(30);
    expect(1000 - p2.hp).toBe(100);
  });

  it('robots go for the nearest cadet', () => {
    const w = open();
    w.player.x = 2;
    w.player.y = 5;
    addPlayer(w, loadoutOf(defaultProgress()), 14, 5);
    const r = makeRobot(w, 'walker', 12, 5, false);
    r.aggro = Infinity;
    w.robots = [r];
    const x0 = r.x;
    for (let i = 0; i < 90; i++) step(w, [NO_INPUT, NO_INPUT]);
    expect(r.x).toBeGreaterThan(x0);
  });

  it('the first cadet into the open portal wins the level; it is lost only once every cadet is down', () => {
    const w = open();
    const p2 = addPlayer(w, loadoutOf(defaultProgress()), 3, 3);
    w.portal.revealed = true;
    w.portal.open = true;
    w.tiles[w.portal.y * w.W + w.portal.x] = Tile.Floor;
    p2.x = w.portal.x;
    p2.y = w.portal.y;
    step(w, [NO_INPUT, NO_INPUT]);
    expect(p2.won).toBe(true);
    for (let i = 0; i < 100 && w.status === 'play'; i++) step(w, [NO_INPUT, NO_INPUT]);
    expect(w.status).toBe('won');
    const v = open();
    const q2 = addPlayer(v, loadoutOf(defaultProgress()), 3, 3);
    damagePlayerFor(v, 'a test');
    for (let i = 0; i < 200; i++) step(v, [NO_INPUT, NO_INPUT]);
    expect(v.player.dead).toBe(true);
    expect(v.status).toBe('play');
    q2.hp = 1;
    q2.x = 5;
    q2.y = 5;
    explode(v, { id: 9, x: 5, y: 5, fuse: 0, maxFuse: 2, kind: 'normal', golden: false, range: 2, damage: 100, owner: 'player', by: 1, slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });
    expect(q2.dead).toBe(true);
    for (let i = 0; i < 400 && v.status === 'play'; i++) step(v, [NO_INPUT, NO_INPUT]);
    expect(v.status).toBe('lost');
  });
});

describe('downed cadets and co-op (game modes, milestone 4)', () => {
  const open = (mode: World['mode'] = 'coop') => {
    const w = createLevel(1, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.hazards.pads = [];
    w.viewX0 = 0;
    w.viewX1 = w.W;
    w.mode = mode;
    w.player.x = 3;
    w.player.y = 5;
    return w;
  };
  const idle = (w: World, s: number) => {
    for (let i = 0; i < Math.round(s * 60); i++) step(w, w.players.map(() => NO_INPUT));
  };

  it('at 0 HP a cadet goes down while a teammate is up: nothing hurts it, robots leave it, it bleeds out after 10 s', () => {
    const w = open();
    const p2 = addPlayer(w, loadoutOf(defaultProgress()), 12, 5);
    damagePlayer(w, 9999, 'a test robot', 'kinetic');
    expect(w.player.dead).toBe(true);
    expect(w.player.downed).toBe(true);
    expect(w.events.some((e) => e.e === 'playerDown' && e.pid === 0)).toBe(true);
    expect(w.events.some((e) => e.e === 'playerDie')).toBe(false);
    // Robots go for the cadet that is still up.
    expect(nearestPlayer(w, 4, 5)).toBe(p2);
    w.events.length = 0;
    idle(w, BLEED_OUT - 0.5);
    expect(w.player.downed).toBe(true);
    expect(w.player.deadT).toBe(0);
    idle(w, 1);
    expect(w.player.downed).toBe(false);
    expect(w.player.dead).toBe(true);
    const die = w.events.find((e) => e.e === 'playerDie');
    expect(die && die.e === 'playerDie' && die.fromWreck && die.kind === 'kinetic' && die.cause === 'a test robot').toBeTruthy();
    // One cadet still up: the level goes on.
    idle(w, 5);
    expect(w.status).toBe('play');
  });

  it('a teammate standing by for 5 s brings it back with 40% HP; walking away drains the revive and runs the bleed-out', () => {
    const w = open();
    const p2 = addPlayer(w, loadoutOf(defaultProgress()), 4, 5);
    killPlayer(w, 'a test', 'shutdown');
    expect(w.player.downed).toBe(true);
    idle(w, 3);
    expect(w.player.revive).toBeCloseTo(3, 1);
    // The bleed-out waits while someone is reviving.
    expect(w.player.bleed).toBeCloseTo(BLEED_OUT, 5);
    p2.x = 12;
    idle(w, 1);
    expect(w.player.revive).toBeCloseTo(2, 1);
    expect(w.player.bleed).toBeCloseTo(BLEED_OUT - 1, 1);
    p2.x = 4;
    idle(w, REVIVE_TIME - 2 + 0.1);
    expect(w.player.dead).toBe(false);
    expect(w.player.downed).toBe(false);
    expect(w.player.hp).toBe(Math.round(w.player.maxHp * REVIVE_HP));
    expect(w.events.some((e) => e.e === 'playerRevive')).toBe(true);
    // A moment of safety, then hits count again.
    damagePlayer(w, 5, 'a test');
    expect(w.player.hp).toBe(Math.round(w.player.maxHp * REVIVE_HP));
    idle(w, REVIVE_SAFE + 0.1);
    damagePlayer(w, 5, 'a test');
    expect(w.player.hp).toBe(Math.round(w.player.maxHp * REVIVE_HP) - 5);
  });

  it('the level is lost when everyone is down: the last one down sets every wreck off', () => {
    const w = open();
    const p2 = addPlayer(w, loadoutOf(defaultProgress()), 12, 5);
    killPlayer(w, 'a test', 'burn');
    expect(w.player.downed).toBe(true);
    w.events.length = 0;
    killPlayer(w, 'a train', 'kinetic', p2);
    expect(p2.downed).toBeFalsy();
    step(w, [NO_INPUT, NO_INPUT]);
    expect(w.player.downed).toBe(false);
    expect(w.events.filter((e) => e.e === 'playerDie').length).toBe(2);
    idle(w, BURN_DEATH_TIME + 0.5);
    expect(w.status).toBe('lost');
  });

  it('in Survival a downed cadet never bleeds out; alone, or in the campaign, a cadet dies at once', () => {
    const w = open('survival');
    addPlayer(w, loadoutOf(defaultProgress()), 12, 5);
    killPlayer(w, 'a test');
    idle(w, 30);
    expect(w.player.downed).toBe(true);
    const solo = open('coop');
    killPlayer(solo, 'a test');
    expect(solo.player.downed).toBeFalsy();
    const campaign = open('campaign');
    addPlayer(campaign, loadoutOf(defaultProgress()), 12, 5);
    killPlayer(campaign, 'a test');
    expect(campaign.player.downed).toBeFalsy();
  });

  it('a cadet that drowned comes back with some air; one inside a wall comes back beside it', () => {
    let level = 50;
    while (levelType(level) !== 'water' || isBossLevel(level)) level++;
    const w = createLevel(level, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.hazards.water!.pockets = [];
    w.mode = 'coop';
    w.player.x = 3;
    w.player.y = 5;
    const p2 = addPlayer(w, loadoutOf(defaultProgress()), 4, 5);
    const water = w.hazards.water!;
    water.left = 0.01;
    idle(w, 0.1);
    expect(w.player.downed).toBe(true);
    w.tiles[5 * w.W + 3] = Tile.Hard;
    idle(w, REVIVE_TIME + 0.1);
    expect(w.player.dead).toBe(false);
    expect(water.left).toBeGreaterThanOrEqual(water.total * REVIVE_AIR - 0.2);
    expect(w.tiles[Math.round(w.player.y) * w.W + Math.round(w.player.x)]).toBe(Tile.Floor);
    void p2;
  });

  it('robots and bosses get +50% HP per extra cadet; a found upgrade reaches every cadet at once', () => {
    const w = createLevel(1, loadoutOf(defaultProgress()));
    const hp0 = w.robots[0]!.maxHp;
    addPlayer(w, { ...w.load, specials: { ...w.load.specials }, cat: { ...w.load.cat } });
    coopScale(w);
    expect(w.robots[0]!.maxHp).toBe(Math.round(hp0 * 1.5));
    expect(makeRobot(w, 'walker', 3, 3, false).maxHp).toBe(Math.round(Math.round(20 * w.info.hpScale) * 1.5));
    const prog = defaultProgress();
    prog.basic.bombs++;
    prog.basic.hp++;
    const before = w.players.map((p) => p.maxHp);
    refreshLoadouts(w, loadoutOf(prog));
    expect(w.load).toBe(w.player.load);
    for (const [i, p] of w.players.entries()) {
      expect(p.load.bombs).toBe(loadoutOf(prog).bombs);
      expect(p.maxHp).toBe(before[i]! + loadoutOf(prog).maxHp - loadoutOf(defaultProgress()).maxHp);
    }
  });

  it('a teammate standing on a bomb a cadet lays can walk off it', () => {
    const w = open();
    const p2 = addPlayer(w, loadoutOf(defaultProgress()), 3, 5);
    step(w, [{ ...NO_INPUT, bomb: true }, NO_INPUT]);
    expect(w.bombs.length).toBe(1);
    expect(p2.passBombs.has(w.bombs[0]!.id)).toBe(true);
    for (let i = 0; i < 40; i++) step(w, [NO_INPUT, { ...NO_INPUT, dir: 1, mx: 1, my: 0 }]);
    expect(p2.x).toBeGreaterThan(4);
  });

  it('split views: a robot in the part of the level between the two halves stays asleep', () => {
    const w = createLevel(1, loadoutOf(defaultProgress()));
    w.viewX0 = 0;
    w.viewX1 = w.W;
    w.viewSpans = [[0, 8], [30, 38]];
    expect(inView(w, 5, 7)).toBe(true);
    expect(inView(w, 18, 20)).toBe(false);
    expect(inView(w, 37, 40)).toBe(true);
  });
});

describe("owner round, 2026-12-17: flames go on through the same cadet's bombs, and stop at anyone else's", () => {
  const open = (level = 1) => {
    const w = createLevel(level, loadoutOf(defaultProgress()));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.hazards.pads = [];
    w.player.x = 1;
    w.player.y = 1;
    w.player.hp = w.player.maxHp = 1e9;
    return w;
  };
  const bomb = (id: number, x: number, y: number, fuse: number, range = 4) =>
    ({ id, x, y, fuse, maxFuse: 2, kind: 'normal' as const, golden: false, range, damage: 40, owner: 'player' as const, slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0 });

  it("the cadet's own bomb in the way is set off and the flames carry on past it to their full reach", () => {
    const w = open();
    const other = bomb(2, 7, 5, 9);
    w.bombs.push(other);
    explode(w, bomb(1, 5, 5, 0));
    const ex = w.explosions[0]!;
    const has = (x: number, y: number) => ex.cells.some((c) => c.x === x && c.y === y);
    // Range 4 = the centre + 3: (6,5), the bomb's (7,5), and on to (8,5).
    expect(has(6, 5) && has(7, 5) && has(8, 5)).toBe(true);
    expect(has(9, 5)).toBe(false);
    expect(ex.cells.find((c) => c.x === 8 && c.y === 5)?.end).toBe(true);
    expect(ex.cells.find((c) => c.x === 7 && c.y === 5)?.end).toBe(false);
    expect(other.chained).toBe(true);
    expect(other.fuse).toBeCloseTo(0.1);
  });

  it("another cadet's bomb (co-op, Battle) or a boss's is set off too, but the flames stop at it: it shields what is behind", () => {
    for (const [by, owner] of [[1, 'player'], [undefined, 'boss']] as const) {
      const w = open();
      addPlayer(w, loadoutOf(defaultProgress()), 1, 3);
      const other = { ...bomb(2, 7, 5, 9), owner, ...(by !== undefined ? { by } : {}) };
      w.bombs.push(other);
      explode(w, { ...bomb(1, 5, 5, 0), by: 0 });
      const ex = w.explosions[0]!;
      const has = (x: number, y: number) => ex.cells.some((c) => c.x === x && c.y === y);
      expect(has(6, 5) && has(7, 5), owner).toBe(true);
      expect(has(8, 5), owner).toBe(false);
      expect(ex.cells.find((c) => c.x === 7 && c.y === 5)?.end, owner).toBe(true);
      expect(other.chained, owner).toBe(true);
    }
    // And the other way round: a cadet's flames from behind a teammate's bomb stop at it.
    const w = open();
    addPlayer(w, loadoutOf(defaultProgress()), 1, 3);
    w.bombs.push({ ...bomb(2, 7, 5, 9), by: 0 });
    explode(w, { ...bomb(1, 9, 5, 0), by: 1 });
    expect(w.explosions[0]!.cells.some((c) => c.x === 6 && c.y === 5)).toBe(false);
  });

  /** Steps until every bomb and flame is gone. */
  const burn = (w: World) => {
    for (let i = 0; i < 150 && (w.bombs.length || w.explosions.length || w.echoes.length); i++) step(w, NO_INPUT);
    expect(w.bombs.length + w.explosions.length).toBe(0);
  };
  /** A robot on (8, 6) that never moves or dies. */
  const target = (w: World) => {
    const r = makeRobot(w, 'walker', 8, 6, false);
    Object.assign(r, { hp: 1e6, maxHp: 1e6, speed: 0 });
    w.robots = [r];
    return () => (1e6 - r.hp) / 40;
  };

  it('a line of bombs hurts a robot at its end once, whichever goes first, all at once, or echoing (owner, 2026-12-29)', () => {
    for (const lit of [0, 1, 2, 3, 'all'] as const) {
      const w = open();
      const hits = target(w);
      for (let k = 0; k < 4; k++) w.bombs.push(bomb(10 + k, 7 - k, 6, lit === 'all' || lit === k ? 0 : 9, 8));
      burn(w);
      expect(hits(), `lit ${lit}`).toBe(1);
    }
    const w = open(20);
    const lo = loadoutOf(defaultProgress());
    lo.specials = { bomb: 'echo' };
    lo.cat = { bomb: 5, move: 0, flame: 0, util: 0 };
    w.player.load = lo;
    w.load = lo;
    const hits = target(w);
    for (let k = 0; k < 4; k++) w.bombs.push({ ...bomb(10 + k, 7 - k, 6, k === 3 ? 0 : 9, 8), by: 0 });
    burn(w);
    expect(hits()).toBeCloseTo(1 + SPECIAL_NUMBERS.echo(5), 1);
  });

  it('bombs on two, three or four sides of a robot each hurt it, together or one after another (owner, 2026-12-29)', () => {
    const round = [[7, 6], [9, 6], [8, 5], [8, 7]] as const;
    for (const n of [2, 3, 4]) for (const gap of [0, 0.03]) {
      const w = open();
      const hits = target(w);
      round.slice(0, n).forEach(([x, y], k) => w.bombs.push(bomb(10 + k, x, y, 0.05 + k * gap)));
      burn(w);
      expect(hits(), `${n} bombs, ${gap} s apart`).toBe(n);
    }
  });

  it("different cadets' bombs hurt a robot with no delay between them; one behind the other still only once (owner, 2026-12-29)", () => {
    for (const [x, y, n] of [[8, 5, 2], [6, 6, 1]] as const) {
      const w = open();
      addPlayer(w, loadoutOf(defaultProgress()), 1, 3);
      w.players[1]!.hp = 1e9;
      const hits = target(w);
      w.bombs.push({ ...bomb(10, 7, 6, 0), by: 0 }, { ...bomb(11, x, y, 0.02), by: 1 });
      burn(w);
      expect(hits(), `the other at ${x},${y}`).toBe(n);
    }
  });

  it('bosses the same: a line of bombs hurts one once, bombs side by side once each (owner, 2026-12-29)', () => {
    for (const line of [true, false]) {
      const w = open(30);
      const b = w.boss!;
      Object.assign(b, { visible: true, invulnerable: false, awake: true, hp: 1e6, maxHp: 1e6, enraged: true });
      const bx = Math.round(b.x);
      const by = Math.round(b.y);
      for (let x = bx - 5; x < bx; x++) for (const y of [by - 1, by]) w.tiles[y * w.W + x] = Tile.Floor;
      if (line) w.bombs.push(bomb(1, bx - 4, by, 0, 6), bomb(2, bx - 3, by, 9, 6), bomb(3, bx - 2, by, 9, 6));
      else w.bombs.push(bomb(1, bx - 2, by, 0, 6), bomb(2, bx - 2, by - 1, 9, 6));
      const hp0 = b.hp;
      for (let i = 0; i < 40; i++) step(w, NO_INPUT);
      expect(w.bombs.length).toBe(0);
      expect(hp0 - b.hp, line ? 'in a line' : 'side by side').toBe((line ? 1 : 2) * 40);
    }
  });

  it("an echo's forecast sets nothing off: a bomb behind a brick the blast broke waits for the echo itself", () => {
    const w = open(20);
    const lo = loadoutOf(defaultProgress());
    lo.specials = { bomb: 'echo' };
    lo.cat = { bomb: 5, move: 0, flame: 0, util: 0 };
    w.player.load = lo;
    w.load = lo;
    w.tiles[5 * w.W + 7] = Tile.Soft;
    const behind = bomb(2, 8, 5, 9);
    w.bombs.push(behind);
    explode(w, { ...bomb(1, 5, 5, 0), by: 0 });
    // The first blast stops at the brick; working out where the echo will go doesn't touch the bomb behind it.
    expect(behind.fuse).toBe(9);
    expect(behind.chained).toBe(false);
    expect(w.echoes.length).toBe(1);
    // The echo itself, 0.3 s later, goes through the crumbling brick (owner) and sets the bomb behind it off.
    for (let i = 0; i < 30 && !w.explosions.some((e) => e.echo); i++) step(w, NO_INPUT);
    const echo = w.explosions.find((e) => e.echo)!;
    expect(echo.cells.some((c) => c.x === 7 && c.y === 5) && echo.cells.some((c) => c.x === 8 && c.y === 5)).toBe(true);
    expect(behind.chained).toBe(true);
    expect(behind.fuse).toBeLessThanOrEqual(0.1);
  });
});

describe('owner round, 2026-12-17: Wall Passer always on, slime and bosses', () => {
  const open = (move: 'wallpass' | 'slime' | null, lv = 0, level = 1) => {
    const load = loadoutOf(defaultProgress());
    load.specials = move ? { move } : {};
    load.cat = { bomb: 0, move: lv, flame: 0, util: 0 };
    const w = createLevel(level, load);
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.robots = [];
    w.hazards.pads = [];
    w.player.hp = w.player.maxHp = 1e9;
    w.player.x = 3;
    w.player.y = 5;
    return w;
  };
  const right: Input = { dir: 1, mx: 1, my: 0, bomb: false, specialDown: false, specialHeld: false, specialUp: false };

  it('Wall Passer needs no button: into a brick at 25% of the speed, 100% at the top; without it the brick stops you', () => {
    const through = (move: 'wallpass' | null, lv: number) => {
      const w = open(move, lv);
      for (let x = 4; x <= 8; x++) w.tiles[5 * w.W + x] = Tile.Soft;
      // From inside the first brick: how far in a second.
      for (let i = 0; i < 30; i++) step(w, right);
      const x0 = w.player.x;
      for (let i = 0; i < 60; i++) step(w, right);
      return { inside: w.player.phasing ?? false, moved: w.player.x - x0, x: w.player.x };
    };
    const none = through(null, 0);
    expect(none.x).toBeLessThan(3.5);
    const slow = through('wallpass', 0);
    const fast = through('wallpass', 5);
    expect(slow.inside).toBe(true);
    expect(slow.moved / fast.moved).toBeCloseTo(SPECIAL_NUMBERS.wallpassSpeed(0), 1);
    expect(SPECIAL_NUMBERS.wallpassSpeed(5)).toBe(1);
    expect([0, 1, 2, 3, 4, 5].map((l) => Math.round(SPECIAL_NUMBERS.wallpassSpeed(l) * 100))).toEqual([25, 40, 55, 70, 85, 100]);
  });

  it('a boss in a Slime Skates trail is slowed half as much as a robot would be (owner: 50% resistant)', () => {
    // Two bosses walking with nothing else on their minds: the Hauler chasing you, the Hydra Array keeping its distance.
    const walked = (slimed: boolean, level = 110) => {
      const w = createLevel(level, loadoutOf(defaultProgress()));
      w.robots = [];
      const b = w.boss!;
      Object.assign(b, { visible: true, invulnerable: false, awake: true, action: 'idle', think: 99, cds: {} });
      b.gx = b.x + 3;
      b.gy = b.y;
      w.player.hp = w.player.maxHp = 1e9;
      w.player.safeT = 1e9;
      const x0 = b.x;
      for (let i = 0; i < 30; i++) {
        if (slimed) {
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            const sx = Math.round(b.x) + dx;
            const sy = Math.round(b.y) + dy;
            if (!w.hazards.slime.some((s) => s.x === sx && s.y === sy)) w.hazards.slime.push({ x: sx, y: sy, t: 1.5, lv: 5 });
          }
        }
        b.gx = x0 + 3;
        b.think = 99;
        // A cadet far to its left; every move of its own put off.
        w.player.x = x0 - 12;
        w.player.y = b.y;
        b.mem = { walls: 1e9, dash: 1e9, summon: 1e9, lasers: 1e9, hook: 1e9, charge: 1e9, wake: 0, engaged: 1, opened: 0 };
        step(w, NO_INPUT);
      }
      return Math.abs(b.x - x0);
    };
    for (const level of [110, 20]) {
      const ratio = walked(true, level) / walked(false, level);
      expect(ratio, `level ${level}`).toBeGreaterThan(1 - SPECIAL_NUMBERS.slimeSlow(5) * 0.5 - 0.08);
      expect(ratio, `level ${level}`).toBeLessThan(1 - SPECIAL_NUMBERS.slimeSlow(5) * 0.5 + 0.08);
    }
  });
});
