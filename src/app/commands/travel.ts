import {
  flightPose,
  orbitPhaseAt,
  orbitPose,
  planFlight,
  type FlightTarget
} from '../../domain/travel/flight';
import { findPlanet } from '../../domain/world/system';
import { findSystem } from '../../domain/world/galaxy';
import { JUMP_SECONDS, jump } from '../../domain/travel/navigation';
import { isBlackHole, WARP_SECONDS, warpPose } from '../../domain/travel/singularities';
import { collectCache } from '../../domain/travel/caches';
import { crewBonus } from '../../domain/crew/crew';
import { currentSystem, orbitingPlanet } from '../state';
import type { CommandContext } from './context';
import { arrive } from './arrival';

/** Moving the ship: the clock, flights between planets, jumps and dives, and the map. */
export function travelCommands(ctx: CommandContext) {
  const { state } = ctx;

  /** Collects the salvage cache at the planet the ship just reached, if one lies there. */
  function collectCacheAt(planetId: string) {
    const cache = state.caches.find((c) => c.planetId === planetId);
    if (!cache) return;
    state.caches = state.caches.filter((c) => c !== cache);
    // The scout's eye gets more out of a pod of credits.
    const found =
      cache.kind === 'credits'
        ? { ...cache, amount: Math.round(cache.amount * (1 + crewBonus(state.crew).explore)) }
        : cache;
    const collected = collectCache(state.ship, found);
    state.ship = collected.ship;
    ctx.fx({ kind: 'cache', cache: found, got: collected.got });
  }

  function flyTo(target: FlightTarget) {
    if (state.view !== 'system' || ctx.busy()) return;
    if (orbitingPlanet(state)?.id === target.planetId) return;
    state.docked = false;
    const pose = { position: state.shipPosition, heading: state.shipHeading };
    const flight = planFlight(pose, currentSystem(state), target, state.time);
    state.mode = { kind: 'flying', ...flight, duration: flight.duration / ctx.speedMultiplier };
    ctx.say(null);
  }

  return {
    /** Advances the simulation by `dt` seconds. Called by the renderer's frame loop. */
    tick(dt: number) {
      state.time += dt;
      const duration = state.jump?.warp ? WARP_SECONDS : JUMP_SECONDS;
      if (state.jump && state.time - state.jump.startedAt >= duration) {
        arrive(ctx, state.jump.toSystemId);
      }
      const { mode } = state;
      const system = currentSystem(state);
      if (mode.kind === 'orbiting') {
        const pose = orbitPose(findPlanet(system, mode.planetId), state.time, mode.phase);
        const diving = state.jump?.warp && isBlackHole(system);
        ctx.setPose(diving ? warpPose(pose, state.time - state.jump!.startedAt) : pose);
        return;
      }
      const flight = flightPose(system, mode, state.time, state.shipHeading);
      ctx.setPose(flight.pose);
      if (!flight.arrived) return;
      const { planetId } = mode.target;
      state.mode = { kind: 'orbiting', planetId, phase: orbitPhaseAt(mode.approach, state.time) };
      collectCacheAt(planetId);
      ctx.say(null);
    },

    /** The ship is always orbiting a planet or flying to one: there is no flying to a point. */
    flyToPlanet: (planetId: string) => flyTo({ kind: 'planet', planetId }),

    /** Dives into the black hole the ship orbits: it comes out of the hole's twin, far away. */
    diveBlackHole() {
      if (state.view !== 'system' || ctx.busy()) return;
      const system = currentSystem(state);
      if (!isBlackHole(system) || !system.twinId || state.mode.kind !== 'orbiting') return;
      state.docked = false;
      state.jump = {
        fromSystemId: system.id,
        toSystemId: system.twinId,
        startedAt: state.time,
        warp: true
      };
      ctx.fx({ kind: 'jump' });
      ctx.select(null);
      ctx.say(null);
    },

    showGalaxy() {
      state.docked = false;
      state.view = 'galaxy';
      ctx.select(null);
      ctx.say(null);
    },
    showSystem() {
      if (state.jump) return;
      state.view = 'system';
      ctx.say(null);
    },
    selectSystem(systemId: string | null) {
      if (state.jump) return;
      ctx.select(systemId);
      ctx.publish();
    },
    /**
     * Starts a jump: the ship arrives `JUMP_SECONDS` later, still on the galaxy map. Selecting
     * systems and leaving the map wait for the arrival.
     */
    jumpTo(systemId: string) {
      if (ctx.busy()) return;
      const to = findSystem(ctx.galaxy, systemId);
      const result = jump(state.ship, currentSystem(state), to);
      if (!result.ok) return ctx.say(result.reason);
      state.ship = result.ship;
      state.jump = { fromSystemId: state.systemId, toSystemId: to.id, startedAt: state.time };
      ctx.fx({ kind: 'jump' });
      state.docked = false;
      const destination = state.destination;
      ctx.select(null);
      // Jumping toward a farther destination keeps it for the next hop.
      state.destination = destination && destination !== to.id ? destination : null;
      ctx.say(null);
    }
  };
}
