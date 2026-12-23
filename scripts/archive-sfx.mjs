/* global atob, Buffer, fetch, OfflineAudioContext */
// Dev helper: add recordings of archive.org's public-domain (CC0) film effect libraries to a raw set's pool (found
// 2026-12-23: the USC / Sunset Editorial tapes and The Designer's Choice, each released under CC0 1.0).
// Usage: node scripts/archive-sfx.mjs <set key of scripts/sfx-raw.json> ...
//   Each set lists them under "archive": [[item, a part of the file's name], ...]. An item not marked CC0 is refused.
//   Writes dev/sfx-raw/_pool/<key>/<id>.wav (mono, 22050 Hz) and its pool.json entry, as scripts/match-sfx.mjs does;
//   scripts/audio/raw_sfx.py then builds the set.
import { chromium } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { writeWav } from '../dev/soundShape.ts';

const RATE = 22050;
const UA = { 'User-Agent': 'Mozilla/5.0' };
const cfg = JSON.parse(fs.readFileSync('scripts/sfx-raw.json', 'utf8'));
const browser = await chromium.launch();
const page = await browser.newPage();
const metas = new Map();
async function item(id) {
  if (!metas.has(id)) metas.set(id, await (await fetch(`https://archive.org/metadata/${id}`, { headers: UA })).json());
  return metas.get(id);
}
for (const key of process.argv.slice(2)) {
  const dir = path.join('dev/sfx-raw/_pool', key);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'pool.json');
  const pool = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  for (const [id, part] of cfg[key]?.archive ?? []) {
    const m = await item(id);
    if (!/publicdomain\/zero/.test(m.metadata?.licenseurl ?? '')) { console.error(`${id}: not marked CC0, left out`); continue; }
    const f = m.files.find((x) => /\.mp3$/i.test(x.name) && x.name.includes(part));
    if (!f) { console.error(`${id}: no file named "${part}"`); continue; }
    const rid = `ia${crypto.createHash('md5').update(`${id}/${f.name}`).digest('hex').slice(0, 8)}`;
    if (pool.some((r) => r.id === rid)) continue;
    const res = await fetch(`https://archive.org/download/${id}/${f.name.split('/').map(encodeURIComponent).join('/')}`, { headers: UA });
    if (!res.ok) { console.error(`${f.name}: ${res.status}`); continue; }
    const pcm = await page.evaluate(async ([b, rate]) => {
      const ab = await new OfflineAudioContext(1, 1, rate).decodeAudioData(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer);
      const out = new Array(ab.length).fill(0);
      for (let c = 0; c < ab.numberOfChannels; c++) ab.getChannelData(c).forEach((v, i) => { out[i] += v / ab.numberOfChannels; });
      return out.map((v) => Math.round(v * 32767));
    }, [Buffer.from(await res.arrayBuffer()).toString('base64'), RATE]);
    const data = Float32Array.from(pcm, (v) => v / 32767);
    fs.writeFileSync(path.join(dir, `${rid}.wav`), writeWav({ sr: RATE, data }));
    const title = path.basename(f.name).replace(/\.mp3$/i, '').replace(/_(CS_USC|CHS_USC|Nicholas.*|The Designer.*)$/, '');
    pool.push({
      id: rid, user: /^Designers/i.test(id) ? 'Nicholas A. Judy' : 'USC Cinema / Sunset Editorial', title, duration: data.length / RATE,
      downloads: 0, tags: [], how: ['archive.org'], license: 'CC0', page: `https://archive.org/details/${id}`,
    });
    console.log(`${key}: ${title} ${(data.length / RATE).toFixed(1)} s`);
  }
  fs.writeFileSync(file, JSON.stringify(pool, null, 1));
}
await browser.close();
