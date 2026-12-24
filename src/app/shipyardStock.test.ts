import { describe, expect, it } from 'vitest';
import { createGameController } from './gameController';

const offered = (controller: ReturnType<typeof createGameController>) =>
  controller.getSnapshot().services!.shipyard!.modules.map((m) => m.name);

describe('a shipyard’s stock', () => {
  it('sells one of each: a module bought leaves the list until the next visit', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.ship = { ...controller.state.ship, credits: 100_000 };
    controller.dock();
    const before = offered(controller);
    controller.buyModule(1, false);
    const after = offered(controller);
    expect(after).toEqual(before.filter((_, i) => i !== 1));
    controller.undock();
    controller.dock();
    expect(offered(controller)).toEqual(after);
  });

  it('restocks afresh after a jump', () => {
    const controller = createGameController({ seed: 1 });
    controller.dock();
    const first = offered(controller).join();
    const lists = new Set([first]);
    for (let jumps = 1; jumps < 6; jumps++) {
      controller.state.jumps = jumps;
      controller.dismissMessage();
      lists.add(offered(controller).join());
    }
    expect(lists.size).toBeGreaterThan(2);
  });
});
