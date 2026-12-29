// Online Battle and Survival (owner: Steam lobbies; friends join from the friends list, by invite, or with a lobby code; random
// players through Quick Match). Host a lobby or join one with its code; the host sets the rules and fills the empty
// seats with bots, and START takes everyone into the match. Without Steam (a browser, testing) the same lobby runs
// between windows of this PC: two tabs of the game can play each other, over a pretend network if asked for.
import Phaser from 'phaser';
import {
  ARENA_TYPES, type ArenaType, type BattleSetup, battleProblem, BOT_LEVELS, FIRST_TO, HAZARDS, SUDDEN_DEATH_AT, TEAM_COUNT,
} from '../../core/modes';
import { wornSuit } from '../../core/skins';
import { SURVIVAL_DIFFICULTIES } from '../../core/survivalRules';
import { buildId } from '../../net/build';
import { linkFromQuery, LocalTransport } from '../../net/local';
import { Lobby, lobbyMax, type LobbyOptions, type OnlineMode, RANKED_MAX } from '../../net/lobby';
import { NetHub } from '../../net/online';
import { DevRating, myStandings, type Standings } from '../../net/ranked';
import { PLACING_GAMES, RATING_START, searchSpan, tierOf } from '../../net/rating';
import type { LobbySpec } from '../../platform/bridge';
import { CADET_COLORS } from '../art/cadet';
import { CSS, UI } from '../config';
import { chatUi } from '../chat';
import { NavLayer } from '../nav';
import { header } from '../screens';
import { ctx } from '../services';
import { type Button, button, dimmer, drawPanel, menuBackdrop, text } from '../ui';
import { type Row, selector, slider } from '../widgets';
import { roundsName, TEAM_CSS, TEAM_NAMES, timeName } from './BattleSetupScene';
import type { PlayData } from './PlayScene';
import { arenaName } from './SurvivalSetupScene';

export interface OnlineData {
  /** Which mode's online play this is (Battle when not given; in a lobby, the lobby's own). */
  mode?: OnlineMode;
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
  /** Ranked: look for another match at once (from a match's end). */
  again?: boolean;
  /** Ranked: looking for a match since then (performance.now()). */
  rankedSince?: number;
}

/** Ranked: alone in our own lobby, we keep looking for others' this often (ms). */
const RANKED_LOOK = 8000;
/** Ranked in windows of this PC (testing): they all meet in one lobby; nobody answering in it by then, we host it. */
const LOCAL_RANKED: Readonly<Record<OnlineMode, string>> = { battle: 'RANKEDB', survival: 'RANKEDS' };
const LOCAL_WAIT = 1500;

/** This player's ratings as last heard, so the screen shows them at once while it asks again. */
let standings: Standings | 'closed' | 'offline' | null = null;
/** This window's id between windows of one PC. */
const localId = `local-${Math.random().toString(36).slice(2, 10)}`;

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
  taken: "Couldn't find a free lobby code just now: try again.",
  'no-steam': 'Steam is not running.',
  ranked: 'They are playing ranked, which is only against random players.',
};

/** What online Survival's lobby says beside its rules. */
const SURVIVAL_NOTES = [
  'One run, up to 4 cadets: it ends when nobody is left up.',
  'Stay by a cadet who is down for 5 seconds to bring it back.',
  'Friends can drop into a run that is on.',
];

/** Letters and digits that can't be mistaken for one another (no O and 0, no I and 1). */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LEN = 6;
/** Tries at a lobby code nobody else's lobby has (Steam says when one is taken). */
const CODE_TRIES = 6;
/** Asking to be let into the match that's on, again this often until the host's game comes (ms). */
const JOIN_AGAIN = 3000;

