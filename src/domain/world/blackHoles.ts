import { createRandom, hashSeed } from '../../core/random';
import { sectorStars, type Starfield } from './starfield';

/**
 * Where black holes are. They come in twins: diving into one comes out of the other, far away,
 * and diving into that one comes back. Sectors are grouped in blocks of `BLOCK` × `BLOCK`; each
 * block pairs up to two of its sectors lying `BLOCK - 1` sectors apart (280–400 ly), and in each
 * sector of a pair one star, drawn from the seed, becomes a black hole instead of a star system.
 * Blocks never overlap, so a sector holds at most one black hole and every twin is found from
 * its own block alone. The start sector never holds one.
 */

const BLOCK = 3;
/** Chance of a first pair in a block, then of a second one. */
const PAIR_CHANCES = [0.85, 0.4];

type Sector = { cx: number; cy: number };

/** The pairs of sectors a block joins with black holes. */
function blockPairs(seed: number, bx: number, by: number): [Sector, Sector][] {
  const random = createRandom(hashSeed(seed, 'black-holes', bx, by));
  const free: Sector[] = [];
  for (let i = 0; i < BLOCK; i++)
    for (let j = 0; j < BLOCK; j++) {
      const sector = { cx: bx * BLOCK + i, cy: by * BLOCK + j };
      if (sector.cx !== 0 || sector.cy !== 0) free.push(sector);
    }
  const pairs: [Sector, Sector][] = [];
  for (const chance of PAIR_CHANCES) {
    if (!random.chance(chance)) break;
    const [a] = free.splice(random.int(0, free.length - 1), 1);
    const far = free.filter(
      (s) => Math.max(Math.abs(s.cx - a!.cx), Math.abs(s.cy - a!.cy)) === BLOCK - 1
    );
    if (far.length === 0) break;
    const b = random.pick(far);
    free.splice(free.indexOf(b), 1);
    pairs.push([a!, b]);
  }
  return pairs;
}

/** The id of the star a paired sector turns into its black hole; null if its cell is empty. */
function holeStar(field: Starfield, { cx, cy }: Sector): string | null {
  const stars = sectorStars(field, cx, cy);
  if (stars.length === 0) return null;
  return stars[createRandom(hashSeed(field.seed, 'black-hole', cx, cy)).int(0, stars.length - 1)]!
    .id;
}

/**
 * The black hole of a sector, if it has one: the id of the star it replaces and the id of its
 * twin. A pair whose other sector is an empty cell (a rare void) has no black holes at all, so a
 * dive always has somewhere to come out.
 */
export function sectorBlackHole(
  field: Starfield,
  cx: number,
  cy: number
): { starId: string; twinId: string } | null {
  for (const [a, b] of blockPairs(field.seed, Math.floor(cx / BLOCK), Math.floor(cy / BLOCK))) {
    const own = a.cx === cx && a.cy === cy ? a : b.cx === cx && b.cy === cy ? b : null;
    if (!own) continue;
    const starId = holeStar(field, own);
    const twinId = holeStar(field, own === a ? b : a);
    return starId && twinId ? { starId, twinId } : null;
  }
  return null;
}
