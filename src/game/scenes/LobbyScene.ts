// Same-screen lobby (owner, 2026-12-16): everyone at this PC joins by pressing A on a controller or the bomb key of
// their keyboard set (at most two players share the keyboard, each with their own keys from Settings); a controller
// then belongs to its player until they leave with B (a keyboard player leaves with their pause key). Joined players
// press A or their bomb key again when they're ready, and once everyone is, the game starts after a short countdown.
// Co-op: suits go by seat, blue (player 1), yellow, red, orange. Battle: one seat for each person slot of the setup,
// in that slot's colour; the bots there fill the rest.
import Phaser from 'phaser';
import { MAX_COOP_PLAYERS } from '../../core/modes';
import { defaultKeys2 } from '../../core/progress';
import { LEVEL_COUNT } from '../../core/types';
import { CADET_COLORS, cadetPrefix, PLAYER_TINTS } from '../art/cadet';
import { CSS, UI } from '../config';
import { keyLabel } from '../input';
import { battleColors, newMatch, newRun } from '../match';
import { suitColors, wornSuit } from '../../core/skins';
import { NavLayer } from '../nav';
import { padsPressing } from '../pad';
import { deviceName, type LocalPlayer, type PlayDevice, sameDevice } from '../party';
import { header } from '../screens';
import { ctx } from '../services';
import { button, drawPanel, menuBackdrop, text } from '../ui';
import * as V from '../vignettes';

export type LobbyMode = 'coop' | 'battle' | 'survival';

interface Seat {
  device: PlayDevice;
  ready: boolean;
}

export interface LobbyData {
  mode?: LobbyMode;
  seats?: Seat[];
  /** The start countdown, carried over when the screen is rebuilt (-1: not counting). */
  count?: number;
  /** Battle: how many people the setup has seats for (all must join). */
  need?: number;
}

/** Seconds from everyone being ready to the game starting. */
const COUNTDOWN = 3;

export class LobbyScene extends Phaser.Scene {
  static readonly KEY = 'Lobby';
  private mode: LobbyMode = 'coop';
  private need = 0;
  private seats: Seat[] = [];
  private padPrev = new Map<number, { a: boolean; b: boolean }>();
  private countT = -1;
  private countText!: Phaser.GameObjects.Text;
  private startBtn!: ReturnType<typeof button>;

  constructor() {
    super(LobbyScene.KEY);
  }

  init(data: LobbyData): void {
    this.mode = data.mode ?? 'coop';
    this.need = data.need ?? 0;
    this.seats = (data.seats ?? []).map((s) => ({ ...s }));
    this.countT = data.count ?? -1;
  }

  private get max(): number {
    return this.mode === 'battle' ? this.need : MAX_COOP_PLAYERS;
  }

  private get min(): number {
    return this.mode === 'battle' ? this.need : 2;
  }

  /**
   * Each seat's suit: co-op by seat; Battle by the setup slot it stands for. The first player wears the suit bought in
   * the Boutique, and whoever would have had that colour takes another (owner, 2026-12-17).
   */
  private colorOf(i: number): number {
    const p = ctx().progress;
    const worn = wornSuit(p);
    if (this.mode !== 'battle') return suitColors(Array.from({ length: this.max }, (_, k) => k), [worn])[i] ?? i;
    const slots = p.modes.battle.slots.filter((s) => s.kind !== 'empty');
    const colors = battleColors(p.modes.battle, worn);
    return slots.map((s, k) => (s.kind === 'player' ? colors[k]! : -1)).filter((k) => k >= 0)[i] ?? i;
  }

