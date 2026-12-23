import type { Random } from '../../core/random';
import type { ShipLook } from '../ship/appearance';
import { buildFor, type DoctrineId } from '../ship/doctrines';
import { HULLS, type SlotId } from '../ship/hulls';
import { MAX_GRADE, type DamageType, type Module, type ModuleType } from '../ship/modules';
import {
  freeCargo,
  loadoutStats,
  shipStats,
  type Fitted,
  type Mount,
  type Ship,
  type ShipStats
} from '../ship/ship';
import type { ResourceId, Tier } from '../economy/resources';
import { MODULE_BULK, moduleValue } from '../ship/modules';

/**
 * Space battles: a short turn-based duel between two loadouts. Each round the captain picks an
 * action: a volley from every ready weapon (builds charge), bracing (halves the next hits,
 * restores shields, builds more charge), an overcharged volley once fully charged (pierces
 * shields, never misses), a called shot at an enemy subsystem (with a targeting computer or a
 * grade-4 radar), or fleeing. The foe answers every round with the action its intent named,
 * which a grade-3 radar reads in advance.
 *
 * Weapons deal damage of a type: energy melts shields, kinetic slugs punch through armour but
 * fly straight past nimble ships, missiles home in but point defence shoots them down, ion
 * strips shields and jams guns. Shields are tuned against some types; armour absorbs a share of
 * what reaches the hull.
 */
export type BattleAction = 'fire' | 'brace' | 'overcharge' | 'flee' | 'target' | 'board';

/** What a called shot can knock out for `DISABLE_ROUNDS` rounds. */
export const SUBSYSTEMS = ['weapons', 'shields', 'engine'] as const;
export type Subsystem = (typeof SUBSYSTEMS)[number];

export type FoeKind = 'pirates' | 'patrol';

/** What the foe means to do next round. */
export type Intent = 'fire' | 'brace' | 'overcharge';

export type Foe = {
  kind: FoeKind;
  name: string;
  /** The doctrine its ship was built to. */
  doctrine: DoctrineId;
  look: ShipLook;
  fitted: Fitted;
  hull: number;
  maxHull: number;
  /** Multiplies every shot: keeps foes of every build in step with their system's tier. */
  power: number;
  /** Multiplies its shield capacity likewise. */
  shieldScale: number;
  /** A wanted captain fights to the end instead of fleeing. */
  fearless?: boolean;
};

/** One side's state in a fight, beyond the hull. */
export type Side = {
  shield: number;
  maxShield: number;
  /** Charge for an overcharged volley, 0 to `MAX_CHARGE`. */
  charge: number;
  /** Rounds each weapon must still rest. */
  cooldowns: Partial<Record<SlotId, number>>;
  /** Turns its weapons are jammed: it cannot fire on them. */
  jammed: number;
  /** Rounds each subsystem stays knocked out by a called shot. */
  disabled: Partial<Record<Subsystem, number>>;
  /** Halves incoming hits this round. */
  bracing: boolean;
};

/** What happened in one round, in order, for the UI to play back. */
export type BattleEvent =
  | {
      who: 'you' | 'foe';
      kind: 'hit';
      weapon: ModuleType;
      damageType: DamageType;
      damage: number;
      shield: number;
      heavy: boolean;
      crit: boolean;
    }
  | { who: 'you' | 'foe'; kind: 'miss'; weapon: ModuleType }
  | { who: 'you' | 'foe'; kind: 'intercepted'; weapon: ModuleType }
  | { who: 'you' | 'foe'; kind: 'brace'; shield: number }
  | { who: 'you' | 'foe'; kind: 'flee'; ok: boolean }
  | { who: 'you'; kind: 'board'; ok: boolean }
  | { who: 'you' | 'foe'; kind: 'jammed' }
  | { who: 'you' | 'foe'; kind: 'jam' }
  | { who: 'you' | 'foe'; kind: 'disable'; subsystem: Subsystem }
  | { who: 'you' | 'foe'; kind: 'repair'; hull: number }
  | { who: 'you' | 'foe'; kind: 'idle' };

export type BattleOutcome = 'won' | 'routed' | 'fled' | 'lost';

export type Loot = {
  resource: ResourceId | null;
  qty: number;
  /** A module salvaged from the wreck into the hold. */
  module?: Module;
};

