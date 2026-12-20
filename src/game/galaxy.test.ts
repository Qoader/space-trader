import { describe, expect, it } from 'vitest';
import { producedColour } from './economy';
import {
  findSystem,
  generateGalaxy,
  MAX_TIER,
  MIN_SYSTEM_SPACING,
  planetPosition,
  RANGE_TIERS,
  SECTOR_SIZE,
  sectorSystems,
  starColorFor,
  startingPlanet,
  systemsNear,
  type StarSystem
} from './galaxy';
import { distance } from './vector';

const origin = { x: 0, y: 0 };

/** Systems within `range` of each other, found through a grid of `range`-sized cells. */
function neighbourFinder(systems: StarSystem[], range: number) {
  const cells = new Map<string, StarSystem[]>();
  const cellOf = (x: number, y: number) => `${Math.floor(x / range)},${Math.floor(y / range)}`;
  for (const s of systems) {
    const key = cellOf(s.position.x, s.position.y);
    cells.set(key, [...(cells.get(key) ?? []), s]);
  }
  return (system: StarSystem) => {
    const found: StarSystem[] = [];
    for (const dx of [-1, 0, 1])
      for (const dy of [-1, 0, 1])
        for (const other of cells.get(
          cellOf(system.position.x + dx * range, system.position.y + dy * range)
        ) ?? [])
          if (other !== system && distance(other.position, system.position) <= range)
            found.push(other);
    return found;
  };
}

/** Ids of the systems a ship of jump range `range` can reach from `start`, chaining jumps. */
function reachable(systems: StarSystem[], start: StarSystem, range: number): Set<string> {
  const near = neighbourFinder(systems, range);
  const seen = new Set([start.id]);
  const queue = [start];
  for (let next = queue.pop(); next; next = queue.pop()) {
    for (const other of near(next)) {
      if (seen.has(other.id)) continue;
      seen.add(other.id);
      queue.push(other);
    }
  }
  return seen;
}

describe('generateGalaxy', () => {
  it('builds the same sector for a seed, whatever was generated before it', () => {
    const fresh = sectorSystems(generateGalaxy(5), 2, -1);
    const busy = generateGalaxy(5);
    systemsNear(busy, { x: 300, y: -100 }, 400);
    expect(sectorSystems(busy, 2, -1)).toEqual(fresh);
    expect(sectorSystems(generateGalaxy(6), 2, -1)).not.toEqual(fresh);
  });

  it('keeps systems apart, with unique ids and ordered orbits', () => {
    const systems = systemsNear(generateGalaxy(3), origin, 700);
    const near = neighbourFinder(systems, MIN_SYSTEM_SPACING - 0.01);
    expect(systems.filter((s) => near(s).length > 0)).toEqual([]);
    expect(new Set(systems.map((s) => s.id)).size).toBe(systems.length);
    const planetIds = new Set<string>();
    for (const system of systems) {
      expect(system.planets.length).toBeGreaterThanOrEqual(2);
      system.planets.forEach((planet, i) => {
        planetIds.add(planet.id);
        const previous = system.planets[i - 1];
        if (previous) expect(planet.orbitRadius).toBeGreaterThan(previous.orbitRadius);
      });
    }
    expect(planetIds.size).toBe(systems.reduce((n, s) => n + s.planets.length, 0));
  });

  it('finds systems by id, in any sector', () => {
    const galaxy = generateGalaxy(4);
    for (const system of systemsNear(generateGalaxy(4), { x: -500, y: 900 }, 150)) {
      expect(findSystem(galaxy, system.id)).toEqual(system);
    }
    expect(() => findSystem(galaxy, 's0_0_b99')).toThrow();
    expect(() => findSystem(galaxy, 'nonsense')).toThrow();
  });

  it('keeps a bounded cache of sectors', () => {
    const galaxy = generateGalaxy(2);
    systemsNear(galaxy, origin, SECTOR_SIZE * 12);
    expect(galaxy.sectors.size).toBeLessThanOrEqual(256);
  });

  it('starts every galaxy at a civilization with a shipyard', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { system, planet } = startingPlanet(generateGalaxy(seed));
      expect(planet.civilization?.hasShipyard).toBe(true);
      expect(system.tier).toBe(0);
    }
  });

  it('mixes dense clusters and near-empty voids', () => {
    const galaxy = generateGalaxy(8);
    const clusterSizes = [];
    for (let cx = -6; cx <= 6; cx++)
      for (let cy = -6; cy <= 6; cy++)
        clusterSizes.push(sectorSystems(galaxy, cx, cy).filter((s) => /_b\d+$/.test(s.id)).length);
    expect(Math.min(...clusterSizes)).toBe(1);
    expect(Math.max(...clusterSizes)).toBeGreaterThanOrEqual(15);
  });

  it("raises civilizations' tech level with the range tier", () => {
    const systems = systemsNear(generateGalaxy(9), origin, SECTOR_SIZE * 12);
    for (const system of systems) {
      for (const { civilization } of system.planets) {
        if (!civilization) continue;
        expect(civilization.techLevel).toBeGreaterThanOrEqual(Math.max(1, system.tier));
        expect(civilization.techLevel).toBeLessThanOrEqual(Math.min(5, system.tier + 2));
      }
    }
    expect(new Set(systems.map((s) => s.tier))).toEqual(new Set([0, 1, 2, 3, 4]));
  });
});

