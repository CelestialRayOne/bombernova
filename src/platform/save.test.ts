import { describe, expect, it } from 'vitest';
import { defaultProgress } from '../core/progress';
import { DEFAULT_SAVE_KEY, LEGACY_SAVE_KEYS, localStorageSaveStore, parseProgress, sanitizeProgress } from './save';

describe('save: the rename to Bombernova (owner)', () => {
  const fakeStorage = (init: Record<string, string>) => {
    const m = new Map(Object.entries(init));
    return {
      m,
      kv: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) },
    };
  };
  const old = { ...defaultProgress(), cleared: [1, 2], gold: 777 };

  it('a Bomber Frenzy save is carried over to the new key the first time, then the old key is gone', async () => {
    const { m, kv } = fakeStorage({ [LEGACY_SAVE_KEYS[0]!]: JSON.stringify(old) });
    const p = await localStorageSaveStore(DEFAULT_SAVE_KEY, kv).load();
    expect(p.gold).toBe(777);
    expect(p.cleared).toEqual([1, 2]);
    expect(p.unlocked).toBe(3);
    expect(m.has(DEFAULT_SAVE_KEY)).toBe(true);
    expect(m.has(LEGACY_SAVE_KEYS[0]!)).toBe(false);
  });

  it('a save under the new name wins over an old one, and a reset clears both', async () => {
    const { m, kv } = fakeStorage({ [DEFAULT_SAVE_KEY]: JSON.stringify({ ...defaultProgress(), gold: 5 }), [LEGACY_SAVE_KEYS[0]!]: JSON.stringify(old) });
    const store = localStorageSaveStore(DEFAULT_SAVE_KEY, kv);
    expect((await store.load()).gold).toBe(5);
    await store.reset();
    expect(m.size).toBe(0);
    expect((await localStorageSaveStore(DEFAULT_SAVE_KEY, kv).load()).gold).toBe(defaultProgress().gold);
  });
});

describe('save: level progression (owner: no jumping ahead)', () => {
  it('a save that skipped levels (the testing level jump) comes back to the first level not cleared, keeping the rest', () => {
    const raw = { ...defaultProgress(), unlocked: 78, cleared: [1, 2, 3, 4, 10, 77], found: [2, 77], gold: 1234 };
    const p = sanitizeProgress(JSON.parse(JSON.stringify(raw)));
    expect(p.unlocked).toBe(5);
    expect(p.cleared).toEqual([1, 2, 3, 4, 10, 77]);
    expect(p.found).toEqual([2, 77]);
    expect(p.gold).toBe(1234);
  });

  it('a normal save keeps its place: the level after the last one cleared', () => {
    expect(parseProgress(JSON.stringify({ ...defaultProgress(), unlocked: 4, cleared: [1, 2, 3] })).unlocked).toBe(4);
    expect(parseProgress(JSON.stringify({ ...defaultProgress(), unlocked: 1, cleared: [] })).unlocked).toBe(1);
    expect(parseProgress(null).unlocked).toBe(1);
  });
});
