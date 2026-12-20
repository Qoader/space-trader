import { createRandom, hashSeed, type Random } from './random';
import { distance, type Vec2 } from './vector';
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
  /** Range tier of the sector it belongs to (`RANGE_TIERS`): sets its civilizations' tech. */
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
  /** Hubs and lanes built so far, which neighbouring sectors share. */
  hubs: Map<number, Hub>;
  lanes: Map<number, Lane | null>;
};

/**
 * Bump whenever generation changes what a seed builds: saves made with another version are
 * discarded, since their ids would point into a different galaxy.
 */
export const GENERATOR_VERSION = 5;

/**
 * Jump range needed to cross into each range tier: tier 0 surrounds the start and needs a new
 * ship's range, tier `t` needs engine level `t`.
 */
export const RANGE_TIERS: readonly number[] = Array.from(
  { length: MAX_UPGRADE_LEVEL + 1 },
  (_, l) => jumpRangeAt(l)
);
export const MAX_TIER = RANGE_TIERS.length - 1;
/** Rings of sectors per range tier, counted from the start sector. */
const SECTORS_PER_TIER = 2;

/**
 * Sectors only index the endless plane for lazy generation, light years wide. Each holds one hub,
 * the centre of a cluster, placed anywhere near its middle, and owns the lanes from its hub to
 * those of its east, north-east, north and south-east neighbours. Nothing drawn follows the grid:
 * hubs stray far from it, and lanes join whichever neighbours are naturally close.
 */
export const SECTOR_SIZE = 140;
/** How far a hub may stray from its sector's middle, on each axis. Hubs end up ≥ 50 ly apart. */
const HUB_JITTER = 52;
/** Largest radius of a cluster around its hub. */
const CLUSTER_MAX_RADIUS = 42;
/**
 * Room left between two clusters whose hubs are within reach, for a lane's gap: the range of the
 * lane's tier plus a margin. Cluster radii shrink to keep it.
 */
const clusterClearance = (tier: number) => (RANGE_TIERS[tier] ?? 0) + 8;
/**
 * A cluster grows from its hub: each new star 8–13.5 ly from one already placed (looser toward
 * the rim), so every star is within 13.5 ly of the one it grew from.
 */
const CLUSTER_SPACING = [8, 11] as const;
const CLUSTER_STEP = 13.5;
/**
 * Systems are never closer than this. A system crowding one that ranks before it gives way: a
 * cluster star to a lane, a lane stop to a hub or a lane listed first. What it grew from or led
 * to is then within 14 + 7.5 = 21.5 ly of the system that stayed, so nothing is cut off at a new
 * ship's range.
 */
export const MIN_SYSTEM_SPACING = 7.5;
/**
 * Spacing, along the lane, of the stops on a lane's spine. With their sideways scatter, consecutive
 * stops are under √(12.5² + 6²) ≈ 13.9 ly apart.
 */
const LANE_STEP = [9, 12.5] as const;
/** A lane's last stop lies within this of the hub it reaches, along the lane. */
const LANE_END = 20;
/** Sideways scatter of spine stops: none near the ends, at most this in the middle. */
const LANE_SCATTER = 3;
/**
 * How far a lane's gap may drift from the middle of the lane, as a share of its length. Near a hub
 * lanes converge, and a gap there would let a neighbouring lane bridge it.
 */
const GAP_DRIFT = 0.08;
/** Sideways scatter of the two stops either side of a lane's gap. */
const GAP_SCATTER = 1.5;
/**
 * Largest sideways bow of a lane, in light years. The bow rises from each end to a plateau across
 * the gap, so the two stops either side of it are bowed alike and the gap stays its length.
 */
const LANE_BOW = 10;
/**
 * Corridor stars scattered beside a lane's spine, mostly sideways (within 0.6 rad), so none
 * reaches along the lane past the next spine stop or into the gap.
 */
