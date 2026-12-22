import type { Random } from '../../core/random';
import type { HullId, ShipLook, PaintId } from './appearance';
import { HULLS, slotKindOf, slotsOf } from './hulls';
import { MAX_GRADE, MODULES, type Module, type ModuleType } from './modules';
import { loadoutStats, type Fitted, type Loadout, type ShipStats } from './ship';

/**
 * Doctrines: how a civilization builds its warships. Each power fields ships of its doctrine
 * (with minor variations), and its shipyards stock mostly the modules its doctrine favours.
 */
export const DOCTRINE_IDS = ['ironclad', 'convoy', 'arc', 'lance', 'raider'] as const;
export type DoctrineId = (typeof DOCTRINE_IDS)[number];

export type Doctrine = {
  id: DoctrineId;
  name: string;
  icon: string;
  blurb: string;
  /** How to beat it. */
  counter: string;
  /** Frames it builds, favourite first. */
  hulls: readonly HullId[];
  /** Weapons, in the order its hardpoints are filled. */
  weapons: readonly ModuleType[];
  shields: readonly ModuleType[];
  utilities: readonly ModuleType[];
  /** Grades above the norm in armour and the engine. */
  armour: number;
  engine: number;
  paint: PaintId;
  accent: PaintId;
};

export const DOCTRINES: Record<DoctrineId, Doctrine> = {
  ironclad: {
    id: 'ironclad',
    counter:
      'Armour shrugs off lasers and blasts: bring railguns or plasma. Their slugs miss nimble ships.',
    name: 'Ironclad',
    icon: '⛊',
    blurb: 'Heavy armour and railguns, slow and relentless.',
    hulls: ['twin', 'wedge', 'bastion'],
    weapons: ['railgun', 'railgun', 'missiles'],
    shields: ['deflector'],
    utilities: ['drones', 'targeting'],
    armour: 1,
    engine: -1,
    paint: 'graphite',
    accent: 'amber'
  },
  convoy: {
    id: 'convoy',
    counter: 'Point defence eats missiles and prism screens fold under railguns.',
    name: 'Convoy',
    icon: '⛟',
    blurb: 'Shielded freighters with missile racks and point defence.',
    hulls: ['hauler', 'saucer', 'bastion'],
    weapons: ['missiles', 'laser'],
    shields: ['prism', 'deflector'],
    utilities: ['pointDefense', 'ecm'],
    armour: 0,
    engine: 0,
    paint: 'gold',
    accent: 'teal'
  },
  arc: {
    id: 'arc',
    counter:
      'Ion jams your guns and strips shields; a prism screen resists it. Thin armour: hit the hull.',
    name: 'Arc',
    icon: '✺',
    blurb: 'Ion cannons and layered shields: strip, jam, outlast.',
    hulls: ['saucer', 'wedge'],
    weapons: ['ion', 'laser', 'laser'],
    shields: ['prism', 'phase'],
    utilities: ['targeting', 'capacitor'],
    armour: 0,
    engine: 0,
    paint: 'frost',
    accent: 'violet'
  },
  lance: {
    id: 'lance',
    counter: 'Energy volleys: a prism screen drinks them. Brace when they charge up.',
    name: 'Lance',
    icon: '✠',
    blurb: 'Energy weapons and charged volleys: strike first, strike hard.',
    hulls: ['corsair', 'wedge', 'twin'],
    weapons: ['plasma', 'laser', 'laser'],
    shields: ['prism'],
    utilities: ['capacitor', 'afterburner'],
    armour: 0,
    engine: 1,
    paint: 'crimson',
    accent: 'gold'
  },
  raider: {
    id: 'raider',
    counter: 'Evasive but fragile: missiles home in, deflectors stop their slugs.',
    name: 'Raider',
    icon: '☠',
    blurb: 'Quick, jammed and dirty: lasers, slugs and afterburners.',
    hulls: ['dart', 'corsair', 'wedge', 'twin'],
    weapons: ['laser', 'railgun', 'missiles'],
    shields: ['deflector'],
    utilities: ['afterburner', 'ecm'],
    armour: 0,
    engine: 1,
    paint: 'graphite',
    accent: 'crimson'
  }
};

