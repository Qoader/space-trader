import { createRandom, hashSeed, type Random } from '../../core/random';
import { fail, type Result } from '../../core/result';
import { priceFor, producedColour } from '../economy/economy';
import {
  cargoUsed,
  RESOURCES,
  tierMultiplier,
  type ResourceId,
  type Tier
} from '../economy/resources';
import { coreGrade, freeCargo, shipStats, type Ship } from '../ship/ship';
import type { StarSystem } from '../world/system';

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
/** What a rescue costs when the hull gives out: this share of the credits. */
export const RESCUE_FEE = 0.25;
/** The hull a rescue patches the ship up to, as a share of its maximum. */
export const RESCUE_HULL = 0.3;

/** What gas aboard is worth at the arrival system's prices. */
const cargoValue = (ship: Ship, system: StarSystem): number =>
  Object.entries(ship.cargo).reduce(
    (sum, [id, qty]) => sum + priceFor(system.economy, id as ResourceId).buy * (qty ?? 0),
    0
  );

/** Damage after armour: each grade of hull plating absorbs a share. */
export const plated = (ship: Ship, damage: number): number =>
  Math.max(1, Math.round(damage * (1 - shipStats(ship).armour)));

/** How rich the neighbourhood is: rewards follow the gas prices of the system's tier. */
const scale = (system: StarSystem): number => tierMultiplier(Math.min(5, system.tier + 1) as Tier);

/**
 * What pirates eye when the hold is empty: a share of the credits, but no more than a captain of
 * the region would carry, so a fortune is not taxed by the poorest space it crosses.
 */
export const creditToll = (ship: Ship, scale: number): number =>
  Math.min(ship.credits * 0.3, CREDIT_TOLL_CAP * scale);
/** Most an empty-hold toll is based on, at tier-0 prices. */
export const CREDIT_TOLL_CAP = 600;

function rollEncounter(random: Random, ship: Ship, system: StarSystem, law: Law): Encounter | null {
  const stats = shipStats(ship);
  const loaded = cargoUsed(ship.cargo) > 0;
  const roll = random.next();
  const s = scale(system);
  // Where nobody keeps order, pirates stop even an empty hold, for a toll on the credits.
  const guarded = law === 'patrolled' || law === 'escorted';
  const pirates = loaded ? PIRATE_SHARE[law] : guarded ? 0 : PIRATE_SHARE[law] / 2;
  if (roll < pirates) {
    const value = cargoValue(ship, system);
    return {
      kind: 'pirates',
      demand: Math.max(
        20,
        Math.round(((loaded ? value : creditToll(ship, s)) * random.range(0.25, 0.45)) / 5) * 5
      ),
      bounty: Math.round((random.range(80, 200) * s) / 5) * 5,
      escape: Math.min(0.9, 0.4 + stats.escape + 0.05 * coreGrade(ship, 'armour'))
    };
  }
  // The rest share what is left: derelicts, storms, beacons (patrolled space keeps its old odds).
  const patrolled = law === 'patrolled';
  const rest = patrolled ? roll : (roll - pirates) / (1 - pirates);
  if (rest < (patrolled ? 0.55 : 0.36)) {
    // A derelict carries the region's gas, never richer than its markets sell.
    const tier = random.int(1, Math.max(1, Math.min(stats.maxGasTier, system.tier + 1))) as Tier;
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
    reward: Math.round((random.range(60, 160) * s) / 5) * 5,
    risk: random.range(0.1, 0.3)
  };
}

/** The encounter on arrival number `jumps`, if any: fixed by the galaxy's seed and the jump. */
export function encounterOnArrival(
  seed: number,
  jumps: number,
  ship: Ship,
  system: StarSystem,
  law: Law = 'patrolled'
): Encounter | null {
  if (jumps <= QUIET_JUMPS) return null;
  const random = createRandom(hashSeed(seed, 'encounter', jumps, system.id));
  if (!random.chance(ENCOUNTER_CHANCE[law])) return null;
  return rollEncounter(random, ship, system, law);
}

/** How an encounter ended, for the UI to tell. */
export type Outcome = {
  ship: Ship;
  tone: 'good' | 'bad' | 'neutral';
  title: string;
  detail: string;
  /** True when the hull gave out and the ship had to be rescued. */
  rescued: boolean;
};

/** A ship whose hull gave out, towed to safety: it pays a share of its credits and loses its cargo. */
export function rescue(ship: Ship): Ship {
  const fee = Math.round(ship.credits * RESCUE_FEE);
  return {
    ...ship,
    hull: Math.round(shipStats(ship).maxHull * RESCUE_HULL),
    credits: ship.credits - fee,
    cargo: {},
    paid: {}
  };
}

/**
 * What a captain who cannot pay a fine or a toll hands over instead: every credit and the cargo.
 * Never more than a fight would risk, but never cheaper than paying: emptying the purse before a
 * jump saves nothing.
 */
const stripped = (ship: Ship): Ship => ({ ...ship, credits: 0, cargo: {}, paid: {} });

/** Applies hull damage; at zero the ship is towed to safety for a fee, losing its cargo. */
function damage(ship: Ship, amount: number): { ship: Ship; rescued: boolean } {
  const hull = ship.hull - amount;
  if (hull > 0) return { ship: { ...ship, hull }, rescued: false };
  return { ship: rescue(ship), rescued: true };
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
    fine: Math.round((random.range(80, 160) * scale(system)) / 10) * 10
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
    reward: Math.round((random.range(120, 240) * scale(system)) / 10) * 10
  };
}

