import {
  flightPose,
  orbitPhaseAt,
  orbitPose,
  planFlight,
  type FlightTarget,
  type Pose
} from './flight';
import {
  findPlanet,
  findSystem,
  generateGalaxy,
  outermostPlanet,
  planetPosition,
  startingPlanet,
  type Galaxy
} from './galaxy';
import { restockSystem } from './market';
import { JUMP_SECONDS, jump } from './navigation';
import { RESOURCES, type ResourceId } from './resources';
import { saveGame, type SavedGame } from './save';
import { createShip, type ShipResult, type UpgradeId } from './ship';
import { refuel, repair, upgrade } from './shipyard';
import { buildSnapshot, type GameSnapshot } from './snapshot';
import { currentSystem, dockedAt, orbitingPlanet, type GameState } from './state';
import { buy, sell } from './trading';

export type GameControllerOptions = {
  /** Galaxy of a new game. Ignored when `saved` is given. */
  seed?: number;
  /** Resumes a stored game instead of starting a new one. Throws if it does not fit its galaxy. */
  saved?: SavedGame;
  /** Divides in-system flight times. Tests use it to keep journeys short. */
  speedMultiplier?: number;
};

export type GameController = ReturnType<typeof createGameController>;

/**
 * One game session: owns the mutable state, advances it with `tick`, applies the commands the
 * UI issues, and publishes a snapshot whenever something discrete changes.
 */
