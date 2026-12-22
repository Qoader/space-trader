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
import type { Streak } from '../domain/career/streak';
import type { Cache } from '../domain/travel/caches';
import type { Boom } from '../domain/trade/booms';
import type { Holding } from '../domain/economy/investments';
import type { Anomaly } from '../domain/travel/anomalies';

export type View = 'system' | 'galaxy';

/** A jump under way: the ship charges, then crosses the galaxy map, then arrives. */
export type JumpInProgress = { fromSystemId: string; toSystemId: string; startedAt: number };

/**
 * Something the UI celebrates once: a sale's profit, a goal reached, a rank gained. Not saved;
 * ids only grow, so the UI plays each event it has not seen yet.
 */
export type FxEvent = { id: number } & (
  | { kind: 'sale'; resource: ResourceId; qty: number; profit: number }
  | { kind: 'goal'; goal: Goal }
  | { kind: 'rank'; rank: Rank; bonus: number; perk: string | null }
  | { kind: 'discovery'; systemName: string; xp: number }
  | { kind: 'contract'; contract: Contract; profit: number }
  | { kind: 'expired'; contract: Contract }
  | { kind: 'jump' }
  | { kind: 'achievement'; name: string; detail: string; icon: string; xp: number }
  | { kind: 'anomaly'; anomaly: Anomaly; systemName: string }
  | { kind: 'dividend'; amount: number }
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
  /** Stakes in refineries: each pays a dividend on every jump. */
  holdings: Holding[];
  /** Market booms running across the galaxy. */
  booms: Boom[];
  /** Salvage caches left in the current system; flying to one's body collects it. */
  caches: Cache[];
  /** What the ship met on arrival, awaiting the captain's choice; blocks docking and jumping. */
  encounter: Encounter | null;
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

/** The parts the shipyard on `planetId` still sells: those it was generated with, less any bought. */
export const partsForSale = (state: GameState, planetId: string, civ: Civilization): PartOffer[] =>
  civ.hasShipyard
    ? partsOffered(state.galaxy.seed, planetId, civ.techLevel).filter(
        (offer) => !state.soldParts.has(partKey(planetId, offer.slot))
      )
    : [];
