import { REPAINT_PRICE, type HullId, type ShipLook } from './appearance';
import { CORE_KINDS, type SlotKind } from './modules';

/**
 * Hull frames: the shape a shipyard builds decides more than looks. Every frame has the core slots
 * (engine, armour, cargo, containment, radar); frames differ in weapon, shield and utility slots,
 * base strength, agility and cargo room.
 */
export type HullFrame = {
  id: HullId;
  name: string;
  price: number;
  /** What the frame is built for, in a word or two. */
  role: string;
  blurb: string;
  /** Hull strength before armour. */
  hull: number;
  /** Chance an aimed shot misses the frame, before the engine and utilities. */
  dodge: number;
  /** Cargo units the frame adds to its hold. */
  cargo: number;
  weapon: number;
  shield: number;
  utility: number;
  /** The lowest shipyard tech level that builds it. */
  minTech: number;
};

export const HULLS: Record<HullId, HullFrame> = {
  dart: {
    id: 'dart',
    name: 'Dart',
    price: 300,
    role: 'Scout',
    blurb: 'Small and nimble: hard to hit, but no shield mount.',
    hull: 100,
    dodge: 0.12,
    cargo: 0,
    weapon: 1,
    shield: 0,
    utility: 1,
    minTech: 1
  },
  wedge: {
    id: 'wedge',
    name: 'Wedge',
    price: 600,
    role: 'Fighter',
    blurb: 'Twin guns and a shield on a quick frame.',
    hull: 115,
    dodge: 0.09,
    cargo: 0,
    weapon: 2,
    shield: 1,
    utility: 0,
    minTech: 1
  },
  hauler: {
    id: 'hauler',
    name: 'Hauler',
    price: 800,
    role: 'Freighter',
    blurb: 'A roomy hold and two utility bays; slow and easy to hit.',
    hull: 140,
    dodge: 0.02,
    cargo: 20,
    weapon: 1,
    shield: 1,
    utility: 2,
    minTech: 1
  },
  saucer: {
    id: 'saucer',
    name: 'Saucer',
    price: 12_000,
    role: 'Bulwark',
    blurb: 'Two shield emitters and a utility bay: built to outlast.',
    hull: 110,
    dodge: 0.06,
    cargo: 5,
    weapon: 1,
    shield: 2,
    utility: 1,
    minTech: 2
  },
  twin: {
    id: 'twin',
    name: 'Twin',
    price: 150_000,
    role: 'Gunship',
    blurb: 'Three hardpoints on a heavy frame.',
    hull: 160,
    dodge: 0.03,
    cargo: 0,
    weapon: 3,
    shield: 1,
    utility: 1,
    minTech: 3
  },
  corsair: {
    id: 'corsair',
    name: 'Corsair',
    price: 10_000,
    role: 'Hunter',
    blurb: 'Forward-swept and fast: twin guns and two utility bays, but no shield.',
    hull: 105,
    dodge: 0.14,
    cargo: 0,
    weapon: 2,
    shield: 0,
    utility: 2,
    minTech: 2
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion',
    price: 4_000_000,
    role: 'Dreadnought',
    blurb: 'A fortress that flies: three guns, two shields, two bays, and no dodge at all.',
    hull: 220,
    dodge: 0,
    cargo: 10,
    weapon: 3,
    shield: 2,
    utility: 2,
    minTech: 4
  }
};

export const SLOT_IDS = [
  'engine',
  'armour',
  'cargo',
  'containment',
  'sensors',
  'weapon1',
  'weapon2',
  'weapon3',
  'shield1',
  'shield2',
  'utility1',
  'utility2'
] as const;
export type SlotId = (typeof SLOT_IDS)[number];

export const isSlotId = (value: unknown): value is SlotId =>
  typeof value === 'string' && (SLOT_IDS as readonly string[]).includes(value);

/** The kind of module a slot takes. */
export const slotKindOf = (slot: SlotId): SlotKind =>
  slot.startsWith('weapon')
    ? 'weapon'
    : slot.startsWith('shield')
      ? 'shield'
      : slot.startsWith('utility')
        ? 'utility'
        : (slot as SlotKind);

/** The slots a frame offers, core slots first, then its weapons, shields and utilities. */
export function slotsOf(hull: HullId): SlotId[] {
  const frame = HULLS[hull];
  const numbered = (kind: 'weapon' | 'shield' | 'utility', n: number) =>
    Array.from({ length: n }, (_, i) => `${kind}${i + 1}` as SlotId);
  return [
    ...CORE_KINDS,
    ...numbered('weapon', frame.weapon),
    ...numbered('shield', frame.shield),
    ...numbered('utility', frame.utility)
  ];
}

/** What changing from `from` to `to` costs: the new hull's price, plus a repaint if colours change. */
export function refitCost(from: ShipLook, to: ShipLook): number {
  const hull = to.hull === from.hull ? 0 : HULLS[to.hull].price;
  const paint = to.paint === from.paint && to.accent === from.accent ? 0 : REPAINT_PRICE;
  return hull + paint;
}
