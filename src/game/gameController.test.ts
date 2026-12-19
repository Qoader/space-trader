import { describe, expect, it } from 'vitest';
import { createGameController, optionsFromQuery } from './gameController';
import { findSystem } from './galaxy';

const runFor = (controller: ReturnType<typeof createGameController>, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) controller.tick(1 / 30);
};

describe('game controller', () => {
  it('starts orbiting a civilization that can be docked with', () => {
    const controller = createGameController({ seed: 1 });
    expect(controller.state.mode.kind).toBe('orbiting');
    controller.dock();
    const snapshot = controller.getSnapshot();
    expect(snapshot.docked).toBe(true);
    expect(snapshot.quotes.length).toBeGreaterThan(0);
  });

  it('flies to another planet and enters its orbit', () => {
    const controller = createGameController({ seed: 1, speedMultiplier: 10 });
    const target = controller.getSnapshot().planets.find((p) => {
      const mode = controller.state.mode;
      return mode.kind === 'orbiting' && p.id !== mode.planetId;
    })!;
    controller.flyToPlanet(target.id);
    expect(controller.state.mode.kind).toBe('flying');
    runFor(controller, 20);
    expect(controller.state.mode).toEqual({ kind: 'orbiting', planetId: target.id });
  });

  it('trades only while docked and publishes snapshots', () => {
    const controller = createGameController({ seed: 1 });
    const versions: number[] = [];
    controller.subscribe((s) => versions.push(s.version));
    expect(() => controller.buy('food', 1)).toThrow();
    controller.dock();
    controller.buy('water', 2);
    expect(controller.getSnapshot().ship.cargo.water).toBe(2);
    expect(versions.length).toBeGreaterThan(2);
  });

  it('keeps market stock while in the system and restocks after a jump', () => {
    const controller = createGameController({ seed: 1 });
    const home = controller.state.mode.kind === 'orbiting' ? controller.state.mode.planetId : '';
    const waterStock = () => controller.state.stocks[home]?.water;
    const before = waterStock()!;
    controller.dock();
    controller.buy('water', 3);
    controller.undock();
    controller.dock();
    expect(waterStock()).toBe(before - 3);

    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange && j.affordable)!;
    controller.jumpTo(option.system.id);
    expect(controller.state.stocks[home]).toBeUndefined();
  });

  it('jumps to a system in range and arrives in system view', () => {
    const controller = createGameController({ seed: 1 });
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange && j.affordable)!;
    controller.selectSystem(option.system.id);
    expect(controller.getSnapshot().selectedJump?.system.id).toBe(option.system.id);
    controller.jumpTo(option.system.id);
    const snapshot = controller.getSnapshot();
    expect(snapshot.view).toBe('system');
    expect(snapshot.system.id).toBe(option.system.id);
    expect(snapshot.ship.fuel).toBe(snapshot.stats.maxFuel - option.fuelCost);
    expect(findSystem(controller.state.galaxy, snapshot.system.id).name).toBe(snapshot.system.name);
  });
});

describe('optionsFromQuery', () => {
  it('parses seed and speed, ignoring junk', () => {
    expect(optionsFromQuery('?seed=42&speed=5')).toEqual({ seed: 42, speedMultiplier: 5 });
    expect(optionsFromQuery('?seed=abc')).toEqual({ seed: undefined, speedMultiplier: undefined });
  });
});
