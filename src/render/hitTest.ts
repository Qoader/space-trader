import { planetPosition, type Planet } from '../domain/world/bodies';
import { systemBodies, type StarSystem } from '../domain/world/system';
import { systemsNear, type Galaxy } from '../domain/world/galaxy';
import { starsAt } from '../domain/world/stars';
import { distance, type Vec2 } from '../core/vector';
import { inSight, vesselPose, type Vessel } from '../domain/travel/traffic';

/** Taps within this many screen pixels of a planet or star select it. */
export const TAP_SLOP = 28;
/** Taps within this many screen pixels of a star's centre land on the star. */
const STAR_TAP_PX = 10;
/** A planet drawn larger than the slop is also hit this many pixels beyond its edge. */
const PLANET_EDGE_SLOP = 8;

/** The star system nearest a tapped world point on the galaxy map, if close enough. */
export function systemAt(galaxy: Galaxy, world: Vec2, scale: number): StarSystem | null {
  const nearest = systemsNear(galaxy, world, TAP_SLOP / scale)
    .map((system) => ({ system, d: distance(system.position, world) * scale }))
    .sort((a, b) => a.d - b.d)[0];
  return nearest && nearest.d <= TAP_SLOP ? nearest.system : null;
}

/** The planet nearest a tapped world point at game time `time`, if close enough. */
export function planetAt(
  system: StarSystem,
  time: number,
  world: Vec2,
  scale: number
): Planet | null {
  const hit = systemBodies(system)
    .map((planet) => ({ planet, d: distance(planetPosition(planet, time), world) * scale }))
    .filter(({ planet, d }) => d <= Math.max(TAP_SLOP, planet.radius * scale + PLANET_EDGE_SLOP))
    .sort((a, b) => a.d - b.d)[0];
  if (!hit) return null;
  // A tap on a star does nothing, even when a planet is within the tap slop: zoomed out on a
  // phone, the slop reaches the innermost orbits.
  const onStar = starsAt({ radius: system.starRadius, color: 0 }, system.companion, time).some(
    (star) => {
      const d = distance(star.position, world) * scale;
      return d <= Math.max(star.radius * scale, STAR_TAP_PX) && d < hit.d;
    }
  );
  return onStar ? null : hit.planet;
}

/**
 * The merchant ship nearest a tapped world point at game time `time`, if close enough and in
 * sight (not fading at either end of its lane); with its distance in screen pixels.
 */
export function vesselAt(
  system: StarSystem,
  traffic: readonly Vessel[],
  time: number,
  world: Vec2,
  scale: number
): { vessel: Vessel; d: number } | null {
  const hit = traffic
    .map((vessel) => ({ vessel, pose: vesselPose(vessel, system, time) }))
    .filter(({ pose }) => inSight(pose.progress))
    .map(({ vessel, pose }) => ({ vessel, d: distance(pose.position, world) * scale }))
    .filter(({ d }) => d <= TAP_SLOP)
    .sort((a, b) => a.d - b.d)[0];
  return hit ?? null;
}
