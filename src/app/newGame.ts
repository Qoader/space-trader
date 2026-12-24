import { orbitPose } from '../domain/travel/flight';
import { startingPlanet, findSystem, type Galaxy } from '../domain/world/galaxy';
import { findPlanet, type StarSystem } from '../domain/world/system';
import { marketAt, restockSystem } from '../domain/trade/market';
import { createShip } from '../domain/ship/ship';
import type { SavedGame } from './save';
import { newCareer } from '../domain/career/career';
import { cachesFor } from '../domain/travel/caches';
import type { GameState } from './state';
import { territoryOf } from '../domain/politics/territory';
import { HOME_REPUTATION } from '../domain/politics/reputation';
import { trafficHere } from './local';

/**
 * Where a session's state comes from: a new game in a galaxy, or a stored game checked against
 * its galaxy.
 */

/** A new game: orbiting the starting planet, on a new ship. */
export function newGameState(galaxy: Galaxy): GameState {
  const start = startingPlanet(galaxy);
  const startPose = orbitPose(start.planet, 0);
  const ship = createShip();
  return {
    galaxy,
    time: 0,
    systemId: start.system.id,
    shipPosition: startPose.position,
    shipHeading: startPose.heading,
    mode: { kind: 'orbiting', planetId: start.planet.id, phase: 0 },
    docked: false,
    view: 'system',
    selectedSystemId: null,
    route: null,
    destination: null,
    jump: null,
    ship,
    visited: new Set([start.system.id]),
    known: new Set(),
    jumps: 0,
    stocks: restockSystem(start.system, galaxy.seed, 0),
    career: newCareer(),
    contracts: [],
    offers: {},
    holdings: [],
    achievements: new Set(),
    reputation: homeReputation(galaxy, start.system),
    contacts: new Set(Object.keys(homeReputation(galaxy, start.system))),
    caches: cachesFor(galaxy.seed, start.system, 0, ship).filter(
      (c) => c.planetId !== start.planet.id
    ),
    traffic: trafficHere(galaxy, start.system, 0, homeReputation(galaxy, start.system)),
    infamy: 0,
    marques: [],
    encounter: null,
    battle: null,
    crew: [],
    recruits: {},
    soldOut: {},
    outposts: [],
    bounties: [],
    bountyOffers: {},
    fx: [],
    message: null
  };
}

/** A stored game in its galaxy. Throws when an id in the save names nothing there. */
export function restoredState(galaxy: Galaxy, saved: SavedGame): GameState {
  const system = findSystem(galaxy, saved.systemId);
  const { mode } = saved;
  const planet = findPlanet(
    system,
    mode.kind === 'orbiting' ? mode.planetId : mode.target.planetId
  );
  if (saved.jump) findSystem(galaxy, saved.jump.toSystemId);
  for (const id of saved.visited) findSystem(galaxy, id);
  if (saved.docked && !(marketAt(planet) && saved.stocks[planet.id])) {
    throw new Error(`Saved game docked at ${planet.id}, which has no market`);
  }
  // A flight's pose comes back on the first tick; until then the ship waits where it set off.
  const pose =
    mode.kind === 'orbiting'
      ? orbitPose(planet, saved.time, mode.phase)
      : { position: mode.from, heading: 0 };
  return {
    galaxy,
    time: saved.time,
    systemId: system.id,
    shipPosition: pose.position,
    shipHeading: pose.heading,
    mode,
    docked: saved.docked,
    view: saved.jump && !saved.jump.warp ? 'galaxy' : saved.view,
    selectedSystemId: null,
    route: null,
    destination: null,
    jump: saved.jump,
    ship: saved.ship,
    visited: new Set([...saved.visited, system.id]),
    known: new Set(saved.known),
    jumps: saved.jumps,
    stocks: saved.stocks,
    career: saved.career,
    contracts: saved.contracts,
    offers: saved.offers,
    holdings: saved.holdings,
    achievements: new Set(saved.achievements),
    reputation: saved.reputation,
    contacts: new Set(saved.contacts),
    caches: saved.caches,
    traffic: saved.traffic,
    infamy: saved.infamy,
    marques: saved.marques,
    encounter: saved.encounter,
    battle: saved.battle,
    crew: saved.crew,
    recruits: saved.recruits,
    soldOut: saved.soldOut,
    outposts: saved.outposts,
    bounties: saved.bounties,
    bountyOffers: saved.bountyOffers,
    fx: [],
    message: null
  };
}

/** The start faction already knows the captain a little. */
function homeReputation(galaxy: Galaxy, system: StarSystem): Record<string, number> {
  const home = territoryOf(galaxy, system);
  return home ? { [home.id]: HOME_REPUTATION } : {};
}
