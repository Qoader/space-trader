import { createRandom, hashSeed } from '../../core/random';
import { distance, type Vec2 } from '../../core/vector';
import { systemsNear, tierReach, type Galaxy } from '../world/galaxy';
import { systemBodies, systemOuterRadius, type StarSystem } from '../world/system';
import { PLATING_ABSORB, shipStats, type Ship } from '../ship/ship';

/**
 * Black holes: rare singularities in empty systems. Diving into one flings the ship hundreds of
 * light years across the galaxy, into a region nobody has charted, at the cost of some hull.
 * The landing is always among systems the engine can jump between, so a dive never strands the
 * ship. Fixed per system by the galaxy's seed, outside generation.
 */
export type BlackHole = {
  /** Where it sits in its system, beyond the outermost orbit. */
  position: Vec2;
  /** Event horizon radius, in system units. */
  radius: number;
};

export const BLACK_HOLE_CHANCE = 0.06;
/** No black holes this close to the start: they are found, not handed out. */
const MIN_DISTANCE = 45;
/** How long a dive takes, in seconds of game time. */
export const WARP_SECONDS = 2.6;

/** The black hole in a system, or null: only in empty systems, about one in sixteen. */
export function blackHoleAt(seed: number, system: StarSystem): BlackHole | null {
  if (distance(system.position, { x: 0, y: 0 }) < MIN_DISTANCE) return null;
  if (systemBodies(system).some((b) => b.civilization || b.refinery)) return null;
  const random = createRandom(hashSeed(seed, 'black-hole', system.id));
  if (!random.chance(BLACK_HOLE_CHANCE)) return null;
  const angle = random.range(0, Math.PI * 2);
  const r = systemOuterRadius(system) + 45;
  return { position: { x: Math.cos(angle) * r, y: Math.sin(angle) * r }, radius: 9 };
}

/**
 * Where a dive from `from` lands: hundreds of light years away, around the galaxy and usually
 * outward, but always on a system of a tier the ship's engine reaches. Varies with each dive.
 */
export function warpTarget(
  galaxy: Galaxy,
  from: StarSystem,
  engineGrade: number,
  dive: number
): StarSystem {
  const random = createRandom(hashSeed(galaxy.seed, 'warp', from.id, dive));
  const r0 = Math.hypot(from.position.x, from.position.y);
  const maxR = tierReach(engineGrade) - 60;
  const r = Math.max(60, Math.min(maxR, r0 + random.range(80, 320)));
  const angle =
    Math.atan2(from.position.y, from.position.x) +
    (random.chance(0.5) ? 1 : -1) * random.range(0.7, 2);
  const point = { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
  for (const radius of [30, 60, 120]) {
    const near = systemsNear(galaxy, point, radius).filter(
      (s) => s.tier <= engineGrade && s.id !== from.id
    );
    if (near.length > 0)
      return near.reduce((a, b) =>
        distance(a.position, point) <= distance(b.position, point) ? a : b
      );
  }
  return from;
}

/** The hull a dive tears off: a share of the maximum, softened by plating; never fatal. */
export function diveDamage(ship: Ship, dive: number, seed: number): number {
  const random = createRandom(hashSeed(seed, 'dive', dive));
  const raw = shipStats(ship).maxHull * random.range(0.1, 0.22);
  const hit = Math.round(raw * (1 - PLATING_ABSORB * ship.parts.hull));
  return Math.min(hit, Math.max(0, Math.ceil(ship.hull) - 1));
}
