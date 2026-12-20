import { describe, expect, it } from 'vitest';
import { isScanned, scannedNear, fogVersion } from './exploration';
import { createGameController } from './gameController';
import { systemsNear } from './galaxy';
import { JUMP_SECONDS } from './navigation';
import { sensorRangeAt, jumpRangeAt, MAX_UPGRADE_LEVEL, shipStats } from './ship';
import { currentSystem } from './state';
import { distance } from './vector';

const runFor = (controller: ReturnType<typeof createGameController>, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) controller.tick(1 / 30);
};

describe('fog of war', () => {
  it('scans exactly the systems within sensor range of the start', () => {
    const { state } = createGameController({ seed: 1 });
    const here = currentSystem(state);
    const range = shipStats(state.ship).sensorRange;
    for (const system of systemsNear(state.galaxy, here.position, range * 3)) {
      expect(isScanned(state, system)).toBe(distance(system.position, here.position) <= range);
    }
    const scanned = scannedNear(state, here.position, range * 3);
    expect(scanned.has(here.id)).toBe(true);
    expect(scanned.size).toBe(systemsNear(state.galaxy, here.position, range).length);
  });

  it('always reaches beyond the jump range, level for level', () => {
    for (let level = 0; level <= MAX_UPGRADE_LEVEL; level++) {
      expect(sensorRangeAt(level)).toBeGreaterThan(jumpRangeAt(level));
    }
  });

  it('reveals more with better sensors, around every visited system', () => {
    const controller = createGameController({ seed: 1 });
    const { state } = controller;
    const here = currentSystem(state);
    const far = systemsNear(state.galaxy, here.position, sensorRangeAt(2)).find(
      (s) => distance(s.position, here.position) > sensorRangeAt(0)
    )!;
    expect(isScanned(state, far)).toBe(false);
    const before = fogVersion(state);
    state.ship = { ...state.ship, upgrades: { ...state.ship.upgrades, sensors: 2 } };
    expect(isScanned(state, far)).toBe(true);
    expect(fogVersion(state)).not.toBe(before);
  });

  it('marks each system arrived at as visited, which scans around it', () => {
    const controller = createGameController({ seed: 1 });
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange && j.affordable)!;
    const before = fogVersion(controller.state);
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(controller.state.visited.has(option.system.id)).toBe(true);
    expect(controller.state.visited.size).toBe(2);
    expect(fogVersion(controller.state)).not.toBe(before);
  });

  it('hides the details of a selected system beyond sensor range', () => {
    const controller = createGameController({ seed: 1 });
    const here = currentSystem(controller.state);
    const range = shipStats(controller.state.ship).sensorRange;
    const [near, far] = [range - 5, range + 40].map((d) =>
      systemsNear(controller.state.galaxy, here.position, d).find(
        (s) => distance(s.position, here.position) > d - 15
      )!
    );
    controller.showGalaxy();
    controller.selectSystem(near!.id);
    expect(controller.getSnapshot().selectedScanned).toBe(true);
    controller.selectSystem(far!.id);
    expect(controller.getSnapshot().selectedJump?.system.id).toBe(far!.id);
    expect(controller.getSnapshot().selectedScanned).toBe(false);
  });
});
