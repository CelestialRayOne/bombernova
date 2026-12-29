// Level generator: random wall pieces (never a checkerboard), guaranteed connectivity, bricks, hidden gold and
// portal, robots, and the special level type's features. Pure function of (LevelInfo, Loadout).
import { createBoss } from './boss';
import { Rng } from './rng';
import { makeRobot } from './robots';
import { Tile, ROWS, type Dir, type LevelInfo, type Loadout, type RobotKind } from './types';
import type { Hazards, Player, TeleportPad, World } from './world';

const START_X = 1;

/** A cadet at full health standing on (x, y): player `id` of the level, with their own loadout. */
export function newPlayer(id: number, load: Loadout, x: number, y: number, W: number): Player {
  return {
    id, load, team: 0,
    x, y, hp: load.maxHp, maxHp: load.maxHp, facing: 1, moving: false, moveDir: null, mvx: 0, mvy: 0, vel: 0,
    passBombs: new Set(), kbDir: null, kbLeft: 0, flash: 0, kickT: 0, dead: false, deadT: 0, deathCause: '',
    lastBombCell: -1, lastBombTime: -10, padLock: -1, regenAcc: 0,
    anim: 0, stepT: 0, slimeT: 0, lastCell: y * W + x, holdT: 0, won: false, wonT: 0,
  };
}
/** The middle row. */
const START_Y = Math.floor((ROWS - 1) / 2);
/** The share of a level's width, from its left, where no phantom (purple bot) starts (owner, 2026-12-19). */
export const PHANTOM_FREE = 0.25;
/** The first level with two gates (full-height lines you must cross: laser, quantum, sludge) (owner, 2026-12-19). */
export const TWO_GATES = 111;

type Shape = readonly (readonly [number, number])[];
const SHAPES: readonly Shape[] = [
  [[0, 0]],
  [[0, 0]],
  [[0, 0], [1, 0]],
  [[0, 0], [0, 1]],
  [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [0, 1], [0, 2]],
  [[0, 0], [1, 0], [0, 1]], // L
  [[0, 0], [1, 0], [1, 1]],
  [[0, 0], [0, 1], [1, 1]],
  [[1, 0], [0, 1], [1, 1]],
  [[0, 0], [1, 0], [2, 0], [1, 1]], // T
  [[1, 0], [0, 1], [1, 1], [2, 1]],
  [[0, 0], [1, 0], [2, 0], [3, 0]],
  [[0, 0], [2, 0]],
  [[0, 0], [0, 2]],
];

/**
 * Oxygen tank in seconds. Before level 50 it lasts long, more on wider maps; from level 50 it runs out much faster
 * (owner) and air bubbles refill it. Choice: 60 s at level 50 down to 35 s at level 150.
 */
export function waterTank(level: number, width: number): number {
  if (level < 50) return Math.round(55 + width * 4.2);
  return Math.round(60 - 25 * Math.min(1, (level - 50) / 100));
}

/**
 * Train speed in tiles/s (owner: faster every level). Choice: 13 at the first train level (26), +7 by level 146
 * (it was 13 to 18, flat after level 106).
 */
export function trainSpeed(level: number): number {
  return 13 + 7 * Math.min(1, Math.max(0, (level - 26) / 120));
}

// How much of each type's feature a campaign level has: the generator's numbers, shared with Escalating hazards
// (grow.ts), which add the difference to an arena as they grow. I = the type's intensity (levels.ts typeIntensity).
/** Black ice patches (ice, from level 50): 2 + 1 per 20 columns + 1 per 30 levels. */
export function blackIcePatches(level: number, width: number): number {
  return level >= 50 ? 2 + Math.floor(width / 20) + Math.floor((level - 50) / 30) : 0;
}
/** The biggest black ice patch, in tiles: 4 + 1 per 15 levels past 50, at most 14. */
export function blackIceMax(level: number): number {
  return Math.min(14, 4 + Math.floor((level - 50) / 15));
}
/** The share of steel walls that are quantum walls. */
export function quantumShare(I: number): number {
  return 0.4 + 0.2 * I;
}
/** Laser beams (gates apart). */
export function laserBeams(I: number, width: number): number {
  return 2 + Math.round(I * 3) + Math.floor(width / 30);
}
/** Teleport pad pairs (rifts and the sealed pocket apart). */
export function padPairs(I: number, width: number): number {
  return 2 + Math.floor(width / 22) + Math.round(I);
}
/** Toxic pools (moats apart). */
export function toxicPools(I: number, width: number): number {
  return 4 + Math.floor(width / 8) + Math.round(I * 4);
}
/** The biggest toxic pool, in tiles (the smallest is 4). */
export function toxicMax(I: number): number {
  return 7 + Math.round(I * 4);
}
/** Train tracks: two, a third from intensity 0.45, a fourth from level 70 (not on boss levels). */
export function trainTracks(level: number, I: number, boss = false): number {
  return level >= 70 && !boss ? 4 : I >= 0.45 ? 3 : 2;
}

