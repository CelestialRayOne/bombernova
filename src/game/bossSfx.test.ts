// Every boss move's own sound (owner, 2026-12-19): one id per boss and move, each played once the owner has installed
// a pick for it, the recycled sound until then.
import { describe, expect, it } from 'vitest';
import { nullAudio } from '../platform';
import { SFX, type SfxId } from '../platform/soundIds';
import { BOSS_DEATH_RECYCLED, BOSS_DEATH_SFX, BOSS_FX_SFX, BOSS_MOVE_SFX, bossMoveSound, ownOr, recycledFor } from './bossSfx';

// Node's file system (the game's own code is browser code, so no Node types here).
type Fs = { existsSync(p: URL): boolean; readFileSync(p: URL, enc: 'utf8'): string };
const fsModule = 'node:fs';
const { existsSync, readFileSync } = (await import(/* @vite-ignore */ fsModule)) as Fs;

const ownIds = [...Object.values(BOSS_MOVE_SFX).flatMap((m) => Object.values(m ?? {})).filter((id): id is SfxId => !!id), ...Object.values(BOSS_DEATH_SFX)];

describe('boss move sounds (src/game/bossSfx.ts)', () => {
  it('each move of each boss has an id of its own, listed with the game sounds', () => {
    expect(new Set(ownIds).size).toBe(ownIds.length);
    for (const id of ownIds) expect(SFX, id).toHaveProperty(id);
    // And every boss sound added for them is in use.
    const base = new Set(['bossRoar', 'bossShot', 'bossStomp', 'bossDeath']);
    const added = Object.keys(SFX).filter((id) => id.startsWith('boss') && !base.has(id));
    expect(added.sort()).toEqual([...ownIds].sort());
  });

  it('a move plays the recycled sound (its pitch too) until its own is installed, then its own at that volume', () => {
    const recycled = ['chargerRev', 0.8, 0.7] as const;
    expect(bossMoveSound('gearhead', 'hookAim', recycled, () => false)).toEqual({ id: 'chargerRev', vol: 0.8, rate: 0.7 });
    const has = (id: SfxId) => id === 'bossGearheadHookAim';
    expect(bossMoveSound('gearhead', 'hookAim', recycled, has)).toEqual({ id: 'bossGearheadHookAim', vol: 0.8, rate: 1 });
    // Another boss's same move keeps its own fallback until its own pick.
    expect(bossMoveSound('hydra', 'hookThrow', recycled, has)).toEqual({ id: 'chargerRev', vol: 0.8, rate: 0.7 });
    // No boss known (or a move without one): the recycled sound; neither: nothing.
    expect(bossMoveSound(undefined, 'hookAim', recycled, has)?.id).toBe('chargerRev');
    expect(bossMoveSound('gearhead', 'step', undefined, has)).toBeNull();
    expect(ownOr('bossDeathBlast', 'explodeBig', 0.85, () => false)).toEqual({ id: 'explodeBig', rate: 0.85 });
    expect(ownOr('bossDeathBlast', 'explodeBig', 0.85, () => true)).toEqual({ id: 'bossDeathBlast' });
  });

  it('the moves the owner took the sound off make none (2026-12-20), whatever the others with that move play', () => {
    const silent: [string, string][] = [['leviathan', 'chargeAim'], ['locomotor', 'chargeAim'], ['hydra', 'chargeAim'], ['hydra', 'hookAim'],
      ['hive', 'chargeAim'], ['prism', 'cage'], ['hive', 'pillar'], ['reaper', 'chaos'], ['reaper', 'realm']];
    for (const [kind, what] of silent) {
      const k = kind as keyof typeof BOSS_MOVE_SFX;
      const w = what as keyof typeof BOSS_FX_SFX;
      expect(BOSS_MOVE_SFX[k]?.[w], `${kind} ${what}`).toBeNull();
      expect(bossMoveSound(k, w, BOSS_FX_SFX[w], () => true), `${kind} ${what}`).toBeNull();
    }
    // The Hauler's charge-up keeps its sound, and the Inferno Core lays its bombs with the cadet's own.
    expect(bossMoveSound('hauler', 'chargeAim', BOSS_FX_SFX.chargeAim, () => true)?.id).toBe('bossHaulerChargeAim');
    expect(BOSS_FX_SFX.bombs).toEqual(['bombPlace', 0.9, 1]);
  });

  it('every own id knows the sound the game plays for it now: the picker\'s row 00 (owner, 2026-12-19)', () => {
    for (const [kind, moves] of Object.entries(BOSS_MOVE_SFX)) {
      for (const [what, id] of Object.entries(moves ?? {})) {
        if (!id) continue;
        const r = BOSS_FX_SFX[what as keyof typeof BOSS_FX_SFX];
        expect(r, `${kind} ${what}`).toBeDefined();
        expect(recycledFor(id)).toBe(r);
        // The borrowed sound is an installed one, so row 00 has a file to play.
        expect(existsSync(new URL(`../assets/sfx/${r![0]}-1.wav`, import.meta.url)), r![0]).toBe(true);
      }
    }
    expect(recycledFor(BOSS_DEATH_SFX.blast)).toEqual(['explodeBig', 1, 0.85]);
    expect(recycledFor(BOSS_DEATH_SFX.crackle)).toBe(BOSS_DEATH_RECYCLED.crackle);
    expect(recycledFor('explode')).toBeUndefined();
  });

  it('every own id has its candidate search, from the sound it plays now (owner, 2026-12-19: "do it properly")', () => {
    // scripts/match-sfx.mjs starts from the recycled sound's own recording (Freesound's similar sounds), found by its
    // credit; then its queries. A move without either would get no candidates.
    const cfg = JSON.parse(readFileSync(new URL('../../scripts/sfx-match.json', import.meta.url), 'utf8')) as Record<string, { queries?: string[] }>;
    const credits = readFileSync(new URL('../../CREDITS.md', import.meta.url), 'utf8');
    for (const id of ownIds) {
      expect(cfg[id]?.queries?.length ?? 0, id).toBeGreaterThanOrEqual(8);
      const src = recycledFor(id)![0];
      expect(credits, `${id}: ${src} has a Freesound credit`).toMatch(new RegExp(`\\| \`${src}\` \\| \`sfx/${src}-1\\.wav\` \\| \\[[^\\]]*\\]\\(https://freesound\\.org/people/[^/]+/sounds/\\d+/\\)`));
    }
    expect(Object.keys(cfg).filter((k) => !k.startsWith('_')).sort()).toEqual([...ownIds].sort());
  });

  it('a move the owner named the kind of sound for is searched for that kind, from game sounds of it (2026-12-20)', () => {
    type Cfg = { refs?: string[]; match?: [string, number][]; require?: string[] };
    const cfg = JSON.parse(readFileSync(new URL('../../scripts/sfx-match.json', import.meta.url), 'utf8')) as Record<string, Cfg>;
    const credits = readFileSync(new URL('../../CREDITS.md', import.meta.url), 'utf8');
    const named = ['bossGearheadHookThrow', 'bossGearheadHooked', 'bossHaulerCharge'];
    for (const id of named) {
      const c = cfg[id]!;
      // The kind is required in every candidate's title or tags, and scored against sounds of it in the game.
      expect(c.require?.length ?? 0, id).toBeGreaterThan(5);
      expect(c.match?.length ?? 0, id).toBeGreaterThan(0);
      for (const [ref, rate] of c.match!) {
        const file = /-\d+$/.test(ref) ? ref : `${ref}-1`;
        expect(existsSync(new URL(`../assets/sfx/${file}.wav`, import.meta.url)), `${id}: ${ref} is installed`).toBe(true);
        expect(rate, ref).toBeGreaterThan(0);
      }
      // Its Freesound similar sounds start from those same recordings.
      for (const ref of c.refs ?? []) expect(credits, `${id}: ${ref} credited`).toContain(`| \`sfx/${/-\d+$/.test(ref) ? ref : `${ref}-1`}.wav\` |`);
    }
    // Every other move is matched to its current sound.
    for (const [id, c] of Object.entries(cfg)) if (!id.startsWith('_') && !named.includes(id)) expect(c.match, id).toBeUndefined();
  });

  it('the audio knows which sounds are installed: exactly those with a file in src/assets/sfx', () => {
    const audio = nullAudio();
    for (const id of Object.keys(SFX) as SfxId[]) {
      expect(audio.has(id), id).toBe(existsSync(new URL(`../assets/sfx/${id}-1.wav`, import.meta.url)));
    }
    expect(audio.has('explode')).toBe(true);
  });
});
