// Bombs: laying, fuses, sliding (kick, belts), explosions, chain reactions, flame damage, lingering fire.
import { damagePlayer, damageRobot, dropBrickGold, knockPlayer, spawnPickup } from './combat';
import { bombAt, isSoft, isWall } from './physics';
import { SPECIAL_NUMBERS } from './progress';
import { bossCovers, damageBoss } from './boss';
import { DX, DY, type Dir, Tile } from './types';
import type { Bomb, BombKind, Explosion, FlameCell, PendingEcho, World } from './world';

export const FUSE = 2.2;
/** Delay before a bomb hit by flames goes off (owner: 0.1 s). */
export const CHAIN_DELAY = 0.1;
/** Void bots unleashed by a destroyed cursed portal (owner: 20, one a second). */
export const CURSE_BOTS = 40;
/** Seconds a cursed portal ignores blasts after its warning (owner: a grace period). */
export const CURSE_GRACE = 1.5;
/** Golden Flame against bosses (owner: double damage; robots are destroyed outright). */
export const GOLDEN_BOSS_MULT = 2;
/** Kicked bombs move at this fraction of their speed through toxic sludge (owner: 50% slower). */
export const TOXIC_BOMB_SLOW = 0.5;
/** How long a blast's flames burn (owner: 0.1 s shorter than the first 0.55). */
export const FLAME_LIFE = 0.45;

export function playerBombCount(w: World): number {
  let n = 0;
  for (const b of w.bombs) if (b.owner === 'player') n++;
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
  // Remote Control (owner): every regular bomb you lay is a remote bomb. It ticks down by itself, on a longer fuse
  // that upgrades lengthen, and the special button sets them all off at once.
  if (kind === 'normal' && (opts.owner ?? 'player') === 'player' && w.load.specials.bomb === 'remote') kind = 'remote';
  const fuse = kind === 'remote' ? SPECIAL_NUMBERS.remoteFuse(w.load.cat.bomb) : FUSE;
  const golden = (kind === 'normal' || kind === 'remote') && opts.owner !== 'boss' && w.load.specials.flame === 'golden' &&
    w.rng.chance(SPECIAL_NUMBERS.goldenChance(w.load.cat.flame));
  const b: Bomb = {
    id: w.nextId++, x, y, fuse, maxFuse: fuse, kind, golden,
    range: w.load.range, damage: w.load.damage, owner: 'player', slideDir: null, slideSpeed: 0, kicked: false,
    chained: false, age: 0, ...opts,
  };
  if (opts.golden !== undefined) b.golden = opts.golden;
  w.bombs.push(b);
  w.events.push({ e: 'bomb', x, y, kind });
  return b;
}

/** Player lays a bomb (bomb button). Handles the line-bomb double press. */
export function playerLayBomb(w: World): void {
  const p = w.player;
  const cx = Math.round(p.x);
  const cy = Math.round(p.y);
  const cell = cy * w.W + cx;
  const here = bombAt(w, cx, cy);
  if (here) {
    if (w.load.specials.bomb === 'line' && here.owner === 'player' && p.lastBombCell === cell) layLine(w, cx, cy);
    return;
  }
  if (playerBombCount(w) >= w.load.bombs || !canPlaceAt(w, cx, cy)) return;
  const b = addBomb(w, cx, cy, 'normal');
  p.passBombs.add(b.id);
  p.lastBombCell = cell;
  p.lastBombTime = w.time;
}

/**
 * Line Bombs (owner): bombs in a line the way you face, as many as you have left (owner, 2026-12-16: the line is as
 * long as your bomb capacity allows). Walls, bricks and bombs end it; a robot doesn't (owner): its cell is skipped and
 * the line carries on past it.
 */
function layLine(w: World, cx: number, cy: number): void {
  const p = w.player;
  const d = p.facing;
  let x = cx;
  let y = cy;
  for (let k = 0; k < w.W + w.H && playerBombCount(w) < w.load.bombs; k++) {
    x += DX[d]!;
    y += DY[d]!;
    if (!canPlaceAt(w, x, y)) break;
    if (w.robots.some((r) => r.state !== 'dying' && Math.round(r.x) === x && Math.round(r.y) === y)) continue;
    const b = addBomb(w, x, y, 'normal');
    b.line = true;
  }
  p.lastBombCell = -1;
}

/** Special button: detonates remote bombs (the only bomb type with a button since Echo Bombs replaced Cluster Bombs). */
export function playerSpecial(w: World, down: boolean): void {
  // Its own button, and it only ever detonates: never lays a bomb (owner: it used to drop one under you first).
  if (w.load.specials.bomb === 'remote' && down) detonateRemotes(w);
}

