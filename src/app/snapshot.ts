import type { SystemEconomy } from '../domain/economy/economy';
import type { ShipMode } from '../domain/travel/flight';
import type { Planet } from '../domain/world/bodies';
import { marketAt, marketQuotes, type Market, type Quote } from '../domain/trade/market';
import { isScanned } from '../domain/travel/exploration';
import { jumpOption, jumpOptions, type JumpOption } from '../domain/travel/navigation';
import { hullsOffered, stationServices, type StationServices } from '../domain/ship/shipyard';
import { shipStats, type Ship, type ShipStats } from '../domain/ship/ship';
import {
  archetypeScores,
  DOCTRINES,
  type Archetype,
  type Doctrine
} from '../domain/ship/doctrines';
import type { Foe } from '../domain/travel/combat';
import { findSystem } from '../domain/world/galaxy';
import { systemBodies, type StarSystem } from '../domain/world/system';
import { distance } from '../core/vector';
import { currentGoal, TRACK_IDS, type CareerStats, type Goal } from '../domain/career/career';
import { cargoOf } from '../domain/ship/ship';
import { CONTRACT_SLOTS, jumpsLeft, type Contract } from '../domain/trade/contracts';
import { priceFor } from '../domain/economy/economy';
import { ACHIEVEMENTS } from '../domain/career/achievements';
import { anomalyAt } from '../domain/travel/anomalies';
import { isBlackHole } from '../domain/travel/singularities';
import { bountyJumpsLeft, type Bounty } from '../domain/travel/bounties';
import {
  MAX_OUTPOST_LEVEL,
  outpostCost,
  outputPerJump,
  resourceOf,
  siteProblem,
  storageOf,
  storedAt,
  type Outpost
} from '../domain/trade/outposts';

/** An outpost as the UI shows it. */
export type OutpostView = Outpost & {
  resource: ResourceId;
  /** Units stored now, and the most it holds. */
  stored: number;
  storage: number;
  output: number;
  /** What the next level costs, or null at the top. */
  upgrade: number | null;
};

const outpostView = (outpost: Outpost, jumps: number): OutpostView => ({
  ...outpost,
  resource: resourceOf(outpost),
  stored: storedAt(outpost, jumps),
  storage: storageOf(outpost.level),
  output: outputPerJump(outpost.level, outpost.untapped),
  upgrade: outpost.level < MAX_OUTPOST_LEVEL ? outpostCost(outpost.systemTier, outpost.level) : null
});
import {
  dividend,
  MAX_STAKE,
  stakeCost,
  totalDividends,
  type Holding
} from '../domain/economy/investments';
import { GAS_COLOURS, type GasColour, type ResourceId } from '../domain/economy/resources';
import {
  currentSystem,
  dockedAt,
  orbitingPlanet,
  encounterFoe,
  localDoctrine,
  modulesForSale,
  localFaction,
  localTerritory,
  saleBonusFor,
  type FxEvent,
  type GameState,
  type View
} from './state';
import { cssColor } from '../core/color';
import {
  roleEffect,
  ROLES,
  totalWages,
  wageOf,
  xpToNext,
  type CrewMember
} from '../domain/crew/crew';
import {
  claimOf,
  ERA_JUMPS,
  eraOf,
  ETHOS_INFO,
  newsOfEra,
  firstContactReward,
  isCapital,
  neighbours,
  factionOf,
  SIZE_INFO,
  findFaction,
  relationBetween,
  type Ethos,
  type Relation
} from '../domain/politics/factions';
import {
  amnestyFee,
  HOSTILE_BELOW,
  nextStanding,
  GIFT_GAIN,
  giftCost,
  reputationWith,
  standingFor,
  STANDINGS,
  type Standing
} from '../domain/politics/reputation';
import { spaceOf, territoryOf, type Space } from '../domain/politics/territory';
import { ENCOUNTER_CHANCE, PIRATE_SHARE } from '../domain/travel/encounters';