export type Battle = {
  foe: Foe;
  you: Side;
  them: Side;
  /** What the foe will do next round. */
  intent: Intent;
  round: number;
  /** Chance the next attempt to flee succeeds; each failure raises it. */
  escape: number;
  /** Credits a win pays. */
  bounty: number;
  /** The faction whose space it is (pirates) or whose patrol it is. */
  factionId: string | null;
  /** In a border skirmish, the faction fought for: a win raises its standing. */
  allyId?: string;
  /** The last round's events, to animate. */
  events: BattleEvent[];
  /** Set once it is over; the dialog shows the result until dismissed. */
  outcome: BattleOutcome | null;
  /** What the win brought aboard, if anything. */
  loot: Loot | null;
  /** Won by boarding: the prize crew takes the best module aboard, and the bounty pays more. */
  boarded?: boolean;
  /** The bounty this fight would claim, if the foe is a wanted captain. */
  bountyId?: string;
  /** What the crew adds: attack per volley, and dodge chance. */
  boost: { attack: number; dodge: number };
};

export const MAX_CHARGE = 3;
/** An overcharged volley hits this many times harder, ignores shields and never misses. */
export const OVERCHARGE = 2.2;
export const CRIT = 1.6;
/** Rounds a called shot knocks a subsystem out. */
export const DISABLE_ROUNDS = 2;
/** A called shot aims this much worse and hits this much softer. */
const CALLED_AIM = 0.15;
const CALLED_DAMAGE = 0.7;

/** A boarded prize pays this much more bounty. */
export const BOARDING_BONUS = 1.5;
/** A repelled boarding party leaves you open: the foe's answer hits this much harder. */
const REPELLED = 1.25;

/**
 * Whether the foe can be boarded: its engine knocked out by a called shot, or its hull below a
 * quarter.
 */
export const canBoard = (battle: Battle): boolean =>
  !battle.outcome &&
  (!!battle.them.disabled.engine || battle.foe.hull <= battle.foe.maxHull * 0.25);

/** Chance a boarding party takes the ship: better the more battered and disarmed it is. */
export function boardingChance(battle: Battle): number {
  const worn = 1 - battle.foe.hull / battle.foe.maxHull;
  return Math.min(
    0.9,
    0.3 + 0.35 * worn + (battle.them.disabled.weapons || battle.them.jammed ? 0.2 : 0)
  );
}

const PIRATE_NAMES = ['Red Talon', 'Void Jackal', 'Rust Widow', 'Grin Reaper', 'Black Comet'];

/**
 * The credits a finished battle pays: the bounty for a win (more for a boarded prize), half of it
 * when the foe was routed, nothing otherwise.
 */
export function battlePayout(battle: Battle): number {
  if (battle.outcome === 'won')
    return Math.round(battle.bounty * (battle.boarded ? BOARDING_BONUS : 1));
  return battle.outcome === 'routed' ? Math.round(battle.bounty / 2) : 0;
}

/** A foe's stats: its loadout's, with its shield scaled. */
export function foeStats(foe: Foe): ShipStats {
  const stats = loadoutStats({ hull: foe.look.hull, fitted: foe.fitted });
  return { ...stats, shield: Math.round(stats.shield * foe.shieldScale), maxHull: foe.maxHull };
}

/**
 * A foe for a system of range tier `tier`, built to `doctrine`. Its build decides how it fights;
 * its strength is scaled to the tier (patrols and wanted captains hit harder).
 */
export function makeFoe(
  random: Random,
  kind: FoeKind,
  tier: number,
  doctrine: DoctrineId,
  name?: string,
  menace = 1
): Foe {
  const k = (kind === 'patrol' ? 1.25 : 1) * menace;
  const grade = Math.min(MAX_GRADE, tier + (menace > 1 ? 1 : 0));
  const build = buildFor(doctrine, grade, random);
  const stats = loadoutStats(build);
  const armour = build.fitted.armour?.grade ?? 0;
  const maxHull = Math.round(
    (50 + 40 * tier) *
      k *
      (HULLS[build.hull].hull / 115) *
      (1 + 0.15 * armour) *
      random.range(0.85, 1.15)
  );
  // A full volley lands near the tier's norm, a little more for more guns.
  const norm = (10 + 8 * tier) * k * (1 + 0.15 * (stats.weapons.length - 1));
  return {
    kind,
    name: name ?? random.pick(PIRATE_NAMES),
    doctrine,
    look: build.look,
    fitted: build.fitted,
    hull: maxHull,
    maxHull,
    power: stats.attack > 0 ? norm / stats.attack : 1,
    shieldScale: 0.8 * k,
    fearless: menace > 1
  };
}

