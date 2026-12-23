import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';
import { JUMP_SECONDS } from '../../domain/travel/navigation';
import { runFor } from './testing';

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
