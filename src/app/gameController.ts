import {
  flightPose,
  orbitPhaseAt,
  orbitPose,
  planFlight,
  type FlightTarget,
  type Pose
} from '../domain/travel/flight';
import { findPlanet, outermostPlanet } from '../domain/world/system';
import { findSystem, generateGalaxy } from '../domain/world/galaxy';
import { planetPosition } from '../domain/world/bodies';
import { marketAt, restockSystem } from '../domain/trade/market';
import { JUMP_SECONDS, jump } from '../domain/travel/navigation';
import { RESOURCES, type ResourceId } from '../domain/economy/resources';
import { newGameState, restoredState } from './newGame';
import { saveGame, type SavedGame } from './save';
import { SLOTS, type ShipResult, type SlotId } from '../domain/ship/ship';
import { buyPart, hullsOffered, partKey, refit, repair } from '../domain/ship/shipyard';
import type { ShipLook } from '../domain/ship/appearance';
import { buildSnapshot, type GameSnapshot } from './snapshot';
import { currentSystem, dockedAt, orbitingPlanet, partsForSale } from './state';
import { buy, sell } from '../domain/trade/trading';
import {
  advanceCareer,
  NEW_SYSTEM_XP,
  rankFor,
  saleBonus,
  type CareerProgress
} from '../domain/career/career';
import { distance } from '../core/vector';
import type { FxEvent } from './state';

/** How many recent events the state keeps for the UI. */
const FX_KEPT = 12;

/** Events are spread over the union, so `Omit` must be too. */
type FxPayload = FxEvent extends infer E ? (E extends FxEvent ? Omit<E, 'id'> : never) : never;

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

  let fxId = 0;
  /** Queues an event for the UI to celebrate; the next publish carries it. */
  function fx(event: FxPayload) {
    state.fx = [...state.fx, { ...event, id: ++fxId } as FxEvent].slice(-FX_KEPT);
  }

  /** Moves the career on: goals reached pay their credits at once, and are celebrated. */
  function progress(change: CareerProgress) {
    const result = advanceCareer(state.career, change);
    state.career = result.career;
    if (result.credits > 0)
      state.ship = { ...state.ship, credits: state.ship.credits + result.credits };
    for (const event of result.events) fx(event);
  }

  const bonus = () => saleBonus(rankFor(state.career.xp));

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
    if (!at) throw new Error('Not docked');
    return at;
  }

  /** Shipyard commands are only offered at a settlement's shipyard. */
  function dockedCivilization() {
    const { planet, market } = docked();
    if (market.kind !== 'settlement') throw new Error('Not docked at a civilization');
    return { planet, civilization: market.civilization };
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
    const discovered = !state.visited.has(to.id);
    state.visited.add(to.id);
    if (discovered) fx({ kind: 'discovery', systemName: to.name, xp: NEW_SYSTEM_XP });
    progress({
      stats: {
        visited: discovered ? 1 : 0,
        farthest: Math.round(distance(to.position, { x: 0, y: 0 }))
      },
      xp: discovered ? NEW_SYSTEM_XP : 0
    });
    state.jumps++;
    state.stocks = restockSystem(to, seed, state.jumps);
    const planet = outermostPlanet(to);
    const p = planetPosition(planet, state.time);
    const phase = orbitPhaseAt(Math.atan2(p.y, p.x), state.time);
    state.mode = { kind: 'orbiting', planetId: planet.id, phase };
    setPose(orbitPose(planet, state.time, phase));
    state.docked = false;
    say(null);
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
      const planet = orbitingPlanet(state);
      if (!planet || !marketAt(planet)) return say('Nobody to dock with here.');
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
     * Starts a jump: the ship arrives `JUMP_SECONDS` later,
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
      const { planet, market, stock } = docked();
      const result = buy(state.ship, market, currentSystem(state).economy, stock, resource, qty);
      if (result.ok) state.stocks = { ...state.stocks, [planet.id]: result.stock };
      applyTrade(result, `Bought ${qty} ${RESOURCES[resource].name}.`);
    },
    sell(resource: ResourceId, qty: number) {
      const { market } = docked();
      const result = sell(state.ship, market, currentSystem(state).economy, resource, qty, bonus());
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      const profit = Math.max(0, result.profit);
      fx({ kind: 'sale', resource, qty, profit: result.profit });
      progress({ stats: { profit, sales: 1, bestSale: profit }, xp: profit });
      say(`Sold ${qty} ${RESOURCES[resource].name}.`);
    },
    repair: () =>
      applyTrade(repair(state.ship, dockedCivilization().civilization), 'Hull repaired.'),
    /** Buys the part this shipyard sells for `slot` and fits it; the old part is scrapped. */
    buyPart(slot: SlotId) {
      const { planet, civilization } = dockedCivilization();
      const offer = partsForSale(state, planet.id, civilization).find((o) => o.slot === slot);
      if (!offer) return say(`No ${SLOTS[slot].name.toLowerCase()} part for sale here.`);
      const result = buyPart(state.ship, civilization, offer);
      if (!result.ok) return say(result.reason);
      state.soldParts = new Set([...state.soldParts, partKey(planet.id, slot)]);
      state.ship = result.ship;
      progress({ stats: { parts: 1 }, xp: Math.round(offer.price / 4) });
      say(`${offer.name} fitted.`);
    },
    /** Changes the hull shape or paint, for a price, at the shipyard the ship is docked at. */
    refit(look: ShipLook) {
      const { planet, civilization } = dockedCivilization();
      const offered = hullsOffered(galaxy.seed, planet.id);
      applyTrade(refit(state.ship, civilization, offered, look), 'Refit complete.');
    },
    dismissMessage: () => say(null)
  };
}