/** A random lobby code (Steam makes sure no other open lobby has it: electron/steamNet.cts). */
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
  /** The mode chosen in the menu, kept as the screen rebuilds itself. */
  private mode: OnlineMode = 'battle';
  private shownStatus = '';
  private pingTexts = new Map<string, Phaser.GameObjects.Text>();
  /** When we last asked to be let into the match that's on. */
  private askedAt = -Infinity;
  /** Ranked: when we last looked for another lobby, and whether an answer is on its way. */
  private lookedAt = 0;
  private looking = false;

  constructor() {
    super(OnlineScene.KEY);
  }

  init(data: OnlineData): void {
    this.data0 = data ?? {};
    if (data?.mode) this.mode = data.mode;
    this.pingTexts = new Map();
  }

  create(): void {
    const c = ctx();
    c.music('musicMenu');
    const rebuild = () => this.scene.restart(this.data0);
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    menuBackdrop(this);
    // Testing without Steam: the rating server on this PC, if asked for.
    const dev = new URLSearchParams(location.search).get('rating');
    if (dev && c.debug && !c.rating) c.rating = new DevRating(dev, localId);
    this.looking = false;
    if (this.data0.busy) {
      this.busyView(this.data0.busy);
      return;
    }
    if (this.data0.joinLobby && !c.net) {
      this.steamJoin(this.data0.joinLobby);
      return;
    }
    const hub = c.net;
    if (hub?.lobby.info) this.mode = hub.lobby.info.mode;
    if (hub && hub.lobby.status !== 'left') {
      // A match on: straight to it (back from a menu, or it started or let us in while this screen was coming up).
      if (hub.match && !hub.match.over && !hub.match.session.ended) {
        this.scene.start('Play', { level: 1, online: true } satisfies PlayData);
        return;
      }
      hub.onMatch = (m) => {
        // A ranked match takes nobody else in: no search needs to find it.
        if (m.ranked) c.steam?.setOpen(false);
        this.scene.start('Play', { level: 1, online: true } satisfies PlayData);
      };
      this.lobbyView(hub);
      return;
    }
    if (this.data0.again) {
      const asked: OnlineData = {};
      this.data0 = asked;
      // The new rating first: the search goes by it.
      void myStandings(c.rating).then((r) => {
        standings = r;
        // Gone back meanwhile.
        if (this.data0 !== asked || !this.scene.isActive()) return;
        if (typeof r === 'object') this.findRanked();
        else this.scene.restart({});
      });
      this.busyView('FINDING A RANKED MATCH...');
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
    if (l.info?.ranked || this.data0.rankedSince !== undefined) {
      if (this.rankedTick(hub)) return;
    }
    // Quick Match, hosting: it starts by itself once the wait is over, with at least one other player.
    if (l.isHost && l.info?.quick && !l.info.ranked && !l.info.playing && this.data0.quickLeft !== undefined) {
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
    if (l.status === 'refused' && this.data0.rankedSince !== undefined) {
      // It started (or filled up) just before we got there: on with the search.
      const since = this.data0.rankedSince;
      hub.close();
      ctx().net = null;
      // Our own lobby first, or we might be sent to the same one again and again; the search goes on from there.
      if (ctx().steam) this.findRanked(since, false);
      else this.localRanked(true, since);
      return;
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
    // A match on that we're not in: someone new goes straight in (owner, 2026-12-18: nobody waits a match out); one
    // who left it can go back in with JOIN THE MATCH. Asked again now and then until the host's game comes.
    if (l.status === 'in' && l.info?.playing && !l.info.ranked && !hub.match && !l.isHost) {
      const t = performance.now();
      if (!hub.joining && !hub.leftMatch) this.joinMatch(hub);
      else if (hub.joining && t - this.askedAt > JOIN_AGAIN) this.joinMatch(hub);
    } else if (hub.joining && !l.info?.playing) hub.joining = false;
    // Anything shown changed (the host's own edits note the new state themselves: no redraw under the cursor).
    const status = this.statusKey(hub);
    if (status !== this.shownStatus && this.shownStatus !== '') {
      this.scene.restart(this.data0);
      return;
    }
    // Pings change all the time: written in place (and who can't be heard just now).
    for (const [id, t] of this.pingTexts) {
      const p = l.pings.get(id);
      if (l.quiet(id)) t.setText('CONNECTION LOST').setColor(CSS.red);
      else t.setText(p === undefined ? '' : `${Math.round(p)} MS`).setColor(p === undefined ? CSS.mute : p > 200 ? CSS.red : p > 110 ? CSS.gold : CSS.lime);
    }
  }

  /** What the lobby screen shows, in a word: it is drawn again when this changes. */
  private statusKey(hub: NetHub): string {
    const l = hub.lobby;
    return `${l.status}:${l.info?.rev ?? -1}:${l.info?.host ?? ''}|${l.info?.playing ?? false}:${!!hub.match}:${hub.joining}:${hub.leftMatch}:${l.info?.members.filter((m) => chatUi().isMuted(m.id)).length ?? 0}`;
  }

  private joinMatch(hub: NetHub): void {
    this.askedAt = performance.now();
    hub.joinMatch();
  }

  private back(): void {
    // A search on its way finds nobody waiting for it.
    this.data0 = {};
    const hub = ctx().net;
    if (hub) {
      hub.close();
      ctx().net = null;
    }
    this.scene.start('Menu', { menu: this.mode });
  }

  private get title(): string {
    return this.mode === 'survival' ? 'ONLINE SURVIVAL' : 'ONLINE BATTLE';
  }

  /** Hosting: the rules a new lobby starts with (the ones saved for this mode). */
  private hostRules(): Partial<LobbyOptions> {
    const m = ctx().progress.modes;
    return this.mode === 'survival' ? { rules: m.survival } : { setup: m.battle };
  }

  private quickText: Phaser.GameObjects.Text | null = null;

  private quickLine(): string {
    const left = Math.max(0, Math.ceil(this.data0.quickLeft ?? 0));
    const n = ctx().net?.lobby.info?.members.length ?? 1;
    return n > 1 ? `STARTS IN 0:${String(left).padStart(2, '0')}${this.mode === 'survival' ? '' : '  ·  BOTS FILL THE EMPTY SEATS'}` : `LOOKING FOR PLAYERS...  0:${String(left).padStart(2, '0')}`;
  }

  /** Quick Match: bots in the empty seats up to four, then START. */
  private startQuick(): void {
    const l = ctx().net?.lobby;
    if (!l?.isHost || !l.info) return;
    // Survival has no bots: whoever is in goes.
    if (l.info.mode === 'survival') {
      l.start();
      return;
    }
    const setup = structuredClone(l.info.setup);
    setup.slots = setup.slots.map((x, i) => (i < l.info!.members.length ? x : { ...x, kind: i < QUICK_SEATS ? 'bot' : 'empty', bot: 'normal' }));
    l.setSetup(setup);
    l.start();
  }

  /** Something on Steam's side under way (a lobby made, searched for, joined). */
  private busyView(what: string): void {
    header(this, this.title, () => this.back(), 'STEAM');
    const { width, height } = this.scale;
    const t = text(this, width / 2, height / 2, what, 22, CSS.dim, { title: true }).setOrigin(0.5);
    this.tweens.add({ targets: t, alpha: 0.4, duration: 700, yoyo: true, repeat: -1 });
    new NavLayer(this, { back: () => this.back() });
  }

  /** A hub over a Steam lobby just made or joined. */
  private steamHub(r: Awaited<ReturnType<NonNullable<ReturnType<typeof ctx>['steam']>['host']>>, hosting: boolean, quick = false, ranked: OnlineData | null = null): void {
    const c = ctx();
    // Gone back to the menu while Steam was at it.
    if (!this.scene.isActive()) {
      r.transport?.close();
      return;
    }
    if (!r.transport || !r.join.ok) {
      this.scene.restart({ note: JOIN_ERRORS[r.join.error ?? 'failed'] ?? JOIN_ERRORS.failed } satisfies OnlineData);
      return;
    }
    const now = () => performance.now();
    const me = { name: c.services.platform.steam().name ?? 'CADET', suit: wornSuit(c.progress), ...(ranked ? { rating: this.rating } : {}) };
    const lobby = new Lobby({
      transport: r.transport, me, build: buildId(), code: r.join.code ?? '', now,
      ...(hosting ? { ...this.hostRules(), quick, ranked: !!ranked } : {}),
    });
    const hub = new NetHub(r.transport, lobby, now);
    hub.rating = c.rating;
    hub.keepAlive();
    c.net = hub;
    this.scene.restart({ ...(ranked ? { rankedSince: ranked.rankedSince } : quick && hosting ? { quickLeft: QUICK_WAIT } : {}) } satisfies OnlineData);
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
    void link.quick(buildId(), { mode: this.mode }).then(async (found) => {
      if (found) {
        const r = await link.joinLobby(found, buildId());
        if (r.join.ok) {
          this.steamHub(r, false);
          return;
        }
      }
      this.steamHub(await this.hostSteam(true), true, true);
    });
  }

  // ---- Ranked (owner, 2026-12-29) ----

  private get rating(): number {
    return typeof standings === 'object' && standings ? standings[this.mode].rating : RATING_START;
  }

  private rankedSpec(since: number): LobbySpec {
    const span = searchSpan((performance.now() - since) / 1000);
    return { mode: this.mode, quick: true, ranked: { rating: this.rating, span: Number.isFinite(span) ? span : null } };
  }

  /**
   * RANKED: a lobby with someone near our rating, or our own for others to find while we keep looking; the search
   * loosens the longer it takes (owner), so everyone gets to play.
   */
  private findRanked(since = performance.now(), look = true): void {
    const link = ctx().steam;
    if (!link) {
      this.localRanked(false, since);
      return;
    }
    // Ours from now on, not from the next frame: Steam may answer before the screen has started over.
    this.data0 = { busy: 'FINDING A RANKED MATCH...', rankedSince: since };
    this.lookedAt = performance.now();
    this.scene.restart(this.data0);
    void (look ? link.quick(buildId(), this.rankedSpec(since)) : Promise.resolve(null)).then(async (found) => {
      if (this.data0.rankedSince !== since) return;
      if (found) {
        const r = await link.joinLobby(found, buildId(), true);
        if (this.data0.rankedSince !== since) {
          r.transport?.close();
          return;
        }
        if (r.join.ok) {
          this.steamHub(r, false, true, { rankedSince: since });
          return;
        }
      }
      const r = await this.hostSteam(true, this.rankedSpec(since));
      if (this.data0.rankedSince === since) this.steamHub(r, true, true, { rankedSince: since });
      else r.transport?.close();
    });
  }

  /** Ranked between windows of this PC (testing): into the one ranked lobby, or hosting it if nobody does. */
  private localRanked(hosting: boolean, since: number): void {
    const c = ctx();
    c.net?.close();
    const transport = new LocalTransport(LOCAL_RANKED[this.mode], localId, linkFromQuery(location.search));
    const now = () => performance.now();
    const me = { name: localName(), suit: wornSuit(c.progress), rating: this.rating };
    const lobby = new Lobby({ transport, me, build: buildId(), code: LOCAL_RANKED[this.mode], now, ...(hosting ? { ...this.hostRules(), quick: true, ranked: true } : {}) });
    const hub = new NetHub(transport, lobby, now);
    hub.rating = c.rating;
    hub.keepAlive();
    window.addEventListener('pagehide', () => hub.close(), { once: true });
    c.net = hub;
    this.scene.restart({ rankedSince: since } satisfies OnlineData);
  }

  /** Every frame of the ranked lobby: the search going on, and the start. True: the screen is starting over. */
  private rankedTick(hub: NetHub): boolean {
    const l = hub.lobby;
    const since = (this.data0.rankedSince ??= performance.now());
    const t = performance.now();
    if (!ctx().steam && l.status === 'joining' && t - since > LOCAL_WAIT) {
      this.localRanked(true, since);
      return true;
    }
    const n = l.info?.members.length ?? 1;
    this.rankedText?.setText(this.rankedLine(hub));
    // Still alone in our own lobby: someone nearer, or older ones we take by now?
    const link = ctx().steam;
    if (link && l.isHost && n === 1 && !this.looking && t - this.lookedAt > RANKED_LOOK) {
      this.looking = true;
      this.lookedAt = t;
      void link.quick(buildId(), this.rankedSpec(since)).then(async (found) => {
        this.looking = false;
        // Someone came meanwhile, or we left.
        if (!found || ctx().net !== hub || (l.info?.members.length ?? 0) !== 1) return;
        const r = await link.joinLobby(found, buildId(), true);
        hub.close();
        ctx().net = null;
        if (r.join.ok) this.steamHub(r, false, true, { rankedSince: since });
        else this.findRanked(since);
      });
    }
    return false;
  }

  private rankedText: Phaser.GameObjects.Text | null = null;
  private rankedLine(hub: NetHub): string {
    const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const at = hub.lobby.startAt;
    if (at !== null) return `STARTS IN ${clock(Math.max(0, Math.ceil((at - performance.now()) / 1000)))}`;
    const waited = (performance.now() - (this.data0.rankedSince ?? performance.now())) / 1000;
    const span = searchSpan(waited);
    return `LOOKING FOR PLAYERS...  ${clock(waited)}   ·   ${Number.isFinite(span) ? `NOVA RATING ${Math.max(0, this.rating - span)} TO ${this.rating + span}` : 'ANY NOVA RATING'}`;
  }

  /** The ranked lobby: who is in, with their ratings; it starts by itself. */
  private rankedView(hub: NetHub, layer: NavLayer, back: () => void): void {
    const { width, height } = this.scale;
    const l = hub.lobby;
    const members = l.info?.members ?? [];
    const survival = this.mode === 'survival';
    const top = header(this, `RANKED ${survival ? 'SURVIVAL' : 'BATTLE'}`, back, survival ? '2 TO 4 CADETS, ONE RUN: YOUR TEAM AGAINST ITS RATING' : '2 TO 4 PLAYERS, NO BOTS, FIRST TO 3 ROUNDS');
    const pw = Math.min(640, width - 40);
    const rh = 58;
    const ph = 108 + RANKED_MAX * rh;
    const px = (width - pw) / 2;
    const py = top + Math.max(6, (height - top - ph - 170) / 2);
    const g = this.add.graphics();
    drawPanel(g, px, py, pw, ph, UI.gold, 20, UI.panel, 0.94);
    for (let i = 0; i < RANKED_MAX; i++) {
      const y = py + 20 + (i + 0.5) * rh;
      const m = members[i];
      if (!m) {
        text(this, px + 30, y, 'WAITING FOR A PLAYER...', 16, CSS.mute).setOrigin(0, 0.5);
        continue;
      }
      const plate = CADET_COLORS[m.suit ?? i]?.plate ?? [255, 255, 255];
      const name = text(this, px + 30, y, m.name, 20, `rgb(${plate[0]},${plate[1]},${plate[2]})`, { title: true }).setOrigin(0, 0.5);
      if (m.id === l.self) text(this, name.x + name.width + 12, y, 'YOU', 13, CSS.dim).setOrigin(0, 0.5);
      if (m.rating !== undefined) {
        const tier = tierOf(m.rating);
        text(this, px + pw - 30, y, `${m.rating}`, 22, CSS.ink, { title: true }).setOrigin(1, 0.5);
        text(this, px + pw - 100, y, tier.name, 15, tier.color, { title: true }).setOrigin(1, 0.5);
      }
      if (m.id !== l.self) {
        this.pingTexts.set(m.id, text(this, px + pw - 290, y, '', 13, CSS.mute).setOrigin(1, 0.5));
        button(this, px + pw - 245, y, 76, 34, chatUi().isMuted(m.id) ? 'MUTED' : 'MUTE', () => chatUi().toggleMute(m.id, m.name), { navId: `mute${m.id}`, size: 12 });
      }
    }
    this.rankedText = text(this, width / 2, py + ph - 62, this.rankedLine(hub), 19, CSS.gold, { title: true }).setOrigin(0.5);
    text(this, width / 2, py + ph - 30, 'Leaving once it has started is last place; a dropped connection has 60 seconds to come back.', 13, CSS.dim, {
      style: { align: 'center', wordWrap: { width: pw - 40 } },
    }).setOrigin(0.5);
    const stop = button(this, width / 2, py + ph + 46, 240, 50, 'STOP LOOKING', back, { navId: 'stop', size: 17 });
    layer.initial(stop.nav);
  }

  /** A new Steam lobby with a code of its own (another lobby has it: a new code). */
  private async hostSteam(quick: boolean, spec: LobbySpec = { mode: this.mode, quick }): Promise<Awaited<ReturnType<NonNullable<ReturnType<typeof ctx>['steam']>['host']>>> {
    const link = ctx().steam!;
    let r = await link.host(newCode(), buildId(), spec);
    for (let k = 1; k < CODE_TRIES && r.join.error === 'taken'; k++) r = await link.host(newCode(), buildId(), spec);
    return r;
  }

  // ---- First screen: host or join ----

  private homeView(): void {
    const way = onlineWay();
    const back = () => this.back();
    const layer = new NavLayer(this, { back });
    const top = header(this, this.title, back, way === 'local' ? 'TEST ON THIS PC: OPEN THE GAME IN TWO WINDOWS' : 'STEAM');
    const { width, height } = this.scale;
    const steam = way === 'steam';
    if (way === 'none') {
      const g = this.add.graphics();
      drawPanel(g, (width - 620) / 2, top + 10, 620, 200, UI.cyan, 20, UI.panel, 0.92);
      text(this, width / 2, top + 90, 'Online play runs through Steam.', 22, CSS.ink, { title: true }).setOrigin(0.5);
      text(this, width / 2, top + 128, 'Start Bombernova from your Steam library to play online.', 16, CSS.dim).setOrigin(0.5);
      return;
    }
    // Random players: Ranked or Casual (owner, 2026-12-29); friends below, always casual.
    const gap = 20;
    const cw = Math.min(400, (width - 60 - gap) / 2);
    const ch = Math.min(290, height - top - 210);
    const cy = top + 8;
    const survival = this.mode === 'survival';
    const card = (k: number, title: string, accent: number, lines: string[]) => {
      const x = width / 2 + (k ? gap / 2 : -gap / 2 - cw);
      const g = this.add.graphics();
      drawPanel(g, x, cy, cw, ch, accent, 20, UI.panel, 0.94);
      text(this, x + cw / 2, cy + 32, title, 28, k ? CSS.cyan : CSS.gold, { title: true }).setOrigin(0.5);
      text(this, x + cw / 2, cy + ch - 116, lines.join('\n'), 14, CSS.dim, { style: { align: 'center', lineSpacing: 4, wordWrap: { width: cw - 40 } } }).setOrigin(0.5);
      return x + cw / 2;
    };
    const rx = card(0, 'RANKED', UI.gold, survival
      ? ['Random players near your rating, one run.', 'Your team is rated by its score.']
      : ['Random players near your rating, no bots.', 'Rated by where you finish.']);
    const cx = card(1, 'CASUAL', UI.cyan, survival
      ? ['Random players, nothing at stake.', 'Others can drop into the run.']
      : ['Random players, nothing at stake.', 'Bots fill the empty seats.']);
    const play = button(this, rx, cy + ch - 44, cw - 60, 54, 'PLAY RANKED', () => this.findRanked(), { navId: 'ranked' });
    const quick = button(this, cx, cy + ch - 44, cw - 60, 54, 'QUICK MATCH', () => this.quickMatch(), { navId: 'quick' });
    text(this, cx, cy + 92, steam ? 'JUST FOR FUN' : 'RUNS THROUGH STEAM', 16, CSS.mute, { title: true }).setOrigin(0.5);
    quick.setEnabled(steam);
    // Our rating here, or why there is none.
    const big = text(this, rx, cy + 86, '', 40, CSS.ink, { title: true }).setOrigin(0.5);
    const small = text(this, rx, cy + 122, '', 15, CSS.dim, { title: true }).setOrigin(0.5);
    const show = () => {
      if (!big.active) return;
      const st = standings;
      const ok = typeof st === 'object' && st !== null;
      play.setEnabled(ok);
      if (ok) {
        const mine = st[this.mode];
        const tier = tierOf(mine.rating);
        big.setText(`${mine.rating}`).setFontSize(40).setColor(CSS.ink);
        const left = PLACING_GAMES - mine.games;
        small.setText(`${tier.name}  ·  ${left > 0 ? `${left} PLACEMENT ${left === 1 ? 'GAME' : 'GAMES'} LEFT` : `${mine.games} GAMES`}`).setColor(tier.color);
        return;
      }
      big.setText(st === null ? '...' : st === 'closed' ? 'OPENS AT RELEASE' : 'NO ANSWER').setFontSize(26).setColor(CSS.dim);
      small.setText(st === 'offline' ? "THE RATING SERVER CAN'T BE REACHED JUST NOW" : '').setColor(CSS.red);
    };
    show();
    const ask = () => void myStandings(ctx().rating).then((r) => {
      standings = r;
      show();
    });
    ask();
    // Again a little later: a match just left may only be settled by then.
    this.time.delayedCall(4000, ask);
    // With friends.
    const fy = cy + ch + 34;
    text(this, width / 2, fy, steam ? 'WITH FRIENDS' : 'TESTING: HOST IN ONE WINDOW, JOIN WITH ITS CODE IN ANOTHER', 15, CSS.dim, { title: true }).setOrigin(0.5);
    const bw = Math.min(300, cw);
    const host = button(this, width / 2 - gap / 2 - bw / 2, fy + 46, bw, 54, 'HOST A LOBBY', () => this.host(), { navId: 'host' });
    button(this, width / 2 + gap / 2 + bw / 2, fy + 46, bw, 54, 'JOIN WITH A CODE', () => this.scene.restart({ entering: true } satisfies OnlineData), { navId: 'join' });
    if (this.data0.note) text(this, width / 2, fy + 98, this.data0.note, 15, CSS.red, { style: { align: 'center', wordWrap: { width: width - 80 } } }).setOrigin(0.5);
    layer.initial(steam ? quick.nav : host.nav);
  }

  private connect(code: string, hosting: boolean): void {
    const c = ctx();
    const link = c.steam;
    if (link) {
      this.scene.restart({ busy: hosting ? 'MAKING A LOBBY...' : 'LOOKING FOR THE LOBBY...' } satisfies OnlineData);
      void (hosting ? this.hostSteam(false) : link.join(code, buildId())).then((r) => this.steamHub(r, hosting));
      return;
    }
    const transport = new LocalTransport(code, `${localId}-${Math.random().toString(36).slice(2, 6)}`, linkFromQuery(location.search));
    const now = () => performance.now();
    const me = { name: localName(), suit: wornSuit(c.progress) };
    const lobby = new Lobby({ transport, me, build: buildId(), code, now, ...(hosting ? this.hostRules() : {}) });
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
    const hint = ['The 6 letters and digits your friend sees in their lobby.', 'Backspace corrects; Ctrl+V pastes a copied code.'].join('\n');
    text(this, width / 2, top + 250, hint, 14, CSS.dim, { style: { align: 'center' } }).setOrigin(0.5, 0);
    // Codes never have O, 0, I or 1 (they'd be mistaken for one another): typed or pasted, they mean Q and J.
    const fit = (ch: string): string => (CODE_CHARS.includes(ch) ? ch : ch === 'O' || ch === '0' ? 'Q' : ch === 'I' || ch === '1' ? 'J' : '');
    const kd = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') return;
      const k = e.key.toUpperCase();
      if (k === 'BACKSPACE') code = code.slice(0, -1);
      else if (k === 'ENTER') go();
      else if (k === 'ESCAPE') back();
      else if (k.length === 1 && fit(k) && code.length < CODE_LEN) code += fit(k);
      else return;
      e.preventDefault();
      draw();
    };
    const paste = (e: ClipboardEvent) => {
      const got = [...(e.clipboardData?.getData('text') ?? '').toUpperCase()].map(fit).join('');
      if (!got) return;
      e.preventDefault();
      code = got.slice(0, CODE_LEN);
      draw();
    };
    window.addEventListener('keydown', kd);
    window.addEventListener('paste', paste);
    this.events.once('shutdown', () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('paste', paste);
    });
    layer.initial(join.nav);
  }

  // ---- The lobby ----

  /**
   * The lobby code, big and clear at the top (owner, 2026-12-18: make it obvious for players), with COPY, and where
   * friends type it in. Returns its bottom edge and the COPY button.
   */
  private codeBanner(code: string, top: number): { bottom: number; copy: Button } {
    const { width, height } = this.scale;
    const compact = height < 640;
    const bh = compact ? 62 : 82;
    const bw = Math.min(780, width - 40);
    const bx = (width - bw) / 2;
    const g = this.add.graphics();
    drawPanel(g, bx, top, bw, bh, UI.gold, 16, UI.panel, 0.96);
    const mid = top + bh / 2;
    text(this, bx + 22, mid - (compact ? 10 : 13), 'LOBBY CODE', compact ? 15 : 18, CSS.gold, { title: true }).setOrigin(0, 0.5);
    text(this, bx + 22, mid + (compact ? 11 : 15), 'Friends type it in JOIN WITH A CODE', compact ? 11 : 13, CSS.dim).setOrigin(0, 0.5);
    const shown = text(this, bx + bw * 0.56, mid + 1, code.split('').join(' '), compact ? 36 : 50, CSS.ink, { title: true }).setOrigin(0.5);
    // A slow shimmer on it, so the eye goes there first.
    this.tweens.add({ targets: shown, alpha: 0.78, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const copy: Button = button(this, bx + bw - 86, mid, 140, compact ? 38 : 46, 'COPY', () => {
      const done = (ok: boolean) => {
        copy.setText(ok ? 'COPIED!' : 'COPY');
        if (ok) this.time.delayedCall(1600, () => copy.root.active && copy.setText('COPY'));
      };
      const cb = (navigator as Navigator & { clipboard?: Clipboard }).clipboard;
      if (!cb) return done(false);
      void cb.writeText(code).then(() => done(true), () => done(false));
    }, { navId: 'copy', size: 17 });
    return { bottom: top + bh, copy };
  }

  /** Starting with nobody else in: a word first (owner, 2026-12-18: the host starts once people have joined). */
  private confirmAlone(start: () => void): void {
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0).setDepth(200);
    cont.add(dimmer(this, 0.72));
    const pw = Math.min(560, width - 40);
    const ph = 230;
    const g = this.add.graphics();
    drawPanel(g, (width - pw) / 2, (height - ph) / 2, pw, ph, UI.gold, 20);
    cont.add(g);
    cont.add(text(this, width / 2, height / 2 - 72, 'NOBODY HAS JOINED YET', 26, CSS.gold, { title: true }).setOrigin(0.5));
    const why = (this.mode === 'survival'
      ? ['Start the run on your own?', 'Anyone who joins later drops in beside you.']
      : ['Start with just you and the bots?', "Anyone who joins later takes a bot's place from the next round."]).join('\n');
    cont.add(text(this, width / 2, height / 2 - 24, why, 15, CSS.dim, { style: { align: 'center', wordWrap: { width: pw - 50 } } }).setOrigin(0.5));
    const close = () => cont.destroy();
    const layer = NavLayer.modal(this, cont, { back: close });
    const wait = button(this, width / 2 - 125, height / 2 + 62, 220, 52, 'WAIT FOR PLAYERS', close, { size: 16 });
    const go = button(this, width / 2 + 125, height / 2 + 62, 220, 52, this.mode === 'survival' ? 'START ALONE' : 'START WITH BOTS', () => {
      close();
      start();
    }, { size: 16 });
    cont.add([wait.root, go.root]);
    // START was pressed on purpose (it's never where the keys land first): Enter again starts; Esc waits.
    layer.initial(go.nav);
  }

  private lobbyView(hub: NetHub): void {
    const c = ctx();
    const l = hub.lobby;
    const back = () => this.back();
    const layer = new NavLayer(this, { back });
    const { width, height } = this.scale;
    this.shownStatus = this.statusKey(hub);
    if (l.info?.ranked || this.data0.rankedSince !== undefined) {
      this.rankedView(hub, layer, back);
      return;
    }
    if (l.status === 'joining' || !l.info) {
      header(this, 'JOINING...', back, 'LOOKING FOR THE LOBBY');
      const t = text(this, width / 2, height / 2, 'Waiting for the host...', 22, CSS.dim, { title: true }).setOrigin(0.5);
      this.tweens.add({ targets: t, alpha: 0.4, duration: 700, yoyo: true, repeat: -1 });
      return;
    }
    const info = l.info;
    const host = l.isHost;
    const hostName = info.members.find((m) => m.id === info.host)?.name ?? 'THE HOST';
    // A Quick Match lobby's host (after a match too, or having just taken over as host) counts down to its start.
    if (host && info.quick && !info.playing && this.data0.quickLeft === undefined) this.data0.quickLeft = QUICK_WAIT;
    const head = header(this, info.quick ? 'QUICK MATCH' : this.title, back, info.quick
      ? `RANDOM PLAYERS ON STEAM${host ? '  ·  YOU ARE THE HOST' : ''}`
      : host ? 'YOU ARE THE HOST' : `${hostName}'S LOBBY`);
    const banner = this.codeBanner(info.code, head);
    const top = banner.bottom + 8;
    const setup = structuredClone(info.setup);
    const members = info.members.length;
    const eff = onlineSlots(setup, members);
    const survival = info.mode === 'survival';
    const rules = { ...info.rules };
    const seats = lobbyMax(info.mode);
    const push = () => {
      if (!host) return;
      if (survival) {
        l.setRules(rules);
        Object.assign(c.progress.modes.survival, rules);
        c.commit();
        return;
      }
      // The screen is drawn again from the new rules (the keys keep their place): START comes on once there's a
      // bot to play (owner, 2026-12-18: it stayed off).
      l.setSetup(setup);
      // The host keeps these rules for next time.
      c.progress.modes.battle = { ...structuredClone(setup), slots: c.progress.modes.battle.slots.map((s, i) => (i === 0 ? s : setup.slots[i] ?? s)) };
      c.commit();
    };

    const gap = 16;
    const avail = Math.min(1180, width - 50);
    const x0 = (width - avail) / 2;
    const wS = Math.round(avail * 0.52);
    const wR = avail - wS - gap;
    const ph = Math.min(430, height - top - 130);
    const py = top;
    const panel = (x: number, w: number, title: string, accent: number) => {
      const g = this.add.graphics();
      drawPanel(g, x, py, w, ph, accent, 18, UI.panel, 0.92);
      text(this, x + 18, py + 14, title, 15, CSS.cyan, { title: true });
    };

    // ---- Seats ----
    panel(x0, wS, `PLAYERS (${members} OF ${seats})`, UI.lime);
    const rh = Math.min(44, (ph - 56) / seats - 5);
    const sw = wS - 24;
    let firstNav: Row | null = null;
    for (let i = 0; i < seats; i++) {
      const ry = py + 46 + i * (rh + 5);
      const slot = eff.slots[i]!;
      const m = info.members[i];
      text(this, x0 + 22, ry + rh / 2, `${i + 1}`, 16, CSS.dim, { title: true }).setOrigin(0.5);
      const teamW = setup.teams && !survival ? Math.round(sw * 0.24) : 0;
      if (m) {
        const plate = CADET_COLORS[m.suit ?? i]?.plate ?? [255, 255, 255];
        const name = text(this, x0 + 44, ry + rh / 2, m.name, 18, `rgb(${plate[0]},${plate[1]},${plate[2]})`, { title: true }).setOrigin(0, 0.5);
        const tags = [m.id === info.host ? 'HOST' : '', m.id === l.self ? 'YOU' : ''].filter(Boolean).join(' · ');
        if (tags) text(this, name.x + name.width + 12, ry + rh / 2, tags, 13, CSS.dim).setOrigin(0, 0.5);
        if (m.id !== l.self) {
          this.pingTexts.set(m.id, text(this, x0 + wS - 24 - teamW - 8, ry + rh / 2, '', 13, CSS.mute).setOrigin(1, 0.5));
          // One press mutes them in the chat, another hears them again (owner, 2026-12-29).
          button(this, x0 + wS - 24 - teamW - 142, ry + rh / 2, 76, rh - 8, chatUi().isMuted(m.id) ? 'MUTED' : 'MUTE', () => chatUi().toggleMute(m.id, m.name), {
            navId: `mute${m.id}`, size: 12,
          });
        }
      } else if (survival) {
        text(this, x0 + 44, ry + rh / 2, 'OPEN', 16, CSS.mute).setOrigin(0, 0.5);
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
      if (teamW && eff.slots[i]!.kind !== 'empty') {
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
    if (survival) {
      row('ARENA', ARENA_TYPES.map(arenaName), ARENA_TYPES.indexOf(rules.arena), (i) => (rules.arena = ARENA_TYPES[i] as ArenaType), 'arena');
      row('HAZARDS', ['CLASSIC', 'ESCALATING'], HAZARDS.indexOf(rules.hazards), (i) => (rules.hazards = HAZARDS[i]!), 'hazards');
      row('DIFFICULTY', SURVIVAL_DIFFICULTIES.map((d) => d.toUpperCase()), SURVIVAL_DIFFICULTIES.indexOf(rules.difficulty), (i) => (rules.difficulty = SURVIVAL_DIFFICULTIES[i]!), 'difficulty');
      text(this, rx + 22, y + 12, SURVIVAL_NOTES.join('\n'), 14, CSS.dim, { style: { wordWrap: { width: rw - 20 }, lineSpacing: 6 } });
    } else {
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
    }

    // ---- Start ----
    const problem = survival ? null : battleProblem(eff);
    const by = Math.min(height - 34, py + ph + 62);
    const bots = eff.slots.filter((s) => s.kind === 'bot').length;
    const lineY = py + ph + 20;
    // Steam: invite friends (Steam's own invite window), whoever you are in the lobby.
    const steam = !!c.steam;
    if (steam) button(this, width - 150, by, 220, 50, 'INVITE FRIENDS', () => c.steam?.invite(), { navId: 'invite', size: 16 });
    const say = (s: string, color: string, pulse = false) => {
      const t = text(this, width / 2, lineY, s, 16, color, { title: true }).setOrigin(0.5);
      if (pulse) this.tweens.add({ targets: t, alpha: 0.45, duration: 750, yoyo: true, repeat: -1 });
      return t;
    };
    // A match is on, and we're not in it: in we go (someone new does at once), or JOIN THE MATCH (one who left it).
    if (info.playing && !hub.match) {
      if (hub.joining) say('JOINING THE GAME...', CSS.gold, true);
      else {
        say(survival ? 'A RUN IS ON: DROP IN BESIDE THEM' : 'A MATCH IS ON: JOIN IT AND PLAY FROM ITS NEXT ROUND', CSS.gold);
        const join = button(this, width / 2, by, 320, 54, survival ? 'JOIN THE RUN' : 'JOIN THE MATCH', () => {
          c.sfx('uiClick');
          this.joinMatch(hub);
          this.scene.restart(this.data0);
        }, { navId: 'joinMatch' });
        layer.initial(join.nav);
      }
      return;
    }
    if (info.quick && !info.playing) {
      // Quick Match: it starts by itself (owner: bots fill the empty seats after a while; WAIT LONGER for people).
      if (host) {
        this.quickText = text(this, width / 2, lineY, this.quickLine(), 15, CSS.gold).setOrigin(0.5);
        const now = button(this, width / 2 - 160, by, 280, 54, 'START NOW', () => this.startQuick(), { navId: 'start' });
        button(this, width / 2 + 150, by, 260, 54, 'WAIT LONGER', () => {
          this.data0.quickLeft = (this.data0.quickLeft ?? 0) + QUICK_MORE;
          this.quickText?.setText(this.quickLine());
        }, { navId: 'wait' });
        layer.initial(now.nav);
      } else say(survival ? 'STARTING SOON' : 'STARTING SOON: BOTS FILL THE EMPTY SEATS', CSS.dim);
      return;
    }
    if (!host) {
      // Waiting for the host (owner, 2026-12-18: people join, the host starts when everyone's in).
      say(`WAITING FOR ${hostName} TO START...`, CSS.dim, true);
      // Keys start on COPY (a stray press never leaves the lobby).
      layer.initial(banner.copy.nav);
      return;
    }
    const alone = members === 1;
    if (problem) say(alone ? 'WAITING FOR PLAYERS TO JOIN...  (OR ADD A BOT TO PLAY NOW)' : problem.toUpperCase(), alone ? CSS.gold : CSS.red, alone);
    else if (alone) say('WAITING FOR PLAYERS TO JOIN...', CSS.gold, true);
    else if (survival) say(`${members} PLAYERS  ·  START WHEN EVERYONE IS IN`, CSS.lime);
    else say(`${members} PLAYERS${bots ? ` AND ${bots} ${bots === 1 ? 'BOT' : 'BOTS'}` : ''}  ·  ${roundsName(setup.firstTo)}  ·  START WHEN EVERYONE IS IN`, CSS.lime);
    const go = () => {
      if (!survival && battleProblem(onlineSlots(l.info!.setup, l.info!.members.length))) return;
      c.sfx('uiClick');
      l.start();
    };
    // Never the button a key lands on first: a stray press must not start the match before anyone is in.
    const start = button(this, width / 2, by, 300, 54, survival ? 'START THE RUN' : 'START BATTLE', () => (l.info!.members.length === 1 ? this.confirmAlone(go) : go()), { navId: 'start' });
    start.setEnabled(!problem);
    layer.initial(firstNav?.nav ?? banner.copy.nav);
  }
}
