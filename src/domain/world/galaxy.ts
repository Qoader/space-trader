import { remember } from '../../core/cache';
import { createRandom, hashSeed } from '../../core/random';
import { distance, type Vec2 } from '../../core/vector';
import type { Planet } from './bodies';
import { createStarfield, sectorsNear, sectorStars, TIER_WIDTH, type Starfield } from './starfield';
import { generateBlackHole, generateSystem } from './systemGeneration';
import { sectorBlackHole } from './blackHoles';
import { settlementAt } from './regions';
import type { StarSystem } from './system';

/**
 * The endless galaxy: its seed, its starfield and a cache of the sectors built so far. A sector
 * is rebuilt from the seed alone, so the caches never change what a query returns, whatever was
 * generated first.
 */
export type Galaxy = Starfield & { sectors: Map<string, StarSystem[]> };

/**
 * Bump whenever generation changes what a seed builds: saves made with another version are
 * discarded, since their ids would point into a different galaxy. `generation.test.ts` records
 * what each version builds.
 */
export const GENERATOR_VERSION = 12;

/** Sectors kept in the cache; older ones are rebuilt when needed again. */
const SECTOR_CACHE_LIMIT = 256;

/** A galaxy for a seed. Nothing is generated until a sector is asked for. */
export function generateGalaxy(seed: number): Galaxy {
  return { ...createStarfield(seed), sectors: new Map() };
}

/** Every system within `radius` light years of `point`. */
export function systemsNear(galaxy: Galaxy, point: Vec2, radius: number): StarSystem[] {
  const found: StarSystem[] = [];
  for (const { cx, cy } of sectorsNear(galaxy.seed, point, radius)) {
    for (const system of sectorSystems(galaxy, cx, cy)) {
      if (distance(system.position, point) <= radius) found.push(system);
    }
  }
  return found;
}

/** The systems a sector owns: the stars of its hub's cell. */
export function sectorSystems(galaxy: Galaxy, cx: number, cy: number): StarSystem[] {
  return remember(
    galaxy.sectors,
    `${cx},${cy}`,
    SECTOR_CACHE_LIMIT,
    () => buildSector(galaxy, cx, cy),
    true
  );
}

/** A system in this galaxy, generated if needed. Ids name their sector: `s3_-2_b1`. */
export function findSystem(galaxy: Galaxy, id: string): StarSystem {
  const match = /^s(-?\d+)_(-?\d+)_[a-z]\d+$/.exec(id);
  const system =
    match && sectorSystems(galaxy, Number(match[1]), Number(match[2])).find((s) => s.id === id);
  if (!system) throw new Error(`Unknown system ${id}`);
  return system;
}

/** Builds a sector's systems from the seed alone. */
function buildSector(galaxy: Galaxy, cx: number, cy: number): StarSystem[] {
  const stars = sectorStars(galaxy, cx, cy);
  const hole = sectorBlackHole(galaxy, cx, cy);
  return stars.map((s, i) => {
    const random = createRandom(hashSeed(galaxy.seed, 'system', s.id));
    return s.id === hole?.starId
      ? generateBlackHole(random, s, hole.twinId)
      : generateSystem(
          random,
          s,
          cx === 0 && cy === 0 && i === 0,
          settlementAt(galaxy.seed, s.position)
        );
  });
}

/**
 * Where a new game starts: the start sector's central system, which always has a civilization
 * with a shipyard.
 */
export function startingPlanet(galaxy: Galaxy): { system: StarSystem; planet: Planet } {
  const system = findSystem(galaxy, 's0_0_b0');
  const planet = system.planets.find((p) => p.civilization?.hasShipyard);
  if (!planet) throw new Error('The start system has no shipyard');
  return { system, planet };
}

/**
 * How far from the start a ship whose engine reaches range tier `tier` can roam: every system
 * closer than this belongs to a tier it reaches (cells near the edge may still lie beyond).
 */
export const tierReach = (tier: number): number => (tier + 1) * TIER_WIDTH;
