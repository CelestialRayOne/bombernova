// Bombs: laying, fuses, sliding (kick, belts), explosions, chain reactions, flame damage, lingering fire.
import { damagePlayer, damageRobot, dropBrickGold, hurtsNow, killPlayer, knockPlayer, FLAME_GRACE, spawnPickup } from './combat';
import { bombAt, isSoft, isWall } from './physics';
import { battlePower, burnPowers, maxedForAll, POWER_CODE, POWER_HIDDEN, POWER_LIST, WALL_BASIC, WALL_SPECIAL, wallPower } from './powers';
import { PLAYER_BASE, SPECIAL_NUMBERS } from './progress';
import { wallSpecialNow } from './survivalRules';
import { bossOnCell, flameBoss } from './boss';
import { DX, DY, type Dir, hasSpecial, specialLv, type Loadout, SPECIAL_IDS, Tile } from './types';
import type { Bomb, BombKind, Explosion, FlameCell, PendingEcho, Player, Robot, World } from './world';

export const FUSE = PLAYER_BASE.fuse;
/** Delay before a bomb hit by flames goes off (owner: 0.1 s). */
export const CHAIN_DELAY = 0.1;
/** Void bots unleashed by a destroyed cursed portal (owner: 20, one a second). */
export const CURSE_BOTS = 40;
/** Seconds a cursed portal ignores blasts after its warning (owner: a grace period). */
export const CURSE_GRACE = 1.5;
/**
 * Golden Flame's double damage (owner): against bosses, and against robots in Survival (owner, 2026-12-17: there it no
 * longer destroys them outright, as it does in the campaign).
 */
export const GOLDEN_BOSS_MULT = 2;
/** Kicked bombs move at this fraction of their speed through toxic sludge (owner: 50% slower). */
export const TOXIC_BOMB_SLOW = 0.5;
/** How long a blast's flames burn (owner: 0.1 s shorter than the first 0.55). */
export const FLAME_LIFE = 0.45;

/** The loadout behind a cadet's bomb or blast (`by`), or the level's (the first cadet's) when there is none. */
export function loadOf(w: World, by: number | undefined): Loadout {
  return (by !== undefined ? w.players[by]?.load : undefined) ?? w.load;
}

/** How many of this cadet's bombs are out. */
export function playerBombCount(w: World, p: Player = w.player): number {
  let n = 0;
  for (const b of w.bombs) if (b.owner === 'player' && (b.by ?? 0) === p.id) n++;
  return n;
}

/** Can a bomb go on this cell right now? */
export function canPlaceAt(w: World, x: number, y: number): boolean {
  if (isWall(w, x, y) || isSoft(w, x, y)) return false;
  if (bombAt(w, x, y)) return false;
  const t = w.tiles[y * w.W + x];
  return t === Tile.Floor || t === Tile.Quantum;
}

export function addBomb(w: World, x: number, y: number, kind: BombKind, opts: Partial<Bomb> = {}): Bomb {
  // Remote Control (owner): every regular bomb you lay is a remote bomb. It ticks down by itself, on a longer fuse of
  // its own, and the special button sets them all off at once; its blasts are weaker until fully upgraded.
  // A cadet's bomb takes its range, damage and specials from that cadet's loadout.
  const mine = (opts.owner ?? 'player') === 'player';
  const by = mine ? (opts.by ?? 0) : undefined;
  const lo = loadOf(w, by);
  if (kind === 'normal' && mine && hasSpecial(lo, 'remote')) kind = 'remote';
  const fuse = kind === 'remote' ? SPECIAL_NUMBERS.remoteFuse : lo.fuse ?? FUSE;
  const damage = kind === 'remote' ? lo.damage * SPECIAL_NUMBERS.remoteDamage(specialLv(lo, 'remote')) : lo.damage;
  // In Battle every bomb of a cadet with Golden Flame is golden (owner, 2026-12-17); elsewhere a chance by its level.
  const golden = (kind === 'normal' || kind === 'remote') && opts.owner !== 'boss' && hasSpecial(lo, 'golden') &&
    (w.mode === 'battle' || w.rng.chance(SPECIAL_NUMBERS.goldenChance(specialLv(lo, 'golden'))));
  // Battle's Tiny Flames curse (choice): one tile out.
  const range = by !== undefined && w.players[by]?.curse === 'tiny' ? 2 : lo.range;
  const b: Bomb = {
    id: w.nextId++, x, y, fuse, maxFuse: fuse, kind, golden,
    range, damage, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false,
    chained: false, age: 0, ...(by !== undefined ? { by } : {}), ...opts,
  };
  if (opts.golden !== undefined) b.golden = opts.golden;
  w.bombs.push(b);
  w.events.push({ e: 'bomb', x, y, kind });
  return b;
}

