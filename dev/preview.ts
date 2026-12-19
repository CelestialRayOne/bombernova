// Dev sound picker (/dev/preview.html): every SFX and music id with its CC0 candidates (usually 20) from
// dev/sfx-candidates (scripts/harvest-sfx.mjs + scripts/prep-sfx.mjs), the installed choice from
// src/assets/chosen.json, and the command that installs a candidate (scripts/use-sound.mjs).
// dev/sfx-candidates/pending.json lists ids whose set is new and still needs a pick ("NEW" badge); a candidate carried
// over from an earlier set has `kept` ("KEPT (was #10)"), one with a `note` shows it as a label (e.g. the mood).
import { MUSIC as GAME_MUSIC, SFX as GAME_SFX } from '../src/platform/soundIds';
import { bossName } from '../src/core/levels';
import type { BossKind } from '../src/core/types';
import { BOSS_DEATH_SFX, BOSS_MOVE_SFX, recycledFor } from '../src/game/bossSfx';
import { sfxLevel } from '../src/platform/audio';
import type { SfxId } from '../src/platform/soundIds';
import { CANDIDATE_MUSIC, CANDIDATE_SFX, CANDIDATE_TARGET } from './candidateSfx';

// Owner: the picker only lists what still needs a pick (the sets in pending.json); /dev/preview.html?all shows every
// sound, installed ones included.
const SHOW_ALL = new URLSearchParams(location.search).has('all');

// Game ids plus the candidate-only sets of dev/candidateSfx.ts (alternatives for a game sound; music to audition).
const SFX: Record<string, string> = { ...GAME_SFX, ...CANDIDATE_SFX };
const MUSIC: Record<string, string> = { ...GAME_MUSIC, ...CANDIDATE_MUSIC };
const target = (id: string): string | undefined => (CANDIDATE_TARGET as Record<string, string>)[id];
/** Where a candidate comes from (meta.json `source`; older sets are all Freesound), for its link. */
const SOURCES: Record<string, string> = { freesound: 'Freesound', opengameart: 'OpenGameArt', fma: 'FMA', itch: 'itch.io' };

interface Candidate {
  n: number;
  file: string;
  title: string;
  author: string;
  page: string;
  license: string;
  tags: string[];
  duration: number;
  origDuration: number;
  kept?: string;
  note?: string;
  source?: string;
}
interface Entry { desc: string; loop: boolean; candidates: Candidate[] }
interface Index { sfx: Record<string, Entry>; music: Record<string, Entry> }
// A number is a candidate of the id's own set; a string marks a hand-made install: "17+6" (one file mixed from
// candidates 17 and 6), "musicLevel2#1" (taken from another set), "old#5" (picked from a set since replaced).
type Chosen = Record<string, (number | string)[]>;

const GROUPS: [string, string[]][] = [
  ['Bombs and flames', ['bombPlace', 'fuse', 'explode', 'explodeBig', 'brickBreak', 'kick', 'bombBump', 'remoteClick']],
  ['Robots', ['robotHurt', 'robotDeath', 'robotAttack', 'laserCharge', 'laserFire', 'chargerRev', 'phantomPhase', 'splitterSplit']],
  ['Bosses', ['bossRoar', 'bossShot', 'bossStomp', 'bossDeath']],
  // Each boss move's own sound (owner, 2026-12-19), a group per boss in fight order, then every boss's death.
  ...Object.entries(BOSS_MOVE_SFX).map(([kind, moves]): [string, string[]] => [`Boss: ${bossName(kind as BossKind)}`, [...new Set(Object.values(moves))]]),
  ['Boss deaths', Object.values(BOSS_DEATH_SFX)],
  ['Level hazards', ['portalReveal', 'portalOpen', 'teleport', 'slime', 'quantum', 'beamHum', 'conveyor', 'oxygenAlarm', 'bubbles', 'asteroidWarn', 'trainWarn', 'trainPass', 'toxic']],
  ['Player', ['footstep', 'playerHurt', 'playerDeath', 'gold', 'powerup', 'wallPass']],
  ['Player death candidates', Object.keys(CANDIDATE_SFX)],
  ['UI', ['uiClick', 'uiBuy', 'uiError', 'levelWin', 'levelLose']],
  ['Music', Object.keys(MUSIC)],
];
// Anything new in soundIds.ts that no group lists still shows up.
const grouped = new Set(GROUPS.flatMap(([, ids]) => ids));
const rest = [...Object.keys(SFX), ...Object.keys(MUSIC)].filter((id) => !grouped.has(id));
if (rest.length) GROUPS.push(['Other', rest]);

