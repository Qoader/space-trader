import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';
import { currentSystem } from '../state';
import { firstContactReward } from '../../domain/politics/factions';
import { territoryOf } from '../../domain/politics/territory';
import { systemBodies } from '../../domain/world/system';
import { JUMP_SECONDS } from '../../domain/travel/navigation';
import { runFor, producedGas } from './testing';

describe('career', () => {
  it('counts a new system and charts it', () => {
    const controller = createGameController({ seed: 1 });
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    const { career, fx } = controller.getSnapshot();
    expect(career.stats.visited).toBe(2);
    expect(career.stats.farthest).toBeGreaterThan(0);
    expect(fx.find((e) => e.kind === 'discovery')).toMatchObject({
      systemName: option.system.name
    });
  });

  it('turns a sale’s profit into career progress, completing the first trade goal', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const gas = producedGas(controller);
    // Gas bought cheaply elsewhere: sold here it pays well above its cost.
    controller.state.ship = { ...controller.state.ship, cargo: { [gas]: 60 }, paid: { [gas]: 1 } };
    const credits = controller.state.ship.credits;
    controller.sell(gas, 60);
    const { career, fx, ship } = controller.getSnapshot();
    expect(career.stats.profit).toBeGreaterThanOrEqual(150);
    expect(career.stats.sales).toBe(1);
    expect(career.goals.find((g) => g.track === 'trade')!.level).toBeGreaterThan(0);
    expect(fx.some((e) => e.kind === 'sale' && e.profit > 0)).toBe(true);
    expect(fx.some((e) => e.kind === 'goal')).toBe(true);
    // Goals pay nothing: the credits are the sale's alone (60 units bought at 1 cr each).
    expect(ship.credits).toBe(credits + career.stats.profit + 60);
  });

  it('awards achievements once', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const gas = producedGas(controller);
    controller.state.ship = { ...controller.state.ship, cargo: { [gas]: 60 }, paid: { [gas]: 1 } };
    controller.sell(gas, 30);
    controller.sell(gas, 30);
    const snapshot = controller.getSnapshot();
    expect(snapshot.achievements.find((a) => a.id === 'first-profit')!.done).toBe(true);
    const medals = snapshot.fx.filter(
      (e) => e.kind === 'achievement' && e.name === 'Open for business'
    );
    expect(medals).toHaveLength(1);
  });
});

describe('salvage caches', () => {
  it('collects a cache by flying to its body', () => {
    const controller = createGameController({ seed: 1, speedMultiplier: 10 });
    const { state } = controller;
    const here = state.mode.kind === 'orbiting' ? state.mode.planetId : '';
    const target = systemBodies(currentSystem(state)).find((b) => b.id !== here)!;
    state.caches = [{ planetId: target.id, kind: 'credits', amount: 70 }];
    const credits = state.ship.credits;
    controller.flyToPlanet(target.id);
    runFor(controller, 20);
    expect(state.caches).toHaveLength(0);
    expect(state.ship.credits).toBe(credits + 70);
    expect(controller.getSnapshot().fx.some((e) => e.kind === 'cache')).toBe(true);
  });

  it('scatters caches on the first visit only, and keeps those left behind', () => {
    const controller = createGameController({ seed: 1 });
    const { state } = controller;
    const home = currentSystem(state).id;
    const left = [{ planetId: `${home}-p0-left`, kind: 'credits' as const, amount: 70 }];
    state.caches = left;
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    const there = state.caches.filter((c) => c.planetId.startsWith(`${option.system.id}-`));
    expect(state.caches).toEqual([...left, ...there]);
    expect(controller.getSnapshot().caches).toEqual(there);
    controller.jumpTo(home);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(state.caches).toEqual([...left, ...there]);
    expect(controller.getSnapshot().caches).toEqual(left);
  });
});

describe('first contact', () => {
  it('pays once, the first time the ship enters a power’s territory', () => {
    const controller = createGameController({ seed: 1 });
    expect(controller.state.contacts.has('r0_0')).toBe(true);
    controller.state.contacts = new Set();
    controller.showGalaxy();
    const option = controller
      .getSnapshot()
      .jumps.find(
        (j) => j.inRange && territoryOf(controller.state.galaxy, j.system)?.id === 'r0_0'
      )!;
    controller.selectSystem(option.system.id);
    expect(controller.getSnapshot().selection?.contact).toMatchObject({
      credits: firstContactReward(option.system.tier)
    });
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    const contact = controller.state.fx.find((e) => e.kind === 'contact');
    expect(contact).toMatchObject({ credits: firstContactReward(option.system.tier) });
    expect(controller.state.contacts.has('r0_0')).toBe(true);
  });
});
