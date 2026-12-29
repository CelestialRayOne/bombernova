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
import { blastSide, CHAIN_DELAY, FLAME_LIFE, FUSE, loadOf, type Slide, slideTurn, TOXIC_BOMB_SLOW } from './bombs';
import { deadlyIn } from './grow';
import { inAirAt, oxygenOf, quantumOnIn, quantumSolidIn } from './hazards';
import { isWall, lineOfSight } from './physics';
import { TOXIC_SLOW } from './player';
import { SPECIAL_NUMBERS } from './progress';
import { type Bomb, type BotBrain, type Input, NO_INPUT, type Player, type World } from './world';
import { DX, DY, type Dir, hasSpecial, specialLv, STEP, Tile } from './types';

type Level = BotBrain['level'];

/** Seconds between decisions (choice). */
const THINK = { easy: 0.55, normal: 0.3, hard: 0.1 } as const;
/** How keen it is on other cadets rather than bricks and power-ups (choice). */
const HUNT = { easy: 0.1, normal: 0.35, hard: 0.85 } as const;
/** How far it looks for things to do (steps). */
const LOOK = { easy: 8, normal: 12, hard: 20 } as const;
/** Spare time it keeps between being on a cell and a flame there (s). */
const MARGIN = { easy: 0.12, normal: 0.15, hard: 0.2 } as const;
/** Spare time it wants on its way out of a bomb it lays (s). */
const SPARE = { easy: 0.3, normal: 0.4, hard: 0.5 } as const;
/**
 * On ice, more of both (choice, 2026-12-17: bots slid into flames): a slide can't be stopped dead, so it keeps further
 * from fire, in time, and wants more to spare on its way out of a bomb.
 */
const ICE_MARGIN = 0.25;
const ICE_SPARE = 0.35;
/** The spare time it keeps between being on a cell and a flame there (s), by its level and the floor. */
function marginOf(w: World, p: Player): number {
  return MARGIN[p.bot?.level ?? 'normal'] + (onIce(w, p) ? ICE_MARGIN : 0);
}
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
  /** When the blasts to come break each brick (so later flames get through once it has crumbled). */
  broken: Map<number, number>;
  /** Cells it can cross but not stay on: a belt carries anyone standing on it away (choice). */
  noStay: Uint8Array;
  /** When a bomb on the move (riding a belt, kicked) will be on each cell, in the way: [from, to] seconds from now. */
  busy: Map<number, [number, number][]>;
}

function burnsNew(n: number): Burns {
  return {
    s: new Float32Array(n * K).fill(Infinity), e: new Float32Array(n * K).fill(Infinity), first: new Float32Array(n).fill(Infinity),
    remote: new Uint8Array(n), broken: new Map(), noStay: new Uint8Array(n), busy: new Map(),
  };
}

function burnsCopy(b: Burns): Burns {
  return { s: b.s.slice(), e: b.e.slice(), first: b.first.slice(), remote: b.remote.slice(), broken: new Map(b.broken), noStay: b.noStay, busy: b.busy };
}

