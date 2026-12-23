import { DAMAGE_INFO, type DamageType, type Module } from './modules';
import { SHIELDS, WEAPONS } from './armaments';

/**
 * What each module type does at its grade: the per-grade formulas `shipStats` adds up, and the
 * short facts shipyard cards show.
 */

/** Short labels of what a module does at its grade, for cards and tooltips. */
export function moduleFacts({ type, grade: g }: Module): string[] {
  const weapon = WEAPONS[type];
  if (weapon) {
    const facts = [
      `${weapon.damage(g)} ${DAMAGE_INFO[weapon.type].name.toLowerCase()}`,
      `${Math.round(weapon.accuracy * 100)}% aim`
    ];
    if (weapon.cooldown) facts.push(`fires every ${weapon.cooldown + 1} rounds`);
    if (weapon.pierce) facts.push(weapon.pierce >= 1 ? 'ignores armour' : 'pierces armour');
    if (weapon.jam) facts.push(`${Math.round(weapon.jam(g) * 100)}% jam`);
    return facts;
  }
  const shield = SHIELDS[type];
  if (shield) {
    const best = (Object.keys(shield.taken) as DamageType[]).filter((t) => shield.taken[t] < 0.9);
    return [
      `${shield.capacity(g)} shield`,
      `+${shield.regen(g)}/round`,
      best.length === 4
        ? 'resists all'
        : `resists ${best.map((t) => DAMAGE_INFO[t].name.toLowerCase()).join(', ')}`
    ];
  }
  switch (type) {
    case 'drive':
      return [`${jumpRangeAt(g)} ly jump`, `+${pct(DRIVE_DODGE * g)} dodge`];
    case 'plating':
      return [`+${PLATING_HULL * g} hull`, `${pct(ARMOUR_PER_GRADE * g)} armour`];
    case 'hold':
      return [`${holdCapacityAt(g)} cargo`];
    case 'tank':
      return [`gas up to T${Math.max(1, g)}`];
    case 'scanner':
      return [
        `${sensorRangeAt(g)} ly sensors`,
        `+${pct(SCANNER_AIM * g)} aim`,
        INTEL_LABELS[g] ?? ''
      ];
    case 'pointDefense':
      return [`${pct(interceptAt(g))} intercept`];
    case 'ecm':
      return [`−${pct(ecmAt(g))} enemy aim`];
    case 'drones':
      return [`+${dronesAt(g)} hull/round`, `+${droneJumpRepairAt(g)} hull/jump`];
    case 'targeting':
      return [`+${pct(targetingAimAt(g))} aim`, `${pct(critAt(g))} crit`];
    case 'capacitor':
      return [`starts with ${startChargeAt(g)}⚡`, `+${pct(overchargeAt(g))} overcharge`];
    case 'afterburner':
      return [`+${pct(afterburnerDodgeAt(g))} dodge`, `+${pct(afterburnerEscapeAt(g))} escape`];
    case 'cargoPod':
      return [`+${podCapacityAt(g)} cargo`];
    default:
      return [];
  }
}

const pct = (p: number) => `${Math.round(p * 100)}%`;

/** Jump range, in light years, of a drive of `grade`. The galaxy's range tiers follow it. */
export const jumpRangeAt = (grade: number): number => 22 + grade * 8;
/**
 * Sensor range, in light years, of a radar of `grade`: always beyond the jump range of a drive of
 * the same grade, so every system in jump range of a visited system is scanned.
 */
export const sensorRangeAt = (grade: number): number => 25 + grade * 10;
export const holdCapacityAt = (grade: number): number => 20 + grade * 15;
export const podCapacityAt = (grade: number): number => 10 + grade * 5;
export const PLATING_HULL = 50;
/** Share of each hit armour absorbs per grade of plating. */
export const ARMOUR_PER_GRADE = 0.07;
export const DRIVE_DODGE = 0.025;
export const DRIVE_ESCAPE = 0.08;
export const SCANNER_AIM = 0.02;
export const interceptAt = (g: number) => 0.3 + 0.07 * g;
export const ecmAt = (g: number) => 0.04 + 0.02 * g;
export const dronesAt = (g: number) => 2 + 2 * g;
export const critAt = (g: number) => 0.05 + 0.03 * g;
export const droneJumpRepairAt = (g: number) => 2 * g;
export const targetingAimAt = (g: number) => 0.03 + 0.015 * g;
/** Charge a capacitor bank starts a fight with. */
export const startChargeAt = (g: number) => (g >= 3 ? 2 : 1);
export const overchargeAt = (g: number) => 0.12 * g;
export const afterburnerDodgeAt = (g: number) => 0.03 + 0.015 * g;
export const afterburnerEscapeAt = (g: number) => 0.1 + 0.04 * g;

/** What the radar reads off an enemy ship, by grade. */
export const INTEL_LABELS = [
  'sees hulls only',
  'reads weapons',
  'reads full loadout',
  'reads enemy intent',
  'reads intent, called shots',
  'reads intent, called shots'
];
