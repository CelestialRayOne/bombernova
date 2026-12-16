/* global atob, Buffer, OfflineAudioContext */
// Dev helper: turn harvested Freesound candidates (scripts/harvest-sfx.mjs) into game-ready clips for the preview page.
// Usage: node scripts/prep-sfx.mjs [config=scripts/sfx-config.json] [rawDir=dev/sfx-raw] [outDir=dev/sfx-candidates]
// Env: ONLY=a,b (just those ids; the index is still rebuilt from everything in outDir).
//
// SFX: dev/sfx-raw/<id>/<fsid>.mp3 -> <outDir>/<id>/NN.wav (NN = 01.., harvest order): mono, 22050 Hz, 16-bit,
//   leading silence trimmed, cut to the id's `cap` (else maxDur) seconds, quiet tail trimmed, tail faded, peak 0.9.
//   Ids with `loop: true` are made seamless instead (the end is crossfaded into the start, no fade-out).
// Music (ids in MUSIC of src/platform/soundIds.ts): the HQ mp3 is copied as is to <outDir>/<id>/NN.mp3. Candidate-only
//   music sets (CANDIDATE_MUSIC of dev/candidateSfx.ts) are music too; one put together by hand from several sources
//   (not in the config, e.g. musicPool) is only listed in the index from its <outDir>/<id>/meta.json, never rebuilt.
// Each id gets <outDir>/<id>/meta.json; <outDir>/index.json lists every id for dev/preview.ts.
// Decoding goes through Playwright's Chromium (no ffmpeg).
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const [configPath = 'scripts/sfx-config.json', rawDir = 'dev/sfx-raw', outDir = 'dev/sfx-candidates'] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const RATE = 22050;
const PEAK = 0.9;
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;

// Sound ids and descriptions straight from the game's list (read only).
const idsSrc = fs.readFileSync('src/platform/soundIds.ts', 'utf8');
// Candidate-only sets (alternatives for a game sound, not game ids): dev/candidateSfx.ts, listed with the SFX (or the
// music, for CANDIDATE_MUSIC).
const candSrc = fs.existsSync('dev/candidateSfx.ts') ? fs.readFileSync('dev/candidateSfx.ts', 'utf8') : '';
function block(name, src = idsSrc) {
  const m = new RegExp(`export const ${name} = \\{([\\s\\S]*?)\\} as const`).exec(src);
  const out = {};
  for (const [, k, d] of (m?.[1] ?? '').matchAll(/(\w+):\s*'((?:[^'\\]|\\.)*)'/g)) out[k] = d.replace(/\\'/g, "'");
  return out;
}
const SFX = { ...block('SFX'), ...block('CANDIDATE_SFX', candSrc) };
const MUSIC = { ...block('MUSIC'), ...block('CANDIDATE_MUSIC', candSrc) };

/** HTML entities left in titles by older harvests. */
const unent = (s) => String(s ?? '').replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function wav(samples, rate) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return buf;
}

function peakOf(arr) {
  let m = 0;
  for (const v of arr) m = Math.max(m, Math.abs(v));
  return m;
}

/** Peak envelope in windows of `w` samples. */
function envelope(d, w) {
  const env = [];
  for (let i = 0; i < d.length; i += w) {
    let m = 0;
    for (let k = i; k < Math.min(d.length, i + w); k++) m = Math.max(m, Math.abs(d[k]));
    env.push(m);
  }
  return env;
}

