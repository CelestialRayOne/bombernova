// An online lobby (owner: friends join from the friends list, by invite, or with a lobby code): who is in, the host's
// Battle rules, and START. The same on Steam (whose lobby only says who is in) and between windows on one PC: the
// members talk over the transport, the host's word is the lobby, and when the host goes the next member is host.
import type { BattleSetup } from '../core/modes';
import { defaultBattle, MAX_COOP_PLAYERS, sanitizeModes } from '../core/modes';
import { SUIT_COUNT } from '../core/skins';
import { type LevelType, SPECIAL_TYPES } from '../core/types';
import { type BattleMatch, newMatch, newRun } from '../game/match';
import type { PeerId } from './session';
import { type NetRun, type SurvivalRules, survivalRules } from './survival';
import { ANYONE } from './local';
import type { Transport } from './transport';

/** Lobby messages (reliable, JSON). */
export const MSG_LOBBY = 3;
/** Battle's seats. */
export const LOBBY_MAX = 8;
/** What a lobby is for (owner, 2026-12-29: Survival online too, up to 4 cadets). */
export type OnlineMode = 'battle' | 'survival';
/** How many people a lobby holds. */
export const lobbyMax = (mode: OnlineMode, ranked = false): number => (ranked ? RANKED_MAX : mode === 'survival' ? MAX_COOP_PLAYERS : LOBBY_MAX);
/** Ranked (owner, 2026-12-29: random players, no bots): 2 to 4 of them, always by the same rules (choice). */
export const RANKED_MAX = 4;
/** With enough players for a match, others have this long to come too (choice); full, it starts at once (ms). */
export const RANKED_WAIT = 20_000;
export const RANKED_FULL = 3_000;
export const RANKED_MIN = 2;
export function rankedBattle(players: number): BattleSetup {
  const s = defaultBattle();
  return { ...s, arena: 'random', firstTo: 3, suddenDeath: true, slots: s.slots.map((x, i) => ({ ...x, kind: i < players ? 'player' : 'empty' })) };
}
export const RANKED_SURVIVAL: Readonly<SurvivalRules> = { arena: 'random', hazards: 'escalating', difficulty: 'normal' };
/**
 * A member silent this long has gone from the lobby (ms; pings keep everyone heard). Long (owner, 2026-12-18: a
 * frozen window or a dropped connection mustn't throw anyone out): Steam says at once when someone really leaves.
 * Never while a match is on for them (the match waits for them instead).
 */
const LOBBY_TIMEOUT = 45_000;
/** The host silent this long (no match on): the next member runs the lobby. */
const HOST_TIMEOUT = 6000;
const PING_EVERY = 1000;
const HELLO_EVERY = 1000;

export interface Member {
  id: PeerId;
  name: string;
  /** The suit they wear from Cosmetics (null: their seat's colour). */
  suit: number | null;
  /** Ranked: their Nova Rating, as their PC says it (to show; the server has the real one). */
  rating?: number;
}

export interface LobbyInfo {
  code: string;
  host: PeerId;
  /** Counts the hosts (the one who takes over from one gone starts the next): the newer one's word wins. */
  term: number;
  /** Everyone in, in the order they came, the host first: seats fill in this order, and hosts take over in it. */
  members: Member[];
  mode: OnlineMode;
  /** Survival: the host's rules. */
  rules: SurvivalRules;
  /** The host's Battle rules; slots past the members' are bots or empty, as the host sets them. */
  setup: BattleSetup;
  /** A match is on: whoever comes now joins it, and plays from its next round. */
  playing: boolean;
  /** Quick Match: random players; it starts by itself, bots in the empty seats (owner). */
  quick: boolean;
  /** Ranked: for Nova Rating, by the ranked rules. */
  ranked: boolean;
  rev: number;
}

/** What START gives every peer: the match (or the Survival run), who plays which seat, the order hosts go in, and everyone's name. */
export interface StartInfo {
  /** This match's own number: its messages carry it (protocol.ts forMatch). */
  id: number;
  match: BattleMatch | null;
  run: NetRun | null;
  seats: (PeerId | null)[];
  order: PeerId[];
  names: Record<PeerId, string>;
}

export type Refusal = 'version' | 'full';

