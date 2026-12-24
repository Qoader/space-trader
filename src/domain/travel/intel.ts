import { slotKindOf, slotsOf, type SlotId } from '../ship/hulls';
import type { Module, SlotKind } from '../ship/modules';
import type { WeaponSpec } from '../ship/armaments';
import type { ShipStats } from '../ship/ship';
import { hitChance, newSide } from './combat';
import { foeStats, type Foe } from './foes';
import { shipStats, type Ship } from '../ship/ship';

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
  return target.shield > 0 && shieldLeft > 0 ? shieldEdge(spec, target) : hullEdge(spec, target);
}

/** How well a weapon wears down the target's armoured hull, 1 being plain. */
const hullEdge = (spec: WeaponSpec, target: ShipStats): number =>
  spec.vsHull * (1 - target.armour * (1 - spec.pierce));

/** How well a weapon drains the target's shields, 1 being plain. */
const shieldEdge = (spec: WeaponSpec, target: ShipStats): number =>
  spec.vsShield / target.shieldTaken[spec.type];

/** Rough damage per round one loadout deals another, after aim, cooldowns and armour. */
function pressure(attacker: ShipStats, power: number, defender: ShipStats): number {
  const side = newSide(defender);
  return attacker.weapons.reduce((sum, { spec, damage }) => {
    const chance = hitChance(spec, attacker, defender, side);
    const hull = hullEdge(spec, defender);
    const shield = defender.shield > 0 ? shieldEdge(spec, defender) : hull;
    return sum + (damage * power * chance * (hull + shield)) / 2 / (spec.cooldown + 1);
  }, 0);
}

export type Verdict = 'favourable' | 'even' | 'risky' | 'deadly';

/**
 * How a fight against `foe` should go: rounds each side needs to wear the other down, and a
 * verdict. The radar's scan before the fight shows it.
 */
export function matchup(
  ship: Ship,
  foe: Foe
): { verdict: Verdict; yours: number; theirs: number; ratio: number } {
  const mine = shipStats(ship);
  const theirs = foeStats(foe);
  const yours = (foe.hull + theirs.shield) / Math.max(1, pressure(mine, 1, theirs));
  const them = (ship.hull + mine.shield) / Math.max(1, pressure(theirs, foe.power, mine));
  const ratio = them / yours;
  // Thresholds measured by playing thousands of fights: the rough estimate above flatters the
  // captain, so a fight is only even when it seems to favour them about twofold.
  const verdict: Verdict =
    ratio >= 3.5 ? 'favourable' : ratio >= 1.5 ? 'even' : ratio >= 1 ? 'risky' : 'deadly';
  return { verdict, yours: Math.ceil(yours), theirs: Math.ceil(them), ratio };
}

/** Share of its purse a merchant hands over to a captain it dares not fight. */
export const EXTORTION_SHARE = 0.6;

/**
 * Chance a merchant hands over `EXTORTION_SHARE` of its purse when the captain demands it rather
 * than fight: none against a ship it could beat, rising the more the captain outguns it (by the
 * same estimate as `matchup`), never certain.
 */
export function yieldChance(ship: Ship, foe: Foe): number {
  const { ratio } = matchup(ship, foe);
  return Math.max(0, Math.min(0.85, (ratio - 1) / 5));
}
