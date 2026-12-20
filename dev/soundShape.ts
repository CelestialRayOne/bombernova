// A candidate's pitch and speed, set apart (owner, 2026-12-20: "a live pitch modifier and a live compresser": the
// pitch in %, and the sound played faster or slower without cutting it). The picker plays a candidate through this as
// the sliders move, and scripts/use-sound.mjs installs it through the very same code, so the installed file is the one
// heard. Plain TypeScript (no DOM, no Node): Node runs it with its type stripping.
//
// Pitch: resampled (windowed sinc), which also changes the length; the length is then set to the asked speed by
// WSOLA (overlap-add of short windows, each placed where it lines up best with the last), which keeps the pitch. A
// change of both by the same % is a plain resample: the game's own pitch, no stretching at all.

/** Changes in %: pitch -30 is the pitch x0.7; speed +25 plays 1.25 times as fast (a fifth shorter). */
export interface Shape { pitch: number; speed: number }

export const NO_SHAPE: Shape = { pitch: 0, speed: 0 };
export const PITCH_RANGE = [-60, 100] as const;
// Down to -70%: the Prism's cage warning slowed so its blast lands on the light-up (owner, 2026-12-20) needs -65.4%.
export const SPEED_RANGE = [-70, 150] as const;

export const isShaped = (s: Shape): boolean => s.pitch !== 0 || s.speed !== 0;

const pct = (v: number): string => `${v > 0 ? '+' : ''}${v}%`;

/** "pitch -30%", "speed +20%", "pitch -30% speed +20%" ("" for none): in chosen.json after the candidate number. */
export function shapeLabel(s: Shape): string {
  return [s.pitch ? `pitch ${pct(s.pitch)}` : '', s.speed ? `speed ${pct(s.speed)}` : ''].filter(Boolean).join(' ');
}

/** The shape a label names (shapeLabel's inverse); null if the text is not one. */
export function parseShape(text: string): Shape | null {
  const m = /^(?:pitch ([+-]\d+(?:\.\d+)?)%)?\s*(?:speed ([+-]\d+(?:\.\d+)?)%)?$/.exec(text.trim());
  if (!m || (!m[1] && !m[2])) return null;
  return { pitch: Number(m[1] ?? 0), speed: Number(m[2] ?? 0) };
}

/** A shape inside its ranges, both changes to a tenth of a percent (the sliders move in whole ones). */
export function clampShape(s: Shape): Shape {
  const c = (v: number, [lo, hi]: readonly [number, number]): number => Math.round(Math.min(hi, Math.max(lo, v)) * 10) / 10;
  return { pitch: c(s.pitch, PITCH_RANGE), speed: c(s.speed, SPEED_RANGE) };
}

// ---- Resampling: x played `rate` times as fast (higher and shorter), band-limited so a pitch up does not alias.
const TAPS = 16;
function sinc(t: number): number {
  return t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
}
export function resample(x: Float32Array, rate: number): Float32Array {
  if (rate === 1) return x.slice();
  const n = Math.max(1, Math.round(x.length / rate));
  const fc = Math.min(1, 1 / rate); // cutoff, as a share of the source's Nyquist
  const half = Math.ceil(TAPS / fc);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i * rate;
    const k0 = Math.floor(t);
    let acc = 0;
    for (let k = k0 - half + 1; k <= k0 + half; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = t - k;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / half); // Hann taper over the kernel
      acc += x[k]! * fc * sinc(fc * d) * w;
    }
    out[i] = acc;
  }
  return out;
}

