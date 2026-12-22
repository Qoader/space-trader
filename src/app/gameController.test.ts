import { anomalyAt } from '../domain/travel/anomalies';
import { describe, expect, it } from 'vitest';
import { createGameController } from './gameController';
import { findSystem, generateGalaxy, startingPlanet, systemsNear } from '../domain/world/galaxy';
import { makeFoe, startBattle } from '../domain/travel/combat';
import { createRandom } from '../core/random';
import { fogVersion } from '../domain/travel/exploration';
import { shipStats } from '../domain/ship/ship';
import { distance } from '../core/vector';
import { currentSystem, saleBonusFor } from './state';
import {
  ERA_JUMPS,
  findFaction,
  firstContactReward,
  isIndependent,
  neighbours,
  newsOfEra
} from '../domain/politics/factions';
import { territoryOf } from '../domain/politics/territory';
import { ORBIT_GAP, planetPosition } from '../domain/world/bodies';
import { outermostPlanet, systemBodies } from '../domain/world/system';
import { JUMP_SECONDS } from '../domain/travel/navigation';
import { GAS_COLOURS, type ResourceId } from '../domain/economy/resources';

const runFor = (controller: ReturnType<typeof createGameController>, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) controller.tick(1 / 30);
};

/** Tier 1 of the colour the current system produces: every civilization there sells it. */
const producedGas = (controller: ReturnType<typeof createGameController>): ResourceId => {
  const { economy } = controller.getSnapshot().system;
  return `${GAS_COLOURS.find((c) => economy.demand[c] === 'produces')!}1`;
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
    expect(controller.getSnapshot().selectedJump?.system.id).toBe(option.system.id);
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

describe('shipyard modules', () => {
  it('sells modules without limit: fitted or stored, paid for, and still on sale', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const before = controller.getSnapshot();
    const offers = before.services!.shipyard!.modules;
    expect(offers.length).toBeGreaterThan(0);
    const index = offers.findIndex((o) => o.fitSlot !== null);
    const offer = offers[index]!;
    controller.state.ship = { ...controller.state.ship, credits: 50_000 };
    controller.buyModule(index, true);
    const after = controller.getSnapshot();
    expect(after.message).toBeNull();
    expect(after.ship.fitted[offer.fitSlot!]).toEqual(offer.module);
    expect(after.ship.credits).toBe(50_000 - offer.price);
    expect(after.services!.shipyard!.modules.map((o) => o.name)).toEqual(offers.map((o) => o.name));
    expect(after.fx.at(-1)).toMatchObject({ kind: 'module', change: 'fitted' });

    // The same again goes to the hold, and sells back for half.
    controller.buyModule(index, false);
    expect(controller.state.ship.stored).toEqual([offer.module]);
    const credits = controller.state.ship.credits;
    controller.sellModule(0);
    expect(controller.state.ship.stored).toEqual([]);
    expect(controller.state.ship.credits).toBeGreaterThan(credits);
  });

  it('fits and stores modules anywhere, but not in a fight', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.ship = {
      ...controller.state.ship,
      stored: [{ type: 'railgun', grade: 2 }]
    };
    controller.fitModule(0, 'weapon1');
    expect(controller.state.ship.fitted.weapon1).toEqual({ type: 'railgun', grade: 2 });
    // The stock blaster it replaced is scrapped.
    expect(controller.state.ship.stored).toEqual([]);
    controller.unfitModule('weapon1');
    expect(controller.state.ship.fitted.weapon1).toBeUndefined();
    expect(controller.state.ship.stored).toEqual([{ type: 'railgun', grade: 2 }]);
    controller.fitModule(0, 'engine');
    expect(controller.getSnapshot().message).toMatch(/does not fit/);
    controller.state.encounter = { kind: 'pirates', demand: 50, bounty: 120, escape: 0.5 };
    controller.resolveEncounter('refuse');
    controller.fitModule(0, 'weapon1');
    expect(controller.state.ship.fitted.weapon1).toBeUndefined();
    controller.jettison(0);
    expect(controller.state.ship.stored).toEqual([]);
  });

  it('scans the foe an encounter would bring, and fights that very ship', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.encounter = {
      kind: 'patrol',
      factionId: 'r0_0',
      factionName: 'Home',
      fine: 50
    };
    controller.dismissMessage();
    const scanned = controller.getSnapshot().encounterFoe!;
    expect(scanned.kind).toBe('patrol');
    controller.resolveEncounter('refuse');
    expect(controller.state.battle!.foe).toEqual(scanned);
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
    expect(controller.getSnapshot().selectedScanned).toBe(true);
    controller.selectSystem(far!.id);
    expect(controller.getSnapshot().selectedJump?.system.id).toBe(far!.id);
    expect(controller.getSnapshot().selectedScanned).toBe(false);
  });
});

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
    // The goal's reward is paid on top of the sale.
    expect(ship.credits).toBeGreaterThan(credits + career.stats.profit);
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

