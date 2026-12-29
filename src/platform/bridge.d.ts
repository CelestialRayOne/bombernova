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
  /** Online play over Steam is available (Steam running, with a Steam ID). */
  online?: boolean;
}

/** How joining or hosting a Steam lobby went (electron/steamNet.cts). */
export interface NetJoin {
  ok: boolean;
  error?: 'no-steam' | 'none' | 'full' | 'version' | 'failed' | 'taken' | 'ranked';
  lobby?: string;
  /** This player's Steam ID, the lobby's owner and its code. */
  self?: string;
  owner?: string;
  code?: string;
}

/** What came in from Steam since the last time: messages, peers whose connection closed, lobbies a friend asked to join. */
export interface NetIncoming {
  msgs: { from: string; data: Uint8Array }[];
  lost: string[];
  joins: string[];
}

/** What a Steam lobby is: who may find it, and how (electron/steamNet.cts). */
export interface LobbySpec {
  mode: 'battle' | 'survival';
  /** Quick Match may find it. */
  quick?: boolean;
  /** Ranked: this player's rating, and how far from it a search goes by now (null: any). */
  ranked?: { rating: number; span: number | null };
}

/** Online play over Steam (the desktop app with Steam running). */
export interface NetBridge {
  host(code: string, build: string, spec: LobbySpec): Promise<NetJoin>;
  join(code: string, build: string): Promise<NetJoin>;
  /** `ranked`: found by a ranked search (the only way into a ranked lobby: no friends in it). */
  joinLobby(lobby: string, build: string, ranked?: boolean): Promise<NetJoin>;
  /** Quick Match: an open lobby of this kind to join, or null. */
  quick(build: string, spec: LobbySpec): Promise<string | null>;
  leave(): void;
  invite(): void;
  /** Whether others may still come into this lobby. */
  setOpen(open: boolean): void;
  send(batch: { to: string; data: Uint8Array; reliable: boolean }[]): void;
  /** Start hearing what comes in (the game is ready for it). Returns an unsubscribe function. */
  onIncoming(cb: (r: NetIncoming) => void): () => void;
}

/** Ranked play: one call to the rating server, and its answer (src/net/ranked.ts RatingLink). */
export interface RatingBridge {
  call(
    op: 'me' | 'start' | 'beat' | 'leave' | 'result' | 'outcome', body?: Record<string, unknown>,
  ): Promise<{ ok: true; data: unknown } | { ok: false; error: 'closed' | 'offline' | 'refused' }>;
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
  readonly net: NetBridge;
  /** The rating server (electron/rating.cts). */
  readonly rating: RatingBridge;
}
