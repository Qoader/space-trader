import { remember } from '../../core/cache';
import { cloudNoise, valueNoise } from '../../core/noise';
import { createRandom, hashSeed } from '../../core/random';
import { distance, type Vec2 } from '../../core/vector';
import { jumpRangeAt, MAX_GRADE } from '../ship/ship';

/**
 * Where the stars are: a continuous starfield grown cell by cell from the start (see
 * docs/procedural-generation.md). It knows positions and range tiers only; what a star system
 * holds is decided by `systemGeneration.ts`.
 */

/**
 * Jump range needed to cross into each range tier: tier 0 surrounds the start and needs a new
 * ship's range, tier `t` needs an engine of grade `t`.
 */
export const RANGE_TIERS: readonly number[] = Array.from({ length: MAX_GRADE + 1 }, (_, l) =>
  jumpRangeAt(l)
);
export const MAX_TIER = RANGE_TIERS.length - 1;
/**
 * Sectors index the endless plane for lazy generation, light years wide. Each holds one hub,
 * strayed far from its grid point, and owns the hub's Voronoi cell: the points closer to it than
 * to any other hub. The cells' irregular edges are never drawn; they only decide which sector
 * builds which stars.
 */
export const SECTOR_SIZE = 140;
/** How far a hub may stray from its sector's middle, on each axis. */
const HUB_JITTER = 52;
/** Any point lies within this of its cell's hub: √2 · (140 / 2 + 52). */
const CELL_REACH = Math.SQRT2 * (SECTOR_SIZE / 2 + HUB_JITTER);
/** Width of each range tier, by the distance of a cell's hub from the start. */
export const TIER_WIDTH = 2 * SECTOR_SIZE;
/** Systems are never closer than this. */
export const MIN_SYSTEM_SPACING = 7.5;
/** Spacing of stars where the field is densest. */
const DENSE_SPACING = 9;
/** Spacing in the thinnest ordinary regions and in voids, as shares of the tier's jump range. */
const SPARSE_SHARE = 0.68;
const VOID_SHARE = 0.85;
/** Size, in light years, of the density field's clouds and of its voids. */
const CLOUD_SCALE = 120;
const VOID_SCALE = 230;
/** Noise above which space thins into a void; none within `CALM_RADIUS` of the start. */
const VOID_THRESHOLD = 0.68;
const CALM_RADIUS = 70;
/** Within this of another tier's cell, stars thin out: the borderlands. */
const BORDERLAND = 70;
/** Attempts to place a star next to each one already placed. */
const ATTEMPTS = 20;
/** Cells (hubs and their stars' positions) kept in their cache. */
const CELL_CACHE_LIMIT = 4096;

/** The seed and the cells built so far: a cell's stars seed its neighbours further from the start. */
export type Starfield = { seed: number; cells: Map<number, Cell> };

/** A star's place in the field: the id it is known by, its position and its cell's range tier. */
export type StarSite = { id: string; position: Vec2; tier: number };

/** An empty starfield for a seed. Nothing is grown until a sector is asked for. */
export const createStarfield = (seed: number): Starfield => ({ seed, cells: new Map() });

/**
 * The sectors whose cells may hold stars within `radius` light years of `point`: a cell's stars
 * lie within `CELL_REACH` of its hub.
 */
export function sectorsNear(
  seed: number,
  point: Vec2,
  radius: number
): { cx: number; cy: number }[] {
  const reach = radius + CELL_REACH;
  const x0 = Math.floor((point.x - reach - HUB_JITTER) / SECTOR_SIZE);
  const x1 = Math.ceil((point.x + reach + HUB_JITTER) / SECTOR_SIZE);
  const y0 = Math.floor((point.y - reach - HUB_JITTER) / SECTOR_SIZE);
  const y1 = Math.ceil((point.y + reach + HUB_JITTER) / SECTOR_SIZE);
  const found: { cx: number; cy: number }[] = [];
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      if (distance(hubPosition(seed, cx, cy), point) <= reach) found.push({ cx, cy });
    }
  }
  return found;
}

/** The stars of a sector: those of its hub's cell, grown (with its parents) if needed. */
export const sectorStars = (field: Starfield, cx: number, cy: number): StarSite[] =>
  cellStars(field, cellAt(field, cx, cy));

/** A number naming a sector, cheaper to look up than a string. Sectors span ±2²⁰ on each axis. */
const cellKey = (cx: number, cy: number) => (cx + 0x100000) * 0x200000 + (cy + 0x100000);

