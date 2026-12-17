import { describe, expect, it } from 'vitest';
import { createBattle, ROUND_END_DELAY, SD_INTERVAL, SD_WARN, sideOf, type BattleSpec } from './battle';
import { explode } from './bombs';
import { burnTimes } from './bots';
import { HARDEST_LEVEL } from './escalate';
import { BATTLE_COLS, BATTLE_PEAK, BATTLE_ROWS, SUDDEN_DEATH_AT } from './modes';
import { applyPower, BATTLE_BASE, CURSE_TIME, curse, POWER_CODE, POWER_LIST, SPEED_STEP } from './powers';
import { step } from './sim';
import { Tile } from './types';
import { type Bomb, NO_INPUT, type World } from './world';

const spec = (over: Partial<BattleSpec> = {}): BattleSpec => ({
  type: 'regular', escalating: false, powerups: 0.5, specials: 0.1, suddenDeath: false, teams: false,
  seats: [{ bot: null, team: 0 }, { bot: 'normal', team: 1 }, { bot: 'normal', team: 0 }, { bot: 'normal', team: 1 }], seed: 4242, ...over,
});
/** Everyone frozen: bots made into people standing still, so a test controls every move. */
const still = (w: World) => {
  for (const p of w.players) delete p.bot;
};
const run = (w: World, s: number) => {
  for (let i = 0; i < Math.round(s * 60) && w.status === 'play'; i++) step(w, w.players.map(() => NO_INPUT));
};
const bomb = (w: World, x: number, y: number, by: number, over: Partial<Bomb> = {}): Bomb => ({
  id: w.nextId++, x, y, fuse: 0, maxFuse: 2.2, kind: 'normal', golden: false, range: 3, damage: 100, owner: 'player', by,
  slideDir: null, slideSpeed: 0, kicked: false, chained: false, age: 0, ...over,
});

