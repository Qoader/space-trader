import { createRandom, hashSeed } from '../core/random';
import { makeFoe, type Foe } from '../domain/travel/foes';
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
    case 'skirmish':
      return makeFoe(
        random,
        'patrol',
        tier,
        doctrineOf(findFaction(state.galaxy, encounter.enemyId)),
        `${encounter.enemyName} raider`
      );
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
