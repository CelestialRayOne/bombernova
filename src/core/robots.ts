// Robot AI. Robots walk cell to cell; bombs block them; they overlap each other and the player (owner).
// AI is idle off screen (owner). Pathing is deliberately clumsy (owner): a distance field with random detours.
import { damagePlayer, nearestPlayer } from './combat';
import { bombAt, blocksFire, clearLine, dirTo, isSoft, isWall, lineOfSight, nearestCell, robotBlocked } from './physics';
import { DX, DY, type Dir, hasSpecial, specialLv, type RobotKind } from './types';
import { blastSide, kickable, loadOf } from './bombs';
import { kindSmarts, robotWits } from './levels';
import { SPECIAL_NUMBERS } from './progress';
import type { Robot, RobotAi, World } from './world';

export interface RobotDef {
  hp: number;
  speed: number;
  /** Chance of a random step instead of the best one. */
  clumsy: number;
  melee: number;
}

/** Player base speed is 3 tiles/s; robot speeds follow the owner's fractions. */
export const ROBOT_DEFS: Readonly<Record<RobotKind, RobotDef>> = {
  // Owner (round 9): everyone but the green hunter a bit faster; the red laser bot now as fast as the walker.
  walker: { hp: 20, speed: 0.85, clumsy: 0.3, melee: 10 },
  laser: { hp: 20, speed: 0.85, clumsy: 0.25, melee: 8 },
  hunter: { hp: 32, speed: 0.75, clumsy: 0.15, melee: 12 },
  charger: { hp: 28, speed: 1.0, clumsy: 0.25, melee: 10 },
  phantom: { hp: 24, speed: 1.0, clumsy: 0.25, melee: 10 },
  splitter: { hp: 30, speed: 1.2, clumsy: 0.2, melee: 10 },
  mini: { hp: 10, speed: 1.75, clumsy: 0.3, melee: 6 },
  // Void bots (easter egg): tough, hit hard; speed is set to 90% of the cadet's when they spawn (owner).
  void: { hp: 60, speed: 1, clumsy: 0, melee: 18 },
};

/** Owner: robots a bit faster than the original fractions (choice: +15%). */
export const ROBOT_SPEED = 1.35;
/** Owner: robots only lock on when you come close (choice: within 5 steps); damage makes them chase for good. */
export const AGGRO_RANGE = 5;
/** Seconds a robot keeps chasing after you leave that range. */
export const AGGRO_MEMORY = 3;
const AIS: readonly RobotAi[] = ['chaser', 'chaser', 'flanker', 'ambusher', 'drifter', 'cautious', 'dodger'];
/**
 * Dodger (owner: clever, but still killable): reacts only to bombs about to go off (within the time it needs to walk
 * ~1.3 tiles), only when it is at a cell centre, and only this often.
 */
const DODGE_TILES = 1.3;
const DODGE_CHANCE = 0.7;
export const HUNTER_CHASE = 1.5 * ROBOT_SPEED;
/** Charger dash speed at level 1, faster with the level's pace (owner: was 7). */
export const CHARGER_DASH = 10;
/** The charger's dash ends this many tiles past where you stood when it set off (owner). */
export const CHARGER_OVERRUN = 3;
/** Splitter bomb kick: cooldown and kick speed at level 1 (owner: kicks bombs at you; 2026-12-18: 2 tiles/s slower, from 7). */
export const ROBOT_KICK_CD = 3;
export const ROBOT_KICK_SPEED = 5;
/** The laser bot's reach at its longest (from level 90). */
export const LASER_RANGE = 10;
/**
 * The laser bot's reach on a level (owner, 2026-12-18: "no business for that guy to shoot from offscreen on level 10";
 * it was 10 to aim and 12 for the beam everywhere). Choice: 4 tiles up to level 14, one more every 15 levels, 10 from
 * level 90; the beam reaches exactly as far as it aims. Survival goes by the robots' level.
 */
export function laserRange(level: number): number {
  return Math.min(LASER_RANGE, 4 + Math.floor(Math.max(1, level) / 15));
}
/**
 * Robot animations (walk cycles, arm swings) on a level, against the full pace (owner, 2026-12-18: level 1 was too
 * fast, "not by too much though"). Choice: 80% at level 1, back to 100% by level 50. Looks only: walking speed and
 * every attack's timing are as they were.
 */
export function robotAnimPace(level: number): number {
  return 0.8 + 0.2 * Math.min(1, Math.max(0, (level - 1) / 49));
}
export const LASER_CHARGE = 0.8;
export const LASER_FIRE = 0.3;
export const LASER_COOLDOWN = 3.2;
/**
 * Walker hook (owner): past level 10 (2026-12-18, it was from level 21: Gearhead, the first boss, hooks too), lined up
 * with you it charges (as long as the laser bot) and throws a claw.
 */
export const HOOK_LEVEL = 11;
/** Claw speed out (tiles/s at level 1 pace; back 1.5x as fast) and the pause before it can throw again. */
export const HOOK_SPEED = 14;
export const HOOK_COOLDOWN = 4;
/** Hook reach at its longest: the same as the laser bot's beam (owner), at every level (laserRange). */
export const HOOK_RANGE = LASER_RANGE;

/** A random personality; later levels deal out more flankers, ambushers and dodgers (owner: smarter robots). */
function pickAi(w: World, kind: RobotKind): RobotAi {
  const ai = w.rng.pick(AIS);
  const s = kindSmarts(kind, w.info.level);
  // Fewer careful ones too where a kind's wits are down (robotWits: the early hunter, owner, 2026-12-18).
  if (ai === 'cautious' && !w.rng.chance(robotWits(kind, w.info.level))) return 'chaser';
  if ((ai === 'chaser' || ai === 'drifter') && w.rng.chance(0.5 * s)) return w.rng.pick(SMART_AIS);
  return ai;
}
const SMART_AIS: readonly RobotAi[] = ['flanker', 'ambusher', 'dodger'];
/** The kicker stays bold so it's in place to kick your bombs back (owner: less evasive): never cautious or a dodger. */
const KICKER_AIS: readonly RobotAi[] = ['chaser', 'chaser', 'flanker', 'ambusher'];

