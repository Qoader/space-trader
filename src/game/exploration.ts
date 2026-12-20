import { findSystem, systemsNear, type StarSystem } from './galaxy';
import { shipStats } from './ship';
import type { GameState } from './state';
import { distance, type Vec2 } from './vector';

/**
 * Fog of war. A system is scanned, so the map shows its name, star colour and civilizations,
 * when it lies within the ship's sensor range of a system the ship has visited. The range is
 * the current one: upgrading the sensors also reveals more around places already visited.
 */
export function isScanned(state: GameState, system: StarSystem): boolean {
  if (state.visited.has(system.id)) return true;
  const range = shipStats(state.ship).sensorRange;
  return systemsNear(state.galaxy, system.position, range).some((s) => state.visited.has(s.id));
}

/** Ids of the scanned systems within `radius` of `point`. */
export function scannedNear(state: GameState, point: Vec2, radius: number): Set<string> {
  const range = shipStats(state.ship).sensorRange;
  const scanned = new Set<string>();
  for (const id of state.visited) {
    const visited = findSystem(state.galaxy, id);
    if (distance(visited.position, point) > radius + range) continue;
    for (const system of systemsNear(state.galaxy, visited.position, range)) scanned.add(system.id);
  }
  return scanned;
}

/** Changes whenever what is scanned may have changed: visits only add, sensors only grow. */
export const fogVersion = (state: GameState): string =>
  `${state.visited.size}:${shipStats(state.ship).sensorRange}`;