const ICON_PLAY = '<svg viewBox="0 0 12 12"><path d="M2.5 1.2v9.6L10.5 6z"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 12 12"><rect x="2" y="2" width="8" height="8" rx="1"/></svg>';

const main = document.getElementById('main') as HTMLElement;
const nav = document.getElementById('nav') as HTMLElement;
const stats = document.getElementById('stats') as HTMLElement;
const filter = document.getElementById('filter') as HTMLInputElement;
const toastEl = document.getElementById('toast') as HTMLElement;

const isMusic = (id: string): boolean => id in MUSIC;
const pad = (n: number | string): string => String(n).padStart(2, '0');
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtDur = (s: number): string => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${s.toFixed(2)} s`);

let index: Index = { sfx: {}, music: {} };
let chosen: Chosen = {};
let chosenStamp = '';
let pending: Record<string, string> = {};
let pendingStamp = '';
/** Candidate numbers of this id's current set that are installed (numbers, and the parts of "17+6"). */
function installedNs(id: string): number[] {
  return (chosen[id] ?? []).flatMap((x) => (typeof x === 'number' ? [x] : /^\d+(\+\d+)*$/.test(x) ? x.split('+').map(Number) : []));
}
/**
 * Row 00 of a boss move (owner, 2026-12-19: "include the current sound as the first sound so I can tell the
 * difference"): the game sound it plays now, at its pitch, and at the loudness the game gives it next to a pick (a
 * pick plays at the same move volume, at the base mix level every new sound gets).
 */
interface Current { id: SfxId; rate: number; vol: number }
function currentOf(id: string): Current | undefined {
  const r = recycledFor(id as SfxId);
  return r ? { id: r[0], rate: r[2], vol: Math.min(1, sfxLevel(r[0]) / sfxLevel(id as SfxId)) } : undefined;
}
/** The row numbers of an id, in page order: 0 (its current sound) first when it has one. */
function rowNs(id: string): number[] {
  const ns = entry(id)?.candidates.map((c) => c.n) ?? [];
  return currentOf(id) && ns.length ? [0, ...ns] : ns;
}
const picked = new Map<string, number[]>(); // the command's candidate list per id (starts as the installed one)
const order: string[] = []; // ids in page order
let cur = ''; // current id
const focusN = new Map<string, number>();
let loopAll = false;

function entry(id: string): Entry | undefined {
  return index.sfx[id] ?? index.music[id];
}

function toast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.clearTimeout(Number(toastEl.dataset.t));
  toastEl.dataset.t = String(window.setTimeout(() => toastEl.classList.remove('show'), 1400));
}

// ---- Playback: one shared audio element, so a new sound always stops the previous one.
const audio = new Audio();
audio.preload = 'auto';
let playingKey = '';
let playingRow: HTMLElement | null = null;

function setPlaying(row: HTMLElement | null, key: string): void {
  if (playingRow) {
    playingRow.classList.remove('playing');
    const pb = playingRow.querySelector('.pb');
    if (pb) pb.innerHTML = ICON_PLAY;
    const pr = playingRow.querySelector<HTMLElement>('.prog');
    if (pr) pr.style.width = '0';
  }
  playingRow = row;
  playingKey = key;
  if (row) {
    row.classList.add('playing');
    const pb = row.querySelector('.pb');
    if (pb) pb.innerHTML = ICON_STOP;
  }
}

function stop(): void {
  audio.pause();
  setPlaying(null, '');
}

function play(url: string, key: string, row: HTMLElement | null, loop: boolean, rate = 1, vol = 1): void {
  if (playingKey === key && !audio.paused) { stop(); return; }
  setPlaying(row, key);
  audio.loop = loop || loopAll;
  audio.src = url;
  audio.currentTime = 0;
  // A pitch as the game plays it: faster is higher, as WebAudio's playback rate.
  audio.preservesPitch = false;
  audio.defaultPlaybackRate = rate;
  audio.playbackRate = rate;
  audio.volume = vol;
  audio.play().catch((e: unknown) => {
    // A sound cut short by the next one rejects too: only clear the row if this one is still the one playing.
    if ((e as { name?: string }).name === 'AbortError') return;
    console.warn('play failed', e);
    if (playingKey === key) setPlaying(null, '');
  });
}
audio.addEventListener('ended', () => setPlaying(null, ''));
function tick(): void {
  const pr = playingRow?.querySelector<HTMLElement>('.prog');
  if (pr && audio.duration > 0) pr.style.width = `${(100 * audio.currentTime) / audio.duration}%`;
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

function candUrl(id: string, c: Candidate): string {
  return `./sfx-candidates/${id}/${c.file}`;
}

/** Each press of row 00 plays the next of the current sound's installed variants (the game picks one at random). */
const currentTurn = new Map<string, number>();
function playCurrent(id: string): void {
  const c = currentOf(id);
  if (!c) return;
  setFocus(id, 0);
  const vs = Math.max(1, chosen[c.id]?.length ?? 1);
  const k = (currentTurn.get(id) ?? 0) % vs;
  currentTurn.set(id, k + 1);
  const row = document.querySelector<HTMLElement>(`tr[data-id="${id}"][data-n="0"]`);
  play(`../src/assets/sfx/${c.id}-${k + 1}.wav?v=${chosenStamp.length}`, `${id}#cur${k}`, row, false, c.rate, c.vol);
}

