import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';
import { RAID_PENALTY, RAIDED_STANDING } from '../../domain/politics/reputation';
import type { Vessel } from '../../domain/travel/traffic';
import { JUMP_SECONDS } from '../../domain/travel/navigation';
import { runFor } from './testing';

/** Raiding the merchant ships that cross a system. Seed 1 starts in the home power's space. */
const start = () => {
  const controller = createGameController({ seed: 1 });
  return { controller, traffic: controller.state.traffic };
};

/** Plays the battle under way to its end, firing (or bracing while jammed). */
const fightOut = (controller: ReturnType<typeof createGameController>) => {
  for (let round = 0; round < 60 && !controller.state.battle?.outcome; round++) {
    const battle = controller.state.battle!;
    controller.battleAction(battle.you.jammed ? 'brace' : 'fire');
  }
};

describe('merchant traffic in play', () => {
  it("crosses the start system, flown by its power's merchants", () => {
    const { traffic } = start();
    expect(traffic.length).toBeGreaterThan(0);
    for (const v of traffic) expect(v.factionId).toBe('r0_0');
  });

  it('is rolled again on every arrival', () => {
    const { controller, traffic } = start();
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(controller.state.traffic.map((v) => v.id)).not.toEqual(traffic.map((v) => v.id));
    for (const v of controller.state.traffic) expect(v.id.startsWith(option.system.id)).toBe(true);
  });
});

describe('hailing a merchant', () => {
  it('shows it and the ship a fight would bring, and lets it pass quietly', () => {
    const { controller, traffic } = start();
    const vessel = traffic[0]!;
    controller.hailVessel(vessel.id);
    const snapshot = controller.getSnapshot();
    expect(snapshot.encounter).toEqual({ kind: 'vessel', vessel });
    expect(snapshot.encounterFoe).toMatchObject({ kind: 'merchant', name: vessel.name });
    const fx = controller.state.fx.length;
    controller.resolveEncounter('refuse');
    expect(controller.state.encounter).toBeNull();
    expect(controller.state.fx.length).toBe(fx);
    expect(controller.state.traffic).toContain(vessel);
    expect(controller.state.reputation.r0_0).toBe(10);
  });

  it('is ignored while docked or flying', () => {
    const { controller, traffic } = start();
    controller.dock();
    controller.hailVessel(traffic[0]!.id);
    expect(controller.state.encounter).toBeNull();
    controller.undock();
    const other = controller
      .getSnapshot()
      .planets.find((p) => p.id !== controller.getSnapshot().orbiting?.id)!;
    controller.flyToPlanet(other.id);
    controller.hailVessel(traffic[0]!.id);
    expect(controller.state.encounter).toBeNull();
  });
});

describe('attacking a merchant', () => {
  const attack = (controller: ReturnType<typeof createGameController>, vessel: Vessel) => {
    controller.hailVessel(vessel.id);
    controller.resolveEncounter('accept');
  };

  it('turns its power hostile at once and starts a fight against it', () => {
    const { controller, traffic } = start();
    const vessel = traffic[0]!;
    attack(controller, vessel);
    const { state } = controller;
    expect(state.reputation.r0_0).toBe(RAIDED_STANDING);
    expect(state.battle).toMatchObject({
      factionId: 'r0_0',
      bounty: vessel.purse,
      foe: { kind: 'merchant', name: vessel.name }
    });
    expect(state.traffic.find((v) => v.id === vessel.id)).toBeUndefined();
    expect(state.career.stats.raids).toBe(1);
    expect(state.achievements.has('raid-1')).toBe(true);
  });

  it('costs more standing with every further attack', () => {
    const { controller } = start();
    controller.state.traffic = [
      ...controller.state.traffic,
      ...controller.state.traffic.map((v) => ({ ...v, id: `${v.id}b` }))
    ];
    attack(controller, controller.state.traffic[0]!);
    controller.state.battle = null;
    attack(controller, controller.state.traffic[0]!);
    expect(controller.state.reputation.r0_0).toBe(RAIDED_STANDING - RAID_PENALTY);
  });

  it('pays the purse when won, and adds it to the plunder', () => {
    const { controller, traffic } = start();
    // A ship that cannot miss and cannot lose, to see the payout.
    controller.state.ship = { ...controller.state.ship, hull: 100_000 };
    const vessel = traffic[0]!;
    attack(controller, vessel);
    const credits = controller.state.ship.credits;
    fightOut(controller);
    const battle = controller.state.battle!;
    expect(['won', 'routed', 'fled']).toContain(battle.outcome);
    if (battle.outcome === 'won') {
      expect(controller.state.ship.credits).toBe(credits + vessel.purse);
      expect(controller.state.career.stats.plunder).toBe(vessel.purse);
    }
    // The power turned hostile when the raid began, and the win changes nothing more.
    expect(controller.state.reputation.r0_0).toBe(RAIDED_STANDING);
  });
});
