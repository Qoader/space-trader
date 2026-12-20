import type { Civilization } from '../economy/civilizations';
import { priceFor, type Demand, type SystemEconomy } from '../economy/economy';
import { systemBodies, type StarSystem } from '../world/system';
import { createRandom, hashSeed } from '../../core/random';
import { RESOURCE_IDS, RESOURCES, type ResourceId } from '../economy/resources';

/** Units of each gas a planet's market holds. */
export type Stock = Record<ResourceId, number>;

/** Market stocks of the current system, by planet or moon id (civilized ones only). */
export type SystemStocks = Record<string, Stock>;

export type Quote = {
  resource: ResourceId;
  /** Units the market holds. */
  stock: number;
  /** Price per unit bought, or null when the market holds none. */
  buy: number | null;
  /** Price per unit sold. */
  sell: number;
};

/** Mean stock of each tier a planet refines, at tech level 2. Consumed colours hold none. */
export const MEAN_STOCK: Record<Demand, number> = { produces: 40, neutral: 15, consumes: 0 };

/**
 * A freshly restocked planet market: a seeded amount of every tier up to the civilization's
 * tech level, larger for the produced colour and at higher tech levels, none of the consumed
 * colour.
 */
export function restock(civ: Civilization, economy: SystemEconomy, seed: number): Stock {
  const random = createRandom(seed);
  const depth = 0.5 + 0.25 * civ.techLevel;
  const stock = {} as Stock;
  for (const id of RESOURCE_IDS) {
    const { colour, tier } = RESOURCES[id];
    const amount = Math.round(MEAN_STOCK[economy.demand[colour]] * depth * random.range(0.5, 1.5));
    stock[id] = tier <= civ.techLevel ? amount : 0;
  }
  return stock;
}

/** Restocks every civilization of a system. `visit` makes each arrival vary. */
export function restockSystem(system: StarSystem, galaxySeed: number, visit: number) {
  const stocks: SystemStocks = {};
  for (const planet of systemBodies(system)) {
    if (planet.civilization)
      stocks[planet.id] = restock(
        planet.civilization,
        system.economy,
        hashSeed(galaxySeed, 'market', planet.id, visit)
      );
  }
  return stocks;
}

/** Quotes every gas the market sells or the player holds. */
export function marketQuotes(
  economy: SystemEconomy,
  stock: Stock,
  held: Partial<Record<ResourceId, number>> = {}
): Quote[] {
  return RESOURCE_IDS.filter((id) => stock[id] > 0 || (held[id] ?? 0) > 0).map((resource) => {
    const { buy, sell } = priceFor(economy, resource);
    return { resource, stock: stock[resource], buy: stock[resource] > 0 ? buy : null, sell };
  });
}
