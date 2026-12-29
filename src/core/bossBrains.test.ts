// The first ten bosses, each to the owner's design (2026-12-18). Every test fights in the boss's own arena, cleared to
// open floor so each rule can be watched on its own.
import { describe, expect, it } from 'vitest';
import { damageBoss } from './boss';
import { BRAINS, ENGAGE, FLICKER, FLICKER_NOVA, GEAR_HOOK, GEAR_STOMP, HAULER, INFERNO, LEVIATHAN, LOCO, locoRows, METEOR, PRISM, SLUDGE, WARP, WEAVER_RING, WEAVER_SUMMON } from './bossBrains';
import { ASTEROID_KB_SCALE, asteroidKnockDist, asteroidKnockRadius } from './hazards';
import { bodyCells, chargeEnd, half, lanes, lineUp, SCREEN_TILES } from './bossKit';
import { breakBrick } from './bombs';
import { defaultProgress, loadoutOf, SPECIAL_NUMBERS } from './progress';
import { HOOK_LEVEL, makeRobot } from './robots';
import { createLevel, step } from './sim';
import { STEP, Tile } from './types';
import type { BossState, GameEvent, World } from './world';
import { NO_INPUT } from './world';

/** The boss level, all open floor, no robots, an untouchable cadet at (x, y). */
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
  // The bosses that wait for you (Brain.engage) are already engaged here; their waiting has its own test.
  (b.mem ??= {}).engaged = 1;
  return { w, b };
}

/** Steps for `seconds`, collecting events (the cadet stays put unless `free`); `each` runs after every step. */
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
    // One-shot attacks: back up at once, so a minute's moves can be watched.
    if (w.player.dead) {
      w.player.dead = false;
      w.player.deadT = 0;
    }
    if (stop) break;
  }
  return all;
}

/** Strikes that weren't there last time this was asked (each one once). */
function freshStrikes(w: World, seen: Set<object>): World['telegraphs'] {
  const out = w.telegraphs.filter((t) => !seen.has(t));
  for (const t of out) seen.add(t);
  return out;
}

const fxs = (ev: GameEvent[], what: string) => ev.filter((e) => e.e === 'bossFx' && e.what === what);

describe('the redesigned bosses (owner, 2026-12-18)', () => {
  it('all ten have their own brains, levels 10 to 100; the ones past it keep the old toolkit', () => {
    expect(Object.keys(BRAINS).sort()).toEqual(['flicker', 'gearhead', 'hauler', 'inferno', 'leviathan', 'locomotor', 'meteor', 'prism', 'sludge', 'weaver']);
    for (const level of [110, 120, 130, 140, 150]) expect(BRAINS[createLevel(level, loadoutOf(defaultProgress())).boss!.kind]).toBeUndefined();
  });

  it('they move much faster than before (0.8 to 1.4 tiles/s), the earlier ones less, the Sludge Titan slow on purpose', () => {
    const v = (k: keyof typeof BRAINS) => BRAINS[k]!.speed;
    expect(v('gearhead')).toBeGreaterThanOrEqual(1.6);
    expect(v('gearhead')).toBeLessThan(v('hauler'));
    expect(v('hauler')).toBeLessThanOrEqual(v('flicker'));
    expect(v('flicker')).toBeLessThan(v('inferno'));
    for (const k of ['hauler', 'weaver', 'flicker', 'meteor', 'locomotor', 'inferno'] as const) expect(v(k)).toBeGreaterThanOrEqual(2);
    // Slow, but well above a crawl: half again its first redesign's 1 tile/s (owner, 2026-12-19).
    expect(v('sludge')).toBe(1.5);
    // Measured: the Hauler covers its 2.1 tiles a second chasing you.
    const { w, b } = arena(20, 30, 8);
    b.awake = true;
    run(w, 0.5);
    const x0 = b.x;
    run(w, 1);
    expect(x0 - b.x).toBeGreaterThan(1.8);
  });

  it('a charge only starts lined up with you, stands still through its warning, and never slides into line', () => {
    for (const level of [20, 60, 80]) {
      const { w, b } = arena(level, 30, 4);
      let aims = 0;
      let drift = 0;
      let pre: { x: number; y: number } | null = null;
      run(w, 40, (ev) => {
        for (const e of ev) {
          if (e.e !== 'bossFx' || e.what !== 'chargeAim') continue;
          aims++;
          expect(lineUp(b, w.player, 99), `level ${level}: lined up when it aims`).not.toBeNull();
          pre = { x: b.x, y: b.y };
        }
        if (b.action === 'dashAim' && pre) {
          const horiz = b.dashDir === 1 || b.dashDir === 3;
          // Along the lane not at all; across, only settling onto its lanes (under half a tile).
          expect(Math.abs((horiz ? b.x : b.y) - (horiz ? pre.x : pre.y))).toBeLessThan(1e-9);
          drift = Math.max(drift, Math.abs((horiz ? b.y : b.x) - (horiz ? pre.y : pre.x)));
        }
        if (b.action !== 'dashAim') pre = null;
      }, false);
      expect(aims, `level ${level} charged`).toBeGreaterThan(0);
      expect(drift).toBeLessThanOrEqual(0.5 + 1e-9);
    }
  });
});

