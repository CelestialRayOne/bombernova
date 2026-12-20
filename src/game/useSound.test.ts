// scripts/use-sound.mjs, the owner's way to install a pick: it adds the pick's credit and keeps the rest of
// CREDITS.md as written (2026-12-19: it rewrote the text above the table from an old copy, dropping the OpenGameArt
// credit and the level music's notes); it installs a pick with the picker's pitch and speed, and it records a boss
// move that keeps its current sound (2026-12-20).
import { describe, expect, it } from 'vitest';
import { readWav, shapeSound } from '../../dev/soundShape';

// Node's file system and processes (the game's own code is browser code, so no Node types here).
type Fs = {
  readFileSync(p: string, enc: 'utf8'): string;
  readFileSync(p: string): Uint8Array;
  writeFileSync(p: string, s: string | Uint8Array): void;
  existsSync(p: string): boolean;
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
const ID = 'bossGearheadHookAim';
const ROW = '| `bossGearheadHookAim` | `sfx/bossGearheadHookAim-1.wav` | [Charge \\[up\\] \\| 2](https://freesound.org/people/someone/sounds/1/) | someone | CC0 |';

/** A copy of what the script reads and writes, in a folder of its own, with one candidate (a real game sound). */
function sandbox(): { dir: string; credits: string; run: (...a: string[]) => void; done: () => void } {
  const dir = fs.mkdtempSync(`${tmpdir()}/use-sound-`);
  const credits = fs.readFileSync(`${root}CREDITS.md`, 'utf8').replace(/\r\n/g, '\n');
  fs.mkdirSync(`${dir}/src/platform`, { recursive: true });
  fs.mkdirSync(`${dir}/src/assets/sfx`, { recursive: true });
  fs.mkdirSync(`${dir}/dev/sfx-candidates/${ID}`, { recursive: true });
  fs.copyFileSync(`${root}src/platform/soundIds.ts`, `${dir}/src/platform/soundIds.ts`);
  fs.writeFileSync(`${dir}/CREDITS.md`, credits);
  fs.copyFileSync(`${root}src/assets/sfx/chargerRev-1.wav`, `${dir}/dev/sfx-candidates/${ID}/01.wav`);
  fs.writeFileSync(`${dir}/dev/sfx-candidates/${ID}/meta.json`, JSON.stringify([
    { n: 1, title: 'Charge [up] | 2', author: 'someone', page: 'https://freesound.org/people/someone/sounds/1/', license: 'CC0', file: '01.wav' },
  ]));
  fs.writeFileSync(`${dir}/dev/sfx-candidates/pending.json`, JSON.stringify({ [ID]: 'x', other: 'y' }));
  const run = (...a: string[]): void => {
    execFileSync(execPath, [`${root}scripts/use-sound.mjs`, ID, ...a], { cwd: dir, stdio: 'pipe' });
  };
  return { dir, credits, run, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

describe('installing a sound pick (scripts/use-sound.mjs)', () => {
  it('adds the pick to the credits table and leaves the rest of CREDITS.md as it was', () => {
    const { dir, credits, run, done } = sandbox();
    try {
      run('1');
      const after = fs.readFileSync(`${dir}/CREDITS.md`, 'utf8');
      expect(after).toContain(ROW);
      // Everything else, line for line: the text above the table is the file's own.
      expect(after.split('\n').filter((l) => l !== ROW)).toEqual(credits.split('\n'));
      expect(after).toContain('OpenGameArt');
    } finally {
      done();
    }
  });

  it('with the picker\'s pitch and speed: the file is the candidate through dev/soundShape.ts, chosen.json says how', () => {
    const { dir, run, done } = sandbox();
    try {
      run('1', '--pitch', '-30', '--speed', '20');
      const cand = readWav(fs.readFileSync(`${dir}/dev/sfx-candidates/${ID}/01.wav`));
      const want = shapeSound(cand.data, cand.sr, { pitch: -30, speed: 20 });
      const got = readWav(fs.readFileSync(`${dir}/src/assets/sfx/${ID}-1.wav`));
      expect(got.sr).toBe(cand.sr);
      expect(got.data.length).toBe(want.length);
      expect(got.data.length).toBeLessThan(cand.data.length); // faster: shorter
      let worst = 0;
      for (let i = 0; i < want.length; i++) worst = Math.max(worst, Math.abs(got.data[i]! - want[i]!));
      expect(worst).toBeLessThan(1 / 32000);
      expect(JSON.parse(fs.readFileSync(`${dir}/src/assets/chosen.json`, 'utf8'))).toEqual({ [ID]: ['1 pitch -30% speed +20%'] });
      expect(fs.readFileSync(`${dir}/CREDITS.md`, 'utf8')).toContain(ROW);
    } finally {
      done();
    }
  });

  it('`current`: the move keeps the sound it borrowed: no file, no credit, recorded, no longer waiting for a pick', () => {
    const { dir, credits, run, done } = sandbox();
    try {
      run('1');
      expect(fs.existsSync(`${dir}/src/assets/sfx/${ID}-1.wav`)).toBe(true);
      run('current');
      expect(fs.existsSync(`${dir}/src/assets/sfx/${ID}-1.wav`)).toBe(false);
      expect(fs.readFileSync(`${dir}/CREDITS.md`, 'utf8').split('\n')).toEqual(credits.split('\n'));
      expect(JSON.parse(fs.readFileSync(`${dir}/src/assets/chosen.json`, 'utf8'))).toEqual({ [ID]: ['current'] });
      expect(JSON.parse(fs.readFileSync(`${dir}/dev/sfx-candidates/pending.json`, 'utf8'))).toEqual({ other: 'y' });
    } finally {
      done();
    }
  });
});
