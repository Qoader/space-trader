import { describe, expect, it } from 'vitest';
import { createShip } from '../ship/ship';
import { generateGalaxy, findSystem, startingPlanet } from '../world/galaxy';
import { boomBonus, boomEnded, MAX_BOOMS, rollBoom } from './booms';

describe('market booms', () => {
  const galaxy = generateGalaxy(1);
  const { system } = startingPlanet(galaxy);
  const ship = createShip();

  it('starts a boom on an imported colour in another inhabited system', () => {
    const boom = rollBoom(galaxy, system, ship, 0, [], true)!;
    expect(boom).not.toBeNull();
    const target = findSystem(galaxy, boom.systemId);
    expect(target.id).not.toBe(system.id);
    expect(target.economy.demand[boom.colour]).not.toBe('produces');
    expect(boom.factor).toBeGreaterThanOrEqual(1.6);
    expect(boom.factor).toBeLessThanOrEqual(2.2);
    expect(boomBonus([boom], boom.systemId, boom.colour)).toBeCloseTo(boom.factor - 1);
    expect(boomBonus([boom], system.id, boom.colour)).toBe(0);
    expect(boomEnded(boom, boom.expires)).toBe(false);
    expect(boomEnded(boom, boom.expires + 1)).toBe(true);
  });

  it('runs at most a few booms, never two in one system', () => {
    const first = rollBoom(galaxy, system, ship, 0, [], true)!;
    const second = rollBoom(galaxy, system, ship, 1, [first], true);
    if (second) expect(second.systemId).not.toBe(first.systemId);
    const full = Array.from({ length: MAX_BOOMS }, () => first);
    expect(rollBoom(galaxy, system, ship, 2, full, true)).toBeNull();
  });
});