describe('Battle (game modes, milestone 5)', () => {
  it('a 31 x 17 arena on one screen: no robots, no portal, a cadet in every seat on its start spot with room to move', () => {
    const w = createBattle(spec());
    expect([w.W, w.H]).toEqual([BATTLE_COLS, BATTLE_ROWS]);
    expect(w.mode).toBe('battle');
    expect(w.robots.length).toBe(0);
    expect(w.boss).toBeNull();
    expect(w.players.map((p) => [p.x, p.y])).toEqual([[1, 1], [29, 15], [29, 1], [1, 15]]);
    for (const p of w.players) {
      expect(p.hp).toBe(1);
      expect(w.tiles[p.y * w.W + p.x]).toBe(Tile.Floor);
      const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => w.tiles[(p.y + dy!) * w.W + p.x + dx!] === Tile.Floor).length;
      expect(free).toBeGreaterThanOrEqual(2);
    }
    expect(w.players[1]!.bot?.level).toBe('normal');
    expect(w.players[0]!.bot).toBeUndefined();
    // Power-ups hide only in bricks, about the setup's share of them.
    let bricks = 0;
    let powers = 0;
    for (let i = 0; i < w.W * w.H; i++) {
      if (w.hidden[i]! >= POWER_CODE) {
        expect(w.tiles[i]).toBe(Tile.Soft);
        powers++;
      }
      if (w.tiles[i] === Tile.Soft) bricks++;
    }
    expect(powers / bricks).toBeGreaterThan(0.38);
    expect(powers / bricks).toBeLessThan(0.62);
  });

  it('anything that hurts kills: one flame and a cadet is out', () => {
    const w = createBattle(spec());
    still(w);
    const p = w.players[0]!;
    explode(w, bomb(w, 2, 1, 2));
    expect(p.dead).toBe(true);
    expect(p.killer).toBe(2);
  });

  it('the last cadet standing wins the round (a moment later); with teams, the last team; both gone at once is a draw', () => {
    const w = createBattle(spec());
    still(w);
    for (const p of w.players.slice(1)) p.dead = true;
    run(w, ROUND_END_DELAY - 0.2);
    expect(w.status).toBe('play');
    run(w, 0.4);
    expect(w.status).toBe('won');
    expect(w.battle!.winner).toBe(sideOf(w, w.players[0]!));
    const t = createBattle(spec({ teams: true }));
    still(t);
    // Seats 0 and 2 are team 1 (red), 1 and 3 team 2: two red cadets left is a red win.
    t.players[1]!.dead = true;
    t.players[3]!.dead = true;
    run(t, ROUND_END_DELAY + 0.2);
    expect(t.battle!.winner).toBe(1);
    const d = createBattle(spec());
    still(d);
    for (const p of d.players) p.dead = true;
    run(d, ROUND_END_DELAY + 0.2);
    expect(d.status).toBe('won');
    expect(d.battle!.winner).toBeNull();
  });

  it('power-ups: bricks give them up, cadets pick them up, flames burn the ones left lying (not the blast that freed them)', () => {
    const w = createBattle(spec());
    still(w);
    const p = w.players[0]!;
    // A brick with a bomb power-up next to the start spot.
    w.tiles[1 * w.W + 2] = Tile.Floor;
    w.tiles[1 * w.W + 3] = Tile.Soft;
    w.tiles[1 * w.W + 4] = Tile.Floor;
    w.tiles[1 * w.W + 5] = Tile.Floor;
    w.hidden[1 * w.W + 3] = POWER_CODE + POWER_LIST.indexOf('bomb');
    explode(w, bomb(w, 5, 1, 1, { range: 3 }));
    expect(w.pickups.some((pk) => pk.kind === 'power' && pk.power === 'bomb')).toBe(true);
    run(w, 0.6);
    p.x = 3;
    run(w, 0.1);
    expect(p.load.bombs).toBe(BATTLE_BASE.bombs + 1);
    applyPower(w, p, 'flame');
    applyPower(w, p, 'speed');
    applyPower(w, p, 'kick');
    applyPower(w, p, 'pierce');
    expect(p.load.range).toBe(BATTLE_BASE.range + 1);
    expect(p.load.speed).toBeCloseTo(BATTLE_BASE.speed + SPEED_STEP);
    expect(p.load.specials).toMatchObject({ util: 'kick', flame: 'pierce' });
    // A second special of a kind replaces the first.
    applyPower(w, p, 'golden');
    expect(p.load.specials.flame).toBe('golden');
    // A power-up lying in a later flame burns.
    w.tiles[5 * w.W + 5] = Tile.Floor;
    w.pickups.push({ id: w.nextId++, kind: 'power', power: 'speed', x: 5, y: 5, amount: 0, age: 1, slideDir: null });
    explode(w, bomb(w, 5, 5, 1));
    expect(w.pickups.some((pk) => pk.x === 5 && pk.y === 5)).toBe(false);
  });

  it('the curse: one of six troubles for 15 s, passed on by touching someone; no bombs, reversed controls', () => {
    const w = createBattle(spec());
    still(w);
    const [a, b] = w.players;
    curse(w, a!, 'nobomb');
    step(w, [{ ...NO_INPUT, bomb: true }, NO_INPUT, NO_INPUT, NO_INPUT]);
    expect(w.bombs.length).toBe(0);
    curse(w, a!, 'reverse');
    const x0 = a!.x;
    for (let i = 0; i < 20; i++) step(w, [{ ...NO_INPUT, dir: 1, mx: 1, my: 0 }, NO_INPUT, NO_INPUT, NO_INPUT]);
    expect(a!.x).toBeLessThanOrEqual(x0);
    // Touching another cadet hands it over.
    b!.x = a!.x + 0.3;
    b!.y = a!.y;
    run(w, 1);
    expect(a!.curse).toBeUndefined();
    expect(b!.curse).toBe('reverse');
    run(w, CURSE_TIME);
    expect(b!.curse).toBeUndefined();
  });

  it('sudden death (when on): from 3:00 steel drops ring by ring from the edge, shown first; a cadet under it is crushed', () => {
    const w = createBattle(spec({ suddenDeath: true }));
    still(w);
    w.time = SUDDEN_DEATH_AT - 0.05;
    run(w, 0.1);
    expect(w.battle!.falling.length).toBe(1);
    const first = w.battle!.falling[0]!.i;
    expect([first % w.W, Math.floor(first / w.W)]).toEqual([1, 1]);
    // The cadet on (1, 1) is still there until it lands.
    run(w, SD_WARN - 0.2);
    expect(w.players[0]!.dead).toBe(false);
    run(w, 0.3);
    expect(w.tiles[first]).toBe(Tile.Hard);
    expect(w.players[0]!.dead).toBe(true);
    expect(w.players[0]!.deathCause).toBe('the closing walls');
    // Steady drops along the top row.
    const before = w.battle!.spiral.length;
    run(w, SD_INTERVAL * 10);
    expect(before - w.battle!.spiral.length).toBeGreaterThanOrEqual(9);
    // Off: nothing ever falls.
    const off = createBattle(spec());
    still(off);
    off.time = SUDDEN_DEATH_AT + 5;
    run(off, 1);
    expect(off.battle!.falling.length).toBe(0);
  });

  it('Escalating hazards grow along the campaign to its hardest version at 3:00; Classic stays at the simplest', () => {
    const e = createBattle(spec({ type: 'train', escalating: true }));
    still(e);
    const from = e.hazardLevel!;
    const speed0 = e.hazards.trains!.speed;
    e.time = BATTLE_PEAK / 2;
    run(e, 0.1);
    expect(e.hazardLevel).toBeGreaterThan(from);
    expect(e.hazardLevel).toBeLessThan(HARDEST_LEVEL);
    e.time = BATTLE_PEAK + 1;
    run(e, 0.1);
    expect(e.hazardLevel).toBe(HARDEST_LEVEL);
    expect(e.hazards.trains!.speed).toBeGreaterThan(speed0);
    const c = createBattle(spec({ type: 'train' }));
    still(c);
    const lv = c.hazardLevel;
    c.time = BATTLE_PEAK + 1;
    run(c, 0.1);
    expect(c.hazardLevel).toBe(lv);
  });

  it('bots get out of the way of a bomb they can see, and never lay one they could not get away from', () => {
    const w = createBattle(spec({ seats: [{ bot: null, team: 0 }, { bot: 'hard', team: 0 }] }));
    const p = w.players[0]!;
    const b = w.players[1]!;
    p.dead = true;
    // An open floor, the bot in the middle, a bomb right beside it about to go.
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    b.x = 15;
    b.y = 8;
    w.bombs.push(bomb(w, 16, 8, 0, { fuse: 1.2, range: 4 }));
    run(w, 1.25);
    expect(b.dead).toBe(false);
    expect(burnTimes(w)[Math.round(b.y) * w.W + Math.round(b.x)]).toBe(Infinity);
    // Boxed into a one-cell nook with big flames: it doesn't lay a bomb there.
    const v = createBattle(spec({ seats: [{ bot: null, team: 0 }, { bot: 'hard', team: 0 }] }));
    v.players[0]!.dead = true;
    for (let y = 1; y < v.H - 1; y++) for (let x = 1; x < v.W - 1; x++) v.tiles[y * v.W + x] = Tile.Hard;
    const q = v.players[1]!;
    q.x = 5;
    q.y = 5;
    v.tiles[5 * v.W + 5] = Tile.Floor;
    v.tiles[5 * v.W + 6] = Tile.Soft;
    q.load.range = 8;
    run(v, 5);
    expect(v.bombs.length).toBe(0);
    expect(q.dead).toBe(false);
  });

  it('bots know flames go on through bombs (owner, 2026-12-17): a bomb is no cover from the blast behind it', () => {
    const w = createBattle(spec());
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    w.bombs = [bomb(w, 10, 8, 0, { fuse: 1, range: 4 }), bomb(w, 12, 8, 0, { fuse: 9, range: 2 })];
    const burn = burnTimes(w);
    // (13, 8) is past the second bomb, in the first one's reach: it burns when the first one goes, not later.
    expect(burn[8 * w.W + 13]).toBeCloseTo(1);
    expect(burn[8 * w.W + 14]).toBe(Infinity);
  });

  it('bots play a round by themselves: they blast bricks, collect power-ups, and the same seed plays out the same', () => {
    const play = () => {
      const w = createBattle(spec({ seats: [{ bot: 'normal', team: 0 }, { bot: 'normal', team: 0 }, { bot: 'hard', team: 0 }, { bot: 'easy', team: 0 }], suddenDeath: true }));
      let bombs = 0;
      let powers = 0;
      for (let i = 0; i < 60 * 260 && w.status === 'play'; i++) {
        step(w, []);
        for (const e of w.events) {
          if (e.e === 'bomb') bombs++;
          if (e.e === 'power') powers++;
        }
        w.events.length = 0;
      }
      return { bombs, powers, bricks: w.bricksBroken, time: w.time, winner: w.battle!.winner, status: w.status };
    };
    const a = play();
    expect(a.status).toBe('won');
    expect(a.bombs).toBeGreaterThan(20);
    expect(a.bricks).toBeGreaterThan(30);
    expect(a.powers).toBeGreaterThan(2);
    expect(play()).toEqual(a);
  });
});
