import { cargoUsed, type Cargo, type ResourceId } from '../economy/resources';
import type { Result } from '../../core/result';
import { DEFAULT_LOOK, type ShipLook } from './appearance';

/** The ship's systems: each holds one part, bought at a shipyard. */
export const SLOT_IDS = ['engine', 'hull', 'cargo', 'containment', 'sensors'] as const;
export type SlotId = (typeof SLOT_IDS)[number];
/** Parts come in grades 1 to `MAX_GRADE`, one per shipyard tech level; 0 is the stock part. */
export const MAX_GRADE = 5;

export type SlotInfo = { id: SlotId; name: string };

export type Ship = {
  credits: number;
  hull: number;
  cargo: Cargo;
  /** Average price paid per unit of each resource held. */
  paid: Partial<Record<ResourceId, number>>;
  /** Grade of the part fitted in each slot: 0 for the stock part a new ship carries. */
  parts: Record<SlotId, number>;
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
  /** Highest gas tier the ship can carry: a grade-N containment part carries tier N. */
  maxGasTier: number;
  /** Light years around each visited system in which the galaxy map shows systems. */
  sensorRange: number;
};

/**
 * Sensor range, in light years, of sensors of `grade`: always beyond the jump range of an engine
 * of the same grade, so every system in jump range of a visited system is scanned.
 */
export const sensorRangeAt = (grade: number): number => 25 + grade * 10;

/** Jump range, in light years, of an engine of `grade`. The galaxy's range tiers follow it. */
export const jumpRangeAt = (grade: number): number => 22 + grade * 8;

export function shipStats(ship: Ship): ShipStats {
  const { engine, hull, cargo, containment, sensors } = ship.parts;
  return {
    maxHull: 100 + hull * 50,
    cargoCapacity: 20 + cargo * 15,
    jumpRange: jumpRangeAt(engine),
    maxGasTier: Math.max(1, containment),
    sensorRange: sensorRangeAt(sensors)
  };
}

export const SLOTS: Record<SlotId, SlotInfo> = {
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
    parts: { engine: 0, hull: 0, cargo: 0, containment: 0, sensors: 0 },
    look: DEFAULT_LOOK
  };
  return { ...ship, hull: shipStats(ship).maxHull };
}

export const freeCargo = (ship: Ship): number =>
  shipStats(ship).cargoCapacity - cargoUsed(ship.cargo);
export const cargoOf = (ship: Ship, resource: ResourceId): number => ship.cargo[resource] ?? 0;