/** Is a bomb on the move on cell i, in the way, while something is there from ta to tb? */
function busyWhile(b: Burns, i: number, ta: number, tb: number): boolean {
  for (const [s, e] of b.busy.get(i) ?? []) if (s < tb + 0.1 && e > ta - 0.1) return true;
  return false;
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

/** Sudden death (choice): a cell the steel falls on this long after it gets there is still one to stay on, for now. */
const STEEL_SPARE = 3;

/**
 * Could it stay on cell i from time t on, with nothing burning there from then (as far as it can see)? Steel still to
 * fall counts once it is less than STEEL_SPARE away, or before `calm` (s from now): it moves on before then, and
 * waiting only for cells the steel never reaches would leave it nowhere to stand in the last of the round.
 */
function stayable(b: Burns, i: number, t: number, m: number, calm = 0, drift = true): boolean {
  if (b.remote[i] || (drift && b.noStay[i])) return false;
  const o = i * K;
  for (let k = 0; k < K; k++) {
    const s = b.s[o + k]!;
    if (s === Infinity) continue;
    const e = b.e[o + k]!;
    if (e === Infinity && s > Math.max(t + STEEL_SPARE, calm)) continue;
    if (e + m > t) return false;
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
  /**
   * A bomb on the move (kicked, riding a belt): the cells it gets to and when (s from now), from where it is. It goes
   * off wherever it is by then: (x, y) is that cell once burnsFor has worked out when.
   */
  track?: { c: number; t: number }[];
}

/** The cell a planned bomb is on at time t (s from now): along its track when it is on the move. */
function cellAt(w: World, b: Planned, t: number): number {
  const tr = b.track;
  if (!tr) return b.y * w.W + b.x;
  let c = tr[0]!.c;
  for (const e of tr) {
    if (e.t > t) break;
    c = e.c;
  }
  return c;
}

/**
 * When planned bomb b gets into the flames of a blast burning `cells` from t0 on (as long as flames last): where it
 * is when the blast comes, or a cell its track takes it into while they burn. Infinity: it never does.
 */
function intoFlames(w: World, b: Planned, cells: ReadonlySet<number>, t0: number): number {
  if (cells.has(cellAt(w, b, t0))) return t0;
  for (const e of b.track ?? []) if (e.t > t0 && e.t < t0 + FLAME_LIFE && cells.has(e.c)) return e.t;
  return Infinity;
}

/** Moves a planned bomb to where it is when it goes off (its track's cell at t). */
function placeAt(w: World, b: Planned): void {
  const c = cellAt(w, b, b.t);
  b.x = c % w.W;
  b.y = Math.floor(c / w.W);
}

/** The first moment a hazard sets off a bomb on its way along a track (s from now; Infinity: none does). */
function trackHazard(w: World, track: { c: number; t: number }[]): number {
  for (let k = 0; k < track.length; k++) {
    const { c, t } = track[k]!;
    const h = hazardFuse(w, c % w.W, Math.floor(c / w.W));
    if (h >= t && h < (track[k + 1]?.t ?? Infinity)) return h;
  }
  return Infinity;
}

function plannedOf(w: World, b: Bomb, viewer?: Player, now = false): Planned {
  const mine = b.owner === 'player';
  const lo = loadOf(w, mine ? (b.by ?? 0) : undefined);
  const pierce = mine && hasSpecial(lo, 'pierce') ? SPECIAL_NUMBERS.pierce(specialLv(lo, 'pierce')) : 0;
  // Someone else's remote bomb may go off any moment they like (marked on the cells it reaches: see Burns.remote),
  // and at the latest when its own fuse runs out.
  const theirs = b.kind === 'remote' && (b.by ?? -1) !== viewer?.id;
  // Where it goes off: as far as a kick or a belt has taken it by then (owner, 2026-12-17: bots were caught by their
  // own bombs riding a belt after them), and sooner if a hazard sets it off first.
  // `now`: as if it went off this moment (its cadet setting its remote bombs off), where it is.
  let t = now ? 0 : b.fuse;
  const here = Math.round(b.y) * w.W + Math.round(b.x);
  const moving = !now && (b.slideDir !== null || onBelt(w, here));
  const track = moving ? slideTrack(w, b.x, b.y, b, Math.min(t, 6), b) : undefined;
  t = Math.min(t, track ? trackHazard(w, track) : hazardFuse(w, here % w.W, Math.floor(here / w.W)));
  const out: Planned = {
    x: here % w.W, y: Math.floor(here / w.W), t, range: b.golden ? w.W : b.range, pierce,
    side: blastSide(b.owner, b.by), echo: mine && hasSpecial(lo, 'echo'), ...(theirs ? { remote: true } : {}),
    ...(track && track.length > 1 ? { track } : {}),
  };
  placeAt(w, out);
  return out;
}

/** The bomb a cadet would lay on cell i, `delay` seconds from now: where a belt takes it, what sets it off sooner. */
function bombOf(w: World, q: Player, i: number, delay = 0): Planned {
  const lo = q.load;
  const fuse = hasSpecial(lo, 'remote') ? SPECIAL_NUMBERS.remoteFuse(specialLv(lo, 'remote')) : FUSE;
  let t = fuse + delay;
  // On a belt it rides off from the moment it is laid.
  const track = onBelt(w, i)
    ? slideTrack(w, i % w.W, Math.floor(i / w.W), { slideDir: null, slideSpeed: 0, kicked: false }, Math.min(fuse, 6)).map((e) => ({ c: e.c, t: e.t + delay }))
    : undefined;
  const early = track ? trackHazard(w, track) : hazardFuse(w, i % w.W, Math.floor(i / w.W));
  if (early >= delay && early < t) t = early;
  // With Golden Flame it is golden in Battle (every one: owner, 2026-12-17) and may well be elsewhere, flames to the
  // walls: a bomb not laid yet counts as one.
  const out: Planned = {
    x: i % w.W, y: Math.floor(i / w.W), t,
    range: hasSpecial(lo, 'golden') ? w.W : q.curse === 'tiny' ? 2 : lo.range,
    pierce: hasSpecial(lo, 'pierce') ? SPECIAL_NUMBERS.pierce(specialLv(lo, 'pierce')) : 0, side: q.id,
    echo: hasSpecial(lo, 'echo'), ...(track && track.length > 1 ? { track } : {}),
  };
  placeAt(w, out);
  return out;
}

const onBelt = (w: World, i: number) => (w.hazards.belt?.dirs[i] ?? -1) >= 0;

/**
 * Where a bomb on the move goes in the next `tMax` seconds: sliding from a kick or riding a belt (bombs.ts slideBomb
 * run ahead) until steel, a brick or another bomb stops it (cadets move on, so they don't count). The cells it gets
 * to, each with when it does (it counts as on a cell from half way there), where it is first.
 */
function slideTrack(w: World, x: number, y: number, s: Slide, tMax: number, self?: Bomb): { c: number; t: number }[] {
  const st: Slide = {
    slideDir: s.slideDir, slideSpeed: s.slideSpeed, kicked: s.kicked,
    ...(s.kickDir !== undefined ? { kickDir: s.kickDir } : {}), ...(s.kickSpeed !== undefined ? { kickSpeed: s.kickSpeed } : {}),
  };
  const stops = (cx: number, cy: number) => isWall(w, cx, cy) || w.tiles[cy * w.W + cx] === Tile.Soft ||
    w.bombs.some((q) => q !== self && Math.round(q.x) === cx && Math.round(q.y) === cy);
  let bx = x;
  let by = y;
  const out = [{ c: Math.round(by) * w.W + Math.round(bx), t: 0 }];
  if (st.slideDir === null) {
    // A still bomb on a belt starts riding it, when the cell ahead lets it.
    const cx = Math.round(bx);
    const cy = Math.round(by);
    const belt = w.hazards.belt;
    const d = belt ? (belt.dirs[cy * w.W + cx] ?? -1) : -1;
    if (!belt || d < 0 || stops(cx + DX[d]!, cy + DY[d]!)) return out;
    st.slideDir = d as Dir;
    st.slideSpeed = belt.speed;
  }
  let t = 0;
  for (let guard = 0; guard < 80 && t < tMax && st.slideDir !== null; guard++) {
    const cx = Math.round(bx);
    const cy = Math.round(by);
    if (Math.abs(bx - cx) < 1e-6 && Math.abs(by - cy) < 1e-6) {
      if (!slideTurn(w, st, cx, cy)) break;
      const d = st.slideDir as Dir;
      if (stops(cx + DX[d]!, cy + DY[d]!)) break;
    }
    const d = st.slideDir as Dir;
    const tx = DX[d] !== 0 ? (DX[d]! > 0 ? Math.floor(bx + 1e-6) + 1 : Math.ceil(bx - 1e-6) - 1) : bx;
    const ty = DY[d] !== 0 ? (DY[d]! > 0 ? Math.floor(by + 1e-6) + 1 : Math.ceil(by - 1e-6) - 1) : by;
    const slow = st.kicked && (w.hazards.toxic?.[cy * w.W + cx] === 1 || w.hazards.puddles.some((pp) => pp.x === cx && pp.y === cy)) ? TOXIC_BOMB_SLOW : 1;
    const v = Math.max(0.05, st.slideSpeed * slow);
    // Over the half-way line into the next cell, if it isn't past it already.
    const to = Math.round(ty) * w.W + Math.round(tx);
    if (to !== cy * w.W + cx) {
      const half = DX[d] !== 0 ? Math.abs(cx + DX[d]! * 0.5 - bx) : Math.abs(cy + DY[d]! * 0.5 - by);
      if (t + half / v <= tMax) out.push({ c: to, t: t + half / v });
    }
    const need = Math.abs(tx - bx) + Math.abs(ty - by);
    t += need / v;
    bx = tx;
    by = ty;
  }
  return out;
}

/**
 * When a hazard sets off a bomb lying on cell (x, y), seconds from now (Infinity: none will): a meteor landing on it,
 * a train running over it, a quantum wall coming back on it (hazards.ts, boss.ts); a laser beam no longer does.
 */
function hazardFuse(w: World, x: number, y: number): number {
  const i = y * w.W + x;
  let t = Infinity;
  for (const tg of w.telegraphs) {
    if ((tg.style === 'asteroid' || tg.style === 'meteor') && !tg.fired && tg.cells.some((c) => c.x === x && c.y === y)) t = Math.min(t, Math.max(0, tg.t));
  }
  for (const tr of trainsAhead(w)) {
    // It runs right to left; its front reaches the bomb's cell when it is one short of its middle.
    if (tr.row !== y || tr.x + tr.length < x) continue;
    t = Math.min(t, Math.max(0, tr.warn) + Math.max(0, tr.x - x - 1) / tr.speed);
  }
  if (w.tiles[i] === Tile.Quantum) t = Math.min(t, quantumOnIn(w, i));
  // A beam on its way (Escalating hazards, grow.ts) sets it off when it lands.
  t = Math.min(t, deadlyIn(w, i, true));
  return t;
}

/**
 * The trains to come: the ones on their way or waiting to go, and on every other track the next one, whose time is
 * known well before it shows (hazards.ts: it waits 3 s, then sets off), as long as the longest one can be (choice).
 */
function trainsAhead(w: World): { row: number; x: number; length: number; speed: number; warn: number }[] {
  const tr = w.hazards.trains;
  if (!tr) return [];
  const out: { row: number; x: number; length: number; speed: number; warn: number }[] = [...tr.list];
  for (const track of tr.tracks) {
    if (tr.list.some((t) => t.row === track.row) || track.next > 8) continue;
    out.push({ row: track.row, x: w.W + 0.5, length: 7, speed: tr.speed, warn: Math.max(0, track.next) });
  }
  return out;
}

/** Steel or a solid quantum wall at (x, y) `t` seconds from now (a quantum wall that will be off lets flames by). */
function wallIn(w: World, x: number, y: number, t: number): boolean {
  if (x < 0 || y < 0 || x >= w.W || y >= w.H) return true;
  const i = y * w.W + x;
  if (w.tiles[i] === Tile.Quantum && w.hazards.quantum) return quantumSolidIn(w, i, t);
  return isWall(w, x, y);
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
      if (w.collapse.has(i) && !echo) {
        if (left-- > 0) continue;
        break;
      }
      out.push(i);
      const b = w.bombs.find((q) => Math.round(q.x) === x && Math.round(q.y) === y);
      if (b && blastSide(b.owner, b.by) !== side) break;
    }
  }
  return out;
}

