import { describe, expect, it } from 'vitest';
import { optionsFromQuery } from './urlOptions';

describe('optionsFromQuery', () => {
  it('parses seed and speed, ignoring junk', () => {
    expect(optionsFromQuery('?seed=42&speed=5')).toEqual({ seed: 42, speedMultiplier: 5 });
    expect(optionsFromQuery('?seed=abc')).toEqual({ seed: undefined, speedMultiplier: undefined });
  });
});
