import { describe, expect, it } from 'vitest';
import { factionAt, factionOf, findFaction, neighbours, relationBetween } from './factions';
import { generateGalaxy, systemsNear } from '../world/galaxy';

describe('factions', () => {
  it('are fixed by the seed and found again by id', () => {
    const a = factionAt(1, { x: 300, y: -120 });
    expect(factionAt(1, { x: 300, y: -120 })).toEqual(a);
    expect(findFaction(1, a.id)).toEqual(a);
  });

  it('span many systems: a territory holds a cluster of neighbours', () => {
    const galaxy = generateGalaxy(1);
    const systems = systemsNear(galaxy, { x: 0, y: 0 }, 120);
    const ids = new Set(systems.map((s) => factionAt(1, s.position).id));
    expect(ids.size).toBeGreaterThan(1);
    expect(ids.size).toBeLessThan(systems.length / 5);
  });

  it('rule only inhabited systems', () => {
    const galaxy = generateGalaxy(1);
    for (const system of systemsNear(galaxy, { x: 0, y: 0 }, 60)) {
      const inhabited = system.planets.some(
        (p) => p.civilization || p.moons.some((m) => m.civilization)
      );
      expect(factionOf(1, system) !== null).toBe(inhabited);
    }
  });

  it('relate symmetrically, and only to neighbours', () => {
    const home = factionAt(3, { x: 0, y: 0 });
    const around = neighbours(3, home);
    expect(around).toHaveLength(8);
    for (const { faction, relation } of around)
      expect(relationBetween(3, faction, home)).toBe(relation);
    const far = findFaction(3, `f${home.cell.i + 5}_${home.cell.j}`);
    expect(relationBetween(3, home, far)).toBe('neutral');
    const kinds = new Set<string>();
    for (let seed = 1; seed < 30; seed++)
      for (const n of neighbours(seed, factionAt(seed, { x: 0, y: 0 }))) kinds.add(n.relation);
    expect(kinds).toEqual(new Set(['war', 'pact', 'neutral']));
  });
});
