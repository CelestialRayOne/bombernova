// Player controller: lane movement with corner sliding, ice momentum, conveyor belts, knockback, kick, abilities.
import { kickable, playerLayBomb, playerSpecial } from './bombs';
import { killPlayer } from './combat';
import { updateDowned } from './coop';
import { bombAt, isSoft, moveAxis, nearestCell, PLAYER_R, playerBlocked } from './physics';
import { SPECIAL_NUMBERS } from './progress';
import { DX, DY, type Dir, hasSpecial } from './types';
import type { Input, Player, World } from './world';

/** Corner sliding: how far (tiles, from the player's centre) a lane may be and still pull the player into it. */
const ASSIST = 0.8;
/** Ice glides round corners just like normal floor (owner: ice was too punishing). */
const ICE_ASSIST = ASSIST;
/**
 * Centre distance at which the cadet counts as off its own bomb: 70% of the 0.8-wide box outside the bomb's cell
 * (0.5 + 0.4 - 0.3 * 0.8).
 */
const LEAVE_BOMB = 0.66;

/** Toxic sludge slows the cadet by a third (owner). */
export const TOXIC_SLOW = 0.33;
/**
 * Holding the bomb button: the wait after the press before it starts laying more (owner: first one only). Owner:
 * 0.25 s, 0.01 s less per speed upgrade, so the next tile you walk onto always gets a bomb at any speed. It's also
 * capped at the time to walk 0.95 tiles (choice: covers pressing late, just before leaving the first tile).
 */
export function bombRepeat(speed: number): number {
  const lv = Math.max(0, Math.round((speed - 3) / 0.3));
  return Math.min(0.25 - 0.01 * lv, 0.95 / Math.max(0.1, speed));
}

/** Inside a brick, or one crumbling away (a cadet with Wall Passer walking through it). */
export function inBrick(w: World, p: Player): boolean {
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  return isSoft(w, x, y) || w.collapse.has(y * w.W + x);
}

/**
 * The cadet's box overlaps a brick (edges touching don't count): only a cadet that lost Wall Passer inside one, or
 * one a boss's crate landed on, ever does. (It used to test the cells next to the one it stands in whenever it was
 * the least bit off its middle, and snapped every cadet beside a brick back to it: running on the spot by walls.)
 */
export function overlapsBrick(w: World, p: Player): boolean {
  const e = 1e-3;
  for (let y = Math.round(p.y - PLAYER_R + e); y <= Math.round(p.y + PLAYER_R - e); y++) {
    for (let x = Math.round(p.x - PLAYER_R + e); x <= Math.round(p.x + PLAYER_R - e); x++) if (isSoft(w, x, y)) return true;
  }
  return false;
}

function speedNow(w: World, p: Player): number {
  let s = p.load.speed;
  // Wall Passer (owner, 2026-12-17): slower inside a brick, 25% of your speed up to 100% with its upgrades.
  if (hasSpecial(p.load, 'wallpass') && inBrick(w, p)) s *= SPECIAL_NUMBERS.wallpassSpeed(p.load.cat.move);
  const cell = Math.round(p.y) * w.W + Math.round(p.x);
  const toxic = w.hazards.toxic?.[cell] === 1 || w.hazards.puddles.some((pp) => pp.x === Math.round(p.x) && pp.y === Math.round(p.y));
  if (toxic) s *= 1 - TOXIC_SLOW; // owner: 33% slower in sludge
  // Battle curses (choice): half speed, or too fast to steer.
  if (p.curse === 'slow') s *= 0.5;
  else if (p.curse === 'fast') s *= 1.8;
  return s;
}

function reversed(i: Input): Input {
  return { ...i, dir: i.dir === null ? null : (((i.dir + 2) % 4) as Dir), ...(i.mx !== undefined ? { mx: -i.mx } : {}), ...(i.my !== undefined ? { my: -i.my } : {}) };
}

function beltAt(w: World, x: number, y: number): Dir | null {
  const belt = w.hazards.belt;
  if (!belt) return null;
  const d = belt.dirs[Math.round(y) * w.W + Math.round(x)] ?? -1;
  return d >= 0 ? (d as Dir) : null;
}

