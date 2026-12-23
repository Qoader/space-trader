import { fail, type Result } from '../../core/result';
import { producedColour } from '../economy/economy';
import {
  RESOURCES,
  tierMultiplier,
  type GasColour,
  type ResourceId,
  type Tier
} from '../economy/resources';
import { cargoOf, freeCargo, shipStats, type Ship } from '../ship/ship';
import type { Planet } from '../world/bodies';
import { systemBodies, type StarSystem } from '../world/system';

/**
 * The captain's own refinery outposts. Built on an empty planet or moon of a system no
 * civilization lives in, an outpost refines the system's produced gas on every jump the captain
 * makes, wherever they are, into a store it holds until collected (micro loop: fly back and fill
 * the hold for free). Upgrades raise output and storage (session loop); a network of outposts
 * feeding trade routes is the long game (macro loop). The gas refined is the region's: one tier
 * above its range tier. An outpost is priced by what it refines, so it takes some 75–135 jumps
 * of output to pay for itself.
 */
export type Outpost = {
  planetId: string;
  planetName: string;
  systemId: string;
  systemName: string;
  colour: GasColour;
  /** Range tier of its system: sets the tier refined and the prices. */
  systemTier: number;
  level: number;
  /** Built in no man's land, on fields nobody has tapped: it refines half as much again. */
  untapped: boolean;
  /** Units waiting to be collected, as of jump `asOf`. */
  stored: number;
  asOf: number;
};

export const MAX_OUTPOST_LEVEL = 5;

/** Units refined per jump; untapped fields in no man's land give half as much again. */
export const outputPerJump = (level: number, untapped = false): number =>
  1 + level + (untapped ? Math.ceil((1 + level) / 2) : 0);
/** Units the store holds at most. */
export const storageOf = (level: number): number => 12 * level;
/** The tier refined: one above the region's range tier, as advanced as its settlements. */
export const tierOf = (outpost: Pick<Outpost, 'systemTier'>): Tier =>
  Math.max(1, Math.min(5, outpost.systemTier + 1)) as Tier;

/** What a unit of an outpost's gas is worth, roughly, in a system of `systemTier`. */
const unitValue = (systemTier: number): number => 12 * tierMultiplier(tierOf({ systemTier }));
/**
 * Jumps of its own output an outpost of `level` takes to pay for itself, counting every level
 * paid for: the outpost's gas must still be fetched and sold, but it is no money machine.
 */
export const paybackJumps = (level: number): number => 60 + 15 * level;
/** What an outpost of `level` costs in all, built and upgraded. */
const totalCost = (systemTier: number, level: number): number =>
  level === 0 ? 0 : outputPerJump(level) * unitValue(systemTier) * paybackJumps(level);

/** What building costs (level 0 → 1) or each upgrade, by the system's tier. */
export const outpostCost = (systemTier: number, level: number): number =>
  Math.round((totalCost(systemTier, level + 1) - totalCost(systemTier, level)) / 50) * 50;

export const resourceOf = (outpost: Outpost): ResourceId => `${outpost.colour}${tierOf(outpost)}`;

/** The store as of jump `jumps`: production accrues lazily, up to the storage limit. */
export const storedAt = (outpost: Outpost, jumps: number): number =>
  Math.min(
    storageOf(outpost.level),
    outpost.stored +
      outputPerJump(outpost.level, outpost.untapped) * Math.max(0, jumps - outpost.asOf)
  );

/** Why a body cannot take an outpost, or null if it can. */
export function siteProblem(
  system: StarSystem,
  planet: Planet,
  outposts: Outpost[]
): string | null {
  if (planet.kind === 'singularity') return 'Nothing can be built on a black hole.';
  if (systemBodies(system).some((b) => b.civilization))
    return 'Settled systems do not allow outposts.';
  if (planet.refinery) return 'A refinery already stands here.';
  if (outposts.some((o) => o.planetId === planet.id)) return 'Your outpost is already here.';
  return null;
}

/** Builds an outpost on `planet`, paid from the ship. */
export function buildOutpost(
  ship: Ship,
  system: StarSystem,
  planet: Planet,
  outposts: Outpost[],
  jumps: number,
  untapped = false
): Result<{ ship: Ship; outpost: Outpost }> {
  const problem = siteProblem(system, planet, outposts);
  if (problem) return fail(problem);
  const cost = outpostCost(system.tier, 0);
  if (cost > ship.credits) return fail('Not enough credits.');
  return {
    ok: true,
    ship: { ...ship, credits: ship.credits - cost },
    outpost: {
      planetId: planet.id,
      planetName: planet.name,
      systemId: system.id,
      systemName: system.name,
      colour: producedColour(system.economy),
      systemTier: system.tier,
      level: 1,
      untapped,
      stored: 0,
      asOf: jumps
    }
  };
}

/** Raises an outpost one level; what it stored so far is kept. */
export function upgradeOutpost(
  ship: Ship,
  outpost: Outpost,
  jumps: number
): Result<{ ship: Ship; outpost: Outpost }> {
  if (outpost.level >= MAX_OUTPOST_LEVEL) return fail('The outpost is fully built.');
  const cost = outpostCost(outpost.systemTier, outpost.level);
  if (cost > ship.credits) return fail('Not enough credits.');
  return {
    ok: true,
    ship: { ...ship, credits: ship.credits - cost },
    outpost: { ...outpost, level: outpost.level + 1, stored: storedAt(outpost, jumps), asOf: jumps }
  };
}

/**
 * Loads what the outpost stored into the hold, as much as fits; free gas pulls down the average
 * price paid. Refused if the ship cannot carry the tier.
 */
export function collectOutpost(
  ship: Ship,
  outpost: Outpost,
  jumps: number
): Result<{ ship: Ship; outpost: Outpost; qty: number }> {
  const resource = resourceOf(outpost);
  const { tier } = RESOURCES[resource];
  if (tier > shipStats(ship).maxGasTier)
    return fail(`Carrying tier ${tier} gas needs grade ${tier} gas containment.`);
  const stored = storedAt(outpost, jumps);
  const qty = Math.min(stored, freeCargo(ship));
  if (qty <= 0) return fail(stored > 0 ? 'No room in the hold.' : 'Nothing stored yet.');
  const held = cargoOf(ship, resource);
  const paid = ship.paid[resource] ?? 0;
  return {
    ok: true,
    qty,
    ship: {
      ...ship,
      cargo: { ...ship.cargo, [resource]: held + qty },
      paid: { ...ship.paid, [resource]: (paid * held) / (held + qty) }
    },
    outpost: { ...outpost, stored: stored - qty, asOf: jumps }
  };
}
