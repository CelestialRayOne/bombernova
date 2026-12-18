// Online play as the game's screens see it: the hub keeps the connection, the lobby and the match going (whatever
// screen is up), and the match is a NetBattle run by a rollback Session.
import { type Input, NO_INPUT, type World } from '../core/world';
import { type BattleMatch } from '../game/match';
import { NetBattle } from './battle';
import { Lobby, MSG_LOBBY, type StartInfo } from './lobby';
import { MSG_CONTROL, MSG_INPUT } from './protocol';
import { inputDelay, type PeerId, Session, type SessionStats, type TickResult } from './session';
import type { Transport } from './transport';

/** The round card as every peer will see it (its frame has everyone's input: it can't be undone). */
export interface RoundCard {
  winner: number | null;
  next: BattleMatch;
  champion: number | null;
  /** Seconds left before the next round (0 once the match is won). */
  left: number;
}

export class OnlineMatch {
  readonly game: NetBattle;
  readonly session: Session;
  /** This PC's seat. */
  readonly mySeat: number;

  constructor(transport: Transport, readonly start: StartInfo, delay: number, now: () => number) {
    this.game = new NetBattle(start.match);
    this.mySeat = start.seats.indexOf(transport.self);
    this.session = new Session(this.game, {
      self: transport.self, seats: start.seats, order: start.order, delay, now,
      send: (to, data, reliable) => transport.send(to, data, reliable),
    });
    // Never meant to happen (the game is deterministic): if it ever does, it goes in the log, to be put right.
    this.session.onDesync = (frame, mine, host) => console.warn(`online: out of step at frame ${frame} (${mine.toString(16)} vs the host's ${host.toString(16)}): taking the host's game`);
  }

  /** This round's world (a new one each round). */
  get world(): World {
    return this.game.world;
  }

  /** The match as it stands (this round's seats and type, the rounds won). */
  get match(): BattleMatch {
    return this.game.state.match;
  }

  /** The round card, once it is certain (null while the round is on, or while it might still be undone). */
  get card(): RoundCard | null {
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

export class NetHub {
  match: OnlineMatch | null = null;
  /** A match has just started (the screen showing the lobby goes to it). */
  onMatch?: (m: OnlineMatch) => void;
  /** A match starts or ends here (Steam: the lobby takes no newcomers meanwhile). */
  onPlaying?: (on: boolean) => void;
  private closed = false;

  constructor(readonly transport: Transport, readonly lobby: Lobby, private readonly now: () => number = () => performance.now()) {
    lobby.onStart = (s) => this.begin(s);
  }

  private begin(start: StartInfo): void {
    // A new match ends any old one (it was over: the host can only start from the lobby).
    this.match?.leave();
    const delay = inputDelay(this.lobby.worstPing());
    this.match = new OnlineMatch(this.transport, start, delay, this.now);
    this.onPlaying?.(true);
    this.onMatch?.(this.match);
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
      else if ((kind === MSG_INPUT || kind === MSG_CONTROL) && this.match) this.match.session.receive(from, data);
    }
    this.lobby.tick();
    if (!this.match || !sample) return null;
    return this.match.session.tick(dtMs, sample);
  }

  /** Done with the match (back to the lobby). */
  endMatch(): void {
    this.match?.leave();
    this.match = null;
    this.lobby.setPlaying(false);
    this.onPlaying?.(false);
  }

  private keep: ReturnType<typeof setInterval> | null = null;

  /**
   * While the window is hidden (minimised, another app in front) the screen stops drawing, and with it the frames
   * that tick the match: a timer keeps the lobby and the match going meanwhile (nothing pressed, as you're away), so
   * the others don't wait for this PC or drop it (the desktop app doesn't slow timers in the background).
   */
  keepAlive(): void {
    if (this.keep || typeof document === 'undefined') return;
    let last = this.now();
    this.keep = setInterval(() => {
      const t = this.now();
      const dt = t - last;
      last = t;
      if (!document.hidden) return;
      this.tick(dt, this.match ? () => NO_INPUT : undefined);
    }, 16);
  }

  /** Leave online play altogether. */
  close(): void {
    if (this.closed) return;
    if (this.keep) clearInterval(this.keep);
    this.keep = null;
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
