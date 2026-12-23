import type { SystemEconomy } from '../domain/economy/economy';
import type { ShipMode } from '../domain/travel/flight';
import type { Planet } from '../domain/world/bodies';
import type { Market, Quote } from '../domain/trade/market';
import { jumpOptions, type JumpOption } from '../domain/travel/navigation';
import type { StationServices } from '../domain/ship/shipyard';
import { shipStats, type Ship, type ShipStats } from '../domain/ship/ship';
import type { Foe } from '../domain/travel/foes';
import { findSystem } from '../domain/world/galaxy';
import { systemBodies, type StarSystem } from '../domain/world/system';
import { currentGoal, TRACK_IDS, type CareerStats, type Goal } from '../domain/career/career';
import { CONTRACT_SLOTS } from '../domain/trade/contracts';
import { ACHIEVEMENTS } from '../domain/career/achievements';
import { totalDividends, type Holding } from '../domain/economy/investments';
import { totalWages } from '../domain/crew/crew';
import {
  currentSystem,
  dockedAt,
  orbitingPlanet,
  type FxEvent,
  type GameState,
  type View
} from './state';
import { encounterFoe } from './foes';
import {
  embassyView,
  factionsMet,
  spaceView,
  territoryView,
  type EmbassyView,
  type FactionView,
  type SpaceView,
  type TerritoryView
} from './views/factions';
import { crewAboard, recruitsHere, type CrewView, type RecruitView } from './views/crew';
import { outpostView, siteView, type OutpostView, type SiteView } from './views/outposts';
import {
  blackHoleView,
  selectionView,
  type BlackHoleView,
  type SelectionView
} from './views/selection';
import {
  bestKnownPrices,
  quotesHere,
  servicesHere,
  stakeOffer,
  type BestKnown,
  type StakeView
} from './views/station';
import {
  bountiesPosted,
  bountiesUnderWay,
  contractsPosted,
  contractsUnderWay,
  type BountyView,
  type ContractView,
  type OfferView,
  type PostedBountyView
} from './views/jobs';

export type {
  BlackHoleView,
  CrewView,
  FactionView,
  OutpostView,
  RecruitView,
  SelectionView,
  SpaceView
};

/** A planet or moon of the current system, as the UI lists it. */
export type BodyView = {
  id: string;
  name: string;
  kind: Planet['kind'];
  civilization: string | null;
  /** True where a refinery stands. */
  refinery: boolean;
  /** True for a moon. */
  moon: boolean;
};

/** What Svelte renders. Rebuilt only when something discrete changes, never per frame. */
export type GameSnapshot = {
  version: number;
  /** The galaxy's seed: the same seed builds the same galaxy. */
  seed: number;
  view: View;
  system: { id: string; name: string; economy: SystemEconomy };
  /** Every planet and moon, each planet followed by its moons. */
  planets: BodyView[];
  mode: ShipMode;
  orbiting: Planet | null;
  docked: boolean;
  /** The market the ship is docked at: a settlement or a refinery; null when not docked. */
  market: Market | null;
  ship: Ship;
  stats: ShipStats;
  /** The ship the current encounter would send into a fight, for the radar to scan. */
  encounterFoe: Foe | null;
  quotes: Quote[];
  /** Repairs, parts and refits on offer where the ship is docked; null except at a settlement. */
  services: StationServices | null;
  /** Systems within jump range, nearest first (galaxy map only). */
  jumps: JumpOption[];
  /** The system selected on the galaxy map, if any. */
  selection: SelectionView | null;
  /** The territory the ship is in: its faction and the captain's standing with it; null outside. */
  faction: TerritoryView | null;
  /** What kind of space the ship is in, and how likely an arrival here is to meet pirates. */
  space: SpaceView;
  /** The embassy of the faction whose settlement the ship is docked at. */
  embassy: EmbassyView | null;
  /** Every faction met, best standing first. */
  factions: FactionView[];
  /** For each gas aboard, the best price known in another system, if any. */
  bestKnown: BestKnown;
  /** Bounties under way, with the jumps they have left and whether the target is here. */
  bounties: BountyView[];
  /** The bounty posted where the ship is docked, if any. */
  bountyOffers: PostedBountyView[];
  /** Every outpost the captain owns. */
  outposts: OutpostView[];
  /** The orbited planet as a building site; null where there is nothing to show. */
  site: SiteView | null;
  /** Whether the current system holds a black hole, and whether the ship is diving into it. */
  blackHole: BlackHoleView | null;
  warping: boolean;
  /** Name of the system a jump under way is heading to. */
  jumpingTo: string | null;
  career: {
    /** Contracts that may run at once. */
    contractSlots: number;
    goals: Goal[];
    stats: CareerStats;
  };
  /** Contracts under way, soonest deadline first. */
  contracts: ContractView[];
  /** Contracts posted where the ship is docked (settlements only). */
  offers: OfferView[];
  /** Every achievement, earned or not, in order. */
  achievements: { id: string; name: string; detail: string; icon: string; done: boolean }[];
  /** Stakes owned, and what they pay per jump altogether. */
  holdings: Holding[];
  income: number;
  /** The stake on offer where the ship is docked (producing settlements only). */
  stake: StakeView | null;
  /** Salvage caches left in this system. */
  caches: GameState['caches'];
  /** The encounter awaiting a choice, if any. */
  encounter: GameState['encounter'];
  /** Officers aboard, by role order, and what they cost per jump. */
  crew: CrewView[];
  wages: number;
  /** Recruits waiting where the ship is docked (settlements only), with their fees. */
  recruits: RecruitView[];
  /** The battle under way or just ended, if any. */
  battle: GameState['battle'];
  /** Recent events to celebrate, oldest first. */
  fx: FxEvent[];
  message: string | null;
};

