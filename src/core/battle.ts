// Battle (owner, 2026-12-15/16): up to 8 cadets on a one-screen arena, 31 x 17 with the edge walls, no robots. No
// upgrades: everyone starts the same, power-ups are found in bricks, and anything that hurts kills (no HP). The last
// cadet standing, or the last team, wins the round; first to N rounds wins the match. Sudden death (when on): from
// 3:00 steel drops from the edge inwards. The level type's hazards stay at their simplest (Classic) or grow over the
// round (Escalating: escalate.ts).
import { flameAt } from './bombs';
import { killPlayer, powerCells, spawnPickup } from './combat';
import { escalate, hazardStart, HARDEST_LEVEL, setHazardLevel } from './escalate';
import { generate, newPlayer } from './gen';
import { initHazards } from './hazards';
import { levelInfo, typeIntensity } from './levels';
import { BATTLE_COLS, BATTLE_PEAK, type BotLevel, SUDDEN_DEATH_AT } from './modes';
import { battleLoadout, POWER_HIDDEN, SCATTER_FLIGHT } from './powers';
import { bombAt } from './physics';
import { computeField } from './robots';
import { Rng } from './rng';
import { type LevelType, Tile } from './types';
import type { BattleState, Player, World } from './world';

/** A round ends this long after only one side is left (a last cadet may still go down: then it's a draw). */
export const ROUND_END_DELAY = 1.5;
/**
 * Sudden death (choice): a block every 0.15 s, each shown on the floor 0.75 s before it lands, ring after ring from the
 * edge until the whole arena is steel, so a round always ends (in about a minute).
 */
export const SD_INTERVAL = 0.15;
export const SD_WARN = 0.75;
export const SD_RINGS = 99;
/** Bricks in a Battle arena (choice: a little busier than the campaign, as in the classic). */
export const BATTLE_BRICKS = 0.72;

export interface BattleSeat {
  /** A computer player and how good it is; null for a person. */
  bot: BotLevel | null;
  /** 0..3 when teams are on. */
  team: number;
}

export interface BattleSpec {
  type: LevelType;
  escalating: boolean;
  /** Share of bricks with a power-up, and the chance one is special (the setup's two sliders). */
  powerups: number;
  specials: number;
  suddenDeath: boolean;
  teams: boolean;
  seats: BattleSeat[];
  seed: number;
}

/**
 * Where cadets start (choice): the four corners first, then the middle of each edge, so two players start as far
 * apart as they can and eight fill the edges evenly.
 */
export function battleSpawns(W: number, H: number): [number, number][] {
  const mx = (W - 1) / 2;
  const my = (H - 1) / 2;
  return [[1, 1], [W - 2, H - 2], [W - 2, 1], [1, H - 2], [mx, 1], [mx, H - 2], [1, my], [W - 2, my]];
}

/**
 * What else must not be by a start (choice, 2026-12-17): a laser beam running through one of its cells goes, all of it
 * (its emitters become steel: half a beam that stops hurting near a start but still shows would lie), and a teleport
 * pad on or beside one moves to open floor away from every start (a cadet on one is sent off the moment the round
 * starts).
 */
function clearStarts(w: World, cells: ReadonlySet<number>, used: readonly (readonly [number, number])[], rng: Rng): void {
  const W = w.W;
  const hz = w.hazards;
  const keep: World['hazards']['beams'] = [];
  const gone: World['hazards']['beams'] = [];
  for (const b of hz.beams) {
    const horiz = b.y0 === b.y1;
    const run: number[] = [];
    const n = horiz ? Math.abs(b.x1 - b.x0) : Math.abs(b.y1 - b.y0);
    for (let k = 1; k < n; k++) run.push(horiz ? b.y0 * W + Math.min(b.x0, b.x1) + k : (Math.min(b.y0, b.y1) + k) * W + b.x0);
    if (!run.some((i) => cells.has(i))) {
      keep.push(b);
      continue;
    }
    gone.push(b);
    for (const i of run) if (hz.beamCells) hz.beamCells[i] = 0;
  }
  // Its emitters become steel, but one a beam that stays shares.
  const shared = new Set(keep.flatMap((b) => [b.y0 * W + b.x0, b.y1 * W + b.x1]));
  for (const b of gone) for (const i of [b.y0 * W + b.x0, b.y1 * W + b.x1]) if (!shared.has(i)) w.tiles[i] = Tile.Hard;
  hz.beams = keep;
  const far = (x: number, y: number) => used.every(([sx, sy]) => Math.abs(x - sx) + Math.abs(y - sy) > 3);
  const free = (x: number, y: number) => {
    const i = y * W + x;
    return w.tiles[i] === Tile.Floor && !hz.toxic?.[i] && !hz.beamCells?.[i] && (hz.belt?.dirs[i] ?? -1) < 0 &&
      !hz.pads.some((p) => p.x === x && p.y === y) && !hz.trains?.tracks.some((t) => t.row === y);
  };
  for (const pd of hz.pads) {
    if (used.every(([sx, sy]) => Math.abs(pd.x - sx) + Math.abs(pd.y - sy) > 1) && !cells.has(pd.y * W + pd.x)) continue;
    const spots: [number, number][] = [];
    for (let y = 1; y < w.H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (!free(x, y) || !far(x, y)) continue;
        // Room to step off, and not right by another pad.
        if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => free(x + dx!, y + dy!))) continue;
        if (hz.pads.some((q) => q !== pd && Math.abs(q.x - x) + Math.abs(q.y - y) <= 3)) continue;
        spots.push([x, y]);
      }
    }
    if (!spots.length) continue;
    [pd.x, pd.y] = rng.pick(spots);
  }
}