describe('Gearhead (level 10)', () => {
  it('lined up, it throws its claw, reels you in, then stomps a circle two cells round it', () => {
    const { w, b } = arena(10);
    b.awake = true;
    w.player.x = Math.round(b.x - 0.5) - 6;
    w.player.y = Math.round(b.y - 0.5);
    let caught = false;
    let stomp: World['telegraphs'][number] | undefined;
    run(w, 6, (ev) => {
      if (fxs(ev, 'hooked').length) caught = true;
      stomp ??= w.telegraphs.find((t) => t.style === 'stomp');
      return !!stomp;
    }, false);
    expect(caught).toBe(true);
    expect(stomp).toBeTruthy();
    // Reeled up to it, and the stomp's circle: two cells past its body straight out, not three; corners cut.
    expect(Math.abs(w.player.x - b.x)).toBeLessThan(1.6);
    const has = (x: number, y: number) => stomp!.cells.some((c) => c.x === x && c.y === y);
    const bx = Math.round(b.x - 0.5);
    const by = Math.round(b.y - 0.5);
    expect(has(bx - 2, by)).toBe(true);
    expect(has(bx - 3, by)).toBe(false);
    expect(has(bx + 3, by)).toBe(true);
    expect(has(bx + 4, by)).toBe(false);
    expect(has(bx - 2, by - 2)).toBe(false);
    expect(stomp!.damage).toBe(Math.round(b.power * GEAR_STOMP.dmg));
  });

  it('its claw\'s whole path is outlined while it aims, goes through walls, catches a cadet a little off its line and drags them through the walls', () => {
    const { w, b } = arena(10);
    b.awake = true;
    b.x = 40.5;
    b.y = 7.5;
    // You on row 8 behind a steel wall and a brick, 1.3 off its middle line.
    w.player.x = 33;
    w.player.y = 8.8;
    w.tiles[8 * w.W + 36] = Tile.Hard;
    w.tiles[9 * w.W + 36] = Tile.Hard;
    w.tiles[8 * w.W + 35] = Tile.Soft;
    w.tiles[9 * w.W + 35] = Tile.Soft;
    let outline: World['telegraphs'][number] | undefined;
    let caught = false;
    let stomp = false;
    run(w, 6, (ev) => {
      outline ??= w.telegraphs.find((t) => t.style === 'hook');
      if (fxs(ev, 'hooked').length) caught = true;
      stomp ||= w.telegraphs.some((t) => t.style === 'stomp');
      return stomp;
    }, false);
    expect(outline, 'outlined').toBeTruthy();
    expect(outline!.total).toBe(GEAR_HOOK.aim);
    // Its two lanes out to its full reach, through the walls.
    const xs = outline!.cells.map((c) => c.x);
    expect(Math.min(...xs)).toBe(Math.floor(40.5 - 1 - GEAR_HOOK.reach));
    expect(outline!.cells.some((c) => c.x === 36 && c.y === 8)).toBe(true);
    expect(caught).toBe(true);
    expect(stomp).toBe(true);
    // Pulled in past the steel, right up to it, on open floor.
    expect(w.player.x).toBeGreaterThan(37);
    expect(w.tiles[Math.round(w.player.y) * w.W + Math.round(w.player.x)]).toBe(Tile.Floor);
    expect(w.player.pulled).toBeFalsy();
    expect(GEAR_HOOK.wide).toBeGreaterThan(1.3);
  });

  it('out of line it never throws; enraged the claw comes back sooner (3.5 s, from 6)', () => {
    expect(GEAR_HOOK.cdRage).toBeLessThan(GEAR_HOOK.cd);
    const throws = (enraged: boolean) => {
      const { w, b } = arena(10);
      b.awake = true;
      b.enraged = enraged;
      let n = 0;
      run(w, 20, (ev) => {
        n += fxs(ev, 'hookThrow').length;
        // Never caught: the cadet slips the claw at once.
        if (b.hook?.hit) {
          b.hook.hit = false;
          b.hook.back = true;
        }
      });
      return n;
    };
    expect(throws(true)).toBeGreaterThan(throws(false));
  });

  it('past level 10 the yellow walkers hook too', () => {
    expect(HOOK_LEVEL).toBe(11);
    const hooks = (level: number) => {
      const w = createLevel(level, loadoutOf(defaultProgress()));
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
      w.boss = null;
      w.robots = [makeRobot(w, 'walker', 9, 5, false)];
      w.robots[0]!.cooldown = 0;
      w.robots[0]!.aggro = Infinity;
      w.player.x = 6;
      w.player.y = 5;
      w.player.hp = w.player.maxHp = 1e9;
      w.viewX0 = 0;
      w.viewX1 = w.W;
      return run(w, 2).some((e) => e.e === 'hookAim');
    };
    expect(hooks(10)).toBe(false);
    expect(hooks(11)).toBe(true);
  });
});

describe('Hauler (level 20)', () => {
  it('every 3 s two walls, one on you and one within 2 cells; three enraged; no bolts', () => {
    for (const enraged of [false, true]) {
      const { w, b } = arena(20, 30, 8);
      b.awake = true;
      b.enraged = enraged;
      const drops: World['telegraphs'][number][][] = [];
      const seen = new Set<object>();
      const ev = run(w, 9.5, () => {
        const fresh = freshStrikes(w, seen).filter((t) => t.style === 'crate');
        if (fresh.length) drops.push(fresh);
      });
      expect(drops.length).toBeGreaterThanOrEqual(3);
      expect(ev.some((e) => e.e === 'bossShot')).toBe(false);
      const volleys = fxs(ev, 'walls').length;
      expect(volleys).toBeGreaterThanOrEqual(3);
      expect(volleys).toBeLessThanOrEqual(4);
      for (const v of drops) {
        expect(v.length).toBe(enraged ? HAULER.nRage : HAULER.n);
        const cells = v.map((t) => t.cells[0]!);
        expect(cells.some((c) => c.x === 30 && c.y === 8)).toBe(true);
        for (const c of cells) expect(Math.max(Math.abs(c.x - 30), Math.abs(c.y - 8))).toBeLessThanOrEqual(2);
      }
    }
  });

  it('a wall that lands where nobody is turns into a brick', () => {
    const { w, b } = arena(20, 30, 8);
    b.awake = true;
    run(w, 3.5);
    const bricks = w.tiles.reduce((n, t, i) => n + (t === Tile.Soft && i % w.W >= 25 && i % w.W <= 35 ? 1 : 0), 0);
    expect(bricks).toBeGreaterThan(0);
  });

  it('it always comes for you, and charges sooner when enraged', () => {
    const { w, b } = arena(20, 30, 4);
    b.awake = true;
    const d0 = Math.hypot(b.x - 30, b.y - 4);
    run(w, 2);
    expect(Math.hypot(b.x - 30, b.y - 4)).toBeLessThan(d0 - 3);
    expect(HAULER.dashCdRage).toBeLessThan(HAULER.dashCd);
  });
});

