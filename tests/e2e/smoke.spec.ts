/* global window, localStorage */
// Smoke tests against the production build: boot, the menus (mouse, keys and a controller), a level played with real
// input, win/lose flows, saving, the Workshop, the mode setups and every level type.
import { spawn } from 'node:child_process';
import { expect, type Page, test } from '@playwright/test';

type G = {
  game: {
    scene: { isActive(k: string): boolean; getScene(k: string): { children: { list: unknown[] } } };
    scale: { width: number; height: number };
  };
  world(): { time: number; status: string; player: { x: number; y: number; hp: number; dead: boolean }; info: { level: number; type: string }; boss: unknown } | undefined;
  play(level: number): void;
  win(): void;
  progress(): {
    gold: number; unlocked: number; cleared: number[]; basic: Record<string, number>; owned: string[]; cat: Record<string, number>; cheat?: unknown;
    skins: { owned: string[]; cadet: number; flame: string; bomb: string; goldOverFlame: boolean; goldOverBomb: boolean };
  };
  give(gold: number): void;
  audio(): { music: string | null; rate: number };
  net(): {
    report: { state: string; after: number } | null;
    lobby: { status: string; isHost: boolean; startAt: number | null; info: { code: string; host: string; mode: string; playing: boolean; members: { id: string; name: string }[] } | null; start(seed?: number): unknown };
    match: {
      mySeat: number; seatComing: boolean;
      stats(): { frame: number; desyncs: number; stalls: number; resyncs: number; away: string[]; waitingFor: string[] };
      session: { host: string; ended: boolean; takeovers(): unknown[] };
      world: { time: number; players: { bot?: unknown; dead: boolean }[] };
      seats: { label: string }[];
      result: { score: number } | null;
    } | null;
  } | null;
  netChecks(): [number, number][];
};
declare global {
  interface Window {
    __game: G;
  }
}

const errors: string[] = [];

async function boot(page: Page, query = '?debug=1', scene = 'Title'): Promise<void> {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(String(e.stack ?? e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(query);
  await page.waitForFunction((k) => !!window.__game && window.__game.game.scene.isActive(k), scene, { timeout: 30_000 });
  // The title menu slides in: let it land before clicking.
  if (scene === 'Title') await page.waitForTimeout(1000);
}

/** Dismiss intro cards (Enter) and wait out the level banner until the simulation is actually stepping. */
async function untilRunning(page: Page): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const t = await page.evaluate(() => window.__game.world()?.time ?? 0);
    await page.waitForTimeout(250);
    const t2 = await page.evaluate(() => window.__game.world()?.time ?? 0);
    if (t2 > t) return;
    await page.keyboard.press('Enter');
  }
  throw new Error('level never started running');
}