/** One cadet's step: `p` (the first cadet unless given) with its own input and loadout. */
export function updatePlayer(w: World, inputIn: Input, dt: number, p: Player = w.player): void {
  // Battle curse (choice): the controls are the wrong way round.
  const input = p.curse === 'reverse' ? reversed(inputIn) : inputIn;
  p.flash = Math.max(0, p.flash - dt);
  p.kickT = Math.max(0, p.kickT - dt);
  if (p.dead) {
    if (p.downed) updateDowned(w, p, dt);
    else p.deadT += dt;
    return;
  }
  if (p.safeT) p.safeT = Math.max(0, p.safeT - dt);
  if (p.won) {
    p.wonT += dt;
    return;
  }
  const blocked = (x: number, y: number) => playerBlocked(w, x, y, p);

  // Wall Passer (owner, 2026-12-17): always on. Into a brick and out again: the phasing sound. A cadet that loses it
  // inside one (a new movement special in Survival) is pushed to the nearest free tile.
  const inside = inBrick(w, p);
  if (inside !== !!p.phasing) {
    p.phasing = inside;
    w.events.push({ e: 'ghost', on: inside, pid: p.id });
  }
  if (!hasSpecial(p.load, 'wallpass') && overlapsBrick(w, p)) {
    const spot = nearestCell(w, Math.round(p.x), Math.round(p.y), (x, y) => !playerBlocked(w, x, y, p));
    if (spot) {
      p.x = spot[0];
      p.y = spot[1];
    }
  }

  // Knockback overrides input.
  if (p.kbLeft > 0 && p.kbDir !== null) {
    const step = Math.min(p.kbLeft, 9 * dt);
    const horiz = p.kbDir === 1 || p.kbDir === 3;
    const moved = moveAxis(p, horiz ? 'x' : 'y', (horiz ? DX[p.kbDir]! : DY[p.kbDir]!) * step, 0.3, blocked);
    p.kbLeft -= step;
    if (moved < step * 0.5) p.kbLeft = 0;
    p.moving = false;
  } else {
    movement(w, p, input, dt);
  }

  // Bombs. Holding the button keeps laying them as you go (owner): after the press, a 0.3 s wait, then a bomb on
  // every free cell at once. A held button never sets off the line bomb's double tap (that needs a second press).
  p.bombHoldT = Math.max(0, (p.bombHoldT ?? 0) - dt);
  // Battle curses (choice): no bombs at all, or a bomb dropped wherever it can be.
  if (p.curse === 'nobomb') {
    // nothing
  } else if (p.curse === 'drop' && !bombAt(w, Math.round(p.x), Math.round(p.y))) {
    playerLayBomb(w, p);
  } else if (input.bomb) {
    playerLayBomb(w, p);
    p.bombHoldT = bombRepeat(p.load.speed);
  } else if (input.bombHeld && p.bombHoldT <= 0 && !bombAt(w, Math.round(p.x), Math.round(p.y))) {
    playerLayBomb(w, p);
  }
  playerSpecial(w, input.specialDown, p);

  // Walk-through set: forget bombs we no longer overlap.
  for (const id of p.passBombs) {
    const b = w.bombs.find((x) => x.id === id);
    // You've left your bomb once 70% of you is off its cell (owner); from then on it blocks you like any bomb.
    if (!b || Math.abs(b.x - p.x) >= LEAVE_BOMB || Math.abs(b.y - p.y) >= LEAVE_BOMB) p.passBombs.delete(id);
  }

  // Footsteps and trail.
  const cell = Math.round(p.y) * w.W + Math.round(p.x);
  if (cell !== p.lastCell) {
    if (hasSpecial(p.load, 'slime')) {
      const lx = p.lastCell % w.W;
      const ly = (p.lastCell - lx) / w.W;
      const ex = w.hazards.slime.find((s) => s.x === lx && s.y === ly);
      if (ex) {
        ex.t = SPECIAL_NUMBERS.slimeLife;
        ex.lv = Math.max(ex.lv ?? 0, p.load.cat.move);
      } else w.hazards.slime.push({ x: lx, y: ly, t: SPECIAL_NUMBERS.slimeLife, lv: p.load.cat.move });
    }
    p.lastCell = cell;
  }
  if (p.moving) {
    p.anim += dt * (p.load.speed / 3);
    p.stepT += dt;
    // One step every 0.3 s at base speed (3 tiles/s), quicker as speed upgrades go up (owner).
    if (p.stepT > 0.9 / Math.max(1, speedNow(w, p))) {
      p.stepT = 0;
      w.events.push({ e: 'step' });
    }
  }

  // Regeneration.
  if (hasSpecial(p.load, 'regen') && p.hp < p.maxHp) {
    p.regenAcc += p.maxHp * SPECIAL_NUMBERS.regen(p.load.cat.util) * dt;
    if (p.regenAcc >= 1) {
      const n = Math.floor(p.regenAcc);
      p.regenAcc -= n;
      p.hp = Math.min(p.maxHp, p.hp + n);
    }
  }
}

