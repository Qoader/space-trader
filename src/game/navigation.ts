import type { Galaxy, StarSystem } from './galaxy';
import { shipStats, type Ship } from './ship';
import { distance } from './vector';

/** Fuel burnt per light year of interstellar jump. */
export const FUEL_PER_LIGHT_YEAR = 0.6;
/** Hull damage per light year jumped (micro-meteorites, radiation). */
export const HULL_WEAR_PER_LIGHT_YEAR = 0.5;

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

/** Every other system, nearest first, with what a jump there would take. */
export function jumpOptions(ship: Ship, galaxy: Galaxy, from: StarSystem): JumpOption[] {
  return galaxy.systems
    .filter((s) => s.id !== from.id)
    .map((s) => jumpOption(ship, from, s))
    .sort((a, b) => a.distance - b.distance);
}

export type JumpResult = { ok: true; ship: Ship } | { ok: false; reason: string };

export function jump(ship: Ship, from: StarSystem, to: StarSystem): JumpResult {
  if (from.id === to.id) return { ok: false, reason: 'Already in this system.' };
  const option = jumpOption(ship, from, to);
  if (!option.inRange) return { ok: false, reason: 'Out of jump range. Upgrade your engine.' };
  if (!option.affordable) return { ok: false, reason: 'Not enough fuel.' };
  return {
    ok: true,
    ship: {
      ...ship,
      fuel: ship.fuel - option.fuelCost,
      hull: Math.max(1, ship.hull - option.distance * HULL_WEAR_PER_LIGHT_YEAR)
    }
  };
}
