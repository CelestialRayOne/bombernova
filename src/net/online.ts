// Online play as the game's screens see it: the hub keeps the connection, the lobby and the match going (whatever
// screen is up), and the match is a NetBattle run by a rollback Session.
import { type Input, NO_INPUT, type World } from '../core/world';
import { type BattleMatch } from '../game/match';
import { NetBattle } from './battle';
import { type NetRun, NetSurvival, type RunResult } from './survival';
import { Lobby, MSG_LOBBY, type OnlineMode, type StartInfo } from './lobby';
import { type Control, decodeControl, forMatch, matchOf, MSG_CONTROL, MSG_INPUT } from './protocol';
import { inputDelay, type PeerId, type SeatNews, Session, type SessionStats, type TickResult } from './session';
import { decodeValue } from './state';
import { type RatingLink, RankedReport } from './ranked';
import type { Transport } from './transport';

/** The round card as every peer will see it (its frame has everyone's input: it can't be undone). */
export interface RoundCard {
  winner: number | null;
  next: BattleMatch;
  champion: number | null;
  /** Seconds left before the next round (0 once the match is won). */
  left: number;
}

type Resync = Extract<Control, { t: 'resync' }>;

/** Ranked: a dropped connection has this long to come back, then it counts as leaving (owner: 60 s; ms). */
export const RANKED_RETURN = 60_000;

export class OnlineMatch {
  /** What a new schedule said (who went quiet, came back, left, joined), for the screen to tell; taken by it. */
  private news: SeatNews[] = [];
  /** This PC has just taken the host's game (it came in, came back after its connection dropped, or was put right). */
  resynced = 0;
  /** In it since START (not joined on the way). */
  fromStart = false;

  private constructor(readonly game: NetBattle | NetSurvival, readonly session: Session, readonly self: PeerId, readonly id: number) {
    // Never meant to happen (the game is deterministic): if it ever does, it goes in the log, to be put right.
    session.onDesync = (frame, mine, host) => console.warn(`online: out of step at frame ${frame} (${mine.toString(16)} vs the host's ${host.toString(16)}): taking the host's game`);
    session.onSeats = (n) => this.news.push(n);
    session.onResync = () => this.resynced++;
  }

  /** The match (or the Survival run) START began, on every PC. */
  static start(transport: Transport, start: StartInfo, delay: number, now: () => number): OnlineMatch {
    const game = start.run ? new NetSurvival(start.run) : new NetBattle(start.match!);
    const who = Object.fromEntries(Object.entries(start.names).map(([id, name]) => [id, { name, suit: null }]));
    const session = new Session(game, {
      self: transport.self, seats: start.seats, order: start.order, who, delay, now,
      ...(start.match?.ranked || start.run?.ranked ? { leaveAfter: RANKED_RETURN } : {}),
      send: (to, data, reliable) => transport.send(to, forMatch(start.id, data), reliable),
    });
    const m = new OnlineMatch(game, session, transport.self, start.id);
    m.fromStart = true;
    return m;
  }

  /** Into a match already on, from the host's game (null: it didn't make sense). */
  static join(transport: Transport, id: number, welcome: Resync, delay: number, now: () => number): OnlineMatch | null {
    let game: NetBattle | NetSurvival;
    try {
      const v = decodeValue(welcome.state) as { state?: { match?: BattleMatch; run?: NetRun } } | null;
      if (v?.state?.run) game = new NetSurvival(v.state.run);
      else if (v?.state?.match) game = new NetBattle(v.state.match);
      else return null;
    } catch {
      return null;
    }
    const session = new Session(game, { self: transport.self, delay, now, send: (to, data, reliable) => transport.send(to, forMatch(id, data), reliable), welcome });
    // The host's game didn't take (it never does unless the message was broken).
    if (session.frame < welcome.frame) return null;
    const m = new OnlineMatch(game, session, transport.self, id);
    m.resynced = 1;
    return m;
  }

  /** This round's world (a new one each round). */
  get world(): World {
    return this.game.world;
  }

  get ranked(): boolean {
    return !!(this.match?.ranked ?? this.run?.ranked);
  }

  get mode(): OnlineMode {
    return this.game instanceof NetSurvival ? 'survival' : 'battle';
  }

  /** Battle: the match as it stands (this round's seats and type, the rounds won). */
  get match(): BattleMatch | null {
    return this.game instanceof NetBattle ? this.game.state.match : null;
  }

  /** Survival: the run (its rules, its type, whose cadets). */
  get run(): NetRun | null {
    return this.game instanceof NetSurvival ? this.game.state.run : null;
  }

