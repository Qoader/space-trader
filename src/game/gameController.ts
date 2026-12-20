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
  startingPlanet,
  systemOuterRadius
} from './galaxy';
import { restockSystem } from './market';
import { JUMP_SECONDS, jump } from './navigation';
import { RESOURCES, type ResourceId } from './resources';
import { createShip, type ShipResult, type UpgradeId } from './ship';
import { refuel, repair, upgrade } from './shipyard';
import { buildSnapshot, type GameSnapshot } from './snapshot';
import { currentSystem, dockedAt, orbitingPlanet, type GameState } from './state';
import { buy, sell } from './trading';
import type { Vec2 } from './vector';

export type GameControllerOptions = {
  seed?: number;
  /** Divides in-system flight times. Tests use it to keep journeys short. */
  speedMultiplier?: number;
};

/** A jump arrives this far outside the system's outermost orbit. */
const ARRIVAL_MARGIN = 60;

export type GameController = ReturnType<typeof createGameController>;

/**
 * One game session: owns the mutable state, advances it with `tick`, applies the commands the
 * UI issues, and publishes a snapshot whenever something discrete changes.
 */
export function createGameController({
  seed = 1,
  speedMultiplier = 1
}: GameControllerOptions = {}) {
  const galaxy = generateGalaxy(seed);
  const start = startingPlanet(galaxy);
  const startPose = orbitPose(start.planet, 0);
  const state: GameState = {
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
    jumps: 0,
    stocks: restockSystem(start.system, seed, 0),
    message: null
  };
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

  /** Ends the jump under way: the ship appears outside the target system's outermost orbit. */
  function arrive(systemId: string) {
    const to = findSystem(galaxy, systemId);
    state.jump = null;
    state.systemId = to.id;
    state.jumps++;
    state.stocks = restockSystem(to, seed, state.jumps);
    setPose({ position: { x: -(systemOuterRadius(to) + ARRIVAL_MARGIN), y: 0 }, heading: 0 });
    state.mode = { kind: 'idle' };
    state.docked = false;
    say(`Arrived in ${to.name}.`);
  }

  function flyTo(target: FlightTarget) {
    if (state.view !== 'system') return;
    if (target.kind === 'planet' && orbitingPlanet(state)?.id === target.planetId) return;
    state.docked = false;
    const pose = { position: state.shipPosition, heading: state.shipHeading };
    const flight = planFlight(pose, currentSystem(state), target, state.time);
    state.mode = { kind: 'flying', ...flight, duration: flight.duration / speedMultiplier };
    say(null);
  }

  return {
    state,
    getSnapshot: () => snapshot,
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
      if (mode.kind !== 'flying') return;
      const flight = flightPose(system, mode, state.time, state.shipHeading);
      setPose(flight.pose);
      if (!flight.arrived) return;
      const { target } = mode;
      if (target.kind === 'planet') {
        const phase = orbitPhaseAt(mode.approach, state.time);
        state.mode = { kind: 'orbiting', planetId: target.planetId, phase };
        say(`Orbiting ${findPlanet(system, target.planetId).name}.`);
      } else {
        state.mode = { kind: 'idle' };
        publish();
      }
    },

    flyToPlanet: (planetId: string) => flyTo({ kind: 'planet', planetId }),
    flyToPoint: (point: Vec2) => flyTo({ kind: 'point', point }),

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