export const RESCUE_DETAIL = `Hull breached! A tug hauled you in: cargo lost, ${RESCUE_FEE * 100}% of your credits paid.`;

/** Plays out the captain's choice. `random` decides risks; pass a seeded stream. */
export function resolveEncounter(
  encounter: Encounter,
  choice: EncounterChoice,
  ship: Ship,
  random: Random
): Result<Outcome> {
  switch (encounter.kind) {
    case 'wanted':
      return fail(choice === 'accept' ? 'Hunting a bounty means a fight.' : 'Let them go.');
    case 'skirmish':
      if (choice === 'accept') return fail('Joining a skirmish means a fight.');
      return {
        ok: true,
        ship,
        tone: 'neutral',
        title: 'Slipped away',
        detail: `You left the ${encounter.allyName} and the ${encounter.enemyName} to their war.`,
        rescued: false
      };
    case 'patrol': {
      if (choice === 'refuse') return fail('Refusing a patrol means a fight.');
      if (ship.credits < encounter.fine)
        return {
          ok: true,
          ship: stripped(ship),
          tone: 'bad',
          title: 'Hold impounded',
          detail: `Short of the ${encounter.fine} cr fine, the ${encounter.factionName} patrol took every credit and your cargo.`,
          rescued: false
        };
      return {
        ok: true,
        ship: { ...ship, credits: ship.credits - encounter.fine },
        tone: 'neutral',
        title: 'Fine paid',
        detail: `The ${encounter.factionName} patrol took ${encounter.fine} cr and logged your compliance.`,
        rescued: false
      };
    }
    case 'pirates': {
      if (choice === 'accept') {
        if (ship.credits < encounter.demand)
          return {
            ok: true,
            ship: stripped(ship),
            tone: 'bad',
            title: 'Stripped by pirates',
            detail: `Short of the ${encounter.demand} cr they asked, they took every credit and your cargo.`,
            rescued: false
          };
        return {
          ok: true,
          ship: { ...ship, credits: ship.credits - encounter.demand },
          tone: 'neutral',
          title: 'Paid off the pirates',
          detail: `They took ${encounter.demand} cr and let you pass.`,
          rescued: false
        };
      }
      return fail('Refusing pirates means a fight.');
    }
    case 'derelict': {
      if (choice === 'refuse')
        return {
          ok: true,
          ship,
          tone: 'neutral',
          title: 'Left the derelict',
          detail: 'Some wrecks are best left alone.',
          rescued: false
        };
      const qty = Math.min(encounter.qty, freeCargo(ship));
      const name = RESOURCES[encounter.resource].name;
      let next: Ship = ship;
      if (qty > 0) {
        const held = ship.cargo[encounter.resource] ?? 0;
        const paid = ship.paid[encounter.resource] ?? 0;
        next = {
          ...ship,
          cargo: { ...ship.cargo, [encounter.resource]: held + qty },
          // Salvage costs nothing: it pulls the average paid down.
          paid: { ...ship.paid, [encounter.resource]: (paid * held) / (held + qty) }
        };
      }
      if (random.chance(encounter.risk)) {
        const hit = plated(next, random.int(8, 20));
        const after = damage(next, hit);
        return {
          ok: true,
          ship: after.ship,
          tone: 'bad',
          title: 'The reactor blew',
          detail: after.rescued
            ? RESCUE_DETAIL
            : `${qty > 0 ? `Salvaged ${qty} ${name}, but` : 'Nothing salvaged, and'} the blast cost ${hit} hull.`,
          rescued: after.rescued
        };
      }
      return {
        ok: true,
        ship: next,
        tone: qty > 0 ? 'good' : 'neutral',
        title: qty > 0 ? 'Salvage recovered' : 'Hold full',
        detail:
          qty > 0 ? `${qty} ${name} hauled aboard for free.` : 'No room aboard for the salvage.',
        rescued: false
      };
    }
    case 'storm': {
      const hit = plated(ship, encounter.damage);
      const after = damage(ship, hit);
      return {
        ok: true,
        ship: after.ship,
        tone: 'bad',
        title: 'Ion storm',
        detail: after.rescued ? RESCUE_DETAIL : `Lightning arced across the hull: ${hit} damage.`,
        rescued: after.rescued
      };
    }
    case 'beacon': {
      if (choice === 'refuse')
        return {
          ok: true,
          ship,
          tone: 'neutral',
          title: 'Beacon ignored',
          detail: 'You fly on. The signal fades behind you.',
          rescued: false
        };
      if (random.chance(encounter.risk)) {
        const hit = plated(ship, random.int(15, 30));
        const after = damage(ship, hit);
        return {
          ok: true,
          ship: after.ship,
          tone: 'bad',
          title: 'It was a trap',
          detail: after.rescued
            ? RESCUE_DETAIL
            : `Raiders hid behind the beacon: ${hit} hull damage.`,
          rescued: after.rescued
        };
      }
      return {
        ok: true,
        ship: { ...ship, credits: ship.credits + encounter.reward },
        tone: 'good',
        title: 'Crew rescued',
        detail: `The grateful crew paid ${encounter.reward} cr.`,
        rescued: false
      };
    }
  }
}
