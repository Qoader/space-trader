import { describe, expect, it } from 'vitest';
import {
  advanceCareer,
  boomSlots,
  contractBonus,
  contractSlots,
  currentGoal,
  escapeBonus,
  RANK_PERKS,
  newCareer,
  RANKS,
  rankFor,
  roundNice,
  saleBonus,
  TRACK_IDS,
  TRACKS
} from './career';

describe('career', () => {
  it('rounds goals to two significant figures', () => {
    expect(roundNice(7)).toBe(7);
    expect(roundNice(864)).toBe(860);
    expect(roundNice(12_345)).toBe(12_000);
  });

  it('makes every track and the rank ladder strictly increasing', () => {
    for (const id of TRACK_IDS) {
      for (let level = 1; level < 20; level++) {
        expect(TRACKS[id].target(level)).toBeGreaterThan(TRACKS[id].target(level - 1));
        expect(TRACKS[id].reward(level)).toBeGreaterThanOrEqual(TRACKS[id].reward(level - 1));
      }
    }
    for (let i = 1; i < RANKS.length; i++) expect(RANKS[i]!.xp).toBeGreaterThan(RANKS[i - 1]!.xp);
  });

  it('starts at the bottom rank with three open goals', () => {
    const career = newCareer();
    expect(rankFor(career.xp).index).toBe(0);
    expect(saleBonus(rankFor(career.xp))).toBe(0);
    const explore = currentGoal(career, 'explore');
    expect(explore.target).toBe(3);
    expect(explore.fraction).toBe(0);
  });

  it('pays a goal once reached and reveals the next one, starting its bar from zero', () => {
    const target = TRACKS.trade.target(0);
    const { career, credits, events } = advanceCareer(newCareer(), {
      stats: { profit: target },
      xp: target
    });
    expect(credits).toBe(TRACKS.trade.reward(0));
    expect(events.filter((e) => e.kind === 'goal')).toHaveLength(1);
    expect(career.levels.trade).toBe(1);
    expect(career.xp).toBe(target + TRACKS.trade.reward(0));
    expect(currentGoal(career, 'trade').fraction).toBe(0);
  });

  it('completes several goals at once and notes each rank gained', () => {
    const { career, events } = advanceCareer(newCareer(), {
      stats: { profit: 5000 },
      xp: 5000
    });
    const goals = events.filter((e) => e.kind === 'goal');
    expect(goals.length).toBeGreaterThan(2);
    const ranks = events.filter((e) => e.kind === 'rank');
    expect(ranks.at(-1)).toMatchObject({ kind: 'rank', rank: rankFor(career.xp) });
    expect(ranks).toHaveLength(rankFor(career.xp).index);
  });

  it('keeps the farthest distance and best sale as maxima', () => {
    let { career } = advanceCareer(newCareer(), { stats: { farthest: 30, bestSale: 50 } });
    ({ career } = advanceCareer(career, { stats: { farthest: 10, bestSale: 20 } }));
    expect(career.stats.farthest).toBe(30);
    expect(career.stats.bestSale).toBe(50);
  });
});

describe('rank perks', () => {
  it('unlock contract slots, richer contracts, escapes and booms as ranks climb', () => {
    const at = (index: number) => RANKS[index]!;
    expect(contractSlots(at(0))).toBe(3);
    expect(contractSlots(at(2))).toBe(4);
    expect(contractSlots(at(6))).toBe(5);
    expect(contractBonus(at(3))).toBeCloseTo(0.15);
    expect(escapeBonus(at(4))).toBeCloseTo(0.1);
    expect(boomSlots(at(5))).toBe(3);
    expect(Object.keys(RANK_PERKS).every((i) => RANKS[Number(i)] !== undefined)).toBe(true);
  });

  it('names the perk a promotion unlocks', () => {
    const { events } = advanceCareer(newCareer(), { xp: RANKS[2]!.xp });
    expect(events.find((e) => e.kind === 'rank' && e.rank.index === 2)).toMatchObject({
      perk: 'Run 4 contracts at once'
    });
  });
});
