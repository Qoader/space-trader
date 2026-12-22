import { describe, expect, it } from 'vitest';
import { distance } from '../../core/vector';
import { findSystem, generateGalaxy, systemsNear } from './galaxy';
import { SECTOR_SIZE } from './starfield';

const holesNear = (seed: number) =>
  systemsNear(generateGalaxy(seed), { x: 0, y: 0 }, 700).filter((s) => s.starType === 'blackHole');

describe('black holes', () => {
  it.each([1, 7, 42])('come in twins that lead to each other, far apart (seed %i)', (seed) => {
    const galaxy = generateGalaxy(seed);
    const holes = holesNear(seed);
    expect(holes.length).toBeGreaterThan(4);
    for (const hole of holes) {
      const twin = findSystem(galaxy, hole.twinId!);
      expect(twin.starType).toBe('blackHole');
      expect(twin.twinId).toBe(hole.id);
      expect(distance(hole.position, twin.position)).toBeGreaterThan(SECTOR_SIZE);
    }
  });

  it('are systems of their own: one singularity the ship orbits, nothing else', () => {
    for (const hole of holesNear(1)) {
      expect(hole.planets).toHaveLength(1);
      expect(hole.planets[0]).toMatchObject({ kind: 'singularity', orbitRadius: 0, moons: [] });
      expect(hole.planets[0]!.civilization).toBeNull();
      expect(hole.planets[0]!.refinery).toBeNull();
      expect(hole.belts).toEqual([]);
      expect(hole.companion).toBeNull();
    }
  });

  it('are at most one per sector, and never in the start sector', () => {
    const sectors = holesNear(42).map((s) => /^s(-?\d+)_(-?\d+)_/.exec(s.id)!.slice(1).join(','));
    expect(new Set(sectors).size).toBe(sectors.length);
    expect(sectors).not.toContain('0,0');
  });

  it('do not depend on what was generated first', () => {
    const hole = holesNear(1)[0]!;
    const twin = findSystem(generateGalaxy(1), hole.twinId!);
    expect(findSystem(generateGalaxy(1), twin.twinId!)).toEqual(hole);
  });

  it('leave every other system a star with planets', () => {
    for (const s of systemsNear(generateGalaxy(1), { x: 0, y: 0 }, 300))
      if (s.starType !== 'blackHole') {
        expect(s.twinId).toBeNull();
        expect(s.planets.length).toBeGreaterThan(0);
      }
  });
});
