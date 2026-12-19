import { describe, expect, it } from 'vitest';
import { createRandom, hashSeed } from './random';

describe('createRandom', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = createRandom(42);
    const b = createRandom(42);
    expect(Array.from({ length: 5 }, a.next)).toEqual(Array.from({ length: 5 }, b.next));
  });

  it('keeps int() within inclusive bounds', () => {
    const r = createRandom(7);
    for (let i = 0; i < 1000; i++) {
      const n = r.int(2, 4);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(4);
    }
  });

  it('derives different streams from different hash parts', () => {
    expect(hashSeed(1, 'system', 0)).not.toBe(hashSeed(1, 'system', 1));
  });
});
