// Online Battle (owner: Steam lobbies; friends join from the friends list, by invite, or with a lobby code; random
// players through Quick Match). Host a lobby or join one with its code; the host sets the rules and fills the empty
// seats with bots, and START takes everyone into the match. Without Steam (a browser, testing) the same lobby runs
// between windows of this PC: two tabs of the game can play each other, over a pretend network if asked for.
import Phaser from 'phaser';
import {
  ARENA_TYPES, type ArenaType, type BattleSetup, battleProblem, BOT_LEVELS, FIRST_TO, HAZARDS, SUDDEN_DEATH_AT, TEAM_COUNT,
} from '../../core/modes';
import { wornSuit } from '../../core/skins';
import { buildId } from '../../net/build';
import { linkFromQuery, LocalTransport } from '../../net/local';
import { Lobby, LOBBY_MAX } from '../../net/lobby';
import { NetHub } from '../../net/online';
import { CADET_COLORS } from '../art/cadet';
import { CSS, UI } from '../config';
import { NavLayer } from '../nav';
import { header } from '../screens';
import { ctx } from '../services';
import { button, drawPanel, menuBackdrop, text } from '../ui';
import { type Row, selector, slider } from '../widgets';
import { roundsName, TEAM_CSS, TEAM_NAMES, timeName } from './BattleSetupScene';
import type { PlayData } from './PlayScene';
import { arenaName } from './SurvivalSetupScene';

export interface OnlineData {
  /** Typing a lobby's code to join it. */
  entering?: boolean;
  code?: string;
  /** Why the last try didn't work (shown on the first screen). */
  note?: string;
  /** Steam: a friend's lobby to join (their invite, or "Join Game" in the friends list). */
  joinLobby?: string;
  /** Steam is busy (hosting, searching, joining): what to show meanwhile. */
  busy?: string;
  /** Quick Match, hosting: seconds until it starts by itself (kept across the screen being rebuilt). */
  quickLeft?: number;
}

/** How online play connects here: Steam (the desktop app with Steam running), or windows of this PC (testing). */
export type OnlineWay = 'steam' | 'local' | 'none';

export function onlineWay(): OnlineWay {
  if (ctx().steam) return 'steam';
  // No Steam (a browser): windows of this PC, for testing.
  return ctx().debug ? 'local' : 'none';
}

/** Quick Match (owner): it starts by itself after a while, bots in the empty seats; WAIT LONGER for people. */
const QUICK_WAIT = 40;
const QUICK_MORE = 30;
/** Quick Match fills the seats up to this many with bots (choice: the classic four). */
const QUICK_SEATS = 4;

