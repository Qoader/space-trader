import { holdingPays, stakeYield } from '../../domain/economy/investments';
import type { StarSystem } from '../../domain/world/system';
import { cssColor } from '../../core/color';
import { marqueCost, sellsMarque } from '../../domain/politics/marque';
import {
  claimOf,
  ETHOS_INFO,
  factionOf,
  factionTier,
  findFaction,
  firstContactReward,
  isCapital,
  neighbours,
  relationBetween,
  SIZE_INFO,
  type Ethos,
  type Relation
} from '../../domain/politics/factions';
import {
  amnestyFee,
  GIFT_GAIN,
  giftCost,
  HOSTILE_BELOW,
  nextStanding,
  reputationWith,
  standingFor,
  type Standing
} from '../../domain/politics/reputation';
import { spaceOf, territoryOf, type Space } from '../../domain/politics/territory';
import { ENCOUNTER_CHANCE, PIRATE_SHARE } from '../../domain/travel/encounters';
import { isScanned } from '../../domain/travel/exploration';
import { localFaction, localTerritory } from '../local';
import { type DockedAt, type GameState } from '../state';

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

/** The territory the ship is in, with what lifting a docking ban costs here, if banned. */
export type TerritoryView = FactionView & {
  /** Whether the current system has settlements answering to it. */
  inhabited: boolean;
  amnesty: number | null;
};

/**
 * The embassy of the faction whose settlement the ship is docked at: its standing, what a gift
 * costs, and how it stands with its neighbours.
 */
export type EmbassyView = {
  faction: FactionView;
  gift: { cost: number; gain: number };
  /** The stakes it sold the captain: how many, the share of their dividend paid, per jump. */
  stakes: { count: number; yield: number; pays: number } | null;
  relations: {
    id: string;
    name: string;
    color: string;
    relation: Relation;
    /** Against an enemy: the letter of marque on sale, and the jumps left on one held. */
    marque: { cost: number; jumpsLeft: number | null } | null;
  }[];
};

/** A kind of space as the HUD shows it. */
export type SpaceView = {
  kind: Space['kind'];
  label: string;
  /** Chance that an arrival with cargo aboard meets pirates, 0 to 1. */
  piracy: number;
};

/** A selected system's faction, and how it stands with the local one. */
export type SelectedFactionView = FactionView & {
  relation: Relation;
  same: boolean;
  capital: boolean;
};

/** What entering a system's territory would pay, if its power is not met yet. */
export type ContactView = { name: string; color: string; credits: number };

export function factionView(state: GameState, id: string): FactionView {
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

/** Every faction met, best standing first. */
export const factionsMet = (state: GameState): FactionView[] =>
  Object.keys(state.reputation)
    .map((id) => factionView(state, id))
    .sort((a, b) => b.reputation - a.reputation);

function stakesWith(state: GameState, factionId: string, reputation: number) {
  const held = state.holdings.filter((h) => h.factionId === factionId);
  if (held.length === 0) return null;
  return {
    count: held.length,
    yield: stakeYield(reputation),
    pays: held.reduce((sum, h) => sum + holdingPays(h, reputation), 0)
  };
}

export function embassyView(state: GameState, docked: DockedAt | null): EmbassyView | null {
  if (docked?.market.kind !== 'settlement') return null;
  const faction = localFaction(state);
  if (!faction) return null;
  const reputation = reputationWith(state.reputation, faction.id);
  return {
    faction: factionView(state, faction.id),
    gift: { cost: giftCost(factionTier(state.galaxy, faction), reputation), gain: GIFT_GAIN },
    stakes: stakesWith(state, faction.id, reputation),
    relations: neighbours(state.galaxy, faction)
      .filter((n) => n.relation !== 'neutral')
      .map((n) => {
        const held = state.marques.find(
          (m) => m.issuerId === faction.id && m.targetId === n.faction.id
        );
        return {
          id: n.faction.id,
          name: n.faction.name,
          color: cssColor(n.faction.color),
          relation: n.relation,
          marque:
            n.relation === 'war' && sellsMarque(reputation)
              ? {
                  cost: marqueCost(factionTier(state.galaxy, faction)),
                  jumpsLeft: held ? held.expires - state.jumps : null
                }
              : null
        };
      })
  };
}

export function territoryView(state: GameState, system: StarSystem): TerritoryView | null {
  const territory = localTerritory(state);
  if (!territory) return null;
  const local = factionOf(state.galaxy, system);
  return {
    ...factionView(state, territory.id),
    inhabited: local !== null,
    amnesty:
      local && reputationWith(state.reputation, local.id) < HOSTILE_BELOW
        ? amnestyFee(factionTier(state.galaxy, local), reputationWith(state.reputation, local.id))
        : null
  };
}

const SPACE_LABELS: Record<Space['kind'], string> = {
  territory: 'Patrolled space',
  independent: 'Independent world',
  frontier: 'Unclaimed space',
  void: "No man's land"
};

export function spaceView(state: GameState, system: StarSystem): SpaceView {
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

/** What first contact in `system`'s territory would pay, once the sensors have scanned it. */
export function contactPreview(state: GameState, system: StarSystem): ContactView | null {
  if (!isScanned(state, system)) return null;
  const faction = territoryOf(state.galaxy, system);
  if (!faction || state.contacts.has(faction.id)) return null;
  return {
    name: faction.name,
    color: cssColor(faction.color),
    credits: firstContactReward(system.tier)
  };
}

/** The faction of a scanned, inhabited system, and how it stands with the local one. */
export function selectedFactionView(
  state: GameState,
  system: StarSystem
): SelectedFactionView | null {
  if (!isScanned(state, system)) return null;
  const faction = factionOf(state.galaxy, system);
  if (!faction) return null;
  const local = localTerritory(state);
  return {
    ...factionView(state, faction.id),
    relation: local ? relationBetween(state.galaxy.seed, local, faction) : 'neutral',
    same: local?.id === faction.id,
    capital: isCapital(state.galaxy, system)
  };
}
