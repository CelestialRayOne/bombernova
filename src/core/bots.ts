// Battle bots (owner, 2026-12-15): computer players that play like Atomic Bomberman's, Easy / Normal / Hard; Hard
// "extremely smart and insanely hard to beat", and it must never blow itself up (owner, 2026-12-17). They read the
// arena the way a player does: when every cell will burn (every bomb's timer, chains, echoes to come, meteors, trains,
// falling steel), and how fast they themselves move (curses, sludge, bricks with Wall Passer). They never walk into a
// flame they can see coming and lay a bomb only when they can get clear of it with time to spare. Then, by how good
// they are: blast bricks to find power-ups, pick power-ups up, and go after the other cadets. Easy ones think slowly
// and now and then forget to check their way out. Hard ones think fast; before laying a bomb they make sure no
// opponent near them could cut their way out off with a bomb of their own, and keep out of spots where one could trap
// them; they look for the bomb that leaves an opponent no way out, set off remote bombs on a cadet in the blast, steer
// clear of the curse and cursed cadets, and when cursed themselves turn their controls the right way round, mind the
// bombs they are dropping and run after someone to pass it on. Everything comes from the world and its random
// numbers, so every peer of an online match gets the same bot moves.
import { SD_INTERVAL, SD_WARN } from './battle';
import { blastSide, CHAIN_DELAY, FLAME_LIFE, FUSE, loadOf } from './bombs';
import { isWall } from './physics';
import { TOXIC_SLOW } from './player';
import { SPECIAL_NUMBERS } from './progress';
import { type Bomb, type BotBrain, type Input, NO_INPUT, type Player, type World } from './world';
import { DX, DY, type Dir, hasSpecial, Tile } from './types';

type Level = BotBrain['level'];

/** Seconds between decisions (choice). */
const THINK = { easy: 0.55, normal: 0.3, hard: 0.1 } as const;
/** How often it lays a bomb without checking its way out (choice: Easy forgets now and then). */
const CARELESS = { easy: 0.07, normal: 0.015, hard: 0 } as const;
/** How keen it is on other cadets rather than bricks and power-ups (choice). */
const HUNT = { easy: 0.1, normal: 0.35, hard: 0.85 } as const;
/** How far it looks for things to do (steps). */
const LOOK = { easy: 8, normal: 12, hard: 20 } as const;
/** Spare time it keeps between being on a cell and a flame there (s). */
const MARGIN = { easy: 0.12, normal: 0.15, hard: 0.2 } as const;
/** Spare time it wants on its way out of a bomb it lays (s). */
const SPARE = { easy: 0.3, normal: 0.4, hard: 0.5 } as const;
/** Burns remembered per cell (a cell can burn more than once in the time ahead). */
const K = 4;

/** When every cell will burn: up to K stretches each, from `s` to `e` (seconds from now; Infinity: no more). */
export interface Burns {
  s: Float32Array;
  e: Float32Array;
  /** The earliest start per cell (Infinity: nothing coming). */
  first: Float32Array;
  /**
   * Cells someone else's remote bomb reaches: it may go off whenever they like, so nobody should stay on them, but
   * they can be crossed (choice: as a player would, quickly).
   */
  remote: Uint8Array;
}

function burnsNew(n: number): Burns {
  return {
    s: new Float32Array(n * K).fill(Infinity), e: new Float32Array(n * K).fill(Infinity), first: new Float32Array(n).fill(Infinity),
    remote: new Uint8Array(n),
  };
}

function burnsCopy(b: Burns): Burns {
  return { s: b.s.slice(), e: b.e.slice(), first: b.first.slice(), remote: b.remote.slice() };
}

/** Cell i burns from s to e. Overlapping stretches merge; with no slot free the latest-starting one gives way. */
function addBurn(b: Burns, i: number, s: number, e: number): void {
  const o = i * K;
  for (let k = 0; k < K; k++) {
    const s0 = b.s[o + k]!;
    if (s0 === Infinity) continue;
    const e0 = b.e[o + k]!;
    if (s <= e0 + 0.05 && e >= s0 - 0.05) {
      b.s[o + k] = Math.min(s0, s);
      b.e[o + k] = Math.max(e0, e);
      if (s < b.first[i]!) b.first[i] = s;
      return;
    }
  }
  let slot = -1;
  let latest = -Infinity;
  let lk = 0;
  for (let k = 0; k < K; k++) {
    const s0 = b.s[o + k]!;
    if (s0 === Infinity) {
      slot = k;
      break;
    }
    if (s0 > latest) {
      latest = s0;
      lk = k;
    }
  }
  if (slot < 0) {
    if (s >= latest) return;
    slot = lk;
  }
  b.s[o + slot] = s;
  b.e[o + slot] = e;
  if (s < b.first[i]!) b.first[i] = s;
}

/** Does cell i burn while something is on it from `ta` to `tb`, give or take `m`? */
function burnsWhile(b: Burns, i: number, ta: number, tb: number, m: number): boolean {
  const o = i * K;
  for (let k = 0; k < K; k++) {
    const s = b.s[o + k]!;
    if (s !== Infinity && s < tb + m && b.e[o + k]! + m > ta) return true;
  }
  return false;
}

/** Could it stay on cell i from time t on, with nothing burning there from then (as far as it can see)? */
function stayable(b: Burns, i: number, t: number, m: number): boolean {
  if (b.remote[i]) return false;
  const o = i * K;
  for (let k = 0; k < K; k++) {
    const s = b.s[o + k]!;
    if (s !== Infinity && b.e[o + k]! + m > t) return false;
  }
  return true;
}

/** The time from `t` on before cell i next burns (Infinity: never, as far as it can see). */
function nextBurn(b: Burns, i: number, t: number): number {
  const o = i * K;
  let best = Infinity;
  for (let k = 0; k < K; k++) {
    const s = b.s[o + k]!;
    if (s === Infinity) continue;
    if (b.e[o + k]! < t) continue;
    best = Math.min(best, Math.max(0, s - t));
  }
  return best;
}

const cellOf = (w: World, p: Player) => Math.round(p.y) * w.W + Math.round(p.x);

