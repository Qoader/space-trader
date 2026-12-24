import { describe, expect, it } from 'vitest';
import { createRandom } from '../../core/random';
import { distance } from '../../core/vector';
import { createShip, freeCargo } from '../ship/ship';
import { generateGalaxy, startingPlanet, systemsNear } from '../world/galaxy';
import { orbitPeriodAt } from '../world/bodies';
import { starsAt } from '../world/stars';
import { systemOuterRadius } from '../world/system';
import { makeFoe } from './foes';
import { lootOf } from './loot';
import { MAX_TRAFFIC, trafficIn, vesselPose, type TrafficOwner } from './traffic';

const { system } = startingPlanet(generateGalaxy(1));
const power: TrafficOwner = {
  kind: 'faction',
  id: 'r0_0',
  name: 'Home',
  doctrine: 'lance',
  settled: true,
  mood: 'calm'
};

describe('merchant traffic', () => {
  it('is fixed by the seed, the system and the visit', () => {
    expect(trafficIn(1, system, 5, power)).toEqual(trafficIn(1, system, 5, power));
    const visits = Array.from({ length: 20 }, (_, j) =>
      JSON.stringify(trafficIn(1, system, j, power))
    );
    expect(new Set(visits).size).toBeGreaterThan(10);
  });

  it("fills a power's settled systems, thins out elsewhere, and leaves empty space empty", () => {
    const count = (owner: TrafficOwner) =>
      Array.from({ length: 200 }, (_, j) => trafficIn(1, system, j, owner).length);
    const settled = count(power);
    expect(Math.min(...settled)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...settled)).toBe(MAX_TRAFFIC);
    const empty = count({ ...power, settled: false } as TrafficOwner);
    expect(Math.max(...empty)).toBeLessThanOrEqual(1);
    expect(count({ kind: 'independent' }).some((n) => n > 0)).toBe(true);
    expect(count({ kind: 'none' }).every((n) => n === 0)).toBe(true);
  });

  it('flies the colours of its owner, or none for an independent', () => {
    for (const v of trafficIn(1, system, 3, power)) {
      expect(v.factionId).toBe('r0_0');
      expect(v.id.startsWith(system.id)).toBe(true);
    }
    for (let j = 0; j < 20; j++)
      for (const v of trafficIn(1, system, j, { kind: 'independent' }))
        expect(v.factionId).toBeNull();
  });

  it('carries purses that grow tenfold with the tier, like the gas', () => {
    const mean = (tier: number) => {
      const purses = Array.from({ length: 200 }, (_, j) =>
        trafficIn(1, { ...system, tier }, j, power).map((v) => v.purse)
      ).flat();
      return purses.reduce((a, b) => a + b, 0) / purses.length;
    };
    for (let tier = 0; tier < 4; tier++) expect(mean(tier + 1) / mean(tier)).toBeGreaterThan(8);
  });

  it('circles the star beyond the outer planets, each ship on its own orbit', () => {
    const outer = systemOuterRadius(system);
    for (let j = 0; j < 30; j++) {
      const traffic = trafficIn(1, system, j, power);
      const radii = traffic.map((v) => distance(vesselPose(v, system, 0).position, { x: 0, y: 0 }));
      for (let i = 1; i < radii.length; i++) expect(radii[i]! - radii[i - 1]!).toBeGreaterThan(10);
      traffic.forEach((v, i) => {
        for (let t = 0; t < 400; t += 7) {
          const { position, heading } = vesselPose(v, system, t);
          const r = distance(position, { x: 0, y: 0 });
          expect(r).toBeCloseTo(radii[i]!, 6);
          expect(r).toBeGreaterThan(outer + 20);
          expect(r).toBeLessThan(outer + 70);
          // Heading along the orbit: square to the radius.
          const along = (Math.cos(heading) * position.x + Math.sin(heading) * position.y) / r;
          expect(Math.abs(along)).toBeLessThan(1e-9);
        }
      });
    }
  });

  it('moves calmly, no faster than a planet would circle there, and heads where it goes', () => {
    const outer = systemOuterRadius(system);
    for (let j = 0; j < 30; j++)
      for (const v of trafficIn(1, system, j, power)) {
        const a = vesselPose(v, system, 10);
        const b = vesselPose(v, system, 10.1);
        const step = distance(a.position, b.position) / 0.1;
        const r = distance(a.position, { x: 0, y: 0 });
        expect(step).toBeLessThan((2 * Math.PI * r) / orbitPeriodAt(r));
        expect(step).toBeGreaterThan((2 * Math.PI * r) / orbitPeriodAt(r) / 2);
        const moved = { x: b.position.x - a.position.x, y: b.position.y - a.position.y };
        expect(Math.cos(a.heading) * moved.x + Math.sin(a.heading) * moved.y).toBeGreaterThan(0);
        expect(r).toBeGreaterThan(outer);
      }
  });

  it('circles a binary pair beyond the reach of both stars', () => {
    const binaries = systemsNear(generateGalaxy(1), { x: 0, y: 0 }, 300).filter(
      (s) => s.companion && s.planets.length > 0
    );
    expect(binaries.length).toBeGreaterThan(0);
    for (const binary of binaries.slice(0, 5))
      for (let j = 0; j < 10; j++)
        for (const v of trafficIn(1, binary, j, power))
          for (let t = 0; t < 200; t += 11) {
            const at = vesselPose(v, binary, t).position;
            for (const star of starsAt(
              { radius: binary.starRadius, color: 0 },
              binary.companion,
              t
            ))
              expect(distance(at, star.position)).toBeGreaterThan(star.radius + 20);
          }
  });
});

