import { describe, expect, it } from 'vitest';
import { switchCampaign } from '../core/hardcore';
import { defaultProgress, toggleCheat } from '../core/progress';
import { buySkin } from '../core/skins';
import { bridgeSaveStore, DEFAULT_SAVE_KEY, LEGACY_SAVE_KEYS, localStorageSaveStore, parseProgress, sanitizeProgress } from './save';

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

describe('save: the desktop app keeps it in a file (through the bridge)', () => {
  const fakeBridge = () => {
    const files = new Map<string, string>();
    const writes: string[] = [];
    return {
      files,
      writes,
      bridge: {
        readSave: async (n: 'progress') => files.get(n) ?? null,
        writeSave: async (n: 'progress', d: string) => {
          writes.push(n);
          files.set(n, d);
        },
        removeSave: async (n: 'progress') => {
          files.delete(n);
        },
      },
    };
  };

  it('a new player starts fresh; progress and the mode setups are written and read back', async () => {
    const { bridge, files, writes } = fakeBridge();
    const store = bridgeSaveStore(bridge);
    const p = await store.load();
    expect(p).toEqual(defaultProgress());
    p.gold = 99;
    p.cleared = [1];
    p.modes.battle.arena = 'train';
    p.modes.battle.powerups = 0.7;
    await store.save(p);
    expect(writes).toEqual(['progress']);
    const back = await bridgeSaveStore(bridge).load();
    expect(back.gold).toBe(99);
    expect(back.unlocked).toBe(2);
    expect(back.modes.battle.arena).toBe('train');
    expect(back.modes.battle.powerups).toBe(0.7);
    await store.reset();
    expect(files.size).toBe(0);
  });

  it('a damaged file never crashes the game, and a failing disk keeps the session going', async () => {
    const { bridge, files } = fakeBridge();
    files.set('progress', '{not json');
    expect((await bridgeSaveStore(bridge).load()).gold).toBe(0);
    const broken = { ...bridge, writeSave: async () => { throw new Error('disk full'); } };
    const store = bridgeSaveStore(broken);
    const p = await store.load();
    p.gold = 5;
    await expect(store.save(p)).resolves.toBeUndefined();
    expect((await store.load()).gold).toBe(0); // the load reads the file again (still the damaged one)
  });

  it('a save from before the mode setups gets the defaults', () => {
    const old = { ...defaultProgress() } as Record<string, unknown>;
    delete old.modes;
    expect(sanitizeProgress(JSON.parse(JSON.stringify(old))).modes).toEqual(defaultProgress().modes);
  });
});

describe('save: Cosmetics (owner, 2026-12-17)', () => {
  it('looks bought and worn are kept; a save from before Cosmetics gets the usual looks', () => {
    const p = defaultProgress();
    p.gold = 1e9;
    expect(buySkin(p, 'cadet:7') && buySkin(p, 'bomb:white')).toBe(true);
    p.skins.goldOverBomb = true;
    expect(sanitizeProgress(JSON.parse(JSON.stringify(p))).skins).toEqual(p.skins);
    const old = JSON.parse(JSON.stringify(defaultProgress()));
    delete old.skins;
    expect(sanitizeProgress(old).skins).toEqual(defaultProgress().skins);
  });

  it('a save from the first build with looks keeps its looks, with the Golden Flame switches off (owner)', () => {
    const raw = JSON.parse(JSON.stringify(defaultProgress()));
    raw.skins = { owned: ['cadet:2', 'bomb:blue'], cadet: 2, flame: 'fire', bomb: 'blue', goldFlame: true, goldBomb: true };
    expect(sanitizeProgress(raw).skins).toEqual({
      owned: ['cadet:2', 'bomb:blue'], cadet: 2, flame: 'fire', bomb: 'blue', goldOverFlame: false, goldOverBomb: false,
    });
  });
});

describe('save: level progression (owner: no jumping ahead)', () => {
  it('a save that skipped levels (the testing level jump) comes back to the first level not cleared, keeping the rest', () => {
    const raw = { ...defaultProgress(), unlocked: 78, cleared: [1, 2, 3, 4, 10, 77], found: [2, 77], prized: [10, 10, 999, 'x'], gold: 1234 };
    const p = sanitizeProgress(JSON.parse(JSON.stringify(raw)));
    expect(p.unlocked).toBe(5);
    expect(p.cleared).toEqual([1, 2, 3, 4, 10, 77]);
    expect(p.found).toEqual([2, 77]);
    expect(p.prized).toEqual([10]);
    expect(p.gold).toBe(1234);
  });

  it('a normal save keeps its place: the level after the last one cleared', () => {
    expect(parseProgress(JSON.stringify({ ...defaultProgress(), unlocked: 4, cleared: [1, 2, 3] })).unlocked).toBe(4);
    expect(parseProgress(JSON.stringify({ ...defaultProgress(), unlocked: 1, cleared: [] })).unlocked).toBe(1);
    expect(parseProgress(null).unlocked).toBe(1);
  });
});

