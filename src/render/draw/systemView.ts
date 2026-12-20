import type { Graphics } from 'pixi.js';
import { planetPosition } from '../../game/galaxy';
import { currentSystem, type GameState } from '../../game/state';
import { COLORS, PLANET_COLORS } from '../palette';
import { worldToScreen, type Viewport } from '../viewport';

/** The current star system: star, orbits, planets, civilization rings and the flight target. */
export function drawSystemView(scene: Graphics, state: GameState, viewport: Viewport) {
  const system = currentSystem(state);
  const s = viewport.scale;
  const centre = worldToScreen(viewport, { x: 0, y: 0 });
  scene.clear();
  scene
    .circle(centre.x, centre.y, system.starRadius * s * 1.8)
    .fill({ color: system.starColor, alpha: 0.15 });
  scene.circle(centre.x, centre.y, system.starRadius * s).fill(system.starColor);
  for (const planet of system.planets) {
    scene
      .circle(centre.x, centre.y, planet.orbitRadius * s)
      .stroke({ color: COLORS.orbit, width: 1 });
    const p = worldToScreen(viewport, planetPosition(planet, state.time));
    const r = Math.max(4, planet.radius * s);
    scene.circle(p.x, p.y, r).fill(PLANET_COLORS[planet.kind]);
    if (planet.civilization) {
      scene.circle(p.x, p.y, r + 4).stroke({ color: COLORS.civilization, width: 1.5, alpha: 0.9 });
    }
  }
  if (state.mode.kind === 'flying' && state.mode.target.kind === 'point') {
    const t = worldToScreen(viewport, state.mode.target.point);
    scene.circle(t.x, t.y, 6).stroke({ color: COLORS.selection, width: 1.5 });
  }
}
