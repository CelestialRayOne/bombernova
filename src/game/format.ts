// How numbers read on screen: times, scraps and scores. Kept free of Phaser so they can be tested (src/game/format.test.ts);
// src/game/ui.ts passes them on.

/** m:ss (h:mm:ss past an hour). */
export function clockOf(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * Scraps, short: every figure below 10,000, then thousands, millions and billions to three figures at most, without
 * trailing zeros (77K, 1.7M, 7.7M: the prices in Cosmetics). What would round up to 1000 of a unit is one of the next
 * (999,999 is 1M, not 1000K).
 */
export function formatGold(n: number): string {
  const trim = (s: string) => s.replace(/\.0+$|(\.\d*[1-9])0+$/, '$1');
  const short = (v: number) => trim(v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2));
  if (n >= 999.5e6) return `${short(n / 1e9)}B`;
  if (n >= 999.5e3) return `${short(n / 1e6)}M`;
  if (n >= 1e4) return `${short(n / 1e3)}K`;
  return String(Math.round(n));
}

/** A score in full, the thousands set apart with commas (123,456): the same on every PC, whatever its language. */
export function formatScore(n: number): string {
  const s = String(Math.max(0, Math.round(n)));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Today's date, as the scoreboards keep it (YYYY-MM-DD, local time). */
export function dayOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
