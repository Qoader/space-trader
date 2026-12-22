import { distance } from '../../core/vector';
import { systemsNear, type Galaxy } from '../world/galaxy';
import type { StarSystem } from '../world/system';

/** Systems a route search looks at, at most: beyond this the destination is too far to plan. */
const MAX_SEARCH = 900;
/** Destinations farther than this many jump ranges are not planned: building space costs. */
const MAX_SPAN_IN_JUMPS = 12;

/**
 * The route with the fewest jumps from `from` to `to` for a ship of jump range `range`, as the
 * systems visited in order (both ends included), or null when none is found nearby. Among routes
 * with as many jumps it prefers the shorter. Searches only systems in a corridor around the
 * straight line, wide enough for detours around voids.
 */
export function planRoute(
  galaxy: Galaxy,
  from: StarSystem,
  to: StarSystem,
  range: number
): StarSystem[] | null {
  if (from.id === to.id) return [from];
  const span = distance(from.position, to.position);
  if (span <= range) return [from, to];
  if (span > range * MAX_SPAN_IN_JUMPS) return null;
  const middle = {
    x: (from.position.x + to.position.x) / 2,
    y: (from.position.y + to.position.y) / 2
  };
  const systems = systemsNear(galaxy, middle, span / 2 + range * 1.5);
  if (systems.length > MAX_SEARCH) return null;
  const index = new Map(systems.map((s, i) => [s.id, i]));
  const start = index.get(from.id);
  const goal = index.get(to.id);
  if (start === undefined || goal === undefined) return null;

  // Breadth-first by jumps; within one layer, keep the shortest distance flown.
  const hops = new Array<number>(systems.length).fill(Infinity);
  const flown = new Array<number>(systems.length).fill(Infinity);
  const previous = new Array<number>(systems.length).fill(-1);
  hops[start] = 0;
  flown[start] = 0;
  let frontier = [start];
  while (frontier.length > 0 && hops[goal] === Infinity) {
    const next: number[] = [];
    for (const i of frontier) {
      const a = systems[i]!;
      for (let j = 0; j < systems.length; j++) {
        if (hops[j]! < hops[i]! + 1) continue;
        const d = distance(a.position, systems[j]!.position);
        if (d > range || j === i) continue;
        const total = flown[i]! + d;
        if (hops[j] === Infinity) next.push(j);
        if (hops[j] === Infinity || total < flown[j]!) {
          hops[j] = hops[i]! + 1;
          flown[j] = total;
          previous[j] = i;
        }
      }
    }
    frontier = next;
  }
  if (hops[goal] === Infinity) return null;
  const path: StarSystem[] = [];
  for (let i = goal; i !== -1; i = previous[i]!) path.unshift(systems[i]!);
  return path;
}