/** Click a UI button by its label in the given scene (finds the text object and clicks its screen position). */
async function clickLabel(page: Page, scene: string, label: string): Promise<void> {
  const pos = await page.evaluate(
    ({ scene, label }) => {
      const g = window.__game.game;
      type Obj = { type?: string; text?: string; list?: Obj[]; getBounds?: () => { centerX: number; centerY: number } };
      const find = (list: Obj[]): Obj | null => {
        for (const o of list) {
          if (o.type === 'Text' && o.text === label) return o;
          if (o.list) {
            const f = find(o.list);
            if (f) return f;
          }
        }
        return null;
      };
      const t = find(g.scene.getScene(scene).children.list as Obj[]);
      if (!t?.getBounds) return null;
      const b = t.getBounds();
      const r = (document.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect();
      return { x: r.left + (b.centerX / g.scale.width) * r.width, y: r.top + (b.centerY / g.scale.height) * r.height };
    },
    { scene, label },
  );
  expect(pos, `button "${label}" in ${scene}`).not.toBeNull();
  await page.mouse.click(pos!.x, pos!.y);
}

const active = (page: Page, key: string) => page.waitForFunction((k) => window.__game.game.scene.isActive(k), key, { timeout: 15_000 });

/** Main menu -> PLAY -> CAMPAIGN (the cards slide in, so wait for them). */
async function toCampaign(page: Page): Promise<void> {
  await clickLabel(page, 'Title', 'PLAY');
  await active(page, 'Menu');
  await page.waitForTimeout(700);
  await clickLabel(page, 'Menu', 'CAMPAIGN');
  await active(page, 'Campaign');
  await page.waitForTimeout(300);
}

/** A fake controller (the browser's Gamepad API), driven by the test through `window.__pad`. */
async function fakePad(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pad = {
      id: 'Test controller', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    (window as unknown as { __pad: typeof pad }).__pad = pad;
    navigator.getGamepads = () => [pad as unknown as Gamepad, null, null, null];
  });
}
const PAD = { A: 0, B: 1, X: 2, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;
async function padButton(page: Page, b: keyof typeof PAD, on: boolean): Promise<void> {
  await page.evaluate(([i, v]) => {
    const pad = (window as unknown as { __pad: { buttons: { pressed: boolean; value: number }[] } }).__pad;
    pad.buttons[i as number] = { pressed: v as boolean, value: v ? 1 : 0 };
  }, [PAD[b], on] as const);
}
async function padPress(page: Page, b: keyof typeof PAD, wait = 300): Promise<void> {
  await padButton(page, b, true);
  await page.waitForTimeout(100);
  await padButton(page, b, false);
  await page.waitForTimeout(wait);
}
async function padStick(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(([x, y]) => {
    (window as unknown as { __pad: { axes: number[] } }).__pad.axes = [x, y, 0, 0];
  }, [x, y] as const);
}

test.describe('desktop browser', () => {
  test('main menu -> play -> campaign -> start: level 1 plays with real input', async ({ page }) => {
    await boot(page);
    await toCampaign(page);
    await clickLabel(page, 'Campaign', 'START CAMPAIGN');
    await active(page, 'Play');
    await untilRunning(page);
    const start = await page.evaluate(() => ({ ...window.__game.world()!.player }));
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(500);
    await page.keyboard.up('ArrowDown');
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => ({ ...window.__game.world()!.player, level: window.__game.world()!.info.level }));
    expect(after.level).toBe(1);
    expect(Math.abs(after.x - start.x) + Math.abs(after.y - start.y)).toBeGreaterThan(0.3);
    expect(errors).toEqual([]);
  });

  test('keyboard: a direction held through the level card, the pause and back moves the cadet at once, no need to press it again (2026-12-18)', async ({ page }) => {
    // Playwright's held keys send no repeats, as some keyboards don't: only the first press is seen.
    await boot(page, '?debug=1&level=3', 'Play');
    // The level's card is up (the keys are off): right goes down and stays down, then Enter closes the card.
    await page.waitForTimeout(800);
    const x0 = await page.evaluate(() => window.__game.world()!.player.x);
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(200);
    for (let i = 0; i < 6 && (await page.evaluate(() => (window.__game.world() as unknown as { time: number }).time)) === 0; i++) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(600);
    const x1 = await page.evaluate(() => window.__game.world()!.player.x);
    expect(x1 - x0, 'moved right after the card without pressing right again').toBeGreaterThan(0.4);
    await page.keyboard.up('ArrowRight');
    // The pause: a way with room to walk (its bricks cleared), held from before the pause until after it.
    const key = await page.evaluate(() => {
      const w = window.__game.world() as unknown as { W: number; tiles: Uint8Array; player: { x: number; y: number } };
      const cx = Math.round(w.player.x);
      const cy = Math.round(w.player.y);
      const ways = [['ArrowUp', 0, -1], ['ArrowRight', 1, 0], ['ArrowDown', 0, 1], ['ArrowLeft', -1, 0]] as const;
      let best: (typeof ways)[number] = ways[1];
      let room = -1;
      for (const way of ways) {
        let n = 0;
        // Floor (0) or brick (2) for five cells.
        while (n < 5 && [0, 2].includes(w.tiles[(cy + way[2] * (n + 1)) * w.W + cx + way[1] * (n + 1)]!)) n++;
        if (n > room) [best, room] = [way, n];
      }
      for (let k = 1; k <= room; k++) w.tiles[(cy + best[2] * k) * w.W + cx + best[1] * k] = 0;
      return best[0];
    });
    const at = () => page.evaluate(() => ({ x: window.__game.world()!.player.x, y: window.__game.world()!.player.y }));
    const moved = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    await page.keyboard.down(key);
    await page.waitForTimeout(80);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const paused = await at();
    await page.waitForTimeout(400);
    expect(moved(await at(), paused), 'still while paused').toBeLessThan(1e-6);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    const after = await at();
    await page.keyboard.up(key);
    expect(moved(after, paused), `walked on (${key}) after the pause without pressing again`).toBeGreaterThan(0.3);
    expect(errors).toEqual([]);
  });

  test('keyboard: three keys at once (a diagonal and the bomb key) all reach the game', async ({ page }) => {
    // The game reads any number of held keys; a keyboard that can't send a combination (key ghosting) is out of its
    // reach, and /dev/keys.html shows what a keyboard really sends.
    await boot(page, '?debug=1&level=3&nointro=1', 'Play');
    await untilRunning(page);
    const start = await page.evaluate(() => ({ ...window.__game.world()!.player }));
    await page.keyboard.down('ArrowUp');
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(120);
    await page.keyboard.down('Space');
    await page.waitForTimeout(120);
    const bombs = await page.evaluate(() => (window.__game.world() as unknown as { bombs: unknown[] }).bombs.length);
    await page.waitForTimeout(250);
    await page.keyboard.up('Space');
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('ArrowUp');
    const end = await page.evaluate(() => ({ ...window.__game.world()!.player }));
    expect(bombs).toBe(1);
    expect(end.x - start.x).toBeGreaterThan(0.3);
    expect(start.y - end.y).toBeGreaterThan(0.3);
    expect(errors).toEqual([]);
  });

  test('win -> result card -> next level, progress saved across reload', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'));
    await page.evaluate(() => window.__game.play(1));
    await active(page, 'Play');
    await untilRunning(page);
    await page.evaluate(() => window.__game.win());
    await page.waitForFunction(() => window.__game.world()?.status === 'won', null, { timeout: 15_000 });
    await page.waitForTimeout(1200);
    await clickLabel(page, 'Hud', 'NEXT');
    await page.waitForFunction(() => window.__game.world()?.info.level === 2, null, { timeout: 15_000 });
    const p = await page.evaluate(() => window.__game.progress());
    expect(p.cleared).toContain(1);
    expect(p.unlocked).toBeGreaterThanOrEqual(2);
    expect(p.gold).toBeGreaterThan(0);
    await page.waitForTimeout(600); // let the async save land
    await page.reload();
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'));
    const q = await page.evaluate(() => window.__game.progress());
    expect(q.cleared).toContain(1);
    expect(q.gold).toBe(p.gold);
    expect(errors).toEqual([]);
  });

  test('a win is saved the instant it happens, even if you leave during the victory animation', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'));
    await page.evaluate(() => window.__game.play(4));
    await active(page, 'Play');
    await untilRunning(page);
    await page.evaluate(() => window.__game.win());
    await page.waitForTimeout(700); // the save is async; well before the result card
    await page.reload();
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'));
    const p = await page.evaluate(() => window.__game.progress());
    expect(p.cleared).toContain(4);
    expect(errors).toEqual([]);
  });

  test('death -> mission failed -> retry', async ({ page }) => {
    await boot(page, '?debug=1&level=5&nointro=1', 'Play');
    await untilRunning(page);
    await page.evaluate(() => {
      window.__game.world()!.player.hp = 1;
    });
    await page.keyboard.press('Space'); // stand on your own bomb
    await page.waitForFunction(() => window.__game.world()?.status === 'lost', null, { timeout: 15_000 });
    await page.waitForTimeout(1200);
    await clickLabel(page, 'Hud', 'RETRY');
    await page.waitForFunction(() => window.__game.world()?.status === 'play' && !window.__game.world()!.player.dead, null, { timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  test('touch: joystick drag moves the cadet, bomb button lays a bomb', async ({ page }) => {
    await boot(page, '?debug=1&level=5&nointro=1&touch=1', 'Play');
    await untilRunning(page);
    const box = (await page.locator('canvas').boundingBox())!;
    const start = await page.evaluate(() => ({ ...window.__game.world()!.player }));
    // Drag right on the left half: the floating joystick.
    const sx = box.x + box.width * 0.2;
    const sy = box.y + box.height * 0.6;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(sx + k * 12, sy);
    await page.waitForTimeout(700);
    await page.mouse.up();
    const moved = await page.evaluate(() => ({ ...window.__game.world()!.player }));
    expect(moved.x - start.x).toBeGreaterThan(0.5);
    // Tap the bomb button (bottom right).
    const btn = await page.evaluate(() => {
      const hud = window.__game.game.scene.getScene('Hud') as unknown as { btns: { kind: string; x: number; y: number }[] };
      const b = hud.btns.find((x) => x.kind === 'bomb')!;
      const g = window.__game.game;
      const r = (document.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect();
      return { x: r.left + (b.x / g.scale.width) * r.width, y: r.top + (b.y / g.scale.height) * r.height };
    });
    await page.mouse.click(btn.x, btn.y);
    await page.waitForTimeout(200);
    const bombs = await page.evaluate(() => (window.__game.world() as unknown as { bombs: unknown[] }).bombs.length);
    expect(bombs).toBe(1);
    expect(errors).toEqual([]);
  });

  test('map and workshop: buying an upgrade spends gold', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.__game.give(5000));
    await toCampaign(page);
    await clickLabel(page, 'Campaign', 'LEVEL MAP');
    await active(page, 'Map');
    await clickLabel(page, 'Map', 'GEAR SHOP');
    await active(page, 'Workshop');
    const before = await page.evaluate(() => ({ gold: window.__game.progress().gold, hp: window.__game.progress().basic.hp ?? 0 }));
    // Click the price button sitting under the MAX HP card (same column, lower down).
    const target = await page.evaluate(() => {
      type Obj = { type?: string; text?: string; list?: Obj[]; parentContainer?: unknown; getBounds?: () => { centerX: number; centerY: number } };
      const texts: Obj[] = [];
      const walk = (l: Obj[]) => l.forEach((o) => { if (o.type === 'Text') texts.push(o); if (o.list) walk(o.list); });
      walk(window.__game.game.scene.getScene('Workshop').children.list as Obj[]);
      const name = texts.find((t) => t.text === 'MAX HP')!.getBounds!();
      const prices = texts.filter((t) => t.parentContainer && /^\d+$/.test(t.text ?? '')).map((t) => t.getBounds!());
      const p = prices.sort((a, b) => Math.abs(a.centerX - name.centerX) - Math.abs(b.centerX - name.centerX))[0]!;
      const g = window.__game.game;
      const r = (document.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect();
      return { x: r.left + (p.centerX / g.scale.width) * r.width, y: r.top + (p.centerY / g.scale.height) * r.height };
    });
    await page.mouse.click(target.x, target.y);
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => ({ gold: window.__game.progress().gold, hp: window.__game.progress().basic.hp ?? 0 }));
    expect(after.hp).toBe(before.hp + 1);
    expect(after.gold).toBeLessThan(before.gold);
    await clickLabel(page, 'Workshop', 'SPECIALS');
    await page.waitForTimeout(300);
    expect(errors).toEqual([]);
  });

  test('gear shop: the fuse slider picks a fuse and keeps it; in a paused level it asks first, CANCEL changes nothing (owner, 2026-12-29)', async ({ page }) => {
    await boot(page);
    const fuse = () => page.evaluate(() => (window.__game.progress() as unknown as { fuse: number }).fuse);
    const open = (live: number | null) => page.evaluate((live) => {
      const p = window.__game.progress() as unknown as { fuse: number; basic: Record<string, number> };
      p.basic.fuse = 4;
      p.fuse = 18;
      const m = window.__game.game.scene as unknown as {
        getScenes(active: boolean): { scene: { key: string } }[]; stop(key: string): void; start(key: string, data: object): void;
      };
      for (const s of m.getScenes(true)) m.stop(s.scene.key);
      m.start('Workshop', { tab: 'basic', from: 'Campaign', live });
    }, live);
    // The game reads the mouse once a frame, and the test browser can be slow: a few frames between the steps.
    const frames = () => page.evaluate(() => new Promise<void>((done) => {
      let n = 4;
      const next = () => (n-- > 0 ? requestAnimationFrame(next) : done());
      next();
    }));
    // The slider lies under its caption: drag from there to one side.
    const drag = async (dx: number) => {
      const at = await page.evaluate(() => {
        type Obj = { type?: string; text?: string; getBounds?: () => { centerX: number; bottom: number } };
        const cap = (window.__game.game.scene.getScene('Workshop').children.list as Obj[]).find((o) => o.type === 'Text' && o.text?.startsWith('Your bombs:'))!.getBounds!();
        return { x: cap.centerX, y: cap.bottom + 17 };
      });
      await page.mouse.move(at.x, at.y);
      await frames();
      await page.mouse.down();
      await frames();
      await page.mouse.move(at.x + dx, at.y, { steps: 6 });
      await frames();
      await page.mouse.up();
      await frames();
      await page.waitForTimeout(250);
    };
    await open(null);
    await active(page, 'Workshop');
    await page.waitForTimeout(300);
    await drag(-150);
    expect(await fuse()).toBe(16);
    // Let go past the edge of the window: it still counts.
    await drag(150);
    expect(await fuse()).toBe(20);
    await open(1);
    await page.waitForTimeout(400);
    await drag(-150);
    expect(await fuse()).toBe(18);
    await clickLabel(page, 'Workshop', 'CANCEL');
    await page.waitForTimeout(400);
    expect(await fuse()).toBe(18);
    await drag(-150);
    await clickLabel(page, 'Workshop', 'CONTINUE');
    await page.waitForTimeout(250);
    expect(await fuse()).toBe(16);
    expect(errors).toEqual([]);
  });

  test('level map: locked levels cannot be opened and show nothing on hover', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const p = window.__game.progress();
      p.cleared = [1, 2, 3];
      p.unlocked = 4;
    });
    await toCampaign(page);
    await clickLabel(page, 'Campaign', 'LEVEL MAP');
    await active(page, 'Map');
    await page.waitForTimeout(500);
    // Screen position of a stop (the centre of its node), and the info strip's text.
    const stop = async (lv: number) => {
      const pos = await page.evaluate((lv) => {
        type Obj = { type?: string; text?: string; list?: Obj[]; parentContainer?: { x: number; y: number } | null };
        const find = (list: Obj[]): Obj | null => {
          for (const o of list) {
            if (o.type === 'Text' && o.text === String(lv)) return o;
            const f = o.list ? find(o.list) : null;
            if (f) return f;
          }
          return null;
        };
        const g = window.__game.game;
        const node = find(g.scene.getScene('Map').children.list as Obj[])?.parentContainer;
        if (!node) return null;
        const r = (document.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect();
        return { x: r.left + (node.x / g.scale.width) * r.width, y: r.top + (node.y / g.scale.height) * r.height };
      }, lv);
      expect(pos, `stop ${lv}`).not.toBeNull();
      return pos!;
    };
    const strip = () => page.evaluate(() => {
      type Obj = { type?: string; text?: string; list?: Obj[] };
      const find = (list: Obj[]): string | null => {
        for (const o of list) {
          if (o.type === 'Text' && /^(LEVEL \d|SECTOR LOCKED)/.test(o.text ?? '')) return o.text ?? null;
          const f = o.list ? find(o.list) : null;
          if (f) return f;
        }
        return null;
      };
      return find(window.__game.game.scene.getScene('Map').children.list as Obj[]);
    });
    expect(await strip()).toMatch(/^LEVEL 4 /);
    // An open stop shows its details on hover...
    const s2 = await stop(2);
    await page.mouse.move(s2.x, s2.y);
    await page.waitForTimeout(300);
    expect(await strip()).toMatch(/^LEVEL 2 /);
    // ...a locked one shows nothing and can't be opened.
    const s6 = await stop(6);
    await page.mouse.move(s6.x, s6.y);
    await page.waitForTimeout(300);
    expect(await strip()).toMatch(/^LEVEL 4 /);
    await page.mouse.click(s6.x, s6.y);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => window.__game.game.scene.isActive('Map'))).toBe(true);
    // The level you're on opens.
    const s4 = await stop(4);
    await page.mouse.click(s4.x, s4.y);
    await page.waitForFunction(() => window.__game.world()?.info.level === 4, null, { timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  test('pause menu: settings open on top of it and keep it paused through tab changes; workshop is reachable', async ({ page }) => {
    await boot(page, '?debug=1&level=3&nointro=1', 'Play');
    await untilRunning(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await clickLabel(page, 'Hud', 'SETTINGS');
    await active(page, 'Settings');
    // Drawn after (above) the HUD and its pause menu.
    const order = await page.evaluate(() => {
      const keys = (window.__game.game.scene as unknown as { scenes: { sys: { settings: { key: string } } }[] }).scenes.map((x) => x.sys.settings.key);
      return { hud: keys.indexOf('Hud'), settings: keys.indexOf('Settings') };
    });
    expect(order.settings).toBeGreaterThan(order.hud);
    // Switching tabs rebuilds the overlay: the HUD under it must stay paused until DONE.
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(400);
    await clickLabel(page, 'Settings', 'GENERAL');
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__game.game.scene.isActive('Hud'))).toBe(false);
    await clickLabel(page, 'Settings', 'DONE');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__game.game.scene.isActive('Hud'))).toBe(true);
    await clickLabel(page, 'Hud', 'GEAR SHOP');
    await active(page, 'Workshop');
    expect(errors).toEqual([]);
  });

  test('pause menu: quit goes to the main menu (owner)', async ({ page }) => {
    await boot(page, '?debug=1&level=3&nointro=1', 'Play');
    await untilRunning(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await clickLabel(page, 'Hud', 'QUIT TO MAIN MENU');
    await active(page, 'Title');
    expect(await page.evaluate(() => window.__game.game.scene.isActive('Play'))).toBe(false);
    expect(errors).toEqual([]);
  });

  test('keyboard only: through the menus to the Battle setup; a change is saved; Esc backs out', async ({ page }) => {
    await boot(page);
    const scenes = () => page.evaluate(() => (window.__game.game.scene as unknown as { getScenes(a: boolean): { scene: { key: string } }[] }).getScenes(true).map((s) => s.scene.key).join(','));
    await page.keyboard.press('Enter'); // PLAY
    await active(page, 'Menu');
    await page.waitForTimeout(600);
    await page.keyboard.press('ArrowRight'); // CAMPAIGN -> BATTLE
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    await page.keyboard.press('Enter'); // LOCAL PLAY
    await active(page, 'BattleSetup');
    await page.waitForTimeout(300);
    await page.keyboard.press('ArrowRight'); // TYPE: NONE -> ICE
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight'); // HAZARDS: CLASSIC -> ESCALATING
    await page.waitForTimeout(700); // the save is async
    const b = await page.evaluate(() => (window.__game.progress() as unknown as { modes: { battle: { arena: string; hazards: string } } }).modes.battle);
    expect(b).toEqual(expect.objectContaining({ arena: 'ice', hazards: 'escalating' }));
    await page.reload();
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'));
    const saved = await page.evaluate(() => (window.__game.progress() as unknown as { modes: { battle: { arena: string } } }).modes.battle.arena);
    expect(saved).toBe('ice');
    await page.waitForTimeout(1000);
    await page.keyboard.press('Enter');
    await active(page, 'Menu');
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    await active(page, 'Title');
    expect(await scenes()).toBe('Title');
    expect(errors).toEqual([]);
  });

  test('controller: menus with the D-pad and A/B; in a level the stick moves, A lays a bomb, Start pauses and resumes', async ({ page }) => {
    await fakePad(page);
    await boot(page);
    await padPress(page, 'A', 700); // PLAY
    await active(page, 'Menu');
    await padPress(page, 'RIGHT'); // CAMPAIGN -> BATTLE
    await padPress(page, 'A', 700);
    expect(await page.evaluate(() => (window.__game.game.scene.getScene('Menu') as unknown as { menu: string }).menu)).toBe('battle');
    await padPress(page, 'B', 700); // back to PLAY
    await padPress(page, 'B', 700); // back to the main menu
    await active(page, 'Title');
    // A level, no intro cards.
    await page.evaluate(() => window.__game.play(5));
    await page.waitForFunction(() => window.__game.world()?.info.level === 5, null, { timeout: 15_000 });
    await page.waitForTimeout(1000);
    for (let i = 0; i < 6 && !(await page.evaluate(() => (window.__game.world()?.time ?? 0) > 0.3)); i++) await padPress(page, 'A', 500);
    const start = await page.evaluate(() => ({ ...window.__game.world()!.player }));
    const bombs0 = await page.evaluate(() => (window.__game.world() as unknown as { bombs: unknown[] }).bombs.length);
    await padStick(page, 1, 0.1);
    await page.waitForTimeout(500);
    await padStick(page, 0, 0);
    await padPress(page, 'A', 200);
    const after = await page.evaluate(() => ({ ...window.__game.world()!.player, bombs: (window.__game.world() as unknown as { bombs: unknown[] }).bombs.length }));
    expect(Math.abs(after.x - start.x) + Math.abs(after.y - start.y)).toBeGreaterThan(0.3);
    expect(after.bombs).toBe(bombs0 + 1);
    await padPress(page, 'START', 300);
    expect(await page.evaluate(() => (window.__game.game.scene.getScene('Play') as unknown as { paused: boolean }).paused)).toBe(true);
    await padPress(page, 'START', 300);
    expect(await page.evaluate(() => (window.__game.game.scene.getScene('Play') as unknown as { paused: boolean }).paused)).toBe(false);
    expect(errors).toEqual([]);
  });

  test('main menu show (owner): a whole loop runs: the bomb flies off, the blast goes up and the patrol is blown to bits', async ({ page }) => {
    test.setTimeout(60_000);
    await boot(page);
    // Watch one full cycle (9 s) of the show: the bomb in flight, the blast's parts, robots walking the valley, and
    // the pieces they are blown into.
    const seen = await page.evaluate(async () => {
      type Stats = { flying: boolean; blast: number; walking: number; pieces: number };
      const scene = window.__game.game.scene.getScene('Title') as unknown as { show: { stats(): Stats } };
      const most = { flying: false, blast: 0, walking: 0, pieces: 0 };
      const t0 = performance.now();
      while (performance.now() - t0 < 10_000) {
        const s = scene.show.stats();
        most.flying ||= s.flying;
        most.blast = Math.max(most.blast, s.blast);
        most.walking = Math.max(most.walking, s.walking);
        most.pieces = Math.max(most.pieces, s.pieces);
        await new Promise((r) => setTimeout(r, 50));
      }
      return most;
    });
    expect(seen.flying).toBe(true);
    expect(seen.blast).toBeGreaterThan(20);
    expect(seen.walking).toBeGreaterThanOrEqual(3);
    expect(seen.pieces).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  });

  test('cheat (owner): MAXOUT on the main menu opens every level and maxes everything; typed again, the save is back', async ({ page }) => {
    await boot(page);
    const before = await page.evaluate(() => JSON.stringify(window.__game.progress()));
    await page.keyboard.type('MAXOUT', { delay: 40 });
    await page.waitForFunction(() => !!window.__game.progress().cheat);
    const on = await page.evaluate(() => {
      const p = window.__game.progress();
      return { owned: p.owned.length, range: p.basic.range, cat: p.cat.bomb, looks: p.skins.owned.length };
    });
    // No looks from Cosmetics, though (owner, 2026-12-17: they are to be traded on Steam).
    expect(on).toEqual({ owned: 12, range: 10, cat: 5, looks: 0 });
    // The last sector's levels open from the map (149: boss stops carry the boss instead of a number).
    type Scn = { scene: { start(k: string, d?: object): void } };
    await page.evaluate(() => (window.__game.game.scene.getScene('Title') as unknown as Scn).scene.start('Map', { page: 5 }));
    await active(page, 'Map');
    await page.waitForTimeout(500);
    const pos = await page.evaluate(() => {
      type Obj = { type?: string; text?: string; list?: Obj[]; parentContainer?: { x: number; y: number } | null };
      const find = (list: Obj[]): Obj | null => {
        for (const o of list) {
          if (o.type === 'Text' && o.text === '149') return o;
          const f = o.list ? find(o.list) : null;
          if (f) return f;
        }
        return null;
      };
      const g = window.__game.game;
      const node = find(g.scene.getScene('Map').children.list as Obj[])?.parentContainer;
      if (!node) return null;
      const r = (document.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect();
      return { x: r.left + (node.x / g.scale.width) * r.width, y: r.top + (node.y / g.scale.height) * r.height };
    });
    expect(pos).not.toBeNull();
    await page.mouse.click(pos!.x, pos!.y);
    await page.waitForFunction(() => window.__game.world()?.info.level === 149, null, { timeout: 15_000 });
    // Typed again on the main menu (after a restart: the cheat was saved), the save is back as it was.
    await page.reload();
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'), null, { timeout: 30_000 });
    expect(await page.evaluate(() => !!window.__game.progress().cheat)).toBe(true);
    await page.keyboard.type('MAXOUT', { delay: 40 });
    await page.waitForFunction(() => !window.__game.progress().cheat);
    expect(await page.evaluate(() => JSON.stringify(window.__game.progress()))).toBe(before);
    expect(errors).toEqual([]);
  });

  test('every new screen opens without errors (Play, Campaign, co-op, Battle and Survival setups, credits, Cosmetics, settings)', async ({ page }) => {
    await boot(page);
    for (const [key, data] of [
      ['Menu', { menu: 'play' }], ['Campaign', {}], ['Menu', { menu: 'coop' }], ['Menu', { menu: 'battle' }], ['BattleSetup', {}],
      ['Menu', { menu: 'survival' }], ['SurvivalSetup', {}], ['Scores', {}], ['Scores', { type: 'ice', coop: true }], ['Scores', { tab: 'coop', from: 'Title' }], ['Credits', {}], ['Cosmetics', { tab: 'flame' }], ['Cosmetics', { tab: 'bomb' }],
      ['Title', {}],
    ] as const) {
      await page.evaluate(([k, d]) => {
        const g = window.__game.game.scene as unknown as { getScenes(a: boolean): { scene: { start(k: string, d: object): void } }[] };
        g.getScenes(true)[0]!.scene.start(k, d);
      }, [key, data] as const);
      await active(page, key);
      await page.waitForTimeout(400);
    }
    await clickLabel(page, 'Title', 'SETTINGS');
    await active(page, 'Settings');
    await clickLabel(page, 'Settings', 'CONTROLS');
    await page.waitForTimeout(300);
    await clickLabel(page, 'Settings', 'DONE');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__game.game.scene.isActive('Title'))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('every level type and a boss boot and run without errors, each with its own music (owner)', async ({ page }) => {
    test.setTimeout(180_000);
    await boot(page);
    // A key press lets the audio start (browsers wait for a gesture).
    await page.keyboard.press('Shift');
    const track: Record<string, string> = {
      regular: 'musicLevel', ice: 'musicIce', conveyor: 'musicConveyor', teleport: 'musicTeleport', quantum: 'musicQuantum',
      laser: 'musicLaser', water: 'musicWater', asteroid: 'musicAsteroid', train: 'musicTrain', toxic: 'musicToxic',
    };
    const seen = new Set<string>();
    // Later levels of several types and bosses, then the level that introduces each type (so all ten are heard).
    for (const level of [13, 22, 31, 43, 52, 61, 73, 82, 91, 10, 150, 1, 12, 14, 16, 18, 24, 26, 28]) {
      await page.evaluate((l) => window.__game.play(l), level);
      await page.waitForFunction((l) => window.__game.world()?.info.level === l, level, { timeout: 15_000 });
      const type = await page.evaluate(() => window.__game.world()!.info.type);
      // Its track decodes and starts (boss levels too: their level music plays until the boss shows up).
      await page.waitForFunction((want) => window.__game.audio().music === want, track[type]!, { timeout: 15_000 });
      seen.add(type);
      await page.waitForTimeout(1500);
      const w = await page.evaluate(() => ({ status: window.__game.world()!.status }));
      expect(['play', 'lost', 'won'], `level ${level}`).toContain(w.status);
    }
    expect(seen.size).toBe(10);
    // The audio runs at the music's own rate, so no track is resampled while it plays.
    expect(await page.evaluate(() => window.__game.audio().rate)).toBe(44100);
    expect(errors).toEqual([]);
  });
});

/** Two fake controllers (pads 0 and 1), driven through `window.__pads`. */
async function fakePads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pad = (index: number) => ({
      id: `Test controller ${index}`, index, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    });
    const pads = [pad(0), pad(1)];
    (window as unknown as { __pads: typeof pads }).__pads = pads;
    navigator.getGamepads = () => pads as unknown as Gamepad[];
  });
}
async function tapA(page: Page, i: number): Promise<void> {
  const set = (on: boolean) => page.evaluate(([i, on]) => {
    (window as unknown as { __pads: { buttons: { pressed: boolean; value: number }[] }[] }).__pads[i as number]!.buttons[0] = { pressed: on as boolean, value: on ? 1 : 0 };
  }, [i, on] as const);
  await set(true);
  await page.waitForTimeout(120);
  await set(false);
  await page.waitForTimeout(300);
}

