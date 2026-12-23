import { RESOURCES, type ResourceId } from '../../domain/economy/resources';
import { saleReputation } from '../../domain/politics/reputation';
import { buy, sell } from '../../domain/trade/trading';
import { CONTRACT_SLOTS, deliver } from '../../domain/trade/contracts';
import { BOUNTY_SLOTS } from '../../domain/travel/bounties';
import { currentSystem } from '../state';
import { localFaction, saleBonusFor } from '../local';
import type { CommandContext } from './context';

/** The market and the notice board: buying and selling gas, contracts and bounties. */
export function tradeCommands(ctx: CommandContext) {
  const { state } = ctx;

  return {
    buy(resource: ResourceId, qty: number) {
      const { planet, market, stock } = ctx.docked();
      const result = buy(state.ship, market, currentSystem(state).economy, stock, resource, qty);
      if (result.ok) state.stocks = { ...state.stocks, [planet.id]: result.stock };
      ctx.applyShip(result);
    },
    sell(resource: ResourceId, qty: number) {
      const { market } = ctx.docked();
      const result = sell(
        state.ship,
        market,
        currentSystem(state).economy,
        resource,
        qty,
        saleBonusFor(state)
      );
      if (!result.ok) return ctx.say(result.reason);
      state.ship = result.ship;
      const profit = Math.max(0, result.profit);
      const faction = market.kind === 'settlement' ? localFaction(state) : null;
      const { tier } = RESOURCES[resource];
      const gain = saleReputation(result.profit, tier, faction?.ethos === 'mercantile');
      const rep = faction && gain > 0 ? ctx.shiftReputation(faction.id, gain) : 0;
      ctx.fx({ kind: 'sale', resource, qty, profit: result.profit, rep });
      // The trader learns in proportion to the profit, at the gas's price scale.
      // Rounded down, so many small sales teach no more than one.
      if (result.profit > 0)
        ctx.train('trader', Math.floor(result.profit / (5 * 10 ** (tier - 1))));
      ctx.progress({ profit, sales: 1, bestSale: profit });
      ctx.say(null);
    },

    /** Takes on a contract posted where the ship is docked. */
    acceptContract(id: string) {
      const { planet } = ctx.docked();
      const posted = state.offers[planet.id] ?? [];
      const offer = posted.find((c) => c.id === id);
      if (!offer) return ctx.say('That contract is no longer posted.');
      if (state.contracts.length >= CONTRACT_SLOTS)
        return ctx.say(`You can run at most ${CONTRACT_SLOTS} contracts at once.`);
      state.contracts = [...state.contracts, offer];
      state.offers = { ...state.offers, [planet.id]: posted.filter((c) => c.id !== id) };
      ctx.say(null);
    },
    /** Hands over a contract's gas at a settlement of its destination. */
    deliverContract(id: string) {
      const { market } = ctx.docked();
      const contract = state.contracts.find((c) => c.id === id);
      if (!contract) return ctx.say('No such contract.');
      if (market.kind !== 'settlement') return ctx.say('Deliveries go to a settlement.');
      const cost = (state.ship.paid[contract.resource] ?? 0) * contract.qty;
      const result = deliver(state.ship, contract, state.systemId, state.jumps);
      if (!result.ok) return ctx.say(result.reason);
      state.ship = result.ship;
      state.contracts = state.contracts.filter((c) => c.id !== id);
      const profit = Math.max(0, Math.round(contract.reward - cost));
      const client = localFaction(state);
      if (client) ctx.shiftReputation(client.id, client.ethos === 'zealot' ? 8 : 4);
      ctx.fx({ kind: 'contract', contract, profit });
      ctx.progress({ contracts: 1, rushes: contract.rush ? 1 : 0, profit });
      ctx.say(null);
    },

    /** Takes on the bounty posted where the ship is docked. */
    acceptBounty(id: string) {
      const { planet } = ctx.docked();
      const posted = state.bountyOffers[planet.id] ?? [];
      const bounty = posted.find((b) => b.id === id);
      if (!bounty) return ctx.say('That bounty is no longer posted.');
      if (state.bounties.length >= BOUNTY_SLOTS)
        return ctx.say(`You can hunt at most ${BOUNTY_SLOTS} bounties at once.`);
      state.bounties = [...state.bounties, bounty];
      state.bountyOffers = {
        ...state.bountyOffers,
        [planet.id]: posted.filter((b) => b.id !== id)
      };
      ctx.say(null);
    }
  };
}