/**
 * Player lays a bomb (bomb button). Handles the line-bomb double press, which needs you standing still: a press while
 * a direction is held never lays a line (owner, 2026-12-18: "I died so many times because of this").
 */
export function playerLayBomb(w: World, p: Player = w.player, moving = false): void {
  const cx = Math.round(p.x);
  const cy = Math.round(p.y);
  const cell = cy * w.W + cx;
  const here = bombAt(w, cx, cy);
  if (here) {
    if (!moving && hasSpecial(p.load, 'line') && here.owner === 'player' && (here.by ?? 0) === p.id && p.lastBombCell === cell) layLine(w, p, cx, cy);
    return;
  }
  if (playerBombCount(w, p) >= p.load.bombs || !canPlaceAt(w, cx, cy)) return;
  const b = addBomb(w, cx, cy, 'normal', { by: p.id });
  p.passBombs.add(b.id);
  letOff(w, b, p);
  p.lastBombCell = cell;
  p.lastBombTime = w.time;
}

/**
 * Line Bombs (owner): bombs in a line the way you face, the bomb underfoot first: 50% of your bomb count with no
 * upgrade, +10% a level, all of them at the top (owner, 2026-12-17); choice: rounded, and always at least two, so
 * it lays one even with few bombs. Never more than you have left. Walls, bricks and bombs end it; a robot doesn't
 * (owner): its cell is skipped and the line carries on past it.
 */
export function lineLength(load: Loadout): number {
  return Math.min(load.bombs, Math.max(2, Math.round(load.bombs * SPECIAL_NUMBERS.lineShare(specialLv(load, 'line')))));
}

function layLine(w: World, p: Player, cx: number, cy: number): void {
  const d = p.facing;
  let x = cx;
  let y = cy;
  let left = lineLength(p.load) - 1;
  for (let k = 0; k < w.W + w.H && left > 0 && playerBombCount(w, p) < p.load.bombs; k++) {
    x += DX[d]!;
    y += DY[d]!;
    if (!canPlaceAt(w, x, y)) break;
    if (w.robots.some((r) => r.state !== 'dying' && Math.round(r.x) === x && Math.round(r.y) === y)) continue;
    const b = addBomb(w, x, y, 'normal', { by: p.id });
    b.line = true;
    letOff(w, b, p);
    left--;
  }
  p.lastBombCell = -1;
}

/** A teammate standing on (or partly on) a bomb a cadet just laid may walk off it, as its layer may. */
function letOff(w: World, b: Bomb, layer: Player): void {
  for (const q of w.players) if (q !== layer && !q.dead && Math.abs(q.x - b.x) < 1 && Math.abs(q.y - b.y) < 1) q.passBombs.add(b.id);
}

/** Special button: detonates remote bombs (the only bomb type with a button since Echo Bombs replaced Cluster Bombs). */
export function playerSpecial(w: World, down: boolean, p: Player = w.player): void {
  // Its own button, and it only ever detonates: never lays a bomb (owner: it used to drop one under you first).
  if (hasSpecial(p.load, 'remote') && down) detonateRemotes(w, p);
}

/** Sets off every remote bomb of yours at once, instantly (owner). */
export function detonateRemotes(w: World, p: Player = w.player): void {
  let n = 0;
  for (const b of w.bombs) {
    if (b.kind === 'remote' && b.owner === 'player' && (b.by ?? 0) === p.id && b.fuse > 0) {
      b.fuse = 0;
      n++;
    }
  }
  if (n) w.events.push({ e: 'remote', count: n });
}

function robotNear(w: World, x: number, y: number, r = 0.75): boolean {
  return w.robots.some((q) => q.state !== 'dying' && Math.abs(q.x - x) < r && Math.abs(q.y - y) < r);
}

/** Whether a kicked bomb could move into this cell at all (no kick, no kick sound, if not: owner). */
export function kickable(w: World, b: Bomb, d: Dir): boolean {
  const nx = Math.round(b.x) + DX[d]!;
  const ny = Math.round(b.y) + DY[d]!;
  return !cellBlockedForBomb(w, nx, ny, b) && !robotNear(w, nx, ny);
}

function cellBlockedForBomb(w: World, x: number, y: number, self: Bomb): boolean {
  if (isWall(w, x, y) || isSoft(w, x, y)) return true;
  const other = bombAt(w, x, y);
  if (other && other !== self) return true;
  for (const p of w.players) if (!p.dead && Math.abs(p.x - x) < 0.9 && Math.abs(p.y - y) < 0.9 && !p.passBombs.has(self.id)) return true;
  if (bossOnCell(w, x, y)) return true;
  return false;
}

