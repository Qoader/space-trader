import { describe, expect, it } from 'vitest';
import { createShip } from '../ship/ship';
import { generateGalaxy, startingPlanet, systemsNear } from '../world/galaxy';
import { systemBodies } from '../world/system';
import {
  buildOutpost,
  MAX_OUTPOST_LEVEL,
  outpostCost,
  tierOf,
  collectOutpost,
  outputPerJump,
  siteProblem,
  storageOf,
  storedAt,
  upgradeOutpost
} from './outposts';

const galaxy = generateGalaxy(1);
const empty = systemsNear(galaxy, { x: 0, y: 0 }, 80).find(
  (s) => !systemBodies(s).some((b) => b.civilization || b.refinery)
)!;
const rich = { ...createShip(), credits: 1_000_000 };

describe('outposts', () => {
  it('may be built only in systems nobody lives in', () => {
    const { system, planet } = startingPlanet(galaxy);
    expect(siteProblem(system, planet, [])).not.toBeNull();
    expect(siteProblem(empty, empty.planets[0]!, [])).toBeNull();
    expect(buildOutpost(createShip(), empty, empty.planets[0]!, [], 0).ok).toBe(false);
  });

  it('refine gas on every jump into a bounded store, collected into the hold for free', () => {
    const built = buildOutpost(rich, empty, empty.planets[0]!, [], 4);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const { outpost } = built;
    expect(storedAt(outpost, 4)).toBe(0);
    expect(storedAt(outpost, 6)).toBe(2 * outputPerJump(1));
    expect(storedAt(outpost, 400)).toBe(storageOf(1));
    const collected = collectOutpost(built.ship, outpost, 6);
    expect(collected.ok).toBe(true);
    if (!collected.ok) return;
    expect(collected.qty).toBe(4);
    expect(Object.values(collected.ship.paid)).toEqual([0]);
    expect(storedAt(collected.outpost, 6)).toBe(0);
  });

  it('refine half as much again on the untapped fields of no man’s land', () => {
    const tapped = buildOutpost(rich, empty, empty.planets[0]!, [], 0);
    const untapped = buildOutpost(rich, empty, empty.planets[0]!, [], 0, true);
    if (!tapped.ok || !untapped.ok) throw new Error('not built');
    expect(untapped.outpost.untapped).toBe(true);
    expect(storedAt(untapped.outpost, 2)).toBe(2 * outputPerJump(1, true));
    expect(outputPerJump(1, true)).toBe(3);
    expect(outputPerJump(4, true)).toBeGreaterThanOrEqual(1.5 * outputPerJump(4));
    expect(storedAt(tapped.outpost, 2)).toBeLessThan(storedAt(untapped.outpost, 2));
  });

  it('upgrade to store and refine more, keeping what was stored', () => {
    const built = buildOutpost(rich, empty, empty.planets[0]!, [], 0);
    if (!built.ok) throw new Error('not built');
    const up = upgradeOutpost(built.ship, built.outpost, 3);
    if (!up.ok) throw new Error('not upgraded');
    expect(up.outpost.level).toBe(2);
    expect(up.outpost.stored).toBe(3 * outputPerJump(1));
    expect(up.ship.credits).toBeLessThan(built.ship.credits);
  });
});

describe('outpost prices', () => {
  it('make every level pay back only over many jumps of output, in every region', () => {
    for (const tier of [0, 1, 2, 3, 4]) {
      let spent = 0;
      for (let level = 1; level <= MAX_OUTPOST_LEVEL; level++) {
        expect(outpostCost(tier, level - 1)).toBeGreaterThan(0);
        spent += outpostCost(tier, level - 1);
        const perJump = outputPerJump(level) * 12 * 10 ** (tierOf({ systemTier: tier }) - 1);
        expect(spent / perJump).toBeGreaterThan(70);
      }
    }
  });
});