describe('encounters', () => {
  it('blocks docking until the encounter is resolved, then celebrates the outcome', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.encounter = { kind: 'beacon', reward: 100, risk: 0 };
    controller.dock();
    expect(controller.getSnapshot().docked).toBe(false);
    const credits = controller.state.ship.credits;
    controller.resolveEncounter('accept');
    const snapshot = controller.getSnapshot();
    expect(snapshot.encounter).toBeNull();
    expect(snapshot.ship.credits).toBe(credits + 100);
    expect(snapshot.fx.at(-1)).toMatchObject({ kind: 'notice', tone: 'good' });
    controller.dock();
    expect(controller.getSnapshot().docked).toBe(true);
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
    const prices = controller.getSnapshot().selectedPrices!;
    expect(prices).toHaveLength(3);
    expect(prices[0]!.sell).toBeGreaterThanOrEqual(prices[2]!.sell);
    controller.state.ship = { ...controller.state.ship, cargo: { [gas]: 1 } };
    controller.selectSystem(null);
    expect(controller.getSnapshot().bestKnown[gas]?.systemName).toBe(
      findSystem(controller.state.galaxy, home).name
    );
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
    const route = controller.getSnapshot().selectedRoute!;
    expect(route.hops).toBeGreaterThanOrEqual(3);
    controller.jumpTo(route.next.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    controller.state.encounter = null;
    const snapshot = controller.getSnapshot();
    expect(snapshot.system.id).toBe(route.next.id);
    expect(snapshot.selectedJump?.system.id).toBe(far.id);
    expect(snapshot.selectedRoute!.hops).toBe(route.hops - 1);
  });
});

describe('investments', () => {
  it('sells stakes only to allies', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const stake = controller.getSnapshot().stake!;
    expect(stake.locked).toMatch(/only to its allies/);
    const credits = controller.state.ship.credits;
    controller.invest();
    expect(controller.state.ship.credits).toBe(credits);
    expect(controller.state.holdings).toHaveLength(0);
  });

  it('loses every stake a faction sold once it turns hostile', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.reputation = { r0_0: 90 };
    controller.state.ship = { ...controller.state.ship, credits: 5000 };
    controller.dock();
    controller.invest();
    expect(controller.state.holdings).toHaveLength(1);
    expect(controller.state.holdings[0]!.factionId).toBe('r0_0');
    // Down one of its patrols while already wary: the standing falls past hostile.
    controller.undock();
    controller.state.reputation = { r0_0: -25 };
    controller.state.fx = [];
    const foe = makeFoe(createRandom(1), 'patrol', 0, 'ironclad', 'Test patrol');
    controller.state.battle = startBattle(
      controller.state.ship,
      { ...foe, hull: 1, fitted: { ...foe.fitted, shield1: undefined } },
      {
        bounty: 10,
        escape: 0,
        factionId: 'r0_0'
      }
    );
    for (let i = 0; i < 30 && !controller.state.battle?.outcome; i++)
      controller.battleAction('fire');
    expect(controller.state.battle?.outcome).toBe('won');
    expect(controller.state.reputation.r0_0).toBeLessThan(-30);
    expect(controller.state.holdings).toHaveLength(0);
    expect(controller.state.fx.some((e) => e.kind === 'seized')).toBe(true);
  });

  it('buys a stake at the producing start planet, which pays a dividend on each jump', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.reputation = { r0_0: 90 };
    controller.dock();
    const stake = controller.getSnapshot().stake!;
    expect(stake.level).toBe(0);
    expect(stake.locked).toBeNull();
    const credits = controller.state.ship.credits;
    controller.invest();
    const snapshot = controller.getSnapshot();
    expect(snapshot.ship.credits).toBe(credits - stake.cost!);
    expect(snapshot.stake!.level).toBe(1);
    expect(snapshot.income).toBe(stake.next);

    controller.undock();
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    const before = controller.state.ship.credits;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(controller.state.ship.credits).toBeGreaterThanOrEqual(before + stake.next);
    expect(controller.getSnapshot().fx.some((e) => e.kind === 'dividend')).toBe(true);
  });
});

