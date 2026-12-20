import { systemsNear, type Galaxy } from '../world/galaxy';
import { type StarSystem } from '../world/system';
import { fail } from '../../core/result';
import { shipStats, type Ship, type ShipResult } from '../ship/ship';
import { distance } from '../../core/vector';

/** Fuel burnt per light year of interstellar jump. */
export const FUEL_PER_LIGHT_YEAR = 0.6;
/** Hull damage per light year jumped (micro-meteorites, radiation). */
export const HULL_WEAR_PER_LIGHT_YEAR = 0.5;

/** Seconds the drive charges before a jump, then seconds the ship spends crossing to the target. */
export const JUMP_CHARGE_SECONDS = 0.6;
export const JUMP_TRAVEL_SECONDS = 0.5;
export const JUMP_SECONDS = JUMP_CHARGE_SECONDS + JUMP_TRAVEL_SECONDS;

export type JumpOption = {
  system: StarSystem;
  distance: number;
  fuelCost: number;
  inRange: boolean;
  affordable: boolean;
};

export function jumpOption(ship: Ship, from: StarSystem, to: StarSystem): JumpOption {
  const d = distance(from.position, to.position);
  const fuelCost = Math.ceil(d * FUEL_PER_LIGHT_YEAR);
  return {
    system: to,
    distance: d,
    fuelCost,
    inRange: d <= shipStats(ship).jumpRange,
    affordable: fuelCost <= ship.fuel
  };
}

/** Every other system within jump range, nearest first, with what a jump there would take. */
export function jumpOptions(ship: Ship, galaxy: Galaxy, from: StarSystem): JumpOption[] {
  return systemsNear(galaxy, from.position, shipStats(ship).jumpRange)
    .filter((s) => s.id !== from.id)
    .map((s) => jumpOption(ship, from, s))
    .sort((a, b) => a.distance - b.distance);
}

export function jump(ship: Ship, from: StarSystem, to: StarSystem): ShipResult {
  if (from.id === to.id) return fail('Already in this system.');
  const option = jumpOption(ship, from, to);
  if (!option.inRange) return fail('Out of jump range. Upgrade your engine.');
  if (!option.affordable) return fail('Not enough fuel.');
  return {
    ok: true,
    ship: {
      ...ship,
      fuel: ship.fuel - option.fuelCost,
      hull: Math.max(1, ship.hull - option.distance * HULL_WEAR_PER_LIGHT_YEAR)
    }
  };
}
