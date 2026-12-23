// How the sound effects sit in the mix, apart from the audio code itself (src/platform/audio.ts), so the dev tools
// (scripts/use-sound.mjs builds a boss move's sound from what the game plays for it now) read the same numbers.
import type { SfxId } from './soundIds';

/** Base mix levels per sound (recordings are normalised; this balances them). Any other sound: 0.7. */
export const LEVEL: Partial<Record<SfxId, number>> = {
  explode: 0.85, explodeBig: 0.95, footstep: 0.22, fuse: 0.35, gold: 0.55, bombPlace: 0.6, beamHum: 0.3, conveyor: 0.12,
  bubbles: 0.35, robotHurt: 0.5, uiClick: 0.5, slime: 0.4, toxic: 0.45, quantum: 0.55,
};

/** A sound's base mix level (the dev sound picker plays a boss move's current sound at the loudness the game gives it). */
export function sfxLevel(id: SfxId): number {
  return LEVEL[id] ?? 0.7;
}

/**
 * Sounds whose variants play in turn, not at random (owner, 2026-12-20: "#5 and #6 (alternate)", the Hydra's lift
 * "alternate the first two"; 2026-12-23: a dying boss's three big blasts, "alternate them").
 */
export const IN_TURN: ReadonlySet<SfxId> = new Set<SfxId>(['bossSludgeGooHit', 'bossHydraLift', 'bossDeathBlast']);
