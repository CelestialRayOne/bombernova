// Who is calling: a Steam ticket, checked with Steam itself, buys a token that lasts a few hours.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** The name our tickets are made for (the game asks Steam for one with it: electron/rating.cts). */
export const TICKET_IDENTITY = 'bombernova-rating';
export const TOKEN_LASTS = 12 * 3600_000;

/** A Steam ID from a ticket, or null when Steam doesn't vouch for it. */
export type Verify = (ticket: string) => Promise<string | null>;

/** Steam's own check (ISteamUserAuth/AuthenticateUserTicket: needs the publisher's Web API key, kept on the server). */
export function steamVerify(key: string, appId: string, get: typeof fetch = fetch): Verify {
  return async (ticket) => {
    if (!/^[0-9a-f]{20,20000}$/i.test(ticket)) return null;
    const q = new URLSearchParams({ key, appid: appId, ticket, identity: TICKET_IDENTITY });
    const res = await get(`https://partner.steam-api.com/ISteamUserAuth/AuthenticateUserTicket/v1/?${q.toString()}`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { response?: { params?: { result?: string; steamid?: string; vacbanned?: boolean; publisherbanned?: boolean } } };
    const p = body.response?.params;
    if (p?.result !== 'OK' || !p.steamid || !/^\d{5,20}$/.test(p.steamid) || p.publisherbanned || p.vacbanned) return null;
    return p.steamid;
  };
}

/** For trying it on one PC only (RATING_DEV=1): "dev:<name>" is that player. */
export const devVerify: Verify = async (ticket) => (/^dev:[\w-]{1,40}$/.test(ticket) ? ticket.slice(4) : null);

export class Tokens {
  private readonly secret: Buffer;
  private readonly now: () => number;

  constructor(secret: string | null, now: () => number = Date.now) {
    this.secret = secret ? Buffer.from(secret) : randomBytes(32);
    this.now = now;
  }

  private sign(body: string): Buffer {
    return createHmac('sha256', this.secret).update(body).digest();
  }

  make(player: string): string {
    const body = Buffer.from(JSON.stringify([player, this.now() + TOKEN_LASTS])).toString('base64url');
    return `${body}.${this.sign(body).toString('base64url')}`;
  }

  /** The player a token is for, or null (made up, or too old). */
  read(token: string): string | null {
    const [body, sig, more] = token.split('.');
    if (!body || !sig || more !== undefined) return null;
    const given = Buffer.from(sig, 'base64url');
    const real = this.sign(body);
    if (given.length !== real.length || !timingSafeEqual(given, real)) return null;
    const [player, until] = JSON.parse(Buffer.from(body, 'base64url').toString()) as [string, number];
    return until > this.now() ? player : null;
  }
}
