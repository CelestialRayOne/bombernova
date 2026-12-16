// The installed music (owner, 2026-12-16: one track per level type, all as loud, looping): every music id has its
// file, and the loop points (src/assets/music/loops.json) name real tracks and start well inside them.
import { describe, expect, it } from 'vitest';
import { MUSIC_IDS } from './soundIds';

const dir = new URL('../assets/music/', import.meta.url);
// Node's file system (the game's own code is browser code, so no Node types here).
type Fs = { existsSync(p: URL): boolean; readFileSync(p: URL, enc: string): string; statSync(p: URL): { size: number } };
const fsModule = 'node:fs';
const { existsSync, readFileSync, statSync } = (await import(/* @vite-ignore */ fsModule)) as Fs;

describe('music files', () => {
  it('every music id has its file', () => {
    for (const id of MUSIC_IDS) expect(existsSync(new URL(`${id}.mp3`, dir)), id).toBe(true);
  });

  it('loop points name real tracks and start well before the end (an intro plays once, the rest loops)', () => {
    const loops = JSON.parse(readFileSync(new URL('loops.json', dir), 'utf8')) as Record<string, number>;
    expect(Object.keys(loops).length).toBeGreaterThanOrEqual(9);
    for (const [id, start] of Object.entries(loops)) {
      expect(MUSIC_IDS as readonly string[], id).toContain(id);
      expect(start, id).toBeGreaterThanOrEqual(0);
      // 192 kbps CBR: the length follows from the file size.
      const seconds = (statSync(new URL(`${id}.mp3`, dir)).size * 8) / 192_000;
      expect(start, id).toBeLessThan(seconds - 30);
    }
  });
});
