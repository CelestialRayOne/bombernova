// Battle bots (owner, 2026-12-15): computer players that play like Atomic Bomberman's, Easy / Normal / Hard. They
// read the arena the way a player does: where every bomb will burn and when (chains and echoes included, the falling
// steel of sudden death, meteors on their way, trains), and they never walk into a flame they can see coming. Then,
// by how good they are: blast bricks to find power-ups, pick power-ups up, and go after the other cadets, laying a bomb
// only when they can get clear of it. Easy ones think slowly and now and then forget to check their way out; Hard ones
// think fast, hunt, cut players off, steer clear of the curse and set off remote bombs on a cadet in the blast.
// Everything comes from the world and its random numbers, so every peer of an online match gets the same bot moves.
import { CHAIN_DELAY, FLAME_LIFE, FUSE, loadOf } from './bombs';
import { isWall } from './physics';
import { SPECIAL_NUMBERS } from './progress';
import { DX, DY, type Dir, Tile } from './types';
import { type BotBrain, type Input, NO_INPUT, type Player, type World } from './world';

/** Seconds between decisions (choice). */
const THINK = { easy: 0.55, normal: 0.3, hard: 0.15 } as const;
/** How often it lays a bomb without checking its way out (choice: Easy forgets now and then). */
const CARELESS = { easy: 0.07, normal: 0.015, hard: 0 } as const;
/** How keen it is on other cadets rather than bricks and power-ups (choice). */
const HUNT = { easy: 0.1, normal: 0.35, hard: 0.7 } as const;
/** How far it looks for things to do (steps). */
const LOOK = { easy: 8, normal: 12, hard: 18 } as const;
/** Spare time it wants between leaving a cell and the flame arriving (s). */
const MARGIN = 0.15;

type Burn = Float32Array;

/** Cells nothing can stand on or walk through, for this cadet (walls, bricks, bombs it has left, deadly floor). */
function blockedFor(w: World, p: Player, i: number): boolean {
  const t = w.tiles[i];
  if (t === Tile.Border || t === Tile.Hard || t === Tile.Emitter) return true;
  if (t === Tile.Quantum) return true;
  if (t === Tile.Soft && p.ghostT <= 0) return true;
  if (w.collapse.has(i) && p.ghostT <= 0) return true;
  if (w.hazards.toxic?.[i] || w.hazards.beamCells?.[i]) return true;
  const x = i % w.W;
  const y = (i - x) / w.W;
  return w.bombs.some((b) => Math.round(b.x) === x && Math.round(b.y) === y && !p.passBombs.has(b.id));
}

/** The cells a blast from (cx, cy) reaches, as the real one does (bricks swallow it, bombs stop it). */
function reach(w: World, cx: number, cy: number, range: number, pierce: number): number[] {
  const out = [cy * w.W + cx];
  for (let d = 0; d < 4; d++) {
    let left = pierce;
    for (let k = 1; k < range; k++) {
      const x = cx + DX[d]! * k;
      const y = cy + DY[d]! * k;
      if (isWall(w, x, y)) break;
      const i = y * w.W + x;
      if (w.tiles[i] === Tile.Soft) {
        if (left-- > 0) continue;
        break;
      }
      if (w.collapse.has(i)) break;
      out.push(i);
      if (w.bombs.some((b) => Math.round(b.x) === x && Math.round(b.y) === y)) break;
    }
  }
  return out;
}

interface Planned {
  x: number;
  y: number;
  t: number;
  range: number;
  pierce: number;
}

/**
 * When each cell next burns (seconds from now; Infinity: not that anyone can see). Bombs (chains included), live
 * flames, echoes to come, meteors and sudden-death steel on their way, trains on their tracks. `extra`: a bomb it is
 * thinking of laying.
 */
