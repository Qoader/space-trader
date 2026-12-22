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
import { diveDamage, isBlackHole, WARP_SECONDS } from '../domain/travel/singularities';
import type { ResourceId } from '../domain/economy/resources';
import { newGameState, restoredState } from './newGame';
import { saveGame, type SavedGame } from './save';
import { type ShipResult } from '../domain/ship/ship';
import { buyModule, hullsOffered, refit, repair, sellModule } from '../domain/ship/shipyard';
import { fitModule, jettison, unfitModule } from '../domain/ship/fitting';
import type { SlotId } from '../domain/ship/hulls';
import { moduleName } from '../domain/ship/modules';
import type { ShipLook } from '../domain/ship/appearance';
import { buildSnapshot, type GameSnapshot } from './snapshot';
import {
  currentSystem,
  dockedAt,
  localFaction,
  localStanding,
  localTerritory,
  orbitingPlanet,
  encounterFoe,
  modulesForSale,
  saleBonusFor
} from './state';
import {
  eraOf,
  findFaction,
  firstContactReward,
  isIndependent,
  neighbours,
  newsOfEra,
  type Faction
} from '../domain/politics/factions';
import { spaceOf, territoryOf } from '../domain/politics/territory';
import {
  crewBonus,
  recruitsAt,
  ROLES,
  totalWages,
  trainCrew,
  wageOf,
  type RoleId
} from '../domain/crew/crew';
import {
  adjustReputation,
  GIFT_GAIN,
  giftCost,
  amnestyFee,
  HOSTILE_BELOW,
  meet,
  reputationWith,
  standingFor
} from '../domain/politics/reputation';
import { buy, sell } from '../domain/trade/trading';
import { advanceCareer, type CareerProgress } from '../domain/career/career';
import { distance } from '../core/vector';
import type { FxEvent } from './state';
import { CONTRACT_SLOTS, contractsOffered, deliver, isExpired } from '../domain/trade/contracts';
import {
  encounterOnArrival,
  patrolOnArrival,
  rescue,
  skirmishOnArrival,
  RESCUE_DETAIL,
  resolveEncounter,
  type EncounterChoice,
  type Law
} from '../domain/travel/encounters';
import type { StarSystem } from '../domain/world/system';
import {
  BOARDING_BONUS,
  battleRound,
  startBattle,
  type BattleAction,
  type Subsystem
} from '../domain/travel/combat';
import { createRandom, hashSeed } from '../core/random';
import { cachesFor, collectCache } from '../domain/travel/caches';
import { planRoute } from '../domain/travel/route';
import { anomalyAt } from '../domain/travel/anomalies';
import { BOUNTY_SLOTS, bountyExpired, bountyOffered } from '../domain/travel/bounties';
import {
  buildOutpost,
  collectOutpost,
  storageOf,
  storedAt,
  upgradeOutpost,
  type Outpost
} from '../domain/trade/outposts';
import { newAchievements } from '../domain/career/achievements';
import { MAX_STAKE, seizeHoldings, stakeCost, totalDividends } from '../domain/economy/investments';
import { shipStats } from '../domain/ship/ship';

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
    checkAchievements();
  }

  /** Notes any achievement just earned. */
  function checkAchievements() {
    const earned = newAchievements(state.achievements, {
      stats: state.career.stats,
      stakes: state.holdings.length,
      topStake: Math.max(0, ...state.holdings.map((h) => h.level)),
      credits: state.ship.credits,
      reputations: Object.values(state.reputation),
      contacts: state.contacts.size,
      crew: state.crew.map((m) => m.level),
      outposts: state.outposts.map((o) => o.level)
    });
    if (earned.length === 0) return;
    for (const achievement of earned) {
      state.achievements.add(achievement.id);
      const { name, detail, icon } = achievement;
      fx({ kind: 'achievement', name, detail, icon });
    }
  }

  /**
   * Changes the standing with a faction (and, by spillover, its neighbours); a standing crossed
   * either way is announced. Returns the change with the faction itself.
   */
  function shiftReputation(factionId: string, delta: number): number {
    const result = adjustReputation(state.reputation, galaxy, factionId, delta, eraOf(state.jumps));
    state.reputation = result.reputation;
    for (const { faction, from, to } of result.changes) {
      const before = standingFor(from);
      const after = standingFor(to);
      if (before !== after)
        fx({ kind: 'standing', faction, standing: after, up: after.min > before.min });
      // Turned hostile: the faction seizes every stake it sold the captain.
      if (from >= HOSTILE_BELOW && to < HOSTILE_BELOW) {
        const { kept, seized } = seizeHoldings(state.holdings, faction.id);
        if (seized.length > 0) {
          state.holdings = kept;
          const value = seized.reduce(
            (sum, h) =>
              sum +
              Array.from({ length: h.level }, (_, l) => stakeCost(h.techLevel, l)).reduce(
                (a, b) => a + b,
                0
              ),
            0
          );
          fx({ kind: 'seized', faction, holdings: seized, value });
        }
      }
    }
    const own = result.changes.find((c) => c.faction.id === factionId);
    if (result.changes.length > 0) checkAchievements();
    return own ? own.to - own.from : 0;
  }

  /** Crew of `role` learn from what just happened; level-ups are celebrated. */
  function train(role: RoleId, xp: number) {
    const result = trainCrew(state.crew, role, xp);
    state.crew = result.crew;
    for (const member of result.promoted) fx({ kind: 'crew', change: 'promoted', member });
    if (result.promoted.length > 0) checkAchievements();
  }

  /** Selects a system on the map and plots the route there. */
  function select(systemId: string | null) {
    state.selectedSystemId = systemId === state.systemId ? null : systemId;
    state.destination = state.selectedSystemId;
    state.route = state.selectedSystemId
      ? (planRoute(
          galaxy,
          currentSystem(state),
          findSystem(galaxy, state.selectedSystemId),
          shipStats(state.ship).jumpRange
        )?.map((s) => s.id) ?? null)
      : null;
  }

  /**
   * Sets the refusal reason the station dialog shows (null clears it). There are no other
   * messages: arrivals, purchases and outcomes show through the HUD, the dialogs and `state.fx`.
   */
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

  function applyTrade(result: ShipResult) {
    if (!result.ok) return say(result.reason);
    state.ship = result.ship;
    say(null);
  }

  /** Who keeps order in `system`: its territory's patrols, nobody, or nobody among independents. */
  function lawOf(system: StarSystem, territory: Faction | null): Law {
    if (territory)
      return standingFor(reputationWith(state.reputation, territory.id)).id === 'allied'
        ? 'escorted'
        : 'patrolled';
    return isIndependent(galaxy, system) ? 'lawless' : 'unpatrolled';
  }

  /**
   * Ends the jump under way: the ship arrives orbiting the target system's outermost planet, on
   * the side facing away from the star.
   */
  function arrive(systemId: string) {
    const to = findSystem(galaxy, systemId);
    const fromTerritory = localTerritory(state);
    const from = currentSystem(state);
    const warped = state.jump?.warp === true;
    state.jump = null;
    if (warped) {
      const damage = diveDamage(state.ship, state.jumps, seed);
      state.ship = { ...state.ship, hull: state.ship.hull - damage };
      fx({
        kind: 'warp',
        systemName: to.name,
        distance: Math.round(distance(from.position, to.position)),
        damage
      });
      progress({ warps: 1 });
    }
    state.systemId = to.id;
    const discovered = !state.visited.has(to.id);
    state.visited.add(to.id);
    const explore = 1 + crewBonus(state.crew).explore;
    if (discovered) fx({ kind: 'discovery', systemName: to.name });
    const territory = territoryOf(galaxy, to);
    if (territory) state.reputation = meet(state.reputation, territory.id);
    if (territory && !state.contacts.has(territory.id)) {
      // First contact with a power: its envoys pay for the star charts you bring.
      state.contacts = new Set([...state.contacts, territory.id]);
      const credits = firstContactReward(to.tier);
      state.ship = { ...state.ship, credits: state.ship.credits + credits };
      fx({ kind: 'contact', faction: territory, credits });
      checkAchievements();
    }
    if (territory?.id !== fromTerritory?.id)
      fx({
        kind: 'territory',
        faction: territory,
        standing: territory && standingFor(reputationWith(state.reputation, territory.id))
      });
    if (territory && discovered && territory.ethos === 'scholarly')
      shiftReputation(territory.id, 2);
    const found = discovered ? anomalyAt(seed, to) : null;
    // The scout's eye gets more out of a find.
    const anomaly = found && { ...found, credits: Math.round(found.credits * explore) };
    if (anomaly) {
      state.ship = { ...state.ship, credits: state.ship.credits + anomaly.credits };
      fx({ kind: 'anomaly', anomaly, systemName: to.name });
    }
    const dividends = totalDividends(state.holdings);
    if (dividends > 0) {
      state.ship = { ...state.ship, credits: state.ship.credits + dividends };
      fx({ kind: 'dividend', amount: dividends });
    }
    progress({
      profit: dividends,
      anomalies: anomaly ? 1 : 0,
      visited: discovered ? 1 : 0,
      farthest: Math.round(distance(to.position, { x: 0, y: 0 }))
    });
    state.jumps++;
    if (eraOf(state.jumps) !== eraOf(state.jumps - 1)) {
      // A new political era: tell of the wars and pacts among the powers the captain knows.
      const known = [...state.contacts].map((id) => findFaction(galaxy, id));
      for (const news of newsOfEra(galaxy, known, eraOf(state.jumps)).slice(0, 4))
        fx({ kind: 'diplomacy', news });
    }
    state.stocks = restockSystem(to, seed, state.jumps);
    for (const outpost of state.outposts) {
      const cap = storageOf(outpost.level);
      if (storedAt(outpost, state.jumps - 1) < cap && storedAt(outpost, state.jumps) >= cap)
        fx({ kind: 'outpost', change: 'full', outpost, qty: cap });
    }
    state.offers = {};
    state.recruits = {};
    state.bountyOffers = {};
    for (const bounty of state.bounties.filter((b) => bountyExpired(b, state.jumps))) {
      fx({ kind: 'bounty', change: 'expired', bounty });
    }
    state.bounties = state.bounties.filter((b) => !bountyExpired(b, state.jumps));
    payCrew();
    train('pilot', 12);
    if (discovered) train('scout', anomaly ? 90 : 30);
    for (const contract of state.contracts.filter((c) => isExpired(c, state.jumps))) {
      fx({ kind: 'expired', contract });
      const client = territoryOf(galaxy, findSystem(galaxy, contract.toSystemId));
      if (client) shiftReputation(client.id, -5);
    }
    state.contracts = state.contracts.filter((c) => !isExpired(c, state.jumps));
    const encounter = encounterOnArrival(seed, state.jumps, state.ship, to, lawOf(to, territory));
    const mood = territory ? reputationWith(state.reputation, territory.id) : 0;
    const patrol =
      territory && mood < -10
        ? patrolOnArrival(
            seed,
            state.jumps,
            to,
            territory,
            mood < HOSTILE_BELOW ? 'hostile' : 'wary'
          )
        : null;
    const skirmish = territory
      ? skirmishOnArrival(seed, state.jumps, to, territory, () =>
          neighbours(galaxy, territory, eraOf(state.jumps))
            .filter((n) => n.relation === 'war')
            .map((n) => n.faction)
        )
      : null;
    const wanted = state.bounties.find((b) => b.systemId === to.id);
    state.encounter =
      (wanted && {
        kind: 'wanted' as const,
        bountyId: wanted.id,
        target: wanted.target,
        reward: wanted.reward
      }) ??
      patrol ??
      skirmish ??
      encounter;
    state.caches = cachesFor(seed, to, state.jumps, state.ship);
    const planet = outermostPlanet(to);
    const p = planetPosition(planet, state.time);
    const phase = orbitPhaseAt(Math.atan2(p.y, p.x), state.time);
    state.mode = { kind: 'orbiting', planetId: planet.id, phase };
    setPose(orbitPose(planet, state.time, phase));
    state.docked = false;
    // On a route, the destination is selected again for the next hop.
    const destination = state.destination;
    select(destination && destination !== to.id ? destination : null);
    say(null);
  }

  /**
   * Pays the crew's wages for a jump, and lets the engineer patch the hull. Whoever cannot be
   * paid walks off, dearest first.
   */
  function payCrew() {
    while (state.crew.length > 0 && totalWages(state.crew) > state.ship.credits) {
      const dearest = state.crew.reduce((a, b) => (wageOf(b) > wageOf(a) ? b : a));
      state.crew = state.crew.filter((m) => m !== dearest);
      fx({ kind: 'crew', change: 'left', member: dearest });
    }
    const wages = totalWages(state.crew);
    const repair = crewBonus(state.crew).repair + shipStats(state.ship).jumpRepair;
    const maxHull = shipStats(state.ship).maxHull;
    state.ship = {
      ...state.ship,
      credits: state.ship.credits - wages,
      hull: Math.min(maxHull, state.ship.hull + repair)
    };
  }

  /** Hull lost in a fight or hazard: the engineer learns from it. */
  function weathered(before: number) {
    const lost = before - state.ship.hull;
    if (lost > 0) train('engineer', lost);
  }

  /** The captain's outpost on the planet the ship orbits, if any. */
  function outpostHere(): Outpost | null {
    const planet = orbitingPlanet(state);
    if (!planet || state.jump) return null;
    return state.outposts.find((o) => o.planetId === planet.id) ?? null;
  }

  function replaceOutpost(outpost: Outpost) {
    state.outposts = state.outposts.map((o) => (o.planetId === outpost.planetId ? outpost : o));
  }

  function flyTo(target: FlightTarget) {
    if (state.view !== 'system' || state.encounter || state.battle || state.jump) return;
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
      const duration = state.jump?.warp ? WARP_SECONDS : JUMP_SECONDS;
      if (state.jump && state.time - state.jump.startedAt >= duration) {
        arrive(state.jump.toSystemId);
      }
      const { mode } = state;
      const system = currentSystem(state);
      if (mode.kind === 'orbiting') {
        const pose = orbitPose(findPlanet(system, mode.planetId), state.time, mode.phase);
        if (state.jump?.warp && isBlackHole(system)) {
          // Dragged in: the ship spirals down from its orbit onto the hole at the centre.
          const t = Math.min(1, (state.time - state.jump.startedAt) / WARP_SECONDS);
          const pull = t * t * (3 - 2 * t);
          const turn = pull * Math.PI * 5;
          const dx = pose.position.x;
          const dy = pose.position.y;
          const k = 1 - pull;
          const position = {
            x: (dx * Math.cos(turn) - dy * Math.sin(turn)) * k,
            y: (dx * Math.sin(turn) + dy * Math.cos(turn)) * k
          };
          setPose({ position, heading: Math.atan2(dy, dx) + turn + Math.PI / 2 });
          return;
        }
        setPose(pose);
        return;
      }
      const flight = flightPose(system, mode, state.time, state.shipHeading);
      setPose(flight.pose);
      if (!flight.arrived) return;
      const { planetId } = mode.target;
      state.mode = { kind: 'orbiting', planetId, phase: orbitPhaseAt(mode.approach, state.time) };
      const cache = state.caches.find((c) => c.planetId === planetId);
      if (cache) {
        state.caches = state.caches.filter((c) => c !== cache);
        // The scout's eye gets more out of a pod of credits.
        const found =
          cache.kind === 'credits'
            ? {
                ...cache,
                amount: Math.round(cache.amount * (1 + crewBonus(state.crew).explore))
              }
            : cache;
        const collected = collectCache(state.ship, found);
        state.ship = collected.ship;
        fx({ kind: 'cache', cache: found, got: collected.got });
      }
      say(null);
    },

    /** The ship is always orbiting a planet or flying to one: there is no flying to a point. */
    flyToPlanet: (planetId: string) => flyTo({ kind: 'planet', planetId }),

    /** Dives into the black hole the ship orbits: it comes out of the hole's twin, far away. */
    diveBlackHole() {
      if (state.view !== 'system' || state.jump || state.encounter || state.battle) return;
      const system = currentSystem(state);
      if (!isBlackHole(system) || !system.twinId || state.mode.kind !== 'orbiting') return;
      state.docked = false;
      state.jump = {
        fromSystemId: system.id,
        toSystemId: system.twinId,
        startedAt: state.time,
        warp: true
      };
      fx({ kind: 'jump' });
      select(null);
      state.destination = null;
      say(null);
    },

    dock() {
      if (state.encounter || state.battle || state.jump) return;
      const planet = orbitingPlanet(state);
      const market = planet && marketAt(planet);
      if (!planet || !market) return say(null);
      const faction = localFaction(state);
      if (
        market.kind === 'settlement' &&
        faction &&
        reputationWith(state.reputation, faction.id) < HOSTILE_BELOW
      )
        return say(null);
      state.docked = true;
      if (market.kind === 'settlement' && !state.known.has(state.systemId))
        state.known = new Set([...state.known, state.systemId]);
      if (market.kind === 'settlement' && !state.offers[planet.id]) {
        const offers = contractsOffered(
          galaxy,
          currentSystem(state),
          planet.id,
          planet.name,
          market.civilization.techLevel,
          state.ship,
          state.jumps
        ).map((c) => ({
          ...c,
          reward: Math.round((c.reward * (1 + (localStanding(state)?.contractBonus ?? 0))) / 5) * 5
        }));
        state.offers = { ...state.offers, [planet.id]: offers };
      }
      const poster = localFaction(state);
      if (market.kind === 'settlement' && poster && !state.bountyOffers[planet.id]) {
        const bounty = bountyOffered(
          galaxy,
          currentSystem(state),
          planet.id,
          state.jumps,
          state.ship,
          {
            id: poster.id,
            name: poster.name,
            militarist: poster.ethos === 'militarist'
          }
        );
        state.bountyOffers = { ...state.bountyOffers, [planet.id]: bounty ? [bounty] : [] };
      }
      if (market.kind === 'settlement' && !state.recruits[planet.id])
        state.recruits = {
          ...state.recruits,
          [planet.id]: recruitsAt(seed, planet.id, state.jumps, market.civilization.techLevel)
        };
      say(null);
    },
    /** Sends a gift to the faction of the settlement the ship is docked at: standing rises. */
    sendGift() {
      const { market } = docked();
      const faction = localFaction(state);
      if (market.kind !== 'settlement' || !faction) return say('Nobody here to receive a gift.');
      const cost = giftCost(
        currentSystem(state).tier,
        reputationWith(state.reputation, faction.id)
      );
      if (cost > state.ship.credits) return say('Not enough credits.');
      state.ship = { ...state.ship, credits: state.ship.credits - cost };
      shiftReputation(faction.id, GIFT_GAIN);
      fx({ kind: 'gift', faction, cost });
      say(null);
    },
    /** Pays the fine that lifts a hostile faction's docking ban: the standing goes back to wary. */
    payAmnesty() {
      const faction = localFaction(state);
      if (!faction || reputationWith(state.reputation, faction.id) >= HOSTILE_BELOW) return;
      const fee = amnestyFee(currentSystem(state).tier);
      if (state.ship.credits < fee) return say(null);
      state.ship = { ...state.ship, credits: state.ship.credits - fee };
      shiftReputation(faction.id, HOSTILE_BELOW + 5 - reputationWith(state.reputation, faction.id));
      say(null);
    },
    undock() {
      state.docked = false;
      say(null);
    },

    showGalaxy() {
      state.docked = false;
      state.view = 'galaxy';
      select(null);
      say(null);
    },
    showSystem() {
      if (state.jump) return;
      state.view = 'system';
      say(null);
    },
    selectSystem(systemId: string | null) {
      if (state.jump) return;
      select(systemId);
      publish();
    },
    /**
     * Starts a jump: the ship arrives `JUMP_SECONDS` later,
     * still on the galaxy map. Selecting systems and leaving the map wait for the arrival.
     */
    jumpTo(systemId: string) {
      if (state.jump || state.encounter || state.battle) return;
      const to = findSystem(galaxy, systemId);
      const result = jump(state.ship, currentSystem(state), to);
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      state.jump = { fromSystemId: state.systemId, toSystemId: to.id, startedAt: state.time };
      fx({ kind: 'jump' });
      state.docked = false;
      const destination = state.destination;
      select(null);
      // Jumping toward a farther destination keeps it for the next hop.
      state.destination = destination && destination !== to.id ? destination : null;
      say(null);
    },

    buy(resource: ResourceId, qty: number) {
      const { planet, market, stock } = docked();
      const result = buy(state.ship, market, currentSystem(state).economy, stock, resource, qty);
      if (result.ok) state.stocks = { ...state.stocks, [planet.id]: result.stock };
      applyTrade(result);
    },
    sell(resource: ResourceId, qty: number) {
      const { market } = docked();
      const result = sell(
        state.ship,
        market,
        currentSystem(state).economy,
        resource,
        qty,
        saleBonusFor(state)
      );
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      const profit = Math.max(0, result.profit);
      const faction = market.kind === 'settlement' ? localFaction(state) : null;
      const rep =
        faction && result.profit > 0
          ? shiftReputation(faction.id, faction.ethos === 'mercantile' ? 2 : 1)
          : 0;
      fx({ kind: 'sale', resource, qty, profit: result.profit, rep });
      if (result.profit > 0) train('trader', Math.min(150, Math.max(3, result.profit / 5)));
      progress({ profit, sales: 1, bestSale: profit });
      say(null);
    },
    repair: () => applyTrade(repair(state.ship, dockedCivilization().civilization)),
    /**
     * Buys the module offered at `index` in this shipyard's catalogue: fitted at once in the best
     * slot for it with `fit` (the module it replaces goes to the hold), else stored in the hold.
     */
    buyModule(index: number, fit: boolean) {
      const { planet, civilization } = dockedCivilization();
      const offer = modulesForSale(state, planet.id, civilization)[index];
      if (!offer) return say('That module is not sold here.');
      const result = buyModule(state.ship, civilization, offer, fit);
      if (!result.ok) return say(result.reason);
      const faction = localFaction(state);
      if (faction) shiftReputation(faction.id, 2);
      state.ship = result.ship;
      fx({
        kind: 'module',
        change: fit ? 'fitted' : 'bought',
        name: offer.name,
        module: offer.module,
        credits: -offer.price
      });
      progress({ parts: 1 });
      say(null);
    },
    /** Sells the module stored at `index` in the hold to this shipyard. */
    sellModule(index: number) {
      const { civilization } = dockedCivilization();
      const module = state.ship.stored[index];
      const before = state.ship.credits;
      const result = sellModule(state.ship, civilization, index);
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      if (module)
        fx({
          kind: 'module',
          change: 'sold',
          name: moduleName(module),
          module,
          credits: state.ship.credits - before
        });
      say(null);
    },
    /** Fits the module stored at `index` in `slot`: allowed anywhere but in a fight. */
    fitModule(index: number, slot: SlotId) {
      if (state.battle) return say('Not in the middle of a fight.');
      const module = state.ship.stored[index];
      const result = fitModule(state.ship, index, slot);
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      if (module)
        fx({ kind: 'module', change: 'fitted', name: moduleName(module), module, credits: 0 });
      say(null);
    },
    /** Takes the module out of `slot` into the hold. */
    unfitModule(slot: SlotId) {
      if (state.battle) return say('Not in the middle of a fight.');
      const module = state.ship.fitted[slot];
      const result = unfitModule(state.ship, slot);
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      if (module)
        fx({ kind: 'module', change: 'stored', name: moduleName(module), module, credits: 0 });
      say(null);
    },
    /** Throws the module stored at `index` out of the airlock. */
    jettison(index: number) {
      const result = jettison(state.ship, index);
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      say(null);
    },
    /** Changes the hull shape or paint, for a price, at the shipyard the ship is docked at. */
    refit(look: ShipLook) {
      const { planet, civilization } = dockedCivilization();
      const offered = hullsOffered(galaxy.seed, planet.id, civilization.techLevel);
      applyTrade(refit(state.ship, civilization, offered, look));
    },
    /** Raises the stake in the refinery of the producing settlement the ship is docked at. */
    invest() {
      const { planet, civilization } = dockedCivilization();
      if (!civilization.produces) return say('This settlement has no refinery to invest in.');
      const faction = localFaction(state);
      if (!faction) return say('Independent worlds sell no stakes: nobody would honour them.');
      if (standingFor(reputationWith(state.reputation, faction.id)).id !== 'allied')
        return say(`The ${faction.name} sells stakes only to its allies.`);
      const held = state.holdings.find((h) => h.planetId === planet.id);
      const level = held?.level ?? 0;
      if (level >= MAX_STAKE) return say('You already own the largest stake.');
      const cost = stakeCost(civilization.techLevel, level);
      if (cost > state.ship.credits) return say('Not enough credits.');
      const holding = {
        planetId: planet.id,
        factionId: faction.id,
        planetName: planet.name,
        systemName: currentSystem(state).name,
        techLevel: civilization.techLevel,
        level: level + 1
      };
      state.ship = { ...state.ship, credits: state.ship.credits - cost };
      state.holdings = [...state.holdings.filter((h) => h.planetId !== planet.id), holding];
      fx({ kind: 'stake', holding });
      checkAchievements();
      say(null);
    },
    /** Builds a refinery outpost on the planet the ship orbits. */
    buildOutpost() {
      const planet = orbitingPlanet(state);
      if (!planet || state.jump || state.battle || state.encounter) return;
      const result = buildOutpost(
        state.ship,
        currentSystem(state),
        planet,
        state.outposts,
        state.jumps,
        spaceOf(galaxy, currentSystem(state)).kind === 'void'
      );
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      state.outposts = [...state.outposts, result.outpost];
      fx({ kind: 'outpost', change: 'built', outpost: result.outpost, qty: 0 });
      checkAchievements();
      say(null);
    },
    /** Upgrades the outpost on the planet the ship orbits. */
    upgradeOutpost() {
      const outpost = outpostHere();
      if (!outpost) return;
      const result = upgradeOutpost(state.ship, outpost, state.jumps);
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      replaceOutpost(result.outpost);
      fx({ kind: 'outpost', change: 'upgraded', outpost: result.outpost, qty: 0 });
      checkAchievements();
      say(null);
    },
    /** Loads the gas the outpost on the orbited planet has stored. */
    collectOutpost() {
      const outpost = outpostHere();
      if (!outpost) return;
      const result = collectOutpost(state.ship, outpost, state.jumps);
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      replaceOutpost(result.outpost);
      fx({ kind: 'outpost', change: 'collected', outpost: result.outpost, qty: result.qty });
      say(null);
    },
    /** Takes on the bounty posted where the ship is docked. */
    acceptBounty(id: string) {
      const { planet } = docked();
      const bounty = state.bountyOffers[planet.id]?.find((b) => b.id === id);
      if (!bounty) return say('That bounty is no longer posted.');
      if (state.bounties.length >= BOUNTY_SLOTS)
        return say(`You can hunt at most ${BOUNTY_SLOTS} bounties at once.`);
      state.bounties = [...state.bounties, bounty];
      state.bountyOffers = {
        ...state.bountyOffers,
        [planet.id]: state.bountyOffers[planet.id]!.filter((b) => b.id !== id)
      };
      say(null);
    },
    /** Signs on a recruit waiting where the ship is docked, for their fee. One officer per role. */
    hire(id: string) {
      const { planet } = dockedCivilization();
      const recruit = state.recruits[planet.id]?.find((r) => r.id === id);
      if (!recruit) return say('That recruit has moved on.');
      const taken = state.crew.find((m) => m.role === recruit.role);
      if (taken)
        return say(`You already have a ${ROLES[recruit.role].name.toLowerCase()}: ${taken.name}.`);
      if (recruit.fee > state.ship.credits) return say('Not enough credits.');
      const { fee, ...member } = recruit;
      state.ship = { ...state.ship, credits: state.ship.credits - fee };
      state.crew = [...state.crew, member];
      state.recruits = {
        ...state.recruits,
        [planet.id]: state.recruits[planet.id]!.filter((r) => r.id !== id)
      };
      fx({ kind: 'crew', change: 'hired', member });
      checkAchievements();
      say(null);
    },
    /** Lets a crew member go. */
    dismiss(id: string) {
      const member = state.crew.find((m) => m.id === id);
      if (!member) return;
      state.crew = state.crew.filter((m) => m.id !== id);
      say(null);
    },
    /** Takes on a contract posted where the ship is docked. */
    acceptContract(id: string) {
      const { planet } = docked();
      const offer = state.offers[planet.id]?.find((c) => c.id === id);
      if (!offer) return say('That contract is no longer posted.');
      if (state.contracts.length >= CONTRACT_SLOTS)
        return say(`You can run at most ${CONTRACT_SLOTS} contracts at once.`);
      state.contracts = [...state.contracts, offer];
      state.offers = {
        ...state.offers,
        [planet.id]: state.offers[planet.id]!.filter((c) => c.id !== id)
      };
      say(null);
    },
    /** Hands over a contract's gas at a settlement of its destination. */
    deliverContract(id: string) {
      const { market } = docked();
      const contract = state.contracts.find((c) => c.id === id);
      if (!contract) return say('No such contract.');
      if (market.kind !== 'settlement') return say('Deliveries go to a settlement.');
      const cost = (state.ship.paid[contract.resource] ?? 0) * contract.qty;
      const result = deliver(state.ship, contract, state.systemId, state.jumps);
      if (!result.ok) return say(result.reason);
      state.ship = result.ship;
      state.contracts = state.contracts.filter((c) => c.id !== id);
      const profit = Math.max(0, Math.round(contract.reward - cost));
      const client = localFaction(state);
      if (client) shiftReputation(client.id, client.ethos === 'zealot' ? 8 : 4);
      fx({ kind: 'contract', contract, profit });
      progress({ contracts: 1, rushes: contract.rush ? 1 : 0, profit });
      say(null);
    },
    /** Answers the encounter met on arrival: accept (pay, salvage, answer) or refuse (run, leave). */
    resolveEncounter(choice: EncounterChoice) {
      if (!state.encounter) return;
      const encounter = state.encounter;
      const fight = (options: { bounty: number; escape: number; factionId: string | null }) => {
        const foe = encounterFoe(state);
        if (!foe) return null;
        const crew = crewBonus(state.crew);
        return startBattle(state.ship, foe, {
          ...options,
          escape: Math.min(0.95, options.escape + crew.escape),
          boost: { attack: crew.attack, shield: crew.shield, dodge: crew.escape / 2 }
        });
      };
      const escape = shipStats(state.ship).escape;
      if (encounter.kind === 'wanted') {
        const bounty = state.bounties.find((b) => b.id === encounter.bountyId);
        const battle =
          choice === 'accept' && bounty
            ? fight({ bounty: bounty.reward, escape: 0.35 + escape, factionId: bounty.factionId })
            : null;
        state.encounter = null;
        if (battle && bounty) state.battle = { ...battle, bountyId: bounty.id };
        return say(null);
      }
      if (choice === 'accept' && encounter.kind === 'skirmish') {
        // Joining a skirmish: a fight against the enemy's raider, for the patrol's reward.
        const battle = fight({
          bounty: encounter.reward,
          escape: 0.4 + escape,
          factionId: encounter.enemyId
        });
        state.encounter = null;
        if (battle) state.battle = { ...battle, allyId: encounter.allyId };
        return say(null);
      }
      if (choice === 'refuse' && (encounter.kind === 'pirates' || encounter.kind === 'patrol')) {
        // Refusing pirates or a patrol means a fight.
        const pirates = encounter.kind === 'pirates';
        state.battle = fight({
          bounty: pirates ? encounter.bounty : Math.round(encounter.fine * 0.8),
          escape: pirates ? encounter.escape : 0.3 + escape,
          factionId: pirates ? (localTerritory(state)?.id ?? null) : encounter.factionId
        });
        state.encounter = null;
        return say(null);
      }
      const random = createRandom(hashSeed(seed, 'resolve', state.jumps, choice));
      const result = resolveEncounter(state.encounter, choice, state.ship, random);
      if (!result.ok) return say(result.reason);
      const met = state.encounter;
      const hullBefore = state.ship.hull;
      state.ship = result.ship;
      if (!result.rescued) weathered(hullBefore);
      state.encounter = null;
      fx({ kind: 'notice', tone: result.tone, title: result.title, detail: result.detail });
      if (met.kind === 'patrol') shiftReputation(met.factionId, 6);
      progress({ encounters: result.rescued ? 0 : 1 });
      say(null);
    },
    /** Plays one round of the battle under way. */
    battleAction(action: BattleAction, target?: Subsystem) {
      const battle = state.battle;
      if (!battle || battle.outcome) return;
      const random = createRandom(hashSeed(seed, 'battle', state.jumps, battle.round, action));
      const result = battleRound(battle, state.ship, action, random, target);
      const hullBefore = state.ship.hull;
      state.battle = result.battle;
      state.ship = result.ship;
      weathered(hullBefore);
      const { outcome, foe, bounty, factionId } = result.battle;
      if (!outcome) return say(null);
      const pirates = foe.kind === 'pirates';
      const militarist =
        factionId !== null && findFaction(galaxy, factionId).ethos === 'militarist';
      const wanted = result.battle.bountyId
        ? state.bounties.find((b) => b.id === result.battle.bountyId)
        : undefined;
      if (wanted && outcome === 'won') {
        state.bounties = state.bounties.filter((b) => b !== wanted);
        fx({ kind: 'bounty', change: 'claimed', bounty: wanted });
        progress({ bounties: 1 });
      }
      if (outcome === 'won' || outcome === 'routed') {
        const credits =
          outcome === 'won'
            ? Math.round(bounty * (result.battle.boarded ? BOARDING_BONUS : 1))
            : Math.round(bounty / 2);
        state.ship = { ...state.ship, credits: state.ship.credits + credits };
        fx({ kind: 'battle', outcome, foe: foe.name, credits });
        // Pirates downed please the local power; downing a patrol angers its own.
        const rep = pirates ? (militarist ? 8 : 4) : -8;
        if (factionId) shiftReputation(factionId, outcome === 'won' ? rep : rep / 2);
        // A skirmish won for an ally: its standing rises on top of the spillover.
        if (result.battle.allyId) shiftReputation(result.battle.allyId, outcome === 'won' ? 6 : 3);
        train('gunner', outcome === 'won' ? 60 : 30);
        progress({ encounters: 1, victories: 1 });
      } else if (outcome === 'lost') {
        state.ship = rescue(state.ship);
        fx({ kind: 'battle', outcome, foe: foe.name, credits: 0 });
        fx({ kind: 'notice', tone: 'bad', title: 'Shot down', detail: RESCUE_DETAIL });
      } else {
        fx({ kind: 'battle', outcome, foe: foe.name, credits: 0 });
        train('pilot', 40);
        progress({ encounters: 1 });
      }
      say(null);
    },
    /** Dismisses a finished battle's result. */
    closeBattle() {
      if (!state.battle?.outcome) return;
      state.battle = null;
      say(null);
    },
    dismissMessage: () => say(null)
  };
}
