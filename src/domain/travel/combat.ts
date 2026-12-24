import type { Random } from '../../core/random';
import type { SlotId } from '../ship/hulls';
import type { DamageType, ModuleType } from '../ship/modules';
import { shipStats, type Mount, type Ship, type ShipStats } from '../ship/ship';
import { foeStats, type Foe } from './foes';
import { lootOf, type Loot } from './loot';
import type { Encounter } from './encounters';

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

/** What the foe means to do next round. */
export type Intent = 'fire' | 'brace' | 'overcharge';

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
  /** A privateer's raid: the share of the plunder its commissioning power pays on top. */
  prize?: number;
  /** What turns up once the fight is over: the warships a raid drew. */
  response?: Encounter;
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

/**
 * When a foe may run: below this share of its hull, with this chance each round. Patrols never
 * run; merchants, who carry no stake in the fight but their lives, break first.
 */
const RUN_AT: Partial<Record<Foe['kind'], { hull: number; chance: number }>> = {
  pirates: { hull: 0.3, chance: 0.3 },
  merchant: { hull: 0.5, chance: 0.35 }
};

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

/**
 * The credits a finished battle pays: the bounty for a win (more for a boarded prize), half of it
 * when the foe was routed, nothing otherwise.
 */
export function battlePayout(battle: Battle): number {
  if (battle.outcome === 'won')
    return Math.round(battle.bounty * (battle.boarded ? BOARDING_BONUS : 1));
  return battle.outcome === 'routed' ? Math.round(battle.bounty / 2) : 0;
}

/** What a privateer's commissioning power pays on top of a finished raid's plunder. */
export const battlePrize = (battle: Battle): number =>
  Math.round(battlePayout(battle) * (battle.prize ?? 0));

/** A side as it enters a fight: shields full, charge from its capacitors. */
export const newSide = (stats: ShipStats, bonusShield = 0): Side => ({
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

/** A side's weapons that are not reloading: the ones its next volley fires. */
export const readyWeapons = (stats: ShipStats, side: Side): Mount[] =>
  stats.weapons.filter((m) => !(side.cooldowns[m.slot] ?? 0));

/** Whether a side's guns are jammed or knocked out: any volley loses the turn. */
export const weaponsOffline = (side: Side): boolean => side.jammed > 0 || !!side.disabled.weapons;

/** Whether a side can open fire this round: guns online and at least one weapon ready. */
export const canFire = (stats: ShipStats, side: Side): boolean =>
  !weaponsOffline(side) && readyWeapons(stats, side).length > 0;

/**
 * The plain attack of the volley a side would fire now: the ready weapons' damage at its power,
 * plus the bonus (shared out among them), before aim, rolls and multipliers. Null while its guns
 * are jammed or knocked out; 0 while every weapon reloads.
 */
export function readyAttack(
  stats: ShipStats,
  side: Side,
  bonusAttack = 0,
  power = 1
): number | null {
  if (weaponsOffline(side)) return null;
  const ready = readyWeapons(stats, side);
  if (!ready.length) return 0;
  return ready.reduce((sum, m) => sum + m.damage * power, 0) + bonusAttack;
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
  const ready = readyWeapons(a.stats, a.side);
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
  if (weaponsOffline(a.side)) {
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

/**
 * What the foe will do next: brace while every weapon reloads (a volley would fire nothing and
 * an overcharge would waste its charge), overcharge when charged, brace when its shield runs low.
 */
function nextIntent(f: Fighter, random: Random): Intent {
  if (f.stats.weapons.length > 0 && readyWeapons(f.stats, f.side).length === 0) return 'brace';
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
  // A volley needs a ready weapon: with every gun reloading there is nothing to fire.
  const firing = action === 'fire' || action === 'overcharge' || action === 'target';
  if (firing && readyWeapons(mine, battle.you).length === 0) return { battle, ship };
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
    // The foe answers: pirates on their last legs may cut and run, merchants sooner.
    const nerve = RUN_AT[foe.kind];
    if (
      nerve &&
      !foe.fearless &&
      !them.side.disabled.engine &&
      them.hull < foe.maxHull * nerve.hull &&
      random.chance(nerve.chance)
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
