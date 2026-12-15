import { describe, expect, it } from 'vitest';
import { pickNext, type Rect, Repeat } from './navCore';

const box = (x: number, y: number, w = 200, h = 50): Rect => ({ x, y, w, h });

describe('menu navigation: where a direction leads (keys and controllers, owner)', () => {
  // A vertical menu: PLAY, SETTINGS, CREDITS, QUIT.
  const list = [box(500, 200), box(500, 270), box(500, 340), box(500, 410)];

  it('a list: down and up go to the next item; nothing past the ends unless the list wraps round', () => {
    expect(pickNext(list[0]!, list.slice(1), 'down')).toBe(0); // SETTINGS
    expect(pickNext(list[2]!, [list[0]!, list[1]!, list[3]!], 'up')).toBe(1); // SETTINGS
    expect(pickNext(list[3]!, list.slice(0, 3), 'down')).toBe(-1);
    expect(pickNext(list[3]!, list.slice(0, 3), 'down', true)).toBe(0); // back to PLAY
    expect(pickNext(list[0]!, list.slice(1), 'up', true)).toBe(2); // round to QUIT
  });

  it('prefers the item in line with this one over a nearer one off to the side', () => {
    const from = box(100, 100);
    const inLine = box(100, 300); // straight below, further
    const aside = box(420, 170); // nearer, but off to the right
    expect(pickNext(from, [aside, inLine], 'down')).toBe(1);
  });

  it('a row of cards and the BACK button above: left/right along the row, up to BACK only from below it', () => {
    const back = box(20, 20, 120, 46);
    const cards = [box(100, 150, 330, 430), box(470, 150, 330, 430), box(840, 150, 330, 430)];
    expect(pickNext(cards[0]!, [back, cards[1]!, cards[2]!], 'right')).toBe(1);
    expect(pickNext(cards[2]!, [back, cards[0]!, cards[1]!], 'left')).toBe(2);
    expect(pickNext(cards[0]!, [back, cards[1]!, cards[2]!], 'up')).toBe(0);
    expect(pickNext(cards[1]!, [cards[0]!, cards[2]!], 'up')).toBe(-1);
  });

  it('the level map grid: up goes to the stop above, not the nearest one on a diagonal', () => {
    const stops: Rect[] = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) stops.push(box(100 + c * 200, 100 + r * 110, 70, 70));
    const from = stops[7]!; // row 1, column 2
    const others = stops.filter((s) => s !== from);
    expect(others[pickNext(from, others, 'up')]).toBe(stops[2]);
    expect(others[pickNext(from, others, 'down')]).toBe(stops[12]);
    expect(others[pickNext(from, others, 'left')]).toBe(stops[6]);
    expect(others[pickNext(from, others, 'right')]).toBe(stops[8]);
  });
});

describe('a held direction repeats, like a held key', () => {
  it('moves at once, waits, then repeats; letting go and pushing again moves at once', () => {
    const r = new Repeat(0.4, 0.1);
    expect(r.step('down', 0.016)).toBe('down');
    let moves = 0;
    for (let t = 0; t < 0.38; t += 0.02) if (r.step('down', 0.02)) moves++;
    expect(moves).toBe(0);
    for (let t = 0; t < 0.31; t += 0.02) if (r.step('down', 0.02)) moves++;
    expect(moves).toBe(4); // at 0.02, 0.12, 0.22 and 0.32 s into the second stretch
    expect(r.step(null, 0.02)).toBe(null);
    expect(r.step('down', 0.02)).toBe('down');
    expect(r.step('up', 0.02)).toBe('up');
  });
});
