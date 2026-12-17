import { describe, expect, it } from 'vitest';
import { defaultModes, sanitizeModes } from './modes';
import { addScore, BOARD_SIZE, BOARD_TYPES, boardKey, boardOf, type Boards, overallBoard, type ScoreEntry, sanitizeBoards } from './scores';
import { SPECIAL_TYPES } from './types';

const run = (score: number, over: Partial<ScoreEntry> = {}): ScoreEntry => ({
  score, time: 60 + score / 1000, kills: Math.round(score / 100), escalating: false, difficulty: 'normal', players: 1, date: '2026-12-17', ...over,
});

describe('Survival scoreboards (owner, 2026-12-17)', () => {
  it('one board for every level type, the plain arena too, each keeping its ten best, best first', () => {
    expect(BOARD_TYPES).toEqual(['regular', ...SPECIAL_TYPES]);
    const boards: Boards = {};
    const ranks = [500, 900, 100, 700, 300, 1100, 200, 800, 600, 1000, 400].map((n) => addScore(boards, 'water', run(n)).typeRank);
    // Each where it came on the board at the time: 1100 went in first, 400 came 8th of ten by then.
    expect(ranks).toEqual([1, 1, 3, 2, 4, 1, 6, 3, 5, 2, 8]);
    expect(boardOf(boards, 'water', false).map((e) => e.score)).toEqual([1100, 1000, 900, 800, 700, 600, 500, 400, 300, 200]);
    // Not good enough for the ten best: not on it.
    expect(addScore(boards, 'water', run(150))).toEqual({ typeRank: null, overallRank: null });
    expect(boardOf(boards, 'water', false).length).toBe(BOARD_SIZE);
    // An equal score goes after the one already there.
    expect(addScore(boards, 'water', run(800, { date: '2026-12-18' })).typeRank).toBe(5);
    // No robot destroyed, no score: nothing to put on a board.
    expect(addScore(boards, 'ice', run(0)).typeRank).toBe(null);
    expect(boardOf(boards, 'ice', false)).toEqual([]);
  });

  it('the board of every level type: the ten best of them all; solo and co-op kept apart', () => {
    const boards: Boards = {};
    addScore(boards, 'regular', run(5000));
    addScore(boards, 'toxic', run(9000));
    for (let k = 0; k < 10; k++) addScore(boards, 'ice', run(1000 + k));
    const all = overallBoard(boards, false);
    expect(all.length).toBe(BOARD_SIZE);
    expect(all.slice(0, 3).map((e) => [e.type, e.score])).toEqual([['toxic', 9000], ['regular', 5000], ['ice', 1009]]);
    expect(all[all.length - 1]!.score).toBe(1002);
    // Where a new run comes on both.
    expect(addScore(boards, 'laser', run(6000))).toEqual({ typeRank: 1, overallRank: 2 });
    // Co-op runs go on the co-op boards.
    const coop = addScore(boards, 'regular', run(2000, { players: 3 }));
    expect(coop).toEqual({ typeRank: 1, overallRank: 1 });
    expect(boardOf(boards, 'regular', true).map((e) => e.score)).toEqual([2000]);
    expect(boardOf(boards, 'regular', false).map((e) => e.score)).toEqual([5000]);
    expect(Object.keys(boards)).toContain(boardKey('regular', true));
  });

  it('saved with the rest of the setup; a damaged save keeps what is sound', () => {
    const modes = defaultModes();
    const boards: Boards = {};
    addScore(boards, 'water', run(1234, { escalating: true }));
    addScore(boards, 'regular', run(999, { players: 2 }));
    modes.survival.scores = boards;
    const back = sanitizeModes(JSON.parse(JSON.stringify(modes)));
    expect(back.survival.scores).toEqual(boards);
    const bad = sanitizeBoards({
      'water:solo': [run(10), { score: 'lots' }, run(30), { ...run(20), date: 'yesterday' }, run(-5), null, ...Array.from({ length: 12 }, (_, k) => run(100 + k))],
      'lava:solo': [run(50)],
      'ice:coop': [run(70), run(80, { players: 3 })],
      'ice:solo': 'nothing',
    });
    expect(Object.keys(bad).sort()).toEqual(['ice:coop', 'water:solo']);
    expect(bad['water:solo']!.length).toBe(BOARD_SIZE);
    expect(bad['water:solo']![0]!.score).toBe(111);
    // A solo run on a co-op board is dropped.
    expect(bad['ice:coop']!.map((e) => e.score)).toEqual([80]);
  });
});
