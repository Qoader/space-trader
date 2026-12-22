import { describe, expect, it } from 'vitest';
import {
  capitalOf,
  claimOf,
  ERA_JUMPS,
  eraOf,
  newsOfEra,
  isCapital,
  factionOf,
  factionsNear,
  findFaction,
  isIndependent,
  neighbours,
  relationBetween
} from './factions';
import { spaceOf, territoryOf, territoryShape } from './territory';
import { generateGalaxy, systemsNear } from '../world/galaxy';
import { REALM_PLANETS } from '../world/regions';
import { systemBodies } from '../world/system';

const inhabited = (s: Parameters<typeof systemBodies>[0]) =>
  systemBodies(s).some((b) => b.civilization);

describe('factions', () => {
  it('are fixed by the seed and found again by id', () => {
    const galaxy = generateGalaxy(1);
    const [a] = factionsNear(galaxy, { x: 300, y: -120 }, 50);
    expect(a).toBeDefined();
    expect(findFaction(generateGalaxy(1), a!.id)).toEqual(a);
  });

  it('claim as many settled bodies as their size allows', () => {
    const sizes = { small: 0, medium: 0, big: 0 };
    let within = 0;
    let total = 0;
    for (const seed of [1, 2, 3]) {
      const galaxy = generateGalaxy(seed);
      for (const faction of factionsNear(galaxy, { x: 0, y: 0 }, 650)) {
        const claim = claimOf(galaxy, faction);
        total++;
        if (!claim.exists) {
          expect(claim.systems).toHaveLength(0);
          continue;
        }
        const [lo, hi] = REALM_PLANETS[claim.size];
        expect(claim.planets).toBeGreaterThanOrEqual(lo);
        expect(claim.planets).toBeLessThanOrEqual(hi);
        // The last system claimed may hold a few bodies past the quota.
        expect(claim.planets).toBeLessThanOrEqual(faction.realm.planets + 3);
        within++;
        sizes[claim.size]++;
      }
    }
    // A realm in thin space may muster too few worlds to form a faction, but rarely.
    expect(within / total).toBeGreaterThan(0.85);
    expect(Math.min(sizes.small, sizes.medium, sizes.big)).toBeGreaterThan(0);
  });

  it('rule only the inhabited systems they claim; the rest are independent', () => {
    const galaxy = generateGalaxy(1);
    let independents = 0;
    let ruled = 0;
    for (const system of systemsNear(galaxy, { x: 0, y: 0 }, 400)) {
      const faction = factionOf(galaxy, system);
      if (!inhabited(system)) {
        expect(faction).toBeNull();
        continue;
      }
      if (faction) {
        ruled++;
        expect(claimOf(galaxy, faction).ids.has(system.id)).toBe(true);
        expect(territoryOf(galaxy, system)?.id).toBe(faction.id);
      } else {
        independents++;
        expect(isIndependent(galaxy, system)).toBe(true);
        expect(territoryOf(galaxy, system)).toBeNull();
        expect(spaceOf(galaxy, system).kind).toBe('independent');
      }
    }
    expect(ruled).toBeGreaterThan(independents * 1.5);
    expect(independents).toBeGreaterThan(0);
  });

  it('leave no man’s land between them, where nobody lives', () => {
    const galaxy = generateGalaxy(2);
    const voids = systemsNear(galaxy, { x: 0, y: 0 }, 500).filter(
      (s) => spaceOf(galaxy, s).kind === 'void'
    );
    expect(voids.length).toBeGreaterThan(20);
    for (const system of voids) {
      expect(systemBodies(system).some((b) => b.civilization || b.refinery)).toBe(false);
    }
  });

  it('rule the start system, their capital', () => {
    for (const seed of [1, 5, 9]) {
      const galaxy = generateGalaxy(seed);
      const start = systemsNear(galaxy, { x: 0, y: 0 }, 1).find((s) => s.id === 's0_0_b0')!;
      expect(factionOf(galaxy, start)?.id).toBe('r0_0');
      expect(capitalOf(galaxy, findFaction(galaxy, 'r0_0'))?.id).toBe(start.id);
      expect(isCapital(galaxy, start)).toBe(true);
    }
  });

  it('outline their territory around their claimed systems', () => {
    const galaxy = generateGalaxy(1);
    const home = findFaction(galaxy, 'r0_0');
    const shape = territoryShape(galaxy, home);
    expect(shape.fills.length).toBeGreaterThan(10);
    expect(shape.border.length % 4).toBe(0);
    expect(shape.border.length).toBeGreaterThan(40);
    for (const system of claimOf(galaxy, home).systems) {
      const { x, y } = system.position;
      expect(x).toBeGreaterThanOrEqual(shape.bounds.x0);
      expect(x).toBeLessThanOrEqual(shape.bounds.x1);
      expect(y).toBeGreaterThanOrEqual(shape.bounds.y0);
      expect(y).toBeLessThanOrEqual(shape.bounds.y1);
    }
  });

  it('change their relations from era to era, keeping the first era’s', () => {
    const galaxy = generateGalaxy(3);
    const home = findFaction(galaxy, 'r0_0');
    const around = neighbours(galaxy, home);
    expect(neighbours(galaxy, home, 0)).toEqual(around);
    let changed = 0;
    for (let era = 1; era <= 6; era++) {
      const news = newsOfEra(galaxy, [home], era);
      for (const n of news) {
        expect(n.from).not.toBe(n.to);
        expect(relationBetween(3, n.a, n.b, era)).toBe(n.to);
        expect(relationBetween(3, n.b, n.a, era - 1)).toBe(n.from);
      }
      changed += news.length;
    }
    expect(changed).toBeGreaterThan(0);
    expect(eraOf(ERA_JUMPS - 1)).toBe(0);
    expect(eraOf(ERA_JUMPS)).toBe(1);
  });

  it('relate symmetrically, and only to neighbours', () => {
    const galaxy = generateGalaxy(3);
    const home = findFaction(galaxy, 'r0_0');
    const around = neighbours(galaxy, home);
    expect(around.length).toBeGreaterThan(1);
    for (const { faction, relation } of around)
      expect(relationBetween(3, faction, home)).toBe(relation);
    const far = factionsNear(galaxy, { x: 1200, y: 0 }, 100)[0]!;
    expect(relationBetween(3, home, far)).toBe('neutral');
    const kinds = new Set<string>();
    for (let seed = 1; seed < 12; seed++) {
      const g = generateGalaxy(seed);
      for (const n of neighbours(g, findFaction(g, 'r0_0'))) kinds.add(n.relation);
    }
    expect(kinds).toEqual(new Set(['war', 'pact', 'neutral']));
  }, 30_000);
});