/** Sets off every remote bomb of yours at once, instantly (owner). */
export function detonateRemotes(w: World): void {
  let n = 0;
  for (const b of w.bombs) {
    if (b.kind === 'remote' && b.owner === 'player' && b.fuse > 0) {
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
  const p = w.player;
  if (!p.dead && Math.abs(p.x - x) < 0.9 && Math.abs(p.y - y) < 0.9 && !p.passBombs.has(self.id)) return true;
  if (w.boss && !w.boss.dead && w.boss.visible && bossCovers(w.boss, x, y)) return true;
  return false;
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
      const belt = w.hazards.belt;
      const bd = belt ? (belt.dirs[cy * w.W + cx] ?? -1) : -1;
      if (!b.kicked) {
        if (bd < 0) {
          b.slideDir = null;
          break;
        }
        b.slideDir = bd as Dir;
      } else if (b.kickDir !== undefined) {
        // A kicked bomb on a belt (owner): the belt's direction wins, its speed adds to the kick's (or eats it).
        const k = b.kickSpeed ?? b.slideSpeed;
        if (bd < 0 || !belt) {
          b.slideDir = b.kickDir;
          b.slideSpeed = k;
        } else if (bd === b.kickDir) {
          b.slideSpeed = k + belt.speed;
        } else if (bd === (b.kickDir + 2) % 4) {
          const net = k - belt.speed;
          if (net > 0.5) {
            b.slideDir = b.kickDir;
            b.slideSpeed = net;
          } else {
            // The belt wins: it just rides along from here.
            b.kicked = false;
            b.slideDir = bd as Dir;
            b.slideSpeed = belt.speed;
          }
        } else {
          // Across a belt: turned with it, keeping all of the kick's speed (owner).
          b.slideDir = bd as Dir;
          b.kickDir = bd as Dir;
          b.slideSpeed = belt.speed + k;
        }
      }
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
 * Where a blast's flames go from (cx, cy): a cross, each arm stopping at a hard wall, and destroying and stopping at
 * the first soft brick (piercing flames burn on through \`pierce\` more). A brick swallows the flame that breaks it, and
 * a collapsing one keeps absorbing flames (owner) - except an echo's (\`throughCollapse\`): it goes on through the
 * bricks a blast just broke (owner: the second burst clears the brick behind). A bomb in the way is set off (after
 * CHAIN_DELAY) and ends the arm. Returns the flame cells and the bricks to break.
 */
function blastCells(w: World, cx: number, cy: number, range: number, pierceMax: number, self: Bomb | null, throughCollapse: boolean): { cells: FlameCell[]; broken: [number, number][] } {
  const cells: FlameCell[] = [{ x: cx, y: cy, part: 'c', end: false, dir: -1, dist: 0 }];
  const broken: [number, number][] = [];
  for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
    let pierce = pierceMax;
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
        if (soft && pierce > 0) {
          pierce--;
          continue;
        }
        const last = cells[cells.length - 1]!;
        if (last.dir === d) last.end = true;
        break;
      }
      const cell: FlameCell = { x, y, part: horiz ? 'h' : 'v', end: k === range - 1, dir: d, dist: k };
      cells.push(cell);
      const other = bombAt(w, x, y);
      if (other && other !== self) {
        if (other.fuse > CHAIN_DELAY) other.fuse = CHAIN_DELAY;
        other.chained = true;
        cell.end = true;
        break;
      }
    }
  }
  return { cells, broken };
}

export function explode(w: World, b: Bomb): void {
  const i = w.bombs.indexOf(b);
  if (i >= 0) w.bombs.splice(i, 1);
  w.player.passBombs.delete(b.id);
  const cx = Math.round(b.x);
  const cy = Math.round(b.y);
  const pierceMax = b.owner === 'player' && w.load.specials.flame === 'pierce' ? SPECIAL_NUMBERS.pierce(w.load.cat.flame) : 0;
  const range = b.golden ? w.W : b.range;
  const { cells, broken } = blastCells(w, cx, cy, range, pierceMax, b, false);
  // Kick (owner): a bomb you kicked deals a share of its damage, which upgrades bring back up to 100%. Line Bombs: the
  // line's bombs get its bonus (choice).
  let damage = b.kickedByPlayer ? b.damage * SPECIAL_NUMBERS.kickDamage(w.load.cat.util) : b.damage;
  if (b.line) damage *= SPECIAL_NUMBERS.lineDamage(w.load.cat.bomb);
  // Flames reaching a bomb in the centre cell too (stacked bombs cannot happen, but kicked ones can pass).
  const ex: Explosion = {
    id: w.nextId++, x: cx, y: cy, damage, owner: b.owner, golden: b.golden, t: FLAME_LIFE, life: FLAME_LIFE,
    cells, hit: new Set(), playerHit: false,
  };
  w.explosions.push(ex);
  w.events.push({ e: 'explode', id: ex.id, x: cx, y: cy, golden: b.golden, size: cells.length, owner: b.owner });
  for (const [x, y] of broken) breakBrick(w, x, y);
  // Echo Bombs (owner): every bomb of yours bursts again from the same spot a moment later, for a share of the damage.
  if (b.owner === 'player' && w.load.specials.bomb === 'echo') {
    w.echoes.push({
      t: SPECIAL_NUMBERS.echoDelay, x: cx, y: cy, range, damage: damage * SPECIAL_NUMBERS.echo(w.load.cat.bomb), golden: b.golden,
      // Where it will reach, as things stand (the bricks just broken are collapsing now): for the robots' danger map.
      cells: blastCells(w, cx, cy, range, pierceMax, null, true).cells.map((c) => ({ ...c })),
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
  const pierceMax = w.load.specials.flame === 'pierce' ? SPECIAL_NUMBERS.pierce(w.load.cat.flame) : 0;
  // The spot itself may have turned to steel (a quantum wall): then the echo has nowhere to burst.
  if (isWall(w, e.x, e.y)) return;
  const { cells, broken } = blastCells(w, e.x, e.y, e.range, pierceMax, null, true);
  const here = bombAt(w, e.x, e.y);
  if (here && !here.chained) {
    if (here.fuse > CHAIN_DELAY) here.fuse = CHAIN_DELAY;
    here.chained = true;
  }
  const ex: Explosion = {
    id: w.nextId++, x: e.x, y: e.y, damage: e.damage, owner: 'player', golden: e.golden, t: FLAME_LIFE, life: FLAME_LIFE,
    cells, hit: new Set(), playerHit: false, echo: true,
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
  }
}

/** Flames hit every unit on their cells once per explosion (no invulnerability frames: owner). */
function applyFlames(w: World, ex: Explosion): void {
  const p = w.player;
  const onCell = (x: number, y: number) => ex.cells.some((c) => c.x === x && c.y === y);
  if (!ex.playerHit && !p.dead && !p.won && onCell(Math.round(p.x), Math.round(p.y))) {
    ex.playerHit = true;
    let dmg = ex.damage;
    if (ex.owner === 'player' && w.load.specials.util === 'shield') dmg *= 1 - SPECIAL_NUMBERS.shield(w.load.cat.util);
    damagePlayer(w, dmg, ex.owner === 'player' ? 'your own bomb' : 'a boss bomb');
    // Knockback only from the flames themselves (owner), never from standing near a blast; closer = further (owner).
    knockPlayer(w, ex.x, ex.y, Math.max(2.2, Math.hypot(p.x - ex.x, p.y - ex.y) + 0.5), 2.4);
  }
  if (ex.owner !== 'player') return;
  for (const r of w.robots) {
    if (r.state === 'dying' || ex.hit.has(r.id)) continue;
    if (onCell(Math.round(r.x), Math.round(r.y))) {
      ex.hit.add(r.id);
      // Golden Flame (owner): destroys any robot in one hit, even one that was hit a moment ago. An echo lands inside
      // the robot's 0.45 s of invulnerability by design (owner: 0.3 s after the blast, and it must hurt), so it ignores
      // it too.
      if (ex.golden || ex.echo) r.hurtAt = undefined;
      damageRobot(w, r, ex.golden ? Math.max(ex.damage, r.hp) : ex.damage);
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
  const boss = w.boss;
  if (boss && !boss.dead && !ex.hit.has(-1) && ex.cells.some((c) => bossCovers(boss, c.x, c.y))) {
    ex.hit.add(-1);
    damageBoss(w, ex.golden ? ex.damage * GOLDEN_BOSS_MULT : ex.damage);
  }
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
    if (w.load.specials.flame === 'linger') {
      for (const ex of done) {
        if (ex.owner !== 'player') continue;
        for (const c of ex.cells) {
          if (isWall(w, c.x, c.y)) continue;
          const existing = w.lingers.find((l) => l.x === c.x && l.y === c.y);
          const dmg = ex.damage * SPECIAL_NUMBERS.lingerTick(w.load.cat.flame);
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
    for (const r of w.robots) if (r.state !== 'dying' && Math.round(r.x) === l.x && Math.round(r.y) === l.y) damageRobot(w, r, l.damage, false);
    // A boss burns as one: one tick every 0.5 s however many burning cells it covers (it used to take one per cell,
    // so a single bomb's fire could hurt it several times at once).
    if (boss && !boss.dead && (boss.lingerCd ?? 0) <= 0 && bossCovers(boss, l.x, l.y)) {
      damageBoss(w, l.damage * 0.5);
      boss.lingerCd = 0.45;
    }
  }
  w.lingers = w.lingers.filter((l) => l.t > 0);
}

/** Is any active flame on this cell? (renderer and AI) */
export function flameAt(w: World, x: number, y: number): boolean {
  return w.explosions.some((e) => e.cells.some((c) => c.x === x && c.y === y));
}