describe('anomalies', () => {
  it('claims an anomaly on the first visit to its system', () => {
    // Search seeds for a start whose neighbourhood in range holds an anomaly.
    for (let seed = 1; seed < 40; seed++) {
      const controller = createGameController({ seed });
      controller.showGalaxy();
      const target = controller
        .getSnapshot()
        .jumps.find((j) => j.inRange && anomalyAt(seed, j.system));
      if (!target) continue;
      const anomaly = anomalyAt(seed, target.system)!;
      controller.selectSystem(target.system.id);
      expect(controller.getSnapshot().selectedAnomaly).toBe(true);
      const before = controller.state.ship.credits;
      controller.jumpTo(target.system.id);
      runFor(controller, JUMP_SECONDS + 0.1);
      expect(controller.state.ship.credits).toBeGreaterThanOrEqual(before + anomaly.credits);
      expect(controller.state.career.stats.anomalies).toBe(1);
      expect(controller.getSnapshot().fx.some((e) => e.kind === 'anomaly')).toBe(true);
      return;
    }
    throw new Error('no anomaly in range of any start');
  });
});

describe('factions in play', () => {
  const importedGas = (controller: ReturnType<typeof createGameController>): ResourceId => {
    const { economy } = controller.getSnapshot().system;
    return `${GAS_COLOURS.find((c) => economy.demand[c] !== 'produces')!}1`;
  };

  it('starts friendly-ish with the home faction and raises standing on profitable sales', () => {
    const controller = createGameController({ seed: 1 });
    const home = controller.getSnapshot().faction!;
    expect(home.reputation).toBe(10);
    const gas = importedGas(controller);
    controller.state.ship = { ...controller.state.ship, cargo: { [gas]: 4 }, paid: { [gas]: 1 } };
    controller.dock();
    controller.sell(gas, 4);
    expect(controller.getSnapshot().faction!.reputation).toBeGreaterThan(10);
    expect(controller.state.fx.at(-1)).toBeDefined();
  });

  it('bans docking at a hostile faction until the amnesty fee is paid', () => {
    const controller = createGameController({ seed: 1 });
    const id = controller.getSnapshot().faction!.id;
    controller.state.reputation = { [id]: -60 };
    controller.state.ship = { ...controller.state.ship, credits: 5000 };
    controller.dock();
    expect(controller.getSnapshot().docked).toBe(false);
    const fee = controller.getSnapshot().faction!.amnesty!;
    expect(fee).toBeGreaterThan(0);
    controller.payAmnesty();
    expect(controller.getSnapshot().ship.credits).toBe(5000 - fee);
    expect(controller.getSnapshot().faction!.amnesty).toBeNull();
    controller.dock();
    expect(controller.getSnapshot().docked).toBe(true);
  });

  it('pays better at higher standing', () => {
    const quote = (rep: number) => {
      const controller = createGameController({ seed: 1 });
      const gas = importedGas(controller);
      controller.state.reputation = { [controller.getSnapshot().faction!.id]: rep };
      controller.state.ship = { ...controller.state.ship, cargo: { [gas]: 1 }, paid: { [gas]: 1 } };
      controller.dock();
      return controller.getSnapshot().quotes.find((q) => q.resource === gas)!.sell!;
    };
    expect(quote(90)).toBeGreaterThan(quote(0));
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
    expect(controller.getSnapshot().selectedContact).toMatchObject({
      credits: firstContactReward(option.system.tier)
    });
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    const contact = controller.state.fx.find((e) => e.kind === 'contact');
    expect(contact).toMatchObject({ credits: firstContactReward(option.system.tier) });
    expect(controller.state.contacts.has('r0_0')).toBe(true);
  });
});