function playCandidate(id: string, n: number): void {
  if (n === 0) { playCurrent(id); return; }
  const e = entry(id);
  const c = e?.candidates.find((x) => x.n === n);
  if (!e || !c) return;
  setFocus(id, n);
  const row = document.querySelector<HTMLElement>(`tr[data-id="${id}"][data-n="${n}"]`);
  play(candUrl(id, c), `${id}#${n}`, row, e.loop || isMusic(id));
}

/** Installed files: src/assets/sfx/<id>-<k>.wav (k = 1..variants) or src/assets/music/<id>.mp3. Repeated presses cycle variants. */
const installedTurn = new Map<string, number>();
function playInstalled(id: string): void {
  const ns = chosen[id];
  if (!ns?.length) { toast(`${id}: nothing installed`); return; }
  const bust = `?v=${encodeURIComponent(chosenStamp)}`;
  if (isMusic(id)) {
    play(`../src/assets/music/${id}.mp3${bust}`, `${id}#inst`, null, true);
  } else {
    const k = (installedTurn.get(id) ?? 0) % ns.length;
    installedTurn.set(id, k + 1);
    play(`../src/assets/sfx/${id}-${k + 1}.wav${bust}`, `${id}#inst${k}`, null, entry(id)?.loop ?? false);
    toast(`${id}: installed variant ${k + 1} of ${ns.length} (candidate ${ns[k]})`);
  }
}

// ---- Rendering.
function command(id: string): string {
  const own = (chosen[id] ?? []).filter((x): x is number => typeof x === 'number');
  const ns = (picked.get(id) ?? (own.length ? own : [focusN.get(id) ?? 1])).filter((n) => n > 0);
  if (!ns.length) return `(00 is the current sound: nothing to install)`;
  // A candidate-only set installs into its game id (levelled to peak 0.9). A candidate music set has no game id yet:
  // the copied text names the pick ("musicPool#12", as chosen.json records a track taken from another set).
  const to = target(id);
  if (to) return `node scripts/use-sfx.mjs ${to} 0.9 ${ns.map((n) => `${id}:${n}`).join(' ')}`;
  if (id in CANDIDATE_MUSIC) return `${id}#${ns[0]}`;
  return `node scripts/use-sound.mjs ${id} ${ns.join(' ')}`;
}

