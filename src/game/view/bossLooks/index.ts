// Which rig draws which boss: the redesigned ten have their own (this folder), the rest the single-picture BossRig.
import type Phaser from 'phaser';
import type { BossKind } from '../../../core/types';
import type { BossState, World } from '../../../core/world';
import { BossRig } from '../rigs';
import { GearheadLook } from './gearhead';
import { FlickerLook } from './flicker';
import { HaulerLook } from './hauler';
import { InfernoLook } from './inferno';
import { HydraLook } from './hydra';
import { HiveLook } from './hive';
import { SolarLook } from './solar';
import { ReaperLook } from './reaper';
import { OmegaLook } from './omega';
import { LeviathanLook } from './leviathan';
import { LocomotorLook } from './locomotor';
import { MeteorLook } from './meteor';
import { PrismLook } from './prism';
import { SludgeLook } from './sludge';
import { WeaverLook } from './weaver';
import type { BossLook } from './look';

/** What the world view needs of a boss's rig. */
export interface BossView {
  readonly root: Phaser.GameObjects.Container;
  update(b: BossState, w: World, time: number): void;
  destroy(): void;
}

type LookClass = new (scene: Phaser.Scene, b: BossState) => BossLook;

export const LOOKS: Partial<Record<BossKind, LookClass>> = {
  gearhead: GearheadLook,
  hauler: HaulerLook,
  weaver: WeaverLook,
  flicker: FlickerLook,
  prism: PrismLook,
  leviathan: LeviathanLook,
  meteor: MeteorLook,
  locomotor: LocomotorLook,
  sludge: SludgeLook,
  inferno: InfernoLook,
  hydra: HydraLook,
  hive: HiveLook,
  solar: SolarLook,
  reaper: ReaperLook,
  omega: OmegaLook,
};

export function makeBossView(scene: Phaser.Scene, b: BossState): BossView {
  const L = LOOKS[b.kind];
  if (L) return new L(scene, b).start(b);
  const rig = new BossRig(scene, b);
  return { root: rig.root, update: (s, _w, time) => rig.update(s, time), destroy: () => rig.destroy() };
}
