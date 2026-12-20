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
export type Galaxy = { seed: number; sectors: Map<string, StarSystem[]> };

/**
 * Bump whenever generation changes what a seed builds: saves made with another version are
 * discarded, since their ids would point into a different galaxy.
 */
export const GENERATOR_VERSION = 4;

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
 * The galaxy is a grid of square sectors, light years wide. Each sector holds one cluster around
 * its centre and owns the lanes to its east and north neighbours.
 */
export const SECTOR_SIZE = 140;
/** How far a sector's centre may stray from its grid point, on each axis. */
const SECTOR_JITTER = 4;
/**
 * A cluster's systems sit one per lattice cell, jittered. Neighbouring cells are at most
 * √((11 + 3)² + 3²) ≈ 14.3 ly apart, so a cluster is connected at a new ship's range.
 */
const CLUSTER_CELL = 11;
const CLUSTER_CELL_JITTER = 1.5;
/**
 * Lattice cells a cluster may fill: within 34 ly of the centre, centre first. With jitter a
 * cluster system stays within 36.1 ly, short of the near side of any lane's gap (at least
 * (140 − 2·4·√2) / 2 − 53.5 / 2 ≈ 37.6 ly out), which the gap argument in `laneStops` needs.
 */
const CLUSTER_REACH = 34;
const CLUSTER_CELLS: readonly Vec2[] = [-3, -2, -1, 0, 1, 2, 3]
  .flatMap((x) => [-3, -2, -1, 0, 1, 2, 3].map((y) => ({ x, y })))
  .filter(({ x, y }) => Math.hypot(x, y) * CLUSTER_CELL <= CLUSTER_REACH)
  .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
/** Systems are never closer than this; a cluster system that would be is dropped. */
export const MIN_SYSTEM_SPACING = 7.5;
/** Spacing, along the lane, of the systems strung along it. */
const LANE_STEP = [10, 12.5] as const;
/** A lane's last system lies within this of the cluster centre it reaches, along the lane. */
const LANE_END = 20;
/** Sideways scatter of lane systems: none near the ends, at most this in the middle. */
const LANE_SCATTER = 6;
/** Sideways scatter of the two systems either side of a lane's gap. */
const GAP_SCATTER = 1.5;
/**
 * Largest sideways bow of a lane, in light years. The bow follows sin²(π·along/length): flat at
 * both ends, so lanes leave a cluster well apart, and symmetric, so the two systems either side
 * of the gap are bowed alike and the gap stays its length.
 */
const LANE_BOW = 14;
/**
 * Chance that two neighbouring sectors are linked by a lane when neither is the other's parent
 * (`sectorParent`). Unlinked neighbours' clusters are over 128.7 − 2 · 36.1 = 56.5 ly apart,
 * beyond any jump range, so only lanes connect sectors.
 */
const EXTRA_LANE_CHANCE = 0.3;
/** Sectors kept in the cache; older ones are rebuilt when needed again. */
const SECTOR_CACHE_LIMIT = 256;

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
  return { seed, sectors: new Map() };
}

/** The range tier of a sector: it grows with distance from the start sector, up to `MAX_TIER`. */
export const sectorTier = (cx: number, cy: number): number =>
  Math.min(MAX_TIER, Math.floor(Math.hypot(cx, cy) / SECTORS_PER_TIER));

/** Every system within `radius` light years of `point`. */
export function systemsNear(galaxy: Galaxy, point: Vec2, radius: number): StarSystem[] {
  // A sector's systems lie within its grid square, widened east and north by its lanes and by
  // the reach of its cluster on every side.
  const reach = CLUSTER_REACH + 10;
  const x0 = Math.floor((point.x - radius - reach) / SECTOR_SIZE) - 1;
  const x1 = Math.floor((point.x + radius + reach) / SECTOR_SIZE);
  const y0 = Math.floor((point.y - radius - reach) / SECTOR_SIZE) - 1;
  const y1 = Math.floor((point.y + radius + reach) / SECTOR_SIZE);
  const found: StarSystem[] = [];
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      for (const system of sectorSystems(galaxy, cx, cy)) {
        if (distance(system.position, point) <= radius) found.push(system);
      }
    }
  }
  return found;
}

