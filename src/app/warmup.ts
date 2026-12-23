import { claimOf, hasClaim, nearbyFactions } from '../domain/politics/factions';
import { localTerritory } from './local';
import { type GameState } from './state';

/**
 * Works out, one per call, the claims of the powers around the ship's territory, so a sale's
 * spillover or a skirmish never stalls on them later (a cold claim takes ~100 ms). The frame loop
 * calls it every frame; it stops working once they are all known, until the ship moves on.
 */
export function createPoliticsWarmer(state: GameState): () => void {
  let warmedFor = '';
  return () => {
    if (warmedFor === state.systemId) return;
    const territory = localTerritory(state);
    const cold = territory
      ? nearbyFactions(state.galaxy, territory).find((f) => !hasClaim(state.galaxy, f))
      : undefined;
    if (cold) claimOf(state.galaxy, cold);
    else warmedFor = state.systemId;
  };
}