describe('political eras', () => {
  it('tells of new wars and pacts among known powers when an era begins', () => {
    const controller = createGameController({ seed: 3 });
    const galaxy = controller.state.galaxy;
    const home = findFaction(galaxy, 'r0_0');
    // Know the home power's neighbours, and find an era whose start changes something.
    controller.state.contacts = new Set([
      'r0_0',
      ...neighbours(galaxy, home).map((n) => n.faction.id)
    ]);
    let era = 1;
    while (newsOfEra(galaxy, [home], era).length === 0) era++;
    controller.state.jumps = era * ERA_JUMPS - 1;
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(controller.state.fx.some((e) => e.kind === 'diplomacy')).toBe(true);
    expect(controller.getSnapshot().news.era).toBe(era);
    expect(controller.getSnapshot().news.items.length).toBeGreaterThan(0);
  });
});

describe('embassy', () => {
  it('sells gifts that raise the standing, dearer the warmer it is', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.ship = { ...controller.state.ship, credits: 100_000 };
    controller.dock();
    const embassy = controller.getSnapshot().embassy!;
    expect(embassy.faction.id).toBe('r0_0');
    const before = controller.state.reputation.r0_0!;
    controller.sendGift();
    expect(controller.state.reputation.r0_0).toBe(before + embassy.gift.gain);
    expect(controller.state.ship.credits).toBe(100_000 - embassy.gift.cost);
    expect(controller.getSnapshot().embassy!.gift.cost).toBeGreaterThan(embassy.gift.cost);
    expect(controller.state.fx.some((e) => e.kind === 'gift')).toBe(true);
  });
});

