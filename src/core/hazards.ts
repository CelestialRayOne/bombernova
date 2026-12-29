// Special level hazards: quantum walls, laser beams, water, asteroids, trains, toxic pools, teleport pads,
// slime and boss puddles, plus belt-carried pickups.
import { bossCovers } from './boss';
import { damagePlayer, hurtsNow, isPowerPickup, killPlayer, powerCells, powerClaims, powerSpot, SCRAP_BURST } from './combat';
import { crushCheck } from './player';
import { isSoft, isWall, nearestCell, robotBlocked } from './physics';
import { applyPower } from './powers';
import { DX, DY, type Dir, Tile } from './types';
import type { Pickup, Player, World } from './world';

const QUANTUM_WARN = 1.2;
const QUANTUM_ON = 0.55;
/** The last seconds of a solid phase: the wall still blocks but visibly fades out (owner: no instant surprise). */
export const QUANTUM_FADE = 1;

function quantumState(time: number, period: number, phase: number): { solid: boolean; warning: boolean; fade: number } {
  const t = (((time + phase) % period) + period) % period;
  const on = period * QUANTUM_ON;
  const solid = t < on;
  const warning = !solid && t >= period - QUANTUM_WARN;
  // 0 = fully there, 1 = about to vanish.
  const fade = solid && t >= on - QUANTUM_FADE ? (t - (on - QUANTUM_FADE)) / QUANTUM_FADE : 0;
  return { solid, warning, fade };
}

/** Is quantum cell i solid `dt` seconds from now, by the clock it switches on? (Not a quantum cell: false.) */
export function quantumSolidIn(w: World, i: number, dt: number): boolean {
  const q = w.hazards.quantum;
  const g = q?.group[i] ?? -1;
  if (!q || g < 0) return false;
  const gr = q.groups[g]!;
  return quantumState(w.time + dt, gr.period, gr.phase).solid;
}

/** Seconds until quantum cell i is solid again: 0 while it is, Infinity for a cell that isn't one that switches. */
export function quantumOnIn(w: World, i: number): number {
  const q = w.hazards.quantum;
  const g = q?.group[i] ?? -1;
  if (!q || g < 0 || w.tiles[i] !== Tile.Quantum) return Infinity;
  const gr = q.groups[g]!;
  const t = (((w.time + gr.phase) % gr.period) + gr.period) % gr.period;
  return t < gr.period * QUANTUM_ON ? 0 : gr.period - t;
}

export function initHazards(w: World): void {
  const q = w.hazards.quantum;
  if (q) {
    q.groups.forEach((g) => {
      const s = quantumState(w.time, g.period, g.phase);
      g.solid = s.solid;
      g.warning = s.warning;
      g.fade = s.fade;
    });
    for (let i = 0; i < q.group.length; i++) {
      const g = q.group[i] as number;
      if (g >= 0) w.qSolid[i] = q.groups[g]!.solid ? 1 : 0;
    }
  }
}

function pushRobotOut(w: World, rIndex: number): void {
  const r = w.robots[rIndex]!;
  const spot = nearestCell(w, Math.round(r.x), Math.round(r.y), (x, y) => !robotBlocked(w, x, y, r.kind) && !trainCellBusy(w, x, y));
  if (!spot) return;
  r.x = spot[0];
  r.y = spot[1];
  r.tx = spot[0];
  r.ty = spot[1];
  if (r.state === 'dash' || r.state === 'rev') r.state = 'walk';
}

function trainCellBusy(w: World, x: number, y: number): boolean {
  const tr = w.hazards.trains;
  if (!tr) return false;
  return tr.list.some((t) => t.warn <= 0 && t.row === y && x >= t.x - 1 && x <= t.x + t.length + 1) ||
    tr.list.some((t) => t.row === y && t.warn < 1.5);
}