describe('Warp Weaver (level 30)', () => {
  it('8 s into the fight it marks your four cells for 2 s, warps there, and hits for twice its shots', () => {
    const { w, b } = arena(30, 36, 8);
    b.awake = true;
    let warn = -1;
    let tg: World['telegraphs'][number] | undefined;
    let hurt = 0;
    run(w, 12, (ev) => {
      if (fxs(ev, 'warpWarn').length) {
        warn = w.time;
        tg = w.telegraphs.find((t) => t.style === 'warp');
      }
      for (const e of ev) if (e.e === 'playerHurt' && warn > 0 && w.time - warn > 1.9) hurt = Math.max(hurt, e.dmg);
      return warn > 0 && w.time - warn > 2.2;
    });
    expect(warn).toBeGreaterThan(WARP.first - 0.5);
    expect(warn).toBeLessThan(WARP.first + 1);
    expect(WARP.cd).toBeLessThanOrEqual(8);
    expect(tg!.cells.length).toBe(4);
    expect(tg!.cells.some((c) => c.x === 36 && c.y === 8)).toBe(true);
    expect(tg!.total).toBe(WARP.warn);
    // It landed over you, and the blow was twice a shot's.
    expect(bodyCells(b).some((c) => c.x === 36 && c.y === 8)).toBe(true);
    expect(hurt).toBe(Math.round(b.power * 0.8) * 2);
  });

  it('the nova: 20 bolts through steel, out 70% of the screen, then back onto its ring', () => {
    const { w, b } = arena(30, 36, 8);
    b.awake = true;
    // A steel wall right beside where it lands.
    for (let y = 1; y < w.H - 1; y++) w.tiles[y * w.W + 33] = Tile.Hard;
    (b.mem ??= {}).warpAt = 0;
    let bolts = 0;
    let far = 0;
    let back = false;
    run(w, 12, (ev) => {
      if (fxs(ev, 'nova').length) bolts = w.projectiles.filter((p) => p.ring).length;
      for (const p of w.projectiles) if (p.ring && !p.ring.back) far = Math.max(far, p.ring.r);
      if (fxs(ev, 'novaBack').length) back = true;
      return back && !w.projectiles.some((p) => p.ring);
    });
    expect(bolts).toBe(WARP.bolts);
    expect(far).toBeGreaterThanOrEqual(0.7 * SCREEN_TILES - 0.2);
    expect(back).toBe(true);
    expect(w.projectiles.some((p) => p.ring)).toBe(false);
  });

  it('out of reach (past 70% of the screen) it doesn\'t warp; enraged its bolts are faster and it warps sooner', () => {
    const { w, b } = arena(30, Math.round(b0(30).x) - 26, 8);
    b.awake = true;
    (b.mem ??= {}).warpAt = 0;
    const ev = run(w, 0.05);
    expect(fxs(ev, 'warpWarn').length).toBe(0);
    // Closer than that: it goes.
    w.player.x = b.x - 20;
    expect(fxs(run(w, 1.5), 'warpWarn').length).toBe(1);
    expect(WARP.vRage).toBeGreaterThan(WARP.v);
    expect(WARP.cdRage).toBeLessThan(WARP.cd);
  });

  it('no marked-cell strikes any more; its ring of orbs every 3 s and its hunters at all times, both sooner enraged', () => {
    for (const enraged of [false, true]) {
      const { w, b } = arena(30, 36, 8);
      b.awake = true;
      b.enraged = enraged;
      (b.mem ??= {}).warpAt = 1e9;
      let strikes = 0;
      let rings = 0;
      let hunters = 0;
      const seen = new Set<object>();
      run(w, 13, (ev) => {
        strikes += freshStrikes(w, seen).filter((t) => t.style === 'strike').length;
        rings += ev.filter((e) => e.e === 'bossShot').length;
        hunters += ev.filter((e) => e.e === 'summon').length;
        w.robots = [];
      });
      expect(strikes).toBe(0);
      expect(rings).toBeGreaterThanOrEqual(enraged ? 5 : 3);
      expect(hunters).toBeGreaterThan(0);
    }
    expect(WEAVER_RING.cdRage).toBeLessThan(WEAVER_RING.cd);
    expect(WEAVER_RING.cd).toBeLessThan(5);
    expect(WEAVER_SUMMON.cdRage).toBeLessThan(WEAVER_SUMMON.cd);
  });
});

function b0(level: number): BossState {
  return createLevel(level, loadoutOf(defaultProgress())).boss!;
}