/** A bomb to come: where, when (seconds from now), how far its flames go, whose it is, and whether it echoes. */
interface Planned {
  x: number;
  y: number;
  t: number;
  range: number;
  pierce: number;
  side: number;
  echo: boolean;
  /** Someone else's remote bomb: it may go off any time (Burns.remote). */
  remote?: boolean;
}

function plannedOf(w: World, b: Bomb, viewer?: Player): Planned {
  const mine = b.owner === 'player';
  const lo = loadOf(w, mine ? (b.by ?? 0) : undefined);
  const pierce = mine && hasSpecial(lo, 'pierce') ? SPECIAL_NUMBERS.pierce(lo.cat.flame) : 0;
  // Someone else's remote bomb may go off any moment they like (marked on the cells it reaches: see Burns.remote),
  // and at the latest when its own fuse runs out.
  const theirs = b.kind === 'remote' && (b.by ?? -1) !== viewer?.id;
  return {
    x: Math.round(b.x), y: Math.round(b.y), t: b.fuse, range: b.golden ? w.W : b.range, pierce,
    side: blastSide(b.owner, b.by), echo: mine && hasSpecial(lo, 'echo'), ...(theirs ? { remote: true } : {}),
  };
}

/** The bomb a cadet would lay on cell i, `delay` seconds from now. */
function bombOf(w: World, q: Player, i: number, delay = 0): Planned {
  const lo = q.load;
  return {
    x: i % w.W, y: Math.floor(i / w.W), t: (hasSpecial(lo, 'remote') ? SPECIAL_NUMBERS.remoteFuse(lo.cat.bomb) : FUSE) + delay,
    range: q.curse === 'tiny' ? 2 : lo.range, pierce: hasSpecial(lo, 'pierce') ? SPECIAL_NUMBERS.pierce(lo.cat.flame) : 0, side: q.id,
    echo: hasSpecial(lo, 'echo'),
  };
}

/**
 * The cells a blast from (cx, cy) reaches, as the real one does: bricks swallow it, it goes on through its own cadet's
 * bombs and stops at anyone else's (`side`: whose blast it is, blastSide). `echo`: an echo's, which goes on through
 * the bricks the first blast breaks (owner) and stops at the next.
 */
function reach(w: World, cx: number, cy: number, range: number, pierce: number, side: number, echo = false): number[] {
  const out = [cy * w.W + cx];
  for (let d = 0; d < 4; d++) {
    let left = pierce;
    let through = pierce + 1;
    for (let k = 1; k < range; k++) {
      const x = cx + DX[d]! * k;
      const y = cy + DY[d]! * k;
      if (isWall(w, x, y)) break;
      const i = y * w.W + x;
      if (w.tiles[i] === Tile.Soft) {
        if (echo) {
          if (through-- > 0) {
            out.push(i);
            continue;
          }
          break;
        }
        if (left-- > 0) continue;
        break;
      }
      if (w.collapse.has(i) && !echo) break;
      out.push(i);
      const b = w.bombs.find((q) => Math.round(q.x) === x && Math.round(q.y) === y);
      if (b && blastSide(b.owner, b.by) !== side) break;
    }
  }
  return out;
}

/**
 * A blast's flames in the order things happen: a brick an earlier blast broke absorbs flames while it crumbles
 * (collapseTotal) and lets them through after (`brokenAt`: when each broke). Returns the cells burned and the bricks
 * it breaks. `echo`: an echo's, through the bricks broken (and crumbling) by then, breaking the next.
 */
function reachTimed(w: World, b: Planned, brokenAt: Map<number, number>, echo = false): { burned: number[]; broke: number[] } {
  const t = echo ? b.t + SPECIAL_NUMBERS.echoDelay : b.t;
  const burned = [b.y * w.W + b.x];
  const broke: number[] = [];
  for (let d = 0; d < 4; d++) {
    let left = echo ? 0 : b.pierce;
    for (let k = 1; k < b.range; k++) {
      const x = b.x + DX[d]! * k;
      const y = b.y + DY[d]! * k;
      if (isWall(w, x, y)) break;
      const i = y * w.W + x;
      // Crumbling now (or broken by a blast before this one): absorbs flames while it crumbles, open after.
      const crumbling = w.collapse.get(i);
      const at = brokenAt.get(i);
      const openAt = crumbling !== undefined ? crumbling : at !== undefined ? at + w.collapseTotal : -1;
      if (openAt >= 0) {
        if (t < openAt && !echo) break;
        burned.push(i);
      } else if (w.tiles[i] === Tile.Soft) {
        broke.push(i);
        if (left-- > 0) continue;
        break;
      } else burned.push(i);
      const other = w.bombs.find((q) => Math.round(q.x) === x && Math.round(q.y) === y);
      if (other && blastSide(other.owner, other.by) !== b.side) break;
    }
  }
  return { burned, broke };
}

/**
 * When every cell burns, as far as the viewer can see: bombs (chains and echoes included), live flames, echoes to
 * come, meteors and sudden-death steel on their way (steel for good), trains on their tracks. `extra`: bombs it is
 * thinking about (its own, or one an opponent could lay).
 */