const SATELLITE_DISTANCE = [8, 16] as const;
const SATELLITE_ANGLE = 0.6;
/** How far a lane's systems may lie from the straight line between its hubs. */
const LANE_HALF_WIDTH = LANE_BOW + LANE_SCATTER + SATELLITE_DISTANCE[1];
/** How far a sector's systems may lie outside the box spanned by its hub's and lanes' cells. */
const SECTOR_REACH = HUB_JITTER + Math.max(CLUSTER_MAX_RADIUS, LANE_HALF_WIDTH) + 1;
/** Chance that two hubs that are Gabriel but not relative neighbours (`openCircle`) are linked. */
const EXTRA_LANE_CHANCE = 0.6;
/** Sectors kept in the cache; older ones are rebuilt when needed again. */
const SECTOR_CACHE_LIMIT = 256;
/** Hubs and lanes kept in their caches. */
const PART_CACHE_LIMIT = 4096;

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
  return { seed, sectors: new Map(), hubs: new Map(), lanes: new Map() };
}

/** The range tier of a sector: it grows with distance from the start sector, up to `MAX_TIER`. */
export const sectorTier = (cx: number, cy: number): number =>
  Math.min(MAX_TIER, Math.floor(Math.hypot(cx, cy) / SECTORS_PER_TIER));

/** The sectors whose systems may lie in the box from `min` to `max`. */
function sectorsAround(min: Vec2, max: Vec2): Vec2[] {
  // A sector's systems lie within its own cell and the cells its lanes lead to (east, north, and
  // north-east or south-east), widened by `SECTOR_REACH`.
  const x0 = Math.floor((min.x - SECTOR_REACH) / SECTOR_SIZE) - 1;
  const x1 = Math.ceil((max.x + SECTOR_REACH) / SECTOR_SIZE);
  const y0 = Math.floor((min.y - SECTOR_REACH) / SECTOR_SIZE) - 1;
  const y1 = Math.ceil((max.y + SECTOR_REACH) / SECTOR_SIZE) + 1;
  const cells: Vec2[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) cells.push({ x, y });
  return cells;
}

/** Every system within `radius` light years of `point`. */
export function systemsNear(galaxy: Galaxy, point: Vec2, radius: number): StarSystem[] {
  const min = { x: point.x - radius, y: point.y - radius };
  const max = { x: point.x + radius, y: point.y + radius };
  const found: StarSystem[] = [];
  for (const cell of sectorsAround(min, max)) {
    if (!sectorMayReach(galaxy, cell, { min, max })) continue;
    for (const system of sectorSystems(galaxy, cell.x, cell.y)) {
      if (distance(system.position, point) <= radius) found.push(system);
    }
  }
  return found;
}

/**
 * Whether a sector's systems may lie in a box: its cluster, or the corridor of a lane it may own,
 * comes near it. Cheap, from hub positions alone, so a query builds only the sectors it needs.
 */
function sectorMayReach(galaxy: Galaxy, cell: Vec2, box: { min: Vec2; max: Vec2 }): boolean {
  const hub = hubAt(galaxy, cell.x, cell.y);
  const reach = CLUSTER_MAX_RADIUS + LANE_HALF_WIDTH + MIN_SYSTEM_SPACING;
  if (segmentToBox(hub.position, hub.position, box) <= hub.radius) return true;
  return LANE_DIRECTION_NAMES.some((name) => {
    const d = LANE_DIRECTIONS[name];
    const there = hubAt(galaxy, cell.x + d.x, cell.y + d.y).position;
    return segmentToBox(hub.position, there, box) <= reach;
  });
}

/**
 * Looks `key` up in a bounded cache, building and storing it when missing. With `touch`, a hit
 * moves the entry to the back, so the least recently used is evicted first; without, the oldest
 * built is, which is cheaper for the small parts looked up thousands of times per sector.
 */