export function burnTimes(w: World, viewer?: Player, extra?: Planned): Burn {
  const out = new Float32Array(w.W * w.H).fill(Infinity);
  const set = (i: number, t: number) => {
    if (t < out[i]!) out[i] = t;
  };
  const list: Planned[] = w.bombs.map((b) => {
    const lo = loadOf(w, b.owner === 'player' ? (b.by ?? 0) : undefined);
    const pierce = b.owner === 'player' && lo.specials.flame === 'pierce' ? SPECIAL_NUMBERS.pierce(lo.cat.flame) : 0;
    // Someone else's remote bomb can go off any moment they like; its own goes off when it says so.
    const t = b.kind === 'remote' && (b.by ?? -1) !== viewer?.id ? Math.min(b.fuse, 0.35) : b.fuse;
    return { x: Math.round(b.x), y: Math.round(b.y), t, range: b.golden ? w.W : b.range, pierce };
  });
  if (extra) list.push(extra);
  const cells = list.map((b) => reach(w, b.x, b.y, b.range, b.pierce));
  // Chains: a bomb a blast reaches goes off a moment later.
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    list.forEach((a, ai) => {
      for (const c of cells[ai]!) {
        list.forEach((b, bi) => {
          if (bi === ai || b.y * w.W + b.x !== c) return;
          if (b.t > a.t + CHAIN_DELAY) {
            b.t = a.t + CHAIN_DELAY;
            changed = true;
          }
        });
      }
    });
    if (!changed) break;
  }
  list.forEach((b, bi) => {
    for (const c of cells[bi]!) set(c, b.t);
  });
  for (const e of w.explosions) for (const c of e.cells) set(c.y * w.W + c.x, 0);
  for (const e of w.echoes) for (const c of e.cells) set(c.y * w.W + c.x, e.t);
  for (const t of w.telegraphs) if (t.style === 'asteroid' || t.damage > 0) for (const c of t.cells) set(c.y * w.W + c.x, t.t);
  for (const f of w.battle?.falling ?? []) set(f.i, f.t);
  for (const tr of w.hazards.trains?.list ?? []) for (let x = 1; x < w.W - 1; x++) set(tr.row * w.W + x, Math.max(0, tr.warn));
  return out;
}

/** Is cell i burning, or about to, while a cadet passes through it from `ta` to `tb`? */
const unsafe = (burn: Burn, i: number, ta: number, tb: number) => {
  const t = burn[i]!;
  return t < tb + MARGIN && t + FLAME_LIFE + MARGIN > ta;
};

interface Route {
  /** Cells to walk through, first step first (empty: stay). */
  path: number[];
  end: number;
  steps: number;
}

/**
 * Breadth-first over the cells it can walk (each step takes 1 / speed seconds), never through a cell burning while
 * it would be in it. Calls `want` on each cell reached; stops at the first `true` (or `limit` steps).
 */
function search(w: World, p: Player, burn: Burn, want: (i: number, steps: number) => boolean, limit: number, from?: number): Route | null {
  const N = w.W * w.H;
  const start = from ?? Math.round(p.y) * w.W + Math.round(p.x);
  const step = 1 / Math.max(0.5, p.load.speed);
  const prev = new Int32Array(N).fill(-1);
  const depth = new Int16Array(N);
  prev[start] = start;
  const q = [start];
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!;
    const d = depth[c]!;
    if (want(c, d)) {
      const path: number[] = [];
      for (let k = c; k !== start; k = prev[k]!) path.push(k);
      return { path: path.reverse(), end: c, steps: d };
    }
    if (d >= limit) continue;
    const x = c % w.W;
    const y = (c - x) / w.W;
    for (let dir = 0; dir < 4; dir++) {
      const n = (y + DY[dir]!) * w.W + x + DX[dir]!;
      if (prev[n] !== -1 || blockedFor(w, p, n)) continue;
      if (unsafe(burn, n, (d + 0.5) * step, (d + 1.5) * step)) continue;
      prev[n] = c;
      depth[n] = d + 1;
      q.push(n);
    }
  }
  return null;
}

/** A cell it can stand on with nothing coming its way. */
const safeCell = (burn: Burn, i: number) => burn[i] === Infinity;

/** The nearest cell out of every blast it can see coming. */
function escape(w: World, p: Player, burn: Burn, limit = 14, from?: number): Route | null {
  return search(w, p, burn, (i) => safeCell(burn, i), limit, from);
}

/**
 * Boxed in with no safe cell in reach (choice): the cell it can reach that burns last, so it lives as long as it can
 * while the blasts around it may open a way out.
 */
