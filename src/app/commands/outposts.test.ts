import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';
import { systemsNear } from '../../domain/world/galaxy';
import { outermostPlanet, systemBodies } from '../../domain/world/system';

describe('outposts in play', () => {
  it('builds an outpost in an empty system and collects its gas jumps later', () => {
    const controller = createGameController({ seed: 1, speedMultiplier: 20 });
    const empty = systemsNear(controller.state.galaxy, { x: 0, y: 0 }, 80).find(
      (s) => !systemBodies(s).some((b) => b.civilization || b.refinery)
    )!;
    const planet = outermostPlanet(empty);
    controller.state.systemId = empty.id;
    controller.state.mode = { kind: 'orbiting', planetId: planet.id, phase: 0 };
    controller.state.ship = { ...controller.state.ship, credits: 100_000 };
    controller.dismissMessage();
    expect(controller.getSnapshot().site?.kind).toBe('free');
    controller.buildOutpost();
    expect(controller.state.outposts).toHaveLength(1);
    expect(controller.getSnapshot().site?.kind).toBe('outpost');
    controller.state.jumps += 3;
    controller.collectOutpost();
    expect(Object.values(controller.state.ship.cargo).reduce((a, b) => a + (b ?? 0), 0)).toBe(6);
  });
});
