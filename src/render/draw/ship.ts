import type { Graphics } from 'pixi.js';
import type { GameState } from '../../app/state';
import type { ShipLook } from '../../domain/ship/appearance';
import { COLORS } from '../palette';
import { worldToScreen, type Viewport } from '../viewport';
import { HULL_SHAPES, lookColors, partPolygons } from './shipShapes';

/** Half the ship's length on screen, in pixels. */
const SHIP_SIZE = 12;

/**
 * Draws a ship of `look` into `g`, nose along +x, `size` pixels from centre to nose. `thrust`
 * (0 … 1) lights the drives; `flicker` (0 … 1) varies the exhaust from frame to frame.
 */
export function drawShipShape(
  g: Graphics,
  look: ShipLook,
  size: number,
  thrust: number,
  flicker = 0.5
) {
  const shape = HULL_SHAPES[look.hull];
  const colors = lookColors(look);
  const scaled = (points: number[]) => points.map((v) => v * size);

  if (thrust > 0) {
    for (const e of shape.engines) {
      const length = size * (0.5 + 0.7 * thrust) * (0.85 + 0.3 * flicker);
      const x = e.x * size;
      const y = e.y * size;
      const r = e.r * size;
      g.poly([x, y - r, x - length, y, x, y + r]).fill({
        color: COLORS.shipEngine,
        alpha: 0.35 + 0.4 * thrust
      });
      g.poly([x, y - r * 0.5, x - length * 0.55, y, x, y + r * 0.5]).fill({
        color: 0xffffff,
        alpha: 0.5 + 0.4 * thrust
      });
    }
  }
  for (const e of shape.engines) {
    g.circle(e.x * size, e.y * size, e.r * size).fill(colors.dark);
  }
  const outline = { color: colors.outline, width: Math.max(0.75, size / 12), alpha: 0.9 };
  for (const part of shape.parts) {
    const fill = colors[part.fill];
    const glass = part.fill === 'glass';
    if (part.kind === 'ellipse') {
      g.ellipse(part.x * size, part.y * size, part.rx * size, part.ry * size).fill(fill);
      if (!glass) g.stroke(outline);
    } else {
      for (const points of partPolygons(part)) {
        g.poly(scaled(points)).fill(fill);
        if (!glass) g.stroke(outline);
      }
    }
  }
}

/** The player's ship in the system view, its drives lit while flying. */
export function drawShip(g: Graphics, state: GameState, viewport: Viewport) {
  const p = worldToScreen(viewport, state.shipPosition);
  const flying = state.mode.kind === 'flying';
  g.clear();
  drawShipShape(
    g,
    state.ship.look,
    SHIP_SIZE,
    flying ? 1 : 0,
    0.5 + 0.5 * Math.sin(state.time * 47)
  );
  g.position.set(p.x, p.y);
  g.rotation = state.shipHeading;
}

/** The ship, small and nose down, just above its system on the galaxy map. */
export function drawShipMarker(
  g: Graphics,
  look: ShipLook,
  systemOnScreen: { x: number; y: number }
) {
  g.clear();
  drawShipShape(g, look, 7, 0);
  g.position.set(systemOnScreen.x, systemOnScreen.y - 14);
  g.rotation = Math.PI / 2;
}

/** The ship on the galaxy map during a jump, its drives glowing brighter as `charge` reaches 1. */
export function drawShipJumping(
  g: Graphics,
  look: ShipLook,
  onScreen: { x: number; y: number },
  heading: number,
  charge: number
) {
  g.clear();
  drawShipShape(g, look, SHIP_SIZE * 0.8, 0.2 + 0.8 * charge);
  g.position.set(onScreen.x, onScreen.y);
  g.rotation = heading;
}