describe('border skirmishes in play', () => {
  it('fights the enemy raider for the ally, whose standing rises', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.reputation = { r0_0: 10 };
    controller.state.encounter = {
      kind: 'skirmish',
      allyId: 'r0_0',
      allyName: 'Home',
      enemyId: 'r1_1',
      enemyName: 'Raiders',
      reward: 300
    };
    controller.resolveEncounter('accept');
    expect(controller.state.encounter).toBeNull();
    const battle = controller.state.battle!;
    expect(battle).toMatchObject({ allyId: 'r0_0', factionId: 'r1_1', bounty: 300 });
    controller.state.battle = {
      ...battle,
      foe: { ...battle.foe, hull: 1 },
      them: { ...battle.them, shield: 0 }
    };
    for (let i = 0; i < 30 && !controller.state.battle?.outcome; i++)
      controller.battleAction('fire');
    expect(controller.state.battle?.outcome).toBe('won');
    expect(controller.state.reputation.r0_0).toBeGreaterThan(10);
    expect(controller.state.reputation.r1_1).toBeLessThan(0);
  });

  it('lets the captain slip away for nothing', () => {
    const controller = createGameController({ seed: 1 });
    const credits = controller.state.ship.credits;
    controller.state.encounter = {
      kind: 'skirmish',
      allyId: 'r0_0',
      allyName: 'Home',
      enemyId: 'r1_1',
      enemyName: 'Raiders',
      reward: 300
    };
    controller.resolveEncounter('refuse');
    expect(controller.state.encounter).toBeNull();
    expect(controller.state.battle).toBeNull();
    expect(controller.state.ship.credits).toBe(credits);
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

describe('battles in play', () => {
  it('turns refusing pirates into a battle that blocks travel until dismissed', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.encounter = { kind: 'pirates', demand: 50, bounty: 120, escape: 0.5 };
    controller.resolveEncounter('refuse');
    expect(controller.state.encounter).toBeNull();
    expect(controller.getSnapshot().battle).not.toBeNull();
    controller.dock();
    expect(controller.getSnapshot().docked).toBe(false);
    // Give the ship overwhelming firepower: the fight ends in a few rounds.
    controller.state.ship = {
      ...controller.state.ship,
      fitted: {
        ...controller.state.ship.fitted,
        weapon1: { type: 'railgun', grade: 5 },
        armour: { type: 'plating', grade: 5 }
      },
      hull: 350
    };
    const credits = controller.state.ship.credits;
    for (let i = 0; i < 30 && !controller.state.battle?.outcome; i++)
      controller.battleAction('fire');
    const outcome = controller.state.battle?.outcome;
    expect(['won', 'routed']).toContain(outcome);
    expect(controller.state.ship.credits).toBeGreaterThan(credits);
    expect(controller.state.career.stats.victories).toBe(1);
    controller.closeBattle();
    expect(controller.state.battle).toBeNull();
  });
});

describe('crew in play', () => {
  it('hires a recruit at a cantina, pays wages each jump and trains on the job', () => {
    // Find a seed whose start settlement has a recruit on the first visit.
    for (let seed = 1; seed < 80; seed++) {
      const controller = createGameController({ seed, speedMultiplier: 20 });
      controller.dock();
      const recruit = controller.getSnapshot().recruits[0];
      if (!recruit) continue;
      controller.state.ship = { ...controller.state.ship, credits: 100_000 };
      controller.hire(recruit.id);
      expect(controller.getSnapshot().crew).toHaveLength(1);
      expect(controller.getSnapshot().ship.credits).toBe(100_000 - recruit.fee);
      expect(controller.getSnapshot().recruits).toHaveLength(0);
      controller.undock();
      controller.showGalaxy();
      const target = controller.getSnapshot().jumps[0]!;
      const before = controller.state.ship.credits;
      controller.jumpTo(target.system.id);
      runFor(controller, JUMP_SECONDS + 0.5);
      const wages = controller.getSnapshot().wages;
      expect(wages).toBeGreaterThan(0);
      expect(controller.state.ship.credits).toBeLessThanOrEqual(before - wages + 10_000);
      return;
    }
    throw new Error('No recruits found');
  });

  it('lets an unpaid crew member walk off', () => {
    const controller = createGameController({ seed: 1, speedMultiplier: 20 });
    controller.state.crew = [
      { id: 'x', name: 'Oren Marr', role: 'gunner', level: 5, xp: 0, hue: 10 }
    ];
    controller.state.ship = { ...controller.state.ship, credits: 0 };
    controller.showGalaxy();
    controller.jumpTo(controller.getSnapshot().jumps[0]!.system.id);
    runFor(controller, JUMP_SECONDS + 0.5);
    expect(controller.state.crew).toHaveLength(0);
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

describe('bounties in play', () => {
  it('brings the wanted captain out on arrival and pays the bounty for a win', () => {
    const controller = createGameController({ seed: 1, speedMultiplier: 20 });
    controller.showGalaxy();
    const target = controller.getSnapshot().jumps[0]!.system;
    controller.state.bounties = [
      {
        id: 'b1',
        target: 'Kaz the Ghost',
        systemId: target.id,
        systemName: target.name,
        reward: 900,
        factionId: controller.getSnapshot().faction!.id,
        factionName: 'Test',
        deadline: 10,
        menace: 1.3
      }
    ];
    controller.jumpTo(target.id);
    runFor(controller, JUMP_SECONDS + 0.5);
    expect(controller.state.encounter?.kind).toBe('wanted');
    controller.resolveEncounter('accept');
    expect(controller.state.battle?.bountyId).toBe('b1');
    controller.state.ship = {
      ...controller.state.ship,
      fitted: {
        ...controller.state.ship.fitted,
        weapon1: { type: 'railgun', grade: 5 },
        armour: { type: 'plating', grade: 5 }
      },
      hull: 350
    };
    const credits = controller.state.ship.credits;
    for (let i = 0; i < 40 && !controller.state.battle?.outcome; i++)
      controller.battleAction('fire');
    expect(controller.state.battle?.outcome).toBe('won');
    expect(controller.state.ship.credits).toBeGreaterThanOrEqual(credits + 900);
    expect(controller.state.bounties).toHaveLength(0);
    expect(controller.state.career.stats.bounties).toBe(1);
  });
});
