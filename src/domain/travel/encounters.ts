import { roundTo } from '../../core/math';
import { createRandom, hashSeed, type Random } from '../../core/random';
import { priceFor, producedColour } from '../economy/economy';
import {
  cargoUsed,
  gasTierAt,
  priceScaleAt,
  type ResourceId,
  type Tier
} from '../economy/resources';
import { coreGrade, shipStats, type Ship } from '../ship/ship';
import type { StarSystem } from '../world/system';
import type { Vessel } from './traffic';
import { hunterChance, pirateInterest } from './infamy';

/**
 * Something met on arriving in a system. Most arrivals are quiet; some bring a choice with a
 * risk and a reward (pirates, a derelict, a distress beacon) or simply a hazard (an ion storm).
 * Hull plating softens damage, a better engine outruns pirates. The first jumps are always quiet.
 */
export type Encounter =
  | { kind: 'pirates'; demand: number; bounty: number; escape: number }
  | { kind: 'derelict'; resource: ResourceId; qty: number; risk: number }
  | { kind: 'storm'; damage: number }
  | { kind: 'beacon'; reward: number; risk: number }
  | { kind: 'patrol'; factionId: string; factionName: string; fine: number }
  | { kind: 'wanted'; bountyId: string; target: string; reward: number }
  /**
   * Warships of a power that hunts the captain, met on arrival in its space: no fine, no talk.
   * Fight, or run for it (`escape`); a failed run means the fight.
   */
  | { kind: 'reprisal'; factionId: string; factionName: string; bounty: number; escape: number }
  /** A bounty hunter after a notorious captain: fight, or run for it (`escape`). */
  | { kind: 'hunter'; name: string; bounty: number; escape: number }
  /** A merchant ship crossing the system, hailed by the captain: let it pass, or attack it. */
  | { kind: 'vessel'; vessel: Vessel }
  | {
      kind: 'skirmish';
      allyId: string;
      allyName: string;
      enemyId: string;
      enemyName: string;
      reward: number;
    };

export type EncounterChoice = 'accept' | 'refuse';

/** Jumps before the first encounter can happen. */
export const QUIET_JUMPS = 2;
/**
 * Who keeps order where the ship arrives: an allied faction's escorts, a faction's patrols, nobody
 * (empty space outside every territory), or nobody where people still live (independent worlds,
 * where pirates sell their loot).
 */
export type Law = 'escorted' | 'patrolled' | 'unpatrolled' | 'lawless';

/** Chance that an arrival brings an encounter, by the law where it arrives. */
export const ENCOUNTER_CHANCE: Record<Law, number> = {
  escorted: 0.3,
  patrolled: 0.35,
  unpatrolled: 0.45,
  lawless: 0.6
};
/** Share of encounters that are pirates, by the law (with cargo aboard; half that without). */
export const PIRATE_SHARE: Record<Law, number> = {
  escorted: 0.08,
  patrolled: 0.3,
  unpatrolled: 0.5,
  lawless: 0.72
};
/** What gas aboard is worth at the arrival system's prices. */
const cargoValue = (ship: Ship, system: StarSystem): number =>
  Object.entries(ship.cargo).reduce(
    (sum, [id, qty]) => sum + priceFor(system.economy, id as ResourceId).buy * (qty ?? 0),
    0
  );

/** How rich the neighbourhood is: rewards follow the gas prices of the system's tier. */
const scale = (system: StarSystem): number => priceScaleAt(system.tier);

