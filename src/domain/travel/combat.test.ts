import { describe, expect, it } from 'vitest';
import { createRandom } from '../../core/random';
import { createShip, shipStats, type Fitted, type Ship } from '../ship/ship';
import { DOCTRINE_IDS, buildFor } from '../ship/doctrines';
import { WEAPONS } from '../ship/armaments';
import {
  battlePayout,
  BOARDING_BONUS,
  battleRound,
  canFire,
  landShot,
  MAX_CHARGE,
  readyAttack,
  startBattle,
  type Battle
} from './combat';
import { foeStats, heavierReward, makeFoe, type Foe } from './foes';
import { MAX_GRADE } from '../ship/modules';
import { matchup } from './intel';

const options = { bounty: 100, escape: 0.5, factionId: 'f0_0' };
const fight = (ship: Ship, tier: number, seed: number, foe?: Foe) => {
  let battle = startBattle(
    ship,
    foe ?? makeFoe(createRandom(seed), 'pirates', tier, 'raider'),
    options
  );
  let current = ship;
  for (let round = 0; round < 60 && !battle.outcome; round++) {
    const action = battle.you.charge >= MAX_CHARGE ? 'overcharge' : 'fire';
    const r = battleRound(battle, current, action, createRandom(seed * 100 + round));
    battle = r.battle;
    current = r.ship;
  }
  return { battle, ship: current };
};
const wins = (ship: Ship, tier: number, n: number, foe?: (seed: number) => Foe) => {
  let won = 0;
  for (let seed = 1; seed <= n; seed++)
    if (['won', 'routed'].includes(fight(ship, tier, seed, foe?.(seed)).battle.outcome!)) won++;
  return won;
};
const fitted = (ship: Ship, extra: Fitted, hull: Ship['look']['hull'] = ship.look.hull): Ship => {
  const next = { ...ship, look: { ...ship.look, hull }, fitted: { ...ship.fitted, ...extra } };
  return { ...next, hull: shipStats(next).maxHull };
};

describe('combat', () => {
  it('lets a stock ship beat tier-0 pirates most of the time', () => {
    expect(wins(createShip(), 0, 60) / 60).toBeGreaterThan(0.75);
  });

  it('makes modules matter against tougher foes', () => {
    const stock = createShip();
    const armed = fitted(
      stock,
      {
        weapon1: { type: 'railgun', grade: 3 },
        weapon2: { type: 'laser', grade: 3 },
        armour: { type: 'plating', grade: 3 },
        shield1: { type: 'deflector', grade: 3 }
      },
      'wedge'
    );
    expect(wins(armed, 3, 40)).toBeGreaterThan(wins(stock, 3, 40));
  });

  it('builds charge by bracing and spends it on an overcharged volley that pierces shields', () => {
    const ship = createShip();
    let battle: Battle = startBattle(ship, makeFoe(createRandom(1), 'patrol', 1, 'arc'), options);
    expect(battleRound(battle, ship, 'overcharge', createRandom(1)).battle).toBe(battle);
    battle = battleRound(battle, ship, 'brace', createRandom(2)).battle;
    expect(battle.you.charge).toBe(2);
    battle = { ...battle, you: { ...battle.you, charge: MAX_CHARGE }, intent: 'fire' };
    const shieldBefore = battle.them.shield;
    const after = battleRound(battle, ship, 'overcharge', createRandom(3)).battle;
    expect(after.you.charge).toBe(0);
    expect(after.events[0]).toMatchObject({ who: 'you', kind: 'hit', heavy: true, shield: 0 });
    expect(after.them.shield).toBeGreaterThanOrEqual(Math.min(shieldBefore, after.them.maxShield));
    expect(after.foe.hull).toBeLessThan(battle.foe.hull);
  });

  it('ends a battle on a successful escape, and raises the odds after a failed one', () => {
    const ship = createShip();
    const battle = startBattle(ship, makeFoe(createRandom(1), 'pirates', 0, 'raider'), {
      ...options,
      escape: 1
    });
    expect(battleRound(battle, ship, 'flee', createRandom(1)).battle.outcome).toBe('fled');
    const stuck = { ...battle, escape: 0 };
    expect(battleRound(stuck, ship, 'flee', createRandom(1)).battle.escape).toBeCloseTo(0.15);
  });
});

