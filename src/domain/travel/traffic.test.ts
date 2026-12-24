import { describe, expect, it } from 'vitest';
import { createRandom } from '../../core/random';
import { distance } from '../../core/vector';
import { createShip, freeCargo } from '../ship/ship';
import { generateGalaxy, startingPlanet } from '../world/galaxy';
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

  it('crosses the system on a lane beyond the outer planets, never through the star', () => {
    const outer = systemOuterRadius(system);
    for (let j = 0; j < 30; j++)
      for (const v of trafficIn(1, system, j, power))
        for (let t = 0; t < 200; t += 7) {
          const pose = vesselPose(v, system, t);
          const r = distance(pose.position, { x: 0, y: 0 });
          expect(r).toBeLessThanOrEqual(outer + 35);
          expect(r).toBeGreaterThan(0.2 * outer);
          expect(pose.progress).toBeGreaterThanOrEqual(0);
          expect(pose.progress).toBeLessThan(1);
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
