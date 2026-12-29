// World state. Everything the simulation knows lives here; the renderer reads it and never writes.
import type { BotLevel } from './modes';
import type { CurseKind, PowerId } from './powers';
import type { Rng } from './rng';
import type { SurvivalDifficulty } from './survivalRules';
import type { BossKind, Dir, LevelInfo, Loadout, RobotKind, Tile, BasicUpgrade, PowerUpgrade } from './types';

export type BombKind = 'normal' | 'remote' | 'boss';

/**
 * What is being played (owner, 2026-12-15): the campaign alone or in co-op (up to 4 cadets), Battle (up to 8, each
 * for themselves or in teams, no robots) or Survival (up to 4, robots from portals until everyone is down).
 */
export type GameMode = 'campaign' | 'coop' | 'battle' | 'survival';

export interface Bomb {
  id: number;
  x: number;
  y: number;
  /** Seconds left; Infinity for an undetonated remote bomb. */
  fuse: number;
  maxFuse: number;
  kind: BombKind;
  golden: boolean;
  range: number;
  damage: number;
  owner: 'player' | 'boss';
  /** Sliding (kick or belt): direction and speed; null when still. */
  slideDir: Dir | null;
  slideSpeed: number;
  kicked: boolean;
  /** Who kicked it, while it's sliding from a kick. */
  kickedBy?: 'player' | 'robot';
  /** Which cadet laid it (a player's bomb): its range, damage and specials are theirs. */
  by?: number;
  /** The kick's own direction and speed (belts add to it, or turn it: owner). */
  kickDir?: Dir;
  kickSpeed?: number;
  /** You kicked it at some point: it goes off with Kick's damage share (owner: less damage, levels bring it to 100%). */
  kickedByPlayer?: boolean;
  /** Laid in a line (Line Bombs): the line's damage bonus applies. */
  line?: boolean;
  /** The kicker's Kick level when a cadet kicked it (its damage share). */
  kickLv?: number;
  /**
   * The Inferno Core's remote bomb (owner, 2026-12-18): it goes off the moment a cadet steps into its blast lines,
   * once armed (world time), or by itself when its fuse runs out.
   */
  bossRemote?: number;
  /** The Inferno Core's, enraged: it reaches further, and glows to say so (owner, 2026-12-29). */
  bossHot?: boolean;
  /** The Void Reaper's black bomb (owner, 2026-12-18): endless reach, and its flames kill outright. */
  bossVoid?: boolean;
  /** Set when a flame reached it (chain reaction scheduled). */
  chained: boolean;
  /** Animation clock. */
  age: number;
}

export interface Explosion {
  id: number;
  x: number;
  y: number;
  damage: number;
  owner: 'player' | 'boss';
  /** Which cadet's bomb it was (a player's blast). */
  by?: number;
  golden: boolean;
  /** Seconds the flames remain. */
  t: number;
  life: number;
  cells: FlameCell[];
  /** Unit ids already hit by this explosion. */
  hit: Set<number>;
  /** The first cadet hit by it (kept for the single-player code); every cadet hit is in `hitPlayers`. */
  playerHit: boolean;
  hitPlayers?: Set<number>;
  /** The second burst of an Echo Bomb (owner): the same flames again, 0.3 s later. */
  echo?: boolean;
  /** Leaves fire that burns cadets (the Solar Tyrant's). */
  bossLinger?: boolean;
  /** Kills a cadet it touches outright (the Void Reaper's black bombs, owner 2026-12-18). */
  lethal?: boolean;
  /** How the view colours a boss's flames: the sun's (Solar Tyrant) or the void's (Void Reaper). */
  tone?: 'sun' | 'void';
}

/**
 * Echo Bomb (owner): a blast waiting to burst again from the same spot. Its flames are worked out when it bursts (it
 * goes through the bricks the first blast broke and breaks the next ones); `cells` is where they will reach as far
 * as can be told now (for the robots to keep out of).
 */
export interface PendingEcho {
  /** Seconds until it bursts. */
  t: number;
  x: number;
  y: number;
  range: number;
  cells: FlameCell[];
  damage: number;
  golden: boolean;
  /** Whose bomb it echoes. */
  by?: number;
}

export interface FlameCell {
  x: number;
  y: number;
  /** 'c' centre, 'h' horizontal arm, 'v' vertical arm; `end` marks the arm tip. */
  part: 'c' | 'h' | 'v';
  end: boolean;
  dir: Dir | -1;
  /** Distance from the centre (for the spreading animation). */
  dist: number;
  /** Behind another cadet's or its own cadet's bomb on its arm: it burns, but hurts no robot or boss (owner, 2026-12-29). */
  behind?: boolean;
  /** Turned this many degrees instead of along `dir` (the Solar Tyrant's diagonal beams). */
  ang?: number;
}

export interface Linger {
  x: number;
  y: number;
  t: number;
  tick: number;
  damage: number;
  /** A boss's fire (the Solar Tyrant's): it burns cadets, not robots or the boss. */
  boss?: boolean;
}

