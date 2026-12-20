import {
  planetPosition,
  systemsNear,
  type Galaxy,
  type Planet,
  type StarSystem
} from '../game/galaxy';
import { distance, type Vec2 } from '../game/vector';

/** Taps within this many screen pixels of a planet or star select it. */
export const TAP_SLOP = 28;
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
  const hit = system.planets
    .map((planet) => ({ planet, d: distance(planetPosition(planet, time), world) * scale }))
    .filter(({ planet, d }) => d <= Math.max(TAP_SLOP, planet.radius * scale + PLANET_EDGE_SLOP))
    .sort((a, b) => a.d - b.d)[0];
  return hit?.planet ?? null;
}
