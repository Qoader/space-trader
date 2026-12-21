import { cargoUsed, type Cargo, type ResourceId } from '../economy/resources';
import type { Result } from '../../core/result';
import { DEFAULT_LOOK, type ShipLook } from './appearance';

export const UPGRADE_IDS = ['engine', 'hull', 'cargo', 'containment', 'sensors'] as const;
export type UpgradeId = (typeof UPGRADE_IDS)[number];
export const MAX_UPGRADE_LEVEL = 4;

export type UpgradeInfo = { id: UpgradeId; name: string };

export type Ship = {
  credits: number;
  hull: number;
  cargo: Cargo;
  /** Average price paid per unit of each resource held. */
  paid: Partial<Record<ResourceId, number>>;
  upgrades: Record<UpgradeId, number>;
  /** Hull shape and paint: cosmetic, changed at a shipyard. */
  look: ShipLook;
};

/** A transaction or jump returns a new ship or a reason it was refused; ships are never mutated. */
export type ShipResult = Result<{ ship: Ship }>;

export type ShipStats = {
  maxHull: number;
  cargoCapacity: number;
  /** Maximum interstellar jump, in light years. */
  jumpRange: number;
  /** Highest gas tier the ship can carry: each containment level adds one. */
  maxGasTier: number;
  /** Light years around each visited system in which the galaxy map shows systems. */
  sensorRange: number;
};

/**
 * Sensor range, in light years, of sensors at `level`: always beyond the jump range of an engine
 * at the same level, so every system in jump range of a visited system is scanned.
 */
export const sensorRangeAt = (level: number): number => 25 + level * 10;

/** Jump range, in light years, of an engine at `level`. The galaxy's range tiers follow it. */
export const jumpRangeAt = (level: number): number => 22 + level * 8;

export function shipStats(ship: Ship): ShipStats {
  const { engine, hull, cargo, containment, sensors } = ship.upgrades;
  return {
    maxHull: 100 + hull * 50,
    cargoCapacity: 20 + cargo * 15,
    jumpRange: jumpRangeAt(engine),
    maxGasTier: 1 + containment,
    sensorRange: sensorRangeAt(sensors)
  };
}

export const UPGRADES: Record<UpgradeId, UpgradeInfo> = {
  engine: { id: 'engine', name: 'Engine' },
  hull: { id: 'hull', name: 'Hull plating' },
  cargo: { id: 'cargo', name: 'Cargo bay' },
  containment: { id: 'containment', name: 'Gas containment' },
  sensors: { id: 'sensors', name: 'Sensors' }
};

export function createShip(): Ship {
  const ship: Ship = {
    credits: 1000,
    hull: 0,
    cargo: {},
    paid: {},
    upgrades: { engine: 0, hull: 0, cargo: 0, containment: 0, sensors: 0 },
    look: DEFAULT_LOOK
  };
  return { ...ship, hull: shipStats(ship).maxHull };
}

export const freeCargo = (ship: Ship): number =>
  shipStats(ship).cargoCapacity - cargoUsed(ship.cargo);
export const cargoOf = (ship: Ship, resource: ResourceId): number => ship.cargo[resource] ?? 0;