/** How close to a brick crumbling away a blast counts as getting through it (a few steps: safe side). */
const CRUMBLE_EDGE = 0.05;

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
      if (wallIn(w, x, y, t)) break;
      const i = y * w.W + x;
      // Crumbling now (or broken by a blast before this one): absorbs flames while it crumbles, open after (and a
      // blast in the very steps it goes is taken to get through: the brick goes first in a step).
      const crumbling = w.collapse.get(i);
      const at = brokenAt.get(i);
      const openAt = crumbling !== undefined ? crumbling : at !== undefined ? at + w.collapseTotal : -1;
      if (openAt >= 0) {
        if (t < openAt - CRUMBLE_EDGE && !echo) {
          if (left-- > 0) continue;
          break;
        }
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
  const list: Planned[] = [...w.bombs.map((b) => plannedOf(w, b, viewer, detonate && b.kind === 'remote' && !!viewer && (b.by ?? -1) === viewer.id)),
    ...extra.map((e) => ({ ...e }))];
  // A bomb on the move rides into flames still burning: it goes off a moment later, there.
  for (const b of list) {
    if (!b.track) continue;
    for (const e of b.track) {
      if (e.t >= b.t) break;
      if (w.explosions.some((x) => x.t > e.t && x.cells.some((c) => c.y * w.W + c.x === e.c))) {
        b.t = Math.min(b.t, e.t + CHAIN_DELAY);
        break;
      }
    }
    placeAt(w, b);
  }
  // Chains: a bomb a blast reaches goes off a moment later (one on the move: where it is when the blast comes, or
  // when it rides into the flames while they burn).
  let cells = list.map((b) => reach(w, b.x, b.y, b.range, b.pierce, b.side));
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    list.forEach((a, ai) => {
      const hit = new Set(cells[ai]!);
      list.forEach((b, bi) => {
        if (bi === ai) return;
        const at = intoFlames(w, b, hit, a.t) + CHAIN_DELAY;
        if (at >= b.t) return;
        b.t = at;
        changed = true;
      });
    });
    if (!changed) break;
    for (const b of list) if (b.track) placeAt(w, b);
    cells = list.map((b) => reach(w, b.x, b.y, b.range, b.pierce, b.side));
  }
  // In the order they go off: each blast's flames, knowing the bricks the ones before it broke.
  const brokenAt = out.broken;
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
  // Sudden death (every bot sees it coming, as a player who knows the spiral would; owner, 2026-12-17: no bot's own
  // bomb may catch it, and the steel taking away its way out would): the steel still to fall, in its order, for the
  // next few seconds.
  const bt = w.battle;
  if (bt && Number.isFinite(bt.sdAt) && viewer?.bot) {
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
  for (const tr of trainsAhead(w)) {
    // The train runs right to left: over a cell from when its head is one short of it until its tail is one past.
    const go = Math.max(0, tr.warn);
    for (let x = 1; x < w.W - 1; x++) {
      const a = go + (tr.x - x - 1) / tr.speed;
      const z = go + (tr.x + tr.length - x + 1) / tr.speed;
      if (z > 0) addBurn(out, tr.row * w.W + x, Math.max(0, a), z);
    }
  }
  const belt = w.hazards.belt;
  if (belt) for (let i = 0; i < belt.dirs.length; i++) if (belt.dirs[i]! >= 0) out.noStay[i] = 1;
  // Bombs on the move are in the way of the cells they get to, while they are on them (until they go off).
  for (const b of list) {
    if (!b.track) continue;
    b.track.forEach((e, k) => {
      if (e.t >= b.t) return;
      const until = Math.min(b.t, b.track![k + 1]?.t ?? b.t);
      const at = out.busy.get(e.c) ?? [];
      at.push([e.t, until]);
      out.busy.set(e.c, at);
    });
  }
  shoveBurns(w, out, viewer);
  return out;
}

/**
 * A meteor's shockwave (hazards.ts): it throws cadets back, further the closer they are, unless a wall or brick
 * stands in between. A cell it would throw one from into fire or deadly floor counts as burning as it lands (owner,
 * 2026-12-17: bots were thrown into their own flames).
 */