type Coop = {
  coop(level: number, devices: string[]): void;
  hurt(pid: number, dmg: number): void;
};

test.describe('power-ups (owner, 2026-12-17)', () => {
  test('leaving a level with popups on screen: the next level starts and runs (2026-12-23: it threw and the change of scene broke)', async ({ page }) => {
    await boot(page, '?debug=1&nointro=1');
    await page.evaluate(() => window.__game.play(3));
    await active(page, 'Play');
    await untilRunning(page);
    await page.evaluate(() => {
      const hud = window.__game.game.scene.getScene('Hud') as unknown as { toastPublic(s: string, c: string): void; upgradeToast(s: string, id: string | null): void };
      hud.toastPublic('PORTAL FOUND!', '#ffffff');
      hud.upgradeToast('BOMB +1', null);
    });
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__game.play(4));
    await page.waitForFunction(() => window.__game.world()?.info.level === 4);
    await untilRunning(page);
    expect(errors).toEqual([]);
  });

  test('the hidden upgrade picked up: a banner with "permanent upgrade", but not when everything is maxed and it pays scraps', async ({ page }) => {
    await boot(page, '?debug=1&nointro=1');
    for (const maxed of [false, true]) {
      await page.evaluate((maxed) => {
        const p = window.__game.progress() as unknown as { basic: Record<string, number>; found: number[] };
        for (const k of Object.keys(p.basic)) p.basic[k] = maxed ? (k === 'damage' || k === 'hp' ? 80 : 10) : 0;
        p.found = [];
        window.__game.play(5);
      }, maxed);
      await active(page, 'Play');
      await untilRunning(page);
      // The level's hidden upgrade at the cadet's feet, as if its brick had just broken there.
      await page.evaluate(() => {
        const w = window.__game.world() as unknown as { player: { x: number; y: number; safeT?: number }; pickups: object[]; nextId: number; robots: unknown[] };
        w.robots = [];
        w.player.safeT = 1e9;
        w.pickups.push({ id: w.nextId++, kind: 'upgrade', x: Math.round(w.player.x), y: Math.round(w.player.y), amount: 1, age: 1, slideDir: null });
      });
      await page.waitForTimeout(400);
      const texts = await page.evaluate(() => {
        type Obj = { type?: string; text?: string; list?: Obj[] };
        const out: string[] = [];
        const walk = (l: Obj[]) => l.forEach((o) => { if (o.type === 'Text' && o.text) out.push(o.text); if (o.list) walk(o.list); });
        walk(window.__game.game.scene.getScene('Hud').children.list as Obj[]);
        return out;
      });
      expect(texts.includes('PERMANENT UPGRADE'), `maxed ${maxed}`).toBe(!maxed);
      expect(texts.some((t) => /^\+\d+ SCRAPS!$/.test(t)), `maxed ${maxed}`).toBe(maxed);
    }
    expect(errors).toEqual([]);
  });
});

