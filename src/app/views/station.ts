import { cssColor } from '../../core/color';
import { priceFor } from '../../domain/economy/economy';
import {
  dividend,
  holdingPays,
  MAX_STAKE,
  stakeCost,
  stakeYield,
  type Holding
} from '../../domain/economy/investments';
import type { ResourceId } from '../../domain/economy/resources';
import { reputationWith, standingFor, STANDINGS } from '../../domain/politics/reputation';
import { hullsOffered, stationServices, type StationServices } from '../../domain/ship/shipyard';
import { marketQuotes, type Quote } from '../../domain/trade/market';
import { findSystem } from '../../domain/world/galaxy';
import { currentSystem, type DockedAt, type GameState } from '../state';
import { localFaction, modulesForSale, saleBonusFor } from '../local';
import { isIndependent } from '../../domain/politics/factions';
import { fixerFee } from '../../domain/travel/infamy';

/**
 * The stake on offer where the ship is docked (producing settlements only): the level owned,
 * what the next level costs and what each pays per jump; `cost` is null at the top level.
 */
export type StakeView = {
  level: number;
  max: number;
  cost: number | null;
  /** What the stake owned, and the next level, pay per jump at the current standing. */
  pays: number;
  next: number;
  /** Share of the full dividend the current standing earns, 0 to 1. */
  yield: number;
  /** Why the stake cannot be raised here (not allied, or an independent world), if so. */
  locked: string | null;
  /** The selling faction's colour and the captain's progress toward allied, 0 to 1. */
  color: string | null;
  trust: number;
};

/** For each gas aboard, the best price known in another system. */
export type BestKnown = Partial<Record<ResourceId, { sell: number; systemName: string }>>;

/** What the market the ship is docked at buys and sells, at the prices it pays the captain. */
export const quotesHere = (state: GameState, docked: DockedAt | null): Quote[] =>
  docked
    ? marketQuotes(
        docked.market,
        currentSystem(state).economy,
        docked.stock,
        state.ship.cargo,
        saleBonusFor(state)
      )
    : [];

/** Repairs, parts and refits on offer where the ship is docked; null except at a settlement. */
export function servicesHere(state: GameState, docked: DockedAt | null): StationServices | null {
  if (docked?.market.kind !== 'settlement') return null;
  const { planet, market } = docked;
  return stationServices(
    state.ship,
    market.civilization,
    hullsOffered(state.galaxy.seed, planet.id, market.civilization.techLevel),
    modulesForSale(state, planet.id, market.civilization)
  );
}

export function stakeOffer(state: GameState, docked: DockedAt | null): StakeView | null {
  if (docked?.market.kind !== 'settlement' || !docked.market.civilization.produces) return null;
  const { techLevel } = docked.market.civilization;
  const level = state.holdings.find((h) => h.planetId === docked.planet.id)?.level ?? 0;
  const faction = localFaction(state);
  const reputation = faction ? reputationWith(state.reputation, faction.id) : 0;
  const allied = standingFor(reputation).id === 'allied';
  const alliedAt = STANDINGS.at(-1)!.min;
  const share = faction ? stakeYield(reputation) : 0;
  return {
    level,
    max: MAX_STAKE,
    cost: level < MAX_STAKE ? stakeCost(techLevel, level) : null,
    pays: Math.round(dividend(techLevel, level) * share),
    next: Math.round(dividend(techLevel, Math.min(MAX_STAKE, level + 1)) * share),
    yield: share,
    locked: !faction ? 'Not for sale' : allied ? null : 'Allies only',
    color: faction ? cssColor(faction.color) : null,
    trust: faction ? Math.max(0, Math.min(1, (reputation + 100) / (alliedAt + 100))) : 0
  };
}

/**
 * The fixer at an independent settlement the ship is docked at, while the captain has a name to
 * wipe: the infamy and the fee. Null elsewhere.
 */
export function fixerHere(
  state: GameState,
  docked: DockedAt | null
): { infamy: number; fee: number } | null {
  if (docked?.market.kind !== 'settlement' || state.infamy <= 0) return null;
  if (!isIndependent(state.galaxy, currentSystem(state))) return null;
  return { infamy: state.infamy, fee: fixerFee(currentSystem(state).tier, state.infamy) };
}

/** The best price known elsewhere for each gas aboard: where to haul it. */
export function bestKnownPrices(state: GameState): BestKnown {
  const best: BestKnown = {};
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

/** A stake owned, with what it pays per jump at the current standing with its faction. */
export type HoldingView = Holding & { pays: number; yield: number };

export const holdingViews = (state: GameState): HoldingView[] =>
  state.holdings.map((h) => {
    const reputation = reputationWith(state.reputation, h.factionId);
    return { ...h, pays: holdingPays(h, reputation), yield: stakeYield(reputation) };
  });
