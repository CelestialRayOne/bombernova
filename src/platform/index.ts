// Platform layer entry point. src/main.ts composes these; game code depends only on the interfaces.
import { type Platform, desktopPlatform, findBridge, webPlatform } from './platform';
import { type SaveStore, bridgeSaveStore, localStorageSaveStore } from './save';

export { type AudioService, type LoopHandle, type PlayOptions, nullAudio, webAudio } from './audio';
export type { AppInfo, DesktopBridge, DisplayState, SaveName, SteamInfo } from './bridge';
export { onVisibilityChange } from './lifecycle';
export { type DisplayControl, type Platform, type PlatformKind, desktopPlatform, findBridge, webPlatform } from './platform';
export { type SafeArea, readSafeArea } from './safearea';
export {
  type SaveStore, DEFAULT_SAVE_KEY, bridgeSaveStore, kvSaveStore, localStorageSaveStore, memorySaveStore, sanitizeProgress,
} from './save';
export { type MusicId, type SfxId, MUSIC_IDS, SFX_IDS } from './soundIds';
export { type KeyValue, safeLocalStorage } from './storage';

/** The desktop app when the game runs inside it, else a browser (development and tests). */
export function createPlatform(): Platform {
  const bridge = findBridge();
  return bridge ? desktopPlatform(bridge) : webPlatform();
}

/** The desktop app keeps the save in a file (synced by Steam Cloud); a browser keeps it in localStorage. */
export function createSaveStore(): SaveStore {
  const bridge = findBridge();
  return bridge ? bridgeSaveStore(bridge) : localStorageSaveStore();
}
