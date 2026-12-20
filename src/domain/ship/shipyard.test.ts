import { describe, expect, it } from 'vitest';
import type { Civilization } from '../economy/civilizations';
import { createShip, MAX_UPGRADE_LEVEL, shipStats, UPGRADE_IDS } from './ship';
import { FUEL_PRICE, refuel, repair, stationServices, upgrade, upgradeCost } from './shipyard';

const farmers: Civilization = { name: 'Testians', techLevel: 2, hasShipyard: true };

describe('shipyard', () => {
  it('repairs only what is affordable', () => {
    const ship = { ...createShip(), hull: 50, credits: 40 };
    const result = repair(ship, farmers);
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.hull).toBe(60);
    expect(result.ship.credits).toBe(0);
  });

  it('refuels to the tank size', () => {
    const ship = { ...createShip(), fuel: 0 };
    const result = refuel(ship);
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.fuel).toBe(shipStats(ship).maxFuel);
  });

  it('upgrades within the tech level and raises stats', () => {
    const ship = createShip();
    const once = upgrade(ship, farmers, 'cargo');
    if (!once.ok) throw new Error(once.reason);
    expect(shipStats(once.ship).cargoCapacity).toBeGreaterThan(shipStats(ship).cargoCapacity);
    expect(once.ship.credits).toBe(ship.credits - upgradeCost(ship, 'cargo')!);

    const twice = upgrade({ ...once.ship, credits: 10_000 }, farmers, 'cargo');
    expect(twice.ok).toBe(true);
    const thrice = upgrade(
      { ...(twice.ok ? twice.ship : ship), credits: 10_000 },
      farmers,
      'cargo'
    );
    expect(thrice).toEqual({ ok: false, reason: 'Requires a tech level 3 shipyard.' });
  });
});

describe('station services', () => {
  it('offers fuel everywhere, repairs and upgrades only at a shipyard', () => {
    const ship = { ...createShip(), hull: 90 };
    const outpost = stationServices(ship, { ...farmers, hasShipyard: false });
    expect(outpost).toEqual({ fuelPrice: FUEL_PRICE, shipyard: null });
    const yard = stationServices(ship, farmers).shipyard!;
    expect(yard.repairCost).toBe(40);
    expect(yard.upgrades.map((u) => u.id)).toEqual(UPGRADE_IDS);
    expect(yard.upgrades[0]).toMatchObject({ name: 'Engine', cost: upgradeCost(ship, 'engine') });
  });

  it('prices a maxed upgrade as null', () => {
    const ship = createShip();
    const maxed = { ...ship, upgrades: { ...ship.upgrades, cargo: MAX_UPGRADE_LEVEL } };
    const cargo = stationServices(maxed, farmers).shipyard!.upgrades.find((u) => u.id === 'cargo');
    expect(cargo?.cost).toBeNull();
  });
});