describe('save: Echo Bombs and the cheat (owner, 2026-12-16)', () => {
  it('a save with Cluster Bombs has Echo Bombs instead, still equipped', () => {
    const raw = { ...defaultProgress(), owned: ['cluster', 'kick'], equipped: { bomb: 'cluster', move: null, flame: null, util: 'kick' } };
    const p = parseProgress(JSON.stringify(raw));
    expect(p.owned).toEqual(['echo', 'kick']);
    expect(p.equipped.bomb).toBe('echo');
  });

  it('the cheat survives saving and loading, and switching it off after a reload brings the old save back', () => {
    const p = { ...defaultProgress(), gold: 321, cleared: [1, 2] };
    p.unlocked = 3;
    const before = JSON.stringify(p);
    toggleCheat(p);
    const loaded = parseProgress(JSON.stringify(p));
    expect(loaded.cheat).toBeDefined();
    expect(loaded.basic.range).toBe(p.basic.range);
    toggleCheat(loaded);
    expect(JSON.stringify(loaded)).toBe(before);
  });

  it('a damaged cheat copy is dropped rather than wiping the save when the cheat is switched off', () => {
    const p = parseProgress(JSON.stringify({ ...defaultProgress(), gold: 50, cheat: { version: 99 } }));
    expect(p.cheat).toBeUndefined();
    expect(p.gold).toBe(50);
  });
});

describe('save: hardcore, a second campaign (owner, 2026-12-19)', () => {
  it('a save from before hardcore is the softcore campaign, kept as it was, with no hardcore campaign yet', () => {
    // As written by the build before: none of the hardcore fields.
    const raw: Record<string, unknown> = { ...defaultProgress(), gold: 4_321, cleared: [1, 2, 3], basic: { damage: 5, hp: 2, range: 1, speed: 0, bombs: 1 }, owned: ['kick'] };
    for (const k of ['campaign', 'earned', 'shelf', 'vault', 'hcBest', 'hcFalls']) delete raw[k];
    const p = parseProgress(JSON.stringify(raw));
    expect(p.campaign).toBe('soft');
    expect(p.gold).toBe(4_321);
    expect(p.cleared).toEqual([1, 2, 3]);
    expect(p.basic.damage).toBe(5);
    expect(p.owned).toEqual(['kick']);
    expect(p.shelf).toBeNull();
    expect(p.vault).toBe(0);
    expect(p.hcFalls).toBe(0);
  });

  it('both campaigns, the vault and the records come back from a save, each campaign its own', () => {
    const p = { ...defaultProgress(), gold: 900, cleared: [1, 2] };
    p.unlocked = 3;
    p.basic.damage = 4;
    switchCampaign(p, 'hard');
    p.gold = 75;
    p.earned = 300;
    p.cleared = [1];
    p.unlocked = 2;
    p.found = [1];
    p.vault = 12_345;
    p.hcBest = 9;
    p.hcFalls = 3;
    const back = parseProgress(JSON.stringify(p));
    expect(back).toEqual(p);
    expect(back.shelf).toMatchObject({ gold: 900, cleared: [1, 2], unlocked: 3 });
    expect(back.shelf!.basic.damage).toBe(4);
  });

  it('a damaged or hand-edited shelf never crashes the game and gives no free progress', () => {
    const raw = { ...defaultProgress(), campaign: 'hard', vault: -5, shelf: { gold: 'lots', cleared: [1, 999, 2], basic: { damage: 1e9 } } };
    const p = parseProgress(JSON.stringify(raw));
    expect(p.campaign).toBe('hard');
    expect(p.vault).toBe(0);
    expect(p.shelf!.gold).toBe(0);
    expect(p.shelf!.cleared).toEqual([1, 2]);
    expect(p.shelf!.unlocked).toBe(3);
    expect(p.shelf!.basic.damage).toBe(0);
    expect(parseProgress(JSON.stringify({ ...defaultProgress(), campaign: 'nightmare' })).campaign).toBe('soft');
  });

  it('Enter is the chat key (owner, 2026-12-29): player 2 of an older save bombs with / instead, and a player 1 who used Enter keeps it', () => {
    const old = (keys: Record<string, string[]>, keys2: Record<string, string[]>) => {
      const p = defaultProgress();
      const k: Record<string, string[]> = { ...p.settings.keys, ...keys };
      if (!keys.chat) delete k.chat;
      return parseProgress(JSON.stringify({ ...p, settings: { ...p.settings, keys: k, keys2: { ...p.settings.keys2, ...keys2 } } })).settings;
    };
    const a = old({}, { bomb: ['Enter', 'Numpad0'] });
    expect(a.keys.chat).toEqual(['Enter']);
    expect(a.keys2!.bomb).toEqual(['Slash', 'Numpad0']);
    const b = old({ bomb: ['Enter'] }, { bomb: ['Numpad0'] });
    expect(b.keys.bomb).toEqual(['Enter']);
    expect(b.keys.chat).toEqual(['KeyT']);
    // Chosen since: left as it is.
    const c = old({ chat: ['KeyT'] }, { bomb: ['Enter'] });
    expect(c.keys2!.bomb).toEqual(['Enter']);
  });

  it('muted players are kept; nonsense in the list is not', () => {
    const p = defaultProgress();
    p.settings.muted = [{ id: '7656', name: 'BOB' }];
    expect(parseProgress(JSON.stringify(p)).settings.muted).toEqual([{ id: '7656', name: 'BOB' }]);
    const raw = { ...p, settings: { ...p.settings, muted: [{ id: 5 }, null, { id: 'x', name: 'y'.repeat(99) }] } };
    expect(parseProgress(JSON.stringify(raw)).settings.muted).toEqual([]);
  });
});
