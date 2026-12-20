/**
 * Smooth, deterministic 2-D value noise for generation: the same seed and point always give the
 * same value. Integer hashing keeps it cheap enough to sample thousands of times per sector.
 */

/** A value in [0, 1) for a lattice point. */
function lattice(seed: number, ix: number, iy: number): number {
  let h = seed ^ Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Value noise in [0, 1) with features about one unit wide. */
export function valueNoise(seed: number, x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const top = lattice(seed, ix, iy) + (lattice(seed, ix + 1, iy) - lattice(seed, ix, iy)) * fx;
  const bottom =
    lattice(seed, ix, iy + 1) + (lattice(seed, ix + 1, iy + 1) - lattice(seed, ix, iy + 1)) * fx;
  return top + (bottom - top) * fy;
}

/** Two octaves of value noise, in [0, 1): broad shapes with a ragged edge. */
export function cloudNoise(seed: number, x: number, y: number): number {
  return (2 * valueNoise(seed, x, y) + valueNoise(seed ^ 0x5bd1e995, 2.3 * x, 2.3 * y)) / 3;
}
