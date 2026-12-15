// A small log file in the app's data folder (logs/main.log, about 1 MB kept, the older half in main.old.log), so a
// player's problem can be looked into.
import fs from 'node:fs';
import path from 'node:path';

const MAX_BYTES = 1 << 20;

export class Log {
  private readonly file: string;

  constructor(dir: string) {
    this.file = path.join(dir, 'main.log');
    try {
      fs.mkdirSync(dir, { recursive: true });
      if ((fs.statSync(this.file, { throwIfNoEntry: false })?.size ?? 0) > MAX_BYTES) {
        fs.renameSync(this.file, path.join(dir, 'main.old.log'));
      }
    } catch {
      // logging must never stop the game
    }
  }

  write(level: 'info' | 'warn' | 'error', ...parts: unknown[]): void {
    const line = `${new Date().toISOString()} ${level.toUpperCase()} ${parts.map((p) => (p instanceof Error ? p.stack ?? p.message : typeof p === 'string' ? p : JSON.stringify(p))).join(' ')}\n`;
    try {
      fs.appendFileSync(this.file, line);
    } catch {
      // ignore
    }
  }
}
