import { describe, expect, it } from 'vitest';
import { findFaction, neighbours } from './factions';
import { generateGalaxy } from '../world/galaxy';
import {
  adjustReputation,
  meet,
  nextStanding,
  SALE_REP_CAP,
  saleReputation,
  STANDINGS,
  standingFor
} from './reputation';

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
      const galaxy = generateGalaxy(seed);
      const home = findFaction(galaxy, 'r0_0');
      const around = neighbours(galaxy, home);
      const ally = around.find((n) => n.relation === 'pact');
      const enemy = around.find((n) => n.relation === 'war');
      if (!ally || !enemy) continue;
      const { reputation, changes } = adjustReputation({}, galaxy, home.id, 10);
      expect(reputation[home.id]).toBe(10);
      expect(reputation[ally.faction.id]).toBe(5);
      expect(reputation[enemy.faction.id]).toBe(-5);
      expect(changes[0]!.faction.id).toBe(home.id);
      return;
    }
    throw new Error('No seed with both relations');
  });

  it('clamps to ±100 and records factions met', () => {
    const galaxy = generateGalaxy(1);
    const home = findFaction(galaxy, 'r0_0');
    const { reputation } = adjustReputation({ [home.id]: 95 }, galaxy, home.id, 20);
    expect(reputation[home.id]).toBe(100);
    expect(meet({}, 'f9_9')).toEqual({ f9_9: 0 });
    expect(meet({ f9_9: 30 }, 'f9_9', 5)).toEqual({ f9_9: 30 });
  });
});

describe('standing from sales', () => {
  it('grows with the profit, not the number of sales', () => {
    const whole = saleReputation(240, 1, false);
    expect(whole).toBe(2);
    const split = Array.from({ length: 30 }, () => saleReputation(8, 1, false)).reduce(
      (a, b) => a + b,
      0
    );
    expect(split).toBeLessThan(whole);
  });

  it('scales with the market’s tech level, caps one sale, and doubles for merchants', () => {
    expect(saleReputation(240, 2, false)).toBe(0.2);
    expect(saleReputation(1e9, 1, false)).toBe(SALE_REP_CAP);
    expect(saleReputation(120, 1, true)).toBe(2);
    expect(saleReputation(-50, 1, true)).toBe(0);
  });
});
