import { distance } from '../../core/vector';
import { priceFor, producedColour } from '../../domain/economy/economy';
import { GAS_COLOURS, type GasColour } from '../../domain/economy/resources';
import { factionOf, isIndependent } from '../../domain/politics/factions';
import { isScanned } from '../../domain/travel/exploration';
import { jumpOption } from '../../domain/travel/navigation';
import { isBlackHole } from '../../domain/travel/singularities';
import { findSystem } from '../../domain/world/galaxy';
import { STAR_TYPE_INFO } from '../../domain/world/stars';
import { systemBodies, type StarSystem } from '../../domain/world/system';
import { currentSystem, type GameState } from '../state';
import {
  contactPreview,
  selectedFactionView,
  spaceView,
  type ContactView,
  type SelectedFactionView,
  type SpaceView
} from './factions';

/**
 * A black hole and where it leads: its twin's distance, and its name once the captain has been
 * there (until then the far side is unknown).
 */
export type BlackHoleView = { twinName: string | null; distance: number };

/** A station a scanned system holds, a settlement or a refinery, and what docking there offers. */
export type StationView = {
  id: string;
  name: string;
  kind: 'settlement' | 'refinery';
  /** Its people ("Kazorians"), or a refinery's owner, if any. */
  owner: string | null;
  tech: number;
  /** The colour of gas it sells (its tech level's tier), if any. */
  sells: GasColour | null;
  /** What docking there offers, as the station dialog names it: "Market", "Shipyard"… */
  services: string[];
};

/** The settlements and refineries of `system`, innermost first. */
export function stationsIn(state: GameState, system: StarSystem): StationView[] {
  const stations: StationView[] = [];
  const faction = factionOf(state.galaxy, system);
  const independent = isIndependent(state.galaxy, system);
  for (const body of systemBodies(system)) {
    const civ = body.civilization;
    if (civ) {
      const services = ['Market', 'Contracts', 'Crew'];
      if (faction) services.push('Embassy');
      if (civ.produces) services.push('Invest');
      if (civ.hasShipyard) services.push('Shipyard');
      if (independent) services.push('Black market');
      stations.push({
        id: body.id,
        name: body.name,
        kind: 'settlement',
        owner: civ.name,
        tech: civ.techLevel,
        sells: civ.produces ? producedColour(system.economy) : null,
        services
      });
    } else if (body.refinery) {
      stations.push({
        id: body.id,
        name: body.name,
        kind: 'refinery',
        owner: body.refinery.owner,
        tech: body.refinery.techLevel,
        sells: producedColour(system.economy),
        services: ['Market']
      });
    }
  }
  return stations;
}

/** The system selected on the galaxy map, as far as the captain knows it. */
export type SelectionView = {
  id: string;
  /** Its name once the sensors have scanned it, else "Unknown system". */
  name: string;
  distance: number;
  inRange: boolean;
  /** Whether the sensors have scanned it; if not, every detail below is null. */
  scanned: boolean;
  /** Its stars: "Red dwarf pair". */
  description: string | null;
  /** Its faction (inhabited systems only), and how it stands with the local one. */
  faction: SelectedFactionView | null;
  space: SpaceView | null;
  /** What first contact there would pay, if its power is not met yet. */
  contact: ContactView | null;
  /**
   * What it pays for each colour's tier 1, best first, if its prices are known (the ship has
   * docked at one of its settlements).
   */
  prices: { colour: GasColour; sell: number }[] | null;
  blackHole: BlackHoleView | null;
  /** Its settlements and refineries, once scanned. */
  stations: StationView[] | null;
  /** The route there: its jumps and the first hop (a system in range); null if none was found. */
  route: { hops: number; next: { id: string; name: string } } | null;
};

const UNKNOWN = 'Unknown system';

export function blackHoleView(state: GameState, system: StarSystem): BlackHoleView | null {
  if (!isBlackHole(system) || !system.twinId) return null;
  const twin = findSystem(state.galaxy, system.twinId);
  return {
    twinName: state.visited.has(twin.id) ? twin.name : null,
    distance: Math.round(distance(system.position, twin.position))
  };
}

function describe(system: StarSystem): string {
  return `${STAR_TYPE_INFO[system.starType].name}${system.companion ? ' pair' : ''}`;
}

function routeView(state: GameState): SelectionView['route'] {
  const route = state.route;
  if (!route || route.length < 2) return null;
  const next = findSystem(state.galaxy, route[1]!);
  return {
    hops: route.length - 1,
    next: { id: next.id, name: isScanned(state, next) ? next.name : UNKNOWN }
  };
}

/** The system selected on the map (any it shows, in range or not, scanned or not), or null. */
export function selectionView(state: GameState): SelectionView | null {
  if (state.view !== 'galaxy' || !state.selectedSystemId) return null;
  const system = findSystem(state.galaxy, state.selectedSystemId);
  const option = jumpOption(state.ship, currentSystem(state), system);
  const scanned = isScanned(state, system);
  return {
    id: system.id,
    name: scanned ? system.name : UNKNOWN,
    distance: option.distance,
    inRange: option.inRange,
    scanned,
    description: scanned ? describe(system) : null,
    faction: selectedFactionView(state, system),
    space: scanned ? spaceView(state, system) : null,
    contact: contactPreview(state, system),
    prices: state.known.has(system.id)
      ? GAS_COLOURS.map((colour) => ({
          colour,
          sell: priceFor(system.economy, `${colour}1`).sell
        })).sort((a, b) => b.sell - a.sell)
      : null,
    blackHole: scanned ? blackHoleView(state, system) : null,
    stations: scanned ? stationsIn(state, system) : null,
    route: routeView(state)
  };
}
