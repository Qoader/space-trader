import { describe, expect, it } from 'vitest';
import { findFaction, neighbours } from './factions';
import { generateGalaxy } from '../world/galaxy';
import {
  hostilityGrade,
  HOSTILE_BELOW,
  VENGEFUL_BELOW,
  LOATHING_FROM,
  adjustReputation,
  DRIFT_PER_JUMP,
  driftReputation,
  GIFT_GAIN,
  giftCost,
  meet,
  purchaseReputation,
  RAID_PENALTY,
  RAIDED_STANDING,
  raidReputation,
  nextStanding,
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
    const whole = saleReputation(400, 1, false);
    expect(whole).toBe(2);
    const split = Array.from({ length: 50 }, () => saleReputation(8, 1, false)).reduce(
      (a, b) => a + b,
      0
    );
    expect(split).toBeLessThan(whole);
  });

  it('scales with the gas tier, has no cap to split around, and doubles for merchants', () => {
    expect(saleReputation(400, 2, false)).toBe(0.2);
    const big = saleReputation(200_000, 3, false);
    const chunks = Array.from({ length: 10 }, () => saleReputation(20_000, 3, false));
    expect(chunks.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(big);
    expect(saleReputation(200, 1, true)).toBe(2);
    expect(saleReputation(-50, 1, true)).toBe(0);
  });
});

describe('purchase reputation', () => {
  it('earns half what a gift of the same price would', () => {
    const gift = giftCost(2, 20);
    expect(purchaseReputation(2, 20, gift)).toBeCloseTo(GIFT_GAIN / 2);
    expect(purchaseReputation(2, 20, gift / 4)).toBeCloseTo(GIFT_GAIN / 8, 1);
  });

  it('drifts every standing toward neutral, a point every ten jumps, and stops there', () => {
    const galaxy = generateGalaxy(1);
    expect(DRIFT_PER_JUMP * 10).toBeCloseTo(1);
    let reputation: Record<string, number> = { r0_0: 80 };
    for (let i = 0; i < 10; i++) reputation = driftReputation(reputation, galaxy).reputation;
    expect(reputation.r0_0).toBe(79);
    for (let i = 0; i < 1000; i++) reputation = driftReputation(reputation, galaxy).reputation;
    expect(reputation.r0_0).toBe(0);
    expect(driftReputation(reputation, galaxy).changes).toEqual([]);
  });

  it('lets grudges fade too, without spilling over', () => {
    const galaxy = generateGalaxy(1);
    const { reputation, changes } = driftReputation({ r0_0: -40 }, galaxy);
    expect(reputation.r0_0).toBe(-39.9);
    expect(changes).toHaveLength(1);
    expect(driftReputation({ r0_0: 0.05 }, galaxy).reputation.r0_0).toBe(0);
  });
});

describe('raids on a power’s ships', () => {
  it('turn it hostile at once, then cost more with every attack', () => {
    for (const from of [80, 10, 0, -20]) {
      const to = from + raidReputation(from).delta;
      expect(to).toBe(RAIDED_STANDING);
      expect(standingFor(to).id).toBe('hostile');
    }
    expect(raidReputation(RAIDED_STANDING).delta).toBe(-RAID_PENALTY);
    expect(raidReputation(-90).delta).toBe(-RAID_PENALTY);
  });

  it('spill only the penalty over to its neighbours', () => {
    expect(raidReputation(80).spill).toBe(-RAID_PENALTY);
  });
});

describe('a power that hates the captain', () => {
  it('builds its ships no heavier while it is Wary or better', () => {
    for (const r of [100, 10, 0, -15, HOSTILE_BELOW]) expect(hostilityGrade(r)).toBe(0);
  });

  it('builds them a grade heavier at Hostile, two at Vengeful, three at the bottom', () => {
    expect(hostilityGrade(HOSTILE_BELOW - 0.1)).toBe(1);
    expect(hostilityGrade(VENGEFUL_BELOW)).toBe(2);
    expect(hostilityGrade(LOATHING_FROM)).toBe(3);
    expect(hostilityGrade(-100)).toBe(3);
  });

  it('never builds them lighter as the standing falls', () => {
    for (let r = 100; r > -100; r -= 0.5)
      expect(hostilityGrade(r - 0.5)).toBeGreaterThanOrEqual(hostilityGrade(r));
  });
});