describe('range tiers', () => {
  /**
   * With the range of tier `k`, a ship reaches every system of tiers 0 to `k`. Gaps keep it out of
   * higher tiers, but nothing guarantees that two lanes never pass within its range: `leak` is the
   * share of the systems beyond tier `k` it may still reach. The galaxy is endless, so this looks
   * within a disc: tier `k` ends about `2 (k + 1)` sectors out. Systems near the disc's rim may
   * need paths outside it.
   */
  const check = (seed: number, tier: number, leak = 0) => {
    const galaxy = generateGalaxy(seed);
    const bound = SECTOR_SIZE * (2 * (tier + 1) + 2);
    const systems = systemsNear(galaxy, origin, bound);
    const start = startingPlanet(galaxy).system;
    const reached = reachable(systems, start, RANGE_TIERS[tier]!);
    const higher = systems.filter((s) => s.tier > tier);
    const beyond = higher.filter((s) => reached.has(s.id)).map((s) => s.id);
    const missed = systems
      .filter((s) => s.tier <= tier && distance(s.position, origin) < bound - SECTOR_SIZE)
      .filter((s) => !reached.has(s.id))
      .map((s) => s.id);
    expect(missed).toEqual([]);
    if (leak === 0) expect(beyond).toEqual([]);
    else expect(beyond.length).toBeLessThanOrEqual(leak * higher.length);
  };

  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`gates each tier behind its jump range (seed ${seed}, tiers 0–1)`, () => {
      check(seed, 0);
      check(seed, 1);
    });
  }
  it('lets few systems leak past their tier (seeds 1 and 6, tiers 2–3)', () => {
    check(1, 2, 0.05);
    check(1, 3, 0.05);
    check(6, 2, 0.05);
  });
  it('reaches everything with the longest range (seed 2)', () => {
    check(2, MAX_TIER);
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
    const systems = systemsNear(generateGalaxy(1), origin, 300);
    for (const system of systems) {
      expect(dominant(system.starColor)).toBe(producedColour(system.economy));
    }
    expect(new Set(systems.map((s) => s.starColor)).size).toBeGreaterThan(3);
  });
});

describe('planetPosition', () => {
  it('stays on the orbit and completes a loop after one period', () => {
    const planet = startingPlanet(generateGalaxy(1)).system.planets[0]!;
    const start = planetPosition(planet, 0);
    expect(distance(start, { x: 0, y: 0 })).toBeCloseTo(planet.orbitRadius);
    const loop = planetPosition(planet, planet.orbitPeriod);
    expect(loop.x).toBeCloseTo(start.x);
    expect(loop.y).toBeCloseTo(start.y);
  });
});