function shoveBurns(w: World, out: Burns, viewer?: Player): void {
  for (const tg of w.telegraphs) {
    if (tg.style !== 'asteroid' || !tg.knockback || tg.fired || !tg.cells.length) continue;
    const cx = tg.cells.reduce((a, c) => a + c.x, 0) / tg.cells.length;
    const cy = tg.cells.reduce((a, c) => a + c.y, 0) / tg.cells.length;
    const R = tg.kbRadius ?? 1.8;
    const D = tg.kbDist ?? 2;
    const cut = viewer && hasSpecial(viewer.load, 'magnet') ? 1 - SPECIAL_NUMBERS.knockbackCut(specialLv(viewer.load, 'magnet')) : 1;
    for (let y = Math.max(1, Math.floor(cy - R)); y <= Math.min(w.H - 2, Math.ceil(cy + R)); y++) {
      for (let x = Math.max(1, Math.floor(cx - R)); x <= Math.min(w.W - 2, Math.ceil(cx + R)); x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy);
        if (d >= R || d < 0.25 || (tg.kbWalls && !lineOfSight(w, cx, cy, x, y, true))) continue;
        const dist = (0.5 + ((R - d) / R) * (D - 0.5)) * cut;
        const dir: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
        // The cells it is thrown over, until something solid stops it (9 tiles a second: player.ts).
        let bad = false;
        for (let k = 1; k <= Math.ceil(dist - 0.1) && !bad; k++) {
          const nx = x + DX[dir]! * k;
          const ny = y + DY[dir]! * k;
          const j = ny * w.W + nx;
          if (isWall(w, nx, ny) || (w.tiles[j] === Tile.Soft && !(viewer && hasSpecial(viewer.load, 'wallpass'))) ||
            w.bombs.some((b) => Math.round(b.x) === nx && Math.round(b.y) === ny && !viewer?.passBombs.has(b.id))) break;
          // Thrown there, it needs a moment to get away again: fire there soon after counts too.
          const at = tg.t + k / 9;
          bad = !!(w.hazards.toxic?.[j] || w.hazards.beamCells?.[j]) || burnsWhile(out, j, at - 0.1, at + 1.4, 0.05);
        }
        if (bad) addBurn(out, y * w.W + x, Math.max(0, tg.t - 0.1), tg.t + 0.15);
      }
    }
  }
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
  // Its flames know the bricks the blasts before it will have broken.
  const main = reachTimed(w, bomb, out.broken);
  for (const c of main.burned) {
    addBurn(out, c, bomb.t, bomb.t + FLAME_LIFE);
    if (bomb.remote) out.remote[c] = 1;
  }
  for (const c of main.broke) if (!out.broken.has(c)) out.broken.set(c, bomb.t);
  if (bomb.echo) {
    const t = bomb.t + SPECIAL_NUMBERS.echoDelay;
    for (const c of reachTimed(w, bomb, out.broken, true).burned) addBurn(out, c, t, t + FLAME_LIFE);
  }
  const hit = new Set(main.burned);
  for (const b of w.bombs) {
    const pl = plannedOf(w, b, viewer);
    const at = intoFlames(w, pl, hit, bomb.t) + CHAIN_DELAY;
    if (at >= pl.t) continue;
    pl.t = at;
    placeAt(w, pl);
    for (const c of reachTimed(w, pl, out.broken).burned) addBurn(out, c, pl.t, pl.t + FLAME_LIFE);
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

/** On ice it takes a little longer than its speed says, besides starting and turning (iceLoss): choice. */
const ICE_SLACK = 1.12;

/**
 * Seconds it takes to cross cell i, heading `dir` when known: a belt speeds it along and slows it against it
 * (player.ts; the slower when the way isn't known), sludge and, with Wall Passer, bricks slow it, ice takes longer;
 * a little slack for turns.
 */
function crossTime(w: World, p: Player, i: number, speed: number, dir?: Dir): number {
  let s = speed;
  const belt = w.hazards.belt;
  const bd = belt ? (belt.dirs[i] ?? -1) : -1;
  if (belt && bd >= 0) {
    const against = Math.max(speed * 0.35, speed - belt.speed * 0.8);
    s = dir === undefined || dir === (bd + 2) % 4 ? against : dir === bd ? speed + belt.speed : speed;
  }
  let t = 1 / s;
  if (w.hazards.toxic?.[i] === 1) t /= 1 - TOXIC_SLOW;
  if ((w.tiles[i] === Tile.Soft || w.collapse.has(i)) && hasSpecial(p.load, 'wallpass')) t /= SPECIAL_NUMBERS.wallpassSpeed(specialLv(p.load, 'wallpass'));
  if (onIce(w, p)) t *= ICE_SLACK;
  return t * 1.06 + 0.01;
}

/** It slides on this arena's ice (Magnet skates turn plain ice into floor: player.ts). */
const onIce = (w: World, p: Player) => !!w.hazards.ice && !hasSpecial(p.load, 'magnet');

/**
 * On ice, the time a step loses to the slide (choice): getting going from a standstill, turning (stopping one way and
 * getting going the other), turning right round; nothing going on straight. `inDir`: the way it was going (-1: still).
 */
function iceLoss(w: World, p: Player, inDir: number, dir: Dir, speed: number): number {
  const ice = w.hazards.ice;
  if (!ice || !onIce(w, p) || inDir === dir) return 0;
  const k = speed / ice.accel;
  return inDir < 0 ? k * 0.5 : inDir === (dir + 2) % 4 ? k * 2 : k;
}

/** The way it is sliding now, on ice (-1: still, or not on ice). */
function slideDir(w: World, p: Player): number {
  if (!onIce(w, p) || Math.hypot(p.mvx, p.mvy) < 1) return -1;
  return Math.abs(p.mvx) >= Math.abs(p.mvy) ? (p.mvx > 0 ? 1 : 3) : p.mvy > 0 ? 2 : 0;
}

/** The way from cell c to the next cell n. */
function stepDir(w: World, c: number, n: number): Dir {
  const dx = (n % w.W) - (c % w.W);
  const dy = Math.floor(n / w.W) - Math.floor(c / w.W);
  return dx > 0 ? 1 : dx < 0 ? 3 : dy > 0 ? 2 : 0;
}

const padCells = new WeakMap<World, { pads: World['hazards']['pads']; at: Map<number, number> }>();
/** The teleport pad on cell i, if any (its id). */
function padAt(w: World, i: number): number | undefined {
  const pads = w.hazards.pads;
  if (!pads.length) return undefined;
  let c = padCells.get(w);
  if (!c || c.pads !== pads) {
    c = { pads, at: new Map(pads.map((pd) => [pd.y * w.W + pd.x, pd.id])) };
    padCells.set(w, c);
  }
  return c.at.get(i);
}

/**
 * Cells nothing can stand on or walk through, for this cadet (walls, bricks, bombs it has left, deadly floor), and
 * teleport pads but the one it has just come out of (choice, 2026-12-17: one stepped on unawares threw it somewhere
 * it hadn't looked, and it played teleport arenas badly).
 */
function blockedFor(w: World, p: Player, i: number): boolean {
  const t = w.tiles[i];
  if (t === Tile.Border || t === Tile.Hard || t === Tile.Emitter) return true;
  if (t === Tile.Quantum) return true;
  const phase = hasSpecial(p.load, 'wallpass');
  if (t === Tile.Soft && !phase) return true;
  if (w.collapse.has(i) && !phase) return true;
  if (w.hazards.toxic?.[i] || w.hazards.beamCells?.[i]) return true;
  // Sludge or a beam about to land there (grow.ts): stay off it.
  if (deadlyIn(w, i) < Infinity) return true;
  const pad = padAt(w, i);
  if (pad !== undefined && pad !== p.padLock) return true;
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
  /** Ways out: the end has to be clear of steel until then at least (s from now; stayable). */
  calm?: number;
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
  // On ice: the way it was going into each cell (its slide where it starts), for what turning costs.
  const inDir = new Int8Array(N).fill(-1);
  inDir[start] = o.from === undefined ? slideDir(w, p) : -1;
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
        enter = (Math.max(0, 0.5 - along) + across) * crossTime(w, p, c, speed, dir as Dir);
      } else enter = time[c]! + crossTime(w, p, c, speed, dir as Dir) / 2;
      enter += iceLoss(w, p, inDir[c]!, dir as Dir, speed);
      const half = crossTime(w, p, n, speed, dir as Dir) / 2;
      const leave = enter + 2 * half;
      if (burnsWhile(b, n, enter, leave, o.margin) || busyWhile(b, n, enter, leave)) continue;
      inDir[n] = dir;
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

/** When it steps onto each cell of a way (its cell is the one its middle is over), where it stands now first. */
function entries(w: World, p: Player, path: readonly number[]): { c: number; t: number }[] {
  const speed = pace(p);
  let c = cellOf(w, p);
  const out = [{ c, t: 0 }];
  let t = 0;
  let inDir = slideDir(w, p);
  for (const [k, n] of (path[0] === c ? path.slice(1) : path).entries()) {
    const d = stepDir(w, c, n);
    let enter: number;
    if (k === 0) {
      const cx = c % w.W;
      const cy = (c - cx) / w.W;
      const dx = (n % w.W) - cx;
      const dy = Math.floor(n / w.W) - cy;
      const along = (p.x - cx) * dx + (p.y - cy) * dy;
      const across = Math.abs((p.x - cx) * dy) + Math.abs((p.y - cy) * dx);
      enter = (Math.max(0, 0.5 - along) + across) * crossTime(w, p, c, speed, d);
    } else enter = t + crossTime(w, p, c, speed, d) / 2;
    enter += iceLoss(w, p, inDir, d, speed);
    inDir = d;
    out.push({ c: n, t: enter });
    t = enter + crossTime(w, p, n, speed, d) / 2;
    c = n;
  }
  return out;
}

/**
 * Dropping Bombs (a curse): a bomb under it whenever its cell has none and it has one left (src/core/player.ts), so
 * along a way out it works out where they will drop (a bomb comes back to it the moment its blast starts, and a blast
 * reaching one sets it off) and whether the way still holds with them all in: the end must not get one (it has to get
 * there with none left) and no flame, the dropped ones' included, may catch it on the way or there.
 */
function dropRoute(w: World, p: Player, route: Route, b: Burns, margin: number): boolean {
  if (p.curse !== 'drop') return true;
  const max = p.load.bombs;
  // Its bombs out, when each goes off (when its cell first burns: its fuse, or a chain), and the cells with a bomb on.
  const goes: number[] = [];
  const until = new Map<number, number>();
  for (const q of w.bombs) {
    const i = Math.round(q.y) * w.W + Math.round(q.x);
    const t = Math.min(b.first[i]!, q.fuse);
    until.set(i, Math.max(until.get(i) ?? 0, t));
    if (q.owner === 'player' && (q.by ?? -1) === p.id) goes.push(t);
  }
  const drops: Planned[] = [];
  for (const { c, t } of entries(w, p, route.path)) {
    if ((until.get(c) ?? -1) > t) continue;
    const out = goes.filter((g) => g > t).length + drops.filter((d) => d.t > t).length;
    if (out >= max) continue;
    const d = bombOf(w, p, c, t);
    // Set off early by a blast already coming, or by one of the bombs it drops before it.
    const hit = nextBurn(b, c, t);
    if (t + hit < d.t) d.t = t + hit;
    for (const e of drops) if (e.t + CHAIN_DELAY < d.t && reach(w, e.x, e.y, e.range, e.pierce, e.side).includes(c)) d.t = e.t + CHAIN_DELAY;
    drops.push(d);
    until.set(c, d.t);
  }
  if (!drops.length) return true;
  if (drops.some((d) => d.y * w.W + d.x === route.end)) return false;
  const nb = burnsFor(w, p, drops);
  return pathOk(w, p, route.path, nb, margin) && stayable(nb, route.end, route.time, margin);
}

/** The other sides' cadets still in the round. */
function foesOf(w: World, p: Player, side: (q: Player) => number): Player[] {
  return w.players.filter((q) => q !== p && !q.dead && side(q) !== side(p));
}

/**
 * Cells it keeps off when it isn't running from a blast: a curse lying on the floor, and (uncursed) the cells next to
 * a cursed cadet, since the curse passes on by touch.
 */
function curseCells(w: World, p: Player): Set<number> | undefined {
  const out = new Set<number>();
  for (const pk of w.pickups) if (pk.kind === 'power' && pk.power === 'curse') out.add(Math.round(pk.y) * w.W + Math.round(pk.x));
  if (p.curse) return out.size ? out : undefined;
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
  const margin = o.margin ?? marginOf(w, p);
  const max = lv === 'hard' ? 10 : 1;
  const opts: SearchOpts = { limit: 16, margin, ...o };
  let n = 0;
  // Dropping Bombs: most ways out don't hold once the bombs it drops on them are counted, so it looks at many more.
  const look = p.curse === 'drop' ? 40 : max * 3;
  const found = bfs(w, p, b, opts, (i, _s, t) => (stayable(stayOn, i, t, margin, o.calm) ? (++n >= look ? 2 : 1) : 0)).filter((r) => dropRoute(w, p, r, b, margin)).slice(0, max);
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
  const on = new Map<number, number>();
  {
    // When it passes each cell of the way.
    const speed = pace(p);
    let t = t0;
    let c = from ?? cellOf(w, p);
    let inDir = from === undefined ? slideDir(w, p) : -1;
    for (const n of r.path) {
      const d = stepDir(w, c, n);
      t += (crossTime(w, p, c, speed, d) + crossTime(w, p, n, speed, d)) / 2 + iceLoss(w, p, inDir, d, speed);
      inDir = d;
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
      if (!pathOkFrom(w, p, r.path, bb, marginOf(w, p) * 0.5, from, t0)) return false;
      if (stayable(bb, r.end, r.time, marginOf(w, p) * 0.5)) continue;
      // Stuck at the end: is there a way on from there in time?
      const on2 = search(w, p, bb, (i, _st, t) => stayable(bb, i, t, marginOf(w, p) * 0.5), { from: r.end, t0: r.time, limit: 10, margin: marginOf(w, p) * 0.5, blocked: new Set([s]) });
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

/** How far each cell is from the nearest one no blast it can see coming reaches, flames on the way or not (-1: cut off). */
function toSafety(w: World, p: Player, b: Burns): Int16Array {
  const N = w.W * w.H;
  const out = new Int16Array(N).fill(-1);
  const q: number[] = [];
  const open = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (blockedFor(w, p, i)) continue;
    open[i] = 1;
    if (b.first[i] === Infinity && !b.remote[i] && !b.noStay[i]) {
      out[i] = 0;
      q.push(i);
    }
  }
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!;
    for (const n of [c - w.W, c + 1, c + w.W, c - 1]) {
      if (!open[n] || out[n]! >= 0) continue;
      out[n] = out[c]! + 1;
      q.push(n);
    }
  }
  return out;
}

/** Hiding: a cell the fire reaches this much sooner (s) is as good as the last one to burn, if it is on the way out. */
const RUN_SLACK = 0.3;

/**
 * Boxed in with no cell to stay on (choice): of the cells it can reach that burn last, so it lives as long as it can
 * while the blasts around it may open a way out, the one nearest to safety. It keeps running for it even when it won't
 * make it, and with no better cell than its own it goes back and forth (owner, 2026-12-29: they just stopped).
 */
function hide(w: World, p: Player, b: Burns): Route | null {
  const here = cellOf(w, p);
  const all = bfs(w, p, b, { limit: 12, margin: marginOf(w, p) * 0.3 }, () => 1).map((r) => ({ r, until: r.time + nextBurn(b, r.end, r.time) }));
  const last = all.reduce((m, c) => Math.max(m, c.until), 0);
  const good = all.filter((c) => c.until >= last - RUN_SLACK).map((c) => c.r);
  const safety = toSafety(w, p, b);
  const far = (r: Route) => (safety[r.end]! < 0 ? 9999 : safety[r.end]!);
  let best: Route | null = null;
  for (const r of good) if (!best || far(r) < far(best)) best = r;
  if (best && best.end !== here) return best;
  // Dropping Bombs: every cell it steps onto gets one more, so it stays where it is.
  if (p.curse === 'drop') return null;
  // Too late to cross another cell: on towards safety all the same, but never into flames that come before its own.
  const until = nextBurn(b, here, 0);
  for (const n of [here - w.W, here + 1, here + w.W, here - 1]) {
    if (safety[n]! < 0 || safety[n]! >= safety[here]! || busyWhile(b, n, 0, 1 / pace(p))) continue;
    const burn = nextBurn(b, n, 0);
    if (burn > 0 && burn >= until - RUN_SLACK) return { path: [n], end: n, steps: 1, time: 1 / pace(p), spare: 0 };
  }
  return good.find((r) => r.steps === 1) ?? null;
}

/**
 * Would it get clear of a bomb it laid on cell `at` (where it stands, unless given), with time to spare? Returns the
 * way out to take. Hard ones only take one that still holds if an opponent near it lays a bomb of their own.
 */
function canFlee(w: World, p: Player, base: Burns, foes: Player[], at = cellOf(w, p), wary: Burns = base): Route | null {
  const lv = p.bot?.level ?? 'normal';
  const mine = bombOf(w, p, at);
  // Worked out again in full with its bomb in: every chain it sets off, every brick it breaks for the blasts after it.
  const b = burnsFor(w, p, [mine]);
  const bw = wary === base ? b : waryOf(w, p, b, foes);
  const from = at === cellOf(w, p) ? undefined : at;
  const spare = SPARE[lv] + (onIce(w, p) ? ICE_SPARE : 0);
  const ok = (r: Route) => r.time <= mine.t - spare && r.spare >= spare * 0.5;
  // Hard: to a cell safe even if every opponent laid a bomb where they stand.
  // Sudden death: somewhere the steel leaves alone until well after its blast.
  const calm = mine.t + FLAME_LIFE + STEEL_SPARE;
  const all = escapes(w, p, b, foes, { ...(from !== undefined ? { from } : {}), margin: marginOf(w, p), calm }, bw).filter(ok);
  if (lv !== 'hard') return all[0] ?? null;
  return all.find((r) => holds(w, p, b, r, foes, from)) ?? null;
}

/** Bricks a bomb laid at cell i would break. */
function bricksHit(w: World, p: Player, i: number): number {
  const x = i % w.W;
  const y = (i - x) / w.W;
  const lo = p.load;
  const pierce = hasSpecial(lo, 'pierce') ? SPECIAL_NUMBERS.pierce(specialLv(lo, 'pierce')) : 0;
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
  const mine = bombOf(w, p, at);
  // Nothing burns where it stands and the blast misses it: nothing to get out of (the quick answer, most of the time).
  const qc = cellOf(w, q);
  if (!mine.echo && stayable(base, qc, 0, 0.05) && !reach(w, mine.x, mine.y, mine.range, mine.pierce, mine.side).includes(qc)) return 0;
  const b = withBomb(w, base, mine, q);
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
  // Hard's wary map (as if every armed opponent laid a bomb where it stands), worked out only when it is needed.
  let waryMap: Burns | null = null;
  const wary = (): Burns => (waryMap ??= lv === 'hard' ? waryOf(w, p, burns, foes) : burns);
  // Every bot keeps off cursed cadets (the curse passes by touch; Dropping Bombs above all can't be planned round
  // safely by everyone), and leaves the curse lying.
  const avoid = curseCells(w, p);
  let bomb = false;
  let special = false;
  brain.think -= dt;
  // In danger: get out first, whatever it was doing (Easy notices only when it next thinks). It keeps to its way out
  // while that still works, and looks again every step when it doesn't.
  const margin = marginOf(w, p);
  // Knocked back, teleported, or carried off its way (a belt, ice): its way no longer starts where it is, so it works
  // out a new one.
  const next = brain.path[0];
  if (next !== undefined && Math.abs((next % w.W) - (here % w.W)) + Math.abs(Math.floor(next / w.W) - Math.floor(here / w.W)) > 1) {
    brain.path = [];
    brain.layAtEnd = false;
    if (brain.goal !== 'flee') brain.goal = 'idle';
    brain.think = Math.min(brain.think, 0);
  }
  // (Crossing a belt is no danger: only staying on one is.)
  const threatened = !stayable(burns, here, 0, margin * 0.5, 0, false);
  // Easy notices danger only when it next thinks, unless it is close (no bot is ever caught by its own bombs).
  if (threatened && (lv !== 'easy' || brain.think <= 0 || brain.goal === 'flee' || burns.first[here]! < 1.2)) {
    // (A way that has come to cross the curse, say one its own blast just knocked out of a brick, is worked out again.)
    let holding = brain.goal === 'flee' && fleeHolds(w, p, brain.path, burns, margin * 0.4, brain.hiding) &&
      !(avoid && brain.path.some((c) => avoid.has(c)));
    // Low on air (water): out of the way into a bubble, when a safe one is in reach (2026-12-18: one drowned fleeing,
    // the danger never letting up long enough for it to go for air).
    const low = lowOnAir(w, p);
    // Only a way that holds as well as any other way out would (the same check its way out is kept by).
    const airWay = () => {
      const r = search(w, p, burns, (i, _s, t) => airCell(w, i) && stayable(burns, i, t, margin), { limit: 60, margin, ...(avoid ? { avoid } : {}) });
      return r && fleeHolds(w, p, r.path, burns, margin) ? r : null;
    };
    let airOut: ReturnType<typeof airWay> = null;
    if (low && holding) {
      const end = brain.path[brain.path.length - 1];
      if (end === undefined || !airCell(w, end)) {
        airOut = airWay();
        if (airOut) holding = false;
      }
    }
    // Hiding (nowhere it could stay, as in the last of sudden death): a real way out as soon as there is one.
    if (holding && brain.hiding) {
      const r = escape(w, p, burns, foes, { margin });
      if (r) {
        brain.path = r.path;
        brain.hiding = false;
      }
    }
    if (!holding) {
      // The same safe cell by another way, if it still is one (no dithering between ways out), or a new way out
      // (Dropping Bombs: always worked out again, with where the next ones will drop).
      const end = brain.goal === 'flee' && p.curse !== 'drop' ? brain.path[brain.path.length - 1] : undefined;
      // Hard looks first for a cell no opponent could catch it on either; every bot would rather not run over the
      // curse or past a cursed cadet.
      const keep = avoid ? { avoid } : {};
      const again = end !== undefined ? search(w, p, burns, (i, _s, t) => i === end && stayable(burns, i, t, margin * 0.5), { limit: 16, margin: margin * 0.5, ...keep }) : null;
      const r = airOut ?? (low ? airWay() : null) ?? again ?? (lv === 'hard' ? escape(w, p, burns, foes, { margin, ...keep }, wary()) : null) ??
        (avoid ? escape(w, p, burns, foes, { margin, avoid }) : null) ?? escape(w, p, burns, foes, { margin }) ??
        escape(w, p, burns, foes, { margin: margin * 0.3 });
      const hid = r ? null : hide(w, p, burns);
      brain.path = (r ?? hid)?.path ?? [];
      brain.hiding = !!hid;
      brain.goal = 'flee';
      brain.layAtEnd = false;
    }
  } else if (brain.goal === 'flee' && !threatened) {
    brain.goal = 'idle';
    brain.hiding = false;
    brain.path = [];
    brain.think = Math.min(brain.think, 0.05);
  }
  // A path that runs into fire is dropped.
  if (brain.goal !== 'flee' && brain.path.length && !pathOk(w, p, brain.path, burns, margin)) {
    brain.path = [];
    brain.goal = 'idle';
    brain.layAtEnd = false;
  }
  // Dropping Bombs: it only moves to get out of their way (going anywhere else would only drop more in its path).
  if (p.curse === 'drop' && brain.goal !== 'flee') {
    brain.path = [];
    brain.layAtEnd = false;
  }
  if (brain.think <= 0 && brain.goal !== 'flee') {
    brain.think = THINK[lv] * w.rng.range(0.8, 1.2);
    const plan = p.curse === 'drop' ? null : breathe(w, p, burns, margin, foes, wary()) ?? decide(w, p, burns, wary(), foes, side, avoid);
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
      if (foeIn && clear && !friend) {
        special = true;
        // Not a bomb in the same step: it would be a remote one too, going off under it with the rest.
        brain.layAtEnd = false;
      }
    }
  }
  // Arrived: lay the bomb it came to lay if it can still get away (Easy now and then doesn't check), then it flees.
  // No way out from here after all: it thinks of something else, a moment later.
  // On ice it first comes to a stop (a bomb laid sliding past would be left behind its way out), and neither there nor
  // on a belt (it carries anyone standing still) does it lay one in a step that would take it over into the next cell:
  // the bomb goes down where it is after the step.
  const sliding = onIce(w, p) && Math.hypot(p.mvx, p.mvy) > 0.6;
  if (!brain.path.length && brain.layAtEnd && !sliding && staysPut(w, p)) {
    brain.layAtEnd = false;
    brain.goal = 'idle';
    if (canLayHere(w, p)) {
      // Never a bomb it couldn't get away from, at any level (owner, 2026-12-17: no bot ever blows itself up).
      const out = canFlee(w, p, burns, foes, here, wary());
      if (out) {
        bomb = true;
        // Off along the way out it worked out (Hard: the one that holds against an opponent's bomb).
        brain.path = out.path;
        brain.goal = 'flee';
      }
    }
    brain.think = bomb ? 0.05 : THINK[lv];
  }
  // Laying a bomb, it stands still for that step: the bomb goes on the cell it worked its way out from (moving in the
  // same step could carry it over a cell edge and drop the bomb one cell further on, where there may be no way out).
  if (bomb) return { ...NO_INPUT, bomb, specialDown: special };
  const mv = steer(w, p, brain, burns);
  // Trying to move and getting nowhere (caught on something): it works its way out again from where it is.
  const moved = Math.abs(p.x - (brain.lx ?? p.x)) + Math.abs(p.y - (brain.ly ?? p.y));
  brain.stuck = mv.mx || mv.my ? (moved < 0.004 ? (brain.stuck ?? 0) + dt : 0) : 0;
  brain.lx = p.x;
  brain.ly = p.y;
  if (brain.stuck > 0.25) {
    brain.stuck = 0;
    brain.path = [];
    brain.layAtEnd = false;
    brain.think = Math.min(brain.think, 0);
  }
  return { ...NO_INPUT, ...mv, bomb, specialDown: special };
}

/** Still on the same cell after a step standing still (ice keeps it sliding, a belt carries it: player.ts). */
function staysPut(w: World, p: Player): boolean {
  let vx = onIce(w, p) ? p.mvx : 0;
  let vy = onIce(w, p) ? p.mvy : 0;
  const bd = w.hazards.belt?.dirs[cellOf(w, p)] ?? -1;
  if (bd >= 0 && !onIce(w, p)) {
    vx = DX[bd]! * w.hazards.belt!.speed;
    vy = DY[bd]! * w.hazards.belt!.speed;
  }
  const nx = p.x + vx * STEP * 2;
  const ny = p.y + vy * STEP * 2;
  return Math.round(nx) === Math.round(p.x) && Math.round(ny) === Math.round(p.y);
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

/**
 * Its way out still works: nothing burns on the way while it is there, and the end is still somewhere it can stay
 * when it gets there (a bomb laid since may have taken that away), Dropping Bombs and all. Hiding (nowhere it could
 * stay): the end still gives it a moment there before the fire comes.
 */
function fleeHolds(w: World, p: Player, path: number[], b: Burns, margin: number, hiding = false): boolean {
  const end = path[path.length - 1];
  if (end === undefined || !pathOk(w, p, path, b, margin)) return false;
  const at = entries(w, p, path);
  const time = at[at.length - 1]!.t + crossTime(w, p, end, pace(p)) / 2;
  if (hiding ? nextBurn(b, end, time) < 0.5 : !stayable(b, end, time, margin)) return false;
  return dropRoute(w, p, { path, end, steps: path.length, time, spare: 0 }, b, margin);
}

/** The same along a way from cell `from` (default: where it stands), starting at time t0. */
function pathOkFrom(w: World, p: Player, path: number[], b: Burns, margin: number, from?: number, t0 = 0): boolean {
  const speed = pace(p);
  let c = from ?? cellOf(w, p);
  let t = t0;
  // Already over the edge into the way's first cell (not yet at its middle): that cell is where it is now.
  const ahead = from === undefined && path[0] === c ? path.slice(1) : path;
  let inDir = from === undefined ? slideDir(w, p) : -1;
  for (const [k, n] of ahead.entries()) {
    if (blockedFor(w, p, n)) return false;
    const d = stepDir(w, c, n);
    let enter: number;
    if (k === 0 && from === undefined) {
      const cx = c % w.W;
      const cy = (c - cx) / w.W;
      const dx = (n % w.W) - cx;
      const dy = Math.floor(n / w.W) - cy;
      const along = (p.x - cx) * dx + (p.y - cy) * dy;
      const across = Math.abs((p.x - cx) * dy) + Math.abs((p.y - cy) * dx);
      enter = (Math.max(0, 0.5 - along) + across) * crossTime(w, p, c, speed, d);
    } else enter = t + crossTime(w, p, c, speed, d) / 2;
    enter += iceLoss(w, p, inDir, d, speed);
    inDir = d;
    const half = crossTime(w, p, n, speed, d) / 2;
    if (burnsWhile(b, n, enter, enter + 2 * half, margin) || busyWhile(b, n, enter, enter + 2 * half)) return false;
    t = enter + half;
    c = n;
  }
  return true;
}

/**
 * It goes for air once what it has left is down to twice what the way to a bubble takes, plus this share of a full
 * tank (choice: room for the bombs it may have to get out of the way of on the way there).
 */
const AIR_SPARE = 0.4;

/** An air bubble's cell. */
function airCell(w: World, i: number): boolean {
  return inAirAt(w, i % w.W, Math.floor(i / w.W));
}

/** Out of a bubble with half a tank or less (water): getting out of a blast's way, it makes for one. */
function lowOnAir(w: World, p: Player): boolean {
  const water = w.hazards.water;
  if (!water?.pockets?.length || inAirAt(w, Math.round(p.x), Math.round(p.y))) return false;
  return oxygenOf(w, p) < water.total * 0.5;
}

/**
 * Water (owner, 2026-12-17: bots drowned): once its tank is down to about what the way to the nearest air bubble
 * takes (with time to spare), it goes there, and in one it stays until the tank is nearly full. Null when it has air
 * enough.
 */
function breathe(w: World, p: Player, burns: Burns, margin: number, foes: Player[], wary: Burns): Plan | null {
  const water = w.hazards.water;
  if (!water?.pockets?.length) return null;
  const left = oxygenOf(w, p);
  const brain = p.bot;
  if (inAirAt(w, Math.round(p.x), Math.round(p.y))) {
    if (brain) delete brain.airAt;
    return left < water.total * 0.92 ? { path: [], goal: 'air', lay: false } : null;
  }
  if (left > water.total * 0.8) return null;
  const spare = Math.max(8, water.total * AIR_SPARE);
  const isAir = (i: number) => inAirAt(w, i % w.W, Math.floor(i / w.W));
  // On its way to one (getting out of a blast's way included): the same bubble cell, by whatever way is safe now
  // (bubbles are where everyone goes, and the bombs with them: switching between bubbles and ways it got to none).
  const end = brain?.airAt;
  const same = end !== undefined && isAir(end) ? search(w, p, burns, (i) => i === end, { limit: 60, margin }) : null;
  if (same) return { path: same.path, goal: 'air', lay: false };
  // No safe way to it now: it looks again, every bubble.
  if (brain) delete brain.airAt;
  // A bubble it can stay in with no opponent by it (one waiting there could trap it); else one it can stay in; else
  // one it can get to safely for now (if a blast is coming to it, it gets out of the way there and comes back: that
  // beats going off anywhere else with the air running out).
  const clear = (i: number) => foes.every((q) => Math.abs(Math.round(q.x) - (i % w.W)) + Math.abs(Math.round(q.y) - Math.floor(i / w.W)) > 2);
  const air = search(w, p, burns, (i, _s, t) => isAir(i) && clear(i) && stayable(burns, i, t, margin), { limit: 60, margin }) ??
    search(w, p, burns, (i, _s, t) => isAir(i) && stayable(burns, i, t, margin), { limit: 60, margin }) ??
    search(w, p, burns, (i) => isAir(i), { limit: 60, margin });
  if (air) {
    if (left >= air.time * 2 + spare) return null;
    if (brain) brain.airAt = air.end;
    return { path: air.path, goal: 'air', lay: false };
  }
  const dig = digToAir(w, p, burns, left, spare, foes, wary);
  if (dig) return dig;
  // It needs air and there is no safe way to any for now: it waits for one where it is (rather than going off).
  return left < spare ? { path: [], goal: 'air', lay: false } : null;
}

/** A brick in the way to air costs this much more than a step (s): its bomb's fuse, getting clear, the crumbling. */
const DIG_TIME = 3.2;

/**
 * Bricks between it and every air bubble (owner, 2026-12-17: an arena's bubbles are mostly walled in by them): the
 * way there through the fewest steps, bricks and all; once the air left is down to about what digging along it takes,
 * it blasts the first brick on it, from the cell before it, if it can get clear of its bomb there.
 */
function digToAir(w: World, p: Player, burns: Burns, left: number, spare: number, foes: Player[], wary: Burns): Plan | null {
  if (p.curse === 'nobomb') return null;
  const N = w.W * w.H;
  const here = cellOf(w, p);
  const prev = new Int32Array(N).fill(-1);
  prev[here] = here;
  const q = [here];
  let goal = -1;
  for (let h = 0; h < q.length && goal < 0; h++) {
    const c = q[h]!;
    const cx = c % w.W;
    const cy = (c - cx) / w.W;
    for (let d = 0; d < 4; d++) {
      const n = (cy + DY[d]!) * w.W + cx + DX[d]!;
      if (prev[n] !== -1 || (w.tiles[n] !== Tile.Soft && blockedFor(w, p, n))) continue;
      prev[n] = c;
      if (inAirAt(w, n % w.W, Math.floor(n / w.W))) {
        goal = n;
        break;
      }
      q.push(n);
    }
  }
  if (goal < 0) return null;
  const way: number[] = [];
  for (let k = goal; k !== here; k = prev[k]!) way.unshift(k);
  const bricks = way.filter((c) => w.tiles[c] === Tile.Soft).length;
  if (left > ((way.length * 1.06) / pace(p) + bricks * DIG_TIME) * 1.5 + spare) return null;
  const first = way.findIndex((c) => w.tiles[c] === Tile.Soft);
  if (first < 0) return null;
  // Where to blast it from: a cell on the way before it its flames reach it from (the nearest first), one it can get
  // clear of its bomb from. With no bomb to hand yet, it goes and waits there.
  const brick = way[first]!;
  const before = [here, ...way.slice(0, first)].reverse();
  const reaches = (c: number) => {
    const bx = brick % w.W;
    const by = Math.floor(brick / w.W);
    const cx = c % w.W;
    const cy = Math.floor(c / w.W);
    const row = by === cy;
    if ((!row && bx !== cx) || Math.abs(bx - cx) + Math.abs(by - cy) >= (p.curse === 'tiny' ? 2 : p.load.range)) return false;
    // A straight run of the way from there to the brick: nothing in between to stop the flames.
    return before.slice(0, before.indexOf(c)).every((k) => (row ? Math.floor(k / w.W) === cy : k % w.W === cx));
  };
  const armed = canLayAny(w, p);
  const spot = before.filter(reaches).find((c) => !armed || canFlee(w, p, burns, foes, c, wary));
  if (spot === undefined) return null;
  if (spot === here) return { path: [], goal: 'brick', lay: true };
  const go = search(w, p, burns, (i) => i === spot, { limit: 40, margin: marginOf(w, p) });
  return go ? { path: go.path, goal: 'brick', lay: true } : null;
}

/** What it sets out to do: a way to walk, why, and whether it lays a bomb at its end. */
type Plan = { path: number[]; goal: BotBrain['goal']; lay: boolean };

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
  const margin = marginOf(w, p);
  // Going about its business it keeps off cells someone else's remote bomb reaches (Normal and Hard; fleeing, it may
  // cross them quickly) and off cells next to a cursed cadet.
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
  // Power-ups close by (never the curse).
  const power = search(w, p, burns, (i, _s, t) => now(i, t) && w.pickups.some((pk) => pk.kind === 'power' &&
    Math.round(pk.y) * w.W + Math.round(pk.x) === i && pk.power !== 'curse'), opts);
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
      // The six best placed, each worth more the tighter its blast would trap someone; the best of them it could get
      // away from (the costly way-out check only until one passes).
      const spots = routes.map((r) => ({ r, score: score.get(r.end)! })).sort((a, b) => b.score - a.score).slice(0, 6)
        .map((sp) => ({ r: sp.r, v: sp.score + foes.reduce((m, q) => Math.max(m, trapped(w, p, burns, sp.r.end, q)), 0) * 4 }))
        .sort((a, b) => b.v - a.v);
      const best = spots.find((sp) => flee(sp.r.end));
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
  const slides = onIce(w, p);
  while (brain.path.length) {
    const n = brain.path[0]!;
    const nx = n % w.W;
    const ny = (n - nx) / w.W;
    if (Math.abs(nx - p.x) < near && Math.abs(ny - p.y) < near) {
      brain.path.shift();
      continue;
    }
    // On ice it can't stop dead on the middle of every cell on its way: one it is in counts once it is lined up for
    // the next step (corner sliding takes it round the turn: player.ts).
    const after = brain.path[1];
    if (slides && after !== undefined && Math.round(p.x) === nx && Math.round(p.y) === ny) {
      const d = stepDir(w, n, after);
      if ((d === 1 || d === 3 ? Math.abs(p.y - ny) : Math.abs(p.x - nx)) < 0.3) {
        brain.path.shift();
        continue;
      }
    }
    break;
  }
  const n = brain.path[0];
  const here = cellOf(w, p);
  // Nowhere to go: settle on the middle of its own cell.
  const tx = n === undefined ? here % w.W : n % w.W;
  const ty = n === undefined ? Math.floor(here / w.W) : Math.floor(n / w.W);
  const ice = onIce(w, p) ? w.hazards.ice : null;
  // It waits rather than step into a flame about to come (on ice, looking further ahead: it takes a while to stop).
  const look = 1.2 / speed + (ice ? speed / ice.accel : 0);
  const wait = n !== undefined && n !== here && brain.goal !== 'flee' && burnsWhile(burns, n, 0, look, marginOf(w, p));
  if (ice) {
    // On ice: it steers its slide, and waiting means stopping where it is.
    const goOn = !wait && n !== undefined && brain.path[1] !== undefined && stepDir(w, n, brain.path[1]) === stepDir(w, here, n) && n !== here;
    const mv = steerIce(p, wait ? here % w.W : tx, wait ? Math.floor(here / w.W) : ty, goOn, speed, ice);
    let { mx, my } = mv;
    if (mx === 0 && my === 0) return { dir: null, mx: 0, my: 0 };
    let dir: Dir = Math.abs(mx) >= Math.abs(my) && mx !== 0 ? (mx > 0 ? 1 : 3) : (my > 0 ? 2 : 0);
    if (p.curse === 'reverse') {
      mx = -mx;
      my = -my;
      dir = ((dir + 2) % 4) as Dir;
    }
    return { dir, mx, my };
  }
  if (wait) return { dir: null, mx: 0, my: 0 };
  const dx = tx - p.x;
  const dy = ty - p.y;
  // Into the next cell along one axis, lined up on the other first: no cutting corners, and never pressing into a
  // corner (a bomb, a wall) it can't slide round.
  let mx = 0;
  let my = 0;
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (Math.abs(dy) > dead) my = Math.sign(dy);
    else if (Math.abs(dx) > dead) mx = Math.sign(dx);
  } else if (Math.abs(dx) > dead) mx = Math.sign(dx);
  else if (Math.abs(dy) > dead) my = Math.sign(dy);
  if (mx === 0 && my === 0) return { dir: null, mx: 0, my: 0 };
  let dir: Dir = mx !== 0 ? (mx > 0 ? 1 : 3) : (my > 0 ? 2 : 0);
  if (p.curse === 'reverse') {
    mx = -mx;
    my = -my;
    dir = ((dir + 2) % 4) as Dir;
  }
  return { dir, mx, my };
}

