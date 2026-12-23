import { cargoUsed as gasUsed, type Cargo, type ResourceId } from '../economy/resources';
import type { Result } from '../../core/result';
import { DEFAULT_LOOK, type HullId, type ShipLook } from './appearance';
import { HULLS, slotKindOf, slotsOf, type SlotId } from './hulls';
import {
  ARMOUR_PER_GRADE,
  critAt,
  DRIVE_DODGE,
  DRIVE_ESCAPE,
  afterburnerDodgeAt,
  afterburnerEscapeAt,
  droneJumpRepairAt,
  dronesAt,
  overchargeAt,
  startChargeAt,
  targetingAimAt,
  ecmAt,
  holdCapacityAt,
  interceptAt,
  jumpRangeAt,
  PLATING_HULL,
  podCapacityAt,
  SCANNER_AIM,
  sensorRangeAt
} from './moduleStats';
import { DAMAGE_TYPES, MODULE_BULK, type CoreKind, type DamageType, type Module } from './modules';
import { SHIELDS, WEAPONS, type WeaponSpec } from './armaments';

export { MAX_GRADE } from './modules';
export { jumpRangeAt, sensorRangeAt } from './moduleStats';
export type { SlotId } from './hulls';

/** The modules fitted in a hull's slots; core slots always hold one. */
export type Fitted = Partial<Record<SlotId, Module>>;

/** What a ship is built from: a frame and the modules in its slots. Foes have one too. */
export type Loadout = { hull: HullId; fitted: Fitted };

export type Ship = {
  credits: number;
  hull: number;
  cargo: Cargo;
  /** Average price paid per unit of each resource held. */
  paid: Partial<Record<ResourceId, number>>;
  /** The module in each slot of the hull. */
  fitted: Fitted;
  /** Spare modules in the hold: each takes `MODULE_BULK` cargo units. */
  stored: Module[];
  /** Hull shape and paint; the hull shape also decides the slots. */
  look: ShipLook;
};

/** A transaction or jump returns a new ship or a reason it was refused; ships are never mutated. */
export type ShipResult = Result<{ ship: Ship }>;

/** A weapon fitted in a slot, with its spec and the damage of one shot. */
export type Mount = { slot: SlotId; module: Module; spec: WeaponSpec; damage: number };

export type ShipStats = {
  maxHull: number;
  cargoCapacity: number;
  /** Maximum interstellar jump, in light years. */
  jumpRange: number;
  /** Highest gas tier the ship can carry: a grade-N tank carries tier N. */
  maxGasTier: number;
  /** Light years around each visited system in which the galaxy map shows systems. */
  sensorRange: number;
  /** Damage of a full volley of every weapon, before luck, shields and armour. */
  attack: number;
  /** Shield strength at the start of a battle. */
  shield: number;
  /** Shield restored at the end of each battle round. */
  shieldRegen: number;
  /** Shield drained per point of each damage type (1 without a tuned shield). */
  shieldTaken: Record<DamageType, number>;
  /** Share of each hull hit armour absorbs. */
  armour: number;
  /** Chance an aimed shot misses this ship. */
  dodge: number;
  /** Added to the chance its own shots land. */
  aim: number;
  /** Added to the chance of fleeing a battle. */
  escape: number;
  /** What its radar reads off an enemy: the radar's grade. */
  intel: number;
  weapons: Mount[];
  /** Chance each incoming missile salvo is shot down. */
  intercept: number;
  /** Taken off the enemy's aim. */
  ecm: number;
  /** Hull patched each battle round. */
  repair: number;
  /** Hull patched after every jump. */
  jumpRepair: number;
  crit: number;
  /** Charge at the start of a battle. */
  startCharge: number;
  /** Overcharged volleys hit this much harder. */
  overcharge: number;
  /** Called shots at enemy subsystems: a targeting computer or a grade-4 radar. */
  calledShots: boolean;
};

const gradeIn = (fitted: Fitted, slot: CoreKind): number => fitted[slot]?.grade ?? 0;

/** The grade of the module in a core slot (0 for stock). */
export const coreGrade = (ship: { fitted: Fitted }, slot: CoreKind): number =>
  gradeIn(ship.fitted, slot);