/** Where a sector's hub lies. The start hub is at the origin. */
function hubPosition(seed: number, cx: number, cy: number): Vec2 {
  if (cx === 0 && cy === 0) return { x: 0, y: 0 };
  const random = createRandom(hashSeed(seed, 'centre', cx, cy));
  return {
    x: cx * SECTOR_SIZE + random.range(-HUB_JITTER, HUB_JITTER),
    y: cy * SECTOR_SIZE + random.range(-HUB_JITTER, HUB_JITTER)
  };
}

/** The range tier of a hub: it grows with the hub's distance from the start, up to `MAX_TIER`. */
const tierAt = (hub: Vec2): number =>
  Math.min(MAX_TIER, Math.floor(Math.hypot(hub.x, hub.y) / TIER_WIDTH));

/** A hub near a cell, as the cell's generation sees it. */
type Neighbour = { cell: Vec2; hub: Vec2; tier: number };

/** A sector's hub and Voronoi cell, and the stars that fill it once grown. */
type Cell = {
  cell: Vec2;
  hub: Vec2;
  tier: number;
  /** Hubs near enough to bound the cell or crowd its stars. */
  nearby: Neighbour[];
  /**
   * Neighbouring cells its stars may grow from, best first: those whose hubs are nearer the start,
   * of the same tier first, then by the length of the shared edge. The first that seeds any star
   * is its parent. Empty for the start's cell.
   */
  parents: Neighbour[];
  /** Filled in by `cellStars`. */
  stars?: StarSite[];
};

function cellAt(field: Starfield, cx: number, cy: number): Cell {
  return remember(field.cells, cellKey(cx, cy), CELL_CACHE_LIMIT, () => {
    const hub = hubPosition(field.seed, cx, cy);
    const nearby: Neighbour[] = [];
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        if (dx === 0 && dy === 0) continue;
        const other = hubPosition(field.seed, cx + dx, cy + dy);
        nearby.push({ cell: { x: cx + dx, y: cy + dy }, hub: other, tier: tierAt(other) });
      }
    }
    // Greedy routing on a Delaunay graph always finds a neighbour strictly nearer the target, so
    // every cell but the start's has a parent candidate, and parents lead back to the start.
    const tier = tierAt(hub);
    const parents =
      cx === 0 && cy === 0
        ? []
        : nearby
            .filter((n) => Math.hypot(n.hub.x, n.hub.y) < Math.hypot(hub.x, hub.y))
            .map((n) => ({ n, edge: sharedEdge(hub, n.hub, nearby) }))
            .filter(({ edge }) => edge > 0)
            .sort(
              (a, b) => Number(b.n.tier === tier) - Number(a.n.tier === tier) || b.edge - a.edge
            )
            .map(({ n }) => n);
    return { cell: { x: cx, y: cy }, hub, tier, nearby, parents };
  });
}

/** Length of the edge the cells of hubs `a` and `b` share, 0 if they do not touch. */
function sharedEdge(a: Vec2, b: Vec2, others: readonly Neighbour[]): number {
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const length = distance(a, b);
  const along = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  // Points middle + t · along; each other hub c keeps those nearer a than c.
  let low = -1e6;
  let high = 1e6;
  for (const { hub: c } of others) {
    if (c.x === b.x && c.y === b.y) continue;
    const towards = { x: c.x - a.x, y: c.y - a.y };
    const slope = 2 * (along.x * towards.x + along.y * towards.y);
    const room =
      c.x * c.x +
      c.y * c.y -
      a.x * a.x -
      a.y * a.y -
      2 * (middle.x * towards.x + middle.y * towards.y);
    if (slope > 0) high = Math.min(high, room / slope);
    else if (slope < 0) low = Math.max(low, room / slope);
    else if (room < 0) return 0;
    if (low >= high) return 0;
  }
  return high - low;
}

/** How far `point` lies inside `hub`'s side of its bisector with `other` (negative: outside). */
const sideOf = (point: Vec2, hub: Vec2, other: Vec2) =>
  ((point.x - other.x) ** 2 +
    (point.y - other.y) ** 2 -
    (point.x - hub.x) ** 2 -
    (point.y - hub.y) ** 2) /
  (2 * distance(hub, other));

/**
 * `sideOf(p, hub, other)` as `x · p.x + y · p.y + offset`, with the room to keep from that edge
 * and whether it borders another tier.
 */
function edgeFunction(hub: Vec2, other: Vec2, margin: number, border: boolean) {
  const length = distance(hub, other);
  return {
    x: (hub.x - other.x) / length,
    y: (hub.y - other.y) / length,
    offset: (other.x ** 2 + other.y ** 2 - hub.x ** 2 - hub.y ** 2) / (2 * length),
    margin,
    border
  };
}

