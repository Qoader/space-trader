import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';
import { findSystem, systemsNear } from '../../domain/world/galaxy';
import { currentSystem } from '../state';
import { saleBonusFor } from '../local';
import { isIndependent } from '../../domain/politics/factions';
import { outermostPlanet, systemBodies } from '../../domain/world/system';
import { JUMP_SECONDS } from '../../domain/travel/navigation';
import { GAS_COLOURS, type ResourceId } from '../../domain/economy/resources';
import { runFor, producedGas } from './testing';

describe('refineries', () => {
  /** A game whose start system has a refinery, and the body it stands on. */
  const withRefinery = () => {
    for (let seed = 1; ; seed++) {
      const controller = createGameController({ seed, speedMultiplier: 10 });
      const refinery = systemBodies(currentSystem(controller.state)).find((b) => b.refinery);
      if (refinery) return { controller, body: refinery };
    }
  };

  it('can be docked at, sell the produced gas cheaper, and buy nothing', () => {
    const { controller, body } = withRefinery();
    const gas = producedGas(controller);
    controller.dock();
    const settlementPrice = controller.getSnapshot().quotes.find((q) => q.resource === gas)!.buy!;
    controller.buy(gas, 1);
    controller.undock();

    controller.flyToPlanet(body.id);
    runFor(controller, 5);
    controller.dock();
    const snapshot = controller.getSnapshot();
    expect(snapshot.market?.kind).toBe('refinery');
    expect(snapshot.services).toBeNull();
    expect(snapshot.quotes.every((q) => q.resource.startsWith(gas.slice(0, -1)))).toBe(true);
    const quote = snapshot.quotes.find((q) => q.resource === gas)!;
    expect(quote.buy).toBeLessThanOrEqual(settlementPrice);
    expect(quote.sell).toBeNull();
    controller.sell(gas, 1);
    expect(controller.getSnapshot().message).toBe('Refineries only sell.');
    controller.buy(gas, 1);
    expect(controller.getSnapshot().ship.cargo[gas]).toBe(2);
    expect(() => controller.repair()).toThrow();
  });
});

describe('contracts', () => {
  it('posts contracts on docking, takes one on, and pays it at a destination settlement', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const offer = controller.getSnapshot().offers[0]!;
    controller.acceptContract(offer.id);
    expect(controller.getSnapshot().contracts.map((c) => c.id)).toEqual([offer.id]);
    expect(controller.getSnapshot().offers.some((c) => c.id === offer.id)).toBe(false);

    // Put the ship at a settlement of the destination with the gas aboard.
    const { state } = controller;
    controller.undock();
    const to = findSystem(state.galaxy, offer.toSystemId);
    const settlement = systemBodies(to).find((b) => b.civilization)!;
    state.systemId = to.id;
    state.mode = { kind: 'orbiting', planetId: settlement.id, phase: 0 };
    state.stocks = { [settlement.id]: state.stocks[Object.keys(state.stocks)[0]!]! };
    state.ship = { ...state.ship, cargo: { [offer.resource]: offer.qty }, paid: {} };
    controller.dock();
    expect(controller.getSnapshot().contracts[0]!.deliverable).toBe(true);
    const credits = state.ship.credits;
    controller.deliverContract(offer.id);
    const snapshot = controller.getSnapshot();
    expect(snapshot.contracts).toHaveLength(0);
    expect(snapshot.career.stats.contracts).toBe(1);
    expect(snapshot.ship.credits).toBeGreaterThanOrEqual(credits + offer.reward);
    expect(snapshot.fx.some((e) => e.kind === 'contract')).toBe(true);
  });

  it('drops a contract that runs out of jumps', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const offer = controller.getSnapshot().offers[0]!;
    controller.acceptContract(offer.id);
    controller.state.jumps = offer.deadline;
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(controller.getSnapshot().contracts).toHaveLength(0);
    expect(controller.getSnapshot().fx.some((e) => e.kind === 'expired')).toBe(true);
  });
});

describe('fixed prices', () => {
  it('pays the same for an import however many profitable sales came before', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const { economy } = controller.getSnapshot().system;
    const gas: ResourceId = `${GAS_COLOURS.find((c) => economy.demand[c] !== 'produces')!}1`;
    controller.state.ship = { ...controller.state.ship, cargo: { [gas]: 10 }, paid: { [gas]: 1 } };
    controller.dismissMessage();
    const price = () => controller.getSnapshot().quotes.find((q) => q.resource === gas)!.sell!;
    const before = price();
    for (let i = 0; i < 5; i++) controller.sell(gas, 1);
    expect(price()).toBe(before);
  });
});

describe('trade intel', () => {
  it('learns a system’s prices by docking at a settlement there, and recalls them later', () => {
    const controller = createGameController({ seed: 1 });
    const home = controller.state.systemId;
    expect(controller.state.known.has(home)).toBe(false);
    controller.dock();
    expect(controller.state.known.has(home)).toBe(true);
    controller.undock();

    // Away from home, the map recalls what home pays, and gas aboard knows its best price there.
    const gas = producedGas(controller);
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    controller.selectSystem(home);
    const prices = controller.getSnapshot().selection!.prices!;
    expect(prices).toHaveLength(3);
    expect(prices[0]!.sell).toBeGreaterThanOrEqual(prices[2]!.sell);
    controller.state.ship = { ...controller.state.ship, cargo: { [gas]: 1 } };
    controller.selectSystem(null);
    expect(controller.getSnapshot().bestKnown[gas]?.systemName).toBe(
      findSystem(controller.state.galaxy, home).name
    );
  });
});

describe('lawless space', () => {
  it('pays a black-market premium at independent worlds and shows the danger in the HUD', () => {
    const controller = createGameController({ seed: 1 });
    expect(controller.getSnapshot().space.kind).toBe('territory');
    const before = saleBonusFor(controller.state);
    const independent = systemsNear(controller.state.galaxy, { x: 0, y: 0 }, 400).find((s) =>
      isIndependent(controller.state.galaxy, s)
    )!;
    expect(independent).toBeDefined();
    controller.state.systemId = independent.id;
    controller.state.mode = {
      kind: 'orbiting',
      planetId: outermostPlanet(independent).id,
      phase: 0
    };
    expect(saleBonusFor(controller.state)).toBeCloseTo(before + 0.2);
    controller.dismissMessage();
    const { space, faction } = controller.getSnapshot();
    expect(faction).toBeNull();
    expect(space.kind).toBe('independent');
    expect(space.piracy).toBeGreaterThan(0.3);
  });
});
