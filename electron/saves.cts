// Save files: one JSON file per name in the save folder. Writes are queued per file and atomic (temp file, flush,
// rename), and the previous good version is kept as `<name>.json.bak`; a read falls back to the backup when the main
// file is missing or damaged, so a crash or power cut mid-save never loses progress.
import fs from 'node:fs/promises';
import path from 'node:path';

export const SAVE_NAMES = ['progress'] as const;
export type SaveName = (typeof SAVE_NAMES)[number];
export const MAX_SAVE_BYTES = 1 << 20;

export function isSaveName(v: unknown): v is SaveName {
  return typeof v === 'string' && (SAVE_NAMES as readonly string[]).includes(v);
}

function isJson(s: string): boolean {
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Windows refuses a rename while another program (antivirus, cloud sync) has the file open: retry briefly. */
async function renameRetry(from: string, to: string): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      await fs.rename(from, to);
      return;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= 12 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw e;
      await wait(25 * (i + 1));
    }
  }
}

export class SaveFiles {
  private readonly queue = new Map<SaveName, Promise<void>>();

  constructor(readonly dir: string) {}

  file(name: SaveName): string {
    return path.join(this.dir, `${name}.json`);
  }

  async read(name: SaveName): Promise<string | null> {
    await this.queue.get(name)?.catch(() => {});
    const file = this.file(name);
    for (const f of [file, `${file}.bak`]) {
      try {
        const s = await fs.readFile(f, 'utf8');
        if (isJson(s)) return s;
      } catch {
        // missing or unreadable: try the backup
      }
    }
    return null;
  }

  write(name: SaveName, data: string): Promise<void> {
    if (Buffer.byteLength(data, 'utf8') > MAX_SAVE_BYTES) return Promise.reject(new Error('save too large'));
    if (!isJson(data)) return Promise.reject(new Error('save is not JSON'));
    return this.enqueue(name, () => this.writeNow(name, data));
  }

  remove(name: SaveName): Promise<void> {
    return this.enqueue(name, async () => {
      const file = this.file(name);
      for (const f of [file, `${file}.bak`, `${file}.tmp`]) await fs.rm(f, { force: true });
    });
  }

  /** Resolves once every queued write has finished (the app waits for this before it quits). */
  async flush(): Promise<void> {
    await Promise.allSettled([...this.queue.values()]);
  }

  private enqueue(name: SaveName, job: () => Promise<void>): Promise<void> {
    const prev = this.queue.get(name) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(job);
    this.queue.set(name, next);
    const done = () => {
      if (this.queue.get(name) === next) this.queue.delete(name);
    };
    next.then(done, done);
    return next;
  }

  private async writeNow(name: SaveName, data: string): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true });
    const file = this.file(name);
    const tmp = `${file}.tmp`;
    const fh = await fs.open(tmp, 'w');
    try {
      await fh.writeFile(data, 'utf8');
      await fh.sync();
    } finally {
      await fh.close();
    }
    // Keep the version being replaced as the backup, but only if it is intact (never back up a damaged file over a
    // good backup).
    try {
      const cur = await fs.readFile(file, 'utf8');
      if (isJson(cur)) await fs.writeFile(`${file}.bak`, cur, 'utf8');
    } catch {
      // first save
    }
    await renameRetry(tmp, file);
  }
}

/**
 * The save folder: one per Steam account (so two people sharing a PC each keep their own progress, as Steam Cloud
 * expects), or `local` without Steam. The first time a Steam account starts with no save, it takes over the local
 * one (copied, not moved).
 */
export async function saveFolder(root: string, steamId: string | null): Promise<string> {
  const local = path.join(root, 'local');
  if (!steamId || !/^\d{1,20}$/.test(steamId)) return local;
  const mine = path.join(root, steamId);
  try {
    await fs.access(path.join(mine, 'progress.json'));
  } catch {
    try {
      await fs.mkdir(mine, { recursive: true });
      await fs.copyFile(path.join(local, 'progress.json'), path.join(mine, 'progress.json'));
    } catch {
      // no local save either
    }
  }
  return mine;
}
