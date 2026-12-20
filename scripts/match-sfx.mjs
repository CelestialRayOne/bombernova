/* global atob, Buffer, fetch, setTimeout, URLSearchParams, OfflineAudioContext */
// Dev helper: gather a large pool of CC0 recordings for a boss move's own sound, starting from the sound the game plays
// for the move now (owner, 2026-12-19: the current sounds fit, so candidates are found the way those were: sounds like
// them). Ranking, cutting and pitching are scripts/audio/match_sfx.py's.
// Usage: node scripts/match-sfx.mjs [config=scripts/sfx-match.json]   Env: ONLY=a,b (just those ids)
//        node scripts/match-sfx.mjs scripts/sfx-raw.json   (searches by the kind of sound only: scripts/audio/raw_sfx.py)
//
// For each id: the reference is the recycled sound of src/game/bossSfx.ts (its installed variants' Freesound pages in
// CREDITS.md). The pool is
//   1. Freesound's "similar sounds" of each reference recording, and of those (two steps), CC0 ones only;
//   2. the id's queries (game sound words, not the real-world object), by relevance and by most downloads.
// Each recording is downloaded once (HQ preview) and decoded to dev/sfx-raw/_pool/<id>/<fsid>.wav (mono, 22050 Hz);
// dev/sfx-raw/_pool/<id>/pool.json lists them (title, author, page, tags, downloads, how it was found).
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const [configPath = 'scripts/sfx-match.json'] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
const UA = { 'User-Agent': 'Mozilla/5.0' };
const RATE = 22050;
const POOL = 'dev/sfx-raw/_pool';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const unent = (s) => String(s ?? '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
  .replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
const attr = (tag, name) => unent(new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? '');

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: UA });
      // Pages are paced; the previews come from Freesound's CDN.
      await sleep(url.startsWith('https://cdn.') ? 40 : 350);
      if (res.ok) return res;
      if (res.status === 404) return null;
    } catch { /* retried */ }
    await sleep(2000 * (i + 1));
  }
  return null;
}

/** The result players of a Freesound results page (search or similar sounds). */
function players(html) {
  const found = [...html.matchAll(/<div\s+class="bw-player"[^>]*>/g)];
  return found.map((m, i) => {
    const t = m[0];
    const chunk = html.slice(m.index, found[i + 1]?.index ?? html.length);
    const tags = [...new Set([...chunk.matchAll(/href="\/browse\/tags\/([^/"]+)\/"/g)].map((x) => decodeURIComponent(x[1]).toLowerCase()))];
    return {
      id: attr(t, 'data-sound-id'), user: attr(t, 'data-username'), title: attr(t, 'data-title'),
      duration: Number(attr(t, 'data-duration')), downloads: Number(attr(t, 'data-num-downloads') || 0),
      mp3: attr(t, 'data-mp3').replace('-lq.mp3', '-hq.mp3'), tags,
      // Each result shows its licence ("License: Creative Commons 0"), so most need no page of their own.
      licence: /title="License: ([^"]*)"/.exec(chunk)?.[1],
    };
  }).filter((r) => r.id && r.mp3 && r.duration > 0);
}

async function search(q, sort, page, maxDur, minDur = 0.15) {
  const f = `license:"Creative Commons 0" duration:[${minDur} TO ${maxDur}]`;
  const res = await get(`https://freesound.org/search/?${new URLSearchParams({ q, f, s: sort, page: String(page) })}`);
  return res ? players(await res.text()) : [];
}

async function similar(user, id) {
  const res = await get(`https://freesound.org/people/${encodeURIComponent(user)}/sounds/${id}/similar/?ajax=1`);
  return res ? players(await res.text()) : [];
}

const licenseCache = new Map();
/** True if the recording's page names the CC0 licence (similar sounds come in every licence). */
async function isCC0(r) {
  if (r.licence) return r.licence === 'Creative Commons 0';
  if (licenseCache.has(r.id)) return licenseCache.get(r.id);
  const res = await get(`https://freesound.org/people/${encodeURIComponent(r.user)}/sounds/${r.id}/`);
  const ok = !!res && /creativecommons\.org\/publicdomain\/zero/.test(await res.text());
  licenseCache.set(r.id, ok);
  return ok;
}

