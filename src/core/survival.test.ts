import { describe, expect, it } from 'vitest';
import { addBomb, breakBrick, explode, GOLDEN_BOSS_MULT } from './bombs';
import { damagePlayer, killRobot } from './combat';
import { HARDEST_LEVEL } from './escalate';
import { SURVIVAL_COLS, SURVIVAL_PEAK, survivalKey } from './modes';
import { applyPower, WALL_BASIC, WALL_SPECIAL } from './powers';
import { BASIC, PER_LEVEL, PLAYER_BASE } from './progress';
import { generate, waterTank } from './gen';
import { step } from './sim';
import { createSurvival, openPortal, START_ESCAPE, startEscape, survivalArena, survivalLoadout, type SurvivalSpec } from './survival';
import {
  DROP_LEVELS, DRY_MAX, ESCALATING_SCORE, PACE_SECONDS, PORTAL_EVERY, PORTALS_START, robotCap, ROBOT_POINTS, robotPoints, SECONDS_PER_LEVEL,
  spawnInterval, survivalLevel, survivalPace, wallDeck, wallSpecials,
} from './survivalRules';
import { makeRobot, ROBOT_DEFS } from './robots';
import { Rng } from './rng';
import { BASIC_UPGRADES, CATEGORIES, hasSpecial, ROWS, SPECIAL_CATEGORY, SPECIAL_IDS, Tile } from './types';
import { NO_INPUT, type World } from './world';

const spec = (over: Partial<SurvivalSpec> = {}): SurvivalSpec => ({ type: 'regular', escalating: false, players: 1, seed: 99, ...over });
const run = (w: World, s: number) => {
  for (let i = 0; i < Math.round(s * 60) && w.status === 'play'; i++) step(w, w.players.map(() => NO_INPUT));
};
/** Nothing can reach the cadets (tests that only watch the clock). */
const untouchable = (w: World) => {
  for (const p of w.players) p.safeT = 1e9;
};

