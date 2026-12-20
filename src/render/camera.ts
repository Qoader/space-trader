import type { View } from '../game/state';
import type { Vec2 } from '../game/vector';
import { fitViewport, type Viewport } from './viewport';

/**
 * The player's pan and zoom over one view. `center` is the world point at the middle of the
 * screen; `zoom` multiplies the scale that fits the whole view on screen (1 = fitted).
 * Pure: no Pixi or DOM here.
 */
export type Camera = { center: Vec2; zoom: number };

/** Zoom limits per view. The transition thresholds below lie inside them. */
export const ZOOM_LIMITS: Record<View, { min: number; max: number }> = {
  system: { min: 0.4, max: 8 },
  // The galaxy is endless: zoomed right out, the map shows about 300 ly around its centre.
  galaxy: { min: 0.35, max: 6 }
};

/** Zooming the system view out below this switches to the galaxy map. */
export const SYSTEM_EXIT_ZOOM = 0.55;
/** Zooming the galaxy map in above this switches to the system view. */
export const GALAXY_EXIT_ZOOM = 5;
/**
 * Cameras a zoom transition lands on, chosen so the zoom keeps going in the same direction
 * without immediately crossing back: the galaxy map opens zoomed in on the current system, the
 * system view opens a little zoomed out, so zooming further in settles on the whole system.
 */
export const GALAXY_ENTRY_ZOOM = 3;
export const SYSTEM_ENTRY_ZOOM = 0.75;

export const defaultCamera = (): Camera => ({ center: { x: 0, y: 0 }, zoom: 1 });

/** Viewport for a camera over a world of radius `worldRadius` centred on the origin. */
export function cameraViewport(
  width: number,
  height: number,
  worldRadius: number,
  camera: Camera
): Viewport {
  const fit = fitViewport(width, height, worldRadius);
  const scale = fit.scale * camera.zoom;
  return {
    centerX: fit.centerX - camera.center.x * scale,
    centerY: fit.centerY - camera.center.y * scale,
    scale
  };
}

/** Keeps the camera centre inside the world so the map can never be panned out of sight. */
export function clampCamera(camera: Camera, worldRadius: number): Camera {
  const { x, y } = camera.center;
  const d = Math.hypot(x, y);
  if (d <= worldRadius) return camera;
  return { ...camera, center: { x: (x / d) * worldRadius, y: (y / d) * worldRadius } };
}

/** Moves the camera so the world follows a drag of `dx`, `dy` screen pixels. */
export function panCamera(camera: Camera, viewport: Viewport, dx: number, dy: number): Camera {
  return {
    ...camera,
    center: { x: camera.center.x - dx / viewport.scale, y: camera.center.y - dy / viewport.scale }
  };
}

/**
 * Multiplies the zoom by `factor` while keeping the world point under `screen` fixed.
 * The zoom is clamped to `[min, max]`; callers check the result for view transitions first.
 */
export function zoomCameraAt(
  camera: Camera,
  viewport: Viewport,
  screen: Vec2,
  factor: number,
  min: number,
  max: number
): Camera {
  const zoom = Math.min(max, Math.max(min, camera.zoom * factor));
  const applied = zoom / camera.zoom;
  // World point under the cursor stays put: centre moves toward it by (1 - 1/applied).
  const worldX = (screen.x - viewport.centerX) / viewport.scale;
  const worldY = (screen.y - viewport.centerY) / viewport.scale;
  const k = 1 - 1 / applied;
  return {
    zoom,
    center: {
      x: camera.center.x + (worldX - camera.center.x) * k,
      y: camera.center.y + (worldY - camera.center.y) * k
    }
  };
}

/** The view a zoom to `zoom` should switch to, or null to stay in `view`. */
export function zoomTransition(view: View, zoom: number): View | null {
  if (view === 'system' && zoom < SYSTEM_EXIT_ZOOM) return 'galaxy';
  if (view === 'galaxy' && zoom > GALAXY_EXIT_ZOOM) return 'system';
  return null;
}