describe('Flicker (level 40)', () => {
  it('one bolt every 1.5 s (1 s enraged) while you\'re within half the screen, stuck where it hits a wall; none from further off', () => {
    const { w, b } = arena(40, 32, 3);
    b.awake = true;
    // The cadet boxed in by steel, for the bolts to stick in.
    for (let y = 2; y <= 4; y++) for (let x = 31; x <= 33; x++) if (x !== 32 || y !== 3) w.tiles[y * w.W + x] = Tile.Hard;
    w.player.safeT = 1e9;
    const ev = run(w, 10.2);
    const shots = fxs(ev, 'bolt').length;
    expect(shots).toBeGreaterThanOrEqual(6);
    expect(shots).toBeLessThanOrEqual(8);
    expect(w.projectiles.filter((p) => p.stuck).length).toBeGreaterThan(0);
    for (const p of w.projectiles.filter((q) => q.stuck)) expect(w.tiles[Math.round(p.y) * w.W + Math.round(p.x)]).not.toBe(Tile.Hard);
    const far = arena(40, Math.round(b0(40).x) - 19, 8);
    far.b.awake = true;
    expect(fxs(run(far.w, 0.5), 'bolt').length).toBe(0);
    far.w.player.x = far.b.x - 15;
    expect(fxs(run(far.w, 0.5), 'bolt').length).toBe(1);
    expect(FLICKER.reach).toBe(17);
    expect(FLICKER.every).toBe(1.5);
    expect(FLICKER.everyRage).toBe(1);
  });

  it('its bolts fly through walls within 2 cells of it, and stick in the first one past that', () => {
    const { w, b } = arena(40, 26, 8);
    b.awake = true;
    b.x = 40.5;
    b.y = 7.5;
    // Steel 2 cells out from its body (column 38), and more steel further on (35).
    for (let y = 1; y < w.H - 1; y++) {
      w.tiles[y * w.W + 38] = Tile.Hard;
      w.tiles[y * w.W + 35] = Tile.Hard;
    }
    const xs: number[] = [];
    run(w, 4, () => {
      for (const p of w.projectiles) if (p.stuck) xs.push(p.x);
      b.x = 40.5;
      b.y = 7.5;
    });
    expect(xs.length).toBeGreaterThan(0);
    // Through the near wall, stopped by the far one.
    for (const x of xs) {
      expect(x).toBeLessThan(38);
      expect(x).toBeGreaterThan(35);
    }
  });

  it('flickered out it can\'t be hurt but keeps throwing its bolts (no cheesing it)', () => {
    const { w, b } = arena(40, 32, 8);
    b.awake = true;
    run(w, 0.5);
    damageBoss(w, 10);
    expect(b.visible).toBe(false);
    const ev = run(w, FLICKER.out - 0.1);
    expect(b.visible).toBe(false);
    expect(fxs(ev, 'bolt').length).toBeGreaterThanOrEqual(1);
  });

  it('hurt by a blast it flickers out for 2 s, so one hit at a time; lingering fire does not set it off', () => {
    const { w, b } = arena(40, 30, 8);
    b.awake = true;
    const hp = b.hp;
    damageBoss(w, 10);
    damageBoss(w, 10);
    expect(hp - b.hp).toBe(10);
    expect(b.visible).toBe(false);
    run(w, 1.9);
    expect(b.visible).toBe(false);
    run(w, 0.2);
    expect(b.visible).toBe(true);
    damageBoss(w, 10, 'linger');
    damageBoss(w, 10, 'linger');
    expect(b.visible).toBe(true);
    expect(hp - b.hp).toBe(30);
  });

  it('every 15 s it calls its stuck bolts home and heals 0.5% of its HP for each one; a flame burns a stuck bolt away', () => {
    const { w, b } = arena(40, 30, 8);
    b.awake = true;
    b.mem!.novaAt = 1e9;
    b.hp = Math.round(b.maxHp / 2);
    const put = (x: number, y: number) => w.projectiles.push({ id: w.nextId++, x, y, vx: 0, vy: 0, damage: 1, radius: 0.24, life: Infinity, style: 'hex', puddle: false, stuck: true });
    put(28, 3);
    put(28, 13);
    put(35, 2);
    // One burnt away first.
    w.explosions.push({ id: 999, x: 35, y: 2, damage: 0, owner: 'player', golden: false, t: 0.3, life: 0.3, cells: [{ x: 35, y: 2, part: 'c', end: false, dir: -1, dist: 0 }], hit: new Set([-1]), playerHit: true });
    run(w, 0.05);
    expect(w.projectiles.filter((p) => p.stuck).length).toBe(2);
    const before = b.hp;
    const ev = run(w, FLICKER.call + 3);
    expect(fxs(ev, 'recall').length).toBe(1);
    expect(fxs(ev, 'heal').length).toBe(2);
    expect(b.hp - before).toBe(2 * Math.round(b.maxHp * FLICKER.heal));
    expect(FLICKER.heal).toBe(0.005);
    expect(w.projectiles.some((p) => p.back || p.stuck)).toBe(false);
  });
});

describe('Flicker\'s nova (owner, 2026-12-19)', () => {
  it('every 10 s it stops and channels for 2 s, then bursts into 16 bolts that are harmless for their first 2 cells', () => {
    const { w, b } = arena(40, 30, 8);
    b.awake = true;
    const ev = run(w, FLICKER_NOVA.every + 0.1);
    expect(fxs(ev, 'channel').length).toBe(1);
    expect(b.action).toBe('channel');
    // It stands and throws nothing while it channels.
    const at = { x: b.x, y: b.y };
    const during = run(w, FLICKER_NOVA.channel - 0.2);
    expect(fxs(during, 'bolt').length).toBe(0);
    expect(Math.hypot(b.x - at.x, b.y - at.y)).toBeLessThan(0.01);
    // A cadet right beside it isn't hit by the burst.
    // (2.6 from its middle: clear of its body, inside the 2 harmless cells past it)
    w.player.x = b.x - 2.6;
    w.player.y = b.y;
    // (no aimed bolt at it meanwhile)
    b.mem!.bolt = 1e9;
    const ev2 = run(w, 0.5);
    expect(fxs(ev2, 'flickerNova').length).toBe(1);
    const ring = w.projectiles.filter((p) => p.quiet);
    expect(ring.length).toBeGreaterThanOrEqual(FLICKER_NOVA.n - 2);
    expect(ev2.filter((e) => e.e === 'playerHurt').length).toBe(0);
    expect(FLICKER_NOVA.n).toBe(16);
  });

  it('its bolts stick and come home to heal it like the rest; a nova and a call due together queue, the nova first, then a second apart', () => {
    const { w, b } = arena(40, 30, 8);
    b.awake = true;
    b.mem!.novaAt = w.time + 1;
    b.mem!.callAt = w.time + 1;
    b.mem!.bolt = 1e9;
    let channelAt = -1;
    let recallAt = -1;
    run(w, 6, (ev) => {
      if (fxs(ev, 'channel').length) channelAt = w.time;
      if (fxs(ev, 'recall').length) recallAt = w.time;
      return recallAt > 0;
    });
    expect(channelAt).toBeGreaterThan(0);
    expect(recallAt).toBeGreaterThanOrEqual(channelAt + FLICKER_NOVA.channel + FLICKER_NOVA.gap - 0.05);
    // The nova's bolts stuck in the arena's walls were called home.
    expect(w.projectiles.some((p) => p.back)).toBe(true);
  });
});

