import { cargoUsed, type Cargo, type ResourceId } from './resources';

export const UPGRADE_IDS = ['engine', 'hull', 'cargo', 'fuelTank'] as const;
export type UpgradeId = (typeof UPGRADE_IDS)[number];
export const MAX_UPGRADE_LEVEL = 4;

export type UpgradeInfo = { id: UpgradeId; name: string; describe: (level: number) => string };

export type Ship = {
  credits: number;
  hull: number;
  fuel: number;
  cargo: Cargo;
  /** Average price paid per unit of each resource held. */
  paid: Partial<Record<ResourceId, number>>;
  upgrades: Record<UpgradeId, number>;
};

export type ShipStats = {
  maxHull: number;
  maxFuel: number;
  cargoCapacity: number;
  /** In-system speed, in system units per second. */
  speed: number;
  /** Maximum interstellar jump, in light years. */
  jumpRange: number;
};

export function shipStats(ship: Ship): ShipStats {
  const { engine, hull, cargo, fuelTank } = ship.upgrades;
  return {
    maxHull: 100 + hull * 50,
    maxFuel: 40 + fuelTank * 20,
    cargoCapacity: 20 + cargo * 15,
    speed: 90 + engine * 30,
    jumpRange: 22 + engine * 8
  };
}

export const UPGRADES: Record<UpgradeId, UpgradeInfo> = {
  engine: { id: 'engine', name: 'Engine', describe: (l) => `Speed and jump range (level ${l})` },
  hull: {
    id: 'hull',
    name: 'Hull plating',
    describe: (l) => `Max hull +50 per level (level ${l})`
  },
  cargo: { id: 'cargo', name: 'Cargo bay', describe: (l) => `+15 cargo per level (level ${l})` },
  fuelTank: {
    id: 'fuelTank',
    name: 'Fuel tank',
    describe: (l) => `+20 fuel per level (level ${l})`
  }
};

export function createShip(): Ship {
  const ship: Ship = {
    credits: 1000,
    hull: 0,
    fuel: 0,
    cargo: {},
    paid: {},
    upgrades: { engine: 0, hull: 0, cargo: 0, fuelTank: 0 }
  };
  const stats = shipStats(ship);
  return { ...ship, hull: stats.maxHull, fuel: stats.maxFuel };
}

export const FUEL_PRICE = 6;
export const REPAIR_PRICE_PER_POINT = 4;

/** Cost of the next level of an upgrade, or null when maxed. */
export function upgradeCost(ship: Ship, id: UpgradeId): number | null {
  const level = ship.upgrades[id];
  return level >= MAX_UPGRADE_LEVEL ? null : 400 * Math.pow(2, level);
}

/** The shipyard tech level needed to buy the next level of an upgrade. */
export const upgradeTechRequired = (ship: Ship, id: UpgradeId): number => ship.upgrades[id] + 1;

export const freeCargo = (ship: Ship): number =>
  shipStats(ship).cargoCapacity - cargoUsed(ship.cargo);
export const cargoOf = (ship: Ship, resource: ResourceId): number => ship.cargo[resource] ?? 0;
