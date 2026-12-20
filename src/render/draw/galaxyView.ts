import type { Graphics } from 'pixi.js';
import { findSystem } from '../../game/galaxy';
import { shipStats } from '../../game/ship';
import { currentSystem, type GameState } from '../../game/state';
import { COLORS } from '../palette';
import { worldToScreen, type Viewport } from '../viewport';
import { drawShipMarker } from './ship';

/** The galaxy map: jump range, the selected route, every system and the ship's marker. */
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
  for (const system of galaxy.systems) {
    const p = worldToScreen(viewport, system.position);
    scene.circle(p.x, p.y, 3.5).fill(system.starColor);
    if (system.planets.some((planet) => planet.civilization))
      scene.circle(p.x, p.y, 6).stroke({ color: COLORS.civilization, width: 1, alpha: 0.6 });
  }
  drawShipMarker(shipLayer, here);
}
