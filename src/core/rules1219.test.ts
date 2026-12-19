// Owner's round of 2026-12-19: rules that hold across every level.
import { describe, expect, it } from 'vitest';
import { PHANTOM_FREE, TWO_GATES } from './gen';
import { levelType } from './levels';
import { defaultProgress, loadoutOf } from './progress';
import { createLevel } from './sim';
import { LEVEL_COUNT, Tile } from './types';

const load = loadoutOf(defaultProgress());

describe('every campaign level (owner, 2026-12-19)', () => {
  it('no phantom (purple bot) starts in the first quarter of its level', () => {
    let phantoms = 0;
    for (let l = 1; l <= LEVEL_COUNT; l++) {
      const w = createLevel(l, load);
      for (const r of w.robots) {
        if (r.kind !== 'phantom') continue;
        phantoms++;
        expect(r.x, `level ${l}`).toBeGreaterThanOrEqual(Math.floor(w.W * PHANTOM_FREE));
      }
    }
    expect(phantoms).toBeGreaterThan(20);
  }, 120000);

  it('never two full-height lines to cross before level 111: laser and quantum gates, sludge moats, rifts, black ice strips', () => {
    expect(TWO_GATES).toBe(111);
    const lines = (l: number): number => {
      const w = createLevel(l, load);
      const t = levelType(l);
      let n = 0;
      for (let x = 1; x < w.W - 1; x++) {
        let full = true;
        for (let y = 2; y < w.H - 2 && full; y++) {
          const i = y * w.W + x;
          if (t === 'laser') full = !!w.hazards.beamCells?.[i];
          else if (t === 'quantum') full = w.tiles[i] === Tile.Quantum;
          else if (t === 'toxic') full = !!w.hazards.toxic?.[i];
          else if (t === 'teleport') full = w.tiles[i] === Tile.Hard;
          else if (t === 'ice') full = !!w.hazards.blackIce?.[i];
          else full = false;
        }
        if (full) n++;
      }
      return n;
    };
    const kinds = ['laser', 'quantum', 'toxic', 'teleport', 'ice'];
    let checked = 0;
    for (let l = 50; l <= LEVEL_COUNT; l++) {
      if (!kinds.includes(levelType(l))) continue;
      const n = lines(l);
      if (l < TWO_GATES) expect(n, `level ${l} (${levelType(l)})`).toBeLessThanOrEqual(1);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
    // From 111 the second one comes (at least on some level of each kind that has them).
    const late = Array.from({ length: LEVEL_COUNT - TWO_GATES + 1 }, (_, k) => TWO_GATES + k).filter((l) => levelType(l) === 'laser');
    expect(late.some((l) => lines(l) >= 2)).toBe(true);
  }, 120000);
});