function updateQuantum(w: World): void {
  const q = w.hazards.quantum;
  if (!q) return;
  q.groups.forEach((g, gi) => {
    const s = quantumState(w.time, g.period, g.phase);
    g.warning = s.warning;
    g.fade = s.fade;
    if (s.solid === g.solid) return;
    g.solid = s.solid;
    w.events.push({ e: 'quantum', group: gi, solid: s.solid });
    for (let i = 0; i < q.group.length; i++) {
      if (q.group[i] !== gi) continue;
      w.qSolid[i] = s.solid ? 1 : 0;
      if (!s.solid) continue;
      const x = i % w.W;
      const y = (i - x) / w.W;
      crushCheck(w, x, y);
      w.robots.forEach((r, k) => {
        if (r.state !== 'dying' && Math.abs(r.x - x) < 0.6 && Math.abs(r.y - y) < 0.6) pushRobotOut(w, k);
        // A robot walking into it turns around at its next decision.
        if (r.tx === x && r.ty === y && r.state !== 'dying') {
          r.tx = Math.round(r.x);
          r.ty = Math.round(r.y);
          if (r.tx === x && r.ty === y) pushRobotOut(w, k);
        }
      });
      for (const b of w.bombs) if (Math.round(b.x) === x && Math.round(b.y) === y) b.fuse = Math.min(b.fuse, 0);
      for (const pk of w.pickups) {
        if (Math.round(pk.x) === x && Math.round(pk.y) === y) {
          // A power-up is pushed out onto a cell with none on it (owner, 2026-12-18: they never overlap).
          const spot = isPowerPickup(pk) ? powerSpot(w, x, y, pk) : nearestCell(w, x, y, (cx, cy) => !isWall(w, cx, cy) && !isSoft(w, cx, cy));
          if (spot) {
            pk.x = spot[0];
            pk.y = spot[1];
          }
        }
      }
    }
  });
}

/** Lasers and toxic pools hurt every 0.5 s, the same amount (owner). */
const HAZARD_TICK = 0.5;
const HAZARD_DMG = 12;

/** The beams running through a cell. */
function beamsOn(w: World, cx: number, cy: number): World['hazards']['beams'] {
  return w.hazards.beams.filter((b) => (b.y0 === b.y1 ? b.y0 === cy && cx > Math.min(b.x0, b.x1) && cx < Math.max(b.x0, b.x1)
    : b.x0 === cx && cy > Math.min(b.y0, b.y1) && cy < Math.max(b.y0, b.y1)));
}

function updateBeams(w: World): void {
  const cells = w.hazards.beamCells;
  if (!cells) return;
  // A bomb in a beam no longer goes off (owner, 2026-12-19: laid or kicked into one, it keeps its own fuse).
  for (const p of w.players) {
    if (p.dead) continue;
    const cx = Math.round(p.x);
    const cy = Math.round(p.y);
    if (!cells[cy * w.W + cx]) continue;
    // Close to the beam line (the beam runs through cell centres).
    for (const beam of beamsOn(w, cx, cy)) {
      const off = beam.y0 === beam.y1 ? Math.abs(p.y - cy) : Math.abs(p.x - cx);
      if (off > 0.4 || !hurtsNow(w, p, `beam ${beam.x0},${beam.y0},${beam.x1},${beam.y1}`, HAZARD_TICK)) continue;
      damagePlayer(w, Math.round(HAZARD_DMG * w.info.dmgScale), 'a laser beam', undefined, p);
    }
  }
}

/** Share of a full tank an air bubble refills per second (choice: empty to full in under 3 s). */
export const AIR_REFILL = 0.35;
/**
 * The one "oxygen low" warning a tank gives on its way down (owner, 2026-12-17: there were far too many, one a second
 * at the end, piling up; choice: at a quarter, and again only after it has been refilled past that).
 */
export const OXYGEN_WARN = 0.25;

/** Seconds of air a cadet has left (the first cadet's tank is the one the HUD always had: hazards.water.left). */
export function oxygenOf(w: World, p: Player): number {
  const water = w.hazards.water;
  if (!water) return Infinity;
  return p.id === 0 ? water.left : (p.oxygen ?? water.total);
}

