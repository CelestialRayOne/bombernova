// Player controller: lane movement with corner sliding, ice momentum, conveyor belts, knockback, kick, abilities.
import { kickable, playerLayBomb, playerSpecial } from './bombs';
import { killPlayer } from './combat';
import { updateDowned } from './coop';
import { bombAt, isSoft, moveAxis, nearestCell, PLAYER_R, playerBlocked } from './physics';
import { SPECIAL_NUMBERS } from './progress';
import { DX, DY, type Dir, hasSpecial, specialLv } from './types';
import type { Bomb, Input, Player, World } from './world';

/** Corner sliding: how far (tiles, from the player's centre) a lane may be and still pull the player into it. */
const ASSIST = 0.8;
/** Ice glides round corners just like normal floor (owner: ice was too punishing). */
const ICE_ASSIST = ASSIST;
/**
 * Centre distance at which the cadet counts as off its own bomb and can't walk back over it: 70% of the 0.8-wide box
 * outside the bomb's cell (0.5 + 0.4 - 0.3 * 0.8). With Kick it can kick it long before that (KICK_OWN).
 */
const LEAVE_BOMB = 0.66;
/**
 * Kicking (owner, 2026-12-18: as smooth as Atomic Bomberman's, paramount). A bomb up to half a tile off the cadet's
 * line counts as in front of it, the lane it is mostly in, as Atomic Bomberman goes round corners: pressing towards
 * it kicks it the moment the cadet touches it (corner sliding doesn't take it round), and the cadet steps onto the
 * bomb's line and carries on behind it, never stopping.
 */
export const KICK_REACH = 0.5;
/**
 * Your own bomb (or one laid where you stood): kickable once your middle is more than this far off its middle (out
 * of its tile) and you press back towards it (owner, 2026-12-18: sooner than the 70% off its cell, 0.66, that lets
 * you walk back over it; 0.3 was too soon, 0.5). A bomb is laid on the tile your middle is in, never more than half a
 * tile off it, so one you lay while walking (holding the button lays one on every tile) is never kicked by walking
 * on: you have to have left its tile and come back. Bots walk back over theirs instead (choice: their escapes count
 * on it staying where it is).
 */
export const KICK_OWN = 0.5;
/** How fast a kick puts the cadet onto the bomb's line (tiles/s): a quick step across, not a jump. */
export const KICK_SNAP = 10;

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

/** Is (x, y) in a trench that hasn't closed yet? */
export function inTrench(w: World, x: number, y: number): boolean {
  const t = w.hazards.trench;
  return !!t && (t[Math.round(y) * w.W + Math.round(x)] ?? 0) > 0;
}

function speedNow(w: World, p: Player): number {
  let s = p.load.speed;
  // Wall Passer (owner, 2026-12-17): slower inside a brick, 25% of your speed up to 100% with its upgrades.
  if (hasSpecial(p.load, 'wallpass') && inBrick(w, p)) s *= SPECIAL_NUMBERS.wallpassSpeed(specialLv(p.load, 'wallpass'));
  const cell = Math.round(p.y) * w.W + Math.round(p.x);
  const toxic = w.hazards.toxic?.[cell] === 1 || w.hazards.puddles.some((pp) => pp.x === Math.round(p.x) && pp.y === Math.round(p.y));
  if (toxic) s *= 1 - TOXIC_SLOW; // owner: 33% slower in sludge
  // The Sludge Titan's goo (owner, 2026-12-18): 80% slower for 3 s.
  if ((p.slowT ?? 0) > 0) s *= 1 - (p.slowK ?? 0);
  // In a Nano Hive's trench (owner, 2026-12-18): stuck until it closes.
  if (inTrench(w, p.x, p.y)) return 0;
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
  if (p.slowT !== undefined) {
    p.slowT -= dt;
    if (p.slowT <= 0) {
      delete p.slowT;
      delete p.slowK;
    }
  }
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

  // A Nano Hive's trench (owner, 2026-12-19): stepping into one, you fall in, right into the middle of its cell, and
  // stay down there until it closes, when you climb back out.
  if (inTrench(w, p.x, p.y)) {
    if (p.fallen === undefined) w.events.push({ e: 'bossFx', what: 'fall', x: Math.round(p.x), y: Math.round(p.y) });
    p.x = Math.round(p.x);
    p.y = Math.round(p.y);
    p.fallen = (p.fallen ?? 0) + dt;
    p.kbLeft = 0;
    p.vel = 0;
    p.mvx = 0;
    p.mvy = 0;
    return;
  }
  if (p.fallen !== undefined) {
    delete p.fallen;
    w.events.push({ e: 'bossFx', what: 'climb', x: p.x, y: p.y });
  }

  // Wall Passer (owner, 2026-12-17): always on. Into a brick and out again: the phasing sound. A cadet that loses it
  // inside one (a new movement special in Survival) is pushed to the nearest free tile. Only with Wall Passer (owner,
  // 2026-12-18: walking into a brick's cell as it crumbled away played its sound and look without it).
  const inside = hasSpecial(p.load, 'wallpass') && inBrick(w, p);
  if (inside !== !!p.phasing) {
    p.phasing = inside;
    w.events.push({ e: 'ghost', on: inside, pid: p.id });
  }
  if (!p.pulled && !hasSpecial(p.load, 'wallpass') && overlapsBrick(w, p)) {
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
    const moved = moveAxis(p, horiz ? 'x' : 'y', (horiz ? DX[p.kbDir]! : DY[p.kbDir]!) * step, 0.3, p.pulled ? () => false : blocked);
    p.kbLeft -= step;
    if (moved < step * 0.5) p.kbLeft = 0;
    p.moving = false;
  } else {
    p.pulled = false;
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
    // A direction held as you press: no line bomb (owner, 2026-12-18).
    playerLayBomb(w, p, input.dir !== null || !!input.mx || !!input.my);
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
        ex.lv = Math.max(ex.lv ?? 0, specialLv(p.load, 'slime'));
      } else w.hazards.slime.push({ x: lx, y: ly, t: SPECIAL_NUMBERS.slimeLife, lv: specialLv(p.load, 'slime') });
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
    p.regenAcc += p.maxHp * SPECIAL_NUMBERS.regen(specialLv(p.load, 'regen')) * dt;
    if (p.regenAcc >= 1) {
      const n = Math.floor(p.regenAcc);
      p.regenAcc -= n;
      p.hp = Math.min(p.maxHp, p.hp + n);
    }
  }
}

