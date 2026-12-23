import { roundTo } from '../../core/math';

/**
 * Ship modules: every system aboard is a module of some type and grade, fitted in a slot of the
 * hull or stored in the hold. Grade 0 is the stock module a new ship carries; grades 1 to
 * `MAX_GRADE` are sold by shipyards of that tech level or better.
 */

/** Modules come in grades 1 to `MAX_GRADE`; 0 is a stock module. */
export const MAX_GRADE = 5;

/** What kind of slot a module needs. */
export const SLOT_KINDS = [
  'engine',
  'armour',
  'cargo',
  'containment',
  'sensors',
  'weapon',
  'shield',
  'utility'
] as const;
export type SlotKind = (typeof SLOT_KINDS)[number];

/** Every hull has exactly one slot of each core kind, never empty: removing a module refits stock. */
export const CORE_KINDS = ['engine', 'armour', 'cargo', 'containment', 'sensors'] as const;
export type CoreKind = (typeof CORE_KINDS)[number];
export const isCoreKind = (kind: SlotKind): kind is CoreKind =>
  (CORE_KINDS as readonly string[]).includes(kind);

export const SLOT_KIND_NAMES: Record<SlotKind, string> = {
  engine: 'Engine',
  armour: 'Hull armour',
  cargo: 'Cargo bay',
  containment: 'Gas containment',
  sensors: 'Radar',
  weapon: 'Weapon',
  shield: 'Shield',
  utility: 'Utility'
};

/** How a weapon hurts: shields and armour each stop some kinds better than others. */
export const DAMAGE_TYPES = ['energy', 'kinetic', 'explosive', 'ion'] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export const DAMAGE_INFO: Record<DamageType, { name: string; icon: string; color: string }> = {
  energy: { name: 'Energy', icon: '✦', color: '#5ad1ff' },
  kinetic: { name: 'Kinetic', icon: '●', color: '#ffb054' },
  explosive: { name: 'Explosive', icon: '✸', color: '#ff6a5a' },
  ion: { name: 'Ion', icon: 'ϟ', color: '#b58cff' }
};

export const MODULE_TYPES = [
  'drive',
  'plating',
  'hold',
  'tank',
  'scanner',
  'laser',
  'railgun',
  'missiles',
  'ion',
  'plasma',
  'prism',
  'deflector',
  'phase',
  'pointDefense',
  'ecm',
  'drones',
  'targeting',
  'capacitor',
  'afterburner',
  'cargoPod'
] as const;
export type ModuleType = (typeof MODULE_TYPES)[number];

/** One module: a type and a grade. Modules of the same type and grade are interchangeable. */
export type Module = { type: ModuleType; grade: number };

export type ModuleInfo = {
  type: ModuleType;
  slot: SlotKind;
  name: string;
  /** Core modules name each grade; the others are "Railgun Mk III". */
  gradeNames?: readonly string[];
  /** One line on what it does, for the shipyard and the ship screen. */
  blurb: string;
  /** Multiplies the base price of its grade. */
  priceFactor: number;
  /** The lowest grade made: shipyards below it never sell the type. */
  minGrade: number;
};

const info = (
  type: ModuleType,
  slot: SlotKind,
  name: string,
  blurb: string,
  priceFactor = 1,
  minGrade = 1,
  gradeNames?: readonly string[]
): ModuleInfo => ({ type, slot, name, blurb, priceFactor, minGrade, gradeNames });

