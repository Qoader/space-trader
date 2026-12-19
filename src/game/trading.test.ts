import { describe, expect, it } from 'vitest';
import type { Civilization } from './civilizations';
import { buyCost, type Stock } from './market';
import { createShip, shipStats, upgradeCost } from './ship';
import { buy, refuel, repair, sell, upgrade } from './trading';

const farmers: Civilization = {
  name: 'Testians',
  economy: 'agricultural',
  techLevel: 2,
  hasShipyard: true
};

const fullStock = (amount: number): Stock => ({
  food: amount,
  water: amount,
  ore: amount,
  alloys: amount,
  medicine: amount,
  electronics: amount,
  luxuries: amount
});

describe('buy and sell', () => {
  it('moves credits, cargo and stock both ways', () => {
    const ship = createShip();
    const stock = fullStock(100);
    const bought = buy(ship, farmers, stock, 'food', 5);
    if (!bought.ok) throw new Error(bought.reason);
    expect(bought.ship.cargo.food).toBe(5);
    expect(bought.stock.food).toBe(95);
    expect(bought.ship.credits).toBe(ship.credits - buyCost(farmers, 'food', 100, 5));

    const sold = sell(bought.ship, farmers, bought.stock, 'food', 5);
    if (!sold.ok) throw new Error(sold.reason);
    expect(sold.ship.cargo.food).toBeUndefined();
    expect(sold.stock.food).toBe(100);
    expect(sold.ship.credits).toBeLessThan(ship.credits);
  });

  it('tracks the average price paid until the good is sold out', () => {
    const stock = fullStock(100);
    const first = buy(createShip(), farmers, stock, 'food', 4);
    if (!first.ok) throw new Error(first.reason);
    const firstCost = buyCost(farmers, 'food', 100, 4);
    expect(first.ship.paid.food).toBe(firstCost / 4);

    const second = buy(first.ship, farmers, first.stock, 'food', 6);
    if (!second.ok) throw new Error(second.reason);
    expect(second.ship.paid.food).toBeCloseTo((firstCost + buyCost(farmers, 'food', 96, 6)) / 10);

    const partly = sell(second.ship, farmers, second.stock, 'food', 3);
    if (!partly.ok) throw new Error(partly.reason);
    expect(partly.ship.paid.food).toBe(second.ship.paid.food);

    const all = sell(partly.ship, farmers, partly.stock, 'food', 7);
    if (!all.ok) throw new Error(all.reason);
    expect(all.ship.paid.food).toBeUndefined();
  });

  it('refuses invalid quantities, empty stock, overdrafts and overfull holds', () => {
    const ship = createShip();
    const stock = fullStock(100);
    expect(buy(ship, farmers, stock, 'food', 0).ok).toBe(false);
    expect(buy(ship, farmers, stock, 'food', 1.5).ok).toBe(false);
    expect(buy({ ...ship, credits: 1 }, farmers, stock, 'luxuries', 1).ok).toBe(false);
    expect(buy(ship, farmers, stock, 'water', shipStats(ship).cargoCapacity + 1).ok).toBe(false);
    expect(buy(ship, farmers, { ...stock, ore: 0 }, 'ore', 1)).toEqual({
      ok: false,
      reason: 'Out of stock.'
    });
    expect(buy(ship, farmers, { ...stock, ore: 3 }, 'ore', 4)).toEqual({
      ok: false,
      reason: 'Only 3 in stock.'
    });
    expect(sell(ship, farmers, stock, 'ore', 1).ok).toBe(false);
  });

  it('does not mutate the original ship or stock', () => {
    const ship = createShip();
    const stock = fullStock(100);
    buy(ship, farmers, stock, 'food', 3);
    expect(ship.cargo).toEqual({});
    expect(stock.food).toBe(100);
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