export function makeRobot(w: World, kind: RobotKind, x: number, y: number, minion: boolean): Robot {
  const def = ROBOT_DEFS[kind];
  const hp = Math.round(def.hp * w.info.hpScale * (w.hpMult ?? 1));
  const dir = w.rng.int(0, 3) as Dir;
  return {
    id: w.nextId++, kind, x, y, hp, maxHp: hp, speed: def.speed * ROBOT_SPEED * w.info.speedScale, dir, tx: x, ty: y, state: 'walk', timer: 0,
    cooldown: w.rng.range(0.5, 2), meleeCd: 0.5, stateTotal: 1, meleeCdMax: MELEE_COOLDOWN, awake: false, alert: 0, flash: 0, beam: null, dashHit: false,
    anim: w.rng.range(0, 10), slowed: 0, melee: Math.round(def.melee * w.info.dmgScale), wanderDir: dir,
    wanderT: w.rng.range(1, 3), minion,
    // The green hunter is always the careful one (owner: smarter); everyone else gets a random personality.
    // Green hunters lean careful, but not always (owner: they waited for bombs too much).
    boostT: 0, kickCd: w.rng.range(1, 3), kickT: 0, rushT: 0,
    // Phantoms stay evasive (owner): they keep out of blast lines, hiding in bricks.
    // The hunter's share of careful ones is halved early on with its wits (robotWits; owner, 2026-12-18).
    ai: kind === 'phantom' || (kind === 'hunter' && w.rng.chance(0.35 * robotWits(kind, w.info.level))) ? 'cautious' : kind === 'splitter' ? w.rng.pick(KICKER_AIS) : pickAi(w, kind), aggro: minion ? Infinity : 0,
  };
}

/**
 * BFS distance field to the nearest cadet (every cadet still in the level is a source; the first one when nobody
 * is). ghost=true lets soft bricks through (phantoms), never bombs (owner, 2026-12-29).
 */
export function computeField(w: World, out: Int16Array, ghost: boolean): void {
  out.fill(-1);
  const q = new Int32Array(w.W * w.H);
  let head = 0;
  let tail = 0;
  const live = w.players.filter((p) => !p.dead && !p.won);
  for (const p of live.length ? live : [w.player]) {
    const sx = Math.round(p.x);
    const sy = Math.round(p.y);
    if (sx < 0 || sy < 0 || sx >= w.W || sy >= w.H) continue;
    const s = sy * w.W + sx;
    if ((out[s] as number) >= 0) continue;
    out[s] = 0;
    q[tail++] = s;
  }
  while (head < tail) {
    const c = q[head++] as number;
    const x = c % w.W;
    const y = (c - x) / w.W;
    const dist = out[c] as number;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d]!;
      const ny = y + DY[d]!;
      const n = ny * w.W + nx;
      if (nx < 0 || ny < 0 || nx >= w.W || ny >= w.H || (out[n] as number) >= 0) continue;
      if (isWall(w, nx, ny) || bombAt(w, nx, ny) || (!ghost && isSoft(w, nx, ny))) continue;
      out[n] = dist + 1;
      q[tail++] = n;
    }
  }
}

function isAwake(w: World, r: Robot): boolean {
  return inView(w, r.x - 1, r.x + 1);
}

/** Some of columns x0..x1 are on screen (any of the split views). */
export function inView(w: World, x0: number, x1: number): boolean {
  if (w.viewSpans?.length) return w.viewSpans.some(([a, b]) => x1 >= a && x0 <= b);
  return x1 >= w.viewX0 && x0 <= w.viewX1;
}

function openDirs(w: World, r: Robot, cx: number, cy: number): Dir[] {
  const out: Dir[] = [];
  for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) if (!robotBlocked(w, cx + DX[d]!, cy + DY[d]!, r.kind)) out.push(d);
  return out;
}

/** BFS distance field from one cell (flankers and ambushers aim at a spot near the player, not the player). */
function fieldFrom(w: World, sx: number, sy: number, ghost: boolean): Int16Array {
  const out = new Int16Array(w.W * w.H).fill(-1);
  const q = [sy * w.W + sx];
  out[q[0]!] = 0;
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!;
    const x = c % w.W;
    const y = (c - x) / w.W;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d]!;
      const ny = y + DY[d]!;
      const n = ny * w.W + nx;
      if (nx < 0 || ny < 0 || nx >= w.W || ny >= w.H || out[n]! >= 0) continue;
      if (isWall(w, nx, ny) || bombAt(w, nx, ny) || (!ghost && isSoft(w, nx, ny))) continue;
      out[n] = out[c]! + 1;
      q.push(n);
    }
  }
  return out;
}

/** Cells a bomb or a live flame will burn: the "cautious" personality keeps out of them. */
export function dangerMap(w: World, maxFuse = Infinity): Uint8Array {
  const out = new Uint8Array(w.W * w.H);
  for (const b of w.bombs) {
    if (b.fuse > maxFuse) continue;
    const cx = Math.round(b.x);
    const cy = Math.round(b.y);
    out[cy * w.W + cx] = 1;
    // Same reach as the real blast, piercing flames included (owner: a brick that will be pierced is no cover).
    const lo = loadOf(w, b.by);
    const pierceMax = b.owner === 'player' && hasSpecial(lo, 'pierce') ? SPECIAL_NUMBERS.pierce(specialLv(lo, 'pierce')) : 0;
    const side = blastSide(b.owner, b.by);
    for (let d = 0; d < 4; d++) {
      let pierce = pierceMax;
      for (let k = 1; k < (b.golden ? w.W : b.range); k++) {
        const x = cx + DX[d]! * k;
        const y = cy + DY[d]! * k;
        if (isWall(w, x, y)) break;
        if (isSoft(w, x, y) || w.collapse.has(y * w.W + x)) {
          if (pierce-- > 0) continue;
          break;
        }
        out[y * w.W + x] = 1;
        // On through its own cadet's bombs, stopped by anyone else's (as the real blast).
        const other = bombAt(w, x, y);
        if (other && other !== b && blastSide(other.owner, other.by) !== side) break;
      }
    }
  }
  for (const e of w.explosions) for (const c of e.cells) out[c.y * w.W + c.x] = 1;
  // An echo still to come burns the same cells again (Echo Bombs).
  for (const e of w.echoes) for (const c of e.cells) out[c.y * w.W + c.x] = 1;
  return out;
}