/**
 * How the cadet died, for its death animation and sound (owner): burn = its own bomb's fire (carbonised, then
 * crumbles to ash); kinetic = hits, crashes and impacts (bursts into scattering parts); shutdown = everything else
 * (lasers, sludge, oxygen, energy: leans forward and powers down).
 */
export type DeathKind = 'burn' | 'kinetic' | 'shutdown';

export type RobotState = 'walk' | 'attack' | 'charge' | 'fire' | 'rev' | 'dash' | 'stun' | 'dying' | 'aim' | 'hook';

export interface Robot {
  id: number;
  kind: RobotKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  dir: Dir;
  /** Cell it is walking to. */
  tx: number;
  ty: number;
  state: RobotState;
  timer: number;
  cooldown: number;
  /** Melee attack cooldown. */
  meleeCd: number;
  /** Length of the current timed state (wind-up, charge...) and of the melee cooldown, for the animation. */
  stateTotal: number;
  meleeCdMax: number;
  awake: boolean;
  /** Hunter: chasing the player; time left before it calms down. */
  alert: number;
  /** Hit flash timer for the renderer. */
  flash: number;
  /** Laser beam cells while firing (red robot). */
  beam: { x: number; y: number }[] | null;
  /** Dash already damaged the player. */
  dashHit: boolean;
  /** Animation clock. */
  anim: number;
  /** Slime Skates level of the trail it is slowed by. */
  slowLv?: number;
  /** The cadet its hook caught. */
  hookPid?: number;
  /** Slowed by slime (seconds left). */
  slowed: number;
  /** Damage dealt per melee hit. */
  melee: number;
  /** Wandering bias: preferred direction for a while. */
  wanderDir: Dir;
  wanderT: number;
  /** Robot spawned by a boss, a split or a cursed portal (no scrap drop). */
  minion: boolean;
  /** When the blasts that last hurt it went off, by whose they were and the way their flames ran (bombs.ts sameSide). */
  blasts?: Record<string, number>;
  /** Phantom: seconds of double speed left after a blast hit it (owner). */
  boostT: number;
  /** Hit and backing off before it strikes again (seconds left); then `strikeT` seconds of a faster rush. */
  retreatT?: number;
  /**
   * Standing its ground between melee swings with you still in reach (owner, 2026-12-20: "they need to stand still and
   * keep attacking"): it neither steps nor walks until the next swing, or until you get away.
   */
  hold?: boolean;
  /** Charger: tiles of its dash still to run (it stops 3 tiles past where you stood). */
  dashLeft?: number;
  /** Walker hook (after level 20): how far the claw is out (tiles), its reach, caught you, on its way back. */
  hookLen?: number;
  hookMax?: number;
  hookHit?: boolean;
  hookBack?: boolean;
  strikeT?: number;
  /** Splitter: time until it can kick a bomb again, and the kick animation timer (owner). */
  kickCd: number;
  kickT: number;
  /** Phantom: seconds left of its straight-line rush at you after being hurt (owner). */
  rushT: number;
  /** How it hunts you (owner: varied, randomised personalities). */
  ai: RobotAi;
  /** Seconds it keeps chasing after losing you; Infinity once you have damaged it (owner). */
  aggro: number;
}

/**
 * chaser: straight at you along the shortest path, no hesitation. flanker: circles round to come at you from
 * behind. ambusher: heads for where you are going. drifter: clumsy, a bit random. cautious: chases but steps out of
 * bomb blast lines and waits at a safe distance. dodger: chases hard and jumps out of a blast line when a bomb is
 * about to go off, but notices late and not always, so it can still be caught.
 */
export type RobotAi = 'chaser' | 'flanker' | 'ambusher' | 'drifter' | 'cautious' | 'dodger';