function process1(data, cfg) {
  const rawPeak = peakOf(data);
  let clipped = 0;
  for (const v of data) if (Math.abs(v) >= 0.985) clipped++;
  const stats = { rawPeak: +rawPeak.toFixed(3), clipped: +(clipped / Math.max(1, data.length)).toFixed(4) };
  if (rawPeak < 1e-3) return { seg: null, stats: { ...stats, silent: true } };
  const w = Math.round(RATE * 0.005);
  const env = envelope(data, w);
  // Leading silence: start 5 ms before the first window above -30 dB of the peak.
  let first = env.findIndex((m) => m > rawPeak * 0.03);
  if (first < 0) first = 0;
  const start = Math.max(0, first * w - Math.round(RATE * 0.005));
  const cap = cfg.cap ?? cfg.maxDur ?? 3;
  let seg;
  if (cfg.loop) {
    // Seamless loop of length `cap`: take cap + xf seconds and crossfade the extra into the start.
    const len = Math.min(Math.round(cap * RATE), Math.floor((data.length - start) * 0.75));
    const xf = Math.min(Math.round(RATE * 0.25), data.length - start - len);
    seg = Float32Array.from(data.slice(start, start + len));
    for (let i = 0; i < xf; i++) {
      const t = i / xf;
      seg[i] = seg[i] * Math.sqrt(t) + data[start + len + i] * Math.sqrt(1 - t);
    }
  } else {
    seg = Float32Array.from(data.slice(start, start + Math.round(cap * RATE)));
    // Quiet tail: cut after the last 5 ms window above -40 dB of this clip's peak.
    const pk = peakOf(seg);
    const e2 = envelope(seg, w);
    let last = e2.length - 1;
    while (last > 0 && e2[last] < pk * 0.01) last--;
    seg = seg.slice(0, Math.min(seg.length, (last + 1) * w + Math.round(RATE * 0.01)));
    // Fade: the last 15% (30..250 ms), shorter if the clip is tiny.
    const fade = Math.min(seg.length, Math.max(Math.round(RATE * 0.03), Math.min(Math.round(RATE * 0.25), Math.round(seg.length * 0.15))));
    for (let i = 0; i < fade; i++) seg[seg.length - 1 - i] *= (i / fade) ** 1.5;
    for (let i = 0; i < Math.min(32, seg.length); i++) seg[i] *= i / 32;
  }
  const g = PEAK / Math.max(1e-6, peakOf(seg));
  for (let i = 0; i < seg.length; i++) seg[i] *= g;
  let s2 = 0;
  for (const v of seg) s2 += v * v;
  return { seg, stats: { ...stats, rms: +Math.sqrt(s2 / Math.max(1, seg.length)).toFixed(3) } };
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('about:blank');

async function decode(file) {
  const b64 = fs.readFileSync(file).toString('base64');
  // An OfflineAudioContext at 22050 Hz decodes straight to that rate; channels are averaged to mono.
  return page.evaluate(async ([b, rate]) => {
    const bytes = Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0));
    const ctx = new OfflineAudioContext(1, 1, rate);
    const ab = await ctx.decodeAudioData(bytes.buffer);
    const mono = new Float32Array(ab.length);
    for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < ab.length; i++) mono[i] += d[i] / ab.numberOfChannels; }
    return Array.from(mono);
  }, [b64, RATE]);
}

for (const [id, cfg] of Object.entries(config)) {
  if (only && !only.has(id)) continue;
  const src = path.join(rawDir, id);
  if (!fs.existsSync(path.join(src, 'meta.json'))) { console.log(`${id}: no harvest`); continue; }
  const raw = JSON.parse(fs.readFileSync(path.join(src, 'meta.json'), 'utf8'));
  const dir = path.join(outDir, id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const isMusic = id in MUSIC;
  const meta = [];
  for (const r of raw) {
    if (r.license !== 'CC0') continue;
    const f = path.join(src, `${r.id}.mp3`);
    if (!fs.existsSync(f)) continue;
    const n = meta.length + 1;
    const NN = String(n).padStart(2, '0');
    const base = { n, title: unent(r.title), author: r.user, page: r.page, freesoundId: Number(r.id), license: 'CC0', tags: r.tags ?? [], origDuration: r.duration, ...(r.kept ? { kept: r.kept } : {}) };
    if (isMusic) {
      fs.copyFileSync(f, path.join(dir, `${NN}.mp3`));
      meta.push({ ...base, file: `${NN}.mp3`, duration: r.duration, bytes: fs.statSync(f).size });
      continue;
    }
    let data;
    try { data = await decode(f); } catch (e) { console.log(`  ${id}/${r.id}: decode failed (${e.message.split('\n')[0]})`); continue; }
    const { seg, stats } = process1(data, cfg);
    if (!seg) { console.log(`  ${id}/${r.id}: silent, skipped`); continue; }
    const buf = wav(seg, RATE);
    fs.writeFileSync(path.join(dir, `${NN}.wav`), buf);
    meta.push({ ...base, file: `${NN}.wav`, duration: +(seg.length / RATE).toFixed(3), bytes: buf.length, ...stats });
  }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 1));
  console.log(`${id}: ${meta.length}`);
}
await browser.close();

// Index for the preview page: every id (SFX then music) with its description and candidates. The preview also reads
// <outDir>/pending.json (ids with a new set awaiting a pick: written by harvest-sfx.mjs, cleared by use-sound.mjs).
const index = { generated: new Date().toISOString(), sfx: {}, music: {} };
for (const [kind, ids] of [['sfx', SFX], ['music', MUSIC]]) {
  for (const [id, desc] of Object.entries(ids)) {
    const mf = path.join(outDir, id, 'meta.json');
    const candidates = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : [];
    index[kind][id] = { desc, loop: !!config[id]?.loop, candidates };
  }
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(index));
console.log(`index: ${path.join(outDir, 'index.json')}`);
