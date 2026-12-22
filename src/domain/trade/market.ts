import type { Civilization } from '../economy/civilizations';
import { priceFor, producedColour, type SystemEconomy } from '../economy/economy';
import { refineryPrice, type Refinery } from '../economy/refineries';
import type { Planet } from '../world/bodies';
import { systemBodies, type StarSystem } from '../world/system';
import { createRandom, hashSeed } from '../../core/random';
import { RESOURCE_IDS, RESOURCES, type ResourceId } from '../economy/resources';

/**
 * Where the ship can dock and trade. A settlement buys every gas and, if it produces, sells its
 * system's produced colour; a refinery sells that colour, cheaper, and buys nothing.
 */
export type Market =
  { kind: 'settlement'; civilization: Civilization } | { kind: 'refinery'; refinery: Refinery };

/** The market on a planet or moon, or null when there is nobody to dock with. */
export function marketAt(planet: Planet): Market | null {
  if (planet.civilization) return { kind: 'settlement', civilization: planet.civilization };
  if (planet.refinery) return { kind: 'refinery', refinery: planet.refinery };
  return null;
}

/** Units of each gas a planet's market holds. */
export type Stock = Record<ResourceId, number>;

/** Market stocks of the current system, by planet or moon id (those with a market only). */
export type SystemStocks = Record<string, Stock>;

export type Quote = {
  resource: ResourceId;
  /** Units the market holds. */
  stock: number;
  /** Price per unit bought, or null when the market holds none. */
  buy: number | null;
  /** Price per unit sold, or null where the market buys nothing (a refinery). */
  sell: number | null;
};

/** Mean stock of each tier a market sells, at tech level 2. */
export const MEAN_STOCK: Record<Market['kind'], number> = { settlement: 40, refinery: 60 };

const techLevelOf = (market: Market) =>
  market.kind === 'settlement' ? market.civilization.techLevel : market.refinery.techLevel;

/** Whether the market sells anything: a refinery always does, a settlement if it produces. */
const sells = (market: Market) => market.kind === 'refinery' || market.civilization.produces;

/**
 * A freshly restocked market: a seeded amount of every tier of the system's produced colour up
 * to its tech level, more at higher tech levels; nothing else. A settlement that does not
 * produce holds nothing.
 */
export function restock(market: Market, economy: SystemEconomy, seed: number): Stock {
  const random = createRandom(seed);
  const techLevel = techLevelOf(market);
  const depth = 0.5 + 0.25 * techLevel;
  const produced = producedColour(economy);
  const stock = {} as Stock;
  for (const id of RESOURCE_IDS) {
    const { colour, tier } = RESOURCES[id];
    const amount = Math.round(MEAN_STOCK[market.kind] * depth * random.range(0.5, 1.5));
    stock[id] = sells(market) && colour === produced && tier <= techLevel ? amount : 0;
  }
  return stock;
}

/** Restocks every market of a system. `visit` makes each arrival vary. */
export function restockSystem(system: StarSystem, galaxySeed: number, visit: number) {
  const stocks: SystemStocks = {};
  for (const planet of systemBodies(system)) {
    const market = marketAt(planet);
    if (market)
      stocks[planet.id] = restock(
        market,
        system.economy,
        hashSeed(galaxySeed, 'market', planet.id, visit)
      );
  }
  return stocks;
}

/**
 * Fixed prices per unit at a market: what it charges and what it pays (null: buys nothing).
 * `saleBonus` (the captain's rank and streak) raises what it pays for imports by that fraction;
 * never for the system's produced colour, the only gas sold there, so no bonus can make buying
 * and selling at the same market pay.
 */
export function marketPrice(
  market: Market,
  economy: SystemEconomy,
  resource: ResourceId,
  saleBonus = 0
): { buy: number; sell: number | null } {
  if (market.kind === 'refinery')
    return { buy: refineryPrice(economy, market.refinery, resource), sell: null };
  const { buy, sell } = priceFor(economy, resource);
  const imported = RESOURCES[resource].colour !== producedColour(economy);
  return { buy, sell: imported ? Math.floor(sell * (1 + saleBonus)) : sell };
}

/**
 * Quotes every gas the market sells, and at a settlement every gas the player holds too: a
 * refinery buys nothing, so it shows only its stock.
 */
export function marketQuotes(
  market: Market,
  economy: SystemEconomy,
  stock: Stock,
  held: Partial<Record<ResourceId, number>> = {},
  saleBonus: number | ((resource: ResourceId) => number) = 0
): Quote[] {
  const bonusFor = typeof saleBonus === 'number' ? () => saleBonus : saleBonus;
  const buysHeld = market.kind === 'settlement';
  return RESOURCE_IDS.filter((id) => stock[id] > 0 || (buysHeld && (held[id] ?? 0) > 0)).map(
    (resource) => {
      const { buy, sell } = marketPrice(market, economy, resource, bonusFor(resource));
      return { resource, stock: stock[resource], buy: stock[resource] > 0 ? buy : null, sell };
    }
  );
}
