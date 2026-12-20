import type { Civilization } from '../domain/economy/civilizations';
import { findPlanet, type StarSystem } from '../domain/world/system';
import { findSystem, type Galaxy } from '../domain/world/galaxy';
import { type Planet } from '../domain/world/bodies';
import type { ShipMode } from '../domain/travel/flight';
import type { Stock, SystemStocks } from '../domain/trade/market';
import type { Ship } from '../domain/ship/ship';
import type { Vec2 } from '../core/vector';

export type View = 'system' | 'galaxy';

/** A jump under way: the ship charges, then crosses the galaxy map, then arrives. */
export type JumpInProgress = { fromSystemId: string; toSystemId: string; startedAt: number };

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
  /** Set from the jump command until arrival (`JUMP_SECONDS` of game time later). */
  jump: JumpInProgress | null;
  ship: Ship;
  /** Ids of the systems the ship has been to, the current one included. Only grows. */
  visited: Set<string>;
  /** Jumps made so far; seeds each arrival's restock. */
  jumps: number;
  /** Market stocks of the current system. Rebuilt on arrival, so leaving restocks it. */
  stocks: SystemStocks;
  message: string | null;
};

export const currentSystem = (state: GameState): StarSystem =>
  findSystem(state.galaxy, state.systemId);

export const orbitingPlanet = (state: GameState): Planet | null =>
  state.mode.kind === 'orbiting' ? findPlanet(currentSystem(state), state.mode.planetId) : null;

/** The civilization the ship is docked with, its planet and its market, or null. */
export function dockedAt(
  state: GameState
): { planet: Planet; civilization: Civilization; stock: Stock } | null {
  const planet = state.docked ? orbitingPlanet(state) : null;
  if (!planet?.civilization) return null;
  const stock = state.stocks[planet.id];
  if (!stock) throw new Error(`No market stock for ${planet.id}`);
  return { planet, civilization: planet.civilization, stock };
}