/**
 * The bomb a cadet pressing `d` kicks (owner, 2026-12-18): in the cell ahead, up to KICK_REACH off its line, with
 * room to go, the cadet's leading edge within `touch` of its cell (1: anywhere in the next cell, to aim at); or one
 * it is still partly on (its own, just laid) once it is KICK_OWN off its middle. Null without Kick.
 */
function kickTarget(w: World, p: Player, d: Dir, touch: number): Bomb | null {
  if (!hasSpecial(p.load, 'kick')) return null;
  const horiz = d === 1 || d === 3;
  const s = horiz ? DX[d]! : DY[d]!;
  let best: Bomb | null = null;
  let near = Infinity;
  for (const b of w.bombs) {
    // One already kicked is on its way.
    if (b.kicked) continue;
    // Its cell (one riding a belt is between cells: owner, those can be kicked too).
    const bx = Math.round(b.x);
    const by = Math.round(b.y);
    if (Math.abs(horiz ? by - p.y : bx - p.x) > KICK_REACH + 1e-9) continue;
    const ahead = (horiz ? bx - p.x : by - p.y) * s;
    if (ahead <= 0) continue;
    if (p.passBombs.has(b.id)) {
      // Strictly more: laid at the very edge of its tile (half a tile ahead), it still isn't kicked walking on.
      if (p.bot || ahead <= KICK_OWN + 1e-6) continue;
    } else if (ahead - 0.5 - PLAYER_R > touch) continue;
    // A bomb with a wall, brick, bomb or robot right behind it can't move: no kick at all (owner).
    if (ahead < near && kickable(w, b, d)) {
      best = b;
      near = ahead;
    }
  }
  return best;
}

/** Heading for a bomb it would kick, or one it just kicked: corner sliding mustn't take it round (owner). */
function aimsAt(w: World, p: Player, d: Dir): boolean {
  if (!hasSpecial(p.load, 'kick')) return false;
  if (kickTarget(w, p, d, 1 - 1e-6)) return true;
  const horiz = d === 1 || d === 3;
  return w.bombs.some((b) => b.kicked && b.slideDir === d && Math.abs(horiz ? b.y - p.y : b.x - p.x) <= KICK_REACH + 1e-9 &&
    (horiz ? (b.x - p.x) * DX[d]! : (b.y - p.y) * DY[d]!) > 0 && (horiz ? (b.x - p.x) * DX[d]! : (b.y - p.y) * DY[d]!) < 2);
}