describe('weapon readiness', () => {
  const missileBoat = fitted(
    createShip(),
    { weapon1: { type: 'missiles', grade: 2 }, weapon2: { type: 'laser', grade: 1 } },
    'wedge'
  );
  const stats = shipStats(missileBoat);
  const [missiles, laser] = stats.weapons;
  const foe = () => makeFoe(createRandom(1), 'pirates', 1, 'raider');
  const boost = { attack: 4, shield: 0, dodge: 0 };

  it('counts only the weapons that fire this round, boost included', () => {
    const battle = startBattle(missileBoat, foe(), { ...options, boost });
    expect(missiles?.spec.cooldown).toBe(1);
    expect(readyAttack(stats, battle.you, 4)).toBe(stats.attack + 4);
    const reloading = { ...battle.you, cooldowns: { [missiles!.slot]: 1 } };
    expect(readyAttack(stats, reloading, 4)).toBe(laser!.damage + 4);
    const all = { ...battle.you, cooldowns: { [missiles!.slot]: 1, [laser!.slot]: 2 } };
    expect(readyAttack(stats, all, 4)).toBe(0);
    expect(canFire(stats, all)).toBe(false);
    expect(readyAttack(stats, { ...battle.you, jammed: 1 }, 4)).toBeNull();
    expect(readyAttack(stats, { ...battle.you, disabled: { weapons: 2 } })).toBeNull();
    expect(canFire(stats, { ...battle.you, disabled: { weapons: 2 } })).toBe(false);
    expect(readyAttack(stats, battle.you, 0, 2)).toBe(stats.attack * 2);
  });

  it('matches the volley: a reloading weapon fires nothing', () => {
    const battle = startBattle(missileBoat, foe(), options);
    const after = battleRound(battle, missileBoat, 'fire', createRandom(3)).battle;
    // Missiles rest a round after firing: the next volley is the laser's alone.
    expect(after.you.cooldowns[missiles!.slot]).toBe(1);
    expect(readyAttack(stats, after.you)).toBe(laser!.damage);
    const next = battleRound(after, missileBoat, 'fire', createRandom(4)).battle;
    const shots = next.events.filter((e) => e.who === 'you' && 'weapon' in e);
    expect(shots.map((e) => (e as { weapon: string }).weapon)).toEqual(['laser']);
  });

  it('refuses a volley, an overcharge or a called shot while every weapon reloads', () => {
    const ship = fitted(createShip(), { weapon1: { type: 'missiles', grade: 2 } });
    const battle = startBattle(ship, foe(), options);
    const resting: Battle = {
      ...battle,
      you: { ...battle.you, charge: MAX_CHARGE, cooldowns: { weapon1: 1 } }
    };
    expect(canFire(shipStats(ship), resting.you)).toBe(false);
    for (const action of ['fire', 'overcharge', 'target'] as const)
      expect(battleRound(resting, ship, action, createRandom(1)).battle).toBe(resting);
    expect(battleRound(resting, ship, 'brace', createRandom(1)).battle).not.toBe(resting);
  });

  it('has the foe brace instead of firing while all its weapons reload', () => {
    const ship = createShip();
    const base = foe();
    const raider: Foe = {
      ...base,
      fitted: { ...base.fitted, weapon1: { type: 'missiles', grade: 1 } }
    };
    const slots = foeStats(raider).weapons.map((w) => w.slot);
    for (let seed = 0; seed < 20; seed++) {
      const battle = startBattle(ship, raider, options);
      // Every foe weapon rests this round and the next.
      const resting: Battle = {
        ...battle,
        them: {
          ...battle.them,
          charge: MAX_CHARGE,
          cooldowns: Object.fromEntries(slots.map((s) => [s, 3]))
        }
      };
      const after = battleRound(resting, ship, 'brace', createRandom(seed)).battle;
      expect(after.intent).toBe('brace');
      const next = battleRound(after, ship, 'brace', createRandom(seed + 50)).battle;
      expect(next.events).toContainEqual(expect.objectContaining({ who: 'foe', kind: 'brace' }));
      expect(next.events.some((e) => e.who === 'foe' && e.kind === 'idle')).toBe(false);
      expect(next.them.charge).toBe(MAX_CHARGE);
    }
  });
});

