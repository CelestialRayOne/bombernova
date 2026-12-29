// The rating server's memory: SQLite in one file (Node's own, nothing to install), or in memory for tests.
import { DatabaseSync } from 'node:sqlite';
import { type RankedMode, RATING_START } from '../src/net/rating.ts';

export interface Standing {
  rating: number;
  games: number;
}

export type MatchState = 'forming' | 'on' | 'done' | 'void';

export interface MatchRow {
  id: string;
  mode: RankedMode;
  players: string[];
  state: MatchState;
  created: number;
}

export interface MatchPlayer {
  player: string;
  /** It said it is in this match, with these players. */
  joined: boolean;
  /** Last heard of (ms). */
  seen: number;
  /** It left on purpose. */
  quit: boolean;
  /** What it said the result was (resultKey), if it has. */
  result: string | null;
  before: number | null;
  after: number | null;
}

export class Store {
  private readonly db: DatabaseSync;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS standings (
        player TEXT NOT NULL, mode TEXT NOT NULL, rating INTEGER NOT NULL, games INTEGER NOT NULL,
        PRIMARY KEY (player, mode)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY, mode TEXT NOT NULL, players TEXT NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS matches_open ON matches (state, created);
      CREATE TABLE IF NOT EXISTS match_players (
        match TEXT NOT NULL REFERENCES matches (id), player TEXT NOT NULL, joined INTEGER NOT NULL DEFAULT 0,
        seen INTEGER NOT NULL, quit INTEGER NOT NULL DEFAULT 0, result TEXT, before INTEGER, after INTEGER,
        PRIMARY KEY (match, player)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS match_players_player ON match_players (player);
    `);
  }

  /** Everything `fn` writes is kept, or none of it. */
  atomic<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  standing(player: string, mode: RankedMode): Standing {
    const r = this.db.prepare('SELECT rating, games FROM standings WHERE player = ? AND mode = ?').get(player, mode);
    return r ? { rating: Number(r.rating), games: Number(r.games) } : { rating: RATING_START, games: 0 };
  }

  setStanding(player: string, mode: RankedMode, s: Standing): void {
    this.db.prepare('INSERT INTO standings (player, mode, rating, games) VALUES (?, ?, ?, ?) ON CONFLICT (player, mode) DO UPDATE SET rating = excluded.rating, games = excluded.games')
      .run(player, mode, s.rating, s.games);
  }

  match(id: string): MatchRow | null {
    const r = this.db.prepare('SELECT * FROM matches WHERE id = ?').get(id);
    return r ? { id, mode: r.mode as RankedMode, players: JSON.parse(String(r.players)) as string[], state: r.state as MatchState, created: Number(r.created) } : null;
  }

  addMatch(m: MatchRow): void {
    this.db.prepare('INSERT INTO matches (id, mode, players, state, created) VALUES (?, ?, ?, ?, ?)').run(m.id, m.mode, JSON.stringify(m.players), m.state, m.created);
    const add = this.db.prepare('INSERT INTO match_players (match, player, seen) VALUES (?, ?, ?)');
    for (const p of m.players) add.run(m.id, p, m.created);
  }

  setState(id: string, state: MatchState): void {
    this.db.prepare('UPDATE matches SET state = ? WHERE id = ?').run(state, id);
  }

  playersOf(match: string): MatchPlayer[] {
    return this.db.prepare('SELECT * FROM match_players WHERE match = ? ORDER BY player').all(match).map((r) => ({
      player: String(r.player), joined: r.joined === 1, seen: Number(r.seen), quit: r.quit === 1, result: r.result === null ? null : String(r.result),
      before: r.before === null ? null : Number(r.before), after: r.after === null ? null : Number(r.after),
    }));
  }

  setPlayer(match: string, p: MatchPlayer): void {
    this.db.prepare('UPDATE match_players SET joined = ?, seen = ?, quit = ?, result = ?, before = ?, after = ? WHERE match = ? AND player = ?')
      .run(p.joined ? 1 : 0, p.seen, p.quit ? 1 : 0, p.result, p.before, p.after, match, p.player);
  }

  /** Matches not settled yet, oldest first. */
  openMatches(): MatchRow[] {
    return this.db.prepare("SELECT id FROM matches WHERE state IN ('forming', 'on') ORDER BY created").all().map((r) => this.match(String(r.id))!);
  }

  /** The match a player is in that isn't settled yet and that they haven't left. */
  openMatchOf(player: string): string | null {
    const r = this.db.prepare("SELECT m.id FROM matches m JOIN match_players p ON p.match = m.id WHERE p.player = ? AND p.joined = 1 AND p.quit = 0 AND p.result IS NULL AND m.state IN ('forming', 'on') LIMIT 1").get(player);
    return r ? String(r.id) : null;
  }

  close(): void {
    this.db.close();
  }
}