type Msg =
  | { t: 'hello'; name: string; suit: number | null; rating?: number; build: string }
  /** A member asks the host to let them into the match that's on. */
  | { t: 'join' }
  | { t: 'info'; info: LobbyInfo }
  | { t: 'refuse'; why: Refusal }
  | { t: 'bye' }
  /** Chat, to everyone in the lobby (in a match too): checked and filtered by whoever shows it (chat.ts). */
  | { t: 'chat'; text: string }
  | { t: 'start'; start: StartInfo }
  | { t: 'ping'; at: number }
  | { t: 'pong'; at: number };

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

function encode(m: Msg): Uint8Array {
  const body = enc.encode(JSON.stringify(m));
  const out = new Uint8Array(body.length + 1);
  out[0] = MSG_LOBBY;
  out.set(body, 1);
  return out;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;
/** A name as shown: printable, at most 24 characters. */
export function cleanName(v: unknown): string {
  const s = typeof v === 'string' ? [...v].filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127).join('').trim().slice(0, 24) : '';
  return s || 'CADET';
}
const isSuit = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < SUIT_COUNT);
const LEVEL_TYPES: readonly string[] = ['regular', ...SPECIAL_TYPES];

/** A rating as its player gives it, to be shown (the server has the real one). */
const rated = (v: unknown): { rating?: number } => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 10000 ? { rating: Math.round(v) } : {});

function parseMember(v: unknown): Member | null {
  if (!isRec(v) || !isId(v.id) || !isSuit(v.suit)) return null;
  return { id: v.id, name: cleanName(v.name), suit: v.suit, ...rated(v.rating) };
}

function parseInfo(v: unknown): LobbyInfo | null {
  if (!isRec(v) || typeof v.code !== 'string' || v.code.length > 16 || !isId(v.host) || !Array.isArray(v.members) || v.members.length > LOBBY_MAX) return null;
  const members: Member[] = [];
  for (const m of v.members) {
    const x = parseMember(m);
    if (!x) return null;
    members.push(x);
  }
  if (!members.some((m) => m.id === v.host)) return null;
  // The rules go through the same checks a save does.
  const setup = sanitizeModes({ battle: v.setup }).battle;
  const mode: OnlineMode = v.mode === 'survival' ? 'survival' : 'battle';
  const ranked = v.ranked === true;
  if (members.length > lobbyMax(mode, ranked)) return null;
  const rules = survivalRules(sanitizeModes({ survival: v.rules }).survival);
  if (typeof v.rev !== 'number' || !Number.isFinite(v.rev)) return null;
  const term = typeof v.term === 'number' && Number.isInteger(v.term) && v.term >= 0 ? v.term : 0;
  return { code: v.code, host: v.host, term, members, mode, rules, setup, playing: v.playing === true, quick: v.quick === true, ranked, rev: v.rev };
}

function parseStart(v: unknown): StartInfo | null {
  if (!isRec(v) || !Array.isArray(v.seats) || v.seats.length > LOBBY_MAX || !Array.isArray(v.order) || !isRec(v.names)) return null;
  const seats = v.seats.map((s) => (s === null ? null : isId(s) ? s : undefined));
  if (seats.some((s) => s === undefined)) return null;
  if (typeof v.id !== 'number' || !Number.isInteger(v.id) || v.id < 0 || v.id > 0xffffffff) return null;
  if (!v.order.every(isId) || v.order.length > LOBBY_MAX) return null;
  const names: Record<PeerId, string> = {};
  for (const [k, n] of Object.entries(v.names)) if (isId(k)) names[k] = cleanName(n);
  const base = { id: v.id, seats: seats as (PeerId | null)[], order: v.order as PeerId[], names };
  if (isRec(v.run)) {
    const run = parseRun(v.run, seats.length);
    if (run && v.run.ranked === true) Object.assign(run, { ranked: true, setup: survivalRules(RANKED_SURVIVAL) });
    return run && seats.every((s) => s !== null) ? { match: null, run, ...base } : null;
  }
  const m = v.match;
  if (!isRec(m)) return null;
  const mseats = m.seats;
  if (!Array.isArray(mseats) || mseats.length !== seats.length) return null;
  const setup = sanitizeModes({ battle: m.setup }).battle;
  const okSeat = (s: unknown) => isRec(s) && typeof s.color === 'number' && typeof s.team === 'number' && (s.bot === null || s.bot === 'easy' || s.bot === 'normal' || s.bot === 'hard') && typeof s.label === 'string';
  if (!mseats.every(okSeat) || typeof m.round !== 'number' || typeof m.seed !== 'number' || !LEVEL_TYPES.includes(m.type as string)) return null;
  const match: BattleMatch = {
    setup, round: 1, wins: {}, type: m.type as LevelType, seed: m.seed >>> 0,
    seats: mseats.map((s) => {
      const r = s as Record<string, unknown>;
      const color = Math.floor(r.color as number);
      return { color: color >= 0 && color < SUIT_COUNT ? color : 0, team: Math.max(0, Math.min(3, Math.floor(r.team as number))), bot: r.bot as BattleMatch['seats'][number]['bot'], label: cleanName(r.label) };
    }),
  };
  if (m.ranked === true) {
    // By the ranked rules, whatever the host sent: people only.
    if (seats.some((x) => x === null) || seats.length < RANKED_MIN || seats.length > RANKED_MAX) return null;
    match.setup = sanitizeModes({ battle: rankedBattle(seats.length) }).battle;
    match.seats.forEach((x) => Object.assign(x, { bot: null, team: 0 }));
    match.ranked = true;
  }
  return { match, run: null, ...base };
}

