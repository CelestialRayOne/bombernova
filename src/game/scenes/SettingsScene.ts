// Settings overlay, opened from the main menu or the pause menu. GENERAL: display mode (desktop app), volumes, screen
// shake, touch joystick size, reset progress (main menu only). CONTROLS: rebind the keyboard (two keys per action), for
// player 1 or for player 2 on a shared keyboard (owner: two sets), and the controller layout (fixed; Steam Input
// remaps each controller). LB/RB or Q/E switch tabs. The overlay rebuilds
// itself (tabs, rebinding), so whoever opened it waits for its 'closed' event, not for a shutdown.
import Phaser from 'phaser';
import { defaultKeys, defaultKeys2, defaultProgress } from '../../core/progress';
import { CSS, UI } from '../config';
import { ACTIONS, ACTION_NAMES, type Action, keyLabel } from '../input';
import { NavLayer } from '../nav';
import { pollPads } from '../pad';
import { ctx } from '../services';
import { button, dimmer, drawPanel, text } from '../ui';
import { selector, slider } from '../widgets';

type Tab = 'general' | 'controls';

/** The controller layout (src/game/input.ts reads the same buttons). */
export const PAD_LAYOUT: readonly [string, string][] = [
  ['Move', 'Left stick or D-pad'],
  ['Lay bomb', 'A  (or RT)'],
  ['Bomb special / detonate', 'B  (or RB)'],
  ['Pause', 'Start'],
  ['Chat', 'Y'],
  ['Menus', 'A select  ·  B back  ·  LB / RB tabs'],
];

export class SettingsScene extends Phaser.Scene {
  static readonly KEY = 'Settings';
  private returnTo = 'Title';
  private tab: Tab = 'general';
  private listening: { action: Action; slot: number } | null = null;
  /** Which keyboard set the CONTROLS tab shows: player 1's, or player 2's on a shared keyboard. */
  private keySet: 1 | 2 = 1;
  private confirmReset = false;
  private layer: NavLayer | null = null;
  private padSeen = new Set<string>();

  constructor() {
    super(SettingsScene.KEY);
  }

  init(data: { returnTo?: string; tab?: Tab; listening?: { action: Action; slot: number } | null; keySet?: 1 | 2 }): void {
    this.returnTo = data.returnTo ?? 'Title';
    this.tab = data.tab ?? 'general';
    this.listening = data.listening ?? null;
    this.keySet = data.keySet ?? 1;
    this.confirmReset = false;
  }

  private restartWith(over: { tab?: Tab; listening?: { action: Action; slot: number } | null; keySet?: 1 | 2 } = {}): void {
    this.scene.restart({ returnTo: this.returnTo, tab: this.tab, listening: null, keySet: this.keySet, ...over });
  }

  /** The key set being shown and rebound (player 2's is made on first use). */
  private keys(): Record<string, string[]> {
    const s = ctx().progress.settings;
    if (this.keySet === 1) return s.keys;
    return (s.keys2 ??= defaultKeys2());
  }

  create(): void {
    this.layer = new NavLayer(this, {
      back: () => this.close(),
      tabs: () => this.restartWith({ tab: this.tab === 'general' ? 'controls' : 'general' }),
    });
    this.layer.suspended = this.listening !== null;
    this.padSeen = new Set(pollPads().held);
    this.draw();
    const kd = (e: KeyboardEvent) => {
      if (!this.listening) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const c = ctx();
      const keys = this.keys();
      const { action, slot } = this.listening;
      if (e.code !== 'Escape') {
        // A key belongs to one action only.
        for (const a of ACTIONS) if (keys[a]) keys[a] = keys[a].filter((k) => k !== e.code);
        // The chat is the whole PC's: a key given to it leaves player 2's set, and one given to player 2 leaves it.
        const s = c.progress.settings;
        if (this.keySet === 2) s.keys.chat = (s.keys.chat ?? []).filter((k) => k !== e.code);
        else if (action === 'chat' && s.keys2) for (const [a, v] of Object.entries(s.keys2)) s.keys2[a] = v.filter((k) => k !== e.code);
        const list = [...(keys[action] ?? [])];
        list[slot] = e.code;
        keys[action] = list.filter(Boolean).slice(0, 2);
        c.commit();
      }
      this.restartWith();
    };
    window.addEventListener('keydown', kd, { capture: true });
    this.events.once('shutdown', () => window.removeEventListener('keydown', kd, { capture: true }));
    const off = ctx().services.platform.display?.onChange(() => this.restartWith());
    this.events.once('shutdown', () => off?.());
  }

