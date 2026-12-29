// Bombernova desktop app (Electron main process): the window, the save files, the display mode and Steam.
// The game itself is the web build in dist/, served from app://bombernova/ and sandboxed; it reaches this process only
// through the small bridge in preload.cts. Development: `npm run desktop` (built game) or `npm run desktop:dev`
// (Vite dev server with hot reload, BOMBERNOVA_DEV_URL).
import { app, BrowserWindow, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, Menu, net, protocol, screen, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { type Bounds, DisplayStore, onScreen } from './display.cjs';
import { Log } from './log.cjs';
import { isSaveName, SaveFiles, saveFolder } from './saves.cjs';
import { type SteamHandle, startSteam } from './steam.cjs';
import { RatingClient, ratingUrl } from './rating.cjs';
import { lobbySpec } from './steamNet.cjs';

/** The game's Steam App ID: 480 is Valve's test app (Spacewar) until the real one is set up. */
const STEAM_APP_ID = 480;
const SCHEME = 'app';
const HOST = 'bombernova';
const ORIGIN = `${SCHEME}://${HOST}`;
/** `npm run desktop:dev`: load the Vite dev server instead of the built game. */
const DEV_URL = process.env.BOMBERNOVA_DEV_URL ?? null;
/** Smallest window: below this the menus would need their cramped phone layouts. */
const MIN_W = 1024;
const MIN_H = 576;
/** Content rules for the game page: only its own files, nothing from the internet. */
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "font-src 'self' data:", "media-src 'self' data: blob:", "connect-src 'self' data: blob:", "worker-src 'self' blob:",
  "object-src 'none'", "base-uri 'none'", "frame-src 'none'",
].join('; ');

// Tests run against their own data folder (so they never touch a real save, and the single-instance lock is theirs).
if (process.env.BOMBERNOVA_USER_DATA) app.setPath('userData', path.resolve(process.env.BOMBERNOVA_USER_DATA));
const USER_DATA = app.getPath('userData');
const log = new Log(path.join(USER_DATA, 'logs'));
/** Debug switches (?debug=1 and friends) never reach a packaged build unless BOMBERNOVA_DEBUG=1 is set. */
const debugAllowed = !app.isPackaged || process.env.BOMBERNOVA_DEBUG === '1';
const query = debugAllowed ? (process.env.BOMBERNOVA_QUERY ?? (process.env.BOMBERNOVA_DEBUG === '1' ? 'debug=1' : '')) : '';

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

if (!app.requestSingleInstanceLock()) {
  // The game is already running: that window comes to the front (see 'second-instance').
  app.quit();
} else {
  void start();
}