/** Where this robot is heading when it chases: the player, or a spot behind / ahead of them. */
function targetField(w: World, r: Robot, playerField: Int16Array): Int16Array {
  const p = nearestPlayer(w, r.x, r.y);
  const px = Math.round(p.x);
  const py = Math.round(p.y);
  const near = (playerField[Math.round(r.y) * w.W + Math.round(r.x)] ?? -1) <= 2;
  if (near || (r.ai !== 'flanker' && r.ai !== 'ambusher')) return playerField;
  const s = r.ai === 'flanker' ? -1 : 1;
  for (let k = 3; k >= 1; k--) {
    const tx = px + DX[p.facing]! * k * s;
    const ty = py + DY[p.facing]! * k * s;
    if (tx > 0 && ty > 0 && tx < w.W - 1 && ty < w.H - 1 && !isWall(w, tx, ty) && (r.kind === 'phantom' || !isSoft(w, tx, ty))) {
      return fieldFrom(w, tx, ty, r.kind === 'phantom');
    }
  }
  return playerField;
}

/**
 * First step out of the blast lines in `map`: towards the nearest cell outside them, however far (it may be too far to
 * make it). With none in reach it still runs (owner, 2026-12-29: cornered, robots just stopped, even if it's futile):
 * to the reachable cell furthest from any bomb, and once there back and forth. Never into flames burning right now.
 * Null only when it has nowhere to step at all.
 */
function escapeStep(w: World, r: Robot, cx: number, cy: number, map: Uint8Array): Dir | null {
  const alight = new Set<number>();
  for (const e of w.explosions) for (const c of e.cells) alight.add(c.y * w.W + c.x);
  const gap = (x: number, y: number) => w.bombs.reduce((m, b) => Math.min(m, Math.abs(b.x - x) + Math.abs(b.y - y)), 99);
  const first = new Map<number, Dir>();
  const start = cy * w.W + cx;
  const q = [start];
  let best = start;
  let far = gap(cx, cy);
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!;
    const x = c % w.W;
    const y = (c - x) / w.W;
    for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
      const nx = x + DX[d]!;
      const ny = y + DY[d]!;
      const n = ny * w.W + nx;
      if (n === start || first.has(n) || alight.has(n) || robotBlocked(w, nx, ny, r.kind)) continue;
      first.set(n, c === start ? d : first.get(c)!);
      if (!map[n]) return first.get(n)!;
      const g = gap(nx, ny);
      if (g > far) {
        far = g;
        best = n;
      }
      q.push(n);
    }
  }
  if (best !== start) return first.get(best)!;
  const open = openDirs(w, r, cx, cy).filter((d) => !alight.has((cy + DY[d]!) * w.W + cx + DX[d]!));
  return open.length ? w.rng.pick(open) : null;
}

function chooseStep(w: World, r: Robot, cx: number, cy: number, homing: boolean, danger: Uint8Array, soon: () => Uint8Array): Dir | null {
  const opts = openDirs(w, r, cx, cy);
  if (!opts.length) return null;
  const back = ((r.dir + 2) % 4) as Dir;
  const forward = opts.filter((d) => d !== back);
  const at = (d: Dir) => (cy + DY[d]!) * w.W + cx + DX[d]!;
  // Cautious robots avoid every blast line; dodgers only react to bombs about to blow, and not every time.
  const smarts = kindSmarts(r.kind, w.info.level);
  // Later levels: every robot sometimes ducks out of a blast that's about to go off (owner: more evasive).
  // The kicker hangs around bombs to kick them (owner: less evasive), so it ducks out less often. A dodger ducks out
  // as often as its kind's wits allow (robotWits: the hunter half as often early on).
  const dodging = r.ai === 'dodger' ? w.rng.chance(DODGE_CHANCE * robotWits(r.kind, w.info.level)) : r.ai !== 'cautious' && w.rng.chance((r.kind === 'splitter' ? 0.2 : 0.5) * smarts);
  const careful = r.ai === 'cautious' || dodging;
  const map = r.ai === 'cautious' ? danger : dodging ? soon() : danger;
  const inDanger = careful && map[cy * w.W + cx] === 1;
  const safe = careful ? opts.filter((d) => !map[at(d)]) : opts;
  if (inDanger) {
    // Get out of the blast line first: a safe cell next to it, or a run for the nearest one, in time or not.
    if (safe.length) return w.rng.pick(safe);
    return escapeStep(w, r, cx, cy, map);
  }
  const playerField = r.kind === 'phantom' ? w.fieldGhost : w.field;
  const def = ROBOT_DEFS[r.kind];
  if (homing && w.players.some((q) => !q.dead)) {
    const field = targetField(w, r, playerField);
    const here = field[cy * w.W + cx] ?? -1;
    // Hurt and backing off (later levels): the step that takes it furthest from you, out of blast lines.
    const fromYou = playerField[cy * w.W + cx] ?? -1;
    if ((r.retreatT ?? 0) > 0 && fromYou >= 0) {
      let best: Dir | null = null;
      let bestV = fromYou;
      for (const d of safe) {
        const v = playerField[at(d)] ?? -1;
        if (v > bestV) {
          bestV = v;
          best = d;
        }
      }
      if (best !== null) return best;
    }
    if (here > 0 && !(r.ai === 'drifter' && w.rng.chance(def.clumsy * (1 - 0.6 * smarts)))) {
      let best: Dir[] = [];
      let bestV = here;
      for (const d of safe) {
        const v = field[at(d)] ?? -1;
        if (v < 0) continue;
        if (v < bestV) {
          bestV = v;
          best = [d];
        } else if (v === bestV && v < here) best.push(d);
      }
      if (best.length) return r.ai === 'chaser' ? best[0]! : w.rng.pick(best);
      // Nothing gets closer (a bomb in the way, or only blast lines ahead). Careful types sometimes hold still, but
      // more often wander off somewhere safe (owner: less smart, more chaotic, no camping next to your bomb).
      if (careful && safe.length && w.rng.chance(0.65)) return w.rng.pick(safe);
      if (r.ai !== 'drifter') return null;
    }
    if (here > 0 && r.ai === 'drifter') return w.rng.pick(forward.length ? forward : opts);
  }
  // Wander: keep a preferred direction for a while, avoid reversing.
  if (r.wanderT <= 0) {
    r.wanderDir = w.rng.int(0, 3) as Dir;
    r.wanderT = w.rng.range(1.5, 4);
  }
  if (opts.includes(r.wanderDir) && w.rng.chance(0.75)) return r.wanderDir;
  return w.rng.pick(forward.length ? forward : opts);
}

