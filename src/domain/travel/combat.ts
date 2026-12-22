import type { Random } from '../../core/random';
import type { ShipLook } from '../ship/appearance';
import { freeCargo, PLATING_ABSORB, shipStats, type Ship } from '../ship/ship';
import { RESOURCES, type ResourceId, type Tier } from '../economy/resources';

/**
 * Space battles: a short turn-based duel. Each round the captain picks an action (micro loop):
 * fire builds charge, bracing restores shields and builds more, a full charge unleashes an
 * overcharged shot that pierces shields, and fleeing may end it early. The foe answers every
 * round. Winning pays a bounty and maybe loot (session loop); weapons, plating, engines and
 * sensors bought at shipyards decide how battles go (macro loop).
 */
export type BattleAction = 'fire' | 'brace' | 'overcharge' | 'flee';

export type FoeKind = 'pirates' | 'patrol';

export type Foe = {
  kind: FoeKind;
  name: string;
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  attack: number;
  look: ShipLook;
  /** A wanted captain fights to the end instead of fleeing. */
  fearless?: boolean;
};

/** What happened in one round, in order, for the UI to play back. */
export type BattleEvent =
  | { who: 'you' | 'foe'; kind: 'hit'; damage: number; shield: number; heavy: boolean }
  | { who: 'you' | 'foe'; kind: 'miss' }
  | { who: 'you'; kind: 'brace'; shield: number }
  | { who: 'you' | 'foe'; kind: 'flee'; ok: boolean };

export type BattleOutcome = 'won' | 'routed' | 'fled' | 'lost';

export type Battle = {
  foe: Foe;
  /** Your shield: full at the start of each battle. */
  shield: number;
  maxShield: number;
  /** Charge for an overcharged shot, 0 to `MAX_CHARGE`. */
  charge: number;
  round: number;
  /** Chance the next attempt to flee succeeds; each failure raises it. */
  escape: number;
  /** Credits a win pays. */
  bounty: number;
  /** The faction whose space it is (pirates) or whose patrol it is. */
  factionId: string;
  /** The last round's events, to animate. */
  events: BattleEvent[];
  /** Set once it is over; the dialog shows the result until dismissed. */
  outcome: BattleOutcome | null;
  /** What the win brought aboard, if anything. */
  loot: { resource: ResourceId; qty: number } | null;
  /** The bounty this fight would claim, if the foe is a wanted captain. */
  bountyId?: string;
  /** What the crew adds: attack, and dodge chance. Missing in battles saved before crews. */
  boost?: { attack: number; dodge: number };
};

export const MAX_CHARGE = 3;
/** An overcharged shot hits this many times harder, ignores shields and never misses. */
export const OVERCHARGE = 2.4;

/** Chance your shots land: better sensors aim better. */
export const aimAt = (sensors: number): number => Math.min(0.95, 0.8 + 0.03 * sensors);
/** Chance the foe's shots land: a better engine dodges. */
export const dodgeAt = (engine: number): number => 0.04 * engine;

const PIRATE_LOOKS: ShipLook[] = [
  { hull: 'wedge', paint: 'graphite', accent: 'crimson' },
  { hull: 'twin', paint: 'crimson', accent: 'graphite' },
  { hull: 'dart', paint: 'graphite', accent: 'amber' }
];
const PIRATE_NAMES = ['Red Talon', 'Void Jackal', 'Rust Widow', 'Grin Reaper', 'Black Comet'];

/** A foe for a system of range tier `tier`; patrols hit harder and never flee. */
export function makeFoe(
  random: Random,
  kind: FoeKind,
  tier: number,
  name?: string,
  menace = 1
): Foe {
  const k = (kind === 'patrol' ? 1.25 : 1) * menace;
  const maxHull = Math.round((50 + 40 * tier) * k * random.range(0.85, 1.15));
  const maxShield = Math.round((10 + 12 * tier) * k);
  return {
    kind,
    name: name ?? random.pick(PIRATE_NAMES),
    hull: maxHull,
    maxHull,
    shield: maxShield,
    maxShield,
    attack: Math.round((10 + 8 * tier) * k),
    fearless: menace > 1,
    look:
      kind === 'patrol'
        ? { hull: 'saucer', paint: 'frost', accent: 'teal' }
        : random.pick(PIRATE_LOOKS)
  };
}

