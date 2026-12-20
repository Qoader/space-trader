import { createRandom, hashSeed, type Random } from './random';
import { distance, type Vec2 } from './vector';
import { civilizationName, type Civilization } from './civilizations';
import { generateEconomy, producedColour, type SystemEconomy } from './economy';
import type { GasColour } from './resources';

export const PLANET_KINDS = ['rocky', 'ocean', 'desert', 'ice', 'lava', 'gas'] as const;
export type PlanetKind = (typeof PLANET_KINDS)[number];

export type Planet = {
  id: string;
  name: string;
  kind: PlanetKind;
  radius: number;
  /** Distance from the star, in system units. */
  orbitRadius: number;
  /** Seconds for one full orbit. */
  orbitPeriod: number;
  /** Angle (radians) at time 0. */
  orbitPhase: number;
  civilization: Civilization | null;
};

export type StarSystem = {
  id: string;
  name: string;
  /** Position on the galaxy map, in light years. */
  position: Vec2;
  /** Tinted after the colour of gas the system produces (`starColorFor`). */
  starColor: number;
  starRadius: number;
  planets: Planet[];
  /** Gas offer and demand, shared by every planet of the system. */
  economy: SystemEconomy;
};

export type Galaxy = { seed: number; systems: StarSystem[]; radius: number };

/**
 * Bump whenever generation changes what a seed builds: saves made with another version are
 * discarded, since their ids would point into a different galaxy.
 */
export const GENERATOR_VERSION = 1;

export type GalaxyOptions = { systemCount?: number; radius?: number; minSpacing?: number };

