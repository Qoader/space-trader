import { remember } from '../../core/cache';
import { valueNoise } from '../../core/noise';
import { createRandom, hashSeed } from '../../core/random';
import type { Vec2 } from '../../core/vector';
import { MAX_TIER, nominalDensity, TIER_WIDTH } from './starfield';

/**
 * Where people live. Space is divided into realms, homelands that each grow one faction, laid
 * out on rings around the start: the start realm sits at the origin, and each ring further out
 * holds realms spaced and sized for its star density, so a realm holds about as many
 * settlements whether it lies near the start, where stars crowd, or in the thin outer tiers.
 *
 * Within a realm's radius most systems are settled; just beyond it lies a frontier of scattered
 * independent settlements and refineries; further out, and wherever a ring slot holds no realm,
 * is no man's land: stars and planets, but no settlement and no refinery.
 *
 * Generation asks `settlementAt` how likely a system is to be inhabited, so changing realms
 * changes what a seed builds: bump `GENERATOR_VERSION`.
 */
export type RealmSize = 'small' | 'medium' | 'big';

export type Realm = {
  /** Names its ring and slot: `r2_5`; the start realm is `r0_0`. */
  id: string;
  ring: number;
  slot: number;
  centre: Vec2;
  size: RealmSize;
  /** Inhabited bodies its faction claims, nearest the centre first. */
  planets: number;
  /** Most systems within this of the centre are settled. */
  radius: number;
};

/** How many inhabited bodies a faction of each size claims: [min, max]. */
export const REALM_PLANETS: Record<RealmSize, readonly [number, number]> = {
  small: [5, 10],
  medium: [10, 20],
  big: [20, 50]
};

/** Chance that a system inside a realm's radius is inhabited. */
export const REALM_SETTLEMENT = 0.45;
/** Chance that a frontier system (just beyond a realm) is inhabited, by an independent world. */
export const FRONTIER_SETTLEMENT = 0.025;
/** The frontier reaches this many realm radii from a realm's centre; beyond is no man's land. */
export const FRONTIER_REACH = 1.6;
/** Share of ring slots that hold no realm: wide stretches of no man's land. */
const EMPTY_SLOT_CHANCE = 0.22;
const SIZE_WEIGHTS: [RealmSize, number][] = [
  ['small', 0.42],
  ['medium', 0.36],
  ['big', 0.22]
];

/**
 * Systems per square light year in ordinary space at `r` light years from the start (the field
 * thins tier by tier, then stays even past the last tier), fitted to what the starfield grows.
 */
export function starDensityAt(r: number): number {
  const reach = Math.min(r, (MAX_TIER + 0.5) * TIER_WIDTH);
  return 0.0049 / (1 + reach / 180);
}

/** Inhabited bodies per inhabited system, on average. */
const BODIES_PER_SYSTEM = 1.15;
/** Settlements a realm's radius encloses, as a share of the planets its faction claims. */
const OVERSHOOT = 1.1;

/** Stars a realm's radius must enclose to hold about `planets` settled bodies. */
const starsFor = (planets: number) =>
  Math.ceil((OVERSHOOT * planets) / (REALM_SETTLEMENT * BODIES_PER_SYSTEM));

/**
 * The radius at which a realm centred `r` from the start would enclose `planets` settled bodies
 * in ordinary space: a model, used to lay out rings and to start the search for the real one.
 */
export const realmRadius = (r: number, planets: number): number =>
  Math.sqrt(starsFor(planets) / (Math.PI * starDensityAt(r)));

/**
 * The real radius of a realm: the model's, scaled by how crowded its heart is (the starfield's
 * noise, sampled around its centre), so dense clouds make compact realms and thin space
 * sprawling ones. Kept within half and twice the model, so nearby realms stay findable.
 */
function measuredRadius(seed: number, centre: Vec2, planets: number): number {
  const r = Math.hypot(centre.x, centre.y);
  const model = realmRadius(r, planets);
  const density = nominalDensity(seed, centre, 0.8 * model);
  const scale = Math.sqrt(starDensityAt(r) / density);
  return model * Math.max(0.5, Math.min(2, scale));
}

/** Spacing of realm centres around a ring at `r`: room for two big realms and their frontiers. */
export const realmSpacing = (r: number): number => 2.2 * realmRadius(r, REALM_PLANETS.big[1]);

type Ring = { radius: number; slots: number; offset: number };

const ringCache = new Map<number, Ring[]>();

/** The rings of realms of a seed, out to at least `r`. */
function ringsTo(seed: number, r: number): Ring[] {
  let rings = ringCache.get(seed);
  if (!rings) {
    rings = [{ radius: 0, slots: 1, offset: 0 }];
    ringCache.set(seed, rings);
    if (ringCache.size > 16) ringCache.delete(ringCache.keys().next().value!);
  }
  while (rings.at(-1)!.radius < r + 2 * realmSpacing(r)) {
    const last = rings.at(-1)!;
    const k = rings.length;
    // The first ring stands clear of the start realm's frontier; each next one a spacing out.
    const radius =
      k === 1
        ? FRONTIER_REACH * realmRadius(0, 45) + 0.5 * realmSpacing(1.2 * realmRadius(0, 45))
        : last.radius + 0.88 * realmSpacing(last.radius + 0.4 * realmSpacing(last.radius));
    const slots = Math.max(5, Math.round((2 * Math.PI * radius) / realmSpacing(radius)));
    const offset = createRandom(hashSeed(seed, 'ring', k)).range(0, 2 * Math.PI);
    rings.push({ radius, slots, offset });
  }
  return rings;
}

