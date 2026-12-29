// Survival (owner, 2026-12-15/16/17): last as long as you can on a 45 x 17 arena of the chosen level type, starting
// anywhere in it, at random, with three quarters of the bricks a level would have. Robots come out of portals, and
// over time there are more kinds of them, they get tougher and smarter, and more portals open: about one campaign
// level stronger every 5 seconds (500 s is like level 100), gradually, without end. Destroyed robots drop power-ups
// (the campaign upgrades and, rarely, specials: combat.ts), and the bricks hide some too (about an eighth of the basic
// power there is, and one special of each kind), so the cadets grow about as fast as the robots until they can grow
// no more (around 500 s), while the robots never stop. HP and flame damage as in the campaign; a downed cadet is
// revived as in co-op but never bleeds out. Each extra player brings 50% more power-ups. The level type's hazards stay
// at their simplest (Classic) or grow to the hardest version at 500 s (Escalating).
import { breakBrick } from './bombs';
import { bleedOut, REVIVE_SAFE } from './coop';
import { escalate, hazardStart, setHazardLevel } from './escalate';
import { generate, newPlayer } from './gen';
import { initHazards } from './hazards';
import { levelInfo, typeIntensity } from './levels';
import { SURVIVAL_COLS, survivalPeak } from './modes';
import { isWall, nearestCell, playerBlocked } from './physics';
import { clearMaxed, WALL_BASIC, WALL_SPECIAL } from './powers';
import { PLAYER_BASE } from './progress';
import { computeField, makeRobot } from './robots';
import { Rng } from './rng';
import { BASIC } from './progress';
import {
  CAMPAIGN_TOP, OVERDRIVE_AFTER, PORTAL_EVERY, PORTALS_MAX, PORTALS_START, robotCap, spawnInterval, SURVIVAL_BRICKS,
  type SurvivalDifficulty, survivalLevel, survivalMix, survivalPace, survivalScales, wallDeck, wallSpecials,
} from './survivalRules';
import { BASIC_UPGRADES, type LevelInfo, type LevelType, type Loadout, type RobotKind, SPECIAL_IDS, Tile } from './types';
import type { Player, SurvivalState, World } from './world';

export interface SurvivalSpec {
  type: LevelType;
  escalating: boolean;
  /** Cadets (1 to 4). */
  players: number;
  seed: number;
  /** Easy, Normal or Hard (owner, 2026-12-17; Normal when not given). */
  difficulty?: SurvivalDifficulty;
}

/** Everyone starts as the campaign's base cadet (choice: the same for every run, so times can be compared). */
export function survivalLoadout(): Loadout {
  return {
    maxHp: PLAYER_BASE.hp, damage: PLAYER_BASE.damage, range: PLAYER_BASE.range, speed: PLAYER_BASE.speed, bombs: PLAYER_BASE.bombs,
    specials: {}, cat: { bomb: 0, move: 0, flame: 0, util: 0 },
  };
}

/**
 * The campaign layout a Survival arena is made like: the type's simplest (choice: no gates across it), Classic and
 * Escalating alike; water's has air bubbles (hazardStart).
 */
function survivalLayout(spec: SurvivalSpec): number {
  return spec.type === 'regular' ? 1 : hazardStart(spec.type);
}

/**
 * What the arena is generated from, before Survival thins its bricks out (exported for the tests): the layout level's
 * own features (it was made as level 1's, which left water with no air bubbles at all), no sealed room, and no robots
 * yet (they start at level 1: createSurvival).
 */
export function survivalArena(spec: SurvivalSpec): LevelInfo {
  const layout = survivalLayout(spec);
  const base = levelInfo(layout);
  return {
    ...base, level: layout, type: spec.type, width: SURVIVAL_COLS, robots: 0, boss: null, bossIndex: 0, newRobot: null, reward: null,
    introducesType: false, seed: spec.seed, hpScale: 1, dmgScale: 1, speedScale: 1, intensity: typeIntensity(layout, spec.type),
    mix: levelInfo(1).mix, arena: true,
  };
}

