// The desktop app's bridge: electron/preload.cts puts it on `window.bombernova`. Types only, shared by the preload
// script and the game so both sides agree on it. The game never touches Electron or Node directly.

/** Files the game keeps in the player's save folder (the folder Steam Cloud syncs). */
export type SaveName = 'progress';

export interface DisplayState {
  /** Borderless fullscreen (the default) or a window. */
  fullscreen: boolean;
}

export interface SteamInfo {
  /** Steam is running and the game is connected to it. */
  running: boolean;
  appId: number | null;
  /** The player's Steam name, when connected. */
  name: string | null;
  /** Running on a Steam Deck. */
  deck: boolean;
}

export interface AppInfo {
  version: string;
  /** A packaged build (false when run from the project with `npm run desktop`). */
  packaged: boolean;
  /** The operating system (Node's process.platform: 'win32', 'linux', 'darwin'). */
  os: string;
  display: DisplayState;
  steam: SteamInfo;
}

export interface DesktopBridge {
  readonly kind: 'desktop';
  info(): Promise<AppInfo>;
  /** The file's text, or null when there is none yet (a damaged file falls back to its backup). */
  readSave(name: SaveName): Promise<string | null>;
  /** Written safely: a crash mid-write keeps the previous save. */
  writeSave(name: SaveName, data: string): Promise<void>;
  removeSave(name: SaveName): Promise<void>;
  setDisplay(patch: Partial<DisplayState>): Promise<DisplayState>;
  /** The display changed outside the game's menus (F11, Alt+Enter). Returns an unsubscribe function. */
  onDisplay(cb: (s: DisplayState) => void): () => void;
  quit(): void;
}
