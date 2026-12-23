// Every boss move's own sound (owner, 2026-12-19: "20 sound examples for every single sound you recycled for bosses").
// The moves were voiced from the game's ordinary sounds, pitched to the boss (PlayScene's BOSS_FX_SFX); each now has
// an id of its own in src/platform/soundIds.ts, one per boss and move, picked by the owner at /dev/preview.html. Until
// a pick is installed for one, the recycled sound plays as before; once it is, the new one plays at its own pitch.
import type { BossKind } from '../core/types';
import type { BossFx } from '../core/world';
import type { SfxId } from '../platform';

/**
 * Each boss's moves (the bossFx it sends) and the sound id of each; null: the move makes no sound (owner, 2026-12-20:
 * the charge-ups that last a fraction of a second, the Prism's cage lighting (its warning's sound now runs up to it),
 * the Nano Hive's coil showing (its pillar breaking already sounds); the Void Reaper's hops beginning, 2026-12-23: each
 * black bomb sounds instead; the realm itself, whose sound runs up to it from the cut).
 */
export const BOSS_MOVE_SFX: { readonly [K in BossKind]?: Readonly<Partial<Record<BossFx, SfxId | null>>> } = {
  gearhead: { hookAim: 'bossGearheadHookAim', hookThrow: 'bossGearheadHookThrow', hooked: 'bossGearheadHooked', stompWarn: 'bossGearheadStompWarn' },
  hauler: { walls: 'bossHaulerWalls', chargeAim: 'bossHaulerChargeAim', charge: 'bossHaulerCharge', smash: 'bossHaulerSmash' },
  weaver: { warpWarn: 'bossWeaverWarpWarn', warp: 'bossWeaverWarp', nova: 'bossWeaverNova', novaBack: 'bossWeaverNovaBack' },
  flicker: {
    flicker: 'bossFlickerPhase', bolt: 'bossFlickerBolt', boltStick: 'bossFlickerBoltStick', recall: 'bossFlickerRecall', heal: 'bossFlickerHeal',
    channel: 'bossFlickerChannel', flickerNova: 'bossFlickerNova',
  },
  prism: { laser: 'bossPrismLaser', cageWarn: 'bossPrismCageWarn', cage: null, cageEnd: 'bossPrismCageEnd' },
  leviathan: { chargeAim: null, charge: 'bossLeviathanCharge', hooked: 'bossLeviathanHorns', smash: 'bossLeviathanSmash', stun: 'bossLeviathanStun' },
  meteor: { meteors: 'bossMeteorCall', big2: 'bossMeteorBig2', big3: 'bossMeteorBig3' },
  locomotor: { tracks: 'bossLocomotorTracks', chargeAim: null, charge: 'bossLocomotorCharge', smash: 'bossLocomotorSmash' },
  sludge: { goo: 'bossSludgeGoo', gooHit: 'bossSludgeGooHit' },
  inferno: { bombs: 'bossInfernoBombs', kickBomb: 'bossInfernoKick', remote: 'bossInfernoRemote' },
  hydra: {
    chargeAim: null, charge: 'bossHydraCharge', smash: 'bossHydraSmash', lasers: 'bossHydraLasers', hookAim: null,
    hookThrow: 'bossHydraHookThrow', hooked: 'bossHydraHooked', lift: 'bossHydraLift', wave: 'bossHydraWave', split: 'bossHydraSplit',
    clearStomp: 'bossHydraOpening',
  },
  hive: {
    chargeAim: null, arms: 'bossHiveArms', partBreak: 'bossHivePillarBreak', pillar: null, zap: 'bossHiveZap',
    hiveBots: 'bossHiveRelease', trench: 'bossHiveTrench',
  },
  solar: {
    laser: 'bossSolarNovaWarn', nova8: 'bossSolarNova', flare: 'bossSolarFlare', sunburn: 'bossSolarSunburn', blue: 'bossSolarBlue',
    yellow: 'bossSolarYellow', heal: 'bossSolarHeal',
  },
  reaper: {
    tpOut: 'bossReaperTpOut', tpIn: 'bossReaperTpIn', reapWarn: 'bossReaperRaise', reap: 'bossReaperReap', chaos: null, chaosBomb: 'bossReaperChaos',
    behind: 'bossReaperBehind', cut: 'bossReaperRealm', realm: null, realmEnd: 'bossReaperRealmEnd', stun: 'bossReaperStun',
  },
  omega: {
    lift: 'bossOmegaLift', shock: 'bossOmegaShock', footfall: 'bossOmegaFootfall', laser: 'bossOmegaLaser', hookThrow: 'bossOmegaReach',
    grab: 'bossOmegaGrab', immune: 'bossOmegaImmune', partBreak: 'bossOmegaPartBreak', nuke: 'bossOmegaNuke', nukeHit: 'bossOmegaNukeHit',
  },
};

