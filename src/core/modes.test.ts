import { describe, expect, it } from 'vitest';
import { battleProblem, defaultBattle, defaultModes, MAX_BATTLE_PLAYERS, sanitizeModes } from './modes';

describe('Battle and Survival setups (owner, 2026-12-15)', () => {
  it('defaults: no special type, Classic hazards, no time limit with sudden death off, 50% power-ups with 10% special, you and three bots', () => {
    const b = defaultBattle();
    expect(b.arena).toBe('regular');
    expect(b.hazards).toBe('classic');
    expect(b.suddenDeath).toBe(false);
    expect('roundTime' in b).toBe(false); // owner: rounds have no time limit
    expect(defaultModes().survival.hazards).toBe('escalating');
    expect(b.powerups).toBe(0.5);
    expect(b.specials).toBe(0.1);
    expect(b.slots).toHaveLength(MAX_BATTLE_PLAYERS);
    expect(b.slots.map((s) => s.kind)).toEqual(['player', 'bot', 'bot', 'bot', 'empty', 'empty', 'empty', 'empty']);
    expect(battleProblem(b)).toBe(null);
  });

  it('a saved setup comes back as saved; anything broken falls back to the default', () => {
    const saved = defaultModes();
    saved.battle.arena = 'asteroid';
    saved.battle.hazards = 'escalating';
    saved.battle.firstTo = 4;
    saved.battle.teams = true;
    saved.battle.slots[5] = { kind: 'bot', team: 1, bot: 'hard' };
    saved.survival.arena = 'random';
    saved.survival.hazards = 'classic';
    expect(sanitizeModes(JSON.parse(JSON.stringify(saved)))).toEqual(saved);

    const bad = sanitizeModes({
      battle: { arena: 'lava', firstTo: 9, powerups: 0.523, specials: 3, slots: [{ kind: 'bot' }, { kind: 'player', team: 9 }, { kind: 'alien' }] },
      survival: { arena: 42, hazards: 'wild' },
    });
    expect(bad.battle.arena).toBe('regular');
    expect(bad.battle.firstTo).toBe(3);
    expect(bad.battle.powerups).toBe(0.5); // rounded to 5% steps
    expect(bad.battle.specials).toBe(1);
    expect(bad.battle.slots[0]!.kind).toBe('player'); // slot 1 is always you
    // Friends on this PC may take other seats (game modes, milestone 5); a broken team or kind falls back.
    expect(bad.battle.slots[1]).toEqual({ kind: 'player', team: 1, bot: 'normal' });
    expect(bad.battle.slots[2]).toEqual({ kind: 'bot', team: 0, bot: 'normal' });
    expect(bad.survival.arena).toBe('regular');
    expect(bad.survival.hazards).toBe('escalating');
    expect(sanitizeModes(null)).toEqual(defaultModes());
  });

  it('a match needs two sides', () => {
    const b = defaultBattle();
    b.slots = b.slots.map((s, i) => (i === 0 ? s : { ...s, kind: 'empty' }));
    expect(battleProblem(b)).toMatch(/one more/);
    b.slots[1]!.kind = 'bot';
    b.teams = true;
    b.slots[0]!.team = 2;
    b.slots[1]!.team = 2;
    expect(battleProblem(b)).toMatch(/two teams/);
    b.slots[1]!.team = 0;
    expect(battleProblem(b)).toBe(null);
  });
});