describe('Prism (level 50)', () => {
  it('a line of laser through you every 3 s, and both lines enraged; no shards', () => {
    for (const enraged of [false, true]) {
      const { w, b } = arena(50, 22, 8);
      b.awake = true;
      b.enraged = enraged;
      const ev = run(w, 9.1);
      expect(ev.some((e) => e.e === 'bossShot')).toBe(false);
      const lines = fxs(ev, 'laser').length;
      expect(lines).toBeGreaterThanOrEqual(3);
      expect(lines).toBeLessThanOrEqual(4);
      expect(PRISM.every).toBe(3);
    }
  });

  it('come within 3 cells and it builds its cage: four pillars, the level\'s height, one narrower; its lasers burn; dark when it dies', () => {
    const { w, b } = arena(50);
    b.awake = true;
    w.player.x = Math.round(b.x) - 3;
    w.player.y = Math.round(b.y);
    run(w, 0.1);
    const c = b.cage!;
    expect(c).toBeTruthy();
    // A square, with a row of floor between it and the top and bottom walls (owner, 2026-12-19).
    expect([c.y0, c.y1]).toEqual([2, w.H - 3]);
    expect(c.x1 - c.x0).toBe(c.y1 - c.y0);
    for (const [x, y] of [[c.x0, c.y0], [c.x1, c.y0], [c.x0, c.y1], [c.x1, c.y1]] as const) expect([Tile.Hard, Tile.Emitter]).toContain(w.tiles[y * w.W + x]);
    expect(w.player.x).toBeGreaterThan(c.x0);
    expect(w.player.x).toBeLessThan(c.x1);
    // The lasers come on after their warning.
    run(w, PRISM.build + 0.2);
    expect(w.hazards.beams.length).toBe(4);
    const mid = Math.round((c.y0 + c.y1) / 2);
    expect(w.hazards.beamCells![mid * w.W + c.x0]).toBe(1);
    expect(w.hazards.beamCells![c.y0 * w.W + c.x0 + 3]).toBe(1);
    // Walking out through its side burns.
    w.player.x = c.x0;
    w.player.y = mid;
    w.player.hp = w.player.maxHp = 1000;
    for (let i = 0; i < 40; i++) step(w, NO_INPUT);
    expect(w.player.hp).toBeLessThan(1000);
    // Down it goes: the lasers go out, the pillars stay.
    damageBoss(w, 1e9);
    step(w, NO_INPUT);
    expect(w.hazards.beams.length).toBe(0);
    expect(w.tiles[c.y0 * w.W + c.x0]).toBe(Tile.Hard);
  });
});

describe('Prism\'s cage, timed (owner, 2026-12-18)', () => {
  it('every wall inside it goes; it lasts 15 s once lit, then goes, pillars and all; 5 s later it can build another', () => {
    const { w, b } = arena(50);
    b.awake = true;
    w.player.x = Math.round(b.x) - 3;
    w.player.y = Math.round(b.y);
    // Bricks and steel all over.
    for (let y = 2; y < w.H - 2; y += 2) for (let x = 20; x < w.W - 2; x += 3) if (Math.abs(x - w.player.x) + Math.abs(y - w.player.y) > 1) w.tiles[y * w.W + x] = (x + y) % 2 ? Tile.Soft : Tile.Hard;
    run(w, 0.1);
    const c = b.cage!;
    expect(c).toBeTruthy();
    for (let y = c.y0 + 1; y < c.y1; y++) for (let x = c.x0 + 1; x < c.x1; x++) expect(w.tiles[y * w.W + x], `${x},${y}`).toBe(Tile.Floor);
    run(w, PRISM.build + PRISM.life - 0.3);
    expect(b.cage).toBeTruthy();
    expect(w.hazards.beams.length).toBe(4);
    const ev = run(w, 0.5);
    expect(fxs(ev, 'cageEnd').length).toBe(1);
    expect(b.cage).toBeUndefined();
    expect(w.hazards.beams.length).toBe(0);
    for (const [x, y] of [[c.x0, c.y0], [c.x1, c.y0], [c.x0, c.y1], [c.x1, c.y1]] as const) expect(w.tiles[y * w.W + x]).toBe(Tile.Floor);
    // Resting: you're still beside it, no new cage until 5 s are up.
    w.player.x = Math.round(b.x) - 2;
    w.player.y = Math.round(b.y);
    run(w, PRISM.rest - 0.5);
    expect(b.cage).toBeUndefined();
    w.player.x = Math.round(b.x) - 2;
    w.player.y = Math.round(b.y);
    run(w, 1);
    expect(b.cage).toBeTruthy();
  });
});

