import { describe, expect, it } from 'vitest';
import { createGameController } from './gameController';
import { GENERATOR_VERSION } from '../domain/world/galaxy';
import { JUMP_SECONDS } from '../domain/travel/navigation';
import { parseSave, SAVE_VERSION } from './save';

const runFor = (controller: ReturnType<typeof createGameController>, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) controller.tick(1 / 30);
};

/** Saves, then reads back through JSON, as the browser store does. */
const roundTrip = (controller: ReturnType<typeof createGameController>) =>
  parseSave(JSON.stringify(controller.save()));

describe('saved games', () => {
  it('read back what was saved', () => {
    const controller = createGameController({ seed: 7 });
    runFor(controller, 2);
    const saved = roundTrip(controller);
    expect(saved).toEqual(controller.save());
    expect(saved).toMatchObject({ seed: 7, saveVersion: SAVE_VERSION });
    expect(saved?.generatorVersion).toBe(GENERATOR_VERSION);
  });

  it('are refused when missing, corrupt, or from another version', () => {
    const saved = createGameController({ seed: 7 }).save();
    expect(parseSave(null)).toBeNull();
    expect(parseSave('{not json')).toBeNull();
    expect(parseSave('[]')).toBeNull();
    expect(parseSave(JSON.stringify({ ...saved, saveVersion: SAVE_VERSION + 1 }))).toBeNull();
    expect(
      parseSave(JSON.stringify({ ...saved, generatorVersion: GENERATOR_VERSION + 1 }))
    ).toBeNull();
    expect(parseSave(JSON.stringify({ ...saved, seed: 0 }))).toBeNull();
    const fitted: Partial<typeof saved.ship.fitted> = { ...saved.ship.fitted };
    delete fitted.engine;
    expect(parseSave(JSON.stringify({ ...saved, ship: { ...saved.ship, fitted } }))).toBeNull();
    const overGraded = { ...saved.ship.fitted, engine: { type: 'drive', grade: 6 } };
    expect(
      parseSave(JSON.stringify({ ...saved, ship: { ...saved.ship, fitted: overGraded } }))
    ).toBeNull();
    const badSlot = { ...saved.ship.fitted, weapon9: { type: 'laser', grade: 1 } };
    expect(
      parseSave(JSON.stringify({ ...saved, ship: { ...saved.ship, fitted: badSlot } }))
    ).toBeNull();
    expect(
      parseSave(JSON.stringify({ ...saved, ship: { ...saved.ship, stored: [{ type: 'x' }] } }))
    ).toBeNull();
    const look = { ...saved.ship.look, hull: 'brick' };
    expect(parseSave(JSON.stringify({ ...saved, ship: { ...saved.ship, look } }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...saved, mode: { kind: 'idle' } }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...saved, visited: [1] }))).toBeNull();
  });
});

describe('restoring a saved game', () => {
  it('resumes in the same system, with the same ship, time and market stock', () => {
    const controller = createGameController({ seed: 1 });
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    controller.showSystem();
    const home = controller.state.mode.kind === 'orbiting' ? controller.state.mode.planetId : '';

    const restored = createGameController({ saved: roundTrip(controller)! });
    expect(restored.state.galaxy.seed).toBe(1);
    expect(restored.state.time).toBe(controller.state.time);
    expect(restored.state.mode).toEqual(controller.state.mode);
    expect(restored.state.stocks).toEqual(controller.state.stocks);
    expect(restored.state.stocks[home]).toEqual(controller.state.stocks[home]);
    expect(restored.state.visited).toEqual(controller.state.visited);
    expect(restored.state.visited.size).toBe(2);
    const snapshot = restored.getSnapshot();
    expect(snapshot.system.id).toBe(option.system.id);
    expect(snapshot.ship).toEqual(controller.getSnapshot().ship);
    expect(snapshot.view).toBe('system');
    expect(snapshot.seed).toBe(1);
  });

  it('keeps market purchases instead of restocking', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const { resource, stock } = controller.getSnapshot().quotes.find((q) => q.buy !== null)!;
    controller.buy(resource, 1);
    const restored = createGameController({ saved: roundTrip(controller)! });
    const quote = restored.getSnapshot().quotes.find((q) => q.resource === resource)!;
    expect(restored.getSnapshot().docked).toBe(true);
    expect(quote.stock).toBe(stock - 1);
  });

  it('keeps fitted and stored modules', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.ship = {
      ...controller.state.ship,
      credits: 50_000,
      stored: [{ type: 'railgun', grade: 2 }],
      fitted: { ...controller.state.ship.fitted, engine: { type: 'drive', grade: 1 } }
    };
    const restored = createGameController({ saved: roundTrip(controller)! });
    expect(restored.getSnapshot().ship.stored).toEqual([{ type: 'railgun', grade: 2 }]);
    expect(restored.getSnapshot().ship.fitted.engine).toEqual({ type: 'drive', grade: 1 });
  });

  it('finishes a jump that was under way, on the galaxy map', () => {
    const controller = createGameController({ seed: 1 });
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    const restored = createGameController({ saved: roundTrip(controller)! });
    expect(restored.getSnapshot().jumpingTo).toBe(option.system.name);
    runFor(restored, JUMP_SECONDS + 0.1);
    expect(restored.getSnapshot()).toMatchObject({
      view: 'galaxy',
      jumpingTo: null,
      system: { id: option.system.id }
    });
  });

  it('throws when the save names a system or planet its galaxy lacks', () => {
    const saved = createGameController({ seed: 1 }).save();
    expect(() => createGameController({ saved: { ...saved, systemId: 'nowhere' } })).toThrow();
    expect(() => createGameController({ saved: { ...saved, visited: ['s0_0_b9999'] } })).toThrow();
    expect(() =>
      createGameController({
        saved: { ...saved, mode: { kind: 'orbiting', planetId: 'x', phase: 0 } }
      })
    ).toThrow();
  });
});

