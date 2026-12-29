// The rating server, from the desktop app (owner, 2026-12-29: ranked play needs a small server). The game page has no
// internet access of its own: it asks here, and only for these calls. Who we are is a Steam ticket, which the server
// checks with Steam (server/auth.ts).

/** Where the server is. Empty until there is one (at release): ranked play then says it opens later. */
const RATING_URL = '';
/** The name tickets are made for (server/auth.ts TICKET_IDENTITY). */
const TICKET_IDENTITY = 'bombernova-rating';

const CALLS: Readonly<Record<string, string>> = {
  me: '/v1/me', start: '/v1/match/start', beat: '/v1/match/beat', leave: '/v1/match/leave', result: '/v1/match/result', outcome: '/v1/match/outcome',
};
const MAX_BODY = 16 * 1024;
const TIMEOUT = 8000;

export type RatingAnswer = { ok: true; data: unknown } | { ok: false; error: 'closed' | 'offline' | 'refused' };

/** A Steam ticket for the server (hex), and letting it go once used; null: Steam gave none. */
export type TicketSource = () => Promise<{ ticket: string; done(): void } | null>;

/** The parts of steamworks-ffi-node's SteamworksSDK this uses. */
export interface TicketSdk {
  user: {
    getAuthTicketForWebApi(identity: { genericString: string }): Promise<{ success: boolean; authTicket: number; ticketHex: string }>;
    cancelAuthTicket(t: number): void;
  };
}
export function steamTickets(sdk: TicketSdk): TicketSource {
  return async () => {
    const t = await sdk.user.getAuthTicketForWebApi({ genericString: TICKET_IDENTITY });
    return t.success && t.ticketHex ? { ticket: t.ticketHex, done: () => sdk.user.cancelAuthTicket(t.authTicket) } : null;
  };
}

/** The server's address: this build's, or another to try (BOMBERNOVA_RATING_URL). Https only, except on this PC. */
export function ratingUrl(override: string | undefined): string | null {
  const raw = override || RATING_URL;
  try {
    const u = new URL(raw);
    const here = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
    return u.protocol === 'https:' || (u.protocol === 'http:' && here) ? raw.replace(/\/+$/, '') : null;
  } catch {
    return null;
  }
}

export class RatingClient {
  private token: Promise<string> | null = null;

  constructor(private readonly url: string | null, private readonly tickets: TicketSource | null, private readonly get: typeof fetch = fetch) {}

  /** Whether there is a server to ask (and a Steam to say who we are). */
  get open(): boolean {
    return this.url !== null && this.tickets !== null;
  }

  async call(op: unknown, body: unknown): Promise<RatingAnswer> {
    if (!this.url || !this.tickets) return { ok: false, error: 'closed' };
    const path = typeof op === 'string' && Object.hasOwn(CALLS, op) ? CALLS[op]! : null;
    const text = JSON.stringify(typeof body === 'object' && body !== null ? body : {});
    if (!path || text.length > MAX_BODY) return { ok: false, error: 'refused' };
    try {
      let res = await this.ask(path, text, await this.login());
      if (res.status === 401) {
        // The token ran out: a new one, once.
        this.token = null;
        res = await this.ask(path, text, await this.login());
      }
      if (res.ok) return { ok: true, data: await res.json() };
      return { ok: false, error: res.status >= 500 || res.status === 429 ? 'offline' : 'refused' };
    } catch {
      return { ok: false, error: 'offline' };
    }
  }

  private ask(path: string, body: string, token: string): Promise<Response> {
    const get = path === CALLS.me;
    return this.get(this.url + path, {
      method: get ? 'GET' : 'POST', ...(get ? {} : { body }),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(TIMEOUT),
    });
  }

  /** One login at a time, kept until it runs out. */
  private login(): Promise<string> {
    this.token ??= this.newToken().catch((e: unknown) => {
      this.token = null;
      throw e;
    });
    return this.token;
  }

  private async newToken(): Promise<string> {
    const t = await this.tickets!();
    if (!t) throw new Error('no ticket');
    try {
      const res = await this.get(`${this.url}/v1/login`, {
        method: 'POST', body: JSON.stringify({ ticket: t.ticket }), headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(TIMEOUT),
      });
      if (!res.ok) throw new Error(`login ${res.status}`);
      return ((await res.json()) as { token: string }).token;
    } finally {
      t.done();
    }
  }
}