  override update(): void {
    // Waiting for a key: any controller button cancels (a key can't be bound from a controller).
    if (!this.listening) return;
    const held = pollPads().held;
    for (const b of held) {
      if (!this.padSeen.has(b)) {
        this.restartWith();
        return;
      }
    }
    this.padSeen = new Set(held);
  }

  private close(): void {
    ctx().commit();
    this.events.emit('closed');
    this.scene.stop();
  }

  private draw(): void {
    const { width, height } = this.scale;
    dimmer(this, 0.8);
    const pw = Math.min(940, width - 30);
    const ph = Math.min(620, height - 20);
    const px = (width - pw) / 2;
    const py = (height - ph) / 2;
    const g = this.add.graphics();
    drawPanel(g, px, py, pw, ph, UI.cyan, 22);
    const compact = height < 560;
    text(this, width / 2, py + (compact ? 26 : 34), 'SETTINGS', compact ? 24 : 30, CSS.ink, { title: true }).setOrigin(0.5);
    // Tabs.
    const tabY = py + (compact ? 64 : 80);
    const tw = 190;
    let current: ReturnType<typeof button> | null = null;
    for (const [i, t] of (['general', 'controls'] as const).entries()) {
      const on = this.tab === t;
      const b = button(this, width / 2 + (i === 0 ? -1 : 1) * (tw / 2 + 6), tabY, tw, 40, t === 'general' ? 'GENERAL' : 'CONTROLS', () => {
        if (!on) this.restartWith({ tab: t });
      }, { muted: !on, size: 16, navId: `tab:${t}` });
      if (on) current = b;
    }
    text(this, width / 2 + tw + 30, tabY, 'LB / RB', 12, CSS.mute).setOrigin(0, 0.5);
    const top = tabY + 36;
    if (this.tab === 'general') this.drawGeneral(px, top, pw, py + ph - top);
    else this.drawControls(px, top, pw, py + ph - top);
    button(this, px + pw - 110, py + ph - (compact ? 28 : 34), 180, compact ? 40 : 46, 'DONE', () => this.close(), { navId: 'done' });
    // Back to the item last used (a rebound key, a slider), else the tab you're on.
    this.layer?.initial(current?.nav ?? null);
  }

  private drawGeneral(px: number, top: number, pw: number, h: number): void {
    const c = ctx();
    const s = c.progress.settings;
    const { width } = this.scale;
    const display = c.services.platform.display;
    const rw = Math.min(600, pw - 80);
    const rx = (width - rw) / 2;
    const rh = Math.min(46, (h - 120) / 6);
    const gap = rh + 9;
    let y = top + 8;
    if (display) {
      selector(this, rx, y, rw, rh, 'DISPLAY', ['FULLSCREEN', 'WINDOWED'], display.state().fullscreen ? 0 : 1, (i) => {
        void display.set({ fullscreen: i === 0 });
      }, { id: 'display', valueW: rw * 0.42 });
      text(this, rx + rw + 10, y + rh / 2, 'F11', 12, CSS.mute).setOrigin(0, 0.5);
    } else {
      const row = selector(this, rx, y, rw, rh, 'DISPLAY', ['BROWSER'], 0, () => {}, { id: 'display', valueW: rw * 0.42 });
      row.setEnabled(false);
    }
    y += gap;
    slider(this, rx, y, rw, rh, 'SOUND EFFECTS', s.sfx, (v) => {
      s.sfx = v;
      c.applyVolumes();
    }, { id: 'sfx', onRelease: () => {
      c.commit();
      c.sfx('explode');
    } });
    y += gap;
    slider(this, rx, y, rw, rh, 'MUSIC', s.music, (v) => {
      s.music = v;
      c.applyVolumes();
    }, { id: 'music', onRelease: () => c.commit() });
    y += gap;
    selector(this, rx, y, rw, rh, 'SCREEN SHAKE', ['ON', 'OFF'], s.shake ? 0 : 1, (i) => {
      s.shake = i === 0;
      c.commit();
    }, { id: 'shake', valueW: rw * 0.42 });
    y += gap;
    slider(this, rx, y, rw, rh, 'TOUCH JOYSTICK SIZE', (s.stick - 0.6) / 1.0, (v) => {
      s.stick = 0.6 + v * 1.0;
    }, { id: 'stick', onRelease: () => c.commit(), format: (v) => `${Math.round((0.6 + v) * 100)}%` });
    y += gap + 6;
    if (this.returnTo === 'Title') {
      const reset = button(this, width / 2, y + 22, 280, 44, 'RESET PROGRESS', () => {
        if (!this.confirmReset) {
          this.confirmReset = true;
          reset.setText('PRESS AGAIN TO ERASE');
          reset.setAccent(UI.red);
          return;
        }
        const keys = s.keys;
        const keys2 = s.keys2;
        const muted = s.muted;
        c.progress = defaultProgress();
        c.progress.settings.keys = keys;
        if (keys2) c.progress.settings.keys2 = keys2;
        if (muted) c.progress.settings.muted = muted;
        c.commit();
        this.confirmReset = false;
        reset.setText('PROGRESS ERASED');
      }, { size: 15, navId: 'reset' });
    }
  }

