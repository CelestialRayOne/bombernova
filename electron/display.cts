// Display settings of this machine (not synced by Steam Cloud: a desktop and a Steam Deck want different ones):
// fullscreen or windowed, and the window's last size and place.
import fs from 'node:fs';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DisplayPrefs {
  fullscreen: boolean;
  maximized: boolean;
  bounds: Bounds | null;
}

export const DEFAULT_PREFS: DisplayPrefs = { fullscreen: true, maximized: false, bounds: null };

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

export function sanitizePrefs(raw: unknown): DisplayPrefs {
  const out: DisplayPrefs = { ...DEFAULT_PREFS };
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.fullscreen === 'boolean') out.fullscreen = r.fullscreen;
  if (typeof r.maximized === 'boolean') out.maximized = r.maximized;
  const b = r.bounds as Record<string, unknown> | null | undefined;
  if (b && isInt(b.x, -100000, 100000) && isInt(b.y, -100000, 100000) && isInt(b.width, 200, 20000) && isInt(b.height, 200, 20000)) {
    out.bounds = { x: b.x, y: b.y, width: b.width, height: b.height };
  }
  return out;
}

export class DisplayStore {
  prefs: DisplayPrefs;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly file: string) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      // first run or damaged: defaults
    }
    this.prefs = sanitizePrefs(raw);
  }

  update(patch: Partial<DisplayPrefs>): void {
    this.prefs = sanitizePrefs({ ...this.prefs, ...patch });
    // Window moves and resizes come in bursts: write once they settle.
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    try {
      fs.writeFileSync(this.file, JSON.stringify(this.prefs, null, 2));
    } catch {
      // not fatal: the next start uses defaults
    }
  }
}

/** True if at least a usable part of the window (its title strip) lies on one of the screens. */
export function onScreen(b: Bounds, workAreas: readonly Bounds[]): boolean {
  return workAreas.some((a) => {
    const x0 = Math.max(a.x, b.x);
    const x1 = Math.min(a.x + a.width, b.x + b.width);
    const y0 = Math.max(a.y, b.y);
    const y1 = Math.min(a.y + a.height, b.y + 40);
    return x1 - x0 >= 120 && y1 - y0 >= 20;
  });
}
