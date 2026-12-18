// Battle power-ups (owner, 2026-12-15): no upgrades in Battle; power-ups are found in bricks instead. Basic ones (more
// bombs, longer flames, speed) are common, special ones rare: the campaign specials that work against other players,
// plus a curse (owner: "what each one does is decided later" - the choices are below).
import { BASIC, CATEGORY_MAX, PER_LEVEL } from './progress';
import { DROP_LEVELS } from './survivalRules';
import type { BasicUpgrade, Loadout, SpecialId } from './types';
import { BASIC_UPGRADES, hasSpecial, SPECIAL_IDS } from './types';
import type { Player, World } from './world';

/** The campaign specials that do something in a fight between cadets (choice). */
export const PVP_SPECIALS: readonly SpecialId[] = ['remote', 'line', 'echo', 'kick', 'wallpass', 'pierce', 'golden'];

export type BasicPower = 'bomb' | 'flame' | 'speed';
/** Battle's power-ups, and Survival's: levels of a campaign upgrade (up_...) or a special. */
export type PowerId = BasicPower | SpecialId | 'curse' | `up_${BasicUpgrade}`;

/** A Survival power-up: levels of a campaign upgrade. */
export function isUpgradePower(p: PowerId): p is `up_${BasicUpgrade}` {
  return p.startsWith('up_');
}

/** Every power-up a brick can hide, by its code in World.hidden (POWER_CODE + index). */
export const POWER_LIST: readonly PowerId[] = ['bomb', 'flame', 'speed', ...PVP_SPECIALS, 'curse'];
export const POWER_CODE = 10;
/** A Battle brick with a power-up whose kind is settled when it breaks (World.hidden; battlePower). */
export const POWER_HIDDEN = 9;
/** Survival: a brick holding a basic power-up, its kind settled when it breaks (World.hidden; wallPower). */
export const WALL_BASIC = 30;
/** Survival: a brick holding a special, by its place in SPECIAL_IDS (World.hidden: WALL_SPECIAL + index). */
export const WALL_SPECIAL = 31;
/** Battle's special power-ups: the PvP specials and the curse. */
export const SPECIAL_POWERS: readonly PowerId[] = [...PVP_SPECIALS, 'curse'];
/** No special power-ups until this share of a Battle arena's bricks is broken (owner, 2026-12-17: about 30%). */
export const SPECIAL_UNLOCK = 0.3;
/** A downed cadet's power-ups scatter over the arena this long after (owner, 2026-12-17, as in Atomic Bomberman). */
export const SCATTER_DELAY = 3;
/** How long they fly to their cells (choice). */
export const SCATTER_FLIGHT = 0.8;

/**
 * What a Battle brick with a power-up turns out to hold as it breaks (owner, 2026-12-17): no special one until 30% of
 * the arena's bricks are broken, and each special one turns up once a round at most (the curse too: choice); past
 * that, the setup's special chance decides. Choice: a special one is any still to come, all equally likely; of the
 * basic ones, bombs and flames 40% each, speed 20%.
 */
export function battlePower(w: World): PowerId {
  const b = w.battle;
  if (b) {
    const open = SPECIAL_POWERS.filter((id) => !b.specialsOut.includes(id));
    if (w.bricksBroken > SPECIAL_UNLOCK * b.bricks && open.length && w.rng.chance(b.specialChance)) {
      const id = w.rng.pick(open);
      b.specialsOut.push(id);
      return id;
    }
  }
  const r = w.rng.next();
  return r < 0.4 ? 'bomb' : r < 0.8 ? 'flame' : 'speed';
}

/**
 * Survival: what a brick holding a basic power-up turns out to hold as it breaks (owner, 2026-12-17: the bricks hide
 * power-ups too). One of those still hidden (wallDeck) that some cadet can still grow (choice: as with the robots'
 * drops, none wasted on an upgrade everyone has topped out); when none of them can, another one that someone can.
 * Null once nobody can grow any more.
 */
export function wallPower(w: World): PowerId | null {
  const deck = w.survival?.deck ?? [];
  const grows = (u: BasicUpgrade) => w.players.some((p) => (p.ups?.[u] ?? 0) < BASIC[u].max);
  const fits = deck.map((_, k) => k).filter((k) => grows(deck[k]!));
  const k = fits.length ? w.rng.pick(fits) : deck.length ? w.rng.int(0, deck.length - 1) : -1;
  const kind = k >= 0 ? deck.splice(k, 1)[0]! : null;
  if (kind && grows(kind)) return `up_${kind}`;
  const open = BASIC_UPGRADES.filter(grows);
  return open.length ? `up_${w.rng.pick(open)}` : null;
}

/**
 * Survival: nobody can grow `power` any more (owner, 2026-12-18): an upgrade every cadet has at its top, a special
 * every cadet has at level 5. With friends it counts only once it is so for all of them (choice: one who can still
 * grow it would want it).
 */
