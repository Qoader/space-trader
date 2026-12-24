import { roundTo } from '../../core/math';
import type { Civilization } from '../economy/civilizations';
import { fail } from '../../core/result';
import { createRandom, hashSeed } from '../../core/random';
import { HULL_IDS, isHullId, isPaintId, type HullId, type ShipLook } from './appearance';
import { HULLS, refitCost, slotsOf, type SlotId } from './hulls';
import {
  MODULES,
  MODULE_BULK,
  MODULE_TYPES,
  moduleName,
  moduleValue,
  RESALE,
  sameModule,
  SLOT_KIND_NAMES,
  type Module,
  type ModuleType
} from './modules';
import { moduleFacts } from './moduleStats';
import { DOCTRINES, type DoctrineId } from './doctrines';
import { bestSlotFor, changeHull, installModule } from './fitting';
import { coreGrade, freeCargo, shipStats, statChanges, type Ship, type ShipResult } from './ship';

/** What patching one point of hull costs with stock or grade-1 plating. */
export const REPAIR_PRICE_PER_POINT = 4;

/**
 * What patching one point of hull costs: advanced plating is dear to patch. Bounties grow tenfold
 * per tier while hits grow far slower, so the price per point follows the plating grade at the
 * same pace, and a fight costs about the same share of its bounty at every tier.
 */
export const repairPrice = (ship: Ship): number => {
  const g = Math.max(0, coreGrade(ship, 'armour') - 1);
  return Math.round((REPAIR_PRICE_PER_POINT * 10 ** g) / (1 + 0.8 * g));
};

/** A module a shipyard sells, at its own price: one of each, until the next visit restocks. */
export type ModuleOffer = { module: Module; name: string; price: number };

/** A shipyard's own price factor, applied to everything it sells. */
const PRICE_FACTOR = [0.8, 1.25] as const;
/** Share of a catalogue drawn from the local doctrine's favourite modules. */
const DOCTRINE_SHARE = 0.6;

/** The modules a doctrine favours: its weapons, shields and utilities. */
const favoured = (doctrine: DoctrineId): ModuleType[] => {
  const d = DOCTRINES[doctrine];
  return [...new Set([...d.weapons, ...d.shields, ...d.utilities])];
};

/**
 * The modules a shipyard sells on a visit: three to six types, of its tech level's grade or one
 * below, mostly the ones its civilization's doctrine favours. Drawn afresh for every visit (`visit`
 * is the jump count on arrival) from the galaxy's seed and the id of the planet it orbits.
 */
export function catalogue(
  seed: number,
  stationId: string,
  techLevel: number,
  doctrine: DoctrineId,
  visit: number
): ModuleOffer[] {
  const random = createRandom(hashSeed(seed, 'modules', stationId, visit));
  const factor = random.range(...PRICE_FACTOR);
  const offers: ModuleOffer[] = [];
  const taken = new Set<ModuleType>();
  const liked = favoured(doctrine);
  const count = random.int(3, 6);
  for (let attempt = 0; offers.length < count && attempt < 40; attempt++) {
    const type = random.chance(DOCTRINE_SHARE) ? random.pick(liked) : random.pick(MODULE_TYPES);
    if (taken.has(type)) continue;
    const grade = Math.max(1, techLevel - (random.chance(0.35) ? 1 : 0));
    if (grade < MODULES[type].minGrade) continue;
    taken.add(type);
    const module = { type, grade };
    offers.push({
      module,
      name: moduleName(module),
      price: roundTo(moduleValue(module) * factor, 10)
    });
  }
  const order = (o: ModuleOffer) =>
    ['engine', 'armour', 'cargo', 'containment', 'sensors', 'weapon', 'shield', 'utility'].indexOf(
      MODULES[o.module.type].slot
    );
  return offers.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
}

/** What a shipyard pays for a used module. */
export const resalePrice = (module: Module): number => roundTo(moduleValue(module) * RESALE, 5);

/**
 * Buys a module. With `fit`, it goes straight into the best slot for it (`bestSlotFor`), and the
 * module it replaces goes to the hold, or is traded in if the hold is full; otherwise it is
 * stored in the hold.
 */
export function buyModule(
  ship: Ship,
  civ: Civilization,
  offer: ModuleOffer,
  fit: boolean
): ShipResult & { tradeIn?: number; slot?: SlotId } {
  if (!civ.hasShipyard) return fail('No shipyard here.');
  if (offer.price > ship.credits) return fail('Not enough credits.');
  const paid: Ship = { ...ship, credits: ship.credits - offer.price };
  const slot = fit ? bestSlotFor(ship, offer.module) : null;
  if (!slot) {
    if (fit) return fail(`No slot it would improve: store it instead.`);
    if (freeCargo(ship) < MODULE_BULK) return fail('Not enough room in the hold.');
    return { ok: true, ship: { ...paid, stored: [...paid.stored, offer.module] } };
  }
  const fitted = installModule(paid, offer.module, slot);
  if (fitted.ok) return { ...fitted, slot };
  // No room for the old module: the shipyard takes it in part exchange.
  const tradeIn = resalePrice(ship.fitted[slot]!);
  const swapped = installModule(
    { ...paid, credits: paid.credits + tradeIn },
    offer.module,
    slot,
    false
  );
  return swapped.ok ? { ...swapped, tradeIn, slot } : swapped;
}

