import { describe, expect, it } from 'vitest';
import type { Civilization } from '../economy/civilizations';
import { createShip, holdUsed, MAX_GRADE, shipStats, statChanges, type Ship } from './ship';
import {
  buyModule,
  catalogue,
  hullsOffered,
  refit,
  repair,
  repairPrice,
  REPAIR_PRICE_PER_POINT,
  resalePrice,
  sellModule,
  stationServices,
  type ModuleOffer
} from './shipyard';
import { basePartPrice, MODULES, moduleName, moduleValue } from './modules';
import { DEFAULT_LOOK, HULL_IDS, REPAINT_PRICE } from './appearance';
import { HULLS } from './hulls';
import { DOCTRINE_IDS, DOCTRINES } from './doctrines';

const farmers: Civilization = {
  name: 'Testians',
  techLevel: 2,
  hasShipyard: true,
  produces: true
};

const offer = (type: ModuleOffer['module']['type'], grade: number, price = 800): ModuleOffer => ({
  module: { type, grade },
  name: moduleName({ type, grade }),
  price
});

describe('shipyard', () => {
  it('repairs only what is affordable', () => {
    const ship = { ...createShip(), hull: 50, credits: 40 };
    const result = repair(ship, farmers);
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.hull).toBe(60);
    expect(result.ship.credits).toBe(0);
  });

  it('fits a bought module in its slot and scraps the stock one it replaces', () => {
    const ship = createShip();
    const result = buyModule(ship, farmers, offer('drive', 2), true);
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.fitted.engine).toEqual({ type: 'drive', grade: 2 });
    expect(result.ship.stored).toEqual([]);
    expect(result.ship.credits).toBe(ship.credits - 800);
    expect(shipStats(result.ship).jumpRange).toBeGreaterThan(shipStats(ship).jumpRange);
  });

  it('stores the module it replaces in the hold, or trades it in when the hold is full', () => {
    const ship: Ship = {
      ...createShip(),
      credits: 10_000,
      fitted: { ...createShip().fitted, engine: { type: 'drive', grade: 1 } }
    };
    const stored = buyModule(ship, farmers, offer('drive', 2), true);
    if (!stored.ok) throw new Error(stored.reason);
    expect(stored.ship.stored).toEqual([{ type: 'drive', grade: 1 }]);
    const full = { ...ship, cargo: { red1: 20 } };
    const traded = buyModule(full, farmers, offer('drive', 2), true);
    if (!traded.ok) throw new Error(traded.reason);
    expect(traded.ship.stored).toEqual([]);
    expect(traded.tradeIn).toBe(resalePrice({ type: 'drive', grade: 1 }));
    expect(traded.ship.credits).toBe(10_000 - 800 + traded.tradeIn!);
  });

  it('buys duplicates and modules no better than the fitted one into the hold', () => {
    const ship = { ...createShip(), credits: 10_000 };
    const first = buyModule(ship, farmers, offer('laser', 1), false);
    if (!first.ok) throw new Error(first.reason);
    const second = buyModule(first.ship, farmers, offer('laser', 1), false);
    if (!second.ok) throw new Error(second.reason);
    expect(second.ship.stored).toHaveLength(2);
    expect(holdUsed(second.ship)).toBe(4);
    expect(buyModule({ ...ship, credits: 799 }, farmers, offer('drive', 2), true)).toEqual({
      ok: false,
      reason: 'Not enough credits.'
    });
    expect(buyModule(ship, { ...farmers, hasShipyard: false }, offer('drive', 2), true).ok).toBe(
      false
    );
  });

  it('sells a stored module for half its value', () => {
    const ship = { ...createShip(), stored: [{ type: 'railgun' as const, grade: 2 }] };
    const result = sellModule(ship, farmers, 0);
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.stored).toEqual([]);
    expect(result.ship.credits).toBe(
      ship.credits + Math.round((moduleValue({ type: 'railgun', grade: 2 }) * 0.5) / 5) * 5
    );
  });

  it('adds the strength of better plating to the hull as it stands', () => {
    const ship = { ...createShip(), hull: 60 };
    const result = buyModule(ship, farmers, offer('plating', 1, 400), true);
    if (!result.ok) throw new Error(result.reason);
    expect(shipStats(result.ship).maxHull).toBe(150);
    expect(result.ship.hull).toBe(110);
  });

  it('carries the gas tier matching the tank grade', () => {
    const ship = createShip();
    expect(shipStats(ship).maxGasTier).toBe(1);
    for (let grade = 2; grade <= MAX_GRADE; grade++)
      expect(
        shipStats({ ...ship, fitted: { ...ship.fitted, containment: { type: 'tank', grade } } })
          .maxGasTier
      ).toBe(grade);
  });
});