  create(): void {
    const c = ctx();
    c.music('musicMenu');
    const rebuild = () => this.restart();
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    menuBackdrop(this);
    const back = () => this.leave();
    // The lobby reads every key and controller itself: menu navigation stays out of the way (the mouse still works).
    const layer = new NavLayer(this, { back });
    layer.suspended = true;
    const sub = this.mode === 'battle' ? `BATTLE · ${this.need} PLAYERS ON THIS PC` : this.mode === 'survival' ? 'SURVIVAL · UP TO 4 CADETS' : 'CO-OP CAMPAIGN · UP TO 4 CADETS';
    const top = header(this, 'SAME SCREEN', back, sub);
    const { width, height } = this.scale;
    const keys1 = c.progress.settings.keys;
    const keys2 = c.progress.settings.keys2 ?? defaultKeys2();
    const bomb1 = keyLabel(keys1.bomb?.[0] ?? 'Space').toUpperCase();
    const bomb2 = keyLabel(keys2.bomb?.[0] ?? 'Enter').toUpperCase();

    // ---- Seats ----
    const n = this.max;
    const gap = 18;
    const avail = Math.min(1180, width - 60);
    const sw = Math.min(270, (avail - gap * (n - 1)) / n);
    const sh = Math.min(400, height - top - 150);
    const x0 = (width - (sw * n + gap * (n - 1))) / 2;
    const y0 = top + 12;
    for (let i = 0; i < n; i++) {
      const seat = this.seats[i];
      const x = x0 + i * (sw + gap);
      const col = this.colorOf(i);
      const plate = CADET_COLORS[col]!.plate;
      const css = `rgb(${plate[0]},${plate[1]},${plate[2]})`;
      const g = this.add.graphics();
      drawPanel(g, x, y0, sw, sh, seat ? PLAYER_TINTS[col]! : UI.edge, 18, UI.panel, seat ? 0.95 : 0.7);
      text(this, x + sw / 2, y0 + 26, `PLAYER ${i + 1}`, 20, seat ? css : CSS.mute, { title: true }).setOrigin(0.5);
      const cont = this.add.container(0, 0);
      const feet = y0 + sh * 0.66;
      V.cadet(this, cont, x + sw / 2, feet, sh * 0.42, { dir: 2, prefix: cadetPrefix(col), phase: i * 0.7 });
      if (!seat) {
        // An empty seat: the suit as a faint shape, waiting.
        cont.setAlpha(0.18);
        const hint = text(this, x + sw / 2, y0 + sh - 62, 'PRESS A', 20, CSS.ink, { title: true }).setOrigin(0.5);
        text(this, x + sw / 2, y0 + sh - 34, `or ${bomb1} / ${bomb2} to join`, 14, CSS.dim).setOrigin(0.5);
        this.tweens.add({ targets: hint, alpha: 0.35, duration: 700, yoyo: true, repeat: -1 });
        continue;
      }
      text(this, x + sw / 2, y0 + sh - 74, deviceName(seat.device), 15, CSS.dim).setOrigin(0.5);
      if (seat.ready) {
        text(this, x + sw / 2, y0 + sh - 46, 'READY!', 22, CSS.lime, { title: true }).setOrigin(0.5);
      } else {
        const press = seat.device.kind === 'pad' ? 'A' : seat.device.set === 1 ? bomb1 : bomb2;
        text(this, x + sw / 2, y0 + sh - 46, `${press} WHEN READY`, 16, CSS.ink).setOrigin(0.5);
      }
      const leave = seat.device.kind === 'pad' ? 'B' : keyLabel((seat.device.set === 1 ? keys1 : keys2).pause?.[0] ?? 'Escape').toUpperCase();
      text(this, x + sw / 2, y0 + sh - 20, `${leave} TO LEAVE`, 12, CSS.mute).setOrigin(0.5);
    }

    // ---- Start ----
    const by = Math.min(height - 44, y0 + sh + 60);
    this.countText = text(this, width / 2, y0 + sh + 22, '', 18, CSS.dim).setOrigin(0.5);
    this.startBtn = button(this, width / 2, by, 280, 54, 'START', () => this.begin(), { navId: 'start' });
    text(this, width / 2 + 160, by, `At most 2 players on the keyboard:\nSettings > Controls sets both.`, 13, CSS.mute).setOrigin(0, 0.5);
    this.refresh();

    // Controllers held down right now (the A that opened this screen) don't count until they're let go.
    this.padPrev = new Map(padsPressing().map((p) => [p.index, { a: p.a, b: p.b }]));
    const kd = (e: KeyboardEvent) => this.onKey(e);
    window.addEventListener('keydown', kd);
    this.events.once('shutdown', () => window.removeEventListener('keydown', kd));
  }