export function createSurvival(spec: SurvivalSpec): World {
  const type = spec.type;
  const layout = survivalLayout(spec);
  const w = generate(survivalArena(spec), survivalLoadout());
  // The robots that come out start at level 1 (updateSurvival).
  w.info = { ...w.info, level: 1 };
  initHazards(w);
  w.mode = 'survival';
  w.robots = [];
  w.boss = null;
  w.hidden.fill(0);
  w.portal = { x: 0, y: 0, revealed: false, open: false };
  const rng = new Rng(spec.seed ^ 0x5a1);
  // Three quarters of the bricks (owner, 2026-12-17: half at first, so the time goes on fighting robots, not on
  // breaking bricks; a quarter more once they hid power-ups too), which ones picked by the seed.
  const soft: number[] = [];
  for (let i = 0; i < w.tiles.length; i++) if (w.tiles[i] === Tile.Soft) soft.push(i);
  for (const i of rng.shuffle(soft).slice(0, Math.round(soft.length * (1 - SURVIVAL_BRICKS)))) w.tiles[i] = Tile.Floor;
  // The cadets start anywhere in the arena, at random (owner, 2026-12-17; it was the middle), side by side.
  const [sx, sy] = randomStart(w, rng);
  w.startX = sx;
  w.startY = sy;
  const p0 = w.player;
  p0.x = sx;
  p0.y = sy;
  p0.lastCell = sy * w.W + sx;
  for (let i = 1; i < spec.players; i++) {
    const taken = (x: number, y: number) => w.players.some((p) => p.x === x && p.y === y);
    const spot = nearestCell(w, sx, sy, (x, y) => w.tiles[y * w.W + x] === Tile.Floor && !onHazard(w, x, y) && !taken(x, y)) ?? [sx, sy];
    w.players.push(newPlayer(i, survivalLoadout(), spot[0], spot[1], w.W));
  }
  const st: SurvivalState = {
    portals: [], portalT: PORTAL_EVERY, level: 1, hazardFrom: layout, drops: 0, dry: 0, score: 0,
    peak: spec.escalating && type !== 'regular' ? survivalPeak(spec.difficulty ?? 'normal') : Infinity, difficulty: spec.difficulty ?? 'normal',
    overdriveFrom: CAMPAIGN_TOP + OVERDRIVE_AFTER,
  };
  w.survival = st;
  for (let k = 0; k < PORTALS_START; k++) openPortal(w, rng.next());
  hideInBricks(w, spec.players, rng, st.difficulty);
  setHazardLevel(w, layout);
  computeField(w, w.field, false);
  computeField(w, w.fieldGhost, true);
  return w;
}

/** Deadly or moving floor: toxic sludge, a laser's path, a belt, a teleport pad, a train's track. */
function onHazard(w: World, x: number, y: number): boolean {
  const hz = w.hazards;
  const i = y * w.W + x;
  return !!(hz.toxic?.[i] || hz.beamCells?.[i]) || (hz.belt?.dirs[i] ?? -1) >= 0 || hz.pads.some((pd) => pd.x === x && pd.y === y) ||
    !!hz.trains?.tracks.some((tr) => tr.row === y);
}

/**
 * Where the cadets start (owner, 2026-12-17: anywhere in the arena, at random; it was the middle). Choice: any open
 * cell on no hazard and not walled in, picked by the run's seed, where a first bomb can be got away from once a few
 * bricks are gone; the bricks are cleared two cells out each way and, if that still leaves no way out of the bomb's
 * flames, on the way out with the fewest (startEscape).
 */
function randomStart(w: World, rng: Rng): [number, number] {
  const open = (x: number, y: number) => {
    const t = w.tiles[y * w.W + x];
    return t === Tile.Floor || t === Tile.Soft;
  };
  const cells: [number, number][] = [];
  for (let y = 1; y < w.H - 1; y++) {
    for (let x = 1; x < w.W - 1; x++) {
      if (!open(x, y) || onHazard(w, x, y)) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => open(x + dx!, y + dy!)).length < 2) continue;
      if (!startEscape(w, x, y, true)) continue;
      cells.push([x, y]);
    }
  }
  const [sx, sy] = cells.length ? rng.pick(cells) : [Math.floor(w.W / 2), Math.floor(w.H / 2)];
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
    const x = sx + dx;
    const y = sy + dy;
    if (x < 1 || y < 1 || x > w.W - 2 || y > w.H - 2) continue;
    if (w.tiles[y * w.W + x] === Tile.Soft) w.tiles[y * w.W + x] = Tile.Floor;
  }
  for (const i of startEscape(w, sx, sy, true) ?? []) if (w.tiles[i] === Tile.Soft) w.tiles[i] = Tile.Floor;
  return [sx, sy];
}

