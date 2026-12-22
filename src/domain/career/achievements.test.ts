import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, newAchievements, type AchievementContext } from './achievements';
import { newCareer } from './career';

const context = (patch: Partial<AchievementContext> = {}): AchievementContext => ({
  stats: newCareer().stats,
  stakes: 0,
  topStake: 0,
  credits: 0,
  reputations: [],
  contacts: 1,
  crew: [],
  outposts: [],
  ...patch
});

describe('achievements', () => {
  it('earns nothing at the start, and each feat only once', () => {
    expect(newAchievements(new Set(), context())).toEqual([]);
    // A sale at a loss is no profit.
    const lost = context({ stats: { ...newCareer().stats, sales: 1 } });
    expect(newAchievements(new Set(), lost)).toEqual([]);
    const sold = context({ stats: { ...newCareer().stats, sales: 1, bestSale: 5 } });
    expect(newAchievements(new Set(), sold).map((a) => a.id)).toEqual(['first-profit']);
    expect(newAchievements(new Set(['first-profit']), sold)).toEqual([]);
  });

  it('gives every achievement a unique id', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });
});