/**
 * How far the kicker reaches for a bomb, centre to centre along its lane (owner: half a tile more than the next
 * cell, since a kicked bomb stops about 1.5 tiles short of a robot).
 */
export const ROBOT_KICK_REACH = 2.05;

/**
 * Kicking a bomb from (bx, by) along d sends it the cadet's general way (owner: not only when lined up): the cadet is
 * ahead of the bomb along d, within 12 tiles, and inside a wide cone around that line.
 */
function towardPlayer(w: World, bx: number, by: number, d: Dir): boolean {
  const p = nearestPlayer(w, bx, by);
  const horiz = d === 1 || d === 3;
  const along = horiz ? (p.x - bx) * DX[d]! : (p.y - by) * DY[d]!;
  const off = horiz ? Math.abs(p.y - by) : Math.abs(p.x - bx);
  return along >= 0.8 && along <= 12 && off <= Math.max(1.5, along);
}

/**
 * Splitter (owner): a resting bomb within reach along its lane, the cadet somewhere beyond it: it kicks the bomb
 * their way. Checked every frame, mid-step too.
 */
function robotKick(w: World, r: Robot): boolean {
  const p = nearestPlayer(w, r.x, r.y);
  if (p.dead) return false;
  for (const b of w.bombs) {
    if (b.kicked || b.slideDir !== null) continue;
    const dx = b.x - r.x;
    const dy = b.y - r.y;
    let d: Dir;
    if (Math.abs(dy) < 0.55 && Math.abs(dx) >= 0.3 && Math.abs(dx) <= ROBOT_KICK_REACH) d = dx > 0 ? 1 : 3;
    else if (Math.abs(dx) < 0.55 && Math.abs(dy) >= 0.3 && Math.abs(dy) <= ROBOT_KICK_REACH) d = dy > 0 ? 2 : 0;
    else continue;
    const bx = Math.round(b.x);
    const by = Math.round(b.y);
    // Nothing solid between it and the bomb.
    const mx = bx - DX[d]!;
    const my = by - DY[d]!;
    if (Math.abs(dx) + Math.abs(dy) > 1.2 && (isWall(w, mx, my) || isSoft(w, mx, my) || (bombAt(w, mx, my) && bombAt(w, mx, my) !== b))) continue;
    if (!towardPlayer(w, bx, by, d) || !kickable(w, b, d)) continue;
    b.x = bx;
    b.y = by;
    b.slideDir = d;
    b.kicked = true;
    b.kickedBy = 'robot';
    b.kickDir = d;
    b.kickSpeed = b.slideSpeed = ROBOT_KICK_SPEED * w.info.speedScale;
    r.dir = d;
    w.events.push({ e: 'kick', x: b.x, y: b.y });
    return true;
  }
  return false;
}

/**
 * Kicker (owner): a bomb you kicked is sliding along; it gets into the bomb's lane ahead of it, so the bomb stops
 * right by it (kicked bombs stop at a robot) and it kicks it straight back. Returns the first step, 'hold' when it's
 * already standing in the lane, or null. Only when it can get there in time, the bomb won't blow first, and its
 * kick will be ready when the bomb arrives.
 */
function kickIntercept(w: World, r: Robot, cx: number, cy: number): Dir | 'hold' | null {
  const p = nearestPlayer(w, cx, cy);
  let mine: Int16Array | null = null;
  let best: { x: number; y: number; cost: number } | null = null;
  for (const b of w.bombs) {
    if (!b.kicked || b.slideDir === null || b.kickedBy === 'robot') continue;
    if (Math.abs(b.x - cx) + Math.abs(b.y - cy) > 14) continue;
    const d = b.slideDir;
    const speed = Math.max(0.5, b.slideSpeed);
    // The cells ahead of the bomb, starting with the one it's heading for, up to whatever would stop it.
    let x = DX[d]! > 0 ? Math.floor(b.x + 1e-6) + 1 : DX[d]! < 0 ? Math.ceil(b.x - 1e-6) - 1 : Math.round(b.x);
    let y = DY[d]! > 0 ? Math.floor(b.y + 1e-6) + 1 : DY[d]! < 0 ? Math.ceil(b.y - 1e-6) - 1 : Math.round(b.y);
    for (let k = 0; k < 12; k++, x += DX[d]!, y += DY[d]!) {
      const other = bombAt(w, x, y);
      if (isWall(w, x, y) || isSoft(w, x, y) || (other && other !== b)) break;
      if (!p.dead && Math.abs(p.x - x) < 0.9 && Math.abs(p.y - y) < 0.9) break;
      if (w.robots.some((q) => q !== r && q.state !== 'dying' && Math.abs(q.x - x) < 0.75 && Math.abs(q.y - y) < 0.75)) break;
      // The bomb needs a cell to stop in before the kicker.
      if (k === 0) continue;
      // Standing at (x, y), the bomb stops on the cell before it: how soon it gets there.
      const arrive = (Math.abs(x - DX[d]! - b.x) + Math.abs(y - DY[d]! - b.y)) / speed;
      if (b.fuse < arrive + 0.5) break; // it would go off before it could be kicked back
      if (r.kickCd > arrive + 0.2) continue;
      if (x === cx && y === cy) return 'hold';
      mine ??= fieldFrom(w, cx, cy, false);
      const dist = mine[y * w.W + x] ?? -1;
      if (dist <= 0 || dist > 8) continue;
      if (dist / Math.max(0.3, r.speed) + 0.15 > arrive) continue;
      if (!best || dist < best.cost) best = { x, y, cost: dist };
    }
  }
  if (!best) return null;
  const field = fieldFrom(w, best.x, best.y, false);
  for (let s = 0 as Dir; s < 4; s = (s + 1) as Dir) {
    const nx = cx + DX[s]!;
    const ny = cy + DY[s]!;
    if ((field[ny * w.W + nx] ?? -1) === best.cost - 1 && !robotBlocked(w, nx, ny, r.kind)) return s;
  }
  return null;
}

