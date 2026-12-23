import { describe, expect, it } from 'vitest';
import { roundTo } from './math';

describe('roundTo', () => {
  it('rounds to the nearest multiple of the step', () => {
    expect(roundTo(123, 5)).toBe(125);
    expect(roundTo(122, 5)).toBe(120);
    expect(roundTo(1249, 50)).toBe(1250);
    expect(roundTo(0, 10)).toBe(0);
  });
});