function remember<K, T>(cache: Map<K, T>, key: K, limit: number, build: () => T, touch = false): T {
  const found = cache.get(key);
  if (found !== undefined || cache.has(key)) {
    if (touch) {
      cache.delete(key);
      cache.set(key, found as T);
    }
    return found as T;
  }
  const value = build();
  cache.set(key, value);
  if (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return value;
}

/** The systems a sector owns: its cluster and the lanes it owns. */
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

/** Raw density of a sector, before smoothing. */
const rawDensity = (seed: number, cx: number, cy: number) =>
  createRandom(hashSeed(seed, 'density', cx, cy)).next();

/**
 * How many systems a sector's cluster aims for: 1 (a lone star in a void) to 30. Density is
 * smoothed with the neighbours' so clusters and voids come in patches.
 */
function clusterSize(seed: number, cx: number, cy: number): number {
  const smooth =
    (2 * rawDensity(seed, cx, cy) +
      rawDensity(seed, cx + 1, cy) +
      rawDensity(seed, cx - 1, cy) +
      rawDensity(seed, cx, cy + 1) +
      rawDensity(seed, cx, cy - 1)) /
    6;
  const t = Math.min(1, Math.max(0, (smooth - 0.3) / 0.4));
  const size = 1 + Math.round(34 * t);
  // The start sector is never a void.
  return cx === 0 && cy === 0 ? Math.max(size, 15) : size;
}

/** A sector's hub: where its cluster is centred, and the lumpy outline the cluster fills. */
type Hub = {
  cell: Vec2;
  position: Vec2;
  tier: number;
  size: number;
  /** Largest distance from the hub of any of its cluster's stars. */
  radius: number;
  /** Outline harmonics: the outline at angle θ is `radius · shape(θ)`, between 0.45 and 1. */
  lobes: { amplitude: number; phase: number }[];
  /** The cluster's stars before lanes claim their room, filled in by `clusterStars`. */
  stars?: Stop[];
  /** The sector its lane toward the start leads to, filled in by `sectorParent`. */
  parent?: Vec2 | null;
};

function hubAt(galaxy: Galaxy, cx: number, cy: number): Hub {
  return remember(galaxy.hubs, cellKey(cx, cy), PART_CACHE_LIMIT, () => {
    const { seed } = galaxy;
    const position = hubPosition(seed, cx, cy);
    const tier = sectorTier(cx, cy);
    const size = clusterSize(seed, cx, cy);
    const random = createRandom(hashSeed(seed, 'shape', cx, cy));
    // Two clusters leave room for a lane's gap between them: each takes under half of what is
    // left, by the same rule, so the pair never adds up to more.
    let room = CLUSTER_MAX_RADIUS;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        if (dx === 0 && dy === 0) continue;
        const other = hubPosition(seed, cx + dx, cy + dy);
        const clearance = clusterClearance(Math.max(tier, sectorTier(cx + dx, cy + dy)));
        room = Math.min(room, (distance(position, other) - clearance) / 2);
      }
    }
    const wanted = 6 * Math.sqrt(size) + 4;
    const lobes = [1, 2, 3].map((k) => ({
      amplitude: random.range(0, 0.5 / k),
      phase: random.range(0, 2 * Math.PI)
    }));
    return {
      cell: { x: cx, y: cy },
      position,
      tier,
      size,
      radius: size === 1 ? 0 : Math.max(0, Math.min(wanted, room)),
      lobes
    };
  });
}

/** How far a hub's outline reaches at `angle`, as a share of its radius: 0.45 to 1. */
function outline(hub: Hub, angle: number): number {
  const total = hub.lobes.reduce((sum, l) => sum + l.amplitude, 0);
  const wave = hub.lobes.reduce(
    (sum, l, i) => sum + l.amplitude * Math.cos((i + 1) * angle + l.phase),
    0
  );
  return 0.45 + (0.55 * (1 + wave / (total || 1))) / 2;
}

type Stop = { id: string; position: Vec2; tier: number };

/**
 * A cluster's stars before lanes claim their room: grown from the hub, each new star placed
 * 8–13.5 ly from a star already placed (Bridson's sampling), inside the hub's outline. Stars sit
 * closer together near the hub than near the rim.
 */
