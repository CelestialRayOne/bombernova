// Every sound and music slot in the game. Files: src/assets/sfx/<id>-<n>.wav (variants) and
// src/assets/music/<id>.mp3. The owner picks each from 20 CC0 candidates at /dev/preview.html.

export const SFX = {
  bombPlace: 'Laying a bomb: low, dull metal thud (not sharp)',
  fuse: 'Bomb fuse: burning fuse, fiery sizzle (not electric)',
  explode: 'Bomb explosion: authentic, punchy, short real explosion (no 8-bit)',
  explodeBig: 'Golden bomb explosion: bigger, brighter boom',
  brickBreak: 'Cracked stone/brick block destroyed: stone crumbling with rubble',
  gold: 'Gold picked up: bright coin chime',
  portalReveal: 'Portal uncovered under a crate: sci-fi shimmer',
  portalOpen: 'Portal unlocked (all robots dead): rising energy whoosh',
  levelWin: 'Level won: short triumphant jingle',
  levelLose: 'Level lost: short sad jingle',
  playerHurt: 'Cadet takes damage: like old playerHurt #6',
  playerDeath: 'Cadet dies: strong, heavy metal crash, parts scattering on the floor',
  playerDeathCrash: 'Cadet dies from a hit (alternative to the playerDeath pack): heavy metal crash',
  playerDeathShutdown: 'Cadet dies from lasers, sludge, oxygen...: powering down',
  playerDeathBurn: 'Cadet burnt by its own bomb: metal + fire (carbonised, crumbles to ash)',
  robotHurt: 'Robot takes damage: fire on metal, metal + fire (3 variants)',
  robotDeath: 'Robot destroyed: tin/metal crash, more complex and a bit longer',
  robotAttack: 'Robot melee hit lands on the cadet: metal clank',
  robotSwing: 'Robot starts a melee swing (every attack): mechanical swipe / whoosh',
  laserCharge: 'Red robot charging its laser: rising whine',
  laserFire: 'Red robot laser shot: zap',
  chargerRev: 'Orange robot revving before its dash: futuristic sci-fi rev (cut when the dash starts)',
  chargerDash: 'Orange robot dashing forward: sci-fi thrust / boost',
  phantomPhase: 'Purple robot phasing: sci-fi warp-down sweep',
  splitterSplit: 'Pink robot splitting in two: clanking metal',
  kick: 'Kicking a bomb: solid kick thump',
  bombBump: 'Kicked bomb stops against a wall: thud',
  remoteClick: 'Remote detonator pressed: click and beep',
  wallPass: 'Wall passer activated: phase whoosh',
  teleport: 'Teleport pad used: dry sci-fi zap or warp (no reverb)',
  slime: 'Slime skates trail: wet squelch',
  quantum: 'Quantum wall flickering back in: sci-fi charge-up',
  beamHum: 'Laser hazard beam: electric hum loop (clean, no static)',
  conveyor: 'Conveyor belt: real conveyor belt loop',
  oxygenAlarm: 'Oxygen running low: alarm beep',
  bubbles: 'Underwater bubbles',
  asteroidWarn: 'Asteroid incoming: warning whistle or alarm',
  trainWarn: 'Train about to pass: horn or bell',
  trainPass: 'Train rushing past: fast whoosh and rumble',
  toxic: 'Walking in toxic pool: acid sizzle',
  bossRoar: 'Boss appears or enrages: robotic, mechanical (not necessarily a roar)',
  bossShot: 'Boss fires: heavy blaster shot',
  bossStomp: 'Boss stomp: ground slam',
  bossDeath: 'Boss destroyed: big mechanical explosion',
  powerup: 'Special power-up picked up: fanfare or magical pickup',
  uiClick: 'Menu button click',
  uiBuy: 'Upgrade bought: cash register or upgrade chime',
  uiError: 'Not enough gold: error buzz',
  footstep: 'Cadet footstep: clank or boink on metal',
} as const;

export const MUSIC = {
  musicMenu: 'Main menu and workshop music: synthwave loop at a constant level',
  musicLevel: 'Level music: synthwave loop, a little quieter than the others',
  musicLevel2: 'Second level music, used on special levels: synthwave loop',
  musicBoss: 'Boss level music (one of three, random per fight): dramatic synthwave',
  musicBoss2: 'Boss level music, second option',
  musicBoss3: 'Boss level music, third option',
} as const;

export type SfxId = keyof typeof SFX;
export type MusicId = keyof typeof MUSIC;
export const SFX_IDS = Object.keys(SFX) as SfxId[];
export const MUSIC_IDS = Object.keys(MUSIC) as MusicId[];