/** Sells the stored module at `index` to the shipyard. */
export function sellModule(ship: Ship, civ: Civilization, index: number): ShipResult {
  if (!civ.hasShipyard) return fail('No shipyard here.');
  const module = ship.stored[index];
  if (!module) return fail('No such module in the hold.');
  return {
    ok: true,
    ship: {
      ...ship,
      credits: ship.credits + resalePrice(module),
      stored: ship.stored.filter((_, i) => i !== index)
    }
  };
}

const missingHull = (ship: Ship): number => Math.ceil(shipStats(ship).maxHull - ship.hull);

/** How many of `missing` units the player can pay for at `price` each. */
const affordableUnits = (ship: Ship, missing: number, price: number): number =>
  Math.min(missing, Math.floor(ship.credits / price));

export const repairCost = (ship: Ship): number => missingHull(ship) * repairPrice(ship);

/** Repairs as much hull as the player can afford. */
export function repair(ship: Ship, civ: Civilization): ShipResult {
  if (!civ.hasShipyard) return fail('No shipyard here.');
  const missing = missingHull(ship);
  if (missing <= 0) return fail('Hull is already intact.');
  const price = repairPrice(ship);
  const points = affordableUnits(ship, missing, price);
  if (points <= 0) return fail('Not enough credits.');
  return {
    ok: true,
    ship: {
      ...ship,
      hull: Math.min(shipStats(ship).maxHull, ship.hull + points),
      credits: ship.credits - points * price
    }
  };
}

/**
 * The hull frames a shipyard builds: two or three of those its tech level allows, fixed for the station by the galaxy's
 * seed and the id of the planet it orbits, so players hunt the galaxy for the hull they want.
 */
export function hullsOffered(seed: number, stationId: string, techLevel = 5): HullId[] {
  const random = createRandom(hashSeed(seed, 'hulls', stationId));
  const pool = HULL_IDS.filter((id) => HULLS[id].minTech <= techLevel);
  const offered: HullId[] = [];
  for (let n = Math.min(pool.length, random.int(2, 3)); n > 0; n--)
    offered.push(...pool.splice(random.int(0, pool.length - 1), 1));
  return HULL_IDS.filter((id) => offered.includes(id));
}

/**
 * Changes the ship's look: a new hull must be one this shipyard builds (`offered`) and costs its
 * price, and moves the modules its slots cannot mount to the hold; new colours cost
 * `REPAINT_PRICE`, sold at every shipyard.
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
  const moved = changeHull(ship, look.hull);
  if (!moved.ok) return moved;
  return {
    ok: true,
    ship: {
      ...moved.ship,
      credits: ship.credits - cost,
      look: { hull: look.hull, paint: look.paint, accent: look.accent }
    }
  };
}

/** A module for sale, with what it would do for this ship. */
export type ShopItem = ModuleOffer & {
  slotKind: string;
  facts: string[];
  /** Where "Buy & fit" would put it, and what that changes; null if it improves no slot. */
  fitSlot: SlotId | null;
  changes: string[];
  /** How many of the same the ship already carries, fitted or stored. */
  owned: number;
};

/** What a civilization's station offers the ship: repairs, modules and refits at a shipyard. */
export type StationServices = {
  /** Null where there is no shipyard. */
  shipyard: {
    repairCost: number;
    /** Price of one point of hull. */
    repairPrice: number;
    modules: ShopItem[];
    /** What the yard pays for each stored module, by index in the hold. */
    resale: number[];
    /** Hull frames built here. */
    hulls: HullId[];
  } | null;
};

export function stationServices(
  ship: Ship,
  civ: Civilization,
  hulls: readonly HullId[] = [],
  offers: readonly ModuleOffer[] = []
): StationServices {
  if (!civ.hasShipyard) return { shipyard: null };
  const before = shipStats(ship);
  const fittedModules = slotsOf(ship.look.hull)
    .map((slot) => ship.fitted[slot])
    .filter((m): m is Module => !!m);
  return {
    shipyard: {
      repairCost: repairCost(ship),
      repairPrice: repairPrice(ship),
      modules: offers.map((offer) => {
        const fitSlot = bestSlotFor(ship, offer.module);
        let changes: string[] = [];
        if (fitSlot) {
          const trial = { ...ship, fitted: { ...ship.fitted, [fitSlot]: offer.module } };
          changes = statChanges(before, shipStats(trial));
        }
        return {
          ...offer,
          slotKind: SLOT_KIND_NAMES[MODULES[offer.module.type].slot],
          facts: moduleFacts(offer.module),
          fitSlot,
          changes,
          owned: [...fittedModules, ...ship.stored].filter((m) => sameModule(m, offer.module))
            .length
        };
      }),
      resale: ship.stored.map(resalePrice),
      hulls: [...hulls]
    }
  };
}
