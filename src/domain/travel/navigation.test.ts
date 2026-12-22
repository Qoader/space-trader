import { describe, expect, it } from 'vitest';
import type { StarSystem } from '../world/system';
import { jump } from './navigation';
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
  twinId: null,
  economy: {
    demand: { red: 'produces', green: 'neutral', blue: 'consumes' },
    basePrice: { red: 7, green: 11, blue: 17 }
  }
});

describe('jump', () => {
  it('leaves the ship as it was', () => {
    const ship = createShip();
    expect(jump(ship, system('a', 0), system('b', 10))).toEqual({ ok: true, ship });
  });

  it('refuses jumps beyond range', () => {
    const ship = createShip();
    const far = shipStats(ship).jumpRange + 1;
    expect(jump(ship, system('a', 0), system('b', far)).ok).toBe(false);
    expect(jump(ship, system('a', 0), system('a', 0)).ok).toBe(false);
  });
});