/** Steps to a cell out of the first bomb's flames (choice: 4, under 1.4 s at the base speed, the fuse being 2.2 s). */
export const START_ESCAPE = 4;

/**
 * The way out of the flames of a first bomb laid at (sx, sy), with the base cadet's range: the cells walked, the
 * last one out of them, at most START_ESCAPE steps and over no hazard. Through bricks too if `bricks` (the one with
 * the fewest, then the shortest); null if there is none.
 */
export function startEscape(w: World, sx: number, sy: number, bricks: boolean): number[] | null {
  const W = w.W;
  const start = sy * W + sx;
  const out = (x: number, y: number) => (x !== sx && y !== sy) || Math.abs(x - sx) + Math.abs(y - sy) >= PLAYER_BASE.range;
  type Node = { i: number; bricks: number; steps: number };
  const best = new Map<number, Node>();
  const from = new Map<number, number>();
  const first: Node = { i: start, bricks: 0, steps: 0 };
  best.set(start, first);
  const open: Node[] = [first];
  while (open.length) {
    open.sort((a, b) => a.bricks - b.bricks || a.steps - b.steps || a.i - b.i);
    const n = open.shift()!;
    if (best.get(n.i) !== n) continue;
    const x = n.i % W;
    const y = Math.floor(n.i / W);
    if (n.i !== start && out(x, y)) {
      const way: number[] = [];
      for (let i: number | undefined = n.i; i !== undefined && i !== start; i = from.get(i)) way.unshift(i);
      return way;
    }
    if (n.steps >= START_ESCAPE) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 1 || ny < 1 || nx > W - 2 || ny > w.H - 2 || onHazard(w, nx, ny)) continue;
      const j = ny * W + nx;
      const t = w.tiles[j];
      if (t !== Tile.Floor && !(bricks && t === Tile.Soft)) continue;
      const m: Node = { i: j, bricks: n.bricks + (t === Tile.Soft ? 1 : 0), steps: n.steps + 1 };
      const had = best.get(j);
      if (had && (had.bricks < m.bricks || (had.bricks === m.bricks && had.steps <= m.steps))) continue;
      best.set(j, m);
      from.set(j, n.i);
      open.push(m);
    }
  }
  return null;
}

/**
 * What the bricks hide (owner, 2026-12-17): the basic power-ups of wallDeck and one special of each kind, each in a
 * brick of its own picked at random.
 */
function hideInBricks(w: World, players: number, rng: Rng, difficulty: SurvivalDifficulty): void {
  const bricks: number[] = [];
  for (let i = 0; i < w.tiles.length; i++) if (w.tiles[i] === Tile.Soft) bricks.push(i);
  const at = rng.shuffle(bricks);
  const specials = wallSpecials(() => rng.next()).slice(0, at.length);
  specials.forEach((s, k) => {
    w.hidden[at[k]!] = WALL_SPECIAL + SPECIAL_IDS.indexOf(s);
  });
  const basic = at.slice(specials.length);
  const deck = rng.shuffle(wallDeck(players, () => rng.next(), difficulty)).slice(0, basic.length);
  for (let k = 0; k < deck.length; k++) w.hidden[basic[k]!] = WALL_BASIC;
  w.survival!.deck = deck;
}

/**
 * A new portal (choice): on open floor at least 12 cells from every cadet and 10 from the other portals, away from
 * deadly floor, belts and tracks, the cells around it cleared of bricks so robots can come out. What those bricks hid
 * goes into other bricks (choice: a portal opening hands nobody anything).
 */