  private drawControls(px: number, top: number, pw: number, h: number): void {
    const c = ctx();
    const s = c.progress.settings;
    const compact = this.scale.height < 560;
    const lx = px + 30;
    let y = top + 6;
    const keys = this.keys();
    text(this, lx, y, 'KEYBOARD (press a key slot to change it)', compact ? 13 : 15, CSS.cyan);
    y += compact ? 20 : 26;
    // Two players can share the keyboard (owner), each with their own keys.
    const setH = compact ? 34 : 40;
    selector(this, lx, y, 360, setH, 'KEYS FOR', ['PLAYER 1', 'PLAYER 2'], this.keySet - 1, (i) => {
      this.restartWith({ keySet: i === 0 ? 1 : 2 });
    }, { id: 'keySet', valueW: 170, size: compact ? 14 : 15 });
    y += setH + 6;
    const rowH = Math.min(44, (h - 130 - setH - 6) / ACTIONS.length);
    for (const a of ACTIONS) {
      if (a === 'chat' && this.keySet === 2) continue;
      text(this, lx, y + rowH / 2, ACTION_NAMES[a], compact ? 14 : 16, CSS.ink).setOrigin(0, 0.5);
      for (let slot = 0; slot < 2; slot++) {
        const code = keys[a]?.[slot];
        const isL = this.listening?.action === a && this.listening.slot === slot;
        button(this, lx + 250 + slot * 110, y + rowH / 2, 100, rowH - 8, isL ? '...' : code ? keyLabel(code) : '—', () => {
          this.restartWith({ listening: { action: a, slot } });
        }, { size: compact ? 13 : 15, navId: `key:${a}:${slot}` });
      }
      y += rowH;
    }
    if (this.listening) {
      text(this, lx, y + 8, `Press a key for "${ACTION_NAMES[this.listening.action]}" (Esc to cancel)`, 15, CSS.gold);
    } else {
      button(this, lx + 150, y + 26, 220, 40, 'RESET KEYS', () => {
        if (this.keySet === 1) s.keys = defaultKeys();
        else s.keys2 = defaultKeys2();
        c.commit();
        this.restartWith();
      }, { size: 15, navId: 'resetKeys' });
      if (this.keySet === 2) text(this, lx + 270, y + 26, 'Used when two players share\nthe keyboard (their keys win).', 12, CSS.mute).setOrigin(0, 0.5);
    }
    // Controller column.
    const rx = px + pw / 2 + 60;
    y = top + 6;
    text(this, rx, y, 'CONTROLLER', compact ? 13 : 15, CSS.cyan);
    y += compact ? 24 : 32;
    for (const [what, how] of PAD_LAYOUT) {
      text(this, rx, y, what, compact ? 13 : 15, CSS.dim);
      text(this, rx, y + 18, how, compact ? 15 : 17, CSS.ink);
      y += compact ? 40 : 48;
    }
    text(this, rx, y + 4, 'Steam Input can remap any controller.', 13, CSS.mute);
  }
}
