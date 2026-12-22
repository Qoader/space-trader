import { describe, expect, it } from 'vitest';
import { createRandom } from '../../core/random';
import { createShip, type Ship } from '../ship/ship';
import { battleRound, makeFoe, MAX_CHARGE, startBattle, type Battle } from './combat';

const options = { bounty: 100, escape: 0.5, factionId: 'f0_0' };
const fight = (ship: Ship, tier: number, seed: number) => {
  let battle = startBattle(ship, makeFoe(createRandom(seed), 'pirates', tier), options);
  let current = ship;
  for (let round = 0; round < 60 && !battle.outcome; round++) {
    const action = battle.charge >= MAX_CHARGE ? 'overcharge' : 'fire';
    const r = battleRound(battle, current, action, createRandom(seed * 100 + round));
    battle = r.battle;
    current = r.ship;
  }
  return { battle, ship: current };
};

describe('combat', () => {
  it('lets a stock ship beat tier-0 pirates most of the time', () => {
    let wins = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { battle } = fight(createShip(), 0, seed);
      if (battle.outcome === 'won' || battle.outcome === 'routed') wins++;
    }
    expect(wins / 60).toBeGreaterThan(0.75);
  });

  it('makes weapons matter against tougher foes', () => {
    const stock = createShip();
    const armed = { ...stock, parts: { ...stock.parts, weapons: 3, hull: 3 }, hull: 250 };
    let stockWins = 0;
    let armedWins = 0;
    for (let seed = 1; seed <= 40; seed++) {
      if (['won', 'routed'].includes(fight(stock, 3, seed).battle.outcome!)) stockWins++;
      if (['won', 'routed'].includes(fight(armed, 3, seed).battle.outcome!)) armedWins++;
    }
    expect(armedWins).toBeGreaterThan(stockWins);
  });

  it('builds charge by bracing and spends it on an overcharged shot', () => {
    const ship = createShip();
    let battle: Battle = startBattle(ship, makeFoe(createRandom(1), 'patrol', 1), options);
    expect(battleRound(battle, ship, 'overcharge', createRandom(1)).battle).toBe(battle);
    battle = battleRound(battle, ship, 'brace', createRandom(2)).battle;
    expect(battle.charge).toBe(2);
    battle = { ...battle, charge: MAX_CHARGE };
    const shieldBefore = battle.foe.shield;
    const after = battleRound(battle, ship, 'overcharge', createRandom(3)).battle;
    expect(after.charge).toBe(0);
    expect(after.foe.shield).toBe(shieldBefore);
    expect(after.foe.hull).toBeLessThan(battle.foe.hull);
  });

  it('ends a battle on a successful escape, and raises the odds after a failed one', () => {
    const ship = createShip();
    const battle = startBattle(ship, makeFoe(createRandom(1), 'pirates', 0), {
      ...options,
      escape: 1
    });
    expect(battleRound(battle, ship, 'flee', createRandom(1)).battle.outcome).toBe('fled');
    const stuck = { ...battle, escape: 0 };
    expect(battleRound(stuck, ship, 'flee', createRandom(1)).battle.escape).toBeCloseTo(0.15);
  });
});
