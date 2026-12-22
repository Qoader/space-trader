import { remember } from '../../core/cache';
import { hslToRgb } from '../../core/color';
import { createRandom, hashSeed } from '../../core/random';
import { distance, type Vec2 } from '../../core/vector';
import { systemsNear, type Galaxy } from '../world/galaxy';
import {
  findRealm,
  FRONTIER_REACH,
  REALM_PLANETS,
  realmSpacing,
  realmsNear,
  regionAt,
  type Realm,
  type RealmSize
} from '../world/regions';
import { systemBodies, type StarSystem } from '../world/system';

/**
 * Factions: the powers that span many systems. Each grows in a realm (`world/regions.ts`) and
 * claims its inhabited systems nearest the realm's centre, up to the number of settled bodies its
 * size allows: a small faction 5–10, a medium one 10–20, a big one 20–50. Settlements beyond the
 * claim are independent: no faction protects them, so pirates roam there. Between realms lies no
 * man's land, where nobody lives at all.
 *
 * A faction's territory is the space around its claimed systems (a smooth blob, `territory.ts`),
 * which the galaxy map outlines in its colour. Neighbouring factions are at war, bound by a pact,
 * or indifferent, so helping one may anger another.
 *
 * Names, colours and claims come from the seed and the generated systems, outside generation:
 * only the realms themselves shape what a seed builds.
 */
export type Ethos = 'mercantile' | 'militarist' | 'scholarly' | 'zealot';

export type Faction = {
  /** Its realm's id: `r2_5`; the start faction is `r0_0`. */
  id: string;
  name: string;
  /** Map and badge colour, 0xrrggbb. */
  color: number;
  ethos: Ethos;
  /** Where its realm is centred: its claims grow from here. */
  capital: Vec2;
  realm: Realm;
};

export type Relation = 'war' | 'pact' | 'neutral';

export const ETHOS_INFO: Record<Ethos, { name: string; icon: string; likes: string }> = {
  mercantile: { name: 'Mercantile', icon: '⚖', likes: 'Trade with them' },
  militarist: { name: 'Militarist', icon: '⚔', likes: 'Fight pirates in their space' },
  scholarly: { name: 'Scholarly', icon: '✦', likes: 'Chart their systems' },
  zealot: { name: 'Zealot', icon: '☼', likes: 'Deliver their contracts' }
};

export const SIZE_INFO: Record<RealmSize, { name: string }> = {
  small: { name: 'Minor power' },
  medium: { name: 'Regional power' },
  big: { name: 'Great power' }
};

const ETHOS_IDS: readonly Ethos[] = ['mercantile', 'militarist', 'scholarly', 'zealot'];
const ROOTS = ['Vel', 'Ka', 'Zor', 'Thi', 'Oq', 'Lum', 'Sa', 'Nir', 'Du', 'Mae', 'Ex', 'Ran'];
const ENDS = ['ara', 'on', 'is', 'eth', 'ul', 'ix', 'ane', 'or'];
const TITLES: Record<Ethos, readonly string[]> = {
  mercantile: ['Combine', 'Trade League', 'Syndicate', 'Exchange'],
  militarist: ['Hegemony', 'Dominion', 'Iron Pact', 'Directorate'],
  scholarly: ['Concord', 'Academy', 'Archive', 'Collegium'],
  zealot: ['Ascendancy', 'Covenant', 'Choir', 'Pilgrimage']
};

const factionCache = new Map<string, Faction>();

/** The faction of a realm. */
export function factionOfRealm(seed: number, realm: Realm): Faction {
  return remember(factionCache, `${seed}:${realm.id}`, 1024, () => {
    const random = createRandom(hashSeed(seed, 'faction', realm.id));
    const ethos = random.pick(ETHOS_IDS);
    const name = `${random.pick(ROOTS)}${random.pick(ENDS)} ${random.pick(TITLES[ethos])}`;
    // Hues step by the golden angle around each ring, so neighbours rarely look alike.
    const hue = (realm.ring * 97 + realm.slot * 137.508 + random.range(-12, 12) + 720) % 360;
    return {
      id: realm.id,
      name,
      color: hslToRgb(hue, 0.78, 0.6),
      ethos,
      capital: realm.centre,
      realm
    };
  });
}

