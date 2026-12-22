import { createRandom, hashSeed } from '../../core/random';
import type { StarSystem } from '../world/system';
import { PLATING_ABSORB, shipStats, type Ship } from '../ship/ship';

/**
 * Diving into black holes. A black hole is a system of its own (`starType: 'blackHole'`) whose
 * only body is the hole the ship orbits; it is twinned with another far away (`twinId`, placed
 * by the generator). A dive always comes out of the twin, and a dive there comes back, so a
 * black hole never strands the ship, whatever tier its twin lies in.
 */

/** How long a dive takes, in seconds of game time. */
export const WARP_SECONDS = 2.6;
/** Experience for the first dive that comes out in a system never visited. */
export const WARP_XP = 150;

export const isBlackHole = (system: StarSystem): boolean => system.starType === 'blackHole';

/** The hull a dive tears off: a share of the maximum, softened by plating; never fatal. */
export function diveDamage(ship: Ship, dive: number, seed: number): number {
  const random = createRandom(hashSeed(seed, 'dive', dive));
  const raw = shipStats(ship).maxHull * random.range(0.1, 0.22);
  const hit = Math.round(raw * (1 - PLATING_ABSORB * ship.parts.hull));
  return Math.min(hit, Math.max(0, Math.ceil(ship.hull) - 1));
}
