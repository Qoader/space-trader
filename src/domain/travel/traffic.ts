import { roundTo } from '../../core/math';
import { createRandom, hashSeed, type Random } from '../../core/random';
import type { Vec2 } from '../../core/vector';
import { producedColour } from '../economy/economy';
import { gasTierAt, priceScaleAt, type ResourceId } from '../economy/resources';
import type { DoctrineId } from '../ship/doctrines';
import { orbitPeriodAt } from '../world/bodies';
import { binaryReach } from '../world/stars';
import { systemOuterRadius, type StarSystem } from '../world/system';
import { isBlackHole } from './singularities';

/**
 * Merchant ships in a system while the captain is there: a power's freighters and couriers
 * in its own settled systems, independent traders at independent worlds, nobody in empty space.
 * They circle the star beyond the outer planets, and a captain turned pirate may run one down:
 * its purse and cargo are the prize. Posted per system and visit, like contracts.
 */

export type VesselKind = 'freighter' | 'courier';

/**
 * A circular orbit round the system's centre (the barycentre of a binary), `offset` beyond the
 * outermost orbit, moons included. `speed` is its angular speed as a share of a planet's at that
 * radius, negative for a retrograde orbit; `phase` is its angle at time 0.
 */
export type VesselOrbit = { offset: number; speed: number; phase: number };

export type Vessel = {
  id: string;
  kind: VesselKind;
  name: string;
  /** The power that flies it, or null for an independent trader. */
  factionId: string | null;
  factionName: string | null;
  /** How it was built: freighters to the merchant convoy pattern, couriers to their power's. */
  doctrine: DoctrineId;
  /** Credits aboard: what a raid that takes the ship pays. */
  purse: number;
  /** Gas in its hold, if any. */
  cargo: ResourceId | null;
  qty: number;
  /** Flown under escort by a power wary of the captain: it fights harder and carries more. */
  escorted: boolean;
  orbit: VesselOrbit;
};

/** Who may fly through a system: its power (with its doctrine), independents, or nobody. */
export type TrafficOwner =
  | {
      kind: 'faction';
      id: string;
      name: string;
      doctrine: DoctrineId;
      settled: boolean;
      /** How the power feels about the captain: one that hates them escorts its merchants. */
      mood: keyof typeof ESCORT_CHANCE;
    }
  | { kind: 'independent' }
  | { kind: 'none' };

/** Chance a power's merchant flies under escort, by how the power feels about the captain. */
export const ESCORT_CHANCE = { calm: 0, hostile: 0.5, vengeful: 0.85 } as const;
/** An escorted merchant's purse is this much richer: only valuable cargo is worth the escort. */
export const ESCORTED_PURSE = 1.5;

/** Most ships in a system at once. */
export const MAX_TRAFFIC = 3;

const NAMES = [
  'Kestrel',
  'Long Haul',
  'Meridian',
  'Patience',
  'Amber Wake',
  'Second Dawn',
  'Tallow',
  'Brightwater',
  'Halcyon',
  'Steady Hand',
  'Juniper',
  'Ostrava',
  'Quiet Profit',
  'Lantern',
  'Far Harvest',
  'Ninefold'
];

/** How many ships cross: a power's settled systems are busiest, independent worlds see a few. */
function countFor(random: Random, owner: TrafficOwner): number {
  if (owner.kind === 'none') return 0;
  if (owner.kind === 'independent') return random.int(0, 2);
  return owner.settled ? random.int(1, MAX_TRAFFIC) : random.int(0, 1);
}

