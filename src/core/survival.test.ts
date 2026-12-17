import { describe, expect, it } from 'vitest';
import { damagePlayer, killRobot } from './combat';
import { HARDEST_LEVEL } from './escalate';
import { SURVIVAL_COLS, SURVIVAL_PEAK, survivalKey } from './modes';
import { applyPower } from './powers';
import { BASIC, PER_LEVEL, PLAYER_BASE } from './progress';
import { generate } from './gen';
import { step } from './sim';
import { createSurvival, survivalArena, survivalLoadout, type SurvivalSpec } from './survival';
import { DROP_LEVELS, DRY_MAX, PORTAL_EVERY, PORTALS_START, robotCap, SECONDS_PER_LEVEL, survivalLevel } from './survivalRules';
import { hasSpecial, ROWS, Tile } from './types';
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

  it('robots come out of the portals hunting, up to a cap; the robots grow a campaign level every 5 s and more portals open', () => {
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
    expect(w.robots.filter((r) => r.state !== 'dying').length).toBeLessThanOrEqual(robotCap(w.survival!.level, 1));
    expect(survivalLevel(500)).toBeCloseTo(1 + 500 / SECONDS_PER_LEVEL);
    // Later on, the robots that come out are tougher, and of more kinds.
    const late = createSurvival(spec());
    untouchable(late);
    late.time = 400;
    run(late, 30);
    const fresh = late.robots.filter((r) => r.kind === 'walker');
    expect(fresh.length).toBeGreaterThan(0);
    expect(Math.max(...fresh.map((r) => r.maxHp))).toBeGreaterThan(20 * 5);
    expect(new Set(late.robots.map((r) => r.kind)).size).toBeGreaterThan(2);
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

  it('the cadets start in the middle, the arena keeps half its bricks', () => {
    for (const type of ['regular', 'ice', 'train', 'conveyor', 'laser'] as const) {
      for (const seed of [1, 2, 3]) {
        const sp = spec({ type, seed, players: 2 });
        const w = createSurvival(sp);
        const p = w.player;
        expect(Math.abs(p.x - (w.W - 1) / 2), `${type} ${seed} x`).toBeLessThanOrEqual(3);
        expect(Math.abs(p.y - (w.H - 1) / 2), `${type} ${seed} y`).toBeLessThanOrEqual(3);
        expect(w.tiles[p.y * w.W + p.x]).toBe(Tile.Floor);
        expect(Math.abs(w.players[1]!.x - p.x) + Math.abs(w.players[1]!.y - p.y)).toBeLessThanOrEqual(3);
        const full = generate(survivalArena(sp), survivalLoadout());
        const bricks = (t: ArrayLike<number>) => Array.from(t).filter((v) => v === Tile.Soft).length;
        const kept = bricks(w.tiles) / bricks(full.tiles);
        expect(kept, `${type} ${seed}`).toBeGreaterThan(0.4);
        expect(kept, `${type} ${seed}`).toBeLessThanOrEqual(0.5);
      }
    }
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