/** A Survival run as START gives it: one cadet for each player. */
function parseRun(r: Record<string, unknown>, seats: number): NetRun | null {
  const list = r.seats;
  if (!Array.isArray(list) || list.length !== seats || seats < 1 || seats > MAX_COOP_PLAYERS) return null;
  if (!LEVEL_TYPES.includes(r.type as string) || typeof r.seed !== 'number' || !Number.isFinite(r.seed)) return null;
  const out: NetRun['seats'] = [];
  for (const s of list as unknown[]) {
    if (!isRec(s) || !isSuit(s.color) || s.color === null) return null;
    out.push({ color: s.color, label: cleanName(s.label) });
  }
  return { setup: survivalRules(sanitizeModes({ survival: r.setup }).survival), type: r.type as LevelType, seed: r.seed >>> 0, seats: out };
}

function parse(buf: Uint8Array): Msg | null {
  if (buf.length < 2 || buf[0] !== MSG_LOBBY) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(dec.decode(buf.subarray(1)));
  } catch {
    return null;
  }
  if (!isRec(raw)) return null;
  switch (raw.t) {
    case 'hello':
      return isSuit(raw.suit) && typeof raw.build === 'string' && raw.build.length < 100 ? { t: 'hello', name: cleanName(raw.name), suit: raw.suit, ...rated(raw.rating), build: raw.build } : null;
    case 'info': {
      const info = parseInfo(raw.info);
      return info ? { t: 'info', info } : null;
    }
    case 'refuse':
      return raw.why === 'version' || raw.why === 'full' ? { t: 'refuse', why: raw.why } : null;
    case 'bye':
      return { t: 'bye' };
    case 'join':
      return { t: 'join' };
    case 'chat':
      return typeof raw.text === 'string' && raw.text.length <= 1000 ? { t: 'chat', text: raw.text } : null;
    case 'start': {
      const start = parseStart(raw.start);
      return start ? { t: 'start', start } : null;
    }
    case 'ping':
    case 'pong':
      return typeof raw.at === 'number' && Number.isFinite(raw.at) ? { t: raw.t, at: raw.at } : null;
    default:
      return null;
  }
}

export interface LobbyOptions {
  transport: Transport;
  me: { name: string; suit: number | null; rating?: number };
  build: string;
  code: string;
  now: () => number;
  /** Hosting: the rules to start with (the host's saved Battle setup, or Survival's). */
  setup?: BattleSetup;
  rules?: SurvivalRules;
  /** Hosting a Quick Match lobby. */
  quick?: boolean;
  /** Hosting a ranked one. */
  ranked?: boolean;
  /** Joining: the host if known (Steam's lobby owner); otherwise asked of everyone on the channel. */
  host?: PeerId;
}

