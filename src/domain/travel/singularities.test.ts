import { describe, expect, it } from 'vitest';
import { distance } from '../../core/vector';
import { createShip } from '../ship/ship';
import { generateGalaxy, systemsNear } from '../world/galaxy';
import { systemBodies } from '../world/system';
import { blackHoleAt, diveDamage, warpTarget } from './singularities';

const galaxy = generateGalaxy(1);
const systems = systemsNear(galaxy, { x: 0, y: 0 }, 200);
const holes = systems.filter((s) => blackHoleAt(1, s));

describe('black holes', () => {
  it('lie only in empty systems away from the start, a few per region', () => {
    expect(holes.length).toBeGreaterThan(2);
    for (const s of holes) {
      expect(systemBodies(s).some((b) => b.civilization || b.refinery)).toBe(false);
      expect(distance(s.position, { x: 0, y: 0 })).toBeGreaterThanOrEqual(45);
    }
  });

  it('fling the ship far, onto a system its engine can leave', () => {
    for (const hole of holes.slice(0, 4))
      for (const grade of [0, 2]) {
        const to = warpTarget(galaxy, hole, grade, 7);
        expect(to.id).not.toBe(hole.id);
        expect(to.tier).toBeLessThanOrEqual(grade);
        expect(distance(to.position, hole.position)).toBeGreaterThan(60);
        expect(warpTarget(galaxy, hole, grade, 7).id).toBe(to.id);
      }
  });

  it('tear off some hull, but never all of it', () => {
    const ship = createShip();
    expect(diveDamage(ship, 3, 1)).toBeGreaterThan(0);
    expect(diveDamage({ ...ship, hull: 1 }, 3, 1)).toBe(0);
  });
});
