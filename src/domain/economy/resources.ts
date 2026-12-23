export const GAS_COLOURS = ['red', 'green', 'blue'] as const;
export type GasColour = (typeof GAS_COLOURS)[number];

/**
 * Gas tiers. A market sells only the tier of its tech level; a ship carries tiers above
 * 1 only with a gas containment part of that grade.
 */
export const TIERS = [1, 2, 3, 4, 5] as const;
export type Tier = (typeof TIERS)[number];

/** A tradeable good: one colour of gas at one tier, e.g. `red3`. */
export type ResourceId = `${GasColour}${Tier}`;

export const RESOURCE_IDS: readonly ResourceId[] = GAS_COLOURS.flatMap((colour) =>
  TIERS.map((tier): ResourceId => `${colour}${tier}`)
);

export type ResourceInfo = {
  id: ResourceId;
  colour: GasColour;
  tier: Tier;
  name: string;
  icon: string;
};

const ICONS: Record<GasColour, string> = { red: '🔴', green: '🟢', blue: '🔵' };
const capitalize = (s: string) => `${s[0]?.toUpperCase()}${s.slice(1)}`;

export const RESOURCES = Object.fromEntries(
  GAS_COLOURS.flatMap((colour) =>
    TIERS.map((tier): [ResourceId, ResourceInfo] => {
      const id: ResourceId = `${colour}${tier}`;
      return [
        id,
        { id, colour, tier, name: `${capitalize(colour)} gas T${tier}`, icon: ICONS[colour] }
      ];
    })
  )
) as Record<ResourceId, ResourceInfo>;

/** Each tier trades at ten times the price of the one below. */
export const tierMultiplier = (tier: Tier): number => 10 ** (tier - 1);

/**
 * The gas tier of a region of range tier `rangeTier` (0 near the start): one above it, as
 * advanced as its settlements. Free gas, outposts and rewards there follow it.
 */
export const gasTierAt = (rangeTier: number): Tier =>
  Math.max(1, Math.min(5, rangeTier + 1)) as Tier;

/** How rich a region is: its gas tier's price multiplier, which rewards there follow. */
export const priceScaleAt = (rangeTier: number): number => tierMultiplier(gasTierAt(rangeTier));

export type Cargo = Partial<Record<ResourceId, number>>;

export const cargoUsed = (cargo: Cargo): number =>
  Object.values(cargo).reduce((sum, qty) => sum + (qty ?? 0), 0);