export function burnsFor(w: World, viewer?: Player, extra: readonly Planned[] = [], detonate = false): Burns {
  const out = burnsNew(w.W * w.H);
  // `detonate`: as if the viewer set its remote bombs off now.
  const list: Planned[] = [...w.bombs.map((b) => {
    const pl = plannedOf(w, b, viewer);
    if (detonate && b.kind === 'remote' && viewer && (b.by ?? -1) === viewer.id) pl.t = 0;
    return pl;
  }), ...extra.map((e) => ({ ...e }))];
  const cells = list.map((b) => reach(w, b.x, b.y, b.range, b.pierce, b.side));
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
  // In the order they go off: each blast's flames, knowing the bricks the ones before it broke.
  const brokenAt = new Map<number, number>();
  const order = list.map((_, k) => k).sort((a, b) => list[a]!.t - list[b]!.t);
  for (const k of order) {
    const b = list[k]!;
    const main = reachTimed(w, b, brokenAt);
    for (const c of main.burned) {
      addBurn(out, c, b.t, b.t + FLAME_LIFE);
      if (b.remote) out.remote[c] = 1;
    }
    for (const c of main.broke) if (!brokenAt.has(c)) brokenAt.set(c, b.t);
    if (b.echo) {
      const t = b.t + SPECIAL_NUMBERS.echoDelay;
      const ec = reachTimed(w, b, brokenAt, true);
      for (const c of ec.burned) {
        addBurn(out, c, t, t + FLAME_LIFE);
        if (b.remote) out.remote[c] = 1;
      }
      for (const c of ec.broke) if (!brokenAt.has(c)) brokenAt.set(c, t);
    }
  }
  for (const e of w.explosions) for (const c of e.cells) addBurn(out, c.y * w.W + c.x, 0, Math.max(0, e.t));
  for (const e of w.echoes) for (const c of e.cells) addBurn(out, c.y * w.W + c.x, e.t, e.t + FLAME_LIFE);
  for (const t of w.telegraphs) if (t.style === 'asteroid' || t.damage > 0) for (const c of t.cells) addBurn(out, c.y * w.W + c.x, t.t, t.t + 0.6);
  for (const f of w.battle?.falling ?? []) addBurn(out, f.i, f.t, Infinity);
  // Sudden death (Normal and Hard see it coming, as a player who knows the spiral would): the steel still to fall, in
  // its order, for the next few seconds.
  const bt = w.battle;
  if (bt && Number.isFinite(bt.sdAt) && viewer?.bot && viewer.bot.level !== 'easy') {
    let t = Math.max(0, bt.sdAt - w.time) + Math.max(0, bt.sdNext);
    for (let k = 0; k < bt.spiral.length; k++) {
      const i = bt.spiral[k]!;
      const tile = w.tiles[i];
      if (tile === Tile.Hard || tile === Tile.Border || tile === Tile.Emitter) continue;
      if (t + SD_WARN > 10) break;
      addBurn(out, i, t + SD_WARN, Infinity);
      t += SD_INTERVAL;
    }
  }
  for (const tr of w.hazards.trains?.list ?? []) {
    // The train runs right to left: over a cell from when its head is one short of it until its tail is one past.
    const go = Math.max(0, tr.warn);
    for (let x = 1; x < w.W - 1; x++) {
      const a = go + (tr.x - x - 1) / tr.speed;
      const z = go + (tr.x + tr.length - x + 1) / tr.speed;
      if (z > 0) addBurn(out, tr.row * w.W + x, Math.max(0, a), z);
    }
  }
  return out;
}

/** When each cell next burns (seconds from now; Infinity: not that anyone can see). */
export function burnTimes(w: World, viewer?: Player): Float32Array {
  return burnsFor(w, viewer).first;
}

/**
 * The burns with one more bomb on top, without working everything out again: its own flames, and the bombs they reach
 * going off a moment later.
 */
function withBomb(w: World, base: Burns, bomb: Planned, viewer?: Player): Burns {
  const out = burnsCopy(base);
  const cells = reach(w, bomb.x, bomb.y, bomb.range, bomb.pierce, bomb.side);
  for (const c of cells) {
    addBurn(out, c, bomb.t, bomb.t + FLAME_LIFE);
    if (bomb.remote) out.remote[c] = 1;
  }
  if (bomb.echo) {
    const t = bomb.t + SPECIAL_NUMBERS.echoDelay;
    for (const c of reach(w, bomb.x, bomb.y, bomb.range, bomb.pierce, bomb.side, true)) addBurn(out, c, t, t + FLAME_LIFE);
  }
  const hit = new Set(cells);
  for (const b of w.bombs) {
    const i = Math.round(b.y) * w.W + Math.round(b.x);
    if (!hit.has(i)) continue;
    const pl = plannedOf(w, b, viewer);
    if (pl.t <= bomb.t + CHAIN_DELAY) continue;
    const t = bomb.t + CHAIN_DELAY;
    for (const c of reach(w, pl.x, pl.y, pl.range, pl.pierce, pl.side)) addBurn(out, c, t, t + FLAME_LIFE);
  }
  return out;
}

/**
 * Hard keeps a wary map too: as if every opponent who still has a bomb laid one where they stand right now. A cell
 * safe on it is one no opponent can catch it on with a single bomb from where they are.
 */
function waryOf(w: World, p: Player, base: Burns, foes: Player[]): Burns {
  let out = base;
  for (const q of foes) {
    if (!canLayAny(w, q)) continue;
    // A remote bomb of theirs could go off whenever they like.
    out = withBomb(w, out, { ...bombOf(w, q, cellOf(w, q)), ...(hasSpecial(q.load, 'remote') ? { remote: true } : {}) }, p);
  }
  return out;
}

/** How fast it moves now (tiles/s): curses change it (choice: half speed, too fast). */
function pace(p: Player): number {
  let s = p.load.speed;
  if (p.curse === 'slow') s *= 0.5;
  else if (p.curse === 'fast') s *= 1.8;
  return Math.max(0.5, s);
}

/** Seconds it takes to cross cell i: sludge and, with Wall Passer, bricks slow it; a little slack for turns. */
function crossTime(w: World, p: Player, i: number, speed: number): number {
  let t = 1 / speed;
  if (w.hazards.toxic?.[i] === 1) t /= 1 - TOXIC_SLOW;
  if ((w.tiles[i] === Tile.Soft || w.collapse.has(i)) && hasSpecial(p.load, 'wallpass')) t /= SPECIAL_NUMBERS.wallpassSpeed(p.load.cat.move);
  return t * 1.06 + 0.01;
}

/** Cells nothing can stand on or walk through, for this cadet (walls, bricks, bombs it has left, deadly floor). */
function blockedFor(w: World, p: Player, i: number): boolean {
  const t = w.tiles[i];
  if (t === Tile.Border || t === Tile.Hard || t === Tile.Emitter) return true;
  if (t === Tile.Quantum) return true;
  const phase = hasSpecial(p.load, 'wallpass');
  if (t === Tile.Soft && !phase) return true;
  if (w.collapse.has(i) && !phase) return true;
  if (w.hazards.toxic?.[i] || w.hazards.beamCells?.[i]) return true;
  const x = i % w.W;
  const y = (i - x) / w.W;
  return w.bombs.some((b) => Math.round(b.x) === x && Math.round(b.y) === y && !p.passBombs.has(b.id));
}

interface Route {
  /** Cells to walk through, first step first (empty: stay). */
  path: number[];
  end: number;
  steps: number;
  /** When it gets to the end cell's centre (s). */
  time: number;
  /** The least spare time it has against a flame on the way (s; Infinity: none in the way). */
  spare: number;
}

