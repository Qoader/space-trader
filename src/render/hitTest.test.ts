import { describe, expect, it } from 'vitest';
import { generateGalaxy, sectorSystems, systemsNear } from '../domain/world/galaxy';
import { planetPosition } from '../domain/world/bodies';
import { systemOuterRadius } from '../domain/world/system';
import { trafficIn, vesselPose } from '../domain/travel/traffic';
import { fitViewport } from './viewport';
import { TAP_SLOP, planetAt, systemAt, vesselAt } from './hitTest';

const galaxy = generateGalaxy(1);
const systems = sectorSystems(galaxy, 0, 0);
const system = systems[0]!;

describe('systemAt', () => {
  it('finds the system under a tap and nothing far from any system', () => {
    const target = systems[3]!;
    const near = { x: target.position.x + 0.5, y: target.position.y };
    expect(systemAt(galaxy, near, 4)?.id).toBe(target.id);
    // A point of open space: no system within 4 ly. Stars fill the plane now, so find one.
    const open = Array.from({ length: 400 }, (_, i) => ({
      x: target.position.x + ((i % 20) - 10),
      y: target.position.y + (Math.floor(i / 20) - 10)
    })).find((p) => systemsNear(galaxy, p, 4).length === 0);
    expect(open).toBeDefined();
    expect(systemAt(galaxy, open!, 8)).toBeNull();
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

  it('finds a moon rather than the planet it circles', () => {
    const withMoon = systemsNear(galaxy, { x: 0, y: 0 }, 300).find((s) =>
      s.planets.some((p) => p.moons.length > 0)
    )!;
    const moon = withMoon.planets.find((p) => p.moons.length > 0)!.moons[0]!;
    const time = 30;
    expect(planetAt(withMoon, time, planetPosition(moon, time), 2)?.id).toBe(moon.id);
  });

  it('finds nothing at the star', () => {
    expect(planetAt(system, 0, { x: 0, y: 0 }, 1)).toBeNull();
  });

  it('lets a tap on the star win over a planet within the slop', () => {
    const inner = system.planets[0]!;
    // So zoomed out that the innermost planet is within the slop of the centre.
    const scale = (TAP_SLOP - 2) / inner.orbitRadius;
    expect(planetAt(system, 0, { x: 0, y: 0 }, scale)).toBeNull();
    expect(planetAt(system, 0, planetPosition(inner, 0), scale)?.id).toBe(inner.id);
  });
});

describe('vesselAt', () => {
  const owner = {
    kind: 'faction',
    id: 'r0_0',
    name: 'Home',
    doctrine: 'lance',
    settled: true,
    mood: 'calm'
  } as const;

  it('hails an orbiting ship tapped on a phone a second after its point was read', () => {
    // A Pixel 7's screen, fitted to the system as the system view frames it.
    const { scale } = fitViewport(412, 839, systemOuterRadius(system) + 70);
    for (let j = 0; j < 20; j++) {
      const traffic = trafficIn(1, system, j, owner);
      for (const vessel of traffic)
        for (let t = 0; t < 300; t += 37) {
          const seen = vesselPose(vessel, system, t).position;
          expect(vesselAt(system, traffic, t + 1, seen, scale)?.vessel.id).toBe(vessel.id);
        }
      expect(vesselAt(system, traffic, 0, { x: 0, y: 0 }, scale)).toBeNull();
    }
  });
});
