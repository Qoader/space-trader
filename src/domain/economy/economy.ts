import type { Random } from '../../core/random';
import {
  GAS_COLOURS,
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

/** Selling pays this fraction of the buy price. */
export const SELL_SPREAD = 0.9;
/**
 * What a system pays for the colour it produces, as a fraction of its price: below the cheapest
 * refinery (`REFINERY_PRICE_FACTOR`), so gas bought at a refinery never sells at a profit in the
 * same system.
 */
export const GLUT_SPREAD = 0.6;

/** Range of the seeded tier 1 price for each demand. */
export const BASE_PRICE_RANGE: Record<Demand, readonly [number, number]> = {
  produces: [6, 9],
  neutral: [10, 13],
  consumes: [15, 20]
};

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

/** The one colour of gas a system produces. */
export function producedColour(economy: SystemEconomy): GasColour {
  const colour = GAS_COLOURS.find((c) => economy.demand[c] === 'produces');
  if (!colour) throw new Error('Economy produces no gas');
  return colour;
}

/** Prices are fixed: trading never moves them. A glut of its own gas makes it sell cheaply. */
export function priceFor(economy: SystemEconomy, resource: ResourceId) {
  const { colour, tier } = RESOURCES[resource];
  const buy = economy.basePrice[colour] * tierMultiplier(tier);
  const spread = economy.demand[colour] === 'produces' ? GLUT_SPREAD : SELL_SPREAD;
  return { buy, sell: Math.max(1, Math.floor(buy * spread)) };
}
