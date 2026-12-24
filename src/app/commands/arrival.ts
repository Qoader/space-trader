import { orbitPhaseAt, orbitPose } from '../../domain/travel/flight';
import { outermostPlanet, type StarSystem } from '../../domain/world/system';
import { findSystem } from '../../domain/world/galaxy';
import { planetPosition } from '../../domain/world/bodies';
import { restockSystem } from '../../domain/trade/market';
import { diveDamage } from '../../domain/travel/singularities';
import {
  firstContactReward,
  isIndependent,
  neighbours,
  type Faction
} from '../../domain/politics/factions';
import { territoryOf } from '../../domain/politics/territory';
import { crewBonus, totalWages, wageOf } from '../../domain/crew/crew';
import {
  HOSTILE_BELOW,
  meet,
  reputationWith,
  standingFor,
  VENGEFUL_BELOW
} from '../../domain/politics/reputation';
import { distance } from '../../core/vector';
import { isExpired } from '../../domain/trade/contracts';
import {
  encounterOnArrival,
  patrolOnArrival,
  reprisalOnArrival,
  hunterOnArrival,
  skirmishOnArrival,
  type Encounter,
  type Law
} from '../../domain/travel/encounters';
import { cachesFor } from '../../domain/travel/caches';
import { faded } from '../../domain/travel/infamy';
import { marqueExpired } from '../../domain/politics/marque';
import { bountyExpired } from '../../domain/travel/bounties';
import { storageOf, storedAt } from '../../domain/trade/outposts';
import { totalDividends } from '../../domain/economy/investments';
import { shipStats } from '../../domain/ship/ship';
import { currentSystem } from '../state';
import { localTerritory, trafficHere } from '../local';
import { withHostileBounty } from '../foes';
import type { CommandContext } from './context';

/**
 * Ends the jump under way: everything that happens on arrival in `systemId`, in order. The ship
 * arrives orbiting the system's outermost planet, on the side facing away from the star.
 */
export function arrive(ctx: CommandContext, systemId: string) {
  const { state, galaxy, seed } = ctx;
  const to = findSystem(galaxy, systemId);
  const from = currentSystem(state);
  const fromTerritory = localTerritory(state);
  if (state.jump?.warp) tidalDamage(ctx, from, to);
  state.jump = null;
  state.systemId = to.id;
  const discovered = !state.visited.has(to.id);
  state.visited.add(to.id);
  if (discovered) ctx.fx({ kind: 'discovery', systemName: to.name });
  const territory = territoryOf(galaxy, to);
  enterTerritory(ctx, to, territory, fromTerritory, discovered);
  ctx.driftStandings();
  state.infamy = faded(state.infamy);
  const dividends = totalDividends(state.holdings, state.reputation);
  if (dividends > 0) {
    ctx.pay(-dividends);
    ctx.fx({ kind: 'dividend', amount: dividends });
  }
  ctx.progress({
    profit: dividends,
    visited: discovered ? 1 : 0,
    farthest: Math.round(distance(to.position, { x: 0, y: 0 }))
  });
  state.jumps++;
  state.stocks = restockSystem(to, seed, state.jumps);
  state.traffic = trafficHere(galaxy, to, state.jumps, state.reputation);
  state.offers = {};
  state.recruits = {};
  state.soldOut = {};
  state.bountyOffers = {};
  announceFullOutposts(ctx);
  expireJobs(ctx);
  payCrew(ctx);
  ctx.train('pilot', 12);
  if (discovered) ctx.train('scout', 30);
  state.encounter = withHostileBounty(state, encounterFor(ctx, to, territory));
  // Caches are scattered on the first visit only; the ones left behind wait for the next.
  if (discovered) state.caches = [...state.caches, ...cachesFor(seed, to, state.jumps, state.ship)];
  placeShip(ctx, to);
  // On a route, the destination is selected again for the next hop.
  const destination = state.destination;
  ctx.select(destination && destination !== to.id ? destination : null);
  ctx.say(null);
}

/** A dive out of a black hole tears some hull off. */
function tidalDamage(ctx: CommandContext, from: StarSystem, to: StarSystem) {
  const { state } = ctx;
  const damage = diveDamage(state.ship, state.jumps, ctx.seed);
  state.ship = { ...state.ship, hull: state.ship.hull - damage };
  ctx.fx({
    kind: 'warp',
    systemName: to.name,
    distance: Math.round(distance(from.position, to.position)),
    damage
  });
  ctx.progress({ warps: 1 });
}

/** Meeting the power whose territory `to` lies in: first contact pays, scholars like explorers. */
function enterTerritory(
  ctx: CommandContext,
  to: StarSystem,
  territory: Faction | null,
  fromTerritory: Faction | null,
  discovered: boolean
) {
  const { state } = ctx;
  if (territory) state.reputation = meet(state.reputation, territory.id);
  if (territory && !state.contacts.has(territory.id)) {
    // First contact with a power: its envoys pay for the star charts you bring.
    state.contacts = new Set([...state.contacts, territory.id]);
    const credits = firstContactReward(to.tier);
    ctx.pay(-credits);
    ctx.fx({ kind: 'contact', faction: territory, credits });
    ctx.checkAchievements();
  }
  if (territory?.id !== fromTerritory?.id)
    ctx.fx({
      kind: 'territory',
      faction: territory,
      standing: territory && standingFor(reputationWith(state.reputation, territory.id))
    });
  if (territory && discovered && territory.ethos === 'scholarly')
    ctx.shiftReputation(territory.id, 2);
}