test.describe('same screen (game modes, owner)', () => {
  test('the lobby: a key set and a controller join, both ready up, and the co-op level starts with two cadets', async ({ page }) => {
    await fakePads(page);
    await boot(page);
    await page.evaluate(() => {
      const g = window.__game.game as unknown as { scene: { stop(k: string): void; start(k: string, d?: object): void } };
      g.scene.stop('Title');
      g.scene.start('Menu', { menu: 'coop' });
    });
    await active(page, 'Menu');
    await page.waitForTimeout(700);
    await clickLabel(page, 'Menu', 'SAME SCREEN');
    await active(page, 'Lobby');
    await page.waitForTimeout(500);
    const seats = () => page.evaluate(() => (window.__game.game.scene.getScene('Lobby') as unknown as { seats: { device: { kind: string }; ready: boolean }[] }).seats);
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    await tapA(page, 1);
    expect((await seats()).map((s) => s.device.kind)).toEqual(['keys', 'pad']);
    // B leaves, A joins again.
    const setB = (on: boolean) => page.evaluate((on) => {
      (window as unknown as { __pads: { buttons: { pressed: boolean; value: number }[] }[] }).__pads[1]!.buttons[1] = { pressed: on, value: on ? 1 : 0 };
    }, on);
    await setB(true);
    await page.waitForTimeout(120);
    await setB(false);
    await page.waitForTimeout(300);
    expect((await seats()).length).toBe(1);
    await tapA(page, 1);
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    await tapA(page, 1);
    expect((await seats()).every((s) => s.ready)).toBe(true);
    await active(page, 'Play');
    await page.waitForFunction(() => (window.__game.world() as unknown as { players?: unknown[] } | undefined)?.players?.length === 2, null, { timeout: 15_000 });
    expect(await page.evaluate(() => (window.__game.world() as unknown as { mode: string }).mode)).toBe('coop');
    expect(errors).toEqual([]);
  });

  test('co-op: each player has their own keys, the screen splits and joins, and a downed cadet is revived by a teammate', async ({ page }) => {
    await boot(page, '?debug=1&nointro=1');
    // A wide level (50 columns), its teleport pads taken out below.
    await page.evaluate(() => (window.__game as unknown as Coop).coop(75, ['keys1', 'keys2']));
    await page.waitForFunction(() => ((window.__game.world() as unknown as { players?: unknown[] } | undefined)?.players?.length ?? 0) === 2, null, { timeout: 15_000 });
    await page.waitForTimeout(800);
    // An open floor and no robots, so nothing gets in the way.
    await page.evaluate(() => {
      const w = (window.__game.world() as unknown as { W: number; H: number; tiles: Uint8Array; robots: unknown[]; hazards: { pads: unknown[] }; players: { x: number; y: number }[] });
      w.robots = [];
      w.hazards.pads = [];
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = 0;
      w.players[0]!.x = 3;
      w.players[0]!.y = 5;
      w.players[1]!.x = 3;
      w.players[1]!.y = 9;
    });
    const at = () => page.evaluate(() => (window.__game.world() as unknown as { players: { x: number; y: number }[] }).players.map((p) => ({ x: p.x, y: p.y })));
    // Player 2's arrows move only player 2; player 1's D moves only player 1.
    let a = await at();
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(450);
    await page.keyboard.up('ArrowRight');
    let b = await at();
    expect(b[1]!.x - a[1]!.x).toBeGreaterThan(0.5);
    expect(Math.abs(b[0]!.x - a[0]!.x)).toBeLessThan(0.05);
    a = b;
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(450);
    await page.keyboard.up('KeyD');
    b = await at();
    expect(b[0]!.x - a[0]!.x).toBeGreaterThan(0.5);
    expect(Math.abs(b[1]!.x - a[1]!.x)).toBeLessThan(0.3);
    // Far apart, the screen splits in two; back together, it is whole again.
    const mode = () => page.evaluate(() => (window.__game.game.scene.getScene('Play') as unknown as { split: { mode: string } }).split.mode);
    await page.evaluate(() => { (window.__game.world() as unknown as { players: { x: number }[] }).players[1]!.x = 44; });
    await page.waitForTimeout(1200);
    expect(await mode()).toBe('two');
    expect(await page.evaluate(() => (window.__game.world() as unknown as { viewSpans: unknown[] }).viewSpans.length)).toBe(2);
    await page.evaluate(() => { (window.__game.world() as unknown as { players: { x: number }[] }).players[1]!.x = 6; });
    await page.waitForTimeout(2500);
    expect(await mode()).toBe('one');
    // Player 1 goes down; player 2 stands by them for 5 seconds and brings them back.
    await page.evaluate(() => (window.__game as unknown as Coop).hurt(0, 99999));
    let ps = await page.evaluate(() => (window.__game.world() as unknown as { players: { dead: boolean; downed?: boolean; hp: number }[] }).players);
    expect(ps[0]!.downed).toBe(true);
    await page.evaluate(() => {
      const w = window.__game.world() as unknown as { players: { x: number; y: number }[] };
      w.players[1]!.x = Math.round(w.players[0]!.x) + 1;
      w.players[1]!.y = Math.round(w.players[0]!.y);
    });
    await page.waitForTimeout(5800);
    ps = await page.evaluate(() => (window.__game.world() as unknown as { players: { dead: boolean; downed?: boolean; hp: number }[] }).players);
    expect(ps[0]!.dead).toBe(false);
    expect(ps[0]!.downed).toBe(false);
    expect(ps[0]!.hp).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
});

test.describe('battle (game modes, owner)', () => {
  test('START from the setup: a round against three bots who blast bricks; the last one standing wins it and the next round starts', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const g = window.__game.game as unknown as { scene: { stop(k: string): void; start(k: string, d?: object): void } };
      g.scene.stop('Title');
      g.scene.start('BattleSetup');
    });
    await active(page, 'BattleSetup');
    await page.waitForTimeout(500);
    await clickLabel(page, 'BattleSetup', 'START BATTLE');
    await active(page, 'Play');
    type BW = { mode: string; status: string; time: number; bricksBroken: number; bombs: unknown[]; players: { bot?: object; dead: boolean; id: number }[]; battle: { winner?: number | null } };
    const bw = () => page.evaluate(() => window.__game.world() as unknown as BW);
    await page.waitForFunction(() => ((window.__game.world() as unknown as { time: number } | undefined)?.time ?? 0) > 6, null, { timeout: 20_000 });
    let w = await bw();
    expect(w.mode).toBe('battle');
    expect(w.players.length).toBe(4);
    expect(w.players.filter((p) => p.bot).length).toBe(3);
    expect(w.bricksBroken).toBeGreaterThan(0);
    // Everyone but the last bot goes down: it wins the round.
    await page.evaluate(() => {
      const g = window.__game as unknown as { hurt(pid: number, dmg: number): void; world(): { players: { id: number }[] } };
      for (const p of g.world().players.slice(0, 3)) g.hurt(p.id, 99);
    });
    await page.waitForFunction(() => (window.__game.world() as unknown as { status: string }).status === 'won', null, { timeout: 10_000 });
    w = await bw();
    expect(w.battle.winner).toBe(103);
    await clickLabel(page, 'Hud', 'NEXT ROUND');
    await page.waitForFunction(() => (window.__game.game.scene.getScene('Play') as unknown as { match?: { round: number } }).match?.round === 2, null, { timeout: 10_000 });
    const m = await page.evaluate(() => (window.__game.game.scene.getScene('Play') as unknown as { match: { wins: Record<string, number> } }).match.wins);
    expect(m).toEqual({ 103: 1 });
    expect(errors).toEqual([]);
  });
});

