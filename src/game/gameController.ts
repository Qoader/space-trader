import {
  findPlanet,
  findSystem,
  generateGalaxy,
  planetPosition,
  startingPlanet,
  type Galaxy,
  type Planet,
  type StarSystem
} from './galaxy';
import {
  marketQuotes,
  restockSystem,
  type Quote,
  type SystemEconomy,
  type SystemStocks
} from './market';
import { jump, jumpOptions, type JumpOption } from './navigation';
import { RESOURCES, type ResourceId } from './resources';
import { createShip, shipStats, type Ship, type ShipStats, type UpgradeId } from './ship';
import { buy, refuel, repair, sell, upgrade, type TradeResult } from './trading';
import { distance, moveToward, type Vec2 } from './vector';

export type View = 'system' | 'galaxy';

export type FlightTarget = { kind: 'planet'; planetId: string } | { kind: 'point'; point: Vec2 };

export type ShipMode =
  | { kind: 'orbiting'; planetId: string }
  | { kind: 'flying'; target: FlightTarget }
  | { kind: 'idle' };

export type GameState = {
  galaxy: Galaxy;
  /** Game time in seconds; drives planet orbits. */
  time: number;
  systemId: string;
  /** Ship position relative to the current system's star. */
  shipPosition: Vec2;
  /** Ship heading in radians, for drawing. */
  shipHeading: number;
  mode: ShipMode;
  docked: boolean;
  view: View;
  selectedSystemId: string | null;
  ship: Ship;
  /** Jumps made so far; seeds each arrival's restock. */
  jumps: number;
  /** Market stocks of the current system. Rebuilt on arrival, so leaving restocks it. */
  stocks: SystemStocks;
  message: string | null;
};

/** What Svelte renders. Rebuilt only when something discrete changes, never per frame. */
export type GameSnapshot = {
  version: number;
  view: View;
  system: { id: string; name: string; economy: SystemEconomy };
  planets: { id: string; name: string; kind: Planet['kind']; civilization: string | null }[];
  mode: ShipMode;
  orbiting: Planet | null;
  docked: boolean;
  ship: Ship;
  stats: ShipStats;
  quotes: Quote[];
  jumps: JumpOption[];
  selectedJump: JumpOption | null;
  message: string | null;
};

export type GameControllerOptions = {
  seed?: number;
  /** Multiplies in-system flight speed. Tests use it to keep journeys short. */
  speedMultiplier?: number;
};

/** Distance from a planet's surface at which the ship counts as arrived / orbiting. */
export const ORBIT_GAP = 14;

export type GameController = ReturnType<typeof createGameController>;