/** A bomb in the next cell ahead that a kick would move, or one already sliding away (kick equipped, in line). */
function kickAhead(w: World, p: Player, d: Dir): boolean {
  if (!hasSpecial(p.load, 'kick')) return false;
  const horiz = d === 1 || d === 3;
  const lead = Math.round((horiz ? p.x : p.y) + (horiz ? DX[d]! : DY[d]!) * (PLAYER_R - 1e-3));
  const nx = horiz ? lead + DX[d]! : Math.round(p.x);
  const ny = horiz ? Math.round(p.y) : lead + DY[d]!;
  const b = bombAt(w, nx, ny);
  if (!b || p.passBombs.has(b.id)) return false;
  if (horiz ? Math.abs(p.y - b.y) > 0.5 : Math.abs(p.x - b.x) > 0.5) return false;
  // Following a bomb you just kicked: don't slip round it either.
  return b.kicked || kickable(w, b, d);
}

function tryKick(w: World, p: Player, d: Dir): boolean {
  if (!hasSpecial(p.load, 'kick')) return false;
  const horiz = d === 1 || d === 3;
  // The bomb in the cell the cadet is pressing into (just past its leading edge), roughly on the same lane.
  const lx = Math.round(p.x + DX[d]! * (PLAYER_R + 0.06));
  const ly = Math.round(p.y + DY[d]! * (PLAYER_R + 0.06));
  const b = bombAt(w, lx, ly);
  // Bombs riding a conveyor can be kicked too (owner); one already kicked is on its way.
  if (!b || b.kicked || p.passBombs.has(b.id)) return false;
  // Pressing into the bomb from anywhere along its side counts (owner: kick, don't glide round its corner).
  if (horiz ? Math.abs(p.y - b.y) > 0.5 : Math.abs(p.x - b.x) > 0.5) return false;
  // A bomb with a wall, brick, bomb or robot right behind it can't move: no kick at all (owner).
  if (!kickable(w, b, d)) return false;
  // A bomb riding a belt sits between cells: snap it to its cell first, or a sideways kick never lines up with the
  // grid again and slides through walls.
  b.x = Math.round(b.x);
  b.y = Math.round(b.y);
  b.slideDir = d;
  b.slideSpeed = SPECIAL_NUMBERS.kickSpeed;
  b.kicked = true;
  b.kickedBy = 'player';
  // Owner: a bomb you kicked deals less damage, upgrades bring it back up to 100% (applied when it goes off).
  b.kickedByPlayer = true;
  b.kickLv = p.load.cat.util;
  b.kickDir = d;
  b.kickSpeed = b.slideSpeed;
  p.kickT = 0.3;
  w.events.push({ e: 'kick', x: b.x, y: b.y });
  return true;
}

