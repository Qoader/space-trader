import type { View } from '../game/state';
import type { Vec2 } from '../game/vector';
import {
  GALAXY_ENTRY_ZOOM,
  SYSTEM_ENTRY_ZOOM,
  ZOOM_LIMITS,
  cameraViewport,
  clampCamera,
  defaultCamera,
  panCamera,
  zoomCameraAt,
  zoomTransition,
  type Camera
} from './camera';
import type { Viewport } from './viewport';

/** After a zoom switches views, further zooming cannot switch back for this long. */
export const TRANSITION_COOLDOWN_MS = 400;

/**
 * Screen size in pixels and the world a view shows: a circle of `worldRadius` around `origin`
 * (default: the world origin) fits the screen at zoom 1, and the camera may pan `panRadius`
 * (default: `worldRadius`) away from it.
 */
export type Frame = {
  width: number;
  height: number;
  worldRadius: number;
  origin?: Vec2;
  panRadius?: number;
};

export type CameraRig = ReturnType<typeof createCameraRig>;

/**
 * The player's pan and zoom over each view, and the zoom gestures that switch between the system
 * view and the galaxy map. A view's camera resets whenever the view changes, unless a zoom chose
 * the new camera. No Pixi or DOM: `measure` supplies the screen and `now` the clock.
 */
export function createCameraRig(
  initialView: View,
  measure: (view: View) => Frame,
  now: () => number = () => performance.now()
) {
  // Cameras are relative to their view's origin, which is read when the camera resets and then
  // kept: the galaxy map does not jump when the ship arrives somewhere else.
  const cameras: Record<View, Camera> = { system: defaultCamera(), galaxy: defaultCamera() };
  const origins: Record<View, Vec2 | null> = { system: null, galaxy: null };
  let view = initialView;
  let transitionAt = -Infinity;

  const originOf = (of: View): Vec2 => (origins[of] ??= measure(of).origin ?? { x: 0, y: 0 });

  function resetCamera(of: View, camera: Camera = defaultCamera()) {
    origins[of] = null;
    cameras[of] = camera;
  }

  /** The viewport of a view's camera around its origin, after keeping it inside its world. */
  function relativeViewport(of: View): Viewport {
    const { width, height, worldRadius, panRadius = worldRadius } = measure(of);
    cameras[of] = clampCamera(cameras[of], panRadius);
    return cameraViewport(width, height, worldRadius, cameras[of]);
  }

  /** The viewport of a view's camera, in world coordinates. */
  function viewport(of: View): Viewport {
    const relative = relativeViewport(of);
    const origin = originOf(of);
    return {
      centerX: relative.centerX - origin.x * relative.scale,
      centerY: relative.centerY - origin.y * relative.scale,
      scale: relative.scale
    };
  }

  return {
    viewport,
    zoomOf: (of: View) => cameras[of].zoom,

    /**
     * Tells the rig which view is showing. Returns true when the view changed without a zoom
     * (a button): that view's camera then resets to show all of it.
     */
    follow(current: View): boolean {
      if (current === view) return false;
      view = current;
      resetCamera(view);
      return true;
    },

    pan(dx: number, dy: number) {
      const current = relativeViewport(view); // clamps the camera first
      cameras[view] = panCamera(cameras[view], current, dx, dy);
    },

    /**
     * Zooms around a screen point. Zooming past the view's threshold, outside the cooldown,
     * switches views instead and returns the new one; the galaxy map then opens zoomed in on
     * `galaxyFocus`.
     */
    zoom(at: Vec2, factor: number, galaxyFocus: Vec2): View | null {
      const current = relativeViewport(view); // clamps the camera first
      const camera = cameras[view];
      const next = zoomTransition(view, camera.zoom * factor);
      if (next && now() - transitionAt > TRANSITION_COOLDOWN_MS) {
        transitionAt = now();
        resetCamera(next);
        const origin = originOf(next);
        cameras[next] =
          next === 'galaxy'
            ? {
                center: { x: galaxyFocus.x - origin.x, y: galaxyFocus.y - origin.y },
                zoom: GALAXY_ENTRY_ZOOM
              }
            : { center: { x: 0, y: 0 }, zoom: SYSTEM_ENTRY_ZOOM };
        view = next;
        return next;
      }
      const { min, max } = ZOOM_LIMITS[view];
      cameras[view] = zoomCameraAt(camera, current, at, factor, min, max);
      return null;
    },

    /** Shows the whole current view again. */
    reset() {
      resetCamera(view);
    }
  };
}