describe('save migrations', () => {
  it('upgrades a version 16 save instead of discarding it', () => {
    const saved = createGameController({ seed: 5 }).save() as Record<string, unknown>;
    delete saved.reputation;
    delete saved.battle;
    const ship = saved.ship as Record<string, unknown>;
    ship.parts = { engine: 2, hull: 1, cargo: 0, containment: 0, sensors: 1 };
    delete ship.fitted;
    delete ship.stored;
    const career = saved.career as { stats: Record<string, number> };
    delete career.stats.victories;
    const migrated = parseSave(JSON.stringify({ ...saved, saveVersion: 16 }));
    expect(migrated).toMatchObject({ saveVersion: SAVE_VERSION, reputation: {}, battle: null });
    expect(migrated?.ship.fitted).toMatchObject({
      engine: { type: 'drive', grade: 2 },
      armour: { type: 'plating', grade: 1 },
      weapon1: { type: 'laser', grade: 0 }
    });
  });

  it('keeps a version 27 game, with no traffic, infamy or letters until the next arrival', () => {
    const saved = createGameController({ seed: 5 }).save() as Record<string, unknown>;
    delete saved.traffic;
    delete saved.infamy;
    delete saved.marques;
    const career = saved.career as { stats: Record<string, number> };
    delete career.stats.raids;
    delete career.stats.plunder;
    delete career.stats.privateering;
    delete career.stats.extortions;
    const migrated = parseSave(JSON.stringify({ ...saved, saveVersion: 27 }));
    expect(migrated).toMatchObject({
      saveVersion: SAVE_VERSION,
      traffic: [],
      infamy: 0,
      marques: [],
      career: { stats: { raids: 0, plunder: 0 } }
    });
  });

  it('puts the merchant ships of a version 28 game on orbits, keeping each one', () => {
    const controller = createGameController({ seed: 1 });
    const saved = controller.save() as Record<string, unknown>;
    const traffic = saved.traffic as Record<string, unknown>[];
    expect(traffic.length).toBeGreaterThan(0);
    for (const vessel of traffic) {
      delete vessel.orbit;
      vessel.lane = { angle: 1.5, bend: -0.8, period: 90, phase: 0.4 };
    }
    const migrated = parseSave(JSON.stringify({ ...saved, saveVersion: 28 }));
    expect(migrated?.saveVersion).toBe(SAVE_VERSION);
    expect(migrated?.traffic.map((v) => v.id)).toEqual(controller.state.traffic.map((v) => v.id));
    for (const vessel of migrated!.traffic) {
      expect(vessel).not.toHaveProperty('lane');
      expect(vessel.orbit).toMatchObject({ phase: 1.5, speed: -0.75 });
    }
    const offsets = migrated!.traffic.map((v) => v.orbit.offset);
    expect(new Set(offsets).size).toBe(offsets.length);
  });

  it('gives a version 29 game shipyards with nothing bought yet', () => {
    const saved = createGameController({ seed: 1 }).save() as Record<string, unknown>;
    delete saved.soldOut;
    const migrated = parseSave(JSON.stringify({ ...saved, saveVersion: 29 }));
    expect(migrated).toMatchObject({ saveVersion: SAVE_VERSION, soldOut: {} });
  });

  it('turns the parts of a version 25 ship into modules', () => {
    const saved = createGameController({ seed: 5 }).save() as Record<string, unknown>;
    const ship = saved.ship as Record<string, unknown>;
    ship.parts = { engine: 1, hull: 0, cargo: 2, containment: 3, sensors: 0, weapons: 3 };
    delete ship.fitted;
    delete ship.stored;
    const migrated = parseSave(
      JSON.stringify({ ...saved, saveVersion: 25, soldParts: ['p:engine'] })
    );
    expect(migrated?.ship.fitted).toEqual({
      engine: { type: 'drive', grade: 1 },
      armour: { type: 'plating', grade: 0 },
      cargo: { type: 'hold', grade: 2 },
      containment: { type: 'tank', grade: 3 },
      sensors: { type: 'scanner', grade: 0 },
      weapon1: { type: 'laser', grade: 3 }
    });
    expect(migrated?.ship.stored).toEqual([]);
    expect(migrated && 'soldParts' in migrated).toBe(false);
  });

  it('drops experience, the streak, booms and nav-data caches from a version 22 save', () => {
    const saved = createGameController({ seed: 5 }).save() as Record<string, unknown>;
    const old = {
      ...saved,
      saveVersion: 22,
      career: { ...(saved.career as object), xp: 300 },
      streak: { count: 2, heat: 3, lastSystemId: null },
      booms: [],
      caches: [{ planetId: 'p', kind: 'data', xp: 40 }]
    };
    const migrated = parseSave(JSON.stringify(old));
    expect(migrated).not.toBeNull();
    expect(migrated).not.toHaveProperty('streak');
    expect(migrated).not.toHaveProperty('booms');
    expect(migrated?.career).not.toHaveProperty('xp');
    expect(migrated?.caches).toEqual([]);
  });
});