describe('damage types', () => {
  const laser = WEAPONS.laser!;
  const railgun = WEAPONS.railgun!;
  const ion = WEAPONS.ion!;
  const prism = shipStats(fitted(createShip(), { shield1: { type: 'prism', grade: 2 } }, 'wedge'));
  const deflector = shipStats(
    fitted(createShip(), { shield1: { type: 'deflector', grade: 2 } }, 'wedge')
  );
  const armoured = shipStats(fitted(createShip(), { armour: { type: 'plating', grade: 5 } }));

  it('lets tuned shields drain less against the types they resist', () => {
    const vsPrism = landShot(20, laser, prism, 100, false).absorbed;
    const vsDeflector = landShot(20, laser, deflector, 100, false).absorbed;
    expect(vsPrism).toBeLessThan(vsDeflector);
    const slugPrism = landShot(20, railgun, prism, 100, false).absorbed;
    const slugDeflector = landShot(20, railgun, deflector, 100, false).absorbed;
    expect(slugDeflector).toBeLessThan(slugPrism);
  });

  it('lets railguns pierce armour that soaks lasers, and ion barely scratch hulls', () => {
    const laserHit = landShot(20, laser, armoured, 0, false).hull / laser.vsHull;
    const railHit = landShot(20, railgun, armoured, 0, false).hull / railgun.vsHull;
    expect(railHit).toBeGreaterThan(laserHit);
    expect(landShot(20, ion, armoured, 0, false).hull).toBeLessThan(
      landShot(20, laser, armoured, 0, false).hull
    );
    expect(landShot(20, ion, prism, 100, false).absorbed).toBeGreaterThan(20);
  });

  it('spills what the shield cannot hold onto the hull', () => {
    const shot = landShot(40, laser, deflector, 10, false);
    expect(shot.shield).toBe(0);
    expect(shot.absorbed).toBe(10);
    expect(shot.hull).toBeGreaterThan(0);
  });

  it('lets point defence shoot down missiles', () => {
    const boat = fitted(createShip(), { weapon1: { type: 'missiles', grade: 2 } });
    const foe = makeFoe(createRandom(5), 'pirates', 2, 'raider');
    const guarded: Foe = {
      ...foe,
      look: { ...foe.look, hull: 'hauler' },
      fitted: { ...foe.fitted, utility1: { type: 'pointDefense', grade: 5 } }
    };
    let intercepted = 0;
    for (let seed = 0; seed < 40; seed++) {
      const battle = startBattle(boat, guarded, options);
      const round = battleRound(battle, boat, 'fire', createRandom(seed)).battle;
      if (round.events.some((e) => e.who === 'you' && e.kind === 'intercepted')) intercepted++;
    }
    expect(intercepted).toBeGreaterThan(15);
  });

  it('lets ion hits jam the target, which then loses its answer', () => {
    const ioner = fitted(createShip(), { weapon1: { type: 'ion', grade: 5 } });
    let jams = 0;
    for (let seed = 0; seed < 40; seed++) {
      const foe = makeFoe(createRandom(seed), 'pirates', 1, 'raider');
      const round = battleRound(
        startBattle(ioner, foe, options),
        ioner,
        'fire',
        createRandom(seed)
      ).battle;
      if (round.events.some((e) => e.kind === 'jam')) {
        jams++;
        expect(round.events.some((e) => e.who === 'foe' && e.kind === 'jammed')).toBe(true);
      }
    }
    expect(jams).toBeGreaterThan(10);
  });

  it('lets called shots knock out a subsystem, for a targeting computer or a grade-4 radar', () => {
    const ship = createShip();
    const battle = startBattle(ship, makeFoe(createRandom(1), 'pirates', 0, 'raider'), options);
    expect(battleRound(battle, ship, 'target', createRandom(1)).battle).toBe(battle);
    const sniper = fitted(ship, { utility1: { type: 'targeting', grade: 3 } });
    let knocked = 0;
    for (let seed = 0; seed < 20; seed++) {
      const round = battleRound(
        startBattle(sniper, makeFoe(createRandom(seed), 'pirates', 0, 'raider'), options),
        sniper,
        'target',
        createRandom(seed),
        'weapons'
      ).battle;
      if (round.them.disabled.weapons) {
        knocked++;
        expect(round.events.some((e) => e.who === 'foe' && e.kind === 'jammed')).toBe(true);
      }
    }
    expect(knocked).toBeGreaterThan(8);
  });
});

