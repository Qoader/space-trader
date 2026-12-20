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

/** Screen size in pixels and the radius of the world a view shows. */
export type Frame = { width: number; height: number; worldRadius: number };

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
  const cameras: Record<View, Camera> = { system: defaultCamera(), galaxy: defaultCamera() };
  let view = initialView;
  let transitionAt = -Infinity;

  /** The viewport of a view's camera, after keeping the camera inside its world. */
  function viewport(of: View): Viewport {
    const { width, height, worldRadius } = measure(of);
    cameras[of] = clampCamera(cameras[of], worldRadius);
    return cameraViewport(width, height, worldRadius, cameras[of]);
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
      cameras[view] = defaultCamera();
      return true;
    },

    pan(dx: number, dy: number) {
      const current = viewport(view); // clamps the camera first
      cameras[view] = panCamera(cameras[view], current, dx, dy);
    },

    /**
     * Zooms around a screen point. Zooming past the view's threshold, outside the cooldown,
     * switches views instead and returns the new one; the galaxy map then opens zoomed in on
     * `galaxyFocus`.
     */
    zoom(at: Vec2, factor: number, galaxyFocus: Vec2): View | null {
      const current = viewport(view); // clamps the camera first
      const camera = cameras[view];
      const next = zoomTransition(view, camera.zoom * factor);
      if (next && now() - transitionAt > TRANSITION_COOLDOWN_MS) {
        transitionAt = now();
        cameras[next] =
          next === 'galaxy'
            ? { center: galaxyFocus, zoom: GALAXY_ENTRY_ZOOM }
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
      cameras[view] = defaultCamera();
    }
  };
}
