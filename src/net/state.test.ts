import { describe, expect, it } from 'vitest';
import { createBattle, type BattleSpec } from '../core/battle';
import { levelType } from '../core/levels';
import { defaultProgress, loadoutOf } from '../core/progress';
import { Rng } from '../core/rng';
import { createLevel, step } from '../core/sim';
import { createSurvival } from '../core/survival';
import { SPECIAL_TYPES, type LevelType } from '../core/types';
import type { Input, World } from '../core/world';
import { inputStream } from './testkit';
import { decodeWorld, encodeWorld, hashWorld, restore, snapshot } from './state';

const battle = (over: Partial<BattleSpec> = {}): World =>
  createBattle({
    type: 'conveyor', escalating: true, powerups: 0.5, specials: 0.3, suddenDeath: true, teams: false, seed: 99,
    seats: [{ bot: null, team: 0 }, { bot: null, team: 0 }, { bot: 'hard', team: 0 }, { bot: 'normal', team: 0 }, { bot: 'easy', team: 0 }, { bot: null, team: 0 }], ...over,
  });

/** One of every kind of world online play could run: Battle on every level type, Survival, a campaign level. */
function worlds(): { name: string; make: () => World; people: number }[] {
  const out: { name: string; make: () => World; people: number }[] = [];
  for (const type of ['regular', ...SPECIAL_TYPES] as LevelType[]) {
    out.push({ name: `battle ${type}`, make: () => battle({ type, seed: 7 + type.length }), people: 3 });
  }
  out.push({ name: 'survival toxic, escalating, 3 cadets', make: () => createSurvival({ type: 'toxic', escalating: true, players: 3, seed: 5 }), people: 3 });
  out.push({ name: 'survival water', make: () => createSurvival({ type: 'water', escalating: false, players: 2, seed: 6 }), people: 2 });
  out.push({ name: 'campaign level 23', make: () => createLevel(23, loadoutOf(defaultProgress())), people: 1 });
  out.push({ name: 'campaign boss 40', make: () => createLevel(40, loadoutOf(defaultProgress())), people: 1 });
  const ice = Array.from({ length: 150 }, (_, i) => i + 1).find((l) => levelType(l) === 'ice')!;
  out.push({ name: 'campaign ice', make: () => createLevel(ice, loadoutOf(defaultProgress())), people: 1 });
  return out;
}

const play = (w: World, next: () => Input[], frames: number, each?: (f: number) => void): void => {
  for (let f = 0; f < frames; f++) {
    step(w, next());
    w.events.length = 0;
    each?.(f);
  }
};

