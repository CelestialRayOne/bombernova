// This player's Nova Ratings, as the menus show them (the online screen, the Hall of Fame): asked of the rating server,
// and kept as last heard so a screen shows them at once while it asks again.
import { DevRating, myStandings, type Standings } from '../net/ranked';
import { ctx } from './services';

/** The ratings, or why there are none (closed: no server yet; offline: it can't be reached). Null: not heard yet. */
export type Heard = Standings | 'closed' | 'offline' | null;
let last: Heard = null;

/** This window's id between windows of one PC. */
export const localId = `local-${Math.random().toString(36).slice(2, 10)}`;

export const lastStandings = (): Heard => last;

/** Testing without Steam: the rating server on this PC, if asked for (?rating=). */
export function devRating(): void {
  const c = ctx();
  const dev = new URLSearchParams(location.search).get('rating');
  if (dev && c.debug && !c.rating) c.rating = new DevRating(dev, localId);
}

/** Asks the rating server again. */
export async function askStandings(): Promise<Exclude<Heard, null>> {
  const r = await myStandings(ctx().rating);
  last = r;
  return r;
}
