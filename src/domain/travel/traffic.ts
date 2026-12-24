import { roundTo } from '../../core/math';
import { createRandom, hashSeed, type Random } from '../../core/random';
import type { Vec2 } from '../../core/vector';
import { producedColour } from '../economy/economy';
import { gasTierAt, priceScaleAt, type ResourceId } from '../economy/resources';
import type { DoctrineId } from '../ship/doctrines';
import { systemOuterRadius, type StarSystem } from '../world/system';
import { isBlackHole } from './singularities';

/**
 * Merchant ships crossing a system while the captain is there: a power's freighters and couriers
 * in its own settled systems, independent traders at independent worlds, nobody in empty space.
 * They cross on straight lanes past the outer planets, and a captain turned pirate may run one
 * down: its purse and cargo are the prize. Posted per system and visit, like contracts.
 */

export type VesselKind = 'freighter' | 'courier';

/** A lane across the system: in at `angle`, out on the far side bent by `bend`, looping. */
export type Lane = { angle: number; bend: number; period: number; phase: number };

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
  lane: Lane;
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

/** Most ships crossing at once. */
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
    lane: {
      angle: random.range(0, Math.PI * 2),
      // Bent away from a straight line through the star, which the lane would cross.
      bend: (random.chance(0.5) ? 1 : -1) * random.range(0.6, 1.2),
      // Spread out so that two ships rarely cross the same spot together.
      period: random.range(70, 120),
      phase: (i + random.next()) / MAX_TRAFFIC
    }
  };
  // Drawn last, so a power's mood leaves every other draw of its traffic as it was.
  const escorted = owner.kind === 'faction' && random.chance(ESCORT_CHANCE[owner.mood]);
  return escorted
    ? { ...vessel, escorted, purse: roundTo(purse * ESCORTED_PURSE, 5) }
    : { ...vessel, escorted };
}

/** The ships crossing `system` on arrival number `jumps`: fixed by the seed, system and jump. */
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

/** How far beyond the outermost orbit the lanes run. */
const LANE_MARGIN = 34;

/** Where a vessel is at game time `time`, its heading, and how far along its lane (0 to 1). */
export function vesselPose(
  vessel: Vessel,
  system: StarSystem,
  time: number
): { position: Vec2; heading: number; progress: number } {
  const { angle, bend, period, phase } = vessel.lane;
  const radius = systemOuterRadius(system) + LANE_MARGIN;
  const exit = angle + Math.PI + bend;
  const from = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
  const to = { x: Math.cos(exit) * radius, y: Math.sin(exit) * radius };
  const progress = (((time / period + phase) % 1) + 1) % 1;
  return {
    position: {
      x: from.x + (to.x - from.x) * progress,
      y: from.y + (to.y - from.y) * progress
    },
    heading: Math.atan2(to.y - from.y, to.x - from.x),
    progress
  };
}

/** Whether a vessel is far enough along its lane to be seen and hailed (not at either end). */
export const inSight = (progress: number): boolean => progress > 0.04 && progress < 0.96;
