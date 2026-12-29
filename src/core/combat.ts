// Damage, deaths and drops.
import { canGoDown, goDown } from './coop';
import { kindSmarts } from './levels';
import { BASIC, brickGold, robotGold, SPECIAL_NUMBERS } from './progress';
import { bombAt, isSoft, isWall } from './physics';
import { maxedForAll, type PowerId, SCATTER_DELAY } from './powers';
import { DROP_CHANCE, DRY_MAX, heldBack, robotPoints, SPECIAL_DROP, SURVIVAL_SPECIALS } from './survivalRules';
import { BASIC_UPGRADES, type BasicUpgrade, DX, DY, hasSpecial, specialLv, Tile } from './types';
import type { Dir } from './types';
import type { DeathKind, Pickup, Player, Robot, World } from './world';

export function goldMult(w: World): number {
  // Replays of a level already cleared pay half (owner); set by the game layer.
  return w.goldScale;
}

/** Causes that power the cadet down rather than smash it (owner: anything that isn't a hit or its own fire). */
const SHUTDOWN_CAUSES = new Set(['a laser beam', 'running out of oxygen', 'toxic sludge', 'a laser bot', 'a beam']);
/** Its own bomb's fire (owner): the burn death. */
const BURN_CAUSES = new Set(['your own bomb', "a teammate's bomb", 'lingering fire']);

export function deathKindOf(cause: string): DeathKind {
  return BURN_CAUSES.has(cause) ? 'burn' : SHUTDOWN_CAUSES.has(cause) ? 'shutdown' : 'kinetic';
}

/**
 * The cadet nearest to (x, y) still in the level (not dead, not gone through the portal): who robots and bosses go
 * for. The first cadet when there's only one, or nobody left.
 */
