import { findPlanet, type StarSystem } from '../domain/world/system';
import { findSystem, type Galaxy } from '../domain/world/galaxy';
import { type Planet } from '../domain/world/bodies';
import type { ShipMode } from '../domain/travel/flight';
import { marketAt, type Market, type Stock, type SystemStocks } from '../domain/trade/market';
import type { Ship } from '../domain/ship/ship';
import { partKey, partsOffered, type PartOffer } from '../domain/ship/shipyard';
import type { Civilization } from '../domain/economy/civilizations';
import type { Vec2 } from '../core/vector';
import type { Career, Goal, Rank } from '../domain/career/career';
import type { ResourceId } from '../domain/economy/resources';
import type { Contract } from '../domain/trade/contracts';
import type { Encounter } from '../domain/travel/encounters';
import type { Battle, BattleOutcome } from '../domain/travel/combat';
import { crewBonus, type CrewMember, type Recruit } from '../domain/crew/crew';
import type { Streak } from '../domain/career/streak';
import type { Cache } from '../domain/travel/caches';
import type { Boom } from '../domain/trade/booms';
import type { Holding } from '../domain/economy/investments';
import type { Anomaly } from '../domain/travel/anomalies';
import type { Outpost } from '../domain/trade/outposts';
import type { Bounty } from '../domain/travel/bounties';
import type { Reputation, Standing } from '../domain/politics/reputation';
import { factionOf, territoryOf, type Faction } from '../domain/politics/factions';
import { reputationWith, standingFor } from '../domain/politics/reputation';
import { RESOURCES } from '../domain/economy/resources';
import { rankFor, saleBonus } from '../domain/career/career';
import { streakBonus } from '../domain/career/streak';
import { boomBonus } from '../domain/trade/booms';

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
 * Something the UI celebrates once: a sale's profit, a goal reached, a rank gained. Not saved;
 * ids only grow, so the UI plays each event it has not seen yet.
 */
export type FxEvent = { id: number } & (
  | { kind: 'sale'; resource: ResourceId; qty: number; profit: number; rep?: number }
  | { kind: 'goal'; goal: Goal }
  | { kind: 'rank'; rank: Rank; bonus: number; perk: string | null }
  | { kind: 'discovery'; systemName: string; xp: number }
  | { kind: 'contract'; contract: Contract; profit: number }
  | { kind: 'expired'; contract: Contract }
  | { kind: 'jump' }
  | { kind: 'achievement'; name: string; detail: string; icon: string; xp: number }
  | { kind: 'anomaly'; anomaly: Anomaly; systemName: string }
  | { kind: 'dividend'; amount: number }
  | { kind: 'standing'; faction: Faction; standing: Standing; up: boolean }
  | { kind: 'territory'; faction: Faction; standing: Standing }
  | { kind: 'battle'; outcome: BattleOutcome; foe: string; credits: number }
  | {
      kind: 'outpost';
      change: 'built' | 'upgraded' | 'collected' | 'full';
      outpost: Outpost;
      qty: number;
    }
  | { kind: 'bounty'; change: 'claimed' | 'expired'; bounty: Bounty }
  | { kind: 'warp'; systemName: string; distance: number; damage: number; xp: number }
  | { kind: 'crew'; change: 'promoted' | 'hired' | 'left'; member: CrewMember }
  | { kind: 'stake'; holding: Holding }
  | { kind: 'boom'; boom: Boom }
  | { kind: 'cache'; cache: Cache; got: number }
  | { kind: 'streak'; count: number; bonus: number }
  | { kind: 'streak-lost'; count: number }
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
  /** Shipyard parts bought so far (`partKey`): each was a single unit, so it is never on sale again. */
  soldParts: Set<string>;
  career: Career;
  streak: Streak;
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
  /** Stakes in refineries: each pays a dividend on every jump. */
  holdings: Holding[];
  /** Market booms running across the galaxy. */
  booms: Boom[];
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

/**
 * The parts the shipyard on `planetId` still sells: those it was generated with, less any bought,
 * at the price the captain's standing with the local faction gets.
 */
export function partsForSale(state: GameState, planetId: string, civ: Civilization): PartOffer[] {
  if (!civ.hasShipyard) return [];
  const discount = localStanding(state)?.discount ?? 0;
  return partsOffered(state.galaxy.seed, planetId, civ.techLevel)
    .filter((offer) => !state.soldParts.has(partKey(planetId, offer.slot)))
    .map((offer) => ({ ...offer, price: Math.round((offer.price * (1 - discount)) / 10) * 10 }));
}

/** The faction the current system's settlements answer to, or null in an empty system. */
export const localFaction = (state: GameState): Faction | null =>
  factionOf(state.galaxy.seed, currentSystem(state));

/** The faction whose territory the ship is in, inhabited system or not. */
export const localTerritory = (state: GameState): Faction =>
  territoryOf(state.galaxy.seed, currentSystem(state));

/** The captain's standing with the local faction, or null in an empty system. */
export function localStanding(state: GameState) {
  const faction = localFaction(state);
  return faction ? standingFor(reputationWith(state.reputation, faction.id)) : null;
}

/**
 * What sales of `resource` here pay on top of the market price: rank, streak, the standing with
 * the local faction, and any boom in this system.
 */
export const saleBonusFor = (state: GameState, resource: ResourceId): number =>
  saleBonus(rankFor(state.career.xp)) +
  streakBonus(state.streak) +
  (localStanding(state)?.saleBonus ?? 0) +
  crewBonus(state.crew).saleBonus +
  boomBonus(state.booms, state.systemId, RESOURCES[resource].colour);
