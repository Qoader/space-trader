import { describe, expect, it } from 'vitest';
import { priceFor, type SystemEconomy } from '../economy/economy';
import type { Market, Stock } from './market';
import { RESOURCE_IDS } from '../economy/resources';
import { createShip, shipStats } from '../ship/ship';
import { buy, sell } from './trading';

const economy: SystemEconomy = {
  demand: { red: 'produces', green: 'neutral', blue: 'consumes' },
  basePrice: { red: 7, green: 11, blue: 17 }
};

const settlement: Market = {
  kind: 'settlement',
  civilization: { name: 'Testians', techLevel: 5, hasShipyard: false, produces: true }
};
const refinery: Market = {
  kind: 'refinery',
  refinery: { owner: null, techLevel: 5, priceFactor: 0.8 }
};

/** A ship that may carry every tier. */
const containedShip = () => {
  const ship = createShip();
  return { ...ship, fitted: { ...ship.fitted, containment: { type: 'tank' as const, grade: 5 } } };
};

const fullStock = (amount: number): Stock =>
  Object.fromEntries(RESOURCE_IDS.map((id) => [id, amount])) as Stock;

describe('buy and sell', () => {
  it('moves credits, cargo and stock, and sold gas never returns to stock', () => {
    const ship = containedShip();
    const bought = buy(ship, settlement, economy, fullStock(100), 'red2', 5);
    if (!bought.ok) throw new Error(bought.reason);
    expect(bought.ship.cargo.red2).toBe(5);
    expect(bought.stock.red2).toBe(95);
    expect(bought.ship.credits).toBe(ship.credits - 70 * 5);

    const sold = sell(bought.ship, settlement, economy, 'red2', 5);
    if (!sold.ok) throw new Error(sold.reason);
    expect(sold.ship.cargo.red2).toBeUndefined();
    expect(sold.ship.credits).toBe(bought.ship.credits + priceFor(economy, 'red2').sell * 5);
    expect(sold.ship.credits).toBeLessThan(ship.credits);
  });

  it('refuses tiers above what the gas containment holds', () => {
    const ship = createShip();
    expect(buy(ship, settlement, economy, fullStock(100), 'red2', 1)).toEqual({
      ok: false,
      reason: 'Carrying tier 2 gas needs grade 2 gas containment.'
    });
    const once = {
      ...ship,
      fitted: { ...ship.fitted, containment: { type: 'tank' as const, grade: 2 } }
    };
    expect(buy(once, settlement, economy, fullStock(100), 'red2', 1).ok).toBe(true);
    expect(buy(once, settlement, economy, fullStock(100), 'red3', 1).ok).toBe(false);
  });

  it('tracks the average price paid until the gas is sold out', () => {
    const first = buy(createShip(), settlement, economy, fullStock(100), 'red1', 4);
    if (!first.ok) throw new Error(first.reason);
    expect(first.ship.paid.red1).toBe(7);

    const other = { ...economy, basePrice: { ...economy.basePrice, red: 9 } };
    const second = buy(first.ship, settlement, other, first.stock, 'red1', 4);
    if (!second.ok) throw new Error(second.reason);
    expect(second.ship.paid.red1).toBe(8);

    const partly = sell(second.ship, settlement, economy, 'red1', 3);
    if (!partly.ok) throw new Error(partly.reason);
    expect(partly.ship.paid.red1).toBe(8);

    const all = sell(partly.ship, settlement, economy, 'red1', 5);
    if (!all.ok) throw new Error(all.reason);
    expect(all.ship.paid.red1).toBeUndefined();
  });

  it('refuses invalid quantities, empty stock, overdrafts and overfull holds', () => {
    const ship = createShip();
    const stock = fullStock(100);
    expect(buy(ship, settlement, economy, stock, 'red1', 0).ok).toBe(false);
    expect(buy(ship, settlement, economy, stock, 'red1', 1.5).ok).toBe(false);
    expect(buy({ ...ship, credits: 1 }, settlement, economy, stock, 'green1', 1).ok).toBe(false);
    expect(
      buy(ship, settlement, economy, stock, 'red1', shipStats(ship).cargoCapacity + 1).ok
    ).toBe(false);
    expect(buy(ship, settlement, economy, { ...stock, green1: 0 }, 'green1', 1)).toEqual({
      ok: false,
      reason: 'Out of stock.'
    });
    expect(buy(ship, settlement, economy, { ...stock, green1: 3 }, 'green1', 4)).toEqual({
      ok: false,
      reason: 'Only 3 in stock.'
    });
    expect(sell(ship, settlement, economy, 'blue1', 1).ok).toBe(false);
  });

  it('does not mutate the original ship or stock', () => {
    const ship = createShip();
    const stock = fullStock(100);
    buy(ship, settlement, economy, stock, 'red1', 3);
    expect(ship.cargo).toEqual({});
    expect(stock.red1).toBe(100);
  });

  it('buys cheaper at a refinery, which refuses to buy anything', () => {
    const ship = containedShip();
    const bought = buy(ship, refinery, economy, fullStock(100), 'red2', 5);
    if (!bought.ok) throw new Error(bought.reason);
    expect(bought.ship.credits).toBe(ship.credits - 56 * 5);
    expect(sell(bought.ship, refinery, economy, 'red2', 5)).toEqual({
      ok: false,
      reason: 'Refineries only sell.'
    });
  });
});