const newSide = (stats: ShipStats, bonusShield = 0): Side => ({
  shield: stats.shield + bonusShield,
  maxShield: stats.shield + bonusShield,
  charge: Math.min(MAX_CHARGE, stats.startCharge),
  cooldowns: {},
  jammed: 0,
  disabled: {},
  bracing: false
});

export function startBattle(
  ship: Ship,
  foe: Foe,
  options: {
    bounty: number;
    escape: number;
    factionId: string | null;
    boost?: { attack: number; shield: number; dodge: number };
  }
): Battle {
  const mine = shipStats(ship);
  const theirs = foeStats(foe);
  const them = newSide(theirs);
  return {
    foe,
    you: newSide(mine, mine.shield > 0 ? (options.boost?.shield ?? 0) : 0),
    them,
    intent: 'fire',
    round: 0,
    escape: options.escape,
    bounty: options.bounty,
    factionId: options.factionId,
    events: [],
    outcome: null,
    loot: null,
    boost: { attack: options.boost?.attack ?? 0, dodge: options.boost?.dodge ?? 0 }
  };
}

/** Chance a weapon's shot lands on a defender. */
export function hitChance(
  spec: Mount['spec'],
  attacker: ShipStats,
  defender: ShipStats,
  defenderSide: Side,
  extraDodge = 0
): number {
  const dodge = defenderSide.disabled.engine ? 0 : defender.dodge + extraDodge;
  return Math.max(
    0.1,
    Math.min(0.97, spec.accuracy + attacker.aim - dodge * spec.evasion - defender.ecm)
  );
}

/**
 * How one shot of `raw` damage lands: drained from shields at the weapon's and the shield's
 * rates, the rest through armour onto the hull.
 */
export function landShot(
  raw: number,
  spec: Mount['spec'],
  defender: ShipStats,
  shield: number,
  pierceShields: boolean
): { shield: number; absorbed: number; hull: number } {
  let rest = raw;
  let absorbed = 0;
  if (!pierceShields && shield > 0) {
    const rate = spec.vsShield * defender.shieldTaken[spec.type];
    const drain = raw * rate;
    if (drain <= shield) return { shield: shield - drain, absorbed: drain, hull: 0 };
    absorbed = shield;
    rest = raw * (1 - shield / drain);
    shield = 0;
  }
  const armour = defender.armour * (1 - spec.pierce);
  return { shield, absorbed, hull: rest * spec.vsHull * (1 - armour) };
}

type Fighter = {
  who: 'you' | 'foe';
  stats: ShipStats;
  side: Side;
  hull: number;
  power: number;
  bonusAttack: number;
  extraDodge: number;
};

/** A volley from every ready weapon of `a` at `d`. Mutates the fighters' copies. */
function volley(
  a: Fighter,
  d: Fighter,
  random: Random,
  mode: 'fire' | 'overcharge' | Subsystem,
  events: BattleEvent[]
): boolean {
  const heavy = mode === 'overcharge';
  const called = mode !== 'fire' && mode !== 'overcharge' ? mode : null;
  let landed = false;
  let disabled = false;
  const ready = a.stats.weapons.filter((m) => !(a.side.cooldowns[m.slot] ?? 0));
  const share = ready.length ? a.bonusAttack / ready.length : 0;
  for (const mount of ready) {
    const { spec } = mount;
    if (spec.cooldown) a.side.cooldowns[mount.slot] = spec.cooldown + 1;
    const chance =
      hitChance(spec, a.stats, d.stats, d.side, d.extraDodge) - (called ? CALLED_AIM : 0);
    if (!heavy && !random.chance(chance)) {
      events.push({ who: a.who, kind: 'miss', weapon: mount.module.type });
      continue;
    }
    if (spec.interceptable && !heavy && d.stats.intercept > 0 && random.chance(d.stats.intercept)) {
      events.push({ who: a.who, kind: 'intercepted', weapon: mount.module.type });
      continue;
    }
    const crit = random.chance(a.stats.crit);
    const raw =
      (mount.damage * a.power + share) *
      random.range(0.85, 1.15) *
      (heavy ? OVERCHARGE + a.stats.overcharge : 1) *
      (crit ? CRIT : 1) *
      (called ? CALLED_DAMAGE : 1) *
      (d.side.bracing ? 0.5 : 1);
    const pierce = heavy || !!d.side.disabled.shields;
    const shot = landShot(raw, spec, d.stats, d.side.shield, pierce);
    d.side.shield = shot.shield;
    const damage = Math.round(shot.hull);
    d.hull = Math.max(0, d.hull - damage);
    landed = true;
    events.push({
      who: a.who,
      kind: 'hit',
      weapon: mount.module.type,
      damageType: spec.type,
      damage,
      shield: Math.round(shot.absorbed),
      heavy,
      crit
    });
    if (spec.jam && !d.side.jammed && random.chance(spec.jam(mount.module.grade))) {
      d.side.jammed = 1;
      events.push({ who: a.who, kind: 'jam' });
    }
    if (called && !disabled) {
      disabled = true;
      d.side.disabled = { ...d.side.disabled, [called]: DISABLE_ROUNDS };
      if (called === 'shields') d.side.shield = 0;
      events.push({ who: a.who, kind: 'disable', subsystem: called });
    }
    if (d.hull <= 0) break;
  }
  if (ready.length === 0) events.push({ who: a.who, kind: 'idle' });
  return landed;
}

