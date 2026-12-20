import type { Civilization } from '../economy/civilizations';
import { fail } from '../../core/result';
import {
  MAX_UPGRADE_LEVEL,
  shipStats,
  UPGRADE_IDS,
  UPGRADES,
  type Ship,
  type ShipResult,
  type UpgradeId
} from './ship';

export const FUEL_PRICE = 6;
export const REPAIR_PRICE_PER_POINT = 4;

/** Cost of the next level of an upgrade, or null when maxed. */
export function upgradeCost(ship: Ship, id: UpgradeId): number | null {
  const level = ship.upgrades[id];
  return level >= MAX_UPGRADE_LEVEL ? null : 400 * Math.pow(2, level);
}

/** The shipyard tech level needed to buy the next level of an upgrade. */
export const upgradeTechRequired = (ship: Ship, id: UpgradeId): number => ship.upgrades[id] + 1;

const missingHull = (ship: Ship): number => Math.ceil(shipStats(ship).maxHull - ship.hull);

/** How many of `missing` units the player can pay for at `price` each. */
const affordableUnits = (ship: Ship, missing: number, price: number): number =>
  Math.min(missing, Math.floor(ship.credits / price));

export const repairCost = (ship: Ship): number => missingHull(ship) * REPAIR_PRICE_PER_POINT;

/** Repairs as much hull as the player can afford. */
export function repair(ship: Ship, civ: Civilization): ShipResult {
  if (!civ.hasShipyard) return fail('No shipyard here.');
  const missing = missingHull(ship);
  if (missing <= 0) return fail('Hull is already intact.');
  const points = affordableUnits(ship, missing, REPAIR_PRICE_PER_POINT);
  if (points <= 0) return fail('Not enough credits.');
  return {
    ok: true,
    ship: {
      ...ship,
      hull: Math.min(shipStats(ship).maxHull, ship.hull + points),
      credits: ship.credits - points * REPAIR_PRICE_PER_POINT
    }
  };
}

/** Fills the tank as far as the player can afford. Any civilization sells fuel. */
export function refuel(ship: Ship): ShipResult {
  const missing = Math.ceil(shipStats(ship).maxFuel - ship.fuel);
  if (missing <= 0) return fail('Fuel tank is already full.');
  const units = affordableUnits(ship, missing, FUEL_PRICE);
  if (units <= 0) return fail('Not enough credits.');
  return {
    ok: true,
    ship: {
      ...ship,
      fuel: Math.min(shipStats(ship).maxFuel, ship.fuel + units),
      credits: ship.credits - units * FUEL_PRICE
    }
  };
}

export function upgrade(ship: Ship, civ: Civilization, id: UpgradeId): ShipResult {
  if (!civ.hasShipyard) return fail('No shipyard here.');
  const cost = upgradeCost(ship, id);
  if (cost === null) return fail('Already at maximum level.');
  if (civ.techLevel < upgradeTechRequired(ship, id))
    return fail(`Requires a tech level ${upgradeTechRequired(ship, id)} shipyard.`);
  if (cost > ship.credits) return fail('Not enough credits.');
  return {
    ok: true,
    ship: {
      ...ship,
      credits: ship.credits - cost,
      upgrades: { ...ship.upgrades, [id]: ship.upgrades[id] + 1 }
    }
  };
}

/** What a civilization's station offers the ship: fuel everywhere, the rest at a shipyard. */
export type StationServices = {
  fuelPrice: number;
  /** Null where there is no shipyard. */
  shipyard: {
    repairCost: number;
    /** Every upgrade with its current level; `cost` is null once maxed. */
    upgrades: { id: UpgradeId; name: string; description: string; cost: number | null }[];
  } | null;
};

export function stationServices(ship: Ship, civ: Civilization): StationServices {
  return {
    fuelPrice: FUEL_PRICE,
    shipyard: civ.hasShipyard
      ? {
          repairCost: repairCost(ship),
          upgrades: UPGRADE_IDS.map((id) => ({
            id,
            name: UPGRADES[id].name,
            description: UPGRADES[id].describe(ship.upgrades[id]),
            cost: upgradeCost(ship, id)
          }))
        }
      : null
  };
}
