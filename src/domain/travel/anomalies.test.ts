import { describe, expect, it } from 'vitest';
import { generateGalaxy, startingPlanet, systemsNear } from '../world/galaxy';
import { anomalyAt } from './anomalies';

describe('anomalies', () => {
  it('hides one in about a tenth of systems, the same every time', () => {
    const galaxy = generateGalaxy(1);
    const { system } = startingPlanet(galaxy);
    const systems = systemsNear(galaxy, system.position, 200);
    const found = systems.filter((s) => anomalyAt(1, s));
    expect(found.length / systems.length).toBeGreaterThan(0.04);
    expect(found.length / systems.length).toBeLessThan(0.18);
    for (const s of found) {
      expect(anomalyAt(1, s)).toEqual(anomalyAt(1, s));
      expect(anomalyAt(1, s)!.credits).toBeGreaterThan(0);
    }
  });
});