function hide(w: World, p: Player, burn: Burn): Route | null {
  let best = -1;
  let latest = -Infinity;
  search(w, p, burn, (i) => {
    if (burn[i]! > latest) {
      latest = burn[i]!;
      best = i;
    }
    return false;
  }, 10);
  const here = Math.round(p.y) * w.W + Math.round(p.x);
  if (best < 0 || best === here) return null;
  return search(w, p, burn, (i) => i === best, 10);
}

/** Would it get clear of a bomb it laid on cell `at` (where it stands, unless given)? */
function canFlee(w: World, p: Player, at = Math.round(p.y) * w.W + Math.round(p.x)): boolean {
  const lo = p.load;
  const pierce = lo.specials.flame === 'pierce' ? SPECIAL_NUMBERS.pierce(lo.cat.flame) : 0;
  const fuse = lo.specials.bomb === 'remote' ? SPECIAL_NUMBERS.remoteFuse(lo.cat.bomb) : FUSE;
  const range = p.curse === 'tiny' ? 2 : lo.range;
  const burn = burnTimes(w, p, { x: at % w.W, y: Math.floor(at / w.W), t: fuse, range, pierce });
  const r = escape(w, p, burn, 12, at);
  return !!r && r.steps / Math.max(0.5, lo.speed) < Math.min(fuse, FUSE) - 0.35;
}

/** Bricks a bomb laid at cell i would break. */
function bricksHit(w: World, p: Player, i: number): number {
  const x = i % w.W;
  const y = (i - x) / w.W;
  const lo = p.load;
  const pierce = lo.specials.flame === 'pierce' ? SPECIAL_NUMBERS.pierce(lo.cat.flame) : 0;
  const range = p.curse === 'tiny' ? 2 : lo.range;
  let n = 0;
  for (let d = 0; d < 4; d++) {
    let left = pierce;
    for (let k = 1; k < range; k++) {
      const cx = x + DX[d]! * k;
      const cy = y + DY[d]! * k;
      if (isWall(w, cx, cy)) break;
      if (w.tiles[cy * w.W + cx] === Tile.Soft) {
        n++;
        if (left-- > 0) continue;
        break;
      }
    }
  }
  return n;
}

/** Cadets of another side its blast from cell i would catch. */
function foesHit(w: World, p: Player, i: number, side: (q: Player) => number): Player[] {
  const lo = p.load;
  const cells = new Set(reach(w, i % w.W, Math.floor(i / w.W), p.curse === 'tiny' ? 2 : lo.range, lo.specials.flame === 'pierce' ? SPECIAL_NUMBERS.pierce(lo.cat.flame) : 0));
  return w.players.filter((q) => q !== p && !q.dead && side(q) !== side(p) && cells.has(Math.round(q.y) * w.W + Math.round(q.x)));
}

/** A teammate its blast from cell i would catch (it holds its fire). */
function friendsHit(w: World, p: Player, i: number, side: (q: Player) => number): boolean {
  if (!w.battle?.teams) return false;
  const lo = p.load;
  const cells = new Set(reach(w, i % w.W, Math.floor(i / w.W), p.curse === 'tiny' ? 2 : lo.range, lo.specials.flame === 'pierce' ? SPECIAL_NUMBERS.pierce(lo.cat.flame) : 0));
  return w.players.some((q) => q !== p && !q.dead && side(q) === side(p) && cells.has(Math.round(q.y) * w.W + Math.round(q.x)));
}

