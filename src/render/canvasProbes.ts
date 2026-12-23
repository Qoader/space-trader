import type { GameController } from '../app/gameController';
import { currentSystem } from '../app/state';
import { planetPosition } from '../domain/world/bodies';
import { worldToScreen, type Viewport } from './viewport';

/**
 * What e2e tests read off the canvas, which they cannot see inside: the zoom (`data-zoom`), the
 * planet orbited (`data-orbiting`, empty in flight) and something worth tapping (`data-target`).
 */
export function updateCanvasProbes(
  canvas: HTMLCanvasElement,
  controller: GameController,
  viewport: Viewport,
  zoom: number
) {
  const { state } = controller;
  const set = (key: string, value: string) => {
    if (canvas.dataset[key] !== value) canvas.dataset[key] = value;
  };
  set('zoom', zoom.toFixed(2));
  set('target', tapTarget(controller, viewport));
  set('orbiting', state.mode.kind === 'orbiting' ? state.mode.planetId : '');
}

/**
 * The screen point ("x,y") of something worth tapping, or "" if none. On the galaxy map, the
 * nearest system in jump range; in a system, the outermost planet the ship does not orbit (outer
 * planets move slowest).
 */
function tapTarget(controller: GameController, viewport: Viewport): string {
  const { state } = controller;
  let world;
  if (state.view === 'galaxy') {
    if (state.jump) return '';
    world = controller
      .getSnapshot()
      .jumps.filter((j) => j.inRange)
      .sort((a, b) => a.distance - b.distance)[0]?.system.position;
  } else {
    const orbited = state.mode.kind === 'orbiting' ? state.mode.planetId : null;
    const planet = currentSystem(state)
      .planets.filter((p) => p.id !== orbited)
      .at(-1);
    world = planet && planetPosition(planet, state.time);
  }
  if (!world) return '';
  const at = worldToScreen(viewport, world);
  return `${Math.round(at.x)},${Math.round(at.y)}`;
}
