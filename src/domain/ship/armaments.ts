import type { DamageType, ModuleType } from './modules';

/** Weapons and shields: what each type does per shot, and what each shield holds and stops. */

/** A weapon's character: what it does per shot, against what. */
export type WeaponSpec = {
  type: DamageType;
  /** Damage of one shot at grade `g`, before luck. */
  damage: (g: number) => number;
  /** Chance to hit a target that does not dodge. */
  accuracy: number;
  /** How much the target's dodge counts against it: missiles home in, slugs fly straight. */
  evasion: number;
  /** Damage multiplier against shields, and against the hull. */
  vsShield: number;
  vsHull: number;
  /** Share of the target's armour it ignores. */
  pierce: number;
  /** Rounds it must rest after firing. */
  cooldown: number;
  /** Chance a hit jams the target's weapons for its next round. */
  jam?: (g: number) => number;
  /** Point defence may shoot it down. */
  interceptable?: boolean;
};

export const WEAPONS: Partial<Record<ModuleType, WeaponSpec>> = {
  laser: {
    type: 'energy',
    damage: (g) => 11 + 8 * g,
    accuracy: 0.9,
    evasion: 1,
    vsShield: 1.4,
    vsHull: 0.8,
    pierce: 0,
    cooldown: 0
  },
  railgun: {
    type: 'kinetic',
    damage: (g) => 13 + 10 * g,
    accuracy: 0.82,
    evasion: 1.6,
    vsShield: 0.55,
    vsHull: 1.35,
    pierce: 0.5,
    cooldown: 0
  },
  missiles: {
    type: 'explosive',
    damage: (g) => 26 + 20 * g,
    accuracy: 0.95,
    evasion: 0.35,
    vsShield: 0.8,
    vsHull: 1.25,
    pierce: 0,
    cooldown: 1,
    interceptable: true
  },
  ion: {
    type: 'ion',
    damage: (g) => 9 + 6 * g,
    accuracy: 0.9,
    evasion: 1,
    vsShield: 2.2,
    vsHull: 0.3,
    pierce: 0,
    cooldown: 0,
    jam: (g) => 0.25 + 0.05 * g
  },
  plasma: {
    type: 'energy',
    damage: (g) => 16 + 11 * g,
    accuracy: 0.85,
    evasion: 1.1,
    vsShield: 1,
    vsHull: 1.15,
    pierce: 1,
    cooldown: 0
  }
};

/** A shield's character: how much it holds, how fast it recovers, what it stops best. */
export type ShieldSpec = {
  capacity: (g: number) => number;
  regen: (g: number) => number;
  /** Shield drained per point of each damage type: below 1 it is tuned against that type. */
  taken: Record<DamageType, number>;
};

export const SHIELDS: Partial<Record<ModuleType, ShieldSpec>> = {
  prism: {
    capacity: (g) => 14 + 12 * g,
    regen: (g) => 2 + g,
    taken: { energy: 0.55, ion: 0.6, kinetic: 1.2, explosive: 1 }
  },
  deflector: {
    capacity: (g) => 16 + 12 * g,
    regen: (g) => 2 + g,
    taken: { energy: 1.2, ion: 1.1, kinetic: 0.55, explosive: 0.65 }
  },
  phase: {
    capacity: (g) => 10 + 10 * g,
    regen: (g) => 5 + 2 * g,
    taken: { energy: 0.8, ion: 0.8, kinetic: 0.8, explosive: 0.8 }
  }
};