describe('Leviathan (level 60)', () => {
  it('three times the HP; charging every 2 s; three times the damage while stunned after hitting a wall', () => {
    const lv60 = b0(60);
    expect(lv60.maxHp).toBeGreaterThan(b0(50).maxHp * 2.5);
    const { w, b } = arena(60);
    b.x = 40;
    b.y = 8;
    b.awake = true;
    w.player.x = 35;
    w.player.y = 8;
    w.tiles[8 * w.W + 28] = Tile.Hard;
    let stun = false;
    run(w, 12, () => {
      stun ||= b.action === 'stun';
      return stun;
    }, false);
    expect(stun).toBe(true);
    const hp = b.hp;
    damageBoss(w, 10);
    expect(hp - b.hp).toBe(10 * LEVIATHAN.stunHurt);
    run(w, LEVIATHAN.stun + 0.05);
    expect(b.action).not.toBe('stun');
    expect(LEVIATHAN.cd).toBe(2);
  });

  it('a 3x3 body (owner, 2026-12-19): nine cells, three lanes, lined up with you in any of its three rows', () => {
    const { w, b } = arena(60);
    expect(b.size).toBe(3);
    b.x = 40;
    b.y = 8;
    expect(bodyCells(b).length).toBe(9);
    expect(lanes(b, 3)).toEqual([7, 8, 9]);
    for (const y of [7, 8, 9]) expect(lineUp(b, { ...w.player, x: 33, y }, 40)).toBe(3);
    expect(lineUp(b, { ...w.player, x: 33, y: 10 }, 40)).toBe(null);
    expect(lineUp(b, { ...w.player, x: 33, y: 6 }, 40)).toBe(null);
    // Spawned on a cell's middle, its body square on the cells.
    const fresh = b0(60);
    expect(fresh.x % 1).toBe(0);
    expect(fresh.y % 1).toBe(0);
  });

  it('it scoops you up and carries you; pinned against a wall in your lane you take twice a charge\'s damage', () => {
    const { w, b } = arena(60);
    // Boss on rows 7-9 at the right; you on row 9, a few tiles left; steel on row 9 further left (your lane only).
    b.x = 40;
    b.y = 8;
    b.awake = true;
    w.player.x = 35;
    w.player.y = 9;
    w.tiles[9 * w.W + 28] = Tile.Hard;
    w.player.hp = w.player.maxHp = 10000;
    let carried = false;
    let hurt = 0;
    for (let t = 0; t < 6 && b.action !== 'stun'; t += STEP) {
      step(w, NO_INPUT);
      for (const e of w.events) if (e.e === 'playerHurt') hurt += e.dmg;
      w.events.length = 0;
      if (b.action === 'dash' && Math.abs(w.player.x - (b.x - 1.92)) < 0.05) carried = true;
    }
    expect(carried).toBe(true);
    expect(b.action).toBe('stun');
    expect(hurt).toBe(Math.round(b.power * LEVIATHAN.smash));
    // Its nose stopped at the wall: you're right in front of the steel.
    // (its hitbox's half-width, 0.4, from the steel's face)
    expect(w.player.x).toBeCloseTo(28.5 + 0.4, 2);
  });

  it('it charges through every wall; walls on its way don\'t stop it, and you, not pinned, take nothing', () => {
    const { w, b } = arena(60);
    b.x = 40;
    b.y = 8;
    b.awake = true;
    w.player.x = 35;
    w.player.y = 8;
    // Steel on row 7 (another lane) halfway, none on row 8.
    w.tiles[7 * w.W + 31] = Tile.Hard;
    w.player.hp = w.player.maxHp = 10000;
    let hurt = 0;
    let dashed = false;
    let minX = b.x;
    for (let t = 0; t < 6; t += STEP) {
      step(w, NO_INPUT);
      for (const e of w.events) if (e.e === 'playerHurt') hurt += e.dmg;
      w.events.length = 0;
      dashed ||= b.action === 'dash';
      minX = Math.min(minX, b.x);
      if (dashed && b.action !== 'dash') break;
    }
    // Its first charge ran on past the steel, to open floor, and stopped there without a stun.
    expect(b.action).not.toBe('stun');
    expect(hurt).toBe(0);
    expect(minX).toBeLessThan(29);
  });

  it('with nobody caught it runs its lane to the end over steel and bricks; open floor there, no stun', () => {
    const { w, b } = arena(60);
    b.x = 40;
    b.y = 8;
    b.awake = true;
    w.player.x = 20;
    w.player.y = 3;
    for (let y = 1; y < w.H - 1; y++) {
      w.tiles[y * w.W + 37] = Tile.Hard;
      w.tiles[y * w.W + 33] = Tile.Soft;
    }
    // Aimed left along its rows, at nobody.
    (b.mem ??= {}).dash = 1e9;
    b.action = 'dashAim';
    b.dashDir = 3;
    b.dashSpeed = LEVIATHAN.speed;
    b.timer = 0;
    b.mem.perp = 8;
    b.mem.walls = 0;
    b.mem.far = 99;
    let stun = false;
    run(w, 4, () => {
      stun ||= b.action === 'stun';
    });
    expect(stun).toBe(false);
    expect(b.x).toBeLessThan(33);
  });

  it('a wall where its charge ends stuns it, always (owner, 2026-12-19): in front of it, or under it', () => {
    for (const where of ['front', 'under', 'edge'] as const) {
      const { w, b } = arena(60);
      b.x = 40;
      b.y = 8;
      b.awake = true;
      w.player.x = 20;
      w.player.y = 3;
      (b.mem ??= {}).dash = 1e9;
      b.action = 'dashAim';
      b.dashSpeed = LEVIATHAN.speed;
      b.timer = 0;
      b.mem.walls = 0;
      b.mem.far = 99;
      if (where === 'edge') {
        // Down its column to the level's bottom wall.
        b.dashDir = 2;
        b.mem.perp = 40;
      } else {
        b.dashDir = 3;
        b.mem.perp = 8;
        const end = chargeEnd(w, b, 3, false, 99).to;
        // A brick just past its nose there, or one under its body there.
        const x = where === 'front' ? Math.round(end - 1.5) - 1 : Math.round(end);
        w.tiles[9 * w.W + x] = Tile.Soft;
      }
      let stun = false;
      run(w, 4, () => {
        stun ||= b.action === 'stun';
        return stun;
      });
      expect(stun, where).toBe(true);
    }
  });

  it('it charges 75% faster than its first redesign (5.5 tiles/s)', () => {
    expect(LEVIATHAN.speed).toBeCloseTo(5.5 * 1.75, 6);
    expect(LEVIATHAN.speedRage).toBeGreaterThan(LEVIATHAN.speed);
    expect(LEVIATHAN.cdRage).toBeLessThan(LEVIATHAN.cd);
  });
});

describe('waiting bosses (owner, 2026-12-19)', () => {
  for (const [kind, level] of [['leviathan', 60], ['locomotor', 80], ['sludge', 90], ['hydra', 110]] as const) {
    it(`the ${kind} waits until you come 30% nearer than the screen's edge, or hurt it`, () => {
      const { w, b } = arena(level);
      delete b.mem!.engaged;
      b.awake = true;
      const x0 = b.x;
      const y0 = b.y;
      // Just outside: nothing.
      w.player.x = b.x - half(b) - ENGAGE - 1;
      w.player.y = Math.round(b.y);
      const ev = run(w, 3);
      expect(b.x).toBe(x0);
      expect(b.y).toBe(y0);
      expect(w.telegraphs.length).toBe(0);
      expect(ev.filter((e) => e.e === 'playerHurt').length).toBe(0);
      // Hurt from afar: it starts.
      damageBoss(w, 1);
      expect(b.mem!.engaged).toBe(1);
    });
  }

  it('coming within reach wakes it too', () => {
    const { w, b } = arena(60);
    delete b.mem!.engaged;
    b.awake = true;
    w.player.x = b.x - half(b) - ENGAGE + 0.5;
    w.player.y = Math.round(b.y);
    run(w, 0.1);
    expect(b.mem!.engaged).toBe(1);
    expect(ENGAGE).toBeCloseTo(0.7 * SCREEN_TILES / 2, 6);
  });
});