export function openPortal(w: World, roll = w.rng.next()): boolean {
  const st = w.survival;
  if (!st || st.portals.length >= PORTALS_MAX) return false;
  const cand: number[] = [];
  for (let y = 2; y < w.H - 2; y++) {
    for (let x = 2; x < w.W - 2; x++) {
      const i = y * w.W + x;
      const t = w.tiles[i];
      if (t !== Tile.Floor && t !== Tile.Soft) continue;
      if (onHazard(w, x, y)) continue;
      if (w.players.some((p) => Math.abs(p.x - x) + Math.abs(p.y - y) < 12)) continue;
      if (st.portals.some((q) => Math.abs(q.x - x) + Math.abs(q.y - y) < 10)) continue;
      cand.push(i);
    }
  }
  if (!cand.length) return false;
  const i = cand[Math.min(cand.length - 1, Math.floor(roll * cand.length))]!;
  const x = i % w.W;
  const y = Math.floor(i / w.W);
  const around: number[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) around.push((y + dy) * w.W + x + dx);
  // A clear way out for the robots, to where the cadets can walk (owner, 2026-12-18).
  const way = wayOut(w, y * w.W + x, new Set(around));
  const gone = [...around, ...way];
  // What the bricks it breaks hid goes to other bricks (the arena keeps every power-up it had).
  for (const j of gone) {
    if (w.tiles[j] !== Tile.Soft || !w.hidden[j]) continue;
    const other: number[] = [];
    for (let k = 0; k < w.tiles.length; k++) if (w.tiles[k] === Tile.Soft && !w.hidden[k] && !gone.includes(k)) other.push(k);
    if (!other.length) continue;
    w.hidden[w.rng.pick(other)] = w.hidden[j]!;
    w.hidden[j] = 0;
  }
  for (const j of gone) if (w.tiles[j] === Tile.Soft) breakBrick(w, j % w.W, Math.floor(j / w.W));
  st.portals.push({ x, y, next: 1.5 });
  w.events.push({ e: 'survivalPortal', x, y });
  return true;
}

/**
 * The bricks between a portal's cell and where the cadets can walk (owner, 2026-12-18: "all portals should have a clear
 * path towards the cadet": robots came out walled in by bricks, and the players had to go and find them): the way there
 * through the fewest bricks (steel never; bombs don't count, they go off), its bricks to break. None when it is clear.
 * `cleared`: cells opened anyway (the portal's own).
 */
function wayOut(w: World, from: number, cleared: ReadonlySet<number>): number[] {
  const W = w.W;
  const n = W * w.H;
  const brick = (i: number) => w.tiles[i] === Tile.Soft && !cleared.has(i);
  const open = (i: number) => !isWall(w, i % W, Math.floor(i / W)) && !brick(i);
  // Where the cadets can get to.
  const reach = new Uint8Array(n);
  const q: number[] = [];
  for (const p of w.players) {
    if (p.dead || p.won) continue;
    const s = Math.round(p.y) * W + Math.round(p.x);
    if (!reach[s]) {
      reach[s] = 1;
      q.push(s);
    }
  }
  const near = (c: number) => {
    const x = c % W;
    const y = (c - x) / W;
    return [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, y > 0 ? c - W : -1, y < w.H - 1 ? c + W : -1].filter((k) => k >= 0);
  };
  for (let h = 0; h < q.length; h++) for (const k of near(q[h]!)) if (!reach[k] && open(k)) {
    reach[k] = 1;
    q.push(k);
  }
  if (!q.length || reach[from]) return [];
  // Cheapest way from the portal to that: a step 1, a brick on it 6 (as few as can be broken).
  const cost = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  cost[from] = 0;
  const frontier = [from];
  let end = -1;
  while (frontier.length) {
    let bi = 0;
    for (let k = 1; k < frontier.length; k++) if (cost[frontier[k]!]! < cost[frontier[bi]!]!) bi = k;
    const c = frontier.splice(bi, 1)[0]!;
    if (done[c]) continue;
    done[c] = 1;
    if (reach[c]) {
      end = c;
      break;
    }
    for (const k of near(c)) {
      if (done[k] || isWall(w, k % W, Math.floor(k / W))) continue;
      const v = cost[c]! + (brick(k) ? 6 : 1);
      if (v < cost[k]!) {
        cost[k] = v;
        prev[k] = c;
        frontier.push(k);
      }
    }
  }
  const bricks: number[] = [];
  for (let c = end; c >= 0; c = prev[c]!) if (brick(c)) bricks.push(c);
  return bricks;
}