  /** Every cadet's suit colour and name, by seat. */
  get seats(): readonly { color: number; label: string }[] {
    return this.game instanceof NetSurvival ? this.game.state.run.seats : this.game.state.match.seats;
  }

  /** Survival: how the run ended, once it is certain (null while it is on). */
  get result(): RunResult | null {
    const g = this.game;
    return g instanceof NetSurvival && g.state.result && g.state.overAt <= this.session.confirmed ? g.state.result : null;
  }

  /** The seat whose cadet this PC plays in this round (-1: watching, as a newcomer does until the next round). */
  get mySeat(): number {
    const s = this.session.seatOf(this.self);
    const p = s >= 0 ? this.world.players[s] : undefined;
    return p && !p.bot ? s : -1;
  }

  /** A newcomer with a seat from the next round (watching this one), or Survival's, a moment from now. */
  get seatComing(): boolean {
    return this.mySeat < 0 && this.session.seatAhead(this.self) >= 0 && !this.over;
  }

  /** A player's name, as the match has it. */
  nameOf(id: PeerId): string {
    return this.session.who(id)?.name ?? 'A PLAYER';
  }

  /** What has happened to whom since last asked (gone quiet, back, left, joined). */
  takeNews(): SeatNews[] {
    const n = this.news;
    this.news = [];
    return n;
  }

  /** The round card, once it is certain (null while the round is on, or while it might still be undone). */
  get card(): RoundCard | null {
    if (!(this.game instanceof NetBattle)) return null;
    const s = this.game.state;
    if (s.phase === 'play' || !s.last || s.cardFrom > this.session.confirmed) return null;
    return { winner: s.last.winner, next: s.last.next, champion: s.last.champion, left: s.phase === 'over' ? 0 : s.cardLeft / 60 };
  }

  get over(): boolean {
    return this.game.state.phase === 'over';
  }

  stats(): SessionStats {
    return this.session.getStats();
  }

  /** Leave (everyone else plays on, a bot in this seat). */
  leave(): void {
    this.session.leave();
  }
}

/**
 * A steady tick that keeps going in a background tab (a browser slows a hidden page's own timers to one a second or
 * less; a worker's are left alone), or a plain timer where workers can't be made.
 */