describe('online play: the game state (src/net/state.ts)', { timeout: 120_000 }, () => {
  it('the same seed and the same inputs: the same state, step after step, in every kind of world', () => {
    for (const k of worlds()) {
      const a = k.make();
      const b = k.make();
      const ia = inputStream(31, k.people);
      const ib = inputStream(31, k.people);
      expect(hashWorld(a), k.name).toBe(hashWorld(b));
      for (let f = 0; f < 600; f++) {
        step(a, ia());
        step(b, ib());
        a.events.length = 0;
        b.events.length = 0;
        if (f % 20 === 0) expect(hashWorld(a), `${k.name} at step ${f}`).toBe(hashWorld(b));
      }
      expect(hashWorld(a), k.name).toBe(hashWorld(b));
    }
  });

  it('the checksum sees any change: a cadet a millionth of a tile over, a used random number, a broken brick', () => {
    const w = battle();
    const h = hashWorld(w);
    w.players[1]!.x += 1e-6;
    expect(hashWorld(w)).not.toBe(h);
    w.players[1]!.x -= 1e-6;
    // Floating point: back to the very same number is the same checksum.
    expect(hashWorld(w)).toBe(hashWorld(battle()));
    w.rng.next();
    expect(hashWorld(w)).not.toBe(h);
    const v = battle();
    v.tiles[v.tiles.findIndex((t) => t === 2)] = 0;
    expect(hashWorld(v)).not.toBe(h);
    // What isn't the game's state doesn't count: the camera's view and the events on their way to the screen.
    const u = battle();
    u.viewX0 = 3;
    u.viewX1 = 9;
    u.events.push({ e: 'step' });
    expect(hashWorld(u)).toBe(h);
  });

  it('rolling back: a snapshot put back is the very state it was, and the game goes on from it the same way', () => {
    for (const k of worlds()) {
      const w = k.make();
      const next = inputStream(77, k.people);
      play(w, next, 200);
      const keepPlayer = w.player;
      const snap = snapshot(w);
      const at = hashWorld(w);
      // The way it goes from here...
      const inputs = Array.from({ length: 120 }, () => next());
      const path: number[] = [];
      for (const i of inputs) {
        step(w, i);
        w.events.length = 0;
        path.push(hashWorld(w));
      }
      // ...rolled back, twice over, to the same step: the same state and the same way on, every step.
      for (let round = 0; round < 2; round++) {
        restore(w, snap);
        expect(hashWorld(w), k.name).toBe(at);
        inputs.forEach((i, f) => {
          step(w, i);
          w.events.length = 0;
          expect(hashWorld(w), `${k.name}: step ${f} after rolling back`).toBe(path[f]);
        });
      }
      // The same world object (the screen keeps it), its insides new and still tied together as they were.
      expect(w.player).toBe(w.players[0]);
      expect(w.player).not.toBe(keepPlayer);
      expect(w.rng).toBeInstanceOf(Rng);
      // The snapshot itself is untouched by all this.
      expect(hashWorld(snap)).toBe(at);
    }
  });

  it('the text form for a peer out of step: the very same state, and it plays on the same', () => {
    for (const k of worlds()) {
      const w = k.make();
      const next = inputStream(5, k.people);
      play(w, next, 300);
      const text = encodeWorld(w);
      const back = decodeWorld(text);
      expect(hashWorld(back), k.name).toBe(hashWorld(w));
      expect(back.player).toBe(back.players[0]);
      expect(back.rng).toBeInstanceOf(Rng);
      for (let f = 0; f < 120; f++) {
        const i = next();
        step(w, i);
        step(back, i);
        w.events.length = 0;
        back.events.length = 0;
      }
      expect(hashWorld(back), k.name).toBe(hashWorld(w));
    }
  });

  it('numbers JSON cannot hold come through: infinities, NaN, -0, and undefined fields', () => {
    const w = battle({ suddenDeath: false });
    expect(w.battle!.sdAt).toBe(Infinity);
    (w as unknown as { probe: unknown }).probe = { a: NaN, b: -0, c: -Infinity, d: undefined, e: [undefined, 1] };
    const back = decodeWorld(encodeWorld(w)) as World & { probe: Record<string, unknown> };
    expect(back.battle!.sdAt).toBe(Infinity);
    expect(back.probe.a).toBeNaN();
    expect(Object.is(back.probe.b, -0)).toBe(true);
    expect(back.probe.c).toBe(-Infinity);
    expect('d' in back.probe).toBe(true);
    expect(back.probe.e).toEqual([undefined, 1]);
    expect(hashWorld(back)).toBe(hashWorld(w));
  });

  it('text from a peer is never trusted: anything malformed is refused, never half-read', () => {
    const good = encodeWorld(battle());
    for (const bad of [
      '', 'null', '{}', '[1,2]', good.slice(0, good.length / 2), '{"players":[],"rng":{"$rng":1}}',
      '{"$ref":3}', '{"a":{"$n":"lots"}}', '{"a":{"$t":"Function","b":""}}', '{"a":{"$m":[[1]]}}',
    ]) {
      expect(() => decodeWorld(bad), bad.slice(0, 40)).toThrow();
    }
  });

  it('cheap enough to keep a copy of every step and roll back many in one frame', () => {
    const w = battle();
    play(w, inputStream(3, 3), 600);
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) snapshot(w);
    const snapMs = (performance.now() - t0) / 50;
    const t1 = performance.now();
    for (let i = 0; i < 50; i++) hashWorld(w);
    const hashMs = (performance.now() - t1) / 50;
    // Measured about 0.2 ms each on the dev PC; generous bounds, so a slow test machine doesn't fail it.
    expect(snapMs).toBeLessThan(3);
    expect(hashMs).toBeLessThan(3);
  });
});