export const MODULES: Record<ModuleType, ModuleInfo> = {
  drive: info('drive', 'engine', 'Drive', 'Jump range, dodge and escape.', 1, 1, [
    'Stock thrusters',
    'Ion drive',
    'Fusion drive',
    'Plasma drive',
    'Anti-matter engine',
    'Warp coil'
  ]),
  plating: info(
    'plating',
    'armour',
    'Plating',
    'Hull strength; armour shrugs off energy and blasts, less so slugs.',
    1,
    1,
    [
      'Stock plating',
      'Alloy plating',
      'Titanium plating',
      'Ceramic armour',
      'Nanoweave armour',
      'Neutronium plating'
    ]
  ),
  hold: info('hold', 'cargo', 'Hold', 'Cargo space for gas and spare modules.', 1, 1, [
    'Stock hold',
    'Cargo rack',
    'Cargo bay',
    'Expanded hold',
    'Compression hold',
    'Pocket-space hold'
  ]),
  tank: info('tank', 'containment', 'Tank', 'Carries gas up to its grade in tier.', 1, 2, [
    'Stock gas tank',
    'Pressure tank',
    'Cryo tank',
    'Magnetic bottle',
    'Stasis tank',
    'Singularity vessel'
  ]),
  scanner: info(
    'scanner',
    'sensors',
    'Radar',
    'Sensor range and aim; reads enemy loadouts in battle.',
    1,
    1,
    [
      'Stock scanner',
      'Radar array',
      'Lidar array',
      'Neutrino scanner',
      'Tachyon scanner',
      'G-wave sensor'
    ]
  ),
  laser: info('laser', 'weapon', 'Pulse laser', 'Energy: accurate, melts shields, weak on armour.'),
  railgun: info(
    'railgun',
    'weapon',
    'Railgun',
    'Kinetic: punches through armour, bounces off shields, misses nimble ships.',
    1.1
  ),
  missiles: info(
    'missiles',
    'weapon',
    'Missile rack',
    'Explosive: huge homing salvo every other round; point defence shoots it down.',
    1.3
  ),
  ion: info(
    'ion',
    'weapon',
    'Ion cannon',
    'Ion: strips shields fast and may jam the target’s weapons; barely scratches hulls.',
    1.2
  ),
  plasma: info(
    'plasma',
    'weapon',
    'Plasma lance',
    'Energy: heavy bolts that ignore armour entirely.',
    1.5,
    3
  ),
  prism: info(
    'prism',
    'shield',
    'Prism screen',
    'Shield tuned against energy and ion; slugs tear through it.',
    1.2
  ),
  deflector: info(
    'deflector',
    'shield',
    'Deflector',
    'Shield tuned against slugs and blasts; energy burns through it.',
    1.2
  ),
  phase: info(
    'phase',
    'shield',
    'Phase shield',
    'Even protection against everything, and fast to recharge.',
    1.6,
    3
  ),
  pointDefense: info(
    'pointDefense',
    'utility',
    'Point defence',
    'Turrets that shoot down incoming missiles.',
    0.9
  ),
  ecm: info('ecm', 'utility', 'ECM jammer', 'Throws off enemy aim.', 0.9),
  drones: info(
    'drones',
    'utility',
    'Repair drones',
    'Patch the hull every battle round and after every jump.',
    1
  ),
  targeting: info(
    'targeting',
    'utility',
    'Targeting computer',
    'Better aim and critical hits; enables called shots.',
    0.9
  ),
  capacitor: info(
    'capacitor',
    'utility',
    'Capacitor bank',
    'Starts battles charged and makes overcharged volleys hit harder.',
    0.9
  ),
  afterburner: info(
    'afterburner',
    'utility',
    'Afterburner',
    'More dodge and a better escape.',
    0.8
  ),
  cargoPod: info('cargoPod', 'utility', 'Cargo pod', 'Extra cargo space.', 0.7)
};

const MARKS = ['', 'I', 'II', 'III', 'IV', 'V'];

export function moduleName({ type, grade }: Module): string {
  const { gradeNames, name } = MODULES[type];
  if (gradeNames) {
    const named = gradeNames[grade];
    if (named === undefined) throw new Error(`No ${type} of grade ${grade}`);
    return named;
  }
  if (grade === 0) return type === 'laser' ? 'Stock blaster' : `Stock ${name.toLowerCase()}`;
  return `${name} Mk ${MARKS[grade] ?? grade}`;
}

/**
 * Price of a module of `grade` before its type's factor: tenfold with each grade, like the gas of
 * the tier it opens, so every grade costs about as many jumps of trading at the tier before.
 */
export const basePartPrice = (grade: number): number => 400 * Math.pow(10, grade - 1);

/** What a shipyard asks for a module before its own price factor; stock modules are worthless. */
export const moduleValue = ({ type, grade }: Module): number =>
  grade <= 0 ? 0 : roundTo(basePartPrice(grade) * MODULES[type].priceFactor, 10);

