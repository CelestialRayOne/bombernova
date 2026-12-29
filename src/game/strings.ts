// Every player-facing string that is not a number.
import type { BasicUpgrade, BossKind, LevelType, RobotKind } from '../core/types';

export const BASIC_NAMES: Readonly<Record<BasicUpgrade, string>> = {
  damage: 'Flame Damage', hp: 'Max HP', range: 'Flame Range', speed: 'Move Speed', bombs: 'Bomb Capacity', fuse: 'Short Fuse',
};

export const TYPE_NAMES: Readonly<Record<LevelType, string>> = {
  regular: 'Space Station', ice: 'Ice Level', conveyor: 'Conveyor Level', teleport: 'Teleport Level', quantum: 'Quantum Level',
  laser: 'Laser Level', water: 'Water Level', asteroid: 'Asteroid Level', train: 'Train Level', toxic: 'Toxic Level',
};

export const TYPE_INTRO: Readonly<Record<LevelType, string>> = {
  regular: 'Blast every robot, then find the portal hidden under a brick.',
  ice: 'Frozen floor! You slide and keep your speed, diagonals too. Let go early to slow down: you cannot stop on a dime.',
  conveyor: 'Belts carry you, your bombs and your scraps along the arrows. With the belt you are faster, against it slower. Stand still and it carries you.',
  teleport: 'Step on a glowing pad to warp to the pad of the same colour. Step off before you can warp again. Some pads lead into sealed rooms.',
  quantum: 'Crystal walls flicker in and out of existence. They flash before they come back: get out of the way, or you are crushed!',
  laser: 'Red emitters link laser beams. Crossing a beam hurts, so cross quickly. Bricks and walls are safe, beams never move.',
  water: 'Underwater! Your oxygen bar drains for the whole level. Clear the level before it runs out.',
  asteroid: 'Asteroids fall close to you. A flashing target shows where each lands: step out of it! A direct hit kills you instantly! The shockwave knocks you back and impacts set off bombs.',
  train: 'Trains race along the tracks. When a track flashes red, a train is coming: get off it. A train hit is fatal!',
  toxic: 'Green pools slow you down and burn while you stand in them. There is always a dry way around. Robots do not mind them.',
};

export const ROBOT_NAMES: Readonly<Record<RobotKind, string>> = {
  walker: 'Walker Bot', laser: 'Laser Bot', hunter: 'Hunter Bot', charger: 'Charger Bot', phantom: 'Phantom Bot',
  // Internal id 'splitter'; it no longer splits (owner): the silver bomb-kicker.
  splitter: 'Kicker Bot', mini: 'Mini Bot', void: 'Void Bot',
};

export const ROBOT_INTRO: Readonly<Record<RobotKind, string>> = {
  walker: 'Slow and clumsy, but it never stops coming for you.',
  laser: 'Fires a laser when it lines up with you. Walls and bricks block the beam, bombs don\'t.',
  hunter: 'Wanders around until it spots you or gets hit, then rushes in. Tougher than most.',
  charger: 'Revs up when it lines up with you, then charges in a straight line, fast and hard. Dodge sideways!',
  phantom: 'Floats right through bricks. Hurt it and it rushes at you for a moment, through bombs and all.',
  splitter: 'A chrome bot that kicks bombs back at you when you line up with it. Watch where you leave your bombs!',
  mini: 'Small and fast.',
  void: 'It came from the portal. It does not stop.',
};

export const BOSS_TAUNTS: Readonly<Record<BossKind, string>> = {
  gearhead: 'GRIND. CRUSH. REPEAT.',
  hauler: 'Special delivery: one flattened cadet.',
  weaver: 'Space bends to my will.',
  flicker: 'Now you see me...',
  prism: 'Every colour of pain.',
  leviathan: 'The deep has teeth.',
  meteor: 'The sky is falling. On you.',
  locomotor: 'NEXT STOP: OBLIVION.',
  sludge: 'Have a taste of my sludge.',
  inferno: 'Feel the heat, little cadet.',
  hydra: 'Three heads, zero mercy.',
  hive: 'The swarm is endless.',
  solar: 'Bow before the sun.',
  reaper: 'Your oxygen ends here.',
  omega: 'I AM THE END OF ALL CADETS.',
};

/**
 * The few things to know going into each boss fight (owner, 2026-12-19: "a very small tutorial at the start of each
 * boss fight": what to avoid, what to do), shown under its banner for a few seconds.
 */
export const BOSS_TIPS: Readonly<Record<BossKind, readonly string[]>> = {
  gearhead: ['AVOID: the boxed lane: its claw flies down it, through walls, and drags you in', 'AVOID: standing close when it raises its foot to stomp'],
  hauler: ['AVOID: its outlined lane: it charges down it', 'DO: bomb it as it gets its breath back after a charge'],
  weaver: ['AVOID: standing still: it warps right beside you', 'DO: weave through its ring of orbs and clear its hunters'],
  flicker: ['DO: burn its bolts stuck in walls: called home, each one heals it', 'AVOID: its burst of 16 bolts when it stops and glows'],
  prism: ['AVOID: its laser cage: get near and it shuts you in for 15 s', 'AVOID: the marked lines of its cross beams'],
  leviathan: ['AVOID: its charge lane: it scoops you up and smashes you into a wall', 'DO: a charge that ends at a wall stuns it: bomb it then, triple damage'],
  meteor: ['AVOID: every marked cell: a meteor kills outright', 'DO: duck behind a wall from the blast that throws you back'],
  locomotor: ['AVOID: its lanes and the tracks: its charge kills like a train', 'DO: bomb it when it stops at the end of a run'],
  sludge: ['AVOID: its homing goo: it slows you down; walls stop it', 'AVOID: its trail: the sludge it leaves stays for good'],
  inferno: ['AVOID: the marked cells: its thrown bombs land there', 'AVOID: the line of a blinking remote bomb: it goes off as you cross it'],
  hydra: ['AVOID: its hook: a catch means a stomp that rolls over the screen', 'AVOID: its triple lasers and its head\'s charge; at half HP it splits in three'],
  hive: ['DO: break its four corner pillars first: they stop your flames', 'AVOID: its arms\' lines: they tear trenches that trap you'],
  solar: ['AVOID: its sight when it lights up: hide behind steel or burn', 'DO: bomb its blue star; its yellow star drinks your bombs as healing'],
  reaper: ['AVOID: its raised scythe: get well clear', 'AVOID: the lines of its black bombs: endless, and deadly', 'DO: in the spirit realm, destroy every void bot'],
  omega: ['DO: break its wrists, knees and head: nothing else hurts it', 'AVOID: where its foot comes down; hide behind steel from its stomp'],
};

export const TIPS: readonly string[] = [
  'Hold two directions at once to move diagonally.',
  'Steel blocks never break. Brick blocks crumble in one blast.',
  'Flames chain-react: one bomb can set off a whole line.',
  'Your own flames hurt you as much as they hurt robots. Keep your distance!',
  'Getting caught in a blast knocks you back. The closer to the bomb, the further you fly.',
  'Robots drop more scraps than bricks. Spend them in the Gear Shop.',
  'Robots can hit you from the next tile, even while you stand on your bomb.',
  'Bigger blast radius means more bricks per bomb.',
  "Robots switch off when they're off screen.",
  'A portal you find early stays locked until every robot is gone.',
  "Can't find the portal? Once every robot is destroyed, its brick glows.",
  'Upgrade your HP before tough levels: dying costs 5% of your scraps.',
];
