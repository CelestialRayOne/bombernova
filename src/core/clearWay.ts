// The way to the portal once every robot is gone (owner, 2026-12-29): nobody should have to walk through a laser or
// sludge on their last hit points to finish a level that is won. While the portal is open, a cadet who can't reach it
// without being hurt has what is in the way switched off, and nothing else (owner: the rest stays, or the void bots of a
// broken cursed portal would get easy). Once the portal breaks, nothing more goes.
//
// Choices: bricks count as a way (there is a bomb for them), found or not the portal counts from the moment it opens, and
// it is looked at again every half second, since a cadet may walk back across a beam while looking for the portal. What
// goes: a beam crossed goes out whole (half a beam would look like it still hurts), sludge opens three cells wide. Things
// that come and go by themselves (trains, quantum walls, a boss's fire and goo) stay: they can be waited out.
import { DX, DY, Tile } from './types';
import type { World } from './world';

const LOOK_EVERY = 0.5;

const solid = (t: number): boolean => t === Tile.Hard || t === Tile.Border || t === Tile.Emitter;

/**
 * The cells that hurt on the way from cell `from` to `to` that crosses the fewest of them (the shortest such way): empty
 * if there is one without, null if there is no way at all.
 */
export function hurtsOnWay(w: World, from: number, to: number): number[] | null {
  const { toxic, beamCells } = w.hazards;
  const prev = new Int32Array(w.W * w.H).fill(-2);
  // Cells to look at by how many steps away they are; those that hurt wait until every way without another is tried.
  let steps: [cell: number, by: number][][] = [[[from, -1]]];
  while (steps.length) {
    const later: typeof steps = [];
    for (let d = 0; d < steps.length; d++) {
      for (const [i, by] of steps[d] ?? []) {
        if (prev[i] !== -2) continue;
        prev[i] = by;
        if (i === to) {
          const out: number[] = [];
          for (let c = by; c >= 0 && c !== from; c = prev[c]!) if (toxic?.[c] || beamCells?.[c]) out.push(c);
          return out;
        }
        const x = i % w.W;
        const y = (i - x) / w.W;
        for (let k = 0; k < 4; k++) {
          const nx = x + DX[k]!;
          const ny = y + DY[k]!;
          if (nx < 0 || ny < 0 || nx >= w.W || ny >= w.H) continue;
          const n = ny * w.W + nx;
          if (prev[n] !== -2 || solid(w.tiles[n]!)) continue;
          ((toxic?.[n] || beamCells?.[n] ? later : steps)[d + 1] ??= []).push([n, i]);
        }
      }
    }
    steps = later;
  }
  return null;
}

/** Switches off the beams through `cells` and dries the sludge on and beside them. */
function switchOff(w: World, cells: readonly number[]): void {
  const h = w.hazards;
  const gone = new Set<number>();
  if (h.beamCells) {
    const cut = new Set(cells);
    const on = new Uint8Array(w.W * w.H);
    const stay = h.beams.filter((b) => {
      const run: number[] = [];
      const dx = Math.sign(b.x1 - b.x0);
      const dy = Math.sign(b.y1 - b.y0);
      for (let x = b.x0 + dx, y = b.y0 + dy; x !== b.x1 || y !== b.y1; x += dx, y += dy) run.push(y * w.W + x);
      const off = run.some((i) => cut.has(i));
      for (const i of run) if (off) gone.add(i); else on[i] = 1;
      return !off;
    });
    if (stay.length < h.beams.length) {
      h.beams = stay;
      h.beamCells = on;
    }
  }
  if (h.toxic) {
    const t = new Uint8Array(h.toxic);
    for (const i of cells) {
      if (!h.toxic[i]) continue;
      for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
        const n = i + dy * w.W + dx;
        if (!t[n]) continue;
        t[n] = 0;
        gone.add(n);
      }
    }
    h.toxic = t;
  }
  if (gone.size) w.events.push({ e: 'clearWay', cells: [...gone] });
}

/** While the portal is open: whoever can't reach it unhurt has the way opened. */
export function updateClearWay(w: World): void {
  const po = w.portal;
  if (!po.open || w.curse?.broken || (!w.hazards.toxic && !w.hazards.beamCells)) return;
  const first = po.lookAt === undefined;
  if (!first && w.time < po.lookAt!) return;
  po.lookAt = w.time + LOOK_EVERY;
  for (const p of w.players) {
    if (p.dead || p.won) continue;
    const from = Math.round(p.y) * w.W + Math.round(p.x);
    // Later on, one wading somewhere by choice doesn't dry the pool ahead of them.
    if (!first && (w.hazards.toxic?.[from] || w.hazards.beamCells?.[from])) continue;
    const cells = hurtsOnWay(w, from, po.y * w.W + po.x);
    if (cells?.length) switchOff(w, cells);
  }
}
