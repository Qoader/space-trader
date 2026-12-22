import { describe, expect, it } from 'vitest';
import { crewBonus, recruitsAt, trainCrew, wageOf, xpToNext, type CrewMember } from './crew';

const member = (role: CrewMember['role'], level = 1): CrewMember => ({
  id: role,
  name: 'Mira Vance',
  role,
  level,
  xp: 0,
  hue: 200
});

describe('crew', () => {
  it('posts recruits fixed per station and visit, one per role, better at higher tech', () => {
    let total = 0;
    let levels = { low: 0, high: 0 };
    for (let visit = 0; visit < 60; visit++) {
      const low = recruitsAt(1, 'p1', visit, 1);
      const high = recruitsAt(1, 'p1', visit, 5);
      expect(recruitsAt(1, 'p1', visit, 1)).toEqual(low);
      expect(new Set(low.map((r) => r.role)).size).toBe(low.length);
      total += low.length;
      levels = {
        low: levels.low + low.reduce((s, r) => s + r.level, 0) / Math.max(1, low.length),
        high: levels.high + high.reduce((s, r) => s + r.level, 0) / Math.max(1, high.length)
      };
    }
    expect(total).toBeGreaterThan(20);
    expect(levels.high).toBeGreaterThan(levels.low);
  });

  it('levels up with experience, carrying the excess over', () => {
    const { crew, promoted } = trainCrew([member('gunner'), member('trader')], 'gunner', 130);
    expect(promoted).toHaveLength(1);
    expect(crew[0]).toMatchObject({ level: 2, xp: 30 });
    expect(crew[1]).toEqual(member('trader'));
    const top = trainCrew([member('scout', 4)], 'scout', 99999).crew[0]!;
    expect(top.level).toBe(5);
    expect(xpToNext(top)).toBeNull();
  });

  it('adds each role bonus once, growing with level, and wages with it', () => {
    const bonus = crewBonus([member('trader', 3), member('gunner', 2)]);
    expect(bonus.saleBonus).toBeCloseTo(0.06);
    expect(bonus.attack).toBe(6);
    expect(bonus.shield).toBe(0);
    expect(wageOf(member('pilot', 3))).toBeGreaterThan(wageOf(member('pilot', 1)));
  });
});
