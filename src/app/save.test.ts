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
    const parts: Partial<typeof saved.ship.parts> = { ...saved.ship.parts };
    delete parts.engine;
    expect(parseSave(JSON.stringify({ ...saved, ship: { ...saved.ship, parts } }))).toBeNull();
    const overGraded = { ...saved.ship.parts, engine: 6 };
    expect(
      parseSave(JSON.stringify({ ...saved, ship: { ...saved.ship, parts: overGraded } }))
    ).toBeNull();
    expect(parseSave(JSON.stringify({ ...saved, soldParts: [3] }))).toBeNull();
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

  it('remembers which shipyard parts were sold, so they never return', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const offer = controller.getSnapshot().services!.shipyard!.parts[0]!;
    controller.buyPart(offer.slot);
    const restored = createGameController({ saved: roundTrip(controller)! });
    const parts = restored.getSnapshot().services!.shipyard!.parts;
    expect(parts.some((p) => p.slot === offer.slot)).toBe(false);
    expect(restored.getSnapshot().ship.parts[offer.slot]).toBe(offer.grade);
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
    const ship = saved.ship as { parts: Record<string, number> };
    delete ship.parts.weapons;
    const career = saved.career as { stats: Record<string, number> };
    delete career.stats.victories;
    const migrated = parseSave(JSON.stringify({ ...saved, saveVersion: 16 }));
    expect(migrated).toMatchObject({ saveVersion: SAVE_VERSION, reputation: {}, battle: null });
    expect(migrated?.ship.parts.weapons).toBe(0);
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
