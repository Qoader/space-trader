import { ECONOMY_PRICE_FACTORS, type Civilization } from './civilizations';
import { RESOURCE_IDS, RESOURCES, type ResourceId } from './resources';

export type Quote = { resource: ResourceId; buy: number; sell: number };

/** Fraction of the buy price a civilization pays when the player sells. */
export const SELL_SPREAD = 0.85;

export function priceFor(civ: Civilization, resource: ResourceId): Quote {
  const factor = ECONOMY_PRICE_FACTORS[civ.economy][resource] ?? 1;
  const buy = Math.max(1, Math.round(RESOURCES[resource].basePrice * factor));
  return { resource, buy, sell: Math.max(1, Math.floor(buy * SELL_SPREAD)) };
}

export function marketQuotes(civ: Civilization): Quote[] {
  return RESOURCE_IDS.map((id) => priceFor(civ, id));
}
