import { describe, expect, it } from 'vitest';
import { BASE_PRICE_RANGE, generateEconomy, priceFor, type SystemEconomy } from './economy';
import { createRandom } from '../../core/random';
import { GAS_COLOURS, TIERS } from './resources';

const economy: SystemEconomy = {
  demand: { red: 'produces', green: 'neutral', blue: 'consumes' },
  basePrice: { red: 7, green: 11, blue: 17 }
};

describe('system economies', () => {
  it('produce one colour, consume another and are neutral on the third', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { demand, basePrice } = generateEconomy(createRandom(seed));
      expect(Object.values(demand).sort()).toEqual(['consumes', 'neutral', 'produces']);
      for (const colour of GAS_COLOURS) {
        const [min, max] = BASE_PRICE_RANGE[demand[colour]];
        expect(basePrice[colour]).toBeGreaterThanOrEqual(min);
        expect(basePrice[colour]).toBeLessThanOrEqual(max);
      }
    }
  });
});

describe('gas prices', () => {
  it('rise tenfold with each tier and sell 10% below the buy price', () => {
    expect(TIERS.map((tier) => priceFor(economy, `green${tier}`).buy)).toEqual([
      11, 110, 1100, 11_000, 110_000
    ]);
    expect(priceFor(economy, 'green1').sell).toBe(9);
    expect(priceFor(economy, 'green5').sell).toBe(99_000);
  });
});
