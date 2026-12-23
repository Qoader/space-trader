import { describe, expect, it } from 'vitest';
import { createRandom } from '../../core/random';
import { createShip } from '../ship/ship';
import { generateGalaxy, startingPlanet } from '../world/galaxy';
import {
  skirmishOnArrival,
  creditToll,
  CREDIT_TOLL_CAP,
  encounterOnArrival,
  plated,
  QUIET_JUMPS,
  RESCUE_FEE,
  resolveEncounter,
  type Encounter
} from './encounters';

const { system } = startingPlanet(generateGalaxy(1));
const random = (seed = 1) => createRandom(seed);

describe('border skirmishes', () => {
  it('strike now and then where a faction is at war, never before the quiet jumps', () => {
    const ally = { id: 'r1_0', name: 'Ally' };
    const enemy = { id: 'r1_1', name: 'Enemy' };
    expect(skirmishOnArrival(1, QUIET_JUMPS, system, ally, () => [enemy])).toBeNull();
    for (let j = 3; j < 40; j++) expect(skirmishOnArrival(1, j, system, ally, () => [])).toBeNull();
    let met = 0;
    for (let j = QUIET_JUMPS + 1; j < 400; j++) {
      const found = skirmishOnArrival(1, j, system, ally, () => [enemy]);
      if (!found) continue;
      met++;
      expect(found).toMatchObject({ kind: 'skirmish', allyId: 'r1_0', enemyId: 'r1_1' });
    }
    expect(met / 400).toBeGreaterThan(0.1);
    expect(met / 400).toBeLessThan(0.26);
  });
});

describe('encounters', () => {
  it('keeps the first jumps quiet, then strikes on about a third of arrivals', () => {
    const ship = { ...createShip(), cargo: { red1: 5 } };
    for (let j = 0; j <= QUIET_JUMPS; j++)
      expect(encounterOnArrival(1, j, ship, system)).toBeNull();
    let met = 0;
    for (let j = QUIET_JUMPS + 1; j < QUIET_JUMPS + 401; j++)
      if (encounterOnArrival(1, j, ship, system)) met++;
    expect(met / 400).toBeGreaterThan(0.25);
    expect(met / 400).toBeLessThan(0.45);
    expect(encounterOnArrival(1, 9, ship, system)).toEqual(encounterOnArrival(1, 9, ship, system));
  });

  it('never sends pirates after an empty hold', () => {
    const ship = createShip();
    for (let j = QUIET_JUMPS + 1; j < 300; j++)
      expect(encounterOnArrival(1, j, ship, system)?.kind).not.toBe('pirates');
  });

  it('lets hull plating soften damage', () => {
    const ship = createShip();
    expect(plated(ship, 20)).toBe(20);
    expect(
      plated({ ...ship, fitted: { ...ship.fitted, armour: { type: 'plating', grade: 3 } } }, 20)
    ).toBeLessThan(20);
  });

  it('tows a ship whose hull gives out, for a fee and its cargo', () => {
    const ship = { ...createShip(), hull: 5, cargo: { red1: 4 }, paid: { red1: 6 } };
    const storm: Encounter = { kind: 'storm', damage: 20 };
    const result = resolveEncounter(storm, 'accept', ship, random());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rescued).toBe(true);
    expect(result.ship.cargo).toEqual({});
    expect(result.ship.credits).toBe(ship.credits - Math.round(ship.credits * RESCUE_FEE));
    expect(result.ship.hull).toBeGreaterThan(0);
  });

  it('strips a captain who cannot pay of credits and cargo, and takes the demand from one who can', () => {
    const pirates: Encounter = { kind: 'pirates', demand: 300, bounty: 100, escape: 0.5 };
    const short = { ...createShip(), credits: 100, cargo: { red1: 5 }, paid: { red1: 6 } };
    const stripped = resolveEncounter(pirates, 'accept', short, random());
    expect(stripped.ok && stripped.ship).toMatchObject({ credits: 0, cargo: {} });
    const patrol: Encounter = { kind: 'patrol', factionId: 'r0_0', factionName: 'P', fine: 300 };
    const impounded = resolveEncounter(patrol, 'accept', short, random());
    expect(impounded.ok && impounded.ship).toMatchObject({ credits: 0, cargo: {} });
    const paid = resolveEncounter(pirates, 'accept', createShip(), random());
    expect(paid.ok && paid.ship.credits).toBe(createShip().credits - 300);
  });

  it('hauls free salvage aboard, up to the free space, lowering the average paid', () => {
    const ship = { ...createShip(), cargo: { red1: 18 }, paid: { red1: 8 } };
    const derelict: Encounter = { kind: 'derelict', resource: 'red1', qty: 10, risk: 0 };
    const result = resolveEncounter(derelict, 'accept', ship, random());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ship.cargo.red1).toBe(20);
    expect(result.ship.paid.red1).toBeCloseTo(7.2);
  });
});

describe('empty-hold tolls', () => {
  it('take a share of the credits, but no more than the region’s purse', () => {
    const poor = { ...createShip(), credits: 1000 };
    const rich = { ...createShip(), credits: 10_000_000 };
    expect(creditToll(poor, 1)).toBe(300);
    expect(creditToll(rich, 1)).toBe(CREDIT_TOLL_CAP);
    expect(creditToll(rich, 1000)).toBe(CREDIT_TOLL_CAP * 1000);
  });

  it('demand far less than a fortune from pirates in poor, lawless space', () => {
    const rich = { ...createShip(), credits: 10_000_000 };
    for (let j = QUIET_JUMPS + 1; j < 400; j++) {
      const met = encounterOnArrival(1, j, rich, system, 'lawless');
      if (met?.kind === 'pirates') expect(met.demand).toBeLessThan(CREDIT_TOLL_CAP);
    }
  });
});