describe('catalogues', () => {
  it('sells three to six module types near the tech level, fixed per visit, mostly by doctrine', () => {
    const counts = new Set<number>();
    let liked = 0;
    let total = 0;
    for (const doctrine of DOCTRINE_IDS)
      for (let tech = 1; tech <= 5; tech++)
        for (let i = 0; i < 12; i++) {
          const id = `s0_0_b0-p${i}`;
          const offers = catalogue(7, id, tech, doctrine, 0);
          expect(catalogue(7, id, tech, doctrine, 0)).toEqual(offers);
          expect(new Set(offers.map((o) => o.module.type)).size).toBe(offers.length);
          counts.add(offers.length);
          const d = DOCTRINES[doctrine];
          for (const o of offers) {
            expect(o.module.grade).toBeGreaterThanOrEqual(Math.max(1, tech - 1));
            expect(o.module.grade).toBeLessThanOrEqual(tech);
            expect(o.module.grade).toBeGreaterThanOrEqual(MODULES[o.module.type].minGrade);
            expect(o.price).toBeGreaterThanOrEqual(moduleValue(o.module) * 0.8 - 10);
            expect(o.price).toBeLessThanOrEqual(moduleValue(o.module) * 1.25 + 10);
            total++;
            if ([...d.weapons, ...d.shields, ...d.utilities].includes(o.module.type)) liked++;
          }
        }
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...counts)).toBeLessThanOrEqual(6);
    expect(liked / total).toBeGreaterThan(0.5);
  });

  it('restocks on every visit', () => {
    const lists = new Set(
      [0, 1, 2, 3, 4].map((visit) =>
        catalogue(7, 's0_0_b0-p0', 3, 'lance', visit)
          .map((o) => o.name)
          .join()
      )
    );
    expect(lists.size).toBeGreaterThan(2);
  });

  it('never sells a grade 1 gas tank, which carries no more than the stock tank', () => {
    for (let i = 0; i < 60; i++)
      expect(
        catalogue(3, `p${i}`, 1, 'raider', i).some(
          (o) => o.module.type === 'tank' && o.module.grade === 1
        )
      ).toBe(false);
  });

  it('prices modules by grade and type', () => {
    expect(moduleValue({ type: 'drive', grade: 1 })).toBe(basePartPrice(1));
    expect(moduleValue({ type: 'missiles', grade: 2 })).toBeGreaterThan(basePartPrice(2));
    expect(moduleValue({ type: 'laser', grade: 0 })).toBe(0);
  });
});

describe('station services', () => {
  it('offers repairs and modules only at a shipyard, and says what each would change', () => {
    const ship = { ...createShip(), hull: 90 };
    expect(stationServices(ship, { ...farmers, hasShipyard: false })).toEqual({ shipyard: null });
    const yard = stationServices(
      ship,
      farmers,
      [],
      [offer('drive', 2), offer('prism', 1)]
    ).shipyard!;
    expect(yard.repairCost).toBe(40);
    expect(yard.modules[0]).toMatchObject({ fitSlot: 'engine', owned: 0 });
    expect(yard.modules[0]!.changes).toContain('Jump range 22 → 38 ly');
    // The stock dart has no shield mount.
    expect(yard.modules[1]!.fitSlot).toBeNull();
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

  it('moves modules the new frame cannot mount to the hold', () => {
    const ship: Ship = {
      ...createShip(),
      credits: 5000,
      look: { ...DEFAULT_LOOK, hull: 'twin' },
      fitted: {
        ...createShip().fitted,
        weapon2: { type: 'railgun', grade: 1 },
        weapon3: { type: 'missiles', grade: 1 }
      }
    };
    const result = refit(ship, farmers, ['dart'], { ...ship.look, hull: 'dart' });
    if (!result.ok) throw new Error(result.reason);
    expect(result.ship.fitted.weapon2).toBeUndefined();
    expect(result.ship.stored).toEqual([
      { type: 'railgun', grade: 1 },
      { type: 'missiles', grade: 1 }
    ]);
    const full = refit({ ...ship, cargo: { red1: 19 } }, farmers, ['dart'], {
      ...ship.look,
      hull: 'dart'
    });
    expect(full.ok).toBe(false);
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
      expect(hullsOffered(7, `s0_0_b0-p${i}`, 1).every((h) => HULLS[h].minTech <= 1)).toBe(true);
      expect(hulls.length).toBeGreaterThanOrEqual(2);
      expect(hulls.length).toBeLessThanOrEqual(3);
      expect(new Set(hulls).size).toBe(hulls.length);
      expect(hullsOffered(7, `s0_0_b0-p${i}`)).toEqual(hulls);
      hulls.forEach((h) => seen.add(h));
    }
    expect(seen).toEqual(new Set(HULL_IDS));
  });
});

describe('stat changes', () => {
  it('names what a change of loadout would change', () => {
    const ship = createShip();
    const faster = {
      ...ship,
      fitted: { ...ship.fitted, engine: { type: 'drive' as const, grade: 1 } }
    };
    expect(statChanges(shipStats(ship), shipStats(faster))).toEqual([
      'Jump range 22 → 30 ly',
      'Dodge 12% → 14.5%',
      'Escape +0% → +8%'
    ]);
  });
});

describe('repair prices', () => {
  it('grow with the plating grade, near tenfold per grade like the bounties', () => {
    const plated = (grade: number) => ({
      ...createShip(),
      fitted: { ...createShip().fitted, armour: { type: 'plating' as const, grade } }
    });
    expect(repairPrice(plated(0))).toBe(REPAIR_PRICE_PER_POINT);
    expect(repairPrice(plated(1))).toBe(REPAIR_PRICE_PER_POINT);
    for (let g = 1; g < 5; g++) {
      const ratio = repairPrice(plated(g + 1)) / repairPrice(plated(g));
      expect(ratio).toBeGreaterThan(4);
      expect(ratio).toBeLessThanOrEqual(10);
    }
  });
});
