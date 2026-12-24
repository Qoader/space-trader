import { describe, expect, it } from 'vitest';
import { createGameController } from './gameController';
import { encounterFoe, encounterGrades, vesselFoe, withHostileBounty } from './foes';
import { currentSystem } from './state';
import { VENGEFUL_BELOW } from '../domain/politics/reputation';
import type { Foe } from '../domain/travel/foes';
import type { Encounter } from '../domain/travel/encounters';

/** Seed 1 starts in the home power's (r0_0) space, a tier-0 region with its merchants about. */
const start = (reputation: number) => {
  const controller = createGameController({ seed: 1 });
  controller.state.reputation = { ...controller.state.reputation, r0_0: reputation };
  return controller;
};

const topGrade = (foe: Foe) => Math.max(...Object.values(foe.fitted).map((m) => m?.grade ?? 0));

const patrol: Encounter = { kind: 'patrol', factionId: 'r0_0', factionName: 'Home', fine: 100 };
const reprisal: Encounter = {
  kind: 'reprisal',
  factionId: 'r0_0',
  factionName: 'Home',
  bounty: 200,
  escape: 0.3
};

const foeAt = (reputation: number, encounter: Encounter) => {
  const controller = start(reputation);
  controller.state.encounter = encounter;
  return { state: controller.state, foe: encounterFoe(controller.state)! };
};

describe("a power's ships in its own space", () => {
  it('come heavier the more the power hates the captain', () => {
    const grades = [-20, -40, -70, -95].map((r) => topGrade(foeAt(r, patrol).foe));
    expect(grades).toEqual([...grades].sort((a, b) => a - b));
    expect(grades[3]! - grades[0]!).toBe(3);
    const hulls = [-20, -95].map((r) => foeAt(r, patrol).foe.maxHull);
    expect(hulls[1]!).toBeGreaterThan(hulls[0]!);
  });

  it('send hunters no lighter than before: a grade above the region at least', () => {
    const { state, foe } = foeAt(VENGEFUL_BELOW, reprisal);
    expect(topGrade(foe)).toBeGreaterThanOrEqual(currentSystem(state).tier + 2);
    expect(foe.fearless).toBe(true);
  });

  it('arm its merchants likewise, the same ship in the scan and the fight', () => {
    const calm = start(10);
    const hated = start(-70);
    const vessel = calm.state.traffic[0]!;
    expect(vessel.factionId).toBe('r0_0');
    expect(topGrade(vesselFoe(hated.state, vessel))).toBeGreaterThan(
      topGrade(vesselFoe(calm.state, vessel))
    );
    hated.state.encounter = { kind: 'vessel', vessel };
    expect(encounterFoe(hated.state)).toEqual(vesselFoe(hated.state, vessel));
  });

  it('leave pirates and bounty hunters as the region builds them', () => {
    const hunter: Encounter = { kind: 'hunter', name: 'Mara Quill', bounty: 200, escape: 0.3 };
    expect(foeAt(-95, hunter).foe).toEqual(foeAt(10, hunter).foe);
    expect(encounterGrades(foeAt(-95, hunter).state)).toBe(0);
  });

  it('pay a bounty that follows the grade they are built to', () => {
    const { state } = foeAt(VENGEFUL_BELOW, reprisal);
    expect(withHostileBounty(state, reprisal)).toMatchObject({ bounty: 20000 });
    expect(withHostileBounty(start(10).state, reprisal)).toBe(reprisal);
  });

  it('pay for a patrol fought tenfold per grade above the region', () => {
    const bounty = (reputation: number) => {
      const controller = start(reputation);
      controller.state.encounter = patrol;
      controller.resolveEncounter('refuse');
      return controller.state.battle!.bounty;
    };
    expect(bounty(-40)).toBe(bounty(-20) * 10);
  });
});
