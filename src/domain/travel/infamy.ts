import { roundTo } from '../../core/math';

/**
 * Infamy: how notorious the captain is for raiding merchant ships, whoever flew them. Every raid
 * adds to it and every jump lets a little fade. A notorious captain draws bounty hunters wherever
 * they go, even where no power keeps order, while pirates think twice about stopping one of
 * their own.
 */

/** Infamy a raid adds. */
export const INFAMY_PER_RAID = 1;
/** The most infamy a captain can carry. */
export const MAX_INFAMY = 20;
/** Infamy that fades on every jump: a point every twenty jumps. */
export const INFAMY_FADE = 0.05;
/** Below this, nobody has heard of the captain: no hunter comes. */
export const HUNTED_FROM = 2;

/** Infamy after a raid. */
export const raided = (infamy: number): number => Math.min(MAX_INFAMY, infamy + INFAMY_PER_RAID);

/** Infamy after a jump: it fades toward nothing. */
export const faded = (infamy: number): number =>
  Math.max(0, Math.round((infamy - INFAMY_FADE) * 100) / 100);

/** Chance an arrival brings a bounty hunter: none until the captain is known, then rising. */
export const hunterChance = (infamy: number): number =>
  infamy < HUNTED_FROM ? 0 : Math.min(0.35, 0.035 * infamy);

/** What pirates' interest in the captain is multiplied by: they let a known corsair pass. */
export const pirateInterest = (infamy: number): number => Math.max(0.25, 1 - infamy / 8);

/** What a fixer at an independent world asks per point of infamy wiped, scaled like the gas. */
export const FIXER_PER_POINT = 150;

/**
 * What a fixer asks to wipe the captain's name off the hunters' lists, in a region of range tier
 * `tier`: dearer the worse the name, and tenfold per tier, so a rich pirate pays a rich fee.
 */
export const fixerFee = (tier: number, infamy: number): number =>
  Math.max(10, roundTo(FIXER_PER_POINT * 10 ** tier * infamy, 10));