export interface Pickup {
  id: number;
  /** upgrade: the level's hidden permanent upgrade (owner). */
  kind: 'gold' | 'special' | 'goldBig' | 'upgrade' | 'power';
  /** Battle: which power-up (owner: found in bricks). */
  power?: PowerId;
  /** The void bots' reward: picking it up wins the level (owner). */
  wins?: boolean;
  /** A boss's upgrade (owner, 2026-12-29): not the level's hidden one. */
  boss?: boolean;
  /** The hidden upgrade's type, chosen by the game layer when it is revealed (drawn as its icon). */
  upgrade?: BasicUpgrade;
  x: number;
  y: number;
  amount: number;
  /** Scraps: 0 small, 1 medium, 2 large pile, by how much it's worth (owner: bigger piles pay more). */
  tier?: 0 | 1 | 2;
  /** Burst out of a wreck (owner): flies from here to its tile over SCRAP_BURST seconds (or `flight`). */
  fromX?: number;
  fromY?: number;
  flight?: number;
  /** Pop-in animation and pickup delay. */
  age: number;
  slideDir: Dir | null;
  /** Scraps flying to the cadet once in pickup range. */
  homing?: boolean;
  homeT?: number;
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  life: number;
  style: 'bolt' | 'orb' | 'shard' | 'goo' | 'spark' | 'warp' | 'hex';
  /** Leaves a toxic puddle where it lands. */
  puddle: boolean;
  /** Goes through every wall, steel included (the Warp Weaver's nova). */
  through?: boolean;
  /** Turns towards the nearest cadet, up to this many radians a second (the Sludge Titan's goo). */
  home?: number;
  /** Slows the cadet it hits: by `k` of their speed for `t` seconds (the goo: 80% for 3 s). */
  slow?: { k: number; t: number };
  /** Stuck in the wall it flew into (the Flicker's bolts): harmless, until the boss calls them back. */
  stuck?: boolean;
  /** Flying back to the boss (the Flicker's call): through walls, onto it. */
  back?: boolean;
  /**
   * The Warp Weaver's nova: out from (cx, cy) along angle a to radius `max`, then back onto the boss's ring. `r` is
   * the bolt's distance out (from the start, then from the boss on the way back).
   */
  ring?: { cx: number; cy: number; a: number; r: number; max: number; v: number; back: boolean };
  /** Harmless and through everything until it is `r` from (x, y) (the Flicker's nova: owner, 2026-12-19). */
  quiet?: { x: number; y: number; r: number };
}

/** A warned area that strikes after `t` (boss attacks, asteroids). */
export interface Telegraph {
  /** Cadets a beam's hold has already hurt (once each). */
  hitPlayers?: Set<number>;
  id: number;
  cells: { x: number; y: number }[];
  t: number;
  total: number;
  damage: number;
  style: 'strike' | 'stomp' | 'beam' | 'meteor' | 'crate' | 'bubble' | 'asteroid' | 'dash' | 'warp' | 'wave' | 'blade' | 'zap'
    | 'solar' | 'sun' | 'scythe' | 'nuke' | 'foot' | 'hook' | 'lob';
  /**
   * One hit a wave (owner, 2026-12-18: a stomp's rings, one after another): the telegraphs of one wave share this
   * number, and a cadet one ring has hurt isn't hurt by the next.
   */
  wave?: number;
  /** Only where the strike's middle can see (steel stops it): Omega Prime's shockwave, hidden from behind steel. */
  sight?: { x: number; y: number };
  /** Leaves the boss's burning fire on its cells (the Solar Tyrant's beams). */
  linger?: boolean;
  /** Where the strike comes from, for the view (a tesla coil's bolt, a hand's laser). */
  from?: { x: number; y: number };
  /** Kills outright (the Meteor Caller's meteors, owner 2026-12-18). */
  lethal?: boolean;
  /**
   * A bomb in flight (the Inferno Core's, owner 2026-12-19: thrown, its landing marked): it lands on the cell when the
   * warning is over, with this fuse; a remote one arms `arm` seconds after.
   */
  lob?: { fuse: number; arm?: number };
  /** Fraction of max HP instead of flat damage (asteroids). */
  hpFraction: number;
  knockback: boolean;
  /** Knockback reach (tiles) and the push at the centre; defaults 1.8 and 2.0. */
  kbRadius?: number;
  kbDist?: number;
  /** Walls between the impact and you shield you from the shockwave (owner). */
  kbWalls?: boolean;
  /** Beam lasts this long after triggering (damage once). */
  hold: number;
  fired: boolean;
}

export interface BossState {
  /** Its scraps (and special) have dropped: at the end of its death (owner: after the show, not at the first blow). */
  looted?: boolean;
  /** Seconds before lingering fire can burn it again (it burns as one, not once per covered cell). */
  lingerCd?: number;
  kind: BossKind;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
  /** Current action and its timer. */
  action: string;
  timer: number;
  /** Cooldowns per attack id. */
  cds: Record<string, number>;
  /** Next attack decision time. */
  think: number;
  vx: number;
  vy: number;
  /** Target point while moving. */
  gx: number;
  gy: number;
  flash: number;
  /** In a Slime Skates trail: seconds left slowed, and the trail's level (bosses take half of it: owner). */
  slowed?: number;
  slowLv?: number;
  invulnerable: boolean;
  /** Visible (false while teleporting). */
  visible: boolean;
  contactCd: number;
  awake: boolean;
  dead: boolean;
  anim: number;
  /** Dash direction and speed. */
  dashDir: Dir | null;
  dashSpeed: number;
  dashHit: boolean;
  hits: Set<number>;
  enraged: boolean;
  /** Arena bounds (tiles). */
  minX: number;
  maxX: number;
  /** Damage of a contact hit / attack baseline. */
  power: number;
  /** Generic counter for multi-step attacks. */
  step: number;
  /**
   * The redesigned bosses' own memory (bossBrains.ts, owner 2026-12-18): timers, counters and flags by name. Plain
   * numbers, so a snapshot copies it whole (rollback).
   */
  mem?: Record<string, number>;
  /** Gearhead's claw: out along `dir` (tiles), its reach, caught a cadet, on its way back. */
  hook?: { dir: Dir; len: number; max: number; hit: boolean; back: boolean; pid: number };
  /** Prism's cage: the square's corners (cells), once it has built it. */
  cage?: { x0: number; y0: number; x1: number; y1: number; at: number };
  /** Cells to a side of its square body: 2 for most, 4 for the Nano Hive and Omega Prime (owner, 2026-12-18). */
  size?: number;
  /**
   * Parts with their own HP (owner, 2026-12-18): the Nano Hive's pillars, Omega Prime's weak spots. While a `guard`
   * part stands, the body itself can't be hurt.
   */
  parts?: BossPart[];
  /** The Hydra Array split into its three bots (owner, 2026-12-18): each one a boss of its own, all sharing the bar. */
  bodies?: BossState[];
  /** Which of the Hydra's bots this is, once split. */
  bot?: 'walker' | 'laser' | 'charger';
  /** The Void Reaper's spirit realm (owner, 2026-12-18): the world as it was, kept while the cadets fight there. */
  realm?: Realm;
}

