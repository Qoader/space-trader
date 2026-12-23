import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';
import { findSystem, generateGalaxy, startingPlanet, systemsNear } from '../../domain/world/galaxy';
import { fogVersion } from '../../domain/travel/exploration';
import { shipStats } from '../../domain/ship/ship';
import { distance } from '../../core/vector';
import { currentSystem } from '../state';
import { ORBIT_GAP, planetPosition } from '../../domain/world/bodies';
import { outermostPlanet, systemBodies } from '../../domain/world/system';
import { JUMP_SECONDS } from '../../domain/travel/navigation';
import { runFor, producedGas } from './testing';

describe('travel', () => {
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
    expect(controller.state.mode).toMatchObject({ kind: 'orbiting', planetId: target.id });
  });

  it('trades only while docked and publishes snapshots', () => {
    const controller = createGameController({ seed: 1 });
    const versions: number[] = [];
    controller.subscribe((s) => versions.push(s.version));
    expect(() => controller.buy('red1', 1)).toThrow();
    controller.dock();
    const gas = producedGas(controller);
    controller.buy(gas, 2);
    expect(controller.getSnapshot().ship.cargo[gas]).toBe(2);
    expect(versions.length).toBeGreaterThan(2);
  });

  it('keeps market stock while in the system and restocks after a jump', () => {
    const controller = createGameController({ seed: 1 });
    const home = controller.state.mode.kind === 'orbiting' ? controller.state.mode.planetId : '';
    const gas = producedGas(controller);
    const gasStock = () => controller.state.stocks[home]?.[gas];
    const before = gasStock()!;
    controller.dock();
    controller.buy(gas, 3);
    controller.sell(gas, 3);
    controller.undock();
    controller.dock();
    expect(gasStock()).toBe(before - 3);

    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(controller.state.stocks[home]).toBeUndefined();
  });

  it('jumps to a system in range and arrives on the galaxy map after the jump animation', () => {
    const controller = createGameController({ seed: 1 });
    controller.showGalaxy();
    const start = controller.getSnapshot().system.id;
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.selectSystem(option.system.id);
    expect(controller.getSnapshot().selection?.id).toBe(option.system.id);
    controller.jumpTo(option.system.id);
    expect(controller.getSnapshot().jumpingTo).toBe(option.system.name);
    expect(controller.getSnapshot().system.id).toBe(start);

    // The map stays up while the jump is under way.
    controller.showSystem();
    expect(controller.getSnapshot().view).toBe('galaxy');
    runFor(controller, JUMP_SECONDS / 2);
    expect(controller.getSnapshot().system.id).toBe(start);

    runFor(controller, JUMP_SECONDS / 2 + 0.1);
    const snapshot = controller.getSnapshot();
    expect(snapshot.jumpingTo).toBeNull();
    expect(snapshot.message).toBeNull();
    expect(snapshot.view).toBe('galaxy');
    expect(snapshot.system.id).toBe(option.system.id);
    expect(findSystem(controller.state.galaxy, snapshot.system.id).name).toBe(snapshot.system.name);
  });

  it('arrives orbiting the outermost planet, on its side away from the star', () => {
    const controller = createGameController({ seed: 1 });
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    const system = findSystem(controller.state.galaxy, option.system.id);
    const planet = outermostPlanet(system);
    expect(system.planets.every((p) => p.orbitRadius <= planet.orbitRadius)).toBe(true);
    expect(controller.state.mode).toMatchObject({ kind: 'orbiting', planetId: planet.id });
    expect(controller.getSnapshot().orbiting?.id).toBe(planet.id);
    const { x, y } = controller.state.shipPosition;
    expect(Math.hypot(x, y)).toBeGreaterThan(planet.orbitRadius);
    const p = planetPosition(planet, controller.state.time);
    expect(Math.hypot(x - p.x, y - p.y)).toBeLessThan(planet.radius + 20);
  });
});

