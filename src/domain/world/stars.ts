import type { PlanetKind } from './bodies';
import type { Random } from '../../core/random';
import type { Vec2 } from '../../core/vector';

/** The kinds of star systems are generated around. Their hue shows the gas the system produces. */
export const STAR_TYPES = ['redDwarf', 'yellow', 'blueGiant', 'whiteDwarf'] as const;
/**
 * What lies at the heart of a system: a star, or a black hole (never drawn by `pickStarType`:
 * black holes are placed in twins by `blackHoles.ts`, and their system holds nothing else).
 */
export type StarType = (typeof STAR_TYPES)[number] | 'blackHole';

export type StarTypeInfo = {
  name: string;
  /** Relative frequency among systems. */
  weight: number;
  radius: readonly [number, number];
  /** How far the glow reaches, as a multiple of the radius. */
  glow: number;
  planets: readonly [number, number];
  /** Radius of the first orbit, then the spacing between orbits, in system units. */
  firstOrbit: readonly [number, number];
  spacing: readonly [number, number];
  /**
   * Orbits from `habitable[0]` to `habitable[1]` are temperate; closer in is hot, further out
   * cold. Brighter stars push the band outward.
   */
  habitable: readonly [number, number];
};

export const STAR_TYPE_INFO: Record<StarType, StarTypeInfo> = {
  redDwarf: {
    name: 'Red dwarf',
    weight: 0.35,
    radius: [16, 22],
    glow: 1.5,
    planets: [2, 4],
    firstOrbit: [50, 70],
    spacing: [35, 55],
    habitable: [55, 115]
  },
  yellow: {
    name: 'Yellow star',
    weight: 0.35,
    radius: [22, 30],
    glow: 1.8,
    planets: [3, 6],
    firstOrbit: [70, 100],
    spacing: [45, 75],
    habitable: [115, 235]
  },
  blueGiant: {
    name: 'Blue giant',
    weight: 0.15,
    radius: [32, 42],
    glow: 2.3,
    planets: [4, 7],
    firstOrbit: [110, 140],
    spacing: [55, 85],
    habitable: [220, 390]
  },
  whiteDwarf: {
    name: 'White dwarf',
    weight: 0.15,
    radius: [10, 14],
    glow: 2.6,
    planets: [2, 3],
    firstOrbit: [45, 60],
    spacing: [35, 50],
    habitable: [40, 85]
  },
  blackHole: {
    name: 'Black hole',
    weight: 0,
    radius: [13, 13],
    glow: 4,
    planets: [0, 0],
    firstOrbit: [0, 0],
    spacing: [0, 0],
    habitable: [0, 0]
  }
};

export type Zone = 'hot' | 'temperate' | 'cold';

export function zoneAt(type: StarType, orbitRadius: number): Zone {
  const [inner, outer] = STAR_TYPE_INFO[type].habitable;
  return orbitRadius < inner ? 'hot' : orbitRadius > outer ? 'cold' : 'temperate';
}

/** The planet kinds each zone forms, with their weights. */
export const ZONE_KINDS: Record<Zone, Partial<Record<PlanetKind, number>>> = {
  hot: { lava: 5, desert: 3, rocky: 2 },
  temperate: { ocean: 35, rocky: 35, desert: 30 },
  cold: { ice: 45, gas: 55 }
};

/** The kinds a moon forms in each zone, with their weights. */
export const MOON_KINDS: Record<Zone, Partial<Record<PlanetKind, number>>> = {
  hot: { rocky: 1, lava: 1 },
  temperate: { rocky: 3, desert: 1, ocean: 1 },
  cold: { ice: 3, rocky: 1 }
};

/**
 * Chance that a system is inhabited at all. Most of space is empty: an uninhabited system has
 * no civilization, while an inhabited one has at least one.
 */
export const INHABITED_SYSTEM_CHANCE = 0.25;

/**
 * Chance that a moon in each zone of an inhabited system hosts a civilization: an outpost with
 * a market only.
 */
export const MOON_CIVILIZATION_CHANCE: Record<Zone, number> = {
  hot: 0.03,
  temperate: 0.15,
  cold: 0.03
};

/** How many moons a planet of each kind may have: [min, max], or a chance of one. */
export function moonCount(random: Random, kind: PlanetKind): number {
  if (kind === 'gas') return random.int(0, 2);
  if (kind === 'lava') return 0;
  return random.chance(0.3) ? 1 : 0;
}

