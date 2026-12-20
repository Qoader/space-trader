import { describe, expect, it } from 'vitest';
import { producedColour } from './economy';
import { generateGalaxy, planetPosition, starColorFor, startingPlanet } from './galaxy';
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

describe('starColorFor', () => {
  const channels = (c: number) => ({ r: (c >> 16) & 0xff, g: (c >> 8) & 0xff, b: c & 0xff });

  it('makes the gas colour the dominant channel, whatever the tint', () => {
    for (let tint = 0; tint < 1; tint += 0.01) {
      const red = channels(starColorFor('red', tint));
      const green = channels(starColorFor('green', tint));
      const blue = channels(starColorFor('blue', tint));
      expect(red.r).toBeGreaterThan(Math.max(red.g, red.b));
      expect(green.g).toBeGreaterThan(Math.max(green.r, green.b));
      expect(blue.b).toBeGreaterThan(Math.max(blue.r, blue.g));
    }
  });

  it('varies the tint between stars of one colour', () => {
    expect(starColorFor('green', 0.1)).not.toBe(starColorFor('green', 0.8));
  });

  it('colours each star after the gas its system produces', () => {
    const dominant = (c: number) => {
      const { r, g, b } = channels(c);
      return r > g && r > b ? 'red' : g > b ? 'green' : 'blue';
    };
    const galaxy = generateGalaxy(1);
    for (const system of galaxy.systems) {
      expect(dominant(system.starColor)).toBe(producedColour(system.economy));
    }
    expect(new Set(galaxy.systems.map((s) => s.starColor)).size).toBeGreaterThan(3);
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