function clusterStars(galaxy: Galaxy, hub: Hub): Stop[] {
  if (hub.stars) return hub.stars;
  const { x: cx, y: cy } = hub.cell;
  const random = createRandom(hashSeed(galaxy.seed, 'sector', cx, cy));
  const points = [hub.position];
  const active = [0];
  while (points.length < hub.size && active.length > 0) {
    const slot = random.int(0, active.length - 1);
    const from = points[active[slot]!]!;
    let placed = false;
    for (let attempt = 0; attempt < 12 && !placed; attempt++) {
      const angle = random.range(0, 2 * Math.PI);
      const step = random.range(CLUSTER_SPACING[0], CLUSTER_STEP);
      const candidate = {
        x: from.x + Math.cos(angle) * step,
        y: from.y + Math.sin(angle) * step
      };
      const offset = distance(candidate, hub.position);
      const direction = Math.atan2(candidate.y - hub.position.y, candidate.x - hub.position.x);
      if (offset > hub.radius * outline(hub, direction)) continue;
      const rim = hub.radius > 0 ? offset / hub.radius : 0;
      const spacing = CLUSTER_SPACING[0] + (CLUSTER_SPACING[1] - CLUSTER_SPACING[0]) * rim;
      if (points.some((p) => distance(p, candidate) < spacing)) continue;
      points.push(candidate);
      active.push(points.length - 1);
      placed = true;
    }
    if (!placed) active.splice(slot, 1);
  }
  hub.stars = points.map((position, i) => ({ id: `s${cx}_${cy}_b${i}`, position, tier: hub.tier }));
  return hub.stars;
}

/**
 * Lane directions a sector owns, toward its east, north, north-east ("u") and south-east ("d")
 * neighbours. The other four of its eight neighbours own the lanes from their side.
 */
const LANE_DIRECTIONS = {
  e: { x: 1, y: 0 },
  n: { x: 0, y: 1 },
  u: { x: 1, y: 1 },
  d: { x: 1, y: -1 }
};
type LaneDirection = keyof typeof LANE_DIRECTIONS;
const LANE_DIRECTION_NAMES = Object.keys(LANE_DIRECTIONS) as LaneDirection[];

/** The eight sectors around a sector. */
const neighbours = (cell: Vec2): Vec2[] =>
  LANE_DIRECTION_NAMES.flatMap((name) => {
    const d = LANE_DIRECTIONS[name];
    return [
      { x: cell.x + d.x, y: cell.y + d.y },
      { x: cell.x - d.x, y: cell.y - d.y }
    ];
  });

/**
 * Whether the hubs of two neighbouring sectors are relative neighbours: no third hub is closer to
 * both than they are to each other. These links never cross, always leave a hub at least 60°
 * apart, and join every hub into one network, so the map reads as a natural web.
 */
function relativeNeighbours(galaxy: Galaxy, a: Vec2, b: Vec2): boolean {
  const pa = hubAt(galaxy, a.x, a.y).position;
  const pb = hubAt(galaxy, b.x, b.y).position;
  const length = distance(pa, pb);
  // A hub closer to both lies within `length` (at most 325 ly) of `a`: three sectors away at most.
  for (let dx = -3; dx <= 3; dx++) {
    for (let dy = -3; dy <= 3; dy++) {
      const c = { x: a.x + dx, y: a.y + dy };
      if ((c.x === a.x && c.y === a.y) || (c.x === b.x && c.y === b.y)) continue;
      const pc = hubAt(galaxy, c.x, c.y).position;
      if (Math.max(distance(pa, pc), distance(pb, pc)) < length) return false;
    }
  }
  return true;
}

/**
 * Whether no third hub lies within the circle whose diameter joins two neighbouring sectors' hubs
 * (a Gabriel link). These include the relative neighbours and a few more, still never crossing.
 */
function openCircle(galaxy: Galaxy, a: Vec2, b: Vec2): boolean {
  const pa = hubAt(galaxy, a.x, a.y).position;
  const pb = hubAt(galaxy, b.x, b.y).position;
  const middle = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
  const radius = distance(pa, pb) / 2;
  for (let dx = -3; dx <= 3; dx++) {
    for (let dy = -3; dy <= 3; dy++) {
      const c = { x: a.x + dx, y: a.y + dy };
      if ((c.x === a.x && c.y === a.y) || (c.x === b.x && c.y === b.y)) continue;
      if (distance(hubAt(galaxy, c.x, c.y).position, middle) < radius) return false;
    }
  }
  return true;
}

/**
 * The neighbour a sector's lane toward the start leads to: the nearest of its neighbours closer to
 * the start sector, preferring relative neighbours, or null for the start sector itself.
 * Following parents always reaches the start without entering a higher range tier, which is what
 * keeps every tier reachable.
 */
