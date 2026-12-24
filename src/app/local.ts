import { roundTo } from '../core/math';
import { catalogue, type ModuleOffer } from '../domain/ship/shipyard';
import type { Module } from '../domain/ship/modules';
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
import {
  HOSTILE_BELOW,
  reputationWith,
  standingFor,
  VENGEFUL_BELOW,
  type Reputation
} from '../domain/politics/reputation';
import { trafficIn, type TrafficOwner, type Vessel } from '../domain/travel/traffic';
import type { Galaxy } from '../domain/world/galaxy';
import type { StarSystem } from '../domain/world/system';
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
 * The modules the shipyard on `planetId` sells on this visit, at the price the captain's standing
 * with the local faction gets: one of each, so what the captain bought this visit is gone.
 */
export function modulesForSale(
  state: GameState,
  planetId: string,
  civ: Civilization
): ModuleOffer[] {
  if (!civ.hasShipyard) return [];
  const discount = localStanding(state)?.discount ?? 0;
  const sold = state.soldOut[planetId] ?? [];
  return catalogue(state.galaxy.seed, planetId, civ.techLevel, localDoctrine(state), state.jumps)
    .filter((offer) => !sold.includes(moduleKey(offer.module)))
    .map((offer) => ({ ...offer, price: roundTo(offer.price * (1 - discount), 10) }));
}

/** Names a module on a shipyard's list: a list holds one module of each type. */
export const moduleKey = (module: Module): string => `${module.type}:${module.grade}`;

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

/**
 * Who flies through `system`: its power's merchants where it has settlements (a few couriers in
 * its empty systems), independent traders at independent worlds, nobody in lawless empty space.
 */
export function trafficOwner(
  galaxy: Galaxy,
  system: StarSystem,
  reputation: Reputation
): TrafficOwner {
  const faction = factionOf(galaxy, system) ?? territoryOf(galaxy, system);
  if (faction) {
    const settled = factionOf(galaxy, system) !== null;
    // An independent world inside a power's territory trades on its own.
    if (!settled && isIndependent(galaxy, system)) return { kind: 'independent' };
    return {
      kind: 'faction',
      id: faction.id,
      name: faction.name,
      doctrine: doctrineOf(faction),
      settled,
      mood: moodOf(reputationWith(reputation, faction.id))
    };
  }
  return isIndependent(galaxy, system) ? { kind: 'independent' } : { kind: 'none' };
}

/** How a power's merchants feel about the captain, from the standing with it. */
const moodOf = (reputation: number) =>
  reputation <= VENGEFUL_BELOW ? 'vengeful' : reputation < HOSTILE_BELOW ? 'hostile' : 'calm';

/** The merchant ships crossing `system` on arrival number `jumps`, as the captain stands. */
export const trafficHere = (
  galaxy: Galaxy,
  system: StarSystem,
  jumps: number,
  reputation: Reputation
): Vessel[] => trafficIn(galaxy.seed, system, jumps, trafficOwner(galaxy, system, reputation));
