import { describe, expect, it } from 'vitest';
import type { StarSystem } from '../world/system';
import { jump, jumpOption } from './navigation';
import { createShip, shipStats } from '../ship/ship';

const system = (id: string, x: number): StarSystem => ({
  id,
  name: id,
  position: { x, y: 0 },
  starType: 'yellow',
  starColor: 0xffffff,
  starRadius: 20,
  companion: null,
  belts: [],
  tier: 0,
  planets: [],
  economy: {
    demand: { red: 'produces', green: 'neutral', blue: 'consumes' },
    basePrice: { red: 7, green: 11, blue: 17 }
  }
});

describe('jump', () => {
  it('burns fuel and wears the hull', () => {
    const ship = createShip();
    const result = jump(ship, system('a', 0), system('b', 10));
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.fuel).toBe(
      ship.fuel - jumpOption(ship, system('a', 0), system('b', 10)).fuelCost
    );
    expect(result.ship.hull).toBeLessThan(ship.hull);
  });

  it('refuses jumps beyond range or fuel', () => {
    const ship = createShip();
    const far = shipStats(ship).jumpRange + 1;
    expect(jump(ship, system('a', 0), system('b', far)).ok).toBe(false);
    expect(jump({ ...ship, fuel: 0 }, system('a', 0), system('b', 5)).ok).toBe(false);
    expect(jump(ship, system('a', 0), system('a', 0)).ok).toBe(false);
  });
});