/** A part of a boss with its own HP: a box of cells, half `hw` by `hh` tiles round its middle. */
export interface BossPart {
  kind: 'pillar' | 'wristL' | 'wristR' | 'kneeL' | 'kneeR' | 'head';
  x: number;
  y: number;
  hw: number;
  hh: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  flash: number;
  /** While it stands the body can't be hurt. */
  guard: boolean;
}

/**
 * The spirit realm: the real level, put away while the cadets are in an empty one chasing void bots (every wall gone,
 * steel too, and every robot); it all comes back when the last void bot is down.
 */
export interface Realm {
  /** 1: the first time (at half HP), 2: the second (its death). */
  round: 1 | 2;
  tiles: Uint8Array;
  robots: Robot[];
  bombs: Bomb[];
  pickups: Pickup[];
  lingers: Linger[];
  pads: TeleportPad[];
  /** Void bots still to come, and the next one's countdown. */
  left: number;
  spawnT: number;
  /** Where it was standing (it comes back there). */
  x: number;
  y: number;
  /** Where each cadet was standing as they went (owner, 2026-12-19: they come back there), by player id. */
  from?: { x: number; y: number }[];
}

export interface Player {
  /** Index in World.players: 0 is the first cadet (the campaign's own). */
  id: number;
  /** Their own upgrades and specials (owner: upgrades are each player's own). */
  load: Loadout;
  /** Battle teams (0 when every player is for themselves; teammates share a team number above 0). */
  team: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  facing: Dir;
  moving: boolean;
  /** Current movement direction and speed scalar (ice momentum). */
  moveDir: Dir | null;
  /** Actual velocity last step (tiles/s), for animation. */
  mvx: number;
  mvy: number;
  vel: number;
  /** Bomb ids the player may walk through (just placed). */
  passBombs: Set<number>;
  /** Knockback in progress. */
  kbDir: Dir | null;
  kbLeft: number;
  /** Reeled in by Gearhead's claw: the pull goes through walls (owner, 2026-12-18). */
  pulled?: boolean;
  /** Damage flash timer. */
  flash: number;
  /** Kick animation timer. */
  kickT: number;
  /** A kick puts the cadet onto the bomb's line (owner, 2026-12-18): the step across still to finish, on this axis. */
  kickLane?: { axis: 'x' | 'y'; to: number };
  dead: boolean;
  deadT: number;
  /** Cause shown on death. */
  deathCause: string;
  /** Which death animation and sound (owner): see DeathKind. */
  deathKind?: DeathKind;
  /** Wall Passer: inside a brick right now (owner, 2026-12-17: always on, slower in there). */
  phasing?: boolean;
  /** Line bombs: last bomb cell laid (for the double-tap). */
  lastBombCell: number;
  /**
   * When each source last hurt this cadet (world time): that one holds off for a moment, never another (owner,
   * 2026-12-29). Keys: a laser beam, a sludge pool, whose flames.
   */
  hurtAt?: Record<string, number>;
  /** Slowed (the Sludge Titan's goo): seconds left and by how much of the cadet's speed. */
  slowT?: number;
  slowK?: number;
  /** Fallen into a Nano Hive's trench: seconds down there (owner, 2026-12-19: in the middle of its cell, stuck). */
  fallen?: number;
  lastBombTime: number;
  /** Black ice: the way you're sliding with no control (null when not on black ice or stopped). */
  blackDir?: Dir | null;
  /** Holding the bomb button: seconds until it may lay the next bomb. */
  bombHoldT?: number;
  /** Oxygen left on water levels, for every cadet but the first (whose tank is hazards.water.left, in the HUD). */
  oxygen?: number;
  /** When its tank's refill sound last played (once every 1.2 s at most, while an air bubble fills it). */
  airT?: number;
  /** Teleport pad we arrived on (disarmed until we step off). */
  padLock: number;
  regenAcc: number;
  /** Animation clock for walking. */
  anim: number;
  /** Seconds since last footstep event. */
  stepT: number;
  slimeT: number;
  lastCell: number;
  /** Holding the special button (remote detonation). */
  holdT: number;
  won: boolean;
  wonT: number;
  /**
   * Co-op and Survival (see coop.ts): down and waiting for a teammate. A downed cadet is also `dead` (nothing hurts
   * it or goes after it); `deathCause` and `deathKind` say what downed it.
   */
  downed?: boolean;
  /** Seconds since it went down (the wreck's animation). */
  downT?: number;
  /** Seconds a teammate has stood by it (REVIVE_TIME brings it back). */
  revive?: number;
  /** Seconds left before it bleeds out (Infinity in Survival). */
  bleed?: number;
  /** Just revived: nothing hurts it for this long. */
  safeT?: number;
  /** Battle: under a curse, and for how long still (powers.ts); just passed it on: can't catch it back for a while. */
  curse?: CurseKind;
  curseT?: number;
  curseFree?: number;
  /** Battle: a computer player's brain (bots.ts); its input comes from here, not from a device. */
  bot?: BotBrain;
  /** Battle: who blasted it (a player id), for the round's tally. */
  killer?: number;
  /** Survival: levels of each campaign upgrade picked up this run. */
  ups?: Record<PowerUpgrade, number>;
  /** Battle: the power-ups it has picked up and kept, scattered over the arena when it goes down (owner). */
  carried?: PowerId[];
}