describe('Survival (game modes, milestone 6)', () => {
  it('a 45 x 17 arena; base cadets side by side; no robots yet, two portals far from them', () => {
    const w = createSurvival(spec({ players: 3 }));
    expect([w.W, w.H]).toEqual([SURVIVAL_COLS, ROWS]);
    expect(w.mode).toBe('survival');
    expect(w.robots.length).toBe(0);
    expect(w.players.length).toBe(3);
    for (const p of w.players) {
      expect(p.maxHp).toBe(PLAYER_BASE.hp);
      expect(p.load.damage).toBe(PLAYER_BASE.damage);
      expect(p.load.specials).toEqual({});
    }
    expect(w.survival!.portals.length).toBe(PORTALS_START);
    for (const q of w.survival!.portals) for (const p of w.players) expect(Math.abs(q.x - p.x) + Math.abs(q.y - p.y)).toBeGreaterThanOrEqual(12);
  });

  it('robots come out of the portals hunting, up to a cap; the robots grow a campaign level every 8 s (owner) and more portals open', () => {
    const w = createSurvival(spec());
    untouchable(w);
    run(w, 6);
    expect(w.robots.length).toBeGreaterThan(0);
    for (const r of w.robots) {
      expect(r.awake).toBe(true);
      expect(r.aggro).toBe(Infinity);
      expect(w.survival!.portals.some((q) => Math.abs(q.x - r.x) + Math.abs(q.y - r.y) < 6)).toBe(true);
    }
    run(w, PORTAL_EVERY);
    expect(w.survival!.portals.length).toBe(PORTALS_START + 1);
    expect(w.robots.filter((r) => r.state !== 'dying').length).toBeLessThanOrEqual(robotCap(survivalPace(w.time), 1));
    expect(SECONDS_PER_LEVEL).toBe(8);
    expect(survivalLevel(800)).toBeCloseTo(101);
    // Later on, the robots that come out are tougher, and of more kinds.
    const late = createSurvival(spec());
    untouchable(late);
    late.time = 600;
    run(late, 30);
    const fresh = late.robots.filter((r) => r.kind === 'walker');
    expect(fresh.length).toBeGreaterThan(0);
    expect(Math.max(...fresh.map((r) => r.maxHp))).toBeGreaterThan(20 * 5);
    expect(new Set(late.robots.map((r) => r.kind)).size).toBeGreaterThan(2);
  });

  it('the portals keep their pace: as many robots out and as often as with a level every 5 s (choice: the start no slower)', () => {
    expect(PACE_SECONDS).toBe(5);
    const w = createSurvival(spec());
    untouchable(w);
    w.time = 300;
    run(w, 0.05);
    // At 300 s the robots are level 38 but the portals' pace 61: room for 16 out at once, not 12.
    expect(Math.floor(w.survival!.level)).toBe(38);
    expect(robotCap(survivalPace(w.time), 1)).toBe(16);
    expect(robotCap(w.survival!.level, 1)).toBe(12);
    w.robots = [];
    for (let k = 0; k < 13; k++) {
      const r = makeRobot(w, 'walker', 2 + k, 1, false);
      r.awake = false;
      w.robots.push(r);
    }
    for (const q of w.survival!.portals) q.next = 0;
    run(w, 0.05);
    expect(w.robots.length).toBeGreaterThan(13);
    // And a robot every so often from each portal at that pace.
    const next = Math.max(...w.survival!.portals.map((q) => q.next));
    expect(next).toBeLessThanOrEqual(spawnInterval(survivalPace(300)) * 1.2 + 0.01);
  });

  it('every robot destroyed scores its points times the level the robots are at, half again with Escalating hazards (owner)', () => {
    // A robot's points: half its kind's base HP.
    for (const k of Object.keys(ROBOT_POINTS) as (keyof typeof ROBOT_POINTS)[]) expect(ROBOT_POINTS[k]).toBe(ROBOT_DEFS[k].hp / 2);
    const w = createSurvival(spec());
    untouchable(w);
    const st = w.survival!;
    expect(st.score).toBe(0);
    const kill = (kind: 'walker' | 'hunter', level: number) => {
      st.level = level;
      const r = makeRobot(w, kind, 5, 5, false);
      w.robots.push(r);
      w.events.length = 0;
      killRobot(w, r);
      return w.events.find((e) => e.e === 'score');
    };
    expect(kill('walker', 1)).toMatchObject({ points: 10 });
    expect(kill('walker', 37.9)).toMatchObject({ points: 370 });
    expect(kill('hunter', 76)).toMatchObject({ points: 16 * 76 });
    expect(st.score).toBe(10 + 370 + 16 * 76);
    // Escalating hazards: half again (the plain arena has none to escalate).
    const e = createSurvival(spec({ type: 'ice', escalating: true }));
    e.survival!.level = 20;
    const r = makeRobot(e, 'walker', 5, 5, false);
    e.robots.push(r);
    killRobot(e, r);
    expect(e.survival!.score).toBe(Math.round(10 * 20 * ESCALATING_SCORE));
    expect(robotPoints('walker', 20, false)).toBe(200);
  });

  it('water: air bubbles every 7-9 columns and the tank of the first water levels with air, Classic too (owner: there were none)', () => {
    for (const escalating of [false, true]) {
      for (const seed of [1, 2, 3, 4]) {
        const w = createSurvival(spec({ type: 'water', escalating, seed }));
        // Made like the layout's level, but the robots start at level 1.
        expect(w.info.level).toBe(1);
        const water = w.hazards.water!;
        expect(water.total).toBe(waterTank(50, w.W));
        const xs = (water.pockets ?? []).map((a) => a.x).sort((a, b) => a - b);
        expect(xs.length, `${escalating} ${seed}`).toBeGreaterThanOrEqual(4);
        // None far from the next (a bubble is 2 wide: 9 apart at most, give or take the 2x2 sitting on a wall's side).
        for (let k = 1; k < xs.length; k++) expect(xs[k]! - xs[k - 1]!).toBeLessThanOrEqual(11);
        expect(xs[0]!).toBeLessThanOrEqual(8);
        expect(w.W - 1 - xs[xs.length - 1]!).toBeLessThanOrEqual(9);
      }
    }
    // Classic keeps that tank all run.
    const c = createSurvival(spec({ type: 'water', seed: 5 }));
    untouchable(c);
    c.time = 700;
    run(c, 0.1);
    expect(c.hazards.water!.total).toBe(waterTank(50, c.W));
  });

  it('teleport: no room sealed off behind steel with only a pad in (the robots never follow anyone through one)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = createSurvival(spec({ type: 'teleport', seed }));
      // Every open cell can be walked to from every other (bricks can be blasted; pads left out).
      const open = (i: number) => w.tiles[i] !== Tile.Hard && w.tiles[i] !== Tile.Border && w.tiles[i] !== Tile.Emitter;
      const first = w.tiles.findIndex((_, i) => open(i));
      const seen = new Set([first]);
      const q = [first];
      while (q.length) {
        const c = q.pop()!;
        for (const n of [c + 1, c - 1, c + w.W, c - w.W]) if (!seen.has(n) && open(n)) {
          seen.add(n);
          q.push(n);
        }
      }
      const all = w.tiles.reduce((k, _, i) => k + (open(i) ? 1 : 0), 0);
      expect(seen.size, `seed ${seed}`).toBe(all);
      expect(w.hazards.pads.length).toBeGreaterThan(0);
    }
  });

  it('Golden Flame in Survival deals double damage, no longer destroying robots outright (owner); the campaign keeps the one-shot', () => {
    const w = createSurvival(spec());
    untouchable(w);
    const st = w.survival!;
    st.level = 60;
    const r = makeRobot(w, 'hunter', 10, 5, false);
    r.hp = r.maxHp = 10_000;
    w.robots = [r];
    for (const c of [[9, 5], [10, 5], [11, 5]] as const) w.tiles[c[1] * w.W + c[0]] = Tile.Floor;
    const b = addBomb(w, 9, 5, 'normal', { owner: 'player', range: 3, damage: 40, golden: true });
    explode(w, b);
    run(w, 0.05);
    expect(r.state).not.toBe('dying');
    expect(r.hp).toBe(10_000 - 40 * GOLDEN_BOSS_MULT);
  });


  it('destroyed robots drop power-ups (never scraps): half the time alone, never three in a row without, more with friends', () => {
    const drops = (players: number) => {
      const w = createSurvival(spec({ players, seed: 5 }));
      untouchable(w);
      let dry = 0;
      let longest = 0;
      for (let i = 0; i < 400; i++) {
        run(w, 0.5);
        for (const r of w.robots) {
          if (r.state === 'dying') continue;
          const before = w.pickups.length;
          killRobot(w, r);
          dry = w.pickups.length > before ? 0 : dry + 1;
          longest = Math.max(longest, dry);
        }
      }
      expect(w.pickups.some((pk) => pk.kind === 'gold' || pk.kind === 'goldBig')).toBe(false);
      return { share: w.pickups.filter((pk) => pk.kind === 'power').length / w.kills, longest };
    };
    const solo = drops(1);
    // 50%, and the third robot in a row without a drop always drops one: 4 in 7 on the whole.
    expect(solo.share).toBeGreaterThan(0.5);
    expect(solo.share).toBeLessThan(0.65);
    expect(solo.longest).toBeLessThanOrEqual(DRY_MAX);
    expect(drops(2).share).toBeGreaterThan(solo.share * 1.2);
    // Three players: every robot drops one; four: now and then two.
    expect(drops(3).longest).toBe(0);
    expect(drops(4).share).toBeGreaterThan(1.1);
  });

  it('an upgrade picked up is always worth the same, early or late (owner: the power comes from destroying robots)', () => {
    const w = createSurvival(spec());
    const p = w.player;
    applyPower(w, p, 'up_damage');
    expect(p.load.damage).toBe(PLAYER_BASE.damage + PER_LEVEL.damage * DROP_LEVELS.damage);
    // Late in the run, with the robots far stronger: the same.
    w.time = 400;
    w.survival!.level = 81;
    applyPower(w, p, 'up_damage');
    expect(p.ups!.damage).toBe(2 * DROP_LEVELS.damage);
    // HP heals as much as it adds.
    p.hp = 50;
    applyPower(w, p, 'up_hp');
    expect(p.maxHp).toBe(PLAYER_BASE.hp + PER_LEVEL.hp * DROP_LEVELS.hp);
    expect(p.hp).toBe(50 + PER_LEVEL.hp * DROP_LEVELS.hp);
    // Up to the top level and no further.
    for (let i = 0; i < 40; i++) applyPower(w, p, 'up_bombs');
    expect(p.load.bombs).toBe(PLAYER_BASE.bombs + PER_LEVEL.bombs * BASIC.bombs.max);
  });

  it('specials stack (owner): every one is kept; each one after the first of a kind raises that kind a level, up to 5', () => {
    const w = createSurvival(spec());
    const p = w.player;
    w.survival!.level = 120;
    applyPower(w, p, 'pierce');
    expect(hasSpecial(p.load, 'pierce')).toBe(true);
    // However strong the robots are, the first one starts at the bottom.
    expect(p.load.cat.flame).toBe(0);
    applyPower(w, p, 'golden');
    expect(hasSpecial(p.load, 'golden') && hasSpecial(p.load, 'pierce')).toBe(true);
    expect(p.load.cat.flame).toBe(1);
    // A whole kind at once: Remote Control, Line Bombs and Echo Bombs.
    for (const s of ['remote', 'line', 'echo'] as const) applyPower(w, p, s);
    expect(['remote', 'line', 'echo'].every((s) => hasSpecial(p.load, s as 'remote'))).toBe(true);
    expect(p.load.cat.bomb).toBe(2);
    for (let i = 0; i < 9; i++) applyPower(w, p, 'pierce');
    expect(p.load.cat.flame).toBe(5);
    // Another kind starts at the bottom of its own.
    applyPower(w, p, 'kick');
    expect(p.load.cat.util).toBe(0);
  });

  it('robots drop only upgrades someone can still grow; once everyone is at the top, only the rare specials', () => {
    const w = createSurvival(spec({ seed: 8 }));
    untouchable(w);
    const p = w.player;
    p.ups = { damage: 0, hp: 0, range: BASIC.range.max, speed: BASIC.speed.max, bombs: BASIC.bombs.max };
    const kinds = new Set<string>();
    for (let i = 0; i < 300; i++) {
      run(w, 0.5);
      for (const r of w.robots) if (r.state !== 'dying') killRobot(w, r);
      for (const pk of w.pickups) kinds.add(pk.power!);
      w.pickups = [];
    }
    expect(kinds.has('up_damage') && kinds.has('up_hp')).toBe(true);
    for (const k of ['up_range', 'up_speed', 'up_bombs']) expect(kinds.has(k)).toBe(false);
    p.ups = { damage: BASIC.damage.max, hp: BASIC.hp.max, range: BASIC.range.max, speed: BASIC.speed.max, bombs: BASIC.bombs.max };
    kinds.clear();
    for (let i = 0; i < 300; i++) {
      run(w, 0.5);
      for (const r of w.robots) if (r.state !== 'dying') killRobot(w, r);
      for (const pk of w.pickups) kinds.add(pk.power!);
      w.pickups = [];
    }
    expect([...kinds].every((k) => !k.startsWith('up_'))).toBe(true);
  });

  it('the cadets start anywhere, at random (owner), with a way out of a first bomb; the arena keeps 3/4 of its bricks (owner)', () => {
    const starts = new Set<string>();
    let left = 0;
    let right = 0;
    for (const type of ['regular', 'ice', 'conveyor', 'teleport', 'quantum', 'laser', 'water', 'asteroid', 'train', 'toxic'] as const) {
      for (const seed of [1, 2, 3, 4]) {
        const sp = spec({ type, seed, players: 2 });
        const w = createSurvival(sp);
        const p = w.player;
        starts.add(`${p.x},${p.y}`);
        if (p.x < w.W / 3) left++;
        if (p.x > (w.W * 2) / 3) right++;
        expect(w.tiles[p.y * w.W + p.x]).toBe(Tile.Floor);
        expect(Math.abs(w.players[1]!.x - p.x) + Math.abs(w.players[1]!.y - p.y)).toBeLessThanOrEqual(3);
        // A first bomb laid there can be run from over open floor, no brick in the way.
        const way = startEscape(w, p.x, p.y, false);
        expect(way, `${type} ${seed}`).not.toBeNull();
        expect(way!.length).toBeLessThanOrEqual(START_ESCAPE);
        const full = generate(survivalArena(sp), survivalLoadout());
        const bricks = (t: ArrayLike<number>) => Array.from(t).filter((v) => v === Tile.Soft).length;
        const kept = bricks(w.tiles) / bricks(full.tiles);
        expect(kept, `${type} ${seed}`).toBeGreaterThan(0.68);
        expect(kept, `${type} ${seed}`).toBeLessThanOrEqual(0.75);
      }
    }
    // All over the arena, not one place.
    expect(starts.size).toBeGreaterThan(30);
    expect(left).toBeGreaterThan(4);
    expect(right).toBeGreaterThan(4);
    // Runs whose start, its two cells each way cleared, still had no way out: the bricks in the way are gone too.
    for (const [type, seed] of [['conveyor', 106], ['quantum', 61], ['laser', 55], ['train', 21]] as const) {
      const w = createSurvival(spec({ type, seed }));
      const way = startEscape(w, w.player.x, w.player.y, false);
      expect(way, `${type} ${seed}`).not.toBeNull();
      expect(way!.length).toBeLessThanOrEqual(START_ESCAPE);
    }
  });

  it('the bricks hide basic power-ups worth 10-15% of all the basic power, and one special of each kind (owner)', () => {
    const seen = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = createSurvival(spec({ seed }));
      const codes: number[] = [];
      for (let i = 0; i < w.hidden.length; i++) {
        if (!w.hidden[i]) continue;
        codes.push(w.hidden[i]!);
        expect(w.tiles[i]).toBe(Tile.Soft);
      }
      const specials = codes.filter((h) => h >= WALL_SPECIAL).map((h) => SPECIAL_IDS[h - WALL_SPECIAL]!);
      for (const s of specials) seen.add(s);
      expect(specials.map((s) => SPECIAL_CATEGORY[s]).sort()).toEqual([...CATEGORIES].sort());
      expect(codes.filter((h) => h === WALL_BASIC).length).toBe(14);
      // Every brick broken and everything taken: the cadet is that much stronger.
      const p = w.player;
      for (let i = 0; i < w.tiles.length; i++) if (w.tiles[i] === Tile.Soft) breakBrick(w, i % w.W, Math.floor(i / w.W));
      const got = w.pickups.filter((pk) => pk.kind === 'power').map((pk) => pk.power!);
      expect(got.length).toBe(18);
      for (const pw of got) applyPower(w, p, pw);
      const ups = p.ups!;
      const levels = BASIC_UPGRADES.reduce((a, u) => a + ups[u], 0) / BASIC_UPGRADES.reduce((a, u) => a + BASIC[u].max, 0);
      const pickups = BASIC_UPGRADES.reduce((a, u) => a + ups[u] / DROP_LEVELS[u], 0) / BASIC_UPGRADES.reduce((a, u) => a + BASIC[u].max / DROP_LEVELS[u], 0);
      const each = BASIC_UPGRADES.reduce((a, u) => a + ups[u] / BASIC[u].max, 0) / BASIC_UPGRADES.length;
      for (const share of [levels, pickups, each]) {
        expect(share).toBeGreaterThanOrEqual(0.1);
        expect(share).toBeLessThanOrEqual(0.15);
      }
      // Some of each: damage and HP 10 levels (5 power-ups of 2), one or two of each of the others.
      expect([ups.damage, ups.hp]).toEqual([10, 10]);
      for (const u of ['range', 'speed', 'bombs'] as const) expect([1, 2]).toContain(ups[u]);
      expect(ups.range + ups.speed + ups.bombs).toBe(4);
      expect(SPECIAL_IDS.filter((s) => hasSpecial(p.load, s)).sort()).toEqual([...specials].sort());
      expect(w.survival!.deck).toEqual([]);
    }
    // Which special of each kind is up to chance.
    expect(seen.size).toBeGreaterThan(4);
  });

  it('with friends the bricks hide 50% more basic power-ups for each extra player (as the robots drop), still one special of each kind', () => {
    const rng = new Rng(7);
    expect([1, 2, 3, 4].map((n) => wallDeck(n, () => rng.next()).length)).toEqual([14, 21, 28, 34]);
    for (let k = 0; k < 20; k++) {
      const deck = wallDeck(1, () => rng.next());
      const n = (u: string) => deck.filter((d) => d === u).length;
      expect([n('damage'), n('hp')]).toEqual([5, 5]);
      expect(Math.min(n('range'), n('speed'), n('bombs'))).toBe(1);
      expect(Math.max(n('range'), n('speed'), n('bombs'))).toBe(2);
      expect(wallSpecials(() => rng.next()).map((s) => SPECIAL_CATEGORY[s])).toEqual([...CATEGORIES]);
    }
    const w = createSurvival(spec({ players: 3 }));
    expect(Array.from(w.hidden).filter((h) => h === WALL_BASIC).length).toBe(28);
    expect(Array.from(w.hidden).filter((h) => h >= WALL_SPECIAL).length).toBe(4);
  });

  it("a brick's power-up is one someone can still grow; a portal opening frees nothing, what its bricks hid goes elsewhere", () => {
    const w = createSurvival(spec());
    const p = w.player;
    p.ups = { damage: BASIC.damage.max, hp: BASIC.hp.max, range: BASIC.range.max, speed: 0, bombs: BASIC.bombs.max };
    for (let i = 0; i < w.tiles.length; i++) if (w.tiles[i] === Tile.Soft) breakBrick(w, i % w.W, Math.floor(i / w.W));
    const basic = w.pickups.map((pk) => pk.power!).filter((pw) => pw.startsWith('up_'));
    expect(basic.length).toBe(14);
    expect(new Set(basic)).toEqual(new Set(['up_speed']));
    // The walls keep their mix: of what they still hide, one that can grow comes out first.
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const v = createSurvival(spec({ seed }));
      v.player.ups = { damage: 0, hp: 0, range: 0, speed: 0, bombs: BASIC.bombs.max };
      v.survival!.deck = ['bombs', 'damage'];
      const i = v.hidden.findIndex((h) => h === WALL_BASIC);
      breakBrick(v, i % v.W, Math.floor(i / v.W));
      expect(v.pickups.map((pk) => pk.power)).toEqual(['up_damage']);
      expect(v.survival!.deck).toEqual(['bombs']);
    }
    // Where a portal will open, a power-up in every brick around it.
    for (const roll of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const a = createSurvival(spec());
      expect(openPortal(a, roll)).toBe(true);
      const q = a.survival!.portals[a.survival!.portals.length - 1]!;
      const b = createSurvival(spec());
      let put = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const i = (q.y + dy) * b.W + q.x + dx;
          if (b.tiles[i] !== Tile.Soft) continue;
          b.hidden[i] = WALL_SPECIAL;
          put++;
        }
      }
      if (!put) continue;
      const hid = Array.from(b.hidden).filter((h) => h).length;
      expect(openPortal(b, roll)).toBe(true);
      expect(b.survival!.portals[b.survival!.portals.length - 1]).toMatchObject({ x: q.x, y: q.y });
      expect(b.pickups.length).toBe(0);
      expect(Array.from(b.hidden).filter((h) => h).length).toBe(hid);
      return;
    }
    throw new Error('no portal opened among bricks');
  });

  it('with friends a downed cadet never bleeds out; the run is over when everyone is down', () => {
    const w = createSurvival(spec({ players: 2 }));
    w.survival!.portals = [];
    const [a, b] = w.players;
    damagePlayer(w, 9999, 'a test robot', 'kinetic', a!);
    expect(a!.downed).toBe(true);
    // Nobody by it (they start side by side).
    b!.y = a!.y + 6;
    run(w, 60);
    expect(a!.downed).toBe(true);
    expect(w.status).toBe('play');
    damagePlayer(w, 9999, 'a test robot', 'kinetic', b!);
    run(w, 4);
    expect(w.status).toBe('lost');
  });

  it('Escalating hazards reach the hardest campaign version at 500 s; Classic stays as it was', () => {
    const e = createSurvival(spec({ type: 'asteroid', escalating: true }));
    untouchable(e);
    e.survival!.portals = [];
    const from = e.hazardLevel!;
    e.time = SURVIVAL_PEAK / 2;
    run(e, 0.1);
    expect(e.hazardLevel).toBeGreaterThan(from);
    e.time = SURVIVAL_PEAK + 1;
    run(e, 0.1);
    expect(e.hazardLevel).toBe(HARDEST_LEVEL);
    const c = createSurvival(spec({ type: 'asteroid' }));
    untouchable(c);
    c.survival!.portals = [];
    const lv = c.hazardLevel;
    c.time = SURVIVAL_PEAK + 1;
    run(c, 0.1);
    expect(c.hazardLevel).toBe(lv);
  });

  it('best times are kept per level type, solo and co-op apart', () => {
    expect(survivalKey('ice', 1)).toBe('ice:solo');
    expect(survivalKey('ice', 3)).toBe('ice:coop');
  });
});