function sectorParent(galaxy: Galaxy, cell: Vec2): Vec2 | null {
  const hub = hubAt(galaxy, cell.x, cell.y);
  if (hub.parent === undefined) hub.parent = findParent(galaxy, cell);
  return hub.parent;
}

function findParent(galaxy: Galaxy, cell: Vec2): Vec2 | null {
  if (cell.x === 0 && cell.y === 0) return null;
  const here = hubAt(galaxy, cell.x, cell.y).position;
  const nearer = neighbours(cell)
    .filter((n) => Math.hypot(n.x, n.y) < Math.hypot(cell.x, cell.y))
    .map((n) => ({
      cell: n,
      linked: relativeNeighbours(galaxy, cell, n),
      length: distance(here, hubAt(galaxy, n.x, n.y).position)
    }))
    .sort((a, b) => Number(b.linked) - Number(a.linked) || a.length - b.length);
  return nearer[0]?.cell ?? null;
}

const isParent = (galaxy: Galaxy, child: Vec2, parent: Vec2) => {
  const p = sectorParent(galaxy, child);
  return p !== null && p.x === parent.x && p.y === parent.y;
};

/** A lane's systems before others claim their room. */
type Lane = {
  key: string;
  /** The stops in a line from hub to hub; `edge` marks the two either side of the gap. */
  spine: (Stop & { edge: boolean })[];
  /** Corridor stars beside the spine. Nothing is reached through them. */
  satellites: Stop[];
  /** Bounding box of every stop. */
  min: Vec2;
  max: Vec2;
  /** Stops kept, filled in by `laneSystems`. */
  kept?: { spine: Stop[]; satellites: Stop[] };
};

/** The lane a sector owns in a direction, or null if its hub is not linked that way. */
function laneAt(galaxy: Galaxy, cx: number, cy: number, direction: LaneDirection): Lane | null {
  return remember(
    galaxy.lanes,
    cellKey(cx, cy) * 4 + LANE_DIRECTION_NAMES.indexOf(direction),
    PART_CACHE_LIMIT,
    () => {
      const here = { x: cx, y: cy };
      const d = LANE_DIRECTIONS[direction];
      const there = { x: cx + d.x, y: cy + d.y };
      const linked =
        relativeNeighbours(galaxy, here, there) ||
        (openCircle(galaxy, here, there) &&
          createRandom(hashSeed(galaxy.seed, 'link', cx, cy, direction)).chance(
            EXTRA_LANE_CHANCE
          )) ||
        isParent(galaxy, here, there) ||
        isParent(galaxy, there, here);
      return linked
        ? buildLane(galaxy, hubAt(galaxy, cx, cy), hubAt(galaxy, there.x, there.y), direction)
        : null;
    }
  );
}

/** The star of a hub's cluster a lane toward `target` leaves from: the outermost facing it. */
function exitStar(galaxy: Galaxy, hub: Hub, target: Vec2): Vec2 {
  const length = distance(hub.position, target);
  const along = {
    x: (target.x - hub.position.x) / length,
    y: (target.y - hub.position.y) / length
  };
  let best = hub.position;
  let bestScore = 0;
  for (const { position } of clusterStars(galaxy, hub)) {
    const dx = position.x - hub.position.x;
    const dy = position.y - hub.position.y;
    const score = dx * along.x + dy * along.y - 1.5 * Math.abs(dx * along.y - dy * along.x);
    if (score > bestScore) [best, bestScore] = [position, score];
  }
  return best;
}

/**
 * The systems along the lane from one hub to another, as a loose corridor: a spine of stops under
 * 14 ly apart, except across one gap sized for the lane's range tier `t` (longer than
 * `RANGE_TIERS[t - 1]`, at most `RANGE_TIERS[t]`), with stars scattered beside it. The gap lies
 * between the two clusters, clear of both. Nothing guarantees that no other path bridges it: a
 * cluster or lane passing close by may let a short-ranged ship through now and then.
 */