async function start(): Promise<void> {
  process.on('uncaughtException', (e) => log.write('error', 'main: uncaught', e));
  process.on('unhandledRejection', (e) => log.write('error', 'main: unhandled rejection', e));
  log.write('info', `start ${app.getVersion()} (${app.isPackaged ? 'packaged' : 'dev'}, electron ${process.versions.electron}, ${process.platform})`);
  if (process.platform === 'win32') app.setAppUserModelId('com.bombernova.game');

  const sdkDir = app.isPackaged ? path.join(process.resourcesPath, 'steamworks_sdk') : path.join(app.getAppPath(), 'steamworks_sdk');
  const steam: SteamHandle = process.env.BOMBERNOVA_STEAM === '0'
    ? { state: { running: false, appId: null, steamId: null, name: null, deck: false }, restarting: false, net: null, tickets: null, shutdown() {} }
    : startSteam({ appId: STEAM_APP_ID, sdkDir, enforceLaunch: app.isPackaged && STEAM_APP_ID !== 480, log: (level, ...p) => log.write(level, ...p) });
  if (steam.restarting) {
    app.exit(0);
    return;
  }

  await app.whenReady();
  const dist = path.join(app.getAppPath(), 'dist');
  const display = new DisplayStore(path.join(USER_DATA, 'display.json'));
  const saves = new SaveFiles(await saveFolder(path.join(USER_DATA, 'saves'), steam.state.steamId));
  log.write('info', `saves in ${saves.dir}`);
  let win: BrowserWindow | null = null;
  let quitting = false;

  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  protocol.handle(SCHEME, async (req) => {
    const u = new URL(req.url);
    if (u.host !== HOST) return new Response('Not found', { status: 404 });
    const rel = decodeURIComponent(u.pathname);
    const file = path.join(dist, path.normalize(rel === '/' || rel === '' ? '/index.html' : rel));
    if (!file.startsWith(dist + path.sep)) return new Response('Forbidden', { status: 403 });
    let res: Response;
    try {
      res = await net.fetch(pathToFileURL(file).toString());
    } catch {
      return new Response('Not found', { status: 404 });
    }
    if (!file.endsWith('.html')) return res;
    const headers = new Headers(res.headers);
    headers.set('Content-Security-Policy', CSP);
    return new Response(res.body, { status: res.status, headers });
  });

  const isAppUrl = (url: string) => url.startsWith(`${ORIGIN}/`) || (DEV_URL !== null && url.startsWith(DEV_URL));
  const trusted = (e: IpcMainInvokeEvent | IpcMainEvent) => isAppUrl(e.senderFrame?.url ?? '');
  const guard = <A extends unknown[], R>(fn: (...a: A) => R) => (e: IpcMainInvokeEvent, ...a: A): R => {
    if (!trusted(e)) throw new Error('untrusted sender');
    return fn(...a);
  };
  ipcMain.handle('bn:info', guard(() => ({
    version: app.getVersion(),
    packaged: app.isPackaged,
    os: process.platform,
    display: { fullscreen: win?.isFullScreen() ?? display.prefs.fullscreen },
    steam: { running: steam.state.running, appId: steam.state.appId, name: steam.state.name, deck: steam.state.deck, online: steam.net !== null },
  })));
  ipcMain.handle('bn:save:read', guard((name: unknown) => {
    if (!isSaveName(name)) throw new Error('bad save name');
    return saves.read(name);
  }));
  ipcMain.handle('bn:save:write', guard(async (name: unknown, data: unknown) => {
    if (!isSaveName(name) || typeof data !== 'string') throw new Error('bad save');
    try {
      await saves.write(name, data);
    } catch (e) {
      log.write('error', `save ${name} failed`, e);
      throw e;
    }
  }));
  ipcMain.handle('bn:save:remove', guard((name: unknown) => {
    if (!isSaveName(name)) throw new Error('bad save name');
    return saves.remove(name);
  }));
  ipcMain.handle('bn:display:set', guard((patch: unknown) => {
    const f = (patch as { fullscreen?: unknown } | null)?.fullscreen;
    if (typeof f === 'boolean' && win) {
      win.setFullScreen(f);
      display.update({ fullscreen: f });
    }
    return { fullscreen: typeof f === 'boolean' ? f : (win?.isFullScreen() ?? display.prefs.fullscreen) };
  }));
  ipcMain.on('bn:quit', (e) => {
    if (trusted(e)) app.quit();
  });

  // ---- Online play over Steam (steamNet.cts): lobbies, invites, and the game's messages both ways ----
  const steamNet = steam.net;
  const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
  const noSteam = { ok: false, error: 'no-steam' } as const;
  ipcMain.handle('bn:net:host', guard((code: unknown, build: unknown, spec: unknown) => {
    const c = str(code, 16);
    const b = str(build, 100);
    if (!steamNet || !c || !b) return noSteam;
    return steamNet.host(c, b, lobbySpec(spec));
  }));
  ipcMain.handle('bn:net:join', guard((code: unknown, build: unknown) => {
    const c = str(code, 16);
    const b = str(build, 100);
    if (!steamNet || !c || !b) return noSteam;
    return steamNet.joinCode(c, b);
  }));
  ipcMain.handle('bn:net:joinLobby', guard((lobby: unknown, build: unknown, ranked: unknown) => {
    const l = str(lobby, 32);
    const b = str(build, 100);
    if (!steamNet || !l || !b) return noSteam;
    return steamNet.joinLobby(l, b, ranked === true);
  }));
  ipcMain.handle('bn:net:quick', guard((build: unknown, spec: unknown) => {
    const b = str(build, 100);
    if (!steamNet || !b) return null;
    return steamNet.findQuick(b, lobbySpec(spec));
  }));
  // ---- Ranked play: the rating server ----
  const rating = new RatingClient(ratingUrl(process.env.BOMBERNOVA_RATING_URL), steam.tickets);
  ipcMain.handle('bn:rating', guard((op: unknown, body: unknown) => rating.call(op, body)));

  ipcMain.on('bn:net:leave', (e) => {
    if (trusted(e)) steamNet?.leave();
  });
  ipcMain.on('bn:net:invite', (e) => {
    if (trusted(e)) steamNet?.invite();
  });
  ipcMain.on('bn:net:open', (e, open: unknown) => {
    if (trusted(e) && typeof open === 'boolean') steamNet?.setOpen(open);
  });
  ipcMain.on('bn:net:send', (e, batch: unknown) => {
    if (!trusted(e) || !steamNet || !Array.isArray(batch) || batch.length > 512) return;
    for (const m of batch as { to?: unknown; data?: unknown; reliable?: unknown }[]) {
      const to = str(m?.to, 32);
      if (to && m.data instanceof Uint8Array) steamNet.send(to, m.data, m.reliable === true);
    }
  });
  // The game page says when it listens (after it has booted): until then Steam keeps what comes in, and an invite
  // that started the game waits for it.
  let netReady = false;
  ipcMain.on('bn:net:ready', (e) => {
    if (trusted(e)) netReady = true;
  });
  if (steamNet) {
    // Every 2 ms: what came in goes to the game page at once (Steam's relays do the rest).
    const pump = setInterval(() => {
      if (!netReady || !win || win.isDestroyed()) return;
      const r = steamNet.pump();
      if ((r.msgs.length || r.lost.length || r.joins.length) && win && !win.isDestroyed()) win.webContents.send('bn:net:in', r);
    }, 2);
    app.on('will-quit', () => clearInterval(pump));
  }

  const createWindow = (): BrowserWindow => {
    const prefs = display.prefs;
    const areas: Bounds[] = screen.getAllDisplays().map((d) => d.workArea);
    const main = screen.getPrimaryDisplay().workArea;
    let bounds = prefs.bounds && onScreen(prefs.bounds, areas) ? prefs.bounds : null;
    if (!bounds) {
      // First run in a window: 16:9 at 80% of the main screen, centred.
      const w = Math.round(Math.max(MIN_W, Math.min(main.width * 0.8, (main.height * 0.8 * 16) / 9)));
      const h = Math.round((w * 9) / 16);
      bounds = { x: Math.round(main.x + (main.width - w) / 2), y: Math.round(main.y + (main.height - h) / 2), width: w, height: h };
    }
    const icon = path.join(app.getAppPath(), 'build-resources', 'icon.png');
    const w = new BrowserWindow({
      ...bounds,
      minWidth: MIN_W,
      minHeight: MIN_H,
      fullscreen: prefs.fullscreen,
      show: false,
      backgroundColor: '#070b1a',
      title: 'Bombernova',
      autoHideMenuBar: true,
      ...(fs.existsSync(icon) ? { icon } : {}),
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        spellcheck: false,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required',
        devTools: debugAllowed,
      },
    });
    if (prefs.maximized && !prefs.fullscreen) w.maximize();
    w.once('ready-to-show', () => w.show());

    const sendDisplay = () => {
      if (!w.isDestroyed()) w.webContents.send('bn:display', { fullscreen: w.isFullScreen() });
    };
    w.on('enter-full-screen', () => {
      display.update({ fullscreen: true });
      sendDisplay();
    });
    w.on('leave-full-screen', () => {
      display.update({ fullscreen: false });
      sendDisplay();
    });
    const keepBounds = () => {
      if (!w.isFullScreen() && !w.isMaximized() && !w.isMinimized()) display.update({ bounds: w.getBounds() });
    };
    w.on('resize', keepBounds);
    w.on('move', keepBounds);
    w.on('maximize', () => display.update({ maximized: true }));
    w.on('unmaximize', () => display.update({ maximized: false }));

    // PC conventions: F11 and Alt+Enter switch fullscreen / window; F12 opens DevTools in development.
    w.webContents.on('before-input-event', (e, input) => {
      if (input.type !== 'keyDown') return;
      if (input.key === 'F11' || (input.alt && input.key === 'Enter')) {
        e.preventDefault();
        if (!input.isAutoRepeat) w.setFullScreen(!w.isFullScreen());
      } else if (debugAllowed && input.key === 'F12') {
        e.preventDefault();
        w.webContents.toggleDevTools();
      }
    });
    // The page may never leave the game or open other windows.
    w.webContents.on('will-navigate', (e, url) => {
      if (!isAppUrl(url)) e.preventDefault();
    });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('console-message', (e) => {
      if (e.level === 'error') log.write('error', 'page:', e.message, `${e.sourceId}:${e.lineNumber}`);
    });
    // A crashed page comes back (the save is on disk); a page that keeps crashing is left alone.
    const crashes: number[] = [];
    w.webContents.on('render-process-gone', (_e, d) => {
      log.write('error', `page gone: ${d.reason} (${d.exitCode})`);
      const now = Date.now();
      while (crashes.length && now - crashes[0]! > 60_000) crashes.shift();
      crashes.push(now);
      if (!quitting && d.reason !== 'clean-exit' && crashes.length <= 3) w.reload();
    });

    const q = query ? `?${query}` : '';
    void w.loadURL(DEV_URL ? `${DEV_URL}${q}` : `${ORIGIN}/index.html${q}`);
    return w;
  };

  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on('window-all-closed', () => app.quit());
  // Finish writing the save before the app goes (it is written on every change, so this is only the last one).
  app.on('before-quit', (e) => {
    if (quitting) return;
    e.preventDefault();
    quitting = true;
    display.flush();
    void saves.flush().finally(() => {
      steam.shutdown();
      log.write('info', 'quit');
      app.quit();
    });
  });

  win = createWindow();
  win.on('closed', () => {
    win = null;
  });
}
