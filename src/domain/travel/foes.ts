import { roundTo } from '../../core/math';
import type { Random } from '../../core/random';
import type { ResourceId } from '../economy/resources';
import type { ShipLook } from '../ship/appearance';
import { buildFor, type DoctrineId } from '../ship/doctrines';
import { HULLS } from '../ship/hulls';
import { MAX_GRADE } from '../ship/modules';
import { loadoutStats, type Fitted, type ShipStats } from '../ship/ship';

/**
 * The ships the captain fights: pirates, patrols, the merchants a pirate captain preys on and the
 * bounty hunters who come for one, built to a doctrine and scaled to a tier.
 */

export type FoeKind = 'pirates' | 'patrol' | 'merchant' | 'hunter';

/** How hard each kind hits and how much hull it carries, before menace. */
const STRENGTH: Record<FoeKind, number> = { pirates: 1, patrol: 1.25, merchant: 0.7, hunter: 1.1 };

export type Foe = {
  kind: FoeKind;
  name: string;
  /** The doctrine its ship was built to. */
  doctrine: DoctrineId;
  look: ShipLook;
  fitted: Fitted;
  hull: number;
  maxHull: number;
  /** Multiplies every shot: keeps foes of every build in step with their system's tier. */
  power: number;
  /** Multiplies its shield capacity likewise. */
  shieldScale: number;
  /** A wanted captain fights to the end instead of fleeing. */
  fearless?: boolean;
  /** A merchant's cargo: what a raid may haul aboard. */
  hold?: { resource: ResourceId; qty: number };
};

/**
 * A reward set at a region's prices, for beating a foe built `grades` tiers above the region:
 * ten times more per grade, like the gas, so a heavier ship stays worth the fight.
 */
export const heavierReward = (reward: number, grades: number): number =>
  grades > 0 ? roundTo(reward * 10 ** grades, 10) : reward;

const PIRATE_NAMES = ['Red Talon', 'Void Jackal', 'Rust Widow', 'Grin Reaper', 'Black Comet'];

/** A foe's stats: its loadout's, with its shield scaled. */
export function foeStats(foe: Foe): ShipStats {
  const stats = loadoutStats({ hull: foe.look.hull, fitted: foe.fitted });
  return { ...stats, shield: Math.round(stats.shield * foe.shieldScale), maxHull: foe.maxHull };
}

/**
 * A foe for a system of range tier `tier` (at most `MAX_GRADE`), built to `doctrine`. Its build
 * decides how it fights; its strength is scaled to the tier (patrols and wanted captains hit
 * harder). Its modules are `upgrade` grades above the tier: one for a foe of menace, unless given.
 */
export function makeFoe(
  random: Random,
  kind: FoeKind,
  tier: number,
  doctrine: DoctrineId,
  name?: string,
  menace = 1,
  upgrade = menace > 1 ? 1 : 0
): Foe {
  tier = Math.min(MAX_GRADE, tier);
  const k = STRENGTH[kind] * menace;
  const grade = Math.min(MAX_GRADE, tier + upgrade);
  const build = buildFor(doctrine, grade, random);
  const stats = loadoutStats(build);
  const armour = build.fitted.armour?.grade ?? 0;
  const maxHull = Math.round(
    (50 + 40 * tier) *
      k *
      (HULLS[build.hull].hull / 115) *
      (1 + 0.15 * armour) *
      random.range(0.85, 1.15)
  );
  // A full volley lands near the tier's norm, a little more for more guns.
  const norm = (10 + 8 * tier) * k * (1 + 0.15 * (stats.weapons.length - 1));
  return {
    kind,
    name: name ?? random.pick(PIRATE_NAMES),
    doctrine,
    look: build.look,
    fitted: build.fitted,
    hull: maxHull,
    maxHull,
    power: stats.attack > 0 ? norm / stats.attack : 1,
    shieldScale: 0.8 * k,
    fearless: menace > 1
  };
}