function kick(w: World, p: Player, b: Bomb, d: Dir): void {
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
  b.kickLv = specialLv(p.load, 'kick');
  b.kickDir = d;
  b.kickSpeed = b.slideSpeed;
  p.kickT = 0.3;
  w.events.push({ e: 'kick', x: b.x, y: b.y });
  // Onto the bomb's line (owner, 2026-12-18): it steps across while the bomb goes.
  const horiz = d === 1 || d === 3;
  if (Math.abs(horiz ? b.y - p.y : b.x - p.x) > 1e-6) p.kickLane = { axis: horiz ? 'y' : 'x', to: horiz ? b.y : b.x };
  else delete p.kickLane;
}

/**
 * A kicked bomb on its way, the cadet behind it on its line and too far back to reach it in this step: it is only
 * ever getting further away (unless it stops, and then it is still out of reach), so the cell it is leaving doesn't
 * hold the cadet up (owner, 2026-12-18: you carry on behind a bomb you kick; it stopped you for 4 steps).
 */
function runsAhead(b: Bomb, p: Player, step: number): boolean {
  if (!b.kicked || b.slideDir === null) return false;
  const d = b.slideDir;
  const horiz = d === 1 || d === 3;
  if (Math.abs(horiz ? b.y - p.y : b.x - p.x) > KICK_REACH + 1e-6) return false;
  return (horiz ? (b.x - p.x) * DX[d]! : (b.y - p.y) * DY[d]!) >= 2 * PLAYER_R + step;
}

/** The step across onto a kicked bomb's line, KICK_SNAP fast: over once it is there, or if something is in the way. */
function laneStep(p: Player, dt: number, blocked: (x: number, y: number) => boolean): void {
  const l = p.kickLane;
  if (!l) return;
  const off = l.to - (l.axis === 'x' ? p.x : p.y);
  const want = Math.min(Math.abs(off), KICK_SNAP * dt);
  const got = want > 1e-9 ? moveAxis(p, l.axis, Math.sign(off) * want, 0, blocked) : 0;
  if (Math.abs(off) - got < 1e-6 || got < want * 0.5) delete p.kickLane;
  // On ice too: no sliding off the line.
  if (l.axis === 'x') p.mvx = 0;
  else p.mvy = 0;
}

/** The way a press kicks: the direction pressed (a diagonal: the key pressed last, a D-pad's sideways one). */
function kickDir(dir: Dir | null, ix: number, iy: number): Dir | null {
  if (dir === null) return null;
  return (dir === 1 || dir === 3 ? Math.sign(ix) === DX[dir] : Math.sign(iy) === DY[dir]) ? dir : null;
}