export function maxedForAll(w: World, power: PowerId): boolean {
  if (isUpgradePower(power)) {
    const u = power.slice(3) as BasicUpgrade;
    return w.players.every((p) => (p.ups?.[u] ?? 0) >= BASIC[u].max);
  }
  if (!(SPECIAL_IDS as readonly string[]).includes(power)) return false;
  const s = power as SpecialId;
  return w.players.every((p) => hasSpecial(p.load, s) && (p.load.lv?.[s] ?? 0) >= CATEGORY_MAX);
}

/** Survival: power-ups lying about that nobody can use any more fizzle out (owner, 2026-12-18). */
export function clearMaxed(w: World): void {
  if (w.mode !== 'survival' || !w.pickups.some((pk) => pk.kind === 'power' && pk.power && maxedForAll(w, pk.power))) return;
  w.pickups = w.pickups.filter((pk) => {
    if (pk.kind !== 'power' || !pk.power || !maxedForAll(w, pk.power)) return true;
    w.events.push({ e: 'powerBurn', x: pk.x, y: pk.y });
    return false;
  });
}

/** Battle: a power-up lying in a flame burns up (choice: the classic rule), but not in the blast that freed it. */
export function burnPowers(w: World, cells: readonly { x: number; y: number }[]): void {
  if (w.mode !== 'battle' || !w.pickups.length) return;
  w.pickups = w.pickups.filter((pk) => {
    if (pk.kind !== 'power' || pk.age < 0.6) return true;
    if (!cells.some((c) => c.x === Math.round(pk.x) && c.y === Math.round(pk.y))) return true;
    w.events.push({ e: 'powerBurn', x: pk.x, y: pk.y });
    return false;
  });
}

/**
 * A cadet's start in Battle (choice): one bomb, flames two tiles out (range 3, as in the campaign), the campaign's
 * base speed, and no HP to speak of: anything that hurts kills (owner).
 */
export const BATTLE_BASE = { range: 3, speed: 3, bombs: 1 } as const;
/**
 * How far power-ups take you: as many bombs and as long flames as you pick up (owner, 2026-12-18: uncapped; they
 * were 8 bombs, flames 9 tiles out), speed up to 9 (owner: the cap up 50%, from double the base speed, 6).
 */
export const POWER_MAX = { bombs: Infinity, range: Infinity, speed: 9 } as const;
/** Speed per speed-up (choice: twelve of them to the top). */
export const SPEED_STEP = 0.5;
/**
 * Specials found in Battle work at their full power (owner, 2026-12-17: their level 5 of 5; it was 2): Line Bombs lay
 * every bomb you have, Piercing goes through 6 bricks, Golden Flame makes every bomb golden (owner: 100% in Battle;
 * bombs.ts), Wall Passer keeps full speed in a brick, Remote Control's bombs wait their longest.
 */
export const BATTLE_SPECIAL_LEVEL = 5;

export function battleLoadout(): Loadout {
  return {
    maxHp: 1, damage: 100, range: BATTLE_BASE.range, speed: BATTLE_BASE.speed, bombs: BATTLE_BASE.bombs, specials: {},
    cat: { bomb: BATTLE_SPECIAL_LEVEL, move: BATTLE_SPECIAL_LEVEL, flame: BATTLE_SPECIAL_LEVEL, util: BATTLE_SPECIAL_LEVEL },
  };
}

/**
 * The curse (choice: the classic skull): for 15 seconds one of six troubles, at random. A cursed cadet who touches
 * another passes it on and is free of it.
 */
export type CurseKind = 'slow' | 'fast' | 'tiny' | 'nobomb' | 'drop' | 'reverse';
export const CURSES: readonly CurseKind[] = ['slow', 'fast', 'tiny', 'nobomb', 'drop', 'reverse'];
export const CURSE_TIME = 15;
export const CURSE_NAMES: Readonly<Record<CurseKind, string>> = {
  slow: 'SLOWED DOWN', fast: 'TOO FAST', tiny: 'TINY FLAMES', nobomb: 'NO BOMBS', drop: 'DROPPING BOMBS', reverse: 'CONTROLS REVERSED',
};

/**
 * What a brick hides (choice: of the basic ones, bombs and flames 40% each, speed 20%; a special is one of the PvP
 * specials or the curse, all equally likely).
 */
export function rollPower(rnd: () => number, specialChance: number): PowerId {
  if (rnd() < specialChance) {
    const list: PowerId[] = [...PVP_SPECIALS, 'curse'];
    return list[Math.min(list.length - 1, Math.floor(rnd() * list.length))]!;
  }
  const r = rnd();
  return r < 0.4 ? 'bomb' : r < 0.8 ? 'flame' : 'speed';
}