export class Lobby {
  readonly self: PeerId;
  info: LobbyInfo | null = null;
  /** Joining: waiting for the host's word; refused: why. */
  status: 'joining' | 'in' | 'refused' | 'left' = 'joining';
  refusal: Refusal | null = null;
  /** Round trip to each member (ms), for the lobby's list and the input delay. */
  readonly pings = new Map<PeerId, number>();
  /** The host started a match (every member, the host included). */
  onStart?: (s: StartInfo) => void;
  /** The host: a member asks to be let into the match that's on. */
  onJoinAsk?: (id: PeerId, who: Member) => void;
  /** A member said goodbye (left on purpose). */
  onBye?: (id: PeerId) => void;
  /** A member said something in the chat. */
  onChat?: (id: PeerId, text: string) => void;
  /** Whether this PC is in the match that's on (its members aren't timed out by the lobby: the match waits). */
  inMatch?: (id: PeerId) => boolean;
  private readonly t: Transport;
  private readonly me: { name: string; suit: number | null; rating?: number };
  private readonly build: string;
  private readonly now: () => number;
  /** Ranked: when it starts by itself, once there are enough players (null: not yet). */
  startAt: number | null = null;
  private heard = new Map<PeerId, number>();
  private lastPing = -Infinity;
  private lastHello = -Infinity;
  private hostHint: PeerId | null;

  constructor(o: LobbyOptions) {
    this.t = o.transport;
    this.self = o.transport.self;
    this.me = { name: cleanName(o.me.name), suit: o.me.suit, ...rated(o.me.rating) };
    this.build = o.build;
    this.now = o.now;
    this.hostHint = o.host ?? null;
    if (o.setup || o.rules) {
      this.info = {
        code: o.code, host: this.self, term: 0, members: [{ id: this.self, ...this.me }], mode: o.rules ? 'survival' : 'battle',
        rules: survivalRules(o.rules ?? sanitizeModes({}).survival), setup: structuredClone(o.setup ?? defaultBattle()), playing: false, quick: !!o.quick, ranked: !!o.ranked, rev: 1,
      };
      this.status = 'in';
    }
  }

  get isHost(): boolean {
    return this.info?.host === this.self;
  }

  /** A lobby message from a peer (the hub routes them here). */
  receive(from: PeerId, data: Uint8Array): void {
    if (this.status === 'left') return;
    const m = parse(data);
    if (!m) return;
    this.heard.set(from, this.now());
    switch (m.t) {
      case 'hello':
        if (this.isHost) this.welcome(from, m);
        return;
      case 'info': {
        // Only a host's own word about its lobby: while joining, the host we asked (or the first to answer us);
        // once in, our host's next word, or a newer host's (one who took over from a host gone quiet or gone).
        if (m.info.host !== from) return;
        const mine = this.info;
        if (this.status === 'joining' && this.hostHint !== null && from !== this.hostHint && !(mine && m.info.term > mine.term)) return;
        if (mine && this.status !== 'joining') {
          // Only someone in our lobby can be its host (one who took over from a host gone).
          if (!mine.members.some((x) => x.id === from) || m.info.term < mine.term) return;
          if (m.info.term === mine.term && from !== mine.host) {
            // Two took over at once: the one who came first is host.
            const order = mine.members.map((x) => x.id);
            if (order.indexOf(from) > order.indexOf(mine.host) && order.indexOf(mine.host) >= 0) return;
          }
          if (m.info.term === mine.term && from === mine.host && m.info.rev < mine.rev) return;
        }
        if (!m.info.members.some((x) => x.id === this.self)) {
          // Not in it (any more: the host lost us for a while): ask to come back in, as we came.
          if (this.status === 'in') {
            this.status = 'joining';
            this.hostHint = from;
            this.lastHello = -Infinity;
          }
          return;
        }
        this.info = m.info;
        this.status = 'in';
        return;
      }
      case 'join':
        if (this.isHost && this.info!.members.some((x) => x.id === from)) this.onJoinAsk?.(from, this.info!.members.find((x) => x.id === from)!);
        return;
      case 'refuse':
        if (this.status === 'joining') {
          this.status = 'refused';
          this.refusal = m.why;
        }
        return;
      case 'bye':
        this.gone(from);
        this.onBye?.(from);
        return;
      case 'chat':
        if (this.status === 'in' && this.info?.members.some((x) => x.id === from)) this.onChat?.(from, m.text);
        return;
      case 'start':
        if (this.info && from === this.info.host && m.start.seats.includes(this.self) && !!(m.start.match?.ranked ?? m.start.run?.ranked) === this.info.ranked) {
          this.info.playing = true;
          this.onStart?.(m.start);
        }
        return;
      case 'ping':
        this.t.send(from, encode({ t: 'pong', at: m.at }), true);
        return;
      case 'pong': {
        const rtt = this.now() - m.at;
        if (rtt >= 0 && rtt < 10000) this.pings.set(from, this.pings.has(from) ? this.pings.get(from)! * 0.7 + rtt * 0.3 : rtt);
        return;
      }
    }
  }

