// The redesigned bosses' painted parts (levels 10 to 100), one painter per boss.
import type { BossKind } from '../../../core/types';
import type { PartSpec } from '../cadet';
import { gearheadParts } from './gearhead';
import { haulerParts } from './hauler';
import { weaverParts } from './weaver';
import { flickerParts } from './flicker';
import { prismParts } from './prism';
import { leviathanParts } from './leviathan';
import { meteorParts } from './meteor';
import { locomotorParts } from './locomotor';
import { sludgeParts } from './sludge';
import { infernoParts } from './inferno';

export const BOSS_ART: Partial<Record<BossKind, () => PartSpec[]>> = {
  gearhead: gearheadParts,
  hauler: haulerParts,
  weaver: weaverParts,
  flicker: flickerParts,
  prism: prismParts,
  leviathan: leviathanParts,
  meteor: meteorParts,
  locomotor: locomotorParts,
  sludge: sludgeParts,
  inferno: infernoParts,
};