test.describe('cosmetics (owner, 2026-12-17)', () => {
  test('from the main menu: too dear says so; with the scraps a card asks, BUY takes them and you wear it; your look is kept', async ({ page }) => {
    await boot(page);
    await clickLabel(page, 'Title', 'COSMETICS');
    await active(page, 'Cosmetics');
    await page.waitForTimeout(400);
    // The cheapest suit costs ten replays of level 150 (owner), shown short.
    await clickLabel(page, 'Cosmetics', '81K');
    await page.waitForTimeout(300);
    // Not enough scraps: nothing happens but a line saying so.
    await clickLabel(page, 'Cosmetics', 'YELLOW');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__game.progress().skins.owned)).toEqual([]);
    // With them: a card first (CANCEL leaves it), then BUY.
    await page.evaluate(() => window.__game.give(100_000));
    await clickLabel(page, 'Cosmetics', 'YELLOW');
    await page.waitForTimeout(400);
    await clickLabel(page, 'Cosmetics', 'CANCEL');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__game.progress().gold)).toBe(100_000);
    await clickLabel(page, 'Cosmetics', 'YELLOW');
    await page.waitForTimeout(400);
    await clickLabel(page, 'Cosmetics', 'BUY');
    await page.waitForTimeout(500);
    let p = await page.evaluate(() => window.__game.progress());
    expect(p.skins.owned).toEqual(['cadet:1']);
    expect(p.skins.cadet).toBe(1);
    expect(p.gold).toBe(19_000);
    // Blue again, and back to yellow: owned, so no card and no charge.
    await clickLabel(page, 'Cosmetics', 'BLUE');
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__game.progress().skins.cadet)).toBe(0);
    await clickLabel(page, 'Cosmetics', 'YELLOW');
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__game.progress().skins.cadet)).toBe(1);
    // Keys: E to the next tab (flames), and the Golden Flame switch there: off by default (owner), on when chosen.
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window.__game.game.scene.getScene('Cosmetics') as unknown as { tab: string }).tab)).toBe('flame');
    await clickLabel(page, 'Cosmetics', 'OFF');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__game.progress().skins.goldOverFlame)).toBe(true);
    // The bombs' switch is its own, and still off.
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window.__game.game.scene.getScene('Cosmetics') as unknown as { tab: string }).tab)).toBe('bomb');
    const shown = await page.evaluate(() => {
      type Obj = { type?: string; text?: string; list?: Obj[] };
      const all = (list: Obj[]): string[] => list.flatMap((o) => [...(o.type === 'Text' && o.text ? [o.text] : []), ...(o.list ? all(o.list) : [])]);
      return all(window.__game.game.scene.getScene('Cosmetics').children.list as Obj[]);
    });
    expect(shown).toContain('OFF');
    expect(shown).not.toContain('ON');
    // Saved: after a reload the suit is still yours, and the main menu's cadet wears it.
    await page.reload();
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'), null, { timeout: 30_000 });
    p = await page.evaluate(() => window.__game.progress());
    expect(p.skins).toMatchObject({ owned: ['cadet:1'], cadet: 1, goldOverFlame: true, goldOverBomb: false });
    expect(await page.evaluate(() => (window.__game.game as unknown as { textures: { exists(k: string): boolean } }).textures.exists('hero1_head_front'))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('in a Battle your bought suit comes first: the bot whose colour it was takes another', async ({ page }) => {
    await boot(page);
    // Bought and worn: the red suit.
    await page.evaluate(() => {
      const s = window.__game.progress().skins;
      s.owned.push('cadet:2');
      s.cadet = 2;
    });
    await page.evaluate(() => (window.__game as unknown as { battle(o: object): void }).battle({}));
    await active(page, 'Play');
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window.__game.game.scene.getScene('Play') as unknown as { colors: number[] }).colors)).toEqual([2, 1, 0, 3]);
    expect(errors).toEqual([]);
  });
});

test.describe('survival (game modes, owner)', () => {
  test('START from the setup: robots come out of portals after you; when you are out, the time card shows and the best time is kept', async ({ page }) => {
    await boot(page, '?debug=1&nointro=1');
    await page.evaluate(() => {
      const g = window.__game.game as unknown as { scene: { stop(k: string): void; start(k: string, d?: object): void } };
      g.scene.stop('Title');
      g.scene.start('SurvivalSetup');
    });
    await active(page, 'SurvivalSetup');
    await page.waitForTimeout(500);
    // Easy, Normal or Hard (owner, 2026-12-17), Normal to start with.
    const setupTexts = await page.evaluate(() => {
      type Obj = { type?: string; text?: string; list?: Obj[] };
      const out: string[] = [];
      const walk = (l: Obj[]) => l.forEach((o) => { if (o.type === 'Text' && o.text) out.push(o.text); if (o.list) walk(o.list); });
      walk(window.__game.game.scene.getScene('SurvivalSetup').children.list as Obj[]);
      return out;
    });
    expect(setupTexts).toContain('DIFFICULTY');
    expect(setupTexts).toContain('NORMAL');
    await clickLabel(page, 'SurvivalSetup', 'START SURVIVAL');
    await active(page, 'Play');
    type SW = { mode: string; status: string; time: number; robots: { awake: boolean }[]; survival: { portals: unknown[] }; info: { type: string } };
    await page.waitForFunction(() => ((window.__game.world() as unknown as SW | undefined)?.robots.length ?? 0) > 0, null, { timeout: 20_000 });
    const w = await page.evaluate(() => window.__game.world() as unknown as SW);
    expect(w.mode).toBe('survival');
    expect(w.survival.portals.length).toBe(2);
    expect(w.robots.every((r) => r.awake)).toBe(true);
    await page.evaluate(() => (window.__game as unknown as { hurt(pid: number, dmg: number): void }).hurt(0, 99999));
    await page.waitForFunction(() => (window.__game.world() as unknown as SW).status === 'lost', null, { timeout: 10_000 });
    await page.waitForTimeout(500);
    const card = await page.evaluate(() => {
      type Obj = { type?: string; text?: string; list?: Obj[] };
      const out: string[] = [];
      const walk = (l: Obj[]) => l.forEach((o) => { if (o.type === 'Text' && o.text) out.push(o.text); if (o.list) walk(o.list); });
      walk(window.__game.game.scene.getScene('Hud').children.list as Obj[]);
      return out;
    });
    // The score card (owner, 2026-12-17): the score, and how long it lasted below it.
    expect(card).toContain('SCORE');
    expect(card.some((t) => /^Lasted \d+:\d\d/.test(t))).toBe(true);
    const best = await page.evaluate(() => (window.__game.progress() as unknown as { modes: { survival: { best?: Record<string, number> } } }).modes.survival.best);
    expect(Object.keys(best ?? {})).toEqual(['regular:solo']);
    await clickLabel(page, 'Hud', 'AGAIN');
    await page.waitForFunction(() => (window.__game.world() as unknown as SW | undefined)?.status === 'play' && (window.__game.world() as unknown as SW).time < 3, null, { timeout: 10_000 });
    expect(errors).toEqual([]);
  });

  test('water (owner, 2026-12-17): air bubbles and the oxygen bar; the score in the top bar; a run with a score goes on its scoreboard', async ({ page }) => {
    await boot(page, '?debug=1&nointro=1');
    await page.evaluate(() => (window.__game as unknown as { survival(o: object): void }).survival({ arena: 'water', hazards: 'classic' }));
    await active(page, 'Play');
    await untilRunning(page);
    type SW = { status: string; kills: number; survival: { score: number }; hazards: { water: { pockets: unknown[]; total: number } } };
    const shown = (scene: string) => page.evaluate((key) => {
      type Obj = { type?: string; text?: string; visible?: boolean; list?: Obj[] };
      const out: string[] = [];
      const walk = (l: Obj[]) => l.forEach((o) => { if (o.type === 'Text' && o.text && o.visible !== false) out.push(o.text); if (o.list) walk(o.list); });
      walk(window.__game.game.scene.getScene(key).children.list as Obj[]);
      return out;
    }, scene);
    const w = await page.evaluate(() => window.__game.world() as unknown as SW);
    expect(w.hazards.water.pockets.length).toBeGreaterThanOrEqual(4);
    expect(w.hazards.water.total).toBe(60);
    await page.waitForTimeout(400);
    const hud = await shown('Hud');
    expect(hud.some((t) => /^OXYGEN \d+s$/.test(t))).toBe(true);
    expect(hud).toContain('SCORE 0');
    // As if it had destroyed robots: then out.
    await page.evaluate(() => {
      const ww = window.__game.world() as unknown as SW;
      ww.survival.score = 12_345;
      ww.kills = 7;
      (window.__game as unknown as { hurt(pid: number, dmg: number): void }).hurt(0, 99999);
    });
    await page.waitForFunction(() => (window.__game.world() as unknown as SW).status === 'lost', null, { timeout: 10_000 });
    await page.waitForTimeout(600);
    const card = await shown('Hud');
    expect(card).toContain('12,345');
    expect(card).toContain('NEW HIGH SCORE!');
    expect(card.some((t) => t.includes('#1 ON WATER LEVEL') && t.includes('#1 OF ALL'))).toBe(true);
    const saved = await page.evaluate(() => (window.__game.progress() as unknown as { modes: { survival: { scores?: Record<string, { score: number }[]> } } }).modes.survival.scores);
    expect(saved?.['water:solo']?.[0]?.score).toBe(12_345);
    await clickLabel(page, 'Hud', 'SCORES');
    await active(page, 'Scores');
    await page.waitForTimeout(400);
    const board = await shown('Scores');
    expect(board).toContain('WATER LEVEL');
    expect(board).toContain('12,345');
    expect(board).toContain('CLASSIC');
    expect(board).toContain('NORMAL');
    expect(errors).toEqual([]);
  });
});