function movement(w: World, p: Player, input: Input, dt: number): void {
  const blocked = (x: number, y: number) => playerBlocked(w, x, y, p);
  const max = speedNow(w, p);
  const magnet = hasSpecial(p.load, 'magnet');
  const black = w.hazards.blackIce?.[Math.round(p.y) * w.W + Math.round(p.x)] === 1;
  // Black ice (owner): no control at all, you slide straight across. Magnet skates turn it into plain ice.
  if (black && !magnet && blackSlide(w, p, input, dt, max)) return;
  if (!black) p.blackDir = null;
  const ice = w.hazards.ice && (!magnet || black) ? w.hazards.ice : null;
  const dirIn = input.dir;
  p.moving = false;
  if (dirIn !== null) p.facing = dirIn;

  if (!ice) {
    const belt = beltAt(w, p.x, p.y);
    const bs = belt !== null ? w.hazards.belt!.speed : 0;
    let ix = input.mx ?? (dirIn !== null ? DX[dirIn]! : 0);
    let iy = input.my ?? (dirIn !== null ? DY[dirIn]! : 0);
    if (ix === 0 && iy === 0 && dirIn !== null) {
      ix = DX[dirIn]!;
      iy = DY[dirIn]!;
    }
    const x0 = p.x;
    const y0 = p.y;
    // Pressed straight against a kickable bomb: kick it rather than glide round its corner (owner).
    if (dirIn !== null && (ix === 0 || iy === 0) && tryKick(w, p, dirIn)) {
      p.moving = false;
      p.vel = 0;
      return;
    }
    if (ix !== 0 || iy !== 0) {
      // Free 8-way movement; diagonals are normalised. Belts speed you up along them, slow you against them.
      const len = Math.hypot(ix, iy);
      const ux = ix / len;
      const uy = iy / len;
      let s = max;
      if (belt !== null) {
        const proj = ux * DX[belt]! + uy * DY[belt]!;
        if (proj > 0.5) s += bs * proj;
        else if (proj < -0.5) s = Math.max(max * 0.35, max - bs * 0.8);
      }
      const d = s * dt;
      if (ix !== 0 && iy !== 0) {
        const a = moveAxis(p, 'x', ux * d, ASSIST, blocked, Math.sign(iy));
        const b = moveAxis(p, 'y', uy * d, ASSIST, blocked, Math.sign(ix));
        // One axis is walled off: the whole step goes to the other (sliding along a wall at full speed).
        const left = d - a - b;
        if (left > 1e-4) {
          if (a < d * 0.35) moveAxis(p, 'y', Math.sign(iy) * left, ASSIST, blocked, Math.sign(ix));
          else if (b < d * 0.35) moveAxis(p, 'x', Math.sign(ix) * left, ASSIST, blocked, Math.sign(iy));
        }
      } else {
        // Heading for a kickable bomb: no corner glide round it, so the kick happens on contact (owner).
        const a = dirIn !== null && kickAhead(w, p, dirIn) ? 0 : ASSIST;
        if (ix !== 0) moveAxis(p, 'x', ix * d, a, blocked);
        else moveAxis(p, 'y', iy * d, a, blocked);
      }
      const mx = p.x - x0;
      const my = p.y - y0;
      p.moving = Math.abs(mx) + Math.abs(my) > 1e-4;
      if (p.moving) {
        // Face the way you actually travel (diagonals read as side-on).
        p.facing = Math.abs(mx) >= Math.abs(my) * 0.8 ? (mx > 0 ? 1 : 3) : (my > 0 ? 2 : 0);
      }
      p.moveDir = p.facing;
      p.mvx = mx / dt;
      p.mvy = my / dt;
      if (!p.moving && dirIn !== null) tryKick(w, p, dirIn);
    } else {
      p.mvx = 0;
      p.mvy = 0;
      // Standing still on a belt carries you (owner).
      if (belt !== null) moveAxis(p, belt === 1 || belt === 3 ? 'x' : 'y', (DX[belt]! + DY[belt]!) * bs * dt, ASSIST, blocked);
    }
    p.vel = p.moving ? max : 0;
    return;
  }

  // Ice: momentum in any direction, diagonals included (owner). Velocity is a 2D vector that eases towards the held
  // direction and slowly bleeds off when nothing is held; hitting a wall kills that axis's speed.
  let ix = input.mx ?? (dirIn !== null ? DX[dirIn]! : 0);
  let iy = input.my ?? (dirIn !== null ? DY[dirIn]! : 0);
  if (ix === 0 && iy === 0 && dirIn !== null) {
    ix = DX[dirIn]!;
    iy = DY[dirIn]!;
  }
  let vx = p.mvx;
  let vy = p.mvy;
  if (ix !== 0 || iy !== 0) {
    const len = Math.hypot(ix, iy);
    const dx = (ix / len) * max - vx;
    const dy = (iy / len) * max - vy;
    const dl = Math.hypot(dx, dy);
    const stepV = ice.accel * dt;
    if (dl <= stepV) {
      vx += dx;
      vy += dy;
    } else {
      vx += (dx / dl) * stepV;
      vy += (dy / dl) * stepV;
    }
  } else {
    const sp = Math.hypot(vx, vy);
    const k = sp > 0 ? Math.max(0, sp - ice.decel * dt) / sp : 0;
    vx *= k;
    vy *= k;
  }
  const x0 = p.x;
  const y0 = p.y;
  if (Math.abs(vx) > 1e-4) moveAxis(p, 'x', vx * dt, ICE_ASSIST, blocked, Math.sign(iy));
  if (Math.abs(vy) > 1e-4) moveAxis(p, 'y', vy * dt, ICE_ASSIST, blocked, Math.sign(ix));
  const mx = p.x - x0;
  const my = p.y - y0;
  // Keep the momentum that actually happened (a wall stops that axis).
  p.mvx = Math.abs(mx) < Math.abs(vx * dt) * 0.3 ? 0 : vx;
  p.mvy = Math.abs(my) < Math.abs(vy * dt) * 0.3 ? 0 : vy;
  p.vel = Math.hypot(p.mvx, p.mvy);
  p.moving = Math.abs(mx) + Math.abs(my) > 1e-4;
  if (p.moving) p.facing = Math.abs(mx) >= Math.abs(my) * 0.8 ? (mx > 0 ? 1 : 3) : (my > 0 ? 2 : 0);
  p.moveDir = p.facing;
  if (!p.moving && dirIn !== null) tryKick(w, p, dirIn);
}