// ---- WSOLA: y made `factor` times as long, pitch kept.
export function stretch(y: Float32Array, factor: number, sr: number): Float32Array {
  if (Math.abs(factor - 1) < 1e-4) return y.slice();
  const W = 2 * Math.round(0.023 * sr); // 46 ms windows
  const hs = W / 2; // half overlap out
  const tol = Math.round(W / 8); // how far a window may move to line up
  const n = y.length;
  const m = Math.max(1, Math.round(n * factor));
  const src = new Float32Array(n + 2 * W + 2 * tol);
  src.set(y, tol);
  const win = new Float32Array(W);
  for (let j = 0; j < W; j++) win[j] = Math.sin((Math.PI * j) / W) ** 2;
  const out = new Float32Array(m + W);
  const norm = new Float32Array(m + W);
  let prev = 0; // where (in y) the last window was taken from
  for (let k = 0; k * hs < m; k++) {
    const nominal = Math.round((k * hs) / factor);
    let pos = nominal;
    if (k > 0) {
      // The stretch that best continues the last window: compared on every second sample.
      const want = prev + hs;
      let best = -Infinity;
      for (let d = -tol; d <= tol; d++) {
        const p = nominal + d;
        if (p < -tol || p > n) continue;
        let dot = 0;
        let en = 1e-9;
        for (let j = 0; j < W; j += 2) {
          const a = src[p + tol + j]!;
          dot += a * src[want + tol + j]!;
          en += a * a;
        }
        const sc = dot / Math.sqrt(en);
        if (sc > best) { best = sc; pos = p; }
      }
    }
    const o = k * hs;
    for (let j = 0; j < W; j++) {
      out[o + j]! += win[j]! * src[pos + tol + j]!;
      norm[o + j]! += win[j]!;
    }
    prev = pos;
  }
  const res = new Float32Array(m);
  for (let i = 0; i < m; i++) res[i] = norm[i]! > 1e-3 ? out[i]! / norm[i]! : 0;
  return res;
}

/** x with its pitch and speed changed (see the top of this file). Never louder than full scale. */
export function shapeSound(x: Float32Array, sr: number, s: Shape): Float32Array {
  if (!isShaped(s)) return x.slice();
  const r = 1 + s.pitch / 100;
  const v = 1 + s.speed / 100;
  const out = stretch(resample(x, r), r / v, sr);
  let pk = 0;
  for (const a of out) pk = Math.max(pk, Math.abs(a));
  if (pk > 0.999) for (let i = 0; i < out.length; i++) out[i]! *= 0.999 / pk;
  return out;
}

// ---- WAV in and out: 16-bit PCM, as the candidates and the game's sounds are.
export interface Pcm { sr: number; data: Float32Array }

export function readWav(bytes: Uint8Array): Pcm {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number): string => String.fromCharCode(bytes[o]!, bytes[o + 1]!, bytes[o + 2]!, bytes[o + 3]!);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a WAV file');
  let o = 12;
  let ch = 1;
  let sr = 0;
  let bits = 0;
  while (o + 8 <= bytes.length) {
    const id = tag(o);
    const len = dv.getUint32(o + 4, true);
    if (id === 'fmt ') {
      if (dv.getUint16(o + 8, true) !== 1) throw new Error('only PCM WAV');
      ch = dv.getUint16(o + 10, true);
      sr = dv.getUint32(o + 12, true);
      bits = dv.getUint16(o + 22, true);
    } else if (id === 'data') {
      if (bits !== 16) throw new Error(`only 16-bit WAV (this one is ${bits}-bit)`);
      const frames = Math.floor(Math.min(len, bytes.length - o - 8) / (2 * ch));
      const data = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let a = 0;
        for (let c = 0; c < ch; c++) a += dv.getInt16(o + 8 + 2 * (i * ch + c), true);
        data[i] = a / ch / 32767;
      }
      return { sr, data };
    }
    o += 8 + len + (len & 1);
  }
  throw new Error('WAV without data');
}

export function writeWav({ sr, data }: Pcm): Uint8Array {
  const bytes = new Uint8Array(44 + 2 * data.length);
  const dv = new DataView(bytes.buffer);
  const put = (o: number, s: string): void => { for (let i = 0; i < 4; i++) bytes[o + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); dv.setUint32(4, 36 + 2 * data.length, true); put(8, 'WAVE');
  put(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, 2 * sr, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  put(36, 'data'); dv.setUint32(40, 2 * data.length, true);
  for (let i = 0; i < data.length; i++) dv.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, data[i]!)) * 32767), true);
  return bytes;
}
