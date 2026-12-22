import { fail } from '../../core/result';
import type { HullId } from './appearance';
import { HULLS, slotKindOf, slotsOf, type SlotId } from './hulls';
import {
  isCoreKind,
  MODULES,
  moduleName,
  SLOT_KIND_NAMES,
  type CoreKind,
  type Module
} from './modules';
import { holdUsed, shipStats, STOCK_FITTED, type Fitted, type Ship, type ShipResult } from './ship';

/**
 * Fitting: moving modules between the hull's slots and the hold. Allowed anywhere, outside a
 * battle; a core slot is never left empty (taking its module out refits the stock one), and a
 * stock module taken out is scrapped rather than stored.
 */

/** Keeps the damage taken when hull strength changes: the hull gains or loses the difference. */
function withHull(before: Ship, after: Ship): Ship {
  const delta = shipStats(after).maxHull - shipStats(before).maxHull;
  return { ...after, hull: Math.max(1, Math.min(shipStats(after).maxHull, before.hull + delta)) };
}

/** Refuses a ship whose hold no longer holds what it carries. */
function checkHold(ship: Ship): ShipResult {
  if (holdUsed(ship) > shipStats(ship).cargoCapacity) return fail('Not enough room in the hold.');
  return { ok: true, ship };
}

/** Puts a module taken out of a slot in the hold, unless it is stock (scrapped). */
const stash = (stored: Module[], module: Module | undefined): Module[] =>
  module && module.grade > 0 ? [...stored, module] : stored;

/**
 * Puts `module` (from outside the hold) in `slot`; the module there goes to the hold, or with
 * `keepOld` false is given up (scrapped or traded in by the caller).
 */
export function installModule(
  ship: Ship,
  module: Module,
  slot: SlotId,
  keepOld = true
): ShipResult {
  if (!slotsOf(ship.look.hull).includes(slot))
    return fail(`The ${HULLS[ship.look.hull].name} has no such slot.`);
  const kind = slotKindOf(slot);
  if (MODULES[module.type].slot !== kind)
    return fail(
      `${moduleName(module)} does not fit a ${SLOT_KIND_NAMES[kind].toLowerCase()} slot.`
    );
  const next: Ship = {
    ...ship,
    fitted: { ...ship.fitted, [slot]: module },
    stored: keepOld ? stash(ship.stored, ship.fitted[slot]) : ship.stored
  };
  return checkHold(withHull(ship, next));
}

/** Fits the stored module at `index` in `slot`; whatever was there goes to the hold. */
export function fitModule(ship: Ship, index: number, slot: SlotId): ShipResult {
  const module = ship.stored[index];
  if (!module) return fail('No such module in the hold.');
  return installModule(
    { ...ship, stored: ship.stored.filter((_, i) => i !== index) },
    module,
    slot
  );
}

/** Takes the module out of `slot` into the hold; a core slot gets its stock module back. */
export function unfitModule(ship: Ship, slot: SlotId): ShipResult {
  const module = ship.fitted[slot];
  if (!module) return fail('That slot is empty.');
  const kind = slotKindOf(slot);
  const fitted: Fitted = { ...ship.fitted };
  if (isCoreKind(kind)) {
    if (module.grade === 0) return fail('A core slot cannot be left empty.');
    fitted[slot] = STOCK_FITTED[kind as CoreKind];
  } else delete fitted[slot];
  return checkHold(withHull(ship, { ...ship, fitted, stored: stash(ship.stored, module) }));
}

/** Throws a stored module out of the airlock. */
export function jettison(ship: Ship, index: number): ShipResult {
  if (!ship.stored[index]) return fail('No such module in the hold.');
  return { ok: true, ship: { ...ship, stored: ship.stored.filter((_, i) => i !== index) } };
}

/**
 * The slot a new module would best go in: an empty compatible slot, else the compatible slot
 * holding the weakest module if the new one is better. Null if none.
 */
export function bestSlotFor(ship: Ship, module: Module): SlotId | null {
  const slots = slotsOf(ship.look.hull).filter(
    (slot) => slotKindOf(slot) === MODULES[module.type].slot
  );
  const empty = slots.find((slot) => !ship.fitted[slot]);
  if (empty) return empty;
  const weakest = slots.reduce<SlotId | null>(
    (best, slot) =>
      best === null || (ship.fitted[slot]?.grade ?? 0) < (ship.fitted[best]?.grade ?? 0)
        ? slot
        : best,
    null
  );
  if (weakest === null) return null;
  const there = ship.fitted[weakest]!;
  const upgrade = module.grade > there.grade || (module.type !== there.type && there.grade === 0);
  return upgrade ? weakest : null;
}

/**
 * Moves the ship onto another frame: modules in slots the new frame lacks go to the hold, and
 * the hull keeps its damage. Refused if the hold cannot take them.
 */
export function changeHull(ship: Ship, hull: HullId): ShipResult {
  const slots = slotsOf(hull);
  const fitted: Fitted = {};
  let stored = ship.stored;
  for (const [slot, module] of Object.entries(ship.fitted) as [SlotId, Module][]) {
    if (slots.includes(slot)) fitted[slot] = module;
    else stored = stash(stored, module);
  }
  const next = withHull(ship, { ...ship, fitted, stored, look: { ...ship.look, hull } });
  const checked = checkHold(next);
  if (!checked.ok) return fail('The hold has no room for the modules this hull cannot mount.');
  return checked;
}