/** Survival (survival.ts): where robots come out and how strong they are by now. */
export interface SurvivalState {
  /** Where robots come out, and the time to each portal's next robot. */
  portals: { x: number; y: number; next: number }[];
  /** Time to the next portal opening. */
  portalT: number;
  /** The campaign level the robots are at now. */
  level: number;
  /** Escalating hazards: the level they start from, and when they peak (Infinity: Classic). */
  hazardFrom: number;
  peak: number;
  /** Power-ups picked up. */
  drops: number;
  /** Robots destroyed in a row without a drop (never more than DRY_MAX). */
  dry?: number;
  /** The basic power-ups still hidden in the bricks, by kind (wallDeck; each one's kind is settled as it breaks). */
  deck?: PowerUpgrade[];
  /** The run's score (owner, 2026-12-17): robots destroyed, each worth more the further the run has got (robotPoints). */
  score: number;
  /** Easy, Normal or Hard (owner, 2026-12-17). */
  difficulty: SurvivalDifficulty;
  /** The level the robots' overdrive starts from (survivalRules.ts): set once every cadet has topped out, if first. */
  overdriveFrom: number;
}

/** A Battle bot's state between decisions (bots.ts). */
export interface BotBrain {
  level: BotLevel;
  /** Seconds to the next decision. */
  think: number;
  /** Cells (indices) still to walk through, nearest first. */
  path: number[];
  /** What it is doing. */
  goal: 'flee' | 'power' | 'brick' | 'hunt' | 'wander' | 'idle' | 'air';
  /** Lay a bomb on arrival at the end of the path. */
  layAtEnd: boolean;
  /** Just laid a bomb: move off it before anything else. */
  fled: boolean;
  /** Its way out leads nowhere it could stay, only to where the fire comes last (it keeps to it, no running to and fro). */
  hiding?: boolean;
  /** Water: the air bubble cell it is making for (kept while it gets out of the way of a blast on the way). */
  airAt?: number;
  /** Where it stood last step, and how long it has been trying to move without getting anywhere (stuck: it thinks again). */
  lx?: number;
  ly?: number;
  stuck?: number;
}

/** Battle (battle.ts): the round's rules and how it stands. */
export interface BattleState {
  /** Teams on: a cadet's side is its team (1..4); off, every cadet for itself. */
  teams: boolean;
  /** Sudden death (owner: walls close in from 3:00 when on): when it starts (Infinity: off). */
  sdAt: number;
  /** Cells still to fill, outermost first, and the time to the next. */
  spiral: number[];
  sdNext: number;
  /** Steel about to land: cell index and seconds left (telegraphed on the floor). */
  falling: { i: number; t: number }[];
  /** Escalating hazards peak this long into the round (Infinity: Classic). */
  peak: number;
  /** The level the type's hazards start from and the level they grow to (Escalating). */
  hazardFrom: number;
  hazardTo: number;
  /** One side left (or none): the round ends this long after (a last cadet may still go down: a draw). */
  overT: number;
  /** The winner: a side (a team number, or 100 + player id), null for a draw; undefined while the round goes on. */
  winner?: number | null;
  /** The arena's bricks at the start, the setup's chance a power-up is special, and the specials out so far. */
  bricks: number;
  specialChance: number;
  specialsOut: PowerId[];
  /** A downed cadet's power-ups, waiting to scatter over the arena: seconds left, where it went down, what. */
  scatter: { t: number; x: number; y: number; powers: PowerId[] }[];
}

