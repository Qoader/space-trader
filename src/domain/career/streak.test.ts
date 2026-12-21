import { describe, expect, it } from 'vitest';
import { newStreak, STREAK_HEAT, streakBonus, streakOnArrival, streakOnSale } from './streak';

describe('trade streak', () => {
  it('grows once per visit and raises sale prices', () => {
    let { streak, grew } = streakOnSale(newStreak(), 'a');
    expect(grew).toBe(true);
    ({ streak, grew } = streakOnSale(streak, 'a'));
    expect(grew).toBe(false);
    expect(streak.count).toBe(1);
    ({ streak } = streakOnArrival(streak));
    ({ streak, grew } = streakOnSale(streak, 'a'));
    expect(grew).toBe(true);
    expect(streak.count).toBe(2);
    expect(streakBonus(streak)).toBeCloseTo(0.08);
  });

  it('breaks after enough jumps without a counted sale', () => {
    let { streak } = streakOnSale(newStreak(), 'a');
    let broke = 0;
    for (let i = 0; i < STREAK_HEAT; i++) ({ streak, broke } = streakOnArrival(streak));
    expect(broke).toBe(1);
    expect(streak.count).toBe(0);
  });
});