/** A faction by id (`r2_5`). */
export function findFaction(galaxy: Galaxy, id: string): Faction {
  const realm = findRealm(galaxy.seed, id);
  if (!realm) throw new Error(`Unknown faction ${id}`);
  return factionOfRealm(galaxy.seed, realm);
}

/** Every faction whose realm may reach within `radius` of `point`. */
export const factionsNear = (galaxy: Galaxy, point: Vec2, radius: number): Faction[] =>
  realmsNear(galaxy.seed, point, radius).map((realm) => factionOfRealm(galaxy.seed, realm));

const inhabitedBodies = (system: StarSystem): number =>
  systemBodies(system).filter((body) => body.civilization).length;

/** Fewest settled bodies that make a faction: a realm that musters fewer has none. */
export const MIN_FACTION_PLANETS = REALM_PLANETS.small[0];

/** A faction's size, by the settled bodies it holds. */
export const sizeFor = (planets: number): RealmSize =>
  planets > REALM_PLANETS.medium[1] ? 'big' : planets > REALM_PLANETS.small[1] ? 'medium' : 'small';

/** The systems a faction claims, nearest its capital first, and the settled bodies they hold. */
export type Claim = {
  faction: Faction;
  systems: StarSystem[];
  ids: ReadonlySet<string>;
  planets: number;
  /** Whether the faction exists at all: a realm that musters too few worlds leaves them independent. */
  exists: boolean;
  size: RealmSize;
  /** Inhabited systems near the claim that it does not hold: independents and other factions'. */
  others: StarSystem[];
};

const claimCache = new Map<string, Claim>();

/** Whether a faction's claim is already worked out (cheap: no scan). */
export const hasClaim = (galaxy: Galaxy, faction: Faction): boolean =>
  claimCache.has(`${galaxy.seed}:${faction.id}`);

/**
 * What a faction claims: the inhabited systems of its realm and frontier nearest its capital,
 * as long as their settled bodies stay within its size's maximum, until it holds its quota.
 */
export function claimOf(galaxy: Galaxy, faction: Faction): Claim {
  return remember(claimCache, `${galaxy.seed}:${faction.id}`, 256, () => {
    const { realm } = faction;
    const max = REALM_PLANETS.big[1];
    const around = systemsNear(galaxy, realm.centre, realm.radius * FRONTIER_REACH * 1.3).filter(
      (s) => inhabitedBodies(s) > 0
    );
    around.sort((a, b) => distance(a.position, realm.centre) - distance(b.position, realm.centre));
    const systems: StarSystem[] = [];
    const others: StarSystem[] = [];
    let planets = 0;
    for (const system of around) {
      const n = inhabitedBodies(system);
      const mine = regionAt(galaxy.seed, system.position).realm?.id === realm.id;
      if (mine && planets < realm.planets && planets + n <= max) {
        systems.push(system);
        planets += n;
      } else others.push(system);
    }
    const exists = planets >= MIN_FACTION_PLANETS;
    return {
      faction,
      systems: exists ? systems : [],
      ids: new Set(exists ? systems.map((s) => s.id) : []),
      planets: exists ? planets : 0,
      exists,
      size: sizeFor(planets),
      others: exists ? others : around
    };
  });
}

/** The faction a system's settlements answer to, or null if it is empty or independent. */
export function factionOf(galaxy: Galaxy, system: StarSystem): Faction | null {
  if (inhabitedBodies(system) === 0) return null;
  const realm = regionAt(galaxy.seed, system.position).realm;
  if (!realm) return null;
  const faction = factionOfRealm(galaxy.seed, realm);
  return claimOf(galaxy, faction).ids.has(system.id) ? faction : null;
}

/** What a power pays the first time the captain enters its territory, by the system's tier. */
export const firstContactReward = (tier: number): number =>
  Math.round((150 * 2.5 ** tier) / 10) * 10;