/** Speed on black ice: at least this fast (tiles/s), so a patch always carries you across. */
export const BLACK_ICE_SPEED = 4;

/**
 * Sliding on black ice: once you're on it you keep going the way you came, input ignored, until you're off it or
 * something stops you (then you choose a new way). Returns false when standing still with nothing pressed.
 */
function blackSlide(w: World, p: Player, input: Input, dt: number, max: number): boolean {
  const blocked = (x: number, y: number) => playerBlocked(w, x, y, p);
  if (p.blackDir === undefined || p.blackDir === null) {
    const sp = Math.hypot(p.mvx, p.mvy);
    if (sp > 0.3) p.blackDir = Math.abs(p.mvx) >= Math.abs(p.mvy) ? (p.mvx > 0 ? 1 : 3) : (p.mvy > 0 ? 2 : 0);
    else if (input.dir !== null) p.blackDir = input.dir;
    else {
      p.moving = false;
      return false;
    }
  }
  const d = p.blackDir;
  const horiz = d === 1 || d === 3;
  const s = Math.max(max, BLACK_ICE_SPEED);
  // Drift onto the middle of the lane, so the slide runs clean.
  const perp = horiz ? Math.round(p.y) - p.y : Math.round(p.x) - p.x;
  if (Math.abs(perp) > 1e-3) moveAxis(p, horiz ? 'y' : 'x', Math.sign(perp) * Math.min(Math.abs(perp), 4 * dt), 0, blocked);
  const moved = moveAxis(p, horiz ? 'x' : 'y', (horiz ? DX[d]! : DY[d]!) * s * dt, 0.3, blocked);
  p.facing = d;
  p.moveDir = d;
  if (Math.abs(moved) < s * dt * 0.3) {
    // Stopped against something: control comes back.
    p.blackDir = null;
    p.mvx = 0;
    p.mvy = 0;
    p.vel = 0;
    p.moving = false;
    return true;
  }
  p.mvx = horiz ? DX[d]! * s : 0;
  p.mvy = horiz ? 0 : DY[d]! * s;
  p.vel = s;
  p.moving = true;
  return true;
}

/** Quantum wall reappearing on a cadet (owner: instant death). */
export function crushCheck(w: World, x: number, y: number): void {
  for (const p of w.players) {
    if (p.dead) continue;
    if (Math.abs(p.x - x) < 0.6 && Math.abs(p.y - y) < 0.6) killPlayer(w, 'a quantum wall', undefined, p);
  }
}