function renderSound(id: string): HTMLElement {
  const e = entry(id);
  const desc = SFX[id] ?? MUSIC[id] ?? '';
  const sec = document.createElement('section');
  sec.className = 'sound';
  sec.id = `s-${id}`;
  sec.dataset.id = id;
  const badges = `<span class="badge new" hidden>NEW &mdash; pick needed</span>${e?.loop ? '<span class="badge">loop</span>' : ''}${isMusic(id) ? '<span class="badge">music</span>' : ''}`;
  sec.innerHTML = `
    <div class="head">
      <div class="name">${id}${badges}</div>
      <div class="actions">
        <button class="btn inst" data-act="inst">&#9654; Play installed</button>
        <div class="cmd"><code></code><button data-act="copy">Copy</button></div>
      </div>
      <div class="desc">${esc(desc)}</div>
    </div>`;
  const cands = e?.candidates ?? [];
  if (!cands.length) {
    sec.insertAdjacentHTML('beforeend', '<div class="empty"></div>'); // text set by refreshSound (depends on chosen.json)
  } else {
    const t = document.createElement('table');
    const now = currentOf(id);
    const curRow = now ? `
      <tr class="cand now" data-id="${id}" data-n="0">
        <td class="play"><button class="pb" data-act="play" aria-label="Play the current sound">${ICON_PLAY}</button></td>
        <td class="num">00</td>
        <td class="title"><span class="t"><span class="pill now">CURRENT</span>What the game plays now: ${esc(now.id)}${now.rate !== 1 ? `, pitch x${now.rate}` : ''}</span>
          <span class="tags">the sound this move borrowed, to compare the candidates with</span><div class="prog"></div></td>
        <td class="author">in the game</td><td class="dur"></td><td class="link"></td>
      </tr>` : '';
    t.innerHTML = curRow + cands.map((c) => `
      <tr class="cand" data-id="${id}" data-n="${c.n}">
        <td class="play"><button class="pb" data-act="play" aria-label="Play ${c.n}">${ICON_PLAY}</button></td>
        <td class="num">${pad(c.n)}</td>
        <td class="title"><span class="t" title="${esc(c.title)}">${c.kept ? `<span class="pill kept">${esc(c.kept)}</span>` : ''}${c.note ? `<span class="pill note">${esc(c.note)}</span>` : ''}${esc(c.title)}<span class="pill inst" hidden>INSTALLED</span></span>
          <span class="tags">${esc(c.tags.slice(0, 8).join(' · '))}</span><div class="prog"></div></td>
        <td class="author" title="${esc(c.author)}">${esc(c.author)}</td>
        <td class="dur" title="${c.origDuration && Math.abs(c.origDuration - c.duration) > 0.05 ? `original ${fmtDur(c.origDuration)}` : ''}">${fmtDur(c.duration)}</td>
        <td class="link"><a href="${esc(c.page)}" target="_blank" rel="noopener">&#8599; <span>${esc(SOURCES[c.source ?? 'freesound'] ?? c.source ?? '')}</span></a></td>
      </tr>`).join('');
    sec.append(t);
  }
  return sec;
}

