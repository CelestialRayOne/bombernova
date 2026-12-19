// scripts/use-sound.mjs, the owner's way to install a pick: it adds the pick's credit and keeps the rest of
// CREDITS.md as written (2026-12-19: it rewrote the text above the table from an old copy, dropping the OpenGameArt
// credit and the level music's notes).
import { describe, expect, it } from 'vitest';

// Node's file system and processes (the game's own code is browser code, so no Node types here).
type Fs = {
  readFileSync(p: string, enc: 'utf8'): string;
  writeFileSync(p: string, s: string): void;
  mkdirSync(p: string, o: { recursive: true }): void;
  mkdtempSync(prefix: string): string;
  copyFileSync(a: string, b: string): void;
  rmSync(p: string, o: { recursive: true; force: true }): void;
};
const fsName = 'node:fs';
const osName = 'node:os';
const cpName = 'node:child_process';
const procName = 'node:process';
const fs = (await import(/* @vite-ignore */ fsName)) as Fs;
const { tmpdir } = (await import(/* @vite-ignore */ osName)) as { tmpdir(): string };
const { execFileSync } = (await import(/* @vite-ignore */ cpName)) as {
  execFileSync(cmd: string, args: string[], o: { cwd: string; stdio: 'pipe' }): unknown;
};

const { execPath } = (await import(/* @vite-ignore */ procName)) as { execPath: string };

const root = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

describe('installing a sound pick (scripts/use-sound.mjs)', () => {
  it('adds the pick to the credits table and leaves the rest of CREDITS.md as it was', () => {
    const dir = fs.mkdtempSync(`${tmpdir()}/use-sound-`);
    try {
      const credits = fs.readFileSync(`${root}CREDITS.md`, 'utf8').replace(/\r\n/g, '\n');
      fs.mkdirSync(`${dir}/src/platform`, { recursive: true });
      fs.mkdirSync(`${dir}/dev/sfx-candidates/bossGearheadHookAim`, { recursive: true });
      fs.copyFileSync(`${root}src/platform/soundIds.ts`, `${dir}/src/platform/soundIds.ts`);
      fs.writeFileSync(`${dir}/CREDITS.md`, credits);
      fs.writeFileSync(`${dir}/dev/sfx-candidates/bossGearheadHookAim/01.wav`, 'RIFF');
      fs.writeFileSync(`${dir}/dev/sfx-candidates/bossGearheadHookAim/meta.json`, JSON.stringify([
        { n: 1, title: 'Charge [up] | 2', author: 'someone', page: 'https://freesound.org/people/someone/sounds/1/', license: 'CC0', file: '01.wav' },
      ]));
      execFileSync(execPath, [`${root}scripts/use-sound.mjs`, 'bossGearheadHookAim', '1'], { cwd: dir, stdio: 'pipe' });

      const row = '| `bossGearheadHookAim` | `sfx/bossGearheadHookAim-1.wav` | [Charge \\[up\\] \\| 2](https://freesound.org/people/someone/sounds/1/) | someone | CC0 |';
      const after = fs.readFileSync(`${dir}/CREDITS.md`, 'utf8');
      expect(after).toContain(row);
      // Everything else, line for line: the text above the table is the file's own.
      expect(after.split('\n').filter((l) => l !== row)).toEqual(credits.split('\n'));
      expect(after).toContain('OpenGameArt');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
