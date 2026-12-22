import { findPlanet, type StarSystem } from '../domain/world/system';
import { findSystem, type Galaxy } from '../domain/world/galaxy';
import { type Planet } from '../domain/world/bodies';
import type { ShipMode } from '../domain/travel/flight';
import { marketAt, type Market, type Stock, type SystemStocks } from '../domain/trade/market';
import type { Ship } from '../domain/ship/ship';
import { catalogue, type ModuleOffer } from '../domain/ship/shipyard';
import type { DoctrineId } from '../domain/ship/doctrines';
import type { Module } from '../domain/ship/modules';
import type { Civilization } from '../domain/economy/civilizations';
import type { Vec2 } from '../core/vector';
import type { Career, Goal } from '../domain/career/career';
import type { ResourceId } from '../domain/economy/resources';
import type { Contract } from '../domain/trade/contracts';
import type { Encounter } from '../domain/travel/encounters';
import { makeFoe, type Battle, type BattleOutcome, type Foe } from '../domain/travel/combat';
import { createRandom, hashSeed } from '../core/random';
import { crewBonus, type CrewMember, type Recruit } from '../domain/crew/crew';
import type { Cache } from '../domain/travel/caches';
import type { Holding } from '../domain/economy/investments';
import type { Anomaly } from '../domain/travel/anomalies';
import type { Outpost } from '../domain/trade/outposts';
import type { Bounty } from '../domain/travel/bounties';
import type { Reputation, Standing } from '../domain/politics/reputation';
import {
  BLACK_MARKET_BONUS,
  factionOf,
  findFaction,
  type PoliticalNews,
  isIndependent,
  type Faction
} from '../domain/politics/factions';
import { territoryOf } from '../domain/politics/territory';
import { reputationWith, standingFor } from '../domain/politics/reputation';

export type View = 'system' | 'galaxy';

/** A jump under way: the ship charges, then crosses the galaxy map, then arrives. */
export type JumpInProgress = {
  fromSystemId: string;
  toSystemId: string;
  startedAt: number;
  /** A dive into a black hole: played in the system view, lasting `WARP_SECONDS`. */
  warp?: boolean;
};

/**
 * Something the UI plays once (a sound, particles, coins): a sale's profit, a goal reached. Not
 * saved; ids only grow, so the UI plays each event it has not seen yet.
 */
export type FxEvent = { id: number } & (
  | { kind: 'sale'; resource: ResourceId; qty: number; profit: number; rep?: number }
  | { kind: 'goal'; goal: Goal }
  | { kind: 'discovery'; systemName: string }
  | { kind: 'contract'; contract: Contract; profit: number }
  | { kind: 'expired'; contract: Contract }
  | { kind: 'jump' }
  | { kind: 'achievement'; name: string; detail: string; icon: string }
  | { kind: 'anomaly'; anomaly: Anomaly; systemName: string }
  | { kind: 'dividend'; amount: number }
  | { kind: 'standing'; faction: Faction; standing: Standing; up: boolean }
  | { kind: 'territory'; faction: Faction | null; standing: Standing | null }
  | { kind: 'seized'; faction: Faction; holdings: Holding[]; value: number }
  | { kind: 'contact'; faction: Faction; credits: number }
  | { kind: 'gift'; faction: Faction; cost: number }
  | { kind: 'diplomacy'; news: PoliticalNews }
  | { kind: 'battle'; outcome: BattleOutcome; foe: string; credits: number }
  | {
      kind: 'outpost';
      change: 'built' | 'upgraded' | 'collected' | 'full';
      outpost: Outpost;
      qty: number;
    }
  | { kind: 'bounty'; change: 'claimed' | 'expired'; bounty: Bounty }
  | { kind: 'warp'; systemName: string; distance: number; damage: number }
  | { kind: 'crew'; change: 'promoted' | 'hired' | 'left'; member: CrewMember }
  | { kind: 'stake'; holding: Holding }
  | { kind: 'cache'; cache: Cache; got: number }
  | {
      kind: 'module';
      change: 'bought' | 'fitted' | 'stored' | 'sold';
      name: string;
      module: Module;
      credits: number;
    }
  | { kind: 'notice'; tone: 'good' | 'bad' | 'neutral'; title: string; detail: string }
);