export function nearestPlayer(w: World, x: number, y: number): Player {
  if (w.players.length === 1) return w.player;
  let best = w.player;
  let bd = Infinity;
  for (const p of w.players) {
    if (p.dead || p.won) continue;
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/**
 * May `source` hurt this cadet now, `every` seconds after it last did? Marks it as hurting them if so. Each source keeps
 * its own time: one never spares a cadet another (owner, 2026-12-29: a second laser did nothing right after the first).
 */
export function hurtsNow(w: World, p: Player, source: string, every: number): boolean {
  const at = (p.hurtAt ??= {});
  const last = at[source];
  if (last !== undefined && w.time - last < every - 1e-6) return false;
  at[source] = w.time;
  return true;
}

/** Hurts a cadet (`p`, the first one unless given). */
export function damagePlayer(w: World, dmg: number, cause: string, kind?: DeathKind, p: Player = w.player): void {
  if (p.dead || p.won || dmg <= 0 || (p.safeT ?? 0) > 0) return;
  const d = Math.max(1, Math.round(dmg));
  p.hp -= d;
  p.flash = 0.25;
  w.events.push({ e: 'playerHurt', dmg: d, x: p.x, y: p.y, pid: p.id });
  if (p.hp <= 0) killPlayer(w, cause, kind, p);
}

export function killPlayer(w: World, cause: string, kind: DeathKind = deathKindOf(cause), p: Player = w.player): void {
  if (p.dead || p.won) return;
  p.hp = 0;
  p.dead = true;
  p.deadT = 0;
  p.deathCause = cause;
  p.deathKind = kind;
  p.kbLeft = 0;
  // Co-op and Survival: down, not out, while a teammate is still up (owner).
  if (canGoDown(w, p)) {
    goDown(w, p);
    return;
  }
  // Battle: its power-ups scatter over the arena a moment later (owner, 2026-12-17).
  if (w.battle && p.carried?.length) {
    w.battle.scatter.push({ t: SCATTER_DELAY, x: p.x, y: p.y, powers: p.carried });
    p.carried = [];
  }
  w.events.push({ e: 'playerDie', cause, kind, pid: p.id });
}

/** How long scraps take to fly out of a wreck onto their tiles (can't be picked up before they land). */
export const SCRAP_BURST = 0.4;

export function spawnPickup(w: World, kind: Pickup['kind'], x: number, y: number, amount: number): Pickup {
  const pk: Pickup = { id: w.nextId++, kind, x, y, amount, age: 0, slideDir: null };
  if (kind === 'gold' || kind === 'goldBig') pk.tier = kind === 'goldBig' ? 2 : scrapTier(w.info.level, amount);
  w.pickups.push(pk);
  return pk;
}

/** A power-up (Battle's and Survival's, the campaign's upgrades and specials): any pickup but scraps. */
export function isPowerPickup(pk: Pickup): boolean {
  return pk.kind !== 'gold' && pk.kind !== 'goldBig';
}

/**
 * Who is on each cell, or riding a belt into it, of the power-ups: no other power-up goes there (owner, 2026-12-18:
 * power-ups never overlap).
 */
export function powerClaims(w: World): Map<number, Pickup[]> {
  const out = new Map<number, Pickup[]>();
  const claim = (i: number, pk: Pickup) => {
    const l = out.get(i);
    if (l) l.push(pk);
    else out.set(i, [pk]);
  };
  for (const pk of w.pickups) {
    if (!isPowerPickup(pk)) continue;
    const cx = Math.round(pk.x);
    const cy = Math.round(pk.y);
    claim(cy * w.W + cx, pk);
    const sd = pk.slideDir;
    if (sd === null) continue;
    const at = Math.abs(pk.x - cx) < 1e-6 && Math.abs(pk.y - cy) < 1e-6;
    const tx = at ? cx + DX[sd]! : DX[sd]! > 0 ? Math.floor(pk.x) + 1 : DX[sd]! < 0 ? Math.ceil(pk.x) - 1 : cx;
    const ty = at ? cy + DY[sd]! : DY[sd]! > 0 ? Math.floor(pk.y) + 1 : DY[sd]! < 0 ? Math.ceil(pk.y) - 1 : cy;
    claim(ty * w.W + tx, pk);
  }
  return out;
}

/** The cells a power-up is on or riding into (powerClaims). `but`: the one being moved, left out. */
export function powerCells(w: World, but?: Pickup): Set<number> {
  const out = new Set<number>();
  for (const [i, by] of powerClaims(w)) if (by.some((q) => q !== but)) out.add(i);
  return out;
}

/**
 * Where a power-up put down at (x, y) goes (owner, 2026-12-18: never onto another one): there, if it is open floor with
 * no power-up or bomb; else the nearest cell that is, one of the nearest at random, the way a cadet walks from there
 * (through bricks only if there is no such way: a phantom's wreck inside one). `but`: the power-up being moved;
 * `avoid`: cells it must not go to either. Null: no room anywhere.
 */
export function powerSpot(w: World, x: number, y: number, but?: Pickup, avoid?: (i: number) => boolean): [number, number] | null {
  const W = w.W;
  const n = W * w.H;
  const taken = powerCells(w, but);
  const ok = (i: number) => w.tiles[i] === Tile.Floor && !taken.has(i) && !bombAt(w, i % W, (i - (i % W)) / W) && !avoid?.(i);
  const start = y * W + x;
  if (start < 0 || start >= n) return null;
  if (ok(start)) return [x, y];
  for (const throughBricks of [false, true]) {
    const dist = new Int32Array(n).fill(-1);
    dist[start] = 0;
    const q = [start];
    const found: number[] = [];
    for (let h = 0; h < q.length; h++) {
      const c = q[h]!;
      if (found.length && dist[c]! > dist[found[0]!]!) break;
      if (c !== start && ok(c)) {
        found.push(c);
        continue;
      }
      const cx = c % W;
      const cy = (c - cx) / W;
      for (let d = 0; d < 4; d++) {
        const nx = cx + DX[d]!;
        const ny = cy + DY[d]!;
        if (nx < 0 || ny < 0 || nx >= W || ny >= w.H) continue;
        const k = ny * W + nx;
        if (dist[k]! >= 0 || isWall(w, nx, ny) || (!throughBricks && isSoft(w, nx, ny))) continue;
        dist[k] = dist[c]! + 1;
        q.push(k);
      }
    }
    if (found.length) {
      const c = found.length > 1 ? w.rng.pick(found) : found[0]!;
      return [c % W, (c - (c % W)) / W];
    }
  }
  return null;
}

/**
 * Does standing on cell `i` hurt a cadet: a laser beam, toxic, a boss's goo or fire, a train's track? (Every one of
 * them, those not dangerous this very moment too: the track between two trains.)
 */
export function hurtsAt(w: World, i: number): boolean {
  const h = w.hazards;
  const x = i % w.W;
  const y = (i - x) / w.W;
  return !!h.beamCells?.[i] || h.toxic?.[i] === 1 || h.puddles.some((p) => p.x === x && p.y === y) ||
    w.lingers.some((l) => l.boss && l.x === x && l.y === y) || !!h.trains?.tracks.some((t) => t.row === y);
}

/**
 * How big a scrap pickup looks, from its worth against a brick's usual drop on that level (owner: like gold piles,
 * bigger = more). Choice: under 1.6 bricks small, under 3.5 medium, else a large pile.
 */
export function scrapTier(level: number, amount: number): 0 | 1 | 2 {
  const r = amount / Math.max(1, brickGold(level));
  return r < 1.6 ? 0 : r < 3.5 ? 1 : 2;
}

/** Random split of `total` into `n` positive parts of uneven size (owner: drops vary a bit). */
function unevenSplit(w: World, total: number, n: number): number[] {
  const wts = Array.from({ length: n }, () => w.rng.range(0.5, 1.6));
  const sum = wts.reduce((a, b) => a + b, 0);
  const out = wts.map((v) => Math.max(1, Math.round((total * v) / sum)));
  return out;
}

export function dropBrickGold(w: World, x: number, y: number): void {
  // Owner: amounts vary a bit. Choice: usually 60-110% of the base, 12% of bricks a jackpot of 200-280% (a bigger
  // pile), about the same on average.
  const k = w.rng.chance(0.12) ? w.rng.range(2, 2.8) : w.rng.range(0.6, 1.1);
  spawnPickup(w, 'gold', x, y, Math.max(1, Math.round(brickGold(w.info.level) * goldMult(w) * k)));
}

/** Seconds a robot can't be hurt again after a hit. */
export const ROBOT_IFRAMES = 0.45;

/**
 * Hurts a robot. `provoke`: whether it reacts to you (hunts you from then on, a phantom rushes at you, a hunter goes on
 * alert, a smart one backs off); lingering fire doesn't provoke (owner, 2026-12-16).
 */
export function damageRobot(w: World, r: Robot, dmg: number, provoke = true, iframes = true): void {
  if (r.state === 'dying' || dmg <= 0) return;
  // Owner: 0.45 s of invulnerability after each hit, so two flames back to back count once (robots only). Lingering
  // fire's burn (iframes false) neither starts it nor is stopped by it (owner, 2026-12-18: a robot standing in it
  // shrugged off the bomb that hit it); it burns at its own pace, a tick every half second.
  if (iframes) {
    if (r.hurtAt !== undefined && w.time - r.hurtAt < ROBOT_IFRAMES) return;
    r.hurtAt = w.time;
  }
  const d = Math.max(1, Math.round(dmg));
  r.hp -= d;
  r.flash = 0.18;
  if (!provoke) {
    w.events.push({ e: 'robotHurt', id: r.id, x: r.x, y: r.y, dmg: d });
    if (r.hp <= 0) killRobot(w, r);
    return;
  }
  // Hurt it and it hunts you down from then on (owner).
  r.aggro = Infinity;
  // Hurt phantoms rush straight at you through everything for a second (owner).
  if (r.kind === 'phantom') {
    r.rushT = 1;
    r.dashHit = false;
  }
  if (r.kind === 'hunter') r.alert = 8;
  // Later levels (owner: smarter robots): a hurt robot may back off out of reach for a moment, then come back fast.
  if (r.kind !== 'phantom' && r.kind !== 'void' && r.hp > 0 && w.rng.chance(0.6 * kindSmarts(r.kind, w.info.level))) {
    r.retreatT = 0.9;
    r.strikeT = 0;
  }
  w.events.push({ e: 'robotHurt', id: r.id, x: r.x, y: r.y, dmg: d });
  if (r.hp <= 0) killRobot(w, r);
}

export function killRobot(w: World, r: Robot): void {
  if (r.state === 'dying') return;
  r.hp = 0;
  r.state = 'dying';
  r.timer = 0;
  r.beam = null;
  w.kills++;
  const cx = Math.round(r.x);
  const cy = Math.round(r.y);
  w.events.push({ e: 'robotDie', id: r.id, kind: r.kind, x: r.x, y: r.y, dir: r.dir });
  // Survival: no scraps; now and then a power-up instead (owner). And its points for the score.
  if (w.survival) {
    const st = w.survival;
    const points = robotPoints(r.kind, st.level, Number.isFinite(st.peak), st.difficulty);
    st.score += points;
    w.events.push({ e: 'score', points, x: r.x, y: r.y });
    survivalDrop(w, cx, cy);
    return;
  }
  const cu = w.curse;
  if (r.kind === 'void' && cu?.broken && !cu.rewarded && cu.spawnLeft === 0 &&
    !w.robots.some((q) => q !== r && q.kind === 'void' && q.state !== 'dying')) {
    cu.rewarded = true;
    const pk = spawnPickup(w, 'upgrade', cx, cy, 1);
    pk.wins = true;
    w.events.push({ e: 'curseReward', x: cx, y: cy });
  }
  // Void bots pay scraps like regular robots (owner); other summoned robots don't.
  if (!r.minion || r.kind === 'void') {
    // Scattered over up to 3 pieces on the robot's cell and the open cells right around it (owner).
    // Owner: amounts vary a bit (choice: 80-125% of the robot's base, split unevenly over the pieces).
    const total = Math.max(1, Math.round(robotGold(w.info.level, r.kind) * goldMult(w) * w.rng.range(0.8, 1.25)));
    const spots: [number, number][] = [[cx, cy]];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if ((dx || dy) && !isWall(w, x, y) && !isSoft(w, x, y)) spots.push([x, y]);
      }
    }
    const pieces = Math.min(total, 3, spots.length);
    const first = spots.shift()!;
    const picked = [first, ...w.rng.shuffle(spots).slice(0, pieces - 1)];
    const parts = unevenSplit(w, total, picked.length);
    // They burst out of the wreck onto their tiles (owner).
    picked.forEach(([x, y], k) => {
      const pk = spawnPickup(w, 'gold', x, y, parts[k]!);
      pk.fromX = r.x;
      pk.fromY = r.y;
    });
  }
}

