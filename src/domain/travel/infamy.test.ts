import { describe, expect, it } from 'vitest';
import { createShip } from '../ship/ship';
import { generateGalaxy, startingPlanet } from '../world/galaxy';
import { encounterOnArrival, hunterOnArrival, QUIET_JUMPS } from './encounters';
import { faded, hunterChance, MAX_INFAMY, pirateInterest, raided } from './infamy';

const { system } = startingPlanet(generateGalaxy(1));

describe('infamy', () => {
  it('grows with every raid up to a cap, and fades with every jump', () => {
    expect(raided(0)).toBe(1);
    expect(raided(MAX_INFAMY)).toBe(MAX_INFAMY);
    let infamy = 3;
    for (let j = 0; j < 20; j++) infamy = faded(infamy);
    expect(infamy).toBe(2);
    expect(faded(0)).toBe(0);
  });

  it('draws no hunter until the captain is known, then more the worse the name', () => {
    expect(hunterChance(0)).toBe(0);
    expect(hunterChance(1.9)).toBe(0);
    expect(hunterChance(4)).toBeGreaterThan(hunterChance(2));
    expect(hunterChance(MAX_INFAMY)).toBeLessThanOrEqual(0.35);
  });

  it('brings bounty hunters anywhere, about as often as its chance says', () => {
    const ship = createShip();
    expect(hunterOnArrival(1, QUIET_JUMPS, ship, system, 10)).toBeNull();
    let met = 0;
    for (let j = QUIET_JUMPS + 1; j < 403; j++) {
      const hunter = hunterOnArrival(1, j, ship, system, 10);
      if (hunter) {
        met++;
        expect(hunter).toMatchObject({ kind: 'hunter' });
      }
      expect(hunterOnArrival(1, j, ship, system, 0)).toBeNull();
    }
    expect(met / 400).toBeGreaterThan(hunterChance(10) - 0.08);
    expect(met / 400).toBeLessThan(hunterChance(10) + 0.08);
  });

  it('makes pirates let a known corsair pass more often', () => {
    expect(pirateInterest(0)).toBe(1);
    expect(pirateInterest(MAX_INFAMY)).toBeGreaterThan(0);
    const ship = { ...createShip(), cargo: { red1: 5 } };
    const pirates = (infamy: number) =>
      Array.from(
        { length: 600 },
        (_, j) => encounterOnArrival(1, j + 3, ship, system, 'lawless', infamy)?.kind
      ).filter((k) => k === 'pirates').length;
    expect(pirates(8)).toBeLessThan(pirates(0) / 2);
  });
});
