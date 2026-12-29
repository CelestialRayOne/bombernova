// The rating server (owner, 2026-12-29: a small server so ratings can't be made up). Run: npm run server (see README.md).
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { devVerify, steamVerify, Tokens } from './auth.ts';
import { ratingServer } from './http.ts';
import { Referee } from './referee.ts';
import { Store } from './store.ts';

const env = process.env;
const dev = env.RATING_DEV === '1';
const port = Number(env.PORT ?? 8790);
// Trying it on one PC: nobody else can reach it.
const host = env.HOST ?? (dev ? '127.0.0.1' : '0.0.0.0');
const file = env.RATING_DB ?? (dev ? ':memory:' : 'data/ratings.db');

const need = (name: string): string => {
  const v = env[name];
  if (!v) {
    console.error(`${name} is not set (see server/README.md)`);
    process.exit(1);
  }
  return v;
};
if (dev && host !== '127.0.0.1') {
  console.error('RATING_DEV lets anyone be anyone: only on this PC (HOST=127.0.0.1)');
  process.exit(1);
}
const verify = dev ? devVerify : steamVerify(need('STEAM_WEB_API_KEY'), need('STEAM_APP_ID'));
const secret = dev ? null : need('RATING_SECRET');
if (secret !== null && secret.length < 32) {
  console.error('RATING_SECRET must be at least 32 characters');
  process.exit(1);
}

if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
const store = new Store(file);
const referee = new Referee(store);
const server = ratingServer({ referee, tokens: new Tokens(secret), verify, dev, proxied: env.PROXIED === '1', log: (...p) => console.error(new Date().toISOString(), ...p) });
const sweep = setInterval(() => referee.sweep(), 10_000);
server.listen(port, host, () => console.log(`rating server on http://${host}:${port}${dev ? ' (trying it out: dev tickets, nothing kept)' : ''}`));

const stop = () => {
  clearInterval(sweep);
  server.close(() => {
    store.close();
    process.exit(0);
  });
  server.closeIdleConnections();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