test.describe('online battle (netcode, 2026-12-18)', () => {
  test('two windows: one hosts, the other joins with the code, START, and both play the very same match', async ({ browser }) => {
    // Two pages of one browser: online play between windows of this PC (BroadcastChannel), over a pretend bad network.
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const errs: string[] = [];
    const open = async (name: string) => {
      const page = await context.newPage();
      page.on('pageerror', (e) => errs.push(`${name}: ${String(e.stack ?? e)}`));
      page.on('console', (m) => {
        if (m.type() === 'error') errs.push(`${name}: ${m.text()}`);
      });
      await page.goto(`?debug=1&name=${name}&netlag=40&netjitter=15&netloss=0.03`);
      await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'), null, { timeout: 30_000 });
      await page.evaluate(() => {
        const g = window.__game.game as unknown as { scene: { getScenes(a: boolean): { scene: { key: string } }[]; stop(k: string): void; start(k: string, d?: object): void } };
        for (const s of g.scene.getScenes(true)) g.scene.stop(s.scene.key);
        g.scene.start('Online', {});
      });
      await page.waitForFunction(() => window.__game.game.scene.isActive('Online'));
      return page;
    };
    const host = await open('ALICE');
    const guest = await open('BOB');
    await clickLabel(host, 'Online', 'HOST A LOBBY');
    await host.waitForFunction(() => !!window.__game.net()?.lobby.info);
    const code = await host.evaluate(() => window.__game.net()!.lobby.info!.code);
    await clickLabel(guest, 'Online', 'JOIN WITH A CODE');
    // The code screen up (its keys listened to) before typing.
    await guest.waitForFunction(() => {
      const s = window.__game.game.scene.getScene('Online') as unknown as { data0?: { entering?: boolean } };
      return window.__game.game.scene.isActive('Online') && !!s.data0?.entering;
    });
    await guest.waitForTimeout(300);
    await guest.keyboard.type(code);
    await guest.keyboard.press('Enter');
    await guest.waitForFunction(() => !!window.__game.net(), null, { timeout: 5000 });
    // Both in the lobby, each seeing the other.
    await host.waitForFunction(() => window.__game.net()!.lobby.info!.members.length === 2, null, { timeout: 15_000 });
    await guest.waitForFunction(() => window.__game.net()?.lobby.info?.members.length === 2, null, { timeout: 15_000 });
    expect(await guest.evaluate(() => window.__game.net()!.lobby.info!.members.map((m) => m.name))).toEqual(['ALICE', 'BOB']);
    await clickLabel(host, 'Online', 'START BATTLE');
    for (const p of [host, guest]) await p.waitForFunction(() => window.__game.game.scene.isActive('Play') && (window.__game.net()?.match?.stats().frame ?? 0) > 60, null, { timeout: 15_000 });
    // Both walk about and lay bombs for a few seconds.
    const keys = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
    for (let k = 0; k < 16; k++) {
      for (const [i, p] of [host, guest].entries()) await p.keyboard.down(keys[(k + i) % 4]!);
      await host.waitForTimeout(220);
      for (const [i, p] of [host, guest].entries()) {
        await p.keyboard.up(keys[(k + i) % 4]!);
        if (k % 5 === 0) await p.keyboard.press('Space');
      }
    }
    const seats = await Promise.all([host, guest].map((p) => p.evaluate(() => window.__game.net()!.match!.mySeat)));
    expect(seats).toEqual([0, 1]);
    const [ca, cb] = await Promise.all([host, guest].map((p) => p.evaluate(() => window.__game.netChecks())));
    const other = new Map(cb);
    const common = ca!.filter(([f]) => other.has(f));
    // The same game on both: every checksum both have agrees.
    expect(common.length).toBeGreaterThan(5);
    for (const [f, h] of common) expect(other.get(f), `frame ${f}`).toBe(h);
    for (const p of [host, guest]) expect(await p.evaluate(() => window.__game.net()!.match!.stats().desyncs)).toBe(0);
    expect(errs).toEqual([]);
    await context.close();
  });

  /** Two pages of one browser, each on the online screen (BroadcastChannel play between them). */
  async function twoWindows(browser: import('@playwright/test').Browser, query = '') {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const errs: string[] = [];
    const open = async (name: string) => {
      const page = await context.newPage();
      page.on('pageerror', (e) => errs.push(`${name}: ${String(e.stack ?? e)}`));
      page.on('console', (m) => {
        if (m.type() === 'error') errs.push(`${name}: ${m.text()}`);
      });
      await page.goto(`?debug=1&name=${name}${query}`);
      await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'), null, { timeout: 30_000 });
      await page.evaluate(() => {
        const g = window.__game.game as unknown as { scene: { getScenes(a: boolean): { scene: { key: string } }[]; stop(k: string): void; start(k: string, d?: object): void } };
        for (const sc of g.scene.getScenes(true)) g.scene.stop(sc.scene.key);
        g.scene.start('Online', {});
      });
      await page.waitForFunction(() => window.__game.game.scene.isActive('Online'));
      await page.waitForTimeout(300);
      return page;
    };
    const joinWithCode = async (page: Page, code: string) => {
      await clickLabel(page, 'Online', 'JOIN WITH A CODE');
      await page.waitForFunction(() => {
        const sc = window.__game.game.scene.getScene('Online') as unknown as { data0?: { entering?: boolean } };
        return window.__game.game.scene.isActive('Online') && !!sc.data0?.entering;
      });
      await page.waitForTimeout(300);
      await page.keyboard.type(code);
      await page.keyboard.press('Enter');
    };
    return { context, errs, open, joinWithCode };
  }

  test("the host's window stops 5 s mid-match (another tab in front): the guest waits and says so; back, the same match, nobody a bot (owner, 2026-12-18)", async ({ browser }) => {
    const w = await twoWindows(browser, '&netlag=20&netjitter=5');
    const host = await w.open('ALICE');
    const guest = await w.open('BOB');
    await clickLabel(host, 'Online', 'HOST A LOBBY');
    await host.waitForFunction(() => !!window.__game.net()?.lobby.info);
    const code = await host.evaluate(() => window.__game.net()!.lobby.info!.code);
    await w.joinWithCode(guest, code);
    await host.waitForFunction(() => window.__game.net()!.lobby.info!.members.length === 2, null, { timeout: 15_000 });
    await clickLabel(host, 'Online', 'START BATTLE');
    for (const p of [host, guest]) await p.waitForFunction(() => window.__game.game.scene.isActive('Play') && (window.__game.net()?.match?.stats().frame ?? 0) > 90, null, { timeout: 15_000 });
    // The host's page stops dead (its scripts paused, as a frozen background tab's are).
    const cdp = await w.context.newCDPSession(host);
    await cdp.send('Debugger.enable');
    void cdp.send('Debugger.pause');
    await guest.waitForTimeout(5000);
    // Two can't tell which is cut off: the guest waits for the host, saying who it waits for.
    const waiting = await guest.evaluate(() => window.__game.net()!.match!.stats().waitingFor);
    expect(waiting.length).toBe(1);
    expect(await guest.evaluate(() => window.__game.game.scene.isActive('Play'))).toBe(true);
    await cdp.send('Debugger.resume');
    await guest.waitForTimeout(4000);
    for (const p of [host, guest]) {
      const s = await p.evaluate(() => {
        const n = window.__game.net()!;
        const m = n.match!;
        return { play: window.__game.game.scene.isActive('Play'), ended: m.session.ended, takeovers: m.session.takeovers().length, bots: m.world.players.filter((x) => x.bot).length, waiting: m.stats().waitingFor.length, members: n.lobby.info!.members.length, status: n.lobby.status, desyncs: m.stats().desyncs };
      });
      expect(s).toEqual({ play: true, ended: false, takeovers: 0, bots: 2, waiting: 0, members: 2, status: 'in', desyncs: 0 });
    }
    const frames = await Promise.all([host, guest].map((p) => p.evaluate(() => window.__game.net()!.match!.stats().frame)));
    expect(Math.abs(frames[0]! - frames[1]!)).toBeLessThan(12);
    expect(w.errs).toEqual([]);
    await w.context.close();
  });

  test('alone with every seat empty: adding a bot turns START on, it asks first, and Enter starts the match (owner, 2026-12-18)', async ({ browser }) => {
    const w = await twoWindows(browser);
    const host = await w.open('ALICE');
    // A Battle setup with every other seat empty (as after a match set up for people on one PC).
    await host.evaluate(() => {
      const p = window.__game.progress() as unknown as { modes: { battle: { slots: { kind: string }[] } } };
      p.modes.battle.slots = p.modes.battle.slots.map((s, i) => ({ ...s, kind: i === 0 ? 'player' : 'empty' }));
    });
    await clickLabel(host, 'Online', 'HOST A LOBBY');
    await host.waitForFunction(() => !!window.__game.net()?.lobby.info);
    await host.waitForTimeout(400);
    // Nothing to play against yet: START does nothing.
    await clickLabel(host, 'Online', 'START BATTLE');
    await host.waitForTimeout(300);
    expect(await host.evaluate(() => window.__game.game.scene.isActive('Play'))).toBe(false);
    // A bot in seat 2 (the first empty seat's right arrow): START works now, and asks first.
    const empty = await host.evaluate(() => {
      const g = window.__game.game;
      type Obj = { type?: string; text?: string; list?: Obj[]; getBounds?: () => { centerX: number; centerY: number } };
      const find = (list: Obj[]): Obj | null => {
        for (const o of list) {
          if (o.type === 'Text' && o.text === 'EMPTY') return o;
          const f = o.list ? find(o.list) : null;
          if (f) return f;
        }
        return null;
      };
      const b = find(g.scene.getScene('Online').children.list as Obj[])!.getBounds!();
      const r = (document.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect();
      return { x: r.left + (b.centerX / g.scale.width) * r.width, y: r.top + (b.centerY / g.scale.height) * r.height };
    });
    await host.mouse.click(empty.x + 260, empty.y);
    await host.waitForTimeout(500);
    await clickLabel(host, 'Online', 'START BATTLE');
    await host.waitForTimeout(400);
    await host.keyboard.press('Enter');
    await host.waitForFunction(() => window.__game.game.scene.isActive('Play') && !!window.__game.net()?.match, null, { timeout: 10_000 });
    // The round opens with its count on the game's own clock: nobody moves meanwhile (the bot neither).
    const count = await host.evaluate(() => {
      const m = window.__game.net()!.match as unknown as { game: { state: { ready: number } }; world: { time: number; bombs: unknown[] } };
      return { ready: m.game.state.ready, time: m.world.time, bombs: m.world.bombs.length };
    });
    expect(count.ready).toBeGreaterThan(0);
    expect(count.time).toBe(0);
    expect(count.bombs).toBe(0);
    expect(w.errs).toEqual([]);
    await w.context.close();
  });

  test('typing the code while a match is on goes straight into it: watching, with a seat from the next round (owner, 2026-12-18)', async ({ browser }) => {
    const w = await twoWindows(browser);
    const host = await w.open('ALICE');
    const late = await w.open('CARL');
    await clickLabel(host, 'Online', 'HOST A LOBBY');
    await host.waitForFunction(() => !!window.__game.net()?.lobby.info);
    const code = await host.evaluate(() => window.__game.net()!.lobby.info!.code);
    // Alone: START asks first; START WITH BOTS (the setup has bots).
    await clickLabel(host, 'Online', 'START BATTLE');
    await host.waitForTimeout(300);
    await clickLabel(host, 'Online', 'START WITH BOTS');
    await host.waitForFunction(() => window.__game.game.scene.isActive('Play') && (window.__game.net()?.match?.stats().frame ?? 0) > 60, null, { timeout: 15_000 });
    await w.joinWithCode(late, code);
    await late.waitForFunction(() => window.__game.game.scene.isActive('Play') && !!window.__game.net()?.match, null, { timeout: 20_000 });
    await late.waitForTimeout(2500);
    const s = await late.evaluate(() => ({ seat: window.__game.net()!.match!.mySeat, coming: window.__game.net()!.match!.seatComing, desyncs: window.__game.net()!.match!.stats().desyncs }));
    expect(s).toEqual({ seat: -1, coming: true, desyncs: 0 });
    // In step with the host (the same game, checksum for checksum).
    const [ca, cb] = await Promise.all([host, late].map((p) => p.evaluate(() => window.__game.netChecks())));
    const other = new Map(cb);
    const common = ca!.filter(([f]) => other.has(f));
    expect(common.length).toBeGreaterThan(1);
    for (const [f, h] of common) expect(other.get(f), `frame ${f}`).toBe(h);
    expect(w.errs).toEqual([]);
    await w.context.close();
  });
});

test.describe('chat (owner, 2026-12-29)', () => {
  test('in a level: Enter opens it, nothing pauses, what is typed moves no cadet and lays no bomb; sent, the keys play again', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.__game.play(1));
    await active(page, 'Play');
    await untilRunning(page);
    const at = () => page.evaluate(() => {
      const w = window.__game.world() as unknown as { player: { x: number; y: number }; time: number; bombs: unknown[] };
      return { x: w.player.x, y: w.player.y, time: w.time, bombs: w.bombs.length };
    });
    const before = await at();
    await page.keyboard.press('Enter');
    await expect(page.locator('#chat')).toHaveClass(/open/);
    await page.keyboard.type('add wasd q p ', { delay: 30 });
    await page.keyboard.down('d');
    await page.waitForTimeout(500);
    await page.keyboard.up('d');
    const typing = await at();
    expect(typing.time).toBeGreaterThan(before.time + 0.5);
    expect([typing.x, typing.y, typing.bombs]).toEqual([before.x, before.y, before.bombs]);
    await page.keyboard.press('Enter');
    await expect(page.locator('#chat')).not.toHaveClass(/open/);
    await expect(page.locator('.chat-line').last()).toContainText('add wasd q p d');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => (window.__game.world() as unknown as { bombs: unknown[] }).bombs.length > 0);
    // Esc closes the chat, not the game into its pause.
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(page.locator('#chat')).not.toHaveClass(/open/);
    expect(await page.evaluate(() => (window.__game.game.scene.getScene('Play') as unknown as { paused: boolean }).paused)).toBe(false);
    expect(errors).toEqual([]);
  });

  test('online: a message reaches the other lobby, filtered; one click on a name mutes them; the chat goes on in the match', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const open = async (name: string) => {
      const page = await context.newPage();
      await page.goto(`?debug=1&name=${name}`);
      await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'), null, { timeout: 30_000 });
      await page.evaluate(() => {
        const g = window.__game.game as unknown as { scene: { stop(k: string): void; start(k: string, d?: object): void } };
        g.scene.stop('Title');
        g.scene.start('Online', {});
      });
      await page.waitForFunction(() => window.__game.game.scene.isActive('Online'));
      return page;
    };
    const host = await open('ALICE');
    const guest = await open('BOB');
    await host.evaluate(() => (window.__game.game.scene.getScene('Online') as unknown as { host(): void }).host());
    await host.waitForFunction(() => !!window.__game.net()?.lobby.info);
    const code = await host.evaluate(() => window.__game.net()!.lobby.info!.code);
    await guest.evaluate((c) => (window.__game.game.scene.getScene('Online') as unknown as { connect(c: string, h: boolean): void }).connect(c, false), code);
    await guest.waitForFunction(() => window.__game.net()?.lobby.info?.members.length === 2, null, { timeout: 15_000 });
    const say = async (p: typeof host, s: string) => {
      await p.bringToFront();
      await p.keyboard.press('Enter');
      await expect(p.locator('#chat')).toHaveClass(/open/);
      await p.keyboard.type(s);
      await p.keyboard.press('Enter');
    };
    const lines = (p: typeof host) => p.locator('.chat-line');
    await say(guest, 'hi, what the fuck');
    await host.bringToFront();
    await expect(lines(host).last()).toHaveText(/BOB\s*hi, what the \*\*\*\*/);
    await host.locator('.chat-line button.chat-name').click();
    await expect(lines(host)).toHaveText(['BOB is muted.']);
    await say(guest, 'can you hear me');
    await host.bringToFront();
    await host.waitForTimeout(500);
    await expect(lines(host)).toHaveText(['BOB is muted.']);
    expect(await host.evaluate(() => (window.__game.progress() as unknown as { settings: { muted?: { name: string }[] } }).settings.muted?.map((m) => m.name))).toEqual(['BOB']);
    // START, and the guest hears the host in the match.
    await host.evaluate(() => void window.__game.net()!.lobby.start());
    await host.waitForFunction(() => window.__game.game.scene.isActive('Play'));
    await say(host, 'good luck');
    await guest.bringToFront();
    await guest.waitForFunction(() => window.__game.game.scene.isActive('Play'));
    await expect(lines(guest).last()).toContainText('good luck');
    await context.close();
  });
});

