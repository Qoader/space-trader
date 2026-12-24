import { roundTo } from '../../core/math';
import { HOSTILE_BELOW } from './reputation';

/**
 * Letters of marque: a power at war commissions the captain to raid its enemy's shipping. Raids
 * on that enemy's merchants are then a privateer's, not a pirate's: they earn no infamy, the
 * issuer pays a prize on top of the plunder, and its standing rises. The enemy hates the captain
 * just the same.
 */
export type Marque = {
  issuerId: string;
  issuerName: string;
  targetId: string;
  targetName: string;
  /** The jump count after which it lapses. */
  expires: number;
};

/** Jumps a letter runs for. */
export const MARQUE_JUMPS = 30;
/** Share of the plunder the issuer pays on top, as the prize. */
export const MARQUE_PRIZE = 0.5;
/** Standing with the issuer each raid under its letter earns. */
export const MARQUE_FAVOUR = 4;

/** What a letter costs at a power of richest range tier `tier`: scaled like the gas. */
export const marqueCost = (tier: number): number => roundTo(400 * 10 ** tier, 50);

/** Whether a power standing at `reputation` with the captain would sell a letter: not if hostile. */
export const sellsMarque = (reputation: number): boolean => reputation >= HOSTILE_BELOW;

/** Whether a letter has lapsed by jump `jumps`. */
export const marqueExpired = (marque: Marque, jumps: number): boolean => jumps > marque.expires;

/** The letter, if any, that covers a raid on a ship of `targetId`. */
export const marqueAgainst = (marques: readonly Marque[], targetId: string): Marque | undefined =>
  marques.find((m) => m.targetId === targetId);