/** What independent worlds pay on top for imports: no tariffs, no questions asked. */
export const BLACK_MARKET_BONUS = 0.2;

/** Whether a system has settlements that answer to no faction. */
export const isIndependent = (galaxy: Galaxy, system: StarSystem): boolean =>
  inhabitedBodies(system) > 0 && factionOf(galaxy, system) === null;

/** A faction's capital: the claimed system nearest its realm's centre (null if none). */
export const capitalOf = (galaxy: Galaxy, faction: Faction): StarSystem | null =>
  claimOf(galaxy, faction).systems[0] ?? null;

/** Whether `system` is the capital of the faction it answers to. */
export function isCapital(galaxy: Galaxy, system: StarSystem): boolean {
  const faction = factionOf(galaxy, system);
  return faction !== null && capitalOf(galaxy, faction)?.id === system.id;
}

/** Whether two factions share a border, roughly: their realms are close around their rings. */
function adjacent(a: Faction, b: Faction): boolean {
  if (a.id === b.id) return false;
  const r = (Math.hypot(a.capital.x, a.capital.y) + Math.hypot(b.capital.x, b.capital.y)) / 2;
  return distance(a.capital, b.capital) < 1.45 * realmSpacing(r);
}

/**
 * Politics move on: every `ERA_JUMPS` jumps the captain makes, a new era re-rolls how neighbours
 * stand, so wars break out and pacts form over a long career.
 */
export const ERA_JUMPS = 40;
export const eraOf = (jumps: number): number => Math.floor(jumps / ERA_JUMPS);

/**
 * How two factions stand in political era `era`: only neighbours have relations; about a third
 * of them are at war at any time.
 */
export function relationBetween(seed: number, a: Faction, b: Faction, era = 0): Relation {
  if (!adjacent(a, b)) return 'neutral';
  const [x, y] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
  const stream =
    era === 0 ? hashSeed(seed, 'relation', x, y) : hashSeed(seed, 'relation', x, y, era);
  const roll = createRandom(stream).next();
  return roll < 0.33 ? 'war' : roll < 0.58 ? 'pact' : 'neutral';
}

/** A change between eras in how two factions stand. */
export type PoliticalNews = { a: Faction; b: Faction; from: Relation; to: Relation };

/**
 * What changed when era `era` began among the neighbours of `factions`: wars declared, pacts
 * signed, peace made. Each pair once.
 */
export function newsOfEra(
  galaxy: Galaxy,
  factions: readonly Faction[],
  era: number
): PoliticalNews[] {
  if (era === 0) return [];
  const news: PoliticalNews[] = [];
  const seen = new Set<string>();
  for (const faction of factions)
    for (const { faction: other } of neighbours(galaxy, faction, era)) {
      const key = faction.id < other.id ? `${faction.id}|${other.id}` : `${other.id}|${faction.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const from = relationBetween(galaxy.seed, faction, other, era - 1);
      const to = relationBetween(galaxy.seed, faction, other, era);
      if (from !== to) news.push({ a: faction, b: other, from, to });
    }
  return news;
}

/**
 * The realms around a faction that may hold its neighbours, without working out whether each
 * musters a faction at all: cheap, for warming their claims ahead of need.
 */
export function nearbyFactions(galaxy: Galaxy, faction: Faction): Faction[] {
  const r = Math.hypot(faction.capital.x, faction.capital.y);
  return factionsNear(galaxy, faction.capital, 0.5 * realmSpacing(r)).filter((other) =>
    adjacent(faction, other)
  );
}

/** The neighbours of a faction and how it stands with each. */
export function neighbours(
  galaxy: Galaxy,
  faction: Faction,
  era = 0
): { faction: Faction; relation: Relation }[] {
  const r = Math.hypot(faction.capital.x, faction.capital.y);
  return factionsNear(galaxy, faction.capital, 0.5 * realmSpacing(r))
    .filter((other) => adjacent(faction, other) && claimOf(galaxy, other).exists)
    .map((other) => ({
      faction: other,
      relation: relationBetween(galaxy.seed, faction, other, era)
    }));
}
