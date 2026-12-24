import { describe, expect, it } from 'vitest';
import { BASE_PRICE_RANGE, SELL_SPREAD } from '../domain/economy/economy';
import { tierMultiplier, type Tier } from '../domain/economy/resources';
import {
  dividend,
  MAX_STAKE,
  stakeValue,
  YIELD_FLOOR,
  YIELD_FULL
} from '../domain/economy/investments';
import { DRIFT_PER_JUMP } from '../domain/politics/reputation';
import { MAX_GRADE, moduleValue } from '../domain/ship/modules';
import { MAX_OUTPOST_LEVEL, outpostCost, outputPerJump, tierOf } from '../domain/trade/outposts';
import { amnestyFee, giftCost, STANDINGS } from '../domain/politics/reputation';
import { BLACK_MARKET_BONUS } from '../domain/politics/factions';
import { crewBonus } from '../domain/crew/crew';
import { HULLS } from '../domain/ship/hulls';
import { fixerFee } from '../domain/travel/infamy';
import { marqueCost } from '../domain/politics/marque';
import { heavierReward } from '../domain/travel/foes';

/**
 * Balance rules that span the economy. Gas is worth ten times more per tier, so anything bought or
 * earned must scale with it: a price that grows slower turns into pocket change a tier later, and
 * passive income must stay far below what active trading earns.
 */

/** What a trade earns per unit at best, buying where a colour is produced and selling where consumed. */
const tradeMargin = (tier: Tier): number =>
  (BASE_PRICE_RANGE.consumes[1] * SELL_SPREAD - BASE_PRICE_RANGE.produces[0]) *
  tierMultiplier(tier);

/** The most a unit sells for: a consumer's price with standing, black market and trader bonuses. */
const bestSale = (tier: Tier): number => {
  const allied = STANDINGS.at(-1)!.saleBonus;
  const trader = crewBonus([{ id: '', name: '', role: 'trader', level: 5, xp: 0, hue: 0 }]);
  const bonus = allied + BLACK_MARKET_BONUS + trader.saleBonus;
  return BASE_PRICE_RANGE.consumes[1] * SELL_SPREAD * (1 + bonus) * tierMultiplier(tier);
};

describe('economy balance', () => {
  it('prices each module grade like the gas tier it opens', () => {
    for (let grade = 1; grade < MAX_GRADE; grade++) {
      const ratio =
        moduleValue({ type: 'tank', grade: grade + 1 }) / moduleValue({ type: 'tank', grade });
      expect(ratio).toBeGreaterThanOrEqual(8);
    }
  });

  it('keeps a grade-N part at many full holds of tier N−1 trade', () => {
    for (let grade = 2; grade <= MAX_GRADE; grade++) {
      const holds = moduleValue({ type: 'tank', grade }) / (50 * tradeMargin((grade - 1) as Tier));
      expect(holds).toBeGreaterThan(5);
    }
  });

  it('scales the favours a faction sells with its gas, so richer powers are no cheaper to court', () => {
    for (let tier = 0; tier < 5; tier++) {
      expect(giftCost(tier + 1, 0) / giftCost(tier, 0)).toBeGreaterThanOrEqual(8);
      expect(amnestyFee(tier + 1) / amnestyFee(tier)).toBeGreaterThanOrEqual(8);
    }
  });

  it('makes the advanced hulls dearer than the modules of their tech level', () => {
    for (const hull of Object.values(HULLS))
      if (hull.minTech > 1)
        expect(hull.price).toBeGreaterThan(moduleValue({ type: 'drive', grade: hull.minTech }));
  });

  it('pays passive income far below its price: stakes in about a thousand jumps', () => {
    for (let tech = 1; tech <= 5; tech++)
      for (let level = 1; level <= MAX_STAKE; level++)
        expect(stakeValue(tech, level) / dividend(tech, level)).toBeGreaterThan(800);
  });

  it('makes a stake earn its keep only while the standing is kept up', () => {
    // Left alone, an ally drifts down to neutral in (YIELD_FULL − YIELD_FLOOR) / DRIFT jumps,
    // paying on average half its dividend meanwhile: never enough to pay the stake back.
    const fading = (YIELD_FULL - YIELD_FLOOR) / DRIFT_PER_JUMP;
    for (let tech = 1; tech <= 5; tech++)
      for (let level = 1; level <= MAX_STAKE; level++)
        expect(stakeValue(tech, level)).toBeGreaterThan(dividend(tech, level) * fading * 0.5);
  });

  it('pays an outpost back only over many jumps of its free gas, sold with every bonus', () => {
    for (let systemTier = 0; systemTier <= 4; systemTier++) {
      let spent = 0;
      for (let level = 1; level <= MAX_OUTPOST_LEVEL; level++) {
        spent += outpostCost(systemTier, level - 1);
        const perJump = outputPerJump(level) * bestSale(tierOf({ systemTier }));
        expect(spent / perJump).toBeGreaterThan(30);
      }
    }
  });
});

describe('piracy balance', () => {
  it('prices a fixer tenfold per tier, like the purses that earned the infamy', () => {
    for (let tier = 0; tier < 5; tier++)
      expect(fixerFee(tier + 1, 3) / fixerFee(tier, 3)).toBeGreaterThanOrEqual(8);
  });

  it("pays for beating a hated power's heavier warships tenfold per grade they are built above", () => {
    for (let grades = 0; grades < 3; grades++)
      expect(heavierReward(200, grades + 1) / heavierReward(200, grades)).toBeGreaterThanOrEqual(8);
  });

  it('prices a letter of marque tenfold per tier', () => {
    for (let tier = 0; tier < 5; tier++)
      expect(marqueCost(tier + 1) / marqueCost(tier)).toBeGreaterThanOrEqual(8);
  });
});