export interface TeleportPad {
  id: number;
  x: number;
  y: number;
  pair: number;
  partner: number;
}

export interface Train {
  id: number;
  row: number;
  /** Head x (moving left). */
  x: number;
  speed: number;
  length: number;
  /** Seconds before it enters (warning shown while > 0). */
  warn: number;
}

export interface Track {
  row: number;
  next: number;
}

export interface QuantumGroup {
  period: number;
  phase: number;
  solid: boolean;
  /** True during the warning before reappearing. */
  warning: boolean;
  /** Fade-out before vanishing: 0 = fully there, rising to 1 just before it goes (still solid meanwhile). */
  fade?: number;
}

export interface Hazards {
  ice: { accel: number; decel: number } | null;
  belt: { dirs: Int8Array; speed: number } | null;
  pads: TeleportPad[];
  quantum: { group: Int8Array; groups: QuantumGroup[] } | null;
  beams: { x0: number; y0: number; x1: number; y1: number }[];
  /** cells covered by beams (1 = beam) */
  beamCells: Uint8Array | null;
  /** pockets: air bubbles (owner, later levels) where oxygen refills; each a rectangle of cells. */
  water: { total: number; left: number; pockets?: { x: number; y: number; w: number; h: number }[] } | null;
  /** Black ice (owner, later ice levels): 1 = no control, you slide straight across. */
  blackIce?: Uint8Array | null;
  asteroids: { next: number; interval: number } | null;
  trains: { tracks: Track[]; list: Train[]; interval: [number, number]; speed: number } | null;
  /** 1 = toxic pool; puddles from bosses are temporary (puddleT). */
  toxic: Uint8Array | null;
  puddles: { x: number; y: number; t: number }[];
  /**
   * The Nano Hive's trenches (owner, 2026-12-18): seconds left on each cell its razor blades tore up; a cadet in one is
   * stuck until it closes.
   */
  trench?: Float32Array;
  slime: { x: number; y: number; t: number; lv?: number }[];
  /**
   * Escalating hazards (grow.ts): what the arena gains as they grow, the way later campaign levels have more of it
   * (black ice, quantum walls, laser beams, teleport pads, toxic pools, train tracks). Each shows its warning first and
   * lands at `at`. Absent until the first one.
   */
  growth?: Growth[];
  /** grow.ts: no planning before this time (it found nothing to add a moment ago). */
  growWait?: number;
}

export type BossFx =
  | 'hookAim' | 'hookThrow' | 'hooked' | 'stompWarn' | 'stomp' | 'walls' | 'chargeAim' | 'charge' | 'smash' | 'stun'
  | 'warpWarn' | 'warp' | 'nova' | 'novaBack' | 'flicker' | 'bolt' | 'boltStick' | 'recall' | 'heal' | 'cageWarn' | 'cage' | 'cageEnd' | 'channel' | 'flickerNova' | 'engage' | 'clearStomp' | 'wallGone' | 'hiveBots' | 'trench' | 'fall' | 'climb'
  | 'laser' | 'meteors' | 'big2' | 'big3' | 'tracks' | 'goo' | 'gooHit' | 'bombs' | 'kickBomb' | 'remote' | 'step'
  | 'split' | 'lasers' | 'wave' | 'lift' | 'absorb' | 'pillar' | 'zap' | 'arms' | 'immune' | 'partBreak' | 'blue' | 'yellow'
  | 'nova8' | 'flare' | 'sunburn' | 'tpOut' | 'tpIn' | 'reapWarn' | 'reap' | 'chaos' | 'chaosBomb' | 'behind' | 'cut' | 'realm' | 'realmEnd'
  | 'nuke' | 'nukeHit' | 'footfall' | 'shock' | 'grab' | 'botDie';

export type GrowKind = 'blackIce' | 'quantum' | 'beam' | 'pads' | 'toxic' | 'track';

/** One thing the arena gains (grow.ts): its cells (a track: the whole row), shown as a warning until `at`. */
export interface Growth {
  kind: GrowKind;
  cells: number[];
  /** When it lands (world time). */
  at: number;
  /** When its warning started. */
  from: number;
  done: boolean;
  /** A track: its row. */
  row?: number;
}