/**
 * What a destroyed robot leaves in Survival (owner): power-ups, half the time alone and never three robots in a row
 * without one (choice); each extra player brings 50% more (owner), so with three or more every robot drops one and
 * sometimes two. A drop is a campaign upgrade (what it is worth is settled when it is picked up: dropWorth) or, rarely,
 * a special.
 */
function survivalDrop(w: World, x: number, y: number): void {
  const st = w.survival!;
  const share = DROP_CHANCE * (1 + 0.5 * (w.players.length - 1));
  let n = Math.floor(share) + (w.rng.chance(share % 1) ? 1 : 0);
  if (!n && (st.dry ?? 0) >= DRY_MAX) n = 1;
  st.dry = n ? 0 : (st.dry ?? 0) + 1;
  let placed = 0;
  for (let k = 0; k < n; k++) {
    const power = rollDrop(w);
    if (!power) continue;
    // The first on the wreck's own cell, a second one hops out onto an open cell beside it; never onto a power-up
    // already lying there (owner, 2026-12-18): the nearest cell with none instead, hopping out to it.
    let spot: [number, number] | null;
    if (!placed) spot = powerSpot(w, x, y);
    else {
      const taken = powerCells(w);
      const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx!, y + dy!] as [number, number])
        .filter(([cx, cy]) => w.tiles[cy * w.W + cx] === Tile.Floor && !taken.has(cy * w.W + cx) && !bombAt(w, cx, cy));
      spot = free.length ? w.rng.pick(free) : powerSpot(w, x, y);
    }
    if (!spot) continue;
    const pk = spawnPickup(w, 'power', spot[0], spot[1], 0);
    pk.power = power;
    placed++;
    if (spot[0] !== x || spot[1] !== y) {
      pk.fromX = x;
      pk.fromY = y;
    }
  }
}