/** Every boss's death (bossDeath.ts): the blow, the small blasts crackling over it, its three big blasts. */
export const BOSS_DEATH_SFX = { blow: 'bossDeathBlow', crackle: 'bossDeathCrackle', blast: 'bossDeathBlast' } as const satisfies Record<string, SfxId>;

/** A recycled sound as BOSS_FX_SFX plays it: the id, its volume, its pitch. */
export type Recycled = readonly [SfxId, number, number];

/**
 * Each boss move's recycled sound: the clip, its volume and its pitch (playback rate). It plays until the owner installs
 * the move's own sound (bossSfx.ts), which then plays at this volume.
 */
export const BOSS_FX_SFX: Readonly<Partial<Record<BossFx, Recycled>>> = {
  hookAim: ['chargerRev', 0.8, 0.7],
  hookThrow: ['chargerDash', 0.9, 0.75],
  hooked: ['robotAttack', 1, 0.7],
  stompWarn: ['robotSwing', 0.8, 0.6],
  walls: ['bombBump', 0.8, 0.6],
  chargeAim: ['chargerRev', 1, 0.65],
  charge: ['chargerDash', 1, 0.7],
  smash: ['bossStomp', 0.9, 0.9],
  stun: ['robotHurt', 0.8, 0.6],
  warpWarn: ['phantomPhase', 0.9, 0.7],
  warp: ['teleport', 1, 0.7],
  nova: ['bossShot', 1, 0.75],
  novaBack: ['wallPass', 0.6, 0.8],
  flicker: ['phantomPhase', 0.7, 1.3],
  bolt: ['laserFire', 0.6, 1.4],
  boltStick: ['bombBump', 0.35, 1.5],
  recall: ['quantum', 0.9, 0.8],
  heal: ['powerup', 0.6, 0.7],
  cageWarn: ['laserCharge', 1, 0.6],
  cage: ['laserFire', 1, 0.6],
  cageEnd: ['laserCharge', 0.7, 0.4],
  // Owner, 2026-12-19: the Flicker's nova, its channel then the burst; the Hydra's opening stomp.
  channel: ['laserCharge', 0.85, 1.25],
  flickerNova: ['laserFire', 1, 1.1],
  clearStomp: ['bossStomp', 1, 0.55],
  // The Nano Hive: its guarded body letting out chargers, the floor its arms crossed tearing open.
  hiveBots: ['splitterSplit', 0.85, 0.7],
  trench: ['brickBreak', 0.9, 0.4],
  laser: ['laserCharge', 0.8, 0.9],
  meteors: ['asteroidWarn', 0.5, 1.2],
  big2: ['asteroidWarn', 0.8, 0.85],
  big3: ['asteroidWarn', 1, 0.6],
  tracks: ['trainWarn', 1, 0.8],
  goo: ['slime', 0.9, 0.6],
  gooHit: ['slime', 1, 0.8],
  // Owner, 2026-12-20: the Inferno Core lays its bombs with the cadet's own sound.
  bombs: ['bombPlace', 0.9, 1],
  kickBomb: ['kick', 1, 0.8],
  remote: ['remoteClick', 1, 0.8],
  // Bosses 11 to 15 (owner, 2026-12-18).
  split: ['splitterSplit', 1, 0.5],
  lasers: ['laserCharge', 0.9, 0.8],
  lift: ['robotSwing', 0.9, 0.45],
  wave: ['bossStomp', 1, 0.7],
  shock: ['bossStomp', 1, 0.55],
  footfall: ['bossStomp', 0.6, 0.6],
  pillar: ['brickBreak', 1, 0.5],
  partBreak: ['brickBreak', 1, 0.6],
  zap: ['laserFire', 0.7, 1.6],
  arms: ['chargerDash', 1, 0.5],
  immune: ['bombBump', 0.5, 1.4],
  blue: ['quantum', 0.8, 1.2],
  yellow: ['quantum', 0.8, 0.8],
  nova8: ['explodeBig', 0.8, 0.9],
  flare: ['beamHum', 1, 0.7],
  sunburn: ['explodeBig', 1, 0.6],
  tpOut: ['teleport', 0.8, 0.7],
  tpIn: ['phantomPhase', 0.8, 0.7],
  reapWarn: ['robotSwing', 1, 0.5],
  reap: ['robotAttack', 1, 0.6],
  // Owner, 2026-12-23: once for each black bomb, not once as the hops begin.
  chaosBomb: ['phantomPhase', 1, 0.5],
  behind: ['phantomPhase', 1, 0.4],
  // Owner, 2026-12-23: from its cut to the realm, while the cadets power down.
  cut: ['bossRoar', 1, 0.6],
  realmEnd: ['portalOpen', 1, 0.8],
  nuke: ['asteroidWarn', 1, 0.5],
  nukeHit: ['explodeBig', 1, 0.45],
  grab: ['chargerDash', 0.9, 0.75],
};