/** Weapons and shields made only from a grade up fall back to a lesser type below it. */
const FALLBACK: Partial<Record<ModuleType, ModuleType>> = { plasma: 'laser', phase: 'prism' };

const clampGrade = (g: number) => Math.max(0, Math.min(MAX_GRADE, g));

function made(type: ModuleType, grade: number): Module {
  const floor = MODULES[type].minGrade;
  if (grade >= floor) return { type, grade };
  const fallback = FALLBACK[type];
  if (fallback) return made(fallback, grade);
  return { type, grade: Math.max(floor, grade) };
}

/**
 * A warship of `doctrine` around `grade`: its favourite frame most of the time, its modules
 * mostly by the book, now and then one swapped for something else of the same kind.
 */
export function buildFor(
  doctrineId: DoctrineId,
  grade: number,
  random: Random
): Loadout & {
  look: ShipLook;
} {
  const doctrine = DOCTRINES[doctrineId];
  // Bigger frames further out: a frame is built only near its shipyards' tech level.
  const frames = doctrine.hulls.filter((h) => HULLS[h].minTech <= grade + 1);
  const pool = frames.length ? frames : [doctrine.hulls[0]!];
  const hull = random.chance(0.6) ? pool[0]! : random.pick(pool);
  const g = () => clampGrade(grade - (random.chance(0.4) ? 1 : 0));
  const fitted: Fitted = {
    engine: { type: 'drive', grade: clampGrade(g() + doctrine.engine) },
    armour: { type: 'plating', grade: clampGrade(g() + doctrine.armour) },
    cargo: { type: 'hold', grade: 0 },
    containment: { type: 'tank', grade: 0 },
    sensors: { type: 'scanner', grade: g() }
  };
  const counters = { weapon: 0, shield: 0, utility: 0 };
  const lists = { weapon: doctrine.weapons, shield: doctrine.shields, utility: doctrine.utilities };
  for (const slot of slotsOf(hull)) {
    const kind = slotKindOf(slot);
    if (kind !== 'weapon' && kind !== 'shield' && kind !== 'utility') continue;
    const list = lists[kind];
    let type = list[counters[kind]++ % list.length]!;
    // Minor variation: a captain's own taste.
    if (random.chance(0.2)) type = random.pick(VARIANTS[kind]);
    const grade = g();
    if (kind !== 'weapon' && grade === 0) continue;
    fitted[slot] = made(type, Math.max(kind === 'weapon' ? 0 : 1, grade));
  }
  return { hull, fitted, look: { hull, paint: doctrine.paint, accent: doctrine.accent } };
}

const VARIANTS = {
  weapon: ['laser', 'railgun', 'missiles', 'ion'] as ModuleType[],
  shield: ['prism', 'deflector'] as ModuleType[],
  utility: ['pointDefense', 'ecm', 'drones', 'targeting', 'afterburner'] as ModuleType[]
};

/**
 * Build archetypes: the play styles a loadout can be composed into. The ship screen names the
 * one a build fits best, with its strengths and how it should fight.
 */
export const ARCHETYPE_IDS = [
  'brawler',
  'striker',
  'interceptor',
  'missileBoat',
  'disruptor',
  'fortress',
  'runner',
  'frigate'
] as const;
export type ArchetypeId = (typeof ARCHETYPE_IDS)[number];

export type Archetype = {
  id: ArchetypeId;
  name: string;
  icon: string;
  plan: string;
  /** What makes the build: shown as hints toward it. */
  recipe: string;
};

