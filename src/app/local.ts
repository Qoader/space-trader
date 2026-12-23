import { roundTo } from '../core/math';
import { catalogue, type ModuleOffer } from '../domain/ship/shipyard';
import type { DoctrineId } from '../domain/ship/doctrines';
import type { Civilization } from '../domain/economy/civilizations';
import { crewBonus } from '../domain/crew/crew';
import {
  BLACK_MARKET_BONUS,
  factionOf,
  isIndependent,
  type Faction
} from '../domain/politics/factions';
import { territoryOf } from '../domain/politics/territory';
import { reputationWith, standingFor } from '../domain/politics/reputation';
import { currentSystem, type GameState } from './state';

/**
 * What the system the ship is in means for the captain: whose territory and settlements these
 * are, the standing with them, what sales pay here, and what the local shipyards build.
 */

/** How a power builds its warships: by its ethos; pirates and independents build raiders. */
export const doctrineOf = (faction: Faction | null): DoctrineId =>
  faction === null
    ? 'raider'
    : (
        { militarist: 'ironclad', mercantile: 'convoy', scholarly: 'arc', zealot: 'lance' } as const
      )[faction.ethos];

/** The doctrine of the current system's shipyards and patrols. */
export const localDoctrine = (state: GameState): DoctrineId => doctrineOf(localFaction(state));

/**
 * The modules the shipyard on `planetId` sells, at the price the captain's standing with the
 * local faction gets.
 */
export function modulesForSale(
  state: GameState,
  planetId: string,
  civ: Civilization
): ModuleOffer[] {
  if (!civ.hasShipyard) return [];
  const discount = localStanding(state)?.discount ?? 0;
  return catalogue(state.galaxy.seed, planetId, civ.techLevel, localDoctrine(state)).map(
    (offer) => ({ ...offer, price: roundTo(offer.price * (1 - discount), 10) })
  );
}

/** The faction the current system's settlements answer to, or null if empty or independent. */
export const localFaction = (state: GameState): Faction | null =>
  factionOf(state.galaxy, currentSystem(state));

/** The faction whose territory the ship is in, inhabited system or not; null in lawless space. */
export const localTerritory = (state: GameState): Faction | null =>
  territoryOf(state.galaxy, currentSystem(state));

/** The captain's standing with the local faction, or null in an empty system. */
export function localStanding(state: GameState) {
  const faction = localFaction(state);
  return faction ? standingFor(reputationWith(state.reputation, faction.id)) : null;
}

/**
 * What sales here pay on top of the market price: the standing with the local faction, an
 * independent world's black market, and the crew.
 */
export const saleBonusFor = (state: GameState): number =>
  (localStanding(state)?.saleBonus ?? 0) +
  (isIndependent(state.galaxy, currentSystem(state)) ? BLACK_MARKET_BONUS : 0) +
  crewBonus(state.crew).saleBonus;