/** Chance that a planet in each zone of an inhabited system hosts a civilization. */
export const ZONE_CIVILIZATION_CHANCE: Record<Zone, number> = {
  hot: 0.05,
  temperate: 0.35,
  cold: 0.05
};

/** Chance that a settlement has a refinery and sells its system's gas; otherwise it only imports. */
export const PRODUCER_CHANCE = 0.5;

/**
 * Chance that a system has refineries: an empty one has one or two independent refineries
 * (two at `SECOND_REFINERY_CHANCE`); an inhabited one, rarely, one owned by its civilizations.
 */
export const REFINERY_CHANCE = { empty: 0.4, inhabited: 0.1 } as const;
export const SECOND_REFINERY_CHANCE = 0.3;

/** How likely a refinery is to stand on an empty body of each kind, relative to the others. */
export const REFINERY_KIND_WEIGHT: Record<PlanetKind, number> = {
  rocky: 1,
  ocean: 1,
  desert: 1,
  ice: 1,
  lava: 1,
  gas: 4,
  singularity: 0
};

/** Picks a key of `weights` with probability proportional to its weight. */
export function pickWeighted<K extends string>(
  random: Random,
  weights: Partial<Record<K, number>>
): K {
  const entries = Object.entries(weights) as [K, number][];
  let roll = random.next() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll < 0) return key;
  }
  const last = entries.at(-1);
  if (!last) throw new Error('pickWeighted() needs at least one entry');
  return last[0];
}

export const pickStarType = (random: Random): StarType =>
  pickWeighted(
    random,
    Object.fromEntries(STAR_TYPES.map((t) => [t, STAR_TYPE_INFO[t].weight])) as Record<
      StarType,
      number
    >
  );

/**
 * A second, smaller star. The pair circles its barycentre at the system's centre: the primary
 * at distance `separation · massRatio / (1 + massRatio)`, the companion opposite it at
 * `separation / (1 + massRatio)`.
 */
export type Companion = {
  color: number;
  radius: number;
  /** Distance between the two stars' centres. */
  separation: number;
  /** Companion mass over primary mass, in (0, 1). */
  massRatio: number;
  /** Seconds for one turn of the pair. */
  period: number;
  /** Angle (radians) of the companion at time 0. */
  phase: number;
};

/** A ring of rocks between two planets' orbits, only drawn: nothing can orbit or dock there. */
export type Belt = {
  orbitRadius: number;
  /** Radial width of the ring. */
  width: number;
  /** Seconds for one turn of the ring. */
  period: number;
  /** Seeds where its rocks lie. */
  seed: number;
};

/** Chance that a system's star has a companion. */
export const BINARY_CHANCE = 0.2;
/** Chance of a belt in each gap between consecutive orbits; a system has at most two. */
export const BELT_CHANCE = 0.25;
export const MAX_BELTS = 2;
/** Clear space between a binary pair's reach and the first orbit, planet included. */
export const BINARY_CLEARANCE = 50;

export type StarBody = { position: Vec2; radius: number; color: number };

/** The system's star, or both stars of a binary, at game time `time`. */
export function starsAt(
  primary: { radius: number; color: number },
  companion: Companion | null,
  time: number
): StarBody[] {
  if (!companion) return [{ position: { x: 0, y: 0 }, ...primary }];
  const { separation, massRatio, period, phase } = companion;
  const angle = phase + (time / period) * Math.PI * 2;
  const direction = { x: Math.cos(angle), y: Math.sin(angle) };
  const companionDistance = separation / (1 + massRatio);
  const primaryDistance = separation - companionDistance;
  return [
    {
      position: { x: -direction.x * primaryDistance, y: -direction.y * primaryDistance },
      ...primary
    },
    {
      position: { x: direction.x * companionDistance, y: direction.y * companionDistance },
      radius: companion.radius,
      color: companion.color
    }
  ];
}

/** How far from the centre a binary pair ever reaches, star radii included. */
export const binaryReach = (
  primaryRadius: number,
  companion: Pick<Companion, 'separation' | 'massRatio' | 'radius'>
): number =>
  Math.max(
    (companion.separation * companion.massRatio) / (1 + companion.massRatio) + primaryRadius,
    companion.separation / (1 + companion.massRatio) + companion.radius
  );