/** Is cell (x, y) in an air bubble? */
export function inAirAt(w: World, x: number, y: number): boolean {
  return w.hazards.water?.pockets?.some((a) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h) ?? false;
}

function updateWater(w: World, dt: number): void {
  const water = w.hazards.water;
  if (!water) return;
  // Every cadet breathes from their own tank.
  for (const p of w.players) {
    if (p.dead || p.won) continue;
    const before = oxygenOf(w, p);
    let left = before;
    // Air bubbles (owner, later levels): standing in one refills the tank, fast.
    if (inAirAt(w, Math.round(p.x), Math.round(p.y))) {
      if (left < water.total - 0.5 && (w.time - (p.airT ?? -9)) > 1.2) {
        p.airT = w.time;
        w.events.push({ e: 'oxygenRefill', pid: p.id });
      }
      left = Math.min(water.total, left + water.total * AIR_REFILL * dt);
    } else {
      left = Math.max(0, left - dt);
      if (before > water.total * OXYGEN_WARN && left <= water.total * OXYGEN_WARN) w.events.push({ e: 'oxygenLow', pid: p.id });
      if (left <= 0) killPlayer(w, 'running out of oxygen', undefined, p);
    }
    if (p.id === 0) water.left = left;
    else p.oxygen = left;
  }
}

/**
 * Asteroid shockwave (owner): knocks you back across a wider area as the levels go on, harder the closer you are to the
 * impact (magnetic boots shorten it). Choice: 2.5 tiles at the first asteroid level, growing to 4.5 by level 144.
 */
export function asteroidKnockRadius(level: number): number {
  return 2.5 + 2 * Math.min(1, Math.max(0, (level - 24) / 120));
}
/** Push at the very centre of the impact (tiles): 2.4 growing to 3.4. */
export function asteroidKnockDist(level: number): number {
  return 2.4 + Math.min(1, Math.max(0, (level - 24) / 120));
}

/**
 * Footprint of the next asteroid (owner: 2x2 and 3x3 on later levels, rarer than 1x1). Choice: 2x2 a quarter of the
 * time from level 60, 3x3 one in eight from level 100.
 */
export function asteroidSize(level: number, roll: number): 1 | 2 | 3 {
  if (level >= 100 && roll < 0.125) return 3;
  if (level >= 60 && roll < (level >= 100 ? 0.375 : 0.25)) return 2;
  return 1;
}
/** Shockwave reach for 1x1, 2x2, 3x3 rocks (owner: much wider for the big ones). */
export const ASTEROID_KB_SCALE = [1, 1.6, 2.2];

function updateAsteroids(w: World, dt: number): void {
  const a = w.hazards.asteroids;
  const alive = w.players.filter((q) => !q.dead && !q.won);
  if (!a || !alive.length) return;
  a.next -= dt;
  if (a.next > 0) return;
  a.next = a.interval * w.rng.range(0.7, 1.3);
  // Near one of the cadets (any of them, at random, when there are several).
  const p = alive.length === 1 ? alive[0]! : alive[w.rng.int(0, alive.length - 1)]!;
  // Target: the player's tile sometimes, otherwise a floor tile near the player (never walls or bricks: owner).
  const ok = (x: number, y: number) => x > 0 && y > 0 && x < w.W - 1 && y < w.H - 1 && !isWall(w, x, y) && !isSoft(w, x, y) &&
    !w.telegraphs.some((t) => t.style === 'asteroid' && t.cells.some((c) => c.x === x && c.y === y));
  let target: [number, number] | null = null;
  const px = Math.round(p.x);
  const py = Math.round(p.y);
  // Big rocks on later levels (owner): 2x2 and 3x3, rarer than the small ones. Escalating hazards: the level they
  // have grown to.
  const lv = w.hazardLevel ?? w.info.level;
  const size = asteroidSize(lv, w.rng.next());
  // The whole footprint must be open floor.
  const fits = (x: number, y: number) => {
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) if (!ok(x + dx, y + dy)) return false;
    return true;
  };
  // Owner: rarer, but closer to the player. Choice: half the time on your tile, otherwise within 2 tiles.
  if (w.rng.chance(0.5)) {
    for (let t = 0; t < size * size && !target; t++) {
      const x = px - (t % size);
      const y = py - Math.floor(t / size);
      if (fits(x, y)) target = [x, y];
    }
  }
  for (let t = 0; t < 30 && !target; t++) {
    const x = px + w.rng.int(-2 - (size - 1), 2);
    const y = py + w.rng.int(-2 - (size - 1), 2);
    if (fits(x, y)) target = [x, y];
  }
  if (!target) return;
  const cells: { x: number; y: number }[] = [];
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) cells.push({ x: target[0] + dx, y: target[1] + dy });
  w.telegraphs.push({
    id: w.nextId++, cells, t: 1.7, total: 1.7, damage: 0, style: 'asteroid',
    hpFraction: 0.45, knockback: true, hold: 0, fired: false,
    kbRadius: asteroidKnockRadius(lv) * ASTEROID_KB_SCALE[size - 1]!, kbDist: asteroidKnockDist(lv) + (size - 1) * 1.2, kbWalls: true,
  });
  const c = (size - 1) / 2;
  w.events.push({ e: 'asteroidWarn', x: target[0] + c, y: target[1] + c, size });
}