/** A crew member as the UI shows them. */
export type CrewView = CrewMember & {
  roleName: string;
  icon: string;
  effect: string;
  learns: string;
  wage: number;
  /** Experience the next level needs, or null at the top. */
  next: number | null;
};

const crewView = (member: CrewMember): CrewView => ({
  ...member,
  roleName: ROLES[member.role].name,
  icon: ROLES[member.role].icon,
  effect: roleEffect(member.role, member.level),
  learns: ROLES[member.role].learns,
  wage: wageOf(member),
  next: xpToNext(member)
});

/** A kind of space as the HUD shows it. */
export type SpaceView = {
  kind: Space['kind'];
  label: string;
  /** Chance that an arrival with cargo aboard meets pirates, 0 to 1. */
  piracy: number;
};

const SPACE_LABELS: Record<Space['kind'], string> = {
  territory: 'Patrolled space',
  independent: 'Independent world',
  frontier: 'Unclaimed space',
  void: "No man's land"
};

function spaceView(state: GameState, system: StarSystem): SpaceView {
  const space = spaceOf(state.galaxy, system);
  const law =
    space.kind === 'territory'
      ? 'patrolled'
      : space.kind === 'independent'
        ? 'lawless'
        : 'unpatrolled';
  return {
    kind: space.kind,
    label: space.kind === 'territory' ? space.faction.name : SPACE_LABELS[space.kind],
    piracy: ENCOUNTER_CHANCE[law] * PIRATE_SHARE[law]
  };
}

/** A faction as the UI shows it, with the captain's standing. */
export type FactionView = {
  id: string;
  name: string;
  /** CSS colour. */
  color: string;
  ethos: Ethos;
  ethosName: string;
  ethosIcon: string;
  /** What raises the standing fastest. */
  likes: string;
  reputation: number;
  /** Its class (minor, regional or great power) and the settled worlds it holds. */
  sizeName: string;
  planets: number;
  standing: Standing;
  next: Standing | null;
  /** Progress from this standing to the next, 0 to 1. */
  fraction: number;
  hostile: boolean;
};

