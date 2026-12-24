import { factionOf, findFaction } from '../../domain/politics/factions';
import { crewBonus } from '../../domain/crew/crew';
import { raidResponse, type Encounter, type EncounterChoice } from '../../domain/travel/encounters';
import { currentSystem } from '../state';
import { rescue, RESCUE_DETAIL, resolveEncounter } from '../../domain/travel/encounterOutcomes';
import {
  battlePayout,
  battlePrize,
  battleRound,
  startBattle,
  type Battle,
  type BattleAction,
  type Subsystem
} from '../../domain/travel/combat';
import { createRandom, hashSeed } from '../../core/random';
import { raidReputation, reputationWith } from '../../domain/politics/reputation';
import type { Vessel } from '../../domain/travel/traffic';
import { shipStats } from '../../domain/ship/ship';
import { encounterFoe, encounterGrades, withHostileBounty } from '../foes';
import { heavierReward } from '../../domain/travel/foes';
import { EXTORTION_SHARE, yieldChance } from '../../domain/travel/intel';
import { raided } from '../../domain/travel/infamy';
import { MARQUE_FAVOUR, MARQUE_PRIZE, marqueAgainst } from '../../domain/politics/marque';
import { localTerritory } from '../local';
import type { CommandContext } from './context';

/** Meeting someone on arrival, and the fights that may follow. */
export function combatCommands(ctx: CommandContext) {
  const { state, galaxy, seed } = ctx;

  /** Starts a fight against the foe the current encounter brings, with the crew's help. */
  function fight(options: {
    bounty: number;
    escape: number;
    factionId: string | null;
  }): Battle | null {
    const foe = encounterFoe(state);
    if (!foe) return null;
    const crew = crewBonus(state.crew);
    return startBattle(state.ship, foe, {
      ...options,
      escape: Math.min(0.95, options.escape + crew.escape),
      boost: { attack: crew.attack, shield: crew.shield, dodge: crew.escape / 2 }
    });
  }

  /**
   * Attacking a merchant ship: it leaves the system's traffic whatever comes of the fight, and the
   * power that flies it turns hostile at once (more so with every attack).
   */
  function raid(vessel: Vessel) {
    state.traffic = state.traffic.filter((v) => v.id !== vessel.id);
    const marque = vessel.factionId ? marqueAgainst(state.marques, vessel.factionId) : undefined;
    // A privateer's raid makes no pirate's name, and pleases the power that commissioned it.
    if (!marque) state.infamy = raided(state.infamy);
    if (vessel.factionId) {
      const { delta, spill } = raidReputation(reputationWith(state.reputation, vessel.factionId));
      ctx.shiftReputation(vessel.factionId, delta, spill);
    }
    if (marque) ctx.shiftReputation(marque.issuerId, MARQUE_FAVOUR);
    ctx.progress({ raids: 1, privateering: marque ? 1 : 0 });
  }

  /** The prize the power that commissioned a raid on `targetId` pays on `plunder`, if any. */
  function prizeFor(targetId: string | null, plunder: number): number {
    const marque = targetId ? marqueAgainst(state.marques, targetId) : undefined;
    return marque ? Math.ceil(plunder * MARQUE_PRIZE) : 0;
  }

  /** The warships a raid on `vessel` draws here, if any: they arrive once the fight is over. */
  function responseTo(vessel: Vessel): Encounter | null {
    if (!vessel.factionId || !vessel.factionName) return null;
    const system = currentSystem(state);
    const where =
      factionOf(galaxy, system)?.id === vessel.factionId
        ? 'settled'
        : localTerritory(state)?.id === vessel.factionId
          ? 'territory'
          : null;
    if (!where) return null;
    const faction = { id: vessel.factionId, name: vessel.factionName };
    return raidResponse(seed, vessel.id, state.ship, system, faction, where);
  }

  /** Opens fire on a merchant: the raid, and the fight against it (with any response waiting). */
  function attack(vessel: Vessel): Battle | null {
    const escape = shipStats(state.ship).escape;
    // A merchant is glad to see its attacker go: breaking off is easy.
    let battle = fight({
      bounty: vessel.purse,
      escape: 0.5 + escape,
      factionId: vessel.factionId
    });
    const response = responseTo(vessel);
    if (battle && response) battle = { ...battle, response };
    if (battle && prizeFor(vessel.factionId, 1) > 0) battle = { ...battle, prize: MARQUE_PRIZE };
    raid(vessel);
    return battle;
  }

  /**
   * Turns the current encounter into a fight if `choice` means one: hunting a wanted captain,
   * joining a skirmish, or refusing pirates or a patrol. Returns whether it was handled.
   */
  function startFight(choice: EncounterChoice): boolean {
    const encounter = state.encounter;
    if (!encounter) return false;
    const escape = shipStats(state.ship).escape;
    let battle: Battle | null;
    if (encounter.kind === 'wanted') {
      const bounty = state.bounties.find((b) => b.id === encounter.bountyId);
      battle =
        choice === 'accept' && bounty
          ? fight({ bounty: bounty.reward, escape: 0.35 + escape, factionId: bounty.factionId })
          : null;
      if (battle && bounty) battle = { ...battle, bountyId: bounty.id };
    } else if (choice === 'accept' && encounter.kind === 'skirmish') {
      // Joining a skirmish: a fight against the enemy's raider, for the patrol's reward.
      battle = fight({
        bounty: encounter.reward,
        escape: 0.4 + escape,
        factionId: encounter.enemyId
      });
      if (battle) battle = { ...battle, allyId: encounter.allyId };
    } else if (choice === 'accept' && encounter.kind === 'vessel') {
      battle = attack(encounter.vessel);
    } else if (choice === 'refuse' && encounter.kind === 'pirates') {
      battle = fight({
        bounty: encounter.bounty,
        escape: encounter.escape,
        factionId: localTerritory(state)?.id ?? null
      });
    } else if (encounter.kind === 'reprisal' || encounter.kind === 'hunter') {
      // Running is rolled here: away clean, or cornered into the fight.
      const run = createRandom(hashSeed(seed, 'run', state.jumps));
      if (choice === 'refuse' && run.chance(encounter.escape)) return false;
      battle = fight({
        bounty: encounter.bounty,
        escape: 0.2 + escape,
        factionId: encounter.kind === 'reprisal' ? encounter.factionId : null
      });
    } else if (choice === 'refuse' && encounter.kind === 'patrol') {
      battle = fight({
        bounty: heavierReward(Math.round(encounter.fine * 0.8), encounterGrades(state)),
        escape: 0.3 + escape,
        factionId: encounter.factionId
      });
    } else {
      return false;
    }
    state.encounter = null;
    state.battle = battle;
    return true;
  }

  /** Pays out and records a battle that just ended. */
  function concludeBattle(battle: Battle) {
    const { outcome, foe, factionId, allyId } = battle;
    const credits = battlePayout(battle);
    const wanted = battle.bountyId
      ? state.bounties.find((b) => b.id === battle.bountyId)
      : undefined;
    if (wanted && outcome === 'won') {
      state.bounties = state.bounties.filter((b) => b !== wanted);
      ctx.fx({ kind: 'bounty', change: 'claimed', bounty: wanted });
      ctx.progress({ bounties: 1 });
    }
    if (outcome === 'won' || outcome === 'routed') {
      ctx.pay(-credits);
      ctx.fx({ kind: 'battle', outcome, foe: foe.name, credits });
      const won = outcome === 'won';
      // Pirates downed please the local power; downing a patrol angers its own. A merchant's
      // power turned hostile when the raid began.
      const militarist =
        factionId !== null && findFaction(galaxy, factionId).ethos === 'militarist';
      const rep = foe.kind === 'pirates' ? (militarist ? 8 : 4) : foe.kind === 'patrol' ? -8 : 0;
      if (factionId && rep !== 0) ctx.shiftReputation(factionId, won ? rep : rep / 2);
      if (foe.kind === 'merchant') {
        const prize = battlePrize(battle);
        ctx.pay(-prize);
        ctx.progress({ plunder: credits + prize });
      }
      // A skirmish won for an ally: its standing rises on top of the spillover.
      if (allyId) ctx.shiftReputation(allyId, won ? 6 : 3);
      ctx.train('gunner', won ? 60 : 30);
      ctx.progress({ encounters: 1, victories: 1 });
    } else if (outcome === 'lost') {
      state.ship = rescue(state.ship);
      ctx.fx({ kind: 'battle', outcome, foe: foe.name, credits: 0 });
      ctx.fx({ kind: 'notice', tone: 'bad', title: 'Shot down', detail: RESCUE_DETAIL });
    } else {
      ctx.fx({ kind: 'battle', outcome: 'fled', foe: foe.name, credits: 0 });
      ctx.train('pilot', 40);
      ctx.progress({ encounters: 1 });
    }
  }

  return {
    /** Answers the encounter met on arrival: accept (pay, salvage, answer) or refuse (run, leave). */
    resolveEncounter(choice: EncounterChoice) {
      const met = state.encounter;
      if (!met) return;
      // Letting a hailed ship pass is no outcome at all.
      if (met.kind === 'vessel' && choice === 'refuse') {
        state.encounter = null;
        return ctx.say(null);
      }
      if (startFight(choice)) return ctx.say(null);
      const random = createRandom(hashSeed(seed, 'resolve', state.jumps, choice));
      const result = resolveEncounter(met, choice, state.ship, random);
      if (!result.ok) return ctx.say(result.reason);
      // Only a fine paid in full logs compliance: surrendering empty pockets earns no favour.
      const paidInFull = met.kind === 'patrol' && state.ship.credits >= met.fine;
      const hullBefore = state.ship.hull;
      state.ship = result.ship;
      if (!result.rescued) ctx.weathered(hullBefore);
      else ctx.fx({ kind: 'wrecked' });
      state.encounter = null;
      ctx.fx({ kind: 'notice', tone: result.tone, title: result.title, detail: result.detail });
      if (paidInFull) ctx.shiftReputation(met.factionId, 6);
      ctx.progress({ encounters: result.rescued ? 0 : 1 });
      ctx.say(null);
    },
    /**
     * Hails a merchant ship crossing the system, to look it over and choose: let it pass, or
     * attack. Only from orbit, with nothing else under way.
     */
    hailVessel(vesselId: string) {
      if (ctx.busy() || state.docked || state.mode.kind !== 'orbiting' || state.view !== 'system')
        return;
      const vessel = state.traffic.find((v) => v.id === vesselId);
      if (!vessel) return;
      state.encounter = { kind: 'vessel', vessel };
      ctx.say(null);
    },
    /**
     * Demands part of a hailed merchant's purse instead of fighting for all of it: a raid all the
     * same. A merchant that dares not fight pays `EXTORTION_SHARE` (and its power's warships may
     * still come); one that does fights back.
     */
    extortVessel() {
      const met = state.encounter;
      if (met?.kind !== 'vessel') return;
      const { vessel } = met;
      const foe = encounterFoe(state);
      const random = createRandom(hashSeed(seed, 'extort', vessel.id));
      if (!foe || !random.chance(yieldChance(state.ship, foe))) {
        state.battle = attack(vessel);
        state.encounter = null;
        return ctx.say(null);
      }
      const response = responseTo(vessel);
      raid(vessel);
      const taken = Math.round(vessel.purse * EXTORTION_SHARE);
      const credits = taken + prizeFor(vessel.factionId, taken);
      ctx.pay(-credits);
      ctx.progress({ plunder: credits, extortions: 1 });
      state.encounter = withHostileBounty(state, response);
      ctx.say(null);
    },
    /** Plays one round of the battle under way. */
    battleAction(action: BattleAction, target?: Subsystem) {
      const battle = state.battle;
      if (!battle || battle.outcome) return;
      const random = createRandom(hashSeed(seed, 'battle', state.jumps, battle.round, action));
      const result = battleRound(battle, state.ship, action, random, target);
      const hullBefore = state.ship.hull;
      state.battle = result.battle;
      state.ship = result.ship;
      ctx.weathered(hullBefore);
      if (result.battle.outcome) concludeBattle(result.battle);
      ctx.say(null);
    },
    /** Dismisses a finished battle's result; the warships a raid drew turn up now. */
    closeBattle() {
      const battle = state.battle;
      if (!battle?.outcome) return;
      state.battle = null;
      // A ship shot down was towed away: nobody is left to meet.
      if (battle.response && battle.outcome !== 'lost')
        state.encounter = withHostileBounty(state, battle.response);
      ctx.say(null);
    }
  };
}