function buildLane(galaxy: Galaxy, a: Hub, b: Hub, direction: LaneDirection): Lane {
  const { x: cx, y: cy } = a.cell;
  const random = createRandom(hashSeed(galaxy.seed, 'lane', cx, cy, direction));
  // Entering a higher tier takes its range; a lane within one tier may be easier.
  const tier =
    a.tier !== b.tier
      ? Math.max(a.tier, b.tier)
      : random.chance(0.5)
        ? a.tier
        : random.int(0, a.tier);
  // The lane runs between the two clusters' stars that face each other, not through the clusters.
  const from = exitStar(galaxy, a, b.position);
  const to = exitStar(galaxy, b, a.position);
  const length = distance(from, to);
  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const side = { x: -along.y, y: along.x };
  const previous = RANGE_TIERS[tier - 1];
  const gap =
    previous === undefined
      ? random.range(...LANE_STEP)
      : random.range(previous + 1, (RANGE_TIERS[tier] ?? previous) - GAP_SCATTER);
  // The gap lies between the two clusters, clear of both.
  const lowest = 10 + gap / 2;
  const highest = length - 10 - gap / 2;
  // Near the middle of the lane, where it is farthest from every other lane leaving either hub.
  const wanted = length / 2 + random.range(-GAP_DRIFT, GAP_DRIFT) * length;
  const middle =
    lowest <= highest ? Math.min(highest, Math.max(lowest, wanted)) : (lowest + highest) / 2;
  const nearSide = middle - gap / 2;
  const farSide = middle + gap / 2;

  // The bow rises from each hub to a plateau over the gap, gentler on a short stretch.
  const bow =
    random.range(-LANE_BOW, LANE_BOW) * Math.min(1, nearSide / 40, (length - farSide) / 40);
  const bowAt = (at: number) =>
    at <= nearSide
      ? Math.sin((Math.PI / 2) * (at / nearSide)) ** 2
      : at >= farSide
        ? Math.sin((Math.PI / 2) * ((length - at) / (length - farSide))) ** 2
        : 1;
  const near = [nearSide];
  for (let at = nearSide; at > LANE_END; near.push(at)) at -= random.range(...LANE_STEP);
  const far = [farSide];
  for (let at = farSide; length - at > LANE_END; far.push(at)) at += random.range(...LANE_STEP);

  const point = (at: number, offset: number) => ({
    x: from.x + along.x * at + side.x * offset,
    y: from.y + along.y * at + side.y * offset
  });
  const positions = [...near.reverse(), ...far];
  const spine = positions.map((at, i) => {
    const edge = i === near.length - 1 || i === near.length;
    const fromEnd = Math.min(at, length - at);
    const scatter = edge ? GAP_SCATTER : Math.min(LANE_SCATTER, Math.max(0, (fromEnd - 10) / 4));
    return {
      id: `s${cx}_${cy}_${direction}${i}`,
      position: point(at, bow * bowAt(at) + random.range(-scatter, scatter)),
      tier: at < middle ? a.tier : b.tier,
      edge,
      at
    };
  });

  const satellites: Stop[] = [];
  for (const stop of spine) {
    if (stop.edge) continue;
    // Outside the clusters, where the corridor is open space.
    const hub = stop.at < middle ? a : b;
    if (distance(stop.position, hub.position) < hub.radius + 10) continue;
    const count = random.chance(0.6) ? (random.chance(0.3) ? 2 : 1) : 0;
    for (let k = 0; k < count; k++) {
      const sideways = random.chance(0.5) ? 1 : -1;
      const tilt = random.range(-SATELLITE_ANGLE, SATELLITE_ANGLE);
      const reach = random.range(...SATELLITE_DISTANCE);
      const dx = side.x * sideways * Math.cos(tilt) + along.x * Math.sin(tilt);
      const dy = side.y * sideways * Math.cos(tilt) + along.y * Math.sin(tilt);
      satellites.push({
        id: `s${cx}_${cy}_${direction}${spine.length + satellites.length}`,
        position: { x: stop.position.x + dx * reach, y: stop.position.y + dy * reach },
        tier: stop.tier
      });
    }
  }

  const all = [...spine, ...satellites].map((s) => s.position);
  return {
    key: `${cx},${cy},${direction}`,
    spine: spine.map(({ id, position, tier, edge }) => ({ id, position, tier, edge })),
    satellites,
    min: {
      x: Math.min(...all.map((p) => p.x)) - MIN_SYSTEM_SPACING,
      y: Math.min(...all.map((p) => p.y)) - MIN_SYSTEM_SPACING
    },
    max: {
      x: Math.max(...all.map((p) => p.x)) + MIN_SYSTEM_SPACING,
      y: Math.max(...all.map((p) => p.y)) + MIN_SYSTEM_SPACING
    }
  };
}