/** What Svelte renders. Rebuilt only when something discrete changes, never per frame. */
export type GameSnapshot = {
  version: number;
  /** The galaxy's seed: the same seed builds the same galaxy. */
  seed: number;
  view: View;
  system: { id: string; name: string; economy: SystemEconomy };
  /** Every planet and moon, each planet followed by its moons. */
  planets: {
    id: string;
    name: string;
    kind: Planet['kind'];
    civilization: string | null;
    /** True where a refinery stands. */
    refinery: boolean;
    /** True for a moon. */
    moon: boolean;
  }[];
  mode: ShipMode;
  orbiting: Planet | null;
  docked: boolean;
  /** The market the ship is docked at: a settlement or a refinery; null when not docked. */
  market: Market | null;
  ship: Ship;
  stats: ShipStats;
  /** The play styles the ship's build fits, best first (top three). */
  archetypes: { archetype: Archetype; score: number }[];
  /** How the local power builds its warships (raiders where no power rules). */
  doctrine: Doctrine;
  /** The ship the current encounter would send into a fight, for the radar to scan. */
  encounterFoe: Foe | null;
  quotes: Quote[];
  /** Repairs, parts and refits on offer where the ship is docked; null except at a settlement. */
  services: StationServices | null;
  /** Systems within jump range, nearest first (galaxy map only). */
  jumps: JumpOption[];
  selectedJump: JumpOption | null;
  /**
   * The route to the selected system: its jumps and the first hop (a system in range), or null
   * when none was found.
   */
  selectedRoute: { hops: number; next: { id: string; name: string } } | null;
  /** The territory the ship is in: its faction and the captain's standing with it; null outside. */
  faction:
    | (FactionView & {
        /** Whether the current system has settlements answering to it. */
        inhabited: boolean;
        /** What lifting a docking ban costs here, if banned. */
        amnesty: number | null;
      })
    | null;
  /** What kind of space the ship is in, and how likely an arrival here is to meet pirates. */
  space: SpaceView;
  /**
   * The embassy of the faction whose settlement the ship is docked at: its standing, what the next
   * standing brings, what a gift costs, and how it stands with its neighbours.
   */
  embassy: {
    faction: FactionView;
    gift: { cost: number; gain: number };
    relations: { name: string; color: string; relation: Relation }[];
  } | null;
  /** What entering the selected system's territory would pay, if its power is not met yet. */
  selectedContact: { name: string; color: string; credits: number } | null;
  /** The same for the selected system, once scanned. */
  selectedSpace: SpaceView | null;
  /** The selected system's faction (scanned, inhabited systems only) and how it stands with the local one. */
  selectedFaction: (FactionView & { relation: Relation; same: boolean; capital: boolean }) | null;
  /** Every faction met, best standing first. */
  factions: FactionView[];
  /**
   * The galaxy's political news: what changed among the powers the captain knows when the
   * current era began, and how many jumps until the next.
   */
  news: {
    era: number;
    nextIn: number;
    items: { a: string; aColor: string; b: string; bColor: string; to: Relation; from: Relation }[];
  };
  /** Whether sensors pick up an unclaimed anomaly in the selected system. */
  selectedAnomaly: boolean;
  /** Whether the sensors have scanned the selected system; if not, the map hides its details. */
  selectedScanned: boolean;
  /**
   * What the selected system pays for each colour's tier 1, best first, if its prices are known
   * (the ship has docked at one of its settlements); null if not.
   */
  selectedPrices: { colour: GasColour; sell: number }[] | null;
  /** For each gas aboard, the best price known in another system, if any. */
  bestKnown: Partial<Record<ResourceId, { sell: number; systemName: string }>>;
  /** Bounties under way, with the jumps they have left and whether the target is here. */
  bounties: (Bounty & { jumpsLeft: number; here: boolean })[];
  /** The bounty posted where the ship is docked, if any. */
  bountyOffers: (Bounty & { jumpsLeft: number })[];
  /** A nudge toward the next useful thing to do, for new captains and for things waiting. */
  hint: { icon: string; text: string } | null;
  /** Every outpost the captain owns. */
  outposts: OutpostView[];
  /**
   * The orbited planet as a building site (system view, not docked, no jump): the outpost on it,
   * or what building one costs, or why it cannot be built; null where there is nothing to show.
   */
  site:
    | { kind: 'outpost'; outpost: OutpostView }
    | { kind: 'free'; cost: number; untapped: boolean }
    | null;
  /** Whether the current system holds a black hole, and whether the ship is diving into it. */
  blackHole: BlackHoleView | null;
  warping: boolean;
  /** Whether the sensors see a black hole in the selected system. */
  selectedBlackHole: BlackHoleView | null;
  /** Name of the system a jump under way is heading to. */
  jumpingTo: string | null;
  career: {
    /** Contracts that may run at once. */
    contractSlots: number;
    goals: Goal[];
    stats: CareerStats;
  };
  /** Contracts under way, soonest deadline first. */
  contracts: (Contract & {
    jumpsLeft: number;
    /** Whether the ship is in the destination system. */
    here: boolean;
    /** Whether it can be handed over now: docked at a settlement there, with the gas aboard. */
    deliverable: boolean;
  })[];
  /** Contracts posted where the ship is docked (settlements only). */
  offers: (Contract & { jumpsLeft: number })[];
  /** Every achievement, earned or not, in order. */
  achievements: { id: string; name: string; detail: string; icon: string; done: boolean }[];
  /** Stakes owned, and what they pay per jump altogether. */
  holdings: Holding[];
  income: number;
  /**
   * The stake on offer where the ship is docked (producing settlements only): the level owned,
   * what the next level costs and what each pays per jump; `cost` is null at the top level.
   */
  stake: {
    level: number;
    max: number;
    cost: number | null;
    pays: number;
    next: number;
    /** Why the stake cannot be raised here (not allied, or an independent world), if so. */
    locked: string | null;
    /** The selling faction's colour and the captain's progress toward allied, 0 to 1. */
    color: string | null;
    trust: number;
  } | null;
  /** Salvage caches left in this system. */
  caches: GameState['caches'];
  /** The encounter awaiting a choice, if any. */
  encounter: GameState['encounter'];
  /** Officers aboard, by role order, and what they cost per jump. */
  crew: CrewView[];
  wages: number;
  /** Recruits waiting where the ship is docked (settlements only), with their fees. */
  recruits: (CrewView & { fee: number; replaces: string | null })[];
  /** The battle under way or just ended, if any. */
  battle: GameState['battle'];
  /** Recent events to celebrate, oldest first. */
  fx: FxEvent[];
  message: string | null;
};

