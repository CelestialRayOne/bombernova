// The rating server's few calls, JSON in and out. All but /health and /v1/login need the token login gave.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { Tokens, Verify } from './auth.ts';
import { type Referee, RefereeError } from './referee.ts';

const MAX_BODY = 32 * 1024;
/** Calls a minute from one address (login) or one player (the rest). */
export const PER_MINUTE = { login: 20, call: 120 };

class Limit {
  private readonly hits = new Map<string, number>();
  private window = 0;
  private readonly now: () => number;
  constructor(now: () => number) {
    this.now = now;
  }
  over(key: string, max: number): boolean {
    const w = Math.floor(this.now() / 60_000);
    if (w !== this.window) {
      this.window = w;
      this.hits.clear();
    }
    const n = (this.hits.get(key) ?? 0) + 1;
    this.hits.set(key, n);
    return n > max;
  }
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length;
    if (size > MAX_BODY) throw new RefereeError(413, 'too big');
    parts.push(c);
  }
  try {
    const v: unknown = JSON.parse(Buffer.concat(parts).toString() || '{}');
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // Not JSON.
  }
  throw new RefereeError(400, 'bad request');
}

export interface HttpOptions {
  referee: Referee;
  tokens: Tokens;
  verify: Verify;
  now?: () => number;
  /** Trying it on one PC: a game in a browser window may call it. */
  dev?: boolean;
  /** Behind a proxy (the usual way to have https): the caller's address is the one it adds. */
  proxied?: boolean;
  log?: (...parts: unknown[]) => void;
}

export function ratingServer(o: HttpOptions): Server {
  const limit = new Limit(o.now ?? Date.now);
  const matchId = (v: unknown): string => {
    if (typeof v !== 'string' || !/^[\w-]{4,80}$/.test(v)) throw new RefereeError(400, 'bad match');
    return v;
  };

  const handle = async (req: IncomingMessage): Promise<unknown> => {
    const path = `${req.method} ${(req.url ?? '').split('?')[0]}`;
    if (path === 'GET /health') return { ok: true };
    if (path === 'POST /v1/login') {
      const fwd = o.proxied ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim() : '';
      if (limit.over(`a:${fwd || req.socket.remoteAddress}`, PER_MINUTE.login)) throw new RefereeError(429, 'too many');
      const b = await body(req);
      const player = typeof b.ticket === 'string' ? await o.verify(b.ticket) : null;
      if (!player) throw new RefereeError(401, 'not known');
      return { token: o.tokens.make(player), player, standings: o.referee.standings(player) };
    }
    const player = o.tokens.read((req.headers.authorization ?? '').replace(/^Bearer /, ''));
    if (!player) throw new RefereeError(401, 'log in');
    if (limit.over(`p:${player}`, PER_MINUTE.call)) throw new RefereeError(429, 'too many');
    if (path === 'GET /v1/me') return { standings: o.referee.standings(player) };
    if (!path.startsWith('POST /v1/match/')) throw new RefereeError(404, 'no such call');
    const b = await body(req);
    const id = matchId(b.match);
    switch (path) {
      case 'POST /v1/match/start': {
        const ps = b.players;
        const ok = (b.mode === 'battle' || b.mode === 'survival') && Array.isArray(ps) && ps.length >= 2 && ps.length <= 4
          && ps.every((p) => typeof p === 'string' && /^[\w-]{1,40}$/.test(p)) && new Set(ps).size === ps.length;
        if (!ok) throw new RefereeError(400, 'bad match');
        o.referee.start(player, id, b.mode as 'battle' | 'survival', ps as string[]);
        return {};
      }
      case 'POST /v1/match/beat':
        o.referee.beat(player, id);
        return {};
      case 'POST /v1/match/leave':
        o.referee.leave(player, id);
        return {};
      case 'POST /v1/match/result':
        return o.referee.result(player, id, b.result);
      case 'POST /v1/match/outcome':
        return o.referee.outcome(player, id);
      default:
        throw new RefereeError(404, 'no such call');
    }
  };

  const server = createServer((req, res) => {
    const cors: Record<string, string> = o.dev ? { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } : {};
    const send = (status: number, v: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors });
      res.end(JSON.stringify(v));
    };
    if (o.dev && req.method === 'OPTIONS') return send(200, {});
    handle(req).then((v) => send(200, v), (e: unknown) => {
      if (e instanceof RefereeError) return send(e.status, { error: e.message });
      o.log?.('error', e);
      send(500, { error: 'failed' });
    });
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  return server;
}
