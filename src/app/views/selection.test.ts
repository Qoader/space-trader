import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';
import { currentSystem } from '../state';
import { stationsIn } from './selection';
import { systemsNear } from '../../domain/world/galaxy';
import { systemBodies } from '../../domain/world/system';
import { isIndependent } from '../../domain/politics/factions';

describe('the stations of a system on the map', () => {
  it('list every settlement and refinery with what docking there offers', () => {
    const controller = createGameController({ seed: 1 });
    const { state } = controller;
    const home = currentSystem(state);
    const stations = stationsIn(state, home);
    const bodies = systemBodies(home).filter((b) => b.civilization || b.refinery);
    expect(stations.map((s) => s.id)).toEqual(bodies.map((b) => b.id));
    const start = stations.find((s) => s.id === (state.mode as { planetId: string }).planetId)!;
    expect(start).toMatchObject({ kind: 'settlement', tech: 1 });
    expect(start.services).toEqual(expect.arrayContaining(['Market', 'Shipyard', 'Embassy']));
    expect(start.sells).not.toBeNull();
  });

  it('name refineries, black markets and settlements that sell nothing', () => {
    const controller = createGameController({ seed: 29 });
    const { state } = controller;
    const systems = systemsNear(state.galaxy, { x: 0, y: 0 }, 300);
    const all = systems.flatMap((system) => stationsIn(state, system));
    const refinery = all.find((s) => s.kind === 'refinery')!;
    expect(refinery.services).toEqual(['Market']);
    expect(refinery.sells).not.toBeNull();
    expect(all.some((s) => s.kind === 'settlement' && s.sells === null)).toBe(true);
    const lawless = systems.find((s) => isIndependent(state.galaxy, s));
    if (lawless)
      for (const station of stationsIn(state, lawless).filter((s) => s.kind === 'settlement'))
        expect(station.services).toContain('Black market');
  });

  it('show on the jump panel once a system is scanned', () => {
    const controller = createGameController({ seed: 1 });
    const home = currentSystem(controller.state);
    controller.state.view = 'galaxy';
    controller.state.selectedSystemId = home.id;
    controller.dismissMessage();
    expect(controller.getSnapshot().selection?.stations).toEqual(
      stationsIn(controller.state, home)
    );
  });
});
