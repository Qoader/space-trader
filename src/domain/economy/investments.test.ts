import { describe, expect, it } from 'vitest';
import {
  dividend,
  MAX_STAKE,
  seizeHoldings,
  stakeCost,
  stakeValue,
  totalDividends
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
    expect(totalDividends([holding, { ...holding, level: 1 }])).toBe(
      dividend(1, 2) + dividend(1, 1)
    );
  });

  it('lets a faction seize only the stakes it sold', () => {
    const base = { planetName: 'P', systemName: 'S', techLevel: 1, level: 1 };
    const a = { ...base, planetId: 'a', factionId: 'r1_0' };
    const b = { ...base, planetId: 'b', factionId: 'r1_1' };
    expect(seizeHoldings([a, b], 'r1_0')).toEqual({ kept: [b], seized: [a] });
  });
});
