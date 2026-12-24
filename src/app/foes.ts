import { createRandom, hashSeed } from '../core/random';
import { heavierReward, makeFoe, type Foe } from '../domain/travel/foes';
import type { Encounter } from '../domain/travel/encounters';
import type { Vessel } from '../domain/travel/traffic';
import { findFaction } from '../domain/politics/factions';
import { hostilityGrade, reputationWith } from '../domain/politics/reputation';
import { MAX_GRADE } from '../domain/ship/modules';
import { doctrineOf } from './local';
import { currentSystem, type GameState } from './state';

/**
 * Tiers a ship of `factionId`, met in its own space, is built above the region's: more the more
 * the power hates the captain, up to the highest grade. Pirates, hunters and independents: none.
 */
export function hostileGrades(state: GameState, factionId: string | null): number {
  if (!factionId) return 0;
  const tier = currentSystem(state).tier;
  const grades = hostilityGrade(reputationWith(state.reputation, factionId));
  return Math.max(0, Math.min(MAX_GRADE, tier + grades) - tier);
}

/**
 * Tiers the current encounter's foe is built above the region's: a power's warships and
 * merchants, met in its space, by how much it hates the captain. Rewards for beating it follow.
 */
export function encounterGrades(state: GameState): number {
  const encounter = state.encounter;
  switch (encounter?.kind) {
    case 'patrol':
    case 'reprisal':
      return hostileGrades(state, encounter.factionId);
    case 'vessel':
      return hostileGrades(state, encounter.vessel.factionId);
    default:
      return 0;
  }
}

/**
 * `encounter` as it meets the captain now: a power's hunters offer a bounty that follows the
 * grade they are built to, set as they turn up, so the dialog shows what beating them pays.
 */
export function withHostileBounty(state: GameState, encounter: Encounter): Encounter;
export function withHostileBounty(state: GameState, encounter: Encounter | null): Encounter | null;
export function withHostileBounty(state: GameState, encounter: Encounter | null) {
  if (encounter?.kind !== 'reprisal') return encounter;
  const grades = hostileGrades(state, encounter.factionId);
  if (!grades) return encounter;
  return { ...encounter, bounty: heavierReward(encounter.bounty, grades) };
}

/**
 * The foe the current encounter would bring to a fight, if it can come to one: fixed by the
 * galaxy's seed and the jump, so the radar's scan before the fight shows the ship fought.
 */
export function encounterFoe(state: GameState): Foe | null {
  const encounter = state.encounter;
  if (!encounter) return null;
  const random = createRandom(hashSeed(state.galaxy.seed, 'foe', state.jumps));
  const tier = currentSystem(state).tier;
  switch (encounter.kind) {
    case 'pirates':
      return makeFoe(random, 'pirates', tier, 'raider');
    case 'patrol':
      return makeFoe(
        random,
        'patrol',
        tier + encounterGrades(state),
        doctrineOf(findFaction(state.galaxy, encounter.factionId)),
        `${encounter.factionName} patrol`
      );
    case 'reprisal':
      // Hunters come in heavier than a patrol and never run; how much heavier, the grudge says.
      return makeFoe(
        random,
        'patrol',
        tier + encounterGrades(state),
        doctrineOf(findFaction(state.galaxy, encounter.factionId)),
        `${encounter.factionName} hunters`,
        1.3,
        0
      );
    case 'hunter':
      // A hunter flies whatever wins: a raider's frame a grade above the region, to the end.
      return makeFoe(random, 'hunter', tier, 'raider', encounter.name, 1.2);
    case 'skirmish':
      return makeFoe(
        random,
        'patrol',
        tier,
        doctrineOf(findFaction(state.galaxy, encounter.enemyId)),
        `${encounter.enemyName} raider`
      );
    case 'vessel':
      return vesselFoe(state, encounter.vessel);
    case 'wanted': {
      const bounty = state.bounties.find((b) => b.id === encounter.bountyId);
      return bounty
        ? makeFoe(random, 'pirates', tier, 'raider', bounty.target, bounty.menace)
        : null;
    }
    default:
      return null;
  }
}

/** An escort makes a merchant fight like a warship a grade above the region, to the end. */
const ESCORT_MENACE = 1.5;

/**
 * The ship a merchant vessel crossing the current system would fight as: built from its own id,
 * so the ship drawn in the system view, the scan and the battle all match, and heavier the more
 * its power hates the captain (it flies only in its power's space).
 */
export function vesselFoe(state: GameState, vessel: Vessel): Foe {
  const random = createRandom(hashSeed(state.galaxy.seed, 'vessel', vessel.id));
  const foe = makeFoe(
    random,
    'merchant',
    currentSystem(state).tier + hostileGrades(state, vessel.factionId),
    vessel.doctrine,
    vessel.name,
    (vessel.kind === 'courier' ? 0.8 : 1) * (vessel.escorted ? ESCORT_MENACE : 1)
  );
  return vessel.cargo ? { ...foe, hold: { resource: vessel.cargo, qty: vessel.qty } } : foe;
}
