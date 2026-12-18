// Audio: CC0 recordings (src/assets/sfx/<id>-<n>.wav variants, src/assets/music/<id>.mp3) played through WebAudio.
// Buffers are fetched and decoded after the first user gesture; music is decoded on first use and crossfaded.
import { MUSIC_IDS, type MusicId, SFX_IDS, type SfxId } from './soundIds';

export interface PlayOptions {
  vol?: number;
  /** Playback rate (pitch). Default: a small random variation. */
  rate?: number;
  pan?: number;
  /** Play this variant (0-based) instead of a random one. */
  variant?: number;
}

export interface LoopHandle {
  setVolume(v: number): void;
  stop(): void;
}

export interface AudioService {
  unlock(): void;
  /** Silent while the page does not have focus (owner: never play unless the game's tab is focused). */
  setFocused(f: boolean): void;
  setVolumes(sfx: number, music: number): void;
  /** Plays a sound; the handle can cut it short (e.g. a rev that ends when the dash starts). */
  play(id: SfxId, opts?: PlayOptions): { stop(): void } | null;
  loop(id: SfxId, vol?: number): LoopHandle;
  music(id: MusicId | null): void;
  /** Pause everything (hidden window); resume restores. */
  suspend(on: boolean): void;
  /** For the tests: the track playing now and the audio's sample rate (0 until audio is unlocked). */
  state(): { music: MusicId | null; rate: number };
}

const SFX_FILES = import.meta.glob('../assets/sfx/*.wav', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const MUSIC_FILES = import.meta.glob('../assets/music/*.mp3', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

function filesById<T extends string>(files: Record<string, string>, ids: readonly T[], re: RegExp): Map<T, string[]> {
  const out = new Map<T, string[]>();
  for (const [path, url] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))) {
    const m = re.exec(path);
    const id = m?.[1] as T | undefined;
    if (!id || !ids.includes(id)) continue;
    const list = out.get(id) ?? [];
    list.push(url);
    out.set(id, list);
  }
  return out;
}

const SFX_URLS = filesById(SFX_FILES, SFX_IDS, /\/([A-Za-z0-9]+)-\d+\.wav$/);
const MUSIC_URLS = filesById(MUSIC_FILES, MUSIC_IDS, /\/([A-Za-z0-9]+)\.mp3$/);
/**
 * Where a track's loop starts (seconds): the part before it is an intro that plays once, then the rest loops to the
 * end of the file (scripts/audio/level_music.py writes it). Tracks not listed loop whole.
 */
const LOOP_FILES = import.meta.glob('../assets/music/loops.json', { import: 'default', eager: true }) as Record<string, Record<string, number>>;
const MUSIC_LOOP_START: Partial<Record<MusicId, number>> = Object.values(LOOP_FILES)[0] ?? {};

/** Base mix levels per sound (recordings are normalised; this balances them). */
const LEVEL: Partial<Record<SfxId, number>> = {
  explode: 0.85, explodeBig: 0.95, footstep: 0.22, fuse: 0.35, gold: 0.55, bombPlace: 0.6, beamHum: 0.3, conveyor: 0.12,
  bubbles: 0.35, robotHurt: 0.5, uiClick: 0.5, slime: 0.4, toxic: 0.45, quantum: 0.55, step: 0.2,
} as Partial<Record<SfxId, number>>;