export function generate(info: LevelInfo, load: Loadout): World {
  const W = info.width;
  const H = ROWS;
  const rng = new Rng(info.seed);
  const N = W * H;
  const tiles = new Uint8Array(N);
  const reserved = new Uint8Array(N); // 1 = must stay floor (no hard, no soft)
  const noHard = new Uint8Array(N); // plazas: no hard walls, bricks allowed
  const noBrick = new Uint8Array(N);
  const idx = (x: number, y: number) => y * W + x;
  const interior = (x: number, y: number) => x > 0 && y > 0 && x < W - 1 && y < H - 1;

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!interior(x, y)) tiles[idx(x, y)] = Tile.Border;

  // Start safe zone: the start cell and an L of free cells.
  for (const [dx, dy] of [[0, 0], [1, 0], [0, -1], [0, 1], [2, 0], [1, -1], [1, 1]] as const) {
    const x = START_X + dx;
    const y = START_Y + dy;
    if (interior(x, y)) reserved[idx(x, y)] = 1;
  }

  const bossArenaX = info.boss ? W - 14 : W;

  // Special-type reservations that shape the maze.
  let beltDirs: Int8Array | null = null;
  if (info.type === 'conveyor') {
    beltDirs = new Int8Array(N).fill(-1);
    const top = 3;
    const bot = H - 4;
    const left = 3;
    const right = W - 4;
    const set = (x: number, y: number, d: Dir) => {
      beltDirs![idx(x, y)] = d;
      reserved[idx(x, y)] = 1;
    };
    /** A rectangular loop, clockwise or not. */
    const loop = (l: number, t: number, r: number, b: number, cw: boolean) => {
      if (cw) {
        for (let x = l; x < r; x++) set(x, t, 1);
        for (let y = t; y < b; y++) set(r, y, 2);
        for (let x = r; x > l; x--) set(x, b, 3);
        for (let y = b; y > t; y--) set(l, y, 0);
      } else {
        for (let y = t; y < b; y++) set(l, y, 2);
        for (let x = l; x < r; x++) set(x, b, 1);
        for (let y = b; y > t; y--) set(r, y, 0);
        for (let x = r; x > l; x--) set(x, t, 3);
      }
    };
    // Owner: from level 50 the belts change from level to level, with more turns, and you have to deal with them.
    const variant = info.level >= 50 && !info.boss ? rng.int(0, 2) : -1;
    if (variant === 0) {
      // Several loops of different sizes and turning directions.
      const n = W >= 50 ? 3 : 2;
      const x0 = 4;
      const x1 = W - 4;
      for (let k = 0; k < n; k++) {
        const a0 = x0 + Math.floor(((x1 - x0) * k) / n) + 1;
        const a1 = x0 + Math.floor(((x1 - x0) * (k + 1)) / n) - 1;
        const l = a0 + rng.int(0, 2);
        const r = Math.max(l + 4, a1 - rng.int(0, 2));
        loop(l, rng.int(1, 3), Math.min(r, W - 3), rng.int(H - 5, H - 2), rng.chance(0.5));
      }
    } else if (variant === 1) {
      // A snake winding across the level: up and down, a few tiles further each time, all one way.
      let x = 5;
      let down = rng.chance(0.5);
      const step = rng.int(4, 6);
      const t = rng.int(1, 2);
      const b = rng.int(H - 3, H - 2);
      while (x + step < W - 4) {
        if (down) for (let y = t; y < b; y++) set(x, y, 2);
        else for (let y = b; y > t; y--) set(x, y, 0);
        const yy = down ? b : t;
        for (let k = 0; k < step; k++) set(x + k, yy, 1);
        x += step;
        down = !down;
      }
    } else if (variant === 2) {
      // The classic loop, crossed by full-height belts you have to get over.
      loop(left, top, right, bot, rng.chance(0.5));
      const cols = 2 + Math.floor(W / 40);
      for (let k = 1; k <= cols; k++) {
        const cx = left + Math.round(((right - left) * k) / (cols + 1));
        const d: Dir = k % 2 ? 0 : 2;
        for (let y = 1; y < H - 1; y++) if (beltDirs[idx(cx, y)] === -1) set(cx, y, d);
      }
    } else {
      for (let x = left; x < right; x++) set(x, top, 1);
      for (let y = top; y < bot; y++) set(right, y, 2);
      for (let x = right; x > left; x--) set(x, bot, 3);
      for (let y = bot; y > top; y--) set(left, y, 0);
    }
  }
  let trackRows: number[] = [];
  if (info.type === 'train') {
    // Counted from the top and from the bottom, so they sit where they did with 13 rows (2, 9, 11 then).
    // Owner: later levels make you deal with the trains more. Choice: a fourth track from level 70 (trainTracks).
    const n = trainTracks(info.level, info.intensity, !!info.boss);
    trackRows = n >= 4 ? [2, 4, H - 4, H - 2] : n === 3 ? [2, H - 4, H - 2] : [3, H - 4];
    for (const r of trackRows) for (let x = 1; x < W - 1; x++) reserved[idx(x, r)] = 1;
  }

  // Open plazas.
  const plazas = 1 + Math.floor(W / 24);
  for (let i = 0; i < plazas; i++) {
    const pw = rng.int(4, 6);
    const ph = rng.int(3, 5);
    const px = rng.int(4, Math.max(4, Math.min(bossArenaX, W) - pw - 2));
    const py = rng.int(1, H - 1 - ph);
    for (let y = py; y < py + ph; y++) for (let x = px; x < px + pw; x++) if (interior(x, y)) noHard[idx(x, y)] = 1;
  }

  // Boss arena: open floor with a few symmetric pillars, sparse bricks.
  if (info.boss) {
    for (let y = 1; y < H - 1; y++) for (let x = bossArenaX; x < W - 1; x++) noHard[idx(x, y)] = 1;
    const pillars: [number, number][] = [[bossArenaX + 2, 3], [bossArenaX + 2, H - 4], [W - 4, 3], [W - 4, H - 4], [bossArenaX + 6, START_Y]];
    for (const [x, y] of pillars) if (interior(x, y) && !reserved[idx(x, y)]) tiles[idx(x, y)] = Tile.Hard;
    // A doorway column separates the maze from the arena: keep it from being sealed.
    for (let y = 1; y < H - 1; y++) noBrick[idx(bossArenaX - 1, y)] = rng.chance(0.4) ? 0 : 1;
  }

  // Hard wall pieces.
  const isOpen = (t: number) => t !== Tile.Hard && t !== Tile.Border;
  const connected = (): boolean => {
    const seen = new Uint8Array(N);
    const q = [idx(START_X, START_Y)];
    seen[q[0] as number] = 1;
    let count = 1;
    while (q.length) {
      const c = q.pop() as number;
      const x = c % W;
      const y = (c - x) / W;
      for (let d = 0; d < 4; d++) {
        const nx = x + [0, 1, 0, -1][d]!;
        const ny = y + [-1, 0, 1, 0][d]!;
        const n = idx(nx, ny);
        if (!interior(nx, ny) || seen[n] || !isOpen(tiles[n] as number)) continue;
        seen[n] = 1;
        count++;
        q.push(n);
      }
    }
    let open = 0;
    for (let i = 0; i < N; i++) if (isOpen(tiles[i] as number)) open++;
    return count === open;
  };

  /** Cells that must keep their tile (teleport pocket walls). */
  const protect = new Uint8Array(N);
  const goalX = info.boss ? bossArenaX : W - 3;
  const solid = (i: number) => {
    const t = tiles[i] as number;
    return t === Tile.Hard || t === Tile.Border || t === Tile.Emitter || t === Tile.Quantum;
  };
  /** BFS from the start to any cell at x >= goalX, avoiding `block`. Returns the path (start excluded) or null. */
  const route = (block: (i: number) => boolean): number[] | null => {
    const prev = new Int32Array(N).fill(-1);
    const s0 = idx(START_X, START_Y);
    prev[s0] = s0;
    const q = [s0];
    for (let h = 0; h < q.length; h++) {
      const c = q[h]!;
      const x = c % W;
      if (x >= goalX) {
        const path: number[] = [];
        for (let k = c; k !== s0; k = prev[k]!) path.push(k);
        return path.reverse();
      }
      const y = (c - x) / W;
      for (let d = 0; d < 4; d++) {
        const nx = x + [0, 1, 0, -1][d]!;
        const ny = y + [-1, 0, 1, 0][d]!;
        if (!interior(nx, ny)) continue;
        const n = idx(nx, ny);
        if (prev[n] !== -1 || block(n)) continue;
        prev[n] = c;
        q.push(n);
      }
    }
    return null;
  };
  /**
   * A cell every route from the start to the far end must pass through (owner: at least two ways across, never a
   * single 1x1 gap in the steel), or -1. Bricks count as passable: they can be blasted.
   */
  const chokepoint = (block: (i: number) => boolean): number => {
    const path = route(block);
    if (!path) return -2;
    for (const c of path.slice(0, -1)) {
      if (Math.abs((c % W) - START_X) + Math.abs(Math.floor(c / W) - START_Y) <= 1) continue;
      if (!route((i) => i === c || block(i))) return c;
    }
    return -1;
  };
  /** Opens steel around chokepoints (to floor; bricks may land there later) until there are two ways across. */
  const openChokepoints = (): void => {
    for (let iter = 0; iter < 120; iter++) {
      const c = chokepoint(solid);
      if (c < 0) return;
      const cx = c % W;
      const cy = Math.floor(c / W);
      let changed = false;
      for (let r = 1; r <= 2 && !changed; r++) {
        for (let y = cy - r; y <= cy + r; y++) {
          for (let x = cx - r; x <= cx + r; x++) {
            if (!interior(x, y)) continue;
            const n = idx(x, y);
            if ((tiles[n] === Tile.Hard || tiles[n] === Tile.Quantum) && !protect[n]) {
              tiles[n] = Tile.Floor;
              changed = true;
            }
          }
        }
      }
      if (!changed) return;
    }
  };

  const interiorCells = (W - 2) * (H - 2);
  const target = Math.round(interiorCells * info.wallDensity);
  let placed = 0;
  for (let attempt = 0; attempt < target * 12 && placed < target; attempt++) {
    const shape = rng.pick(SHAPES);
    const ox = rng.int(2, W - 3);
    const oy = rng.int(1, H - 2);
    const cells = shape.map(([dx, dy]) => [ox + dx, oy + dy] as const);
    if (cells.some(([x, y]) => !interior(x, y) || reserved[idx(x, y)] || noHard[idx(x, y)] || tiles[idx(x, y)] !== Tile.Floor)) continue;
    // Avoid fully walling an edge row next to the border (keeps lanes along the border mostly open).
    for (const [x, y] of cells) tiles[idx(x, y)] = Tile.Hard;
    if (!connected()) {
      for (const [x, y] of cells) tiles[idx(x, y)] = Tile.Floor;
      continue;
    }
    placed += cells.length;
  }

  openChokepoints();

  // ---- Type features that need walls ----
  const hz: Hazards = {
    ice: null, belt: null, pads: [], quantum: null, beams: [], beamCells: null, water: null, asteroids: null,
    trains: null, toxic: null, puddles: [], slime: [],
  };
  const featureCell = new Uint8Array(N); // cells holding a feature (no bricks there)

  const freeFloorAll = (): number[] => {
    const out: number[] = [];
    for (let i = 0; i < N; i++) if (interior(i % W, Math.floor(i / W)) && tiles[i] === Tile.Floor && !reserved[i] && !featureCell[i]) out.push(i);
    return out;
  };
  /**
   * Late-level gates (owner: from level 50 you HAVE to use the level's feature): x positions spread over the maze.
   * Never two before level 111 (owner, 2026-12-19: only from the level after Regeneration's boss, so a long level's
   * lost health can come back).
   */
  const gateCount = (lv50: number, lv2: number) => (info.level >= lv2 ? 2 : info.level >= lv50 ? 1 : 0);
  const gateColumns = (n: number): number[] => {
    const lo = 9;
    const hi = (info.boss ? bossArenaX : W) - 6;
    if (n <= 0 || hi - lo < 6) return [];
    return Array.from({ length: n }, (_, k) => lo + Math.round(((hi - lo) * (k + 1)) / (n + 1)) + rng.int(-1, 1));
  };


  if (info.type === 'ice') {
    const k = info.intensity;
    // Owner: ice was too punishing. Choice: quicker to steer and to stop than before (was 6/2.6 at the start).
    hz.ice = { accel: 8.5 - 2.5 * k, decel: 3.8 - 1.2 * k };
    // Black ice (owner, later levels): patches with no control at all, bigger on higher levels, and full-height
    // strips you have to cross. Choice: from level 50, 2 + 1 per 20 columns + 1 per 30 levels patches of 3 to
    // 4 + (level - 50) / 15 tiles (at most 14); strips one tile wide, one from level 70 and two from 111 (owner, 2026-12-19).
    if (info.level >= 50) {
      const bi = new Uint8Array(N);
      const patches = blackIcePatches(info.level, W);
      const maxSize = blackIceMax(info.level);
      const okCell = (x: number, y: number) => interior(x, y) && tiles[idx(x, y)] === Tile.Floor && !reserved[idx(x, y)] &&
        Math.abs(x - START_X) + Math.abs(y - START_Y) > 3 && x < bossArenaX - 1;
      for (let k2 = 0; k2 < patches; k2++) {
        const cand = freeFloorAll().filter((c) => okCell(c % W, Math.floor(c / W)) && !bi[c]);
        if (!cand.length) break;
        const blob = [rng.pick(cand)];
        bi[blob[0]!] = 1;
        const size = rng.int(3, maxSize);
        for (let t = 0; t < size * 6 && blob.length < size; t++) {
          const c = rng.pick(blob);
          const d = rng.int(0, 3);
          const nx = (c % W) + [0, 1, 0, -1][d]!;
          const ny = Math.floor(c / W) + [-1, 0, 1, 0][d]!;
          if (!okCell(nx, ny) || bi[idx(nx, ny)]) continue;
          bi[idx(nx, ny)] = 1;
          blob.push(idx(nx, ny));
        }
      }
      for (const sx of gateColumns(info.level >= TWO_GATES ? 2 : info.level >= 70 ? 1 : 0)) {
        for (let y = 1; y < H - 1; y++) {
          const i = idx(sx, y);
          if (reserved[i]) continue;
          tiles[i] = Tile.Floor;
          bi[i] = 1;
        }
      }
      for (let i = 0; i < N; i++) if (bi[i]) featureCell[i] = 1;
      hz.blackIce = bi;
    }
  }
  if (beltDirs) hz.belt = { dirs: beltDirs, speed: 1.1 + 0.9 * info.intensity };

  if (info.type === 'quantum') {
    const group = new Int8Array(N).fill(-1);
    const nGroups = info.intensity > 0.5 ? 3 : 2;
    const share = quantumShare(info.intensity);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = idx(x, y);
        if (tiles[i] !== Tile.Hard || !rng.chance(share)) continue;
        if (Math.abs(x - START_X) + Math.abs(y - START_Y) <= 2) continue;
        tiles[i] = Tile.Quantum;
        group[i] = (Math.floor(x / 5) + y) % nGroups;
      }
    }
    // A quantum cell walled in on all sides would be an unreachable pocket when it flickers off: keep it hard.
    const seen = new Uint8Array(N);
    const q = [idx(START_X, START_Y)];
    seen[q[0] as number] = 1;
    while (q.length) {
      const c = q.pop() as number;
      const x = c % W;
      const y = (c - x) / W;
      for (let d = 0; d < 4; d++) {
        const nx = x + [0, 1, 0, -1][d]!;
        const ny = y + [-1, 0, 1, 0][d]!;
        const n = idx(nx, ny);
        if (!interior(nx, ny) || seen[n] || !isOpen(tiles[n] as number)) continue;
        seen[n] = 1;
        q.push(n);
      }
    }
    for (let i = 0; i < N; i++) {
      if (tiles[i] === Tile.Quantum && !seen[i]) {
        tiles[i] = Tile.Hard;
        group[i] = -1;
      }
    }
    // Gates (owner, level 50+): a full-height quantum column, so you get across only while it's switched off.
    // Choice: one from level 50, two from 111 (owner, 2026-12-19); each gate switches as one group.
    gateColumns(gateCount(50, TWO_GATES)).forEach((gx, k) => {
      for (let y = 1; y < H - 1; y++) {
        const i = idx(gx, y);
        if (reserved[i]) continue;
        tiles[i] = Tile.Quantum;
        group[i] = k % nGroups;
      }
    });
    const period = 8 - 3 * info.intensity;
    const groups = Array.from({ length: nGroups }, (_, g) => ({ period, phase: (g / nGroups) * period, solid: true, warning: false }));
    hz.quantum = { group, groups };
  }

  if (info.type === 'laser') {
    const beamCells = new Uint8Array(N);
    // Gates (owner, level 50+): a beam running the full height of the level, so you have to cross it. Choice: one
    // from level 50, two from 111 (owner, 2026-12-19).
    for (const gx of gateColumns(gateCount(50, TWO_GATES))) {
      tiles[idx(gx, 1)] = Tile.Emitter;
      tiles[idx(gx, H - 2)] = Tile.Emitter;
      for (let y = 2; y < H - 2; y++) {
        tiles[idx(gx, y)] = Tile.Floor;
        beamCells[idx(gx, y)] = 1;
        featureCell[idx(gx, y)] = 1;
      }
      hz.beams.push({ x0: gx, y0: 1, x1: gx, y1: H - 2 });
    }
    const wanted = laserBeams(info.intensity, W);
    const segs: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const isWall = (x: number, y: number) => interior(x, y) && tiles[idx(x, y)] === Tile.Hard;
    const okCell = (x: number, y: number) =>
      interior(x, y) && tiles[idx(x, y)] === Tile.Floor && !reserved[idx(x, y)] && !beamCells[idx(x, y)] && x < bossArenaX;
    for (let y = 1; y < H - 1; y++) {
      let x = 1;
      while (x < W - 1) {
        if (isWall(x, y)) {
          let e = x + 1;
          while (e < W - 1 && okCell(e, y)) e++;
          if (e - x - 1 >= 3 && e - x - 1 <= 12 && isWall(e, y)) segs.push({ x0: x, y0: y, x1: e, y1: y });
          x = e;
        } else x++;
      }
    }
    for (let x = 1; x < W - 1; x++) {
      let y = 1;
      while (y < H - 1) {
        if (isWall(x, y)) {
          let e = y + 1;
          while (e < H - 1 && okCell(x, e)) e++;
          if (e - y - 1 >= 3 && isWall(x, e)) segs.push({ x0: x, y0: y, x1: x, y1: e });
          y = e;
        } else y++;
      }
    }
    rng.shuffle(segs);
    // How many separate areas the beams leave to walk in (bricks count as open: they break).
    const areas = (): number => {
      const seen = new Uint8Array(N);
      let n = 0;
      for (let s = 0; s < N; s++) {
        if (seen[s] || beamCells[s] || solid(s)) continue;
        n++;
        seen[s] = 1;
        const q = [s];
        for (let h = 0; h < q.length; h++) {
          for (const c of [q[h]! - W, q[h]! + 1, q[h]! + W, q[h]! - 1]) {
            if (seen[c] || beamCells[c] || solid(c)) continue;
            seen[c] = 1;
            q.push(c);
          }
        }
      }
      return n;
    };
    let apart = areas();
    for (const s of segs) {
      if (hz.beams.length >= wanted) break;
      const cells: number[] = [];
      let clash = false;
      const dx = Math.sign(s.x1 - s.x0);
      const dy = Math.sign(s.y1 - s.y0);
      for (let x = s.x0 + dx, y = s.y0 + dy; x !== s.x1 || y !== s.y1; x += dx, y += dy) {
        if (!okCell(x, y) || Math.abs(x - START_X) + Math.abs(y - START_Y) <= 2) clash = true;
        cells.push(idx(x, y));
      }
      if (clash) continue;
      // Only a gate is ever in the way: a beam that cuts anything off, with the steel and beams round it, isn't put
      // there (owner, 2026-12-29: level 108 had one you had to walk through).
      for (const c of cells) beamCells[c] = 1;
      const now = areas();
      if (now > apart) {
        for (const c of cells) beamCells[c] = 0;
        continue;
      }
      apart = now;
      tiles[idx(s.x0, s.y0)] = Tile.Emitter;
      tiles[idx(s.x1, s.y1)] = Tile.Emitter;
      for (const c of cells) featureCell[c] = 1;
      hz.beams.push(s);
    }
    hz.beamCells = beamCells;
    // A gate's end emitter can wall off a floor cell tucked in against the steel beside it: such a pocket becomes
    // steel (every open cell must be reachable).
    const seen = new Uint8Array(N);
    const s0 = idx(START_X, START_Y);
    seen[s0] = 1;
    const q = [s0];
    for (let h = 0; h < q.length; h++) {
      const c = q[h]!;
      const x = c % W;
      const y = (c - x) / W;
      for (let d = 0; d < 4; d++) {
        const nx = x + [0, 1, 0, -1][d]!;
        const ny = y + [-1, 0, 1, 0][d]!;
        const n = idx(nx, ny);
        if (!interior(nx, ny) || seen[n] || solid(n)) continue;
        seen[n] = 1;
        q.push(n);
      }
    }
    for (let i = 0; i < N; i++) if (interior(i % W, Math.floor(i / W)) && !solid(i) && !seen[i]) tiles[i] = Tile.Hard;
  }

  const freeFloor = (minX = 3, maxX = W - 2): number[] => {
    const out: number[] = [];
    for (let y = 1; y < H - 1; y++) {
      for (let x = Math.max(1, minX); x <= Math.min(W - 2, maxX); x++) {
        const i = idx(x, y);
        if (tiles[i] === Tile.Floor && !reserved[i] && !featureCell[i]) out.push(i);
      }
    }
    return out;
  };

  /** Open cells reachable from the start, walking and through teleport pads. */
  const reachFromStart = (): Uint8Array => {
    const seen = new Uint8Array(N);
    const s0 = idx(START_X, START_Y);
    seen[s0] = 1;
    const q = [s0];
    for (let h = 0; h < q.length; h++) {
      const c = q[h]!;
      const x = c % W;
      const y = (c - x) / W;
      const next = [0, 1, 2, 3].map((d) => idx(x + [0, 1, 0, -1][d]!, y + [-1, 0, 1, 0][d]!));
      for (const pd of hz.pads) {
        if (idx(pd.x, pd.y) !== c) continue;
        const to = hz.pads.find((o) => o.id === pd.partner);
        if (to) next.push(idx(to.x, to.y));
      }
      for (const n of next) {
        if (seen[n] || !interior(n % W, Math.floor(n / W)) || !isOpen(tiles[n] as number)) continue;
        seen[n] = 1;
        q.push(n);
      }
    }
    return seen;
  };
  if (info.type === 'teleport') {
    const pairs = padPairs(info.intensity, W);
    const used: number[] = [];
    const far = Math.max(6, Math.floor(W / 4));
    let pid = 0;
    // Rifts (owner, level 50+): full-height steel cuts the level apart; a pad pair is the only way on. Choice: one
    // rift from level 50, two from 111 (owner, 2026-12-19: never two gates before then; it was 90). The far pad lands
    // in a cleared 3x3 so it's never cramped (owner).
    const rifts = gateColumns(info.level >= TWO_GATES ? 2 : info.level >= 50 ? 1 : 0);
    for (const rx of rifts) {
      for (let y = 1; y < H - 1; y++) {
        tiles[idx(rx, y)] = Tile.Hard;
        protect[idx(rx, y)] = 1;
      }
      const seen = reachFromStart();
      const near: number[] = [];
      const beyond: number[] = [];
      for (let y = 2; y < H - 2; y++) {
        for (let x = rx - 4; x <= rx - 2; x++) if (seen[idx(x, y)] && tiles[idx(x, y)] === Tile.Floor && !featureCell[idx(x, y)] && !reserved[idx(x, y)]) near.push(idx(x, y));
        for (let x = rx + 2; x <= rx + 4; x++) if (!protect[idx(x, y)]) beyond.push(idx(x, y));
      }
      if (!near.length || !beyond.length) continue;
      const a = rng.pick(near);
      const bc = rng.pick(beyond);
      const bx = bc % W;
      const by = Math.floor(bc / W);
      for (let y = by - 1; y <= by + 1; y++) {
        for (let x = bx - 1; x <= bx + 1; x++) {
          if (!interior(x, y) || protect[idx(x, y)]) continue;
          tiles[idx(x, y)] = Tile.Floor;
          noBrick[idx(x, y)] = 1;
        }
      }
      const p = hz.pads.length / 2;
      const ia = pid++;
      const ib = pid++;
      hz.pads.push({ id: ia, x: a % W, y: Math.floor(a / W), pair: p, partner: ib });
      hz.pads.push({ id: ib, x: bx, y: by, pair: p, partner: ia });
      featureCell[a] = 1;
      featureCell[bc] = 1;
      used.push(a, bc);
    }
    if (rifts.length) {
      // Bits cut off from everything by the rifts become steel.
      const seen = reachFromStart();
      for (let i = 0; i < N; i++) if (interior(i % W, Math.floor(i / W)) && isOpen(tiles[i] as number) && !seen[i]) tiles[i] = Tile.Hard;
    }
    const cand = rng.shuffle(freeFloor(3, bossArenaX - 2));
    for (let p = 0; p < pairs; p++) {
      const a = cand.find((c) => !used.includes(c) && used.every((u) => Math.abs((u % W) - (c % W)) + Math.abs(Math.floor(u / W) - Math.floor(c / W)) > 3));
      if (a === undefined) break;
      const b = cand.find((c) => c !== a && !used.includes(c) && Math.abs((c % W) - (a % W)) >= far &&
        used.every((u) => Math.abs((u % W) - (c % W)) + Math.abs(Math.floor(u / W) - Math.floor(c / W)) > 3));
      if (b === undefined) break;
      used.push(a, b);
      const ia = pid++;
      const ib = pid++;
      hz.pads.push({ id: ia, x: a % W, y: Math.floor(a / W), pair: p, partner: ib });
      hz.pads.push({ id: ib, x: b % W, y: Math.floor(b / W), pair: p, partner: ia });
      featureCell[a] = 1;
      featureCell[b] = 1;
    }
    // A sealed pocket reachable only through a pad: wall a 3x3 room's ring and drop one pad of a new pair inside.
    const tryPocket = () => {
      for (let t = 0; t < 40; t++) {
        const ax = rng.int(6, Math.max(6, bossArenaX - 6));
        const ay = rng.int(2, H - 5);
        const ring: number[] = [];
        const inside: number[] = [];
        let bad = false;
        for (let y = ay - 1; y <= ay + 3; y++) {
          for (let x = ax - 1; x <= ax + 3; x++) {
            const i = idx(x, y);
            const edge = y === ay - 1 || y === ay + 3 || x === ax - 1 || x === ax + 3;
            if (reserved[i] || featureCell[i] || tiles[i] === Tile.Emitter) bad = true;
            if (edge) {
              if (interior(x, y)) ring.push(i);
            } else {
              if (!interior(x, y)) bad = true;
              inside.push(i);
            }
          }
        }
        if (bad) continue;
        const saved = ring.map((i) => tiles[i] as number);
        const savedIn = inside.map((i) => tiles[i] as number);
        for (const i of ring) tiles[i] = Tile.Hard;
        // The rest of the map must stay connected without the pocket: treat the pocket as walls for the check.
        for (const i of inside) tiles[i] = Tile.Hard;
        const ok = connected();
        for (const i of inside) tiles[i] = Tile.Floor;
        if (!ok) {
          ring.forEach((i, k) => (tiles[i] = saved[k] as number));
          inside.forEach((i, k) => (tiles[i] = savedIn[k] as number));
          continue;
        }
        const centre = idx(ax + 1, ay + 1);
        const outside = rng.shuffle(freeFloor(3, bossArenaX - 2)).find((c) => !used.includes(c) && Math.abs((c % W) - ax) >= 6);
        if (outside === undefined) return;
        const p = hz.pads.length / 2;
        const ia = pid++;
        const ib = pid++;
        hz.pads.push({ id: ia, x: ax + 1, y: ay + 1, pair: p, partner: ib });
        hz.pads.push({ id: ib, x: outside % W, y: Math.floor(outside / W), pair: p, partner: ia });
        featureCell[centre] = 1;
        featureCell[outside] = 1;
        used.push(centre, outside);
        for (const i of ring) protect[i] = 1;
        for (const i of inside) protect[i] = 1;
        openChokepoints();
        return;
      }
    };
    if (!info.boss && !rifts.length && !info.arena) tryPocket();
  }

  if (info.type === 'toxic') {
    // Owner: more and bigger pools, spread over the whole level, and never in the way: every open cell stays
    // reachable without wading, and there are still two ways across.
    const toxic = new Uint8Array(N);
    const pools = toxicPools(info.intensity, W);
    const x0 = 5;
    const x1 = bossArenaX - 2;
    const sealsOff = (): boolean => {
      const block = (i: number) => solid(i) || toxic[i] === 1;
      if (chokepoint(block) !== -1) return true;
      // Every dry open cell must be reachable without stepping in a pool.
      const seen = new Uint8Array(N);
      const s0 = idx(START_X, START_Y);
      seen[s0] = 1;
      const q = [s0];
      for (let h = 0; h < q.length; h++) {
        const c = q[h]!;
        const x = c % W;
        const y = (c - x) / W;
        for (let d = 0; d < 4; d++) {
          const n = idx(x + [0, 1, 0, -1][d]!, y + [-1, 0, 1, 0][d]!);
          if (!interior(n % W, Math.floor(n / W)) || seen[n] || block(n)) continue;
          seen[n] = 1;
          q.push(n);
        }
      }
      for (let i = 0; i < N; i++) if (!block(i) && interior(i % W, Math.floor(i / W)) && !seen[i]) return true;
      return false;
    };
    for (let k = 0; k < pools; k++) {
      // One pool per slice of the level, so they are spread out.
      const sx0 = x0 + Math.floor((k * (x1 - x0)) / pools);
      const sx1 = x0 + Math.floor(((k + 1) * (x1 - x0)) / pools);
      const cand = rng.shuffle(freeFloor(sx0, sx1)).filter((c) => !toxic[c] && Math.abs((c % W) - START_X) + Math.abs(Math.floor(c / W) - START_Y) > 3);
      for (const seed of cand.slice(0, 6)) {
        const size = rng.int(4, toxicMax(info.intensity));
        const blob = [seed];
        toxic[seed] = 1;
        for (let t = 0; t < size * 4 && blob.length < size; t++) {
          const c = rng.pick(blob);
          const d = rng.int(0, 3);
          const nx = (c % W) + [0, 1, 0, -1][d]!;
          const ny = Math.floor(c / W) + [-1, 0, 1, 0][d]!;
          const n = idx(nx, ny);
          if (!interior(nx, ny) || tiles[n] !== Tile.Floor || reserved[n] || featureCell[n] || toxic[n]) continue;
          if (Math.abs(nx - START_X) + Math.abs(ny - START_Y) <= 3) continue;
          toxic[n] = 1;
          blob.push(n);
          if (sealsOff()) {
            toxic[n] = 0;
            blob.pop();
          }
        }
        if (sealsOff()) {
          for (const c of blob) toxic[c] = 0;
          continue;
        }
        for (const c of blob) featureCell[c] = 1;
        break;
      }
    }
    // Moats (owner, level 50+): a band of sludge across the whole height that you have to wade through. Choice: one
    // from level 50, two from 111 (owner, 2026-12-19), one tile wide.
    for (const gx of gateColumns(gateCount(50, TWO_GATES))) {
      for (let y = 1; y < H - 1; y++) {
        const i = idx(gx, y);
        if (reserved[i] || featureCell[i]) continue;
        tiles[i] = Tile.Floor;
        toxic[i] = 1;
        featureCell[i] = 1;
      }
    }
    hz.toxic = toxic;
  }

  if (info.type === 'water') {
    const tank = waterTank(info.level, W);
    hz.water = { total: tank, left: tank };
    // Air bubbles (owner, later levels): the tank runs out much sooner, so you have to reach these to breathe.
    // Choice: a 2x2 bubble every 10-13 columns, from level 50; each on open floor you can walk to. A Battle or
    // Survival arena has one every 7-9 columns (choice, 2026-12-17: a round or a run never ends, and everyone in it
    // needs them: two in a Battle arena were fought over to the death).
    if (info.level >= 50) {
      const seen = reachFromStart();
      const pockets: { x: number; y: number; w: number; h: number }[] = [];
      const gap = (): number => (info.arena ? rng.int(7, 9) : rng.int(10, 13));
      for (let x = (info.arena ? 3 : 8) + rng.int(0, 3); x < (info.boss ? bossArenaX : W) - (info.arena ? 3 : 4); x += gap()) {
        const cand: number[] = [];
        for (let y = 1; y < H - 2; y++) {
          for (let dx = 0; dx < 3; dx++) {
            const i = idx(x + dx, y);
            if (seen[i] && tiles[i] === Tile.Floor && !reserved[i] && !featureCell[i]) cand.push(i);
          }
        }
        if (!cand.length) continue;
        const c = rng.pick(cand);
        const ax = Math.min(c % W, W - 3);
        const ay = Math.min(Math.floor(c / W), H - 3);
        for (let y = ay; y < ay + 2; y++) {
          for (let xx = ax; xx < ax + 2; xx++) {
            const i = idx(xx, y);
            if (!interior(xx, y)) continue;
            tiles[i] = Tile.Floor;
            featureCell[i] = 1;
            noBrick[i] = 1;
          }
        }
        pockets.push({ x: ax, y: ay, w: 2, h: 2 });
      }
      hz.water.pockets = pockets;
    }
  }
  // Owner: rarer asteroids (choice: about half as often as before).
  if (info.type === 'asteroid') hz.asteroids = { next: 5, interval: 6.5 - 2.5 * info.intensity };
  if (info.type === 'train') {
    const lo = 9 - 4 * info.intensity;
    hz.trains = {
      tracks: trackRows.map((row, k) => ({ row, next: 5 + k * 3 + rng.range(0, 3) })),
      list: [],
      interval: [lo, lo + 5],
      speed: trainSpeed(info.level),
    };
  }

  // ---- Bricks ----
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = idx(x, y);
      if (tiles[i] !== Tile.Floor || reserved[i] || featureCell[i] || noBrick[i]) continue;
      const density = x >= bossArenaX ? 0.12 : info.brickDensity;
      if (rng.chance(density)) tiles[i] = Tile.Soft;
    }
  }

  // ---- Robot spawns: spread across the maze, each on a cleared cell with a free neighbour ----
  const robotsMaxX = info.boss ? bossArenaX - 2 : W - 2;
  const spawnable = (x: number, y: number) => {
    const i = idx(x, y);
    return interior(x, y) && (tiles[i] === Tile.Floor || tiles[i] === Tile.Soft) && !reserved[i] && !(hz.toxic?.[i]) &&
      !hz.pads.some((p) => p.x === x && p.y === y) && !(hz.beamCells?.[i]);
  };
  const kinds = Object.keys(info.mix) as RobotKind[];
  const weights = kinds.map((k) => info.mix[k] ?? 0);
  const spawnList: { x: number; y: number; kind: RobotKind }[] = [];
  const minX = 7;
  const span = Math.max(1, robotsMaxX - minX + 1);
  for (let r = 0; r < info.robots; r++) {
    const segA = minX + Math.floor((r * span) / info.robots);
    const segB = Math.max(segA, minX + Math.floor(((r + 1) * span) / info.robots) - 1);
    let pos: [number, number] | null = null;
    for (let t = 0; t < 60 && !pos; t++) {
      const x = rng.int(segA, Math.min(robotsMaxX, segB));
      const y = rng.int(1, H - 2);
      if (spawnable(x, y) && !spawnList.some((s) => s.x === x && s.y === y)) pos = [x, y];
    }
    if (!pos) continue;
    let kind = rng.weighted(kinds, weights);
    if (info.newRobot && r % 3 === 1) kind = info.newRobot;
    // No phantoms in the first quarter of the level (owner, 2026-12-19: not in the crowded start, before you have
    // cleared any room): another of the level's kinds there instead.
    if (kind === 'phantom' && pos[0] < Math.floor(W * PHANTOM_FREE)) {
      const others = kinds.filter((k) => k !== 'phantom' && (info.mix[k] ?? 0) > 0);
      kind = others.length ? rng.weighted(others, others.map((k) => info.mix[k] ?? 0)) : 'walker';
    }
    spawnList.push({ x: pos[0], y: pos[1], kind });
    const [x, y] = pos;
    tiles[idx(x, y)] = Tile.Floor;
    // Give it room: clear one or two neighbours.
    const nbrs = rng.shuffle([0, 1, 2, 3]);
    let cleared = 0;
    for (const d of nbrs) {
      const nx = x + [0, 1, 0, -1][d]!;
      const ny = y + [-1, 0, 1, 0][d]!;
      if (!interior(nx, ny)) continue;
      const n = idx(nx, ny);
      if (tiles[n] === Tile.Soft) tiles[n] = Tile.Floor;
      if (tiles[n] === Tile.Floor) cleared++;
      if (cleared >= 2) break;
    }
  }

  // Every teleport pad gets at least one free tile next to it, so you can always step off (owner).
  for (const pd of hz.pads) {
    const nb = [0, 1, 2, 3].map((d) => [pd.x + [0, 1, 0, -1][d]!, pd.y + [-1, 0, 1, 0][d]!] as const).filter(([x, y]) => interior(x, y));
    if (nb.some(([x, y]) => tiles[idx(x, y)] === Tile.Floor)) continue;
    const soft = nb.filter(([x, y]) => tiles[idx(x, y)] === Tile.Soft);
    const hard = nb.filter(([x, y]) => tiles[idx(x, y)] === Tile.Hard && !protect[idx(x, y)]);
    const pick = soft.length ? rng.pick(soft) : hard.length ? rng.pick(hard) : null;
    if (pick) tiles[idx(pick[0], pick[1])] = Tile.Floor;
  }

  // ---- Hidden items: the portal, then gold under 25% of bricks ----
  const hidden = new Uint8Array(N);
  const bricks: number[] = [];
  for (let i = 0; i < N; i++) if (tiles[i] === Tile.Soft) bricks.push(i);
  // Every level ends through the portal, boss levels included (owner).
  const needPortal = true;
  let portal = { x: W - 3, y: START_Y, revealed: false, open: false };
  if (needPortal) {
    const far = bricks.filter((i) => (i % W) >= Math.floor(W * 0.45) && (i % W) < (info.boss ? bossArenaX : W));
    const pool = far.length ? far : bricks;
    if (pool.length) {
      const c = rng.pick(pool);
      hidden[c] = 2;
      portal = { x: c % W, y: Math.floor(c / W), revealed: false, open: false };
    } else {
      // No bricks at all (tiny chance): the portal sits revealed on a far floor cell.
      const f = freeFloor(Math.floor(W * 0.6));
      const c = f.length ? rng.pick(f) : idx(W - 3, START_Y);
      portal = { x: c % W, y: Math.floor(c / W), revealed: true, open: false };
    }
  }
  // One brick per level hides a permanent basic upgrade (owner).
  const free = bricks.filter((i) => !hidden[i] && (i % W) >= 4);
  if (free.length) hidden[rng.pick(free)] = 3;
  // Owner: half the bricks hide scraps (was a quarter), each worth a quarter as much (brickGold).
  for (const i of bricks) if (!hidden[i] && rng.chance(0.5)) hidden[i] = 1;

  const player = newPlayer(0, load, START_X, START_Y, W);

  const world: World = {
    info, load, W, H, tiles, hidden, qSolid: new Uint8Array(N), portal, player, mode: 'campaign', players: [player],
    bombs: [], explosions: [], echoes: [], lingers: [], robots: [], boss: null, pickups: [], projectiles: [], telegraphs: [],
    hazards: hz, time: 0, status: 'play', events: [], rng, nextId: 1, roundGold: 0,
    field: new Int16Array(N), fieldGhost: new Int16Array(N), fieldT: 0, viewX0: 0, viewX1: 20, kills: 0,
    bricksBroken: 0, goldScale: 1, collapse: new Map(), collapseTotal: 0.7, rewardTaken: false, rewardOwned: false, curse: null, startX: START_X, startY: START_Y,
  };
  for (let i = 0; i < N; i++) if (tiles[i] === Tile.Quantum) world.qSolid[i] = 1;
  for (const s of spawnList) world.robots.push(makeRobot(world, s.kind, s.x, s.y, false));
  if (info.boss) world.boss = createBoss(world, info.boss, W - 5, START_Y, bossArenaX);
  return world;
}

export type { TeleportPad };