/** Which side a cadet is on: its team, or itself when every cadet fights for itself. */
export function sideOf(w: World, p: Player): number {
  return w.battle?.teams && p.team > 0 ? p.team : 100 + p.id;
}

/** The cells sudden death fills, outermost ring first, each ring clockwise from the top left. */
function spiral(W: number, H: number, rings: number): number[] {
  const out: number[] = [];
  for (let r = 0; r < rings; r++) {
    const x0 = 1 + r;
    const y0 = 1 + r;
    const x1 = W - 2 - r;
    const y1 = H - 2 - r;
    if (x0 > x1 || y0 > y1) break;
    for (let x = x0; x <= x1; x++) out.push(y0 * W + x);
    for (let y = y0 + 1; y <= y1; y++) out.push(y * W + x1);
    if (y1 > y0) for (let x = x1 - 1; x >= x0; x--) out.push(y1 * W + x);
    if (x1 > x0) for (let y = y1 - 1; y > y0; y--) out.push(y * W + x0);
  }
  return out;
}

/** A Battle round's arena and cadets. */
export function createBattle(spec: BattleSpec): World {
  const type = spec.type;
  // The type's simplest layout (choice: no gates across a battle arena), Classic and Escalating alike; water's has air
  // bubbles (hazardStart). No sealed room either (LevelInfo.arena).
  const layout = type === 'regular' ? 1 : hazardStart(type);
  const base = levelInfo(layout);
  const w = generate({
    ...base, level: layout, type, width: BATTLE_COLS, robots: 0, boss: null, bossIndex: 0, newRobot: null, reward: null,
    introducesType: false, brickDensity: BATTLE_BRICKS, seed: spec.seed, intensity: typeIntensity(layout, type), arena: true,
  }, battleLoadout());
  initHazards(w);
  w.mode = 'battle';
  w.robots = [];
  w.boss = null;
  w.hidden.fill(0);
  // No portal in Battle.
  w.portal = { x: 0, y: 0, revealed: false, open: false };
  const W = w.W;
  const H = w.H;
  const spawns = battleSpawns(W, H);
  const rng = new Rng(spec.seed ^ 0x5eed);
  // Every start spot and the two cells beside it are clear floor, with nothing deadly on them.
  const used = spawns.slice(0, Math.max(2, spec.seats.length));
  const startCells = new Set<number>();
  for (const [sx, sy] of used) {
    const toward = (v: number, max: number) => (v <= 1 ? 1 : v >= max - 2 ? -1 : 1);
    const dx = toward(sx, W);
    const dy = toward(sy, H);
    for (const [cx, cy] of [[sx, sy], [sx + dx, sy], [sx, sy + dy], [sx + 2 * dx, sy], [sx, sy + 2 * dy]] as const) {
      if (cx < 1 || cy < 1 || cx > W - 2 || cy > H - 2) continue;
      const i = cy * W + cx;
      startCells.add(i);
      const near = Math.abs(cx - sx) + Math.abs(cy - sy) <= 1;
      if (w.tiles[i] === Tile.Soft || (near && (w.tiles[i] === Tile.Hard || w.tiles[i] === Tile.Quantum))) w.tiles[i] = Tile.Floor;
      if (near) {
        if (w.hazards.toxic) w.hazards.toxic[i] = 0;
        w.qSolid[i] = 0;
      }
    }
  }
  clearStarts(w, startCells, used, new Rng(spec.seed ^ 0x5a7));
  // Power-ups in the bricks (owner: the setup's share); what each one is, special or not, is settled as its brick
  // breaks (battlePower: specials only after the first 30% of the bricks, each one once).
  let bricks = 0;
  for (let i = 0; i < W * H; i++) {
    if (w.tiles[i] !== Tile.Soft) continue;
    bricks++;
    if (rng.chance(spec.powerups)) w.hidden[i] = POWER_HIDDEN;
  }
  // The cadets.
  const load = battleLoadout;
  w.player.load = load();
  w.load = w.player.load;
  w.players.length = 0;
  spec.seats.forEach((s, id) => {
    const [x, y] = spawns[id]!;
    const p = id === 0 ? w.player : newPlayer(id, load(), x, y, W);
    p.x = x;
    p.y = y;
    p.lastCell = y * W + x;
    p.hp = p.maxHp = 1;
    p.team = spec.teams ? s.team + 1 : 0;
    p.facing = x > W / 2 ? 3 : 1;
    if (s.bot) p.bot = { level: s.bot, think: 0.3 + id * 0.05, path: [], goal: 'idle', layAtEnd: false, fled: false };
    w.players.push(p);
  });
  const st: BattleState = {
    teams: spec.teams, sdAt: spec.suddenDeath ? SUDDEN_DEATH_AT : Infinity, spiral: spiral(W, H, SD_RINGS), sdNext: 0, falling: [],
    peak: spec.escalating && type !== 'regular' ? BATTLE_PEAK : Infinity, hazardFrom: layout, hazardTo: HARDEST_LEVEL, overT: 0,
    bricks, specialChance: spec.specials, specialsOut: [], scatter: [],
  };
  w.battle = st;
  setHazardLevel(w, layout);
  computeField(w, w.field, false);
  computeField(w, w.fieldGhost, true);
  return w;
}

