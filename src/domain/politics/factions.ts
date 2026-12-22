import { remember } from '../../core/cache';
import { hslToRgb } from '../../core/color';
import { createRandom, hashSeed } from '../../core/random';
import type { Vec2 } from '../../core/vector';
import { systemBodies, type StarSystem } from '../world/system';

/**
 * Factions: the powers that span many systems. Space is split into faction territories around
 * capitals scattered on a coarse grid (a Voronoi diagram with wavy borders); every settlement in
 * a territory answers to its faction. Neighbouring factions are at war, bound by a pact, or
 * indifferent, so helping one may anger another.
 *
 * Computed from the galaxy's seed alone, outside generation: changing factions moves no star,
 * planet or civilization, and needs no `GENERATOR_VERSION` bump.
 */
export type Ethos = 'mercantile' | 'militarist' | 'scholarly' | 'zealot';

export type Faction = {
  /** Names its capital's grid cell: `f2_-1`. */
  id: string;
  name: string;
  /** Map and badge colour, 0xrrggbb. */
  color: number;
  ethos: Ethos;
  capital: Vec2;
  cell: { i: number; j: number };
};

export type Relation = 'war' | 'pact' | 'neutral';

/** Spacing of faction capitals, in light years: a territory spans about this much. */
export const FACTION_CELL = 130;

export const ETHOS_INFO: Record<Ethos, { name: string; icon: string; likes: string }> = {
  mercantile: { name: 'Mercantile', icon: '⚖', likes: 'Trade with them' },
  militarist: { name: 'Militarist', icon: '⚔', likes: 'Fight pirates in their space' },
  scholarly: { name: 'Scholarly', icon: '✦', likes: 'Chart their systems' },
  zealot: { name: 'Zealot', icon: '☼', likes: 'Deliver their contracts' }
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

/** The faction whose capital sits in grid cell (i, j). */
export function factionInCell(seed: number, i: number, j: number): Faction {
  return remember(factionCache, `${seed}:${i},${j}`, 512, () => {
    const random = createRandom(hashSeed(seed, 'faction', i, j));
    const ethos = random.pick(ETHOS_IDS);
    const name = `${random.pick(ROOTS)}${random.pick(ENDS)} ${random.pick(TITLES[ethos])}`;
    return {
      id: `f${i}_${j}`,
      name,
      color: hslToRgb(random.range(0, 360), 0.75, 0.62),
      ethos,
      capital: {
        x: (i + random.range(-0.35, 0.35)) * FACTION_CELL,
        y: (j + random.range(-0.35, 0.35)) * FACTION_CELL
      },
      cell: { i, j }
    };
  });
}

/** Borders wave instead of running straight: the point is nudged before the nearest capital wins. */
function warp(seed: number, p: Vec2): Vec2 {
  const a = (seed % 997) / 97;
  return {
    x: p.x + 22 * Math.sin(p.y / 37 + a) + 9 * Math.sin(p.y / 13 - a),
    y: p.y + 22 * Math.cos(p.x / 41 - a) + 9 * Math.cos(p.x / 11 + a)
  };
}

/** The faction whose territory holds `point`. */
export function factionAt(seed: number, point: Vec2): Faction {
  const p = warp(seed, point);
  const ci = Math.round(p.x / FACTION_CELL);
  const cj = Math.round(p.y / FACTION_CELL);
  let best: Faction | null = null;
  let bestD = Infinity;
  for (let di = -1; di <= 1; di++)
    for (let dj = -1; dj <= 1; dj++) {
      const f = factionInCell(seed, ci + di, cj + dj);
      const d = (f.capital.x - p.x) ** 2 + (f.capital.y - p.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = f;
      }
    }
  return best!;
}

/** The faction a system's settlements answer to, or null where nobody lives. */
export function factionOf(seed: number, system: StarSystem): Faction | null {
  return systemBodies(system).some((b) => b.civilization) ? factionAt(seed, system.position) : null;
}

/** The faction holding the territory a system lies in, inhabited or not. */
export const territoryOf = (seed: number, system: StarSystem): Faction =>
  factionAt(seed, system.position);

/** Whether two factions share a border, roughly: their capitals sit in neighbouring cells. */
const adjacent = (a: Faction, b: Faction) =>
  a.id !== b.id && Math.abs(a.cell.i - b.cell.i) <= 1 && Math.abs(a.cell.j - b.cell.j) <= 1;

/** How two factions stand: only neighbours have relations; a third of them are at war. */
export function relationBetween(seed: number, a: Faction, b: Faction): Relation {
  if (!adjacent(a, b)) return 'neutral';
  const [x, y] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
  const roll = createRandom(hashSeed(seed, 'relation', x, y)).next();
  return roll < 0.33 ? 'war' : roll < 0.58 ? 'pact' : 'neutral';
}

/** The neighbours of a faction and how it stands with each. */
export function neighbours(
  seed: number,
  faction: Faction
): { faction: Faction; relation: Relation }[] {
  const found: { faction: Faction; relation: Relation }[] = [];
  for (let di = -1; di <= 1; di++)
    for (let dj = -1; dj <= 1; dj++) {
      if (di === 0 && dj === 0) continue;
      const other = factionInCell(seed, faction.cell.i + di, faction.cell.j + dj);
      found.push({ faction: other, relation: relationBetween(seed, faction, other) });
    }
  return found;
}

/** A faction by id (`f2_-1`). */
export function findFaction(seed: number, id: string): Faction {
  const match = /^f(-?\d+)_(-?\d+)$/.exec(id);
  if (!match) throw new Error(`Unknown faction ${id}`);
  return factionInCell(seed, Number(match[1]), Number(match[2]));
}
