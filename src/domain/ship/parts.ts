import { MAX_GRADE, type SlotId } from './ship';

/**
 * Ship parts: one per slot and grade. Grade 0 is the stock part a new ship carries; grades 1 to
 * `MAX_GRADE` are sold by shipyards of that tech level.
 */
const PART_NAMES: Record<SlotId, readonly string[]> = {
  engine: [
    'Stock thrusters',
    'Ion drive',
    'Fusion drive',
    'Plasma drive',
    'Anti-matter engine',
    'Warp coil'
  ],
  hull: [
    'Stock plating',
    'Alloy plating',
    'Titanium plating',
    'Ceramic armour',
    'Nanoweave armour',
    'Neutronium plating'
  ],
  cargo: [
    'Stock hold',
    'Cargo rack',
    'Cargo bay',
    'Expanded hold',
    'Compression hold',
    'Pocket-space hold'
  ],
  containment: [
    'Stock gas tank',
    'Pressure tank',
    'Cryo tank',
    'Magnetic bottle',
    'Stasis tank',
    'Singularity vessel'
  ],
  sensors: [
    'Stock scanner',
    'Radar array',
    'Lidar array',
    'Neutrino scanner',
    'Tachyon scanner',
    'G-wave sensor'
  ],
  weapons: [
    'Stock blaster',
    'Pulse laser',
    'Beam laser',
    'Railgun',
    'Plasma lance',
    'Graviton cannon'
  ]
};

export function partName(slot: SlotId, grade: number): string {
  const name = PART_NAMES[slot][grade];
  if (name === undefined) throw new Error(`No ${slot} part of grade ${grade}`);
  return name;
}

/** Price of a part of `grade` before a shipyard's own price factor: doubles with each grade. */
export const basePartPrice = (grade: number): number => 400 * Math.pow(2, grade - 1);

/**
 * Whether a part of `grade` would improve the slot at all: the stock gas tank already carries
 * tier 1, so a grade-1 containment part adds nothing and is never sold.
 */
export const isUsefulPart = (slot: SlotId, grade: number): boolean =>
  grade >= 1 && grade <= MAX_GRADE && !(slot === 'containment' && grade === 1);