describe('Meteor Caller (level 70)', () => {
  it('its meteors throw you back as far as an asteroid their size does, and a wall shields you', () => {
    const { w, b } = arena(70, 34, 8);
    b.awake = true;
    run(w, 0.1);
    const small = w.telegraphs.find((t) => t.style === 'meteor' && t.cells.length === 1)!;
    expect(small.kbRadius).toBeCloseTo(asteroidKnockRadius(70), 6);
    expect(small.kbDist).toBeCloseTo(asteroidKnockDist(70), 6);
    expect(small.kbWalls).toBe(true);
    (b.mem ??= {}).next2 = w.time;
    let big: World['telegraphs'][number] | undefined;
    run(w, 1, () => {
      big ??= w.telegraphs.find((t) => t.style === 'meteor' && t.cells.length === 4);
      return !!big;
    });
    expect(big!.kbRadius).toBeCloseTo(asteroidKnockRadius(70) * ASTEROID_KB_SCALE[1]!, 6);
    expect(big!.kbDist).toBeCloseTo(asteroidKnockDist(70) + 1.2, 6);
  });

  it('every 2 s two meteors (one on you, one within 2), three enraged; they kill outright; no stomp', () => {
    const { w, b } = arena(70, 34, 8);
    b.awake = true;
    const ev = run(w, 7.9, () => {
      for (const t of w.telegraphs) expect(t.style).not.toBe('stomp');
    });
    const calls = fxs(ev, 'meteors').length;
    expect(calls).toBeGreaterThanOrEqual(3);
    expect(calls).toBeLessThanOrEqual(4);
    const { w: w2, b: b2 } = arena(70, 34, 8);
    b2.awake = true;
    b2.enraged = true;
    run(w2, 0.1);
    const small = w2.telegraphs.filter((t) => t.style === 'meteor' && t.cells.length === 1);
    expect(small.length).toBe(METEOR.nRage);
    expect(small.every((t) => t.lethal)).toBe(true);
    expect(small.some((t) => t.cells[0]!.x === 34 && t.cells[0]!.y === 8)).toBe(true);
    // A direct hit kills.
    w2.player.hp = w2.player.maxHp = 100;
    for (let i = 0; i < 120 && !w2.player.dead; i++) step(w2, NO_INPUT);
    expect(w2.player.dead).toBe(true);
  });

  it('every 10 s five 2x2 meteors and no small ones until 2 s after the last; at 30 s the 3x3 volley joins in', () => {
    const { w, b } = arena(70, 34, 8);
    b.awake = true;
    const big = { 4: 0, 9: 0 } as Record<number, number>;
    let smallInVolley = 0;
    let volley = false;
    let lastBig = -1;
    const seen = new Set<object>();
    run(w, 34, (ev) => {
      if (fxs(ev, 'big2').length) volley = true;
      for (const t of freshStrikes(w, seen)) {
        if (t.style !== 'meteor') continue;
        if (t.cells.length > 1) {
          big[t.cells.length] = (big[t.cells.length] ?? 0) + 1;
          lastBig = w.time + t.total;
        } else if (volley && w.time < lastBig + METEOR.rest - 0.05) smallInVolley++;
      }
      if (volley && lastBig > 0 && w.time > lastBig + METEOR.rest) volley = false;
    });
    expect(big[4]).toBe(3 * METEOR.big2.n);
    expect(big[9]).toBeGreaterThanOrEqual(1);
    expect(smallInVolley).toBe(0);
  });
});

describe('Locomotor (level 80)', () => {
  it('three more tracks when the fight starts: two near the top, one near the bottom, a row between each', () => {
    const { w, b } = arena(80, 38, 8);
    expect(w.hazards.trains!.tracks.map((t) => t.row)).toEqual([2, 13, 15]);
    expect(locoRows(w)).toEqual([4, 6, 11]);
    b.awake = true;
    run(w, LOCO.tracksWarn + 0.3);
    const rows = w.hazards.trains!.tracks.map((t) => t.row).sort((a, c) => a - c);
    expect(rows).toEqual([2, 4, 6, 11, 13, 15]);
    // Laid all across: the row is open floor.
    expect(w.tiles[4 * w.W + 10]).toBe(Tile.Floor);
  });

  it('its charge kills like a train, a little slower than before (12, from 15); faster and more often enraged', () => {
    expect(LOCO.speed).toBe(12);
    expect(LOCO.speedRage).toBeGreaterThan(LOCO.speed);
    expect(LOCO.cdRage).toBeLessThan(LOCO.cd);
    const { w, b } = arena(80, 36, 8);
    b.awake = true;
    w.player.y = Math.round(b.y - 0.5);
    w.player.hp = w.player.maxHp = 1e6;
    let died = false;
    for (let t = 0; t < 8 && !died; t += STEP) {
      step(w, NO_INPUT);
      died = w.player.dead;
      w.events.length = 0;
    }
    expect(died).toBe(true);
    expect(w.player.deathCause).toBe(b.name);
  });
});

describe('Sludge Titan (level 90)', () => {
  it('slow and always coming; the cells it leaves are toxic for good', () => {
    const { w, b } = arena(90, 30, 8);
    b.awake = true;
    const x0 = b.x;
    run(w, 4);
    // 1.5 tiles/s (owner, 2026-12-19).
    expect(x0 - b.x).toBeGreaterThan(4.8);
    expect(x0 - b.x).toBeLessThan(6.6);
    const toxic = w.hazards.toxic!;
    const trail = [...toxic].filter((v) => v === 1).length;
    expect(trail).toBeGreaterThanOrEqual(4);
    // The cells where it started are sludge now, and stay so.
    run(w, 10);
    expect(toxic.length ? w.hazards.toxic![8 * w.W + Math.round(x0 + 0.5)] : 0).toBe(1);
  });

  it('every 5 s (3 enraged) a slow homing goo: it hurts, slows you 60% for 3 s (owner, 2026-12-19), and a wall stops it', () => {
    const { w, b } = arena(90, 30, 3);
    b.awake = true;
    w.player.hp = w.player.maxHp = 1e6;
    let flung = 0;
    let slowed = 0;
    let hurt = 0;
    const ev = run(w, 11, (e) => {
      flung += fxs(e, 'goo').length;
      if (w.player.slowT) slowed = Math.max(slowed, w.player.slowK!);
      if (fxs(e, 'gooHit').length) hurt = Math.max(hurt, 1e6 - w.player.hp);
    });
    expect(flung).toBeGreaterThanOrEqual(2);
    expect(fxs(ev, 'gooHit').length).toBeGreaterThan(0);
    expect(slowed).toBe(SLUDGE.slow);
    expect(SLUDGE.slow).toBe(0.6);
    // A dps check (owner): the goo hurts, harder than a plain bolt.
    expect(hurt).toBeGreaterThanOrEqual(Math.round(b.power * SLUDGE.dmg));
    // It homes: fired straight at you, it still reaches you after you've moved a few cells.
    expect(SLUDGE.home).toBeGreaterThan(1);
    // A wall in its way: gone.
    const { w: w2, b: b2 } = arena(90, 30, 8);
    b2.awake = true;
    for (let y = 1; y < w2.H - 1; y++) w2.tiles[y * w2.W + 34] = Tile.Hard;
    const ev2 = run(w2, 11);
    expect(fxs(ev2, 'goo').length).toBeGreaterThan(0);
    expect(fxs(ev2, 'gooHit').length).toBe(0);
  });

  it('the slow wears off after 3 s and really slows the cadet down', () => {
    const { w } = arena(90, 30, 8);
    w.boss = null;
    w.player.slowT = SLUDGE.slowT;
    w.player.slowK = SLUDGE.slow;
    const x0 = w.player.x;
    for (let i = 0; i < 60; i++) step(w, { ...NO_INPUT, dir: 3 });
    const slowGo = x0 - w.player.x;
    for (let i = 0; i < 2.1 * 60; i++) step(w, NO_INPUT);
    expect(w.player.slowT).toBeUndefined();
    const x1 = w.player.x;
    for (let i = 0; i < 60; i++) step(w, { ...NO_INPUT, dir: 3 });
    // 60% slower (owner, 2026-12-19).
    expect(slowGo).toBeLessThan((x1 - w.player.x) * 0.45);
    expect(slowGo).toBeGreaterThan((x1 - w.player.x) * 0.3);
  });
});

