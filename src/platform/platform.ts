// What the game needs from the machine it runs on: the desktop app (Electron, Steam) or a browser (development and
// tests). Scenes only see this interface.
import type { DesktopBridge, DisplayState, NetBridge, RatingBridge, SteamInfo } from './bridge';

export type PlatformKind = 'desktop' | 'web';

export interface DisplayControl {
  /** The last known state (kept in sync when F11 or Alt+Enter changes it). */
  state(): DisplayState;
  set(patch: Partial<DisplayState>): Promise<DisplayState>;
  /** Returns an unsubscribe function. */
  onChange(cb: (s: DisplayState) => void): () => void;
}

export interface Platform {
  readonly kind: PlatformKind;
  /** The desktop app can close itself (the main menu's QUIT); a browser tab can't. */
  readonly canQuit: boolean;
  quit(): void;
  /** Fullscreen or windowed: the desktop app only. */
  readonly display: DisplayControl | null;
  /** Steam's status (never running in a browser). */
  steam(): SteamInfo;
  /** Online play over Steam, when Steam is running with it (null in a browser, or without Steam). */
  net(): NetBridge | null;
  /** The way to the rating server for ranked play (null in a browser). */
  rating(): RatingBridge | null;
  /** Reads what the app knows at start (display mode, Steam). Never rejects. */
  init(): Promise<void>;
}

const NO_STEAM: SteamInfo = { running: false, appId: null, name: null, deck: false };

export function webPlatform(): Platform {
  return {
    kind: 'web',
    canQuit: false,
    quit() {},
    display: null,
    steam: () => ({ ...NO_STEAM }),
    net: () => null,
    rating: () => null,
    init: async () => {},
  };
}

export function desktopPlatform(bridge: DesktopBridge): Platform {
  let display: DisplayState = { fullscreen: true };
  let steam: SteamInfo = { ...NO_STEAM };
  const listeners = new Set<(s: DisplayState) => void>();
  const update = (s: DisplayState) => {
    display = { fullscreen: s.fullscreen === true };
    for (const cb of [...listeners]) {
      try {
        cb({ ...display });
      } catch {
        // a faulty listener must not stop the others
      }
    }
  };
  try {
    bridge.onDisplay(update);
  } catch {
    // no live updates; the state still follows the game's own changes
  }
  return {
    kind: 'desktop',
    canQuit: true,
    quit: () => bridge.quit(),
    display: {
      state: () => ({ ...display }),
      async set(patch) {
        try {
          update(await bridge.setDisplay(patch));
        } catch {
          // keep the old state
        }
        return { ...display };
      },
      onChange(cb) {
        listeners.add(cb);
        return () => {
          listeners.delete(cb);
        };
      },
    },
    steam: () => ({ ...steam }),
    net: () => (steam.online && bridge.net ? bridge.net : null),
    rating: () => (steam.online && bridge.rating ? bridge.rating : null),
    async init() {
      try {
        const info = await bridge.info();
        display = { fullscreen: info.display.fullscreen === true };
        steam = { ...NO_STEAM, ...info.steam };
      } catch {
        // defaults: fullscreen, no Steam
      }
    },
  };
}

/** The desktop app's bridge when the game runs inside it, else null. */
export function findBridge(): DesktopBridge | null {
  try {
    const b = (globalThis as { bombernova?: DesktopBridge }).bombernova;
    return b && b.kind === 'desktop' ? b : null;
  } catch {
    return null;
  }
}
