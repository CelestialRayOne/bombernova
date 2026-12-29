import { describe, expect, it } from 'vitest';
import { padPairs } from '../../core/gen';
import { defaultProgress, loadoutOf } from '../../core/progress';
import { createLevel } from '../../core/sim';
import { LEVEL_COUNT } from '../../core/types';
import type { RGB } from './paint';
import { PAD_COLORS } from './themes';

/** How different two colours look (CIE Lab distance; around 2 can just be told apart). */
function apart(a: RGB, b: RGB): number {
  const lab = (c: RGB) => {
    const [r, g, bl] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * bl) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * bl);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * bl) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const p = lab(a);
  const q = lab(b);
  return Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
}

describe('teleport colours (owner, 2026-12-29: each pair its own)', () => {
  it('no two alike', () => {
    PAD_COLORS.forEach((a, i) => PAD_COLORS.slice(i + 1).forEach((b) => expect(apart(a, b)).toBeGreaterThan(25)));
  });

  it('enough for every level, with the pairs that grow into it too', () => {
    let most = 0;
    for (let l = 1; l <= LEVEL_COUNT; l++) {
      for (const p of createLevel(l, loadoutOf(defaultProgress())).hazards.pads) most = Math.max(most, p.pair + 1);
    }
    expect(most).toBeGreaterThan(1);
    expect(most + padPairs(1, 31) - padPairs(0, 31)).toBeLessThanOrEqual(PAD_COLORS.length);
  }, 60_000);
});