/** One step's input for a bot. */
export function botInput(w: World, p: Player, dt: number, side: (q: Player) => number): Input {
  const brain = p.bot;
  if (!brain || p.dead || p.won) return NO_INPUT;
  const lv = brain.level;
  const here = Math.round(p.y) * w.W + Math.round(p.x);
  const burn = burnTimes(w, p);
  let bomb = false;
  let special = false;
  brain.think -= dt;
  // In danger: get out first, whatever it was doing (Easy notices only when it next thinks). With no way out yet (a
  // flame in the way that is about to die down) it looks again every step.
  const threatened = burn[here]! < Infinity;
  if (threatened && (lv !== 'easy' || brain.think <= 0 || brain.goal === 'flee')) {
    if (brain.goal !== 'flee' || !brain.path.length || !pathOk(w, p, brain.path, burn)) {
      const r = escape(w, p, burn) ?? hide(w, p, burn);
      brain.path = r ? r.path : [];
      brain.goal = 'flee';
      brain.layAtEnd = false;
    }
  } else if (brain.goal === 'flee' && !threatened) {
    brain.goal = 'idle';
    brain.path = [];
    brain.think = Math.min(brain.think, 0.05);
  }
  // A path that runs into fire is dropped.
  if (brain.goal !== 'flee' && brain.path.length && !pathOk(w, p, brain.path, burn)) {
    brain.path = [];
    brain.goal = 'idle';
  }
  if (brain.think <= 0 && brain.goal !== 'flee') {
    brain.think = THINK[lv] * w.rng.range(0.8, 1.2);
    const plan = decide(w, p, burn, side);
    if (plan) {
      brain.path = plan.path;
      brain.goal = plan.goal;
      brain.layAtEnd = plan.lay;
    }
    // A foe in the blast of its remote bombs (Hard): set them off, if it is clear itself.
    if (lv === 'hard' && p.load.specials.bomb === 'remote') {
      const mine = w.bombs.filter((b) => b.kind === 'remote' && (b.by ?? -1) === p.id);
      if (mine.length) {
        const cells = new Set<number>();
        for (const b of mine) for (const c of reach(w, Math.round(b.x), Math.round(b.y), b.golden ? w.W : b.range, 0)) cells.add(c);
        const foeIn = w.players.some((q) => q !== p && !q.dead && side(q) !== side(p) && cells.has(Math.round(q.y) * w.W + Math.round(q.x)));
        if (foeIn && !cells.has(here)) special = true;
      }
    }
  }
  // Arrived: lay the bomb it came to lay if it can still get away (Easy now and then doesn't check), then it flees.
  // No way out from here after all: it thinks of something else, a moment later.
  if (!brain.path.length && brain.layAtEnd) {
    brain.layAtEnd = false;
    brain.goal = 'idle';
    if (w.rng.chance(CARELESS[lv]) || canFlee(w, p)) bomb = true;
    brain.think = bomb ? 0.05 : THINK[lv];
  }
  const mv = steer(w, p, brain, burn);
  return { ...NO_INPUT, ...mv, bomb, specialDown: special };
}

/** Still walkable, and nothing burning on it by the time it gets there. */
function pathOk(w: World, p: Player, path: number[], burn: Burn): boolean {
  const step = 1 / Math.max(0.5, p.load.speed);
  return path.every((c, k) => !blockedFor(w, p, c) && !unsafe(burn, c, (k + 0.3) * step, (k + 1.5) * step));
}

/**
 * What to do next: a power-up, a brick to blast, a cadet to go after, or a wander. It only ever heads for a cell no
 * blast it can see will reach (not one it would have to leave again in a hurry).
 */