/**
 * Room a cell's stars keep from its edge with another cell, so stars on either side never come
 * closer than the minimum spacing or, between tiers, than the lower tier's jump range.
 */
const edgeMargin = (a: number, b: number) =>
  a === b ? MIN_SYSTEM_SPACING / 2 : ((RANGE_TIERS[Math.max(a, b) - 1] ?? 0) + 1) / 2;

/**
 * The stars of a cell, grown outward from its parent's (Bridson's sampling): each new star lies
 * within the tier's jump range of a star already placed, so every star is reachable from the start
 * at its tier's range, and nothing needs lanes. Spacing follows a noise field of clouds, thin
 * regions and voids, and widens near another tier. A star stays clear of every other cell's edge
 * by `edgeMargin`, except the parent's, where it is checked against the parent's stars: crossing
 * into a higher tier takes a hop longer than the lower tier's range, and nothing shorter does.
 */
function cellStars(field: Starfield, cell: Cell): StarSite[] {
  if (cell.stars) return cell.stars;
  const { x: cx, y: cy } = cell.cell;
  let own: Vec2[] = cell.parents.length === 0 ? grow(field, cell, null) : [];
  for (const parent of cell.parents) {
    own = grow(field, cell, parent);
    if (own.length > 0) break;
  }
  cell.stars = own.map((position, i) => ({ id: `s${cx}_${cy}_b${i}`, position, tier: cell.tier }));
  return cell.stars;
}

/** The star positions of a cell grown from `parent`'s stars, or from its hub for the start's. */
function grow(field: Starfield, cell: Cell, parent: Neighbour | null): Vec2[] {
  const { seed } = field;
  const { x: cx, y: cy } = cell.cell;
  const random = createRandom(hashSeed(seed, 'sector', cx, cy));
  const range = RANGE_TIERS[cell.tier] ?? 0;
  const crossing = parent !== null && parent.tier < cell.tier;
  const lowerRange = crossing ? (RANGE_TIERS[cell.tier - 1] ?? 0) : 0;
  // Each other cell's edge as a linear function: how far a point lies inside this cell's side.
  // Hubs so far away that their edge stays beyond the margins and the borderlands are skipped.
  const edges = cell.nearby
    .filter((n) => n !== parent && distance(n.hub, cell.hub) < 2 * (CELL_REACH + BORDERLAND))
    .sort((a, b) => distance(a.hub, cell.hub) - distance(b.hub, cell.hub))
    .map((n) => edgeFunction(cell.hub, n.hub, edgeMargin(cell.tier, n.tier), n.tier !== cell.tier));
  const parentEdge = parent ? edgeFunction(cell.hub, parent.hub, 0, crossing) : null;
  const parentStars = parent ? cellStars(field, cellAt(field, parent.cell.x, parent.cell.y)) : [];
  // Parent stars near the shared edge are where growth starts, and all a crossing must clear.
  const seeds = parent
    ? parentStars.filter((s) => sideOf(s.position, parent.hub, cell.hub) <= range)
    : [];
  const nearEdge = seeds;

  /** Wanted spacing at a point inside the cell, or null where no star may go. */
  const spacingAt = (p: Vec2): number | null => {
    let border = Infinity;
    for (const edge of parentEdge ? [parentEdge, ...edges] : edges) {
      const side = edge.x * p.x + edge.y * p.y + edge.offset;
      if (side < edge.margin) return null;
      if (edge.border) border = Math.min(border, side);
    }
    const sparse = SPARSE_SHARE * range;
    const cloud = cloudNoise(seed, p.x / CLOUD_SCALE, p.y / CLOUD_SCALE);
    let spacing =
      DENSE_SPACING + (sparse - DENSE_SPACING) * Math.min(1, Math.max(0, (cloud - 0.25) / 0.5));
    if (border < BORDERLAND)
      spacing = Math.max(spacing, sparse - (sparse - spacing) * (border / BORDERLAND));
    const empty = valueNoise(seed ^ 0x2f6b, p.x / VOID_SCALE, p.y / VOID_SCALE);
    if (empty > VOID_THRESHOLD && Math.hypot(p.x, p.y) > CALM_RADIUS) {
      spacing = Math.max(spacing, VOID_SHARE * range);
    }
    return Math.max(MIN_SYSTEM_SPACING, spacing);
  };

  // Stars placed so far, own and the parent's, bucketed for spacing checks.
  const BUCKET = 10;
  const buckets = new Map<number, Vec2[]>();
  const bucketOf = (x: number, y: number) =>
    cellKey(Math.floor(x / BUCKET), Math.floor(y / BUCKET));
  const add = (p: Vec2) => {
    const key = bucketOf(p.x, p.y);
    const list = buckets.get(key);
    if (list) list.push(p);
    else buckets.set(key, [p]);
  };
  const crowded = (p: Vec2, spacing: number) => {
    const reach = Math.ceil(spacing / BUCKET);
    const bx = Math.floor(p.x / BUCKET);
    const by = Math.floor(p.y / BUCKET);
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dy = -reach; dy <= reach; dy++) {
        for (const q of buckets.get(cellKey(bx + dx, by + dy)) ?? []) {
          if (distance(p, q) < spacing) return true;
        }
      }
    }
    return false;
  };
  for (const s of parentStars) add(s.position);

  const own: Vec2[] = [];
  const active: { position: Vec2; foreign: boolean }[] = seeds.map((s) => ({
    position: s.position,
    foreign: true
  }));
  if (!parent) {
    own.push(cell.hub);
    add(cell.hub);
    active.push({ position: cell.hub, foreign: false });
  }
  while (active.length > 0) {
    const slot = random.int(0, active.length - 1);
    const from = active[slot]!;
    const fromSpacing = spacingAt(from.position) ?? DENSE_SPACING;
    // Hops out of a lower tier's cell are longer than its range, at most this tier's.
    // Hops from the parent's stars reach as far as this tier's range, so sparse space still
    // seeds the cell; out of a lower tier they are longer than that tier's range.
    const [near, far] = from.foreign
      ? [crossing ? lowerRange + 0.5 : MIN_SYSTEM_SPACING, range]
      : [fromSpacing, Math.min(range, Math.max(1.7 * fromSpacing, fromSpacing + 4))];
    let placed = false;
    for (let attempt = 0; attempt < ATTEMPTS && !placed; attempt++) {
      const angle = random.range(0, 2 * Math.PI);
      const step = random.range(near, far);
      const candidate = {
        x: from.position.x + Math.cos(angle) * step,
        y: from.position.y + Math.sin(angle) * step
      };
      const spacing = spacingAt(candidate);
      if (spacing === null || crowded(candidate, spacing)) continue;
      if (crossing && nearEdge.some((s) => distance(s.position, candidate) <= lowerRange)) continue;
      own.push(candidate);
      add(candidate);
      active.push({ position: candidate, foreign: false });
      placed = true;
    }
    if (!placed) active.splice(slot, 1);
  }
  return own;
}