function updateTrains(w: World, dt: number): void {
  const tr = w.hazards.trains;
  if (!tr) return;
  for (const track of tr.tracks) {
    const busy = tr.list.some((t) => t.row === track.row);
    if (busy) continue;
    track.next -= dt;
    if (track.next <= 3) {
      tr.list.push({ id: w.nextId++, row: track.row, x: w.W + 0.5, speed: tr.speed, length: 5 + w.rng.int(0, 2), warn: Math.max(0, track.next) });
      w.events.push({ e: 'trainWarn', row: track.row });
      track.next = w.rng.range(tr.interval[0], tr.interval[1]) + 3;
    }
  }
  for (const t of tr.list) {
    if (t.warn > 0) {
      t.warn -= dt;
      if (t.warn <= 0) w.events.push({ e: 'trainGo', row: t.row });
      continue;
    }
    t.x -= t.speed * dt;
    const x0 = t.x - 0.5;
    const x1 = t.x + t.length - 0.5;
    for (const p of w.players) if (!p.dead && Math.abs(p.y - t.row) < 0.6 && p.x + 0.4 > x0 && p.x - 0.4 < x1) killPlayer(w, 'a train', undefined, p);
    // Robots are shoved aside unharmed (owner); bombs are destroyed (owner); pickups pushed off.
    w.robots.forEach((r, k) => {
      if (r.state !== 'dying' && Math.abs(r.y - t.row) < 0.7 && r.x + 0.5 > x0 && r.x - 0.5 < x1) {
        shoveOffTrack(w, k, t.row);
      }
    });
    // A train running over a bomb sets it off (owner).
    for (const b of w.bombs) if (Math.round(b.y) === t.row && b.x + 0.5 > x0 && b.x - 0.5 < x1 && b.fuse > 0) b.fuse = 0;
    for (const pk of w.pickups) {
      if (Math.round(pk.y) === t.row && pk.x + 0.5 > x0 && pk.x - 0.5 < x1) {
        const px = Math.round(pk.x);
        const open = (y: number) => !isWall(w, px, y) && !isSoft(w, px, y);
        const ny = open(t.row - 1) ? t.row - 1 : t.row + 1;
        if (!open(ny)) continue;
        // A power-up goes beside the track onto a cell with none on it (owner, 2026-12-18: they never overlap); a
        // power-up on both sides: the nearest free cell off the track.
        const taken = isPowerPickup(pk) ? powerCells(w, pk) : null;
        const side = !taken ? ny : [t.row - 1, t.row + 1].find((y) => open(y) && !taken.has(y * w.W + px));
        const spot: [number, number] | null = side !== undefined ? [px, side]
          : powerSpot(w, px, ny, pk, (i) => Math.floor(i / w.W) === t.row);
        if (spot) {
          pk.x = spot[0];
          pk.y = spot[1];
          pk.slideDir = null;
        }
      }
    }
  }
  tr.list = tr.list.filter((t) => t.x + t.length > -2);
}

