import { roundTo } from '../../core/math';

/**
 * Stakes in settlement refineries. A producing settlement sells shares in its refinery in five
 * levels, each dearer than the last; every level owned pays a dividend on each jump the ship
 * makes, wherever it goes. Richer (higher-tech) refineries cost more and pay more. A stake is a
 * place to park a fortune, not a money machine: it pays a thousandth of what it cost on every
 * jump, so it takes about a thousand jumps to pay for itself.
 *
 * Only allies may invest: a faction sells stakes to captains it holds at its highest standing,
 * and seizes every stake it sold if the captain's standing with it falls to hostile. What a stake
 * pays follows the standing with its faction (`stakeYield`): the full dividend to an ally, less
 * as the standing cools, nothing once it is back to neutral.
 */
export type Holding = {
  planetId: string;
  /** The faction whose settlement sold the stake: turn hostile to it and the stake is seized. */
  factionId: string;
  planetName: string;
  systemName: string;
  techLevel: number;
  level: number;
};

export const MAX_STAKE = 5;

/** Prices grow tenfold per tech level, like the gas a refinery of that level sells. */
const techScale = (techLevel: number): number => 10 ** (techLevel - 1);

/** What raising a stake from `level` to `level + 1` costs. */
export const stakeCost = (techLevel: number, level: number): number =>
  roundTo(5000 * 1.8 ** level * techScale(techLevel), 10);

/** Share of what a stake cost that it pays back on every jump. */
export const DIVIDEND_RATE = 0.001;

/** What a stake of `level` cost in all, level by level. */
export const stakeValue = (techLevel: number, level: number): number =>
  Array.from({ length: level }, (_, l) => stakeCost(techLevel, l)).reduce((a, b) => a + b, 0);

/** The dividend a stake of `level` pays per jump: a thousandth of what it cost. */
export const dividend = (techLevel: number, level: number): number =>
  Math.round(stakeValue(techLevel, level) * DIVIDEND_RATE);

/** Standing at which a stake pays nothing: the top of neutral (the lowest friendly value). */
export const YIELD_FLOOR = 15;
/** Standing at which a stake pays its full dividend: allied. */
export const YIELD_FULL = 80;

/**
 * Share of its dividend a stake pays at `reputation` with the faction that sold it: rising in a
 * straight line from nothing at the top of neutral to all of it at allied.
 */
export const stakeYield = (reputation: number): number =>
  Math.max(0, Math.min(1, (reputation - YIELD_FLOOR) / (YIELD_FULL - YIELD_FLOOR)));

/** What a holding pays on one jump at `reputation` with its faction. */
export const holdingPays = (holding: Holding, reputation: number): number =>
  Math.round(dividend(holding.techLevel, holding.level) * stakeYield(reputation));

/** Everything the holdings pay on one jump, given the standing with each faction. */
export const totalDividends = (
  holdings: readonly Holding[],
  reputation: Readonly<Record<string, number>>
): number => holdings.reduce((sum, h) => sum + holdingPays(h, reputation[h.factionId] ?? 0), 0);

/** The holdings a faction seizes when the captain turns hostile to it, and those kept. */
export function seizeHoldings(
  holdings: readonly Holding[],
  factionId: string
): { kept: Holding[]; seized: Holding[] } {
  return {
    kept: holdings.filter((h) => h.factionId !== factionId),
    seized: holdings.filter((h) => h.factionId === factionId)
  };
}