export function webAudio(): AudioService {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let sfxBus: GainNode | null = null;
  let musicBus: GainNode | null = null;
  let sfxVol = 0.8;
  let musicVol = 0.55;
  let focused = typeof document === 'undefined' || document.hasFocus();
  let suspended = false;
  const buffers = new Map<SfxId, AudioBuffer[]>();
  const musicBuffers = new Map<MusicId, AudioBuffer>();
  const lastPlay = new Map<SfxId, number>();
  const active = new Map<SfxId, number>();
  let loading = false;
  let currentMusic: { id: MusicId; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  let wantedMusic: MusicId | null = null;

  function applyGains(): void {
    if (!master || !sfxBus || !musicBus || !ctx) return;
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(suspended || !focused ? 0 : 1, t, 0.03);
    sfxBus.gain.setTargetAtTime(sfxVol, t, 0.03);
    musicBus.gain.setTargetAtTime(musicVol * 0.7, t, 0.05);
  }

  async function decode(url: string): Promise<AudioBuffer | null> {
    if (!ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.arrayBuffer();
      return await ctx.decodeAudioData(data);
    } catch {
      return null;
    }
  }

  async function loadAll(): Promise<void> {
    if (loading) return;
    loading = true;
    // Frequent sounds first.
    const order = [...SFX_URLS.keys()].sort((a, b) => (PRIORITY.includes(b) ? 1 : 0) - (PRIORITY.includes(a) ? 1 : 0));
    // Several at a time: one by one, sounds late in the list (the death clips...) stayed silent for half a minute.
    let next = 0;
    const worker = async () => {
      while (next < order.length) {
        const id = order[next++]!;
        const files = SFX_URLS.get(id) ?? [];
        const list = (await Promise.all(files.map((url) => decode(url)))).filter((b): b is AudioBuffer => !!b);
        if (list.length) buffers.set(id, list);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }

  async function ensureMusic(id: MusicId): Promise<AudioBuffer | null> {
    const have = musicBuffers.get(id);
    if (have) return have;
    // A track that isn't installed falls back to its kind's first one (boss tracks to musicBoss, any other level track
    // to musicLevel), so a level never keeps the menu music playing.
    const fallback = id.startsWith('musicBoss') ? 'musicBoss' : id === 'musicMenu' ? null : 'musicLevel';
    const url = MUSIC_URLS.get(id)?.[0] ?? (fallback ? MUSIC_URLS.get(fallback)?.[0] : undefined);
    if (!url) return null;
    const b = await decode(url);
    if (b) musicBuffers.set(id, b);
    return b;
  }

  function startMusic(id: MusicId, buf: AudioBuffer): void {
    if (!ctx || !musicBus) return;
    const t = ctx.currentTime;
    if (currentMusic) {
      const old = currentMusic;
      old.gain.gain.setTargetAtTime(0, t, 0.4);
      setTimeout(() => {
        try {
          old.src.stop();
        } catch {
          // already stopped
        }
      }, 2000);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const from = MUSIC_LOOP_START[id] ?? 0;
    if (from > 0 && from < buf.duration - 1) {
      src.loopStart = from;
      src.loopEnd = buf.duration;
    }
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, t, 0.5);
    src.connect(gain).connect(musicBus);
    src.start();
    currentMusic = { id, src, gain };
  }

  const api: AudioService = {
    unlock() {
      if (!ctx) {
        try {
          const AC = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
            (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AC) return;
          // At the music's own rate (all 44.1 kHz): decoding never resamples it, which on a 48 kHz device would smear
          // the last fraction of a millisecond of each track, right where it loops. The browser converts the finished
          // mix to the device's rate instead (one continuous stream, no seams).
          try {
            ctx = new AC({ sampleRate: 44100 });
          } catch {
            ctx = new AC();
          }
          master = ctx.createGain();
          master.gain.value = 0;
          sfxBus = ctx.createGain();
          musicBus = ctx.createGain();
          sfxBus.connect(master);
          musicBus.connect(master);
          master.connect(ctx.destination);
          applyGains();
          void loadAll();
          if (wantedMusic) this.music(wantedMusic);
        } catch {
          ctx = null;
          return;
        }
      }
      if (ctx.state === 'suspended' && !suspended) void ctx.resume().catch(() => {});
    },
    setFocused(f) {
      focused = f;
      applyGains();
    },
    setVolumes(s, m) {
      sfxVol = Math.max(0, Math.min(1, s));
      musicVol = Math.max(0, Math.min(1, m));
      applyGains();
    },
    play(id, opts = {}) {
      if (!ctx || !sfxBus || suspended || !focused || sfxVol <= 0) return null;
      const list = buffers.get(id);
      if (!list?.length) return null;
      const now = ctx.currentTime;
      if (opts.variant === undefined && now - (lastPlay.get(id) ?? -1) < 0.035) return null;
      if ((active.get(id) ?? 0) >= 5) return null;
      lastPlay.set(id, now);
      // Variants are picked at random with equal weight, in no order (owner).
      const buf = list[opts.variant !== undefined ? opts.variant % list.length : Math.floor(Math.random() * list.length)] as AudioBuffer;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = opts.rate ?? 0.95 + Math.random() * 0.1;
      const gain = ctx.createGain();
      gain.gain.value = (opts.vol ?? 1) * (LEVEL[id] ?? 0.7);
      let node: AudioNode = src.connect(gain);
      if (opts.pan !== undefined && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, opts.pan));
        node = node.connect(p);
      }
      node.connect(sfxBus);
      active.set(id, (active.get(id) ?? 0) + 1);
      src.onended = () => active.set(id, Math.max(0, (active.get(id) ?? 1) - 1));
      src.start();
      const c = ctx;
      return {
        stop() {
          // Quick fade so the cut doesn't click.
          gain.gain.setTargetAtTime(0, c.currentTime, 0.02);
          try {
            src.stop(c.currentTime + 0.1);
          } catch {
            // already stopped
          }
        },
      };
    },
    loop(id, vol = 1) {
      let src: AudioBufferSourceNode | null = null;
      let gain: GainNode | null = null;
      let stopped = false;
      const start = () => {
        if (stopped || !ctx || !sfxBus) return;
        const buf = buffers.get(id)?.[0];
        if (!buf) {
          setTimeout(start, 500);
          return;
        }
        src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        gain = ctx.createGain();
        gain.gain.value = vol * (LEVEL[id] ?? 0.5);
        src.connect(gain).connect(sfxBus);
        src.start();
      };
      start();
      return {
        setVolume(v) {
          if (gain && ctx) gain.gain.setTargetAtTime(v * (LEVEL[id] ?? 0.5), ctx.currentTime, 0.1);
        },
        stop() {
          stopped = true;
          try {
            src?.stop();
          } catch {
            // not started
          }
        },
      };
    },
    music(id) {
      wantedMusic = id;
      if (!ctx) return;
      if (id === null) {
        if (currentMusic && ctx) {
          const old = currentMusic;
          old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
          setTimeout(() => {
            try {
              old.src.stop();
            } catch {
              // stopped
            }
          }, 1500);
          currentMusic = null;
        }
        return;
      }
      if (currentMusic?.id === id) return;
      void ensureMusic(id).then((buf) => {
        if (buf && wantedMusic === id && currentMusic?.id !== id) startMusic(id, buf);
      });
    },
    suspend(on) {
      suspended = on;
      applyGains();
      if (ctx) {
        if (on) void ctx.suspend().catch(() => {});
        else void ctx.resume().catch(() => {});
      }
    },
    state() {
      return { music: currentMusic?.id ?? null, rate: ctx?.sampleRate ?? 0 };
    },
  };
  // Back from the background (another tab or app in front): if the music asked for meanwhile never started (a hidden
  // page may not get to start it), it does now: a screen never keeps the last screen's music.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && wantedMusic && currentMusic?.id !== wantedMusic) api.music(wantedMusic);
    });
  }
  return api;
}

const PRIORITY: SfxId[] = ['bombPlace', 'explode', 'brickBreak', 'gold', 'footstep', 'uiClick', 'robotHurt', 'robotDeath', 'playerHurt'];

export function nullAudio(): AudioService {
  return {
    unlock() {},
    setFocused() {},
    setVolumes() {},
    play: () => null,
    loop: () => ({ setVolume() {}, stop() {} }),
    music() {},
    state: () => ({ music: null, rate: 0 }),
    suspend() {},
  };
}
