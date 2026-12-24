import { roundTo } from '../../core/math';
import { marketAt } from '../../domain/trade/market';
import type { Planet } from '../../domain/world/bodies';
import type { Civilization } from '../../domain/economy/civilizations';
import { factionTier, neighbours } from '../../domain/politics/factions';
import { recruitsAt } from '../../domain/crew/crew';
import {
  amnestyFee,
  GIFT_GAIN,
  giftCost,
  HOSTILE_BELOW,
  reputationWith,
  standingFor
} from '../../domain/politics/reputation';
import { contractsOffered } from '../../domain/trade/contracts';
import { bountyOffered } from '../../domain/travel/bounties';
import { MAX_STAKE, stakeCost } from '../../domain/economy/investments';
import { currentSystem, orbitingPlanet } from '../state';
import { localFaction, localStanding } from '../local';
import type { CommandContext } from './context';
import { fixerHere } from '../views/station';
import { MARQUE_JUMPS, marqueCost, sellsMarque } from '../../domain/politics/marque';

/** Docking, and dealing with the power that runs the station: gifts, fines and stakes. */
export function stationCommands(ctx: CommandContext) {
  const { state, galaxy } = ctx;

  /** Fills the contracts, bounty and recruits a settlement posts on this visit, once. */
  function postNotices(planet: Planet, civilization: Civilization) {
    const system = currentSystem(state);
    const faction = localFaction(state);
    if (!state.offers[planet.id]) {
      const bonus = 1 + (localStanding(state)?.contractBonus ?? 0);
      const offers = contractsOffered(
        galaxy,
        system,
        planet.id,
        planet.name,
        civilization.techLevel,
        state.ship,
        state.jumps
      ).map((c) => ({ ...c, reward: roundTo(c.reward * bonus, 5) }));
      state.offers = { ...state.offers, [planet.id]: offers };
    }
    if (faction && !state.bountyOffers[planet.id]) {
      const bounty = bountyOffered(galaxy, system, planet.id, state.jumps, state.ship, {
        id: faction.id,
        name: faction.name,
        militarist: faction.ethos === 'militarist'
      });
      state.bountyOffers = { ...state.bountyOffers, [planet.id]: bounty ? [bounty] : [] };
    }
    if (!state.recruits[planet.id])
      state.recruits = {
        ...state.recruits,
        [planet.id]: recruitsAt(ctx.seed, planet.id, state.jumps, civilization.techLevel)
      };
  }

  return {
    dock() {
      if (ctx.busy()) return;
      const planet = orbitingPlanet(state);
      const market = planet && marketAt(planet);
      if (!planet || !market) return ctx.say(null);
      if (market.kind === 'settlement') {
        const faction = localFaction(state);
        // A hostile power bans the captain from its stations.
        if (faction && reputationWith(state.reputation, faction.id) < HOSTILE_BELOW)
          return ctx.say(null);
        if (!state.known.has(state.systemId))
          state.known = new Set([...state.known, state.systemId]);
        postNotices(planet, market.civilization);
      }
      state.docked = true;
      ctx.say(null);
    },
    undock() {
      state.docked = false;
      ctx.say(null);
    },
    /** Sends a gift to the faction of the settlement the ship is docked at: standing rises. */
    sendGift() {
      const { market } = ctx.docked();
      const faction = localFaction(state);
      if (market.kind !== 'settlement' || !faction)
        return ctx.say('Nobody here to receive a gift.');
      const cost = giftCost(
        factionTier(galaxy, faction),
        reputationWith(state.reputation, faction.id)
      );
      if (cost > state.ship.credits) return ctx.say('Not enough credits.');
      ctx.pay(cost);
      ctx.shiftReputation(faction.id, GIFT_GAIN);
      ctx.fx({ kind: 'gift', faction, cost });
      ctx.say(null);
    },
    /** Pays the fine that lifts a hostile faction's docking ban: the standing goes back to wary. */
    payAmnesty() {
      const faction = localFaction(state);
      if (!faction) return;
      const reputation = reputationWith(state.reputation, faction.id);
      if (reputation >= HOSTILE_BELOW) return;
      const fee = amnestyFee(factionTier(galaxy, faction), reputation);
      if (state.ship.credits < fee) return ctx.say(null);
      ctx.pay(fee);
      ctx.shiftReputation(faction.id, HOSTILE_BELOW + 5 - reputation);
      ctx.say(null);
    },
    /**
     * Buys the local power's letter of marque against `targetId`, one of its enemies: raids on
     * the enemy's merchants become a privateer's for `MARQUE_JUMPS` jumps. Buying it again renews it.
     */
    buyMarque(targetId: string) {
      ctx.docked();
      const faction = localFaction(state);
      if (!faction) return;
      const enemy = neighbours(galaxy, faction).find(
        (n) => n.faction.id === targetId && n.relation === 'war'
      )?.faction;
      if (!enemy || !sellsMarque(reputationWith(state.reputation, faction.id))) return;
      const cost = marqueCost(factionTier(galaxy, faction));
      if (state.ship.credits < cost) return ctx.say('Not enough credits.');
      ctx.pay(cost);
      state.marques = [
        ...state.marques.filter((m) => !(m.issuerId === faction.id && m.targetId === enemy.id)),
        {
          issuerId: faction.id,
          issuerName: faction.name,
          targetId: enemy.id,
          targetName: enemy.name,
          expires: state.jumps + MARQUE_JUMPS
        }
      ];
      ctx.say(null);
    },
    /** Pays an independent world's fixer to wipe the captain's name off the hunters' lists. */
    lieLow() {
      const fixer = fixerHere(state, ctx.docked());
      if (!fixer) return;
      if (state.ship.credits < fixer.fee) return ctx.say('Not enough credits.');
      ctx.pay(fixer.fee);
      state.infamy = 0;
      ctx.say(null);
    },
    /** Raises the stake in the refinery of the producing settlement the ship is docked at. */
    invest() {
      const { planet, civilization } = ctx.dockedCivilization();
      if (!civilization.produces) return ctx.say('No refinery here.');
      const faction = localFaction(state);
      if (!faction) return ctx.say('Not for sale.');
      if (standingFor(reputationWith(state.reputation, faction.id)).id !== 'allied')
        return ctx.say('Allies only.');
      const level = state.holdings.find((h) => h.planetId === planet.id)?.level ?? 0;
      if (level >= MAX_STAKE) return ctx.say('You already own the largest stake.');
      const cost = stakeCost(civilization.techLevel, level);
      if (cost > state.ship.credits) return ctx.say('Not enough credits.');
      const holding = {
        planetId: planet.id,
        factionId: faction.id,
        planetName: planet.name,
        systemName: currentSystem(state).name,
        techLevel: civilization.techLevel,
        level: level + 1
      };
      ctx.pay(cost);
      state.holdings = [...state.holdings.filter((h) => h.planetId !== planet.id), holding];
      ctx.fx({ kind: 'stake', holding });
      ctx.checkAchievements();
      ctx.say(null);
    }
  };
}
