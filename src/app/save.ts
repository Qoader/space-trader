import { GENERATOR_VERSION } from '../domain/world/galaxy';
import type { ShipMode } from '../domain/travel/flight';
import type { SystemStocks } from '../domain/trade/market';
import type { Ship } from '../domain/ship/ship';
import type { GameState, JumpInProgress, View } from './state';
import type { Career } from '../domain/career/career';
import type { Contract } from '../domain/trade/contracts';
import type { Encounter } from '../domain/travel/encounters';
import type { Battle } from '../domain/travel/combat';
import type { Outpost } from '../domain/trade/outposts';
import type { Bounty } from '../domain/travel/bounties';
import type { CrewMember, Recruit } from '../domain/crew/crew';
import type { Cache } from '../domain/travel/caches';
import type { Vessel } from '../domain/travel/traffic';
import type { Marque } from '../domain/politics/marque';
import type { Holding } from '../domain/economy/investments';
import { migrate } from './saveMigrations';
import {
  arrayOf,
  isBattle,
  isBounties,
  isCache,
  isCareer,
  isContracts,
  isCrew,
  isEncounter,
  isHolding,
  isJump,
  isMode,
  isNumber,
  isOutpost,
  isRecord,
  isShip,
  isString,
  isStringArray,
  isTraffic,
  isMarque,
  recordOf
} from './saveChecks';

/** Bump when `SavedGame` or anything it holds (e.g. `Ship`) changes shape. */
export const SAVE_VERSION = 30;

/**
 * A game session as stored between visits: the whole state except the galaxy, which is rebuilt
 * from its seed, and the transient message and map selection.
 */
export type SavedGame = {
  saveVersion: number;
  /** The galaxy generator the seed was played with: another version builds another galaxy. */
  generatorVersion: number;
  seed: number;
  time: number;
  systemId: string;
  mode: ShipMode;
  docked: boolean;
  view: View;
  jump: JumpInProgress | null;
  ship: Ship;
  visited: string[];
  known: string[];
  jumps: number;
  stocks: SystemStocks;
  career: Career;
  contracts: Contract[];
  offers: Record<string, Contract[]>;
  encounter: Encounter | null;
  caches: Cache[];
  traffic: Vessel[];
  infamy: number;
  marques: Marque[];
  holdings: Holding[];
  achievements: string[];
  reputation: Record<string, number>;
  contacts: string[];
  battle: Battle | null;
  crew: CrewMember[];
  recruits: Record<string, Recruit[]>;
  soldOut: Record<string, string[]>;
  outposts: Outpost[];
  bounties: Bounty[];
  bountyOffers: Record<string, Bounty[]>;
};

export function saveGame(state: GameState): SavedGame {
  return {
    saveVersion: SAVE_VERSION,
    generatorVersion: GENERATOR_VERSION,
    seed: state.galaxy.seed,
    time: state.time,
    systemId: state.systemId,
    mode: state.mode,
    docked: state.docked,
    view: state.view,
    jump: state.jump,
    ship: state.ship,
    visited: [...state.visited],
    known: [...state.known],
    jumps: state.jumps,
    stocks: state.stocks,
    career: state.career,
    contracts: state.contracts,
    offers: state.offers,
    encounter: state.encounter,
    caches: state.caches,
    traffic: state.traffic,
    infamy: state.infamy,
    marques: state.marques,
    holdings: state.holdings,
    achievements: [...state.achievements],
    reputation: state.reputation,
    contacts: [...state.contacts],
    battle: state.battle,
    crew: state.crew,
    recruits: state.recruits,
    soldOut: state.soldOut,
    outposts: state.outposts,
    bounties: state.bounties,
    bountyOffers: state.bountyOffers
  };
}

/**
 * Reads a stored save back, or null when it is missing, corrupt, or from another save or
 * generator version. Ids are checked against the galaxy when the controller restores it.
 */
export function parseSave(text: string | null): SavedGame | null {
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  migrate(value);
  const valid =
    value.saveVersion === SAVE_VERSION &&
    value.generatorVersion === GENERATOR_VERSION &&
    Number.isInteger(value.seed) &&
    (value.seed as number) > 0 &&
    isNumber(value.time) &&
    isString(value.systemId) &&
    isMode(value.mode) &&
    typeof value.docked === 'boolean' &&
    (value.view === 'system' || value.view === 'galaxy') &&
    isJump(value.jump) &&
    isShip(value.ship) &&
    isStringArray(value.visited) &&
    isStringArray(value.known) &&
    Number.isInteger(value.jumps) &&
    recordOf(recordOf(isNumber))(value.stocks) &&
    isCareer(value.career) &&
    isContracts(value.contracts) &&
    recordOf(isContracts)(value.offers) &&
    isEncounter(value.encounter) &&
    arrayOf(isCache)(value.caches) &&
    isTraffic(value.traffic) &&
    isNumber(value.infamy) &&
    arrayOf(isMarque)(value.marques) &&
    arrayOf(isHolding)(value.holdings) &&
    isStringArray(value.achievements) &&
    isStringArray(value.contacts) &&
    recordOf(isNumber)(value.reputation) &&
    isBattle(value.battle) &&
    isCrew(value.crew) &&
    recordOf(isCrew)(value.recruits) &&
    recordOf(isStringArray)(value.soldOut) &&
    arrayOf(isOutpost)(value.outposts) &&
    isBounties(value.bounties) &&
    recordOf(isBounties)(value.bountyOffers);
  return valid ? (value as SavedGame) : null;
}
