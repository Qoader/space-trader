import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';
import { makeFoe } from '../../domain/travel/foes';
import { startBattle } from '../../domain/travel/combat';
import { createRandom } from '../../core/random';
import { JUMP_SECONDS } from '../../domain/travel/navigation';
import { GAS_COLOURS, type ResourceId } from '../../domain/economy/resources';
import { runFor } from './testing';
import { dividend } from '../../domain/economy/investments';

describe('investments', () => {
  it('sells stakes only to allies', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const stake = controller.getSnapshot().stake!;
    expect(stake.locked).toBe('Allies only');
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
    controller.state.ship = { ...controller.state.ship, credits: 6000 };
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

describe('standing fades', () => {
  it('drifts toward neutral on every jump, and a stake pays with the standing', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.reputation = { r0_0: 47.5 };
    controller.state.ship = { ...controller.state.ship, credits: 0 };
    controller.state.holdings = [
      {
        planetId: 'p',
        factionId: 'r0_0',
        planetName: 'P',
        systemName: 'S',
        techLevel: 2,
        level: 5
      }
    ];
    controller.dismissMessage();
    const income = controller.getSnapshot().income;
    expect(income).toBe(Math.round(dividend(2, 5) / 2));
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(controller.state.reputation.r0_0).toBe(47.4);
    expect(controller.getSnapshot().income).toBeLessThan(income);

    controller.state.reputation = { r0_0: 15 };
    controller.dismissMessage();
    expect(controller.getSnapshot().income).toBe(0);
    expect(controller.getSnapshot().holdings[0]!.pays).toBe(0);
  });

  it("shows the embassy what its stakes pay at the captain's standing", () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    expect(controller.getSnapshot().embassy!.stakes).toBeNull();
    const factionId = controller.getSnapshot().embassy!.faction.id;
    controller.state.reputation = { [factionId]: 80 };
    controller.state.holdings = [
      { planetId: 'p', factionId, planetName: 'P', systemName: 'S', techLevel: 1, level: 2 }
    ];
    controller.dismissMessage();
    expect(controller.getSnapshot().embassy!.stakes).toEqual({
      count: 1,
      yield: 1,
      pays: dividend(1, 2)
    });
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
    controller.state.ship = { ...controller.state.ship, cargo: { [gas]: 20 }, paid: { [gas]: 1 } };
    controller.dock();
    controller.sell(gas, 20);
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
    expect(controller.state.fx).toContainEqual(
      expect.objectContaining({
        kind: 'favour',
        up: true,
        faction: expect.objectContaining({ id: 'r0_0' })
      })
    );
  });
});
