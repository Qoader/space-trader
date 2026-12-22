import { describe, expect, it } from 'vitest';
import { advanceCareer, currentGoal, newCareer, roundNice, TRACK_IDS, TRACKS } from './career';

describe('career', () => {
  it('rounds goals to two significant figures', () => {
    expect(roundNice(7)).toBe(7);
    expect(roundNice(864)).toBe(860);
    expect(roundNice(12_345)).toBe(12_000);
  });

  it('makes every track strictly increasing', () => {
    for (const id of TRACK_IDS) {
      for (let level = 1; level < 20; level++) {
        expect(TRACKS[id].target(level)).toBeGreaterThan(TRACKS[id].target(level - 1));
        expect(TRACKS[id].reward(level)).toBeGreaterThanOrEqual(TRACKS[id].reward(level - 1));
      }
    }
  });

  it('starts with three open goals', () => {
    const explore = currentGoal(newCareer(), 'explore');
    expect(explore.target).toBe(3);
    expect(explore.fraction).toBe(0);
  });

  it('pays a goal once reached and reveals the next one, starting its bar from zero', () => {
    const target = TRACKS.trade.target(0);
    const { career, credits, events } = advanceCareer(newCareer(), { profit: target });
    expect(credits).toBe(TRACKS.trade.reward(0));
    expect(events).toHaveLength(1);
    expect(career.levels.trade).toBe(1);
    expect(currentGoal(career, 'trade').fraction).toBe(0);
  });

  it('completes several goals at once', () => {
    const { events } = advanceCareer(newCareer(), { profit: 5000 });
    expect(events.length).toBeGreaterThan(2);
  });

  it('keeps the farthest distance and best sale as maxima', () => {
    let { career } = advanceCareer(newCareer(), { farthest: 30, bestSale: 50 });
    ({ career } = advanceCareer(career, { farthest: 10, bestSale: 20 }));
    expect(career.stats.farthest).toBe(30);
    expect(career.stats.bestSale).toBe(50);
  });
});
