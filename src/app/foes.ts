import { createRandom, hashSeed } from '../core/random';
import { makeFoe, type Foe } from '../domain/travel/foes';
import type { Vessel } from '../domain/travel/traffic';
import { findFaction } from '../domain/politics/factions';
import { doctrineOf } from './local';
import { currentSystem, type GameState } from './state';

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
        tier,
        doctrineOf(findFaction(state.galaxy, encounter.factionId)),
        `${encounter.factionName} patrol`
      );
    case 'reprisal':
      // Hunters come in heavier than a patrol, a grade above the region, and never run.
      return makeFoe(
        random,
        'patrol',
        tier,
        doctrineOf(findFaction(state.galaxy, encounter.factionId)),
        `${encounter.factionName} hunters`,
        1.3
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
 * so the ship drawn in the system view, the scan and the battle all match.
 */
export function vesselFoe(state: GameState, vessel: Vessel): Foe {
  const random = createRandom(hashSeed(state.galaxy.seed, 'vessel', vessel.id));
  const foe = makeFoe(
    random,
    'merchant',
    currentSystem(state).tier,
    vessel.doctrine,
    vessel.name,
    (vessel.kind === 'courier' ? 0.8 : 1) * (vessel.escorted ? ESCORT_MENACE : 1)
  );
  return vessel.cargo ? { ...foe, hold: { resource: vessel.cargo, qty: vessel.qty } } : foe;
}
