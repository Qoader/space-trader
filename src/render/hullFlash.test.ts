import { describe, expect, it } from 'vitest';
import type { Container } from 'pixi.js';
import { createGameController } from '../app/gameController';
import { createHullFlash } from './hullFlash';

const fakeShip = () => ({ tint: 0xffffff, position: { x: 0, y: 0 } }) as unknown as Container;

describe('hull flash', () => {
  it('reddens the ship after a hit outside battle, then lets it fade back', () => {
    const { state } = createGameController({ seed: 1 });
    const flash = createHullFlash(state);
    const ship = fakeShip();
    flash.apply(ship, 0.016);
    expect(ship.tint).toBe(0xffffff);
    state.ship = { ...state.ship, hull: state.ship.hull - 10 };
    flash.apply(ship, 0.016);
    expect(ship.tint).not.toBe(0xffffff);
    flash.apply(ship, 1);
    flash.apply(ship, 0.016);
    expect(ship.tint).toBe(0xffffff);
  });

  it('flashes for a wreck, though the tow leaves the hull higher', () => {
    const { state } = createGameController({ seed: 1 });
    const flash = createHullFlash(state);
    const ship = fakeShip();
    flash.apply(ship, 0.016);
    state.fx = [...state.fx, { id: 999, kind: 'wrecked' }];
    flash.apply(ship, 0.016);
    expect(ship.tint).not.toBe(0xffffff);
  });

  it('stays quiet for damage taken in a fight', () => {
    const { state } = createGameController({ seed: 1 });
    const flash = createHullFlash(state);
    const ship = fakeShip();
    state.battle = {} as typeof state.battle;
    state.ship = { ...state.ship, hull: state.ship.hull - 10 };
    flash.apply(ship, 0.016);
    expect(ship.tint).toBe(0xffffff);
  });
});
