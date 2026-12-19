import type { Civilization } from './civilizations';
import { buyCost, sellValue, type Stock } from './market';
import type { ResourceId } from './resources';
import {
  cargoOf,
  freeCargo,
  FUEL_PRICE,
  REPAIR_PRICE_PER_POINT,
  shipStats,
  upgradeCost,
  upgradeTechRequired,
  type Ship,
  type UpgradeId
} from './ship';

/** Every transaction returns a new ship or a reason it was refused; ships are never mutated. */
export type TradeResult = { ok: true; ship: Ship } | { ok: false; reason: string };

const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });

/** A market trade also changes the civilization's stock. */
export type MarketResult = { ok: true; ship: Ship; stock: Stock } | { ok: false; reason: string };

export function buy(
  ship: Ship,
  civ: Civilization,
  stock: Stock,
  resource: ResourceId,
  qty: number
): MarketResult {
  if (!Number.isInteger(qty) || qty <= 0) return fail('Quantity must be a positive whole number.');
  if (stock[resource] === 0) return fail('Out of stock.');
  if (qty > stock[resource]) return fail(`Only ${stock[resource]} in stock.`);
  const cost = buyCost(civ, resource, stock[resource], qty);
  if (cost > ship.credits) return fail('Not enough credits.');
  if (qty > freeCargo(ship)) return fail('Not enough cargo space.');
  const held = cargoOf(ship, resource);
  const paid = ((ship.paid[resource] ?? 0) * held + cost) / (held + qty);
  return {
    ok: true,
    ship: {
      ...ship,
      credits: ship.credits - cost,
      cargo: { ...ship.cargo, [resource]: held + qty },
      paid: { ...ship.paid, [resource]: paid }
    },
    stock: { ...stock, [resource]: stock[resource] - qty }
  };
}

export function sell(
  ship: Ship,
  civ: Civilization,
  stock: Stock,
  resource: ResourceId,
  qty: number
): MarketResult {
  if (!Number.isInteger(qty) || qty <= 0) return fail('Quantity must be a positive whole number.');
  if (qty > cargoOf(ship, resource)) return fail('You do not carry that much.');
  const cargo = { ...ship.cargo, [resource]: cargoOf(ship, resource) - qty };
  const paid = { ...ship.paid };
  if (cargo[resource] === 0) {
    delete cargo[resource];
    delete paid[resource];
  }
  return {
    ok: true,
    ship: {
      ...ship,
      credits: ship.credits + sellValue(civ, resource, stock[resource], qty),
      cargo,
      paid
    },
    stock: { ...stock, [resource]: stock[resource] + qty }
  };
}

export const repairCost = (ship: Ship): number =>
  Math.ceil(shipStats(ship).maxHull - ship.hull) * REPAIR_PRICE_PER_POINT;

/** Repairs as much hull as the player can afford. */
export function repair(ship: Ship, civ: Civilization): TradeResult {
  if (!civ.hasShipyard) return fail('No shipyard here.');
  const missing = Math.ceil(shipStats(ship).maxHull - ship.hull);
  if (missing <= 0) return fail('Hull is already intact.');
  const points = Math.min(missing, Math.floor(ship.credits / REPAIR_PRICE_PER_POINT));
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
export function refuel(ship: Ship): TradeResult {
  const missing = Math.ceil(shipStats(ship).maxFuel - ship.fuel);
  if (missing <= 0) return fail('Fuel tank is already full.');
  const units = Math.min(missing, Math.floor(ship.credits / FUEL_PRICE));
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

export function upgrade(ship: Ship, civ: Civilization, id: UpgradeId): TradeResult {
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