/** How a bomb is sliding: what slideBomb reads and changes (the bots run it ahead too, to see where a bomb ends up). */
export interface Slide {
  slideDir: Dir | null;
  slideSpeed: number;
  kicked: boolean;
  kickDir?: Dir;
  kickSpeed?: number;
}

/**
 * A sliding bomb at a cell centre: the way it goes on, changing `s`. A belt turns it; a kicked one keeps its kick's
 * way and speed, the belt's added or taken off, or is turned with the belt when it crosses one (owner). False when it
 * comes to rest there (off the belts and not kicked).
 */
export function slideTurn(w: World, s: Slide, cx: number, cy: number): boolean {
  const belt = w.hazards.belt;
  const bd = belt ? (belt.dirs[cy * w.W + cx] ?? -1) : -1;
  if (!s.kicked) {
    if (bd < 0) {
      s.slideDir = null;
      return false;
    }
    s.slideDir = bd as Dir;
  } else if (s.kickDir !== undefined) {
    // A kicked bomb on a belt (owner): the belt's direction wins, its speed adds to the kick's (or eats it).
    const k = s.kickSpeed ?? s.slideSpeed;
    if (bd < 0 || !belt) {
      s.slideDir = s.kickDir;
      s.slideSpeed = k;
    } else if (bd === s.kickDir) {
      s.slideSpeed = k + belt.speed;
    } else if (bd === (s.kickDir + 2) % 4) {
      const net = k - belt.speed;
      if (net > 0.5) {
        s.slideDir = s.kickDir;
        s.slideSpeed = net;
      } else {
        // The belt wins: it just rides along from here.
        s.kicked = false;
        s.slideDir = bd as Dir;
        s.slideSpeed = belt.speed;
      }
    } else {
      // Across a belt: turned with it, keeping all of the kick's speed (owner).
      s.slideDir = bd as Dir;
      s.kickDir = bd as Dir;
      s.slideSpeed = belt.speed + k;
    }
  }
  return true;
}

/** Bomb motion: kicks and belts. */
function slideBomb(w: World, b: Bomb, dt: number): void {
  if (b.slideDir === null) {
    // Belt pickup: a still bomb on a belt cell starts riding it.
    const belt = w.hazards.belt;
    if (belt) {
      const d = belt.dirs[Math.round(b.y) * w.W + Math.round(b.x)] ?? -1;
      if (d >= 0) {
        const nx = Math.round(b.x) + DX[d]!;
        const ny = Math.round(b.y) + DY[d]!;
        if (!cellBlockedForBomb(w, nx, ny, b)) {
          b.slideDir = d as Dir;
          b.slideSpeed = belt.speed;
        }
      }
    }
    if (b.slideDir === null) return;
  }
  const d = b.slideDir;
  // Kicked bombs slide at half speed through toxic sludge (owner).
  const sx = Math.round(b.x);
  const sy = Math.round(b.y);
  const sludge = b.kicked && (w.hazards.toxic?.[sy * w.W + sx] === 1 || w.hazards.puddles.some((pp) => pp.x === sx && pp.y === sy));
  let dist = b.slideSpeed * dt * (sludge ? TOXIC_BOMB_SLOW : 1);
  while (dist > 1e-6 && b.slideDir !== null) {
    const cx = Math.round(b.x);
    const cy = Math.round(b.y);
    const atCentre = Math.abs(b.x - cx) < 1e-6 && Math.abs(b.y - cy) < 1e-6;
    if (atCentre) {
      // Re-evaluate at each cell centre.
      if (!slideTurn(w, b, cx, cy)) break;
      const sd = b.slideDir as Dir;
      const nx = cx + DX[sd]!;
      const ny = cy + DY[sd]!;
      // Kick nerf (owner): a kicked bomb stops when it reaches a robot instead of exploding.
      if (b.kicked && robotNear(w, nx, ny)) {
        b.slideDir = null;
        b.kicked = false;
        break;
      }
      if (cellBlockedForBomb(w, nx, ny, b)) {
        if (b.kicked) w.events.push({ e: 'bump', x: cx, y: cy });
        b.slideDir = null;
        b.kicked = false;
        break;
      }
    }
    const sd = b.slideDir as Dir;
    const tx = (atCentre ? cx + DX[sd]! : cx + (Math.abs(b.x - cx) > 1e-6 || Math.abs(b.y - cy) > 1e-6 ? 0 : 0));
    // Move towards the next cell centre in the slide direction.
    const targetX = DX[sd] !== 0 ? (DX[sd]! > 0 ? Math.floor(b.x + 1e-6) + 1 : Math.ceil(b.x - 1e-6) - 1) : b.x;
    const targetY = DY[sd] !== 0 ? (DY[sd]! > 0 ? Math.floor(b.y + 1e-6) + 1 : Math.ceil(b.y - 1e-6) - 1) : b.y;
    void tx;
    const need = Math.abs(targetX - b.x) + Math.abs(targetY - b.y);
    const step = Math.min(dist, need);
    b.x += DX[sd]! * step;
    b.y += DY[sd]! * step;
    if (Math.abs(targetX - b.x) < 1e-6) b.x = targetX;
    if (Math.abs(targetY - b.y) < 1e-6) b.y = targetY;
    dist -= step;
    // Sliding into live flames sets it off like any bomb caught in a blast (owner).
    if (!b.chained && flameAt(w, Math.round(b.x), Math.round(b.y))) {
      if (b.fuse > CHAIN_DELAY) b.fuse = CHAIN_DELAY;
      b.chained = true;
    }
    // A robot stepping into its path mid-cell stops it too (it settles on the cell it was leaving).
    if (b.kicked && robotNear(w, b.x + DX[sd]! * 0.5, b.y + DY[sd]! * 0.5, 0.5)) {
      b.slideDir = null;
      b.kicked = false;
    }
  }
  // Snap the off-axis coordinate.
  if (b.slideDir === null) {
    b.x = Math.round(b.x);
    b.y = Math.round(b.y);
  }
  void d;
}