  private welcome(from: PeerId, m: Extract<Msg, { t: 'hello' }>): void {
    const info = this.info!;
    if (m.build !== this.build) {
      this.t.send(from, encode({ t: 'refuse', why: 'version' }), true);
      return;
    }
    const known = info.members.find((x) => x.id === from);
    if (!known) {
      // A ranked match that's on takes nobody in.
      if (info.members.length >= lobbyMax(info.mode, info.ranked) || (info.ranked && info.playing)) {
        this.t.send(from, encode({ t: 'refuse', why: 'full' }), true);
        return;
      }
      info.members.push({ id: from, name: m.name, suit: m.suit, ...rated(m.rating) });
      this.changed();
    } else this.t.send(from, encode({ t: 'info', info }), true);
  }

  /** The host: tell everyone the lobby as it is now. */
  private changed(): void {
    const info = this.info!;
    info.rev++;
    for (const x of info.members) if (x.id !== this.self) this.t.send(x.id, encode({ t: 'info', info }), true);
  }

  private gone(id: PeerId): void {
    const info = this.info;
    if (!info || !info.members.some((x) => x.id === id)) return;
    const wasHost = info.host === id;
    info.members = info.members.filter((x) => x.id !== id);
    this.pings.delete(id);
    this.heard.delete(id);
    // The next member in order takes over as host (the next host's term).
    if (wasHost && info.members.length) {
      info.host = info.members[0]!.id;
      info.term++;
    }
    if (this.isHost) this.changed();
  }

  /** Runs the lobby from now on (the next host's term): the match's host took over, or the host went quiet. */
  takeHost(): void {
    const info = this.info;
    if (!info || this.status !== 'in' || info.host === this.self) return;
    info.host = this.self;
    info.term++;
    this.changed();
  }

  /** The transport says a peer's connection closed. */
  lost(id: PeerId): void {
    this.gone(id);
  }

  /** Every frame or so: hellos until in, pings, and the silent ones dropped. */
  tick(): void {
    if (this.status === 'left' || this.status === 'refused') return;
    const t = this.now();
    if (this.status === 'joining') {
      if (t - this.lastHello >= HELLO_EVERY) {
        this.lastHello = t;
        this.t.send(this.hostHint ?? ANYONE, encode({ t: 'hello', ...this.me, build: this.build }), true);
      }
      return;
    }
    const info = this.info!;
    if (t - this.lastPing >= PING_EVERY) {
      this.lastPing = t;
      for (const x of info.members) if (x.id !== this.self) this.t.send(x.id, encode({ t: 'ping', at: t }), true);
    }
    for (const x of [...info.members]) {
      if (x.id === this.self) continue;
      if (!this.heard.has(x.id)) this.heard.set(x.id, t);
      // In the match: it waits for them, never the lobby.
      if (this.inMatch?.(x.id)) continue;
      if (t - this.heard.get(x.id)! > LOBBY_TIMEOUT) this.gone(x.id);
    }
    // Ranked starts by itself (here, not on the screen: the host's window may be minimised).
    if (info.ranked && !info.playing) {
      const n = info.members.length;
      this.startAt = n < RANKED_MIN ? null : Math.min(this.startAt ?? Infinity, t + (n >= RANKED_MAX ? RANKED_FULL : RANKED_WAIT));
      if (this.isHost && this.startAt !== null && t >= this.startAt) this.start();
    }
    // The host quiet a while, no match on for us: the first member still heard runs the lobby.
    if (!this.isHost && !this.inMatch?.(this.self)) {
      const quiet = (id: PeerId) => t - (this.heard.get(id) ?? t) > HOST_TIMEOUT;
      if (quiet(info.host)) {
        const next = info.members.find((x) => x.id === this.self || (x.id !== info.host && !quiet(x.id)));
        if (next?.id === this.self) this.takeHost();
      }
    }
  }

  /** Whether a member hasn't been heard for a while (their connection is in trouble): shown in the lobby. */
  quiet(id: PeerId): boolean {
    return id !== this.self && this.now() - (this.heard.get(id) ?? this.now()) > HOST_TIMEOUT;
  }

  /** Ask the host to be let into the match that's on (it plays from its next round). */
  askJoin(): void {
    if (this.status !== 'in' || !this.info || this.isHost) return;
    this.t.send(this.info.host, encode({ t: 'join' }), true);
  }