/**
 * Steering on ice (owner: momentum in any direction): of the nine presses, the one that brings its speed closest to
 * the speed it wants: towards the middle of cell (tx, ty), slowing in time to stop there unless its way goes straight
 * on (`goOn`). Pressing against the slide brakes much harder than letting go (player.ts: accel against decel).
 */
function steerIce(p: Player, tx: number, ty: number, goOn: boolean, speed: number, ice: { accel: number; decel: number }): { mx: number; my: number } {
  const brake = ice.accel * 0.7;
  const dx = tx - p.x;
  const dy = ty - p.y;
  const horiz = Math.abs(dx) >= Math.abs(dy);
  const want = (d: number, along: boolean) => (along && goOn ? Math.sign(d) * speed : Math.sign(d) * Math.min(speed, Math.sqrt(2 * brake * Math.abs(d))));
  const vx = want(dx, horiz);
  const vy = want(dy, !horiz);
  let best = { mx: 0, my: 0 };
  let cost = Infinity;
  for (const mx of [-1, 0, 1]) {
    for (const my of [-1, 0, 1]) {
      let nvx = p.mvx;
      let nvy = p.mvy;
      if (mx || my) {
        const len = Math.hypot(mx, my);
        const ddx = (mx / len) * speed - nvx;
        const ddy = (my / len) * speed - nvy;
        const dl = Math.hypot(ddx, ddy);
        const st = ice.accel * STEP;
        if (dl <= st) {
          nvx += ddx;
          nvy += ddy;
        } else {
          nvx += (ddx / dl) * st;
          nvy += (ddy / dl) * st;
        }
      } else {
        const sp = Math.hypot(nvx, nvy);
        const k = sp > 0 ? Math.max(0, sp - ice.decel * STEP) / sp : 0;
        nvx *= k;
        nvy *= k;
      }
      const c = (nvx - vx) ** 2 + (nvy - vy) ** 2;
      if (c < cost - 1e-9) {
        cost = c;
        best = { mx, my };
      }
    }
  }
  return best;
}
