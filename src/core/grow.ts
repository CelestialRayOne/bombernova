// Escalating hazards grow the arena too (owner, 2026-12-18: "extra train tracks do not spawn", nor black ice, nor more
// quantum walls). As the type's hazards climb the campaign's levels (escalate.ts), the arena gains what those levels
// have more of: black ice patches, quantum walls, laser beams, teleport pads, toxic pools and train tracks, by the
// generator's own numbers (gen.ts). The full-height gates, rifts and moats of level 50+ stay out (a choice made with
// the arenas: nothing walls an arena in two), and so do the belts' later layouts (they would have to clear the maze).
// One thing at a time: it shows a warning for GROW_WARN seconds, lands, and the next one is planned GROW_GAP seconds
// later. Everything is in the World (rollback-safe); the view draws it from there.
import { breakBrick } from './bombs';
import {
  blackIceMax, blackIcePatches, laserBeams, padPairs, quantumShare, toxicMax, toxicPools, trainTracks,
} from './gen';
import { typeIntensity } from './levels';
import { Tile } from './types';
import type { Growth, GrowKind, World } from './world';

/** Seconds a new feature shows its warning before it lands (choice). */
export const GROW_WARN = 2;
/** Seconds after one lands before the next is planned (choice). */
export const GROW_GAP = 3;
/** Seconds before planning again after nothing could be planned. */
const GROW_RETRY = 1;
/** Quantum walls turned at once, at most (choice). */
const QUANTUM_BATCH = 4;

const N4 = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

/** Adds what the hazards' level `lv` has more of than the arena's starting level `from` (Escalating, every step). */
export function growHazards(w: World, from: number): void {
  const g = (w.hazards.growth ??= []);
  landGrowth(w);
  if (g.some((it) => !it.done)) return;
  // Not once the walls close in (Battle's sudden death).
  if (w.battle && w.time >= w.battle.sdAt) return;
  const last = g[g.length - 1];
  if (last && w.time < last.at + GROW_GAP) return;
  if (w.time < (w.hazards.growWait ?? 0)) return;
  const next = plan(w, from);
  if (!next) {
    // Nothing needed or nowhere to put it now: look again in a second (planning scans the arena).
    w.hazards.growWait = w.time + GROW_RETRY;
    return;
  }
  g.push(next);
  const c = next.cells[Math.floor(next.cells.length / 2)]!;
  w.events.push({ e: 'grow', kind: next.kind, x: c % w.W, y: Math.floor(c / w.W), warn: true });
}

/**
 * Lands whatever is due of what's on its way (growHazards; bosses add their own too: Prism's cage, the Locomotor's
 * tracks). Something that can no longer land is dropped.
 */
export function landGrowth(w: World): void {
  const g = w.hazards.growth;
  if (!g) return;
  for (let k = 0; k < g.length; k++) {
    const it = g[k]!;
    if (it.done || w.time < it.at) continue;
    if (land(w, it)) it.done = true;
    else g.splice(k--, 1);
  }
}

/**
 * Seconds until a feature on its way makes cell i deadly (a laser beam, toxic sludge; `beamsOnly`: a beam, which sets
 * off a bomb in it); Infinity when none will.
 */
export function deadlyIn(w: World, i: number, beamsOnly = false): number {
  for (const it of w.hazards.growth ?? []) {
    if (it.done || (it.kind !== 'beam' && (beamsOnly || it.kind !== 'toxic'))) continue;
    // A beam's first and last cells become its emitters.
    const cells = it.kind === 'beam' ? it.cells.slice(1, -1) : it.cells;
    if (cells.includes(i)) return Math.max(0, it.at - w.time);
  }
  return Infinity;
}

// ---- Planning ----

interface Ctx {
  w: World;
  lv: number;
  from: number;
  I: number;
  I0: number;
  count: (kind: GrowKind) => number;
  interior: (i: number) => boolean;
  /** A cell already holding a feature (or on a track row, or a portal's). */
  featured: (i: number) => boolean;
  nearCadet: (i: number, d: number) => boolean;
  dist: (a: number, b: number) => number;
}