const realmCache = new Map<string, Realm | null>();

/** The realm in slot `slot` of ring `ring`, or null where the slot is no man's land. */
export function realmAt(seed: number, ring: number, slot: number): Realm | null {
  return remember(realmCache, `${seed}:${ring}:${slot}`, 1024, () => {
    if (ring === 0) {
      const random = createRandom(hashSeed(seed, 'realm', 0, 0));
      const planets = random.int(30, 45);
      return {
        id: 'r0_0',
        ring: 0,
        slot: 0,
        centre: { x: 0, y: 0 },
        size: 'big',
        planets,
        radius: measuredRadius(seed, { x: 0, y: 0 }, planets)
      };
    }
    const rings = ringsTo(seed, 0);
    while (rings.length <= ring) ringsTo(seed, rings.at(-1)!.radius + 1);
    const { radius: r, slots, offset } = rings[ring]!;
    const wrapped = ((slot % slots) + slots) % slots;
    const random = createRandom(hashSeed(seed, 'realm', ring, wrapped));
    if (random.chance(EMPTY_SLOT_CHANCE)) return null;
    let roll = random.next();
    const size = SIZE_WEIGHTS.find(([, w]) => (roll -= w) < 0)?.[0] ?? 'small';
    const [lo, hi] = REALM_PLANETS[size];
    const planets = random.int(lo, hi);
    const angle = offset + ((wrapped + 0.5 + random.range(-0.2, 0.2)) * 2 * Math.PI) / slots;
    const at = r + random.range(-0.12, 0.12) * realmSpacing(r);
    const centre = { x: Math.cos(angle) * at, y: Math.sin(angle) * at };
    return {
      id: `r${ring}_${wrapped}`,
      ring,
      slot: wrapped,
      centre,
      size,
      planets,
      radius: measuredRadius(seed, centre, planets)
    };
  });
}

/** A realm by id (`r2_5`), or null if its slot holds none. */
export function findRealm(seed: number, id: string): Realm | null {
  const match = /^r(\d+)_(\d+)$/.exec(id);
  if (!match) return null;
  return realmAt(seed, Number(match[1]), Number(match[2]));
}

/** Every realm whose centre may lie within `radius` of `point`, plus a margin of one ring. */
export function realmsNear(seed: number, point: Vec2, radius: number): Realm[] {
  const r = Math.hypot(point.x, point.y);
  const rings = ringsTo(seed, r + radius);
  const found: Realm[] = [];
  for (let k = 0; k < rings.length; k++) {
    const ring = rings[k]!;
    const reach = radius + realmSpacing(ring.radius) * 1.2;
    if (Math.abs(ring.radius - r) > reach) continue;
    if (k === 0) {
      found.push(realmAt(seed, 0, 0)!);
      continue;
    }
    // Slots whose angle falls within reach of the point's angle.
    const span = ring.slots;
    const halfAngle =
      r + ring.radius <= reach || ring.radius < 1
        ? Math.PI
        : Math.min(Math.PI, Math.asin(Math.min(1, reach / ring.radius)) + (2 * Math.PI) / span);
    const angle = Math.atan2(point.y, point.x);
    const centreSlot = ((angle - ring.offset) / (2 * Math.PI)) * span - 0.5;
    const n = Math.min(span, Math.ceil((halfAngle / (2 * Math.PI)) * span) + 1);
    const seen = new Set<number>();
    for (let d = -n; d <= n; d++) {
      const slot = (((Math.round(centreSlot) + d) % span) + span) % span;
      if (seen.has(slot)) continue;
      seen.add(slot);
      const realm = realmAt(seed, k, slot);
      if (realm) found.push(realm);
    }
  }
  return found;
}

/** Borders wave instead of following circles: distances are stretched by a slow noise field. */
function wobble(seed: number, p: Vec2): number {
  return 0.82 + 0.36 * valueNoise(hashSeed(seed, 'border'), p.x / 70, p.y / 70);
}

export type Region =
  | { kind: 'realm'; realm: Realm; reach: number }
  | { kind: 'frontier'; realm: Realm; reach: number }
  | { kind: 'void'; realm: null; reach: number };

/**
 * What kind of space `point` lies in: inside a realm, on a frontier, or in no man's land. The
 * realm is the one whose centre lies fewest of its own radii away (`reach`).
 */
export function regionAt(seed: number, point: Vec2): Region {
  let best: Realm | null = null;
  let bestReach = Infinity;
  for (const realm of realmsNear(seed, point, 0)) {
    const reach = Math.hypot(point.x - realm.centre.x, point.y - realm.centre.y) / realm.radius;
    if (reach < bestReach) {
      bestReach = reach;
      best = realm;
    }
  }
  const reach = bestReach * wobble(seed, point);
  if (best && reach < 1) return { kind: 'realm', realm: best, reach };
  if (best && reach < FRONTIER_REACH) return { kind: 'frontier', realm: best, reach };
  return { kind: 'void', realm: null, reach };
}

/** How likely a system at `point` is to be inhabited, and whether refineries may stand there. */
export function settlementAt(seed: number, point: Vec2): { chance: number; industry: boolean } {
  const region = regionAt(seed, point);
  if (region.kind === 'realm') return { chance: REALM_SETTLEMENT, industry: true };
  if (region.kind === 'frontier') return { chance: FRONTIER_SETTLEMENT, industry: true };
  return { chance: 0, industry: false };
}
