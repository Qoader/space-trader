import type { Civilization } from '../economy/civilizations';
import { fail } from '../../core/result';
import { createRandom, hashSeed } from '../../core/random';
import {
  HULL_IDS,
  HULLS,
  isHullId,
  isPaintId,
  refitCost,
  type HullId,
  type ShipLook
} from './appearance';
import {
  partEffect,
  shipStats,
  SLOT_IDS,
  SLOTS,
  type Ship,
  type ShipResult,
  type SlotId
} from './ship';
import { basePartPrice, isUsefulPart, partName } from './parts';

export const REPAIR_PRICE_PER_POINT = 4;

/** A part a shipyard sells: a single unit, gone once bought. */
export type PartOffer = { slot: SlotId; grade: number; name: string; price: number };

/** A shipyard's own price factor, applied to every part it sells. */
const PART_PRICE_FACTOR = [0.8, 1.25] as const;
const MAX_PARTS_OFFERED = 2;
/** Chance a shipyard also sells a weapon, drawn from its own stream. */
const WEAPON_CHANCE = 0.45;

/**
 * The parts a shipyard sells: up to two, for different slots, all of the grade matching its tech
 * level. Fixed for the station by the galaxy's seed and the id of the planet it orbits; a part
 * once bought is gone for good (the session remembers which, see `partKey`).
 */
export function partsOffered(seed: number, stationId: string, techLevel: number): PartOffer[] {
  const random = createRandom(hashSeed(seed, 'parts', stationId));
  const factor = random.range(...PART_PRICE_FACTOR);
  const pool = SLOT_IDS.filter((slot) => slot !== 'weapons' && isUsefulPart(slot, techLevel));
  const picked: SlotId[] = [];
  for (let n = Math.min(random.int(0, MAX_PARTS_OFFERED), pool.length); n > 0; n--)
    picked.push(...pool.splice(random.int(0, pool.length - 1), 1));
  // Weapons came later: their own stream leaves every other offer as it was.
  if (createRandom(hashSeed(seed, 'weapons', stationId)).chance(WEAPON_CHANCE))
    picked.push('weapons');
  return SLOT_IDS.filter((slot) => picked.includes(slot)).map((slot) => ({
    slot,
    grade: techLevel,
    name: partName(slot, techLevel),
    price: Math.round((basePartPrice(techLevel) * factor) / 10) * 10
  }));
}

/** Names one shipyard's offer, to remember that it has been sold. */
export const partKey = (stationId: string, slot: SlotId): string => `${stationId}:${slot}`;

/** Fits a part bought at this shipyard in place of the one in its slot, which is scrapped. */
export function buyPart(ship: Ship, civ: Civilization, offer: PartOffer): ShipResult {
  if (!civ.hasShipyard) return fail('No shipyard here.');
  const fitted = ship.parts[offer.slot];
  if (offer.grade <= fitted)
    return fail(`Your ${partName(offer.slot, fitted)} is already as good.`);
  if (offer.price > ship.credits) return fail('Not enough credits.');
  const before = shipStats(ship);
  const parts = { ...ship.parts, [offer.slot]: offer.grade };
  const after = shipStats({ ...ship, parts });
  return {
    ok: true,
    ship: {
      ...ship,
      credits: ship.credits - offer.price,
      parts,
      // Better plating adds its extra strength to the hull as it stands.
      hull: ship.hull + after.maxHull - before.maxHull
    }
  };
}

const missingHull = (ship: Ship): number => Math.ceil(shipStats(ship).maxHull - ship.hull);

/** How many of `missing` units the player can pay for at `price` each. */
const affordableUnits = (ship: Ship, missing: number, price: number): number =>
  Math.min(missing, Math.floor(ship.credits / price));

export const repairCost = (ship: Ship): number => missingHull(ship) * REPAIR_PRICE_PER_POINT;

/** Repairs as much hull as the player can afford. */
export function repair(ship: Ship, civ: Civilization): ShipResult {
  if (!civ.hasShipyard) return fail('No shipyard here.');
  const missing = missingHull(ship);
  if (missing <= 0) return fail('Hull is already intact.');
  const points = affordableUnits(ship, missing, REPAIR_PRICE_PER_POINT);
  if (points <= 0) return fail('Not enough credits.');
  return {
    ok: true,
    ship: {
      ...ship,
      hull: Math.min(shipStats(ship).maxHull, ship.hull + points),
      credits: ship.credits - points * REPAIR_PRICE_PER_POINT
    }
  };
}

/**
 * The hull shapes a shipyard builds: two or three of them, fixed for the station by the galaxy's
 * seed and the id of the planet it orbits, so players hunt the galaxy for the hull they want.
 */
export function hullsOffered(seed: number, stationId: string): HullId[] {
  const random = createRandom(hashSeed(seed, 'hulls', stationId));
  const pool = [...HULL_IDS];
  const offered: HullId[] = [];
  for (let n = random.int(2, 3); n > 0; n--)
    offered.push(...pool.splice(random.int(0, pool.length - 1), 1));
  return HULL_IDS.filter((id) => offered.includes(id));
}

/**
 * Changes the ship's look: a new hull must be one this shipyard builds (`offered`) and costs its
 * price; new colours cost `REPAINT_PRICE`, sold at every shipyard.
 */
export function refit(
  ship: Ship,
  civ: Civilization,
  offered: readonly HullId[],
  look: ShipLook
): ShipResult {
  if (!civ.hasShipyard) return fail('No shipyard here.');
  if (!isHullId(look.hull) || !isPaintId(look.paint) || !isPaintId(look.accent))
    return fail('Unknown hull or paint.');
  if (look.hull !== ship.look.hull && !offered.includes(look.hull))
    return fail(`This shipyard does not build the ${HULLS[look.hull].name} hull.`);
  const cost = refitCost(ship.look, look);
  if (cost === 0) return fail('Nothing to change.');
  if (cost > ship.credits) return fail('Not enough credits.');
  return {
    ok: true,
    ship: {
      ...ship,
      credits: ship.credits - cost,
      look: { hull: look.hull, paint: look.paint, accent: look.accent }
    }
  };
}

/** What a civilization's station offers the ship: repairs, parts and refits at a shipyard. */
export type StationServices = {
  /** Null where there is no shipyard. */
  shipyard: {
    repairCost: number;
    /** The part fitted in each slot. */
    fitted: { slot: SlotId; slotName: string; grade: number; name: string }[];
    /** Parts still for sale here; `improves` is false where the fitted part is as good. */
    parts: (PartOffer & { improves: boolean; effect: string })[];
    /** Hull shapes built here, with their prices. */
    hulls: { id: HullId; name: string; price: number }[];
  } | null;
};

export function stationServices(
  ship: Ship,
  civ: Civilization,
  hulls: readonly HullId[] = [],
  parts: readonly PartOffer[] = []
): StationServices {
  return {
    shipyard: civ.hasShipyard
      ? {
          repairCost: repairCost(ship),
          fitted: SLOT_IDS.map((slot) => ({
            slot,
            slotName: SLOTS[slot].name,
            grade: ship.parts[slot],
            name: partName(slot, ship.parts[slot])
          })),
          parts: parts.map((offer) => ({
            ...offer,
            improves: offer.grade > ship.parts[offer.slot],
            effect: partEffect(ship, offer.slot, offer.grade)
          })),
          hulls: hulls.map((id) => ({ ...HULLS[id] }))
        }
      : null
  };
}
