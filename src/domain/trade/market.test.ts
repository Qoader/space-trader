import { describe, expect, it } from 'vitest';
import type { Civilization } from '../economy/civilizations';
import type { SystemEconomy } from '../economy/economy';
import { marketQuotes, restock } from './market';
import { TIERS } from '../economy/resources';

const civ = (techLevel: number): Civilization => ({
  name: 'Testians',
  techLevel,
  hasShipyard: true
});

const economy: SystemEconomy = {
  demand: { red: 'produces', green: 'neutral', blue: 'consumes' },
  basePrice: { red: 7, green: 11, blue: 17 }
};

describe('market stocks', () => {
  it('holds every tier up to the tech level, and none of the consumed colour', () => {
    const stock = restock(civ(3), economy, 7);
    for (const tier of TIERS) {
      expect(stock[`red${tier}`] > 0).toBe(tier <= 3);
      expect(stock[`blue${tier}`]).toBe(0);
    }
  });

  it('holds more of the produced colour than the neutral one, and more at higher tech', () => {
    const total = (techLevel: number, colour: 'red' | 'green') => {
      let sum = 0;
      for (let seed = 0; seed < 200; seed++)
        sum += restock(civ(techLevel), economy, seed)[`${colour}1`];
      return sum;
    };
    expect(total(2, 'red')).toBeGreaterThan(total(2, 'green'));
    expect(total(5, 'red')).toBeGreaterThan(total(1, 'red'));
  });

  it('varies with the seed but repeats for the same seed', () => {
    expect(restock(civ(3), economy, 1)).toEqual(restock(civ(3), economy, 1));
    expect(restock(civ(3), economy, 1)).not.toEqual(restock(civ(3), economy, 2));
  });

  it('quotes gas in stock or in the hold, with no buy price when out of stock', () => {
    const stock = restock(civ(1), economy, 3);
    const quotes = marketQuotes(economy, stock, { blue4: 2 });
    expect(quotes.map((q) => q.resource)).toEqual(['red1', 'green1', 'blue4']);
    expect(quotes.find((q) => q.resource === 'blue4')).toEqual({
      resource: 'blue4',
      stock: 0,
      buy: null,
      sell: Math.floor(17 * 1000 * 0.9)
    });
  });
});
