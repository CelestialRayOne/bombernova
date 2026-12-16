import { describe, expect, it } from 'vitest';
import { damagePlayer, killRobot } from './combat';
import { HARDEST_LEVEL } from './escalate';
import { SURVIVAL_COLS, SURVIVAL_PEAK, survivalKey } from './modes';
import { applyPower } from './powers';
import { BASIC, PER_LEVEL, PLAYER_BASE } from './progress';
import { step } from './sim';
import { createSurvival, type SurvivalSpec } from './survival';
import { PORTAL_EVERY, PORTALS_START, robotCap, SECONDS_PER_LEVEL, survivalLevel } from './survivalRules';
import { ROWS } from './types';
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

  it('destroyed robots drop power-ups (never scraps), more with more players; upgrades add levels up to the top', () => {
    const drops = (players: number) => {
      const w = createSurvival(spec({ players, seed: 5 }));
      untouchable(w);
      let n = 0;
      for (let i = 0; i < 400; i++) {
        run(w, 0.5);
        for (const r of w.robots) if (r.state !== 'dying') killRobot(w, r);
        n = w.pickups.filter((pk) => pk.kind === 'power').length;
      }
      expect(w.pickups.some((pk) => pk.kind === 'gold' || pk.kind === 'goldBig')).toBe(false);
      return n / w.kills;
    };
    const solo = drops(1);
    expect(solo).toBeGreaterThan(0.2);
    expect(solo).toBeLessThan(0.4);
    expect(drops(2)).toBeGreaterThan(solo * 1.2);
    const w = createSurvival(spec());
    const p = w.player;
    p.hp = 50;
    applyPower(w, p, 'up_hp', 3);
    expect(p.maxHp).toBe(PLAYER_BASE.hp + PER_LEVEL.hp * 3);
    expect(p.hp).toBe(50 + PER_LEVEL.hp * 3);
    applyPower(w, p, 'up_damage', 2);
    expect(p.load.damage).toBe(PLAYER_BASE.damage + PER_LEVEL.damage * 2);
    for (let i = 0; i < 40; i++) applyPower(w, p, 'up_bombs', 1);
    expect(p.load.bombs).toBe(PLAYER_BASE.bombs + PER_LEVEL.bombs * BASIC.bombs.max);
    // A special is as strong as the robots are by now.
    w.survival!.level = 61;
    applyPower(w, p, 'pierce');
    expect(p.load.specials.flame).toBe('pierce');
    expect(p.load.cat.flame).toBe(3);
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