describe('moons', () => {
  /** A seed whose start system has a moon with a producing civilization, and that moon. */
  const withMoonOutpost = () => {
    for (let seed = 1; ; seed++) {
      const { system } = startingPlanet(generateGalaxy(seed));
      const moon = systemBodies(system).find((b) => b.parentId && b.civilization?.produces);
      if (moon) return { controller: createGameController({ seed, speedMultiplier: 10 }), moon };
    }
  };

  it('can be flown to, orbited and traded with, but have no shipyard', () => {
    const { controller, moon } = withMoonOutpost();
    expect(controller.getSnapshot().planets.find((p) => p.id === moon.id)?.moon).toBe(true);
    controller.flyToPlanet(moon.id);
    runFor(controller, 5);
    expect(controller.state.mode).toMatchObject({ kind: 'orbiting', planetId: moon.id });
    const { x, y } = controller.state.shipPosition;
    const p = planetPosition(moon, controller.state.time);
    expect(Math.hypot(x - p.x, y - p.y)).toBeCloseTo(moon.radius + ORBIT_GAP);

    controller.dock();
    expect(controller.getSnapshot().docked).toBe(true);
    expect(controller.getSnapshot().quotes.length).toBeGreaterThan(0);
    controller.repair();
    expect(controller.getSnapshot().message).toBe('No shipyard here.');
  });
});

describe('fog of war', () => {
  it('marks each system arrived at as visited, which scans around it', () => {
    const controller = createGameController({ seed: 1 });
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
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
    expect(controller.getSnapshot().selection?.scanned).toBe(true);
    controller.selectSystem(far!.id);
    expect(controller.getSnapshot().selection?.id).toBe(far!.id);
    expect(controller.getSnapshot().selection?.scanned).toBe(false);
  });
});

describe('routes', () => {
  it('plots a route to a far system and keeps it selected hop after hop', () => {
    const controller = createGameController({ seed: 1 });
    controller.showGalaxy();
    const here = currentSystem(controller.state);
    const far = systemsNear(controller.state.galaxy, here.position, 80)
      .filter((s) => distance(s.position, here.position) > 60 && s.tier === 0)
      .sort((a, b) => a.id.localeCompare(b.id))[0]!;
    controller.selectSystem(far.id);
    const route = controller.getSnapshot().selection!.route!;
    expect(route.hops).toBeGreaterThanOrEqual(3);
    controller.jumpTo(route.next.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    controller.state.encounter = null;
    const snapshot = controller.getSnapshot();
    expect(snapshot.system.id).toBe(route.next.id);
    expect(snapshot.selection?.id).toBe(far.id);
    expect(snapshot.selection!.route!.hops).toBe(route.hops - 1);
  });
});

describe('black holes in play', () => {
  it('dives into a black hole, comes out of its twin, and dives back', () => {
    const controller = createGameController({ seed: 1, speedMultiplier: 20 });
    const hole = systemsNear(controller.state.galaxy, { x: 0, y: 0 }, 500).find(
      (s) => s.starType === 'blackHole'
    )!;
    const singularity = outermostPlanet(hole);
    expect(singularity.kind).toBe('singularity');
    controller.state.systemId = hole.id;
    controller.state.visited.add(hole.id);
    controller.state.mode = { kind: 'orbiting', planetId: singularity.id, phase: 0 };
    controller.dismissMessage();
    expect(controller.getSnapshot().site).toBeNull();
    controller.diveBlackHole();
    expect(controller.getSnapshot().warping).toBe(true);
    runFor(controller, 3);
    expect(controller.state.systemId).toBe(hole.twinId);
    expect(controller.state.jump).toBeNull();
    expect(controller.state.mode).toMatchObject({
      kind: 'orbiting',
      planetId: outermostPlanet(currentSystem(controller.state)).id
    });
    expect(controller.state.career.stats.warps).toBe(1);
    expect(distance(currentSystem(controller.state).position, hole.position)).toBeGreaterThan(140);
    expect(controller.getSnapshot().blackHole?.twinName).toBe(hole.name);

    controller.state.fx = [];
    controller.diveBlackHole();
    runFor(controller, 3);
    expect(controller.state.systemId).toBe(hole.id);
    expect(controller.state.career.stats.warps).toBe(2);
    expect(controller.state.fx.some((e) => e.kind === 'warp')).toBe(true);
  });

  it('cannot dive where there is no black hole', () => {
    const controller = createGameController({ seed: 1, speedMultiplier: 20 });
    controller.diveBlackHole();
    expect(controller.state.jump).toBeNull();
  });
});
