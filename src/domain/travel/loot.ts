import type { Random } from '../../core/random';
import type { ResourceId, Tier } from '../economy/resources';
import { MODULE_BULK, moduleValue, type Module } from '../ship/modules';
import { freeCargo, shipStats, type Ship } from '../ship/ship';
import type { Foe } from './foes';

export type Loot = {
  resource: ResourceId | null;
  qty: number;
  /** A module salvaged from the wreck into the hold. */
  module?: Module;
};

/** A won fight's spoils: pirates often carry gas, and any wreck may leave a module intact. */
export function lootOf(
  foe: Foe,
  ship: Ship,
  random: Random,
  boarded = false
): { ship: Ship; loot: Loot } | null {
  let next = ship;
  const loot: Loot = { resource: null, qty: 0 };
  if (foe.kind === 'pirates' && random.chance(0.6)) {
    // Pirates haul their region's gas: foes are built to the grade of their system's tier.
    const grade = Math.max(0, ...Object.values(foe.fitted).map((m) => m?.grade ?? 0));
    const tier = random.int(
      1,
      Math.max(1, Math.min(shipStats(ship).maxGasTier, grade + 1))
    ) as Tier;
    const resource: ResourceId = `${random.pick(['red', 'green', 'blue'] as const)}${tier}`;
    const qty = Math.min(freeCargo(next), random.int(2, 8));
    if (qty > 0) {
      const held = next.cargo[resource] ?? 0;
      const paid = next.paid[resource] ?? 0;
      next = {
        ...next,
        cargo: { ...next.cargo, [resource]: held + qty },
        paid: { ...next.paid, [resource]: (paid * held) / (held + qty) }
      };
      loot.resource = resource;
      loot.qty = qty;
    }
  }
  const salvageable = (Object.values(foe.fitted) as (Module | undefined)[]).filter(
    (m): m is Module => !!m && m.grade > 0 && !['hold', 'tank'].includes(m.type)
  );
  if (
    salvageable.length > 0 &&
    (boarded || random.chance(0.35)) &&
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