export const ARCHETYPES: Record<ArchetypeId, Archetype> = {
  brawler: {
    id: 'brawler',
    name: 'Brawler',
    icon: '⛊',
    plan: 'Trade blows: railguns tear armoured hulls while heavy plating soaks the reply.',
    recipe: 'Railguns + heavy plating (+ drones)'
  },
  striker: {
    id: 'striker',
    name: 'Striker',
    icon: '✦',
    plan: 'Build charge and unleash crushing overcharged volleys before they react.',
    recipe: 'Lasers or plasma + capacitor / targeting'
  },
  interceptor: {
    id: 'interceptor',
    name: 'Interceptor',
    icon: '➶',
    plan: 'Hard to hit: slugs sail past you. Beware missiles, which home in.',
    recipe: 'Dart or Wedge + fast drive + afterburner / ECM'
  },
  missileBoat: {
    id: 'missileBoat',
    name: 'Missile boat',
    icon: '✸',
    plan: 'Alternate huge salvos with bracing; nimble foes cannot dodge homing missiles.',
    recipe: 'Missile racks on most hardpoints'
  },
  disruptor: {
    id: 'disruptor',
    name: 'Disruptor',
    icon: 'ϟ',
    plan: 'Ion fire strips shields and jams their guns; let your other weapons finish.',
    recipe: 'Ion cannons + a hull-killer weapon'
  },
  fortress: {
    id: 'fortress',
    name: 'Fortress',
    icon: '⛨',
    plan: 'Outlast: layered shields and repairs; brace against big hits.',
    recipe: 'Saucer + two shields (+ drones / phase)'
  },
  runner: {
    id: 'runner',
    name: 'Runner',
    icon: '⛟',
    plan: 'Fill the hold and do not fight: flee early, or pay pirates off.',
    recipe: 'Hauler + cargo pods + afterburner'
  },
  frigate: {
    id: 'frigate',
    name: 'Frigate',
    icon: '◈',
    plan: 'A bit of everything: adapt to the foe in front of you.',
    recipe: 'Any mix'
  }
};

/** How well a loadout fits each archetype, best first. */
export function archetypeScores(loadout: Loadout, stats: ShipStats = loadoutStats(loadout)) {
  // Stock modules make no build: only bought ones count.
  const modules = (Object.values(loadout.fitted) as (Module | undefined)[]).filter(
    (m): m is Module => !!m && m.grade > 0
  );
  const count = (type: ModuleType) => modules.filter((m) => m.type === type).length;
  const weapons = Math.max(1, stats.weapons.filter((w) => w.module.grade > 0).length);
  const armour = loadout.fitted.armour?.grade ?? 0;
  const scores: Record<ArchetypeId, number> = {
    brawler: (count('railgun') / weapons) * 2 + armour * 0.35 + count('drones') * 0.4,
    striker:
      ((count('laser') + count('plasma') * 1.5) / weapons) * 1.4 +
      count('capacitor') * 0.9 +
      count('targeting') * 0.4 -
      0.2,
    interceptor: Math.max(0, stats.dodge - 0.12) * 8 + count('ecm') * 0.3,
    missileBoat: (count('missiles') / weapons) * 2.4,
    disruptor: (count('ion') / weapons) * 2.2 + (count('ion') > 0 ? 0.5 : 0),
    fortress:
      (stats.shield / 60) * 0.9 +
      count('drones') * 0.5 +
      count('phase') * 0.4 +
      (HULLS[loadout.hull].shield >= 2 ? 0.3 : 0),
    runner:
      count('cargoPod') * 0.9 +
      (loadout.hull === 'hauler' ? 0.8 : 0) +
      count('afterburner') * 0.4 -
      stats.weapons.length * 0.3,
    frigate: 1
  };
  return ARCHETYPE_IDS.map((id) => ({ archetype: ARCHETYPES[id], score: scores[id] })).sort(
    (a, b) => b.score - a.score
  );
}

export const archetypeOf = (loadout: Loadout, stats?: ShipStats): Archetype =>
  archetypeScores(loadout, stats)[0]!.archetype;
