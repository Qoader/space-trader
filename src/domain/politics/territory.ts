import { remember } from '../../core/cache';
import type { Vec2 } from '../../core/vector';
import type { Galaxy } from '../world/galaxy';
import type { StarSystem } from '../world/system';
import { claimOf, factionOfRealm, isIndependent, type Claim, type Faction } from './factions';
import { regionAt } from '../world/regions';

/**
 * A faction's territory: the space its claimed systems hold, a smooth blob that swells around
 * each of them and merges where they crowd, pushed back by every inhabited system it does not
 * hold. Empty systems inside it lie in its space (its patrols fly there); independents never do.
 * The galaxy map fills and outlines it from `territoryShape`.
 */

/** Field strength a point needs to lie inside a territory. */
const THRESHOLD = 0.3;
/** How hard each inhabited system the faction does not hold pushes its border back. */
const REPULSION = 1.4;

/** How far each claimed system's pull reaches: wider where the claim is sparse. */
export function pullOf(claim: Claim): number {
  const { realm } = claim.faction;
  const n = Math.max(1, claim.systems.length);
  return Math.max(26, 1.5 * realm.radius * Math.sqrt(Math.PI / n));
}

const kernel = (d2: number, reach2: number) => {
  if (d2 >= reach2) return 0;
  const t = 1 - d2 / reach2;
  return t * t;
};

/** The territory's field at `p`: positive inside, negative outside. */
function fieldAt(claim: Claim, reach: number, p: Vec2): number {
  const reach2 = reach * reach;
  let sum = -THRESHOLD;
  for (const s of claim.systems)
    sum += kernel((s.position.x - p.x) ** 2 + (s.position.y - p.y) ** 2, reach2);
  for (const s of claim.others)
    sum -= REPULSION * kernel((s.position.x - p.x) ** 2 + (s.position.y - p.y) ** 2, reach2);
  return sum;
}

/** The faction whose territory holds `system`, or null in independent and empty space. */
export function territoryOf(galaxy: Galaxy, system: StarSystem): Faction | null {
  const realm = regionAt(galaxy.seed, system.position).realm;
  if (!realm) return null;
  const faction = factionOfRealm(galaxy.seed, realm);
  const claim = claimOf(galaxy, faction);
  if (claim.ids.has(system.id)) return faction;
  if (claim.others.some((s) => s.id === system.id)) return null;
  return fieldAt(claim, pullOf(claim), system.position) > 0 ? faction : null;
}

/**
 * A territory as drawn, in world coordinates: its filled area as polygons (one per grid square
 * it covers, so none overlap) and its border as line segments `[x0, y0, x1, y1]`.
 */
export type TerritoryShape = {
  faction: Faction;
  fills: number[][];
  border: number[];
  /** Where to write its name: the middle of its claimed systems. */
  label: Vec2;
  /** The world rectangle it covers. */
  bounds: { x0: number; y0: number; x1: number; y1: number };
};

const shapeCache = new Map<string, TerritoryShape>();

/** A territory's shape if already worked out, without the cost of working it out. */
export const cachedTerritoryShape = (galaxy: Galaxy, faction: Faction): TerritoryShape | null =>
  shapeCache.get(`${galaxy.seed}:${faction.id}`) ?? null;

