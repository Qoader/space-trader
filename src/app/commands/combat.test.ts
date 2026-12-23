import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';
import { JUMP_SECONDS } from '../../domain/travel/navigation';
import { runFor } from './testing';

describe('patrol fines', () => {
  const meetPatrol = (credits: number) => {
    const controller = createGameController({ seed: 1 });
    controller.state.reputation = { r0_0: -20 };
    controller.state.ship = { ...controller.state.ship, credits, cargo: {}, paid: {} };
    controller.state.encounter = {
      kind: 'patrol',
      factionId: 'r0_0',
      factionName: 'Home',
      fine: 200
    };
    controller.resolveEncounter('accept');
    return controller.state;
  };

  it('logs compliance for a fine paid in full', () => {
    const state = meetPatrol(1000);
    expect(state.ship.credits).toBe(800);
    expect(state.reputation.r0_0).toBe(-14);
  });

  it('earns no favour for surrendering empty pockets', () => {
    const state = meetPatrol(50);
    expect(state.ship.credits).toBe(0);
    expect(state.encounter).toBeNull();
    expect(state.reputation.r0_0).toBe(-20);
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

describe('wrecks outside battle', () => {
  it('queues a wreck when a storm breaks the hull, though the tow leaves it higher', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.ship = { ...controller.state.ship, hull: 1 };
    controller.state.encounter = { kind: 'storm', damage: 30 };
    controller.state.fx = [];
    controller.resolveEncounter('accept');
    expect(controller.state.ship.hull).toBeGreaterThan(1);
    expect(controller.state.fx.some((e) => e.kind === 'wrecked')).toBe(true);
  });

  it('queues no wreck for a storm the hull rides out', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.encounter = { kind: 'storm', damage: 10 };
    controller.state.fx = [];
    controller.resolveEncounter('accept');
    expect(controller.state.fx.some((e) => e.kind === 'wrecked')).toBe(false);
  });
});
