import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GENERATOR_VERSION, generateGalaxy, systemsNear } from './galaxy';

/**
 * What a seed builds, as a digest. A refactor must leave it unchanged; a deliberate change to the
 * generator must bump `GENERATOR_VERSION` and record the new digests here, so old saves are
 * discarded instead of pointing at systems that no longer exist.
 */
const DIGESTS: Record<number, Record<number, string>> = {
  // 9 added range tier 5, beyond the regions digested here.
  9: { 1: '231a52ba8d6227ef', 42: 'a8b2f767abb13052' },
  // 10 turned one star in some sectors into a black hole, twinned with another far away.
  10: { 1: 'bb017087f6ebb893', 42: '27e7b0eb3dbb71f4' },
  // 11 set the start civilization's tech level to 1 (seeds 1 and 42 already had it).
  11: { 1: 'bb017087f6ebb893', 42: '27e7b0eb3dbb71f4' },
  // 12 settled space by realms: dense around faction homelands, sparse on their frontiers,
  // empty (no settlement, no refinery) in the no man's land between them.
  12: { 1: '8bbdad56a478e97e', 42: '1721b1780c132496' }
};

function digest(seed: number): string {
  const galaxy = generateGalaxy(seed);
  const systems = [
    ...systemsNear(galaxy, { x: 0, y: 0 }, 120),
    ...systemsNear(galaxy, { x: 900, y: -700 }, 40)
  ].sort((a, b) => a.id.localeCompare(b.id));
  return createHash('sha256').update(JSON.stringify(systems)).digest('hex').slice(0, 16);
}

describe('galaxy generation', () => {
  it.each([1, 42])('builds the recorded galaxy for seed %i', (seed) => {
    expect(digest(seed)).toBe(DIGESTS[GENERATOR_VERSION]?.[seed]);
  });
});
