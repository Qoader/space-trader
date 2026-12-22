import { describe, expect, it } from 'vitest';
import { findPlanet, systemBodies, type StarSystem } from './system';
import { generateGalaxy, systemsNear } from './galaxy';
import { ORBIT_GAP, planetExtent, planetPosition } from './bodies';
import { createRandom } from '../../core/random';
import {
  binaryReach,
  MOON_KINDS,
  pickWeighted,
  STAR_TYPE_INFO,
  STAR_TYPES,
  starsAt,
  ZONE_KINDS,
  zoneAt
} from './stars';
import { distance } from '../../core/vector';

const systems: StarSystem[] = systemsNear(generateGalaxy(12), { x: 0, y: 0 }, 600).filter(
  (s) => s.starType !== 'blackHole'
);

describe('star systems', () => {
  it('come in every star type, each within its sizes and planet counts', () => {
    expect(new Set(systems.map((s) => s.starType))).toEqual(new Set(STAR_TYPES));
    for (const system of systems) {
      const info = STAR_TYPE_INFO[system.starType];
      expect(system.starRadius).toBeGreaterThanOrEqual(info.radius[0]);
      expect(system.starRadius).toBeLessThanOrEqual(info.radius[1]);
      expect(system.planets.length).toBeGreaterThanOrEqual(info.planets[0]);
      expect(system.planets.length).toBeLessThanOrEqual(info.planets[1]);
    }
  });

  it('form planets after their zone: hot inside, temperate, then cold', () => {
    for (const system of systems) {
      for (const planet of system.planets) {
        const zone = zoneAt(system.starType, planet.orbitRadius);
        expect(Object.keys(ZONE_KINDS[zone])).toContain(planet.kind);
      }
    }
  });

  it('put most civilizations in the temperate zone', () => {
    const zones = systems.flatMap((system) =>
      system.planets
        .filter((planet) => planet.civilization)
        .map((planet) => zoneAt(system.starType, planet.orbitRadius))
    );
    const temperate = zones.filter((z) => z === 'temperate').length;
    expect(temperate / zones.length).toBeGreaterThan(0.6);
  });

  it('keep planets, stars and belts clear of each other', () => {
    for (const system of systems) {
      const reach = system.companion
        ? binaryReach(system.starRadius, system.companion)
        : system.starRadius;
      const [first] = system.planets;
      expect(first!.orbitRadius - planetExtent(first!)).toBeGreaterThan(reach + 10);
      system.planets.slice(1).forEach((planet, i) => {
        const previous = system.planets[i]!;
        expect(planet.orbitRadius - planetExtent(planet)).toBeGreaterThan(
          previous.orbitRadius + planetExtent(previous)
        );
      });
      expect(system.belts.length).toBeLessThanOrEqual(2);
      for (const belt of system.belts) {
        for (const planet of system.planets) {
          expect(Math.abs(planet.orbitRadius - belt.orbitRadius)).toBeGreaterThan(
            belt.width / 2 + planetExtent(planet)
          );
        }
        expect(belt.orbitRadius).toBeLessThan(system.planets.at(-1)!.orbitRadius);
      }
    }
    expect(systems.some((s) => s.belts.length > 0)).toBe(true);
    expect(systems.some((s) => s.companion)).toBe(true);
  });
});

describe('starsAt', () => {
  it('keeps a binary pair on opposite sides of the barycentre, at its separation', () => {
    const companion = {
      color: 0,
      radius: 10,
      separation: 60,
      massRatio: 0.5,
      period: 30,
      phase: 1
    };
    for (const time of [0, 7, 22]) {
      const [a, b] = starsAt({ radius: 20, color: 0 }, companion, time);
      expect(distance(a!.position, b!.position)).toBeCloseTo(60);
      // Barycentre: primary mass 1, companion mass 0.5.
      expect(a!.position.x + 0.5 * b!.position.x).toBeCloseTo(0);
      expect(a!.position.y + 0.5 * b!.position.y).toBeCloseTo(0);
      expect(Math.hypot(b!.position.x, b!.position.y) + 10).toBeLessThanOrEqual(
        binaryReach(20, companion) + 1e-9
      );
    }
  });

  it('puts a single star at the centre', () => {
    expect(starsAt({ radius: 20, color: 1 }, null, 5)).toEqual([
      { position: { x: 0, y: 0 }, radius: 20, color: 1 }
    ]);
  });
});

describe('pickWeighted', () => {
  it('picks in proportion to the weights and never a zero weight', () => {
    const random = createRandom(3);
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 4000; i++) counts[pickWeighted(random, { a: 3, b: 1, c: 0 })]++;
    expect(counts.c).toBe(0);
    expect(counts.a / counts.b).toBeGreaterThan(2.5);
    expect(counts.a / counts.b).toBeLessThan(3.5);
  });
});

describe('moons', () => {
  const moons = systems.flatMap((system) =>
    system.planets.flatMap((planet) => planet.moons.map((moon) => ({ system, planet, moon })))
  );

  it('circle their planet as it moves', () => {
    expect(moons.length).toBeGreaterThan(20);
    for (const { planet, moon } of moons.slice(0, 30)) {
      for (const time of [0, 13, 40]) {
        expect(distance(planetPosition(moon, time), planetPosition(planet, time))).toBeCloseTo(
          moon.orbitRadius
        );
      }
    }
  });

  it("keep the ship's orbits around a planet and its moons apart", () => {
    for (const { planet } of moons) {
      let edge = planet.radius + ORBIT_GAP;
      for (const moon of planet.moons) {
        expect(moon.orbitRadius - moon.radius - ORBIT_GAP).toBeGreaterThan(edge);
        edge = moon.orbitRadius + moon.radius + ORBIT_GAP;
      }
    }
  });

  it('host outposts with markets but never shipyards, and form after their zone', () => {
    const civs = moons.filter(({ moon }) => moon.civilization);
    expect(civs.length).toBeGreaterThan(0);
    expect(civs.every(({ moon }) => moon.civilization?.hasShipyard === false)).toBe(true);
    for (const { system, planet, moon } of moons) {
      expect(moon.parentId).toBe(planet.id);
      expect(moon.moons).toEqual([]);
      expect(Object.keys(MOON_KINDS[zoneAt(system.starType, planet.orbitRadius)])).toContain(
        moon.kind
      );
    }
  });

  it('are found by id with the planets, and have unique ids', () => {
    for (const { system, moon } of moons) expect(findPlanet(system, moon.id)).toBe(moon);
    const ids = systems.flatMap((s) => systemBodies(s).map((b) => b.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
