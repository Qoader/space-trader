import { findSystem, systemsNear, type Galaxy } from '../world/galaxy';
import { type StarSystem } from '../world/system';
import { shipStats, type Ship } from '../ship/ship';
import { distance, type Vec2 } from '../../core/vector';

/** What the fog of war depends on: the galaxy, the ship's sensors and where it has been. */
export type Survey = { galaxy: Galaxy; ship: Ship; visited: ReadonlySet<string> };

/**
 * Fog of war. A system is scanned, so the map shows its name, star colour and civilizations,
 * when it lies within the ship's sensor range of a system the ship has visited. The range is
 * the current one: upgrading the sensors also reveals more around places already visited.
 */
export function isScanned(survey: Survey, system: StarSystem): boolean {
  if (survey.visited.has(system.id)) return true;
  const range = shipStats(survey.ship).sensorRange;
  return systemsNear(survey.galaxy, system.position, range).some((s) => survey.visited.has(s.id));
}

/** Ids of the scanned systems within `radius` of `point`. */
export function scannedNear(survey: Survey, point: Vec2, radius: number): Set<string> {
  const range = shipStats(survey.ship).sensorRange;
  const scanned = new Set<string>();
  for (const id of survey.visited) {
    const visited = findSystem(survey.galaxy, id);
    if (distance(visited.position, point) > radius + range) continue;
    for (const system of systemsNear(survey.galaxy, visited.position, range))
      scanned.add(system.id);
  }
  return scanned;
}

/** Changes whenever what is scanned may have changed: visits only add, sensors only grow. */
export const fogVersion = (survey: Survey): string =>
  `${survey.visited.size}:${shipStats(survey.ship).sensorRange}`;