function refreshSound(id: string): void {
  const sec = document.getElementById(`s-${id}`);
  if (!sec) return;
  const inst = new Set(installedNs(id));
  const nb = sec.querySelector<HTMLElement>('.badge.new');
  if (nb) nb.hidden = !(id in pending);
  sec.classList.toggle('pending', id in pending);
  const pk = new Set(picked.get(id) ?? []);
  for (const tr of sec.querySelectorAll<HTMLElement>('tr.cand')) {
    const n = Number(tr.dataset.n);
    tr.classList.toggle('installed', inst.has(n));
    tr.classList.toggle('picked', pk.has(n) && !inst.has(n));
    tr.classList.toggle('focus', id === cur && focusN.get(id) === n);
    const pill = tr.querySelector<HTMLElement>('.pill.inst');
    if (pill) {
      pill.hidden = !inst.has(n);
      const list = chosen[id] ?? [];
      const k = list.indexOf(n);
      pill.textContent = list.length > 1 && k >= 0 ? `INSTALLED #${k + 1}` : 'INSTALLED';
    }
  }
  const b = sec.querySelector<HTMLButtonElement>('[data-act="inst"]');
  if (b) {
    b.disabled = !(chosen[id]?.length);
    const list = chosen[id] ?? [];
    b.innerHTML = list.length ? `&#9654; Installed: ${list.map(pad).join(', ')}` : 'Nothing installed';
  }
  const code = sec.querySelector('code');
  if (code) code.textContent = command(id);
  const empty = sec.querySelector('.empty');
  if (empty) {
    // e.g. musicBoss2: installed from another id's set ("musicBoss#4"), so it has no candidates of its own.
    const from = (chosen[id] ?? []).filter((x): x is string => typeof x === 'string' && /^\w+#\d+$/.test(x));
    empty.textContent = from.length
      ? `No own candidates: installed from ${from.map((x) => x.replace('#', ' #')).join(', ')}.`
      : 'No candidates. Run scripts/harvest-sfx.mjs and scripts/prep-sfx.mjs.';
  }
}

function refreshStats(): void {
  if (!SHOW_ALL) {
    const n = order.length;
    stats.textContent = n
      ? `${n} sound${n > 1 ? 's' : ''} still need${n > 1 ? '' : 's'} a pick · everything else is installed (add ?all to the address to see every sound)`
      : 'Nothing left to pick: every sound is installed (add ?all to the address to see them all)';
    return;
  }
  const all = [...Object.keys(SFX), ...Object.keys(MUSIC)];
  const done = all.filter((id) => chosen[id]?.length).length;
  const fresh = all.filter((id) => id in pending);
  // Ids filled from another set (no candidates of their own, but installed) are not "short".
  const short = all.filter((id) => (entry(id)?.candidates.length ?? 0) < 20 && (entry(id)?.candidates.length || !chosen[id]?.length));
  stats.textContent = `${all.length} sounds · ${done} installed${fresh.length ? ` · ${fresh.length} NEW sets need a pick (type "new" to filter)` : ''}${short.length ? ` · ${short.length} with under 20 candidates` : ''}`;
  for (const a of nav.querySelectorAll<HTMLAnchorElement>('a[data-ids]')) {
    const ids = (a.dataset.ids ?? '').split(',');
    const nNew = ids.filter((id) => id in pending).length;
    a.textContent = `${a.dataset.name ?? ''} (${ids.length})${nNew ? ` · ${nNew} new` : ''}`;
  }
  stats.title = short.length ? `Under 20 candidates: ${short.map((id) => `${id} (${entry(id)?.candidates.length ?? 0})`).join(', ')}` : '';
}

function setCurrent(id: string, scroll = true): void {
  if (cur === id) return;
  const prev = cur;
  cur = id;
  document.getElementById(`s-${prev}`)?.classList.remove('current');
  const sec = document.getElementById(`s-${id}`);
  sec?.classList.add('current');
  if (!focusN.has(id)) focusN.set(id, installedNs(id)[0] ?? rowNs(id)[0] ?? 1);
  if (prev) refreshSound(prev);
  refreshSound(id);
  if (scroll) sec?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function setFocus(id: string, n: number): void {
  setCurrent(id, false);
  focusN.set(id, n);
  refreshSound(id);
  document.querySelector(`tr[data-id="${id}"][data-n="${n}"]`)?.scrollIntoView({ block: 'nearest' });
}

function togglePick(id: string, n: number): void {
  if (n === 0) return; // the current sound is not a pick
  const base = picked.get(id) ?? [];
  const next = base.includes(n) ? base.filter((x) => x !== n) : isMusic(id) ? [n] : [...base, n];
  picked.set(id, next.length ? next : [n]);
  refreshSound(id);
}

/** Auditioning a candidate puts it in the command, unless several variants are being collected (Enter / Shift-click). */
function selectOne(id: string, n: number): void {
  if (n === 0) return;
  if ((picked.get(id)?.length ?? 0) > 1) return;
  picked.set(id, [n]);
  refreshSound(id);
}

async function copyCommand(id: string, btn?: HTMLElement | null): Promise<void> {
  const text = command(id);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(`Copied: ${text}`);
  if (btn) {
    btn.textContent = 'Copied';
    btn.classList.add('done');
    window.setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('done'); }, 1200);
  }
}

