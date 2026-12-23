import { describe, expect, it } from 'vitest';
import { createShip } from '../ship/ship';
import { generateGalaxy, startingPlanet } from '../world/galaxy';
import { outermostPlanet } from '../world/system';
import { cachesFor, collectCache } from './caches';
import { RESOURCES } from '../economy/resources';

const tank5 = { type: 'tank' as const, grade: 5 };

describe('salvage caches', () => {
  it('scatters a few caches, never at the arrival body, the same for the same visit', () => {
    const galaxy = generateGalaxy(1);
    const { system } = startingPlanet(galaxy);
    const ship = createShip();
    for (let visit = 0; visit < 30; visit++) {
      const caches = cachesFor(1, system, visit, ship);
      expect(caches.length).toBeLessThanOrEqual(3);
      expect(caches.some((c) => c.planetId === outermostPlanet(system).id)).toBe(false);
      expect(new Set(caches.map((c) => c.planetId)).size).toBe(caches.length);
      expect(cachesFor(1, system, visit, ship)).toEqual(caches);
    }
  });

  it('holds gas no richer than the region sells, whatever the ship can carry', () => {
    const galaxy = generateGalaxy(1);
    const { system } = startingPlanet(galaxy);
    const tanker = { ...createShip(), fitted: { ...createShip().fitted, containment: tank5 } };
    for (let visit = 0; visit < 60; visit++)
      for (const cache of cachesFor(1, system, visit, tanker))
        if (cache.kind === 'gas') expect(RESOURCES[cache.resource].tier).toBe(system.tier + 1);
  });

  it('pays credits, or hauls free gas up to the free space', () => {
    const ship = createShip();
    expect(collectCache(ship, { planetId: 'p', kind: 'credits', amount: 50 }).ship.credits).toBe(
      ship.credits + 50
    );
    const full = { ...ship, cargo: { red1: 19 }, paid: { red1: 10 } };
    const { ship: after, got } = collectCache(full, {
      planetId: 'p',
      kind: 'gas',
      resource: 'red1',
      qty: 4
    });
    expect(got).toBe(1);
    expect(after.cargo.red1).toBe(20);
    expect(after.paid.red1).toBeCloseTo(9.5);
  });
});
