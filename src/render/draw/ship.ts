import type { Graphics } from 'pixi.js';
import type { GameState } from '../../game/state';
import { COLORS } from '../palette';
import { worldToScreen, type Viewport } from '../viewport';

const SHIP_SIZE = 9;

/** The player's ship in the system view, with its engine lit while flying. */
export function drawShip(g: Graphics, state: GameState, viewport: Viewport) {
  const p = worldToScreen(viewport, state.shipPosition);
  const size = SHIP_SIZE;
  g.clear();
  if (state.mode.kind === 'flying') {
    g.circle(-size * 0.9, 0, size * 0.45).fill({ color: COLORS.shipEngine, alpha: 0.8 });
  }
  g.poly([size, 0, -size * 0.7, -size * 0.6, -size * 0.35, 0, -size * 0.7, size * 0.6]).fill(
    COLORS.ship
  );
  g.position.set(p.x, p.y);
  g.rotation = state.shipHeading;
}

/** A small marker pointing down at the ship's system on the galaxy map. */
export function drawShipMarker(g: Graphics, systemOnScreen: { x: number; y: number }) {
  g.clear();
  g.position.set(systemOnScreen.x, systemOnScreen.y - 12);
  g.rotation = Math.PI / 2;
  g.poly([6, 0, -4, -4, -2, 0, -4, 4]).fill(COLORS.ship);
}

/** The ship on the galaxy map during a jump, its drive glowing brighter as `charge` reaches 1. */
export function drawShipJumping(
  g: Graphics,
  onScreen: { x: number; y: number },
  heading: number,
  charge: number
) {
  const size = SHIP_SIZE * 0.8;
  g.clear();
  g.circle(-size * 0.9, 0, size * (0.2 + 0.4 * charge)).fill({
    color: COLORS.shipEngine,
    alpha: 0.4 + 0.5 * charge
  });
  g.poly([size, 0, -size * 0.7, -size * 0.6, -size * 0.35, 0, -size * 0.7, size * 0.6]).fill(
    COLORS.ship
  );
  g.position.set(onScreen.x, onScreen.y);
  g.rotation = heading;
}