function visibleOrder(): string[] {
  return order.filter((id) => !document.getElementById(`s-${id}`)?.hidden);
}

function applyFilter(): void {
  const q = filter.value.trim().toLowerCase();
  for (const id of order) {
    const sec = document.getElementById(`s-${id}`);
    if (!sec) continue;
    const e = entry(id);
    const hay = [id, e?.desc ?? '', id in pending ? 'new pending' : '', ...(e?.candidates ?? []).flatMap((c) => [c.title, c.author, c.kept ?? '', c.note ?? '', ...c.tags])].join(' ').toLowerCase();
    sec.hidden = !!q && !hay.includes(q);
  }
  for (const h of main.querySelectorAll<HTMLElement>('h2')) {
    const ids = (h.dataset.ids ?? '').split(',');
    h.hidden = ids.every((id) => document.getElementById(`s-${id}`)?.hidden);
  }
}

function build(): void {
  main.innerHTML = '';
  nav.innerHTML = '';
  order.length = 0;
  for (const [name, all] of GROUPS) {
    const ids = SHOW_ALL ? all : all.filter((id) => id in pending);
    if (!ids.length) continue;
    const slug = name.toLowerCase().replace(/\W+/g, '-');
    const h = document.createElement('h2');
    h.id = `g-${slug}`;
    h.textContent = name;
    h.dataset.ids = ids.join(',');
    main.append(h);
    const a = document.createElement('a');
    a.href = `#g-${slug}`;
    a.textContent = `${name} (${ids.length})`;
    a.dataset.ids = ids.join(',');
    a.dataset.name = name;
    nav.append(a);
    for (const id of ids) {
      main.append(renderSound(id));
      order.push(id);
    }
  }
  for (const id of order) refreshSound(id);
  refreshStats();
  cur = '';
  if (order[0]) setCurrent(order[0], false);
}

// ---- Events.
main.addEventListener('click', (ev) => {
  const t = ev.target as HTMLElement;
  if (t.closest('a')) return;
  const sec = t.closest<HTMLElement>('section.sound');
  if (!sec) return;
  const id = sec.dataset.id ?? '';
  const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
  if (act === 'inst') { setCurrent(id, false); playInstalled(id); return; }
  if (act === 'copy') { void copyCommand(id, t.closest('button')); return; }
  const tr = t.closest<HTMLElement>('tr.cand');
  if (tr) {
    const n = Number(tr.dataset.n);
    if (ev.shiftKey || ev.ctrlKey || ev.metaKey) togglePick(id, n);
    else selectOne(id, n);
    playCandidate(id, n);
    return;
  }
  setCurrent(id, false);
});

filter.addEventListener('input', applyFilter);