function metronome(ms: number, fn: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms});`], { type: 'text/javascript' }));
    const w = new Worker(url);
    URL.revokeObjectURL(url);
    w.onmessage = () => fn();
    return () => w.terminate();
  } catch {
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  }
}

export class NetHub {
  match: OnlineMatch | null = null;
  /** A match has just started, or been joined (the screen showing the lobby goes to it). */
  onMatch?: (m: OnlineMatch) => void;
  /** A match starts or ends here. */
  onPlaying?: (on: boolean) => void;
  /** Asked to be let into the match that's on (waiting for the host's game). */
  joining = false;
  /** Ranked: the way to the rating server, and what it says of the match that's on (or just over). */
  rating: RatingLink | null = null;
  report: RankedReport | null = null;
  /** Left a match that goes on without us (we may join it again). */
  leftMatch = false;
  private closed = false;

  constructor(readonly transport: Transport, readonly lobby: Lobby, private readonly now: () => number = () => performance.now()) {
    lobby.onStart = (s) => this.begin(s);
    // The host lets a member into the match that's on (they play from its next round).
    lobby.onJoinAsk = (id, m) => {
      if (this.match && !this.match.ranked && !this.match.over && !this.match.session.ended) this.match.session.admit(id, { name: m.name, suit: m.suit });
    };
    // A member who said goodbye left on purpose: a bot plays their cadet.
    lobby.onBye = (id) => this.match?.session.peerLeft(id);
    // Those in the match are never timed out by the lobby (the match waits for them: owner, never replaced).
    lobby.inMatch = (id) => {
      const m = this.match;
      if (!m || m.session.ended) return false;
      return id === this.lobby.self || m.session.remotes.includes(id);
    };
  }

  private begin(start: StartInfo): void {
    // A new match ends any old one (it was over: the host can only start from the lobby).
    this.match?.leave();
    const delay = inputDelay(this.lobby.worstPing());
    this.setMatch(OnlineMatch.start(this.transport, start, delay, this.now));
    const m = this.match!;
    this.report?.close();
    // The first host's id and the match's number: no other match has both.
    this.report = m.ranked && this.rating ? new RankedReport(this.rating, m, `${start.order[0]}-${start.id}`, m.mode, start.seats.map((x) => x!)) : null;
  }

  private setMatch(m: OnlineMatch): void {
    this.match = m;
    this.joining = false;
    this.leftMatch = false;
    // The match's host runs the lobby too: one who took over from a host gone quiet or gone says so to everyone.
    m.session.onHost = (h) => {
      // (Not once the match is over: its host is only back in the lobby before us, and still runs it.)
      if (h === this.lobby.self && !m.over) this.lobby.takeHost();
    };
    if (m.session.host === this.lobby.self && !this.lobby.isHost) this.lobby.takeHost();
    this.onPlaying?.(true);
    this.onMatch?.(m);
  }

  /** Ask to be let into the match that's on (owner, 2026-12-18: nobody waits a whole match out). */
  joinMatch(): void {
    if (this.match && !this.match.session.ended) return;
    this.joining = true;
    this.lobby.askJoin();
  }

  /**
   * Every frame: what came in goes where it belongs, the lobby keeps going, and the match plays on when the play
   * screen is up (it gives `sample`, this PC's input).
   */
  tick(dtMs: number, sample?: (seat: number) => Input): TickResult | null {
    if (this.closed) return null;
    for (const peer of this.transport.lost()) {
      this.lobby.lost(peer);
      this.match?.session.peerLost(peer);
    }
    for (const { from, data } of this.transport.poll()) {
      const kind = data[0];
      if (kind === MSG_LOBBY) this.lobby.receive(from, data);
      else if (kind === MSG_INPUT || kind === MSG_CONTROL) {
        const m = this.match;
        const x = matchOf(data);
        if (!x) continue;
        if (m && !m.session.ended) {
          if (x.id === m.id) m.session.receive(from, x.data);
        } else if (kind === MSG_CONTROL && this.joining) this.welcome(from, x.id, x.data);
      }
    }
    this.lobby.tick();
    // The host: a match won is over for the lobby (whoever comes now waits for the next START).
    if (this.match?.over && this.lobby.isHost && this.lobby.info?.playing) this.lobby.setPlaying(false);
    this.report?.tick(this.now());
    if (!this.match || !sample) return null;
    return this.match.session.tick(dtMs, sample);
  }

  /** The host's game, sent us after we asked to come into the match: we're in it. */
  private welcome(from: PeerId, id: number, data: Uint8Array): void {
    const c = decodeControl(data);
    if (!c || c.t !== 'resync' || c.sched.host !== from || !c.sched.order.includes(this.lobby.self)) return;
    const m = OnlineMatch.join(this.transport, id, c, inputDelay(this.lobby.worstPing()), this.now);
    if (m) this.setMatch(m);
  }

  /** Done with the match (back to the lobby): if others play on without us, it is still on (we may join it again). */
  endMatch(): void {
    const m = this.match;
    if (!m) return;
    const goingOn = !m.over && !m.session.ended && m.session.remotes.some((id) => m.session.seatAhead(id) >= 0);
    this.report?.close();
    m.leave();
    this.match = null;
    this.leftMatch = goingOn;
    // A match that goes on gets its own host (the next player in it), who runs the lobby; one over is over.
    if (!goingOn) this.lobby.setPlaying(false);
    this.onPlaying?.(false);
  }

  private stopKeep: (() => void) | null = null;

  /**
   * While the window is hidden (minimised, another app or tab in front) the screen stops drawing, and with it the
   * frames that tick the match: a steady timer keeps the lobby and the match going meanwhile (nothing pressed, as
   * you're away), so the others don't wait for this PC (the desktop app doesn't slow timers in the background; a
   * browser tab gets a worker's timer, which it doesn't slow either).
   */
  keepAlive(): void {
    if (this.stopKeep || typeof document === 'undefined') return;
    let last = this.now();
    this.stopKeep = metronome(16, () => {
      const t = this.now();
      const dt = t - last;
      last = t;
      if (!document.hidden || this.closed) return;
      this.tick(dt, this.match ? () => NO_INPUT : undefined);
    });
  }

  /** Leave online play altogether. */
  close(): void {
    if (this.closed) return;
    this.stopKeep?.();
    this.stopKeep = null;
    this.report?.close();
    this.match?.leave();
    this.lobby.leave();
    // Let the goodbyes go before the channel shuts.
    const t = this.transport;
    setTimeout(() => t.close(), 200);
    this.closed = true;
  }

  get peers(): PeerId[] {
    return this.lobby.info?.members.map((m) => m.id) ?? [];
  }
}
