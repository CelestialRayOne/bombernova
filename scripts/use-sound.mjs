// Dev helper: install chosen candidate(s) from dev/sfx-candidates (scripts/prep-sfx.mjs) into the game.
// Usage: node scripts/use-sound.mjs <id> <pick> [<pick> ...] [--pitch <%>] [--speed <%>] [--reverse] [--every <s> --times <n>]
//                                   [--together --length <s>]
//        node scripts/use-sound.mjs <id> current   (keep the sound the game plays for it now: nothing installed)
//   A pick is a candidate of this id's set (<n>), of another set (<set>#<n>), or the sound a boss move plays now
//   (current: all its variants; current-<k>: its k-th; <id2>#current[-<k>]: another move's), as the picker's row 00
//   plays it (at its pitch, at the loudness the game gives it next to an own sound).
//   A pick followed by @<pitch>/<speed> has its own change instead of --pitch and --speed (owner, 2026-12-23: "#48,
//   #59 (#59 gets -25% pitch, +20% speed)": 48 59@-25/20).
//   SFX:   each pick -> src/assets/sfx/<id>-<k>.wav (k = 1.. per variant; old files removed)
//   Music: dev/sfx-candidates/<id>/NN.mp3 -> src/assets/music/<id>.mp3 (one candidate)
// Also updates src/assets/chosen.json ({ "<id>": [n, ...] }, read by the preview page) and the credits table in
// CREDITS.md. Only CC0 candidates can be installed.
// --pitch and --speed (changes in %, the picker's sliders) change every pick so, through dev/soundShape.ts as the
// picker plays them; --reverse plays it backwards (after the change). --every <s> --times <n> (owner, 2026-12-20:
// "3 copies of each intertwined", the Flicker's nova) mixes the picks in turn into one file instead, a new one every
// <s> seconds, <n> in all. chosen.json records each file's recipe ("1 pitch -30%", "bossFlickerBolt#15 speed +65%").
import fs from 'node:fs';
import path from 'node:path';
import { clampShape, isShaped, readWav, resample, shapeLabel, shapeSound, writeWav } from '../dev/soundShape.ts';
import { recycledFor } from '../src/game/bossSfx.ts';
import { sfxLevel } from '../src/platform/sfxMix.ts';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return 0;
  const v = Number(args[i + 1]);
  if (!Number.isFinite(v)) { console.error(`--${name} needs a number`); process.exit(1); }
  args.splice(i, 2);
  return v;
};
const shape = clampShape({ pitch: flag('pitch'), speed: flag('speed') });
const every = flag('every');
const times = flag('times');
// --together --length <s> (owner, 2026-12-23, the Locomotor's charge: a train and a horn "sped up a bit ... the same
// length after speeding up. Then play them together"): each pick sped up (or slowed) to exactly <s> long, its pitch
// kept (and --pitch applied), all mixed at once into one file.
const length = flag('length');
const together = args.includes('--together');
if (together) args.splice(args.indexOf('--together'), 1);
const reverse = args.includes('--reverse');
if (reverse) args.splice(args.indexOf('--reverse'), 1);
const [id, ...toks] = args;
const OWN = /@(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/;
const nums = toks.map((t) => t.replace(OWN, ''));
const ownShape = toks.map((t) => { const m = OWN.exec(t); return m ? clampShape({ pitch: Number(m[1]), speed: Number(m[2]) }) : null; });
const PICK = /^(?:(\w+)#)?(?:(\d+)|current(?:-(\d+))?)$/;
const keepCurrent = nums.length === 1 && !ownShape[0] && nums[0] === 'current' && !isShaped(shape) && !reverse && !every && !together;
if (!id || !nums.length || nums.some((x) => !PICK.test(x)) || (every > 0) !== (times > 0) || together !== (length > 0)
  || (together && (every > 0 || shape.speed !== 0)) || ((together || every > 0) && ownShape.some(Boolean))) {
  console.error('usage: node scripts/use-sound.mjs <id> <n|set#n|current[-k]|id#current[-k]> ... [--pitch <%>] [--speed <%>] [--reverse] [--every <s> --times <n>] [--together --length <s>] | <id> current');
  process.exit(1);
}
const idsSrc = fs.readFileSync('src/platform/soundIds.ts', 'utf8');
const keysOf = (name) => [...(new RegExp(`export const ${name} = \\{([\\s\\S]*?)\\} as const`).exec(idsSrc)?.[1] ?? '').matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
const SFX = keysOf('SFX');
const MUSIC = keysOf('MUSIC');
const isMusic = MUSIC.includes(id);
if (!isMusic && !SFX.includes(id)) {
  console.error(`unknown id "${id}" (not in src/platform/soundIds.ts)`);
  process.exit(1);
}
const plain = nums.every((x) => /^\d+$/.test(x));
if (isMusic && (nums.length > 1 || !plain || ownShape[0] || isShaped(shape) || reverse || every || together)) {
  console.error('music takes one candidate of its own set, as it is');
  process.exit(1);
}
if (keepCurrent && isMusic) {
  console.error('music has no current sound to keep: pick a candidate');
  process.exit(1);
}

// CREDITS.md rows: the record of what is installed (and where a current sound's recordings come from).
const CR = 'CREDITS.md';
// A link with a space (an author's name: "cognito perceptu") is written %20; an old row may have it raw.
const ROW = /^\| `(\w+)` \| `([^`]+)` \| \[((?:[^\]\\]|\\.)*)\]\(([^)]+)\) \| (.*?) \| CC0 \|$/;
const old = fs.existsSync(CR) ? fs.readFileSync(CR, 'utf8') : '';
const rows = old.split(/\r?\n/).filter((l) => ROW.test(l)).map((l) => ({ id: ROW.exec(l)[1], file: ROW.exec(l)[2], line: l }));
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\[/g, '\\[').replace(/\]/g, '\\]');

const metaOf = new Map();
function candidate(set, n) {
  if (!metaOf.has(set)) metaOf.set(set, JSON.parse(fs.readFileSync(path.join('dev/sfx-candidates', set, 'meta.json'), 'utf8')));
  const m = metaOf.get(set).find((x) => x.n === n);
  if (!m) { console.error(`${set}: no candidate ${n}`); process.exit(1); }
  if (m.license !== 'CC0') { console.error(`${set} ${n}: licence ${m.license}, only CC0 can be installed`); process.exit(1); }
  return m;
}

/**
 * Each pick as sources: a file, how to read it (its pitch and gain, for a current sound), its credits (the table's
 * Source and Author cells), and what chosen.json says of it.
 */
function sources(tok) {
  const [, set, n, k] = PICK.exec(tok);
  if (n) {
    const from = set ?? id;
    const m = candidate(from, Number(n));
    return [{ file: path.join('dev/sfx-candidates', from, m.file), rate: 1, gain: 1, credits: [`[${esc(m.title)}](${m.page.replace(/ /g, '%20')}) | ${esc(m.author)}`], label: tok, m }];
  }
  const move = set ?? id;
  const rec = recycledFor(move);
  if (!rec) { console.error(`${move} has no current sound (not a boss move)`); process.exit(1); }
  const [src, , rate] = rec;
  const files = fs.readdirSync('src/assets/sfx').filter((f) => new RegExp(`^${src}-\\d+\\.wav$`).test(f))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const want = k ? files.filter((f) => f === `${src}-${k}.wav`) : files;
  if (!want.length) { console.error(`${tok}: ${src} has no ${k ? `variant ${k}` : 'files'}`); process.exit(1); }
  return want.map((f) => {
    const row = rows.find((r) => r.file === `sfx/${f}`);
    if (!row) { console.error(`${f} has no credit in ${CR}`); process.exit(1); }
    const cells = ROW.exec(row.line);
    return {
      file: path.join('src/assets/sfx', f), rate, gain: sfxLevel(src) / sfxLevel(id), credits: [`[${cells[3]}](${cells[4].replace(/ /g, '%20')}) | ${cells[5]}`],
      label: `${set ? `${set}#` : ''}current-${/-(\d+)\.wav$/.exec(f)[1]}`,
    };
  });
}

const picks = keepCurrent ? [] : nums.flatMap((t, i) => sources(t).map((s) => ({ ...s, shape: ownShape[i] ?? shape })));
const pcmOf = (src) => {
  const p = readWav(fs.readFileSync(src.file));
  let d = src.rate === 1 ? p.data : resample(p.data, src.rate);
  if (src.gain !== 1) d = d.map((v) => v * src.gain);
  return { sr: p.sr, data: d };
};
const changeOf = (s) => [isShaped(s) ? shapeLabel(s) : '', reverse ? 'reversed' : ''].filter(Boolean).join(' ');
const change = changeOf(shape);
const finish = (data, s = shape) => {
  let out = shapeSound(data, 22050, s);
  if (reverse) out = out.slice().reverse();
  let pk = 0;
  for (const v of out) pk = Math.max(pk, Math.abs(v));
  if (pk > 0.999) out = out.map((v) => (v * 0.999) / pk);
  return out;
};

// The files: one per pick, or (--every) the picks mixed in turn into one, or (--together) all at once.
const outs = [];
if (together) {
  const ps = picks.map(pcmOf);
  if (ps.some((p) => p.sr !== 22050)) { console.error('the picks must be 22050 Hz'); process.exit(1); }
  const n = Math.round(length * 22050);
  const fade = Math.round(0.02 * 22050);
  const speeds = ps.map((p) => (p.data.length / n - 1) * 100);
  const mix = new Float32Array(n);
  ps.forEach((p, k) => {
    let y = shapeSound(p.data, 22050, { pitch: shape.pitch, speed: speeds[k] });
    if (reverse) y = y.slice().reverse();
    // The stretch lands within a few ms of the length: cut or padded to it exactly, a short fade where it is cut.
    const m = Math.min(n, y.length);
    for (let i = 0; i < m; i++) mix[i] += y[i] * (y.length > n && i >= n - fade ? (n - i) / fade : 1);
  });
  let pk = 0;
  for (const v of mix) pk = Math.max(pk, Math.abs(v));
  if (pk > 0.999) for (let i = 0; i < n; i++) mix[i] *= 0.999 / pk;
  const credits = [...new Set(picks.flatMap((p) => p.credits))];
  const each = picks.map((p, k) => `${p.label} speed ${speeds[k] >= 0 ? '+' : ''}${speeds[k].toFixed(1)}%`).join(' + ');
  outs.push({ data: mix, sr: 22050, credits, label: `${each} together ${length} s${change ? ` ${change}` : ''}` });
} else if (every) {
  const ps = picks.map(pcmOf);
  if (ps.some((p) => p.sr !== ps[0].sr)) { console.error('the picks differ in sample rate'); process.exit(1); }
  const sr = ps[0].sr;
  const step = Math.round(every * sr);
  const shaped = ps.map((p) => finish(p.data));
  const len = Math.max(...Array.from({ length: times }, (_, t) => t * step + shaped[t % shaped.length].length));
  const mix = new Float32Array(len);
  for (let t = 0; t < times; t++) shaped[t % shaped.length].forEach((v, i) => { mix[t * step + i] += v; });
  let pk = 0;
  for (const v of mix) pk = Math.max(pk, Math.abs(v));
  if (pk > 0.999) for (let i = 0; i < len; i++) mix[i] *= 0.999 / pk;
  const credits = [...new Set(picks.flatMap((p) => p.credits))];
  outs.push({ data: mix, sr, credits, label: `${picks.map((p) => p.label).join('+')} every ${every} s x${times}${change ? ` ${change}` : ''}` });
} else {
  for (const p of picks) {
    const change = changeOf(p.shape);
    const plainCopy = !change && p.rate === 1 && p.gain === 1;
    outs.push({ copy: plainCopy ? p.file : null, ...(plainCopy ? {} : (() => { const c = pcmOf(p); return { data: finish(c.data, p.shape), sr: c.sr }; })()), credits: p.credits, label: `${p.label}${change ? ` ${change}` : ''}`, plain: plainCopy && /^\d+$/.test(p.label) });
  }
}
// 22050 Hz is every candidate's and game sound's rate: the shaping assumes it.
for (const o of outs) if (o.sr && o.sr !== 22050) { console.error(`unexpected sample rate ${o.sr}`); process.exit(1); }

const installed = [];
if (isMusic) {
  const m = picks[0].m;
  const dest = path.join('src/assets/music', `${id}.mp3`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(picks[0].file, dest);
  installed.push({ file: `music/${id}.mp3`, credits: picks[0].credits });
  console.log(`${picks[0].file} -> ${dest} (${m.title})`);
} else {
  const OUT = 'src/assets/sfx';
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (new RegExp(`^${id}-\\d+\\.wav$`).test(f)) fs.rmSync(path.join(OUT, f));
  outs.forEach((o, i) => {
    const dest = path.join(OUT, `${id}-${i + 1}.wav`);
    if (o.copy) fs.copyFileSync(o.copy, dest);
    else fs.writeFileSync(dest, writeWav({ sr: o.sr, data: o.data }));
    installed.push({ file: `sfx/${id}-${i + 1}.wav`, credits: o.credits });
    console.log(`${o.label} -> ${dest}`);
  });
}

// chosen.json, in the order of soundIds.ts. Values are candidate numbers; a hand-made install can record a string
// instead ("17+6": one file mixed from 17 and 6; "musicLevel2#1": taken from another id's set).
const CH = 'src/assets/chosen.json';
const prev = fs.existsSync(CH) ? JSON.parse(fs.readFileSync(CH, 'utf8')) : {};
prev[id] = keepCurrent ? ['current'] : isMusic ? [Number(nums[0])] : outs.map((o) => (o.plain ? Number(o.label) : o.label));
const order = [...SFX, ...MUSIC];
const next = {};
for (const k of order) if (prev[k]) next[k] = prev[k];
fs.writeFileSync(CH, `{\n${Object.entries(next).map(([k, v]) => `  "${k}": [${v.map((x) => JSON.stringify(x)).join(', ')}]`).join(',\n')}\n}\n`);

// The new candidate set (if any) has its pick now.
const PENDING = 'dev/sfx-candidates/pending.json';
if (fs.existsSync(PENDING)) {
  const pending = JSON.parse(fs.readFileSync(PENDING, 'utf8'));
  if (id in pending) {
    delete pending[id];
    fs.writeFileSync(PENDING, JSON.stringify(pending, null, 1));
  }
}

// CREDITS.md: the table rows are the record of what is installed; this id's rows are replaced.
const kept = rows.filter((r) => r.id !== id);
for (const { file, credits } of installed) {
  for (const c of credits) kept.push({ id, file, line: `| \`${id}\` | \`${file}\` | ${c} | CC0 |` });
}
kept.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id) || a.file.localeCompare(b.file, 'en', { numeric: true }));
// The text around the table is the file's own (edited by hand since: OpenGameArt, the level music); only a missing or
// table-less file starts from the text below.
const TABLE_HEAD = '| Id | File | Source | Author | Licence |';
const lines = old.split(/\r?\n/);
const head = lines.indexOf(TABLE_HEAD);
const fresh = `# Credits

Sound effects and music in Bombernova are recordings from [Freesound](https://freesound.org), all released under
**CC0 1.0 (public domain)**. Credit is given anyway. Sound effects are trimmed, faded, normalised and converted to mono
22 kHz WAV; music is the Freesound HQ MP3 preview, unchanged.

Edited further by hand (dev/sfx-candidates numbers in src/assets/chosen.json): \`bossDeath-1.wav\` is two recordings
mixed together (both credited); \`beamHum-1.wav\` keeps only the hum's harmonics (background static removed) as a seamless
loop; \`teleport-1.wav\` is the author's dry upload of the picked sound (no reverb); the music files are re-cut to
seamless loops (fade-in / fade-out removed), loudness-matched (\`musicBoss3.mp3\` also peak-limited) and re-encoded as gapless 160 kbps MP3;
\`musicBoss2.mp3\` and \`musicBoss3.mp3\` come from the musicBoss candidate set; \`footstep-3.wav\` is from an earlier candidate
set ("old#6"); \`conveyor-1.wav\` is 3.5 dB quieter than the other clips; the three \`playerDeath\` clips are levelled to the
same loudness and played together; \`bombPlace-3.wav\` is turned down to sit a little under the other two; \`explode-2.wav\` is cut
to the length of \`explode-1.wav\`. \`playerDeathCrash-2.wav\` mixes two recordings (both credited); \`playerDeathShutdown-2.wav\`
and \`-3.wav\` are time-compressed (pitch kept) to the length of \`-1.wav\`; these five and \`playerDeathBurn-1.wav\` are levelled to the \`playerDeath\` clips
(\`scripts/audio/death_sounds.py\`).

This file is rewritten by \`node scripts/use-sound.mjs <id> <n>\` (pick candidates at /dev/preview.html in the dev server).
Only the table below is kept between runs.

## In the game (\`src/assets/\`)

| Id | File | Source | Author | Licence |
|---|---|---|---|---|
${kept.map((r) => r.line).join('\n')}
`;
let md = fresh;
if (head >= 0) {
  let end = head + 2;
  while (end < lines.length && ROW.test(lines[end])) end++;
  md = [...lines.slice(0, head + 2), ...kept.map((r) => r.line), ...lines.slice(end)].join('\n');
  if (!md.endsWith('\n')) md += '\n';
}
fs.writeFileSync(CR, md);
console.log(`${id}: ${keepCurrent ? 'keeps the current sound (nothing installed)' : `chosen ${prev[id].join(', ')}`}; CREDITS.md and ${CH} updated`);
