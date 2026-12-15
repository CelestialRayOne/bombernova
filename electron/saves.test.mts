// The desktop app's save files (run by vitest; electron/tsconfig.test.json type-checks it).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SaveFiles, saveFolder } from './saves.cts';

let dir = '';
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bombernova-saves-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('desktop save files', () => {
  it('writes atomically and keeps the previous good version as a backup', async () => {
    const s = new SaveFiles(path.join(dir, 'local'));
    expect(await s.read('progress')).toBe(null);
    await s.write('progress', '{"gold":1}');
    await s.write('progress', '{"gold":2}');
    expect(await s.read('progress')).toBe('{"gold":2}');
    expect(await fs.readFile(path.join(dir, 'local', 'progress.json.bak'), 'utf8')).toBe('{"gold":1}');
    expect((await fs.readdir(path.join(dir, 'local'))).sort()).toEqual(['progress.json', 'progress.json.bak']);
  });

  it('a damaged save (a crash mid-write, a bad disk) falls back to the backup', async () => {
    const s = new SaveFiles(dir);
    await s.write('progress', '{"gold":1}');
    await s.write('progress', '{"gold":2}');
    await fs.writeFile(s.file('progress'), '{"gold":');
    expect(await s.read('progress')).toBe('{"gold":1}');
    // ...and the damaged file never replaces the good backup on the next write.
    await s.write('progress', '{"gold":3}');
    expect(await fs.readFile(`${s.file('progress')}.bak`, 'utf8')).toBe('{"gold":1}');
  });

  it('writes land in order even when fired off without waiting, and flush waits for them', async () => {
    const s = new SaveFiles(dir);
    for (let i = 0; i < 20; i++) void s.write('progress', `{"gold":${i}}`);
    await s.flush();
    expect(await s.read('progress')).toBe('{"gold":19}');
  });

  it('refuses what is not a save', async () => {
    const s = new SaveFiles(dir);
    await expect(s.write('progress', 'not json')).rejects.toThrow();
    await expect(s.write('progress', `"${'x'.repeat(1 << 20)}"`)).rejects.toThrow(/too large/);
    expect(await s.read('progress')).toBe(null);
  });

  it('remove clears the save and its backup', async () => {
    const s = new SaveFiles(dir);
    await s.write('progress', '{}');
    await s.write('progress', '{}');
    await s.remove('progress');
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('one folder per Steam account; the first time, an account takes over the save made without Steam', async () => {
    const root = path.join(dir, 'saves');
    expect(await saveFolder(root, null)).toBe(path.join(root, 'local'));
    expect(await saveFolder(root, '../evil')).toBe(path.join(root, 'local'));
    await new SaveFiles(path.join(root, 'local')).write('progress', '{"gold":7}');
    const mine = await saveFolder(root, '76561198000000001');
    expect(await new SaveFiles(mine).read('progress')).toBe('{"gold":7}');
    // Not again: the account's own save wins from then on.
    await new SaveFiles(mine).write('progress', '{"gold":8}');
    await saveFolder(root, '76561198000000001');
    expect(await new SaveFiles(mine).read('progress')).toBe('{"gold":8}');
    expect(await new SaveFiles(path.join(root, 'local')).read('progress')).toBe('{"gold":7}');
  });
});
