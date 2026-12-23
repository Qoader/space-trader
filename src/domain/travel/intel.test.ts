import { describe, expect, it } from 'vitest';
import { createRandom } from '../../core/random';
import { WEAPONS } from '../ship/armaments';
import { foeStats, makeFoe } from './foes';
import { radarRead, weaponEdge } from './intel';

const foe = makeFoe(createRandom(3), 'patrol', 2, 'ironclad');

describe('radar read', () => {
  it('skips cargo and containment, and reads weapons before the rest of the loadout', () => {
    const blind = radarRead(foe, 0);
    expect(blind.some((s) => s.kind === 'cargo' || s.kind === 'containment')).toBe(false);
    expect(blind.every((s) => !s.known)).toBe(true);
    const weapons = radarRead(foe, 1);
    expect(weapons.filter((s) => s.known).every((s) => s.kind === 'weapon')).toBe(true);
    expect(weapons.some((s) => s.known)).toBe(true);
    expect(radarRead(foe, 2).every((s) => s.known)).toBe(true);
  });
});

describe('weapon edge', () => {
  it('measures against shields while they stand, then against the armoured hull', () => {
    const stats = { ...foeStats(foe), shield: 10, armour: 0.5 };
    const spec = WEAPONS.railgun!;
    expect(weaponEdge(spec, stats, 5)).toBeCloseTo(spec.vsShield / stats.shieldTaken[spec.type]);
    expect(weaponEdge(spec, stats, 0)).toBeCloseTo(spec.vsHull * (1 - 0.5 * (1 - spec.pierce)));
  });
});
