import type { Civilization } from '../economy/civilizations';
import type { Refinery } from '../economy/refineries';
import type { Vec2 } from '../../core/vector';

/** `singularity` is the black hole of a black-hole system: the ship orbits it like a planet. */
export const PLANET_KINDS = [
  'rocky',
  'ocean',
  'desert',
  'ice',
  'lava',
  'gas',
  'singularity'
] as const;
export type PlanetKind = (typeof PLANET_KINDS)[number];

/** A circular orbit around the system's centre, or around a planet for a moon. */
export type Orbit = {
  /** Distance from what it circles, in system units. */
  orbitRadius: number;
  /** Seconds for one full orbit. */
  orbitPeriod: number;
  /** Angle (radians) at time 0. */
  orbitPhase: number;
};

/**
 * A planet, or a moon circling one. Both can be flown to, orbited and docked at when they host a
 * civilization or a refinery (never both); a moon's civilization never has a shipyard, and jumps
 * always arrive at a planet.
 */
export type Planet = Orbit & {
  id: string;
  name: string;
  kind: PlanetKind;
  radius: number;
  civilization: Civilization | null;
  refinery: Refinery | null;
  /** For a moon, the id of its planet; null for a planet. */
  parentId: string | null;
  /** For a moon, a copy of its planet's orbit, which its position composes with. */
  parentOrbit: Orbit | null;
  /** The moons circling a planet, innermost first. A moon has none. */
  moons: Planet[];
};

/** Distance from a planet's or moon's surface at which the ship orbits it. */
export const ORBIT_GAP = 14;

/** Kepler-ish: outer orbits take longer. Seconds for one turn at `orbitRadius`. */
export const orbitPeriodAt = (orbitRadius: number) => 60 * Math.pow(orbitRadius / 100, 1.5);

/** Planet position (relative to its star) at the given game time, in seconds. */
export function planetPosition(planet: Planet, time: number): Vec2 {
  const own = orbitOffset(planet, time);
  if (!planet.parentOrbit) return own;
  const parent = orbitOffset(planet.parentOrbit, time);
  return { x: parent.x + own.x, y: parent.y + own.y };
}

/** Where a body on `orbit` is at game time `time`, relative to what it circles. */
function orbitOffset(orbit: Orbit, time: number): Vec2 {
  const angle = orbit.orbitPhase + (time / orbit.orbitPeriod) * Math.PI * 2;
  return { x: Math.cos(angle) * orbit.orbitRadius, y: Math.sin(angle) * orbit.orbitRadius };
}

/** How far from its centre a planet and its moons reach. */
export const planetExtent = (planet: Planet): number =>
  Math.max(planet.radius, ...planet.moons.map((m) => m.orbitRadius + m.radius));