/** Announces the outposts whose store filled up with this jump. */
function announceFullOutposts(ctx: CommandContext) {
  const { state } = ctx;
  for (const outpost of state.outposts) {
    const cap = storageOf(outpost.level);
    if (storedAt(outpost, state.jumps - 1) < cap && storedAt(outpost, state.jumps) >= cap)
      ctx.fx({ kind: 'outpost', change: 'full', outpost, qty: cap });
  }
}

/**
 * Drops the bounties, contracts and letters of marque that ran out of jumps; a lost delivery
 * angers its client.
 */
function expireJobs(ctx: CommandContext) {
  const { state, galaxy } = ctx;
  for (const bounty of state.bounties.filter((b) => bountyExpired(b, state.jumps)))
    ctx.fx({ kind: 'bounty', change: 'expired', bounty });
  state.bounties = state.bounties.filter((b) => !bountyExpired(b, state.jumps));
  for (const contract of state.contracts.filter((c) => isExpired(c, state.jumps))) {
    ctx.fx({ kind: 'expired', contract });
    const client = territoryOf(galaxy, findSystem(galaxy, contract.toSystemId));
    if (client) ctx.shiftReputation(client.id, -5);
  }
  state.contracts = state.contracts.filter((c) => !isExpired(c, state.jumps));
  state.marques = state.marques.filter((m) => !marqueExpired(m, state.jumps));
}

/**
 * Pays the crew's wages for a jump, and lets the engineer patch the hull. Whoever cannot be paid
 * walks off, dearest first.
 */
function payCrew(ctx: CommandContext) {
  const { state } = ctx;
  while (state.crew.length > 0 && totalWages(state.crew) > state.ship.credits) {
    const dearest = state.crew.reduce((a, b) => (wageOf(b) > wageOf(a) ? b : a));
    state.crew = state.crew.filter((m) => m !== dearest);
    ctx.fx({ kind: 'crew', change: 'left', member: dearest });
  }
  const stats = shipStats(state.ship);
  const repair = crewBonus(state.crew).repair + stats.jumpRepair;
  state.ship = {
    ...state.ship,
    credits: state.ship.credits - totalWages(state.crew),
    hull: Math.min(stats.maxHull, state.ship.hull + repair)
  };
}

/** Who keeps order in `system`: its territory's patrols, nobody, or nobody among independents. */
function lawOf(ctx: CommandContext, system: StarSystem, territory: Faction | null): Law {
  if (territory)
    return standingFor(reputationWith(ctx.state.reputation, territory.id)).id === 'allied'
      ? 'escorted'
      : 'patrolled';
  return isIndependent(ctx.galaxy, system) ? 'lawless' : 'unpatrolled';
}

/**
 * What meets the ship on arrival, most pressing first: a wanted captain hiding here, the hunters
 * of a power out for the captain's blood, a patrol of an unfriendly power, a skirmish with its
 * enemies, a bounty hunter after a notorious captain, or the chance encounter of the jump.
 */
function encounterFor(
  ctx: CommandContext,
  to: StarSystem,
  territory: Faction | null
): Encounter | null {
  const { state, galaxy, seed } = ctx;
  const wanted = state.bounties.find((b) => b.systemId === to.id);
  if (wanted)
    return { kind: 'wanted', bountyId: wanted.id, target: wanted.target, reward: wanted.reward };
  if (territory) {
    const mood = reputationWith(state.reputation, territory.id);
    const reprisal =
      mood <= VENGEFUL_BELOW
        ? reprisalOnArrival(seed, state.jumps, state.ship, to, territory)
        : null;
    if (reprisal) return reprisal;
    const patrol =
      mood < -10
        ? patrolOnArrival(
            seed,
            state.jumps,
            to,
            territory,
            mood < HOSTILE_BELOW ? 'hostile' : 'wary'
          )
        : null;
    if (patrol) return patrol;
    const skirmish = skirmishOnArrival(seed, state.jumps, to, territory, () =>
      neighbours(galaxy, territory)
        .filter((n) => n.relation === 'war')
        .map((n) => n.faction)
    );
    if (skirmish) return skirmish;
  }
  const hunter = hunterOnArrival(seed, state.jumps, state.ship, to, state.infamy);
  if (hunter) return hunter;
  const law = lawOf(ctx, to, territory);
  return encounterOnArrival(seed, state.jumps, state.ship, to, law, state.infamy);
}

/** Puts the ship in orbit around `to`'s outermost planet, on the side away from the star. */
function placeShip(ctx: CommandContext, to: StarSystem) {
  const { state } = ctx;
  const planet = outermostPlanet(to);
  const p = planetPosition(planet, state.time);
  const phase = orbitPhaseAt(Math.atan2(p.y, p.x), state.time);
  state.mode = { kind: 'orbiting', planetId: planet.id, phase };
  ctx.setPose(orbitPose(planet, state.time, phase));
  state.docked = false;
}
