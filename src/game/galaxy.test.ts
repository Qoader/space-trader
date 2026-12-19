import { describe, expect, it } from 'vitest';
import { generateGalaxy, planetPosition, startingPlanet } from './galaxy';
import { distance } from './vector';

describe('generateGalaxy', () => {
  it('is deterministic for a seed', () => {
    expect(generateGalaxy(5)).toEqual(generateGalaxy(5));
    expect(generateGalaxy(5)).not.toEqual(generateGalaxy(6));
  });

  it('keeps systems apart and inside the disc', () => {
    const galaxy = generateGalaxy(3, { systemCount: 30, radius: 100, minSpacing: 9 });
    for (const [i, a] of galaxy.systems.entries()) {
      expect(distance(a.position, { x: 0, y: 0 })).toBeLessThanOrEqual(100);
      for (const b of galaxy.systems.slice(i + 1)) {
        expect(distance(a.position, b.position)).toBeGreaterThanOrEqual(9);
      }
    }
  });

  it('gives every system ordered, non-overlapping orbits and unique ids', () => {
    const galaxy = generateGalaxy(11);
    const ids = new Set<string>();
    for (const system of galaxy.systems) {
      expect(system.planets.length).toBeGreaterThanOrEqual(2);
      system.planets.forEach((planet, i) => {
        ids.add(planet.id);
        const previous = system.planets[i - 1];
        if (previous) expect(planet.orbitRadius).toBeGreaterThan(previous.orbitRadius);
      });
    }
    expect(ids.size).toBe(galaxy.systems.reduce((n, s) => n + s.planets.length, 0));
  });

  it('starts the player at a civilization with a shipyard', () => {
    expect(startingPlanet(generateGalaxy(1)).planet.civilization?.hasShipyard).toBe(true);
  });
});

describe('planetPosition', () => {
  it('stays on the orbit and completes a loop after one period', () => {
    const planet = generateGalaxy(1).systems[0]!.planets[0]!;
    const start = planetPosition(planet, 0);
    expect(distance(start, { x: 0, y: 0 })).toBeCloseTo(planet.orbitRadius);
    const loop = planetPosition(planet, planet.orbitPeriod);
    expect(loop.x).toBeCloseTo(start.x);
    expect(loop.y).toBeCloseTo(start.y);
  });
});
