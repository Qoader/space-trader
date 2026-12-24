import type { Random } from '../../core/random';
import { fail, type Result } from '../../core/result';
import { RESOURCES } from '../economy/resources';
import { freeCargo, loadGas, shipStats, type Ship } from '../ship/ship';
import type { Encounter, EncounterChoice } from './encounters';

/**
 * How an encounter plays out once the captain chooses: tolls and fines paid (or not), salvage,
 * hazards to the hull, and the rescue when the hull gives out. Fights are not played here: the
 * choices that mean one are refused (see `combat.ts`).
 */

/** What a rescue costs when the hull gives out: this share of the credits. */
export const RESCUE_FEE = 0.25;
/** The hull a rescue patches the ship up to, as a share of its maximum. */
export const RESCUE_HULL = 0.3;

/** How an encounter ended, for the UI to tell. */
export type Outcome = {
  ship: Ship;
  tone: 'good' | 'bad' | 'neutral';
  title: string;
  detail: string;
  /** True when the hull gave out and the ship had to be rescued. */
  rescued: boolean;
};

/** A ship whose hull gave out, towed to safety: it pays a share of its credits and loses its cargo. */
export function rescue(ship: Ship): Ship {
  const fee = Math.round(ship.credits * RESCUE_FEE);
  return {
    ...ship,
    hull: Math.round(shipStats(ship).maxHull * RESCUE_HULL),
    credits: ship.credits - fee,
    cargo: {},
    paid: {}
  };
}

/**
 * What a captain who cannot pay a fine or a toll hands over instead: every credit and the cargo.
 * Never more than a fight would risk, but never cheaper than paying: emptying the purse before a
 * jump saves nothing.
 */
const stripped = (ship: Ship): Ship => ({ ...ship, credits: 0, cargo: {}, paid: {} });

/** Applies hull damage; at zero the ship is towed to safety for a fee, losing its cargo. */
function damage(ship: Ship, amount: number): { ship: Ship; rescued: boolean } {
  const hull = ship.hull - amount;
  if (hull > 0) return { ship: { ...ship, hull }, rescued: false };
  return { ship: rescue(ship), rescued: true };
}

/** Damage after armour: each grade of hull plating absorbs a share. */
export const plated = (ship: Ship, damage: number): number =>
  Math.max(1, Math.round(damage * (1 - shipStats(ship).armour)));

export const RESCUE_DETAIL = `Hull breached! A tug hauled you in: cargo lost, ${RESCUE_FEE * 100}% of your credits paid.`;

/** An outcome with no harm to the hull. */
const told = (
  ship: Ship,
  tone: Outcome['tone'],
  title: string,
  detail: string
): Result<Outcome> => ({ ok: true, ship, tone, title, detail, rescued: false });

/** A blow to the hull of `hit` (after plating): told as `detail`, or as a rescue if it gave out. */
function struck(ship: Ship, hit: number, title: string, detail: string): Result<Outcome> {
  const after = damage(ship, hit);
  return {
    ok: true,
    ship: after.ship,
    tone: 'bad',
    title,
    detail: after.rescued ? RESCUE_DETAIL : detail,
    rescued: after.rescued
  };
}

/**
 * Handing over `amount` credits: paid in full, or, short of it, every credit and the cargo.
 * `paid` and `short` are the outcome's title and detail either way.
 */
function hand(
  ship: Ship,
  amount: number,
  paid: [string, string],
  short: [string, string]
): Result<Outcome> {
  return ship.credits < amount
    ? told(stripped(ship), 'bad', ...short)
    : told({ ...ship, credits: ship.credits - amount }, 'neutral', ...paid);
}

/** Plays out the captain's choice. `random` decides risks; pass a seeded stream. */
export function resolveEncounter(
  encounter: Encounter,
  choice: EncounterChoice,
  ship: Ship,
  random: Random
): Result<Outcome> {
  switch (encounter.kind) {
    case 'reprisal':
      // The run itself is rolled by the caller: a failed one is a fight.
      if (choice === 'accept') return fail('Facing hunters means a fight.');
      return told(
        ship,
        'neutral',
        'Outran them',
        `The ${encounter.factionName} hunters lost you in the outer system.`
      );
    case 'hunter':
      if (choice === 'accept') return fail('Facing a hunter means a fight.');
      return told(ship, 'neutral', 'Outran them', `${encounter.name} lost your trail.`);
    case 'vessel':
      if (choice === 'accept') return fail('Attacking a ship means a fight.');
      return told(ship, 'neutral', 'Let them pass', `The ${encounter.vessel.name} flies on.`);
    case 'wanted':
      return fail(choice === 'accept' ? 'Hunting a bounty means a fight.' : 'Let them go.');
    case 'skirmish':
      if (choice === 'accept') return fail('Joining a skirmish means a fight.');
      return told(
        ship,
        'neutral',
        'Slipped away',
        `You left the ${encounter.allyName} and the ${encounter.enemyName} to their war.`
      );
    case 'patrol': {
      if (choice === 'refuse') return fail('Refusing a patrol means a fight.');
      const { fine, factionName } = encounter;
      return hand(
        ship,
        fine,
        ['Fine paid', `The ${factionName} patrol took ${fine} cr and logged your compliance.`],
        [
          'Hold impounded',
          `Short of the ${fine} cr fine, the ${factionName} patrol took every credit and your cargo.`
        ]
      );
    }
    case 'pirates': {
      if (choice === 'refuse') return fail('Refusing pirates means a fight.');
      const { demand } = encounter;
      return hand(
        ship,
        demand,
        ['Paid off the pirates', `They took ${demand} cr and let you pass.`],
        [
          'Stripped by pirates',
          `Short of the ${demand} cr they asked, they took every credit and your cargo.`
        ]
      );
    }
    case 'derelict': {
      if (choice === 'refuse')
        return told(ship, 'neutral', 'Left the derelict', 'Some wrecks are best left alone.');
      const qty = Math.min(encounter.qty, freeCargo(ship));
      const name = RESOURCES[encounter.resource].name;
      const next = qty > 0 ? loadGas(ship, encounter.resource, qty) : ship;
      if (random.chance(encounter.risk)) {
        const hit = plated(next, random.int(8, 20));
        const salvaged = qty > 0 ? `Salvaged ${qty} ${name}, but` : 'Nothing salvaged, and';
        return struck(next, hit, 'The reactor blew', `${salvaged} the blast cost ${hit} hull.`);
      }
      return qty > 0
        ? told(next, 'good', 'Salvage recovered', `${qty} ${name} hauled aboard for free.`)
        : told(next, 'neutral', 'Hold full', 'No room aboard for the salvage.');
    }
    case 'storm': {
      const hit = plated(ship, encounter.damage);
      return struck(ship, hit, 'Ion storm', `Lightning arced across the hull: ${hit} damage.`);
    }
    case 'beacon': {
      if (choice === 'refuse')
        return told(ship, 'neutral', 'Beacon ignored', 'You fly on. The signal fades behind you.');
      if (random.chance(encounter.risk)) {
        const hit = plated(ship, random.int(15, 30));
        return struck(
          ship,
          hit,
          'It was a trap',
          `Raiders hid behind the beacon: ${hit} hull damage.`
        );
      }
      return told(
        { ...ship, credits: ship.credits + encounter.reward },
        'good',
        'Crew rescued',
        `The grateful crew paid ${encounter.reward} cr.`
      );
    }
  }
}