document.addEventListener('keydown', (ev) => {
  if (ev.target === filter) {
    if (ev.key === 'Escape' || ev.key === 'Enter') filter.blur();
    return;
  }
  if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
  const vis = visibleOrder();
  const e = entry(cur);
  const ns = e ? rowNs(cur) : [];
  const fn = focusN.get(cur) ?? ns[0] ?? 1;
  const moveSound = (d: number): void => {
    const i = vis.indexOf(cur);
    const next = vis[Math.max(0, Math.min(vis.length - 1, (i < 0 ? 0 : i + d)))];
    if (next) { stop(); setCurrent(next); }
  };
  const k = ev.key;
  if (k === 'ArrowDown' || k === 'ArrowUp') {
    const i = ns.indexOf(fn);
    const n = ns[Math.max(0, Math.min(ns.length - 1, i + (k === 'ArrowDown' ? 1 : -1)))];
    if (n !== undefined) { selectOne(cur, n); playCandidate(cur, n); }
  } else if (k === 'ArrowRight' || k === 'j' || k === 'J') moveSound(1);
  else if (k === 'ArrowLeft' || k === 'k' || k === 'K') moveSound(-1);
  else if (k === ' ') {
    if (!audio.paused) stop();
    else playCandidate(cur, fn);
  } else if (/^Digit\d$/.test(ev.code)) {
    const d = Number(ev.code.slice(5));
    const n = (d === 0 ? 10 : d) + (ev.shiftKey ? 10 : 0);
    if (ns.includes(n)) { selectOne(cur, n); playCandidate(cur, n); }
  } else if (ev.code === 'Backquote') playCurrent(cur);
  else if (k === 'i' || k === 'I') playInstalled(cur);
  else if (k === 'Enter') togglePick(cur, fn);
  else if (k === 'c' || k === 'C') void copyCommand(cur, document.querySelector(`#s-${cur} [data-act="copy"]`));
  else if (k === 'l' || k === 'L') { loopAll = !loopAll; audio.loop = loopAll; toast(`Loop all: ${loopAll ? 'on' : 'off'}`); }
  else if (k === '/') filter.focus();
  else if (k === 'Escape') stop();
  else return;
  ev.preventDefault();
});

// ---- Data: candidate index (prep-sfx.mjs) and installed choices (use-sound.mjs), re-read when it changes.
async function loadPending(): Promise<boolean> {
  try {
    const res = await fetch('./sfx-candidates/pending.json', { cache: 'no-store' });
    const text = res.ok ? await res.text() : '{}';
    if (text === pendingStamp) return false;
    pendingStamp = text;
    pending = JSON.parse(text) as Record<string, string>;
    return true;
  } catch {
    return false;
  }
}

async function loadChosen(): Promise<void> {
  if (await loadPending() && chosenStamp) {
    // The list itself depends on what's pending.
    if (!SHOW_ALL) build();
    for (const id of order) refreshSound(id);
    refreshStats();
  }
  try {
    const res = await fetch('../src/assets/chosen.json', { cache: 'no-store' });
    if (!res.ok) return;
    const text = await res.text();
    if (text === chosenStamp) return;
    const first = chosenStamp === '';
    chosenStamp = text;
    const next = JSON.parse(text) as Chosen;
    for (const id of order) {
      if (!first && JSON.stringify(next[id] ?? []) !== JSON.stringify(chosen[id] ?? [])) {
        picked.delete(id);
        toast(`${id}: installed ${next[id]?.join(', ') ?? 'nothing'}`);
      }
    }
    chosen = next;
    for (const id of order) refreshSound(id);
    refreshStats();
  } catch (e) {
    console.warn('chosen.json not readable', e);
  }
}

async function start(): Promise<void> {
  const res = await fetch('./sfx-candidates/index.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`dev/sfx-candidates/index.json: HTTP ${res.status} (run scripts/prep-sfx.mjs)`);
  index = (await res.json()) as Index;
  await loadPending();
  build();
  await loadChosen();
  window.setInterval(() => void loadChosen(), 2000);
  window.addEventListener('focus', () => void loadChosen());
}

start().catch((e: unknown) => {
  main.innerHTML = `<p id="err">${esc(String(e))}</p>`;
});
