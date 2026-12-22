import { describe, expect, it } from 'vitest';
import { dividend, MAX_STAKE, stakeCost, totalDividends } from './investments';

describe('investments', () => {
  it('makes every level dearer and better paid, paying back in a reasonable number of jumps', () => {
    for (const tech of [1, 3, 5]) {
      for (let level = 0; level < MAX_STAKE; level++) {
        expect(stakeCost(tech, level + 1)).toBeGreaterThan(stakeCost(tech, level));
        const gain = dividend(tech, level + 1) - dividend(tech, level);
        expect(gain).toBeGreaterThan(0);
        const payback = stakeCost(tech, level) / gain;
        expect(payback).toBeGreaterThan(10);
        expect(payback).toBeLessThan(40);
      }
    }
  });

  it('adds up what all holdings pay', () => {
    const holding = { planetId: 'p', planetName: 'P', systemName: 'S', techLevel: 1, level: 2 };
    expect(totalDividends([holding, { ...holding, level: 1 }])).toBe(
      dividend(1, 2) + dividend(1, 1)
    );
  });
});
