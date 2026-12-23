import { slotKindOf, slotsOf, type SlotId } from '../ship/hulls';
import type { Module, SlotKind, WeaponSpec } from '../ship/modules';
import type { ShipStats } from '../ship/ship';
import type { Foe } from './combat';

/**
 * What the captain can read of a fight before shooting: the foe's modules, as far as the radar
 * reaches, and how well each weapon suits the target.
 */

/** A slot of the foe's hull as the radar reads it: `known` once the radar reaches its kind. */
export type ScannedSlot = {
  slot: SlotId;
  kind: SlotKind;
  module: Module | undefined;
  known: boolean;
};

/** Whether a radar of `intel` reads a slot of `kind`: weapons at 1, the full loadout at 2. */
export const reads = (intel: number, kind: SlotKind): boolean =>
  kind === 'weapon' ? intel >= 1 : intel >= 2;

/** The foe's fighting slots (not cargo or containment), each read or not by a radar of `intel`. */
export const radarRead = (foe: Foe, intel: number): ScannedSlot[] =>
  slotsOf(foe.look.hull)
    .map((slot) => ({ slot, kind: slotKindOf(slot), module: foe.fitted[slot] }))
    .filter((s) => s.kind !== 'cargo' && s.kind !== 'containment')
    .map((s) => ({ ...s, known: reads(intel, s.kind) }));

/**
 * How much better than plain a weapon does against the target: against its shields while they
 * stand (`shieldLeft` > 0), else against its armoured hull. Above 1 it suits the target.
 */
export function weaponEdge(spec: WeaponSpec, target: ShipStats, shieldLeft: number): number {
  if (target.shield > 0 && shieldLeft > 0) return spec.vsShield / target.shieldTaken[spec.type];
  return spec.vsHull * (1 - target.armour * (1 - spec.pierce));
}