const bodyView = (p: Planet): BodyView => ({
  id: p.id,
  name: p.name,
  kind: p.kind,
  civilization: p.civilization?.name ?? null,
  refinery: p.refinery !== null,
  moon: p.parentId !== null
});

function careerView(state: GameState): GameSnapshot['career'] {
  return {
    contractSlots: CONTRACT_SLOTS,
    goals: TRACK_IDS.map((id) => currentGoal(state.career, id)),
    stats: state.career.stats
  };
}

const jumpingTo = (state: GameState): string | null =>
  state.jump && !state.jump.warp ? findSystem(state.galaxy, state.jump.toSystemId).name : null;

export function buildSnapshot(state: GameState, version: number): GameSnapshot {
  const system: StarSystem = currentSystem(state);
  const docked = dockedAt(state);
  return {
    version,
    seed: state.galaxy.seed,
    view: state.view,
    system: { id: system.id, name: system.name, economy: system.economy },
    planets: systemBodies(system).map(bodyView),
    mode: state.mode,
    orbiting: orbitingPlanet(state),
    docked: state.docked,
    market: docked?.market ?? null,
    ship: state.ship,
    stats: shipStats(state.ship),
    encounterFoe: encounterFoe(state),
    quotes: quotesHere(state, docked),
    services: servicesHere(state, docked),
    jumps: state.view === 'galaxy' ? jumpOptions(state.ship, state.galaxy, system) : [],
    selection: selectionView(state),
    faction: territoryView(state, system),
    space: spaceView(state, system),
    embassy: embassyView(state, docked),
    factions: factionsMet(state),
    bestKnown: bestKnownPrices(state),
    bounties: bountiesUnderWay(state),
    bountyOffers: bountiesPosted(state, docked),
    outposts: state.outposts.map((o) => outpostView(o, state.jumps)),
    site: siteView(state),
    blackHole: blackHoleView(state, system),
    warping: state.jump?.warp === true,
    jumpingTo: jumpingTo(state),
    career: careerView(state),
    contracts: contractsUnderWay(state, docked),
    offers: contractsPosted(state, docked),
    achievements: ACHIEVEMENTS.map(({ id, name, detail, icon }) => ({
      id,
      name,
      detail,
      icon,
      done: state.achievements.has(id)
    })),
    holdings: state.holdings,
    income: totalDividends(state.holdings),
    stake: stakeOffer(state, docked),
    caches: state.caches,
    encounter: state.encounter,
    battle: state.battle,
    crew: crewAboard(state),
    wages: totalWages(state.crew),
    recruits: recruitsHere(state, docked),
    fx: state.fx,
    message: state.message
  };
}
