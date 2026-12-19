// Every boss move's own sound (owner, 2026-12-19: "20 sound examples for every single sound you recycled for bosses").
// The moves were voiced from the game's ordinary sounds, pitched to the boss (PlayScene's BOSS_FX_SFX); each now has
// an id of its own in src/platform/soundIds.ts, one per boss and move, picked by the owner at /dev/preview.html. Until
// a pick is installed for one, the recycled sound plays as before; once it is, the new one plays at its own pitch.
import type { BossKind } from '../core/types';
import type { BossFx } from '../core/world';
import type { SfxId } from '../platform';

/** Each boss's moves (the bossFx it sends) and the sound id of each. */
export const BOSS_MOVE_SFX: { readonly [K in BossKind]?: Readonly<Partial<Record<BossFx, SfxId>>> } = {
  gearhead: { hookAim: 'bossGearheadHookAim', hookThrow: 'bossGearheadHookThrow', hooked: 'bossGearheadHooked', stompWarn: 'bossGearheadStompWarn' },
  hauler: { walls: 'bossHaulerWalls', chargeAim: 'bossHaulerChargeAim', charge: 'bossHaulerCharge', smash: 'bossHaulerSmash' },
  weaver: { warpWarn: 'bossWeaverWarpWarn', warp: 'bossWeaverWarp', nova: 'bossWeaverNova', novaBack: 'bossWeaverNovaBack' },
  flicker: {
    flicker: 'bossFlickerPhase', bolt: 'bossFlickerBolt', boltStick: 'bossFlickerBoltStick', recall: 'bossFlickerRecall', heal: 'bossFlickerHeal',
    channel: 'bossFlickerChannel', flickerNova: 'bossFlickerNova',
  },
  prism: { laser: 'bossPrismLaser', cageWarn: 'bossPrismCageWarn', cage: 'bossPrismCage', cageEnd: 'bossPrismCageEnd' },
  leviathan: { chargeAim: 'bossLeviathanChargeAim', charge: 'bossLeviathanCharge', hooked: 'bossLeviathanHorns', smash: 'bossLeviathanSmash', stun: 'bossLeviathanStun' },
  meteor: { meteors: 'bossMeteorCall', big2: 'bossMeteorBig2', big3: 'bossMeteorBig3' },
  locomotor: { tracks: 'bossLocomotorTracks', chargeAim: 'bossLocomotorChargeAim', charge: 'bossLocomotorCharge', smash: 'bossLocomotorSmash' },
  sludge: { goo: 'bossSludgeGoo', gooHit: 'bossSludgeGooHit' },
  inferno: { bombs: 'bossInfernoBombs', kickBomb: 'bossInfernoKick', remote: 'bossInfernoRemote' },
  hydra: {
    chargeAim: 'bossHydraChargeAim', charge: 'bossHydraCharge', smash: 'bossHydraSmash', lasers: 'bossHydraLasers', hookAim: 'bossHydraHookAim',
    hookThrow: 'bossHydraHookThrow', hooked: 'bossHydraHooked', lift: 'bossHydraLift', wave: 'bossHydraWave', split: 'bossHydraSplit',
    clearStomp: 'bossHydraOpening',
  },
  hive: {
    chargeAim: 'bossHiveArmsAim', arms: 'bossHiveArms', partBreak: 'bossHivePillarBreak', pillar: 'bossHiveCoil', zap: 'bossHiveZap',
    hiveBots: 'bossHiveRelease', trench: 'bossHiveTrench',
  },
  solar: {
    laser: 'bossSolarNovaWarn', nova8: 'bossSolarNova', flare: 'bossSolarFlare', sunburn: 'bossSolarSunburn', blue: 'bossSolarBlue',
    yellow: 'bossSolarYellow', heal: 'bossSolarHeal',
  },
  reaper: {
    tpOut: 'bossReaperTpOut', tpIn: 'bossReaperTpIn', reapWarn: 'bossReaperRaise', reap: 'bossReaperReap', chaos: 'bossReaperChaos',
    behind: 'bossReaperBehind', realm: 'bossReaperRealm', realmEnd: 'bossReaperRealmEnd', stun: 'bossReaperStun',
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

export interface BossSound {
  id: SfxId;
  vol: number;
  /** The recycled sound's pitch; none for a move's own sound (it plays as picked). */
  rate?: number;
}

/**
 * What to play for a boss's move: its own sound once installed (at the recycled one's volume, which set how much the
 * move stands out), else the recycled sound as before; null if the move has neither.
 */
export function bossMoveSound(kind: BossKind | undefined, what: BossFx, recycled: Recycled | undefined, has: (id: SfxId) => boolean): BossSound | null {
  const own = kind ? BOSS_MOVE_SFX[kind]?.[what] : undefined;
  if (own && has(own)) return { id: own, vol: recycled?.[1] ?? 1 };
  return recycled ? { id: recycled[0], vol: recycled[1], rate: recycled[2] } : null;
}

/** A sound of its own once installed, else the one it stood in for (with that one's pitch). */
export function ownOr(own: SfxId, recycled: SfxId, rate: number | undefined, has: (id: SfxId) => boolean): { id: SfxId; rate?: number } {
  return has(own) ? { id: own } : { id: recycled, ...(rate === undefined ? {} : { rate }) };
}