/** Bracing: half damage this round, shields partly restored, two charge. */
function brace(f: Fighter, events: BattleEvent[]) {
  const restored = f.side.disabled.shields
    ? 0
    : Math.min(f.side.maxShield - f.side.shield, Math.round(f.side.maxShield * 0.35));
  f.side.shield += restored;
  f.side.charge = Math.min(MAX_CHARGE, f.side.charge + 2);
  f.side.bracing = true;
  events.push({ who: f.who, kind: 'brace', shield: restored });
}

/** A side acts with weapons: jammed or disabled guns lose the turn. */
function attack(
  a: Fighter,
  d: Fighter,
  random: Random,
  mode: 'fire' | 'overcharge' | Subsystem,
  events: BattleEvent[]
) {
  if (a.side.jammed || a.side.disabled.weapons) {
    events.push({ who: a.who, kind: 'jammed' });
    return;
  }
  const landed = volley(a, d, random, mode, events);
  if (mode === 'overcharge') a.side.charge = 0;
  else if (landed) a.side.charge = Math.min(MAX_CHARGE, a.side.charge + 1);
}

/** End of a round: shields recover, drones patch, cooldowns and knock-outs wear off. */
function settle(f: Fighter, events: BattleEvent[]) {
  if (!f.side.disabled.shields)
    f.side.shield = Math.min(f.side.maxShield, f.side.shield + f.stats.shieldRegen);
  if (f.stats.repair > 0 && f.hull > 0) {
    const patched = Math.min(f.stats.maxHull - f.hull, f.stats.repair);
    if (patched > 0) {
      f.hull += patched;
      events.push({ who: f.who, kind: 'repair', hull: patched });
    }
  }
  const tick = <K extends string>(record: Partial<Record<K, number>>) =>
    Object.fromEntries(
      Object.entries(record)
        .map(([k, v]) => [k, (v as number) - 1] as const)
        .filter(([, v]) => v > 0)
    ) as Partial<Record<K, number>>;
  f.side.cooldowns = tick(f.side.cooldowns);
  f.side.disabled = tick(f.side.disabled);
  f.side.bracing = false;
}

/** What the foe will do next: overcharge when charged, brace when its shield runs low. */
function nextIntent(f: Fighter, random: Random): Intent {
  if (f.side.charge >= MAX_CHARGE) return 'overcharge';
  if (f.side.maxShield > 0 && f.side.shield < f.side.maxShield * 0.3 && random.chance(0.4))
    return 'brace';
  return 'fire';
}

/**
 * Plays one round: a foe that means to brace does so first, then your action, then the foe's
 * answer. Returns the new battle and ship; the ship's hull may reach 0, which the caller turns
 * into a rescue. A won battle carries its loot.
 */