function movement(w: World, p: Player, input: Input, dt: number): void {
  const max = speedNow(w, p);
  // A bomb kicked on ahead of you along your line doesn't hold you up (owner, 2026-12-18).
  const reach = (max + (w.hazards.belt?.speed ?? 0)) * dt;
  const blocked = (x: number, y: number) => playerBlocked(w, x, y, p, (b) => runsAhead(b, p, reach));
  const magnet = hasSpecial(p.load, 'magnet');
  const black = w.hazards.blackIce?.[Math.round(p.y) * w.W + Math.round(p.x)] === 1;
  // Black ice (owner): no control at all, you slide straight across. Magnet skates turn it into plain ice.
  if (black && !magnet && blackSlide(w, p, input, dt, max)) return;
  if (!black) p.blackDir = null;
  const ice = w.hazards.ice && (!magnet || black) ? w.hazards.ice : null;
  const dirIn = input.dir;
  p.moving = false;
  if (dirIn !== null) p.facing = dirIn;
  let ix = input.mx ?? (dirIn !== null ? DX[dirIn]! : 0);
  let iy = input.my ?? (dirIn !== null ? DY[dirIn]! : 0);
  if (ix === 0 && iy === 0 && dirIn !== null) {
    ix = DX[dirIn]!;
    iy = DY[dirIn]!;
  }
  const kd = kickDir(dirIn, ix, iy);

  if (!ice) {
    const belt = beltAt(w, p.x, p.y);
    const bs = belt !== null ? w.hazards.belt!.speed : 0;
    const len = Math.hypot(ix, iy);
    let s = max;
    if (belt !== null && len > 0) {
      // Belts speed you up along them, slow you against them.
      const proj = (ix / len) * DX[belt]! + (iy / len) * DY[belt]!;
      if (proj > 0.5) s += bs * proj;
      else if (proj < -0.5) s = Math.max(max * 0.35, max - bs * 0.8);
    }
    const d = s * dt;
    // Kick (owner, 2026-12-18): the bomb you walk into goes the moment you touch it, and you carry on behind it.
    if (kd !== null) {
      const along = (Math.abs(kd === 1 || kd === 3 ? ix : iy) / (len || 1)) * d;
      const b = kickTarget(w, p, kd, along + 1e-6);
      if (b) kick(w, p, b, kd);
    }
    laneStep(p, dt, blocked);
    // Still stepping across onto a kicked bomb's line: the press across waits for it.
    if (p.kickLane) {
      if (p.kickLane.axis === 'x') ix = 0;
      else iy = 0;
    }
    const x0 = p.x;
    const y0 = p.y;
    if (ix !== 0 || iy !== 0) {
      // Free 8-way movement; diagonals are normalised.
      const n = Math.hypot(ix, iy);
      const ux = ix / n;
      const uy = iy / n;
      // Heading for a bomb you'd kick: no corner sliding round it, so the kick happens on contact (owner).
      const aim = kd !== null && aimsAt(w, p, kd);
      const ax = aim && (kd === 1 || kd === 3) ? 0 : ASSIST;
      const ay = aim && (kd === 0 || kd === 2) ? 0 : ASSIST;
      if (ix !== 0 && iy !== 0) {
        const a = moveAxis(p, 'x', ux * d, ax, blocked, Math.sign(iy));
        const b = moveAxis(p, 'y', uy * d, ay, blocked, Math.sign(ix));
        // One axis is walled off: the whole step goes to the other (sliding along a wall at full speed).
        const left = d - a - b;
        if (left > 1e-4) {
          if (a < d * 0.35) moveAxis(p, 'y', Math.sign(iy) * left, ay, blocked, Math.sign(ix));
          else if (b < d * 0.35) moveAxis(p, 'x', Math.sign(ix) * left, ax, blocked, Math.sign(iy));
        }
      } else if (ix !== 0) moveAxis(p, 'x', ix * d, ax, blocked);
      else moveAxis(p, 'y', iy * d, ay, blocked);
      const mx = p.x - x0;
      const my = p.y - y0;
      p.moving = Math.abs(mx) + Math.abs(my) > 1e-4;
      // A straight press faces the way pressed, sliding round a corner too (owner, 2026-12-18: it turned to face the
      // wall it slid along); a diagonal faces the way it actually goes (side-on).
      if (p.moving && ix !== 0 && iy !== 0) p.facing = Math.abs(mx) >= Math.abs(my) * 0.8 ? (mx > 0 ? 1 : 3) : (my > 0 ? 2 : 0);
      p.moveDir = p.facing;
      p.mvx = mx / dt;
      p.mvy = my / dt;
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
  // Kick on ice too: touching the bomb it presses towards (owner, 2026-12-18), however slowly it is going.
  if (kd !== null) {
    const v = kd === 1 || kd === 3 ? vx * DX[kd]! : vy * DY[kd]!;
    const b = kickTarget(w, p, kd, Math.max(0, v) * dt + 1e-3);
    if (b) kick(w, p, b, kd);
  }
  if (p.kickLane) {
    p.mvx = vx;
    p.mvy = vy;
    laneStep(p, dt, blocked);
    vx = p.mvx;
    vy = p.mvy;
  }
  const aim = kd !== null && aimsAt(w, p, kd);
  const x0 = p.x;
  const y0 = p.y;
  const gx = Math.abs(vx) > 1e-4 ? moveAxis(p, 'x', vx * dt, aim && (kd === 1 || kd === 3) ? 0 : ICE_ASSIST, blocked, Math.sign(iy)) : 0;
  const gy = Math.abs(vy) > 1e-4 ? moveAxis(p, 'y', vy * dt, aim && (kd === 0 || kd === 2) ? 0 : ICE_ASSIST, blocked, Math.sign(ix)) : 0;
  const mx = p.x - x0;
  const my = p.y - y0;
  // Keep the momentum that actually went somewhere: a wall stops that axis, but sliding round a corner doesn't
  // (owner, 2026-12-18: it lost all its speed at every corner and crept round it).
  p.mvx = gx < Math.abs(vx * dt) * 0.3 ? 0 : vx;
  p.mvy = gy < Math.abs(vy * dt) * 0.3 ? 0 : vy;
  p.vel = Math.hypot(p.mvx, p.mvy);
  p.moving = Math.abs(mx) + Math.abs(my) > 1e-4;
  // Facing as on floor; gliding with nothing pressed, the way it goes.
  if (p.moving && (dirIn === null || (ix !== 0 && iy !== 0))) p.facing = Math.abs(mx) >= Math.abs(my) * 0.8 ? (mx > 0 ? 1 : 3) : (my > 0 ? 2 : 0);
  p.moveDir = p.facing;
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
