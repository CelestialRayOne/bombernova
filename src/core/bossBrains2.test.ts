// Bosses 11 to 15, each to the owner's design (2026-12-18). Every test fights in the boss's own arena, cleared to open
// floor so each rule can be watched on its own.
import { describe, expect, it } from 'vitest';
import { bossOnCell, brainOf, damageBoss, flameBoss } from './boss';
import { BRAINS2, HIVE, HYDRA, OMEGA, omegaLayout, REAPER, SOLAR } from './bossBrains2';
import { bodyCells } from './bossKit';
import { CURSE_BOTS } from './bombs';
import { damageRobot } from './combat';
import { inTrench } from './player';
import { defaultProgress, loadoutOf } from './progress';
import { createLevel, step } from './sim';
import { STEP, Tile } from './types';
import type { BossState, GameEvent, Telegraph, World } from './world';
import { NO_INPUT } from './world';

function arena(level: number, x?: number, y = 8): { w: World; b: BossState } {
  const w = createLevel(level, loadoutOf(defaultProgress()));
  const b = w.boss!;
  for (let yy = 1; yy < w.H - 1; yy++) for (let xx = 1; xx < w.W - 1; xx++) w.tiles[yy * w.W + xx] = Tile.Floor;
  w.robots = [];
  w.hazards.beams = [];
  w.hazards.beamCells = null;
  w.hazards.toxic = null;
  if (w.hazards.asteroids) w.hazards.asteroids.next = 1e9;
  if (w.hazards.water) w.hazards.water.left = w.hazards.water.total = 1e9;
  if (w.hazards.trains) for (const t of w.hazards.trains.tracks) t.next = 1e9;
  w.player.hp = w.player.maxHp = 1e9;
  w.player.x = x ?? Math.round(b.x) - 6;
  w.player.y = y;
  w.viewX0 = 0;
  w.viewX1 = w.W;
  return { w, b };
}

/** Steps for `seconds`, collecting events; the cadet is held still (unless `hold` is false) and topped up. */
function run(w: World, seconds: number, each?: (ev: GameEvent[]) => boolean | void, hold = true): GameEvent[] {
  const all: GameEvent[] = [];
  const at = { x: w.player.x, y: w.player.y };
  for (let t = 0; t < seconds; t += STEP) {
    step(w, NO_INPUT);
    all.push(...w.events);
    const stop = each?.(w.events);
    w.events.length = 0;
    if (hold) {
      w.player.x = at.x;
      w.player.y = at.y;
      w.player.kbLeft = 0;
    }
    w.player.hp = w.player.maxHp;
    if (w.player.dead) {
      w.player.dead = false;
      w.player.deadT = 0;
    }
    if (stop) break;
  }
  return all;
}

const fxs = (ev: GameEvent[], what: string) => ev.filter((e) => e.e === 'bossFx' && e.what === what);
const deaths = (ev: GameEvent[]) => ev.filter((e) => e.e === 'playerDie').length;

/** Nothing of its own for a while, except the moves named. */
function only(w: World, b: BossState, ...keep: string[]): void {
  const m = (b.mem ??= {});
  for (const k of ['lasers', 'hook', 'charge', 'arms', 'nova', 'grab', 'laser', 'step']) if (!keep.includes(k)) m[k] = 1e9;
  if (!keep.includes('flare')) m.flareAt = 1e9;
  if (!keep.includes('scythe')) m.scytheAt = 1e9;
  if (!keep.includes('chaos')) m.chaosAt = 1e9;
  if (!keep.includes('shock')) m.shockAt = 1e9;
  m.wake = -10;
}

