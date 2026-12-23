import { roundTo } from '../../core/math';
import { createRandom, hashSeed } from '../../core/random';
import { distance } from '../../core/vector';
import { coreGrade, shipStats, type Ship } from '../ship/ship';
import { systemsNear, type Galaxy } from '../world/galaxy';
import type { StarSystem } from '../world/system';

/**
 * Bounties: settlements post a wanted pirate captain hiding in a system a few jumps away. Taking
 * one marks the system on the map (micro loop: plot the route); arriving there brings the
 * captain out for a fight against a tougher, named foe whose defeat pays far more than ordinary
 * pirates and wins the issuing faction's favour (session loop). A bounty runs out after a
 * number of jumps, like a contract.
 */
export type Bounty = {
  id: string;
  target: string;
  systemId: string;
  systemName: string;
  reward: number;
  /** The faction that posted it: winning raises the standing with it. */
  factionId: string;
  factionName: string;
  /** The bounty lapses once the jump counter passes this. */
  deadline: number;
  /** How much tougher than ordinary pirates the target is. */
  menace: number;
};

/** Bounties that may run at once. */
export const BOUNTY_SLOTS = 2;

const EPITHETS = ['the Butcher', 'Ninefingers', 'the Ghost', 'Blackheart', 'the Viper', 'Ironjaw'];
const NAMES = ['Kaz', 'Vrell', 'Morrow', 'Ysolde', 'Grieve', 'Tannis', 'Corvo', 'Hask'];

/**
 * The bounty a settlement posts on this visit, if any: more likely from militarist factions.
 * The target hides in a system the ship's engine reaches, one to three jumps away.
 */
export function bountyOffered(
  galaxy: Galaxy,
  from: StarSystem,
  stationId: string,
  visit: number,
  ship: Ship,
  faction: { id: string; name: string; militarist: boolean }
): Bounty | null {
  const random = createRandom(hashSeed(galaxy.seed, 'bounty', stationId, visit));
  if (!random.chance(faction.militarist ? 0.65 : 0.3)) return null;
  const range = shipStats(ship).jumpRange;
  const candidates = systemsNear(galaxy, from.position, range * 3)
    .filter((s) => s.id !== from.id && s.tier <= coreGrade(ship, 'engine'))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (candidates.length === 0) return null;
  const to = random.pick(candidates);
  const hops = Math.max(1, Math.ceil(distance(from.position, to.position) / range));
  const menace = random.range(1.2, 1.6);
  // Rewards follow the gas prices of the hideout's tier, like ordinary pirates' bounties.
  const scale = 10 ** to.tier;
  return {
    id: `${stationId}:${visit}:bounty`,
    target: `${random.pick(NAMES)} ${random.pick(EPITHETS)}`,
    systemId: to.id,
    systemName: to.name,
    reward: roundTo(random.range(350, 600) * scale * menace, 10),
    factionId: faction.id,
    factionName: faction.name,
    deadline: visit + hops * 2 + 3,
    menace
  };
}

export const bountyJumpsLeft = (bounty: Bounty, jumps: number): number => bounty.deadline - jumps;
export const bountyExpired = (bounty: Bounty, jumps: number): boolean =>
  bountyJumpsLeft(bounty, jumps) < 0;