function shoveOffTrack(w: World, k: number, row: number): void {
  const r = w.robots[k]!;
  const x = Math.round(r.x);
  for (const ny of [row - 1, row + 1]) {
    if (!robotBlocked(w, x, ny, r.kind)) {
      r.x = x;
      r.y = ny;
      r.tx = x;
      r.ty = ny;
      if (r.state === 'dash' || r.state === 'rev') r.state = 'walk';
      return;
    }
  }
  pushRobotOut(w, k);
}

/** Which pool a sludge cell belongs to: the first cell of all those touching it. */
function poolOf(w: World, i: number): number {
  const toxic = w.hazards.toxic!;
  const seen = new Set([i]);
  let first = i;
  for (const c of seen) {
    first = Math.min(first, c);
    for (const n of [c - w.W, c + 1, c + w.W, c - 1]) if (toxic[n] === 1) seen.add(n);
  }
  return first;
}

function updateToxic(w: World, dt: number): void {
  for (const pp of w.hazards.puddles) pp.t -= dt;
  w.hazards.puddles = w.hazards.puddles.filter((pp) => pp.t > 0);
  for (const p of w.players) {
    if (p.dead) continue;
    const cx = Math.round(p.x);
    const cy = Math.round(p.y);
    const i = cy * w.W + cx;
    // Every pool by itself, and a boss's goo by itself.
    const from: string[] = [];
    if (w.hazards.toxic?.[i] === 1) from.push(`pool ${poolOf(w, i)}`);
    if (w.hazards.puddles.some((pp) => pp.x === cx && pp.y === cy)) from.push('goo');
    for (const source of from) {
      if (!hurtsNow(w, p, source, HAZARD_TICK)) continue;
      // Same damage and rate as a laser (owner); toxic doesn't touch bombs.
      damagePlayer(w, Math.round(HAZARD_DMG * w.info.dmgScale), 'toxic sludge', undefined, p);
      w.events.push({ e: 'toxic' });
    }
  }
}

function updatePads(w: World): void {
  for (const p of w.players) padsFor(w, p);
}

function padsFor(w: World, p: Player): void {
  const pads = w.hazards.pads;
  if (!pads.length || p.dead || p.won) return;
  if (p.padLock >= 0) {
    const lock = pads.find((pd) => pd.id === p.padLock);
    if (!lock || Math.hypot(lock.x - p.x, lock.y - p.y) > 0.65) p.padLock = -1;
    else return;
  }
  for (const pd of pads) {
    if (Math.hypot(pd.x - p.x, pd.y - p.y) > 0.3) continue;
    const to = pads.find((q) => q.id === pd.partner);
    if (!to) return;
    w.events.push({ e: 'teleport', fromX: pd.x, fromY: pd.y, toX: to.x, toY: to.y, pair: pd.pair });
    p.x = to.x;
    p.y = to.y;
    p.padLock = to.id;
    p.vel = 0;
    p.mvx = 0;
    p.mvy = 0;
    p.kbLeft = 0;
    p.lastCell = to.y * w.W + to.x;
    return;
  }
}

function updateSlime(w: World, dt: number): void {
  const boss = w.boss;
  if (boss?.slowed) boss.slowed = Math.max(0, boss.slowed - dt);
  const sl = w.hazards.slime;
  if (!sl.length) return;
  for (const s of sl) s.t -= dt;
  w.hazards.slime = sl.filter((s) => s.t > 0);
  // A boss in the trail is slowed too, by half as much (owner, 2026-12-17: bosses are 50% resistant).
  if (boss && !boss.dead && boss.visible) {
    const s = w.hazards.slime.find((q) => bossCovers(boss, q.x, q.y));
    if (s) {
      if (!boss.slowed) w.events.push({ e: 'slime' });
      boss.slowed = 0.6;
      boss.slowLv = Math.max(boss.slowLv ?? 0, s.lv ?? 0);
    }
  }
  for (const r of w.robots) {
    if (r.state === 'dying') continue;
    const cx = Math.round(r.x);
    const cy = Math.round(r.y);
    const s = w.hazards.slime.find((q) => q.x === cx && q.y === cy);
    if (s) {
      if (r.slowed <= 0) w.events.push({ e: 'slime' });
      r.slowed = 0.6;
      if (s.lv !== undefined) r.slowLv = s.lv;
    }
  }
}