export function createGameController({
  seed: newSeed = 1,
  saved,
  speedMultiplier = 1
}: GameControllerOptions = {}) {
  const seed = saved?.seed ?? newSeed;
  const galaxy = generateGalaxy(seed);
  const state = saved ? restoredState(galaxy, saved) : newGameState(galaxy);
  const listeners = new Set<(snapshot: GameSnapshot) => void>();
  let version = 0;
  let snapshot = buildSnapshot(state, version);

  function publish() {
    version++;
    snapshot = buildSnapshot(state, version);
    for (const listener of listeners) listener(snapshot);
  }

  function say(message: string | null) {
    state.message = message;
    publish();
  }

  function setPose({ position, heading }: Pose) {
    state.shipPosition = position;
    state.shipHeading = heading;
  }

  /** Trading commands are only offered while docked; anything else is a UI bug. */
  function docked() {
    const at = dockedAt(state);
    if (!at) throw new Error('Not docked at a civilization');
    return at;
  }

  function applyTrade(result: ShipResult, success: string) {
    if (!result.ok) return say(result.reason);
    state.ship = result.ship;
    say(success);
  }

  /**
   * Ends the jump under way: the ship arrives orbiting the target system's outermost planet, on
   * the side facing away from the star.
   */
  function arrive(systemId: string) {
    const to = findSystem(galaxy, systemId);
    state.jump = null;
    state.systemId = to.id;
    state.visited.add(to.id);
    state.jumps++;
    state.stocks = restockSystem(to, seed, state.jumps);
    const planet = outermostPlanet(to);
    const p = planetPosition(planet, state.time);
    const phase = orbitPhaseAt(Math.atan2(p.y, p.x), state.time);
    state.mode = { kind: 'orbiting', planetId: planet.id, phase };
    setPose(orbitPose(planet, state.time, phase));
    state.docked = false;
    say(`Arrived in ${to.name}.`);
  }

  function flyTo(target: FlightTarget) {
    if (state.view !== 'system') return;
    if (orbitingPlanet(state)?.id === target.planetId) return;
    state.docked = false;
    const pose = { position: state.shipPosition, heading: state.shipHeading };
    const flight = planFlight(pose, currentSystem(state), target, state.time);
    state.mode = { kind: 'flying', ...flight, duration: flight.duration / speedMultiplier };
    say(null);
  }

  return {
    state,
    getSnapshot: () => snapshot,
    /** The session as it stands, ready to store. */
    save: () => saveGame(state),
    subscribe(listener: (snapshot: GameSnapshot) => void) {
      listeners.add(listener);
      listener(snapshot);
      return () => listeners.delete(listener);
    },

    /** Advances the simulation by `dt` seconds. Called by the renderer's frame loop. */
    tick(dt: number) {
      state.time += dt;
      if (state.jump && state.time - state.jump.startedAt >= JUMP_SECONDS) {
        arrive(state.jump.toSystemId);
      }
      const { mode } = state;
      const system = currentSystem(state);
      if (mode.kind === 'orbiting') {
        setPose(orbitPose(findPlanet(system, mode.planetId), state.time, mode.phase));
        return;
      }
      const flight = flightPose(system, mode, state.time, state.shipHeading);
      setPose(flight.pose);
      if (!flight.arrived) return;
      const { planetId } = mode.target;
      state.mode = { kind: 'orbiting', planetId, phase: orbitPhaseAt(mode.approach, state.time) };
      say(`Orbiting ${findPlanet(system, planetId).name}.`);
    },

    /** The ship is always orbiting a planet or flying to one: there is no flying to a point. */
    flyToPlanet: (planetId: string) => flyTo({ kind: 'planet', planetId }),

    dock() {
      if (!orbitingPlanet(state)?.civilization) return say('Nobody to dock with here.');
      state.docked = true;
      say(null);
    },
    undock() {
      state.docked = false;
      say(null);
    },

    showGalaxy() {
      state.docked = false;
      state.view = 'galaxy';
      state.selectedSystemId = null;
      say(null);
    },
    showSystem() {
      if (state.jump) return;
      state.view = 'system';
      say(null);
    },
    selectSystem(systemId: string | null) {
      if (state.jump) return;
      state.selectedSystemId = systemId === state.systemId ? null : systemId;
      publish();
    },
    /**
     * Starts a jump: fuel and hull are spent at once, and the ship arrives `JUMP_SECONDS` later,
     * still on the galaxy map. Selecting systems and leaving the map wait for the arrival.
     */
    jumpTo(systemId: string) {
      if (state.jump) return;
      const to = findSystem(galaxy, systemId);
      const result = jump(state.ship, currentSystem(state), to);
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      state.jump = { fromSystemId: state.systemId, toSystemId: to.id, startedAt: state.time };
      state.docked = false;
      state.selectedSystemId = null;
      say(null);
    },

    buy(resource: ResourceId, qty: number) {
      const { planet, stock } = docked();
      const result = buy(state.ship, currentSystem(state).economy, stock, resource, qty);
      if (result.ok) state.stocks = { ...state.stocks, [planet.id]: result.stock };
      applyTrade(result, `Bought ${qty} ${RESOURCES[resource].name}.`);
    },
    sell(resource: ResourceId, qty: number) {
      docked();
      applyTrade(
        sell(state.ship, currentSystem(state).economy, resource, qty),
        `Sold ${qty} ${RESOURCES[resource].name}.`
      );
    },
    repair: () => applyTrade(repair(state.ship, docked().civilization), 'Hull repaired.'),
    refuel: () => {
      docked();
      applyTrade(refuel(state.ship), 'Tank refuelled.');
    },
    upgrade: (id: UpgradeId) =>
      applyTrade(upgrade(state.ship, docked().civilization, id), 'Upgrade installed.'),
    dismissMessage: () => say(null)
  };
}

/** A new game: orbiting the starting planet, on a new ship. */
function newGameState(galaxy: Galaxy): GameState {
  const start = startingPlanet(galaxy);
  const startPose = orbitPose(start.planet, 0);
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
    jump: null,
    ship: createShip(),
    visited: new Set([start.system.id]),
    jumps: 0,
    stocks: restockSystem(start.system, galaxy.seed, 0),
    message: null
  };
}

/** A stored game in its galaxy. Throws when an id in the save names nothing there. */
function restoredState(galaxy: Galaxy, saved: SavedGame): GameState {
  const system = findSystem(galaxy, saved.systemId);
  const { mode } = saved;
  const planet = findPlanet(
    system,
    mode.kind === 'orbiting' ? mode.planetId : mode.target.planetId
  );
  if (saved.jump) findSystem(galaxy, saved.jump.toSystemId);
  for (const id of saved.visited) findSystem(galaxy, id);
  if (saved.docked && !(planet.civilization && saved.stocks[planet.id])) {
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
    view: saved.jump ? 'galaxy' : saved.view,
    selectedSystemId: null,
    jump: saved.jump,
    ship: saved.ship,
    visited: new Set([...saved.visited, system.id]),
    jumps: saved.jumps,
    stocks: saved.stocks,
    message: null
  };
}