/** Share of its value a shipyard pays for a used module. */
export const RESALE = 0.5;

/** Cargo units a module takes up when stored in the hold. */
export const MODULE_BULK = 2;

export const sameModule = (a: Module, b: Module): boolean =>
  a.type === b.type && a.grade === b.grade;

export const isModuleType = (value: unknown): value is ModuleType =>
  typeof value === 'string' && (MODULE_TYPES as readonly string[]).includes(value);

export const isModule = (value: unknown): value is Module =>
  typeof value === 'object' &&
  value !== null &&
  isModuleType((value as Module).type) &&
  Number.isInteger((value as Module).grade) &&
  (value as Module).grade >= 0 &&
  (value as Module).grade <= MAX_GRADE;

/** A weapon's character: what it does per shot, against what. */
export type WeaponSpec = {
  type: DamageType;
  /** Damage of one shot at grade `g`, before luck. */
  damage: (g: number) => number;
  /** Chance to hit a target that does not dodge. */
  accuracy: number;
  /** How much the target's dodge counts against it: missiles home in, slugs fly straight. */
  evasion: number;
  /** Damage multiplier against shields, and against the hull. */
  vsShield: number;
  vsHull: number;
  /** Share of the target's armour it ignores. */
  pierce: number;
  /** Rounds it must rest after firing. */
  cooldown: number;
  /** Chance a hit jams the target's weapons for its next round. */
  jam?: (g: number) => number;
  /** Point defence may shoot it down. */
  interceptable?: boolean;
};

export const WEAPONS: Partial<Record<ModuleType, WeaponSpec>> = {
  laser: {
    type: 'energy',
    damage: (g) => 11 + 8 * g,
    accuracy: 0.9,
    evasion: 1,
    vsShield: 1.4,
    vsHull: 0.8,
    pierce: 0,
    cooldown: 0
  },
  railgun: {
    type: 'kinetic',
    damage: (g) => 13 + 10 * g,
    accuracy: 0.82,
    evasion: 1.6,
    vsShield: 0.55,
    vsHull: 1.35,
    pierce: 0.5,
    cooldown: 0
  },
  missiles: {
    type: 'explosive',
    damage: (g) => 26 + 20 * g,
    accuracy: 0.95,
    evasion: 0.35,
    vsShield: 0.8,
    vsHull: 1.25,
    pierce: 0,
    cooldown: 1,
    interceptable: true
  },
  ion: {
    type: 'ion',
    damage: (g) => 9 + 6 * g,
    accuracy: 0.9,
    evasion: 1,
    vsShield: 2.2,
    vsHull: 0.3,
    pierce: 0,
    cooldown: 0,
    jam: (g) => 0.25 + 0.05 * g
  },
  plasma: {
    type: 'energy',
    damage: (g) => 16 + 11 * g,
    accuracy: 0.85,
    evasion: 1.1,
    vsShield: 1,
    vsHull: 1.15,
    pierce: 1,
    cooldown: 0
  }
};

/** A shield's character: how much it holds, how fast it recovers, what it stops best. */
export type ShieldSpec = {
  capacity: (g: number) => number;
  regen: (g: number) => number;
  /** Shield drained per point of each damage type: below 1 it is tuned against that type. */
  taken: Record<DamageType, number>;
};

export const SHIELDS: Partial<Record<ModuleType, ShieldSpec>> = {
  prism: {
    capacity: (g) => 14 + 12 * g,
    regen: (g) => 2 + g,
    taken: { energy: 0.55, ion: 0.6, kinetic: 1.2, explosive: 1 }
  },
  deflector: {
    capacity: (g) => 16 + 12 * g,
    regen: (g) => 2 + g,
    taken: { energy: 1.2, ion: 1.1, kinetic: 0.55, explosive: 0.65 }
  },
  phase: {
    capacity: (g) => 10 + 10 * g,
    regen: (g) => 5 + 2 * g,
    taken: { energy: 0.8, ion: 0.8, kinetic: 0.8, explosive: 0.8 }
  }
};