/** The clock: robots grow, portals open and send robots out, hazards grow (Escalating). */
export function updateSurvival(w: World, dt: number): void {
  const st = w.survival;
  if (!st) return;
  st.level = survivalLevel(w.time, st.difficulty);
  const lv = Math.floor(st.level);
  // Every cadet has topped out all its upgrades: overdrive starts now, if it hadn't (survivalRules.ts).
  if (lv < st.overdriveFrom && w.players.every((p) => BASIC_UPGRADES.every((u) => (p.ups?.[u] ?? 0) >= BASIC[u].max))) st.overdriveFrom = lv;
  // The robots that come out now are like the campaign's level `lv`: its kinds, toughness, speed and wits (aiSmarts
  // reads the level); past the campaign's end they keep growing on the same curves (owner: they never stop), void bots
  // join them, and in overdrive they grow faster still.
  if (lv !== w.info.level) {
    w.info = { ...w.info, level: lv, mix: survivalMix(lv, levelInfo(Math.min(lv, CAMPAIGN_TOP)).mix), ...survivalScales(lv, st.overdriveFrom) };
  }
  if (Number.isFinite(st.peak)) escalate(w, st.hazardFrom, w.time / st.peak);
  // Power-ups lying about that nobody can grow any more fizzle out (owner, 2026-12-18).
  clearMaxed(w);
  st.portalT -= dt;
  if (st.portalT <= 0) {
    st.portalT = PORTAL_EVERY;
    openPortal(w);
  }
  // How many come out and how often keeps to the portals' own clock (survivalPace).
  const pace = survivalPace(w.time);
  let room = robotCap(pace, w.players.length) - w.robots.filter((r) => r.state !== 'dying').length;
  for (const q of st.portals) {
    q.next -= dt;
    if (q.next > 0 || room <= 0) continue;
    q.next = spawnInterval(pace) * w.rng.range(0.8, 1.2);
    const kinds = Object.keys(w.info.mix) as RobotKind[];
    const weights = kinds.map((k) => w.info.mix[k] ?? 0);
    let roll = w.rng.next() * weights.reduce((a, b) => a + b, 0);
    let kind: RobotKind = kinds[0] ?? 'walker';
    for (let k = 0; k < kinds.length; k++) {
      roll -= weights[k]!;
      if (roll <= 0) {
        kind = kinds[k]!;
        break;
      }
    }
    const r = makeRobot(w, kind, q.x, q.y, false);
    // Out of a portal, they come looking for you (choice, like the void bots).
    r.awake = true;
    r.aggro = Infinity;
    w.robots.push(r);
    room--;
    w.events.push({ e: 'summon', x: q.x, y: q.y });
  }
}

/**
 * Online: a player leaves the run (owner, 2026-12-29: online Survival; choice: no bot plays for them). Their cadet
 * powers down where it stands, and nobody can bring it back.
 */
export function leaveRun(w: World, p: Player): void {
  if (p.downed) {
    bleedOut(w, p);
    return;
  }
  if (p.dead) return;
  p.hp = 0;
  p.dead = true;
  p.deadT = 0;
  p.deathCause = 'leaving the run';
  p.deathKind = 'shutdown';
  p.kbLeft = 0;
  w.events.push({ e: 'playerDie', cause: p.deathCause, kind: 'shutdown', pid: p.id });
}

/**
 * Online: someone joins a run that is on, as one more cadet: beside a teammate who is up, with the upgrades and specials
 * of the weakest one up (choice: a base cadet would last no time against the robots by then), a moment of safety to
 * look around, and a full tank.
 */
export function joinRun(w: World): Player {
  const up = w.players.filter((p) => !p.dead);
  const power = (p: Player) => BASIC_UPGRADES.reduce((n, u) => n + (p.ups?.[u] ?? 0), 0);
  const like = up.length ? up.reduce((a, p) => (power(p) < power(a) ? p : a)) : w.player;
  const cx = Math.round(like.x);
  const cy = Math.round(like.y);
  const p = newPlayer(w.players.length, structuredClone(like.load), cx, cy, w.W);
  if (like.ups) p.ups = { ...like.ups };
  p.maxHp = like.maxHp;
  p.hp = like.maxHp;
  p.safeT = REVIVE_SAFE;
  const free = (x: number, y: number) => !playerBlocked(w, x, y, p) && !onHazard(w, x, y) && !w.players.some((q) => !q.dead && Math.round(q.x) === x && Math.round(q.y) === y);
  const spot = nearestCell(w, cx, cy, free) ?? nearestCell(w, cx, cy, (x, y) => !playerBlocked(w, x, y, p));
  if (spot) {
    p.x = spot[0];
    p.y = spot[1];
    p.lastCell = spot[1] * w.W + spot[0];
  }
  w.players.push(p);
  return p;
}