  private restart(): void {
    this.scene.restart({ mode: this.mode, seats: this.seats, count: this.countT, need: this.need } satisfies LobbyData);
  }

  private refresh(): void {
    const n = this.seats.length;
    const ok = n >= this.min;
    this.startBtn.setEnabled(ok);
    if (this.countT >= 0) this.countText.setText(`STARTING IN ${Math.ceil(this.countT)}`).setColor(CSS.lime);
    else if (!ok) {
      const left = this.min - n;
      this.countText.setText(this.mode === 'battle' ? `${left} more to join.` : n === 0 ? 'Two players or more.' : 'One more player to go.').setColor(CSS.dim);
    }
    else this.countText.setText('Everyone ready? The game starts when all players are.').setColor(CSS.dim);
  }

  /** A device presses join / ready. */
  private press(d: PlayDevice): void {
    const seat = this.seats.find((s) => sameDevice(s.device, d));
    if (seat) seat.ready = !seat.ready;
    else if (this.seats.length < this.max) this.seats.push({ device: d, ready: false });
    else return;
    ctx().sfx('uiClick');
    this.countT = this.seats.length >= this.min && this.seats.every((s) => s.ready) ? COUNTDOWN : -1;
    this.restart();
  }

  /** A device leaves (or, with nobody seated on it, goes back). */
  private drop(d: PlayDevice): void {
    const i = this.seats.findIndex((s) => sameDevice(s.device, d));
    if (i < 0) {
      if (this.seats.length === 0) this.leave();
      return;
    }
    this.seats.splice(i, 1);
    ctx().sfx('uiClick');
    this.countT = -1;
    this.restart();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    const s = ctx().progress.settings;
    const sets: [1 | 2, Record<string, string[]>][] = [[2, s.keys2 ?? defaultKeys2()], [1, s.keys]];
    // Player 2's set first: a key in both belongs to player 2 on a shared keyboard.
    for (const [set, keys] of sets) {
      if (keys.bomb?.includes(e.code)) {
        e.preventDefault();
        this.press({ kind: 'keys', set });
        return;
      }
      if (keys.pause?.includes(e.code)) {
        e.preventDefault();
        this.drop({ kind: 'keys', set });
        return;
      }
    }
  }

  override update(_t: number, deltaMs: number): void {
    for (const p of padsPressing()) {
      const prev = this.padPrev.get(p.index) ?? { a: false, b: false };
      this.padPrev.set(p.index, { a: p.a, b: p.b });
      if (p.a && !prev.a) this.press({ kind: 'pad', index: p.index });
      else if (p.b && !prev.b) this.drop({ kind: 'pad', index: p.index });
    }
    // A controller unplugged in the lobby gives up its seat.
    const live = new Set(padsPressing().map((p) => p.index));
    const gone = this.seats.find((s) => s.device.kind === 'pad' && !live.has(s.device.index));
    if (gone) {
      this.drop(gone.device);
      return;
    }
    if (this.countT >= 0) {
      this.countT -= deltaMs / 1000;
      if (this.countT <= 0) {
        this.begin();
        return;
      }
      this.refresh();
    }
  }

  /** Everyone in: off to the game. */
  private begin(): void {
    if (this.seats.length < this.min) return;
    const c = ctx();
    c.sfx('uiClick');
    if (this.mode === 'battle') {
      this.scene.start('Play', { level: 1, battle: newMatch(c.progress.modes.battle, this.seats.map((s) => s.device), undefined, wornSuit(c.progress)) });
      return;
    }
    const party: LocalPlayer[] = this.seats.map((s, i) => ({ device: s.device, color: this.colorOf(i) }));
    if (this.mode === 'survival') {
      this.scene.start('Play', { level: 1, survival: newRun(c.progress.modes.survival, party) });
      return;
    }
    c.party = party;
    this.scene.start('Play', { level: Math.min(c.progress.unlocked, LEVEL_COUNT), players: party });
  }

  private leave(): void {
    if (this.mode === 'battle') this.scene.start('BattleSetup');
    else if (this.mode === 'survival') this.scene.start('SurvivalSetup');
    else this.scene.start('Menu', { menu: 'coop' });
  }
}