export function updateBombs(w: World, dt: number): void {
  for (const [i, t] of w.collapse) {
    if (t - dt <= 0) w.collapse.delete(i);
    else w.collapse.set(i, t - dt);
  }
  for (const b of w.bombs) {
    b.age += dt;
    slideBomb(w, b, dt);
    if (b.fuse !== Infinity) b.fuse -= dt;
  }
  // Explode in order of fuse; explosions can chain others (they get CHAIN_DELAY).
  for (let guard = 0; guard < 64; guard++) {
    const b = w.bombs.find((x) => x.fuse <= 0);
    if (!b) break;
    explode(w, b);
  }
}

/**
 * Whose a bomb or a blast is, for what a bomb in the way does to flames: a cadet's id, or -1 for a boss's.
 */
export function blastSide(owner: Bomb['owner'], by: number | undefined): number {
  return owner === 'player' ? (by ?? 0) : -1;
}

/**
 * Where a blast's flames go from (cx, cy): a cross, each arm stopping at a hard wall, and destroying and stopping at
 * the first soft brick (piercing flames burn on through \`pierce\` more). A brick swallows the flame that breaks it, and
 * a collapsing one keeps absorbing flames (owner), costing piercing ones as much as a standing one - except an echo's (\`throughCollapse\`): it goes on through the
 * bricks a blast just broke (owner: the second burst clears the brick behind). A bomb in the way is set off (after
 * CHAIN_DELAY). Flames go on through the same cadet's bombs, but past a bomb they hurt no robot or boss any more (`behind`;
 * owner, 2026-12-29: a line of bombs hurts what is at its end once, bombs on several sides once each; it used to be that
 * a cadet's bombs lined up towards a boss each hurt it), one that has just gone off itself included, or whichever goes
 * first would change it. They stop at anyone else's (owner: the classic rule, a bomb shields you from the blast behind
 * it, since cadets' flames reach differently; in co-op too, a teammate's bomb blocks yours). \`side\`: whose the blast
 * is (blastSide). \`chain\`: false only works out where the flames would go (the echo's forecast) without setting
 * anything off. Returns the flame cells and the bricks to break.
 */
