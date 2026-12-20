// Dev helper: install chosen candidate(s) from dev/sfx-candidates (scripts/prep-sfx.mjs) into the game.
// Usage: node scripts/use-sound.mjs <id> <n> [<n2> ...] [--pitch <%>] [--speed <%>]
//        node scripts/use-sound.mjs <id> current   (keep the sound the game plays for it now: nothing installed)
//   SFX:   dev/sfx-candidates/<id>/NN.wav -> src/assets/sfx/<id>-<k>.wav (k = 1.. per variant; old files removed)
//   Music: dev/sfx-candidates/<id>/NN.mp3 -> src/assets/music/<id>.mp3 (one candidate)
// Also updates src/assets/chosen.json ({ "<id>": [n, ...] }, read by the preview page) and the credits table in
// CREDITS.md. Only CC0 candidates can be installed.
// --pitch and --speed (changes in %, the picker's sliders) install the candidates changed so, through dev/soundShape.ts
// as the picker plays them; chosen.json then records "<n> pitch -30%". `current` (a boss move that keeps the sound
// it borrowed, owner 2026-12-20) removes any installed file and records "current", so the set no longer needs a pick.
import fs from 'node:fs';
import path from 'node:path';
import { clampShape, isShaped, readWav, shapeLabel, shapeSound, writeWav } from '../dev/soundShape.ts';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return 0;
  const v = Number(args[i + 1]);
  if (!Number.isFinite(v)) { console.error(`--${name} needs a number (a change in %)`); process.exit(1); }
  args.splice(i, 2);
  return v;
};
const shape = clampShape({ pitch: flag('pitch'), speed: flag('speed') });
const [id, ...nums] = args;
const keepCurrent = nums.length === 1 && nums[0] === 'current';
if (!id || !nums.length || (!keepCurrent && nums.some((x) => !/^\d+$/.test(x)))) {
  console.error('usage: node scripts/use-sound.mjs <id> <n> [<n2> ...] [--pitch <%>] [--speed <%>] | <id> current');
  process.exit(1);
}
const picks = keepCurrent ? [] : nums.map(Number);
const idsSrc = fs.readFileSync('src/platform/soundIds.ts', 'utf8');
const keysOf = (name) => [...(new RegExp(`export const ${name} = \\{([\\s\\S]*?)\\} as const`).exec(idsSrc)?.[1] ?? '').matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
const SFX = keysOf('SFX');
const MUSIC = keysOf('MUSIC');
const isMusic = MUSIC.includes(id);
if (!isMusic && !SFX.includes(id)) {
  console.error(`unknown id "${id}" (not in src/platform/soundIds.ts)`);
  process.exit(1);
}
if (isMusic && picks.length > 1) {
  console.error('music takes one candidate');
  process.exit(1);
}
if (keepCurrent && isMusic) {
  console.error('music has no current sound to keep: pick a candidate');
  process.exit(1);
}
if (isShaped(shape) && (isMusic || keepCurrent)) {
  console.error('--pitch and --speed are for sound effect candidates');
  process.exit(1);
}

const candDir = path.join('dev/sfx-candidates', id);
const meta = keepCurrent ? [] : JSON.parse(fs.readFileSync(path.join(candDir, 'meta.json'), 'utf8'));
const chosen = picks.map((n) => {
  const m = meta.find((x) => x.n === n);
  if (!m) { console.error(`${id}: no candidate ${n} (have 1..${meta.length})`); process.exit(1); }
  if (m.license !== 'CC0') { console.error(`${id} ${n}: licence ${m.license}, only CC0 can be installed`); process.exit(1); }
  return m;
});

const installed = [];
if (isMusic) {
  const dest = path.join('src/assets/music', `${id}.mp3`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(candDir, chosen[0].file), dest);
  installed.push({ file: `music/${id}.mp3`, m: chosen[0] });
  console.log(`${candDir}/${chosen[0].file} -> ${dest}`);
} else {
  const OUT = 'src/assets/sfx';
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (new RegExp(`^${id}-\\d+\\.wav$`).test(f)) fs.rmSync(path.join(OUT, f));
  chosen.forEach((m, i) => {
    const dest = path.join(OUT, `${id}-${i + 1}.wav`);
    if (isShaped(shape)) {
      const pcm = readWav(fs.readFileSync(path.join(candDir, m.file)));
      fs.writeFileSync(dest, writeWav({ sr: pcm.sr, data: shapeSound(pcm.data, pcm.sr, shape) }));
    } else {
      fs.copyFileSync(path.join(candDir, m.file), dest);
    }
    installed.push({ file: `sfx/${id}-${i + 1}.wav`, m });
    console.log(`${candDir}/${m.file} -> ${dest}${isShaped(shape) ? ` (${shapeLabel(shape)})` : ''}`);
  });
}

// chosen.json, in the order of soundIds.ts. Values are candidate numbers; a hand-made install can record a string
// instead ("17+6": one file mixed from 17 and 6; "musicLevel2#1": taken from another id's set).
const CH = 'src/assets/chosen.json';
const prev = fs.existsSync(CH) ? JSON.parse(fs.readFileSync(CH, 'utf8')) : {};
prev[id] = keepCurrent ? ['current'] : isShaped(shape) ? picks.map((n) => `${n} ${shapeLabel(shape)}`) : picks;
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
const CR = 'CREDITS.md';
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\[/g, '\\[').replace(/\]/g, '\\]');
const ROW = /^\| `(\w+)` \| `([^`]+)` \| \[((?:[^\]\\]|\\.)*)\]\((\S+)\) \| (.*?) \| CC0 \|$/;
const old = fs.existsSync(CR) ? fs.readFileSync(CR, 'utf8') : '';
const rows = old.split(/\r?\n/).filter((l) => ROW.test(l)).map((l) => ({ id: ROW.exec(l)[1], file: ROW.exec(l)[2], line: l }));
const kept = rows.filter((r) => r.id !== id);
for (const { file, m } of installed) {
  kept.push({ id, file, line: `| \`${id}\` | \`${file}\` | [${esc(m.title)}](${m.page}) | ${esc(m.author)} | CC0 |` });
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
