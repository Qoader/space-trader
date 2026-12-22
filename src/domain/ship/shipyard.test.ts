import { describe, expect, it } from 'vitest';
import type { Civilization } from '../economy/civilizations';
import { createShip, MAX_GRADE, partEffect, shipStats, SLOT_IDS } from './ship';
import {
  buyPart,
  hullsOffered,
  partsOffered,
  refit,
  repair,
  stationServices,
  type PartOffer
} from './shipyard';
import { basePartPrice, partName } from './parts';
import { DEFAULT_LOOK, HULL_IDS, HULLS, REPAINT_PRICE } from './appearance';

const farmers: Civilization = {
  name: 'Testians',
  techLevel: 2,
  hasShipyard: true,
  produces: true
};

const engine: PartOffer = { slot: 'engine', grade: 2, name: 'Fusion drive', price: 800 };

describe('shipyard', () => {
  it('repairs only what is affordable', () => {
    const ship = { ...createShip(), hull: 50, credits: 40 };
    const result = repair(ship, farmers);
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.hull).toBe(60);
    expect(result.ship.credits).toBe(0);
  });

  it('fits a better part in place of the old one and raises stats', () => {
    const ship = createShip();
    const result = buyPart(ship, farmers, engine);
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.parts.engine).toBe(2);
    expect(result.ship.credits).toBe(ship.credits - 800);
    expect(shipStats(result.ship).jumpRange).toBeGreaterThan(shipStats(ship).jumpRange);
  });

  it('refuses a part no better than the fitted one', () => {
    const ship = { ...createShip(), credits: 10_000 };
    const fitted = { ...ship, parts: { ...ship.parts, engine: 3 } };
    expect(buyPart(fitted, farmers, engine)).toEqual({
      ok: false,
      reason: 'Your Plasma drive is already as good.'
    });
    const same = { ...ship, parts: { ...ship.parts, engine: 2 } };
    expect(buyPart(same, farmers, engine).ok).toBe(false);
    expect(buyPart({ ...ship, credits: 799 }, farmers, engine)).toEqual({
      ok: false,
      reason: 'Not enough credits.'
    });
    expect(buyPart(ship, { ...farmers, hasShipyard: false }, engine).ok).toBe(false);
  });

  it('adds the strength of better plating to the hull as it stands', () => {
    const ship = { ...createShip(), hull: 60 };
    const plating: PartOffer = { slot: 'hull', grade: 1, name: 'Alloy plating', price: 400 };
    const result = buyPart(ship, farmers, plating);
    if (!result.ok) throw new Error(result.reason);
    expect(shipStats(result.ship).maxHull).toBe(150);
    expect(result.ship.hull).toBe(110);
  });

  it('carries the gas tier matching the containment grade', () => {
    const ship = createShip();
    expect(shipStats(ship).maxGasTier).toBe(1);
    for (let grade = 2; grade <= MAX_GRADE; grade++)
      expect(shipStats({ ...ship, parts: { ...ship.parts, containment: grade } }).maxGasTier).toBe(
        grade
      );
  });
});

describe('parts offered', () => {
  it('offers up to two parts plus maybe a weapon, for different slots, of the tech level grade, fixed per station', () => {
    const counts = new Set<number>();
    const slots = new Set<string>();
    for (let tech = 1; tech <= 5; tech++)
      for (let i = 0; i < 40; i++) {
        const id = `s0_0_b0-p${i}`;
        const parts = partsOffered(7, id, tech);
        expect(partsOffered(7, id, tech)).toEqual(parts);
        expect(parts.length).toBeLessThanOrEqual(3);
        expect(new Set(parts.map((p) => p.slot)).size).toBe(parts.length);
        counts.add(parts.length);
        for (const part of parts) {
          slots.add(part.slot);
          expect(part.grade).toBe(tech);
          expect(part.name).toBe(partName(part.slot, tech));
          expect(part.price).toBeGreaterThanOrEqual(basePartPrice(tech) * 0.8 - 5);
          expect(part.price).toBeLessThanOrEqual(basePartPrice(tech) * 1.25 + 5);
        }
      }
    expect(counts).toEqual(new Set([0, 1, 2, 3]));
    expect(slots).toEqual(new Set(SLOT_IDS));
  });

  it('never offers a grade 1 gas containment part, which carries no more than the stock tank', () => {
    for (let i = 0; i < 60; i++)
      expect(partsOffered(3, `p${i}`, 1).some((p) => p.slot === 'containment')).toBe(false);
  });
});