export function startBattle(
  ship: Ship,
  foe: Foe,
  options: {
    bounty: number;
    escape: number;
    factionId: string;
    boost?: { attack: number; shield: number; dodge: number };
  }
): Battle {
  const maxShield = shipStats(ship).shield + (options.boost?.shield ?? 0);
  return {
    foe,
    shield: maxShield,
    maxShield,
    charge: 0,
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

/** Applies damage to shields first, then to the hull; plating softens what reaches your hull. */
function strike(
  shield: number,
  hull: number,
  damage: number,
  pierce: boolean,
  plating: number
): { shield: number; hull: number; absorbed: number; dealt: number } {
  const absorbed = pierce ? 0 : Math.min(shield, damage);
  const through = Math.max(0, Math.round((damage - absorbed) * (1 - PLATING_ABSORB * plating)));
  return { shield: shield - absorbed, hull: Math.max(0, hull - through), absorbed, dealt: through };
}

/**
 * Plays one round: your action, then the foe's answer. Returns the new battle and ship; the
 * ship's hull may reach 0, which the caller turns into a rescue. A won battle carries its loot.
 */
export function battleRound(
  battle: Battle,
  ship: Ship,
  action: BattleAction,
  random: Random
): { battle: Battle; ship: Ship } {
  if (battle.outcome) return { battle, ship };
  if (action === 'overcharge' && battle.charge < MAX_CHARGE) return { battle, ship };
  const events: BattleEvent[] = [];
  const foe = { ...battle.foe };
  let { shield, charge, escape } = battle;
  let hull = ship.hull;
  let outcome: BattleOutcome | null = null;
  let incoming = 1;

  if (action === 'flee') {
    const ok = random.chance(escape);
    events.push({ who: 'you', kind: 'flee', ok });
    if (ok) outcome = 'fled';
    else escape = Math.min(0.95, escape + 0.15);
  } else if (action === 'brace') {
    const restored = Math.min(battle.maxShield - shield, Math.round(battle.maxShield * 0.35));
    shield += restored;
    charge = Math.min(MAX_CHARGE, charge + 2);
    incoming = 0.5;
    events.push({ who: 'you', kind: 'brace', shield: restored });
  } else {
    const heavy = action === 'overcharge';
    if (heavy || random.chance(aimAt(ship.parts.sensors))) {
      const damage = Math.round(
        (shipStats(ship).attack + (battle.boost?.attack ?? 0)) *
          random.range(0.85, 1.15) *
          (heavy ? OVERCHARGE : 1)
      );
      const hit = strike(foe.shield, foe.hull, damage, heavy, 0);
      foe.shield = hit.shield;
      foe.hull = hit.hull;
      events.push({ who: 'you', kind: 'hit', damage: hit.dealt, shield: hit.absorbed, heavy });
      charge = heavy ? 0 : Math.min(MAX_CHARGE, charge + 1);
    } else {
      events.push({ who: 'you', kind: 'miss' });
    }
    if (foe.hull <= 0) outcome = 'won';
  }

  if (!outcome) {
    // The foe answers: pirates on their last legs may cut and run.
    if (
      foe.kind === 'pirates' &&
      !foe.fearless &&
      foe.hull < foe.maxHull * 0.3 &&
      random.chance(0.3)
    ) {
      events.push({ who: 'foe', kind: 'flee', ok: true });
      outcome = 'routed';
    } else if (random.chance(0.78 - dodgeAt(ship.parts.engine) - (battle.boost?.dodge ?? 0))) {
      const damage = Math.round(foe.attack * random.range(0.8, 1.2) * incoming);
      const hit = strike(shield, hull, damage, false, ship.parts.hull);
      shield = hit.shield;
      hull = hit.hull;
      events.push({
        who: 'foe',
        kind: 'hit',
        damage: hit.dealt,
        shield: hit.absorbed,
        heavy: false
      });
      if (hull <= 0) outcome = 'lost';
    } else {
      events.push({ who: 'foe', kind: 'miss' });
    }
  }

  let next: Ship = { ...ship, hull };
  let loot: Battle['loot'] = null;
  if (outcome === 'won' && foe.kind === 'pirates' && random.chance(0.6)) {
    const tier = random.int(1, shipStats(ship).maxGasTier) as Tier;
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
      loot = { resource, qty };
    }
  }

  return {
    battle: {
      ...battle,
      foe,
      shield,
      charge,
      escape,
      round: battle.round + 1,
      events,
      outcome,
      loot
    },
    ship: next
  };
}

/** What winning paid, in words, for the result screen. */
export const lootLabel = (loot: NonNullable<Battle['loot']>): string =>
  `${loot.qty} ${RESOURCES[loot.resource].name}`;