/** Centre hue (degrees) of each gas colour's star tint. */
const STAR_HUES: Record<GasColour, number> = { red: 8, green: 125, blue: 215 };
/** A star's hue may stray this many degrees either side of its gas colour's centre hue. */
const STAR_HUE_SPREAD = 18;
const GREEK = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta'];
const STAR_ROOTS = ['Vega', 'Orin', 'Kepl', 'Tau', 'Lyr', 'Cass', 'Dra', 'Hydr', 'Sol', 'Rigel'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Generates the whole galaxy from one seed. Same seed, same galaxy. */
export function generateGalaxy(seed: number, options: GalaxyOptions = {}): Galaxy {
  const { systemCount = 36, radius = 100, minSpacing = 9 } = options;
  const random = createRandom(seed);
  const positions: Vec2[] = [];
  let attempts = 0;
  while (positions.length < systemCount && attempts < systemCount * 200) {
    attempts++;
    // sqrt keeps the disc evenly filled instead of crowding the centre.
    const r = Math.sqrt(random.next()) * radius;
    const a = random.range(0, Math.PI * 2);
    const p = { x: Math.cos(a) * r, y: Math.sin(a) * r };
    if (positions.every((q) => distance(p, q) >= minSpacing)) positions.push(p);
  }
  const usedNames = new Set<string>();
  const systems = positions.map((position, index) =>
    generateSystem(createRandom(hashSeed(seed, 'system', index)), index, position, usedNames)
  );
  return { seed, systems, radius };
}

function uniqueStarName(random: Random, used: Set<string>, index: number): string {
  for (let i = 0; i < 20; i++) {
    const name = `${random.pick(GREEK)} ${random.pick(STAR_ROOTS)}${random.pick(['a', 'is', 'on', 'us', 'ae'])}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  return `System ${index + 1}`;
}

function generateSystem(
  random: Random,
  index: number,
  position: Vec2,
  usedNames: Set<string>
): StarSystem {
  const id = `s${index}`;
  const name = uniqueStarName(random, usedNames, index);
  const planetCount = random.int(2, 6);
  const planets: Planet[] = [];
  let orbit = random.range(70, 100);
  for (let i = 0; i < planetCount; i++) {
    const kind = random.pick(PLANET_KINDS);
    const habitable = kind === 'rocky' || kind === 'ocean' || kind === 'desert';
    const civilization: Civilization | null = random.chance(habitable ? 0.55 : 0.15)
      ? {
          name: civilizationName(random.pick, random.int(2, 3)),
          techLevel: random.int(1, 5),
          hasShipyard: random.chance(0.6)
        }
      : null;
    planets.push({
      id: `${id}-p${i}`,
      name: `${name} ${ROMAN[i]}`,
      kind,
      radius: kind === 'gas' ? random.range(16, 24) : random.range(7, 13),
      orbitRadius: orbit,
      // Kepler-ish: outer planets orbit slower.
      orbitPeriod: 60 * Math.pow(orbit / 100, 1.5),
      orbitPhase: random.range(0, Math.PI * 2),
      civilization
    });
    orbit += random.range(45, 75);
  }
  // One draw, as the old pick from a fixed palette took, so every seed keeps its galaxy.
  const tint = random.next();
  const starRadius = random.range(22, 34);
  const economy = generateEconomy(random);
  return {
    id,
    name,
    position,
    starColor: starColorFor(producedColour(economy), tint),
    starRadius,
    planets,
    economy
  };
}

/**
 * A star colour in the hue band of a gas colour. `tint` in [0, 1) picks the hue within the band
 * and, from the same value, a saturation and lightness, so stars of one colour still differ.
 */
export function starColorFor(colour: GasColour, tint: number): number {
  const hue = STAR_HUES[colour] + (tint * 2 - 1) * STAR_HUE_SPREAD;
  const wobble = (tint * 7) % 1;
  return hslToRgb(hue, 0.7 + wobble * 0.3, 0.6 + ((tint * 13) % 1) * 0.15);
}

/** HSL (hue in degrees, saturation and lightness in [0, 1]) to a 0xrrggbb number. */
function hslToRgb(hue: number, saturation: number, lightness: number): number {
  const h = (((hue % 360) + 360) % 360) / 30;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + h) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255);
  };
  return (channel(0) << 16) | (channel(8) << 8) | channel(4);
}

/** Planet position (relative to its star) at the given game time, in seconds. */
export function planetPosition(planet: Planet, time: number): Vec2 {
  const angle = planet.orbitPhase + (time / planet.orbitPeriod) * Math.PI * 2;
  return { x: Math.cos(angle) * planet.orbitRadius, y: Math.sin(angle) * planet.orbitRadius };
}

/** The planet on the system's outermost orbit: jumps arrive orbiting it. Orbits grow outward. */
export function outermostPlanet(system: StarSystem): Planet {
  const planet = system.planets.at(-1);
  if (!planet) throw new Error(`System ${system.id} has no planets`);
  return planet;
}

/** Radius of the system's outermost orbit. */
export const systemOuterRadius = (system: StarSystem): number =>
  system.planets.at(-1)?.orbitRadius ?? 200;

export function findSystem(galaxy: Galaxy, id: string): StarSystem {
  const system = galaxy.systems.find((s) => s.id === id);
  if (!system) throw new Error(`Unknown system ${id}`);
  return system;
}

export function findPlanet(system: StarSystem, id: string): Planet {
  const planet = system.planets.find((p) => p.id === id);
  if (!planet) throw new Error(`Unknown planet ${id} in ${system.id}`);
  return planet;
}

/** A sensible starting point: the planet with a shipyard closest to the galaxy core. */
export function startingPlanet(galaxy: Galaxy): { system: StarSystem; planet: Planet } {
  const candidates = galaxy.systems
    .flatMap((system) => system.planets.map((planet) => ({ system, planet })))
    .filter(({ planet }) => planet.civilization?.hasShipyard)
    .sort(
      (a, b) =>
        distance(a.system.position, { x: 0, y: 0 }) - distance(b.system.position, { x: 0, y: 0 })
    );
  const first = candidates[0];
  if (!first) throw new Error('Galaxy has no civilization with a shipyard');
  return first;
}