/** Short labels of what a module does at its grade, for cards and tooltips. */
export function moduleFacts({ type, grade: g }: Module): string[] {
  const weapon = WEAPONS[type];
  if (weapon) {
    const facts = [
      `${weapon.damage(g)} ${DAMAGE_INFO[weapon.type].name.toLowerCase()}`,
      `${Math.round(weapon.accuracy * 100)}% aim`
    ];
    if (weapon.cooldown) facts.push(`fires every ${weapon.cooldown + 1} rounds`);
    if (weapon.pierce) facts.push(weapon.pierce >= 1 ? 'ignores armour' : 'pierces armour');
    if (weapon.jam) facts.push(`${Math.round(weapon.jam(g) * 100)}% jam`);
    return facts;
  }
  const shield = SHIELDS[type];
  if (shield) {
    const best = (Object.keys(shield.taken) as DamageType[]).filter((t) => shield.taken[t] < 0.9);
    return [
      `${shield.capacity(g)} shield`,
      `+${shield.regen(g)}/round`,
      best.length === 4
        ? 'resists all'
        : `resists ${best.map((t) => DAMAGE_INFO[t].name.toLowerCase()).join(', ')}`
    ];
  }
  switch (type) {
    case 'drive':
      return [`${jumpRangeAt(g)} ly jump`, `+${pct(DRIVE_DODGE * g)} dodge`];
    case 'plating':
      return [`+${PLATING_HULL * g} hull`, `${pct(ARMOUR_PER_GRADE * g)} armour`];
    case 'hold':
      return [`${holdCapacityAt(g)} cargo`];
    case 'tank':
      return [`gas up to T${Math.max(1, g)}`];
    case 'scanner':
      return [
        `${sensorRangeAt(g)} ly sensors`,
        `+${pct(SCANNER_AIM * g)} aim`,
        INTEL_LABELS[g] ?? ''
      ];
    case 'pointDefense':
      return [`${pct(interceptAt(g))} intercept`];
    case 'ecm':
      return [`−${pct(ecmAt(g))} enemy aim`];
    case 'drones':
      return [`+${dronesAt(g)} hull/round`, `+${g * 2} hull/jump`];
    case 'targeting':
      return [`+${pct(0.03 + 0.015 * g)} aim`, `${pct(critAt(g))} crit`];
    case 'capacitor':
      return [`starts with ${g >= 3 ? 2 : 1}⚡`, `+${pct(0.12 * g)} overcharge`];
    case 'afterburner':
      return [`+${pct(0.03 + 0.015 * g)} dodge`, `+${pct(0.1 + 0.04 * g)} escape`];
    case 'cargoPod':
      return [`+${podCapacityAt(g)} cargo`];
    default:
      return [];
  }
}

const pct = (p: number) => `${Math.round(p * 100)}%`;

/** Jump range, in light years, of a drive of `grade`. The galaxy's range tiers follow it. */
export const jumpRangeAt = (grade: number): number => 22 + grade * 8;
/**
 * Sensor range, in light years, of a radar of `grade`: always beyond the jump range of a drive of
 * the same grade, so every system in jump range of a visited system is scanned.
 */
export const sensorRangeAt = (grade: number): number => 25 + grade * 10;
export const holdCapacityAt = (grade: number): number => 20 + grade * 15;
export const podCapacityAt = (grade: number): number => 10 + grade * 5;
export const PLATING_HULL = 50;
/** Share of each hit armour absorbs per grade of plating. */
export const ARMOUR_PER_GRADE = 0.07;
export const DRIVE_DODGE = 0.025;
export const DRIVE_ESCAPE = 0.08;
export const SCANNER_AIM = 0.02;
export const interceptAt = (g: number) => 0.3 + 0.07 * g;
export const ecmAt = (g: number) => 0.04 + 0.02 * g;
export const dronesAt = (g: number) => 2 + 2 * g;
export const critAt = (g: number) => 0.05 + 0.03 * g;

/** What the radar reads off an enemy ship, by grade. */
export const INTEL_LABELS = [
  'sees hulls only',
  'reads weapons',
  'reads full loadout',
  'reads enemy intent',
  'reads intent, called shots',
  'reads intent, called shots'
];
