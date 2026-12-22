import { describe, expect, it } from 'vitest';
import { createShip } from '../ship/ship';
import { generateGalaxy, startingPlanet } from '../world/galaxy';
import { bountyExpired, bountyOffered } from './bounties';

const galaxy = generateGalaxy(1);
const { system } = startingPlanet(galaxy);
const faction = { id: 'f0_0', name: 'Test Hegemony', militarist: true };

describe('bounties', () => {
  it('are posted on some visits, more by militarists, fixed per station and visit', () => {
    let militarist = 0;
    let other = 0;
    for (let visit = 0; visit < 80; visit++) {
      const b = bountyOffered(galaxy, system, 'p1', visit, createShip(), faction);
      expect(bountyOffered(galaxy, system, 'p1', visit, createShip(), faction)).toEqual(b);
      if (b) {
        militarist++;
        expect(b.systemId).not.toBe(system.id);
        expect(b.deadline).toBeGreaterThan(visit);
      }
      if (
        bountyOffered(galaxy, system, 'p1', visit, createShip(), { ...faction, militarist: false })
      )
        other++;
    }
    expect(militarist).toBeGreaterThan(other);
  });

  it('lapse after their deadline', () => {
    const visit = [...Array(40).keys()].find((v) =>
      bountyOffered(galaxy, system, 'p1', v, createShip(), faction)
    )!;
    const b = bountyOffered(galaxy, system, 'p1', visit, createShip(), faction)!;
    expect(bountyExpired(b, b.deadline)).toBe(false);
    expect(bountyExpired(b, b.deadline + 1)).toBe(true);
  });
});