function blastCells(
  w: World, cx: number, cy: number, range: number, pierceMax: number, self: Bomb | null, throughCollapse: boolean, side: number,
  chain = true,
): { cells: FlameCell[]; broken: [number, number][] } {
  const cells: FlameCell[] = [{ x: cx, y: cy, part: 'c', end: false, dir: -1, dist: 0 }];
  const broken: [number, number][] = [];
  // Where a cadet's bomb has just gone off, its flames still burning: it was in the way of the ones behind it.
  const gone = new Set<number>();
  for (const e of w.explosions) if (e.owner === 'player') gone.add(e.y * w.W + e.x);
  for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
    let pierce = pierceMax;
    let behind = false;
    for (let k = 1; k < range; k++) {
      const x = cx + DX[d]! * k;
      const y = cy + DY[d]! * k;
      if (isWall(w, x, y)) break;
      const horiz = d === 1 || d === 3;
      // A brick swallows the flame whole (owner): no fire and no damage on its cell, ever, for anyone. While it
      // collapses it keeps absorbing every other blast too, however many bombs chain into it (an echo excepted).
      const soft = isSoft(w, x, y);
      const collapsing = !soft && w.collapse.has(y * w.W + x);
      if (soft || (collapsing && !throughCollapse)) {
        if (soft) broken.push([x, y]);
        // Piercing flames burn on through a crumbling brick as through a standing one (owner's report, 2026-12-29: now and
        // then a bomb didn't pierce: a brick another blast had just broken stopped its flames dead).
        if (pierce > 0) {
          pierce--;
          continue;
        }
        const last = cells[cells.length - 1]!;
        if (last.dir === d) last.end = true;
        break;
      }
      const cell: FlameCell = { x, y, part: horiz ? 'h' : 'v', end: k === range - 1, dir: d, dist: k, ...(behind ? { behind } : {}) };
      cells.push(cell);
      if (gone.has(y * w.W + x)) behind = true;
      const other = bombAt(w, x, y);
      if (other && other !== self) {
        behind = true;
        if (chain) {
          if (other.fuse > CHAIN_DELAY) other.fuse = CHAIN_DELAY;
          other.chained = true;
        }
        if (blastSide(other.owner, other.by) !== side) {
          cell.end = true;
          break;
        }
      }
    }
  }
  return { cells, broken };
}

/** Where a bomb's flames would reach if it went off now (nothing set off): the Inferno Core's remote bombs. */
export function bombReach(w: World, b: Bomb): { x: number; y: number }[] {
  // A golden bomb's flames, and the Void Reaper's black ones, run to the walls.
  const range = b.golden || b.bossVoid ? w.W : b.range;
  return blastCells(w, Math.round(b.x), Math.round(b.y), range, 0, b, false, blastSide(b.owner, b.by), false).cells;
}

/** A boss's fire left on the ground (the Solar Tyrant's): how long it burns, and its damage each 0.5 s (of its power). */
export const BOSS_LINGER_TIME = 2.5;
export const BOSS_LINGER_DMG = 0.3;

export function explode(w: World, b: Bomb): void {
  const i = w.bombs.indexOf(b);
  if (i >= 0) w.bombs.splice(i, 1);
  for (const p of w.players) p.passBombs.delete(b.id);
  const cx = Math.round(b.x);
  const cy = Math.round(b.y);
  // Whose specials shape it: its cadet's.
  const lo = loadOf(w, b.owner === 'player' ? (b.by ?? 0) : undefined);
  const pierceMax = b.owner === 'player' && hasSpecial(lo, 'pierce') ? SPECIAL_NUMBERS.pierce(specialLv(lo, 'pierce')) : 0;
  // A golden bomb's flames, and the Void Reaper's black ones, run to the walls.
  const range = b.golden || b.bossVoid ? w.W : b.range;
  const side = blastSide(b.owner, b.by);
  const { cells, broken } = blastCells(w, cx, cy, range, pierceMax, b, false, side);
  // Kick (owner): a bomb you kicked deals a share of its damage while still sliding, which upgrades bring back up to
  // 100%; once it has come to rest it deals all of it (owner, 2026-12-19).
  const damage = b.kickedByPlayer && b.slideDir !== null ? b.damage * SPECIAL_NUMBERS.kickDamage(b.kickLv ?? specialLv(lo, 'kick')) : b.damage;
  // Flames reaching a bomb in the centre cell too (stacked bombs cannot happen, but kicked ones can pass).
  const ex: Explosion = {
    id: w.nextId++, x: cx, y: cy, damage, owner: b.owner, golden: b.golden, t: FLAME_LIFE, life: FLAME_LIFE,
    cells, hit: new Set(), playerHit: false, ...(b.by !== undefined ? { by: b.by } : {}),
    ...(b.bossVoid ? { lethal: true, tone: 'void' as const } : {}),
  };
  w.explosions.push(ex);
  w.events.push({ e: 'explode', id: ex.id, x: cx, y: cy, golden: b.golden, size: cells.length, owner: b.owner });
  for (const [x, y] of broken) breakBrick(w, x, y);
  // Echo Bombs (owner): every bomb of yours bursts again from the same spot a moment later, for a share of the damage.
  if (b.owner === 'player' && hasSpecial(lo, 'echo')) {
    w.echoes.push({
      t: SPECIAL_NUMBERS.echoDelay, x: cx, y: cy, range, damage: damage * SPECIAL_NUMBERS.echo(specialLv(lo, 'echo')), golden: b.golden,
      ...(b.by !== undefined ? { by: b.by } : {}),
      // Where it will reach, as things stand (the bricks just broken are collapsing now): for the robots' danger map.
      cells: blastCells(w, cx, cy, range, pierceMax, null, true, side, false).cells.map((c) => ({ ...c })),
    });
  }
  applyFlames(w, ex);
}