const overlaps = (a: { min: Vec2; max: Vec2 }, b: { min: Vec2; max: Vec2 }) =>
  a.min.x <= b.max.x && b.min.x <= a.max.x && a.min.y <= b.max.y && b.min.y <= a.max.y;

/** Distance from the segment `a`–`b` to the box from `min` to `max` (0 when they touch). */
function segmentToBox(a: Vec2, b: Vec2, box: { min: Vec2; max: Vec2 }): number {
  const centre = { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2 };
  const half = { x: (box.max.x - box.min.x) / 2, y: (box.max.y - box.min.y) / 2 };
  // Distance from the box's centre to the segment, less the box's half-diagonal: a lower bound,
  // which is all a filter needs.
  const ab = { x: b.x - a.x, y: b.y - a.y };
  const lengthSquared = ab.x ** 2 + ab.y ** 2;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((centre.x - a.x) * ab.x + (centre.y - a.y) * ab.y) / lengthSquared)
        );
  const closest = { x: a.x + ab.x * t, y: a.y + ab.y * t };
  return Math.max(0, distance(closest, centre) - Math.hypot(half.x, half.y));
}

/** Every lane with a stop that may lie in the box from `min` to `max`. */
function lanesAround(galaxy: Galaxy, box: { min: Vec2; max: Vec2 }): Lane[] {
  const found: Lane[] = [];
  for (const cell of sectorsAround(box.min, box.max)) {
    const here = hubAt(galaxy, cell.x, cell.y).position;
    for (const direction of LANE_DIRECTION_NAMES) {
      const d = LANE_DIRECTIONS[direction];
      const there = hubAt(galaxy, cell.x + d.x, cell.y + d.y).position;
      // A lane's systems lie within a capsule around the line between its hubs: its exit stars
      // within a cluster's radius of them, the corridor within its half-width of the exits.
      const reach = CLUSTER_MAX_RADIUS + LANE_HALF_WIDTH + MIN_SYSTEM_SPACING;
      if (segmentToBox(here, there, box) > reach) continue;
      const lane = laneAt(galaxy, cell.x, cell.y, direction);
      if (lane && overlaps(lane, box)) found.push(lane);
    }
  }
  return found;
}

/** Hubs that may lie in the box from `min` to `max`, with room for their clusters. */
function hubsAround(galaxy: Galaxy, box: { min: Vec2; max: Vec2 }): Hub[] {
  const x0 = Math.floor((box.min.x - HUB_JITTER - CLUSTER_MAX_RADIUS) / SECTOR_SIZE);
  const x1 = Math.ceil((box.max.x + HUB_JITTER + CLUSTER_MAX_RADIUS) / SECTOR_SIZE);
  const y0 = Math.floor((box.min.y - HUB_JITTER - CLUSTER_MAX_RADIUS) / SECTOR_SIZE);
  const y1 = Math.ceil((box.max.y + HUB_JITTER + CLUSTER_MAX_RADIUS) / SECTOR_SIZE);
  const found: Hub[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) found.push(hubAt(galaxy, x, y));
  return found;
}

const crowds = (
  position: Vec2,
  others: readonly { position: Vec2 }[],
  spacing = MIN_SYSTEM_SPACING
) => others.some((o) => distance(o.position, position) < spacing);

/** The spine stops a lane keeps: those not crowding a hub or a stop of a lane ranked before it. */
function keptSpine(galaxy: Galaxy, lane: Lane): Stop[] {
  return laneSystems(galaxy, lane).spine;
}

/**
 * The systems a lane keeps. A spine stop gives way to a hub, or to a spine stop of an earlier
 * lane (by key) that is itself kept; a corridor star gives way to any spine stop, a cluster,
 * a corridor star of an earlier lane, or one of its own placed before it. Corridor stars lead
 * nowhere, so they also give way to any system of another tier within that tier's jump range:
 * they never bridge a gap.
 */