test.describe('online Survival (owner, 2026-12-29)', () => {
  test('from the menu to a run in two windows: the cadets by name, one leaving takes theirs with them, and the end card leads back to the lobby', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const open = async (name: string) => {
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`?debug=1&name=${name}`);
      await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'), null, { timeout: 30_000 });
      await page.evaluate(() => {
        const g = window.__game.game as unknown as { scene: { stop(k: string): void; start(k: string, d?: object): void } };
        g.scene.stop('Title');
        g.scene.start('Menu', { menu: 'survival' });
      });
      await active(page, 'Menu');
      await page.waitForTimeout(700);
      await clickLabel(page, 'Menu', 'ONLINE PLAY');
      await active(page, 'Online');
      return { page, errors };
    };
    const { page: host, errors: e1 } = await open('ALICE');
    const { page: guest, errors: e2 } = await open('BOB');
    await host.bringToFront();
    await clickLabel(host, 'Online', 'HOST A LOBBY');
    await host.waitForFunction(() => !!window.__game.net()?.lobby.info);
    expect(await host.evaluate(() => window.__game.net()!.lobby.info!.mode)).toBe('survival');
    const code = await host.evaluate(() => window.__game.net()!.lobby.info!.code);
    await guest.evaluate((c) => (window.__game.game.scene.getScene('Online') as unknown as { connect(c: string, h: boolean): void }).connect(c, false), code);
    await host.waitForFunction(() => window.__game.net()?.lobby.info?.members.length === 2, null, { timeout: 15_000 });
    await clickLabel(host, 'Online', 'START THE RUN');
    for (const p of [host, guest]) {
      await p.bringToFront();
      await p.waitForFunction(() => window.__game.game.scene.isActive('Play') && (window.__game.net()?.match?.world.time ?? 0) > 0.3, null, { timeout: 30_000 });
      expect(await p.evaluate(() => window.__game.net()!.match!.seats.map((s) => s.label))).toEqual(['ALICE', 'BOB']);
    }
    expect(await guest.evaluate(() => (window.__game.game.scene.getScene('Play') as unknown as { eyes(): number }).eyes())).toBe(1);
    // The guest leaves: their cadet powers down on the host's screen, and no bot takes over.
    await guest.evaluate(() => (window.__game.game.scene.getScene('Play') as unknown as { leaveOnline(to: string): void }).leaveOnline('lobby'));
    await host.bringToFront();
    await host.waitForFunction(() => window.__game.net()!.match!.world.players[1]!.dead, null, { timeout: 15_000 });
    expect(await host.evaluate(() => !!window.__game.net()!.match!.world.players[1]!.bot)).toBe(false);
    // The last cadet goes too: the run is over, and the card leads back to the lobby.
    await host.evaluate(() => {
      const p = window.__game.net()!.match!.world.players[0]!;
      Object.assign(p, { hp: 0, dead: true, deadT: 0 });
    });
    await host.waitForFunction(() => !!window.__game.net()?.match?.result, null, { timeout: 15_000 });
    await clickLabel(host, 'Hud', 'BACK TO LOBBY');
    await active(host, 'Online');
    expect(await host.evaluate(() => window.__game.net()!.lobby.isHost)).toBe(true);
    expect([...e1, ...e2]).toEqual([]);
    await context.close();
  });
});

test.describe('end of a level (owner, 2026-12-29)', () => {
  test("the card shows the void bots' upgrade, beside the boss's special or upgrade on a boss level", async ({ page }) => {
    await page.goto('?debug=1');
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'), null, { timeout: 30_000 });
    // Level 130's boss has no special: an upgrade (owner, 2026-12-29).
    for (const level of [3, 20, 130]) {
      const lines = await page.evaluate(async (level) => {
        interface Obj { type: string; text?: string; list?: Obj[] }
        interface Wo { info: { level: number; reward?: string }; player: { x: number; y: number }; pickups: object[]; status: string }
        const g = window.__game as unknown as { play(l: number): void; world(): Wo | null; game: { scene: { getScene(k: string): { children: { list: Obj[] } }; isActive(k: string): boolean } } };
        g.play(level);
        const frame = () => new Promise((ok) => requestAnimationFrame(ok));
        for (let k = 0; k < 600 && !(g.world()?.info.level === level && g.game.scene.isActive('Hud')); k++) await frame();
        const w = g.world()!;
        const at = { x: w.player.x, y: w.player.y, amount: 1, age: 1, slideDir: null };
        w.pickups.push({ ...at, id: 9001, kind: 'upgrade', wins: true });
        if (level === 20) w.pickups.push({ ...at, id: 9002, kind: 'special' });
        if (level === 130) w.pickups.push({ ...at, id: 9002, kind: 'upgrade', boss: true });
        const texts = (l: Obj[]): string[] => l.flatMap((o) => (o.list ? texts(o.list) : o.text ? [o.text] : []));
        let all: string[] = [];
        for (let k = 0; k < 900 && !all.includes('LEVEL CLEAR!'); k++) {
          await frame();
          // A new level's cards wait for a press.
          if (k % 20 === 0 && w.status === 'play') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter' }));
          all = texts(g.game.scene.getScene('Hud').children.list);
        }
        return all;
      }, level);
      expect(lines).toContain('LEVEL CLEAR!');
      expect(lines.some((t) => t.startsWith('From the void bots.')), lines.join(' | ')).toBe(true);
      expect(lines.some((t) => t.startsWith('UNLOCKED: '))).toBe(level === 20);
      expect(lines.some((t) => t.startsWith('From Solar Tyrant. Yours for good'))).toBe(level === 130);
    }
  });
});

test.describe('level types (owner, 2026-12-29)', () => {
  test('one breakable block to a type, sides of the border turned, and every type breaks its blocks its own way, leaving nothing behind', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('?debug=1');
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'), null, { timeout: 30_000 });
    const looks: string[] = [];
    for (const type of ['ice', 'conveyor', 'teleport', 'quantum', 'laser', 'water', 'asteroid', 'train', 'toxic']) {
      const r = await page.evaluate(async (type) => {
        interface Img { texture: { key: string }; frame: { name: string } }
        interface Tween { totalDuration: number; duration: number; seek(ms: number): void; complete(): void }
        interface Play {
          view: { crates: Map<number, Img>; walls: Map<number, Img>; shatter(i: Img, x: number, y: number): void } | null;
          children: { list: Img[] };
          tweens: { getTweens(): Tween[] };
          update(): void;
        }
        const g = window.__game as unknown as { survival(s: object): void; world(): { W: number; H: number; info: { type: string } } | null; game: { scene: { getScene(k: string): Play } } };
        g.survival({ arena: type });
        const frame = () => new Promise((ok) => requestAnimationFrame(ok));
        let s = g.game.scene.getScene('Play');
        for (let k = 0; k < 600 && !(g.world()?.info.type === type && s.view?.crates.size); k++) {
          await frame();
          s = g.game.scene.getScene('Play');
        }
        const w = g.world()!;
        const v = s.view!;
        const kinds = new Set([...v.crates.values()].map((i) => i.texture.key));
        // Row 1: never a train's tunnel.
        const side = v.walls.get(w.W)!.texture.key;
        const top = v.walls.get(3)!.texture.key;
        // Nothing else moves while the block breaks.
        s.update = () => {};
        const [i, img] = [...v.crates][0]!;
        v.crates.delete(i);
        const before = new Set(s.children.list);
        const old = new Set(s.tweens.getTweens());
        v.shatter(img, i % w.W, Math.floor(i / w.W));
        const added = s.children.list.filter((o) => !before.has(o));
        const tween = s.tweens.getTweens().find((t) => !old.has(t))!;
        const long = tween.duration || tween.totalDuration;
        for (let k = 0; k < 400 && added.some((o) => s.children.list.includes(o)); k++) await frame();
        return { kinds: [...kinds], side, top, pieces: added.length, long, left: added.filter((o) => s.children.list.includes(o)).length };
      }, type);
      expect(r.kinds, type).toEqual([`crate_${type}`]);
      expect(r.side, type).toMatch(/_v\d$/);
      expect(r.top, type).toMatch(/_h\d$/);
      expect(r.pieces, type).toBeGreaterThan(8);
      expect(r.left, type).toBe(0);
      // A slow break reads as "not destroyed" (owner); the ice's shards lie on the floor, the reef washes away.
      expect(r.long, type).toBeLessThanOrEqual(type === 'ice' ? 1600 : type === 'water' ? 900 : 750);
      looks.push(`${r.long}/${r.pieces}`);
    }
    // No two alike: not in length and number of pieces both.
    expect(new Set(looks).size).toBe(9);
    expect(errors).toEqual([]);
  });

  test('a train comes in without shaking the screen, the rails ahead of it glowing', async ({ page }) => {
    await page.goto('?debug=1');
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'), null, { timeout: 30_000 });
    const r = await page.evaluate(async () => {
      interface Play {
        view: { trains: Map<number, unknown>; trackGlow?: { commandBuffer: unknown[] } | null; shake(...a: unknown[]): void } | null;
      }
      const g = window.__game as unknown as { survival(s: object): void; world(): { info: { type: string } } | null; game: { scene: { getScene(k: string): Play } } };
      g.survival({ arena: 'train' });
      const frame = () => new Promise((ok) => requestAnimationFrame(ok));
      const play = () => g.game.scene.getScene('Play');
      const until = performance.now() + 40_000;
      while (performance.now() < until && !(g.world()?.info.type === 'train' && play().view)) await frame();
      const v = play().view!;
      let shakes = 0;
      let glow = 0;
      // Only what shakes as the train is put on its track: the robots' portals opening shake too.
      let entering = false;
      const put = v.trains.set.bind(v.trains);
      v.trains.set = (k, t) => {
        entering = true;
        queueMicrotask(() => { entering = false; });
        return put(k, t);
      };
      v.shake = () => { if (entering) shakes++; };
      while (performance.now() < until && !v.trains.size) await frame();
      const trains = v.trains.size;
      // It starts beyond the arena's edge: the rails glow from then on.
      for (let k = 0; k < 60 && !glow; k++) {
        await frame();
        glow = v.trackGlow?.commandBuffer.length ?? 0;
      }
      return { trains, shakes, glow };
    });
    expect(r.trains).toBeGreaterThan(0);
    expect(r.shakes).toBe(0);
    expect(r.glow).toBeGreaterThan(0);
  });
});