export function createGameController({
  seed = 1,
  speedMultiplier = 1
}: GameControllerOptions = {}) {
  const galaxy = generateGalaxy(seed);
  const start = startingPlanet(galaxy);
  const state: GameState = {
    galaxy,
    time: 0,
    systemId: start.system.id,
    shipPosition: planetPosition(start.planet, 0),
    shipHeading: 0,
    mode: { kind: 'orbiting', planetId: start.planet.id },
    docked: false,
    view: 'system',
    selectedSystemId: null,
    ship: createShip(),
    jumps: 0,
    stocks: restockSystem(start.system, seed, 0),
    message: null
  };
  const listeners = new Set<(snapshot: GameSnapshot) => void>();
  let version = 0;
  let snapshot = buildSnapshot();

  const currentSystem = (): StarSystem => findSystem(galaxy, state.systemId);
  const orbitingPlanet = (): Planet | null =>
    state.mode.kind === 'orbiting' ? findPlanet(currentSystem(), state.mode.planetId) : null;

  function buildSnapshot(): GameSnapshot {
    const system = findSystem(galaxy, state.systemId);
    const orbiting =
      state.mode.kind === 'orbiting' ? findPlanet(system, state.mode.planetId) : null;
    const civ = state.docked ? orbiting?.civilization : null;
    const jumps = state.view === 'galaxy' ? jumpOptions(state.ship, galaxy, system) : [];
    return {
      version,
      view: state.view,
      system: { id: system.id, name: system.name, economy: system.economy },
      planets: system.planets.map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        civilization: p.civilization?.name ?? null
      })),
      mode: state.mode,
      orbiting,
      docked: state.docked,
      ship: state.ship,
      stats: shipStats(state.ship),
      quotes:
        civ && orbiting
          ? marketQuotes(system.economy, state.stocks[orbiting.id]!, state.ship.cargo)
          : [],
      jumps,
      selectedJump: jumps.find((j) => j.system.id === state.selectedSystemId) ?? null,
      message: state.message
    };
  }

  function publish() {
    version++;
    snapshot = buildSnapshot();
    for (const listener of listeners) listener(snapshot);
  }

  function say(message: string | null) {
    state.message = message;
    publish();
  }

  function applyTrade(result: TradeResult, success: string) {
    if (result.ok) {
      state.ship = result.ship;
      say(success);
    } else say(result.reason);
  }

  function dockedCivilization() {
    const civ = state.docked ? orbitingPlanet()?.civilization : null;
    if (!civ) throw new Error('Not docked at a civilization');
    return civ;
  }

  function buyGas(resource: ResourceId, qty: number) {
    dockedCivilization();
    const planetId = orbitingPlanet()!.id;
    const result = buy(state.ship, currentSystem().economy, state.stocks[planetId]!, resource, qty);
    if (!result.ok) return say(result.reason);
    state.ship = result.ship;
    state.stocks = { ...state.stocks, [planetId]: result.stock };
    say(`Bought ${qty} ${RESOURCES[resource].name}.`);
  }

  function flyTo(target: FlightTarget) {
    if (state.view !== 'system') return;
    if (target.kind === 'planet' && orbitingPlanet()?.id === target.planetId) return;
    state.docked = false;
    state.mode = { kind: 'flying', target };
    say(null);
  }

  function targetPosition(target: FlightTarget): Vec2 {
    return target.kind === 'point'
      ? target.point
      : planetPosition(findPlanet(currentSystem(), target.planetId), state.time);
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
      const system = currentSystem();
      if (state.mode.kind === 'orbiting') {
        const planet = findPlanet(system, state.mode.planetId);
        const p = planetPosition(planet, state.time);
        const angle = state.time * 0.8;
        const r = planet.radius + ORBIT_GAP;
        state.shipPosition = { x: p.x + Math.cos(angle) * r, y: p.y + Math.sin(angle) * r };
        state.shipHeading = angle + Math.PI / 2;
        return;
      }
      if (state.mode.kind !== 'flying') return;
      const target = state.mode.target;
      const goal = targetPosition(target);
      const step = shipStats(state.ship).speed * speedMultiplier * dt;
      const before = state.shipPosition;
      state.shipPosition = moveToward(before, goal, step);
      if (distance(before, goal) > 0) {
        state.shipHeading = Math.atan2(goal.y - before.y, goal.x - before.x);
      }
      const arriveWithin =
        target.kind === 'planet' ? findPlanet(system, target.planetId).radius + ORBIT_GAP : 0.5;
      if (distance(state.shipPosition, goal) <= arriveWithin) {
        if (target.kind === 'planet') {
          state.mode = { kind: 'orbiting', planetId: target.planetId };
          say(`Orbiting ${findPlanet(system, target.planetId).name}.`);
        } else {
          state.mode = { kind: 'idle' };
          publish();
        }
      }
    },

    flyToPlanet: (planetId: string) => flyTo({ kind: 'planet', planetId }),
    flyToPoint: (point: Vec2) => flyTo({ kind: 'point', point }),

    dock() {
      const planet = orbitingPlanet();
      if (!planet?.civilization) return say('Nobody to dock with here.');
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
      state.view = 'system';
      say(null);
    },
    selectSystem(systemId: string | null) {
      state.selectedSystemId = systemId === state.systemId ? null : systemId;
      publish();
    },
    jumpTo(systemId: string) {
      const to = findSystem(galaxy, systemId);
      const result = jump(state.ship, currentSystem(), to);
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      state.systemId = to.id;
      state.jumps++;
      state.stocks = restockSystem(to, seed, state.jumps);
      // Arrive at the system's edge, outside the outermost orbit.
      const outer = to.planets.at(-1)?.orbitRadius ?? 200;
      state.shipPosition = { x: -(outer + 60), y: 0 };
      state.shipHeading = 0;
      state.mode = { kind: 'idle' };
      state.docked = false;
      state.view = 'system';
      state.selectedSystemId = null;
      say(`Arrived in ${to.name}.`);
    },

    buy: buyGas,
    sell: (resource: ResourceId, qty: number) => {
      dockedCivilization();
      applyTrade(
        sell(state.ship, currentSystem().economy, resource, qty),
        `Sold ${qty} ${RESOURCES[resource].name}.`
      );
    },
    repair: () => applyTrade(repair(state.ship, dockedCivilization()), 'Hull repaired.'),
    refuel: () => applyTrade(refuel(state.ship), 'Tank refuelled.'),
    upgrade: (id: UpgradeId) =>
      applyTrade(upgrade(state.ship, dockedCivilization(), id), 'Upgrade installed.'),
    dismissMessage: () => say(null)
  };
}

/** Reads controller options from the page URL: `?seed=42&speed=20`. */
export function optionsFromQuery(search: string): GameControllerOptions {
  const params = new URLSearchParams(search);
  const seed = Number(params.get('seed'));
  const speed = Number(params.get('speed'));
  return {
    seed: Number.isInteger(seed) && seed > 0 ? seed : undefined,
    speedMultiplier: Number.isFinite(speed) && speed > 0 ? speed : undefined
  };
}