function factionView(state: GameState, id: string): FactionView {
  const faction = findFaction(state.galaxy, id);
  const reputation = reputationWith(state.reputation, id);
  const standing = standingFor(reputation);
  const next = nextStanding(standing);
  const info = ETHOS_INFO[faction.ethos];
  const claim = claimOf(state.galaxy, faction);
  return {
    id,
    name: faction.name,
    sizeName: SIZE_INFO[claim.size].name,
    planets: claim.planets,
    color: cssColor(faction.color),
    ethos: faction.ethos,
    ethosName: info.name,
    ethosIcon: info.icon,
    likes: info.likes,
    reputation: Math.round(reputation),
    standing,
    next,
    fraction: next ? (reputation - standing.min) / (next.min - standing.min) : 1,
    hostile: reputation < HOSTILE_BELOW
  };
}

function newsView(state: GameState): GameSnapshot['news'] {
  const era = eraOf(state.jumps);
  const known = [...state.contacts].map((id) => findFaction(state.galaxy, id));
  return {
    era,
    nextIn: (era + 1) * ERA_JUMPS - state.jumps,
    items: newsOfEra(state.galaxy, known, era).map((n) => ({
      a: n.a.name,
      aColor: cssColor(n.a.color),
      b: n.b.name,
      bColor: cssColor(n.b.color),
      from: n.from,
      to: n.to
    }))
  };
}

function embassyView(
  state: GameState,
  docked: ReturnType<typeof dockedAt>
): GameSnapshot['embassy'] {
  if (docked?.market.kind !== 'settlement') return null;
  const faction = localFaction(state);
  if (!faction) return null;
  const reputation = reputationWith(state.reputation, faction.id);
  return {
    faction: factionView(state, faction.id),
    gift: { cost: giftCost(currentSystem(state).tier, reputation), gain: GIFT_GAIN },
    relations: neighbours(state.galaxy, faction, eraOf(state.jumps))
      .filter((n) => n.relation !== 'neutral')
      .map((n) => ({
        name: n.faction.name,
        color: cssColor(n.faction.color),
        relation: n.relation
      }))
  };
}

function contactPreview(state: GameState, system: StarSystem): GameSnapshot['selectedContact'] {
  if (!isScanned(state, system)) return null;
  const faction = territoryOf(state.galaxy, system);
  if (!faction || state.contacts.has(faction.id)) return null;
  return {
    name: faction.name,
    color: cssColor(faction.color),
    credits: firstContactReward(system.tier)
  };
}

function territoryView(state: GameState, system: StarSystem): GameSnapshot['faction'] {
  const territory = localTerritory(state);
  if (!territory) return null;
  const local = factionOf(state.galaxy, system);
  return {
    ...factionView(state, territory.id),
    inhabited: local !== null,
    amnesty:
      local && reputationWith(state.reputation, local.id) < HOSTILE_BELOW
        ? amnestyFee(system.tier)
        : null
  };
}

function selectedFactionView(
  state: GameState,
  system: Parameters<typeof factionOf>[1] | null
): GameSnapshot['selectedFaction'] {
  if (!system || !isScanned(state, system)) return null;
  const faction = factionOf(state.galaxy, system);
  if (!faction) return null;
  const local = localTerritory(state);
  return {
    ...factionView(state, faction.id),
    relation: local
      ? relationBetween(state.galaxy.seed, local, faction, eraOf(state.jumps))
      : 'neutral',
    same: local?.id === faction.id,
    capital: isCapital(state.galaxy, system)
  };
}

