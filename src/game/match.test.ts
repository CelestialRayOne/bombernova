import { describe, expect, it } from 'vitest';
import { defaultBattle } from '../core/modes';
import { battleColors, newMatch } from './match';

describe('Battle matches: suits (owner, 2026-12-17)', () => {
  it('the suit you bought comes before the setup slot whose colour it is; that seat takes the first colour free', () => {
    const b = defaultBattle();
    expect(battleColors(b, null)).toEqual([0, 1, 2, 3]);
    // Red worn: the bot in slot 3 (red) takes blue.
    expect(battleColors(b, 2)).toEqual([2, 1, 0, 3]);
    expect(newMatch(b, null, 7, 2).seats.map((s) => s.color)).toEqual([2, 1, 0, 3]);
    // Empty slots don't count: the seats are the slots in use, in order.
    b.slots[2] = { ...b.slots[2]!, kind: 'empty' };
    b.slots[5] = { ...b.slots[5]!, kind: 'bot' };
    expect(battleColors(b, 5)).toEqual([5, 1, 3, 0]);
  });
});
