import { describe, expect, it } from 'vitest';
import { producedColour, type SystemEconomy } from '../economy/economy';
import { marketAt, marketPrice, marketQuotes, restock, type Market } from './market';
import { GAS_COLOURS, RESOURCE_IDS, RESOURCES, TIERS } from '../economy/resources';
import { generateGalaxy, startingPlanet } from '../world/galaxy';

const settlement = (techLevel: number, produces = true): Market => ({
  kind: 'settlement',
  civilization: { name: 'Testians', techLevel, hasShipyard: true, produces }
});

const refinery = (techLevel: number, priceFactor = 0.8): Market => ({
  kind: 'refinery',
  refinery: { owner: null, techLevel, priceFactor }
});

const economy: SystemEconomy = {
  demand: { red: 'produces', green: 'neutral', blue: 'consumes' },
  basePrice: { red: 7, green: 11, blue: 17 }
};

describe('market stocks', () => {
  it('hold the produced colour up to the tech level, and nothing else', () => {
    for (const market of [settlement(3), refinery(3)]) {
      const stock = restock(market, economy, 7);
      for (const tier of TIERS) expect(stock[`red${tier}`] > 0).toBe(tier <= 3);
      for (const id of RESOURCE_IDS) if (RESOURCES[id].colour !== 'red') expect(stock[id]).toBe(0);
    }
  });

  it('are empty at a settlement that lives on imports', () => {
    const stock = restock(settlement(5, false), economy, 7);
    expect(Object.values(stock).every((n) => n === 0)).toBe(true);
  });

  it('are larger at refineries and at higher tech', () => {
    const total = (market: Market) => {
      let sum = 0;
      for (let seed = 0; seed < 200; seed++) sum += restock(market, economy, seed).red1;
      return sum;
    };
    expect(total(refinery(2))).toBeGreaterThan(total(settlement(2)));
    expect(total(settlement(5))).toBeGreaterThan(total(settlement(1)));
  });

  it('vary with the seed but repeat for the same seed', () => {
    expect(restock(settlement(3), economy, 1)).toEqual(restock(settlement(3), economy, 1));
    expect(restock(settlement(3), economy, 1)).not.toEqual(restock(settlement(3), economy, 2));
  });
});

describe('market quotes', () => {
  it('quote gas in stock or in the hold, with no buy price when out of stock', () => {
    const stock = restock(settlement(1), economy, 3);
    const quotes = marketQuotes(settlement(1), economy, stock, { blue4: 2 });
    expect(quotes.map((q) => q.resource)).toEqual(['red1', 'blue4']);
    expect(quotes.find((q) => q.resource === 'blue4')).toEqual({
      resource: 'blue4',
      stock: 0,
      buy: null,
      sell: Math.floor(17 * 1000 * 0.9)
    });
  });

  it('at a refinery quote only its stock, cheaper and with no sell price', () => {
    const market = refinery(2, 0.8);
    const stock = restock(market, economy, 3);
    const quotes = marketQuotes(market, economy, stock, { blue4: 2 });
    expect(quotes).toEqual([
      { resource: 'red1', stock: stock.red1, buy: Math.round(7 * 0.8), sell: null },
      { resource: 'red2', stock: stock.red2, buy: 56, sell: null }
    ]);
  });
});

describe('sale bonus', () => {
  it('raises what imports sell for, never the produced colour', () => {
    const { system, planet } = startingPlanet(generateGalaxy(1));
    const market = marketAt(planet)!;
    const produced = producedColour(system.economy);
    const imported = GAS_COLOURS.find((c) => c !== produced)!;
    expect(marketPrice(market, system.economy, `${produced}1`, 1).sell).toBe(
      marketPrice(market, system.economy, `${produced}1`).sell
    );
    expect(marketPrice(market, system.economy, `${imported}1`, 1).sell!).toBeGreaterThan(
      marketPrice(market, system.economy, `${imported}1`).sell!
    );
  });
});