describe('station services', () => {
  it('offers repairs and parts only at a shipyard, and says which parts improve the ship', () => {
    const ship = { ...createShip(), hull: 90, parts: { ...createShip().parts, engine: 3 } };
    const outpost = stationServices(ship, { ...farmers, hasShipyard: false });
    expect(outpost).toEqual({ shipyard: null });
    const cargo: PartOffer = { slot: 'cargo', grade: 2, name: 'Cargo bay', price: 800 };
    const yard = stationServices(ship, farmers, [], [engine, cargo]).shipyard!;
    expect(yard.repairCost).toBe(40);
    expect(yard.fitted.map((f) => f.slot)).toEqual(SLOT_IDS);
    expect(yard.fitted[0]).toMatchObject({ slotName: 'Engine', grade: 3, name: 'Plasma drive' });
    expect(yard.parts.map((p) => [p.slot, p.improves])).toEqual([
      ['engine', false],
      ['cargo', true]
    ]);
  });
});

describe('refit', () => {
  const offered = ['wedge', 'saucer'] as const;

  it('charges the new hull and a repaint once, whichever colours change', () => {
    const ship = { ...createShip(), credits: 5000 };
    const result = refit(ship, farmers, offered, {
      hull: 'wedge',
      paint: 'crimson',
      accent: 'gold'
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.look).toEqual({ hull: 'wedge', paint: 'crimson', accent: 'gold' });
    expect(result.ship.credits).toBe(5000 - HULLS.wedge.price - REPAINT_PRICE);

    const paintOnly = refit(ship, farmers, [], { ...DEFAULT_LOOK, accent: 'jade' });
    if (!paintOnly.ok) throw new Error(paintOnly.reason);
    expect(paintOnly.ship.credits).toBe(5000 - REPAINT_PRICE);
  });

  it('refuses hulls this shipyard does not build, no-op refits and outposts', () => {
    const ship = createShip();
    expect(refit(ship, farmers, offered, { ...DEFAULT_LOOK, hull: 'twin' })).toEqual({
      ok: false,
      reason: 'This shipyard does not build the Twin hull.'
    });
    expect(refit(ship, farmers, offered, DEFAULT_LOOK)).toEqual({
      ok: false,
      reason: 'Nothing to change.'
    });
    expect(refit(ship, { ...farmers, hasShipyard: false }, offered, DEFAULT_LOOK).ok).toBe(false);
    expect(
      refit({ ...ship, credits: 100 }, farmers, offered, { ...DEFAULT_LOOK, paint: 'rose' })
    ).toEqual({
      ok: false,
      reason: 'Not enough credits.'
    });
  });

  it('offers two or three hulls per station, fixed by seed and station', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const hulls = hullsOffered(7, `s0_0_b0-p${i}`);
      expect(hulls.length).toBeGreaterThanOrEqual(2);
      expect(hulls.length).toBeLessThanOrEqual(3);
      expect(new Set(hulls).size).toBe(hulls.length);
      expect(hullsOffered(7, `s0_0_b0-p${i}`)).toEqual(hulls);
      hulls.forEach((h) => seen.add(h));
    }
    expect(seen).toEqual(new Set(HULL_IDS));
  });
});

describe('part effects', () => {
  it('names what a part would change', () => {
    expect(partEffect(createShip(), 'engine', 1)).toBe('Jump range 22 → 30 ly');
    expect(partEffect(createShip(), 'cargo', 2)).toBe('Cargo 20 → 50');
  });
});
