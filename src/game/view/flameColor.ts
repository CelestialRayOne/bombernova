// What colour a blast's flames are drawn in.
import type { Look } from '../../core/skins';
import type { Explosion } from '../../core/world';
import type { FlameColor } from '../art/fx';

/** `look`: the flame looks of the cadet whose blast it is (Cosmetics); nothing for a boss's. */
export function flameColor(ex: Pick<Explosion, 'owner' | 'golden' | 'echo' | 'tone'>, look: Pick<Look, 'flame' | 'goldOverFlame'> | null | undefined): FlameColor {
  // The Solar Tyrant's nova burns as sunfire, the Void Reaper's black bombs as void (owner, 2026-12-18).
  if (ex.tone === 'sun') return 'gold';
  if (ex.tone === 'void') return 'black';
  if (ex.owner === 'boss') return 'boss';
  const skin: FlameColor = look?.flame ?? 'fire';
  // An echo burns in the flame colour its cadet wears (owner, 2026-12-29), a golden bomb's too; blue with the usual
  // flames, whatever bomb it echoes (owner).
  if (ex.echo) return skin === 'fire' ? 'echo' : skin;
  // The colour worn wins over the Golden Flame unless the cadet lets the gold win (owner, 2026-12-17).
  return ex.golden && (skin === 'fire' || look!.goldOverFlame) ? 'gold' : skin;
}
