import { describe, expect, it } from 'vitest';
import type { Look } from '../../core/skins';
import { flameColor } from './flameColor';

const wear = (flame: Look['flame'], goldOverFlame = false) => ({ flame, goldOverFlame });
const blast = { owner: 'player' as const, golden: false };

describe("an echo's flames (owner, 2026-12-29: they copy the flame colour worn)", () => {
  it('burn in the colour worn, a golden bomb\'s too', () => {
    for (const col of ['red', 'blue', 'purple', 'black'] as const) {
      for (const golden of [false, true]) for (const over of [false, true]) expect(flameColor({ ...blast, golden, echo: true }, wear(col, over))).toBe(col);
    }
  });
  it('stay blue with the usual flames', () => {
    for (const golden of [false, true]) expect(flameColor({ ...blast, golden, echo: true }, wear('fire'))).toBe('echo');
    expect(flameColor({ ...blast, echo: true }, undefined)).toBe('echo');
  });
  it('leave every other blast as it was', () => {
    expect(flameColor(blast, wear('red'))).toBe('red');
    expect(flameColor(blast, wear('fire'))).toBe('fire');
    expect(flameColor({ ...blast, golden: true }, wear('fire'))).toBe('gold');
    expect(flameColor({ ...blast, golden: true }, wear('red'))).toBe('red');
    expect(flameColor({ ...blast, golden: true }, wear('red', true))).toBe('gold');
    expect(flameColor({ owner: 'boss', golden: false }, null)).toBe('boss');
    expect(flameColor({ owner: 'boss', golden: false, tone: 'sun' }, null)).toBe('gold');
    expect(flameColor({ owner: 'boss', golden: false, tone: 'void' }, null)).toBe('black');
  });
});
