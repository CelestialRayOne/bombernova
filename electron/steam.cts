// Steam, through steamworks-ffi-node (it loads Valve's steam_api library from the Steamworks SDK). Inert until the
// SDK's redistributable files are in steamworks_sdk/ (downloaded from the Steamworks partner site; not ours to
// publish, so git-ignored) and Steam is running: without them the game runs normally, just without Steam features.
import fs from 'node:fs';
import path from 'node:path';
import type { SteamworksSDK } from 'steamworks-ffi-node';
import { type NetSdk, SteamNet } from './steamNet.cjs';
import { steamTickets, type TicketSdk, type TicketSource } from './rating.cjs';

export interface SteamState {
  running: boolean;
  appId: number | null;
  /** 64-bit Steam ID as a decimal string. */
  steamId: string | null;
  name: string | null;
  deck: boolean;
}

export interface SteamHandle {
  readonly state: SteamState;
  /** Steam is relaunching the game through itself (a direct start of the packaged game): quit right away. */
  readonly restarting: boolean;
  /** Online play over Steam's lobbies and relays (null without Steam). */
  readonly net: SteamNet | null;
  /** Tickets that say who this player is, for the rating server (null without Steam). */
  readonly tickets: TicketSource | null;
  shutdown(): void;
}

const OFF: SteamState = { running: false, appId: null, steamId: null, name: null, deck: false };
const off = (restarting = false): SteamHandle => ({ state: { ...OFF }, restarting, net: null, tickets: null, shutdown() {} });

/** The Steam library inside the SDK folder for this OS, or null when it isn't there. */
export function steamLibrary(sdkDir: string): string | null {
  const rel = process.platform === 'win32'
    ? (process.arch === 'x64' ? 'redistributable_bin/win64/steam_api64.dll' : 'redistributable_bin/steam_api.dll')
    : process.platform === 'darwin'
      ? 'redistributable_bin/osx/libsteam_api.dylib'
      : process.arch === 'arm64' ? 'redistributable_bin/linuxarm64/libsteam_api.so' : 'redistributable_bin/linux64/libsteam_api.so';
  const f = path.join(sdkDir, rel);
  return fs.existsSync(f) ? f : null;
}

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export interface SteamOptions {
  appId: number;
  sdkDir: string;
  /** Packaged builds with the real App ID: make sure the game was started by Steam (it relaunches it if not). */
  enforceLaunch: boolean;
  log: (level: 'info' | 'warn' | 'error', ...parts: unknown[]) => void;
}

export function startSteam(opts: SteamOptions): SteamHandle {
  if (!steamLibrary(opts.sdkDir)) {
    opts.log('info', `steam: no Steamworks SDK in ${opts.sdkDir}, running without Steam`);
    return off();
  }
  let sdk: SteamworksSDK;
  try {
    // Loaded only when the SDK is there, so a missing native piece can never stop the game from starting.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('steamworks-ffi-node') as typeof import('steamworks-ffi-node');
    sdk = mod.SteamworksSDK.getInstance();
    sdk.setLogger({
      debug: () => {},
      info: (...a: unknown[]) => opts.log('info', 'steam:', ...a),
      warn: (...a: unknown[]) => opts.log('warn', 'steam:', ...a),
      error: (...a: unknown[]) => opts.log('error', 'steam:', ...a),
    });
    sdk.setSdkPath(opts.sdkDir);
    if (opts.enforceLaunch && sdk.restartAppIfNecessary(opts.appId)) return off(true);
    if (!sdk.init({ appId: opts.appId })) {
      opts.log('warn', 'steam: init failed (is Steam running and logged in?)');
      return off();
    }
  } catch (e) {
    opts.log('error', 'steam: could not start', e);
    return off();
  }
  const status = safe(() => sdk.getStatus(), null);
  const state: SteamState = {
    running: true,
    appId: opts.appId,
    steamId: status?.steamId && /^\d+$/.test(status.steamId) ? status.steamId : null,
    name: safe(() => sdk.friends.getPersonaName(), null) || null,
    deck: safe(() => sdk.utils.isSteamRunningOnSteamDeck(), false),
  };
  opts.log('info', `steam: connected (app ${opts.appId}${state.deck ? ', Steam Deck' : ''})`);
  // Online play (steamNet.cts): only with a Steam ID to be known by.
  let net: SteamNet | null = null;
  if (state.steamId) {
    try {
      net = new SteamNet(sdk as unknown as NetSdk, state.steamId, opts.log);
      net.start();
    } catch (e) {
      opts.log('error', 'steam: online play unavailable', e);
      net = null;
    }
  }
  // Steam's callbacks (overlay, invites, lobby events) arrive when this is pumped; online play pumps its own, faster.
  const timer = setInterval(() => safe(() => sdk.runCallbacks(), undefined), 50);
  return {
    state,
    restarting: false,
    net,
    tickets: state.steamId ? steamTickets(sdk as unknown as TicketSdk) : null,
    shutdown() {
      clearInterval(timer);
      safe(() => net?.close(), undefined);
      safe(() => sdk.shutdown(), undefined);
    },
  };
}