/** A cadet picks up a power-up. `levels`: what a Survival upgrade is worth (DROP_LEVELS unless given). */
export function applyPower(w: World, p: Player, power: PowerId, levels?: number): void {
  const l = p.load;
  if (isUpgradePower(power)) {
    const up = power.slice(3) as BasicUpgrade;
    const n = applyUpgrade(p, up, levels ?? DROP_LEVELS[up]);
    if (w.survival) w.survival.drops++;
    w.events.push({ e: 'power', pid: p.id, power, x: p.x, y: p.y, levels: n });
    return;
  }
  if (w.mode === 'survival' && power !== 'bomb' && power !== 'flame' && power !== 'speed' && power !== 'curse') {
    // Survival's specials stack (owner, 2026-12-17: as in Battle, every special picked up is kept) and grow by picking
    // them up (owner: the power comes from destroying robots). Each one levels by itself (owner, 2026-12-18: they
    // shared their kind's level, so finding the right one early made a run easy): the first one of a special starts
    // at the bottom, and each one more of the same special takes it a level up, to the top.
    const lv = (l.lv ??= {});
    if (hasSpecial(l, power)) lv[power] = Math.min(CATEGORY_MAX, (lv[power] ?? 0) + 1);
    else {
      (l.extra ??= []).push(power);
      lv[power] = 0;
    }
    if (w.survival) w.survival.drops++;
    w.events.push({ e: 'power', pid: p.id, power, x: p.x, y: p.y, levels: lv[power] });
    return;
  }
  // What it keeps, to scatter when it goes down (owner); a basic one taken at its top does nothing and isn't kept.
  const keep = () => (p.carried ??= []).push(power);
  if (power === 'bomb') {
    if (l.bombs < POWER_MAX.bombs) keep();
    l.bombs = Math.min(POWER_MAX.bombs, l.bombs + 1);
  } else if (power === 'flame') {
    if (l.range < POWER_MAX.range) keep();
    l.range = Math.min(POWER_MAX.range, l.range + 1);
  } else if (power === 'speed') {
    if (l.speed < POWER_MAX.speed) keep();
    l.speed = Math.min(POWER_MAX.speed, l.speed + SPEED_STEP);
  } else if (power === 'curse') {
    curse(w, p, CURSES[w.rng.int(0, CURSES.length - 1)]!);
  } else {
    // Battle's power-ups stack (owner, 2026-12-17): every special is kept, several of a kind at once (Line Bombs,
    // Remote Control and Echo Bombs together).
    if (!hasSpecial(l, power)) {
      (l.extra ??= []).push(power);
      keep();
    }
  }
  w.events.push({ e: 'power', pid: p.id, power, x: p.x, y: p.y });
}

/**
 * Survival: levels of a campaign upgrade for this run, as the Gear Shop's would be, up to its top level; HP picked up
 * heals as much as it adds. Returns the levels taken.
 */
export function applyUpgrade(p: Player, up: BasicUpgrade, levels: number): number {
  const have = (p.ups ??= { damage: 0, hp: 0, range: 0, speed: 0, bombs: 0 });
  const n = Math.max(0, Math.min(levels, BASIC[up].max - have[up]));
  if (!n) return 0;
  have[up] += n;
  const l = p.load;
  if (up === 'damage') l.damage += PER_LEVEL.damage * n;
  else if (up === 'hp') {
    const gain = PER_LEVEL.hp * n;
    l.maxHp += gain;
    p.maxHp += gain;
    p.hp = Math.min(p.maxHp, p.hp + gain);
  } else if (up === 'range') l.range += PER_LEVEL.range * n;
  else if (up === 'speed') l.speed += PER_LEVEL.speed * n;
  else l.bombs += PER_LEVEL.bombs * n;
  return n;
}

export function curse(w: World, p: Player, c: CurseKind): void {
  p.curse = c;
  p.curseT = CURSE_TIME;
  w.events.push({ e: 'cursed', pid: p.id, curse: c });
}

/** After passing the curse on, a cadet can't catch it straight back (choice: no passing it to and fro). */
export const CURSE_FREE = 2;

/** The curse wears off, and passes to whoever a cursed cadet touches (choice: the classic skull). */
export function updateCurses(w: World, dt: number): void {
  for (const p of w.players) if (p.curseFree) p.curseFree = Math.max(0, p.curseFree - dt);
  for (const p of w.players) {
    if (!p.curse) continue;
    if (p.dead) {
      p.curse = undefined;
      continue;
    }
    p.curseT = (p.curseT ?? 0) - dt;
    if (p.curseT <= 0) {
      p.curse = undefined;
      w.events.push({ e: 'cursed', pid: p.id, curse: null });
      continue;
    }
    // A moment after catching it, touching someone hands it over (so two cadets don't pass it back and forth).
    if (CURSE_TIME - p.curseT < 0.6) continue;
    const other = w.players.find((q) => q !== p && !q.dead && !q.won && !q.curse && !q.curseFree && Math.abs(q.x - p.x) < 0.7 && Math.abs(q.y - p.y) < 0.7);
    if (other) {
      const c = p.curse;
      p.curse = undefined;
      p.curseFree = CURSE_FREE;
      w.events.push({ e: 'cursed', pid: p.id, curse: null });
      curse(w, other, c);
    }
  }
}