/** The outline of a faction's territory: marching squares over its field. */
export function territoryShape(galaxy: Galaxy, faction: Faction): TerritoryShape {
  return remember(shapeCache, `${galaxy.seed}:${faction.id}`, 128, () => {
    const claim = claimOf(galaxy, faction);
    const reach = pullOf(claim);
    const fills: number[][] = [];
    const border: number[] = [];
    if (claim.systems.length === 0) {
      const c = faction.capital;
      return {
        faction,
        fills,
        border,
        label: c,
        bounds: { x0: c.x, y0: c.y, x1: c.x, y1: c.y }
      };
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let lx = 0;
    let ly = 0;
    for (const s of claim.systems) {
      x0 = Math.min(x0, s.position.x - reach);
      y0 = Math.min(y0, s.position.y - reach);
      x1 = Math.max(x1, s.position.x + reach);
      y1 = Math.max(y1, s.position.y + reach);
      lx += s.position.x;
      ly += s.position.y;
    }
    const step = reach / 5;
    const cols = Math.ceil((x1 - x0) / step) + 1;
    const rows = Math.ceil((y1 - y0) / step) + 1;
    const values = new Float64Array(cols * rows);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++)
        values[j * cols + i] = fieldAt(claim, reach, { x: x0 + i * step, y: y0 + j * step });

    for (let j = 0; j < rows - 1; j++) {
      // Runs of squares wholly inside merge into one rectangle.
      let run = -1;
      const flush = (end: number) => {
        if (run < 0) return;
        const ax = x0 + run * step;
        const bx = x0 + end * step;
        const py = y0 + j * step;
        fills.push([ax, py, bx, py, bx, py + step, ax, py + step]);
        run = -1;
      };
      for (let i = 0; i < cols - 1; i++) {
        // Corners clockwise from the top left, and where the border crosses each edge.
        const v = [
          values[j * cols + i]!,
          values[j * cols + i + 1]!,
          values[(j + 1) * cols + i + 1]!,
          values[(j + 1) * cols + i]!
        ];
        const inside = v.map((x) => x > 0);
        const count = inside.filter(Boolean).length;
        if (count === 4) {
          if (run < 0) run = i;
          continue;
        }
        flush(i);
        if (count === 0) continue;
        const px = x0 + i * step;
        const py = y0 + j * step;
        const corner = (k: number): [number, number] => [
          px + (k === 1 || k === 2 ? step : 0),
          py + (k >= 2 ? step : 0)
        ];
        const cross = (a: number, b: number): [number, number] => {
          const [ax, ay] = corner(a);
          const [bx, by] = corner(b);
          const t = v[a]! / (v[a]! - v[b]!);
          return [ax + (bx - ax) * t, ay + (by - ay) * t];
        };
        // Walk the square's outline, keeping inside corners and every crossing.
        const poly: number[] = [];
        const crossings: [number, number][] = [];
        for (let k = 0; k < 4; k++) {
          const next = (k + 1) % 4;
          if (inside[k]) poly.push(...corner(k));
          if (inside[k] !== inside[next]) {
            const c = cross(k, next);
            poly.push(...c);
            crossings.push(c);
          }
        }
        fills.push(poly);
        // Two crossings make one border segment; four (a saddle) make two.
        if (crossings.length === 2) border.push(...crossings[0]!, ...crossings[1]!);
        else if (crossings.length === 4) {
          // Join each crossing to the next one round the square that bounds the same inside run.
          const start = inside[0] ? 1 : 0;
          for (let k = 0; k < 4; k += 2) {
            const a = crossings[(k + start) % 4]!;
            const b = crossings[(k + start + 1) % 4]!;
            border.push(a[0], a[1], b[0], b[1]);
          }
        }
      }
      flush(cols - 1);
    }
    const n = claim.systems.length;
    return { faction, fills, border, label: { x: lx / n, y: ly / n }, bounds: { x0, y0, x1, y1 } };
  });
}

/**
 * What kind of space a system lies in: a faction's territory, an independent world (settled, but
 * nobody's: pirates' haven), unclaimed space near people, or no man's land, where nobody lives.
 */
export type Space =
  | { kind: 'territory'; faction: Faction }
  | { kind: 'independent' }
  | { kind: 'frontier' }
  | { kind: 'void' };

export function spaceOf(galaxy: Galaxy, system: StarSystem): Space {
  const faction = territoryOf(galaxy, system);
  if (faction) return { kind: 'territory', faction };
  if (isIndependent(galaxy, system)) return { kind: 'independent' };
  return regionAt(galaxy.seed, system.position).kind === 'void'
    ? { kind: 'void' }
    : { kind: 'frontier' };
}