test.describe('ranked (owner, 2026-12-29)', () => {
  test('without a rating server ranked says it opens later; with one, a match from the search to both new ratings', async ({ browser }) => {
    const port = 8793;
    const server = spawn(process.execPath, ['server/main.ts'], { env: { ...process.env, RATING_DEV: '1', PORT: String(port) }, stdio: 'ignore' });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const open = async (name: string, rating = true) => {
        const page = await context.newPage();
        await page.goto(`?debug=1&name=${name}${rating ? `&rating=http://127.0.0.1:${port}` : ''}`);
        await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'), null, { timeout: 30_000 });
        await page.evaluate(() => {
          const g = window.__game.game as unknown as { scene: { stop(k: string): void; start(k: string, d?: object): void } };
          g.scene.stop('Title');
          g.scene.start('Online', { mode: 'battle' });
        });
        await active(page, 'Online');
        return page;
      };
      const says = (p: Page, s: string) => p.waitForFunction((x) => {
        const has = (o: { text?: string; list?: unknown[] }): boolean => o.text === x || (o.list ?? []).some((k) => has(k as { text?: string }));
        return window.__game.game.scene.getScene('Online').children.list.some((o) => has(o as { text?: string }));
      }, s, { timeout: 15_000 });
      const none = await open('NOBODY', false);
      await says(none, 'OPENS AT RELEASE');
      await none.close();
      const a = await open('ALICE');
      await says(a, '1000');
      await clickLabel(a, 'Online', 'PLAY RANKED');
      await a.waitForFunction(() => window.__game.net()?.lobby.isHost, null, { timeout: 15_000 });
      const b = await open('BOB');
      await says(b, '1000');
      await clickLabel(b, 'Online', 'PLAY RANKED');
      await b.waitForFunction(() => window.__game.net()?.lobby.info?.members.length === 2, null, { timeout: 15_000 });
      // It starts by itself; the wait for more players cut short here.
      await a.bringToFront();
      await a.waitForFunction(() => {
        const l = window.__game.net()!.lobby;
        if (l.startAt === null) return false;
        l.startAt = 0;
        return true;
      });
      for (const p of [a, b]) {
        await p.bringToFront();
        await p.waitForFunction(() => (window.__game.net()?.match?.world.time ?? 0) > 0.2, null, { timeout: 30_000 });
      }
      expect(await a.evaluate(() => window.__game.net()!.match!.world.players.map((p) => !!p.bot))).toEqual([false, false]);
      // Bob leaves: last place, no bot, and Alice has won.
      await b.evaluate(() => (window.__game.game.scene.getScene('Play') as unknown as { leaveOnline(to: string): void }).leaveOnline('lobby'));
      await a.bringToFront();
      await a.waitForFunction(() => window.__game.net()?.report?.state === 'done', null, { timeout: 20_000 });
      expect(await a.evaluate(() => window.__game.net()!.report!.after)).toBe(1024);
      await b.bringToFront();
      await says(b, '976');
      // The Hall of Fame shows it too (owner).
      await b.evaluate(() => {
        const g = window.__game.game.scene as unknown as { getScenes(a: boolean): { scene: { start(k: string, d: object): void } }[] };
        g.getScenes(true)[0]!.scene.start('Scores', { from: 'Title' });
      });
      await active(b, 'Scores');
      await b.waitForFunction(() => {
        const all = (window.__game.game.scene.getScene('Scores') as unknown as { children: { list: { text?: string }[] } }).children.list.map((o) => o.text ?? '');
        return all.includes('976') && all.includes('1000') && all.includes('EMBER  ·  1 GAME');
      }, null, { timeout: 10_000 });
      await context.close();
    } finally {
      server.kill();
    }
  });
});

test.describe('co-op high scores and the Hall of Fame (owner, 2026-12-29)', () => {
  type Coop2 = { coop: { soft: { best: Record<string, { deaths: number; time: number; players: number }>; deaths: Record<string, number> } } };
  const saved = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('bombernova.progress') ?? '{}') as Coop2).coop.soft);
  const said = (page: Page, scene: string) => page.evaluate((scene) => {
    const out: string[] = [];
    const walk = (list: { text?: string; list?: unknown[] }[]) => {
      for (const o of list) {
        if (o.text) out.push(o.text);
        if (o.list) walk(o.list as never);
      }
    };
    walk((window.__game.game.scene.getScene(scene) as unknown as { children: { list: never[] } }).children.list);
    return out;
  }, scene);

  test('deaths on a level count at once and over tries; the clear scores it, and the main menu\'s HALL OF FAME shows it', async ({ page }) => {
    await boot(page, '?debug=1&nointro=1');
    await page.evaluate(() => localStorage.clear());
    await page.evaluate(() => (window.__game as unknown as { coop(l: number, d: string[]): void }).coop(1, ['keys1', 'keys2']));
    const two = () => page.waitForFunction(() => {
      const w = window.__game.world() as unknown as { players?: { dead: boolean }[]; status: string; time: number } | undefined;
      return w?.players?.length === 2 && w.status === 'play' && w.time > 0.3 && w.players.every((p) => !p.dead);
    }, null, { timeout: 15_000 });
    const hurt = (pid: number) => page.evaluate((pid) => (window.__game as unknown as { hurt(p: number, d: number): void }).hurt(pid, 99999), pid);
    await two();
    // Down is not dead: nothing counted until the whole team is.
    await hurt(0);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window.__game.progress() as unknown as Coop2).coop.soft.deaths)).toEqual({});
    await hurt(1);
    await page.waitForTimeout(400);
    expect((await saved(page)).deaths).toEqual({ 1: 2 });
    await page.waitForFunction(() => window.__game.world()?.status === 'lost', null, { timeout: 10_000 });
    await page.waitForTimeout(1000);
    expect(await said(page, 'Hud')).toContain('CO-OP DEATHS ON THIS LEVEL: 2');
    await clickLabel(page, 'Hud', 'RETRY');
    await two();
    await page.evaluate(() => window.__game.win());
    await page.waitForFunction(() => window.__game.world()?.status === 'won', null, { timeout: 10_000 });
    await page.waitForTimeout(1000);
    const line = (await said(page, 'Hud')).find((t) => t.startsWith('CO-OP SCORE'))!;
    expect(line).toMatch(/^CO-OP SCORE [23],\d{3} {2}· {2}2 DEATHS {2}· {2}NEW HIGH SCORE!$/);
    const after = await saved(page);
    expect(after.deaths).toEqual({});
    expect(after.best[1]).toMatchObject({ deaths: 2, players: 2 });
    // From the main menu.
    await page.evaluate(() => {
      const g = window.__game.game.scene as unknown as { getScenes(a: boolean): { scene: { key: string; stop(k: string): void } }[]; start(k: string): void };
      for (const s of g.getScenes(true)) s.scene.stop(s.scene.key);
      g.start('Title');
    });
    await active(page, 'Title');
    await page.waitForTimeout(1200);
    await clickLabel(page, 'Title', 'HALL OF FAME');
    await active(page, 'Scores');
    await page.waitForTimeout(500);
    expect(await said(page, 'Scores')).toContain('OPENS AT RELEASE');
    await clickLabel(page, 'Scores', 'CO-OP CAMPAIGN');
    await page.waitForTimeout(700);
    const hall = await said(page, 'Scores');
    const score = /[23],\d{3}/.exec(line)![0];
    // The level's, and the campaign's (its only level so far).
    expect(hall.filter((t) => t === score)).toHaveLength(2);
    expect(hall).toContain('1/150 LEVELS  ·  0 DEATHLESS');
    await clickLabel(page, 'Scores', 'BACK');
    await active(page, 'Title');
    expect(errors).toEqual([]);
  });
});

test.describe('hardcore campaign (owner, 2026-12-19)', () => {
  type Hc = {
    campaign: string; gold: number; earned: number; cleared: number[]; vault: number; hcFalls: number;
    shelf: { gold: number; cleared: number[] } | null;
  };
  const hc = (page: Page) => page.evaluate(() => window.__game.progress() as unknown as Hc);

  test('start hardcore, clear a level, die: the hardcore campaign starts over, its scraps go to Cosmetics, softcore untouched', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'));
    await page.waitForTimeout(1000);
    await page.evaluate(() => window.__game.give(500));
    await toCampaign(page);
    // The HARDCORE tab: a fresh hardcore campaign, with none of softcore's scraps.
    await clickLabel(page, 'Campaign', 'HARDCORE');
    await page.waitForFunction(() => (window.__game.progress() as unknown as Hc).campaign === 'hard');
    await page.waitForTimeout(300);
    expect((await hc(page)).gold).toBe(0);
    expect((await hc(page)).shelf?.gold).toBe(500);
    // Starting it says what it means first.
    await clickLabel(page, 'Campaign', 'START HARDCORE');
    await page.waitForTimeout(300);
    await clickLabel(page, 'Campaign', 'START');
    await active(page, 'Play');
    await untilRunning(page);
    await page.evaluate(() => window.__game.win());
    await page.waitForFunction(() => window.__game.world()?.status === 'won', null, { timeout: 15_000 });
    await page.waitForTimeout(1200);
    const won = await hc(page);
    expect(won.cleared).toEqual([1]);
    expect(won.gold).toBeGreaterThan(0);
    expect(won.earned).toBe(won.gold);
    await clickLabel(page, 'Hud', 'NEXT');
    await page.waitForFunction(() => window.__game.world()?.info.level === 2, null, { timeout: 15_000 });
    await untilRunning(page);
    await page.evaluate(() => (window.__game as unknown as { hurt(pid: number, dmg: number): void }).hurt(0, 99999));
    await page.waitForFunction(() => window.__game.world()?.status === 'lost', null, { timeout: 15_000 });
    await page.waitForTimeout(1200);
    const fell = await hc(page);
    expect(fell.campaign).toBe('hard');
    expect(fell.cleared).toEqual([]);
    expect(fell.gold).toBe(0);
    expect(fell.vault).toBe(won.earned);
    expect(fell.hcFalls).toBe(1);
    expect(fell.shelf?.gold).toBe(500);
    // Straight to Cosmetics from the card: every scrap together, the vault and softcore's.
    await clickLabel(page, 'Hud', 'COSMETICS');
    await active(page, 'Cosmetics');
    await page.waitForTimeout(600); // the async save
    await page.reload();
    await page.waitForFunction(() => !!window.__game && window.__game.game.scene.isActive('Title'));
    const back = await hc(page);
    expect(back.vault).toBe(fell.vault);
    expect(back.campaign).toBe('hard');
    expect(back.shelf?.gold).toBe(500);
    expect(errors).toEqual([]);
  });
});
