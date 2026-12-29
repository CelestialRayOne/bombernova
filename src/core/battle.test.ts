import { describe, expect, it } from 'vitest';
import { battleSpawns, createBattle, ROUND_END_DELAY, SD_INTERVAL, SD_WARN, sideOf, type BattleSpec } from './battle';
import { breakBrick, explode } from './bombs';
import { botInput, burnTimes } from './bots';
import { HARDEST_LEVEL } from './escalate';
import { BATTLE_COLS, BATTLE_PEAK, BATTLE_ROWS, SUDDEN_DEATH_AT } from './modes';
import { applyPower, BATTLE_BASE, battleLoadout, CURSE_TIME, curse, POWER_CODE, POWER_HIDDEN, POWER_LIST, SPECIAL_POWERS, SPECIAL_UNLOCK, SPEED_STEP } from './powers';
import { SPECIAL_NUMBERS } from './progress';
import { killPlayer } from './combat';
import { step } from './sim';
import { waterTank } from './gen';
import { inAirAt, oxygenOf } from './hazards';
import { hasSpecial, type LevelType, Tile } from './types';
import { type Bomb, NO_INPUT, type Telegraph, type World } from './world';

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
      if (w.hidden[i] === POWER_HIDDEN) {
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
    expect(hasSpecial(p.load, 'kick') && hasSpecial(p.load, 'pierce')).toBe(true);
    // Power-ups stack (owner, 2026-12-17): a second special of a kind is kept alongside the first.
    applyPower(w, p, 'golden');
    expect(hasSpecial(p.load, 'golden') && hasSpecial(p.load, 'pierce')).toBe(true);
    // A power-up lying in a later flame burns.
    w.tiles[5 * w.W + 5] = Tile.Floor;
    w.pickups.push({ id: w.nextId++, kind: 'power', power: 'speed', x: 5, y: 5, amount: 0, age: 1, slideDir: null });
    explode(w, bomb(w, 5, 5, 1));
    expect(w.pickups.some((pk) => pk.x === 5 && pk.y === 5)).toBe(false);
  });

  it('stacked specials all work at once: remote, line and echo bombs together (owner, 2026-12-17)', () => {
    const w = createBattle(spec());
    still(w);
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    const p = w.players[0]!;
    for (const pw of ['bomb', 'bomb', 'bomb', 'remote', 'line', 'echo'] as const) applyPower(w, p, pw);
    p.x = 3;
    p.y = 8;
    p.facing = 1;
    const press = { ...NO_INPUT, bomb: true };
    const inputs = (i: typeof NO_INPUT) => w.players.map((q) => (q === p ? i : NO_INPUT));
    step(w, inputs(press));
    step(w, inputs(NO_INPUT));
    step(w, inputs(press));
    // Line Bombs at full power (owner, 2026-12-17: Battle's specials are at their level 5): all 4 bombs in a line,
    // all of them remote bombs.
    expect(battleLoadout().cat).toEqual({ bomb: 5, move: 5, flame: 5, util: 5 });
    const mine = w.bombs.filter((b) => b.by === p.id);
    expect(mine.length).toBe(4);
    expect(mine.every((b) => b.kind === 'remote')).toBe(true);
    // Remote Control's own fuse.
    expect(Math.max(...mine.map((b) => b.maxFuse))).toBe(SPECIAL_NUMBERS.remoteFuse);
    // A line of remote bombs isn't cut short as a line of regular ones is (owner, 2026-12-29).
    expect(Math.min(...mine.map((b) => b.fuse))).toBeGreaterThan(SPECIAL_NUMBERS.remoteFuse - 0.2);
    step(w, inputs({ ...NO_INPUT, specialDown: true }));
    step(w, inputs(NO_INPUT));
    expect(w.bombs.filter((b) => b.by === p.id).length).toBe(0);
    // And every blast echoes.
    expect(w.echoes.length).toBe(4);
  });

  it('as many bombs and as long flames as you pick up; speed tops out at 9 (owner, 2026-12-18: uncapped, the speed cap up 50%)', () => {
    const w = createBattle(spec());
    still(w);
    const p = w.players[0]!;
    for (let i = 0; i < 20; i++) for (const pw of ['bomb', 'flame', 'speed'] as const) applyPower(w, p, pw);
    expect(p.load.bombs).toBe(BATTLE_BASE.bombs + 20);
    expect(p.load.range).toBe(BATTLE_BASE.range + 20);
    expect(p.load.speed).toBe(9);
    // Everything that counted is carried (it scatters when the cadet goes down); speed-ups past the top did nothing.
    const carried = (k: string) => (p.carried ?? []).filter((x) => x === k).length;
    expect([carried('bomb'), carried('flame'), carried('speed')]).toEqual([20, 20, (9 - BATTLE_BASE.speed) / SPEED_STEP]);
    // Twenty bombs laid, every one of them out at once.
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    p.y = 8;
    for (let x = 2; x < 23; x++) {
      p.x = x;
      step(w, w.players.map((q) => (q === p ? { ...NO_INPUT, bomb: true } : NO_INPUT)));
      step(w, w.players.map(() => NO_INPUT));
    }
    expect(w.bombs.filter((b) => b.by === p.id).length).toBe(21);
  });

  it("an echo never burns a power-up, not even one its first blast just uncovered (owner, 2026-12-18)", () => {
    const w = createBattle(spec());
    still(w);
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    const p = w.players[0]!;
    applyPower(w, p, 'echo');
    p.x = 1;
    p.y = 12;
    // A brick hiding a power-up two tiles from the bomb: the blast breaks it, the echo comes back through it.
    w.tiles[8 * w.W + 7] = Tile.Soft;
    w.hidden[8 * w.W + 7] = POWER_CODE + POWER_LIST.indexOf('flame');
    w.bombs.push(bomb(w, 5, 8, p.id, { fuse: 0.05 }));
    run(w, 0.2);
    expect(w.pickups.some((pk) => pk.kind === 'power' && pk.x === 7 && pk.y === 8)).toBe(true);
    expect(w.echoes.length).toBe(1);
    // The echo bursts over it (long after the 0.6 s a new power-up is safe from the flames that freed it).
    for (const pk of w.pickups) pk.age = 5;
    run(w, SPECIAL_NUMBERS.echoDelay + 0.5);
    expect(w.echoes.length).toBe(0);
    expect(w.pickups.some((pk) => pk.kind === 'power' && pk.power === 'flame' && pk.x === 7 && pk.y === 8)).toBe(true);
    // Any other flame still burns one left lying (the classic rule).
    explode(w, bomb(w, 5, 8, 1));
    expect(w.pickups.some((pk) => pk.x === 7 && pk.y === 8)).toBe(false);
  });

  it('Golden Flame in Battle makes every bomb golden (owner, 2026-12-17: 100%)', () => {
    const w = createBattle(spec());
    still(w);
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    const p = w.players[0]!;
    p.safeT = 1e9;
    const lay = () => {
      w.bombs = [];
      step(w, w.players.map((q) => (q === p ? { ...NO_INPUT, bomb: true } : NO_INPUT)));
      return w.bombs.find((b) => b.by === p.id);
    };
    expect(lay()!.golden).toBe(false);
    applyPower(w, p, 'golden');
    for (let k = 0; k < 30; k++) expect(lay()!.golden).toBe(true);
  });

  it('specials: none until 30% of the bricks are broken, then each turns up once a round at most (owner, 2026-12-17)', () => {
    const w = createBattle(spec({ powerups: 1, specials: 1 }));
    still(w);
    const bricks = w.battle!.bricks;
    expect(bricks).toBeGreaterThan(100);
    expect(Array.from(w.hidden).filter((h) => h === POWER_HIDDEN).length).toBe(bricks);
    const got: string[] = [];
    let broken = 0;
    for (let i = 0; i < w.W * w.H; i++) {
      if (w.tiles[i] !== Tile.Soft) continue;
      breakBrick(w, i % w.W, Math.floor(i / w.W));
      broken++;
      const pk = w.pickups.pop()!;
      if (SPECIAL_POWERS.includes(pk.power!)) {
        expect(broken, `${pk.power} at brick ${broken}`).toBeGreaterThan(SPECIAL_UNLOCK * bricks);
        got.push(pk.power!);
      }
    }
    // With every power-up special once they may be: each one exactly once.
    expect([...got].sort()).toEqual([...SPECIAL_POWERS].sort());
  });

  it("a cadet who goes down has its power-ups scatter over the arena 3 s later, onto open cells (owner, 2026-12-17)", () => {
    const w = createBattle(spec());
    still(w);
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    const [a, b] = w.players;
    for (const pw of ['bomb', 'bomb', 'flame', 'speed', 'remote', 'echo'] as const) applyPower(w, b!, pw);
    // At its top (speed: bombs and flames have none) a basic one does nothing, so it isn't kept to scatter; the curse
    // never is.
    const speed = b!.load.speed;
    b!.load.speed = 9;
    applyPower(w, b!, 'speed');
    b!.load.speed = speed;
    applyPower(w, b!, 'curse');
    const kept = [...b!.carried!];
    expect(kept.sort()).toEqual(['bomb', 'bomb', 'echo', 'flame', 'remote', 'speed']);
    w.pickups = [];
    killPlayer(w, 'a test', 'kinetic', b!);
    run(w, 2.9);
    expect(w.pickups.length).toBe(0);
    run(w, 0.2);
    expect(w.pickups.map((pk) => pk.power).sort()).toEqual(kept);
    for (const pk of w.pickups) {
      expect(w.tiles[Math.round(pk.y) * w.W + Math.round(pk.x)]).toBe(Tile.Floor);
      expect(Math.abs(pk.x - a!.x) >= 1 || Math.abs(pk.y - a!.y) >= 1).toBe(true);
    }
    // They fly there first: not to be picked up until they land.
    expect(w.pickups.every((pk) => pk.flight! > 0 && pk.fromX === b!.x)).toBe(true);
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

  it("bots know whose bombs are cover (owner, 2026-12-17): someone else's bomb shields from a blast, a cadet's own doesn't", () => {
    const w = createBattle(spec());
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    // Both cadet 0's: (13, 8), past the second bomb in the first one's reach, burns when the first one goes.
    w.bombs = [bomb(w, 10, 8, 0, { fuse: 1, range: 4 }), bomb(w, 12, 8, 0, { fuse: 9, range: 2 })];
    expect(burnTimes(w)[8 * w.W + 13]).toBeCloseTo(1);
    expect(burnTimes(w)[8 * w.W + 14]).toBe(Infinity);
    // The second one cadet 1's: it stops the first one's flames, so (13, 8) burns only when it goes, set off by them.
    w.bombs = [bomb(w, 10, 8, 0, { fuse: 1, range: 4 }), bomb(w, 12, 8, 1, { fuse: 9, range: 2 })];
    expect(burnTimes(w)[8 * w.W + 13]).toBeCloseTo(1 + 0.1);
  });

  it('bots count a blast in the steps a brick is crumbling away as getting through it (owner, 2026-12-17: it does)', () => {
    const w = createBattle(spec());
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    still(w);
    for (const p of w.players) p.x = p.y = 15;
    // The brick between the bomb and (12, 8) is gone this step, just before the bomb goes off in it.
    w.bombs = [bomb(w, 10, 8, 0, { fuse: 0.005, range: 4 })];
    w.collapse.set(8 * w.W + 11, 0.016);
    expect(burnTimes(w)[8 * w.W + 12]).toBeLessThan(0.05);
    step(w, w.players.map(() => NO_INPUT));
    expect(w.explosions.some((e) => e.cells.some((c) => c.x === 12 && c.y === 8))).toBe(true);
  });

  it('a bot never lays a bomb in the step it sets its remote bombs off (it would be a remote one too, going off under it)', () => {
    const w = createBattle(spec({ seats: [{ bot: 'normal', team: 0 }, { bot: null, team: 0 }] }));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    const [b, foe] = w.players as [typeof w.players[0], typeof w.players[0]];
    b.x = 10;
    b.y = 7;
    foe.x = 14;
    foe.y = 4;
    b.load.extra = ['remote'];
    b.load.bombs = 3;
    // A brick by it to blast (it came to lay a bomb here), and its remote bomb with the foe in its blast.
    w.tiles[7 * w.W + 9] = Tile.Soft;
    w.bombs = [bomb(w, 14, 8, b.id, { kind: 'remote', fuse: Infinity, maxFuse: Infinity, range: 6 })];
    b.bot!.think = 0;
    b.bot!.path = [];
    const inp = botInput(w, b, 1 / 60, (q) => sideOf(w, q));
    expect(b.bot!.goal).toBe('brick');
    expect(inp.specialDown).toBe(true);
    expect(inp.bomb).toBe(false);
  });

  it('no bot ever blows itself up on its own, at any level (owner, 2026-12-17): alone in the arena, and in openings', () => {
    let own = 0;
    for (const level of ['easy', 'normal', 'hard'] as const) {
      for (let r = 0; r < 8; r++) {
        // Alone: the person sits walled off in its corner, out of everyone's way.
        const w = createBattle(spec({ seed: 4000 + r * 313, seats: [{ bot: null, team: 0 }, { bot: level, team: 0 }] }));
        for (const [x, y] of [[2, 1], [1, 2], [2, 2]] as const) w.tiles[y * w.W + x] = Tile.Hard;
        w.players[0]!.safeT = 1e9;
        for (let i = 0; i < 60 * 90 && w.status === 'play'; i++) {
          step(w, []);
          for (const e of w.events) if (e.e === 'playerDie' && e.cause === 'your own bomb') own++;
          w.events.length = 0;
        }
      }
    }
    // Four Hard bots at once, through the opening, when they all lay their first bombs.
    for (let r = 0; r < 12; r++) {
      const w = createBattle(spec({ seed: 31337 + r * 997, seats: [0, 1, 2, 3].map(() => ({ bot: 'hard' as const, team: 0 })) }));
      for (let i = 0; i < 60 * 15 && w.status === 'play'; i++) {
        step(w, []);
        for (const e of w.events) if (e.e === 'playerDie' && e.cause === 'your own bomb') own++;
        w.events.length = 0;
      }
    }
    expect(own).toBe(0);
  }, 60_000);

  it('arenas (owner, 2026-12-17: look at every level type): water has air, Classic too; no sealed room; no pad or beam at a start', () => {
    const seats = Array.from({ length: 8 }, () => ({ bot: 'normal' as const, team: 0 }));
    for (let seed = 1; seed <= 40; seed++) {
      for (const escalating of [false, true]) {
        const water = createBattle(spec({ type: 'water', escalating, seed, seats }));
        expect(water.hazards.water!.total).toBe(waterTank(50, water.W));
        expect(water.hazards.water!.pockets!.length, `water ${seed}`).toBeGreaterThanOrEqual(3);
      }
      const tp = createBattle(spec({ type: 'teleport', seed, seats }));
      const spawns = battleSpawns(tp.W, tp.H);
      for (const pd of tp.hazards.pads) for (const [x, y] of spawns) expect(Math.abs(pd.x - x) + Math.abs(pd.y - y), `pad ${seed}`).toBeGreaterThan(1);
      // Every open cell can be walked to from every other, pads left out (bricks can be blasted).
      const open = (i: number) => tp.tiles[i] !== Tile.Hard && tp.tiles[i] !== Tile.Border && tp.tiles[i] !== Tile.Emitter;
      const first = tp.tiles.findIndex((_, i) => open(i));
      const seen = new Set([first]);
      const q = [first];
      while (q.length) {
        const c = q.pop()!;
        for (const n of [c + 1, c - 1, c + tp.W, c - tp.W]) if (!seen.has(n) && open(n)) {
          seen.add(n);
          q.push(n);
        }
      }
      expect(seen.size, `teleport ${seed}`).toBe(tp.tiles.reduce((k, _, i) => k + (open(i) ? 1 : 0), 0));
      // A laser arena's beams hurt all the way along, or are gone (never half switched off by a start).
      const la = createBattle(spec({ type: 'laser', seed, seats }));
      for (const b of la.hazards.beams) {
        const horiz = b.y0 === b.y1;
        expect(la.tiles[b.y0 * la.W + b.x0]).toBe(Tile.Emitter);
        for (let k = 1; k < (horiz ? Math.abs(b.x1 - b.x0) : Math.abs(b.y1 - b.y0)); k++) {
          const x = horiz ? Math.min(b.x0, b.x1) + k : b.x0;
          const y = horiz ? b.y0 : Math.min(b.y0, b.y1) + k;
          expect(la.hazards.beamCells![y * la.W + x], `laser ${seed}`).toBe(1);
          for (const [sx, sy] of battleSpawns(la.W, la.H)) expect(Math.abs(x - sx) + Math.abs(y - sy)).toBeGreaterThan(1);
        }
      }
    }
  });

  it('bots see bombs where they will be when they go off: riding a belt, into flames, set off by a meteor; a quantum wall gone by then lets flames by', () => {
    const w = createBattle(spec({ type: 'conveyor' }));
    still(w);
    for (const p of w.players) p.x = p.y = 15;
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    const belt = w.hazards.belt!;
    belt.dirs.fill(-1);
    belt.speed = 1.5;
    for (let x = 4; x < 20; x++) belt.dirs[8 * w.W + x] = 1;
    // Laid at (5, 8): 3 tiles on by the time it goes, so its flames come from (8, 8), not from where it was laid.
    w.bombs = [bomb(w, 5, 8, 0, { fuse: 2, range: 2 })];
    let burn = burnTimes(w);
    expect(burn[7 * w.W + 8]).toBeCloseTo(2, 1);
    expect(burn[7 * w.W + 5]).toBe(Infinity);
    // Riding into a blast that is still burning: it goes off there, a moment later.
    w.explosions.push({ id: 900, x: 7, y: 8, cells: [{ x: 7, y: 8 }], damage: 1, owner: 'player', golden: false, t: 1.5, life: 1.5, hit: new Set(), by: 1 } as unknown as World['explosions'][number]);
    burn = burnTimes(w);
    expect(burn[7 * w.W + 7]).toBeLessThan(1.3);
    expect(burn[7 * w.W + 8]).toBe(Infinity);
    w.explosions = [];
    // Riding into the flames of a blast still to come, while they burn: the same.
    w.bombs = [bomb(w, 5, 8, 0, { fuse: 3, range: 2 }), bomb(w, 7, 6, 1, { fuse: 0.8, range: 3 })];
    burn = burnTimes(w);
    expect(burn[9 * w.W + 7]).toBeGreaterThan(0.9);
    expect(burn[9 * w.W + 7]).toBeLessThan(1.3);
    // A meteor landing on a still bomb sets it off when it lands.
    belt.dirs.fill(-1);
    w.bombs = [bomb(w, 10, 4, 0, { fuse: 2, range: 2 })];
    const meteor: Telegraph = { id: 901, cells: [{ x: 10, y: 4 }], t: 0.5, total: 1.7, damage: 0, style: 'asteroid', hpFraction: 0.45, knockback: false, hold: 0, fired: false };
    w.telegraphs = [meteor];
    expect(burnTimes(w)[5 * w.W + 10]).toBeCloseTo(0.5, 1);
    // Its shockwave would throw a cadet standing by it into a flame: that cell counts as burning as it lands.
    w.bombs = [bomb(w, 14, 2, 1, { fuse: 1.05, range: 4 })];
    meteor.knockback = true;
    meteor.kbRadius = 3;
    meteor.kbDist = 2.4;
    meteor.t = 1;
    expect(burnTimes(w)[4 * w.W + 12]).toBeLessThan(1);
    expect(burnTimes(w)[4 * w.W + 8]).toBe(Infinity);
    // Quantum: a wall that will have switched off by the time the bomb goes lets its flames through.
    const qa = createBattle(spec({ type: 'quantum' }));
    still(qa);
    for (const p of qa.players) p.x = p.y = 15;
    for (let y = 1; y < qa.H - 1; y++) for (let x = 1; x < qa.W - 1; x++) qa.tiles[y * qa.W + x] = Tile.Floor;
    const qi = 8 * qa.W + 11;
    qa.tiles[qi] = Tile.Quantum;
    qa.qSolid[qi] = 1;
    qa.hazards.quantum!.group[qi] = 0;
    const g = qa.hazards.quantum!.groups[0]!;
    g.period = 4;
    g.phase = 2 - qa.time;
    g.solid = true;
    qa.bombs = [bomb(qa, 10, 8, 0, { fuse: 1.5, range: 4 })];
    expect(burnTimes(qa)[8 * qa.W + 12]).toBeCloseTo(1.5, 1);
    qa.bombs = [bomb(qa, 10, 8, 0, { fuse: 0.1, range: 4 })];
    expect(burnTimes(qa)[8 * qa.W + 12]).toBe(Infinity);
  });

  it("a bot with Golden Flame plans for its bomb being golden (60% of them at full power): flames to the walls", () => {
    // A long open corridor, steel all round, a brick at its end: plain flames (two out) it can get away from down the
    // corridor, a golden blast burns all of it.
    const laid = (golden: boolean) => {
      const w = createBattle(spec({ seats: [{ bot: null, team: 0 }, { bot: 'hard', team: 0 }] }));
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Hard;
      for (let x = 8; x < 28; x++) w.tiles[5 * w.W + x] = Tile.Floor;
      w.tiles[5 * w.W + 28] = Tile.Soft;
      // The person sits walled off where nobody can get at it: the brick is all there is to do.
      w.tiles[12 * w.W + 2] = Tile.Floor;
      Object.assign(w.players[0]!, { x: 2, y: 12, safeT: 1e9 });
      const b = w.players[1]!;
      b.x = 26;
      b.y = 5;
      if (golden) b.load.extra = ['golden'];
      let n = 0;
      for (let i = 0; i < 60 * 5 && !b.dead; i++) {
        step(w, []);
        for (const e of w.events) if (e.e === 'bomb') n++;
        w.events.length = 0;
      }
      expect(b.dead).toBe(false);
      return n;
    };
    expect(laid(false)).toBeGreaterThan(0);
    expect(laid(true)).toBe(0);
  });

  it('bots keep off teleport pads (owner, 2026-12-17: one stepped on unawares threw them about), and rounds end', () => {
    let warps = 0;
    for (let r = 0; r < 3; r++) {
      const w = createBattle(spec({ type: 'teleport', seed: 600 + r * 97, seats: [0, 1, 2, 3].map(() => ({ bot: 'hard' as const, team: 0 })) }));
      for (let i = 0; i < 60 * 60 && w.status === 'play'; i++) {
        step(w, []);
        for (const e of w.events) if (e.e === 'teleport') warps++;
        w.events.length = 0;
      }
    }
    expect(warps).toBe(0);
  }, 60_000);

  // A meteor called down on the one spot safe from a bomb already laid, or its shockwave throwing a bot back over it:
  // no bot could have known (looked into 2026-12-29: twice in 30 rounds of the hardest meteors, with any fuse).
  const meteorAt = (w: World, p: World['players'][number]) => (p.kbLeft ?? 0) > 0 ||
    w.telegraphs.some((t) => t.style === 'asteroid' && !t.fired && t.cells.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < 1.5));

  it('no bot blows itself up on ice, belts or under meteors either (owner, 2026-12-17), Classic or Escalating', () => {
    const own: string[] = [];
    for (const type of ['ice', 'conveyor', 'asteroid'] as LevelType[]) {
      for (const escalating of [false, true]) {
        for (let r = 0; r < 3; r++) {
          const w = createBattle(spec({ type, escalating, seed: 7000 + r * 211, seats: [0, 1, 2, 3].map(() => ({ bot: 'hard' as const, team: 0 })) }));
          // Escalating: from half way to the hardest version.
          if (escalating) w.time = 90;
          for (let i = 0; i < 60 * 90 && w.status === 'play'; i++) {
            step(w, []);
            for (const e of w.events) {
              if (e.e !== 'playerDie' || e.cause !== 'your own bomb') continue;
              const p = w.players[e.pid ?? 0]!;
              if (!p.curse && !meteorAt(w, p)) own.push(`${type} ${escalating} ${r}`);
            }
            w.events.length = 0;
          }
        }
      }
    }
    expect(own).toEqual([]);
  }, 120_000);

  it('bots breathe (owner, 2026-12-17: they drowned): they go for air in time, blasting their way to it through bricks', () => {
    let drowned = 0;
    for (let r = 0; r < 3; r++) {
      const w = createBattle(spec({ type: 'water', seed: 8000 + r * 307, seats: [0, 1, 2, 3].map(() => ({ bot: 'hard' as const, team: 0 })) }));
      for (let i = 0; i < 60 * 150 && w.status === 'play'; i++) {
        step(w, []);
        for (const e of w.events) if (e.e === 'playerDie' && e.cause === 'running out of oxygen') drowned++;
        w.events.length = 0;
      }
    }
    expect(drowned).toBe(0);
    // One bubble, walled in but for a brick: it blasts the brick and gets in before its air runs out.
    const w = createBattle(spec({ type: 'water', seats: [{ bot: null, team: 0 }, { bot: 'hard', team: 0 }] }));
    for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) w.tiles[y * w.W + x] = Tile.Floor;
    const water = w.hazards.water!;
    // The person sits walled off in its corner with air to spare, out of the way, so the round goes on.
    for (const [x, y] of [[2, 1], [1, 2], [2, 2]] as const) w.tiles[y * w.W + x] = Tile.Hard;
    Object.assign(w.players[0]!, { x: 1, y: 1, safeT: 1e9 });
    water.left = 1e9;
    water.pockets = [{ x: 20, y: 7, w: 2, h: 2 }];
    for (let y = 6; y <= 9; y++) for (let x = 19; x <= 22; x++) if (x === 19 || x === 22 || y === 6 || y === 9) w.tiles[y * w.W + x] = Tile.Hard;
    w.tiles[7 * w.W + 19] = Tile.Soft;
    const b = w.players[1]!;
    b.x = 12;
    b.y = 7;
    b.oxygen = 22;
    let most = 0;
    for (let i = 0; i < 60 * 20 && !b.dead; i++) {
      step(w, []);
      if (inAirAt(w, Math.round(b.x), Math.round(b.y))) most = Math.max(most, oxygenOf(w, b));
    }
    expect(b.dead).toBe(false);
    expect(oxygenOf(w, b)).toBeGreaterThan(water.total * 0.5);
    expect(most).toBeGreaterThan(water.total * 0.8);
  }, 90_000);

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
  }, 60_000);
});