/** Standing below which the HUD warns that stakes sold by that faction are at risk. */
const WARY_WARNING = -10;

/** Lifetime profit past which the captain is no longer new, and gets no trading hints. */
const NEW_CAPTAIN_PROFIT = 600;

/**
 * The next step: what a waiting outpost or contract asks for, or, while the captain is new, the
 * trade loop itself (find gas, buy it, jump, sell it dearer).
 */
function hintFor(state: GameState): GameSnapshot['hint'] {
  if (state.encounter || state.battle || state.jump) return null;
  const system = currentSystem(state);
  const docked = dockedAt(state);
  const deliverHere = state.contracts.some(
    (c) => c.toSystemId === state.systemId && cargoOf(state.ship, c.resource) >= c.qty
  );
  if (deliverHere && !docked) return { icon: '▣', text: 'Dock at a settlement here to deliver' };
  // Stakes at risk: a power that grows wary may soon seize what it sold.
  const atRisk = state.holdings.find(
    (h) => h.factionId && reputationWith(state.reputation, h.factionId) < WARY_WARNING
  );
  if (atRisk) {
    const faction = findFaction(state.galaxy, atRisk.factionId);
    return {
      icon: '⚠',
      text: `The ${faction.name} grows wary: turn hostile and it seizes your stakes`
    };
  }
  const full = state.outposts.find((o) => storedAt(o, state.jumps) >= storageOf(o.level));
  if (full && full.systemId !== state.systemId)
    return { icon: '⚒', text: `${full.planetName} outpost is full: fly back to collect` };
  if (state.career.stats.profit >= NEW_CAPTAIN_PROFIT) return null;
  const held = (Object.keys(state.ship.cargo) as ResourceId[]).filter(
    (r) => (state.ship.cargo[r] ?? 0) > 0
  );
  if (held.length > 0) {
    const resource = held[0]!;
    const paid = state.ship.paid[resource] ?? 0;
    if (docked?.market.kind === 'settlement') {
      const { sell } = priceFor(system.economy, resource);
      if (sell > paid) return { icon: '◆', text: 'Sell here for a profit' };
    }
    const best = bestKnownPrices(state)[resource];
    if (best && best.sell > paid)
      return { icon: '➶', text: `Haul it to ${best.systemName}: pays ${best.sell} cr` };
    return { icon: '✦', text: 'Zoom out and jump: other systems pay more for imports' };
  }
  if (docked) {
    const sells = Object.values(docked.stock).some((n) => n > 0);
    return sells
      ? { icon: '◆', text: 'Buy gas here cheap, then sell it in another system' }
      : { icon: '✦', text: 'Nothing for sale here: look for a producer or refinery' };
  }
  const here = orbitingPlanet(state);
  if (here && marketAt(here)) return { icon: '⚓', text: `Dock at ${here.name} to trade` };
  if (systemBodies(system).some((b) => marketAt(b)))
    return { icon: '◎', text: 'Tap a ringed planet or a station to fly there' };
  return { icon: '✦', text: 'Zoom out to the galaxy map and jump to an inhabited system' };
}

function siteFor(state: GameState): GameSnapshot['site'] {
  const planet = orbitingPlanet(state);
  if (!planet || state.jump || state.view !== 'system') return null;
  const outpost = state.outposts.find((o) => o.planetId === planet.id);
  if (outpost) return { kind: 'outpost', outpost: outpostView(outpost, state.jumps) };
  const system = currentSystem(state);
  if (siteProblem(system, planet, state.outposts) !== null) return null;
  return {
    kind: 'free',
    cost: outpostCost(system.tier, 0),
    untapped: spaceOf(state.galaxy, system).kind === 'void'
  };
}

