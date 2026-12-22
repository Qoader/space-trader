import { describe, expect, it } from 'vitest';
import { generateGalaxy, findSystem, startingPlanet } from '../world/galaxy';
import { systemBodies } from '../world/system';
import { createShip } from '../ship/ship';
import { contractsOffered, deliver, isExpired, jumpsLeft } from './contracts';

const setup = (seed = 1) => {
  const galaxy = generateGalaxy(seed);
  const { system, planet } = startingPlanet(galaxy);
  const ship = createShip();
  const offer = (visit = 0) =>
    contractsOffered(galaxy, system, planet.id, planet.name, 1, ship, visit);
  return { galaxy, system, planet, ship, offer };
};

describe('contracts', () => {
  it('posts one to three contracts to other inhabited systems, the same for the same visit', () => {
    const { galaxy, system, offer } = setup();
    const offers = offer();
    expect(offers.length).toBeGreaterThanOrEqual(1);
    expect(offers.length).toBeLessThanOrEqual(3);
    expect(offer()).toEqual(offers);
    for (const c of offers) {
      const to = findSystem(galaxy, c.toSystemId);
      expect(to.id).not.toBe(system.id);
      expect(systemBodies(to).some((b) => b.civilization)).toBe(true);
      expect(c.resource.endsWith('1')).toBe(true);
      expect(c.reward).toBeGreaterThan(0);
      expect(jumpsLeft(c, 0)).toBe(c.rush ? c.hops + 2 : c.hops * 2 + 2);
    }
  });

  it('posts other contracts on another visit', () => {
    const { offer } = setup();
    expect(offer(1).map((c) => c.id)).not.toEqual(offer(0).map((c) => c.id));
  });

  it('pays the reward for the gas, only at the destination and in time', () => {
    const { ship, offer } = setup();
    const contract = offer()[0]!;
    const loaded = { ...ship, cargo: { [contract.resource]: contract.qty + 2 } };
    expect(deliver(loaded, contract, 'elsewhere', 0).ok).toBe(false);
    expect(deliver(ship, contract, contract.toSystemId, 0).ok).toBe(false);
    expect(isExpired(contract, contract.deadline + 1)).toBe(true);
    expect(deliver(loaded, contract, contract.toSystemId, contract.deadline + 1).ok).toBe(false);
    const result = deliver(loaded, contract, contract.toSystemId, contract.deadline);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ship.credits).toBe(ship.credits + contract.reward);
    expect(result.ship.cargo[contract.resource]).toBe(2);
  });
});