/** The kicker's first step towards the best kicking spot (behind a bomb lined up with the player), or null. */
function kickApproach(w: World, r: Robot, cx: number, cy: number): Dir | null {
  let best: { d: Dir; cost: number } | null = null;
  for (const b of w.bombs) {
    if (b.slideDir !== null || b.kicked) continue;
    const bx = Math.round(b.x);
    const by = Math.round(b.y);
    if (Math.abs(bx - cx) + Math.abs(by - cy) > 11) continue;
    for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
      if (!towardPlayer(w, bx, by, d)) continue;
      const sx = bx - DX[d]!;
      const sy = by - DY[d]!;
      if (isWall(w, sx, sy) || isSoft(w, sx, sy) || bombAt(w, sx, sy)) continue;
      if (!kickable(w, b, d)) continue;
      const field = fieldFrom(w, sx, sy, false);
      const dist = field[cy * w.W + cx] ?? -1;
      if (dist <= 0 || dist > 10) continue;
      // Only if it gets there with time to spare before the bomb goes off.
      if (dist / Math.max(0.3, r.speed) + 0.35 > b.fuse) continue;
      if (best && dist >= best.cost) continue;
      for (let k = 0 as Dir; k < 4; k = (k + 1) as Dir) {
        const nx = cx + DX[k]!;
        const ny = cy + DY[k]!;
        if ((field[ny * w.W + nx] ?? -1) === dist - 1 && !robotBlocked(w, nx, ny, r.kind)) {
          best = { d: k, cost: dist };
          break;
        }
      }
    }
  }
  return best?.d ?? null;
}

/** Distance to the cadet nearest to this robot. */
function playerDist(w: World, r: Robot): number {
  const p = nearestPlayer(w, r.x, r.y);
  return Math.hypot(p.x - r.x, p.y - r.y);
}

/**
 * Melee (choice): wind-up time and reach. A robot stopped by a bomb sits a full tile away, so a cadet standing on
 * its bomb is out of reach (owner: the bomb is threat enough).
 */
export const MELEE_WINDUP = 0.22;
/** Pause between melee swings (owner: shorter; was 1.0 s), divided by the level's pace. */
export const MELEE_COOLDOWN = 0.65;
const MELEE_START = 0.72;
const MELEE_HIT = 0.9;

/** The player is within `reach` and no wall or brick stands between (bombs don't shield you). */
function inReach(w: World, r: Robot, reach: number): boolean {
  if (playerDist(w, r) >= reach) return false;
  const rx = Math.round(r.x);
  const ry = Math.round(r.y);
  const tp = nearestPlayer(w, r.x, r.y);
  const px = Math.round(tp.x);
  const py = Math.round(tp.y);
  if (rx === px && ry === py) return true;
  // Diagonal neighbours: one of the two side cells must be open (no swinging through a wall corner).
  if (rx !== px && ry !== py) return !blocksFire(w, px, ry) || !blocksFire(w, rx, py);
  return !blocksFire(w, px, py) || Math.abs(rx - px) + Math.abs(ry - py) <= 1;
}

/** Aligned with the player on a row or column with a clear line (bombs pass when `bombsPass`). */
function alignedDir(w: World, r: Robot, maxRange: number, bombsPass: boolean, laneTol = 0.45): Dir | null {
  const p = nearestPlayer(w, r.x, r.y);
  if (p.dead) return null;
  const rx = Math.round(r.x);
  const ry = Math.round(r.y);
  const px = Math.round(p.x);
  const py = Math.round(p.y);
  const blocks = (x: number, y: number) => blocksFire(w, x, y) || (!bombsPass && !!bombAt(w, x, y));
  if (ry === py && Math.abs(p.y - ry) < laneTol && Math.abs(px - rx) <= maxRange && px !== rx) {
    if (clearLine(rx, ry, px, py, blocks) && !blocks(px, py)) return px > rx ? 1 : 3;
  }
  if (rx === px && Math.abs(p.x - rx) < laneTol && Math.abs(py - ry) <= maxRange && py !== ry) {
    if (clearLine(rx, ry, px, py, blocks) && !blocks(px, py)) return py > ry ? 2 : 0;
  }
  return null;
}

function hunterSees(w: World, r: Robot): boolean {
  const p = nearestPlayer(w, r.x, r.y);
  const d = Math.hypot(p.x - r.x, p.y - r.y);
  if (d > 4.5 || p.dead) return false;
  return lineOfSight(w, r.x, r.y, p.x, p.y, true);
}

/** The cells a laser bot's shot covers from where it stands (the view's aim line draws exactly these). */
export function beamCells(w: World, r: Robot, d: Dir): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  let x = Math.round(r.x);
  let y = Math.round(r.y);
  for (let k = 0, n = laserRange(w.info.level); k < n; k++) {
    x += DX[d]!;
    y += DY[d]!;
    if (blocksFire(w, x, y)) break; // bricks and walls stop it, bombs do not (owner)
    out.push({ x, y });
  }
  return out;
}