function decide(w: World, p: Player, burn: Burn, side: (q: Player) => number): { path: number[]; goal: BotBrain['goal']; lay: boolean } | null {
  const lv = p.bot!.level;
  const look = LOOK[lv];
  const here = Math.round(p.y) * w.W + Math.round(p.x);
  const canLay = !w.bombs.some((b) => Math.round(b.x) === here % w.W && Math.round(b.y) === Math.floor(here / w.W)) &&
    w.bombs.filter((b) => b.owner === 'player' && (b.by ?? 0) === p.id).length < p.load.bombs && p.curse !== 'nobomb';
  // A foe in reach right now: blast it, if it can get away (and no teammate is in the way).
  if (canLay && foesHit(w, p, here, side).length && !friendsHit(w, p, here, side) && w.rng.chance(0.35 + HUNT[lv]) && canFlee(w, p)) {
    return { path: [], goal: 'hunt', lay: true };
  }
  // Power-ups close by (Hard ones leave the curse alone).
  const power = search(w, p, burn, (i) => safeCell(burn, i) && w.pickups.some((pk) => pk.kind === 'power' &&
    Math.round(pk.y) * w.W + Math.round(pk.x) === i && !(lv === 'hard' && pk.power === 'curse')), look);
  if (power && power.steps <= (lv === 'easy' ? 4 : look)) return { path: power.path, goal: 'power', lay: false };
  // Go after a cadet: to a cell from which its blast would catch one.
  const foes = w.players.filter((q) => q !== p && !q.dead && side(q) !== side(p));
  if (foes.length && w.rng.chance(HUNT[lv])) {
    const at = search(w, p, burn, (i, steps) => steps > 0 && safeCell(burn, i) && foesHit(w, p, i, side).length > 0, look);
    if (at && canFlee(w, p, at.end)) return { path: at.path, goal: 'hunt', lay: canLayAfter(w, p) };
    // Nobody in reach: close in on the nearest one.
    const near = foes.reduce((a, q) => (Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? q : a));
    const target = Math.round(near.y) * w.W + Math.round(near.x);
    const toward = search(w, p, burn, (i) => safeCell(burn, i) && Math.abs((i % w.W) - (target % w.W)) + Math.abs(Math.floor(i / w.W) - Math.floor(target / w.W)) <= 2, look * 2);
    if (toward && toward.path.length) return { path: toward.path.slice(0, 6), goal: 'hunt', lay: false };
  }
  // A brick to blast: of the cells nearby from which a bomb breaks the most (the nearer the better), the best one it
  // could get away from.
  if (canLayAfter(w, p)) {
    const spots: { i: number; score: number }[] = [];
    search(w, p, burn, (i, steps) => {
      const n = safeCell(burn, i) ? bricksHit(w, p, i) : 0;
      if (n > 0) spots.push({ i, score: n * 1.4 - steps * 0.5 + w.rng.range(0, 0.6) });
      return false;
    }, look);
    spots.sort((a, b) => b.score - a.score);
    for (const s of spots.slice(0, 4)) {
      if (!canFlee(w, p, s.i)) continue;
      const go = search(w, p, burn, (i) => i === s.i, look);
      if (go) return { path: go.path, goal: 'brick', lay: true };
    }
  }
  // Nothing to do: wander a few cells.
  const wander = search(w, p, burn, (i, steps) => steps >= 2 && safeCell(burn, i) && w.rng.chance(0.25), 6);
  if (wander) return { path: wander.path, goal: 'wander', lay: false };
  return null;
}

/** It will still have a bomb to lay when it gets there. */
function canLayAfter(w: World, p: Player): boolean {
  return p.curse !== 'nobomb' && w.bombs.filter((b) => b.owner === 'player' && (b.by ?? 0) === p.id).length < p.load.bombs;
}

/** Along the path, cell centre to cell centre; it waits rather than step into a flame that is about to come. */
function steer(w: World, p: Player, brain: BotBrain, burn: Burn): Pick<Input, 'dir' | 'mx' | 'my'> {
  while (brain.path.length) {
    const n = brain.path[0]!;
    const nx = n % w.W;
    const ny = (n - nx) / w.W;
    if (Math.abs(nx - p.x) < 0.08 && Math.abs(ny - p.y) < 0.08) {
      brain.path.shift();
      continue;
    }
    break;
  }
  const n = brain.path[0];
  const here = Math.round(p.y) * w.W + Math.round(p.x);
  // Nowhere to go: settle on the middle of its own cell.
  const tx = n === undefined ? here % w.W : n % w.W;
  const ty = n === undefined ? Math.floor(here / w.W) : Math.floor(n / w.W);
  const step = 1 / Math.max(0.5, p.load.speed);
  if (n !== undefined && n !== here && brain.goal !== 'flee' && unsafe(burn, n, 0, step * 1.2)) return { dir: null, mx: 0, my: 0 };
  const dx = tx - p.x;
  const dy = ty - p.y;
  const dead = Math.max(0.04, p.load.speed / 60);
  let mx = Math.abs(dx) > dead ? Math.sign(dx) : 0;
  let my = Math.abs(dy) > dead ? Math.sign(dy) : 0;
  // Into a new cell along one axis at a time, lined up on the other first (no cutting corners round walls).
  if (mx !== 0 && my !== 0) {
    if (Math.abs(dx) >= Math.abs(dy)) my = Math.abs(dy) > 0.25 ? my : 0;
    else mx = Math.abs(dx) > 0.25 ? mx : 0;
  }
  if (mx === 0 && my === 0) return { dir: null, mx: 0, my: 0 };
  const dir: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
  return { dir, mx, my };
}
