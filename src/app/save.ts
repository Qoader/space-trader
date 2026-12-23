import { GENERATOR_VERSION } from '../domain/world/galaxy';
import type { ShipMode } from '../domain/travel/flight';
import type { SystemStocks } from '../domain/trade/market';
import { type Ship } from '../domain/ship/ship';
import { isSlotId } from '../domain/ship/hulls';
import { isModule } from '../domain/ship/modules';
import { isHullId, isPaintId } from '../domain/ship/appearance';
import type { GameState, JumpInProgress, View } from './state';
import { TRACK_IDS, type Career } from '../domain/career/career';
import type { Contract } from '../domain/trade/contracts';
import type { Encounter } from '../domain/travel/encounters';
import type { Battle } from '../domain/travel/combat';
import { MAX_OUTPOST_LEVEL, type Outpost } from '../domain/trade/outposts';
import type { Bounty } from '../domain/travel/bounties';
import { MAX_LEVEL, ROLE_IDS, type CrewMember, type Recruit } from '../domain/crew/crew';

import type { Cache } from '../domain/travel/caches';
import { MAX_STAKE, type Holding } from '../domain/economy/investments';
import { RESOURCE_IDS } from '../domain/economy/resources';

/** Bump when `SavedGame` or anything it holds (e.g. `Ship`) changes shape. */
export const SAVE_VERSION = 27;

/**
 * Upgrades a save from the version it names to the next, adding what that version introduced
 * with its starting value, so new state need not wipe a captain's progress. Only shape changes
 * that have a sensible default belong here; anything else stays a plain bump.
 */
const MIGRATIONS: Record<number, (save: Record<string, unknown>) => void> = {
  16: (save) => {
    save.reputation = {};
  },
  17: (save) => {
    const ship = save.ship as { parts?: Record<string, number> } | undefined;
    if (ship?.parts) ship.parts.weapons = 0;
    save.battle = null;
    const career = save.career as { stats?: Record<string, number> } | undefined;
    if (career?.stats) career.stats.victories = 0;
  },
  18: (save) => {
    save.crew = [];
    save.recruits = {};
  },
  19: (save) => {
    const career = save.career as { stats?: Record<string, number> } | undefined;
    if (career?.stats) career.stats.warps = 0;
  },
  20: (save) => {
    save.outposts = [];
  },
  21: (save) => {
    save.bounties = [];
    save.bountyOffers = {};
    const career = save.career as { stats?: Record<string, number> } | undefined;
    if (career?.stats) career.stats.bounties = 0;
  },
  22: (save) => {
    // Experience, ranks, the trade streak, market booms and nav-data caches were removed.
    const career = save.career as Record<string, unknown> | undefined;
    if (career) delete career.xp;
    delete save.streak;
    delete save.booms;
    if (Array.isArray(save.caches))
      save.caches = save.caches.filter((c) => (c as { kind?: unknown }).kind !== 'data');
  },
  23: (save) => {
    // Stakes name the faction that sold them; outposts know whether their fields are untapped.
    if (Array.isArray(save.holdings))
      for (const h of save.holdings as Record<string, unknown>[]) h.factionId ??= '';
    if (Array.isArray(save.outposts))
      for (const o of save.outposts as Record<string, unknown>[]) o.untapped ??= false;
  },
  24: (save) => {
    // Every faction already met counts as contacted: first contact pays only for new ones.
    save.contacts = Object.keys((save.reputation as Record<string, number> | undefined) ?? {});
  },
  25: (save) => {
    // Parts became modules: each slot's grade becomes the module of that grade, the hull frame
    // decides the slots, and shipyards sell modules without limit.
    const ship = save.ship as Record<string, unknown> | undefined;
    const parts = ship?.parts as Record<string, number> | undefined;
    if (ship && parts) {
      const fitted: Record<string, { type: string; grade: number }> = {
        engine: { type: 'drive', grade: parts.engine ?? 0 },
        armour: { type: 'plating', grade: parts.hull ?? 0 },
        cargo: { type: 'hold', grade: parts.cargo ?? 0 },
        containment: { type: 'tank', grade: parts.containment ?? 0 },
        sensors: { type: 'scanner', grade: parts.sensors ?? 0 },
        weapon1: { type: 'laser', grade: parts.weapons ?? 0 }
      };
      ship.fitted = fitted;
      ship.stored = [];
      delete ship.parts;
    }
    delete save.soldParts;
    // A battle saved under the old rules is called off.
    save.battle = null;
  },
  26: (save) => {
    // Anomalies were removed: their count and achievement go.
    const career = save.career as { stats?: Record<string, unknown> } | undefined;
    if (career?.stats) delete career.stats.anomalies;
    if (Array.isArray(save.achievements))
      save.achievements = save.achievements.filter((id) => id !== 'anomaly-3');
  }
};