// The reference recordings: each installed variant of the recycled sound, from CREDITS.md ("robotSwing-3": that
// variant only).
const credits = fs.readFileSync('CREDITS.md', 'utf8');
function refsOf(ref) {
  const [, sfx, v] = /^(\w+?)(?:-(\d+))?$/.exec(ref) ?? [];
  return [...credits.matchAll(new RegExp(`\\| \`${sfx}\` \\| \`sfx/${sfx}-${v ?? '\\d+'}\\.wav\` \\| \\[[^\\]]*\\]\\(https://freesound\\.org/people/([^/]+)/sounds/(\\d+)/\\)`, 'g'))]
    .map((m) => ({ user: m[1], id: m[2] }));
}

// What the game plays for each move now (src/game/bossSfx.ts, read straight from the source) and how loud: the picker's
// row 00 plays it at the recycled sound's mix level over the move's own (src/platform/sfxMix.ts).
const boss = await import('../src/game/bossSfx.ts');
const { sfxLevel: lvl } = await import('../src/platform/sfxMix.ts');
const descs = Object.fromEntries([...fs.readFileSync('src/platform/soundIds.ts', 'utf8').matchAll(/^\s*(boss\w+):\s*'((?:[^'\\]|\\.)*)'/gm)].map((m) => [m[1], m[2]]));
const refs = {};
for (const id of [...Object.values(boss.BOSS_MOVE_SFX).flatMap((o) => Object.values(o)).filter(Boolean), ...Object.values(boss.BOSS_DEATH_SFX)]) {
  const rec = boss.recycledFor(id);
  if (rec) refs[id] = { recycled: rec, levelRatio: +(lvl(rec[0]) / lvl(id)).toFixed(4), desc: descs[id] ?? '' };
}
fs.mkdirSync(POOL, { recursive: true });
fs.writeFileSync(path.join(POOL, 'refs.json'), JSON.stringify(refs, null, 1));
for (const [id, cfg] of Object.entries(config)) if (!id.startsWith('_')) cfg.refs ??= refs[id] ? [refs[id].recycled[0]] : [];

const browser = await chromium.launch();
const bpage = await browser.newPage();
await bpage.goto('about:blank');
async function decode(buf) {
  return bpage.evaluate(async ([b, rate]) => {
    const bytes = Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0));
    const ab = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes.buffer);
    const mono = new Float32Array(ab.length);
    for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < ab.length; i++) mono[i] += d[i] / ab.numberOfChannels; }
    return Array.from(mono, (v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767))));
  }, [buf.toString('base64'), RATE]).then((a) => Buffer.from(Int16Array.from(a).buffer)).catch(() => null);
}
function wav(pcm) {
  const n = pcm.length;
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
  return Buffer.concat([h, pcm]);
}