function laneSystems(galaxy: Galaxy, lane: Lane): { spine: Stop[]; satellites: Stop[] } {
  if (lane.kept) return lane.kept;
  const hubs = hubsAround(galaxy, lane);
  const others = lanesAround(galaxy, lane).filter((l) => l.key !== lane.key);
  const earlier = others.filter((l) => l.key < lane.key);
  // Only an earlier lane with a stop actually crowding one of ours is resolved, so this recursion
  // stays local.
  const rivals = earlier.filter((l) => lane.spine.some((s) => crowds(s.position, l.spine)));
  const spine = lane.spine
    .filter((s) => !crowds(s.position, hubs))
    .filter((s) => rivals.every((l) => !crowds(s.position, keptSpine(galaxy, l))))
    .map(({ id, position, tier }) => ({ id, position, tier }));
  // Every stop another lane might keep, which spares resolving lanes ranked after this one.
  const neighbourSpines = others.flatMap((l) => l.spine);
  const earlierSatellites = earlier.flatMap((l) => l.satellites);
  // Systems of another tier within reach: a corridor star there would bridge a lane's gap.
  const longest = RANGE_TIERS[MAX_TIER - 1] ?? 0;
  const wide = {
    min: { x: lane.min.x - longest, y: lane.min.y - longest },
    max: { x: lane.max.x + longest, y: lane.max.y + longest }
  };
  // Away from tier boundaries every system near the lane shares its tier: nothing to bridge.
  const tiers = new Set(
    sectorsAround(wide.min, wide.max).flatMap((c) => [
      sectorTier(c.x, c.y),
      ...LANE_DIRECTION_NAMES.map((d) =>
        sectorTier(c.x + LANE_DIRECTIONS[d].x, c.y + LANE_DIRECTIONS[d].y)
      )
    ])
  );
  const tiered =
    tiers.size === 1
      ? []
      : [
          ...lane.spine,
          ...lanesAround(galaxy, wide)
            .filter((l) => l.key !== lane.key)
            .flatMap((l) => [...l.spine, ...l.satellites]),
          ...hubsAround(galaxy, wide).flatMap((h) => clusterStars(galaxy, h))
        ];
  const bridges = (s: Stop) =>
    tiered.some(
      (o) =>
        o.tier !== s.tier &&
        distance(o.position, s.position) <= (RANGE_TIERS[Math.max(o.tier, s.tier) - 1] ?? 0)
    );
  const satellites: Stop[] = [];
  for (const s of lane.satellites) {
    const blocked =
      bridges(s) ||
      crowds(s.position, spine) ||
      crowds(s.position, neighbourSpines) ||
      crowds(s.position, earlierSatellites) ||
      crowds(s.position, satellites) ||
      hubs.some((h) => distance(h.position, s.position) < h.radius + MIN_SYSTEM_SPACING);
    if (!blocked) satellites.push(s);
  }
  lane.kept = { spine, satellites };
  return lane.kept;
}

/** Builds a sector's systems from the seed alone. */
function buildSector(galaxy: Galaxy, cx: number, cy: number): StarSystem[] {
  const hub = hubAt(galaxy, cx, cy);
  const reach = hub.radius + MIN_SYSTEM_SPACING;
  const area = {
    min: { x: hub.position.x - reach, y: hub.position.y - reach },
    max: { x: hub.position.x + reach, y: hub.position.y + reach }
  };
  const lanes = lanesAround(galaxy, area);
  const laneStops = lanes.flatMap((l) => keptSpine(galaxy, l));
  // A cluster star crowding a lane gives way; the lane keeps everything near it reachable.
  const cluster = clusterStars(galaxy, hub).filter(
    (s, i) => i === 0 || !crowds(s.position, laneStops)
  );
  const own = LANE_DIRECTION_NAMES.flatMap((direction) => {
    const lane = laneAt(galaxy, cx, cy, direction);
    if (!lane) return [];
    const { spine, satellites } = laneSystems(galaxy, lane);
    return [...spine, ...satellites];
  });
  return [...cluster, ...own].map((s, i) =>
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
