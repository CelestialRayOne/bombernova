// scripts/use-sound.mjs, the owner's way to install a pick: it adds the pick's credit and keeps the rest of
// CREDITS.md as written (2026-12-19: it rewrote the text above the table from an old copy, dropping the OpenGameArt
// credit and the level music's notes); it installs a pick with the picker's pitch and speed, and it records a boss
// move that keeps its current sound (2026-12-20).
import { describe, expect, it } from 'vitest';
import { readWav, resample, shapeSound } from '../../dev/soundShape';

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
const OTHER = 'bossGearheadHooked';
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
  // The sound the move plays now (chargerRev at 0.7), and another set with a candidate of its own.
  fs.copyFileSync(`${root}src/assets/sfx/chargerRev-1.wav`, `${dir}/src/assets/sfx/chargerRev-1.wav`);
  fs.mkdirSync(`${dir}/dev/sfx-candidates/${OTHER}`, { recursive: true });
  fs.copyFileSync(`${root}src/assets/sfx/robotSwing-1.wav`, `${dir}/dev/sfx-candidates/${OTHER}/01.wav`);
  fs.writeFileSync(`${dir}/dev/sfx-candidates/${OTHER}/meta.json`, JSON.stringify([
    { n: 1, title: 'Swish', author: 'another', page: 'https://freesound.org/people/another/sounds/2/', license: 'CC0', file: '01.wav' },
  ]));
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

  const wav = (dir: string, f: string) => readWav(fs.readFileSync(`${dir}/${f}`)).data;
  const close = (got: Float32Array, want: Float32Array) => {
    expect(got.length).toBe(want.length);
    let worst = 0;
    for (let i = 0; i < want.length; i++) worst = Math.max(worst, Math.abs(got[i]! - want[i]!));
    expect(worst).toBeLessThan(1 / 16000);
  };

  it('`current` with a change (owner, 2026-12-20: "keep current, speed +50%"): the sound the move plays now, at its pitch, changed', () => {
    const { dir, credits, run, done } = sandbox();
    try {
      run('current', '--speed', '50');
      const want = shapeSound(resample(wav(root, 'src/assets/sfx/chargerRev-1.wav'), 0.7), 22050, { pitch: 0, speed: 50 });
      close(wav(dir, `src/assets/sfx/${ID}-1.wav`), want);
      expect(JSON.parse(fs.readFileSync(`${dir}/src/assets/chosen.json`, 'utf8'))).toEqual({ [ID]: ['current-1 speed +50%'] });
      // Credited to the recording it comes from.
      const src = credits.split('\n').find((l) => l.includes('`sfx/chargerRev-1.wav`'))!;
      const from = src.split(' | ').slice(2, 4).join(' | ');
      expect(fs.readFileSync(`${dir}/CREDITS.md`, 'utf8')).toContain(`| \`${ID}\` | \`sfx/${ID}-1.wav\` | ${from} | CC0 |`);
    } finally {
      done();
    }
  });

  it('another set\'s candidate, backwards (the Hydra\'s smash: "#8 from bossHaulerCharge ... BUT IN REVERSE")', () => {
    const { dir, run, done } = sandbox();
    try {
      run(`${OTHER}#1`, '--pitch', '50', '--speed', '150', '--reverse');
      const want = shapeSound(wav(dir, `dev/sfx-candidates/${OTHER}/01.wav`), 22050, { pitch: 50, speed: 150 }).reverse();
      close(wav(dir, `src/assets/sfx/${ID}-1.wav`), want);
      expect(JSON.parse(fs.readFileSync(`${dir}/src/assets/chosen.json`, 'utf8'))).toEqual({ [ID]: [`${OTHER}#1 pitch +50% speed +150% reversed`] });
      expect(fs.readFileSync(`${dir}/CREDITS.md`, 'utf8')).toContain(`| \`${ID}\` | \`sfx/${ID}-1.wav\` | [Swish](https://freesound.org/people/another/sounds/2/) | another | CC0 |`);
    } finally {
      done();
    }
  });

  it('a pick with its own change beside one without (owner, 2026-12-23: "#48, #59 (#59 gets -25% pitch, +20% speed)")', () => {
    const { dir, run, done } = sandbox();
    try {
      run('1', `${OTHER}#1@-25/20`);
      close(wav(dir, `src/assets/sfx/${ID}-1.wav`), wav(dir, `dev/sfx-candidates/${ID}/01.wav`));
      close(wav(dir, `src/assets/sfx/${ID}-2.wav`), shapeSound(wav(dir, `dev/sfx-candidates/${OTHER}/01.wav`), 22050, { pitch: -25, speed: 20 }));
      expect(JSON.parse(fs.readFileSync(`${dir}/src/assets/chosen.json`, 'utf8'))).toEqual({ [ID]: [1, `${OTHER}#1 pitch -25% speed +20%`] });
    } finally {
      done();
    }
  });

  it('picks mixed in turn into one file (the Flicker\'s nova: "#1 and #2 ... intertwined, 6 entries in 1 second")', () => {
    const { dir, run, done } = sandbox();
    try {
      run('1', `${OTHER}#1`, '--every', '0.25', '--times', '3');
      const a = wav(dir, `dev/sfx-candidates/${ID}/01.wav`);
      const b = wav(dir, `dev/sfx-candidates/${OTHER}/01.wav`);
      const step = Math.round(0.25 * 22050);
      const want = new Float32Array(Math.max(a.length + 2 * step, b.length + step));
      [a, b, a].forEach((x, t) => x.forEach((v, i) => { want[t * step + i]! += v; }));
      let pk = 0;
      for (const v of want) pk = Math.max(pk, Math.abs(v));
      if (pk > 0.999) for (let i = 0; i < want.length; i++) want[i]! *= 0.999 / pk;
      close(wav(dir, `src/assets/sfx/${ID}-1.wav`), want);
      expect(fs.existsSync(`${dir}/src/assets/sfx/${ID}-2.wav`)).toBe(false);
      expect(JSON.parse(fs.readFileSync(`${dir}/src/assets/chosen.json`, 'utf8'))).toEqual({ [ID]: [`1+${OTHER}#1 every 0.25 s x3`] });
      const md = fs.readFileSync(`${dir}/CREDITS.md`, 'utf8');
      expect(md).toContain(ROW);
      expect(md).toContain(`| \`${ID}\` | \`sfx/${ID}-1.wav\` | [Swish](https://freesound.org/people/another/sounds/2/) | another | CC0 |`);
    } finally {
      done();
    }
  });

  it('a credit whose uploader has a space in their name is kept once, however many picks follow', () => {
    const { dir, credits, run, done } = sandbox();
    try {
      // A row in the middle of the table with a raw space in its link (as an old install wrote one), and the next
      // pick's candidate from an uploader with a space in their name.
      const lines = credits.split('\n');
      const at = lines.findIndex((l) => l.includes('`sfx/explode-1.wav`'));
      const spaced = '| `bossHaulerWalls` | `sfx/bossHaulerWalls-9.wav` | [x](https://freesound.org/people/a b/sounds/3/) | a b | CC0 |';
      lines.splice(at, 0, spaced);
      fs.writeFileSync(`${dir}/CREDITS.md`, lines.join('\n'));
      fs.writeFileSync(`${dir}/dev/sfx-candidates/${ID}/meta.json`, JSON.stringify([
        { n: 1, title: 'Rev', author: 'cognito perceptu', page: 'https://freesound.org/people/cognito perceptu/sounds/1/', license: 'CC0', file: '01.wav' },
      ]));
      run('1');
      run('1', '--pitch', '10');
      const md = fs.readFileSync(`${dir}/CREDITS.md`, 'utf8');
      const rows = md.split('\n').filter((l) => l.startsWith('| `'));
      expect(rows.length).toBe(new Set(rows).size);
      expect(rows.length).toBe(lines.filter((l) => l.startsWith('| `')).length + 1);
      expect(md).toContain(spaced);
      expect(md).toContain('| `bossGearheadHookAim` | `sfx/bossGearheadHookAim-1.wav` | [Rev](https://freesound.org/people/cognito%20perceptu/sounds/1/) | cognito perceptu | CC0 |');
    } finally {
      done();
    }
  });

  it('picks played together, each sped to the same length (the Locomotor\'s charge: "#1 and #22 ... the same length ... together")', () => {
    const { dir, run, done } = sandbox();
    try {
      run('1', `${OTHER}#1`, '--together', '--length', '0.3');
      const a = wav(dir, `dev/sfx-candidates/${ID}/01.wav`);
      const b = wav(dir, `dev/sfx-candidates/${OTHER}/01.wav`);
      const n = Math.round(0.3 * 22050);
      const got = wav(dir, `src/assets/sfx/${ID}-1.wav`);
      expect(got.length).toBe(n);
      // Each one stretched to 0.3 s, pitch kept, added up.
      const fit = (x: Float32Array) => shapeSound(x, 22050, { pitch: 0, speed: (x.length / n - 1) * 100 });
      const [fa, fb] = [fit(a), fit(b)];
      expect(Math.abs(fa.length - n)).toBeLessThan(0.01 * 22050);
      expect(Math.abs(fb.length - n)).toBeLessThan(0.01 * 22050);
      const want = new Float32Array(n);
      for (let i = 0; i < n - 441; i++) want[i] = (fa[i] ?? 0) + (fb[i] ?? 0);
      let pk = 0;
      for (const v of want) pk = Math.max(pk, Math.abs(v));
      const k = pk > 0.999 ? 0.999 / pk : 1;
      let worst = 0;
      for (let i = 0; i < n - 441; i++) worst = Math.max(worst, Math.abs(got[i]! - want[i]! * k));
      expect(worst).toBeLessThan(0.01);
      const label = JSON.parse(fs.readFileSync(`${dir}/src/assets/chosen.json`, 'utf8'))[ID][0] as string;
      expect(label).toMatch(new RegExp(`^1 speed [+-]\\d+\\.\\d% \\+ ${OTHER}#1 speed [+-]\\d+\\.\\d% together 0\\.3 s$`));
      expect(fs.existsSync(`${dir}/src/assets/sfx/${ID}-2.wav`)).toBe(false);
      const md = fs.readFileSync(`${dir}/CREDITS.md`, 'utf8');
      expect(md).toContain(ROW);
      expect(md).toContain(`| \`${ID}\` | \`sfx/${ID}-1.wav\` | [Swish](https://freesound.org/people/another/sounds/2/) | another | CC0 |`);
    } finally {
      done();
    }
  });
});
