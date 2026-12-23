import { describe, expect, it } from 'vitest';
import {
  dividend,
  MAX_STAKE,
  holdingPays,
  seizeHoldings,
  stakeCost,
  stakeValue,
  stakeYield,
  totalDividends,
  YIELD_FLOOR,
  YIELD_FULL
} from './investments';

describe('investments', () => {
  it('makes every level dearer and better paid, paying back only over about a thousand jumps', () => {
    for (const tech of [1, 3, 5]) {
      for (let level = 0; level < MAX_STAKE; level++) {
        expect(stakeCost(tech, level + 1)).toBeGreaterThan(stakeCost(tech, level));
        const gain = dividend(tech, level + 1) - dividend(tech, level);
        expect(gain).toBeGreaterThan(0);
        const payback = stakeCost(tech, level) / gain;
        expect(payback).toBeGreaterThan(800);
        expect(payback).toBeLessThan(1200);
      }
    }
  });

  it('pays a thousandth of what a stake cost, like 50 a jump on 50 000', () => {
    expect(stakeValue(1, 5)).toBeGreaterThan(50_000);
    expect(dividend(1, 5)).toBe(Math.round(stakeValue(1, 5) / 1000));
    expect(dividend(1, 1)).toBe(5);
  });

  it('adds up what all holdings pay', () => {
    const holding = {
      planetId: 'p',
      factionId: 'r0_0',
      planetName: 'P',
      systemName: 'S',
      techLevel: 1,
      level: 2
    };
    expect(totalDividends([holding, { ...holding, level: 1 }], { r0_0: 90 })).toBe(
      dividend(1, 2) + dividend(1, 1)
    );
  });

  it('pays in proportion to the standing: all to an ally, nothing from neutral down', () => {
    expect(stakeYield(YIELD_FULL)).toBe(1);
    expect(stakeYield(100)).toBe(1);
    expect(stakeYield(YIELD_FLOOR)).toBe(0);
    expect(stakeYield(0)).toBe(0);
    expect(stakeYield(-50)).toBe(0);
    const mid = (YIELD_FLOOR + YIELD_FULL) / 2;
    expect(stakeYield(mid)).toBeCloseTo(0.5);
    for (let r = YIELD_FLOOR; r < YIELD_FULL; r += 5)
      expect(stakeYield(r + 5)).toBeGreaterThan(stakeYield(r));
    const holding = {
      planetId: 'p',
      factionId: 'r0_0',
      planetName: 'P',
      systemName: 'S',
      techLevel: 3,
      level: 5
    };
    expect(holdingPays(holding, 90)).toBe(dividend(3, 5));
    expect(holdingPays(holding, 10)).toBe(0);
    expect(totalDividends([holding], {})).toBe(0);
  });

  it('lets a faction seize only the stakes it sold', () => {
    const base = { planetName: 'P', systemName: 'S', techLevel: 1, level: 1 };
    const a = { ...base, planetId: 'a', factionId: 'r1_0' };
    const b = { ...base, planetId: 'b', factionId: 'r1_1' };
    expect(seizeHoldings([a, b], 'r1_0')).toEqual({ kept: [b], seized: [a] });
  });
});
