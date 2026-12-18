import { describe, expect, it } from 'vitest';
import { createBattle, type BattleSpec } from './battle';
import { escalate, HARDEST_LEVEL } from './escalate';
import { blackIcePatches, laserBeams, padPairs, quantumShare, toxicPools, trainTracks } from './gen';
import { deadlyIn, GROW_WARN, regions } from './grow';
import { typeIntensity } from './levels';
import { BATTLE_PEAK } from './modes';
import { step } from './sim';
import { createSurvival } from './survival';
import { type LevelType, Tile } from './types';
import { NO_INPUT, type World } from './world';

const battle = (type: LevelType, over: Partial<BattleSpec> = {}): World => createBattle({
  type, escalating: true, powerups: 0.5, specials: 0.1, suddenDeath: false, teams: false,
  seats: [{ bot: null, team: 0 }, { bot: 'normal', team: 0 }], seed: 777, ...over,
});

/** Runs the hazards' clock from 0 to past their peak in steps of `dt`, everything else frozen. */
function grow(w: World, dt = 0.25): void {
  const st = w.battle ?? w.survival!;
  for (let t = 0; t <= st.peak * 1.6; t += dt) {
    w.time = t;
    escalate(w, st.hazardFrom, t / st.peak);
    w.events.length = 0;
  }
}

const pools = (w: World): number => {
  const t = w.hazards.toxic!;
  const seen = new Uint8Array(t.length);
  let n = 0;
  for (let i = 0; i < t.length; i++) {
    if (!t[i] || seen[i]) continue;
    n++;
    const q = [i];
    seen[i] = 1;
    while (q.length) {
      const c = q.pop()!;
      for (const k of [c - 1, c + 1, c - w.W, c + w.W]) if (t[k] && !seen[k]) {
        seen[k] = 1;
        q.push(k);
      }
    }
  }
  return n;
};