function migrate(save: Record<string, unknown>) {
  while (typeof save.saveVersion === 'number' && MIGRATIONS[save.saveVersion]) {
    MIGRATIONS[save.saveVersion]!(save);
    save.saveVersion++;
  }
}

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
  holdings: Holding[];
  achievements: string[];
  reputation: Record<string, number>;
  contacts: string[];
  battle: Battle | null;
  crew: CrewMember[];
  recruits: Record<string, Recruit[]>;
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
    holdings: state.holdings,
    achievements: [...state.achievements],
    reputation: state.reputation,
    contacts: [...state.contacts],
    battle: state.battle,
    crew: state.crew,
    recruits: state.recruits,
    outposts: state.outposts,
    bounties: state.bounties,
    bountyOffers: state.bountyOffers
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isCrew = (value: unknown): value is CrewMember[] =>
  Array.isArray(value) &&
  value.every(
    (m) =>
      isRecord(m) &&
      typeof m.id === 'string' &&
      typeof m.name === 'string' &&
      (ROLE_IDS as readonly unknown[]).includes(m.role) &&
      Number.isInteger(m.level) &&
      (m.level as number) >= 1 &&
      (m.level as number) <= MAX_LEVEL &&
      isNumber(m.xp) &&
      isNumber(m.hue)
  );

const isOutpost = (value: unknown): value is Outpost =>
  isRecord(value) &&
  ['planetId', 'planetName', 'systemId', 'systemName'].every((k) => typeof value[k] === 'string') &&
  ['red', 'green', 'blue'].includes(value.colour as string) &&
  ['systemTier', 'stored', 'asOf'].every((k) => isNumber(value[k])) &&
  typeof value.untapped === 'boolean' &&
  Number.isInteger(value.level) &&
  (value.level as number) >= 1 &&
  (value.level as number) <= MAX_OUTPOST_LEVEL;

const isBounties = (value: unknown): value is Bounty[] =>
  Array.isArray(value) &&
  value.every(
    (b) =>
      isRecord(b) &&
      ['id', 'target', 'systemId', 'systemName', 'factionId', 'factionName'].every(
        (k) => typeof b[k] === 'string'
      ) &&
      ['reward', 'deadline', 'menace'].every((k) => isNumber(b[k]))
  );

function isShip(value: unknown): value is Ship {
  if (!isRecord(value)) return false;
  const { credits, hull, cargo, paid, fitted, stored, look } = value;
  return (
    isNumber(credits) &&
    isNumber(hull) &&
    isRecord(cargo) &&
    Object.values(cargo).every(isNumber) &&
    isRecord(paid) &&
    isRecord(fitted) &&
    Object.entries(fitted).every(([slot, module]) => isSlotId(slot) && isModule(module)) &&
    ['engine', 'armour', 'cargo', 'containment', 'sensors'].every((slot) => slot in fitted) &&
    Array.isArray(stored) &&
    stored.every(isModule) &&
    isRecord(look) &&
    isHullId(look.hull) &&
    isPaintId(look.paint) &&
    isPaintId(look.accent)
  );
}

function isMode(value: unknown): value is ShipMode {
  if (!isRecord(value)) return false;
  if (value.kind === 'orbiting') return typeof value.planetId === 'string' && isNumber(value.phase);
  return (
    value.kind === 'flying' &&
    isRecord(value.target) &&
    typeof value.target.planetId === 'string' &&
    isRecord(value.from) &&
    isNumber(value.from.x) &&
    isNumber(value.from.y) &&
    [value.startedAt, value.duration, value.bend, value.approach].every(isNumber)
  );
}

