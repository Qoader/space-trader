import type { Graphics } from 'pixi.js';
import { findSystem } from '../../game/galaxy';
import { shipStats } from '../../game/ship';
import { JUMP_CHARGE_SECONDS, JUMP_TRAVEL_SECONDS } from '../../game/navigation';
import { currentSystem, type GameState, type JumpInProgress } from '../../game/state';
import { COLORS } from '../palette';
import { worldToScreen, type Viewport } from '../viewport';
import { drawShipJumping, drawShipMarker } from './ship';

/**
 * The galaxy map: jump range, the selected route, every system and the ship's marker, or the
 * jump under way.
 */
export function drawGalaxyView(
  scene: Graphics,
  shipLayer: Graphics,
  state: GameState,
  viewport: Viewport
) {
  const { galaxy } = state;
  const here = worldToScreen(viewport, currentSystem(state).position);
  const range = shipStats(state.ship).jumpRange * viewport.scale;
  scene.clear();
  if (state.jump) {
    drawSystems(scene, state, viewport);
    drawJump(scene, shipLayer, state, state.jump, viewport);
    return;
  }
  scene.circle(here.x, here.y, range).fill({ color: COLORS.jumpRange, alpha: 0.07 });
  scene.circle(here.x, here.y, range).stroke({ color: COLORS.jumpRange, width: 1, alpha: 0.5 });
  if (state.selectedSystemId) {
    const t = worldToScreen(viewport, findSystem(galaxy, state.selectedSystemId).position);
    scene
      .moveTo(here.x, here.y)
      .lineTo(t.x, t.y)
      .stroke({ color: COLORS.selection, width: 1.5, alpha: 0.8 });
    scene.circle(t.x, t.y, 9).stroke({ color: COLORS.selection, width: 2 });
  }
  drawSystems(scene, state, viewport);
  drawShipMarker(shipLayer, here);
}

function drawSystems(scene: Graphics, { galaxy }: GameState, viewport: Viewport) {
  for (const system of galaxy.systems) {
    const p = worldToScreen(viewport, system.position);
    scene.circle(p.x, p.y, 3.5).fill(system.starColor);
    if (system.planets.some((planet) => planet.civilization))
      scene.circle(p.x, p.y, 6).stroke({ color: COLORS.civilization, width: 1, alpha: 0.6 });
  }
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * The jump under way: the drive charges with rings closing in on the ship, then the ship streaks
 * along the route, trailing light, and the target flashes as it arrives.
 */
function drawJump(
  scene: Graphics,
  shipLayer: Graphics,
  state: GameState,
  jump: JumpInProgress,
  viewport: Viewport
) {
  const from = worldToScreen(viewport, findSystem(state.galaxy, jump.fromSystemId).position);
  const to = worldToScreen(viewport, findSystem(state.galaxy, jump.toSystemId).position);
  const heading = Math.atan2(to.y - from.y, to.x - from.x);
  const elapsed = state.time - jump.startedAt;
  scene
    .moveTo(from.x, from.y)
    .lineTo(to.x, to.y)
    .stroke({ color: COLORS.selection, width: 1, alpha: 0.35 });
  scene.circle(to.x, to.y, 9).stroke({ color: COLORS.selection, width: 2, alpha: 0.8 });

  if (elapsed < JUMP_CHARGE_SECONDS) {
    const charge = elapsed / JUMP_CHARGE_SECONDS;
    for (const offset of [0, 0.33, 0.66]) {
      const ring = (charge * 2 + offset) % 1;
      scene
        .circle(from.x, from.y, 4 + 22 * (1 - ring))
        .stroke({ color: COLORS.shipEngine, width: 1.5, alpha: ring * (0.4 + 0.6 * charge) });
    }
    scene.circle(from.x, from.y, 3 + 7 * charge).fill({ color: COLORS.shipEngine, alpha: 0.35 });
    drawShipJumping(shipLayer, from, heading, charge);
    return;
  }

  const travel = Math.min(1, (elapsed - JUMP_CHARGE_SECONDS) / JUMP_TRAVEL_SECONDS);
  const at = easeInOut(travel);
  const ship = { x: from.x + (to.x - from.x) * at, y: from.y + (to.y - from.y) * at };
  const tailAt = easeInOut(Math.max(0, travel - 0.3));
  const tail = { x: from.x + (to.x - from.x) * tailAt, y: from.y + (to.y - from.y) * tailAt };
  scene
    .moveTo(tail.x, tail.y)
    .lineTo(ship.x, ship.y)
    .stroke({ color: COLORS.shipEngine, width: 3, alpha: 0.8, cap: 'round' });
  if (travel > 0.7) {
    const flash = (travel - 0.7) / 0.3;
    scene
      .circle(to.x, to.y, 6 + 18 * flash)
      .stroke({ color: COLORS.shipEngine, width: 2, alpha: 1 - flash });
  }
  drawShipJumping(shipLayer, ship, heading, 1);
}
