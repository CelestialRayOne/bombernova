// A ranked match as this PC tells the rating server about it (owner, 2026-12-29): that it is in it, that it still is
// (every 15 s), and how it ended; the server settles the ratings once the players' PCs agree (server/referee.ts).
import { placements } from '../game/match';
import { NetBattle } from './battle';
import type { OnlineMatch } from './online';
import type { RankedMode, RankedResult } from './rating';
import type { PeerId } from './session';
import { NetSurvival } from './survival';

export type RatingOp = 'me' | 'start' | 'beat' | 'leave' | 'result' | 'outcome';
export type RatingAnswer =
  | { ok: true; data: unknown }
  /** closed: there is no rating server (yet); offline: it can't be reached; refused: it said no. */
  | { ok: false; error: 'closed' | 'offline' | 'refused' };

/** The way to the rating server: the desktop app's (electron/rating.cts), or straight there when trying it out. */
export interface RatingLink {
  call(op: RatingOp, body?: Record<string, unknown>): Promise<RatingAnswer>;
}

export interface Standing {
  rating: number;
  games: number;
}
export type Standings = Record<RankedMode, Standing>;

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const standing = (v: unknown): Standing | null => (isRec(v) && typeof v.rating === 'number' && typeof v.games === 'number' ? { rating: v.rating, games: v.games } : null);

/** This player's ratings, or why there are none to show. */
export async function myStandings(link: RatingLink | null): Promise<Standings | 'closed' | 'offline'> {
  if (!link) return 'closed';
  const r = await link.call('me');
  if (!r.ok) return r.error === 'closed' ? 'closed' : 'offline';
  const s = isRec(r.data) && isRec(r.data.standings) ? r.data.standings : {};
  const battle = standing(s.battle);
  const survival = standing(s.survival);
  return battle && survival ? { battle, survival } : 'offline';
}

/** How a match ended, by its players' ids, once nothing can undo it (null: not yet). `ids`: who sits where. */
export function rankedResult(om: OnlineMatch, ids: readonly PeerId[]): RankedResult | null {
  const g = om.game;
  const at = (seats: readonly number[]) => seats.map((i) => ids[i]!);
  if (g instanceof NetSurvival) {
    const r = om.result;
    return r ? { mode: 'survival', score: r.score, left: at(g.state.run.seats.flatMap((s, i) => (s.gone ? [i] : []))) } : null;
  }
  if (!(g instanceof NetBattle) || g.state.phase !== 'over' || !g.state.last || g.state.cardFrom > om.session.confirmed) return null;
  const p = placements(g.state.last.next, g.state.last.champion);
  return { mode: 'battle', places: p.places.map(at), left: at(p.left) };
}

const BEAT_EVERY = 15_000;
const TRY_AGAIN = 3_000;
const DELIVER_TRIES = 10;

export type RankedState = 'playing' | 'waiting' | 'done' | 'void' | 'offline';

export class RankedReport {
  state: RankedState = 'playing';
  before = 0;
  after = 0;
  private started = false;
  private result: RankedResult | null = null;
  private busy = false;
  private nextAt = -Infinity;
  private fails = 0;
  private closed = false;
  /** The server has our result. */
  private told = false;

  constructor(private readonly link: RatingLink, private readonly om: OnlineMatch, readonly id: string, readonly mode: RankedMode, private readonly ids: readonly PeerId[]) {}

  /** Every frame: whatever is due. */
  tick(t: number): void {
    if (this.closed) return;
    if (!this.result) {
      this.result = rankedResult(this.om, this.ids);
      if (this.result) {
        this.state = 'waiting';
        this.nextAt = -Infinity;
      }
    }
    if (this.busy || t < this.nextAt || this.state === 'done' || this.state === 'void') return;
    const [op, body]: [RatingOp, Record<string, unknown>] = !this.started
      ? ['start', { mode: this.mode, players: [...this.ids] }]
      : this.result ? ['result', { result: this.result }] : ['beat', {}];
    this.busy = true;
    void this.link.call(op, { match: this.id, ...body }).then((r) => {
      this.busy = false;
      this.nextAt = t + (op === 'beat' && r.ok ? BEAT_EVERY : op === 'start' && r.ok ? 0 : TRY_AGAIN);
      if (!r.ok) {
        // Not reached for a while with the result in hand: said so, and still tried.
        if (++this.fails > 3 && this.result) this.state = 'offline';
        // It doesn't know this match, or won't have it: it doesn't count.
        if (r.error === 'refused' && op !== 'beat' && this.result) this.state = 'void';
        return;
      }
      this.fails = 0;
      if (op === 'start') this.started = true;
      if (op === 'result') this.told = true;
      if (op !== 'result' || !isRec(r.data)) return;
      const d = r.data;
      this.state = d.state === 'void' ? 'void' : d.state === 'done' ? 'done' : 'waiting';
      if (this.state === 'done') {
        this.before = Number(d.before);
        this.after = Number(d.after);
      }
    });
  }

  /** Out of the match: before its end, that is leaving it (last place); after it, the result still gets there. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    const result = this.result ?? rankedResult(this.om, this.ids);
    if (!result) void this.link.call('leave', { match: this.id });
    else if (!this.told && this.state !== 'void') void this.deliver(result);
  }

  /** The result, tried for a while with the match's screen already gone. */
  private async deliver(result: RankedResult): Promise<void> {
    for (let i = 0; i < DELIVER_TRIES; i++) {
      if (i) await new Promise((ok) => setTimeout(ok, TRY_AGAIN));
      if (!this.started) this.started = (await this.link.call('start', { match: this.id, mode: this.mode, players: [...this.ids] })).ok;
      const r = await this.link.call('result', { match: this.id, result });
      if (r.ok || r.error === 'refused') return;
    }
  }
}

/** Trying it out on one PC (?debug=1&rating=http://127.0.0.1:8790, with `npm run server:dev`): no Steam, no tickets. */
export class DevRating implements RatingLink {
  private token: Promise<string | null> | null = null;
  constructor(private readonly url: string, private readonly player: string) {}

  async call(op: RatingOp, body: Record<string, unknown> = {}): Promise<RatingAnswer> {
    try {
      this.token ??= fetch(`${this.url}/v1/login`, { method: 'POST', body: JSON.stringify({ ticket: `dev:${this.player}` }) })
        .then(async (r) => (r.ok ? ((await r.json()) as { token: string }).token : null));
      const headers = { authorization: `Bearer ${await this.token}` };
      const r = await (op === 'me' ? fetch(`${this.url}/v1/me`, { headers }) : fetch(`${this.url}/v1/match/${op}`, { method: 'POST', headers, body: JSON.stringify(body) }));
      return r.ok ? { ok: true, data: await r.json() } : { ok: false, error: 'refused' };
    } catch {
      this.token = null;
      return { ok: false, error: 'offline' };
    }
  }
}