function careerSnapshot(state: GameState): GameSnapshot['career'] {
  const { career } = state;
  return {
    contractSlots: CONTRACT_SLOTS,
    goals: TRACK_IDS.map((id) => currentGoal(career, id)),
    stats: career.stats
  };
}

function stakeOffer(state: GameState, docked: ReturnType<typeof dockedAt>): GameSnapshot['stake'] {
  if (docked?.market.kind !== 'settlement' || !docked.market.civilization.produces) return null;
  const { techLevel } = docked.market.civilization;
  const level = state.holdings.find((h) => h.planetId === docked.planet.id)?.level ?? 0;
  const faction = localFaction(state);
  const reputation = faction ? reputationWith(state.reputation, faction.id) : 0;
  const allied = standingFor(reputation).id === 'allied';
  const alliedAt = STANDINGS.at(-1)!.min;
  return {
    level,
    max: MAX_STAKE,
    cost: level < MAX_STAKE ? stakeCost(techLevel, level) : null,
    pays: dividend(techLevel, level),
    next: dividend(techLevel, Math.min(MAX_STAKE, level + 1)),
    locked: !faction
      ? 'Independent worlds sell no stakes: nobody would honour them.'
      : allied
        ? null
        : `The ${faction.name} sells stakes only to its allies.`,
    color: faction ? cssColor(faction.color) : null,
    trust: faction ? Math.max(0, Math.min(1, (reputation + 100) / (alliedAt + 100))) : 0
  };
}

/** The best price known elsewhere for each gas aboard: where to haul it. */
function bestKnownPrices(state: GameState): GameSnapshot['bestKnown'] {
  const best: GameSnapshot['bestKnown'] = {};
  const held = Object.keys(state.ship.cargo) as ResourceId[];
  if (held.length === 0) return best;
  for (const id of state.known) {
    if (id === state.systemId) continue;
    const system = findSystem(state.galaxy, id);
    for (const resource of held) {
      const { sell } = priceFor(system.economy, resource);
      if (sell > (best[resource]?.sell ?? 0)) best[resource] = { sell, systemName: system.name };
    }
  }
  return best;
}

/**
 * A black hole and where it leads: its twin's distance, and its name once the captain has been
 * there (until then the far side is unknown).
 */
export type BlackHoleView = { twinName: string | null; distance: number };

function blackHoleView(state: GameState, system: StarSystem): BlackHoleView | null {
  if (!isBlackHole(system) || !system.twinId) return null;
  const twin = findSystem(state.galaxy, system.twinId);
  return {
    twinName: state.visited.has(twin.id) ? twin.name : null,
    distance: Math.round(distance(system.position, twin.position))
  };
}