function isCareer(value: unknown): value is Career {
  if (!isRecord(value)) return false;
  const { stats, levels } = value;
  return (
    isRecord(stats) &&
    [
      'profit',
      'sales',
      'visited',
      'farthest',
      'parts',
      'contracts',
      'bestSale',
      'rushes',
      'encounters',
      'victories',
      'warps',
      'bounties'
    ].every((key) => isNumber(stats[key])) &&
    isRecord(levels) &&
    TRACK_IDS.every((id) => Number.isInteger(levels[id]) && (levels[id] as number) >= 0)
  );
}

const isContract = (value: unknown): value is Contract =>
  isRecord(value) &&
  ['id', 'fromName', 'toSystemId', 'toName'].every((key) => typeof value[key] === 'string') &&
  (RESOURCE_IDS as readonly unknown[]).includes(value.resource) &&
  ['qty', 'reward', 'deadline', 'hops'].every((key) => isNumber(value[key])) &&
  typeof value.rush === 'boolean';

const isContracts = (value: unknown): value is Contract[] =>
  Array.isArray(value) && value.every(isContract);

const ENCOUNTER_KINDS: readonly unknown[] = [
  'pirates',
  'derelict',
  'storm',
  'beacon',
  'patrol',
  'skirmish',
  'wanted'
];

const isBattle = (value: unknown): value is Battle | null =>
  value === null ||
  (isRecord(value) &&
    isRecord(value.foe) &&
    isNumber(value.foe.hull) &&
    isRecord(value.you) &&
    isRecord(value.them) &&
    isRecord(value.foe.fitted) &&
    (value.factionId === null || typeof value.factionId === 'string'));
const isEncounter = (value: unknown): value is Encounter | null =>
  value === null || (isRecord(value) && ENCOUNTER_KINDS.includes(value.kind));

const CACHE_KINDS: readonly unknown[] = ['credits', 'gas'];
const isCache = (value: unknown): value is Cache =>
  isRecord(value) && typeof value.planetId === 'string' && CACHE_KINDS.includes(value.kind);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const isHolding = (value: unknown): value is Holding =>
  isRecord(value) &&
  ['planetId', 'factionId', 'planetName', 'systemName'].every(
    (key) => typeof value[key] === 'string'
  ) &&
  isNumber(value.techLevel) &&
  Number.isInteger(value.level) &&
  (value.level as number) >= 1 &&
  (value.level as number) <= MAX_STAKE;

const isJump = (value: unknown): value is JumpInProgress | null =>
  value === null ||
  (isRecord(value) &&
    typeof value.fromSystemId === 'string' &&
    typeof value.toSystemId === 'string' &&
    isNumber(value.startedAt));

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
    typeof value.systemId === 'string' &&
    isMode(value.mode) &&
    typeof value.docked === 'boolean' &&
    (value.view === 'system' || value.view === 'galaxy') &&
    isJump(value.jump) &&
    isShip(value.ship) &&
    Array.isArray(value.visited) &&
    value.visited.every((id) => typeof id === 'string') &&
    Array.isArray(value.known) &&
    value.known.every((id) => typeof id === 'string') &&
    Number.isInteger(value.jumps) &&
    isRecord(value.stocks) &&
    Object.values(value.stocks).every((s) => isRecord(s) && Object.values(s).every(isNumber)) &&
    isCareer(value.career) &&
    isContracts(value.contracts) &&
    isRecord(value.offers) &&
    Object.values(value.offers).every(isContracts) &&
    isEncounter(value.encounter) &&
    Array.isArray(value.caches) &&
    value.caches.every(isCache) &&
    Array.isArray(value.holdings) &&
    value.holdings.every(isHolding) &&
    isStringArray(value.achievements) &&
    isStringArray(value.contacts) &&
    isRecord(value.reputation) &&
    Object.values(value.reputation).every(isNumber) &&
    isBattle(value.battle) &&
    isCrew(value.crew) &&
    isRecord(value.recruits) &&
    Object.values(value.recruits).every(isCrew) &&
    Array.isArray(value.outposts) &&
    value.outposts.every(isOutpost) &&
    isBounties(value.bounties) &&
    isRecord(value.bountyOffers) &&
    Object.values(value.bountyOffers).every(isBounties);
  return valid ? (value as SavedGame) : null;
}