describe('Escalating hazards grow the arena too (owner, 2026-12-18: no extra tracks, black ice or quantum walls came)', () => {
  for (const make of [(t: LevelType) => battle(t), (t: LevelType) => createSurvival({ type: t, escalating: true, players: 1, seed: 99 })]) {
    const mode = make('ice').mode;
    it(`${mode}: each type ends with the hardest campaign version's amount of it`, () => {
      const W = make('ice').W;
      const I = typeIntensity(HARDEST_LEVEL, 'laser');
      const ice = make('ice');
      expect(ice.hazards.blackIce ?? null).toBe(null);
      grow(ice);
      expect(ice.hazards.growth!.filter((g) => g.kind === 'blackIce' && g.done)).toHaveLength(blackIcePatches(HARDEST_LEVEL, W));
      expect([...ice.hazards.blackIce!].filter(Boolean).length).toBeGreaterThan(20);

      const q = make('quantum');
      grow(q);
      let steel = 0;
      let quantum = 0;
      for (let i = 0; i < q.tiles.length; i++) {
        if (q.tiles[i] === Tile.Quantum) quantum++;
        if (q.tiles[i] === Tile.Hard) steel++;
      }
      // Walled-in steel stays steel, so a little under the share counted over all of it.
      expect(quantum / (quantum + steel)).toBeGreaterThan(quantumShare(1) - 0.08);

      const l = make('laser');
      const beams0 = l.hazards.beams.length;
      const areas = regions(l);
      grow(l);
      expect(l.hazards.beams.length).toBe(beams0 + laserBeams(I, W) - laserBeams(0, W));
      // Never in the way: no part of the arena cut off that wasn't already.
      expect(regions(l)).toBeLessThanOrEqual(areas);

      const p = make('teleport');
      const pads0 = p.hazards.pads.length;
      grow(p);
      expect(p.hazards.pads.length).toBe(pads0 + 2 * (padPairs(I, W) - padPairs(0, W)));
      // Pairs of their own, each pad partnered with the other.
      for (const pd of p.hazards.pads) expect(p.hazards.pads.find((o) => o.id === pd.partner)?.partner).toBe(pd.id);

      const t = make('toxic');
      const pools0 = pools(t);
      const areas0 = regions(t);
      grow(t);
      expect(pools(t)).toBeGreaterThanOrEqual(pools0 + toxicPools(I, W) - toxicPools(0, W) - 1);
      expect(regions(t)).toBeLessThanOrEqual(areas0);

      const tr = make('train');
      expect(tr.hazards.trains!.tracks).toHaveLength(2);
      grow(tr);
      const rows = tr.hazards.trains!.tracks.map((k) => k.row);
      expect(rows).toHaveLength(trainTracks(HARDEST_LEVEL, I));
      // Rails across the whole row: nothing solid or brick left on it.
      for (const r of rows) for (let x = 1; x < tr.W - 1; x++) expect(tr.tiles[r * tr.W + x]).toBe(Tile.Floor);
    });
  }

  it('Classic never grows, and the full campaign gates never come', () => {
    for (const type of ['ice', 'quantum', 'laser', 'teleport', 'toxic', 'train'] as const) {
      const w = battle(type, { escalating: false });
      for (let k = 0; k < 60 * 60; k++) step(w, NO_INPUT);
      expect(w.hazards.growth ?? []).toHaveLength(0);
    }
    const w = battle('ice');
    grow(w);
    // No full-height black ice strip: every column keeps some ordinary floor.
    for (let x = 1; x < w.W - 1; x++) {
      let ice = 0;
      for (let y = 1; y < w.H - 1; y++) if (w.hazards.blackIce![y * w.W + x]) ice++;
      expect(ice).toBeLessThan(w.H - 2);
    }
  });

  it('one at a time, each warned GROW_WARN s ahead, never on a cadet, and the same seed grows the same way', () => {
    const a = battle('toxic');
    const b = battle('toxic');
    for (const w of [a, b]) {
      const st = w.battle!;
      for (let t = 0; t <= BATTLE_PEAK; t += 1 / 60) {
        w.time = t;
        escalate(w, st.hazardFrom, t / st.peak);
        const pending = w.hazards.growth?.filter((g) => !g.done) ?? [];
        expect(pending.length).toBeLessThanOrEqual(1);
        for (const ev of w.events) {
          if (ev.e !== 'grow' || !ev.warn) continue;
          const it = pending[0]!;
          expect(it.at - it.from).toBeCloseTo(GROW_WARN);
          for (const p of w.players) expect(it.cells).not.toContain(Math.round(p.y) * w.W + Math.round(p.x));
        }
        w.events.length = 0;
      }
    }
    expect(JSON.stringify(a.hazards.growth)).toBe(JSON.stringify(b.hazards.growth));
  });

  it('bots stay off sludge and beams on their way, and a beam on its way counts as setting off a bomb in it', () => {
    const w = battle('laser');
    const st = w.battle!;
    let t = 0;
    while (!(w.hazards.growth ?? []).some((g) => !g.done && g.kind === 'beam')) {
      if (t > st.peak * 2) throw new Error('no beam was ever planned');
      t += 0.25;
      w.time = t;
      escalate(w, st.hazardFrom, t / st.peak);
    }
    const it = w.hazards.growth!.find((g) => !g.done)!;
    const mid = it.cells[1]!;
    expect(deadlyIn(w, mid)).toBeCloseTo(it.at - w.time);
    expect(deadlyIn(w, mid, true)).toBeCloseTo(it.at - w.time);
    // Its ends become emitters, not beam.
    expect(deadlyIn(w, it.cells[0]!)).toBe(Infinity);
  });

  it('runs inside the real game: an Escalating train round played to the peak ends with four tracks', () => {
    const w = battle('train', { seats: [{ bot: 'hard', team: 0 }, { bot: 'hard', team: 0 }] });
    for (let k = 0; k < BATTLE_PEAK * 60 * 1.3 && w.battle!.winner === undefined; k++) step(w, NO_INPUT);
    if (w.battle!.winner === undefined) expect(w.hazards.trains!.tracks.length).toBe(4);
    else expect(w.hazards.trains!.tracks.length).toBeGreaterThanOrEqual(2);
  });
});
