import { describe, expect, it } from 'vitest';
import type { Civilization } from './civilizations';
import { priceFor } from './market';
import { createShip, shipStats, upgradeCost } from './ship';
import { buy, refuel, repair, sell, upgrade } from './trading';

const farmers: Civilization = {
  name: 'Testians',
  economy: 'agricultural',
  techLevel: 2,
  hasShipyard: true
};

describe('market prices', () => {
  it('makes produced goods cheap and always sells below the buy price', () => {
    const food = priceFor(farmers, 'food');
    expect(food.buy).toBeLessThan(12);
    expect(food.sell).toBeLessThan(food.buy);
  });
});

describe('buy and sell', () => {
  it('moves credits and cargo both ways', () => {
    const ship = createShip();
    const bought = buy(ship, farmers, 'food', 5);
    if (!bought.ok) throw new Error(bought.reason);
    expect(bought.ship.cargo.food).toBe(5);
    expect(bought.ship.credits).toBe(ship.credits - priceFor(farmers, 'food').buy * 5);

    const sold = sell(bought.ship, farmers, 'food', 5);
    if (!sold.ok) throw new Error(sold.reason);
    expect(sold.ship.cargo.food).toBeUndefined();
    expect(sold.ship.credits).toBeLessThan(ship.credits);
  });

  it('refuses invalid quantities, overdrafts and overfull holds', () => {
    const ship = createShip();
    expect(buy(ship, farmers, 'food', 0).ok).toBe(false);
    expect(buy(ship, farmers, 'food', 1.5).ok).toBe(false);
    expect(buy({ ...ship, credits: 1 }, farmers, 'luxuries', 1).ok).toBe(false);
    expect(buy(ship, farmers, 'water', shipStats(ship).cargoCapacity + 1).ok).toBe(false);
    expect(sell(ship, farmers, 'ore', 1).ok).toBe(false);
  });

  it('does not mutate the original ship', () => {
    const ship = createShip();
    buy(ship, farmers, 'food', 3);
    expect(ship.cargo).toEqual({});
  });
});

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
