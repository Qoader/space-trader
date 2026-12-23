import { createRandom, hashSeed } from '../../core/random';
import type { StarSystem } from '../world/system';
import { shipStats, type Ship } from '../ship/ship';
import type { Pose } from './flight';

/**
 * Diving into black holes. A black hole is a system of its own (`starType: 'blackHole'`) whose
 * only body is the hole the ship orbits; it is twinned with another far away (`twinId`, placed
 * by the generator). A dive always comes out of the twin, and a dive there comes back, so a
 * black hole never strands the ship, whatever tier its twin lies in.
 */

/** How long a dive takes, in seconds of game time. */
export const WARP_SECONDS = 2.6;

export const isBlackHole = (system: StarSystem): boolean => system.starType === 'blackHole';

/** The hull a dive tears off: a share of the maximum, softened by plating; never fatal. */
export function diveDamage(ship: Ship, dive: number, seed: number): number {
  const random = createRandom(hashSeed(seed, 'dive', dive));
  const raw = shipStats(ship).maxHull * random.range(0.1, 0.22);
  const hit = Math.round(raw * (1 - shipStats(ship).armour));
  return Math.min(hit, Math.max(0, Math.ceil(ship.hull) - 1));
}

/**
 * Where a diving ship is, `elapsed` seconds into the dive: dragged in, it spirals down from its
 * orbit (`orbit`, the pose it would have had) onto the hole at the centre.
 */
export function warpPose(orbit: Pose, elapsed: number): Pose {
  const t = Math.min(1, elapsed / WARP_SECONDS);
  const pull = t * t * (3 - 2 * t);
  const turn = pull * Math.PI * 5;
  const { x: dx, y: dy } = orbit.position;
  const k = 1 - pull;
  return {
    position: {
      x: (dx * Math.cos(turn) - dy * Math.sin(turn)) * k,
      y: (dx * Math.sin(turn) + dy * Math.cos(turn)) * k
    },
    heading: Math.atan2(dy, dx) + turn + Math.PI / 2
  };
}
