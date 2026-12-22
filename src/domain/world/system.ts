import type { SystemEconomy } from '../economy/economy';
import type { Vec2 } from '../../core/vector';
import { planetExtent, type Planet } from './bodies';
import type { Belt, Companion, StarType } from './stars';

export type StarSystem = {
  id: string;
  name: string;
  /** Position on the galaxy map, in light years. */
  position: Vec2;
  /** Sets the star's size, glow, number of planets and where its temperate zone lies. */
  starType: StarType;
  /** Tinted after the colour of gas the system produces (`starColorFor`). */
  starColor: number;
  starRadius: number;
  /** A binary system's second star, tinted the same way; null for a single star. */
  companion: Companion | null;
  /** Range tier of the cell it belongs to (`RANGE_TIERS`): sets its civilizations' tech. */
  tier: number;
  /** Ordered outward. */
  planets: Planet[];
  /** Rings of rocks between some orbits: drawn, never orbited or docked at. */
  belts: Belt[];
  /** Gas offer and demand, shared by every planet of the system. */
  economy: SystemEconomy;
  /**
   * For a black hole (`starType: 'blackHole'`), the id of its twin, where a dive comes out;
   * null for a star. A black hole's only body is itself (a `singularity`), which the ship orbits.
   */
  twinId: string | null;
};

/** Every planet and moon of a system, each planet followed by its moons. */
export const systemBodies = (system: StarSystem): Planet[] =>
  system.planets.flatMap((planet) => [planet, ...planet.moons]);

/** The planet on the system's outermost orbit: jumps arrive orbiting it. Orbits grow outward. */
export function outermostPlanet(system: StarSystem): Planet {
  const planet = system.planets.at(-1);
  if (!planet) throw new Error(`System ${system.id} has no planets`);
  return planet;
}

/** Radius of the system's outermost orbit. */
export const systemOuterRadius = (system: StarSystem): number => {
  const outer = system.planets.at(-1);
  return outer ? outer.orbitRadius + planetExtent(outer) : 200;
};

/** A planet or moon of the system, by id. */
export function findPlanet(system: StarSystem, id: string): Planet {
  const planet = systemBodies(system).find((p) => p.id === id);
  if (!planet) throw new Error(`Unknown planet ${id} in ${system.id}`);
  return planet;
}
