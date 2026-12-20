import { describe, expect, it } from 'vitest';
import type { Civilization } from '../economy/civilizations';
import { createShip, MAX_UPGRADE_LEVEL, shipStats, UPGRADE_IDS } from './ship';
import {
  FUEL_PRICE,
  hullsOffered,
  refit,
  refuel,
  repair,
  stationServices,
  upgrade,
  upgradeCost
} from './shipyard';
import { DEFAULT_LOOK, HULL_IDS, HULLS, REPAINT_PRICE } from './appearance';

const farmers: Civilization = { name: 'Testians', techLevel: 2, hasShipyard: true };

describe('shipyard', () => {
  it('repairs only what is affordable', () => {
    const ship = { ...createShip(), hull: 50, credits: 40 };
    const result = repair(ship, farmers);
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.hull).toBe(60);
    expect(result.ship.credits).toBe(0);
  });

  it('refuels to the tank size', () => {
    const ship = { ...createShip(), fuel: 0 };
    const result = refuel(ship);
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.fuel).toBe(shipStats(ship).maxFuel);
  });

  it('upgrades within the tech level and raises stats', () => {
    const ship = createShip();
    const once = upgrade(ship, farmers, 'cargo');
    if (!once.ok) throw new Error(once.reason);
    expect(shipStats(once.ship).cargoCapacity).toBeGreaterThan(shipStats(ship).cargoCapacity);
    expect(once.ship.credits).toBe(ship.credits - upgradeCost(ship, 'cargo')!);

    const twice = upgrade({ ...once.ship, credits: 10_000 }, farmers, 'cargo');
    expect(twice.ok).toBe(true);
    const thrice = upgrade(
      { ...(twice.ok ? twice.ship : ship), credits: 10_000 },
      farmers,
      'cargo'
    );
    expect(thrice).toEqual({ ok: false, reason: 'Requires a tech level 3 shipyard.' });
  });
});

describe('station services', () => {
  it('offers fuel everywhere, repairs and upgrades only at a shipyard', () => {
    const ship = { ...createShip(), hull: 90 };
    const outpost = stationServices(ship, { ...farmers, hasShipyard: false });
    expect(outpost).toEqual({ fuelPrice: FUEL_PRICE, shipyard: null });
    const yard = stationServices(ship, farmers).shipyard!;
    expect(yard.repairCost).toBe(40);
    expect(yard.upgrades.map((u) => u.id)).toEqual(UPGRADE_IDS);
    expect(yard.upgrades[0]).toMatchObject({ name: 'Engine', cost: upgradeCost(ship, 'engine') });
  });

  it('prices a maxed upgrade as null', () => {
    const ship = createShip();
    const maxed = { ...ship, upgrades: { ...ship.upgrades, cargo: MAX_UPGRADE_LEVEL } };
    const cargo = stationServices(maxed, farmers).shipyard!.upgrades.find((u) => u.id === 'cargo');
    expect(cargo?.cost).toBeNull();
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