/** One game session's mutable state, owned by the game controller. */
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
  /**
   * The fewest-jumps route to the selected system, as system ids from the current one; null when
   * nothing is selected or no route is found. Not saved.
   */
  route: string[] | null;
  /** Where the captain is heading: re-selected after each hop of a route until reached. */
  destination: string | null;
  /** Set from the jump command until arrival (`JUMP_SECONDS` of game time later). */
  jump: JumpInProgress | null;
  ship: Ship;
  /** Ids of the systems the ship has been to, the current one included. Only grows. */
  visited: Set<string>;
  /** Jumps made so far; seeds each arrival's restock. */
  jumps: number;
  /** Systems whose prices the captain knows: those where the ship has docked at a settlement. */
  known: Set<string>;
  /** Market stocks of the current system. Rebuilt on arrival, so leaving restocks it. */
  stocks: SystemStocks;
  career: Career;
  /** Delivery contracts under way. */
  contracts: Contract[];
  /** Contracts posted at the current system's settlements, by planet, filled on first docking. */
  offers: Record<string, Contract[]>;
  /** Ids of the achievements earned. */
  achievements: Set<string>;
  /** Bounties taken on. */
  bounties: Bounty[];
  /** The bounty each settlement of the current system posts, filled on first docking. */
  bountyOffers: Record<string, Bounty[]>;
  /** Refinery outposts the captain has built. */
  outposts: Outpost[];
  /** Officers aboard, at most one per role. */
  crew: CrewMember[];
  /** Recruits waiting at the current system's settlements, by planet, filled on first docking. */
  recruits: Record<string, Recruit[]>;
  /** Standing with each faction met, −100 to 100. */
  reputation: Reputation;
  /** Factions whose territory the captain has entered: first contact pays once. */
  contacts: Set<string>;
  /** Stakes in refineries: each pays a dividend on every jump. */
  holdings: Holding[];
  /** Salvage caches left in the current system; flying to one's body collects it. */
  caches: Cache[];
  /** What the ship met on arrival, awaiting the captain's choice; blocks docking and jumping. */
  encounter: Encounter | null;
  /** A fight under way (or just ended, until dismissed); blocks docking, flying and jumping. */
  battle: Battle | null;
  /** Recent events for the UI to celebrate, oldest first; only the last few are kept. */
  fx: FxEvent[];
  message: string | null;
};

export const currentSystem = (state: GameState): StarSystem =>
  findSystem(state.galaxy, state.systemId);

export const orbitingPlanet = (state: GameState): Planet | null =>
  state.mode.kind === 'orbiting' ? findPlanet(currentSystem(state), state.mode.planetId) : null;

/** The planet the ship is docked at, its market (settlement or refinery) and stock, or null. */
export function dockedAt(
  state: GameState
): { planet: Planet; market: Market; stock: Stock } | null {
  const planet = state.docked ? orbitingPlanet(state) : null;
  const market = planet && marketAt(planet);
  if (!planet || !market) return null;
  const stock = state.stocks[planet.id];
  if (!stock) throw new Error(`No market stock for ${planet.id}`);
  return { planet, market, stock };
}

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
    (offer) => ({ ...offer, price: Math.round((offer.price * (1 - discount)) / 10) * 10 })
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

/**
 * The foe the current encounter would bring to a fight, if it can come to one: fixed by the
 * galaxy's seed and the jump, so the radar's scan before the fight shows the ship fought.
 */
export function encounterFoe(state: GameState): Foe | null {
  const encounter = state.encounter;
  if (!encounter) return null;
  const random = createRandom(hashSeed(state.galaxy.seed, 'foe', state.jumps));
  const tier = currentSystem(state).tier;
  switch (encounter.kind) {
    case 'pirates':
      return makeFoe(random, 'pirates', tier, 'raider');
    case 'patrol':
      return makeFoe(
        random,
        'patrol',
        tier,
        doctrineOf(findFaction(state.galaxy, encounter.factionId)),
        `${encounter.factionName} patrol`
      );
    case 'skirmish':
      return makeFoe(
        random,
        'patrol',
        tier,
        doctrineOf(findFaction(state.galaxy, encounter.enemyId)),
        `${encounter.enemyName} raider`
      );
    case 'wanted': {
      const bounty = state.bounties.find((b) => b.id === encounter.bountyId);
      return bounty
        ? makeFoe(random, 'pirates', tier, 'raider', bounty.target, bounty.menace)
        : null;
    }
    default:
      return null;
  }
}