interface SearchOpts {
  /** Start cell (default: where it is, timed from where exactly it stands), and when it is there (s from now). */
  from?: number;
  t0?: number;
  limit: number;
  margin: number;
  /** More cells it can't go through (bombs it is thinking about), and cells it would rather not (near a curse). */
  blocked?: ReadonlySet<number>;
  avoid?: ReadonlySet<number>;
}

/**
 * Breadth-first over the cells it can walk, timed by how fast it moves, never through a cell that burns while it
 * would be on it. `visit` is called on each cell reached (with when it gets there): 0 go on, 1 take the way there and
 * go on, 2 take it and stop. Returns the ways taken.
 */
function bfs(w: World, p: Player, b: Burns, o: SearchOpts, visit: (i: number, steps: number, t: number) => 0 | 1 | 2): Route[] {
  const out: Route[] = [];
  const N = w.W * w.H;
  const here = cellOf(w, p);
  const start = o.from ?? here;
  const speed = pace(p);
  const prev = new Int32Array(N).fill(-1);
  const depth = new Int16Array(N);
  const time = new Float32Array(N);
  const spare = new Float32Array(N);
  prev[start] = start;
  spare[start] = Infinity;
  time[start] = o.t0 ?? 0;
  const q = [start];
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!;
    const d = depth[c]!;
    const v = visit(c, d, time[c]!);
    if (v) {
      const path: number[] = [];
      for (let k = c; k !== start; k = prev[k]!) path.push(k);
      out.push({ path: path.reverse(), end: c, steps: d, time: time[c]!, spare: spare[c]! });
      if (v === 2) return out;
    }
    if (d >= o.limit) continue;
    const cx = c % w.W;
    const cy = (c - cx) / w.W;
    for (let dir = 0; dir < 4; dir++) {
      const n = (cy + DY[dir]!) * w.W + cx + DX[dir]!;
      if (prev[n] !== -1 || blockedFor(w, p, n) || o.blocked?.has(n) || o.avoid?.has(n)) continue;
      // Into the next cell when it crosses the edge between them: from where it stands for its first step.
      let enter: number;
      if (c === here && o.from === undefined) {
        const along = (p.x - cx) * DX[dir]! + (p.y - cy) * DY[dir]!;
        const across = Math.abs((p.x - cx) * DY[dir]!) + Math.abs((p.y - cy) * DX[dir]!);
        enter = (Math.max(0, 0.5 - along) + across) * crossTime(w, p, c, speed);
      } else enter = time[c]! + crossTime(w, p, c, speed) / 2;
      const half = crossTime(w, p, n, speed) / 2;
      const leave = enter + 2 * half;
      if (burnsWhile(b, n, enter, leave, o.margin)) continue;
      prev[n] = c;
      depth[n] = d + 1;
      time[n] = enter + half;
      spare[n] = Math.min(spare[c]!, nextBurn(b, n, enter) - (leave - enter));
      q.push(n);
    }
  }
  return out;
}

/** The first cell `want` takes, and the way there. */
function search(w: World, p: Player, b: Burns, want: (i: number, steps: number, t: number) => boolean, o: SearchOpts): Route | null {
  return bfs(w, p, b, o, (i, s, t) => (want(i, s, t) ? 2 : 0))[0] ?? null;
}

/** Bombs it has out, and whether it may lay another. */
function bombsOut(w: World, p: Player): number {
  let n = 0;
  for (const b of w.bombs) if (b.owner === 'player' && (b.by ?? 0) === p.id) n++;
  return n;
}
const canLayAny = (w: World, p: Player) => p.curse !== 'nobomb' && bombsOut(w, p) < p.load.bombs;

/**
 * Dropping Bombs (a curse): every cell it walks onto gets one of its bombs while it has any left. A way out then has to
 * end where none of those bombs' flames reach, and with them all laid.
 */
function dropSafe(w: World, p: Player, route: Route): boolean {
  if (p.curse !== 'drop') return true;
  const left = p.load.bombs - bombsOut(w, p);
  if (left <= 0) return true;
  if (route.path.length < left) return false;
  const range = p.load.range;
  const ex = route.end % w.W;
  const ey = Math.floor(route.end / w.W);
  return route.path.slice(0, left).every((c) => {
    const x = c % w.W;
    const y = Math.floor(c / w.W);
    if (x !== ex && y !== ey) return true;
    if (Math.abs(x - ex) + Math.abs(y - ey) >= range) return true;
    // In line and in reach: is there a wall or brick between?
    const dx = Math.sign(ex - x);
    const dy = Math.sign(ey - y);
    for (let k = 1, cx = x + dx, cy = y + dy; k < range && (cx !== ex || cy !== ey); k++, cx += dx, cy += dy) {
      if (isWall(w, cx, cy) || w.tiles[cy * w.W + cx] === Tile.Soft) return true;
    }
    return false;
  });
}

/** The other sides' cadets still in the round. */
function foesOf(w: World, p: Player, side: (q: Player) => number): Player[] {
  return w.players.filter((q) => q !== p && !q.dead && side(q) !== side(p));
}

/** Cells next to a cursed cadet (an uncursed Hard bot keeps off them: the curse passes on by touch). */
function curseCells(w: World, p: Player): Set<number> | undefined {
  if (p.curse) return undefined;
  const out = new Set<number>();
  for (const q of w.players) {
    if (q === p || q.dead || !q.curse) continue;
    const x = Math.round(q.x);
    const y = Math.round(q.y);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.add((y + dy) * w.W + x + dx);
  }
  return out.size ? out : undefined;
}

/**
 * Ways out of every blast it can see coming, to a cell it can stay on, best first. Easy and Normal take the nearest;
 * Hard weighs the nearer ones by how much time it has to spare, how much room there is around them, and how close
 * they take it to opponents who could still lay a bomb.
 */