  /** Chat: to everyone else in the lobby. */
  say(text: string): void {
    if (this.status !== 'in') return;
    for (const x of this.info?.members ?? []) if (x.id !== this.self) this.t.send(x.id, encode({ t: 'chat', text }), true);
  }

  /** The host: change the rules (a slot's bot, a team, the setup's options). */
  setSetup(setup: BattleSetup): void {
    if (!this.isHost) return;
    this.info!.setup = structuredClone(setup);
    this.changed();
  }

  /** The host: change a Survival lobby's rules. */
  setRules(rules: SurvivalRules): void {
    if (!this.isHost) return;
    this.info!.rules = survivalRules(rules);
    this.changed();
  }

  /** The host: a match is over (or still on), so late comers know. */
  setPlaying(on: boolean): void {
    if (!this.isHost || this.info!.playing === on) return;
    // A ranked lobby is for its one match: started, it never opens again.
    if (this.info!.ranked && !on) return;
    this.info!.playing = on;
    this.changed();
  }

  /**
   * The host: START. The members take the first seats in the order they came, each in the suit they wear (owner: two
   * who wear the same colour both keep it); the slots after are the setup's bots (empty ones stay out).
   */
  start(seed = Math.floor(Math.random() * 1e9)): StartInfo | null {
    if (!this.isHost) return null;
    const info = this.info!;
    if (info.mode === 'survival') return this.startRun(seed);
    if (info.ranked && info.members.length < RANKED_MIN) return null;
    const setup = info.ranked ? rankedBattle(info.members.length) : structuredClone(info.setup);
    setup.slots = setup.slots.map((s, i) => (i < info.members.length ? { ...s, kind: 'player' } : s.kind === 'player' ? { ...s, kind: 'empty' } : s));
    const match = newMatch(setup, null, seed, null);
    const seats: (PeerId | null)[] = [];
    const names: Record<PeerId, string> = {};
    let k = 0;
    match.seats.forEach((s) => {
      if (s.bot) {
        seats.push(null);
        return;
      }
      const m = info.members[k++]!;
      seats.push(m.id);
      names[m.id] = m.name;
      s.label = m.name;
      if (m.suit !== null) s.color = m.suit;
    });
    if (info.ranked) match.ranked = true;
    return this.begin({ match, run: null, seats, order: info.members.map((x) => x.id), names });
  }

  /** START in a Survival lobby: a cadet for every member, in the suit they wear or their seat's colour. */
  private startRun(seed: number): StartInfo | null {
    const { members, ranked } = this.info!;
    if (ranked && members.length < RANKED_MIN) return null;
    const rules = ranked ? RANKED_SURVIVAL : this.info!.rules;
    const run: NetRun = { ...(ranked ? { ranked } : {}), setup: rules, type: newRun(rules, null, seed).type, seed, seats: members.map((m, i) => ({ color: m.suit ?? i, label: m.name })) };
    const ids = members.map((m) => m.id);
    return this.begin({ match: null, run, seats: ids, order: ids, names: Object.fromEntries(members.map((m) => [m.id, m.name])) });
  }

  /** The host: everyone is told, and the match begins. */
  private begin(made: Omit<StartInfo, 'id'>): StartInfo {
    const info = this.info!;
    // The host plays the very match the others read from its message (the same fields in the same order: the
    // checksums compare them as they are).
    const start = parseStart(JSON.parse(JSON.stringify({ id: Math.floor(Math.random() * 0x100000000), ...made })))!;
    info.playing = true;
    this.changed();
    for (const x of info.members) if (x.id !== this.self) this.t.send(x.id, encode({ t: 'start', start }), true);
    this.onStart?.(start);
    return start;
  }

  /** Leave the lobby (everyone is told). */
  leave(): void {
    if (this.status === 'left') return;
    const others = this.info?.members.filter((x) => x.id !== this.self).map((x) => x.id) ?? (this.hostHint ? [this.hostHint] : []);
    for (const id of others) this.t.send(id, encode({ t: 'bye' }), true);
    this.status = 'left';
  }

  /** The worst round trip to another member (ms; 100 until measured): the input delay comes from it. */
  worstPing(): number {
    const others = this.info?.members.filter((x) => x.id !== this.self) ?? [];
    if (!others.length) return 0;
    return Math.max(...others.map((x) => this.pings.get(x.id) ?? 100));
  }
}
