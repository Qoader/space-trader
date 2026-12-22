import { describe, expect, it } from 'vitest';
import { factionAt, neighbours } from './factions';
import { adjustReputation, meet, nextStanding, STANDINGS, standingFor } from './reputation';

describe('reputation', () => {
  it('maps values to standings, in order', () => {
    expect(standingFor(-100).id).toBe('hostile');
    expect(standingFor(-31).id).toBe('hostile');
    expect(standingFor(0).id).toBe('neutral');
    expect(standingFor(15).id).toBe('friendly');
    expect(standingFor(100).id).toBe('allied');
    expect(nextStanding(STANDINGS.at(-1)!)).toBeNull();
    for (let i = 1; i < STANDINGS.length; i++)
      expect(STANDINGS[i]!.saleBonus).toBeGreaterThanOrEqual(STANDINGS[i - 1]!.saleBonus);
  });

  it('spills over: pact partners gain, enemies lose', () => {
    // Find a seed whose home faction has both an ally and an enemy.
    for (let seed = 1; seed < 100; seed++) {
      const home = factionAt(seed, { x: 0, y: 0 });
      const around = neighbours(seed, home);
      const ally = around.find((n) => n.relation === 'pact');
      const enemy = around.find((n) => n.relation === 'war');
      if (!ally || !enemy) continue;
      const { reputation, changes } = adjustReputation({}, seed, home.id, 10);
      expect(reputation[home.id]).toBe(10);
      expect(reputation[ally.faction.id]).toBe(5);
      expect(reputation[enemy.faction.id]).toBe(-5);
      expect(changes[0]!.faction.id).toBe(home.id);
      return;
    }
    throw new Error('No seed with both relations');
  });

  it('clamps to ±100 and records factions met', () => {
    const home = factionAt(1, { x: 0, y: 0 });
    const { reputation } = adjustReputation({ [home.id]: 95 }, 1, home.id, 20);
    expect(reputation[home.id]).toBe(100);
    expect(meet({}, 'f9_9')).toEqual({ f9_9: 0 });
    expect(meet({ f9_9: 30 }, 'f9_9', 5)).toEqual({ f9_9: 30 });
  });
});
