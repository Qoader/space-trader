import { buyModule, hullsOffered, refit, repair, sellModule } from '../../domain/ship/shipyard';
import { fitModule, jettison, unfitModule } from '../../domain/ship/fitting';
import type { SlotId } from '../../domain/ship/hulls';
import { moduleName, type Module } from '../../domain/ship/modules';
import type { ShipLook } from '../../domain/ship/appearance';
import { factionTier } from '../../domain/politics/factions';
import { purchaseReputation, reputationWith } from '../../domain/politics/reputation';
import { localFaction, moduleKey, modulesForSale } from '../local';
import type { CommandContext } from './context';

/** The shipyard and the ship's own fittings: repairs, modules, refits. */
export function shipyardCommands(ctx: CommandContext) {
  const { state, galaxy } = ctx;

  /** Announces a module that changed hands or place. */
  function moduleMoved(
    change: 'fitted' | 'stored' | 'sold',
    module: Module | undefined,
    credits = 0
  ) {
    if (module) ctx.fx({ kind: 'module', change, name: moduleName(module), module, credits });
  }

  return {
    repair: () => ctx.applyShip(repair(state.ship, ctx.dockedCivilization().civilization)),
    /**
     * Buys the module offered at `index` in this shipyard's catalogue: fitted at once in the best
     * slot for it with `fit` (the module it replaces goes to the hold), else stored in the hold.
     */
    buyModule(index: number, fit: boolean) {
      const { planet, civilization } = ctx.dockedCivilization();
      const offer = modulesForSale(state, planet.id, civilization)[index];
      if (!offer) return ctx.say('That module is not sold here.');
      const result = buyModule(state.ship, civilization, offer, fit);
      if (!result.ok) return ctx.say(result.reason);
      const faction = localFaction(state);
      if (faction) {
        const reputation = reputationWith(state.reputation, faction.id);
        const tier = factionTier(galaxy, faction);
        ctx.shiftReputation(faction.id, purchaseReputation(tier, reputation, offer.price));
      }
      state.ship = result.ship;
      const sold = state.soldOut[planet.id] ?? [];
      state.soldOut = { ...state.soldOut, [planet.id]: [...sold, moduleKey(offer.module)] };
      ctx.fx({
        kind: 'module',
        change: fit ? 'fitted' : 'bought',
        name: offer.name,
        module: offer.module,
        credits: -offer.price
      });
      ctx.progress({ parts: 1 });
      ctx.say(null);
    },
    /** Sells the module stored at `index` in the hold to this shipyard. */
    sellModule(index: number) {
      const { civilization } = ctx.dockedCivilization();
      const module = state.ship.stored[index];
      const before = state.ship.credits;
      const result = sellModule(state.ship, civilization, index);
      if (!result.ok) return ctx.say(result.reason);
      state.ship = result.ship;
      moduleMoved('sold', module, state.ship.credits - before);
      ctx.say(null);
    },
    /** Fits the module stored at `index` in `slot`: allowed anywhere but in a fight. */
    fitModule(index: number, slot: SlotId) {
      if (state.battle) return ctx.say('Not in the middle of a fight.');
      const module = state.ship.stored[index];
      const result = fitModule(state.ship, index, slot);
      if (!result.ok) return ctx.say(result.reason);
      state.ship = result.ship;
      moduleMoved('fitted', module);
      ctx.say(null);
    },
    /** Takes the module out of `slot` into the hold. */
    unfitModule(slot: SlotId) {
      if (state.battle) return ctx.say('Not in the middle of a fight.');
      const module = state.ship.fitted[slot];
      const result = unfitModule(state.ship, slot);
      if (!result.ok) return ctx.say(result.reason);
      state.ship = result.ship;
      moduleMoved('stored', module);
      ctx.say(null);
    },
    /** Throws the module stored at `index` out of the airlock. */
    jettison: (index: number) => ctx.applyShip(jettison(state.ship, index)),
    /** Changes the hull shape or paint, for a price, at the shipyard the ship is docked at. */
    refit(look: ShipLook) {
      const { planet, civilization } = ctx.dockedCivilization();
      const offered = hullsOffered(ctx.seed, planet.id, civilization.techLevel);
      ctx.applyShip(refit(state.ship, civilization, offered, look));
    }
  };
}
