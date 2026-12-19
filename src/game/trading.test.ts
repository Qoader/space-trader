import { describe, expect, it } from 'vitest';
import type { Civilization } from './civilizations';
import { priceFor, type Stock, type SystemEconomy } from './market';
import { RESOURCE_IDS } from './resources';
import { createShip, shipStats, upgradeCost } from './ship';
import { buy, refuel, repair, sell, upgrade } from './trading';

const farmers: Civilization = { name: 'Testians', techLevel: 2, hasShipyard: true };

const economy: SystemEconomy = {
  demand: { red: 'produces', green: 'neutral', blue: 'consumes' },
  basePrice: { red: 7, green: 11, blue: 17 }
};

const fullStock = (amount: number): Stock =>
  Object.fromEntries(RESOURCE_IDS.map((id) => [id, amount])) as Stock;

describe('buy and sell', () => {
  it('moves credits, cargo and stock, and sold gas never returns to stock', () => {
    const ship = createShip();
    const bought = buy(ship, economy, fullStock(100), 'red2', 5);
    if (!bought.ok) throw new Error(bought.reason);
    expect(bought.ship.cargo.red2).toBe(5);
    expect(bought.stock.red2).toBe(95);
    expect(bought.ship.credits).toBe(ship.credits - 14 * 5);

    const sold = sell(bought.ship, economy, 'red2', 5);
    if (!sold.ok) throw new Error(sold.reason);
    expect(sold.ship.cargo.red2).toBeUndefined();
    expect(sold.ship.credits).toBe(bought.ship.credits + priceFor(economy, 'red2').sell * 5);
    expect(sold.ship.credits).toBeLessThan(ship.credits);
  });

  it('tracks the average price paid until the gas is sold out', () => {
    const first = buy(createShip(), economy, fullStock(100), 'red1', 4);
    if (!first.ok) throw new Error(first.reason);
    expect(first.ship.paid.red1).toBe(7);

    const other = { ...economy, basePrice: { ...economy.basePrice, red: 9 } };
    const second = buy(first.ship, other, first.stock, 'red1', 4);
    if (!second.ok) throw new Error(second.reason);
    expect(second.ship.paid.red1).toBe(8);

    const partly = sell(second.ship, economy, 'red1', 3);
    if (!partly.ok) throw new Error(partly.reason);
    expect(partly.ship.paid.red1).toBe(8);

    const all = sell(partly.ship, economy, 'red1', 5);
    if (!all.ok) throw new Error(all.reason);
    expect(all.ship.paid.red1).toBeUndefined();
  });

  it('refuses invalid quantities, empty stock, overdrafts and overfull holds', () => {
    const ship = createShip();
    const stock = fullStock(100);
    expect(buy(ship, economy, stock, 'red1', 0).ok).toBe(false);
    expect(buy(ship, economy, stock, 'red1', 1.5).ok).toBe(false);
    expect(buy({ ...ship, credits: 1 }, economy, stock, 'green5', 1).ok).toBe(false);
    expect(buy(ship, economy, stock, 'red1', shipStats(ship).cargoCapacity + 1).ok).toBe(false);
    expect(buy(ship, economy, { ...stock, green1: 0 }, 'green1', 1)).toEqual({
      ok: false,
      reason: 'Out of stock.'
    });
    expect(buy(ship, economy, { ...stock, green1: 3 }, 'green1', 4)).toEqual({
      ok: false,
      reason: 'Only 3 in stock.'
    });
    expect(sell(ship, economy, 'blue1', 1).ok).toBe(false);
  });

  it('does not mutate the original ship or stock', () => {
    const ship = createShip();
    const stock = fullStock(100);
    buy(ship, economy, stock, 'red1', 3);
    expect(ship.cargo).toEqual({});
    expect(stock.red1).toBe(100);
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
