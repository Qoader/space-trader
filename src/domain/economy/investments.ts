/**
 * Stakes in settlement refineries. A producing settlement sells shares in its refinery in five
 * levels, each dearer than the last; every level owned pays a dividend on each jump the ship
 * makes, wherever it goes. Richer (higher-tech) refineries cost more and pay more. A stake pays
 * for itself in about 15–25 jumps, so it is a long-horizon goal that compounds.
 */
export type Holding = {
  planetId: string;
  planetName: string;
  systemName: string;
  techLevel: number;
  level: number;
};

export const MAX_STAKE = 5;

/** Prices and payouts grow threefold per tech level. */
const techScale = (techLevel: number): number => 3 ** (techLevel - 1);

/** What raising a stake from `level` to `level + 1` costs. */
export const stakeCost = (techLevel: number, level: number): number =>
  Math.round((500 * 1.55 ** level * techScale(techLevel)) / 10) * 10;

/** The dividend a stake of `level` pays per jump. */
export const dividend = (techLevel: number, level: number): number =>
  level === 0 ? 0 : Math.round(25 * level * (1 + 0.3 * (level - 1)) * techScale(techLevel));

/** Everything the holdings pay on one jump. */
export const totalDividends = (holdings: readonly Holding[]): number =>
  holdings.reduce((sum, h) => sum + dividend(h.techLevel, h.level), 0);