/**
 * The echo of a blast (owner): its flames again from the same spot, as a new explosion. It goes through the bricks
 * the first blast broke (still collapsing) and breaks the next ones (owner: the second burst clears the brick behind);
 * it hurts robots, bosses, the cursed portal and you like any of your flames, and sets off bombs in its way. A golden
 * bomb's echo is golden too: endless range, robots destroyed outright, double damage to bosses (owner).
 */
function burstEcho(w: World, e: PendingEcho): void {
  const lo = loadOf(w, e.by ?? 0);
  const pierceMax = hasSpecial(lo, 'pierce') ? SPECIAL_NUMBERS.pierce(specialLv(lo, 'pierce')) : 0;
  // The spot itself may have turned to steel (a quantum wall): then the echo has nowhere to burst.
  if (isWall(w, e.x, e.y)) return;
  const { cells, broken } = blastCells(w, e.x, e.y, e.range, pierceMax, null, true, blastSide('player', e.by));
  const here = bombAt(w, e.x, e.y);
  if (here && !here.chained) {
    if (here.fuse > CHAIN_DELAY) here.fuse = CHAIN_DELAY;
    here.chained = true;
  }
  const ex: Explosion = {
    id: w.nextId++, x: e.x, y: e.y, damage: e.damage, owner: 'player', golden: e.golden, t: FLAME_LIFE, life: FLAME_LIFE,
    cells, hit: new Set(), playerHit: false, echo: true, ...(e.by !== undefined ? { by: e.by } : {}),
  };
  w.explosions.push(ex);
  w.events.push({ e: 'explode', id: ex.id, x: e.x, y: e.y, golden: e.golden, size: cells.length, owner: 'player', echo: true });
  for (const [x, y] of broken) breakBrick(w, x, y);
  applyFlames(w, ex);
}

export function breakBrick(w: World, x: number, y: number): void {
  const i = y * w.W + x;
  if (w.tiles[i] !== Tile.Soft) return;
  w.tiles[i] = Tile.Floor;
  w.collapse.set(i, w.collapseTotal);
  w.bricksBroken++;
  w.events.push({ e: 'brick', x, y });
  const h = w.hidden[i];
  w.hidden[i] = 0;
  if (h === 1) {
    dropBrickGold(w, x, y);
    w.events.push({ e: 'reveal', what: 'gold', x, y });
  } else if (h === 2) {
    w.portal.revealed = true;
    w.events.push({ e: 'reveal', what: 'portal', x, y });
  } else if (h === 3) {
    spawnPickup(w, 'upgrade', x, y, 1);
    w.events.push({ e: 'reveal', what: 'upgrade', x, y });
  } else if (h === POWER_HIDDEN) {
    // Battle: a power-up, what it is settled now (battlePower).
    spawnPickup(w, 'power', x, y, 0).power = battlePower(w);
  } else if (h === WALL_BASIC) {
    // Survival: a basic power-up, what it is settled now (wallPower); nothing once nobody can grow any more.
    const power = wallPower(w);
    if (power) spawnPickup(w, 'power', x, y, 0).power = power;
  } else if (h !== undefined && h >= WALL_SPECIAL && h < WALL_SPECIAL + SPECIAL_IDS.length) {
    // Survival: one of the round's specials (one of each kind, owner).
    // Remote Control's brick broken in the first two minutes gives another bomb special, and one nobody can grow any
    // more gives another special; none left: a basic power-up if anyone can still grow one (owner, 2026-12-18).
    const s = wallSpecialNow(SPECIAL_IDS[h - WALL_SPECIAL]!, w.time, () => w.rng.next(), (o) => maxedForAll(w, o));
    const power = s ?? wallPower(w);
    if (power) spawnPickup(w, 'power', x, y, 0).power = power;
  } else if (h !== undefined && h >= POWER_CODE) {
    // A given power-up (tests).
    const power = POWER_LIST[h - POWER_CODE];
    if (power) spawnPickup(w, 'power', x, y, 0).power = power;
  }
}

/**
 * Whether a cadet's flames running this way have just hurt this robot (owner, 2026-12-29: hurt by one bomb of a row, it
 * stepped aside into the next one's flame, running beside it, and was hurt again; bombs only add up from different
 * sides). Blasts that went off less than a flame's life apart count as together; an echo is a burst of its own, and
 * another cadet's flames never wait. Notes this blast down if not.
 */