/** Pickups: pop-in, belts, collection. */
/** Scrap pickup reach in tiles around the cadet's tile (owner: its tile + 2 in every direction). */
export const SCRAP_REACH = 2;

export function updatePickups(w: World, dt: number): void {
  const belt = w.hazards.belt;
  // Which power-up is on or riding into each cell, made when first needed this step; one moving on adds the cell ahead.
  let claims: Map<number, Pickup[]> | null = null;
  for (const pk of w.pickups) {
    pk.age += dt;
    if (belt) {
      const cx = Math.round(pk.x);
      const cy = Math.round(pk.y);
      const d = belt.dirs[cy * w.W + cx] ?? -1;
      if (pk.homing) continue;
      const at = Math.abs(pk.x - cx) < 1e-6 && Math.abs(pk.y - cy) < 1e-6;
      // A power-up waits behind another on or riding into the cell ahead (owner, 2026-12-18: power-ups never overlap;
      // two that met on a cell rode the belt round on top of each other).
      if (at) {
        let go = d >= 0 && !isWall(w, cx + DX[d]!, cy + DY[d]!) && !isSoft(w, cx + DX[d]!, cy + DY[d]!);
        if (go && isPowerPickup(pk)) {
          claims ??= powerClaims(w);
          const ahead = (cy + DY[d]!) * w.W + cx + DX[d]!;
          const by = claims.get(ahead);
          if (by?.some((q) => q !== pk)) go = false;
          else if (by) by.push(pk);
          else claims.set(ahead, [pk]);
        }
        pk.slideDir = go ? (d as Dir) : null;
      }
      if (pk.slideDir !== null) {
        const sd = pk.slideDir;
        const tx = at ? cx + DX[sd]! : DX[sd]! > 0 ? Math.floor(pk.x) + 1 : DX[sd]! < 0 ? Math.ceil(pk.x) - 1 : cx;
        const ty = at ? cy + DY[sd]! : DY[sd]! > 0 ? Math.floor(pk.y) + 1 : DY[sd]! < 0 ? Math.ceil(pk.y) - 1 : cy;
        const step = Math.min(belt.speed * dt, Math.abs(tx - pk.x) + Math.abs(ty - pk.y));
        pk.x += DX[sd]! * step;
        pk.y += DY[sd]! * step;
        if (Math.abs(pk.x - tx) < 1e-6) pk.x = tx;
        if (Math.abs(pk.y - ty) < 1e-6) pk.y = ty;
      }
    }
  }
  const alive = w.players.filter((q) => !q.dead && !q.won);
  if (!alive.length) return;
  // Scraps within 2 tiles of a cadet's tile, diagonals included (owner), fly to the nearest cadet.
  for (const pk of w.pickups) {
    if ((pk.kind !== 'gold' && pk.kind !== 'goldBig') || pk.age <= (pk.fromX !== undefined ? SCRAP_BURST : 0.25)) continue;
    const near = (q: Player) => Math.abs(Math.round(pk.x) - Math.round(q.x)) <= SCRAP_REACH && Math.abs(Math.round(pk.y) - Math.round(q.y)) <= SCRAP_REACH;
    if (!pk.homing && alive.some(near)) pk.homing = true;
    if (pk.homing) {
      const p = alive.length === 1 ? alive[0]! : alive.reduce((a, q) => (Math.hypot(q.x - pk.x, q.y - pk.y) < Math.hypot(a.x - pk.x, a.y - pk.y) ? q : a));
      const dx = p.x - pk.x;
      const dy = p.y - pk.y;
      const d = Math.hypot(dx, dy);
      // Visibly floats over: slow at first, speeding up (owner: not instant).
      pk.homeT = (pk.homeT ?? 0) + dt;
      const t = pk.homeT;
      const step = Math.min(d, (t < 0.12 ? 2 : 2 + (t - 0.12) * 90) * dt);
      if (d > 1e-6) {
        pk.x += (dx / d) * step;
        pk.y += (dy / d) * step;
      }
      pk.slideDir = null;
    }
  }
  const keep = [];
  let cursedWin: Player | null = null;
  for (const pk of w.pickups) {
    const p = alive.find((q) => Math.hypot(pk.x - q.x, pk.y - q.y) < 0.6);
    if (p && pk.age > (pk.fromX !== undefined ? (pk.flight ?? SCRAP_BURST) : 0.25)) {
      // Battle and Survival power-ups (powers.ts).
      if (pk.kind === 'power') {
        if (pk.power) applyPower(w, p, pk.power);
        continue;
      }
      if (pk.kind === 'special') {
        // Unlocked on the spot; the level still ends through the portal (owner).
        w.rewardTaken = true;
        w.events.push({ e: 'rewardTaken' });
        continue;
      }
      if (pk.kind === 'upgrade') {
        w.events.push({ e: 'upgrade', x: pk.x, y: pk.y, ...(pk.upgrade ? { upgrade: pk.upgrade } : {}), ...(pk.wins ? { bonus: true } : {}), ...(pk.boss ? { boss: true } : {}) });
        // The void bots' reward ends the level (owner). On a boss level, a special still lying around is taken too.
        if (pk.wins) {
          if (w.pickups.some((q) => q.kind === 'special') && !w.rewardTaken) {
            w.rewardTaken = true;
            w.events.push({ e: 'rewardTaken' });
          }
          cursedWin = p;
          winLevel(w, p);
        }
        continue;
      }
      w.roundGold += pk.amount;
      w.events.push({ e: 'gold', amount: pk.amount, x: pk.x, y: pk.y, pid: p.id });
      continue;
    }
    keep.push(pk);
  }
  if (cursedWin) {
    // The void bots' reward ends the level at once (owner, 2026-12-18): every scrap still lying about is banked
    // with it, so taking it never throws scraps away.
    for (const q of keep) {
      // A boss's upgrade still lying around is taken too, as its special is.
      if (q.boss) w.events.push({ e: 'upgrade', x: q.x, y: q.y, ...(q.upgrade ? { upgrade: q.upgrade } : {}), boss: true });
      if (q.kind !== 'gold' && q.kind !== 'goldBig') continue;
      w.roundGold += q.amount;
      w.events.push({ e: 'gold', amount: q.amount, x: q.x, y: q.y, pid: cursedWin.id });
    }
  }
  w.pickups = cursedWin ? keep.filter((q) => !q.boss && q.kind !== 'special' && q.kind !== 'gold' && q.kind !== 'goldBig') : keep;
}

export function winLevel(w: World, p: Player = w.player): void {
  if (p.won || p.dead) return;
  p.won = true;
  p.wonT = 0;
  p.kbLeft = 0;
  w.events.push({ e: 'win' });
}

export function updateHazards(w: World, dt: number): void {
  // The Nano Hive's trenches close by themselves.
  const tr = w.hazards.trench;
  if (tr) {
    let open = false;
    for (let i = 0; i < tr.length; i++) {
      if (tr[i]! <= 0) continue;
      tr[i] = Math.max(0, tr[i]! - dt);
      open ||= tr[i]! > 0;
    }
    if (!open) delete w.hazards.trench;
  }
  updateQuantum(w);
  updateBeams(w);
  updateWater(w, dt);
  updateAsteroids(w, dt);
  updateTrains(w, dt);
  updateToxic(w, dt);
  updatePads(w);
  updateSlime(w, dt);
}
