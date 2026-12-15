/* global window */
// The desktop app itself (Electron): it runs the game from its own files with no Node access in the page, saves to
// its data folder, reads the save back on the next start, and the main menu's QUIT closes it. Each run uses a
// throwaway data folder; Steam is left out (BOMBERNOVA_STEAM=0) so a running Steam client is never touched.
import { _electron as electron, type ElectronApplication, expect, type Page, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

type W = { __game: { game: { scene: { isActive(k: string): boolean; getScene(k: string): { children: { list: unknown[] } } }; scale: { width: number; height: number } }; give(n: number): void; progress(): { gold: number } }; bombernova: { info(): Promise<unknown> } };

async function launch(data: string): Promise<{ app: ElectronApplication; win: Page; errors: string[] }> {
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, BOMBERNOVA_USER_DATA: data, BOMBERNOVA_DEBUG: '1', BOMBERNOVA_STEAM: '0' },
  });
  const win = await app.firstWindow();
  const errors: string[] = [];
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await win.waitForFunction(() => !!(window as unknown as W).__game?.game.scene.isActive('Title'), null, { timeout: 30_000 });
  await win.waitForTimeout(1200); // the menu slides in
  return { app, win, errors };
}

/** Screen position of a label in a scene (the centre of its text). */
async function labelAt(win: Page, scene: string, label: string): Promise<{ x: number; y: number } | null> {
  return win.evaluate(({ scene, label }) => {
    const g = (window as unknown as W).__game.game;
    type Obj = { type?: string; text?: string; list?: Obj[]; getBounds?: () => { centerX: number; centerY: number } };
    const find = (list: Obj[]): Obj | null => {
      for (const o of list) {
        if (o.type === 'Text' && o.text === label) return o;
        const f = o.list ? find(o.list) : null;
        if (f) return f;
      }
      return null;
    };
    const t = find(g.scene.getScene(scene).children.list as Obj[]);
    if (!t?.getBounds) return null;
    const b = t.getBounds();
    const r = (document.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect();
    return { x: r.left + (b.centerX / g.scale.width) * r.width, y: r.top + (b.centerY / g.scale.height) * r.height };
  }, { scene, label });
}

test('desktop app: runs from its own files, saves to its data folder, reads it back, QUIT closes it', async () => {
  test.setTimeout(120_000);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'bombernova-e2e-'));
  // Windowed, so the test never takes over the screen.
  fs.writeFileSync(path.join(data, 'display.json'), JSON.stringify({ fullscreen: false, maximized: false, bounds: { x: 60, y: 60, width: 1280, height: 760 } }));
  const saveFile = path.join(data, 'saves', 'local', 'progress.json');
  const gold = () => {
    try {
      return (JSON.parse(fs.readFileSync(saveFile, 'utf8')) as { gold: number }).gold;
    } catch {
      return null;
    }
  };
  try {
    const first = await launch(data);
    const page = await first.win.evaluate(async () => ({
      url: location.href,
      node: typeof (window as unknown as { require?: unknown }).require,
      info: await (window as unknown as W).bombernova.info(),
    }));
    expect(page.url.startsWith('app://bombernova/')).toBe(true);
    expect(page.node).toBe('undefined');
    expect(page.info).toMatchObject({ packaged: false, display: { fullscreen: false }, steam: { running: false } });
    await first.win.evaluate(() => (window as unknown as W).__game.give(321));
    await expect.poll(gold, { timeout: 5000 }).toBe(321);
    // QUIT: only the desktop app has it.
    const quit = await labelAt(first.win, 'Title', 'QUIT');
    expect(quit).not.toBeNull();
    const closed = first.app.waitForEvent('close');
    await first.win.mouse.click(quit!.x, quit!.y);
    await closed;
    expect(first.errors).toEqual([]);

    // The next start reads the save from the file.
    const second = await launch(data);
    expect(await second.win.evaluate(() => (window as unknown as W).__game.progress().gold)).toBe(321);
    expect(fs.readFileSync(path.join(data, 'logs', 'main.log'), 'utf8')).toMatch(/quit/);
    await second.app.close();
    expect(second.errors).toEqual([]);
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});