/** The positions of every star within `radius` of `point`, before any system is generated. */
export function starsNear(field: Starfield, point: Vec2, radius: number): StarSite[] {
  const found: StarSite[] = [];
  for (const { cx, cy } of sectorsNear(field.seed, point, radius))
    for (const site of sectorStars(field, cx, cy))
      if (distance(site.position, point) <= radius) found.push(site);
  return found;
}

/**
 * The spacing the starfield aims for at `p` in ordinary space, from its noise fields alone (no
 * cell edges, no borderlands): cheap enough to sample many times without growing any star.
 */
export function nominalSpacingAt(seed: number, p: Vec2): number {
  const tier = Math.min(MAX_TIER, Math.floor(Math.hypot(p.x, p.y) / TIER_WIDTH));
  const range = RANGE_TIERS[tier] ?? 0;
  const sparse = SPARSE_SHARE * range;
  const cloud = cloudNoise(seed, p.x / CLOUD_SCALE, p.y / CLOUD_SCALE);
  let spacing =
    DENSE_SPACING + (sparse - DENSE_SPACING) * Math.min(1, Math.max(0, (cloud - 0.25) / 0.5));
  const empty = valueNoise(seed ^ 0x2f6b, p.x / VOID_SCALE, p.y / VOID_SCALE);
  if (empty > VOID_THRESHOLD && Math.hypot(p.x, p.y) > CALM_RADIUS)
    spacing = Math.max(spacing, VOID_SHARE * range);
  return Math.max(MIN_SYSTEM_SPACING, spacing);
}

/** Stars per square light year around `p`, estimated from the noise over a disc of `radius`. */
export function nominalDensity(seed: number, p: Vec2, radius: number): number {
  let sum = 0;
  let n = 0;
  for (let i = -3; i <= 3; i++)
    for (let j = -3; j <= 3; j++) {
      if (i * i + j * j > 10) continue;
      const s = nominalSpacingAt(seed, { x: p.x + (i * radius) / 3, y: p.y + (j * radius) / 3 });
      sum += 1 / (s * s);
      n++;
    }
  return (DENSITY_PER_SPACING * sum) / n;
}

/** Stars per square of the spacing that Bridson sampling packs, measured on real fields. */
const DENSITY_PER_SPACING = 0.56;