export type GameEvent =
  | { e: 'bomb'; x: number; y: number; kind: BombKind }
  | { e: 'explode'; id: number; x: number; y: number; golden: boolean; size: number; owner: 'player' | 'boss'; echo?: boolean }
  | { e: 'brick'; x: number; y: number }
  /** Escalating hazards: something new on its way to the arena (warn) or there now (grow.ts). */
  | { e: 'grow'; kind: GrowKind; x: number; y: number; warn: boolean }
  | { e: 'reveal'; what: 'gold' | 'portal' | 'upgrade'; x: number; y: number }
  /** The cadet picked up the level's hidden upgrade (the game layer applies it to the save). */
  | { e: 'upgrade'; x: number; y: number; upgrade?: BasicUpgrade; bonus?: boolean; boss?: boolean }
  /** Cursed portal: about to break (warning), broken (void bots incoming), a void bot steps out, the reward drops. */
  | { e: 'curseWarn'; x: number; y: number }
  | { e: 'curseBreak'; x: number; y: number }
  | { e: 'voidSpawn'; x: number; y: number }
  | { e: 'curseReward'; x: number; y: number }
  | { e: 'gold'; amount: number; x: number; y: number; pid?: number }
  | { e: 'portalOpen'; x: number; y: number }
  /** Beams and sludge between a cadet and the open portal went out (clearWay.ts). */
  | { e: 'clearWay'; cells: number[] }
  | { e: 'robotHurt'; id: number; x: number; y: number; dmg: number }
  | { e: 'robotDie'; id: number; kind: RobotKind; x: number; y: number; dir: Dir }
  | { e: 'robotAttack'; id: number }
  /** A robot's melee swing landed on the cadet. */
  | { e: 'robotHit'; id: number }
  /** A charger finished revving and starts its dash. */
  | { e: 'dash'; id: number }
  | { e: 'playerHurt'; dmg: number; x: number; y: number; pid?: number }
  | { e: 'playerDie'; cause: string; kind: DeathKind; pid?: number; fromWreck?: boolean }
  | { e: 'playerDown'; cause: string; kind: DeathKind; pid: number }
  | { e: 'playerRevive'; pid: number; x: number; y: number }
  | { e: 'power'; pid: number; power: PowerId; x: number; y: number; levels?: number }
  | { e: 'cursed'; pid: number; curse: CurseKind | null }
  | { e: 'wallWarn'; x: number; y: number }
  | { e: 'wallDrop'; x: number; y: number }
  | { e: 'powerBurn'; x: number; y: number }
  /** Battle: a downed cadet's power-ups fly out over the arena (n of them). */
  | { e: 'powerScatter'; x: number; y: number; n: number }
  | { e: 'roundOver'; winner: number | null }
  | { e: 'survivalPortal'; x: number; y: number }
  | { e: 'kick'; x: number; y: number }
  | { e: 'bump'; x: number; y: number }
  | { e: 'laserCharge'; id: number }
  | { e: 'laserFire'; id: number }
  | { e: 'rev'; id: number }
  | { e: 'phase'; id: number }
  | { e: 'remote'; count: number }
  /** Wall Passer: a cadet into a brick (on) or out of it. */
  | { e: 'ghost'; on: boolean; pid?: number }
  | { e: 'teleport'; fromX: number; fromY: number; toX: number; toY: number; pair: number }
  | { e: 'quantum'; group: number; solid: boolean }
  /** size: the rock's footprint, 1 to 3 tiles across. */
  | { e: 'asteroidWarn'; x: number; y: number; size: 1 | 2 | 3 }
  | { e: 'impact'; x: number; y: number; style: Telegraph['style'] }
  | { e: 'trainWarn'; row: number }
  | { e: 'trainGo'; row: number }
  | { e: 'bossWake'; name: string }
  | { e: 'bossAttack'; what: string }
  | { e: 'bossHurt'; dmg: number }
  | { e: 'bossEnrage' }
  | { e: 'bossDie'; x: number; y: number }
  | { e: 'bossShot' }
  /** A boss starts charging a volley of projectiles. */
  | { e: 'bossCharge' }
  /**
   * A redesigned boss's moment (bossBrains.ts), for its sound and the view's effects: the claw thrown, catching you,
   * a stomp, a warp's warning and arrival, the nova out and back, the Flicker flickering out and calling its bolts, the
   * cage built and lit, a charge, a smash into a wall, tracks laid, goo flung and landing, a bomb kicked, a remote set
   * off, a big-meteor volley begun.
   */
  | { e: 'bossFx'; what: BossFx; x: number; y: number; fx?: number; fy?: number }
  | { e: 'special'; x: number; y: number }
  /** A boss drops an upgrade instead (the game layer picks which). */
  | { e: 'bossUpgrade'; x: number; y: number }
  /** The cadet picked up the boss's special (the level still ends through the portal). */
  | { e: 'rewardTaken' }
  | { e: 'win' }
  | { e: 'step' }
  | { e: 'toxic' }
  | { e: 'oxygenRefill'; pid: number }
  | { e: 'hookAim'; id: number }
  | { e: 'hookFire'; id: number }
  | { e: 'hooked'; id: number }
  | { e: 'slime' }
  | { e: 'knock'; power: number; pid?: number }
  | { e: 'oxygenLow'; pid: number }
  | { e: 'summon'; x: number; y: number }
  | { e: 'score'; points: number; x: number; y: number };