/** Upgrade drops by kind (choice: towards damage and HP, which have the most levels). */
const DROP_WEIGHTS: Readonly<Record<BasicUpgrade, number>> = { damage: 0.32, hp: 0.32, range: 0.12, speed: 0.12, bombs: 0.12 };

/**
 * A drop: SPECIAL_DROP a special (any of them); otherwise an upgrade some cadet can still grow (choice: none wasted on an
 * upgrade everyone has topped out). Null once nobody can grow any more and no special came up.
 */
function rollDrop(w: World): PowerId | null {
  // Any special Survival hands out (no Wall Passer: owner, 2026-12-17).
  // Not Remote Control in the first two minutes, nor one every cadet has at level 5 (owner, 2026-12-18); none left:
  // an upgrade instead.
  if (w.rng.chance(SPECIAL_DROP)) {
    const can = SURVIVAL_SPECIALS.filter((s) => !heldBack(s, w.time) && !maxedForAll(w, s));
    if (can.length) return can[w.rng.int(0, can.length - 1)]!;
  }
  const open = BASIC_UPGRADES.filter((u) => w.players.some((p) => (p.ups?.[u] ?? 0) < BASIC[u].max));
  if (!open.length) return null;
  return `up_${w.rng.weighted(open, open.map((u) => DROP_WEIGHTS[u]))}`;
}

/** Push the player back from a point. Distance falls off with distance from the source (owner). */
export function knockPlayer(w: World, fromX: number, fromY: number, radius: number, maxDist: number, p: Player = w.player): void {
  if (p.dead || p.won) return;
  const dx = p.x - fromX;
  const dy = p.y - fromY;
  const d = Math.hypot(dx, dy);
  if (d >= radius) return;
  const power = (radius - d) / radius;
  let dist = 0.5 + power * (maxDist - 0.5);
  if (hasSpecial(p.load, 'magnet')) dist *= 1 - SPECIAL_NUMBERS.knockbackCut(specialLv(p.load, 'magnet'));
  let dir: Dir;
  if (d < 0.25) dir = ((p.facing + 2) % 4) as Dir;
  else if (Math.abs(dx) >= Math.abs(dy)) dir = dx > 0 ? 1 : 3;
  else dir = dy > 0 ? 2 : 0;
  p.kbDir = dir;
  p.kbLeft = Math.max(p.kbLeft, dist);
  p.vel = 0;
  p.mvx = 0;
  p.mvy = 0;
  w.events.push({ e: 'knock', power, pid: p.id });
}
