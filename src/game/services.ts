// Services the scenes use, set once by the composition root (src/main.ts).
import type { Progress } from '../core/types';
import type { NetHub } from '../net/online';
import type { RatingLink } from '../net/ranked';
import type { SteamLink } from '../net/steam';
import type { AudioService, MusicId, Platform, PlayOptions, SafeArea, SaveStore, SfxId } from '../platform';
import type { UrlFlags } from './config';
import type { LocalPlayer } from './party';

export interface Services {
  platform: Platform;
  audio: AudioService;
  save: SaveStore;
  flags: UrlFlags;
  dev: boolean;
  readSafeArea(): SafeArea;
  isTouch(): boolean;
}

export class GameContext {
  progress: Progress;
  inPlay = false;
  /** Same-screen co-op: who is playing (set by the lobby, kept until the players leave the campaign). */
  party: LocalPlayer[] | null = null;
  /** Online play: the connection, the lobby and the match (null when not online). */
  net: NetHub | null = null;
  /** Online play over Steam (null without it: a browser, or no Steam). */
  steam: SteamLink | null = null;
  /** Ranked play: the way to the rating server (null without one to ask). */
  rating: RatingLink | null = null;

  constructor(readonly services: Services, progress: Progress) {
    this.progress = progress;
    services.audio.setVolumes(progress.settings.sfx, progress.settings.music);
  }

  commit(): void {
    void this.services.save.save(this.progress).catch(() => {});
  }

  sfx(id: SfxId, opts?: PlayOptions): { stop(): void } | null {
    return this.services.audio.play(id, opts);
  }

  /** Whether a sound has its files in the game (one still waiting for the owner's pick has none). */
  hasSfx(id: SfxId): boolean {
    return this.services.audio.has(id);
  }

  music(id: MusicId | null): void {
    this.services.audio.music(id);
  }

  applyVolumes(): void {
    this.services.audio.setVolumes(this.progress.settings.sfx, this.progress.settings.music);
  }

  get debug(): boolean {
    return this.services.flags.debug || this.services.dev;
  }

  get touch(): boolean {
    return this.services.isTouch();
  }
}

let services: Services | null = null;
let context: GameContext | null = null;

export function provideServices(s: Services): void {
  services = s;
}
export function getServices(): Services {
  if (!services) throw new Error('services not provided');
  return services;
}
export function setContext(c: GameContext): void {
  context = c;
}
export function ctx(): GameContext {
  if (!context) throw new Error('game context not ready');
  return context;
}
