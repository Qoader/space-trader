import { findFaction } from '../../domain/politics/factions';
import { crewBonus } from '../../domain/crew/crew';
import type { EncounterChoice } from '../../domain/travel/encounters';
import { rescue, RESCUE_DETAIL, resolveEncounter } from '../../domain/travel/encounterOutcomes';
import {
  battlePayout,
  battleRound,
  startBattle,
  type Battle,
  type BattleAction,
  type Subsystem
} from '../../domain/travel/combat';
import { createRandom, hashSeed } from '../../core/random';
import { shipStats } from '../../domain/ship/ship';
import { encounterFoe } from '../foes';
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
    } else if (choice === 'refuse' && encounter.kind === 'pirates') {
      battle = fight({
        bounty: encounter.bounty,
        escape: encounter.escape,
        factionId: localTerritory(state)?.id ?? null
      });
    } else if (choice === 'refuse' && encounter.kind === 'patrol') {
      battle = fight({
        bounty: Math.round(encounter.fine * 0.8),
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
      // Pirates downed please the local power; downing a patrol angers its own.
      const militarist =
        factionId !== null && findFaction(galaxy, factionId).ethos === 'militarist';
      const rep = foe.kind === 'pirates' ? (militarist ? 8 : 4) : -8;
      if (factionId) ctx.shiftReputation(factionId, won ? rep : rep / 2);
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
    /** Dismisses a finished battle's result. */
    closeBattle() {
      if (!state.battle?.outcome) return;
      state.battle = null;
      ctx.say(null);
    }
  };
}
