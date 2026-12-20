import { createRandom, hashSeed, type Random } from './random';
import { distance, type Vec2 } from './vector';
import { cloudNoise, valueNoise } from './noise';
import { civilizationName, type Civilization } from './civilizations';
import { generateEconomy, producedColour, type SystemEconomy } from './economy';
import type { GasColour } from './resources';
import { jumpRangeAt, MAX_UPGRADE_LEVEL } from './ship';
import {
  BELT_CHANCE,
  BINARY_CHANCE,
  BINARY_CLEARANCE,
  binaryReach,
  MAX_BELTS,
  MOON_CIVILIZATION_CHANCE,
  MOON_KINDS,
  moonCount,
  pickStarType,
  pickWeighted,
  STAR_TYPE_INFO,
  ZONE_CIVILIZATION_CHANCE,
  ZONE_KINDS,
  zoneAt,
  type Zone,
  type Belt,
  type Companion,
  type StarType
} from './stars';

export const PLANET_KINDS = ['rocky', 'ocean', 'desert', 'ice', 'lava', 'gas'] as const;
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
 * A planet, or a moon circling one. Both can be flown to, orbited and docked at; a moon's
 * civilization never has a shipyard, and jumps always arrive at a planet.
 */
export type Planet = Orbit & {
  id: string;
  name: string;
  kind: PlanetKind;
  radius: number;
  civilization: Civilization | null;
  /** For a moon, the id of its planet; null for a planet. */
  parentId: string | null;
  /** For a moon, a copy of its planet's orbit, which its position composes with. */
  parentOrbit: Orbit | null;
  /** The moons circling a planet, innermost first. A moon has none. */
  moons: Planet[];
};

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
};

/**
 * The endless galaxy: its seed and a cache of the sectors built so far. A sector is rebuilt from
 * the seed alone, so the cache never changes what a query returns, whatever was generated first.
 */
export type Galaxy = {
  seed: number;
  sectors: Map<string, StarSystem[]>;
  /** Cells built so far: a cell's stars seed its neighbours further from the start. */
  cells: Map<number, Cell>;
};

/**
 * Bump whenever generation changes what a seed builds: saves made with another version are
 * discarded, since their ids would point into a different galaxy.
 */
export const GENERATOR_VERSION = 6;

/**
 * Jump range needed to cross into each range tier: tier 0 surrounds the start and needs a new
 * ship's range, tier `t` needs engine level `t`.
 */
export const RANGE_TIERS: readonly number[] = Array.from(
  { length: MAX_UPGRADE_LEVEL + 1 },
  (_, l) => jumpRangeAt(l)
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
const TIER_WIDTH = 2 * SECTOR_SIZE;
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
/** Sectors kept in the cache; older ones are rebuilt when needed again. */
const SECTOR_CACHE_LIMIT = 256;
/** Cells (hubs and their stars' positions) kept in their cache. */
const CELL_CACHE_LIMIT = 4096;

/** Centre hue (degrees) of each gas colour's star tint. */
const STAR_HUES: Record<GasColour, number> = { red: 8, green: 125, blue: 215 };
/** A star's hue may stray this many degrees either side of its gas colour's centre hue. */
const STAR_HUE_SPREAD = 18;
const GREEK = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta'];
const NAME_SYLLABLES = [
  'vel',
  'ka',
  'or',
  'tha',
  'ri',
  'sol',
  'dra',
  'cy',
  'gen',
  'lyr',
  'mi',
  'no',
  'pa',
  'que',
  'ze',
  'tor',
  'an',
  'bel',
  'cas',
  'dor'
];
const NAME_ENDINGS = ['a', 'is', 'on', 'us', 'ae', 'ix', 'ar'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** A galaxy for a seed. Nothing is generated until a sector is asked for. */
export function generateGalaxy(seed: number): Galaxy {
  return { seed, sectors: new Map(), cells: new Map() };
}

/** Every system within `radius` light years of `point`. */
export function systemsNear(galaxy: Galaxy, point: Vec2, radius: number): StarSystem[] {
  const reach = radius + CELL_REACH;
  const x0 = Math.floor((point.x - reach - HUB_JITTER) / SECTOR_SIZE);
  const x1 = Math.ceil((point.x + reach + HUB_JITTER) / SECTOR_SIZE);
  const y0 = Math.floor((point.y - reach - HUB_JITTER) / SECTOR_SIZE);
  const y1 = Math.ceil((point.y + reach + HUB_JITTER) / SECTOR_SIZE);
  const found: StarSystem[] = [];
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      // A cell's stars lie within `CELL_REACH` of its hub.
      if (distance(hubPosition(galaxy.seed, cx, cy), point) > reach) continue;
      for (const system of sectorSystems(galaxy, cx, cy)) {
        if (distance(system.position, point) <= radius) found.push(system);
      }
    }
  }
  return found;
}

