// Candidate-only sound sets for the dev preview: alternatives for a game sound, auditioned at /dev/preview.html.
// They are not game ids (src/platform/soundIds.ts), so the game never sees them. scripts/prep-sfx.mjs reads this file
// (like soundIds.ts) for the descriptions; a pick is installed into the target game id with scripts/use-sfx.mjs.
// CANDIDATE_MUSIC sets are music (files kept as they are, listed with the game's music); they have no target id yet.

/** The game id each candidate set is meant for. */
export const CANDIDATE_TARGET = {
  deathVoice: 'playerDeath',
  deathPowerDown: 'playerDeath',
  deathMetalCrash: 'playerDeath',
  deathShortCircuit: 'playerDeath',
  deathSting: 'playerDeath',
  deathBurn: 'playerDeathBurn',
} as const;

export const CANDIDATE_SFX = {
  deathVoice: 'Cadet dies (alternative): spoken death announcement / voice line ("game over", "you lose", death cries)',
  deathPowerDown: 'Cadet dies (alternative): robot / mech powering down, system failure, whine dying out',
  deathMetalCrash: 'Cadet dies (alternative): heavy metal crash, parts and debris falling (new recordings)',
  deathShortCircuit: 'Cadet dies (alternative): electrical sparks, short circuit burst, electric zap',
  deathSting: 'Cadet dies (alternative): dramatic game-over / defeat sting, dark impact with a tail',
  deathBurn: 'Cadet burnt by its own bomb: charred, then crumbles to ash (installs as playerDeathBurn; #1 installed)',
} as const;

export const CANDIDATE_MUSIC = {
  musicPool: 'Music pool: 50 CC0 darksynth / cyberpunk / synthwave tracks. Nine are in the game as the level-type tracks (owner, 2026-12-16); the new main menu song is still to pick',
  musicLoops: 'The level-type tracks where they loop: the last 8 s of each loop, then the 8 s after the join. Nothing to pick: listen for a bump (the first four are the least certain)',
} as const;
