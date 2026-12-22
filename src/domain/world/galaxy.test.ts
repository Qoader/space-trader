import { describe, expect, it } from 'vitest';
import { settlementAt } from './regions';
import { producedColour } from '../economy/economy';
import { findSystem, generateGalaxy, sectorSystems, startingPlanet, systemsNear } from './galaxy';
import { MAX_TIER, MIN_SYSTEM_SPACING, RANGE_TIERS, SECTOR_SIZE } from './starfield';
import { planetPosition } from './bodies';
import { starColorFor } from './starColor';
import { systemBodies, type StarSystem } from './system';
import { distance } from '../../core/vector';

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
      // A black hole's only body is the hole itself.
      expect(system.planets.length).toBeGreaterThanOrEqual(system.starType === 'blackHole' ? 1 : 2);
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
    expect(() => findSystem(galaxy, 's0_0_b9999')).toThrow();
    expect(() => findSystem(galaxy, 'nonsense')).toThrow();
  });

  it('keeps a bounded cache of sectors', () => {
    const galaxy = generateGalaxy(2);
    systemsNear(galaxy, origin, SECTOR_SIZE * 12);
    expect(galaxy.sectors.size).toBeLessThanOrEqual(256);
  });

  it('starts every galaxy at a producing tech-1 civilization with a shipyard', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { system, planet } = startingPlanet(generateGalaxy(seed));
      expect(planet.civilization?.hasShipyard).toBe(true);
      expect(planet.civilization?.produces).toBe(true);
      // Markets sell only their tech level's tier: a new ship must find tier 1 at home.
      expect(planet.civilization?.techLevel).toBe(1);
      expect(system.tier).toBe(0);
    }
  });

  it('mixes dense clouds, thin regions and near-empty voids', () => {
    // Systems within 40 ly of points spread over the galaxy's outer tiers.
    const galaxy = generateGalaxy(8);
    const counts = [];
    for (let x = -900; x <= 900; x += 150)
      for (let y = -900; y <= 900; y += 150)
        if (Math.hypot(x, y) > 600) counts.push(systemsNear(galaxy, { x, y }, 40).length);
    expect(Math.min(...counts)).toBeLessThanOrEqual(4);
    expect(Math.max(...counts)).toBeGreaterThanOrEqual(15);
  });

  it('fills nearly every cell around the start with stars', () => {
    // A narrow cell squeezed between tiers may have no room left: it reads as a small void.
    const galaxy = generateGalaxy(8);
    let empty = 0;
    for (let cx = -8; cx <= 8; cx++)
      for (let cy = -8; cy <= 8; cy++) if (sectorSystems(galaxy, cx, cy).length === 0) empty++;
    expect(empty).toBeLessThanOrEqual(6);
    expect(sectorSystems(galaxy, 0, 0).length).toBeGreaterThan(20);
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
    expect(new Set(systems.map((s) => s.tier))).toEqual(new Set([0, 1, 2, 3, 4, 5]));
  });
});

describe('range tiers', () => {
  /**
   * With the range of tier `k`, a ship reaches every system of tiers 0 to `k` and none beyond. The
   * galaxy is endless, so this looks
   * within a disc: tier `k` ends about `2 (k + 1)` sectors out. Systems near the disc's rim may
   * need paths outside it.
   */
  const check = (seed: number, tier: number) => {
    const galaxy = generateGalaxy(seed);
    const bound = SECTOR_SIZE * (2 * (tier + 1) + 2);
    const systems = systemsNear(galaxy, origin, bound);
    const start = startingPlanet(galaxy).system;
    const reached = reachable(systems, start, RANGE_TIERS[tier]!);
    const beyond = systems.filter((s) => s.tier > tier && reached.has(s.id)).map((s) => s.id);
    const missed = systems
      .filter((s) => s.tier <= tier && distance(s.position, origin) < bound - SECTOR_SIZE)
      .filter((s) => !reached.has(s.id))
      .map((s) => s.id);
    expect({ beyond, missed }).toEqual({ beyond: [], missed: [] });
  };

  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`gates each tier behind its jump range (seed ${seed}, tiers 0–1)`, () => {
      check(seed, 0);
      check(seed, 1);
    });
  }
  it('gates each tier behind its jump range (seed 1, tiers 2–3)', () => {
    check(1, 2);
    check(1, 3);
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
    const systems = systemsNear(generateGalaxy(1), origin, 300).filter(
      (s) => s.starType !== 'blackHole'
    );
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

  it('puts refineries on empty bodies, mostly in systems without civilizations', () => {
    const all = systemsNear(generateGalaxy(11), origin, SECTOR_SIZE * 6);
    // No man's land has no refinery at all; elsewhere empty systems often have one.
    const lawless = all.filter((s) => !settlementAt(11, s.position).industry);
    expect(lawless.length).toBeGreaterThan(50);
    for (const s of lawless) expect(systemBodies(s).some((b) => b.refinery)).toBe(false);
    const systems = all.filter((s) => settlementAt(11, s.position).industry);
    const share = (inhabited: boolean) => {
      const group = systems.filter(
        (s) => systemBodies(s).some((b) => b.civilization) === inhabited
      );
      return group.filter((s) => systemBodies(s).some((b) => b.refinery)).length / group.length;
    };
    expect(share(false)).toBeGreaterThan(0.3);
    expect(share(false)).toBeLessThan(0.5);
    expect(share(true)).toBeLessThan(0.2);

    let producers = 0;
    let settlements = 0;
    for (const system of systems) {
      const bodies = systemBodies(system);
      const names = new Set(bodies.map((b) => b.civilization?.name));
      for (const body of bodies) {
        if (body.civilization) {
          settlements++;
          if (body.civilization.produces) producers++;
        }
        if (!body.refinery) continue;
        expect(body.civilization).toBeNull();
        // An owned refinery belongs to a civilization of its own system.
        if (body.refinery.owner) expect(names.has(body.refinery.owner)).toBe(true);
        else expect(names.size).toBe(1);
      }
    }
    expect(producers / settlements).toBeGreaterThan(0.35);
    expect(producers / settlements).toBeLessThan(0.65);
  });
});
