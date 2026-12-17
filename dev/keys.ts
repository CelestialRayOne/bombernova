// Dev key tester (/dev/keys.html): every key the browser receives, and what the game's own input code
// (src/game/input.ts, with the key bindings saved in this browser) makes of them. A keyboard can only report some
// combinations of keys held at once; a key that never lights up here was never sent, so no game could see it.
import { defaultKeys } from '../src/core/progress';
import { ACTION_NAMES, type Action, keyLabel, PlayerInput } from '../src/game/input';
import { localStorageSaveStore } from '../src/platform/save';

const byId = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
};

/** The four diagonals: vertical action, horizontal action, glyph. */
const DIAGONALS = [
  ['up', 'left', '↖'],
  ['up', 'right', '↗'],
  ['down', 'left', '↙'],
  ['down', 'right', '↘'],
] as const;
const PAD = [
  [-1, -1, '↖'], [0, -1, '↑'], [1, -1, '↗'],
  [-1, 0, '←'], [0, 0, '·'], [1, 0, '→'],
  [-1, 1, '↙'], [0, 1, '↓'], [1, 1, '↘'],
] as const;
const LAMPS: readonly Action[] = ['bomb', 'special', 'pause'];
const FLASH_MS = 220;
const LOG_LINES = 14;

async function savedKeys(): Promise<Record<string, string[]>> {
  try {
    return (await localStorageSaveStore().load()).settings.keys;
  } catch {
    return defaultKeys();
  }
}

async function start(): Promise<void> {
  const keys = await savedKeys();
  const input = new PlayerInput(keys);
  const bound = (a: Action): string[] => keys[a] ?? [];

  // What the browser hands any page.
  const held = new Set<string>();
  let most = 0;
  const heldEl = byId('held');
  const countEl = byId('count');
  const renderHeld = () => {
    heldEl.replaceChildren();
    for (const code of held) {
      const k = document.createElement('kbd');
      k.textContent = keyLabel(code);
      heldEl.append(k);
    }
    if (!held.size) {
      const none = document.createElement('span');
      none.className = 'none';
      none.textContent = 'No key held';
      heldEl.append(none);
    }
    most = Math.max(most, held.size);
    countEl.innerHTML = `Held now: <b>${held.size}</b> &nbsp; Most at once so far: <b>${most}</b>`;
  };

  // Every diagonal with every bomb key, for each set of movement keys (arrows, WASD, ...).
  const combos: { codes: string[]; cell: HTMLTableCellElement; seen: boolean }[] = [];
  const table = byId<HTMLTableElement>('combos');
  const sets = Math.min(...(['up', 'down', 'left', 'right'] as const).map((a) => bound(a).length));
  const head = table.insertRow();
  head.append(document.createElement('th'));
  for (let s = 0; s < sets; s++) {
    for (const b of bound('bomb')) {
      const th = document.createElement('th');
      const set = (['up', 'left', 'down', 'right'] as const).map((a) => bound(a)[s] ?? '');
      const name = set.join() === 'ArrowUp,ArrowLeft,ArrowDown,ArrowRight' ? 'Arrows' : set.map(keyLabel).join('');
      th.textContent = `${name} + ${keyLabel(b)}`;
      head.append(th);
    }
  }
  for (const [v, h, glyph] of DIAGONALS) {
    const tr = table.insertRow();
    tr.insertCell().textContent = glyph;
    for (let s = 0; s < sets; s++) {
      for (const b of bound('bomb')) {
        const codes = [bound(v)[s] ?? '', bound(h)[s] ?? '', b];
        const cell = tr.insertCell();
        cell.className = 'c';
        cell.textContent = codes.map(keyLabel).join(' ');
        combos.push({ codes, cell, seen: false });
      }
    }
  }
  const checkCombos = () => {
    for (const c of combos) {
      if (c.seen || !c.codes.every((k) => held.has(k))) continue;
      c.seen = true;
      c.cell.classList.add('ok');
    }
  };

  const logEl = byId('log');
  const log: { code: string; down: boolean; gap: number | null }[] = [];
  let last = 0;
  const note = (code: string, down: boolean) => {
    const now = performance.now();
    log.unshift({ code, down, gap: last ? now - last : null });
    last = now;
    log.length = Math.min(log.length, LOG_LINES);
    logEl.replaceChildren(...log.map((l) => {
      const li = document.createElement('li');
      const what = document.createElement('span');
      what.className = l.down ? 'dn' : 'up';
      what.textContent = `${l.down ? '▼ down' : '▲ up  '}  ${keyLabel(l.code)}`;
      const gap = document.createElement('span');
      gap.className = 'gap';
      gap.textContent = l.gap === null ? '' : `+${Math.round(l.gap)} ms`;
      li.append(what, gap);
      return li;
    }));
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat || held.has(e.code)) return;
    held.add(e.code);
    note(e.code, true);
    checkCombos();
    renderHeld();
  });
  window.addEventListener('keyup', (e) => {
    held.delete(e.code);
    note(e.code, false);
    renderHeld();
  });
  window.addEventListener('blur', () => {
    held.clear();
    renderHeld();
  });
  renderHeld();

  // What the game reads: the same PlayerInput the game uses, polled once per frame like a fixed step.
  const pad = byId('pad');
  const padCells = PAD.map(([x, y, glyph]) => {
    const el = document.createElement('div');
    el.textContent = glyph;
    if (x === 0 && y === 0) el.className = 'mid';
    pad.append(el);
    return { x, y, el };
  });
  const lampsEl = byId('lamps');
  const lamps = new Map<Action, HTMLElement>();
  for (const a of LAMPS) {
    const el = document.createElement('div');
    el.className = 'lamp';
    el.innerHTML = '<i></i>';
    el.append(`${ACTION_NAMES[a]} `);
    const small = document.createElement('small');
    small.textContent = bound(a).map(keyLabel).join(' · ');
    el.append(small);
    lampsEl.append(el);
    lamps.set(a, el);
  }
  const flashUntil = new Map<Action, number>();
  input.onPause = () => flashUntil.set('pause', performance.now() + FLASH_MS);
  const frame = () => {
    const out = input.consume();
    const now = performance.now();
    if (out.bomb) flashUntil.set('bomb', now + FLASH_MS);
    if (out.specialDown) flashUntil.set('special', now + FLASH_MS);
    const steady: Partial<Record<Action, boolean>> = { bomb: out.bombHeld, special: out.specialHeld };
    for (const [a, el] of lamps) {
      el.classList.toggle('flash', (flashUntil.get(a) ?? 0) > now);
      el.classList.toggle('on', steady[a] === true);
    }
    for (const c of padCells) c.el.classList.toggle('on', out.dir !== null && c.x === out.mx && c.y === out.my);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch((e: unknown) => {
  byId('err').textContent = `Key test failed to start: ${String(e)}`;
});
