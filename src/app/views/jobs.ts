import { cargoOf } from '../../domain/ship/ship';
import { jumpsLeft, type Contract } from '../../domain/trade/contracts';
import { bountyJumpsLeft, type Bounty } from '../../domain/travel/bounties';
import type { DockedAt, GameState } from '../state';
import type { Marque } from '../../domain/politics/marque';
import { findFaction } from '../../domain/politics/factions';
import { cssColor } from '../../core/color';

/** A contract under way. */
export type ContractView = Contract & {
  jumpsLeft: number;
  /** Whether the ship is in the destination system. */
  here: boolean;
  /** Whether it can be handed over now: docked at a settlement there, with the gas aboard. */
  deliverable: boolean;
};

export type OfferView = Contract & { jumpsLeft: number };

export type PostedBountyView = Bounty & { jumpsLeft: number };

/** A bounty under way; `here` when its target hides in the current system. */
export type BountyView = Bounty & { jumpsLeft: number; here: boolean };

/** Contracts under way, soonest deadline first. */
export const contractsUnderWay = (state: GameState, docked: DockedAt | null): ContractView[] =>
  [...state.contracts]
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
    });

/** Contracts posted where the ship is docked (settlements only). */
export const contractsPosted = (state: GameState, docked: DockedAt | null): OfferView[] =>
  (docked ? (state.offers[docked.planet.id] ?? []) : []).map((c) => ({
    ...c,
    jumpsLeft: jumpsLeft(c, state.jumps)
  }));

export const bountiesUnderWay = (state: GameState): BountyView[] =>
  state.bounties.map((b) => ({
    ...b,
    jumpsLeft: bountyJumpsLeft(b, state.jumps),
    here: b.systemId === state.systemId
  }));

/** The bounty posted where the ship is docked, if any. */
export const bountiesPosted = (state: GameState, docked: DockedAt | null): PostedBountyView[] =>
  (docked ? (state.bountyOffers[docked.planet.id] ?? []) : []).map((b) => ({
    ...b,
    jumpsLeft: bountyJumpsLeft(b, state.jumps)
  }));

/** A letter of marque held, with the target's colour and the jumps it has left. */
export type MarqueView = Marque & { color: string; jumpsLeft: number };

/** Letters of marque held, soonest to lapse first. */
export const marquesHeld = (state: GameState): MarqueView[] =>
  state.marques
    .map((m) => ({
      ...m,
      color: cssColor(findFaction(state.galaxy, m.targetId).color),
      jumpsLeft: m.expires - state.jumps
    }))
    .sort((a, b) => a.jumpsLeft - b.jumpsLeft);
