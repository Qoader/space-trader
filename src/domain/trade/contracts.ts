import { roundTo } from '../../core/math';
import { createRandom, hashSeed } from '../../core/random';
import { distance } from '../../core/vector';
import { fail, type Result } from '../../core/result';
import { priceFor, producedColour } from '../economy/economy';
import {
  GAS_COLOURS,
  RESOURCES,
  tierMultiplier,
  type GasColour,
  type ResourceId,
  type Tier
} from '../economy/resources';
import { coreGrade, cargoOf, shipStats, type Ship } from '../ship/ship';
import { systemsNear, type Galaxy } from '../world/galaxy';
import { systemBodies, type StarSystem } from '../world/system';

/**
 * Delivery contracts. A settlement posts a few: carry some gas to a settlement in another
 * system within a number of jumps, for a reward well above what the gas would sell for. The
 * contract's gas is usually the colour its own system produces, so the errand starts at once:
 * buy it here, then plot a route.
 */
export type Contract = {
  /** Unique: the posting station, the visit and the offer's index. */
  id: string;
  fromName: string;
  toSystemId: string;
  toName: string;
  resource: ResourceId;
  qty: number;
  reward: number;
  /** The contract fails once the jump counter passes this. */
  deadline: number;
  /** Jumps the route needs at least, at the range of the ship it was offered to. */
  hops: number;
  /** A rush job: a tight deadline for a fatter reward. */
  rush: boolean;
};

/** Share of postings that are rush jobs, and what they pay over a normal contract. */
const RUSH_CHANCE = 0.25;
export const RUSH_FACTOR = 1.6;
/** Contracts that may run at once. */
export const CONTRACT_SLOTS = 3;

/** How far away, in jump ranges, a destination may lie. */
const REACH_IN_JUMPS = 3;

const hasSettlement = (system: StarSystem) =>
  systemBodies(system).some((body) => body.civilization !== null);

/**
 * The contracts a settlement posts on this visit (`visit` is the jump counter): none to three,
 * fixed by the station and the visit. Destinations are inhabited systems within a few jumps,
 * on tiers the ship's engine reaches.
 */
export function contractsOffered(
  galaxy: Galaxy,
  from: StarSystem,
  stationId: string,
  stationName: string,
  techLevel: number,
  ship: Ship,
  visit: number
): Contract[] {
  const random = createRandom(hashSeed(galaxy.seed, 'contracts', stationId, visit));
  const stats = shipStats(ship);
  const candidates = systemsNear(galaxy, from.position, stats.jumpRange * REACH_IN_JUMPS)
    .filter((s) => s.id !== from.id && s.tier <= coreGrade(ship, 'engine') && hasSettlement(s))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (candidates.length === 0) return [];
  const count = random.int(1, 3);
  const offers: Contract[] = [];
  const produced = producedColour(from.economy);
  for (let i = 0; i < count; i++) {
    const to = random.pick(candidates);
    const colour: GasColour = random.chance(0.7) ? produced : random.pick(GAS_COLOURS);
    const tier = random.int(1, Math.max(1, Math.min(techLevel, stats.maxGasTier))) as Tier;
    const resource: ResourceId = `${colour}${tier}`;
    const qty = Math.max(3, Math.round(stats.cargoCapacity * random.range(0.25, 0.6)));
    const hops = Math.max(1, Math.ceil(distance(from.position, to.position) / stats.jumpRange));
    const unit = priceFor(to.economy, resource).buy;
    const rush = random.chance(RUSH_CHANCE);
    const base = qty * unit * (1.2 + 0.3 * hops) + 30 * hops * tierMultiplier(tier);
    const reward = roundTo(base * (rush ? RUSH_FACTOR : 1), 5);
    offers.push({
      id: `${stationId}:${visit}:${i}`,
      fromName: stationName,
      toSystemId: to.id,
      toName: to.name,
      resource,
      qty,
      reward,
      // A rush job leaves two jumps' slack for detours; a normal one, double the jumps and two.
      deadline: visit + (rush ? hops + 2 : hops * 2 + 2),
      hops,
      rush
    });
  }
  return offers;
}

/** Jumps left before a contract fails, counting the current visit's. */
export const jumpsLeft = (contract: Contract, jumps: number): number => contract.deadline - jumps;

/** Whether a contract has run out of jumps. */
export const isExpired = (contract: Contract, jumps: number): boolean =>
  jumpsLeft(contract, jumps) < 0;

/** Hands the gas over at the destination and collects the reward. */
export function deliver(
  ship: Ship,
  contract: Contract,
  systemId: string,
  jumps: number
): Result<{ ship: Ship }> {
  if (systemId !== contract.toSystemId) return fail(`Deliver this to ${contract.toName}.`);
  if (isExpired(contract, jumps)) return fail('This contract has expired.');
  const held = cargoOf(ship, contract.resource);
  if (held < contract.qty)
    return fail(
      `You need ${contract.qty} ${RESOURCES[contract.resource].name}; you carry ${held}.`
    );
  const cargo = { ...ship.cargo, [contract.resource]: held - contract.qty };
  const paid = { ...ship.paid };
  if (cargo[contract.resource] === 0) {
    delete cargo[contract.resource];
    delete paid[contract.resource];
  }
  return { ok: true, ship: { ...ship, credits: ship.credits + contract.reward, cargo, paid } };
}
