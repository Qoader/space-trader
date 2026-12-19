import { ECONOMY_PRICE_FACTORS, type Civilization } from './civilizations';
import type { StarSystem } from './galaxy';
import { createRandom, hashSeed } from './random';
import { RESOURCE_IDS, RESOURCES, type ResourceId } from './resources';

/** Units of each resource a civilization's market holds. */
export type Stock = Record<ResourceId, number>;

/** Market stocks of the current system, by planet id (civilized planets only). */
export type SystemStocks = Record<string, Stock>;

export type Quote = {
  resource: ResourceId;
  /** Units the market holds. */
  stock: number;
  /** Price of the next unit bought, or null when the market holds none. */
  buy: number | null;
  /** Price paid for the next unit sold. */
  sell: number;
};

/** Fraction of the buy price a civilization pays when the player sells. */
export const SELL_SPREAD = 0.85;

/** Minimum tech level at which a civilization produces a resource. */
export const TECH_REQUIRED: Record<ResourceId, number> = {
  food: 1,
  water: 1,
  ore: 1,
  alloys: 2,
  medicine: 3,
  luxuries: 4,
  electronics: 5
};

/** Equilibrium stock of a neutral good at tech level 1. */
export const BASE_STOCK = 30;
/** Each restock varies by up to this fraction around equilibrium. */
export const STOCK_VARIATION = 0.3;
/** Bounds of the stock-driven price multiplier: a glut never gets cheaper, a shortage dearer. */
export const MIN_STOCK_MULTIPLIER = 0.4;
export const MAX_STOCK_MULTIPLIER = 1.75;

const economyFactor = (civ: Civilization, resource: ResourceId): number =>
  ECONOMY_PRICE_FACTORS[civ.economy][resource] ?? 1;

/** Advanced civilizations hold deeper markets. */
const marketDepth = (civ: Civilization): number => 0.5 + 0.25 * civ.techLevel;

/**
 * The stock at which a resource trades at its economy price. Produced goods (factor below 1)
 * sit at large stocks, consumed goods (factor above 1) at small ones.
 */
export function equilibriumStock(civ: Civilization, resource: ResourceId): number {
  return Math.max(1, (BASE_STOCK * marketDepth(civ)) / economyFactor(civ, resource) ** 2);
}

/** Whether the civilization makes the resource: not consumed, and within its tech level. */
export const produces = (civ: Civilization, resource: ResourceId): boolean =>
  economyFactor(civ, resource) <= 1 && civ.techLevel >= TECH_REQUIRED[resource];

/**
 * Price of the unit that sits between `level` and `level + 1` units of stock: buying from a
 * stock of `s` costs `unitPrice(s - 1)`, selling into it is priced from `unitPrice(s)`.
 * Pricing per unit keeps one big trade worth exactly the same as many small ones.
 */
export function unitPrice(civ: Civilization, resource: ResourceId, level: number): number {
  const ratio = Math.sqrt(equilibriumStock(civ, resource) / (level + 0.5));
  const multiplier = Math.min(MAX_STOCK_MULTIPLIER, Math.max(MIN_STOCK_MULTIPLIER, ratio));
  return Math.max(
    1,
    Math.round(RESOURCES[resource].basePrice * economyFactor(civ, resource) * multiplier)
  );
}

const unitSellPrice = (civ: Civilization, resource: ResourceId, level: number): number =>
  Math.max(1, Math.floor(unitPrice(civ, resource, level) * SELL_SPREAD));

/** Total cost of buying `qty` units from a market holding `stock` (`qty` must not exceed it). */
export function buyCost(civ: Civilization, resource: ResourceId, stock: number, qty: number) {
  let total = 0;
  for (let i = 1; i <= qty; i++) total += unitPrice(civ, resource, stock - i);
  return total;
}

/** Total paid for selling `qty` units into a market holding `stock`. */
export function sellValue(civ: Civilization, resource: ResourceId, stock: number, qty: number) {
  let total = 0;
  for (let i = 0; i < qty; i++) total += unitSellPrice(civ, resource, stock + i);
  return total;
}

/**
 * A freshly restocked market. Produced goods start near equilibrium (seeded variation);
 * consumed goods and goods beyond the tech level start empty.
 */
export function restock(civ: Civilization, seed: number): Stock {
  const random = createRandom(seed);
  const stock = {} as Stock;
  for (const id of RESOURCE_IDS) {
    const variation = random.range(1 - STOCK_VARIATION, 1 + STOCK_VARIATION);
    stock[id] = produces(civ, id) ? Math.round(equilibriumStock(civ, id) * variation) : 0;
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
        hashSeed(galaxySeed, 'market', planet.id, visit)
      );
  }
  return stocks;
}

export function marketQuotes(civ: Civilization, stock: Stock): Quote[] {
  return RESOURCE_IDS.map((resource) => ({
    resource,
    stock: stock[resource],
    buy: stock[resource] > 0 ? unitPrice(civ, resource, stock[resource] - 1) : null,
    sell: unitSellPrice(civ, resource, stock[resource])
  }));
}
