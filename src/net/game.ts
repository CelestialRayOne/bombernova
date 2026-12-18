// A world as a game the online session can run (session.ts NetGame): one round of Battle, or a Survival run.
import { step } from '../core/sim';
import type { BotLevel } from '../core/modes';
import type { GameEvent, Input, World } from '../core/world';
import type { NetGame, SeatMode } from './session';
import { adopt, decodeWorld, encodeWorld, hashWorld, restore, snapshot, type Snapshot } from './state';

/** A player who left: its cadet is played by a bot this good from then on (choice: Normal, like Quick Match's). */
export const TAKEOVER_BOT: BotLevel = 'normal';

export class WorldGame implements NetGame {
  constructor(readonly world: World) {}

  step(inputs: readonly Input[]): void {
    step(this.world, inputs);
  }

  takeEvents(): GameEvent[] {
    const e = this.world.events;
    this.world.events = [];
    return e;
  }

  save(): Snapshot {
    return snapshot(this.world);
  }

  load(s: unknown): void {
    restore(this.world, s as Snapshot);
  }

  hash(): number {
    return hashWorld(this.world);
  }

  encode(): string {
    return encodeWorld(this.world);
  }

  decode(text: string): void {
    adopt(this.world, decodeWorld(text));
  }

  /** A cadet out of it (a wreck, through the portal) or a bot's plays by no input. */
  inputMatters(seat: number): boolean {
    const p = this.world.players[seat];
    return this.world.status === 'play' && !!p && (!p.dead || !!p.downed) && !p.won && !p.bot;
  }

  positions(): { x: number; y: number }[] {
    return this.world.players.map((p) => ({ x: p.x, y: p.y }));
  }

  /** A player who left: a bot plays their cadet (Battle; elsewhere it just stands). Nothing else changes a world. */
  seatChange(seat: number, mode: SeatMode): void {
    if (mode !== 'bot') return;
    const p = this.world.players[seat];
    if (!p || p.bot) return;
    if (this.world.mode === 'battle') p.bot = { level: TAKEOVER_BOT, think: 0.3 + seat * 0.05, path: [], goal: 'idle', layAtEnd: false, fled: false };
  }
}
