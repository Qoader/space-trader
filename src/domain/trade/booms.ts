import { createRandom, hashSeed } from '../../core/random';
import { distance } from '../../core/vector';
import { GAS_COLOURS, type GasColour } from '../economy/resources';
import { shipStats, type Ship } from '../ship/ship';
import { systemsNear, type Galaxy } from '../world/galaxy';
import { systemBodies, type StarSystem } from '../world/system';

/**
 * A market boom: word spreads that a system's settlements pay far more than usual for one colour
 * of gas, for a limited number of jumps. Booms pull the captain across the map: buy the colour
 * where it is produced (a star's colour shows its gas) and race it there before the boom ends.
 */
export type Boom = {
  id: string;
  systemId: string;
  systemName: string;
  /** Never the colour the system produces: booms are for imports. */
  colour: GasColour;
  /** Sale prices of the colour there are multiplied by this. */
  factor: number;
  /** The boom ends once the jump counter passes this. */
  expires: number;
};

/** At most this many booms run at once, unless the captain's rank tracks more. */
export const MAX_BOOMS = 2;
/** Chance that an arrival starts a new boom when fewer than `MAX_BOOMS` run. */
const BOOM_CHANCE = 0.45;

const inhabited = (system: StarSystem) =>
  systemBodies(system).some((body) => body.civilization !== null);

/**
 * A boom that may start on arrival number `jumps` in `from`: in an inhabited system a few jumps
 * away, on a tier the engine reaches, away from those already booming. `force` skips the dice
 * (a new game always starts with one).
 */
export function rollBoom(
  galaxy: Galaxy,
  from: StarSystem,
  ship: Ship,
  jumps: number,
  running: readonly Boom[],
  force = false,
  max = MAX_BOOMS
): Boom | null {
  if (running.length >= max) return null;
  const random = createRandom(hashSeed(galaxy.seed, 'boom', jumps, from.id));
  if (!force && !random.chance(BOOM_CHANCE)) return null;
  const range = shipStats(ship).jumpRange;
  const candidates = systemsNear(galaxy, from.position, range * 4)
    .filter(
      (s) =>
        s.id !== from.id &&
        s.tier <= ship.parts.engine &&
        inhabited(s) &&
        distance(s.position, from.position) >= range * 1.2 &&
        !running.some((b) => b.systemId === s.id)
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  if (candidates.length === 0) return null;
  const target = random.pick(candidates);
  const colour = random.pick(GAS_COLOURS.filter((c) => target.economy.demand[c] !== 'produces'));
  const hops = Math.ceil(distance(from.position, target.position) / range);
  return {
    id: `${target.id}:${jumps}`,
    systemId: target.id,
    systemName: target.name,
    colour,
    factor: Math.round(random.range(1.6, 2.2) * 10) / 10,
    expires: jumps + 4 + hops * 2
  };
}

/** What a boom adds to sale prices of `colour` in `systemId`: 0 where none runs. */
export function boomBonus(booms: readonly Boom[], systemId: string, colour: GasColour): number {
  const boom = booms.find((b) => b.systemId === systemId && b.colour === colour);
  return boom ? boom.factor - 1 : 0;
}

export const boomEnded = (boom: Boom, jumps: number): boolean => jumps > boom.expires;
