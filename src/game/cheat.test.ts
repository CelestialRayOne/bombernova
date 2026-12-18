import { describe, expect, it, vi } from 'vitest';
import { bracketWatcher } from './cheat';

describe('the testing brackets typed on the main menu (owner, 2026-12-18)', () => {
  it('the code: MAX and the number, top-row or keypad digits; MAX100 is not taken for MAX10; Enter is at once', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    const on = bracketWatcher(() => true, (n) => got.push(n), 900);
    const type = (codes: string[]) => codes.forEach((code) => on({ code, repeat: false } as KeyboardEvent));
    type(['KeyM', 'KeyA', 'KeyX', 'Digit1', 'Digit0']);
    vi.advanceTimersByTime(300);
    type(['Numpad0']);
    vi.advanceTimersByTime(1000);
    expect(got).toEqual([100]);
    type(['KeyM', 'KeyA', 'KeyX', 'Digit2', 'Digit0', 'Enter']);
    expect(got).toEqual([100, 20]);
    type(['KeyM', 'KeyA', 'KeyX', 'KeyO', 'KeyU', 'KeyT']);
    vi.advanceTimersByTime(2000);
    expect(got).toEqual([100, 20]);
    vi.useRealTimers();
  });
});