const sorts = ['Automatic by relevance', 'Downloads (most first)'];
for (const [id, cfg] of Object.entries(config)) {
  if (id.startsWith('_') || (only && !only.has(id))) continue;
  const dir = path.join(POOL, id);
  fs.mkdirSync(dir, { recursive: true });
  const poolFile = path.join(dir, 'pool.json');
  const pool = new Map((fs.existsSync(poolFile) ? JSON.parse(fs.readFileSync(poolFile, 'utf8')) : []).map((r) => [r.id, r]));
  const refIds = new Set(cfg.refs.flatMap((s) => refsOf(s)).map((r) => r.id));
  const exclude = [...(cfg.exclude ?? config._exclude ?? []), ...(cfg.excludeMore ?? [])].map((w) => w.toLowerCase());
  // A word or phrase of the title ("8-bit" in "8-bit laser charging", not "bit" in "orbit"), or a tag.
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordRx = (w) => new RegExp(`(^|[^a-z0-9])${esc(w)}([^a-z0-9]|$)`);
  const rx = exclude.map(wordRx);
  // A sound the owner named the kind of (2026-12-20: "I need throw sounds", "a metal clamp/clack/touch sound", "tank
  // rolling"): its title or tags must say so ("fallAndSplash" reads as "fall and splash").
  const require = (cfg.require ?? []).map((w) => w.toLowerCase());
  const rqx = require.map(wordRx);
  const titleOf = (r) => r.title.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  // ...and, with requireAlso, one of those words too (a train horn: "horn" and "train").
  const also = (cfg.requireAlso ?? []).map((w) => w.toLowerCase());
  const aqx = also.map(wordRx);
  const says = (r, ws, xs) => ws.some((w, i) => xs[i].test(titleOf(r)) || r.tags.includes(w));
  const bad = (r) => exclude.some((w, i) => rx[i].test(titleOf(r)) || r.tags.includes(w))
    || (require.length > 0 && !says(r, require, rqx)) || (also.length > 0 && !says(r, also, aqx));
  const maxDur = cfg.maxDur ?? 12;
  const minDur = cfg.minDur ?? 0.15;
  const add = async (r, how, cc0Known) => {
    if (refIds.has(r.id) || r.duration > maxDur || r.duration < minDur || bad(r)) return;
    if (pool.has(r.id)) { if (!pool.get(r.id).how.includes(how)) pool.get(r.id).how.push(how); return; }
    if (!cc0Known && !(await isCC0(r))) return;
    pool.set(r.id, { ...r, how: [how], license: 'CC0', page: `https://freesound.org/people/${r.user}/sounds/${r.id}/` });
  };
  // 1. Sounds like the reference, two steps out (the first run only).
  const first = !fs.existsSync(path.join(dir, 'rank.json'));
  const hop1 = [];
  if (first) for (const ref of cfg.refs.flatMap((s) => refsOf(s))) {
    for (const r of await similar(ref.user, ref.id)) { hop1.push(r); await add(r, `like ${ref.id}`, false); }
  }
  for (const r of first ? hop1.slice(0, cfg.hop2 ?? 12) : []) {
    for (const s of await similar(r.user, r.id)) await add(s, `like ${r.id}`, false);
  }
  // 1b. More like the best so far (the ranking of scripts/audio/match_sfx.py): each round brings the pool closer to
  // the current sound. A recording is looked from once.
  const rankFile = path.join(dir, 'rank.json');
  const expFile = path.join(dir, 'expanded.json');
  const expanded = new Set(fs.existsSync(expFile) ? JSON.parse(fs.readFileSync(expFile, 'utf8')) : []);
  if (fs.existsSync(rankFile)) {
    const top = JSON.parse(fs.readFileSync(rankFile, 'utf8')).filter((r) => !expanded.has(String(r.id))).slice(0, cfg.expand ?? 15);
    for (const r of top) {
      for (const s2 of await similar(r.user, r.id)) await add(s2, `like ${r.id}`, false);
      expanded.add(String(r.id));
    }
  }
  // 2. Searches (once: a later run only looks for more like the best).
  if (first) for (const q of cfg.queries) {
    for (const sort of sorts) {
      for (let p = 1; p <= (cfg.pages ?? 1); p++) {
        const rs = await search(q, sort, p, maxDur, minDur);
        for (const r of rs.slice(0, cfg.perQuery ?? 15)) await add(r, `"${q}"`, true);
      }
    }
  }
  // Download and decode what is new.
  let fresh = 0;
  for (const r of pool.values()) {
    const file = path.join(dir, `${r.id}.wav`);
    if (fs.existsSync(file) || r.failed) continue;
    const res = await get(r.mp3);
    const d = res && (await decode(Buffer.from(await res.arrayBuffer())));
    if (!d) { r.failed = true; continue; }
    fs.writeFileSync(file, wav(d));
    fresh++;
  }
  fs.writeFileSync(poolFile, JSON.stringify([...pool.values()], null, 1));
  // Written last, once the pool is complete: it marks the round done.
  if (fs.existsSync(rankFile)) fs.writeFileSync(expFile, JSON.stringify([...expanded]));
  const sim = [...pool.values()].filter((r) => r.how.some((h) => h.startsWith('like'))).length;
  console.log(`${id}: pool ${pool.size} (${sim} like the reference), ${fresh} new`);
}
await browser.close();
