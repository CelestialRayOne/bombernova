// Which results count. The game runs on the players' own PCs, so the server never takes one PC's word: a match counts
// only once every player in it said they are in it, and its result only when the PCs agree on it (owner, 2026-12-29).
import { parseResult, type RankedMode, type RankedResult, rate, resultKey } from '../src/net/rating.ts';
import type { MatchPlayer, MatchRow, Standing, Store } from './store.ts';

/** Not heard from this long: gone from the match (owner: a dropped connection has 60 s to come back). */
export const GONE_AFTER = 60_000;
/** Everyone has this long to say they are in the match; otherwise it never was one. */
export const FORM_WITHIN = 60_000;
/** No match lasts longer than this. */
export const MATCH_MAX = 4 * 3600_000;

export type Outcome =
  | { state: 'waiting' }
  | { state: 'void' }
  | { state: 'done'; before: number; after: number };

export class RefereeError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class Referee {
  private readonly store: Store;
  private readonly now: () => number;

  constructor(store: Store, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
    // The server was down: nobody could be heard, and nobody is taken to have left for it.
    for (const m of store.openMatches()) for (const p of store.playersOf(m.id)) store.setPlayer(m.id, { ...p, seen: now() });
  }

  standings(player: string): Record<RankedMode, Standing> {
    return { battle: this.store.standing(player, 'battle'), survival: this.store.standing(player, 'survival') };
  }

  /** A player's PC says a match has begun, and who is in it: it is one once each of them has said the same. */
  start(player: string, id: string, mode: RankedMode, players: string[]): void {
    let before: string | null = null;
    const list = [...players].sort();
    if (!list.includes(player)) throw new RefereeError(400, 'not in it');
    this.store.atomic(() => {
      const other = this.store.openMatchOf(player);
      // One at a time: starting another is leaving the one before.
      if (other && other !== id) {
        this.touch(other, player, (p) => (p.quit = true));
        before = other;
      }
      let m = this.store.match(id);
      if (!m) {
        m = { id, mode, players: list, state: 'forming', created: this.now() };
        this.store.addMatch(m);
      }
      if (m.mode !== mode || JSON.stringify(m.players) !== JSON.stringify(list)) throw new RefereeError(409, 'another match');
      if (m.state !== 'forming') {
        if (m.state === 'on') return;
        throw new RefereeError(409, 'over');
      }
      this.touch(id, player, (p) => (p.joined = true));
      if (this.store.playersOf(id).every((p) => p.joined)) this.store.setState(id, 'on');
    });
    if (before) this.check(before);
  }

  /** Still in it (every 15 s or so): how the server itself knows who dropped out. */
  beat(player: string, id: string): void {
    this.need(player, id);
    this.touch(id, player);
  }

  /** Leaves on purpose: last place. */
  leave(player: string, id: string): void {
    this.need(player, id);
    this.touch(id, player, (p) => {
      if (p.result === null) p.quit = true;
    });
    this.check(id);
  }

  result(player: string, id: string, raw: unknown): Outcome {
    const m = this.need(player, id);
    const r = parseResult(raw, m.mode, m.players);
    if (!r) throw new RefereeError(400, 'bad result');
    this.touch(id, player, (p) => {
      // The first word counts: nobody changes theirs after seeing how it went.
      if (p.result === null && !p.quit) p.result = JSON.stringify(r);
    });
    this.check(id);
    return this.outcome(player, id);
  }

  outcome(player: string, id: string): Outcome {
    this.check(id);
    const m = this.need(player, id);
    if (m.state === 'void') return { state: 'void' };
    const p = this.store.playersOf(id).find((x) => x.player === player)!;
    return m.state === 'done' && p.before !== null && p.after !== null ? { state: 'done', before: p.before, after: p.after } : { state: 'waiting' };
  }

  /** Every so often: matches that can be settled are, and those that never began are dropped. */
  sweep(): void {
    for (const m of this.store.openMatches()) this.look(m);
  }

  private check(id: string): void {
    const m = this.store.match(id);
    if (m && (m.state === 'forming' || m.state === 'on')) this.look(m);
  }

  private look(m: MatchRow): void {
    const t = this.now();
    if (m.state === 'on') this.settle(m, this.store.playersOf(m.id), t);
    else if (t - m.created > FORM_WITHIN) this.end(m, 'void');
  }

  private settle(m: MatchRow, ps: MatchPlayer[], t: number): void {
    // Too long without a word on how it ended counts as leaving too.
    const late = t - m.created > MATCH_MAX;
    const out = ps.filter((p) => p.result === null && (late || p.quit || t - p.seen > GONE_AFTER));
    const said = ps.filter((p) => p.result !== null);
    if (!said.length) {
      // Everyone left, and nobody to say how it went: all of them left.
      if (out.length === ps.length) this.rateMatch(m, ps, m.mode === 'battle' ? { mode: 'battle', places: [], left: m.players } : { mode: 'survival', score: 0, left: m.players });
      return;
    }
    const votes = new Map<string, { r: RankedResult; n: number }>();
    for (const p of said) {
      const r = JSON.parse(p.result!) as RankedResult;
      const k = resultKey(r);
      votes.set(k, { r, n: (votes.get(k)?.n ?? 0) + 1 });
    }
    const best = [...votes.values()].sort((a, b) => b.n - a.n)[0]!;
    // Nobody is put out of a match the server still hears them in.
    const fair = best.r.left.every((id) => out.some((p) => p.player === id));
    // Someone still playing, or not saying how it ended: wait for them (keeping quiet about a loss gets nobody out of
    // it: they are taken to have left once they go), unless more than half of all the players agree already.
    if (said.length + out.length < ps.length && !(fair && best.n * 2 > ps.length)) return;
    // It counts when more than half of those who said anything agree: one against one is nobody's word.
    if (!fair || best.n * 2 <= said.length) this.end(m, 'void');
    else this.rateMatch(m, ps, best.r);
  }

  private rateMatch(m: MatchRow, ps: MatchPlayer[], r: RankedResult): void {
    this.store.atomic(() => {
      const rated = m.players.map((id) => ({ id, ...this.store.standing(id, m.mode) }));
      const next = rate(rated, r);
      for (const p of ps) {
        const was = rated.find((x) => x.id === p.player)!;
        const now = next.get(p.player)!;
        this.store.setStanding(p.player, m.mode, { rating: now, games: was.games + 1 });
        this.store.setPlayer(m.id, { ...p, before: was.rating, after: now });
      }
      this.store.setState(m.id, 'done');
    });
  }

  private end(m: MatchRow, state: 'void'): void {
    this.store.setState(m.id, state);
  }

  private need(player: string, id: string): MatchRow {
    const m = this.store.match(id);
    if (!m || !m.players.includes(player)) throw new RefereeError(404, 'no such match');
    return m;
  }

  private touch(id: string, player: string, edit?: (p: MatchPlayer) => void): void {
    const p = this.store.playersOf(id).find((x) => x.player === player);
    if (!p) return;
    // Gone too long: back too late.
    if (p.joined && !p.quit && p.result === null && this.now() - p.seen > GONE_AFTER) p.quit = true;
    p.seen = this.now();
    edit?.(p);
    this.store.setPlayer(id, p);
  }
}