/** The systems a sector owns: its cluster and the lanes to its east and north neighbours. */
export function sectorSystems(galaxy: Galaxy, cx: number, cy: number): StarSystem[] {
  const key = `${cx},${cy}`;
  const cached = galaxy.sectors.get(key);
  if (cached) {
    // Most recently used last, so the oldest sector is evicted first.
    galaxy.sectors.delete(key);
    galaxy.sectors.set(key, cached);
    return cached;
  }
  const systems = buildSector(galaxy.seed, cx, cy);
  galaxy.sectors.set(key, systems);
  if (galaxy.sectors.size > SECTOR_CACHE_LIMIT) {
    const oldest = galaxy.sectors.keys().next().value;
    if (oldest !== undefined) galaxy.sectors.delete(oldest);
  }
  return systems;
}

/** A system in this galaxy, generated if needed. Ids name their sector: `s3_-2_b1`. */
export function findSystem(galaxy: Galaxy, id: string): StarSystem {
  const match = /^s(-?\d+)_(-?\d+)_[a-z]\d+$/.exec(id);
  const system =
    match && sectorSystems(galaxy, Number(match[1]), Number(match[2])).find((s) => s.id === id);
  if (!system) throw new Error(`Unknown system ${id}`);
  return system;
}

/** A sector's centre: the centre of its cluster, where its lanes start. */
function sectorCentre(seed: number, cx: number, cy: number): Vec2 {
  const random = createRandom(hashSeed(seed, 'centre', cx, cy));
  return {
    x: cx * SECTOR_SIZE + random.range(-SECTOR_JITTER, SECTOR_JITTER),
    y: cy * SECTOR_SIZE + random.range(-SECTOR_JITTER, SECTOR_JITTER)
  };
}

/** Raw density of a sector, before smoothing. */
const rawDensity = (seed: number, cx: number, cy: number) =>
  createRandom(hashSeed(seed, 'density', cx, cy)).next();

/**
 * How many systems a sector's cluster holds: 1 (a lone star in a void) to a full lattice.
 * Density is smoothed with the neighbours' so clusters and voids come in patches.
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
  const size = 1 + Math.round((CLUSTER_CELLS.length - 1) * t);
  // The start sector is never a void.
  return cx === 0 && cy === 0 ? Math.max(size, 15) : size;
}

/**
 * The lattice cells of a sector's cluster: grown from the centre one 4-neighbour at a time, so
 * the cells form one connected patch.
 */
function clusterCells(random: Random, size: number): Vec2[] {
  const [centre] = CLUSTER_CELLS;
  if (!centre) throw new Error('No cluster cells');
  const chosen: Vec2[] = [centre];
  const key = (c: Vec2) => `${c.x},${c.y}`;
  const taken = new Set([key(centre)]);
  while (chosen.length < size) {
    const frontier = CLUSTER_CELLS.filter(
      (c) =>
        !taken.has(key(c)) && chosen.some((d) => Math.abs(c.x - d.x) + Math.abs(c.y - d.y) === 1)
    );
    if (frontier.length === 0) break;
    const next = random.pick(frontier);
    chosen.push(next);
    taken.add(key(next));
  }
  return chosen;
}

/**
 * The neighbour a sector's lane toward the start leads to: one of its 4-neighbours nearer the
 * start sector, or null for the start sector itself. Following parents always reaches the start
 * without entering a higher range tier, which is what keeps every tier reachable.
 */
function sectorParent(seed: number, cx: number, cy: number): Vec2 | null {
  if (cx === 0 && cy === 0) return null;
  const nearer = [
    { x: cx - Math.sign(cx), y: cy },
    { x: cx, y: cy - Math.sign(cy) }
  ].filter((n) => n.x !== cx || n.y !== cy);
  return createRandom(hashSeed(seed, 'parent', cx, cy)).pick(nearer);
}

const isParent = (seed: number, child: Vec2, parent: Vec2) => {
  const p = sectorParent(seed, child.x, child.y);
  return p !== null && p.x === parent.x && p.y === parent.y;
};

/** Whether a lane links sector (cx, cy) with its east or north neighbour. */
function laneExists(seed: number, cx: number, cy: number, direction: LaneDirection): boolean {
  const here = { x: cx, y: cy };
  const there = direction === 'e' ? { x: cx + 1, y: cy } : { x: cx, y: cy + 1 };
  return (
    isParent(seed, here, there) ||
    isParent(seed, there, here) ||
    createRandom(hashSeed(seed, 'link', cx, cy, direction)).chance(EXTRA_LANE_CHANCE)
  );
}

type LaneDirection = 'e' | 'n';
type LaneStop = { id: string; position: Vec2; tier: number };