function escapes(w: World, p: Player, b: Burns, foes: Player[], o: Partial<SearchOpts> = {}, stayOn: Burns = b): Route[] {
  const lv = p.bot?.level ?? 'normal';
  const margin = o.margin ?? MARGIN[lv];
  const max = lv === 'hard' ? 10 : 1;
  const opts: SearchOpts = { limit: 16, margin, ...o };
  let n = 0;
  const found = bfs(w, p, b, opts, (i, _s, t) => (stayable(stayOn, i, t, margin) ? (++n >= max * 3 ? 2 : 1) : 0)).filter((r) => dropSafe(w, p, r)).slice(0, max);
  if (lv !== 'hard' || found.length < 2) return found;
  const room = (i: number) => {
    const x = i % w.W;
    const y = (i - x) / w.W;
    let k = 0;
    for (let d = 0; d < 4; d++) {
      const c = (y + DY[d]!) * w.W + x + DX[d]!;
      if (!blockedFor(w, p, c) && b.first[c] === Infinity) k++;
    }
    return k;
  };
  const armed = foes.filter((q) => canLayAny(w, q));
  const gap = (i: number) => armed.reduce((m, q) => Math.min(m, Math.abs(Math.round(q.x) - (i % w.W)) + Math.abs(Math.round(q.y) - Math.floor(i / w.W))), 99);
  const score = (r: Route) => {
    const close = r.path.reduce((k, c) => k + (gap(c) <= 1 ? 1 : 0), 0);
    const exposed = r.path.reduce((k, c) => k + b.remote[c]!, 0);
    return -r.time * 1.5 + Math.min(1.5, r.spare) * 1.2 + room(r.end) * 0.45 + Math.min(4, gap(r.end)) * 0.4 - close * 2.5 - exposed * 0.8;
  };
  const scored = found.map((r) => ({ r, v: score(r) }));
  scored.sort((a, c) => c.v - a.v);
  return scored.map((x) => x.r);
}

/**
 * Hard: does this way out still hold if an opponent near it lays a bomb of their own, where they stand or up to two
 * steps from there (when they could get there)? It holds when the bomb neither blocks the way before it has passed,
 * nor burns it on the way, nor leaves it stuck at the end with no other way out.
 */
function holds(w: World, p: Player, b: Burns, r: Route, foes: Player[], from: number | undefined, t0 = 0): boolean {
  const lv = p.bot?.level ?? 'normal';
  const on = new Map<number, number>();
  {
    // When it passes each cell of the way.
    const speed = pace(p);
    let t = t0;
    let c = from ?? cellOf(w, p);
    for (const n of r.path) {
      t += (crossTime(w, p, c, speed) + crossTime(w, p, n, speed)) / 2;
      on.set(n, t);
      c = n;
    }
  }
  const way = new Set([...r.path, r.end]);
  for (const q of foes) {
    if (!canLayAny(w, q)) continue;
    for (const sp of bfs(w, q, b, { limit: 2, margin: 0 }, () => 1)) {
      const s = sp.end;
      // Only a bomb that could block the way or whose flames could reach it matters (long flames reach far).
      const theirs = bombOf(w, q, s, sp.time);
      const fire = reach(w, theirs.x, theirs.y, theirs.range, theirs.pierce, theirs.side);
      if (!way.has(s) && !fire.some((c) => way.has(c))) continue;
      // It has gone past that cell before they get there: no block.
      const passed = on.get(s);
      if (passed !== undefined && passed < sp.time - 0.1) continue;
      if (passed !== undefined || s === r.end) return false;
      const bb = withBomb(w, b, theirs, p);
      if (!pathOkFrom(w, p, r.path, bb, MARGIN[lv] * 0.5, from, t0)) return false;
      if (stayable(bb, r.end, r.time, MARGIN[lv] * 0.5)) continue;
      // Stuck at the end: is there a way on from there in time?
      const on2 = search(w, p, bb, (i, _st, t) => stayable(bb, i, t, MARGIN[lv] * 0.5), { from: r.end, t0: r.time, limit: 10, margin: MARGIN[lv] * 0.5, blocked: new Set([s]) });
      if (!on2) return false;
    }
  }
  return true;
}

/**
 * The way out it takes: Hard, the best one that holds against an opponent's bomb, if any does. `stayOn`: the map the
 * cell it ends on has to be safe on (Hard: the wary one, where every opponent might lay a bomb where they stand).
 */
function escape(w: World, p: Player, b: Burns, foes: Player[], o: Partial<SearchOpts> = {}, stayOn: Burns = b): Route | null {
  const all = escapes(w, p, b, foes, o, stayOn);
  if (!all.length) return null;
  if ((p.bot?.level ?? 'normal') !== 'hard' || !foes.length) return all[0]!;
  return all.find((r) => holds(w, p, b, r, foes, o.from, o.t0)) ?? all[0]!;
}

/**
 * Boxed in with no cell to stay on (choice): the cell it can reach that burns last, so it lives as long as it can
 * while the blasts around it may open a way out.
 */
function hide(w: World, p: Player, b: Burns): Route | null {
  const lv = p.bot?.level ?? 'normal';
  let best = -1;
  let latest = -Infinity;
  const opts: SearchOpts = { limit: 12, margin: MARGIN[lv] * 0.3 };
  search(w, p, b, (i, _s, t) => {
    const n = nextBurn(b, i, t);
    if (n > latest) {
      latest = n;
      best = i;
    }
    return false;
  }, opts);
  if (best < 0 || best === cellOf(w, p)) return null;
  return search(w, p, b, (i) => i === best, opts);
}

/**
 * Would it get clear of a bomb it laid on cell `at` (where it stands, unless given), with time to spare? Returns the
 * way out to take. Hard ones only take one that still holds if an opponent near it lays a bomb of their own.
 */
function canFlee(w: World, p: Player, base: Burns, foes: Player[], at = cellOf(w, p), wary: Burns = base): Route | null {
  const lv = p.bot?.level ?? 'normal';
  const mine = bombOf(w, p, at);
  const b = withBomb(w, base, mine, p);
  const bw = wary === base ? b : withBomb(w, wary, mine, p);
  const from = at === cellOf(w, p) ? undefined : at;
  const ok = (r: Route) => r.time <= mine.t - SPARE[lv] && r.spare >= SPARE[lv] * 0.5;
  // Hard: to a cell safe even if every opponent laid a bomb where they stand.
  const all = escapes(w, p, b, foes, { ...(from !== undefined ? { from } : {}), margin: MARGIN[lv] }, bw).filter(ok);
  if (lv !== 'hard') return all[0] ?? null;
  return all.find((r) => holds(w, p, b, r, foes, from)) ?? null;
}

