export const GAS_COLOURS = ['red', 'green', 'blue'] as const;
export type GasColour = (typeof GAS_COLOURS)[number];

/**
 * Gas tiers. A civilization refines every tier up to its tech level; a ship carries tiers above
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

export type Cargo = Partial<Record<ResourceId, number>>;

export const cargoUsed = (cargo: Cargo): number =>
  Object.values(cargo).reduce((sum, qty) => sum + (qty ?? 0), 0);