export function battleRound(
  battle: Battle,
  ship: Ship,
  action: BattleAction,
  random: Random,
  target: Subsystem = 'weapons'
): { battle: Battle; ship: Ship } {
  if (battle.outcome) return { battle, ship };
  const mine = shipStats(ship);
  if (action === 'overcharge' && battle.you.charge < MAX_CHARGE) return { battle, ship };
  if (action === 'target' && !mine.calledShots) return { battle, ship };
  const copy = (side: Side): Side => ({
    ...side,
    cooldowns: { ...side.cooldowns },
    disabled: { ...side.disabled }
  });
  const you: Fighter = {
    who: 'you',
    stats: mine,
    side: copy(battle.you),
    hull: ship.hull,
    power: 1,
    bonusAttack: battle.boost.attack,
    extraDodge: battle.boost.dodge
  };
  const foe = battle.foe;
  const them: Fighter = {
    who: 'foe',
    stats: foeStats(foe),
    side: copy(battle.them),
    hull: foe.hull,
    power: foe.power,
    bonusAttack: 0,
    extraDodge: 0
  };
  const events: BattleEvent[] = [];
  let { escape } = battle;
  let outcome: BattleOutcome | null = null;

  if (battle.intent === 'brace') brace(them, events);

  if (action === 'board' && !canBoard(battle)) return { battle, ship };
  let repelled = false;
  if (action === 'board') {
    const ok = random.chance(boardingChance(battle));
    events.push({ who: 'you', kind: 'board', ok });
    if (ok) outcome = 'won';
    else repelled = true;
  } else if (action === 'flee') {
    const ok = !you.side.disabled.engine && random.chance(escape);
    events.push({ who: 'you', kind: 'flee', ok });
    if (ok) outcome = 'fled';
    else escape = Math.min(0.95, escape + 0.15);
  } else if (action === 'brace') {
    brace(you, events);
  } else {
    attack(you, them, random, action === 'target' ? target : action, events);
    if (them.hull <= 0) outcome = 'won';
  }
  // A jam lasts one turn of the jammed side, whatever it did with it.
  you.side.jammed = 0;

  if (!outcome) {
    // The foe answers: pirates on their last legs may cut and run.
    if (
      foe.kind === 'pirates' &&
      !foe.fearless &&
      !them.side.disabled.engine &&
      them.hull < foe.maxHull * 0.3 &&
      random.chance(0.3)
    ) {
      events.push({ who: 'foe', kind: 'flee', ok: true });
      outcome = 'routed';
    } else if (battle.intent !== 'brace') {
      const mode =
        battle.intent === 'overcharge' && them.side.charge >= MAX_CHARGE ? 'overcharge' : 'fire';
      const power = them.power;
      if (repelled) them.power *= REPELLED;
      attack(them, you, random, mode, events);
      them.power = power;
      them.side.jammed = 0;
      if (you.hull <= 0) outcome = 'lost';
    }
  }

  if (!outcome) {
    settle(you, events);
    settle(them, events);
  }

  let next: Ship = { ...ship, hull: you.hull };
  const boarded = action === 'board' && outcome === 'won';
  const loot = outcome === 'won' ? lootOf(foe, next, random, boarded) : null;
  if (loot) next = loot.ship;

  return {
    battle: {
      ...battle,
      foe: { ...foe, hull: them.hull },
      you: you.side,
      them: them.side,
      intent: outcome ? battle.intent : nextIntent(them, random),
      escape,
      round: battle.round + 1,
      events,
      outcome,
      loot: loot?.loot ?? null,
      ...(boarded ? { boarded } : {})
    },
    ship: next
  };
}

/** A won fight's spoils: pirates often carry gas, and any wreck may leave a module intact. */
function lootOf(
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

/** Rough damage per round one loadout deals another, after aim, cooldowns and armour. */
function pressure(attacker: ShipStats, power: number, defender: ShipStats): number {
  const side = newSide(defender);
  return attacker.weapons.reduce((sum, { spec, damage }) => {
    const chance = hitChance(spec, attacker, defender, side);
    const hull = spec.vsHull * (1 - defender.armour * (1 - spec.pierce));
    const shield = defender.shield > 0 ? spec.vsShield / defender.shieldTaken[spec.type] : hull;
    return sum + (damage * power * chance * (hull + shield)) / 2 / (spec.cooldown + 1);
  }, 0);
}

export type Verdict = 'favourable' | 'even' | 'risky' | 'deadly';

/**
 * How a fight against `foe` should go: rounds each side needs to wear the other down, and a
 * verdict. The radar's scan before the fight shows it.
 */
export function matchup(ship: Ship, foe: Foe): { verdict: Verdict; yours: number; theirs: number } {
  const mine = shipStats(ship);
  const theirs = foeStats(foe);
  const yours = (foe.hull + theirs.shield) / Math.max(1, pressure(mine, 1, theirs));
  const them = (ship.hull + mine.shield) / Math.max(1, pressure(theirs, foe.power, mine));
  const ratio = them / yours;
  // Thresholds measured by playing thousands of fights: the rough estimate above flatters the
  // captain, so a fight is only even when it seems to favour them about twofold.
  const verdict: Verdict =
    ratio >= 3.5 ? 'favourable' : ratio >= 1.5 ? 'even' : ratio >= 1 ? 'risky' : 'deadly';
  return { verdict, yours: Math.ceil(yours), theirs: Math.ceil(them) };
}