/**
 * What every boss's death borrowed (PlayScene's bossDie): the blow and the big blasts are explodeBig, the small blasts
 * crackling over it explode; the crackle's pitch and volume are the middle of what it plays (pitch 1.1-1.5, volume
 * 0.35-0.59 rising). The blow's pitch is the game's usual small variation, played here at 1.
 */
export const BOSS_DEATH_RECYCLED = {
  blow: ['explodeBig', 0.8, 1],
  crackle: ['explode', 0.47, 1.3],
  blast: ['explodeBig', 1, 0.85],
} as const satisfies Record<keyof typeof BOSS_DEATH_SFX, Recycled>;

/**
 * The sound a boss move's own id stands in for: what the game plays for it now (owner, 2026-12-19: "include the current
 * sound as the first sound so I can tell the difference", the picker's row 00). Undefined for any other id.
 */
export function recycledFor(own: SfxId): Recycled | undefined {
  for (const k of Object.keys(BOSS_DEATH_SFX) as (keyof typeof BOSS_DEATH_SFX)[]) if (BOSS_DEATH_SFX[k] === own) return BOSS_DEATH_RECYCLED[k];
  for (const moves of Object.values(BOSS_MOVE_SFX)) {
    for (const [what, id] of Object.entries(moves ?? {})) if (id === own) return BOSS_FX_SFX[what as BossFx];
  }
  return undefined;
}

export interface BossSound {
  id: SfxId;
  vol: number;
  /** The playback rate: the recycled sound's pitch, 1 for a move's own sound (it plays as picked). */
  rate?: number;
}

/**
 * What to play for a boss's move: its own sound once installed (at the recycled one's volume, which set how much the
 * move stands out), else the recycled sound as before; null if the move has neither.
 */
export function bossMoveSound(kind: BossKind | undefined, what: BossFx, recycled: Recycled | undefined, has: (id: SfxId) => boolean): BossSound | null {
  const own = kind ? BOSS_MOVE_SFX[kind]?.[what] : undefined;
  if (own === null) return null;
  // At exactly the pitch it was picked at (owner, 2026-12-20: pitches and speeds set to the percent; the Prism's cage
  // warning timed to its light-up), as the recycled sounds always played: no random variation.
  if (own && has(own)) return { id: own, vol: recycled?.[1] ?? 1, rate: 1 };
  return recycled ? { id: recycled[0], vol: recycled[1], rate: recycled[2] } : null;
}

/** A sound of its own once installed, else the one it stood in for (with that one's pitch). */
export function ownOr(own: SfxId, recycled: SfxId, rate: number | undefined, has: (id: SfxId) => boolean): { id: SfxId; rate?: number } {
  return has(own) ? { id: own } : { id: recycled, ...(rate === undefined ? {} : { rate }) };
}
