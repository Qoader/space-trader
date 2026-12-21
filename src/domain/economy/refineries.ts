import type { Random } from '../../core/random';
import { RESOURCES, tierMultiplier, type ResourceId } from './resources';
import type { SystemEconomy } from './economy';

/**
 * A refinery on an otherwise empty planet or moon: it only sells, and only the colour of gas its
 * system produces, usually cheaper than the system's settlements. Most stand in systems with no
 * civilization; owned ones belong to a civilization of their system.
 */
export type Refinery = {
  /** Name of the civilization that owns it, or null for an independent refinery. */
  owner: string | null;
  /** Like a civilization's: the highest gas tier it refines. */
  techLevel: number;
  /** Its price as a fraction of the system's price for the produced colour. */
  priceFactor: number;
};

/** Range of `priceFactor`: about 20 % cheaper on average, never dearer. */
export const REFINERY_PRICE_FACTOR: readonly [number, number] = [0.65, 0.95];

export function createRefinery(random: Random, owner: string | null, techLevel: number): Refinery {
  return { owner, techLevel, priceFactor: random.range(...REFINERY_PRICE_FACTOR) };
}

/** What a refinery charges per unit. Prices are fixed, like a settlement's. */
export function refineryPrice(
  economy: SystemEconomy,
  refinery: Refinery,
  resource: ResourceId
): number {
  const { colour, tier } = RESOURCES[resource];
  return Math.max(
    1,
    Math.round(economy.basePrice[colour] * refinery.priceFactor * tierMultiplier(tier))
  );
}
