import { describe, expect, it } from 'vitest';
import { distance } from '../../core/vector';
import { jumpRangeAt } from '../ship/ship';
import { generateGalaxy, startingPlanet, systemsNear } from '../world/galaxy';
import { planRoute } from './route';

describe('route planning', () => {
  const galaxy = generateGalaxy(1);
  const { system: start } = startingPlanet(galaxy);
  const range = jumpRangeAt(0);

  it('finds a multi-jump route to a far system, every hop within range', () => {
    const far = systemsNear(galaxy, start.position, 90)
      .filter((s) => distance(s.position, start.position) > 70 && s.tier === 0)
      .sort((a, b) => a.id.localeCompare(b.id))[0]!;
    const route = planRoute(galaxy, start, far, range)!;
    expect(route).not.toBeNull();
    expect(route[0]!.id).toBe(start.id);
    expect(route.at(-1)!.id).toBe(far.id);
    expect(route.length).toBeGreaterThanOrEqual(Math.ceil(70 / range) + 1);
    for (let i = 1; i < route.length; i++)
      expect(distance(route[i - 1]!.position, route[i]!.position)).toBeLessThanOrEqual(range);
  });

  it('is a single hop when the target is in range', () => {
    const near = systemsNear(galaxy, start.position, range).find((s) => s.id !== start.id)!;
    expect(planRoute(galaxy, start, near, range)!.map((s) => s.id)).toEqual([start.id, near.id]);
  });
});
