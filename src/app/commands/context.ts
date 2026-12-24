import type { Pose } from '../../domain/travel/flight';
import { findSystem, type Galaxy } from '../../domain/world/galaxy';
import type { ShipResult } from '../../domain/ship/ship';
import { shipStats } from '../../domain/ship/ship';
import { advanceCareer, type CareerProgress } from '../../domain/career/career';
import { newAchievements } from '../../domain/career/achievements';
import { trainCrew, type RoleId } from '../../domain/crew/crew';
import {
  adjustReputation,
  driftReputation,
  HOSTILE_BELOW,
  standingFor,
  type ReputationChange
} from '../../domain/politics/reputation';
import { seizeHoldings, stakeValue } from '../../domain/economy/investments';
import { planRoute } from '../../domain/travel/route';
import type { Civilization } from '../../domain/economy/civilizations';
import type { Planet } from '../../domain/world/bodies';
import { currentSystem, dockedAt, type FxEvent, type GameState } from '../state';

/** How many recent events the state keeps for the UI. */
export const FX_KEPT = 16;

/** Events are spread over the union, so `Omit` must be too. */
export type FxPayload = FxEvent extends infer E
  ? E extends FxEvent
    ? Omit<E, 'id'>
    : never
  : never;

/**
 * What every command module shares: the session's state and the bookkeeping that follows a
 * command (events for the UI, career, achievements, standing, crew training) and publishing.
 */
export type CommandContext = ReturnType<typeof createCommandContext>;

export function createCommandContext(
  state: GameState,
  options: { speedMultiplier: number; publish: () => void }
) {
  const galaxy: Galaxy = state.galaxy;
  const seed = galaxy.seed;
  const { publish, speedMultiplier } = options;
  let fxId = 0;

  /** Queues an event for the UI to celebrate; the next publish carries it. */
  function fx(event: FxPayload) {
    state.fx = [...state.fx, { ...event, id: ++fxId } as FxEvent].slice(-FX_KEPT);
  }

  /**
   * Sets the refusal reason the station dialog shows (null clears it), then publishes. There are
   * no other messages: arrivals, purchases and outcomes show through the HUD, the dialogs and
   * `state.fx`.
   */
  function say(message: string | null) {
    state.message = message;
    publish();
  }

  /** Notes any achievement just earned. */
  function checkAchievements() {
    const earned = newAchievements(state.achievements, {
      stats: state.career.stats,
      stakes: state.holdings.length,
      topStake: Math.max(0, ...state.holdings.map((h) => h.level)),
      credits: state.ship.credits,
      reputations: Object.values(state.reputation),
      contacts: state.contacts.size,
      crew: state.crew.map((m) => m.level),
      outposts: state.outposts.map((o) => o.level)
    });
    for (const achievement of earned) {
      state.achievements.add(achievement.id);
      const { name, detail, icon } = achievement;
      fx({ kind: 'achievement', name, detail, icon });
    }
  }

  /** Moves the career on: goals reached are celebrated (they pay nothing). */
  function progress(change: CareerProgress) {
    const result = advanceCareer(state.career, change);
    state.career = result.career;
    for (const event of result.events) fx(event);
    checkAchievements();
  }

  /**
   * Records reputation changes: a standing crossed either way is announced, and a faction turned
   * hostile seizes every stake it sold the captain.
   */
  function applyReputation(result: {
    reputation: GameState['reputation'];
    changes: ReputationChange[];
  }) {
    state.reputation = result.reputation;
    for (const { faction, from, to } of result.changes) {
      const before = standingFor(from);
      const after = standingFor(to);
      if (before !== after)
        fx({ kind: 'standing', faction, standing: after, up: after.min > before.min });
      if (from >= HOSTILE_BELOW && to < HOSTILE_BELOW) {
        const { kept, seized } = seizeHoldings(state.holdings, faction.id);
        if (seized.length > 0) {
          state.holdings = kept;
          const value = seized.reduce((sum, h) => sum + stakeValue(h.techLevel, h.level), 0);
          fx({ kind: 'seized', faction, holdings: seized, value });
        }
      }
    }
    if (result.changes.length > 0) checkAchievements();
  }

  /**
   * Changes the standing with a faction (and, by spillover of `spill`, its neighbours). Returns
   * the change with the faction itself.
   */
  function shiftReputation(factionId: string, delta: number, spill = delta): number {
    const result = adjustReputation(state.reputation, galaxy, factionId, delta, spill);
    applyReputation(result);
    const gained = result.changes.find((c) => c.to > c.from);
    const felt = gained ?? result.changes[0];
    if (felt) {
      const change = Math.abs(felt.to - felt.from);
      fx({ kind: 'favour', faction: felt.faction, up: gained !== undefined, change });
    }
    const own = result.changes.find((c) => c.faction.id === factionId);
    return own ? own.to - own.from : 0;
  }

  /** One jump's worth of fading: every standing drifts a little toward neutral. */
  function driftStandings() {
    applyReputation(driftReputation(state.reputation, galaxy));
  }

  /** Crew of `role` learn from what just happened; level-ups are celebrated. */
  function train(role: RoleId, xp: number) {
    const result = trainCrew(state.crew, role, xp);
    state.crew = result.crew;
    for (const member of result.promoted) fx({ kind: 'crew', change: 'promoted', member });
    if (result.promoted.length > 0) checkAchievements();
  }

  /** Hull lost in a fight or hazard since `before`: the engineer learns from it. */
  function weathered(before: number) {
    const lost = before - state.ship.hull;
    if (lost > 0) train('engineer', lost);
  }

  /** Takes `credits` from the ship (or gives them, when negative). */
  function pay(credits: number) {
    state.ship = { ...state.ship, credits: state.ship.credits - credits };
  }

  /** Selects a system on the map and plots the route there. */
  function select(systemId: string | null) {
    state.selectedSystemId = systemId === state.systemId ? null : systemId;
    state.destination = state.selectedSystemId;
    state.route = state.selectedSystemId
      ? (planRoute(
          galaxy,
          currentSystem(state),
          findSystem(galaxy, state.selectedSystemId),
          shipStats(state.ship).jumpRange
        )?.map((s) => s.id) ?? null)
      : null;
  }

  function setPose({ position, heading }: Pose) {
    state.shipPosition = position;
    state.shipHeading = heading;
  }

  /** Trading commands are only offered while docked; anything else is a UI bug. */
  function docked() {
    const at = dockedAt(state);
    if (!at) throw new Error('Not docked');
    return at;
  }

  /** Shipyard commands are only offered at a settlement's shipyard. */
  function dockedCivilization(): { planet: Planet; civilization: Civilization } {
    const { planet, market } = docked();
    if (market.kind !== 'settlement') throw new Error('Not docked at a civilization');
    return { planet, civilization: market.civilization };
  }

  /** Applies a ship-changing result, or shows its refusal. */
  function applyShip(result: ShipResult) {
    if (!result.ok) return say(result.reason);
    state.ship = result.ship;
    say(null);
  }

  /** True while an encounter, a battle or a jump holds the ship where it is. */
  const busy = () => state.encounter !== null || state.battle !== null || state.jump !== null;

  return {
    state,
    galaxy,
    seed,
    speedMultiplier,
    publish,
    fx,
    say,
    progress,
    checkAchievements,
    shiftReputation,
    driftStandings,
    train,
    weathered,
    pay,
    select,
    setPose,
    docked,
    dockedCivilization,
    applyShip,
    busy
  };
}
