import { describe, expect, it } from 'vitest';
import { generateGalaxy, planetPosition, sectorSystems } from '../game/galaxy';
import { TAP_SLOP, planetAt, systemAt } from './hitTest';

const galaxy = generateGalaxy(1);
const systems = sectorSystems(galaxy, 0, 0);
const system = systems[0]!;

describe('systemAt', () => {
  it('finds the system under a tap and nothing far from any system', () => {
    const target = systems[3]!;
    const near = { x: target.position.x + 0.5, y: target.position.y };
    expect(systemAt(galaxy, near, 4)?.id).toBe(target.id);
    expect(systemAt(galaxy, { x: 70, y: 70 }, 4)).toBeNull();
  });

  it('measures the slop in screen pixels', () => {
    const target = systems[3]!;
    const off = { x: target.position.x + 3, y: target.position.y };
    expect(systemAt(galaxy, off, TAP_SLOP / 4)?.id).toBe(target.id);
    expect(systemAt(galaxy, off, TAP_SLOP)).toBeNull();
  });
});

describe('planetAt', () => {
  it('finds a planet where it is at the given time', () => {
    const planet = system.planets[1]!;
    const time = 12;
    expect(planetAt(system, time, planetPosition(planet, time), 1)?.id).toBe(planet.id);
  });

  it('finds nothing at the star', () => {
    expect(planetAt(system, 0, { x: 0, y: 0 }, 1)).toBeNull();
  });
});