function context(w: World, from: number): Ctx {
  const lv = w.hazardLevel ?? from;
  const type = w.info.type;
  const hz = w.hazards;
  const W = w.W;
  const tracks = new Set(hz.trains?.tracks.map((t) => t.row) ?? []);
  const portals = new Set((w.survival?.portals ?? []).map((p) => p.y * W + p.x));
  const pads = new Set(hz.pads.map((p) => p.y * W + p.x));
  const cadets = w.players.filter((p) => !p.dead).map((p) => [Math.round(p.x), Math.round(p.y)] as const);
  return {
    w, lv, from, I: typeIntensity(lv, type), I0: typeIntensity(from, type),
    count: (kind) => (hz.growth ?? []).filter((it) => it.kind === kind).length,
    interior: (i) => {
      const x = i % W;
      const y = (i - x) / W;
      return x > 0 && y > 0 && x < W - 1 && y < w.H - 1;
    },
    featured: (i) => !!(hz.toxic?.[i] || hz.beamCells?.[i] || hz.blackIce?.[i]) || (hz.belt?.dirs[i] ?? -1) >= 0 ||
      pads.has(i) || portals.has(i) || tracks.has(Math.floor(i / W)),
    nearCadet: (i, d) => cadets.some(([x, y]) => Math.abs(x - (i % W)) + Math.abs(y - Math.floor(i / W)) <= d),
    dist: (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(Math.floor(a / W) - Math.floor(b / W)),
  };
}

function plan(w: World, from: number): Growth | null {
  const c = context(w, from);
  const cells = ((): { kind: GrowKind; cells: number[]; row?: number } | null => {
    switch (w.info.type) {
      case 'ice': return planBlackIce(c);
      case 'quantum': return planQuantum(c);
      case 'laser': return planBeam(c);
      case 'teleport': return planPads(c);
      case 'toxic': return planToxic(c);
      case 'train': return planTrack(c);
      default: return null;
    }
  })();
  if (!cells || !cells.cells.length) return null;
  return { ...cells, from: w.time, at: w.time + GROW_WARN, done: false };
}

const floor = (w: World, i: number) => w.tiles[i] === Tile.Floor;
const bombOn = (w: World, i: number) => w.bombs.some((b) => Math.round(b.y) * w.W + Math.round(b.x) === i);
const pickupOn = (w: World, i: number) => w.pickups.some((p) => Math.round(p.y) * w.W + Math.round(p.x) === i);

/** A blob of up to `size` cells grown from `seed` over cells that pass `ok` (the generator's way). */
function blob(w: World, seed: number, size: number, ok: (i: number) => boolean, still?: (cells: number[]) => boolean): number[] {
  const out = [seed];
  const inside = new Set(out);
  for (let t = 0; t < size * 6 && out.length < size; t++) {
    const c = w.rng.pick(out);
    const [dx, dy] = N4[w.rng.int(0, 3)]!;
    const n = c + dy * w.W + dx;
    if (inside.has(n) || !ok(n)) continue;
    out.push(n);
    if (still && !still(out)) {
      out.pop();
      continue;
    }
    inside.add(n);
  }
  return out;
}

function planBlackIce(c: Ctx): { kind: GrowKind; cells: number[] } | null {
  const { w } = c;
  if (blackIcePatches(c.lv, w.W) - blackIcePatches(c.from, w.W) - c.count('blackIce') <= 0) return null;
  // On open floor or under a brick (it shows once the brick is gone), not right by a cadet.
  const ok = (i: number) => c.interior(i) && (floor(w, i) || w.tiles[i] === Tile.Soft) && !c.featured(i) && !c.nearCadet(i, 1);
  const cand: number[] = [];
  for (let i = 0; i < w.tiles.length; i++) if (ok(i)) cand.push(i);
  // It starts on open floor, so it is seen arriving (it may spread under bricks).
  const seeds = cand.filter((i) => floor(w, i));
  if (!seeds.length) return null;
  return { kind: 'blackIce', cells: blob(w, w.rng.pick(seeds), w.rng.int(3, blackIceMax(c.lv)), ok) };
}

function planQuantum(c: Ctx): { kind: GrowKind; cells: number[] } | null {
  const { w } = c;
  const q = w.hazards.quantum;
  if (!q || !q.groups.length) return null;
  const open = (i: number) => {
    const t = w.tiles[i];
    return t !== Tile.Hard && t !== Tile.Border && t !== Tile.Emitter;
  };
  // Steel that touches open ground (one walled in all round would leave an empty pocket when it switches off).
  const steel: number[] = [];
  let quantum = 0;
  for (let i = 0; i < w.tiles.length; i++) {
    if (!c.interior(i)) continue;
    if (w.tiles[i] === Tile.Quantum && (q.group[i] ?? -1) >= 0) quantum++;
    else if (w.tiles[i] === Tile.Hard && N4.some(([dx, dy]) => open(i + dy * w.W + dx))) steel.push(i);
  }
  const need = Math.round(quantumShare(c.I) * (steel.length + quantum)) - quantum;
  if (need <= 0 || !steel.length) return null;
  // Spread over the arena: no two of one batch side by side.
  const pick: number[] = [];
  for (const i of w.rng.shuffle(steel)) {
    if (pick.length >= Math.min(need, QUANTUM_BATCH)) break;
    if (pick.every((j) => c.dist(i, j) > 2)) pick.push(i);
  }
  return { kind: 'quantum', cells: pick };
}

/**
 * The separate areas of open ground (bricks count as open: they break) walking never over deadly ground (sludge,
 * beams) or the `extra` cells.
 */
export function regions(w: World, extra: ReadonlySet<number> = new Set()): number {
  const hz = w.hazards;
  const walk = (i: number) => {
    const t = w.tiles[i];
    return t !== Tile.Hard && t !== Tile.Border && t !== Tile.Emitter && !hz.toxic?.[i] && !hz.beamCells?.[i] && !extra.has(i);
  };
  const seen = new Uint8Array(w.tiles.length);
  let n = 0;
  for (let s = 0; s < w.tiles.length; s++) {
    if (seen[s] || !walk(s)) continue;
    n++;
    seen[s] = 1;
    const queue = [s];
    for (let h = 0; h < queue.length; h++) {
      const k = queue[h]!;
      for (const [dx, dy] of N4) {
        const m = k + dy * w.W + dx;
        if (seen[m] || !walk(m)) continue;
        seen[m] = 1;
        queue.push(m);
      }
    }
  }
  return n;
}

/** `extra` cut no area of the arena in two (the never-in-the-way rule; areas cut off already stay as they are). */
function staysConnected(w: World, extra: ReadonlySet<number>, before = regions(w)): boolean {
  return regions(w, extra) <= before;
}

function planBeam(c: Ctx): { kind: GrowKind; cells: number[] } | null {
  const { w } = c;
  if (laserBeams(c.I, w.W) - laserBeams(c.I0, w.W) - c.count('beam') <= 0) return null;
  const steel = (x: number, y: number) => x > 0 && y > 0 && x < w.W - 1 && y < w.H - 1 && w.tiles[y * w.W + x] === Tile.Hard;
  // Between two steel walls, with no bomb or cadet on it (the generator's spans: 3 to 12 cells across, 3 or more
  // down). Over bricks too (choice: an arena is mostly bricks): the beam burns through them as it comes on.
  const ok = (x: number, y: number) => {
    const i = y * w.W + x;
    return c.interior(i) && (floor(w, i) || w.tiles[i] === Tile.Soft) && !c.featured(i) && !bombOn(w, i) && !c.nearCadet(i, 0);
  };
  const spans: number[][] = [];
  for (const horiz of [true, false]) {
    const outer = horiz ? w.H : w.W;
    const inner = horiz ? w.W : w.H;
    const at = (a: number, b: number) => (horiz ? [b, a] : [a, b]) as [number, number];
    for (let a = 1; a < outer - 1; a++) {
      let b = 1;
      while (b < inner - 1) {
        if (!steel(...at(a, b))) {
          b++;
          continue;
        }
        let e = b + 1;
        while (e < inner - 1 && ok(...at(a, e))) e++;
        const n = e - b - 1;
        if (n >= 3 && (!horiz || n <= 12) && steel(...at(a, e))) {
          const cells: number[] = [];
          for (let k = b; k <= e; k++) {
            const [x, y] = at(a, k);
            cells.push(y * w.W + x);
          }
          spans.push(cells);
        }
        b = e;
      }
    }
  }
  const before = regions(w);
  for (const s of w.rng.shuffle(spans)) if (staysConnected(w, new Set(s.slice(1, -1)), before)) return { kind: 'beam', cells: s };
  return null;
}

function planPads(c: Ctx): { kind: GrowKind; cells: number[] } | null {
  const { w } = c;
  if (padPairs(c.I, w.W) - padPairs(c.I0, w.W) - c.count('pads') <= 0) return null;
  const pads = w.hazards.pads.map((p) => p.y * w.W + p.x);
  const ok = (i: number) => c.interior(i) && floor(w, i) && !c.featured(i) && !bombOn(w, i) && !pickupOn(w, i) &&
    !c.nearCadet(i, 1) && pads.every((p) => c.dist(p, i) > 3);
  const cand: number[] = [];
  for (let i = 0; i < w.tiles.length; i++) if (ok(i)) cand.push(i);
  const far = Math.max(6, Math.floor(w.W / 4));
  for (const a of w.rng.shuffle(cand)) {
    const b = cand.find((k) => Math.abs((k % w.W) - (a % w.W)) >= far && c.dist(a, k) > 3);
    if (b !== undefined) return { kind: 'pads', cells: [a, b] };
  }
  return null;
}

function planToxic(c: Ctx): { kind: GrowKind; cells: number[] } | null {
  const { w } = c;
  if (toxicPools(c.I, w.W) - toxicPools(c.I0, w.W) - c.count('toxic') <= 0) return null;
  // Under bricks too (choice, as black ice: an arena is mostly bricks; it shows once they are gone).
  // Not touching another pool either: each one its own.
  const ok = (i: number) => c.interior(i) && (floor(w, i) || w.tiles[i] === Tile.Soft) && !c.featured(i) && !c.nearCadet(i, 2) &&
    !N4.some(([dx, dy]) => w.hazards.toxic?.[i + dy * w.W + dx]);
  const cand: number[] = [];
  for (let i = 0; i < w.tiles.length; i++) if (ok(i)) cand.push(i);
  // Never in the way (the generator's rule): every open cell stays reachable without wading.
  const before = regions(w);
  const still = (cells: number[]) => staysConnected(w, new Set(cells), before);
  for (const seed of w.rng.shuffle(cand).slice(0, 6)) {
    if (!still([seed])) continue;
    const cells = blob(w, seed, w.rng.int(4, toxicMax(c.I)), ok, still);
    if (cells.length >= 3) return { kind: 'toxic', cells };
  }
  return null;
}

function planTrack(c: Ctx): { kind: GrowKind; cells: number[]; row: number } | null {
  const { w } = c;
  const tr = w.hazards.trains;
  // (Landed ones are on tr.tracks already, and nothing is planned while one is on its way.)
  if (!tr || tr.tracks.length >= trainTracks(c.lv, c.I)) return null;
  const portals = (w.survival?.portals ?? []).map((p) => p.y);
  // Choice: the bottom row (where the campaign's third track runs), then the top row; never a row with a portal.
  const row = [w.H - 2, 1].find((r) => !tr.tracks.some((t) => t.row === r) && !portals.includes(r));
  if (row === undefined) return null;
  const cells: number[] = [];
  for (let x = 1; x < w.W - 1; x++) cells.push(row * w.W + x);
  return { kind: 'track', cells, row };
}

// ---- Landing ----

/** Puts a planned feature into the arena; false when it no longer fits (it is dropped and planned again). */
function land(w: World, it: Growth): boolean {
  const hz = w.hazards;
  const N = w.tiles.length;
  const c = it.cells[Math.floor(it.cells.length / 2)]!;
  const said = () => w.events.push({ e: 'grow', kind: it.kind, x: c % w.W, y: Math.floor(c / w.W), warn: false });
  switch (it.kind) {
    case 'blackIce': {
      const bi = (hz.blackIce ??= new Uint8Array(N));
      for (const i of it.cells) bi[i] = 1;
      break;
    }
    case 'quantum': {
      const q = hz.quantum;
      if (!q) return false;
      const cells = it.cells.filter((i) => w.tiles[i] === Tile.Hard);
      if (!cells.length) return false;
      it.cells = cells;
      for (const i of cells) {
        const x = i % w.W;
        const g = (Math.floor(x / 5) + (i - x) / w.W) % q.groups.length;
        w.tiles[i] = Tile.Quantum;
        q.group[i] = g;
        w.qSolid[i] = q.groups[g]!.solid ? 1 : 0;
      }
      break;
    }
    case 'beam': {
      const ends = [it.cells[0]!, it.cells[it.cells.length - 1]!];
      const span = it.cells.slice(1, -1);
      // An end may already be an emitter (Prism's cage: two beams share each corner).
      if (ends.some((i) => w.tiles[i] !== Tile.Hard && w.tiles[i] !== Tile.Emitter) || span.some((i) => w.tiles[i] !== Tile.Floor && w.tiles[i] !== Tile.Soft)) return false;
      for (const i of span) if (w.tiles[i] === Tile.Soft) breakBrick(w, i % w.W, Math.floor(i / w.W));
      for (const i of ends) w.tiles[i] = Tile.Emitter;
      const cells = (hz.beamCells ??= new Uint8Array(N));
      for (const i of span) cells[i] = 1;
      hz.beams = [...hz.beams, { x0: ends[0]! % w.W, y0: Math.floor(ends[0]! / w.W), x1: ends[1]! % w.W, y1: Math.floor(ends[1]! / w.W) }];
      break;
    }
    case 'pads': {
      if (it.cells.some((i) => w.tiles[i] !== Tile.Floor)) return false;
      const id = hz.pads.reduce((m, p) => Math.max(m, p.id), -1) + 1;
      const pair = hz.pads.reduce((m, p) => Math.max(m, p.pair), -1) + 1;
      const [a, b] = it.cells as [number, number];
      // A new array, so anything that keyed on the old one (bots.ts padAt) sees the change.
      hz.pads = [
        ...hz.pads,
        { id, x: a % w.W, y: Math.floor(a / w.W), pair, partner: id + 1 },
        { id: id + 1, x: b % w.W, y: Math.floor(b / w.W), pair, partner: id },
      ];
      break;
    }
    case 'toxic': {
      const cells = it.cells.filter((i) => w.tiles[i] === Tile.Floor || w.tiles[i] === Tile.Soft);
      if (!cells.length) return false;
      it.cells = cells;
      const t = (hz.toxic ??= new Uint8Array(N));
      for (const i of cells) t[i] = 1;
      break;
    }
    case 'track': {
      const tr = hz.trains;
      if (!tr || it.row === undefined) return false;
      // The rails are laid across the whole row: its bricks break (dropping what they held) and its steel goes.
      for (const i of it.cells) {
        const t = w.tiles[i];
        if (t === Tile.Soft) breakBrick(w, i % w.W, Math.floor(i / w.W));
        else if (t === Tile.Hard || t === Tile.Quantum) {
          w.tiles[i] = Tile.Floor;
          w.qSolid[i] = 0;
          if (hz.quantum) hz.quantum.group[i] = -1;
        }
      }
      // The first train comes a while after its warning (choice: like a round's first ones, 5 s).
      tr.tracks = [...tr.tracks, { row: it.row, next: 5 }];
      break;
    }
  }
  said();
  return true;
}
