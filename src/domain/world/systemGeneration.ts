import type { Random } from '../../core/random';
import { civilizationName, type Civilization } from '../economy/civilizations';
import { generateEconomy, producedColour } from '../economy/economy';
import { createRefinery } from '../economy/refineries';
import { orbitPeriodAt, ORBIT_GAP, planetExtent, type Planet } from './bodies';
import { moonName, planetName, starName } from './names';
import { starColorFor } from './starColor';
import type { StarSite } from './starfield';
import {
  BELT_CHANCE,
  BINARY_CHANCE,
  BINARY_CLEARANCE,
  binaryReach,
  MAX_BELTS,
  MOON_CIVILIZATION_CHANCE,
  MOON_KINDS,
  moonCount,
  pickStarType,
  pickWeighted,
  PRODUCER_CHANCE,
  REFINERY_CHANCE,
  REFINERY_KIND_WEIGHT,
  SECOND_REFINERY_CHANCE,
  STAR_TYPE_INFO,
  ZONE_CIVILIZATION_CHANCE,
  ZONE_KINDS,
  zoneAt,
  type Belt,
  type Companion,
  type Zone
} from './stars';
import type { StarSystem } from './system';

/**
 * What a star system holds: its star or stars, planets, moons, belts, civilizations and economy,
 * drawn from one random stream. Adding or removing a draw reshuffles every system.
 */

/** Tech level of a civilization in a sector of range tier `tier`: about one more than the tier. */
const techLevelFor = (random: Random, tier: number) =>
  Math.min(5, Math.max(1, 1 + tier + random.int(-1, 1)));

/**
 * Decides which settlements produce gas and places refineries on empty bodies. Its draws come
 * after every other draw of the system, so it never moves a planet or civilization. The start
 * planet (the first with a shipyard, `startingPlanet`) always produces at tech level 1: markets
 * sell only their tech level's tier, so there is gas a new ship can carry from the start.
 */
function settleIndustry(
  random: Random,
  planets: Planet[],
  tier: number,
  start: boolean,
  industry: boolean
) {
  const bodies = planets.flatMap((planet) => [planet, ...planet.moons]);
  const civilizations = bodies.flatMap((body) => (body.civilization ? [body.civilization] : []));
  for (const civilization of civilizations) civilization.produces = random.chance(PRODUCER_CHANCE);
  const startCivilization = start ? planets.find((p) => p.civilization?.hasShipyard) : undefined;
  if (startCivilization?.civilization) {
    startCivilization.civilization.produces = true;
    startCivilization.civilization.techLevel = 1;
  }

  const inhabited = civilizations.length > 0;
  // No man's land: nobody builds refineries there.
  if (!industry) return;
  if (!random.chance(inhabited ? REFINERY_CHANCE.inhabited : REFINERY_CHANCE.empty)) return;
  const count = !inhabited && random.chance(SECOND_REFINERY_CHANCE) ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const free = bodies.filter((body) => !body.civilization && !body.refinery);
    if (free.length === 0) return;
    const weights = free.map((body) => REFINERY_KIND_WEIGHT[body.kind]);
    let roll = random.range(
      0,
      weights.reduce((sum, w) => sum + w, 0)
    );
    const body = free.find((_, k) => (roll -= weights[k]!) < 0) ?? free.at(-1)!;
    const owner = inhabited ? random.pick(civilizations) : null;
    body.refinery = createRefinery(
      random,
      owner?.name ?? null,
      owner?.techLevel ?? techLevelFor(random, tier)
    );
  }
}

/** Clear space between the ship's orbits around a planet and around its moons, or two moons. */
const MOON_CLEARANCE = 4;

/**
 * A planet's kind, size and moon orbits (relative to it) for a zone, before its own orbit is
 * placed: its moons decide how much room it needs.
 */