/** The round's clock: hazards grow (Escalating), the walls close in (sudden death), and the round ends. */
export function updateBattle(w: World, dt: number): void {
  const b = w.battle;
  if (!b) return;
  if (Number.isFinite(b.peak)) escalate(w, b.hazardFrom, w.time / b.peak);
  if (w.time >= b.sdAt) closeIn(w, b, dt);
  for (const s of b.scatter) {
    s.t -= dt;
    if (s.t <= 0) scatter(w, s);
  }
  b.scatter = b.scatter.filter((s) => s.t > 0);
  if (b.winner !== undefined) return;
  const sides = new Set(w.players.filter((p) => !p.dead).map((p) => sideOf(w, p)));
  if (sides.size > 1) {
    b.overT = 0;
    return;
  }
  b.overT += dt;
  if (b.overT < ROUND_END_DELAY) return;
  b.winner = sides.size === 1 ? [...sides][0]! : null;
  w.events.push({ e: 'roundOver', winner: b.winner });
  w.status = 'won';
}

/**
 * A downed cadet's power-ups fly out over the arena (owner, 2026-12-17, as in Atomic Bomberman): each to an open cell
 * picked at random (choice: floor with no bomb, power-up, cadet, flame, falling steel or deadly floor on it, nor a
 * power-up riding a belt into it: owner, 2026-12-18, power-ups never overlap).
 */
function scatter(w: World, s: BattleState['scatter'][number]): void {
  const b = w.battle!;
  const falling = new Set(b.falling.map((f) => f.i));
  const taken = powerCells(w);
  const cells: number[] = [];
  for (let i = 0; i < w.W * w.H; i++) {
    const x = i % w.W;
    const y = (i - x) / w.W;
    if (w.tiles[i] !== Tile.Floor || w.collapse.has(i) || falling.has(i) || w.hazards.toxic?.[i] || w.hazards.beamCells?.[i]) continue;
    if (bombAt(w, x, y) || flameAt(w, x, y) || taken.has(i)) continue;
    if (w.players.some((p) => !p.dead && Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1)) continue;
    cells.push(i);
  }
  w.rng.shuffle(cells);
  s.powers.forEach((power, k) => {
    const i = cells[k];
    if (i === undefined) return;
    const pk = spawnPickup(w, 'power', i % w.W, Math.floor(i / w.W), 0);
    pk.power = power;
    pk.fromX = s.x;
    pk.fromY = s.y;
    pk.flight = SCATTER_FLIGHT;
  });
  if (s.powers.length) w.events.push({ e: 'powerScatter', x: s.x, y: s.y, n: Math.min(s.powers.length, cells.length) });
}

function closeIn(w: World, b: BattleState, dt: number): void {
  for (const f of b.falling) f.t -= dt;
  for (const f of b.falling) if (f.t <= 0) land(w, f.i);
  b.falling = b.falling.filter((f) => f.t > 0);
  b.sdNext -= dt;
  while (b.sdNext <= 0 && b.spiral.length) {
    const i = b.spiral.shift()!;
    if (w.tiles[i] === Tile.Hard || w.tiles[i] === Tile.Border || w.tiles[i] === Tile.Emitter) continue;
    b.sdNext += SD_INTERVAL;
    b.falling.push({ i, t: SD_WARN });
    w.events.push({ e: 'wallWarn', x: i % w.W, y: Math.floor(i / w.W) });
  }
}

/** A block lands: steel there for good, and whatever was on the cell is crushed. */
function land(w: World, i: number): void {
  const x = i % w.W;
  const y = Math.floor(i / w.W);
  w.tiles[i] = Tile.Hard;
  w.hidden[i] = 0;
  w.qSolid[i] = 0;
  if (w.hazards.quantum) w.hazards.quantum.group[i] = -1;
  if (w.hazards.toxic) w.hazards.toxic[i] = 0;
  w.collapse.delete(i);
  w.bombs = w.bombs.filter((bm) => {
    if (Math.round(bm.x) !== x || Math.round(bm.y) !== y) return true;
    for (const p of w.players) p.passBombs.delete(bm.id);
    return false;
  });
  w.pickups = w.pickups.filter((pk) => Math.round(pk.x) !== x || Math.round(pk.y) !== y);
  for (const p of w.players) if (!p.dead && Math.abs(p.x - x) < 0.75 && Math.abs(p.y - y) < 0.75) killPlayer(w, 'the closing walls', 'kinetic', p);
  w.events.push({ e: 'wallDrop', x, y });
}