describe('Inferno Core (level 100)', () => {
  it('every 10 s six bombs thrown round you (never on you), two of them remote, each landing on its marker; no other attacks', () => {
    const { w, b } = arena(100, 33, 8);
    b.awake = true;
    w.player.safeT = 1e9;
    (b.mem ??= {}).kick = 1e9;
    let volleys = 0;
    run(w, 12, (ev) => {
      if (fxs(ev, 'bombs').length) {
        volleys++;
        // Nothing yet but the markers, one a bomb (owner, 2026-12-19: thrown, not appearing at once).
        const lobs = w.telegraphs.filter((t) => t.style === 'lob' && t.total - t.t < 0.05);
        expect(lobs.length).toBe(INFERNO.n);
        expect(INFERNO.n).toBe(6);
        expect(lobs.filter((t) => t.lob!.arm !== undefined).length).toBe(INFERNO.remotes);
        expect(lobs.some((t) => t.cells[0]!.x === 33 && t.cells[0]!.y === 8)).toBe(false);
        const before = new Set(w.bombs.map((m) => m.id));
        expect(w.bombs.filter((m) => m.owner === 'boss' && m.age < 0.1).length).toBe(0);
        const spots = lobs.map((t) => t.cells[0]!);
        // Each lands where its marker was, when it runs out.
        run(w, INFERNO.fly + INFERNO.n * INFERNO.stagger + 0.05);
        const mine = w.bombs.filter((m) => m.owner === 'boss' && !before.has(m.id));
        expect(mine.length).toBe(INFERNO.n);
        for (const m of mine) expect(spots.some((c) => c.x === m.x && c.y === m.y)).toBe(true);
        expect(mine.filter((m) => m.bossRemote !== undefined).length).toBe(INFERNO.remotes);
        // Longer again, and further (owner, 2026-12-29).
        for (const m of mine) expect(m.range).toBe(5);
        expect(mine.find((m) => m.bossRemote === undefined)!.maxFuse).toBe(4);
        expect(mine.find((m) => m.bossRemote !== undefined)!.maxFuse).toBe(7);
      }
      for (const e of ev) expect(e.e).not.toBe('bossShot');
      for (const t of w.telegraphs) expect(t.style).not.toBe('beam');
    });
    expect(volleys).toBe(2);
    expect(INFERNO.arm).toBeCloseTo(1.8, 6);
    expect(INFERNO.kickFuse).toBeCloseTo(4.4, 6);
  });

  it('a remote bomb goes off the moment you step into its line (once armed), else after 5 s', () => {
    const { w, b } = arena(100, 30, 8);
    b.awake = true;
    (b.mem ??= {}).bombs = 1e9;
    b.mem.kick = 1e9;
    const rb = (x: number, y: number) => {
      w.bombs.push({ id: w.nextId++, x, y, fuse: 5, maxFuse: 5, kind: 'boss', golden: false, range: 3, damage: 1, owner: 'boss', slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0, bossRemote: w.time + INFERNO.arm });
      return w.bombs[w.bombs.length - 1]!;
    };
    // In its line from the start: it waits until it is armed.
    const a = rb(30, 6);
    run(w, INFERNO.arm - 0.1);
    expect(w.bombs.includes(a)).toBe(true);
    run(w, 0.2);
    expect(w.bombs.includes(a)).toBe(false);
    // Out of its line: it ticks down its 5 s.
    const c = rb(32, 3);
    run(w, 4.8);
    expect(w.bombs.includes(c)).toBe(true);
    run(w, 0.3);
    expect(w.bombs.includes(c)).toBe(false);
  });

  it('one kicked bomb every 10 s, halfway between throws, enraged too; enraged its bombs reach two cells further and leave no fire (owner, 2026-12-29)', () => {
    for (const enraged of [false, true]) {
      const { w, b } = arena(100, 30, Math.round(b0(100).y - 0.5));
      b.awake = true;
      b.enraged = enraged;
      const kicks: number[] = [];
      const throws: number[] = [];
      const ranges = new Set<number>();
      run(w, 34, (ev) => {
        if (fxs(ev, 'bombs').length) throws.push(w.time);
        if (fxs(ev, 'kickBomb').length) kicks.push(w.time);
        for (const m of w.bombs) if (m.owner === 'boss') {
          ranges.add(m.range);
          expect(!!m.bossHot).toBe(enraged);
        }
        expect(w.lingers.length).toBe(0);
      });
      expect(kicks.length).toBeGreaterThanOrEqual(3);
      // Halfway between throws (owner), so something comes about every 5 s.
      expect(kicks[0]).toBeGreaterThan(throws[0]!);
      for (const t of kicks) {
        const since = t - throws.filter((q) => q < t).pop()!;
        expect(since).toBeGreaterThan(4.9);
        expect(since).toBeLessThan(6);
      }
      for (let k = 1; k < kicks.length; k++) expect(kicks[k]! - kicks[k - 1]!).toBeGreaterThan(9.9);
      expect([...ranges]).toEqual([enraged ? 7 : 5]);
    }
  });
});

describe('kicked bombs (owner, 2026-12-18)', () => {
  it('slide 2 tiles/s slower: 6 a cadet\'s kick (was 8)', () => {
    expect(SPECIAL_NUMBERS.kickSpeed).toBe(6);
  });
});

void breakBrick;
