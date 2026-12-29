import { describe, expect, it } from 'vitest';
import { RatingClient, ratingUrl } from './rating.cts';

describe('the rating server from the desktop app (electron/rating.cts)', () => {
  const server = (answer: (path: string, token: string | null) => [number, unknown]) => {
    const seen: string[] = [];
    const get = (async (u: string, o: RequestInit) => {
      const path = new URL(u).pathname;
      seen.push(`${o.method} ${path}`);
      const auth = (o.headers as Record<string, string>).authorization ?? null;
      const [status, body] = answer(path, auth && auth.slice(7));
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    return { seen, get };
  };

  it('logs in once with a Steam ticket (let go of after), and again when the token has run out', async () => {
    let n = 0;
    let valid = '';
    const s = server((path, token) => (path === '/v1/login' ? [200, { token: (valid = `t${++n}`) }] : token === valid ? [200, { hi: 1 }] : [401, {}]));
    let held = 0;
    const c = new RatingClient('https://x', async () => (held++, { ticket: 'ab', done: () => void held-- }), s.get);
    expect(await Promise.all([c.call('me', {}), c.call('beat', { match: 'm' })])).toEqual([{ ok: true, data: { hi: 1 } }, { ok: true, data: { hi: 1 } }]);
    expect(s.seen).toEqual(['POST /v1/login', 'GET /v1/me', 'POST /v1/match/beat']);
    valid = 'expired';
    expect((await c.call('me', {})).ok).toBe(true);
    expect(n).toBe(2);
    expect(held).toBe(0);
  });

  it('says why there is no answer: no server yet, out of reach, refused; and only its own calls go out', async () => {
    const ticket = async () => ({ ticket: 'ab', done() {} });
    expect(await new RatingClient(null, ticket).call('me', {})).toEqual({ ok: false, error: 'closed' });
    expect(await new RatingClient('https://x', null).call('me', {})).toEqual({ ok: false, error: 'closed' });
    const down = (async () => Promise.reject(new Error('down'))) as unknown as typeof fetch;
    expect(await new RatingClient('https://x', ticket, down).call('me', {})).toEqual({ ok: false, error: 'offline' });
    const s = server((path) => (path === '/v1/login' ? [200, { token: 't' }] : [404, {}]));
    const c = new RatingClient('https://x', ticket, s.get);
    expect(await c.call('result', {})).toEqual({ ok: false, error: 'refused' });
    const before = s.seen.length;
    for (const bad of ['constructor', '../admin', 5, null]) expect(await c.call(bad, {})).toEqual({ ok: false, error: 'refused' });
    expect(await c.call('result', { x: 'y'.repeat(20_000) })).toEqual({ ok: false, error: 'refused' });
    expect(s.seen.length).toBe(before);
  });

  it('an address is https, or this very PC', () => {
    expect(ratingUrl(undefined)).toBeNull();
    expect(ratingUrl('https://rating.example/')).toBe('https://rating.example');
    expect(ratingUrl('http://127.0.0.1:8790')).toBe('http://127.0.0.1:8790');
    expect(ratingUrl('http://rating.example')).toBeNull();
    expect(ratingUrl('nonsense')).toBeNull();
  });
});
