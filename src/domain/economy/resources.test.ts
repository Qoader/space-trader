import { describe, expect, it } from 'vitest';
import { gasTierAt, priceScaleAt } from './resources';

describe('region tiers', () => {
  it('put a region’s gas one tier above its range tier, within the ladder', () => {
    expect(gasTierAt(0)).toBe(1);
    expect(gasTierAt(2)).toBe(3);
    expect(gasTierAt(9)).toBe(5);
  });

  it('scale rewards tenfold per tier', () => {
    expect(priceScaleAt(0)).toBe(1);
    expect(priceScaleAt(1)).toBe(10);
    expect(priceScaleAt(4)).toBe(10_000);
  });
});