function sameSide(w: World, r: Robot, ex: Explosion, dir: number): boolean {
  const key = `${ex.by ?? 0} ${dir}${ex.echo ? ' echo' : ''}`;
  const born = w.time - (ex.life - ex.t);
  const last = r.blasts?.[key];
  if (last !== undefined && Math.abs(born - last) < FLAME_LIFE - 1e-6) return true;
  (r.blasts ??= {})[key] = born;
  return false;
}

/**
 * Flames hit every unit on their cells once per explosion; a cadet just hurt by one has a moment's grace (owner,
 * 2026-12-18). Every flame hurts
 * every cadet, a teammate's too (owner); Flame Shield only softens your own.
 */
function applyFlames(w: World, ex: Explosion): void {
  const onCell = (x: number, y: number) => ex.cells.some((c) => c.x === x && c.y === y);
  // An echo never burns power-ups (owner, 2026-12-18: it burned the ones its first blast had just uncovered).
  if (!ex.echo) burnPowers(w, ex.cells);
  for (const p of w.players) {
    if (p.dead || p.won || !onCell(Math.round(p.x), Math.round(p.y))) continue;
    const hit = (ex.hitPlayers ??= new Set());
    if (hit.has(p.id) || (p.id === 0 && ex.playerHit)) continue;
    hit.add(p.id);
    if (p.id === 0) ex.playerHit = true;
    // A moment's grace after a flame hit (owner, 2026-12-18: a line of bombs going off in your face
    // was fatal): no flame of the same cadet (or boss) hurts or pushes this one again for FLAME_GRACE, an echo's
    // included; someone else's does (owner, 2026-12-29: different sources never wait for each other) (choice: the point is
    // one hit from one string of blasts); this blast then has had its go at them.
    // The Void Reaper's black flames kill outright (owner, 2026-12-18), grace or not.
    if (ex.lethal) {
      killPlayer(w, w.boss?.name ?? 'a black bomb', 'burn', p);
      continue;
    }
    if (!hurtsNow(w, p, `flames ${ex.owner === 'player' ? ex.by ?? 0 : 'boss'}`, FLAME_GRACE)) continue;
    const own = ex.owner === 'player' && (ex.by ?? 0) === p.id;
    if (ex.owner === 'player') p.killer = ex.by ?? 0;
    let dmg = ex.damage;
    if (own && hasSpecial(p.load, 'shield')) dmg *= 1 - SPECIAL_NUMBERS.shield(specialLv(p.load, 'shield'));
    damagePlayer(w, dmg, ex.owner !== 'player' ? 'a boss bomb' : own ? 'your own bomb' : "a teammate's bomb", undefined, p);
    // Knockback only from the flames themselves (owner), never from standing near a blast; closer = further (owner).
    knockPlayer(w, ex.x, ex.y, Math.max(2.2, Math.hypot(p.x - ex.x, p.y - ex.y) + 0.5), 2.4, p);
  }
  if (ex.owner !== 'player') return;
  // Robots and bosses: only where no other bomb stands between them and this one (owner, 2026-12-29).
  const clear = ex.cells.filter((c) => !c.behind);
  for (const r of w.robots) {
    if (r.state === 'dying' || ex.hit.has(r.id)) continue;
    const rx = Math.round(r.x);
    const ry = Math.round(r.y);
    const flame = clear.find((c) => c.x === rx && c.y === ry);
    if (flame) {
      ex.hit.add(r.id);
      if (sameSide(w, r, ex, flame.dir)) continue;
      // Golden Flame (owner): destroys any robot in one hit; in Survival it deals double damage instead (owner, 2026-12-17).
      const oneShot = ex.golden && w.mode !== 'survival';
      damageRobot(w, r, oneShot ? Math.max(ex.damage, r.hp) : ex.golden ? ex.damage * GOLDEN_BOSS_MULT : ex.damage);
      if (r.kind === 'phantom') r.boostT = 0.5;
    }
  }
  // A cursed portal takes damage from your blasts (owner). No flash, no hint, until it is about to give.
  const cu = w.curse;
  // It only takes damage once it is open, i.e. every regular robot (and any boss) is dead (owner).
  if (cu && !cu.broken && w.portal.revealed && w.portal.open && !ex.hit.has(-2) && onCell(w.portal.x, w.portal.y)) {
    ex.hit.add(-2);
    // After the warning it can't be hurt for a moment (owner: bombs already ticking must not finish it off).
    if ((cu.graceT ?? 0) <= 0) cu.hp -= ex.damage;
    if (!cu.warned && cu.hp <= cu.maxHp * 0.3) {
      // Always warns first, even if this blast would have destroyed it outright.
      cu.warned = true;
      cu.hp = Math.max(1, cu.hp);
      cu.graceT = CURSE_GRACE;
      w.events.push({ e: 'curseWarn', x: w.portal.x, y: w.portal.y });
    }
    if (cu.hp <= 0) {
      cu.broken = true;
      // It stays where it is, cracked and dead (owner), but can no longer be entered.
      w.portal.open = false;
      cu.spawnLeft = CURSE_BOTS;
      cu.spawnT = 1.2;
      w.events.push({ e: 'curseBreak', x: w.portal.x, y: w.portal.y });
    }
  }
  // The boss: its parts, its body, or (split) its bots, each once a blast.
  flameBoss(w, clear, ex.golden ? ex.damage * GOLDEN_BOSS_MULT : ex.damage, 'blast', ex.hit);
}

