import { describe, expect, it } from 'vitest';
import { clockOf, dayOf, formatGold, formatScore } from './format';

describe('number formats', () => {
  it('scraps: whole below 10,000, then K, M and B without trailing zeros, never 1000 of a unit', () => {
    expect([0, 950, 9_999].map(formatGold)).toEqual(['0', '950', '9999']);
    expect([10_000, 12_000, 12_500, 99_940].map(formatGold)).toEqual(['10K', '12K', '12.5K', '99.9K']);
    // The prices in Cosmetics (owner, 2026-12-17).
    expect([77_000, 170_000, 360_000, 770_000, 1_700_000, 3_600_000, 7_700_000].map(formatGold))
      .toEqual(['77K', '170K', '360K', '770K', '1.7M', '3.6M', '7.7M']);
    expect([999_400, 999_999, 1_000_000, 1_234_567, 12_000_000, 270_000_000].map(formatGold))
      .toEqual(['999K', '1M', '1M', '1.23M', '12M', '270M']);
    expect([999_600_000, 1e9, 2.5e9, 12e9, 345e9].map(formatGold)).toEqual(['1B', '1B', '2.5B', '12B', '345B']);
  });

  it("scores in full, the thousands set apart with commas; the scoreboards' dates", () => {
    expect([0, 7, 999, 1000, 12_345, 1_234_567, 98_765_432.4].map(formatScore)).toEqual(['0', '7', '999', '1,000', '12,345', '1,234,567', '98,765,432']);
    expect(dayOf(new Date(2026, 11, 7, 23, 59))).toBe('2026-12-07');
  });

  it('times: m:ss, and h:mm:ss past an hour', () => {
    expect([0, 59.9, 61, 3599, 3600, 3725].map(clockOf)).toEqual(['0:00', '0:59', '1:01', '59:59', '1:00:00', '1:02:05']);
  });
});
