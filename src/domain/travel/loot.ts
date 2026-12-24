import type { Random } from '../../core/random';
import type { ResourceId, Tier } from '../economy/resources';
import { MODULE_BULK, moduleValue, type Module } from '../ship/modules';
import { freeCargo, loadGas, shipStats, type Ship } from '../ship/ship';
import type { Foe } from './foes';

export type Loot = {
  resource: ResourceId | null;
  qty: number;
  /** A module salvaged from the wreck into the hold. */
  module?: Module;
};

/** Chance a wreck leaves a module intact: a warship's often, a merchant's (lightly armed) seldom. */
export const SALVAGE_CHANCE = { warship: 0.35, merchant: 0.12 } as const;
/** Chance a prize crew finds a module worth taking aboard a boarded merchant. */
export const BOARDED_MERCHANT_SALVAGE = 0.4;

/**
 * A won fight's spoils: pirates often carry gas, a merchant its whole cargo (as much as the hold
 * and the containment take), and any wreck may leave a module intact.
 */
export function lootOf(
  foe: Foe,
  ship: Ship,
  random: Random,
  boarded = false
): { ship: Ship; loot: Loot } | null {
  let next = ship;
  const loot: Loot = { resource: null, qty: 0 };
  if (foe.hold) {
    const tier = Number(foe.hold.resource.slice(-1));
    const qty = tier <= shipStats(ship).maxGasTier ? Math.min(freeCargo(next), foe.hold.qty) : 0;
    if (qty > 0) {
      next = loadGas(next, foe.hold.resource, qty);
      loot.resource = foe.hold.resource;
      loot.qty = qty;
    }
  } else if (foe.kind === 'pirates' && random.chance(0.6)) {
    // Pirates haul their region's gas: foes are built to the grade of their system's tier.
    const grade = Math.max(0, ...Object.values(foe.fitted).map((m) => m?.grade ?? 0));
    const tier = random.int(
      1,
      Math.max(1, Math.min(shipStats(ship).maxGasTier, grade + 1))
    ) as Tier;
    const resource: ResourceId = `${random.pick(['red', 'green', 'blue'] as const)}${tier}`;
    const qty = Math.min(freeCargo(next), random.int(2, 8));
    if (qty > 0) {
      next = loadGas(next, resource, qty);
      loot.resource = resource;
      loot.qty = qty;
    }
  }
  const salvageable = (Object.values(foe.fitted) as (Module | undefined)[]).filter(
    (m): m is Module => !!m && m.grade > 0 && !['hold', 'tank'].includes(m.type)
  );
  if (
    salvageable.length > 0 &&
    random.chance(
      foe.kind === 'merchant'
        ? boarded
          ? BOARDED_MERCHANT_SALVAGE
          : SALVAGE_CHANCE.merchant
        : boarded
          ? 1
          : SALVAGE_CHANCE.warship
    ) &&
    freeCargo(next) >= MODULE_BULK
  ) {
    // A prize crew picks the best module aboard; a wreck leaves whatever survived.
    const module = boarded
      ? salvageable.reduce((best, m) => (moduleValue(m) > moduleValue(best) ? m : best))
      : random.pick(salvageable);
    next = { ...next, stored: [...next.stored, module] };
    loot.module = module;
  }
  return loot.qty > 0 || loot.module ? { ship: next, loot } : null;
}