const JOIN_ERRORS: Record<string, string> = {
  none: 'No lobby with that code (or it has closed).',
  full: 'That lobby is full.',
  version: 'That lobby runs another version of the game: update to play together.',
  failed: "Steam couldn't do it just now: try again.",
  'no-steam': 'Steam is not running.',
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LEN = 6;

function newCode(): string {
  let s = '';
  for (let i = 0; i < CODE_LEN; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

function localName(): string {
  const q = new URLSearchParams(location.search).get('name');
  return q ? q.slice(0, 24) : `CADET ${100 + Math.floor(Math.random() * 900)}`;
}

/** The seats as START will fill them: the members first, then the setup's bots (and empty slots). */
export function onlineSlots(setup: BattleSetup, members: number): BattleSetup {
  const s = structuredClone(setup);
  s.slots = s.slots.map((x, i) => (i < members ? { ...x, kind: 'player' } : x.kind === 'player' ? { ...x, kind: 'empty' } : x));
  return s;
}

export class OnlineScene extends Phaser.Scene {
  static readonly KEY = 'Online';
  private data0: OnlineData = {};
  private shownRev = -1;
  private shownStatus = '';
  private pingTexts = new Map<string, Phaser.GameObjects.Text>();

  constructor() {
    super(OnlineScene.KEY);
  }

  init(data: OnlineData): void {
    this.data0 = data ?? {};
    this.pingTexts = new Map();
  }

  create(): void {
    const c = ctx();
    c.music('musicMenu');
    const rebuild = () => this.scene.restart(this.data0);
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    menuBackdrop(this);
    if (this.data0.busy) {
      this.busyView(this.data0.busy);
      return;
    }
    if (this.data0.joinLobby && !c.net) {
      this.steamJoin(this.data0.joinLobby);
      return;
    }
    const hub = c.net;
    if (hub && hub.lobby.status !== 'left') {
      // A match on: straight to it (back from a menu, or it started while this screen was coming up).
      if (hub.match && !hub.match.over && hub.match.mySeat >= 0) {
        this.scene.start('Play', { level: 1, online: true } satisfies PlayData);
        return;
      }
      hub.onMatch = () => this.scene.start('Play', { level: 1, online: true } satisfies PlayData);
      this.lobbyView(hub);
      return;
    }
    if (this.data0.entering) this.codeView();
    else this.homeView();
  }

  override update(_t: number, deltaMs: number): void {
    const hub = ctx().net;
    if (!hub) return;
    hub.tick(deltaMs);
    const l = hub.lobby;
    // Quick Match, hosting: it starts by itself once the wait is over, with at least one other player.
    if (l.isHost && l.info?.quick && !l.info.playing && this.data0.quickLeft !== undefined) {
      this.data0.quickLeft -= deltaMs / 1000;
      this.quickText?.setText(this.quickLine());
      if (this.data0.quickLeft <= 0) {
        if (l.info.members.length > 1) {
          this.startQuick();
          return;
        }
        // Nobody yet: keep looking (START NOW plays the bots).
        this.data0.quickLeft = QUICK_MORE;
      }
    }
    if (l.status === 'refused' || l.status === 'left') {
      const note = l.status === 'refused'
        ? l.refusal === 'version' ? 'That lobby runs another version of the game: update to play together.' : 'That lobby is full.'
        : 'You are no longer in the lobby.';
      hub.close();
      ctx().net = null;
      this.scene.restart({ note } satisfies OnlineData);
      return;
    }
    const status = `${l.status}:${l.info?.rev ?? -1}:${l.info?.host ?? ''}`;
    if (status !== this.shownStatus && this.shownStatus !== '' && !(l.isHost && l.info && l.info.rev === this.shownRev)) {
      this.scene.restart(this.data0);
      return;
    }
    // Pings change all the time: written in place.
    for (const [id, t] of this.pingTexts) {
      const p = l.pings.get(id);
      t.setText(p === undefined ? '' : `${Math.round(p)} MS`).setColor(p === undefined ? CSS.mute : p > 200 ? CSS.red : p > 110 ? CSS.gold : CSS.lime);
    }
  }

  private back(): void {
    const hub = ctx().net;
    if (hub) {
      hub.close();
      ctx().net = null;
    }
    this.scene.start('Menu', { menu: 'battle' });
  }

  private quickText: Phaser.GameObjects.Text | null = null;

  private quickLine(): string {
    const left = Math.max(0, Math.ceil(this.data0.quickLeft ?? 0));
    const n = ctx().net?.lobby.info?.members.length ?? 1;
    return n > 1 ? `STARTS IN 0:${String(left).padStart(2, '0')}  ·  BOTS FILL THE EMPTY SEATS` : `LOOKING FOR PLAYERS...  0:${String(left).padStart(2, '0')}`;
  }

  /** Quick Match: bots in the empty seats up to four, then START. */
  private startQuick(): void {
    const l = ctx().net?.lobby;
    if (!l?.isHost || !l.info) return;
    const setup = structuredClone(l.info.setup);
    setup.slots = setup.slots.map((x, i) => (i < l.info!.members.length ? x : { ...x, kind: i < QUICK_SEATS ? 'bot' : 'empty', bot: 'normal' }));
    l.setSetup(setup);
    l.start();
  }

  /** Something on Steam's side under way (a lobby made, searched for, joined). */
  private busyView(what: string): void {
    header(this, 'ONLINE BATTLE', () => this.back(), 'STEAM');
    const { width, height } = this.scale;
    const t = text(this, width / 2, height / 2, what, 22, CSS.dim, { title: true }).setOrigin(0.5);
    this.tweens.add({ targets: t, alpha: 0.4, duration: 700, yoyo: true, repeat: -1 });
    new NavLayer(this, { back: () => this.back() });
  }

  /** A hub over a Steam lobby just made or joined. */
  private steamHub(r: Awaited<ReturnType<NonNullable<ReturnType<typeof ctx>['steam']>['host']>>, hosting: boolean, quick = false): void {
    const c = ctx();
    if (!r.transport || !r.join.ok) {
      this.scene.restart({ note: JOIN_ERRORS[r.join.error ?? 'failed'] ?? JOIN_ERRORS.failed } satisfies OnlineData);
      return;
    }
    const now = () => performance.now();
    const me = { name: c.services.platform.steam().name ?? 'CADET', suit: wornSuit(c.progress) };
    const lobby = new Lobby({
      transport: r.transport, me, build: buildId(), code: r.join.code ?? '', now,
      ...(hosting ? { setup: c.progress.modes.battle, quick } : {}),
    });
    const hub = new NetHub(r.transport, lobby, now);
    hub.onPlaying = (on) => c.steam?.setOpen(!on);
    hub.keepAlive();
    c.net = hub;
    this.scene.restart({ ...(quick && hosting ? { quickLeft: QUICK_WAIT } : {}) } satisfies OnlineData);
  }

  private steamJoin(lobby: string): void {
    const link = ctx().steam;
    if (!link) return;
    this.scene.restart({ busy: 'JOINING YOUR FRIEND...' } satisfies OnlineData);
    void link.joinLobby(lobby, buildId()).then((r) => this.steamHub(r, false));
  }

  /** Quick Match: a lobby of random players with room, or a new one others will find. */
  private quickMatch(): void {
    const link = ctx().steam;
    if (!link) return;
    this.scene.restart({ busy: 'FINDING A MATCH...' } satisfies OnlineData);
    void link.quick(buildId()).then(async (found) => {
      if (found) {
        const r = await link.joinLobby(found, buildId());
        if (r.join.ok) {
          this.steamHub(r, false);
          return;
        }
      }
      this.steamHub(await link.host(newCode(), buildId(), true), true, true);
    });
  }

  // ---- First screen: host or join ----

  private homeView(): void {
    const way = onlineWay();
    const back = () => this.back();
    const layer = new NavLayer(this, { back });
    const top = header(this, 'ONLINE BATTLE', back, way === 'local' ? 'TEST ON THIS PC: OPEN THE GAME IN TWO WINDOWS' : 'STEAM');
    const { width, height } = this.scale;
    const pw = Math.min(620, width - 40);
    const ph = Math.min(360, height - top - 40);
    const px = (width - pw) / 2;
    const py = top + 10;
    const g = this.add.graphics();
    drawPanel(g, px, py, pw, ph, UI.cyan, 20, UI.panel, 0.92);
    if (way === 'none') {
      text(this, width / 2, py + ph / 2 - 20, 'Online play runs through Steam.', 22, CSS.ink, { title: true }).setOrigin(0.5);
      text(this, width / 2, py + ph / 2 + 18, 'Start Bombernova from your Steam library to play online.', 16, CSS.dim).setOrigin(0.5);
      return;
    }
    const intro = way === 'local'
      ? 'No Steam here: a lobby joins windows of the game on this PC.\nHost in one window, then join with its code in another.'
      : 'Host a lobby and invite friends, or join one with its code.';
    text(this, width / 2, py + 50, intro, 16, CSS.dim, { style: { align: 'center' } }).setOrigin(0.5);
    const steam = way === 'steam';
    const host = button(this, width / 2, py + 120, 320, 54, 'HOST A LOBBY', () => this.host(), { navId: 'host' });
    button(this, width / 2, py + 184, 320, 54, 'JOIN WITH A CODE', () => this.scene.restart({ entering: true } satisfies OnlineData), { navId: 'join' });
    if (steam) button(this, width / 2, py + 248, 320, 54, 'QUICK MATCH', () => this.quickMatch(), { navId: 'quick' });
    if (this.data0.note) text(this, width / 2, py + ph - 40, this.data0.note, 15, CSS.red, { style: { align: 'center', wordWrap: { width: pw - 40 } } }).setOrigin(0.5);
    layer.initial(host.nav);
  }

  private connect(code: string, hosting: boolean): void {
    const c = ctx();
    const link = c.steam;
    if (link) {
      this.scene.restart({ busy: hosting ? 'MAKING A LOBBY...' : 'LOOKING FOR THE LOBBY...' } satisfies OnlineData);
      void (hosting ? link.host(code, buildId()) : link.join(code, buildId())).then((r) => this.steamHub(r, hosting));
      return;
    }
    const id = `local-${Math.random().toString(36).slice(2, 10)}`;
    const transport = new LocalTransport(code, id, linkFromQuery(location.search));
    const now = () => performance.now();
    const me = { name: localName(), suit: wornSuit(c.progress) };
    const lobby = new Lobby({ transport, me, build: buildId(), code, now, ...(hosting ? { setup: c.progress.modes.battle } : {}) });
    const hub = new NetHub(transport, lobby, now);
    hub.keepAlive();
    // Leaving the page says goodbye at once (the others don't wait out a timeout).
    const bye = () => hub.close();
    window.addEventListener('pagehide', bye, { once: true });
    c.net = hub;
    this.scene.restart({});
  }

  private host(): void {
    this.connect(newCode(), true);
  }

  // ---- Typing a code ----

  private codeView(): void {
    const back = () => this.scene.restart({} satisfies OnlineData);
    const layer = new NavLayer(this, { back });
    // Typing takes every key (menu navigation would take Q, E, the movement letters and Backspace); the mouse and
    // Enter / Esc still work.
    layer.suspended = true;
    const top = header(this, 'JOIN A LOBBY', back, 'TYPE THE LOBBY CODE');
    const { width } = this.scale;
    let code = (this.data0.code ?? '').toUpperCase();
    const box = this.add.graphics();
    const bw = Math.min(460, width - 60);
    drawPanel(box, (width - bw) / 2, top + 30, bw, 110, UI.cyan, 18, UI.panel, 0.95);
    const shown = text(this, width / 2, top + 85, '', 54, CSS.ink, { title: true }).setOrigin(0.5);
    const draw = () => shown.setText(code.padEnd(CODE_LEN, '·').split('').join(' '));
    draw();
    const go = () => {
      if (code.length === CODE_LEN) this.connect(code, false);
    };
    const join = button(this, width / 2, top + 200, 300, 56, 'JOIN', go, { navId: 'go' });
    text(this, width / 2, top + 250, 'Letters and digits; Backspace to correct.', 14, CSS.dim).setOrigin(0.5);
    const kd = (e: KeyboardEvent) => {
      const k = e.key.toUpperCase();
      if (k === 'BACKSPACE') code = code.slice(0, -1);
      else if (k === 'ENTER') go();
      else if (k === 'ESCAPE') back();
      else if (k.length === 1 && CODE_CHARS.includes(k) && code.length < CODE_LEN) code += k;
      else if (k.length === 1 && (k === 'O' || k === '0' || k === 'I' || k === '1') && code.length < CODE_LEN) code += k === 'O' || k === '0' ? 'Q' : 'J';
      else return;
      e.preventDefault();
      draw();
    };
    window.addEventListener('keydown', kd);
    this.events.once('shutdown', () => window.removeEventListener('keydown', kd));
    layer.initial(join.nav);
  }

  // ---- The lobby ----

  private lobbyView(hub: NetHub): void {
    const c = ctx();
    const l = hub.lobby;
    const back = () => this.back();
    const layer = new NavLayer(this, { back });
    const { width, height } = this.scale;
    if (l.status === 'joining' || !l.info) {
      header(this, 'JOINING...', back, 'LOOKING FOR THE LOBBY');
      const t = text(this, width / 2, height / 2, 'Waiting for the host...', 22, CSS.dim, { title: true }).setOrigin(0.5);
      this.tweens.add({ targets: t, alpha: 0.4, duration: 700, yoyo: true, repeat: -1 });
      this.shownStatus = `${l.status}:${l.info?.rev ?? -1}:${l.info?.host ?? ''}`;
      return;
    }
    const info = l.info;
    this.shownStatus = `${l.status}:${info.rev}:${info.host}`;
    this.shownRev = info.rev;
    const host = l.isHost;
    // A Quick Match lobby's host (after a match too, or having just taken over as host) counts down to its start.
    if (host && info.quick && !info.playing && this.data0.quickLeft === undefined) this.data0.quickLeft = QUICK_WAIT;
    const top = header(this, info.quick ? 'QUICK MATCH' : 'ONLINE BATTLE', back, info.quick
      ? 'RANDOM PLAYERS ON STEAM'
      : `LOBBY CODE  ${info.code}${host ? '  ·  YOU ARE THE HOST' : ''}`);
    const setup = structuredClone(info.setup);
    const members = info.members.length;
    const eff = onlineSlots(setup, members);
    const push = () => {
      if (!host) return;
      l.setSetup(setup);
      this.shownRev = l.info!.rev;
      this.shownStatus = `${l.status}:${l.info!.rev}:${l.info!.host}`;
      // The host keeps these rules for next time.
      c.progress.modes.battle = { ...structuredClone(setup), slots: c.progress.modes.battle.slots.map((s, i) => (i === 0 ? s : setup.slots[i] ?? s)) };
      c.commit();
    };

    const gap = 16;
    const avail = Math.min(1180, width - 50);
    const x0 = (width - avail) / 2;
    const wS = Math.round(avail * 0.52);
    const wR = avail - wS - gap;
    const ph = Math.min(460, height - top - 104);
    const py = top + 6;
    const panel = (x: number, w: number, title: string, accent: number) => {
      const g = this.add.graphics();
      drawPanel(g, x, py, w, ph, accent, 18, UI.panel, 0.92);
      text(this, x + 18, py + 14, title, 15, CSS.cyan, { title: true });
    };

    // ---- Seats ----
    panel(x0, wS, `PLAYERS (${members} OF ${LOBBY_MAX})`, UI.lime);
    const rh = Math.min(44, (ph - 56) / LOBBY_MAX - 5);
    const sw = wS - 24;
    let firstNav: Row | null = null;
    for (let i = 0; i < LOBBY_MAX; i++) {
      const ry = py + 46 + i * (rh + 5);
      const slot = eff.slots[i]!;
      const m = info.members[i];
      text(this, x0 + 22, ry + rh / 2, `${i + 1}`, 16, CSS.dim, { title: true }).setOrigin(0.5);
      const teamW = setup.teams ? Math.round(sw * 0.24) : 0;
      if (m) {
        const plate = CADET_COLORS[m.suit ?? 0]?.plate ?? [255, 255, 255];
        const name = text(this, x0 + 44, ry + rh / 2, m.name, 18, `rgb(${plate[0]},${plate[1]},${plate[2]})`, { title: true }).setOrigin(0, 0.5);
        const tags = [m.id === info.host ? 'HOST' : '', m.id === l.self ? 'YOU' : ''].filter(Boolean).join(' · ');
        if (tags) text(this, name.x + name.width + 12, ry + rh / 2, tags, 13, CSS.dim).setOrigin(0, 0.5);
        if (m.id !== l.self) this.pingTexts.set(m.id, text(this, x0 + wS - 24 - teamW - 8, ry + rh / 2, '', 13, CSS.mute).setOrigin(1, 0.5));
      } else if (host) {
        const values = ['EMPTY', ...BOT_LEVELS.map((b) => `BOT · ${b.toUpperCase()}`)];
        const idx = slot.kind === 'bot' ? 1 + BOT_LEVELS.indexOf(slot.bot) : 0;
        const sel = selector(this, x0 + 40, ry, sw - 20 - teamW, rh, '', values, idx, (k) => {
          const s = setup.slots[i]!;
          if (k === 0) s.kind = 'empty';
          else {
            s.kind = 'bot';
            s.bot = BOT_LEVELS[k - 1]!;
          }
          push();
        }, { id: `seat${i}`, valueW: sw - 40 - teamW, size: 15, accent: UI.gold });
        firstNav ??= sel;
      } else {
        text(this, x0 + 44, ry + rh / 2, slot.kind === 'bot' ? `BOT · ${slot.bot.toUpperCase()}` : 'OPEN', 16, slot.kind === 'bot' ? CSS.ink : CSS.mute).setOrigin(0, 0.5);
      }
      if (setup.teams && eff.slots[i]!.kind !== 'empty') {
        const tx = x0 + wS - 12 - teamW;
        if (host) {
          selector(this, tx, ry, teamW, rh, '', TEAM_NAMES.slice(0, TEAM_COUNT), setup.slots[i]!.team, (k) => {
            setup.slots[i]!.team = k;
            push();
          }, { id: `team${i}`, valueW: teamW - 8, size: 14, valueColor: (k) => TEAM_CSS[k] ?? CSS.ink });
        } else {
          text(this, tx + teamW / 2, ry + rh / 2, TEAM_NAMES[setup.slots[i]!.team] ?? '', 14, TEAM_CSS[setup.slots[i]!.team] ?? CSS.ink, { title: true }).setOrigin(0.5);
        }
      }
    }

    // ---- Rules ----
    const rx = x0 + wS + gap;
    panel(rx, wR, host ? 'RULES' : "THE HOST'S RULES", UI.cyan);
    const rw = wR - 24;
    const rrh = Math.min(46, (ph - 60) / 7 - 6);
    const st = rrh + 6;
    let y = py + 46;
    const row = (label: string, values: readonly string[], index: number, set: (i: number) => void, id: string) => {
      if (host) {
        const s = selector(this, rx + 12, y, rw, rrh, label, values, index, (i) => {
          set(i);
          push();
        }, { id, valueW: rw * 0.55 });
        firstNav ??= s;
      } else {
        text(this, rx + 22, y + rrh / 2, label, 15, CSS.dim, { title: true }).setOrigin(0, 0.5);
        text(this, rx + wR - 22, y + rrh / 2, values[index] ?? '', 15, CSS.ink, { title: true }).setOrigin(1, 0.5);
      }
      y += st;
    };
    row('ARENA', ARENA_TYPES.map(arenaName), ARENA_TYPES.indexOf(setup.arena), (i) => (setup.arena = ARENA_TYPES[i] as ArenaType), 'arena');
    row('HAZARDS', ['CLASSIC', 'ESCALATING'], HAZARDS.indexOf(setup.hazards), (i) => (setup.hazards = HAZARDS[i]!), 'hazards');
    row('ROUNDS', FIRST_TO.map(roundsName), FIRST_TO.indexOf(setup.firstTo), (i) => (setup.firstTo = FIRST_TO[i]!), 'rounds');
    row('SUDDEN DEATH', ['OFF', `FROM ${timeName(SUDDEN_DEATH_AT)}`], setup.suddenDeath ? 1 : 0, (i) => (setup.suddenDeath = i === 1), 'sudden');
    row('TEAMS', ['FREE FOR ALL', 'TEAMS'], setup.teams ? 1 : 0, (i) => {
      setup.teams = i === 1;
      // The seats get (or lose) their team column.
      this.time.delayedCall(0, () => this.scene.restart(this.data0));
    }, 'teams');
    if (host) {
      slider(this, rx + 12, y, rw, rrh, 'POWER-UPS', setup.powerups, (v) => (setup.powerups = v), { id: 'powerups', onRelease: push, accent: UI.gold });
      y += st;
      slider(this, rx + 12, y, rw, rrh, 'SPECIALS', setup.specials, (v) => (setup.specials = v), { id: 'specials', onRelease: push, accent: UI.magenta });
    } else {
      row('POWER-UPS', [`${Math.round(setup.powerups * 100)}%`], 0, () => {}, 'powerups');
      row('SPECIALS', [`${Math.round(setup.specials * 100)}%`], 0, () => {}, 'specials');
    }

    // ---- Start ----
    const problem = battleProblem(eff);
    const by = Math.min(height - 34, py + ph + 64);
    const bots = eff.slots.filter((s) => s.kind === 'bot').length;
    const line = info.playing
      ? 'A match is on: you play in the next one.'
      : problem ?? `${members} ${members === 1 ? 'player' : 'players'}${bots ? ` and ${bots} ${bots === 1 ? 'bot' : 'bots'}` : ''}  ·  ${roundsName(setup.firstTo).toLowerCase()}`;
    // Steam: invite friends (Steam's own invite window), whoever you are in the lobby.
    const steam = !!c.steam;
    if (steam) button(this, width - 150, by, 220, 50, 'INVITE FRIENDS', () => c.steam?.invite(), { navId: 'invite', size: 16 });
    if (info.quick && !info.playing) {
      // Quick Match: it starts by itself (owner: bots fill the empty seats after a while; WAIT LONGER for people).
      if (host) {
        this.quickText = text(this, width / 2, py + ph + 18, this.quickLine(), 15, CSS.gold).setOrigin(0.5);
        const now = button(this, width / 2 - 160, by, 280, 54, 'START NOW', () => this.startQuick(), { navId: 'start' });
        button(this, width / 2 + 150, by, 260, 54, 'WAIT LONGER', () => {
          this.data0.quickLeft = (this.data0.quickLeft ?? 0) + QUICK_MORE;
          this.quickText?.setText(this.quickLine());
        }, { navId: 'wait' });
        layer.initial(now.nav);
      } else text(this, width / 2, py + ph + 18, 'Starting soon: bots fill the empty seats.', 15, CSS.dim).setOrigin(0.5);
      return;
    }
    text(this, width / 2, py + ph + 18, host ? line : info.playing ? line : `${line}  ·  waiting for the host to start`, 15, problem ? CSS.red : CSS.dim).setOrigin(0.5);
    if (host) {
      const start = button(this, width / 2, by, 300, 54, 'START BATTLE', () => {
        if (battleProblem(onlineSlots(l.info!.setup, l.info!.members.length))) return;
        c.sfx('uiClick');
        l.start();
      }, { navId: 'start' });
      start.setEnabled(!problem && !info.playing);
      layer.initial(problem ? firstNav?.nav ?? null : start.nav);
    } else if (firstNav) layer.initial(firstNav.nav);
  }
}
