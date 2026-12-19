import { describe, expect, it } from 'vitest';
import type { Civilization } from './civilizations';
import {
  buyCost,
  equilibriumStock,
  marketQuotes,
  MAX_STOCK_MULTIPLIER,
  restock,
  sellValue,
  unitPrice
} from './market';
import { RESOURCES } from './resources';

const civ = (economy: Civilization['economy'], techLevel: number): Civilization => ({
  name: 'Testians',
  economy,
  techLevel,
  hasShipyard: true
});
const farmers = civ('agricultural', 2);

describe('market stocks', () => {
  it('holds produced goods, not consumed ones', () => {
    const stock = restock(farmers, 7);
    expect(stock.food).toBeGreaterThan(stock.ore);
    expect(stock.ore).toBeGreaterThan(0);
    expect(stock.electronics).toBe(0);
    expect(stock.alloys).toBe(0);
  });

  it('only produces advanced goods from their tech level', () => {
    expect(restock(civ('high-tech', 4), 1).electronics).toBe(0);
    expect(restock(civ('high-tech', 5), 1).electronics).toBeGreaterThan(0);
    expect(restock(civ('mining', 1), 1).alloys).toBe(0);
    expect(restock(civ('mining', 2), 1).alloys).toBeGreaterThan(0);
  });

  it('holds deeper markets at higher tech levels', () => {
    expect(equilibriumStock(civ('mining', 5), 'ore')).toBeGreaterThan(
      equilibriumStock(civ('mining', 1), 'ore')
    );
  });

  it('varies with the seed but repeats for the same seed', () => {
    expect(restock(farmers, 1)).toEqual(restock(farmers, 1));
    expect(restock(farmers, 1)).not.toEqual(restock(farmers, 2));
  });
});

describe('market prices', () => {
  it('trades at the economy price at equilibrium', () => {
    const eq = Math.round(equilibriumStock(farmers, 'food'));
    expect(unitPrice(farmers, 'food', eq)).toBe(6);
  });

  it('rises as stock drains and falls as it fills', () => {
    expect(unitPrice(farmers, 'food', 10)).toBeGreaterThan(unitPrice(farmers, 'food', 100));
    expect(sellValue(farmers, 'food', 200, 1)).toBeLessThan(sellValue(farmers, 'food', 20, 1));
  });

  it('pays a capped premium for goods the market lacks', () => {
    const price = unitPrice(farmers, 'electronics', 0);
    expect(price).toBe(Math.round(RESOURCES.electronics.basePrice * 1.4 * MAX_STOCK_MULTIPLIER));
  });

  it('prices one big trade the same as many small ones', () => {
    let small = 0;
    for (let stock = 80; stock > 60; stock--) small += buyCost(farmers, 'food', stock, 1);
    expect(buyCost(farmers, 'food', 80, 20)).toBe(small);
  });

  it('always loses money on a buy-and-sell-back round trip', () => {
    for (const stock of [5, 10, 50, 200]) {
      expect(sellValue(farmers, 'food', stock - 5, 5)).toBeLessThan(
        buyCost(farmers, 'food', stock, 5)
      );
    }
  });

  it('quotes no buy price for empty stock', () => {
    const quotes = marketQuotes(farmers, restock(farmers, 3));
    expect(quotes.find((q) => q.resource === 'electronics')?.buy).toBeNull();
    expect(quotes.find((q) => q.resource === 'food')?.buy).toBeGreaterThan(0);
  });
});