/** Everything a loadout's frame and modules add up to. */
export function loadoutStats({ hull, fitted }: Loadout): ShipStats {
  const frame = HULLS[hull];
  const engine = gradeIn(fitted, 'engine');
  const armour = gradeIn(fitted, 'armour');
  const sensors = gradeIn(fitted, 'sensors');
  const stats: ShipStats = {
    maxHull: frame.hull + PLATING_HULL * armour,
    cargoCapacity: holdCapacityAt(gradeIn(fitted, 'cargo')) + frame.cargo,
    jumpRange: jumpRangeAt(engine),
    maxGasTier: Math.max(1, gradeIn(fitted, 'containment')),
    sensorRange: sensorRangeAt(sensors),
    attack: 0,
    shield: 0,
    shieldRegen: 0,
    shieldTaken: { energy: 1, kinetic: 1, explosive: 1, ion: 1 },
    armour: ARMOUR_PER_GRADE * armour,
    dodge: frame.dodge + DRIVE_DODGE * engine,
    aim: SCANNER_AIM * sensors,
    escape: DRIVE_ESCAPE * engine,
    intel: sensors,
    weapons: [],
    intercept: 0,
    ecm: 0,
    repair: 0,
    jumpRepair: 0,
    crit: 0,
    startCharge: 0,
    overcharge: 0,
    calledShots: sensors >= 4
  };
  let shields = 0;
  let missed = 1;
  for (const slot of slotsOf(hull)) {
    const module = fitted[slot];
    if (!module) continue;
    const g = module.grade;
    const weapon = WEAPONS[module.type];
    if (weapon && slotKindOf(slot) === 'weapon') {
      const damage = weapon.damage(g);
      stats.weapons.push({ slot, module, spec: weapon, damage });
      stats.attack += damage;
      continue;
    }
    const shield = SHIELDS[module.type];
    if (shield && slotKindOf(slot) === 'shield') {
      shields++;
      stats.shield += shield.capacity(g);
      stats.shieldRegen += shield.regen(g);
      for (const type of DAMAGE_TYPES)
        stats.shieldTaken[type] = Math.min(
          shields === 1 ? Infinity : stats.shieldTaken[type],
          shield.taken[type]
        );
      continue;
    }
    switch (module.type) {
      case 'pointDefense':
        missed *= 1 - interceptAt(g);
        break;
      case 'ecm':
        stats.ecm += ecmAt(g);
        break;
      case 'drones':
        stats.repair += dronesAt(g);
        stats.jumpRepair += droneJumpRepairAt(g);
        break;
      case 'targeting':
        stats.aim += targetingAimAt(g);
        stats.crit += critAt(g);
        stats.calledShots = true;
        break;
      case 'capacitor':
        stats.startCharge = Math.max(stats.startCharge, startChargeAt(g));
        stats.overcharge += overchargeAt(g);
        break;
      case 'afterburner':
        stats.dodge += afterburnerDodgeAt(g);
        stats.escape += afterburnerEscapeAt(g);
        break;
      case 'cargoPod':
        stats.cargoCapacity += podCapacityAt(g);
        break;
    }
  }
  stats.intercept = 1 - missed;
  stats.dodge = Math.min(0.6, stats.dodge);
  return stats;
}

export const shipStats = (ship: Ship): ShipStats =>
  loadoutStats({ hull: ship.look.hull, fitted: ship.fitted });

/** The stock modules of a new ship: every core slot at grade 0 and a stock blaster. */
export const STOCK_FITTED: Fitted = {
  engine: { type: 'drive', grade: 0 },
  armour: { type: 'plating', grade: 0 },
  cargo: { type: 'hold', grade: 0 },
  containment: { type: 'tank', grade: 0 },
  sensors: { type: 'scanner', grade: 0 },
  weapon1: { type: 'laser', grade: 0 }
};

export function createShip(): Ship {
  const ship: Ship = {
    credits: 1000,
    hull: 0,
    cargo: {},
    paid: {},
    fitted: STOCK_FITTED,
    stored: [],
    look: DEFAULT_LOOK
  };
  return { ...ship, hull: shipStats(ship).maxHull };
}

/** Cargo units in use: gas, and spare modules in the hold. */
export const holdUsed = (ship: Pick<Ship, 'cargo' | 'stored'>): number =>
  gasUsed(ship.cargo) + ship.stored.length * MODULE_BULK;

export const freeCargo = (ship: Ship): number => shipStats(ship).cargoCapacity - holdUsed(ship);
export const cargoOf = (ship: Ship, resource: ResourceId): number => ship.cargo[resource] ?? 0;

/**
 * Loads `qty` units of gas that cost `cost` in all (nothing for salvage, loot or an outpost's
 * output), keeping the average price paid per unit: free gas pulls it down. Checks nothing.
 */
export function loadGas(ship: Ship, resource: ResourceId, qty: number, cost = 0): Ship {
  const held = cargoOf(ship, resource);
  const paid = ((ship.paid[resource] ?? 0) * held + cost) / (held + qty);
  return {
    ...ship,
    cargo: { ...ship.cargo, [resource]: held + qty },
    paid: { ...ship.paid, [resource]: paid }
  };
}

/** Lines comparing two ships' stats where they differ, e.g. "Jump range 22 → 30 ly". */
export function statChanges(before: ShipStats, after: ShipStats): string[] {
  const lines: string[] = [];
  const pct = (p: number) => `${Math.round(p * 1000) / 10}%`.replace('.0%', '%');
  const row = (
    label: string,
    a: number,
    b: number,
    show: (n: number) => string = String,
    unit = ''
  ) => {
    if (show(a) !== show(b)) lines.push(`${label} ${show(a)} → ${show(b)}${unit}`);
  };
  row('Jump range', before.jumpRange, after.jumpRange, String, ' ly');
  row('Hull', before.maxHull, after.maxHull);
  row('Cargo', before.cargoCapacity, after.cargoCapacity);
  row('Gas tier', before.maxGasTier, after.maxGasTier, (n) => `T${n}`);
  row('Sensors', before.sensorRange, after.sensorRange, String, ' ly');
  row('Attack', before.attack, after.attack);
  row('Shield', before.shield, after.shield);
  row('Armour', before.armour, after.armour, pct);
  row('Dodge', before.dodge, after.dodge, pct);
  row('Aim', before.aim, after.aim, (n) => `+${pct(n)}`);
  row('Intercept', before.intercept, after.intercept, pct);
  row('Repair', before.repair, after.repair, String, '/round');
  row('ECM', before.ecm, after.ecm, pct);
  row('Escape', before.escape, after.escape, (n) => `+${pct(n)}`);
  row('Crit', before.crit, after.crit, pct);
  row('Start charge', before.startCharge, after.startCharge, String, '⚡');
  row('Overcharge', before.overcharge, after.overcharge, (n) => `+${pct(n)}`);
  if (!before.calledShots && after.calledShots) lines.push('Called shots');
  return lines;
}
