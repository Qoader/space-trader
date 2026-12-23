import { describe, expect, it } from 'vitest';
import type { FxEvent } from '../app/state';
import type { Faction } from '../domain/politics/factions';
import { cuesBetween, favourMotes, motesFor, MODULE_MOTE, type Gauges } from './cues';

const base: Gauges = {
  credits: 1000,
  hull: 100,
  maxHull: 100,
  cargo: {},
  stored: 0,
  inBattle: false,
  fx: []
};
const faction = (id: string, color: number) => ({ id, color }) as Faction;
const favour = (id: number, f: Faction, up: boolean, change = 3): FxEvent => ({
  id,
  kind: 'favour',
  faction: f,
  up,
  change
});

describe('gauge cues', () => {
  it('shows nothing when nothing changed', () => {
    expect(cuesBetween(base, { ...base })).toEqual([]);
  });

  it('fills the credits gauge on a gain and spills it on a loss, more for bigger sums', () => {
    expect(cuesBetween(base, { ...base, credits: 1010 })).toEqual([
      { kind: 'credits', up: true, motes: 3 }
    ]);
    const [loss] = cuesBetween(base, { ...base, credits: 200 });
    expect(loss).toMatchObject({ kind: 'credits', up: false });
    expect(motesFor(5, 1000)).toBeLessThan(motesFor(500, 1000));
    expect(motesFor(500, 1_000_000)).toBe(3);
    expect(motesFor(1e9, 1)).toBe(10);
  });

  it('flashes a hit only outside battle, stronger for heavier damage', () => {
    const light = cuesBetween(base, { ...base, hull: 95 });
    const heavy = cuesBetween(base, { ...base, hull: 50 });
    expect(light[0]).toMatchObject({ kind: 'hull' });
    expect(heavy[0]!.kind === 'hull' && light[0]!.kind === 'hull').toBe(true);
    if (heavy[0]!.kind === 'hull' && light[0]!.kind === 'hull')
      expect(heavy[0]!.strength).toBeGreaterThan(light[0]!.strength);
    expect(cuesBetween(base, { ...base, hull: 50, inBattle: true })).toEqual([]);
    expect(cuesBetween(base, { ...base, hull: 120 })).toEqual([]);
    // Towed after the hull gave out: the hull reads higher, but it was the worst hit.
    expect(
      cuesBetween({ ...base, hull: 5 }, { ...base, hull: 25, fx: [{ id: 1, kind: 'wrecked' }] })
    ).toEqual([{ kind: 'hull', strength: 1 }]);
  });

  it('drops motes of the gas colour, and of modules, into the hold', () => {
    const [cue] = cuesBetween(
      { ...base, cargo: { red1: 2 } },
      { ...base, cargo: { red1: 3, blue2: 8 }, stored: 1 }
    );
    expect(cue).toEqual({
      kind: 'hold',
      loads: [
        { resource: 'red1', color: '#ff5a5a', motes: 1 },
        { resource: 'blue2', color: '#5ab0ff', motes: 4 },
        { resource: null, color: MODULE_MOTE, motes: 2 }
      ]
    });
    const [many] = cuesBetween(base, {
      ...base,
      cargo: { red1: 50, green1: 50, blue1: 50 },
      stored: 3
    });
    const loads = many?.kind === 'hold' ? many.loads : [];
    expect(loads.reduce((sum, l) => sum + l.motes, 0)).toBe(8);
    expect(loads.every((l) => l.motes >= 1)).toBe(true);
    expect(cuesBetween({ ...base, cargo: { red1: 3 } }, { ...base, cargo: { red1: 1 } })).toEqual(
      []
    );
  });

  it('shows a gain in standing when one power warms as another cools', () => {
    const friend = faction('a', 0x00ff00);
    const enemy = faction('b', 0xff0000);
    const before = { ...base, fx: [favour(1, enemy, true)] };
    expect(
      cuesBetween(before, {
        ...base,
        fx: [...before.fx, favour(2, enemy, false), favour(3, friend, true)]
      })
    ).toEqual([{ kind: 'favour', up: true, color: '#00ff00', motes: 4, factionId: 'a' }]);
    expect(cuesBetween(before, { ...base, fx: [...before.fx, favour(2, enemy, false)] })).toEqual([
      { kind: 'favour', up: false, color: '#ff0000', motes: 4, factionId: 'b' }
    ]);
    expect(favourMotes(0.5)).toBe(3);
    expect(favourMotes(1)).toBeLessThan(favourMotes(20));
    expect(favourMotes(1000)).toBe(8);
    // Events already seen play no cue again.
    expect(cuesBetween(before, before)).toEqual([]);
  });
});