export function updateRobots(w: World, dt: number): void {
  let danger: Uint8Array | null = null;
  for (const r of w.robots) {
    if (r.aggro !== Infinity) r.aggro = Math.max(0, r.aggro - dt);
    // Faster on later levels: walking, animations and every ability (owner).
    const pace = w.info.speedScale;
    r.anim += dt * pace * robotAnimPace(w.info.level);
    r.boostT = Math.max(0, r.boostT - dt);
    r.kickCd -= dt;
    r.kickT = Math.max(0, r.kickT - dt);
    r.flash = Math.max(0, r.flash - dt);
    if (r.state === 'dying') {
      r.timer += dt;
      continue;
    }
    // Void bots never sleep and never let go (owner).
    // Void bots, and Survival's robots out of their portals, are always on the move (they come looking for you).
    r.awake = r.kind === 'void' || !!w.survival || isAwake(w, r);
    if (!r.awake) continue;
    // It goes for the nearest cadet.
    const p = nearestPlayer(w, r.x, r.y);
    r.cooldown -= dt;
    r.meleeCd -= dt;
    r.wanderT -= dt;
    r.slowed = Math.max(0, r.slowed - dt);
    if (r.retreatT !== undefined && r.retreatT > 0) {
      r.retreatT -= dt;
      // Done backing off: comes back at you fast for a moment (owner: hide, then strike).
      if (r.retreatT <= 0) r.strikeT = 1.6;
    } else if (r.strikeT !== undefined && r.strikeT > 0) r.strikeT -= dt;
    if (r.kind === 'hunter') {
      if (hunterSees(w, r)) r.alert = Math.max(r.alert, 6);
      else r.alert = Math.max(0, r.alert - dt);
    }

    // Phantom rush (owner): hurt, it flies straight at you through walls, bricks and bombs for 1 s at double speed.
    if (r.rushT > 0) {
      r.rushT -= dt;
      const dx = p.x - r.x;
      const dy = p.y - r.y;
      const d = Math.hypot(dx, dy);
      const sp = r.speed * 2;
      if (d > 0.05) {
        const stepLen = Math.min(d, sp * dt);
        r.x += (dx / d) * stepLen;
        r.y += (dy / d) * stepLen;
        r.dir = dirTo(dx, dy);
      }
      if (!r.dashHit && !p.dead && d < 0.6) {
        r.dashHit = true;
        damagePlayer(w, r.melee, 'a phantom bot', undefined, p);
      }
      if (r.rushT <= 0) {
        // Back onto the grid: the nearest cell with no wall. On a bomb it stays, and walks off it like any robot.
        const spot = nearestCell(w, Math.round(r.x), Math.round(r.y), (x, y) => !isWall(w, x, y)) ?? [Math.round(r.x), Math.round(r.y)];
        r.x = r.tx = spot[0];
        r.y = r.ty = spot[1];
        r.state = 'walk';
      }
      continue;
    }
    // Timed states.
    if (r.state === 'attack') {
      r.timer -= dt;
      if (r.timer <= 0) {
        if (!p.dead && inReach(w, r, MELEE_HIT)) {
          w.events.push({ e: 'robotHit', id: r.id });
          damagePlayer(w, r.melee, `a ${robotName(r.kind)}`, undefined, p);
        }
        r.state = 'walk';
        r.meleeCd = r.meleeCdMax = MELEE_COOLDOWN / pace / (r.kind === 'void' ? 2 : 1);
      }
      continue;
    }
    if (r.state === 'charge') {
      r.timer -= dt;
      if (r.timer <= 0) {
        r.state = 'fire';
        r.timer = r.stateTotal = LASER_FIRE;
        r.beam = beamCells(w, r, r.dir);
        r.dashHit = false;
        w.events.push({ e: 'laserFire', id: r.id });
      }
      continue;
    }
    if (r.state === 'fire') {
      r.timer -= dt;
      // The beam hurts every cadet on its line (once per shot).
      if (!r.dashHit && r.beam) {
        for (const q of w.players) {
          if (q.dead || q.won) continue;
          const qx = Math.round(q.x);
          const qy = Math.round(q.y);
          const onLine = r.dir === 1 || r.dir === 3 ? Math.abs(q.y - Math.round(r.y)) < 0.5 : Math.abs(q.x - Math.round(r.x)) < 0.5;
          if (onLine && r.beam.some((c) => c.x === qx && c.y === qy)) {
            r.dashHit = true;
            damagePlayer(w, Math.round(18 * w.info.dmgScale), 'a laser bot', undefined, q);
          }
        }
      }
      if (r.timer <= 0) {
        r.state = 'walk';
        r.beam = null;
        r.cooldown = LASER_COOLDOWN / pace;
      }
      continue;
    }
    if (r.state === 'aim') {
      r.timer -= dt;
      if (r.timer <= 0) {
        r.state = 'hook';
        r.hookLen = 0;
        r.hookHit = false;
        r.hookBack = false;
        w.events.push({ e: 'hookFire', id: r.id });
      }
      continue;
    }
    if (r.state === 'hook') {
      updateHook(w, r, dt, pace);
      continue;
    }
    if (r.state === 'rev') {
      r.timer -= dt;
      if (r.timer <= 0) {
        r.state = 'dash';
        r.dashHit = false;
        // Owner: it charges to where you are plus 3 tiles, not across the whole level.
        const along = Math.round((p.x - r.x) * DX[r.dir]! + (p.y - r.y) * DY[r.dir]!);
        r.dashLeft = Math.max(1, along) + CHARGER_OVERRUN;
        w.events.push({ e: 'dash', id: r.id });
      }
      continue;
    }
    if (r.state === 'stun') {
      r.timer -= dt;
      if (r.timer <= 0) r.state = 'walk';
      continue;
    }
    if (r.state === 'dash') {
      let dist = CHARGER_DASH * pace * dt;
      while (dist > 1e-6) {
        const cx = Math.round(r.x);
        const cy = Math.round(r.y);
        const at = Math.abs(r.x - cx) < 1e-6 && Math.abs(r.y - cy) < 1e-6;
        const ran = (r.dashLeft ?? Infinity) <= 1e-6;
        if (at && (ran || robotBlocked(w, cx + DX[r.dir]!, cy + DY[r.dir]!, r.kind))) {
          // No stun after the dash any more (owner); 2 s before it can charge again.
          r.state = 'walk';
          r.cooldown = 2 / pace;
          r.tx = cx;
          r.ty = cy;
          if (!ran) w.events.push({ e: 'bump', x: cx, y: cy });
          break;
        }
        const tx = at ? cx + DX[r.dir]! : (DX[r.dir]! > 0 ? Math.floor(r.x) + 1 : DX[r.dir]! < 0 ? Math.ceil(r.x) - 1 : cx);
        const ty = at ? cy + DY[r.dir]! : (DY[r.dir]! > 0 ? Math.floor(r.y) + 1 : DY[r.dir]! < 0 ? Math.ceil(r.y) - 1 : cy);
        const need = Math.abs(tx - r.x) + Math.abs(ty - r.y);
        const step = Math.min(need, dist);
        r.x += DX[r.dir]! * step;
        r.y += DY[r.dir]! * step;
        if (r.dashLeft !== undefined) r.dashLeft -= step;
        if (Math.abs(r.x - tx) < 1e-6) r.x = tx;
        if (Math.abs(r.y - ty) < 1e-6) r.y = ty;
        dist -= step;
        // Runs over whoever is in its way, every cell of the way (a fast one covers several in a step).
        const run = w.players.find((q) => !q.dead && !q.won && Math.hypot(q.x - r.x, q.y - r.y) < 0.65);
        if (!r.dashHit && run) {
          r.dashHit = true;
          damagePlayer(w, Math.round(r.melee * 2.5), 'a charger bot', undefined, run);
        }
      }
      if (r.state !== 'dash') {
        r.tx = Math.round(r.x);
        r.ty = Math.round(r.y);
      }
      continue;
    }

    // Melee: start a wind-up when touching the player (owner: animated melee).
    const close = !p.dead && !p.won && (r.retreatT ?? 0) <= 0 && inReach(w, r, MELEE_START);
    if (close && r.meleeCd <= 0) {
      delete r.hold;
      r.state = 'attack';
      // Void bots swing faster (owner: buffed melee speed).
      r.timer = r.stateTotal = MELEE_WINDUP / pace / (r.kind === 'void' ? 1.6 : 1);
      w.events.push({ e: 'robotAttack', id: r.id });
      continue;
    }
    // Between swings, still in reach: it stays where it is, facing you, for the next one (owner, 2026-12-20: they moved
    // between attacks). Not on a bomb: one laid right on top of it, it walks off (owner, 2026-12-29).
    const onBomb = !!bombAt(w, Math.round(r.x), Math.round(r.y));
    if (close && r.meleeCd > 0 && r.state === 'walk' && !onBomb) {
      r.hold = true;
      const dx = p.x - r.x;
      const dy = p.y - r.y;
      if (Math.abs(dx) + Math.abs(dy) > 0.05) r.dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
      continue;
    }
    delete r.hold;

    // Kicker: a bomb within reach goes back at you, mid-step too (owner).
    if (r.kind === 'splitter' && r.kickCd <= 0 && robotKick(w, r)) {
      r.kickCd = ROBOT_KICK_CD / pace;
      r.kickT = 0.35;
      continue;
    }

    // Walking: move towards the target cell; decide at cell centres.
    const atTarget = Math.abs(r.x - r.tx) < 1e-6 && Math.abs(r.y - r.ty) < 1e-6;
    if (atTarget) {
      r.x = r.tx;
      r.y = r.ty;
      const cx = r.tx;
      const cy = r.ty;
      if (r.kind === 'laser' && r.cooldown <= 0) {
        const d = alignedDir(w, r, laserRange(w.info.level), true);
        if (d !== null) {
          r.dir = d;
          r.state = 'charge';
          r.timer = r.stateTotal = LASER_CHARGE / pace;
          w.events.push({ e: 'laserCharge', id: r.id });
          continue;
        }
      }
      // Owner: a bomb you kicked is coming: the kicker steps into its lane (or stays there) to send it back.
      if (r.kind === 'splitter' && !p.dead) {
        const ic = kickIntercept(w, r, cx, cy);
        if (ic === 'hold') continue;
        if (ic !== null) {
          r.dir = ic;
          r.tx = cx + DX[ic]!;
          r.ty = cy + DY[ic]!;
          continue;
        }
      }
      // Owner: the kicker goes out of its way to kick bombs back at you. It walks to the cell behind a bomb that
      // lines up with you (if it can get there before the bomb goes off) and kicks it from there.
      if (r.kind === 'splitter' && r.kickCd <= 0 && !p.dead) {
        const d = kickApproach(w, r, cx, cy);
        if (d !== null) {
          r.dir = d;
          r.tx = cx + DX[d]!;
          r.ty = cy + DY[d]!;
          continue;
        }
      }
      // Walker hook (owner, past level 10): lined up with you, it charges up, then throws its claw.
      if (r.kind === 'walker' && w.info.level >= HOOK_LEVEL && r.cooldown <= 0 && !p.dead) {
        const reach = laserRange(w.info.level);
        const d = alignedDir(w, r, reach, false);
        if (d !== null && playerDist(w, r) >= 1.6) {
          r.dir = d;
          r.state = 'aim';
          r.hookMax = reach;
          r.timer = r.stateTotal = LASER_CHARGE / pace;
          w.events.push({ e: 'hookAim', id: r.id });
          continue;
        }
      }
      if (r.kind === 'charger' && r.cooldown <= 0) {
        // Charges from far down a clear lane (owner: not only up close); an off-centre cadet still counts.
        // Right next to you there's no run-up: it swings instead.
        const d = alignedDir(w, r, 12, false, 0.5);
        if (d !== null && playerDist(w, r) >= 1.6 && !robotBlocked(w, cx + DX[d]!, cy + DY[d]!, r.kind)) {
          r.dir = d;
          r.state = 'rev';
          r.timer = r.stateTotal = 0.7 / pace;
          w.events.push({ e: 'rev', id: r.id });
          continue;
        }
      }
      // Lock on only within a short path distance (owner); damage keeps them on you for good.
      const dist = (r.kind === 'phantom' ? w.fieldGhost : w.field)[cy * w.W + cx] ?? -1;
      // Later levels notice you from further off and keep after you longer (owner: smarter robots).
      const sm = kindSmarts(r.kind, w.info.level);
      if (dist >= 0 && dist <= AGGRO_RANGE + Math.round(3 * sm)) r.aggro = Math.max(r.aggro, AGGRO_MEMORY + 3 * sm);
      // Survival: every robot comes for the nearest cadet, from wherever it is, on screen or off (owner, 2026-12-18:
      // "after all, it's survival"; they wandered until they happened within a few tiles of you).
      const homing = !!w.survival || r.aggro > 0 || (r.kind === 'hunter' && r.alert > 0);
      danger ??= dangerMap(w);
      const d = chooseStep(w, r, cx, cy, homing, danger, () => dangerMap(w, DODGE_TILES / Math.max(0.3, r.speed)));
      if (d === null) continue;
      r.dir = d;
      r.tx = cx + DX[d]!;
      r.ty = cy + DY[d]!;
      if (r.kind === 'phantom' && isSoft(w, r.tx, r.ty) !== isSoft(w, cx, cy)) w.events.push({ e: 'phase', id: r.id });
    } else if (robotBlocked(w, r.tx, r.ty, r.kind)) {
      // Something (a bomb) appeared ahead: turn back to the cell we came from. Bombs on both (a line laid past it, one
      // right on top of it): on to the middle of the cell it is in, to step off from there. (It used to turn round
      // every step and get nowhere: owner, 2026-12-29.)
      const bx = r.tx - DX[r.dir]!;
      const by = r.ty - DY[r.dir]!;
      const inside = Math.round(r.x) === r.tx && Math.round(r.y) === r.ty;
      if (!inside || !robotBlocked(w, bx, by, r.kind)) {
        r.dir = ((r.dir + 2) % 4) as Dir;
        r.tx = bx;
        r.ty = by;
      }
    }
    let speed = r.speed;
    if (r.kind === 'hunter' && r.alert > 0) speed = HUNTER_CHASE * w.info.speedScale;
    if (r.boostT > 0) speed *= 2; // phantom hit by a blast: double speed for 0.5 s (owner)
    if ((r.strikeT ?? 0) > 0) speed *= 1.3; // coming back after backing off
    if (r.slowed > 0) speed *= 1 - slimeSlow(w, r);
    const dist = speed * dt;
    const dx = r.tx - r.x;
    const dy = r.ty - r.y;
    const len = Math.abs(dx) + Math.abs(dy);
    if (len <= dist) {
      r.x = r.tx;
      r.y = r.ty;
    } else {
      r.x += (dx / len) * dist;
      r.y += (dy / len) * dist;
    }
  }
  // Remove finished death animations (renderer debris lives on its own).
  w.robots = w.robots.filter((r) => r.state !== 'dying' || r.timer < 1.2);
}