describe('escorts', () => {
  const all = (mood: 'calm' | 'hostile' | 'vengeful') =>
    Array.from({ length: 100 }, (_, j) =>
      trafficIn(1, system, j, { ...power, mood } as TrafficOwner)
    ).flat();

  it('guard the merchants of a power that hates the captain, the more the deeper the hate', () => {
    const share = (mood: 'calm' | 'hostile' | 'vengeful') =>
      all(mood).filter((v) => v.escorted).length / all(mood).length;
    expect(share('calm')).toBe(0);
    expect(share('hostile')).toBeGreaterThan(0.3);
    expect(share('vengeful')).toBeGreaterThan(share('hostile'));
  });

  it('leave every other draw of the traffic as it was, and a richer purse', () => {
    const calm = all('calm');
    const vengeful = all('vengeful');
    calm.forEach((v, i) => {
      const w = vengeful[i]!;
      expect({ ...w, escorted: false, purse: 0 }).toEqual({ ...v, purse: 0 });
      expect(w.purse).toBeGreaterThanOrEqual(v.purse);
    });
  });

  it('never guard independents', () => {
    for (let j = 0; j < 50; j++)
      for (const v of trafficIn(1, system, j, { kind: 'independent' }))
        expect(v.escorted).toBe(false);
  });
});

describe('raiding a merchant', () => {
  const merchant = (tier = 0) => ({
    ...makeFoe(createRandom(3), 'merchant', tier, 'convoy', 'Kestrel'),
    hold: { resource: 'red1' as const, qty: 8 }
  });

  it('is a weaker fight than pirates of the same tier', () => {
    const pirate = makeFoe(createRandom(3), 'pirates', 0, 'convoy');
    expect(merchant().maxHull).toBeLessThan(pirate.maxHull);
    expect(merchant().power).toBeLessThan(pirate.power);
  });

  it('hauls its cargo aboard, as much as the hold takes', () => {
    const ship = createShip();
    const won = lootOf(merchant(), ship, createRandom(1));
    expect(won?.ship.cargo.red1).toBe(Math.min(8, freeCargo(ship)));
    const full = { ...ship, cargo: { blue1: freeCargo(ship) - 3 } };
    expect(lootOf(merchant(), full, createRandom(1))?.ship.cargo.red1).toBe(3);
  });

  it('leaves gas the containment cannot carry', () => {
    const rich = { ...merchant(), hold: { resource: 'red3' as const, qty: 8 } };
    expect(lootOf(rich, createShip(), createRandom(1))?.loot.resource ?? null).toBeNull();
  });

  it('only seldom leaves a module intact', () => {
    let modules = 0;
    for (let i = 0; i < 400; i++)
      if (lootOf(merchant(1), createShip(), createRandom(i))?.loot.module) modules++;
    expect(modules / 400).toBeGreaterThan(0.05);
    expect(modules / 400).toBeLessThan(0.2);
  });
});
