import type { Civilization } from './civilizations';
import type { StarSystem } from './galaxy';
import { createRandom, hashSeed, type Random } from './random';
import {
  GAS_COLOURS,
  RESOURCE_IDS,
  RESOURCES,
  tierMultiplier,
  type GasColour,
  type ResourceId
} from './resources';

/** How a system's civilizations relate to one colour of gas. */
export type Demand = 'produces' | 'neutral' | 'consumes';

/**
 * Offer and demand of a star system, shared by all its planets: each system produces one
 * colour, consumes another and is neutral on the third. Prices are per tier 1 unit.
 */
export type SystemEconomy = {
  demand: Record<GasColour, Demand>;
  basePrice: Record<GasColour, number>;
};

/** Units of each gas a planet's market holds. */
export type Stock = Record<ResourceId, number>;

/** Market stocks of the current system, by planet id (civilized planets only). */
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

/** Selling pays this fraction of the buy price. */
export const SELL_SPREAD = 0.9;

/** Range of the seeded tier 1 price for each demand. */
export const BASE_PRICE_RANGE: Record<Demand, readonly [number, number]> = {
  produces: [6, 9],
  neutral: [10, 13],
  consumes: [15, 20]
};

/** Mean stock of each tier a planet refines, at tech level 2. Consumed colours hold none. */
export const MEAN_STOCK: Record<Demand, number> = { produces: 40, neutral: 15, consumes: 0 };

export function generateEconomy(random: Random): SystemEconomy {
  const produced = random.pick(GAS_COLOURS);
  const consumed = random.pick(GAS_COLOURS.filter((c) => c !== produced));
  const demand = {} as Record<GasColour, Demand>;
  const basePrice = {} as Record<GasColour, number>;
  for (const colour of GAS_COLOURS) {
    demand[colour] =
      colour === produced ? 'produces' : colour === consumed ? 'consumes' : 'neutral';
    basePrice[colour] = random.int(...BASE_PRICE_RANGE[demand[colour]]);
  }
  return { demand, basePrice };
}

/** Prices are fixed: trading never moves them. */
export function priceFor(economy: SystemEconomy, resource: ResourceId) {
  const { colour, tier } = RESOURCES[resource];
  const buy = economy.basePrice[colour] * tierMultiplier(tier);
  return { buy, sell: Math.max(1, Math.floor(buy * SELL_SPREAD)) };
}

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
  for (const planet of system.planets) {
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