function rollEncounter(
  random: Random,
  ship: Ship,
  system: StarSystem,
  law: Law,
  infamy: number
): Encounter | null {
  const stats = shipStats(ship);
  const loaded = cargoUsed(ship.cargo) > 0;
  const roll = random.next();
  const s = scale(system);
  // Where nobody keeps order, pirates stop even an empty hold, for a toll on the credits.
  const guarded = law === 'patrolled' || law === 'escorted';
  // Pirates let a captain known for raiding pass more often: one of their own.
  const pirates =
    (loaded ? PIRATE_SHARE[law] : guarded ? 0 : PIRATE_SHARE[law] / 2) * pirateInterest(infamy);
  if (roll < pirates) {
    const value = cargoValue(ship, system);
    // An empty hold's toll is a share of all the credits, uncapped on purpose: pirates are greedy,
    // and a captain rich enough to feel it can afford the guns to refuse.
    return {
      kind: 'pirates',
      demand: Math.max(
        20,
        roundTo((loaded ? value : ship.credits * 0.3) * random.range(0.25, 0.45), 5)
      ),
      bounty: roundTo(random.range(80, 200) * s, 5),
      escape: Math.min(0.9, 0.4 + stats.escape + 0.05 * coreGrade(ship, 'armour'))
    };
  }
  // The rest share what is left: derelicts, storms, beacons (patrolled space keeps its old odds).
  const patrolled = law === 'patrolled';
  const rest = patrolled ? roll : (roll - pirates) / (1 - pirates);
  if (rest < (patrolled ? 0.55 : 0.36)) {
    // A derelict carries the region's gas, never richer than its markets sell.
    const tier = random.int(
      1,
      Math.max(1, Math.min(stats.maxGasTier, gasTierAt(system.tier)))
    ) as Tier;
    const colour = random.chance(0.5)
      ? producedColour(system.economy)
      : random.pick(['red', 'green', 'blue'] as const);
    return {
      kind: 'derelict',
      resource: `${colour}${tier}`,
      qty: random.int(3, Math.max(4, Math.round(stats.cargoCapacity * 0.4))),
      risk: random.range(0.15, 0.35)
    };
  }
  if (rest < (patrolled ? 0.75 : 0.64)) return { kind: 'storm', damage: random.int(8, 22) };
  return {
    kind: 'beacon',
    reward: roundTo(random.range(60, 160) * s, 5),
    risk: random.range(0.1, 0.3)
  };
}

/** The encounter on arrival number `jumps`, if any: fixed by the galaxy's seed and the jump. */
export function encounterOnArrival(
  seed: number,
  jumps: number,
  ship: Ship,
  system: StarSystem,
  law: Law = 'patrolled',
  infamy = 0
): Encounter | null {
  if (jumps <= QUIET_JUMPS) return null;
  const random = createRandom(hashSeed(seed, 'encounter', jumps, system.id));
  if (!random.chance(ENCOUNTER_CHANCE[law])) return null;
  return rollEncounter(random, ship, system, law, infamy);
}

/** Chance that an arrival in the space of a faction that dislikes you meets its patrol. */
export const PATROL_CHANCE = { wary: 0.25, hostile: 0.45 } as const;

/**
 * A patrol of a faction that dislikes the captain, met on arrival number `jumps` in its space:
 * it demands a fine, or a fight. Rolled on its own stream, after the ordinary encounter.
 */
export function patrolOnArrival(
  seed: number,
  jumps: number,
  system: StarSystem,
  faction: { id: string; name: string },
  mood: keyof typeof PATROL_CHANCE
): Encounter | null {
  if (jumps <= QUIET_JUMPS) return null;
  const random = createRandom(hashSeed(seed, 'patrol', jumps, system.id));
  if (!random.chance(PATROL_CHANCE[mood])) return null;
  return {
    kind: 'patrol',
    factionId: faction.id,
    factionName: faction.name,
    fine: roundTo(random.range(80, 160) * scale(system), 10)
  };
}

/** Chance that an arrival in the space of a faction at war drops into a border skirmish. */
export const SKIRMISH_CHANCE = 0.18;

/**
 * A border skirmish met on arrival in the space of a faction at war: its patrol trades fire with
 * an enemy raider. Joining in is a fight against the raider, for the patrol's reward; slipping
 * away costs nothing. Rolled on its own stream; `enemiesOf` is called only when the roll hits.
 */
