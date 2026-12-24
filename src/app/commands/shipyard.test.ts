import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';

describe('shipyard modules', () => {
  it('sells modules fitted or stored, paid for, one of each', () => {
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
    expect(after.services!.shipyard!.modules.map((o) => o.name)).toEqual(
      offers.filter((_, i) => i !== index).map((o) => o.name)
    );
    expect(after.fx.at(-1)).toMatchObject({ kind: 'module', change: 'fitted' });

    // Another goes to the hold, and sells back for half.
    const spare = after.services!.shipyard!.modules[0]!;
    controller.buyModule(0, false);
    expect(controller.state.ship.stored).toEqual([spare.module]);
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

describe('standing from purchases', () => {
  it('earns half what a gift of the same price would, so flipping modules is no cheaper', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.reputation = { r0_0: 40 };
    controller.state.ship = { ...controller.state.ship, credits: 50_000 };
    controller.dock();
    const gift = controller.getSnapshot().embassy!.gift;
    const offer = controller.getSnapshot().services!.shipyard!.modules[0]!;
    controller.buyModule(0, false);
    const gained = controller.state.reputation.r0_0! - 40;
    const perCredit = gained / offer.price;
    expect(perCredit).toBeLessThanOrEqual(gift.gain / gift.cost / 2 + 1e-9);
  });
});