/**
 * The systems strung along the lane from a sector's centre to its east or north neighbour's.
 * Consecutive stops are under 21 ly apart, except across one gap in the middle, sized for the
 * lane's range tier `t`: longer than `RANGE_TIERS[t - 1]`, at most `RANGE_TIERS[t]`. Every stop
 * before the gap is closer to the start of the lane than the gap's near side, and every stop
 * after it further than its far side, so no hop shorter than the gap crosses it.
 */
function laneStops(seed: number, cx: number, cy: number, direction: LaneDirection): LaneStop[] {
  if (!laneExists(seed, cx, cy, direction)) return [];
  const [nx, ny] = direction === 'e' ? [cx + 1, cy] : [cx, cy + 1];
  const from = sectorCentre(seed, cx, cy);
  const to = sectorCentre(seed, nx, ny);
  const random = createRandom(hashSeed(seed, 'lane', cx, cy, direction));
  const nearTier = sectorTier(cx, cy);
  const farTier = sectorTier(nx, ny);
  // Entering a higher tier takes its range; a lane within one tier may be easier.
  const tier =
    nearTier !== farTier
      ? Math.max(nearTier, farTier)
      : random.chance(0.5)
        ? nearTier
        : random.int(0, nearTier);
  const length = distance(from, to);
  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const side = { x: -along.y, y: along.x };
  const previous = RANGE_TIERS[tier - 1];
  const gap =
    previous === undefined
      ? random.range(...LANE_STEP)
      : random.range(previous + 1, (RANGE_TIERS[tier] ?? previous) - GAP_SCATTER);

  const bow = random.range(-LANE_BOW, LANE_BOW);
  const near = [length / 2 - gap / 2];
  for (let at = near[0]!; at > LANE_END; near.push(at)) at -= random.range(...LANE_STEP);
  const far = [length / 2 + gap / 2];
  for (let at = far[0]!; length - at > LANE_END; far.push(at)) at += random.range(...LANE_STEP);

  const stop = (at: number, index: number, edge: boolean): LaneStop => {
    const fromEnd = Math.min(at, length - at);
    const scatter = edge ? GAP_SCATTER : Math.min(LANE_SCATTER, Math.max(0, (fromEnd - 10) / 4));
    const offset = bow * Math.sin((Math.PI * at) / length) ** 2 + random.range(-scatter, scatter);
    return {
      id: `s${cx}_${cy}_${direction}${index}`,
      position: {
        x: from.x + along.x * at + side.x * offset,
        y: from.y + along.y * at + side.y * offset
      },
      tier: at < length / 2 ? nearTier : farTier
    };
  };
  return [...near.reverse(), ...far].map((at, i) =>
    stop(at, i, i === near.length - 1 || i === near.length)
  );
}

/** Builds a sector's systems from the seed alone. */
function buildSector(seed: number, cx: number, cy: number): StarSystem[] {
  const random = createRandom(hashSeed(seed, 'sector', cx, cy));
  const centre = sectorCentre(seed, cx, cy);
  const tier = sectorTier(cx, cy);
  const ownLanes = [...laneStops(seed, cx, cy, 'e'), ...laneStops(seed, cx, cy, 'n')];
  // Every lane reaching this cluster, including those its west and south neighbours own.
  const touching = [
    ...ownLanes,
    ...laneStops(seed, cx - 1, cy, 'e'),
    ...laneStops(seed, cx, cy - 1, 'n')
  ];
  // Each cluster's lattice is turned its own way, so clusters do not line up across the map.
  const turn = random.range(0, Math.PI / 2);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const cluster: LaneStop[] = clusterCells(random, clusterSize(seed, cx, cy))
    .map((c) => ({ x: c.x * cos - c.y * sin, y: c.x * sin + c.y * cos }))
    .map((cell, i) => ({
      id: `s${cx}_${cy}_b${i}`,
      position: {
        x:
          centre.x +
          cell.x * CLUSTER_CELL +
          (i === 0 ? 0 : random.range(-1, 1) * CLUSTER_CELL_JITTER),
        y:
          centre.y +
          cell.y * CLUSTER_CELL +
          (i === 0 ? 0 : random.range(-1, 1) * CLUSTER_CELL_JITTER)
      },
      tier
    }))
    // A cluster system crowding a lane gives way; the lane keeps every cluster system reachable.
    .filter(
      (s, i) =>
        i === 0 ||
        touching.every((stop) => distance(stop.position, s.position) >= MIN_SYSTEM_SPACING)
    );
  return [...cluster, ...ownLanes].map((s, i) =>
    generateSystem(createRandom(hashSeed(seed, 'system', s.id)), s, cx === 0 && cy === 0 && i === 0)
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
  { id, position, tier }: LaneStop,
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