export function buildSnapshot(state: GameState, version: number): GameSnapshot {
  const system = currentSystem(state);
  const career = careerSnapshot(state);
  const docked = dockedAt(state);
  const jumps = state.view === 'galaxy' ? jumpOptions(state.ship, state.galaxy, system) : [];
  // The map may select any system it shows, in range or not, scanned or not.
  const selectedJump =
    state.view === 'galaxy' && state.selectedSystemId
      ? jumpOption(state.ship, system, findSystem(state.galaxy, state.selectedSystemId))
      : null;
  return {
    version,
    seed: state.galaxy.seed,
    view: state.view,
    system: { id: system.id, name: system.name, economy: system.economy },
    planets: systemBodies(system).map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      civilization: p.civilization?.name ?? null,
      refinery: p.refinery !== null,
      moon: p.parentId !== null
    })),
    mode: state.mode,
    orbiting: orbitingPlanet(state),
    docked: state.docked,
    market: docked?.market ?? null,
    ship: state.ship,
    stats: shipStats(state.ship),
    archetypes: archetypeScores({ hull: state.ship.look.hull, fitted: state.ship.fitted }).slice(
      0,
      3
    ),
    doctrine: DOCTRINES[localDoctrine(state)],
    encounterFoe: encounterFoe(state),
    quotes: docked
      ? marketQuotes(
          docked.market,
          system.economy,
          docked.stock,
          state.ship.cargo,
          saleBonusFor(state)
        )
      : [],
    services:
      docked?.market.kind === 'settlement'
        ? stationServices(
            state.ship,
            docked.market.civilization,
            hullsOffered(state.galaxy.seed, docked.planet.id, docked.market.civilization.techLevel),
            modulesForSale(state, docked.planet.id, docked.market.civilization)
          )
        : null,
    jumps,
    selectedJump,
    faction: territoryView(state, system),
    space: spaceView(state, system),
    embassy: embassyView(state, docked),
    selectedContact: selectedJump ? contactPreview(state, selectedJump.system) : null,
    selectedSpace:
      selectedJump && isScanned(state, selectedJump.system)
        ? spaceView(state, selectedJump.system)
        : null,
    selectedFaction: selectedFactionView(state, selectedJump?.system ?? null),
    news: newsView(state),
    factions: Object.keys(state.reputation)
      .map((id) => factionView(state, id))
      .sort((a, b) => b.reputation - a.reputation),
    selectedAnomaly:
      selectedJump !== null &&
      !state.visited.has(selectedJump.system.id) &&
      isScanned(state, selectedJump.system) &&
      anomalyAt(state.galaxy.seed, selectedJump.system) !== null,
    selectedRoute:
      selectedJump && state.route && state.route.length >= 2
        ? {
            hops: state.route.length - 1,
            next: {
              id: state.route[1]!,
              name: isScanned(state, findSystem(state.galaxy, state.route[1]!))
                ? findSystem(state.galaxy, state.route[1]!).name
                : 'Unknown system'
            }
          }
        : null,
    selectedScanned: selectedJump !== null && isScanned(state, selectedJump.system),
    selectedPrices:
      selectedJump && state.known.has(selectedJump.system.id)
        ? GAS_COLOURS.map((colour) => ({
            colour,
            sell: priceFor(selectedJump.system.economy, `${colour}1`).sell
          })).sort((a, b) => b.sell - a.sell)
        : null,
    bestKnown: bestKnownPrices(state),
    bounties: state.bounties.map((b) => ({
      ...b,
      jumpsLeft: bountyJumpsLeft(b, state.jumps),
      here: b.systemId === state.systemId
    })),
    bountyOffers: (docked ? (state.bountyOffers[docked.planet.id] ?? []) : []).map((b) => ({
      ...b,
      jumpsLeft: bountyJumpsLeft(b, state.jumps)
    })),
    hint: hintFor(state),
    outposts: state.outposts.map((o) => outpostView(o, state.jumps)),
    site: siteFor(state),
    blackHole: blackHoleView(state, system),
    warping: state.jump?.warp === true,
    selectedBlackHole:
      selectedJump && isScanned(state, selectedJump.system)
        ? blackHoleView(state, selectedJump.system)
        : null,
    jumpingTo:
      state.jump && !state.jump.warp ? findSystem(state.galaxy, state.jump.toSystemId).name : null,
    career,
    contracts: [...state.contracts]
      .sort((a, b) => a.deadline - b.deadline)
      .map((c) => {
        const here = c.toSystemId === state.systemId;
        return {
          ...c,
          jumpsLeft: jumpsLeft(c, state.jumps),
          here,
          deliverable:
            here && docked?.market.kind === 'settlement' && cargoOf(state.ship, c.resource) >= c.qty
        };
      }),
    offers: (docked ? (state.offers[docked.planet.id] ?? []) : []).map((c) => ({
      ...c,
      jumpsLeft: jumpsLeft(c, state.jumps)
    })),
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
    crew: [...state.crew].sort((a, b) => a.role.localeCompare(b.role)).map(crewView),
    wages: totalWages(state.crew),
    recruits: (docked ? (state.recruits[docked.planet.id] ?? []) : []).map((r) => ({
      ...crewView(r),
      fee: r.fee,
      replaces: state.crew.find((m) => m.role === r.role)?.name ?? null
    })),
    fx: state.fx,
    message: state.message
  };
}
