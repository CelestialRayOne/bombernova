import { describe, expect, it } from 'vitest';
import { type GamepadLike, PAD, padMove, padNavDir, readPads } from './pad';

function pad(held: (keyof typeof PAD)[] = [], axes: number[] = [0, 0, 0, 0], extra: Partial<Record<keyof typeof PAD, number>> = {}): GamepadLike {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const b of held) buttons[PAD[b]] = { pressed: true, value: 1 };
  for (const [b, v] of Object.entries(extra)) buttons[PAD[b as keyof typeof PAD]] = { pressed: v > 0.1, value: v };
  return { connected: true, mapping: 'standard', buttons, axes };
}

describe('controllers (owner: full controller support)', () => {
  it('any connected controller counts, the stick has a dead zone, triggers count once pulled far enough', () => {
    const p = readPads([null, pad(['A']), pad([], [0.2, -0.1]), { ...pad(['B']), connected: false }]);
    expect([...p.held]).toEqual(['A']);
    expect(p.connected).toBe(2);
    expect(p.x).toBe(0);
    expect(p.y).toBe(0);
    expect(readPads([pad([], undefined, { RT: 0.3 })]).held.has('RT')).toBe(false);
    expect(readPads([pad([], undefined, { RT: 0.6 })]).held.has('RT')).toBe(true);
  });

  it('moves in 8 directions like the keyboard: the D-pad as pressed, the stick in eight equal slices', () => {
    expect(padMove(readPads([pad(['UP', 'RIGHT'])]))).toMatchObject({ mx: 1, my: -1 });
    // Pushed right and a little down (20°): straight right.
    expect(padMove(readPads([pad([], [Math.cos(0.35), Math.sin(0.35)])]))).toEqual({ mx: 1, my: 0, dir: 1 });
    // Halfway between right and down: the diagonal.
    expect(padMove(readPads([pad([], [0.7, 0.7])]))).toMatchObject({ mx: 1, my: 1 });
    // Up and a little left: up.
    expect(padMove(readPads([pad([], [-0.2, -0.9])]))).toEqual({ mx: 0, my: -1, dir: 0 });
    expect(padMove(readPads([pad([], [0.1, 0.1])]))).toBe(null);
    // The D-pad wins over the stick.
    expect(padMove(readPads([pad(['LEFT'], [0.9, 0])]))).toMatchObject({ mx: -1, my: 0, dir: 3 });
  });

  it('steers menus with the D-pad or a firm push of the stick', () => {
    expect(padNavDir(readPads([pad(['DOWN'])]))).toBe('down');
    expect(padNavDir(readPads([pad([], [0.4, 0])]))).toBe(null);
    expect(padNavDir(readPads([pad([], [0.8, 0.3])]))).toBe('right');
    expect(padNavDir(readPads([pad([], [-0.3, -0.9])]))).toBe('up');
  });
});