export interface Curse {
  hp: number;
  maxHp: number;
  /** Warned that it is about to give (owner: a hint that something bad will happen). */
  warned: boolean;
  /** Seconds left of the grace period after the warning (no damage meanwhile). */
  graceT?: number;
  broken: boolean;
  /** Void bots still to come out, and the time to the next one. */
  spawnLeft: number;
  spawnT: number;
  /** The reward has dropped. */
  rewarded: boolean;
}

export interface World {
  info: LevelInfo;
  load: Loadout;
  W: number;
  H: number;
  tiles: Uint8Array;
  /** Under soft bricks: 0 none, 1 gold, 2 portal, 3 the level's hidden upgrade. */
  hidden: Uint8Array;
  /** Quantum walls currently solid (1) or not (0), per cell. */
  qSolid: Uint8Array;
  /** openedAt: world time the portal unlocked (a hint glow shows on its brick 15 s later if still hidden). lookAt: when the way to it is looked at next (clearWay.ts). */
  portal: { x: number; y: number; revealed: boolean; open: boolean; openedAt?: number; lookAt?: number };
  /** What is being played. */
  mode: GameMode;
  /** Robot and boss HP multiplier (co-op: +50% per extra cadet, owner). */
  hpMult?: number;
  /** Every cadet in the level; `player` is the first of them (players[0]). */
  players: Player[];
  player: Player;
  bombs: Bomb[];
  explosions: Explosion[];
  /** Echo Bomb blasts still to burst a second time. */
  echoes: PendingEcho[];
  lingers: Linger[];
  robots: Robot[];
  boss: BossState | null;
  pickups: Pickup[];
  projectiles: Projectile[];
  telegraphs: Telegraph[];
  hazards: Hazards;
  /** Broken bricks this frame and recent (renderer debris). */
  time: number;
  status: 'play' | 'won' | 'lost';
  events: GameEvent[];
  rng: Rng;
  nextId: number;
  /** Gold collected this round (banked on a win). */
  roundGold: number;
  /** Robot distance field (to the player), recomputed periodically. */
  field: Int16Array;
  fieldGhost: Int16Array;
  fieldT: number;
  /**
   * Everything holds still for this long (owner, 2026-12-19: half a second after coming back from the Void Reaper's
   * spirit realm, to see where you are).
   */
  pauseT?: number;
  /** Visible columns (camera), set by the scene each frame. */
  viewX0: number;
  viewX1: number;
  /** Battle: rules and state (absent in the campaign). */
  battle?: BattleState;
  /** Survival: portals and the robots' growth (absent in the campaign). */
  survival?: SurvivalState;
  /** Hazards grow (Battle, Survival: Escalating): the campaign level whose version of the type is in play. */
  hazardLevel?: number;
  /** Same-screen split views: the column spans each view shows (when set, robots wake in any of them, not between). */
  viewSpans?: [number, number][];
  /** Robots killed (stats). */
  kills: number;
  bricksBroken: number;
  /** Multiplier on every scrap drop (0.5 on a replay of a cleared level: owner). */
  goldScale: number;
  /** Cells of bricks that are collapsing (seconds left): they still absorb flames completely (owner). */
  collapse: Map<number, number>;
  /** Length of that collapse window (seconds). */
  collapseTotal: number;
  /** Boss reward picked up. */
  rewardTaken: boolean;
  /** The boss's special is already owned (a replay): it drops extra scraps instead (owner). Set by the game layer. */
  rewardOwned: boolean;
  /** What the boss gives with no special to give (progress.ts bossPrize), set by the game layer. */
  bossPrize?: 'upgrade' | 'scraps';
  /**
   * Easter egg (owner): about one level in ten (rolled at level start, not tied to the level) the portal has hit
   * points. Blasting it to pieces unleashes 20 void bots, one a second; killing them all drops a rare permanent
   * upgrade, and picking it up wins the level. null = an ordinary portal.
   */
  curse: Curse | null;
  startX: number;
  startY: number;
}

export interface Input {
  /** Held direction (most recent press wins). */
  dir: Dir | null;
  /** Held movement vector (-1..1 per axis; both set for diagonals). Falls back to `dir` when absent. */
  mx?: number;
  my?: number;
  /** Bomb button pressed this tick. */
  bomb: boolean;
  /** Bomb button held down (owner: holding it keeps laying bombs, one every 0.3 s at most). */
  bombHeld?: boolean;
  /** Special button: pressed this tick / held / released this tick. */
  specialDown: boolean;
  specialHeld: boolean;
  specialUp: boolean;
}

export const NO_INPUT: Input = { dir: null, bomb: false, specialDown: false, specialHeld: false, specialUp: false };

export const cellIndex = (w: World, x: number, y: number): number => y * w.W + x;
export const inBounds = (w: World, x: number, y: number): boolean => x >= 0 && y >= 0 && x < w.W && y < w.H;
export const tileAt = (w: World, x: number, y: number): Tile =>
  (inBounds(w, x, y) ? w.tiles[y * w.W + x] : 3) as Tile;
