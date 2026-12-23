import type { ResourceId } from '../../domain/economy/resources';
import { spaceOf } from '../../domain/politics/territory';
import {
  MAX_OUTPOST_LEVEL,
  outpostCost,
  outputPerJump,
  resourceOf,
  siteProblem,
  storageOf,
  storedAt,
  type Outpost
} from '../../domain/trade/outposts';
import { currentSystem, orbitingPlanet, type GameState } from '../state';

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

/**
 * The orbited planet as a building site: the outpost on it, or what building one costs and
 * whether its fields are untapped.
 */
export type SiteView =
  { kind: 'outpost'; outpost: OutpostView } | { kind: 'free'; cost: number; untapped: boolean };

export const outpostView = (outpost: Outpost, jumps: number): OutpostView => ({
  ...outpost,
  resource: resourceOf(outpost),
  stored: storedAt(outpost, jumps),
  storage: storageOf(outpost.level),
  output: outputPerJump(outpost.level, outpost.untapped),
  upgrade: outpost.level < MAX_OUTPOST_LEVEL ? outpostCost(outpost.systemTier, outpost.level) : null
});

/**
 * The orbited planet as a building site (system view, no jump under way); null where an outpost
 * cannot stand.
 */
export function siteView(state: GameState): SiteView | null {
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