describe('bosses 11 to 15 (owner, 2026-12-18)', () => {
  it('have their own brains, at levels 110 to 150', () => {
    for (const [i, k] of (['hydra', 'hive', 'solar', 'reaper', 'omega'] as const).entries()) {
      const w = createLevel(110 + i * 10, loadoutOf(defaultProgress()));
      expect(w.boss!.kind).toBe(k);
      expect(brainOf(k)).toBe(BRAINS2[k]);
    }
  });

  describe('the Hydra Array', () => {
    it('fires three lines of laser, the middle one through the cadet, the others two lines away, half a second apart', () => {
      const { w, b } = arena(110);
      only(w, b, 'lasers');
      let tgs: Telegraph[] = [];
      run(w, 3, () => {
        tgs = w.telegraphs.filter((t) => t.style === 'beam');
        return tgs.length >= 3;
      });
      expect(tgs).toHaveLength(3);
      const rows = tgs.map((t) => t.cells[0]!.y).sort((a, c) => a - c);
      expect(rows).toEqual([w.player.y - 2, w.player.y, w.player.y + 2]);
      // Each line is a whole row (out to 16 tiles each side of the cadet).
      for (const t of tgs) expect(new Set(t.cells.map((c) => c.y)).size).toBe(1);
      const ts = tgs.map((t) => t.t).sort((a, c) => a - c);
      expect(ts[1]! - ts[0]!).toBeCloseTo(HYDRA.lasers.gap, 5);
      expect(ts[2]! - ts[1]!).toBeCloseTo(HYDRA.lasers.gap, 5);
      // The middle one goes off second.
      const mid = tgs.find((t) => t.cells[0]!.y === w.player.y)!;
      expect(mid.t).toBeCloseTo(ts[1]!, 5);
    });

    it('its charger head shoots out along its lane to the end and comes straight back, hurting on the way out and back', () => {
      const { w, b } = arena(110, undefined, 0);
      only(w, b, 'charge');
      b.awake = true;
      w.player.y = Math.round(b.y - 0.5);
      w.player.x = Math.round(b.x) - 7;
      const at = { x: b.x, y: b.y };
      let hurt = 0;
      let maxLen = 0;
      let backAt = -1;
      const ev = run(w, 5, (e) => {
        hurt += e.filter((x) => x.e === 'playerHurt').length;
        maxLen = Math.max(maxLen, b.mem?.chLen ?? 0);
        if (b.mem?.chPhase === 2 && backAt < 0) backAt = hurt;
        // The body holds its spot while the head is out.
        if (b.action === 'headOut') expect(Math.hypot(b.x - at.x, b.y - at.y)).toBeLessThan(0.01);
        return backAt >= 0 && b.mem?.chPhase === 0;
      });
      expect(fxs(ev, 'chargeAim').length).toBe(1);
      // Out to the arena's far side (well past the cadet).
      expect(maxLen).toBeGreaterThan(7);
      expect(backAt, 'hit on the way out').toBe(1);
      expect(hurt, 'and again on the way back').toBe(2);
    });

    it('its yellow head hooks the cadet; then a leg up for a second and a stomp whose rings roll out over the screen', () => {
      const { w, b } = arena(110, undefined, 0);
      only(w, b, 'hook');
      w.player.y = Math.round(b.y - 0.5);
      w.player.x = Math.round(b.x) - 6;
      let liftAt = -1;
      let stompAt = -1;
      const ev = run(w, 6, () => {
        if (b.action === 'lift' && liftAt < 0) liftAt = w.time;
        if (b.action === 'stomp' && stompAt < 0) stompAt = w.time;
        return stompAt > 0;
      }, false);
      expect(fxs(ev, 'hooked').length).toBe(1);
      expect(stompAt - liftAt).toBeCloseTo(HYDRA.stomp.lift, 1);
      const rings = w.telegraphs.filter((t) => t.style === 'wave');
      expect(rings.length).toBeGreaterThan(15);
      // One wave; each ring after the one before by 0.2 s, and the last near the far end of the screen.
      expect(new Set(rings.map((t) => t.wave)).size).toBe(1);
      const ts = rings.map((t) => t.total).sort((a, c) => a - c);
      for (let k = 1; k < ts.length; k++) expect(ts[k]! - ts[k - 1]!).toBeCloseTo(HYDRA.stomp.gap, 5);
      const far = Math.max(...rings.flatMap((t) => t.cells.map((c) => Math.hypot(c.x - b.x, c.y - b.y))));
      expect(far).toBeGreaterThan(16);
    });

    it("a stomp's wave hurts a cadet once, however many rings pass them", () => {
      const { w, b } = arena(110, undefined, 0);
      only(w, b, 'hook');
      w.player.y = Math.round(b.y - 0.5);
      w.player.x = Math.round(b.x) - 6;
      let hurt = 0;
      run(w, 8, (e) => {
        hurt += e.filter((x) => x.e === 'playerHurt').length;
        return b.action === 'stomp' && !w.telegraphs.some((t) => t.style === 'wave');
      });
      expect(hurt).toBe(1);
    });

    it('enraged, it splits into its three bots, which take the HP it has left between them and each fight on', () => {
      const { w, b } = arena(110);
      only(w, b);
      b.awake = true;
      damageBoss(w, Math.ceil(b.maxHp / 2) + 1);
      expect(b.enraged).toBe(true);
      const left = b.hp;
      const ev = run(w, HYDRA.split.t + 0.5);
      expect(fxs(ev, 'split').length).toBeGreaterThanOrEqual(1);
      expect(b.bodies).toHaveLength(3);
      expect(b.bodies!.map((q) => q.bot).sort()).toEqual(['charger', 'laser', 'walker']);
      expect(b.bodies!.reduce((s, q) => s + q.hp, 0)).toBe(left);
      expect(b.visible).toBe(false);
      // Each bot is hit on its own cells.
      const q = b.bodies![1]!;
      flameBoss(w, bodyCells(q), 50, 'blast');
      expect(q.hp).toBe(Math.max(0, b.bodies![1]!.hp));
      expect(b.hp).toBe(left - 50);
      // They all get going: hooks, lasers and charges within a few seconds.
      const ev2 = run(w, 10);
      expect(fxs(ev2, 'lasers').length).toBeGreaterThan(1);
      expect(fxs(ev2, 'chargeAim').length + fxs(ev2, 'hookAim').length).toBeGreaterThan(1);
      // The last of them down is the end of it.
      for (const o of b.bodies!) if (!o.dead) flameBoss(w, bodyCells(o), 1e9, 'blast');
      expect(b.dead).toBe(true);
    });
  });

  describe('the Nano Hive', () => {
    it('is 4x4 and slow, with a pillar on each corner', () => {
      const { w, b } = arena(120);
      expect(b.size).toBe(4);
      expect(bodyCells(b)).toHaveLength(16);
      expect(brainOf('hive')!.speed).toBe(HIVE.speed);
      run(w, STEP);
      expect(b.parts!.map((p) => p.kind)).toEqual(['pillar', 'pillar', 'pillar', 'pillar']);
      for (const pt of b.parts!) expect(Math.abs(pt.x - b.x)).toBeCloseTo(1.5, 1);
    });

    it('drinks flames on its middle while a pillar stands: no damage, a little healed, three bots let out', () => {
      const { w, b } = arena(120);
      only(w, b);
      run(w, STEP);
      b.hp = b.maxHp - 500;
      const before = b.hp;
      flameBoss(w, [{ x: Math.round(b.x), y: Math.round(b.y) }], 300, 'blast');
      expect(b.hp).toBe(before + Math.round(b.maxHp * HIVE.absorb.heal));
      expect(w.robots).toHaveLength(HIVE.absorb.n);
      // ...and none of them under its body.
      for (const r of w.robots) expect(bossOnCell(w, Math.round(r.x), Math.round(r.y))).toBe(false);
    });

    it('each pillar takes its own breaking; all four down, its body can be hurt', () => {
      const { w, b } = arena(120);
      only(w, b);
      run(w, STEP);
      const pts = b.parts!;
      for (const [k, pt] of pts.entries()) {
        flameBoss(w, [{ x: Math.round(pt.x), y: Math.round(pt.y) }], pt.maxHp + 1, 'blast');
        expect(pts.filter((p) => p.dead)).toHaveLength(k + 1);
      }
      const hp = b.hp;
      flameBoss(w, [{ x: Math.round(b.x), y: Math.round(b.y) }], 100, 'blast');
      expect(b.hp).toBe(hp - 100);
    });

    it("a fallen pillar's coil strikes at the cadet from afar, and the more coils the more strikes", () => {
      const count = (n: number) => {
        const { w, b } = arena(120, undefined, 3);
        only(w, b);
        w.player.x = Math.round(b.x) - 10;
        run(w, STEP);
        for (const pt of b.parts!.slice(0, n)) flameBoss(w, [{ x: Math.round(pt.x), y: Math.round(pt.y) }], pt.maxHp + 1, 'blast');
        return fxs(run(w, 8), 'zap');
      };
      expect(count(0)).toHaveLength(0);
      const one = count(1);
      expect(one.length).toBeGreaterThanOrEqual(2);
      // Each from its coil, at the cadet.
      for (const e of one) if (e.e === 'bossFx') expect(e.fx).toBeDefined();
      expect(count(3).length).toBeGreaterThanOrEqual(one.length * 2.5);
    });

    it('its arms run five razor blades along five lines at you, tearing the floor up; a cadet in the trench is stuck', () => {
      const { w, b } = arena(120);
      only(w, b, 'arms');
      w.player.x = Math.round(b.x) - 9;
      w.player.y = Math.round(b.y);
      let hurt = 0;
      let rows = new Set<number>();
      const ev = run(w, 6, (e) => {
        hurt += e.filter((x) => x.e === 'playerHurt').length;
        const blade = w.telegraphs.find((t) => t.style === 'blade');
        if (blade) rows = new Set(blade.cells.map((c) => c.y));
        return inTrench(w, w.player.x, w.player.y);
      });
      expect(fxs(ev, 'arms').length).toBe(1);
      expect([...rows].sort((a, c) => a - c)).toEqual([0, 1, 2, 3, 4].map((k) => w.player.y - 2 + k));
      expect(hurt).toBe(1);
      expect(inTrench(w, w.player.x, w.player.y)).toBe(true);
      // Stuck: the cadet can't walk out of it while it lasts...
      const x0 = w.player.x;
      for (let k = 0; k < 20; k++) step(w, { ...NO_INPUT, dir: 1 });
      expect(w.player.x).toBe(x0);
      // ...and it closes up in about 2 s.
      run(w, HIVE.arms.trench + 0.2, undefined, false);
      expect(inTrench(w, w.player.x, w.player.y)).toBe(false);
    });
  });

  describe('the Solar Tyrant', () => {
    it('casts a nova of eight beams, warned, that burns as bomb fire and leaves fire behind', () => {
      const { w, b } = arena(130, undefined, 2);
      only(w, b, 'nova');
      w.player.x = Math.round(b.x) - 10;
      let warn: Telegraph | undefined;
      const ev = run(w, 4, () => {
        warn ??= w.telegraphs.find((t) => t.style === 'solar');
        return w.explosions.some((e) => e.tone === 'sun');
      });
      expect(warn).toBeDefined();
      const ex = w.explosions.find((e) => e.tone === 'sun')!;
      expect(fxs(ev, 'nova8')).toHaveLength(1);
      // Eight ways: four straight, four diagonal (with their angle for the view).
      const dirs = new Set(ex.cells.map((c) => Math.sign(c.x - b.x) + ',' + Math.sign(c.y - b.y)));
      for (const d of ['1,1', '1,-1', '-1,1', '-1,-1']) expect(dirs.has(d), d).toBe(true);
      expect(ex.cells.filter((c) => c.ang !== undefined).length).toBeGreaterThan(8);
      expect(ex.bossLinger).toBe(true);
      run(w, 0.6);
      expect(w.lingers.length).toBeGreaterThan(20);
    });

    it('lights up the screen and, 3 s later, kills every cadet it can see; steel hides you, and no fire is left', () => {
      const go = (hide: boolean) => {
        const { w, b } = arena(130, undefined, 0);
        only(w, b, 'flare');
        b.mem!.flareAt = 0;
        w.player.x = Math.round(b.x) - 8;
        w.player.y = Math.round(b.y);
        if (hide) w.tiles[w.player.y * w.W + w.player.x + 1] = Tile.Hard;
        w.player.hp = w.player.maxHp = 100;
        let marked = 0;
        const ev = run(w, SOLAR.flare.warn + 0.6, () => {
          const sun = w.telegraphs.find((t) => t.style === 'sun');
          if (sun) marked = sun.cells.length;
        });
        return { ev, marked, lingers: w.lingers.length, w };
      };
      const open = go(false);
      expect(fxs(open.ev, 'flare')).toHaveLength(1);
      expect(open.marked).toBeGreaterThan(150);
      expect(deaths(open.ev)).toBe(1);
      expect(open.lingers).toBe(0);
      const hid = go(true);
      expect(deaths(hid.ev)).toBe(0);
    });

    it('in its blue star bombs hurt it; in its yellow star they heal it as much', () => {
      const { w, b } = arena(130);
      only(w, b);
      b.hp = b.maxHp - 1000;
      run(w, STEP);
      expect(b.mem!.star ?? 0).toBe(0);
      flameBoss(w, bodyCells(b), 100, 'blast');
      expect(b.hp).toBe(b.maxHp - 1100);
      const ev = run(w, SOLAR.star.blue + 0.1);
      expect(fxs(ev, 'yellow')).toHaveLength(1);
      expect(b.mem!.star).toBe(1);
      b.hits.clear();
      flameBoss(w, bodyCells(b), 100, 'blast');
      expect(b.hp).toBe(b.maxHp - 1000);
      const ev2 = run(w, SOLAR.star.yellow + 0.1);
      expect(fxs(ev2, 'blue')).toHaveLength(1);
    });
  });

  describe('the Void Reaper', () => {
    it('every 8 s it appears by the cadet, raises its scythe for a second and kills everyone within 2 cells', () => {
      const { w, b } = arena(140);
      only(w, b, 'scythe');
      b.mem!.scytheAt = 0;
      w.player.hp = w.player.maxHp = 100;
      let raised = -1;
      let swing = -1;
      const ev = run(w, 3, () => {
        if (b.action === 'raise' && raised < 0) {
          raised = w.time;
          expect(Math.hypot(b.x - w.player.x, b.y - w.player.y)).toBeLessThan(2.6);
        }
        if (b.action === 'swing' && swing < 0) swing = w.time;
      });
      expect(fxs(ev, 'tpOut').length).toBeGreaterThanOrEqual(1);
      expect(swing - raised).toBeCloseTo(REAPER.scythe.warn, 1);
      expect(deaths(ev)).toBe(1);
      expect(b.mem!.scytheAt).toBeCloseTo(raised - REAPER.tp.out - REAPER.tp.in + REAPER.scythe.cd, 0);
    });

    it('every 30 s, five hops about the cadet, a black bomb at each: endless reach, and its flames kill outright', () => {
      const { w, b } = arena(140);
      only(w, b, 'chaos');
      b.mem!.chaosAt = 0;
      w.player.x = 3;
      w.player.y = 3;
      w.player.hp = w.player.maxHp = 1e6;
      const bombs = new Set<number>();
      run(w, 4, () => {
        for (const x of w.bombs) if (x.bossVoid) bombs.add(x.id);
      });
      expect(bombs.size).toBe(REAPER.chaos.n);
      // One of them, in the cadet's row far away: its flames run the whole row and kill a cadet with a million HP.
      const { w: w2 } = arena(140);
      w2.player.hp = w2.player.maxHp = 1e6;
      w2.bombs.push({ id: 999, x: w2.player.x - 15, y: w2.player.y, fuse: 0.05, maxFuse: 2.2, kind: 'boss', golden: false, range: 1, damage: 1, owner: 'boss', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0, bossVoid: true });
      only(w2, w2.boss!);
      let died = 0;
      for (let t = 0; t < 0.4; t += STEP) {
        step(w2, NO_INPUT);
        died += deaths(w2.events);
        w2.events.length = 0;
      }
      expect(died).toBe(1);
    });

    it('at half HP it sends the cadet to the spirit realm: no walls, no robots, a void round; back after, it is stunned 3 s at exactly half HP', () => {
      const { w, b } = arena(140);
      only(w, b);
      w.tiles[5 * w.W + 5] = Tile.Hard;
      w.tiles[5 * w.W + 6] = Tile.Soft;
      const tiles = new Uint8Array(w.tiles);
      damageBoss(w, Math.ceil(b.maxHp / 2) + 10);
      expect(b.hp).toBeGreaterThan(0);
      const ev = run(w, 3, () => !!b.realm, false);
      expect(fxs(ev, 'behind')).toHaveLength(1);
      expect(b.realm?.round).toBe(1);
      // Everything's floor, steel too.
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) expect(w.tiles[y * w.W + x]).toBe(Tile.Floor);
      // A void round's bots, one every 0.25 s.
      let spawned = 0;
      run(w, 15, (e) => {
        spawned += e.filter((x) => x.e === 'voidSpawn').length;
        for (const r of w.robots) if (r.state !== 'dying' && r.kind === 'void') damageRobot(w, r, 1e9);
        return !b.realm;
      });
      expect(spawned).toBe(CURSE_BOTS);
      expect(b.realm).toBeUndefined();
      expect([...w.tiles]).toEqual([...tiles]);
      expect(b.hp).toBe(Math.round(b.maxHp / 2));
      expect(b.action).toBe('stun');
      expect(b.timer).toBeCloseTo(REAPER.realm.stun, 1);
    });

    it('when it would die it does the realm again, and dies once the cadet is back', () => {
      const { w, b } = arena(140);
      only(w, b);
      let realms = 0;
      const seen = new Set<number>();
      for (let k = 0; k < 6000 && !b.dead; k++) {
        if (b.realm && !seen.has(b.realm.round)) {
          seen.add(b.realm.round);
          realms++;
        }
        if (b.realm) {
          for (const r of w.robots) if (r.state !== 'dying') damageRobot(w, r, 1e9);
          run(w, STEP, undefined, false);
        } else if (!b.invulnerable && b.visible) damageBoss(w, b.hp + 1);
        else run(w, STEP, undefined, false);
      }
      expect(realms).toBe(2);
      expect(b.dead).toBe(true);
    });
  });

  describe('Omega Prime', () => {
    it('is 4x4, and nothing hurts it until its wrists, knees and head are all destroyed', () => {
      const { w, b } = arena(150);
      only(w, b);
      expect(b.size).toBe(4);
      run(w, STEP);
      expect(b.parts!.map((p) => p.kind).sort()).toEqual(['head', 'kneeL', 'kneeR', 'wristL', 'wristR']);
      const hp = b.hp;
      flameBoss(w, bodyCells(b).filter((c) => !b.parts!.some((p) => Math.abs(c.x - p.x) < p.hw && Math.abs(c.y - p.y) < p.hh)), 500, 'blast');
      expect(b.hp).toBe(hp);
      for (const pt of b.parts!) flameBoss(w, [{ x: Math.round(pt.x), y: Math.round(pt.y) }], pt.maxHp + 1, 'blast');
      expect(b.parts!.every((p) => p.dead)).toBe(true);
      b.hits.clear();
      flameBoss(w, [{ x: Math.round(b.x), y: Math.round(b.y) }], 500, 'blast');
      expect(b.hp).toBe(hp - 500);
    });

    it("its weak spots move with the way it faces, always on its body", () => {
      for (const f of [0, 1, 2, 3] as const) {
        const lay = omegaLayout(f);
        for (const k of ['head', 'wristL', 'wristR', 'kneeL', 'kneeR'] as const) {
          expect(Math.abs(lay[k].x)).toBeLessThanOrEqual(2.5);
          expect(Math.abs(lay[k].y)).toBeLessThanOrEqual(1.5);
        }
      }
      expect(omegaLayout(2).wristL.x).toBe(-omegaLayout(0).wristL.x);
    });

    it('fires lasers from its hands straight at the cadet, at any angle', () => {
      const { w, b } = arena(150, undefined, 3);
      only(w, b, 'laser');
      w.player.x = Math.round(b.x) - 9;
      let beam: Telegraph | undefined;
      run(w, 3, () => {
        beam = w.telegraphs.find((t) => t.style === 'beam');
        return !!beam;
      });
      expect(beam?.from).toBeDefined();
      expect(beam!.cells.some((c) => c.x === w.player.x && c.y === w.player.y)).toBe(true);
    });

    it('steps a cell at a time, and a cadet under its foot when it lands dies', () => {
      const { w, b } = arena(150);
      only(w, b, 'step');
      w.player.hp = w.player.maxHp = 1e6;
      let foot: Telegraph | undefined;
      run(w, 4, () => {
        foot = w.telegraphs.find((t) => t.style === 'foot');
        return !!foot;
      });
      expect(foot?.lethal).toBe(true);
      const c = foot!.cells[0]!;
      w.player.x = c.x;
      w.player.y = c.y;
      const ev = run(w, foot!.t + 0.1);
      expect(deaths(ev)).toBeGreaterThanOrEqual(1);
    });

    it("now and then a stomp whose shockwave rolls over the whole screen; steel hides you from it", () => {
      const go = (hide: boolean) => {
        const { w, b } = arena(150, undefined, 0);
        only(w, b, 'shock');
        b.mem!.shockAt = 0;
        w.player.x = Math.round(b.x) - 12;
        w.player.y = Math.round(b.y + 1.5);
        if (hide) for (let y = 1; y < w.H - 1; y++) w.tiles[y * w.W + w.player.x + 1] = Tile.Hard;
        let hurt = 0;
        run(w, 6, (e) => {
          hurt += e.filter((x) => x.e === 'playerHurt').length;
        });
        return hurt;
      };
      expect(go(false)).toBe(1);
      expect(go(true)).toBe(0);
    });

    it('a wrist down, its arm reaches out, pulls the cadet in, and stomps them dead after a short warning', () => {
      const { w, b } = arena(150, undefined, 0);
      only(w, b, 'grab');
      run(w, STEP);
      const wr = b.parts!.find((p) => p.kind === 'wristL')!;
      flameBoss(w, [{ x: Math.round(wr.x), y: Math.round(wr.y) }], wr.maxHp + 1, 'blast');
      w.player.x = Math.round(b.x) - 8;
      w.player.y = Math.round(b.y);
      w.player.hp = w.player.maxHp = 1e6;
      b.mem!.grab = 0;
      const ev = run(w, 6, undefined, false);
      expect(fxs(ev, 'grab').length).toBeGreaterThanOrEqual(1);
      expect(deaths(ev)).toBeGreaterThanOrEqual(1);
    });

    it('both knees down, it grows a second pair of legs and steps far faster, after the cadet', () => {
      const pace = (legs: boolean) => {
        const { w, b } = arena(150);
        only(w, b, 'step');
        run(w, STEP);
        if (legs) for (const pt of b.parts!.filter((p) => p.kind.startsWith('knee'))) flameBoss(w, [{ x: Math.round(pt.x), y: Math.round(pt.y) }], pt.maxHp + 1, 'blast');
        b.mem!.step = 0;
        w.player.x = Math.round(b.x) - 12;
        let steps = 0;
        run(w, 10, (e) => {
          steps += fxs(e, 'footfall').length;
        });
        return steps;
      };
      expect(pace(true)).toBeGreaterThanOrEqual(pace(false) * 2.5);
      expect(OMEGA.step.fast).toBeLessThan(OMEGA.step.slow / 2);
    });

    it('its head down, nuclear missiles fall slowly on the cadet, killing within 5 cells', () => {
      const { w, b } = arena(150, undefined, 3);
      only(w, b);
      run(w, STEP);
      const head = b.parts!.find((p) => p.kind === 'head')!;
      flameBoss(w, [{ x: Math.round(head.x), y: Math.round(head.y) }], head.maxHp + 1, 'blast');
      w.player.x = Math.round(b.x) - 10;
      w.player.hp = w.player.maxHp = 1e6;
      let nuke: Telegraph | undefined;
      const ev = run(w, 3, () => {
        nuke ??= w.telegraphs.find((t) => t.style === 'nuke');
      });
      expect(nuke?.lethal).toBe(true);
      expect(nuke!.total).toBe(OMEGA.nuke.fall);
      const far = Math.max(...nuke!.cells.map((c) => Math.hypot(c.x - w.player.x, c.y - w.player.y)));
      expect(far).toBeGreaterThan(4.9);
      expect(far).toBeLessThan(5.4);
      const ev2 = run(w, OMEGA.nuke.fall);
      expect(deaths([...ev, ...ev2])).toBeGreaterThanOrEqual(1);
    });
  });
});