describe('foes', () => {
  it('builds every doctrine to its book, with slots its frame offers', () => {
    for (const doctrine of DOCTRINE_IDS)
      for (let seed = 0; seed < 20; seed++) {
        const build = buildFor(doctrine, 3, createRandom(seed));
        const stats = shipStats({ ...createShip(), look: build.look, fitted: build.fitted });
        expect(stats.weapons.length).toBeGreaterThan(0);
        expect(build.fitted.engine).toBeDefined();
      }
  });

  it('keeps foes of every doctrine in step with the tier', () => {
    for (const doctrine of DOCTRINE_IDS) {
      const foe = makeFoe(createRandom(3), 'pirates', 2, doctrine);
      const stats = foeStats(foe);
      expect(stats.attack * foe.power).toBeGreaterThan(20);
      expect(stats.attack * foe.power).toBeLessThan(50);
      expect(foe.maxHull).toBeGreaterThan(60);
    }
  });

  it('judges a matchup from the two loadouts', () => {
    const weak = makeFoe(createRandom(1), 'pirates', 0, 'raider');
    const strong = makeFoe(createRandom(1), 'patrol', 4, 'ironclad');
    const ranks = ['deadly', 'risky', 'even', 'favourable'];
    expect(ranks.indexOf(matchup(createShip(), weak).verdict)).toBeGreaterThan(
      ranks.indexOf(matchup(createShip(), strong).verdict)
    );
    expect(matchup(createShip(), strong).verdict).toBe('deadly');
  });
});

describe('boarding', () => {
  it('opens once the foe is crippled, and takes its best module for a bigger bounty', async () => {
    const { canBoard, boardingChance } = await import('./combat');
    const ship = createShip();
    const foe = makeFoe(createRandom(4), 'pirates', 2, 'raider');
    const battle = startBattle(ship, foe, options);
    expect(canBoard(battle)).toBe(false);
    expect(battleRound(battle, ship, 'board', createRandom(1)).battle).toBe(battle);
    const crippled: Battle = { ...battle, them: { ...battle.them, disabled: { engine: 2 } } };
    expect(canBoard(crippled)).toBe(true);
    const beaten: Battle = { ...battle, foe: { ...battle.foe, hull: 5 } };
    expect(canBoard(beaten)).toBe(true);
    expect(boardingChance(beaten)).toBeGreaterThan(boardingChance(crippled));
    let taken = 0;
    for (let seed = 0; seed < 30; seed++) {
      const round = battleRound(beaten, ship, 'board', createRandom(seed)).battle;
      if (round.outcome === 'won') {
        taken++;
        expect(round.boarded).toBe(true);
        expect(round.loot?.module).toBeDefined();
      } else expect(round.events[0]).toMatchObject({ kind: 'board', ok: false });
    }
    expect(taken).toBeGreaterThan(10);
  });
});

describe('battle payout', () => {
  const battle = startBattle(createShip(), makeFoe(createRandom(1), 'pirates', 1, 'raider'), {
    ...options,
    bounty: 1000
  });
  it('pays the bounty for a win, more for a boarded prize, half for a rout', () => {
    expect(battlePayout(battle)).toBe(0);
    expect(battlePayout({ ...battle, outcome: 'won' })).toBe(1000);
    expect(battlePayout({ ...battle, outcome: 'won', boarded: true })).toBe(1000 * BOARDING_BONUS);
    expect(battlePayout({ ...battle, outcome: 'routed' })).toBe(500);
    expect(battlePayout({ ...battle, outcome: 'fled' })).toBe(0);
    expect(battlePayout({ ...battle, outcome: 'lost' })).toBe(0);
  });
});

describe('heavier foes', () => {
  it('are built to the tier given, up to the highest grade', () => {
    const grades = (foe: Foe) => Object.values(foe.fitted).map((m) => m?.grade ?? 0);
    const top = makeFoe(createRandom(2), 'patrol', MAX_GRADE + 3, 'ironclad', 'Hunters', 1.3, 0);
    expect(Math.max(...grades(top))).toBe(MAX_GRADE);
    expect(top).toEqual(
      makeFoe(createRandom(2), 'patrol', MAX_GRADE, 'ironclad', 'Hunters', 1.3, 0)
    );
  });

  it('pay ten times more per grade above the region', () => {
    expect(heavierReward(150, 0)).toBe(150);
    expect(heavierReward(150, 2)).toBe(15000);
  });
});
