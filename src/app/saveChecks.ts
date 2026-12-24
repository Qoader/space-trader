import type { ShipMode } from '../domain/travel/flight';
import type { Ship } from '../domain/ship/ship';
import { isSlotId } from '../domain/ship/hulls';
import { isModule } from '../domain/ship/modules';
import { isHullId, isPaintId } from '../domain/ship/appearance';
import type { JumpInProgress } from './state';
import { newCareer, TRACK_IDS, type Career } from '../domain/career/career';
import type { Contract } from '../domain/trade/contracts';
import type { Encounter } from '../domain/travel/encounters';
import type { Battle } from '../domain/travel/combat';
import { MAX_OUTPOST_LEVEL, type Outpost } from '../domain/trade/outposts';
import type { Bounty } from '../domain/travel/bounties';
import { MAX_LEVEL, ROLE_IDS, type CrewMember } from '../domain/crew/crew';
import type { Cache } from '../domain/travel/caches';
import type { Vessel } from '../domain/travel/traffic';
import type { Marque } from '../domain/politics/marque';
import { MAX_STAKE, type Holding } from '../domain/economy/investments';
import { RESOURCE_IDS } from '../domain/economy/resources';

/** Checks that a stored save's parts have the shape the game expects. */

type Check<T> = (value: unknown) => value is T;

/** An array whose every item passes `check`. */
export const arrayOf =
  <T>(check: Check<T>): Check<T[]> =>
  (value): value is T[] =>
    Array.isArray(value) && value.every(check);

/** A record whose every value passes `check`. */
export const recordOf =
  <T>(check: Check<T>): Check<Record<string, T>> =>
  (value): value is Record<string, T> =>
    isRecord(value) && Object.values(value).every(check);

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isLevel = (value: unknown, max: number): boolean =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max;

export const isString = (value: unknown): value is string => typeof value === 'string';

const isCrewMember = (m: unknown): m is CrewMember =>
  isRecord(m) &&
  isString(m.id) &&
  isString(m.name) &&
  (ROLE_IDS as readonly unknown[]).includes(m.role) &&
  isLevel(m.level, MAX_LEVEL) &&
  isNumber(m.xp) &&
  isNumber(m.hue);

export const isCrew = arrayOf(isCrewMember);

export const isOutpost = (value: unknown): value is Outpost =>
  isRecord(value) &&
  ['planetId', 'planetName', 'systemId', 'systemName'].every((k) => typeof value[k] === 'string') &&
  ['red', 'green', 'blue'].includes(value.colour as string) &&
  ['systemTier', 'stored', 'asOf'].every((k) => isNumber(value[k])) &&
  typeof value.untapped === 'boolean' &&
  isLevel(value.level, MAX_OUTPOST_LEVEL);

const isBounty = (b: unknown): b is Bounty =>
  isRecord(b) &&
  ['id', 'target', 'systemId', 'systemName', 'factionId', 'factionName'].every((k) =>
    isString(b[k])
  ) &&
  ['reward', 'deadline', 'menace'].every((k) => isNumber(b[k]));

export const isBounties = arrayOf(isBounty);

export function isShip(value: unknown): value is Ship {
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

export function isMode(value: unknown): value is ShipMode {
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

/** Every career statistic a save must carry: those a new career starts with. */
const CAREER_STATS = Object.keys(newCareer().stats);

export function isCareer(value: unknown): value is Career {
  if (!isRecord(value)) return false;
  const { stats, levels } = value;
  return (
    isRecord(stats) &&
    CAREER_STATS.every((key) => isNumber(stats[key])) &&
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

export const isContracts = arrayOf(isContract);

const ENCOUNTER_KINDS: readonly unknown[] = [
  'pirates',
  'derelict',
  'storm',
  'beacon',
  'patrol',
  'skirmish',
  'wanted',
  'vessel',
  'reprisal',
  'hunter'
];

export const isBattle = (value: unknown): value is Battle | null =>
  value === null ||
  (isRecord(value) &&
    isRecord(value.foe) &&
    isNumber(value.foe.hull) &&
    isRecord(value.you) &&
    isRecord(value.them) &&
    isRecord(value.foe.fitted) &&
    (value.factionId === null || typeof value.factionId === 'string'));
export const isEncounter = (value: unknown): value is Encounter | null =>
  value === null || (isRecord(value) && ENCOUNTER_KINDS.includes(value.kind));

const CACHE_KINDS: readonly unknown[] = ['credits', 'gas'];
export const isCache = (value: unknown): value is Cache =>
  isRecord(value) && typeof value.planetId === 'string' && CACHE_KINDS.includes(value.kind);

export const isStringArray = arrayOf(isString);

const isVessel = (value: unknown): value is Vessel =>
  isRecord(value) &&
  ['id', 'kind', 'name', 'doctrine'].every((k) => isString(value[k])) &&
  ['purse', 'qty'].every((k) => isNumber(value[k])) &&
  typeof value.escorted === 'boolean' &&
  (value.factionId === null || isString(value.factionId)) &&
  (value.cargo === null || (RESOURCE_IDS as readonly unknown[]).includes(value.cargo)) &&
  isRecord(value.lane) &&
  ['angle', 'bend', 'period', 'phase'].every((k) =>
    isNumber((value.lane as Record<string, unknown>)[k])
  );

export const isTraffic = arrayOf(isVessel);

export const isMarque = (value: unknown): value is Marque =>
  isRecord(value) &&
  ['issuerId', 'issuerName', 'targetId', 'targetName'].every((k) => isString(value[k])) &&
  isNumber(value.expires);

export const isHolding = (value: unknown): value is Holding =>
  isRecord(value) &&
  ['planetId', 'factionId', 'planetName', 'systemName'].every(
    (key) => typeof value[key] === 'string'
  ) &&
  isNumber(value.techLevel) &&
  isLevel(value.level, MAX_STAKE);

export const isJump = (value: unknown): value is JumpInProgress | null =>
  value === null ||
  (isRecord(value) &&
    typeof value.fromSystemId === 'string' &&
    typeof value.toSystemId === 'string' &&
    isNumber(value.startedAt));