/**
 * Looks `key` up in a bounded cache, building and storing it when missing. With `touch`, a hit
 * moves the entry to the back, so the least recently used is evicted first; without, the oldest
 * built is, which is cheaper for parts looked up thousands of times per sector.
 */
function remember<K, T>(cache: Map<K, T>, key: K, limit: number, build: () => T, touch = false): T {
  const found = cache.get(key);
  if (found !== undefined) {
    if (touch) {
      cache.delete(key);
      cache.set(key, found);
    }
    return found;
  }
  const value = build();
  cache.set(key, value);
  if (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return value;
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

type Stop = { id: string; position: Vec2; tier: number };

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
  stars?: Stop[];
};

function cellAt(galaxy: Galaxy, cx: number, cy: number): Cell {
  return remember(galaxy.cells, cellKey(cx, cy), CELL_CACHE_LIMIT, () => {
    const hub = hubPosition(galaxy.seed, cx, cy);
    const nearby: Neighbour[] = [];
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        if (dx === 0 && dy === 0) continue;
        const other = hubPosition(galaxy.seed, cx + dx, cy + dy);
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
function cellStars(galaxy: Galaxy, cell: Cell): Stop[] {
  if (cell.stars) return cell.stars;
  const { x: cx, y: cy } = cell.cell;
  let own: Vec2[] = cell.parents.length === 0 ? grow(galaxy, cell, null) : [];
  for (const parent of cell.parents) {
    own = grow(galaxy, cell, parent);
    if (own.length > 0) break;
  }
  cell.stars = own.map((position, i) => ({ id: `s${cx}_${cy}_b${i}`, position, tier: cell.tier }));
  return cell.stars;
}

/** The star positions of a cell grown from `parent`'s stars, or from its hub for the start's. */
function grow(galaxy: Galaxy, cell: Cell, parent: Neighbour | null): Vec2[] {
  const { seed } = galaxy;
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
  const parentStars = parent ? cellStars(galaxy, cellAt(galaxy, parent.cell.x, parent.cell.y)) : [];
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

/** Builds a sector's systems from the seed alone. */
function buildSector(galaxy: Galaxy, cx: number, cy: number): StarSystem[] {
  const stars = cellStars(galaxy, cellAt(galaxy, cx, cy));
  return stars.map((s, i) =>
    generateSystem(
      createRandom(hashSeed(galaxy.seed, 'system', s.id)),
      s,
      cx === 0 && cy === 0 && i === 0
    )
  );
}

function starName(random: Random): string {
  const root =
    random.pick(NAME_SYLLABLES) +
    (random.chance(0.6) ? random.pick(NAME_SYLLABLES) : '') +
    random.pick(NAME_ENDINGS);
  const name = `${root[0]?.toUpperCase()}${root.slice(1)}`;
  return random.chance(0.5) ? `${random.pick(GREEK)} ${name}` : name;
}

/** Tech level of a civilization in a sector of range tier `tier`: about one more than the tier. */
const techLevelFor = (random: Random, tier: number) =>
  Math.min(5, Math.max(1, 1 + tier + random.int(-1, 1)));

/** Distance from a planet's or moon's surface at which the ship orbits it. */
export const ORBIT_GAP = 14;
/** Clear space between the ship's orbits around a planet and around its moons, or two moons. */
const MOON_CLEARANCE = 4;

/**
 * A planet's kind, size and moon orbits (relative to it) for a zone, before its own orbit is
 * placed: its moons decide how much room it needs.
 */
function formPlanet(random: Random, zone: Zone) {
  const kind = pickWeighted(random, ZONE_KINDS[zone]);
  const radius = kind === 'gas' ? random.range(16, 24) : random.range(7, 13);
  const moonOrbits: { radius: number; orbitRadius: number }[] = [];
  // A moon's orbit clears the ship's orbit around the planet, and the ship's orbit around the
  // moon clears the planet's; moons clear each other the same way.
  let moonEdge = radius + ORBIT_GAP;
  for (let m = moonCount(random, kind); m > 0; m--) {
    const moonRadius = random.range(3, 5);
    const orbitRadius = moonEdge + MOON_CLEARANCE + ORBIT_GAP + moonRadius + random.range(0, 8);
    moonOrbits.push({ radius: moonRadius, orbitRadius });
    moonEdge = orbitRadius + moonRadius + ORBIT_GAP;
  }
  const extent = Math.max(radius, ...moonOrbits.map((m) => m.orbitRadius + m.radius));
  return { zone, kind, radius, moonOrbits, extent };
}

/** Kepler-ish: outer orbits take longer. Seconds for one turn at `orbitRadius`. */
const orbitPeriodAt = (orbitRadius: number) => 60 * Math.pow(orbitRadius / 100, 1.5);

/** Clear space between neighbouring planets' discs, and between the first planet and its star. */
const PLANET_CLEARANCE = 12;
const STAR_CLEARANCE = 20;

function generateSystem(
  random: Random,
  { id, position, tier }: Stop,
  requireShipyard: boolean
): StarSystem {
  const name = starName(random);
  const starType = pickStarType(random);
  const info = STAR_TYPE_INFO[starType];
  const starRadius = random.range(...info.radius);

  let companion: (Omit<Companion, 'color'> & { tint: number }) | null = null;
  if (random.chance(BINARY_CHANCE)) {
    const massRatio = random.range(0.5, 0.8);
    const radius = starRadius * random.range(0.5, 0.8);
    companion = {
      radius,
      massRatio,
      separation: (starRadius + radius) * random.range(1.6, 2.2),
      period: random.range(25, 40),
      phase: random.range(0, Math.PI * 2),
      tint: random.next()
    };
  }
  const reach = companion ? binaryReach(starRadius, companion) : starRadius;

  const planets: Planet[] = [];
  const planetCount = random.int(...info.planets);
  let orbit = Math.max(random.range(...info.firstOrbit), companion ? reach + BINARY_CLEARANCE : 0);
  for (let i = 0; i < planetCount; i++) {
    const previous = planets[i - 1];
    if (previous) orbit += random.range(...info.spacing);
    // The zone picks the kind, the kind the size and moons; a big planet then pushes its orbit
    // out so it clears its neighbour, moons included. Pushed into the next zone, it forms
    // again for that zone: zones only go hot → temperate → cold, so this settles.
    // The orbit only grows, so the zone only advances: at most two re-forms.
    let formed = formPlanet(random, zoneAt(starType, orbit));
    for (;;) {
      orbit = Math.max(
        orbit,
        previous
          ? previous.orbitRadius + planetExtent(previous) + formed.extent + PLANET_CLEARANCE
          : reach + formed.extent + STAR_CLEARANCE
      );
      if (zoneAt(starType, orbit) === formed.zone) break;
      formed = formPlanet(random, zoneAt(starType, orbit));
    }
    const { kind, radius, moonOrbits } = formed;
    const zone = zoneAt(starType, orbit);
    const planetId = `${id}-p${i}`;
    const planetName = `${name} ${ROMAN[i]}`;
    const civilization: Civilization | null = random.chance(ZONE_CIVILIZATION_CHANCE[zone])
      ? {
          name: civilizationName(random.pick, random.int(2, 3)),
          techLevel: techLevelFor(random, tier),
          hasShipyard: random.chance(0.6)
        }
      : null;
    const planetOrbit = {
      orbitRadius: orbit,
      orbitPeriod: orbitPeriodAt(orbit),
      orbitPhase: random.range(0, Math.PI * 2)
    };
    const moons: Planet[] = moonOrbits.map((moon, m) => ({
      id: `${planetId}-m${m}`,
      name: `${planetName} ${'abc'[m]}`,
      kind: pickWeighted(random, MOON_KINDS[zone]),
      radius: moon.radius,
      orbitRadius: moon.orbitRadius,
      orbitPeriod: random.range(8, 15) * (m + 1),
      orbitPhase: random.range(0, Math.PI * 2),
      civilization: random.chance(MOON_CIVILIZATION_CHANCE[zone])
        ? {
            name: civilizationName(random.pick, 2),
            techLevel: techLevelFor(random, tier),
            hasShipyard: false
          }
        : null,
      parentId: planetId,
      parentOrbit: planetOrbit,
      moons: []
    }));
    planets.push({
      id: planetId,
      name: planetName,
      kind,
      radius,
      ...planetOrbit,
      civilization,
      parentId: null,
      parentOrbit: null,
      moons
    });
  }

  // Belts fill some gaps between orbits, where they clear both planets' discs.
  const belts: Belt[] = [];
  for (let i = 1; i < planets.length && belts.length < MAX_BELTS; i++) {
    const inner = planets[i - 1]!;
    const outer = planets[i]!;
    const width = random.range(8, 16);
    const room = (outer.orbitRadius - inner.orbitRadius - width) / 2;
    if (
      random.chance(BELT_CHANCE) &&
      room >= Math.max(planetExtent(inner), planetExtent(outer)) + 6
    ) {
      const orbitRadius = (inner.orbitRadius + outer.orbitRadius) / 2;
      belts.push({
        orbitRadius,
        width,
        period: orbitPeriodAt(orbitRadius),
        seed: random.int(0, 0x7fffffff)
      });
    }
  }

  const tint = random.next();
  const economy = generateEconomy(random);
  if (requireShipyard && !planets.some((p) => p.civilization?.hasShipyard)) {
    const planet = random.pick(planets);
    planet.civilization = {
      name: civilizationName(random.pick, 2),
      techLevel: techLevelFor(random, tier),
      hasShipyard: true
    };
  }
  const produced = producedColour(economy);
  return {
    id,
    name,
    position,
    tier,
    starType,
    starColor: starColorFor(produced, tint),
    starRadius,
    companion: companion && {
      color: starColorFor(produced, companion.tint),
      radius: companion.radius,
      separation: companion.separation,
      massRatio: companion.massRatio,
      period: companion.period,
      phase: companion.phase
    },
    planets,
    belts,
    economy
  };
}

/**
 * A star colour in the hue band of a gas colour. `tint` in [0, 1) picks the hue within the band
 * and, from the same value, a saturation and lightness, so stars of one colour still differ.
 */
export function starColorFor(colour: GasColour, tint: number): number {
  const hue = STAR_HUES[colour] + (tint * 2 - 1) * STAR_HUE_SPREAD;
  const wobble = (tint * 7) % 1;
  return hslToRgb(hue, 0.7 + wobble * 0.3, 0.6 + ((tint * 13) % 1) * 0.15);
}

/** HSL (hue in degrees, saturation and lightness in [0, 1]) to a 0xrrggbb number. */
function hslToRgb(hue: number, saturation: number, lightness: number): number {
  const h = (((hue % 360) + 360) % 360) / 30;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + h) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255);
  };
  return (channel(0) << 16) | (channel(8) << 8) | channel(4);
}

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

/** Every planet and moon of a system, each planet followed by its moons. */
export const systemBodies = (system: StarSystem): Planet[] =>
  system.planets.flatMap((planet) => [planet, ...planet.moons]);

/** How far from its centre a planet and its moons reach. */
export const planetExtent = (planet: Planet): number =>
  Math.max(planet.radius, ...planet.moons.map((m) => m.orbitRadius + m.radius));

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
