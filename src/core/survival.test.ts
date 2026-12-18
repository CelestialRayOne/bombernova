import { describe, expect, it } from 'vitest';
import { addBomb, breakBrick, explode, GOLDEN_BOSS_MULT } from './bombs';
import { damagePlayer, killRobot, spawnPickup } from './combat';
import { HARDEST_LEVEL } from './escalate';
import { SURVIVAL_COLS, SURVIVAL_PEAK, survivalKey, survivalPeak } from './modes';
import { applyPower, WALL_BASIC, WALL_SPECIAL } from './powers';
import { BASIC, PER_LEVEL, PLAYER_BASE, SPECIAL_NUMBERS } from './progress';
import { generate, waterTank } from './gen';
import { step } from './sim';
import { createSurvival, openPortal, START_ESCAPE, startEscape, survivalArena, survivalLoadout, type SurvivalSpec } from './survival';
import {
  CAMPAIGN_TOP, DIFFICULTY_SCORE, DROP_LEVELS, DRY_MAX, ESCALATING_SCORE, LEVEL_SECONDS, OVERDRIVE_AFTER, PACE_SECONDS, PORTAL_EVERY,
  PORTALS_START, robotCap, ROBOT_POINTS, robotPoints, SECONDS_PER_LEVEL, spawnInterval, SURVIVAL_SPECIALS, survivalLevel, survivalMix,
  survivalPace, survivalScales, wallDeck, wallSpecials, SURVIVAL_DIFFICULTIES, SPECIAL_DROP, DROP_CHANCE, REMOTE_FROM,
} from './survivalRules';
import { levelInfo } from './levels';
import { makeRobot, ROBOT_DEFS } from './robots';
import { Rng } from './rng';
import { BASIC_UPGRADES, CATEGORIES, hasSpecial, ROWS, SPECIAL_CATEGORY, SPECIAL_IDS, specialLv, Tile } from './types';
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

  it("difficulty (owner, 2026-12-17): Easy a level every 10 s, Hard every 6 s; the bricks' power-ups the same on all (owner, 2026-12-18)", () => {
    expect(LEVEL_SECONDS).toEqual({ easy: 10, normal: 8, hard: 6 });
    const level = (difficulty: 'easy' | 'normal' | 'hard') => {
      const w = createSurvival(spec({ difficulty }));
      untouchable(w);
      w.time = 299;
      run(w, 1.05);
      return Math.floor(w.survival!.level);
    };
    expect([level('easy'), level('normal'), level('hard')]).toEqual([31, 38, 51]);
    // The bricks' basic power-ups, alone: Easy's 21 on every difficulty (it was 21, 14 and 7), then 25% more: 26.
    const deck = (difficulty: 'easy' | 'normal' | 'hard') => createSurvival(spec({ difficulty, seed: 3 })).survival!.deck!.length;
    expect([deck('easy'), deck('normal'), deck('hard')]).toEqual([26, 26, 26]);
    expect(wallDeck(1, () => 0.5, 'hard').length).toBe(26);
    // Scores: half on Easy, half again on Hard.
    expect(robotPoints('walker', 10, false, 'easy')).toBe(Math.round(100 * DIFFICULTY_SCORE.easy));
    expect(robotPoints('walker', 10, true, 'hard')).toBe(Math.round(100 * ESCALATING_SCORE * DIFFICULTY_SCORE.hard));
    const h = createSurvival(spec({ difficulty: 'hard' }));
    h.survival!.level = 10;
    const r = makeRobot(h, 'walker', 5, 5, false);
    h.robots.push(r);
    killRobot(h, r);
    expect(h.survival!.score).toBe(150);
  });

  it('no Wall Passer in Survival at all (owner, 2026-12-17): not in the bricks, not from robots', () => {
    expect(SURVIVAL_SPECIALS).not.toContain('wallpass');
    expect(SURVIVAL_SPECIALS.length).toBe(SPECIAL_IDS.length - 1);
    let k = 0;
    for (let i = 0; i < 400; i++) expect(wallSpecials(() => ((k = (k * 9301 + 49297) % 233280), k / 233280))).not.toContain('wallpass');
    // Every drop a special: never Wall Passer either.
    const w = createSurvival(spec({ seed: 6 }));
    untouchable(w);
    const seen = new Set<string>();
    for (let i = 0; i < 600; i++) {
      const r = makeRobot(w, 'walker', 5, 5, false);
      w.robots.push(r);
      const before = w.pickups.length;
      killRobot(w, r);
      for (const pk of w.pickups.slice(before)) if (pk.power && !pk.power.startsWith('up_')) seen.add(pk.power);
      w.pickups.length = 0;
    }
    expect(seen.size).toBeGreaterThan(3);
    expect(seen.has('wallpass')).toBe(false);
  });

  it('no Remote Control in the first two minutes (owner, 2026-12-18): no robot drops it, its brick gives another bomb special', () => {
    expect(REMOTE_FROM).toBe(120);
    const drops = (time: number) => {
      const w = createSurvival(spec({ seed: 6 }));
      untouchable(w);
      w.time = time;
      const seen = new Map<string, number>();
      for (let i = 0; i < 1500; i++) {
        const r = makeRobot(w, 'walker', 5, 5, false);
        w.robots.push(r);
        const before = w.pickups.length;
        killRobot(w, r);
        for (const pk of w.pickups.slice(before)) if (pk.power && !pk.power.startsWith('up_')) seen.set(pk.power, (seen.get(pk.power) ?? 0) + 1);
        w.pickups.length = 0;
      }
      return seen;
    };
    const early = drops(REMOTE_FROM - 0.5);
    expect(early.size).toBeGreaterThan(5);
    expect(early.has('remote')).toBe(false);
    expect(drops(REMOTE_FROM).has('remote')).toBe(true);
    // Its brick, broken before 2:00 and after.
    for (const [time, want] of [[REMOTE_FROM - 1, false], [REMOTE_FROM, true]] as const) {
      const w = createSurvival(spec({ seed: 6 }));
      const i = w.hidden.findIndex((h) => h >= WALL_SPECIAL && SPECIAL_CATEGORY[SPECIAL_IDS[h - WALL_SPECIAL]!] === 'bomb');
      w.hidden[i] = WALL_SPECIAL + SPECIAL_IDS.indexOf('remote');
      w.time = time;
      breakBrick(w, i % w.W, Math.floor(i / w.W));
      const got = w.pickups.find((pk) => Math.round(pk.y) * w.W + Math.round(pk.x) === i)!.power!;
      expect(got === 'remote').toBe(want);
      expect(SPECIAL_CATEGORY[got as 'remote']).toBe('bomb');
    }
  });

  it('maxed out (owner, 2026-12-18): copies lying about fizzle out, and no special anyone has at level 5 drops or comes from a brick', () => {
    const w = createSurvival(spec({ seed: 6, players: 2 }));
    untouchable(w);
    const [a, b] = w.players as [typeof w.player, typeof w.player];
    const put = (power: string, x: number) => {
      const pk = spawnPickup(w, 'power', x, 1, 0);
      pk.power = power as never;
      return pk;
    };
    put('up_range', 3);
    put('kick', 4);
    put('up_speed', 5);
    // One cadet at the top of range and with Kick at level 5: the other can still grow both, so they stay.
    a.ups = { ...a.ups!, range: BASIC.range.max };
    (a.load.extra ??= []).push('kick');
    (a.load.lv ??= {}).kick = 5;
    step(w, NO_INPUT);
    expect(w.pickups.filter((pk) => pk.kind === 'power').map((pk) => pk.power).sort()).toEqual(['kick', 'up_range', 'up_speed']);
    // Both: they go, with their puff; the speed-up stays.
    b.ups = { ...b.ups!, range: BASIC.range.max };
    (b.load.extra ??= []).push('kick');
    (b.load.lv ??= {}).kick = 5;
    step(w, NO_INPUT);
    expect(w.pickups.filter((pk) => pk.kind === 'power').map((pk) => pk.power)).toEqual(['up_speed']);
    // Every special at level 5 for both but Echo Bombs: robots only ever drop Echo Bombs as a special.
    for (const p of [a, b]) for (const s of SURVIVAL_SPECIALS) {
      if (s === 'echo') continue;
      if (!hasSpecial(p.load, s)) (p.load.extra ??= []).push(s);
      p.load.lv![s] = 5;
    }
    w.time = 600;
    const seen = new Set<string>();
    for (let i = 0; i < 1500; i++) {
      const r = makeRobot(w, 'walker', 5, 5, false);
      w.robots.push(r);
      const before = w.pickups.length;
      killRobot(w, r);
      for (const pk of w.pickups.slice(before)) if (pk.power && !pk.power.startsWith('up_')) seen.add(pk.power);
      w.pickups.length = 0;
    }
    expect([...seen]).toEqual(['echo']);
    // A brick hiding Kick gives Echo Bombs instead.
    const i = w.hidden.findIndex((h) => h >= WALL_SPECIAL);
    w.hidden[i] = WALL_SPECIAL + SPECIAL_IDS.indexOf('kick');
    breakBrick(w, i % w.W, Math.floor(i / w.W));
    expect(w.pickups.find((pk) => Math.round(pk.y) * w.W + Math.round(pk.x) === i)?.power).toBe('echo');
  });

  it("past the campaign's top the void bots come too (owner, 2026-12-17), from a few to as many as any other kind", () => {
    const mix = levelInfo(CAMPAIGN_TOP).mix;
    expect(survivalMix(CAMPAIGN_TOP, mix).void).toBeUndefined();
    const avg = Object.values(mix).reduce((a, b) => a + b, 0) / Object.values(mix).length;
    expect(survivalMix(CAMPAIGN_TOP + 1, mix).void).toBeCloseTo(avg * 0.22);
    expect(survivalMix(CAMPAIGN_TOP + 80, mix).void).toBeCloseTo(avg);
    const w = createSurvival(spec());
    untouchable(w);
    w.time = (CAMPAIGN_TOP + 60) * SECONDS_PER_LEVEL;
    for (let i = 0; i < 40 && !w.robots.some((r) => r.kind === 'void'); i++) {
      run(w, 2);
      for (const r of w.robots) if (r.kind !== 'void') killRobot(w, r);
    }
    expect(w.robots.some((r) => r.kind === 'void')).toBe(true);
    // Before it, none.
    const e = createSurvival(spec());
    untouchable(e);
    e.time = (CAMPAIGN_TOP - 20) * SECONDS_PER_LEVEL;
    for (let i = 0; i < 20; i++) {
      run(e, 2);
      expect(e.robots.some((r) => r.kind === 'void')).toBe(false);
      for (const r of e.robots) killRobot(e, r);
    }
  });

  it("overdrive (owner, 2026-12-17): just past the campaign's top, or once everyone has topped out, ever faster, tougher, harder hitting", () => {
    // The campaign's curves, speed no longer held at 1.9 times.
    const at = (lv: number, from = CAMPAIGN_TOP + OVERDRIVE_AFTER) => survivalScales(lv, from);
    expect(at(100)).toEqual({ hpScale: 1 + 99 * 0.07, dmgScale: 1 + 99 * 0.03, speedScale: 1 + 99 * 0.005 });
    expect(at(400).speedScale).toBeGreaterThan(3);
    expect(at(600).speedScale).toBeGreaterThan(at(400).speedScale + 0.9);
    // Past its start, each level makes them tougher and harder hitting than the campaign's line alone, more and more.
    expect(at(450).hpScale / (1 + 449 * 0.07)).toBeGreaterThan(4);
    expect(at(450).dmgScale / (1 + 449 * 0.03)).toBeGreaterThan(3);
    expect(at(161).hpScale).toBeGreaterThan(1 + 160 * 0.07);
    // A walker on Normal: two maxed bombs at 20 minutes, about 15 at 50, past 25 at an hour; and it one-shots a maxed
    // cadet by then.
    const walker = (min: number) => 20 * survivalScales(Math.floor(survivalLevel(min * 60)), 69).hpScale;
    const maxed = PLAYER_BASE.damage + PER_LEVEL.damage * BASIC.damage.max;
    expect(walker(20) / maxed).toBeLessThan(2.5);
    expect(walker(50) / maxed).toBeGreaterThan(12);
    expect(walker(60) / maxed).toBeGreaterThan(24);
    expect(10 * survivalScales(Math.floor(survivalLevel(3600)), 69).dmgScale).toBeGreaterThan(PLAYER_BASE.hp + PER_LEVEL.hp * BASIC.hp.max);
    // Everyone topped out: overdrive starts there and then.
    const w = createSurvival(spec());
    untouchable(w);
    expect(w.survival!.overdriveFrom).toBe(CAMPAIGN_TOP + OVERDRIVE_AFTER);
    w.time = 60 * SECONDS_PER_LEVEL;
    run(w, 0.1);
    expect(w.survival!.overdriveFrom).toBe(CAMPAIGN_TOP + OVERDRIVE_AFTER);
    w.player.ups = Object.fromEntries(BASIC_UPGRADES.map((u) => [u, BASIC[u].max])) as typeof w.player.ups;
    run(w, 0.1);
    expect(w.survival!.overdriveFrom).toBe(61);
    w.time = 200 * SECONDS_PER_LEVEL;
    run(w, 0.1);
    expect(w.info.hpScale).toBeCloseTo(survivalScales(Math.floor(w.survival!.level), 61).hpScale);
    expect(w.info.speedScale).toBeGreaterThan(1.9);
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

  it('specials stack (owner): every one is kept, and each levels by itself, up to 5 (owner, 2026-12-18: not by its kind)', () => {
    const w = createSurvival(spec());
    const p = w.player;
    w.survival!.level = 120;
    // The owner's example: two Lingering Flames and a Golden Flame.
    applyPower(w, p, 'linger');
    applyPower(w, p, 'linger');
    applyPower(w, p, 'golden');
    expect(hasSpecial(p.load, 'linger') && hasSpecial(p.load, 'golden')).toBe(true);
    // However strong the robots are, the first one of a special starts at the bottom; the second one is a level up.
    expect(specialLv(p.load, 'linger')).toBe(1);
    expect(specialLv(p.load, 'golden')).toBe(0);
    // What they do follows their own level: Golden Flame's chance is its level 0's, not Lingering Flame's 1.
    expect(SPECIAL_NUMBERS.goldenChance(specialLv(p.load, 'golden'))).toBe(SPECIAL_NUMBERS.goldenChance(0));
    // A whole kind at once: Remote Control, Line Bombs and Echo Bombs, each at the bottom.
    for (const s of ['remote', 'line', 'echo'] as const) applyPower(w, p, s);
    expect(['remote', 'line', 'echo'].map((s) => specialLv(p.load, s as 'remote'))).toEqual([0, 0, 0]);
    for (let i = 0; i < 9; i++) applyPower(w, p, 'pierce');
    expect(specialLv(p.load, 'pierce')).toBe(5);
    expect(specialLv(p.load, 'linger')).toBe(1);
    // The game's own numbers go by it: a blast's lingering fire burns at Lingering Flame's level, not its kind's.
    expect(p.load.cat.flame).toBe(0);
  });

  it('specials are three times the share of drops they were (4%, now 12%), and each robot still brings an upgrade 48% of the time', () => {
    expect(SPECIAL_DROP).toBe(0.12);
    expect(DROP_CHANCE * (1 - SPECIAL_DROP)).toBeCloseTo(0.5 * 0.96, 10);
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

  it('the bricks hide basic power-ups worth about 23% of all the basic power (owner: 12.5%, then Easy 1.5x on every difficulty and 25% more, 2026-12-18), and one special of each kind (owner)', () => {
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
      expect(codes.filter((h) => h === WALL_BASIC).length).toBe(26);
      // Every brick broken and everything taken: the cadet is that much stronger.
      const p = w.player;
      for (let i = 0; i < w.tiles.length; i++) if (w.tiles[i] === Tile.Soft) breakBrick(w, i % w.W, Math.floor(i / w.W));
      const got = w.pickups.filter((pk) => pk.kind === 'power').map((pk) => pk.power!);
      expect(got.length).toBe(30);
      for (const pw of got) applyPower(w, p, pw);
      const ups = p.ups!;
      const levels = BASIC_UPGRADES.reduce((a, u) => a + ups[u], 0) / BASIC_UPGRADES.reduce((a, u) => a + BASIC[u].max, 0);
      const pickups = BASIC_UPGRADES.reduce((a, u) => a + ups[u] / DROP_LEVELS[u], 0) / BASIC_UPGRADES.reduce((a, u) => a + BASIC[u].max / DROP_LEVELS[u], 0);
      const each = BASIC_UPGRADES.reduce((a, u) => a + ups[u] / BASIC[u].max, 0) / BASIC_UPGRADES.length;
      for (const share of [levels, pickups, each]) {
        expect(share).toBeGreaterThanOrEqual(0.2);
        expect(share).toBeLessThanOrEqual(0.26);
      }
      // Some of each: damage and HP 20 levels (10 power-ups of 2), two of each of the others.
      expect([ups.damage, ups.hp, ups.range, ups.speed, ups.bombs]).toEqual([20, 20, 2, 2, 2]);
      expect(SPECIAL_IDS.filter((s) => hasSpecial(p.load, s)).sort()).toEqual([...specials].sort());
      expect(w.survival!.deck).toEqual([]);
    }
    // Which special of each kind is up to chance.
    expect(seen.size).toBeGreaterThan(4);
  });

  it('with friends the bricks hide 50% more basic power-ups for each extra player (as the robots drop), still one special of each kind', () => {
    const rng = new Rng(7);
    expect([1, 2, 3, 4].map((n) => wallDeck(n, () => rng.next()).length)).toEqual([26, 39, 52, 64]);
    for (let k = 0; k < 20; k++) {
      const deck = wallDeck(1, () => rng.next());
      const n = (u: string) => deck.filter((d) => d === u).length;
      expect([n('damage'), n('hp'), n('range'), n('speed'), n('bombs')]).toEqual([10, 10, 2, 2, 2]);
      expect(wallSpecials(() => rng.next()).map((s) => SPECIAL_CATEGORY[s])).toEqual([...CATEGORIES]);
    }
    const w = createSurvival(spec({ players: 3 }));
    expect(Array.from(w.hidden).filter((h) => h === WALL_BASIC).length).toBe(52);
    expect(Array.from(w.hidden).filter((h) => h >= WALL_SPECIAL).length).toBe(4);
  });

  it("a brick's power-up is one someone can still grow; a portal opening frees nothing, what its bricks hid goes elsewhere", () => {
    const w = createSurvival(spec());
    const p = w.player;
    p.ups = { damage: BASIC.damage.max, hp: BASIC.hp.max, range: BASIC.range.max, speed: 0, bombs: BASIC.bombs.max };
    for (let i = 0; i < w.tiles.length; i++) if (w.tiles[i] === Tile.Soft) breakBrick(w, i % w.W, Math.floor(i / w.W));
    const basic = w.pickups.map((pk) => pk.power!).filter((pw) => pw.startsWith('up_'));
    expect(basic.length).toBe(26);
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

  it('Escalating hazards reach the hardest campaign version at 500 s on Normal, with the robots on Easy and Hard; Classic stays as it was', () => {
    // Owner, 2026-12-18: the setup said 500 s whatever the difficulty. They keep pace with the robots' growth.
    expect(SURVIVAL_DIFFICULTIES.map(survivalPeak)).toEqual([625, SURVIVAL_PEAK, 375]);
    for (const difficulty of SURVIVAL_DIFFICULTIES) {
      const peak = survivalPeak(difficulty);
      const e = createSurvival(spec({ type: 'asteroid', escalating: true, difficulty }));
      untouchable(e);
      e.survival!.portals = [];
      const from = e.hazardLevel!;
      e.time = peak / 2;
      run(e, 0.1);
      expect(e.hazardLevel, difficulty).toBeGreaterThan(from);
      e.time = peak - 15;
      run(e, 0.1);
      expect(e.hazardLevel, difficulty).toBeLessThan(HARDEST_LEVEL);
      e.time = peak + 1;
      run(e, 0.1);
      expect(e.hazardLevel, difficulty).toBe(HARDEST_LEVEL);
    }
    const c = createSurvival(spec({ type: 'asteroid' }));
    untouchable(c);
    c.survival!.portals = [];
    const lv = c.hazardLevel;
    c.time = SURVIVAL_PEAK + 1;
    run(c, 0.1);
    expect(c.hazardLevel).toBe(lv);
  });

  it("a portal opening walled in by bricks breaks a way out to where the cadet can walk, the bricks' power-ups kept (owner, 2026-12-18)", () => {
    for (const seed of [3, 4, 5, 6]) {
      const w = createSurvival(spec({ seed }));
      w.survival!.portals = [];
      // Bricks everywhere but the cadet's own cell and the steel.
      const p = w.player;
      const home = Math.round(p.y) * w.W + Math.round(p.x);
      for (let i = 0; i < w.tiles.length; i++) if (w.tiles[i] === Tile.Floor && i !== home) w.tiles[i] = Tile.Soft;
      const hidden = [...w.hidden].filter((h) => h).sort().join(',');
      expect(openPortal(w, 0.5)).toBe(true);
      const portal = w.survival!.portals[0]!;
      // A walkable way from the portal to the cadet (bombs aside: none here).
      const W = w.W;
      const seen = new Set([portal.y * W + portal.x]);
      const q = [portal.y * W + portal.x];
      for (let h = 0; h < q.length; h++) {
        const c = q[h]!;
        for (const k of [c - 1, c + 1, c - W, c + W]) {
          if (seen.has(k) || k < 0 || k >= w.tiles.length || w.tiles[k] !== Tile.Floor) continue;
          seen.add(k);
          q.push(k);
        }
      }
      expect(seen.has(home), `seed ${seed}`).toBe(true);
      // Every power-up the arena hid is still hidden somewhere.
      expect([...w.hidden].filter((h) => h).sort().join(','), `seed ${seed}`).toBe(hidden);
    }
  });

  it('robots come for the cadet from anywhere, on screen or off (owner, 2026-12-18: they wandered until close)', () => {
    const w = createSurvival(spec({ seed: 12 }));
    untouchable(w);
    w.survival!.portals = [];
    // An open arena: nothing between them but floor.
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) if (w.tiles[y * w.W + x] === Tile.Soft) w.tiles[y * w.W + x] = Tile.Floor;
    const p = w.player;
    // Far off (the camera shows only part of the arena; nothing of it here).
    w.viewX0 = -100;
    w.viewX1 = -90;
    const far = p.x < w.W / 2 ? w.W - 3 : 2;
    const r = makeRobot(w, 'walker', far, p.y < w.H / 2 ? w.H - 3 : 2, false);
    w.robots.push(r);
    const d0 = Math.abs(r.x - p.x) + Math.abs(r.y - p.y);
    expect(d0).toBeGreaterThan(20);
    run(w, 25);
    const d1 = Math.abs(r.x - p.x) + Math.abs(r.y - p.y);
    expect(d1).toBeLessThan(3);
  });

  it('best times are kept per level type, solo and co-op apart', () => {
    expect(survivalKey('ice', 1)).toBe('ice:solo');
    expect(survivalKey('ice', 3)).toBe('ice:coop');
  });
});