function formPlanet(random: Random, zone: Zone) {
  const kind = pickWeighted(random, ZONE_KINDS[zone]);
  const radius = kind === 'gas' ? random.range(16, 24) : random.range(7, 13);
  const moonOrbits: { radius: number; orbitRadius: number }[] = [];
  // A moon's orbit clears the ship's orbit around the planet, and the ship's orbit around the
  // moon clears the planet's; moons clear each other the same way.
  let moonEdge = radius + ORBIT_GAP;
  for (let m = moonCount(random, kind); m > 0; m--) {
    const moonRadius = random.range(3, 5);
    const orbitRadius = moonEdge + MOON_CLEARANCE + ORBIT_GAP + moonRadius + random.range(0, 8);
    moonOrbits.push({ radius: moonRadius, orbitRadius });
    moonEdge = orbitRadius + moonRadius + ORBIT_GAP;
  }
  const extent = Math.max(radius, ...moonOrbits.map((m) => m.orbitRadius + m.radius));
  return { zone, kind, radius, moonOrbits, extent };
}

/** Clear space between neighbouring planets' discs, and between the first planet and its star. */
const PLANET_CLEARANCE = 12;
const STAR_CLEARANCE = 20;

export function generateSystem(
  random: Random,
  { id, position, tier }: StarSite,
  requireShipyard: boolean,
  settlement: { chance: number; industry: boolean }
): StarSystem {
  const name = starName(random);
  const starType = pickStarType(random);
  const info = STAR_TYPE_INFO[starType];
  const starRadius = random.range(...info.radius);

  let companion: (Omit<Companion, 'color'> & { tint: number }) | null = null;
  if (random.chance(BINARY_CHANCE)) {
    const massRatio = random.range(0.5, 0.8);
    const radius = starRadius * random.range(0.5, 0.8);
    companion = {
      radius,
      massRatio,
      separation: (starRadius + radius) * random.range(1.6, 2.2),
      period: random.range(25, 40),
      phase: random.range(0, Math.PI * 2),
      tint: random.next()
    };
  }
  const reach = companion ? binaryReach(starRadius, companion) : starRadius;
  // The start system is always inhabited: it needs a shipyard. Its region sets the odds.
  const inhabited = random.chance(settlement.chance) || requireShipyard;

  const planets: Planet[] = [];
  const planetCount = random.int(...info.planets);
  let orbit = Math.max(random.range(...info.firstOrbit), companion ? reach + BINARY_CLEARANCE : 0);
  for (let i = 0; i < planetCount; i++) {
    const previous = planets[i - 1];
    if (previous) orbit += random.range(...info.spacing);
    // The zone picks the kind, the kind the size and moons; a big planet then pushes its orbit
    // out so it clears its neighbour, moons included. Pushed into the next zone, it forms
    // again for that zone: zones only go hot → temperate → cold, so this settles.
    // The orbit only grows, so the zone only advances: at most two re-forms.
    let formed = formPlanet(random, zoneAt(starType, orbit));
    for (;;) {
      orbit = Math.max(
        orbit,
        previous
          ? previous.orbitRadius + planetExtent(previous) + formed.extent + PLANET_CLEARANCE
          : reach + formed.extent + STAR_CLEARANCE
      );
      if (zoneAt(starType, orbit) === formed.zone) break;
      formed = formPlanet(random, zoneAt(starType, orbit));
    }
    const { kind, radius, moonOrbits } = formed;
    const zone = zoneAt(starType, orbit);
    const planetId = `${id}-p${i}`;
    const planetLabel = planetName(name, i);
    const civilization: Civilization | null =
      inhabited && random.chance(ZONE_CIVILIZATION_CHANCE[zone])
        ? {
            name: civilizationName(random.pick, random.int(2, 3)),
            techLevel: techLevelFor(random, tier),
            hasShipyard: random.chance(0.6),
            produces: false
          }
        : null;
    const planetOrbit = {
      orbitRadius: orbit,
      orbitPeriod: orbitPeriodAt(orbit),
      orbitPhase: random.range(0, Math.PI * 2)
    };
    const moons: Planet[] = moonOrbits.map((moon, m) => ({
      id: `${planetId}-m${m}`,
      name: moonName(planetLabel, m),
      kind: pickWeighted(random, MOON_KINDS[zone]),
      radius: moon.radius,
      orbitRadius: moon.orbitRadius,
      orbitPeriod: random.range(8, 15) * (m + 1),
      orbitPhase: random.range(0, Math.PI * 2),
      civilization:
        inhabited && random.chance(MOON_CIVILIZATION_CHANCE[zone])
          ? {
              name: civilizationName(random.pick, 2),
              techLevel: techLevelFor(random, tier),
              hasShipyard: false,
              produces: false
            }
          : null,
      refinery: null,
      parentId: planetId,
      parentOrbit: planetOrbit,
      moons: []
    }));
    planets.push({
      id: planetId,
      name: planetLabel,
      kind,
      radius,
      ...planetOrbit,
      civilization,
      refinery: null,
      parentId: null,
      parentOrbit: null,
      moons
    });
  }

  // Belts fill some gaps between orbits, where they clear both planets' discs.
  const belts: Belt[] = [];
  for (let i = 1; i < planets.length && belts.length < MAX_BELTS; i++) {
    const inner = planets[i - 1]!;
    const outer = planets[i]!;
    const width = random.range(8, 16);
    const room = (outer.orbitRadius - inner.orbitRadius - width) / 2;
    if (
      random.chance(BELT_CHANCE) &&
      room >= Math.max(planetExtent(inner), planetExtent(outer)) + 6
    ) {
      const orbitRadius = (inner.orbitRadius + outer.orbitRadius) / 2;
      belts.push({
        orbitRadius,
        width,
        period: orbitPeriodAt(orbitRadius),
        seed: random.int(0, 0x7fffffff)
      });
    }
  }

  const tint = random.next();
  const economy = generateEconomy(random);
  // An inhabited system has at least one civilization, and the start system a shipyard.
  const missing = requireShipyard
    ? !planets.some((p) => p.civilization?.hasShipyard)
    : inhabited && !planets.some((p) => p.civilization || p.moons.some((m) => m.civilization));
  if (missing) {
    const planet = random.pick(planets);
    planet.civilization = {
      name: civilizationName(random.pick, 2),
      techLevel: techLevelFor(random, tier),
      hasShipyard: requireShipyard || random.chance(0.6),
      produces: false
    };
  }
  settleIndustry(random, planets, tier, requireShipyard, settlement.industry);
  const produced = producedColour(economy);
  return {
    id,
    name,
    position,
    tier,
    starType,
    starColor: starColorFor(produced, tint),
    starRadius,
    companion: companion && {
      color: starColorFor(produced, companion.tint),
      radius: companion.radius,
      separation: companion.separation,
      massRatio: companion.massRatio,
      period: companion.period,
      phase: companion.phase
    },
    planets,
    belts,
    economy,
    twinId: null
  };
}

/** The tint of a black hole on the galaxy map: the glow of its accretion disk. */
const BLACK_HOLE_COLOR = 0x9a5bff;

/**
 * A black hole system: nothing but the hole, one body at the centre that the ship orbits (and
 * that jumps arrive at), leading to its twin `twinId`. No civilization, refinery or belt.
 */
export function generateBlackHole(
  random: Random,
  { id, position, tier }: StarSite,
  twinId: string
): StarSystem {
  const name = starName(random);
  const radius = STAR_TYPE_INFO.blackHole.radius[0];
  const hole: Planet = {
    id: `${id}-p0`,
    name,
    kind: 'singularity',
    radius,
    orbitRadius: 0,
    orbitPeriod: 60,
    orbitPhase: 0,
    civilization: null,
    refinery: null,
    parentId: null,
    parentOrbit: null,
    moons: []
  };
  return {
    id,
    name,
    position,
    tier,
    starType: 'blackHole',
    starColor: BLACK_HOLE_COLOR,
    starRadius: radius,
    companion: null,
    planets: [hole],
    belts: [],
    economy: generateEconomy(random),
    twinId
  };
}