function vesselFor(
  random: Random,
  id: string,
  system: StarSystem,
  owner: Exclude<TrafficOwner, { kind: 'none' }>,
  i: number
): Vessel {
  const s = priceScaleAt(system.tier);
  // Couriers carry credits, freighters gas; independents trade both, and carry less.
  const kind: VesselKind = random.chance(owner.kind === 'faction' ? 0.35 : 0.2)
    ? 'courier'
    : 'freighter';
  const lean = owner.kind === 'independent' ? 0.7 : 1;
  const purse = roundTo(
    (kind === 'courier' ? random.range(220, 420) : random.range(90, 200)) * s * lean,
    5
  );
  const colour = random.chance(0.6)
    ? producedColour(system.economy)
    : random.pick(['red', 'green', 'blue'] as const);
  const cargo: ResourceId | null =
    kind === 'freighter' ? `${colour}${gasTierAt(system.tier)}` : null;
  const vessel: Omit<Vessel, 'escorted'> = {
    id,
    kind,
    name: random.pick(NAMES),
    factionId: owner.kind === 'faction' ? owner.id : null,
    factionName: owner.kind === 'faction' ? owner.name : null,
    doctrine: owner.kind === 'faction' && kind === 'courier' ? owner.doctrine : 'convoy',
    purse,
    cargo,
    qty: cargo ? random.int(4, 12) : 0,
    orbit: orbitFor(random, i)
  };
  // Drawn last, so a power's mood leaves every other draw of its traffic as it was.
  const escorted = owner.kind === 'faction' && random.chance(ESCORT_CHANCE[owner.mood]);
  return escorted
    ? { ...vessel, escorted, purse: roundTo(purse * ESCORTED_PURSE, 5) }
    : { ...vessel, escorted };
}

/** The ships in `system` on arrival number `jumps`: fixed by the seed, system and jump. */
export function trafficIn(
  seed: number,
  system: StarSystem,
  jumps: number,
  owner: TrafficOwner
): Vessel[] {
  if (owner.kind === 'none' || isBlackHole(system)) return [];
  const random = createRandom(hashSeed(seed, 'traffic', system.id, jumps));
  const count = countFor(random, owner);
  return Array.from({ length: count }, (_, i) =>
    vesselFor(random, `${system.id}:${jumps}:${i}`, system, owner, i)
  );
}

/**
 * How far beyond the outermost orbit the innermost ship circles. The outermost ship stays inside
 * the system view's margin (70), so every ship is on screen when the view is fitted.
 */
export const ORBIT_MARGIN = 24;
/** Space between the orbits of consecutive ships, so that two never meet. */
export const ORBIT_SPACING = 18;
/** How far a ship's orbit may stray outward from its slot, well short of the next one. */
const ORBIT_JITTER = 6;

/**
 * Ship `i`'s orbit: its own slot beyond the planets, a random start and direction, a little
 * slower than a planet would circle there. Five draws, as many as the lanes they replaced took,
 * so the escort drawn after them stays as it was.
 */
function orbitFor(random: Random, i: number): VesselOrbit {
  const phase = random.range(0, Math.PI * 2);
  const direction = random.chance(0.8) ? 1 : -1;
  const speed = direction * random.range(0.6, 0.9);
  const offset = ORBIT_MARGIN + i * ORBIT_SPACING + random.next() * ORBIT_JITTER;
  random.next(); // the lanes' fifth draw
  return { offset, speed, phase };
}

/** The radius a vessel circles at in `system`: beyond the planets and any binary pair. */
export function orbitRadiusOf(vessel: Vessel, system: StarSystem): number {
  const companion = system.companion;
  const stars = companion ? binaryReach(system.starRadius, companion) : system.starRadius;
  return Math.max(systemOuterRadius(system), stars) + vessel.orbit.offset;
}

/** Where a vessel is at game time `time`, and its heading (along its orbit). */
export function vesselPose(
  vessel: Vessel,
  system: StarSystem,
  time: number
): { position: Vec2; heading: number } {
  const { speed, phase } = vessel.orbit;
  const radius = orbitRadiusOf(vessel, system);
  const angle = phase + ((time * speed) / orbitPeriodAt(radius)) * Math.PI * 2;
  return {
    position: { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius },
    heading: angle + (speed >= 0 ? Math.PI / 2 : -Math.PI / 2)
  };
}