export function updateExplosions(w: World, dt: number): void {
  if (w.echoes.length) {
    for (const e of w.echoes) e.t -= dt;
    const due = w.echoes.filter((e) => e.t <= 0);
    if (due.length) {
      w.echoes = w.echoes.filter((e) => e.t > 0);
      for (const e of due) burstEcho(w, e);
    }
  }
  for (const ex of w.explosions) {
    ex.t -= dt;
    if (ex.t > 0) applyFlames(w, ex);
  }
  const done = w.explosions.filter((e) => e.t <= 0);
  if (done.length) {
    w.explosions = w.explosions.filter((e) => e.t > 0);
    for (const ex of done) {
      // The Solar Tyrant's flames leave fire that burns cadets (owner, 2026-12-18).
      if (ex.bossLinger) {
        const dmg = Math.round(ex.damage * BOSS_LINGER_DMG);
        for (const c of ex.cells) {
          if (isWall(w, c.x, c.y)) continue;
          const existing = w.lingers.find((l) => l.x === c.x && l.y === c.y && l.boss);
          if (existing) existing.t = BOSS_LINGER_TIME;
          else w.lingers.push({ x: c.x, y: c.y, t: BOSS_LINGER_TIME, tick: 0.5, damage: dmg, boss: true });
        }
        continue;
      }
      // Lingering Flame: the blast's cadet's special.
      const lo = loadOf(w, ex.by ?? 0);
      if (ex.owner !== 'player' || !hasSpecial(lo, 'linger')) continue;
      {
        for (const c of ex.cells) {
          if (isWall(w, c.x, c.y)) continue;
          const existing = w.lingers.find((l) => l.x === c.x && l.y === c.y);
          const dmg = ex.damage * SPECIAL_NUMBERS.lingerTick(specialLv(lo, 'linger'));
          if (existing) {
            existing.t = SPECIAL_NUMBERS.lingerTime;
            existing.damage = Math.max(existing.damage, dmg);
          } else w.lingers.push({ x: c.x, y: c.y, t: SPECIAL_NUMBERS.lingerTime, tick: 0.5, damage: dmg });
        }
      }
    }
  }
  // Lingering fire: damage over time to robots and bosses, never to you (owner, 2026-12-16). It doesn't provoke
  // anyone: a robot burning in it doesn't start hunting you, nor a phantom rushing at you (owner).
  const boss = w.boss;
  if (boss && (boss.lingerCd ?? 0) > 0) boss.lingerCd = (boss.lingerCd ?? 0) - dt;
  for (const l of w.lingers) {
    l.t -= dt;
    l.tick -= dt;
    if (l.tick > 0) continue;
    l.tick += 0.5;
    if (l.boss) {
      // A boss's fire burns the cadets standing in it, once a tick (and never the robots or the boss).
      for (const p of w.players) {
        if (p.dead || p.won || Math.round(p.x) !== l.x || Math.round(p.y) !== l.y) continue;
        damagePlayer(w, l.damage, w.boss?.name ?? 'boss fire', 'burn', p);
      }
      continue;
    }
    for (const r of w.robots) if (r.state !== 'dying' && Math.round(r.x) === l.x && Math.round(r.y) === l.y) damageRobot(w, r, l.damage, false);
    // A boss burns as one: one tick every 0.5 s however many burning cells it covers (it used to take one per cell,
    // so a single bomb's fire could hurt it several times at once).
    if (boss && !boss.dead && (boss.lingerCd ?? 0) <= 0 && flameBoss(w, [l], l.damage * 0.5, 'linger')) boss.lingerCd = 0.45;
  }
  w.lingers = w.lingers.filter((l) => l.t > 0);
}

/** Is any active flame on this cell? (renderer and AI) */
export function flameAt(w: World, x: number, y: number): boolean {
  return w.explosions.some((e) => e.cells.some((c) => c.x === x && c.y === y));
}