/**
 * The claw in flight: out along the robot's lane until it reaches its range or hits a wall, brick or bomb, then
 * back. If it reaches the cadet it catches them and reels them in to the robot (owner); no damage of its own.
 */
function updateHook(w: World, r: Robot, dt: number, pace: number): void {
  // The cadet it caught, or the one it's throwing at.
  const p = (r.hookHit ? w.players[r.hookPid ?? 0] : undefined) ?? nearestPlayer(w, r.x, r.y);
  const cx = Math.round(r.x);
  const cy = Math.round(r.y);
  const speed = HOOK_SPEED * pace;
  const end = () => {
    r.state = 'walk';
    r.hookLen = 0;
    r.hookHit = false;
    r.hookBack = false;
    r.cooldown = HOOK_COOLDOWN / pace;
  };
  const along = (p.x - cx) * DX[r.dir]! + (p.y - cy) * DY[r.dir]!;
  const off = r.dir === 1 || r.dir === 3 ? Math.abs(p.y - cy) : Math.abs(p.x - cx);
  if (r.hookHit) {
    // Reeling in: the claw stays on the cadet until they're pulled up close (or stuck).
    r.hookLen = Math.max(0, along);
    if (p.dead || p.kbLeft <= 0 || along <= 1.05) {
      end();
      r.meleeCd = 0;
    }
    return;
  }
  if (r.hookBack) {
    r.hookLen = (r.hookLen ?? 0) - speed * 1.5 * dt;
    if (r.hookLen <= 0) end();
    return;
  }
  const len = (r.hookLen ?? 0) + speed * dt;
  r.hookLen = len;
  // Caught: the cadet is in the lane and the claw has reached them.
  if (!p.dead && off < 0.6 && along > 0.4 && along <= len + 0.3) {
    r.hookHit = true;
    r.hookPid = p.id;
    r.hookLen = along;
    p.kbDir = ((r.dir + 2) % 4) as Dir;
    p.kbLeft = Math.max(0, along - 1);
    p.mvx = 0;
    p.mvy = 0;
    p.vel = 0;
    w.events.push({ e: 'hooked', id: r.id });
    return;
  }
  const k = Math.max(1, Math.round(len));
  const tx = cx + DX[r.dir]! * k;
  const ty = cy + DY[r.dir]! * k;
  if (len >= (r.hookMax ?? 4) || blocksFire(w, tx, ty) || bombAt(w, tx, ty)) {
    r.hookLen = Math.min(len, r.hookMax ?? 4);
    r.hookBack = true;
  }
}

/** How much a robot in slime is slowed: by the level of the cadet whose trail it is in. */
function slimeSlow(w: World, r: Robot): number {
  return SPECIAL_NUMBERS.slimeSlow(r.slowLv ?? specialLv(w.load, 'slime'));
}

export function robotName(k: RobotKind): string {
  return { walker: 'walker bot', laser: 'laser bot', hunter: 'hunter bot', charger: 'charger bot', phantom: 'phantom bot', splitter: 'kicker bot', mini: 'mini bot', void: 'void bot' }[k];
}

/** Robots alive (not dying). */
export function robotsAlive(w: World): number {
  let n = 0;
  for (const r of w.robots) if (r.state !== 'dying') n++;
  return n;
}
