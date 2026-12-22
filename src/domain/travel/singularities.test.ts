import { describe, expect, it } from 'vitest';
import { createShip } from '../ship/ship';
import { generateGalaxy, systemsNear } from '../world/galaxy';
import { diveDamage, isBlackHole } from './singularities';

describe('black holes', () => {
  it('are told apart from stars by their system type', () => {
    const systems = systemsNear(generateGalaxy(1), { x: 0, y: 0 }, 500);
    expect(systems.some(isBlackHole)).toBe(true);
    expect(systems.filter(isBlackHole).every((s) => s.twinId !== null)).toBe(true);
  });

  it('tear off some hull on a dive, but never all of it', () => {
    const ship = createShip();
    expect(diveDamage(ship, 3, 1)).toBeGreaterThan(0);
    expect(diveDamage({ ...ship, hull: 1 }, 3, 1)).toBe(0);
  });
});