export function skirmishOnArrival(
  seed: number,
  jumps: number,
  system: StarSystem,
  ally: { id: string; name: string },
  enemiesOf: () => readonly { id: string; name: string }[]
): Encounter | null {
  if (jumps <= QUIET_JUMPS) return null;
  const random = createRandom(hashSeed(seed, 'skirmish', jumps, system.id));
  if (!random.chance(SKIRMISH_CHANCE)) return null;
  // Asked only now: finding a faction's enemies costs a scan of its neighbours.
  const enemies = enemiesOf();
  if (enemies.length === 0) return null;
  const enemy = random.pick(enemies);
  return {
    kind: 'skirmish',
    allyId: ally.id,
    allyName: ally.name,
    enemyId: enemy.id,
    enemyName: enemy.name,
    reward: roundTo(random.range(120, 240) * scale(system), 10)
  };
}

/** Chance that an arrival in the space of a power that hunts the captain meets its warships. */
export const REPRISAL_CHANCE = 0.75;

/**
 * Warships of a faction that hunts the captain, met on arrival number `jumps` in its space. They
 * offer no fine: the captain fights or runs, and a better engine and lighter hull run better.
 * Rolled on its own stream, before the patrol.
 */
export function reprisalOnArrival(
  seed: number,
  jumps: number,
  ship: Ship,
  system: StarSystem,
  faction: { id: string; name: string }
): Encounter | null {
  if (jumps <= QUIET_JUMPS) return null;
  const random = createRandom(hashSeed(seed, 'reprisal', jumps, system.id));
  if (!random.chance(REPRISAL_CHANCE)) return null;
  return {
    kind: 'reprisal',
    factionId: faction.id,
    factionName: faction.name,
    bounty: roundTo(random.range(150, 260) * scale(system), 10),
    escape: Math.min(0.8, 0.25 + shipStats(ship).escape)
  };
}

/**
 * Chance that a raid draws the raided power's warships before the captain can leave: high where
 * it has settlements to protect, lower in its empty systems, none outside its space.
 */
export const RESPONSE_CHANCE = { settled: 0.5, territory: 0.25 } as const;

/**
 * The warships a raid on one of `faction`'s ships draws, if it does: they come as hunters (no
 * fine), once the fight with the merchant is over. Rolled on the vessel's own stream.
 */
export function raidResponse(
  seed: number,
  vesselId: string,
  ship: Ship,
  system: StarSystem,
  faction: { id: string; name: string },
  where: keyof typeof RESPONSE_CHANCE
): Encounter | null {
  const random = createRandom(hashSeed(seed, 'response', vesselId));
  if (!random.chance(RESPONSE_CHANCE[where])) return null;
  return {
    kind: 'reprisal',
    factionId: faction.id,
    factionName: faction.name,
    bounty: roundTo(random.range(150, 260) * scale(system), 10),
    escape: Math.min(0.8, 0.25 + shipStats(ship).escape)
  };
}

const HUNTER_NAMES = [
  'Mara Quill',
  'Old Sefton',
  'The Widowmaker',
  'Ines Varga',
  'Corvin Hale',
  'Seven Knots',
  'Dusk Teller',
  'Bram Okafor'
];

/**
 * A bounty hunter after a captain of `infamy`, met on arrival number `jumps`: anywhere, lawless
 * space included, more often the more notorious the captain. Rolled on its own stream.
 */
export function hunterOnArrival(
  seed: number,
  jumps: number,
  ship: Ship,
  system: StarSystem,
  infamy: number
): Encounter | null {
  if (jumps <= QUIET_JUMPS) return null;
  const random = createRandom(hashSeed(seed, 'hunter', jumps, system.id));
  if (!random.chance(hunterChance(infamy))) return null;
  return {
    kind: 'hunter',
    name: random.pick(HUNTER_NAMES),
    bounty: roundTo(random.range(150, 260) * scale(system), 10),
    escape: Math.min(0.8, 0.2 + shipStats(ship).escape)
  };
}