/** Bricks a bomb laid at cell i would break. */
function bricksHit(w: World, p: Player, i: number): number {
  const x = i % w.W;
  const y = (i - x) / w.W;
  const lo = p.load;
  const pierce = hasSpecial(lo, 'pierce') ? SPECIAL_NUMBERS.pierce(lo.cat.flame) : 0;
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

/** The cells a bomb of its own on cell i would burn. */
function blastOf(w: World, p: Player, i: number): Set<number> {
  const pl = bombOf(w, p, i);
  return new Set(reach(w, pl.x, pl.y, pl.range, pl.pierce, pl.side));
}

/** Cadets of another side its blast from cell i would catch where they stand. */
function foesHit(w: World, p: Player, i: number, foes: Player[]): Player[] {
  const cells = blastOf(w, p, i);
  return foes.filter((q) => cells.has(cellOf(w, q)));
}

/** A teammate its blast from cell i would catch (it holds its fire). */
function friendsHit(w: World, p: Player, i: number, side: (q: Player) => number): boolean {
  if (!w.battle?.teams) return false;
  const cells = blastOf(w, p, i);
  return w.players.some((q) => q !== p && !q.dead && side(q) === side(p) && cells.has(cellOf(w, q)));
}

/**
 * How badly a bomb of its own on cell `at` would leave this opponent off: 2 with no way out at all (as far as anyone
 * can see), 1 with only a close shave, 0 otherwise.
 */
function trapped(w: World, p: Player, base: Burns, at: number, q: Player): number {
  const b = withBomb(w, base, bombOf(w, p, at), q);
  const r = escape(w, q, b, [], { margin: 0.05, blocked: new Set(cellOf(w, q) === at ? [] : [at]), limit: 14 });
  if (!r) return 2;
  return r.spare < 0.25 || r.time > FUSE - 0.4 ? 1 : 0;
}

/** One step's input for a bot. */
export function botInput(w: World, p: Player, dt: number, side: (q: Player) => number): Input {
  const brain = p.bot;
  if (!brain || p.dead || p.won) return NO_INPUT;
  const lv = brain.level;
  const here = cellOf(w, p);
  const burns = burnsFor(w, p);
  const foes = foesOf(w, p, side);
  const wary = lv === 'hard' ? waryOf(w, p, burns, foes) : burns;
  const avoid = lv === 'hard' ? curseCells(w, p) : undefined;
  let bomb = false;
  let special = false;
  brain.think -= dt;
  // In danger: get out first, whatever it was doing (Easy notices only when it next thinks). It keeps to its way out
  // while that still works, and looks again every step when it doesn't.
  const margin = MARGIN[lv];
  const threatened = !stayable(burns, here, 0, margin * 0.5);
  if (threatened && (lv !== 'easy' || brain.think <= 0 || brain.goal === 'flee')) {
    if (brain.goal !== 'flee' || !brain.path.length || !pathOk(w, p, brain.path, burns, margin * 0.4)) {
      // The same safe cell by another way, if it still is one (no dithering between ways out), or a new way out.
      const end = brain.goal === 'flee' ? brain.path[brain.path.length - 1] : undefined;
      const again = end !== undefined ? search(w, p, burns, (i, _s, t) => i === end && stayable(burns, i, t, margin * 0.5), { limit: 16, margin: margin * 0.5 }) : null;
      // Hard looks first for a cell no opponent could catch it on either.
      const r = again ?? (wary !== burns ? escape(w, p, burns, foes, { margin }, wary) : null) ?? escape(w, p, burns, foes, { margin }) ??
        escape(w, p, burns, foes, { margin: margin * 0.3 }) ?? hide(w, p, burns);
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
  if (brain.goal !== 'flee' && brain.path.length && !pathOk(w, p, brain.path, burns, margin)) {
    brain.path = [];
    brain.goal = 'idle';
    brain.layAtEnd = false;
  }
  if (brain.think <= 0 && brain.goal !== 'flee') {
    brain.think = THINK[lv] * w.rng.range(0.8, 1.2);
    const plan = decide(w, p, burns, wary, foes, side, avoid);
    if (plan) {
      brain.path = plan.path;
      brain.goal = plan.goal;
      brain.layAtEnd = plan.lay;
    }
    // A foe in the blast of its remote bombs (Normal, Hard): set them off, if it is clear of them itself (chains and
    // echoes included) and no teammate is caught.
    if (lv !== 'easy' && hasSpecial(p.load, 'remote') && w.bombs.some((b) => b.kind === 'remote' && (b.by ?? -1) === p.id)) {
      const now = burnsFor(w, p, [], true);
      const soon = (i: number) => !stayable(now, i, 0, 0) && now.first[i]! < 0.8;
      const foeIn = foes.some((q) => soon(cellOf(w, q)) && burns.first[cellOf(w, q)]! > 0.8);
      const next = brain.path[0];
      const clear = stayable(now, here, 0, margin) && (next === undefined || stayable(now, next, 0, margin));
      const friend = w.players.some((q) => q !== p && !q.dead && side(q) === side(p) && soon(cellOf(w, q)));
      if (foeIn && clear && !friend) special = true;
    }
  }
  // Arrived: lay the bomb it came to lay if it can still get away (Easy now and then doesn't check), then it flees.
  // No way out from here after all: it thinks of something else, a moment later.
  if (!brain.path.length && brain.layAtEnd) {
    brain.layAtEnd = false;
    brain.goal = 'idle';
    if (canLayHere(w, p)) {
      const out = canFlee(w, p, burns, foes, here, wary);
      if (out || w.rng.chance(CARELESS[lv])) {
        bomb = true;
        // Off along the way out it worked out (Hard: the one that holds against an opponent's bomb).
        if (out) {
          brain.path = out.path;
          brain.goal = 'flee';
        }
      }
    }
    brain.think = bomb ? 0.05 : THINK[lv];
  }
  // Laying a bomb, it stands still for that step: the bomb goes on the cell it worked its way out from (moving in the
  // same step could carry it over a cell edge and drop the bomb one cell further on, where there may be no way out).
  if (bomb) return { ...NO_INPUT, bomb, specialDown: special };
  const mv = steer(w, p, brain, burns);
  return { ...NO_INPUT, ...mv, bomb, specialDown: special };
}

/** It can lay a bomb on the cell it stands on now. */
function canLayHere(w: World, p: Player): boolean {
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  return canLayAny(w, p) && w.tiles[y * w.W + x] !== Tile.Soft && !w.bombs.some((b) => Math.round(b.x) === x && Math.round(b.y) === y);
}

/** Still walkable, and nothing burning on it by the time it gets there (timed as the search does). */
function pathOk(w: World, p: Player, path: number[], b: Burns, margin: number): boolean {
  return pathOkFrom(w, p, path, b, margin);
}

/** The same along a way from cell `from` (default: where it stands), starting at time t0. */
function pathOkFrom(w: World, p: Player, path: number[], b: Burns, margin: number, from?: number, t0 = 0): boolean {
  const speed = pace(p);
  let c = from ?? cellOf(w, p);
  let t = t0;
  for (const [k, n] of path.entries()) {
    if (blockedFor(w, p, n)) return false;
    let enter: number;
    if (k === 0 && from === undefined) {
      const cx = c % w.W;
      const cy = (c - cx) / w.W;
      const dx = (n % w.W) - cx;
      const dy = Math.floor(n / w.W) - cy;
      const along = (p.x - cx) * dx + (p.y - cy) * dy;
      const across = Math.abs((p.x - cx) * dy) + Math.abs((p.y - cy) * dx);
      enter = (Math.max(0, 0.5 - along) + across) * crossTime(w, p, c, speed);
    } else enter = t + crossTime(w, p, c, speed) / 2;
    const half = crossTime(w, p, n, speed) / 2;
    if (burnsWhile(b, n, enter, enter + 2 * half, margin)) return false;
    t = enter + half;
    c = n;
  }
  return true;
}

/**
 * What to do next. Hard: a bomb that leaves an opponent no way out, then power-ups, then going after the others
 * (to a spot from which its blast would trap or catch one), bricks, and otherwise a spot no opponent could trap it in.
 * Easy and Normal: power-ups, a cadet in reach now and then, bricks, a wander. It only ever heads for a cell no blast
 * it can see will reach.
 */
function decide(w: World, p: Player, burns: Burns, wary: Burns, foes: Player[], side: (q: Player) => number, avoid?: ReadonlySet<number>):
  { path: number[]; goal: BotBrain['goal']; lay: boolean } | null {
  const lv: Level = p.bot!.level;
  const look = LOOK[lv];
  const here = cellOf(w, p);
  const margin = MARGIN[lv];
  // Going about its business it keeps off cells someone else's remote bomb reaches (Normal and Hard; fleeing, it may
  // cross them quickly) and, Hard, off cells next to a cursed cadet.
  const keepOff = new Set<number>(avoid ?? []);
  if (lv !== 'easy') for (let i = 0; i < burns.remote.length; i++) if (burns.remote[i] && i !== here) keepOff.add(i);
  const opts: SearchOpts = { limit: look, margin, ...(keepOff.size ? { avoid: keepOff } : {}) };
  const layHere = canLayHere(w, p);
  // Where it goes to stay (a power-up, closing in, a wander): safe on the wary map (Hard). Where it goes to lay a bomb
  // and leave: safe for now.
  const stay = (i: number, t: number) => stayable(wary, i, t, margin);
  const now = (i: number, t: number) => stayable(burns, i, t, margin);
  const flee = (at: number) => canFlee(w, p, burns, foes, at, wary);
  // Cursed (Hard): run after the nearest opponent to pass it on.
  if (lv === 'hard' && p.curse && foes.length) {
    const toward = search(w, p, burns, (i, steps, t) => steps > 0 && now(i, t) && foes.some((q) => cellOf(w, q) === i), { limit: look, margin });
    if (toward && toward.path.length) return { path: toward.path.slice(0, 4), goal: 'hunt', lay: false };
  }
  // Hard: a bomb that leaves an opponent no way out, here or a step or two away.
  if (lv === 'hard' && canLayAny(w, p) && foes.length) {
    const near = (i: number) => foes.filter((q) => Math.abs(Math.round(q.x) - (i % w.W)) + Math.abs(Math.round(q.y) - Math.floor(i / w.W)) <= p.load.range + 3);
    const kills = bfs(w, p, burns, { ...opts, limit: 3 }, (i, _st, t) => (now(i, t) && w.tiles[i] !== Tile.Soft && !w.bombs.some((b) => Math.round(b.y) * w.W + Math.round(b.x) === i) &&
      !friendsHit(w, p, i, side) && near(i).some((q) => trapped(w, p, burns, i, q) === 2) ? 1 : 0));
    for (const k of kills) {
      if (!flee(k.end)) continue;
      return { path: k.path, goal: 'hunt', lay: true };
    }
  }
  // A foe in reach right now: blast it, if it can get away (and no teammate is in the way).
  if (layHere && foesHit(w, p, here, foes).length && !friendsHit(w, p, here, side) && w.rng.chance(0.35 + HUNT[lv]) && flee(here)) {
    return { path: [], goal: 'hunt', lay: true };
  }
  // Power-ups close by (Hard ones leave the curse alone).
  const power = search(w, p, burns, (i, _s, t) => now(i, t) && w.pickups.some((pk) => pk.kind === 'power' &&
    Math.round(pk.y) * w.W + Math.round(pk.x) === i && !(lv === 'hard' && pk.power === 'curse')), opts);
  if (power && power.steps <= (lv === 'easy' ? 4 : lv === 'hard' ? 10 : look)) return { path: power.path, goal: 'power', lay: false };
  // Go after a cadet.
  if (foes.length && canLayAny(w, p) && w.rng.chance(HUNT[lv])) {
    if (lv === 'hard') {
      // To a spot from which a bomb catches one where they stand, or squeezes the room they have to get away.
      const score = new Map<number, number>();
      let n = 0;
      const routes = bfs(w, p, burns, opts, (i, steps, t) => {
        if (steps === 0 || !now(i, t) || w.tiles[i] === Tile.Soft) return 0;
        const hit = foesHit(w, p, i, foes).length;
        const close = foes.filter((q) => Math.abs((cellOf(w, q) % w.W) - (i % w.W)) + Math.abs(Math.floor(cellOf(w, q) / w.W) - Math.floor(i / w.W)) <= p.load.range + 1).length;
        if (!hit && !close) return 0;
        score.set(i, hit * 2 + close - steps * 0.35);
        return ++n >= 10 ? 2 : 1;
      });
      const spots = routes.map((r) => ({ r, score: score.get(r.end)! })).sort((a, b) => b.score - a.score);
      let best: { r: Route; score: number } | null = null;
      for (const sp of spots.slice(0, 6)) {
        const traps = foes.reduce((m, q) => Math.max(m, trapped(w, p, burns, sp.r.end, q)), 0);
        const v = sp.score + traps * 4;
        if ((!best || v > best.score) && flee(sp.r.end)) best = { r: sp.r, score: v };
      }
      if (best) return { path: best.r.path, goal: 'hunt', lay: true };
    } else {
      const at = search(w, p, burns, (i, steps, t) => steps > 0 && now(i, t) && foesHit(w, p, i, foes).length > 0, opts);
      if (at && flee(at.end)) return { path: at.path, goal: 'hunt', lay: true };
    }
  }
  // Power-ups further off.
  if (power) return { path: power.path, goal: 'power', lay: false };
  // A brick to blast: of the cells nearby from which a bomb breaks the most (the nearer the better), the best one it
  // could get away from.
  if (canLayAny(w, p)) {
    const spots: { i: number; score: number }[] = [];
    search(w, p, burns, (i, steps, t) => {
      const n = now(i, t) && w.tiles[i] !== Tile.Soft ? bricksHit(w, p, i) : 0;
      if (n > 0) spots.push({ i, score: n * 1.4 - steps * 0.5 + w.rng.range(0, 0.6) });
      return false;
    }, opts);
    spots.sort((a, b) => b.score - a.score);
    for (const sp of spots.slice(0, 4)) {
      if (!flee(sp.i)) continue;
      const go = search(w, p, burns, (i) => i === sp.i, opts);
      if (go) return { path: go.path, goal: 'brick', lay: true };
    }
  }
  // Hard, with nothing better to do: close in on the nearest opponent, but only to a spot it couldn't be caught on.
  if (lv === 'hard' && foes.length) {
    const near = foes.reduce((a, q) => (Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? q : a));
    const tx = Math.round(near.x);
    const ty = Math.round(near.y);
    const toward = search(w, p, burns, (i, steps, t) => steps > 0 && stay(i, t) && Math.abs((i % w.W) - tx) + Math.abs(Math.floor(i / w.W) - ty) <= 3 &&
      !trappable(w, p, burns, foes, i), { ...opts, limit: look * 2 });
    if (toward && toward.path.length) return { path: toward.path.slice(0, 5), goal: 'hunt', lay: false };
  }
  // Hard: standing where an opponent could catch it, it moves to a spot where none could.
  if (lv === 'hard' && !stay(here, 0)) {
    const safe = search(w, p, burns, (i, steps, t) => steps > 0 && stay(i, t), { ...opts, limit: 10 });
    if (safe) return { path: safe.path, goal: 'wander', lay: false };
  }
  // Nothing to do: wander a few cells.
  const wander = search(w, p, burns, (i, steps, t) => steps >= 2 && stay(i, t) && w.rng.chance(0.25), { ...opts, limit: 6 });
  if (wander) return { path: wander.path, goal: 'wander', lay: false };
  return null;
}

/** Could an opponent next to cell i trap it there with a bomb where they stand? */
function trappable(w: World, p: Player, burns: Burns, foes: Player[], i: number): boolean {
  for (const q of foes) {
    if (!canLayAny(w, q)) continue;
    const qc = cellOf(w, q);
    if (Math.abs((qc % w.W) - (i % w.W)) + Math.abs(Math.floor(qc / w.W) - Math.floor(i / w.W)) > 3) continue;
    const b = withBomb(w, burns, bombOf(w, q, qc), p);
    if (!escape(w, p, b, [], { from: i, blocked: new Set([qc]), margin: 0.1, limit: 12 })) return true;
  }
  return false;
}

/**
 * Along the path, cell centre to cell centre; it waits rather than step into a flame that is about to come. Reversed
 * controls (a curse): it turns its own input round, so it still goes where it means to.
 */
function steer(w: World, p: Player, brain: BotBrain, burns: Burns): Pick<Input, 'dir' | 'mx' | 'my'> {
  const speed = pace(p);
  // Close enough to a cell's centre to count as there: within what it moves in a step (or it would stall short of it).
  const dead = Math.max(0.04, speed / 60);
  const near = Math.max(0.08, dead * 1.25);
  while (brain.path.length) {
    const n = brain.path[0]!;
    const nx = n % w.W;
    const ny = (n - nx) / w.W;
    if (Math.abs(nx - p.x) < near && Math.abs(ny - p.y) < near) {
      brain.path.shift();
      continue;
    }
    break;
  }
  const n = brain.path[0];
  const here = cellOf(w, p);
  // Nowhere to go: settle on the middle of its own cell.
  const tx = n === undefined ? here % w.W : n % w.W;
  const ty = n === undefined ? Math.floor(here / w.W) : Math.floor(n / w.W);
  if (n !== undefined && n !== here && brain.goal !== 'flee' && burnsWhile(burns, n, 0, 1.2 / speed, MARGIN[brain.level])) return { dir: null, mx: 0, my: 0 };
  const dx = tx - p.x;
  const dy = ty - p.y;
  let mx = Math.abs(dx) > dead ? Math.sign(dx) : 0;
  let my = Math.abs(dy) > dead ? Math.sign(dy) : 0;
  // Into a new cell along one axis at a time, lined up on the other first (no cutting corners round walls).
  if (mx !== 0 && my !== 0) {
    if (Math.abs(dx) >= Math.abs(dy)) my = Math.abs(dy) > 0.25 ? my : 0;
    else mx = Math.abs(dx) > 0.25 ? mx : 0;
  }
  if (mx === 0 && my === 0) return { dir: null, mx: 0, my: 0 };
  let dir: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
  if (p.curse === 'reverse') {
    mx = -mx;
    my = -my;
    dir = ((dir + 2) % 4) as Dir;
  }
  return { dir, mx, my };
}
