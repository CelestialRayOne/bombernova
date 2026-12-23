// The game's sounds against a pretend Web Audio and a pretend network: a sound whose file can't be read at first (the
// desktop app reads the game's files from the build folder, and a build rewriting it under a running app left
// sounds silent until a restart, 2026-12-18) is tried again and plays; one that never loads is logged, and tried
// again when it's wanted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { webAudio } from './audio';

class Param {
  value = 1;
  setTargetAtTime(): void {}
}
class Node {
  gain = new Param();
  pan = new Param();
  connect<T>(n: T): T {
    return n;
  }
}
class Source extends Node {
  buffer: unknown = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  playbackRate = new Param();
  onended: (() => void) | null = null;
  start(): void {
    Source.started.push(this);
  }
  stop(): void {}
  /** Every source started, in order. */
  static started: Source[] = [];
}
class Ctx {
  /** The one the audio made (it makes one). */
  static last: Ctx | null = null;
  state = 'running';
  currentTime = 0;
  sampleRate = 44100;
  destination = new Node();
  createGain(): Node {
    return new Node();
  }
  createBufferSource(): Source {
    return new Source();
  }
  createStereoPanner(): Node {
    return new Node();
  }
  decodeAudioData(b: ArrayBuffer): Promise<unknown> {
    return Promise.resolve({ duration: 0.3, length: b.byteLength, name: new TextDecoder().decode(b) });
  }
  resume(): Promise<void> {
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    return Promise.resolve();
  }
  constructor() {
    Ctx.last = this;
  }
}

const g = globalThis as unknown as { AudioContext?: unknown; fetch: typeof fetch };
const realFetch = g.fetch;

beforeEach(() => {
  vi.useFakeTimers();
  Ctx.last = null;
  g.AudioContext = Ctx;
});

afterEach(() => {
  vi.useRealTimers();
  g.fetch = realFetch;
  delete g.AudioContext;
  vi.restoreAllMocks();
});

/** A network where the click's file fails the first `fails` times it's asked for (Infinity: until `fixed`). */
function network(fails: number) {
  const n = { fails, asked: 0, fixed: false };
  g.fetch = (async (u: string | URL) => {
    if (String(u).includes('uiClick')) {
      n.asked++;
      if (!n.fixed && n.fails-- > 0) return new Response('', { status: 404 });
    }
    return new Response(new Uint8Array([82, 73, 70, 70]));
  }) as typeof fetch;
  return n;
}

describe('sounds load even when their files blink (src/platform/audio.ts)', () => {
  it('a sound whose file fails at first is tried again, and plays', async () => {
    const n = network(2);
    const a = webAudio();
    a.unlock();
    await vi.advanceTimersByTimeAsync(1000);
    // Still trying: not there yet.
    expect(a.play('uiClick')).toBeNull();
    await vi.advanceTimersByTimeAsync(8000);
    expect(n.asked).toBe(3);
    expect(a.play('uiClick')).not.toBeNull();
    expect(a.state().played?.uiClick).toBe(1);
    // Everything else loaded the first time.
    expect(a.play('bombPlace')).not.toBeNull();
  });

  it('one that never loads is said in the log, and tried again (now and then) when it is wanted', async () => {
    const n = network(Infinity);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = webAudio();
    a.unlock();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(err).toHaveBeenCalledWith(expect.stringContaining('uiClick'));
    const asked = n.asked;
    // Wanted: refused this time, and its file asked for again.
    expect(a.play('uiClick')).toBeNull();
    expect(a.state().refused?.['uiClick:not-loaded']).toBe(1);
    await vi.advanceTimersByTimeAsync(10);
    expect(n.asked).toBe(asked + 1);
    // Not again on every frame.
    Ctx.last!.currentTime = 2;
    expect(a.play('uiClick')).toBeNull();
    // The file is back (the build finished): the try under way gets it, and the sound plays.
    n.fixed = true;
    await vi.advanceTimersByTimeAsync(2000);
    Ctx.last!.currentTime = 3;
    expect(a.play('uiClick')).not.toBeNull();
  });
});

describe('variants (src/platform/audio.ts)', () => {
  it('the Sludge Titan\'s goo hits play their two picks in turn (owner, 2026-12-20: "#5 and #6 (alternate)")', async () => {
    // Each file's bytes are its address, so a buffer says which file it is.
    g.fetch = (async (u: string | URL) => new Response(new TextEncoder().encode(String(u)))) as typeof fetch;
    const a = webAudio();
    a.unlock();
    await vi.advanceTimersByTimeAsync(10_000);
    Source.started = [];
    for (let k = 0; k < 8; k++) {
      Ctx.last!.currentTime = 10 + k;
      expect(a.play('bossSludgeGooHit')).not.toBeNull();
      Source.started.at(-1)!.onended?.(); // it has played out
    }
    const files = Source.started.map((s) => /bossSludgeGooHit-(\d)/.exec((s.buffer as { name: string }).name)?.[1]);
    expect(files).toEqual(['1', '2', '1', '2', '1', '2', '1', '2']);
  });

  it('a dying boss\'s three big blasts are its three picks, one each (owner, 2026-12-23: "alternate them")', async () => {
    g.fetch = (async (u: string | URL) => new Response(new TextEncoder().encode(String(u)))) as typeof fetch;
    const a = webAudio();
    a.unlock();
    await vi.advanceTimersByTimeAsync(10_000);
    Source.started = [];
    for (let k = 0; k < 6; k++) {
      Ctx.last!.currentTime = 10 + k;
      expect(a.play('bossDeathBlast')).not.toBeNull();
      Source.started.at(-1)!.onended?.();
    }
    const files = Source.started.map((s) => /bossDeathBlast-(\d)/.exec((s.buffer as { name: string }).name)?.[1]);
    expect(files).toEqual(['1', '2', '3', '1', '2', '3']);
  });
});
