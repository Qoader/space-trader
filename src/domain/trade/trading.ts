import type { SystemEconomy } from '../economy/economy';
import { marketPrice, type Market, type Stock } from './market';
import { RESOURCES, type ResourceId } from '../economy/resources';
import { fail, type Result } from '../../core/result';
import { cargoOf, freeCargo, shipStats, type Ship } from '../ship/ship';

/** Buying also drains the planet's stock. Ships and stocks are never mutated. */
export type BuyResult = Result<{ ship: Ship; stock: Stock }>;

export function buy(
  ship: Ship,
  market: Market,
  economy: SystemEconomy,
  stock: Stock,
  resource: ResourceId,
  qty: number
): BuyResult {
  if (!Number.isInteger(qty) || qty <= 0) return fail('Quantity must be a positive whole number.');
  const { tier } = RESOURCES[resource];
  if (tier > shipStats(ship).maxGasTier)
    return fail(`Carrying tier ${tier} gas needs grade ${tier} gas containment.`);
  if (stock[resource] === 0) return fail('Out of stock.');
  if (qty > stock[resource]) return fail(`Only ${stock[resource]} in stock.`);
  const cost = marketPrice(market, economy, resource).buy * qty;
  if (cost > ship.credits) return fail('Not enough credits.');
  if (qty > freeCargo(ship)) return fail('Not enough cargo space.');
  const held = cargoOf(ship, resource);
  const paid = ((ship.paid[resource] ?? 0) * held + cost) / (held + qty);
  return {
    ok: true,
    ship: {
      ...ship,
      credits: ship.credits - cost,
      cargo: { ...ship.cargo, [resource]: held + qty },
      paid: { ...ship.paid, [resource]: paid }
    },
    stock: { ...stock, [resource]: stock[resource] - qty }
  };
}

/**
 * Sold gas is consumed: it never returns to the market's stock. Refineries buy nothing.
 * `saleBonus` raises the price paid (see `marketPrice`). `profit` is what the sale paid above
 * what the gas cost.
 */
export function sell(
  ship: Ship,
  market: Market,
  economy: SystemEconomy,
  resource: ResourceId,
  qty: number,
  saleBonus = 0
): Result<{ ship: Ship; profit: number }> {
  if (!Number.isInteger(qty) || qty <= 0) return fail('Quantity must be a positive whole number.');
  const price = marketPrice(market, economy, resource, saleBonus).sell;
  if (price === null) return fail('Refineries only sell.');
  if (qty > cargoOf(ship, resource)) return fail('You do not carry that much.');
  const cargo = { ...ship.cargo, [resource]: cargoOf(ship, resource) - qty };
  const paid = { ...ship.paid };
  if (cargo[resource] === 0) {
    delete cargo[resource];
    delete paid[resource];
  }
  const profit = Math.round((price - (ship.paid[resource] ?? price)) * qty);
  return {
    ok: true,
    ship: { ...ship, credits: ship.credits + price * qty, cargo, paid },
    profit
  };
}
