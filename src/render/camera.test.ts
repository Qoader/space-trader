import { describe, expect, it } from 'vitest';
import {
  GALAXY_ENTRY_ZOOM,
  GALAXY_EXIT_ZOOM,
  SYSTEM_ENTRY_ZOOM,
  SYSTEM_EXIT_ZOOM,
  ZOOM_LIMITS,
  cameraViewport,
  clampCamera,
  defaultCamera,
  panCamera,
  zoomCameraAt,
  zoomTransition
} from './camera';
import { fitViewport, screenToWorld, worldToScreen } from './viewport';

describe('camera', () => {
  it('matches the fitted viewport by default', () => {
    expect(cameraViewport(390, 844, 300, defaultCamera())).toEqual(fitViewport(390, 844, 300));
  });

  it('puts the camera centre in the middle of the screen', () => {
    const v = cameraViewport(400, 800, 100, { center: { x: 30, y: -20 }, zoom: 2 });
    const p = worldToScreen(v, { x: 30, y: -20 });
    expect(p.x).toBeCloseTo(200);
    expect(p.y).toBeCloseTo(400);
  });

  it('keeps the world point under the cursor fixed while zooming', () => {
    const camera = { center: { x: 10, y: 5 }, zoom: 1.5 };
    const before = cameraViewport(400, 800, 100, camera);
    const cursor = { x: 320, y: 130 };
    const world = screenToWorld(before, cursor);
    const zoomed = zoomCameraAt(camera, before, cursor, 1.8, 0.1, 10);
    expect(zoomed.zoom).toBeCloseTo(2.7);
    const after = worldToScreen(cameraViewport(400, 800, 100, zoomed), world);
    expect(after.x).toBeCloseTo(cursor.x);
    expect(after.y).toBeCloseTo(cursor.y);
  });

  it('clamps the zoom to its limits', () => {
    const camera = defaultCamera();
    const v = cameraViewport(400, 800, 100, camera);
    expect(zoomCameraAt(camera, v, { x: 0, y: 0 }, 100, 0.5, 4).zoom).toBe(4);
    expect(zoomCameraAt(camera, v, { x: 0, y: 0 }, 0.01, 0.5, 4).zoom).toBe(0.5);
  });

  it('moves the world with a drag', () => {
    const camera = defaultCamera();
    const v = cameraViewport(400, 800, 100, camera);
    const world = screenToWorld(v, { x: 100, y: 100 });
    const panned = panCamera(camera, v, 40, -25);
    const after = worldToScreen(cameraViewport(400, 800, 100, panned), world);
    expect(after.x).toBeCloseTo(140);
    expect(after.y).toBeCloseTo(75);
  });

  it('keeps the camera centre inside the world', () => {
    const clamped = clampCamera({ center: { x: 300, y: 400 }, zoom: 2 }, 100);
    expect(clamped.center.x).toBeCloseTo(60);
    expect(clamped.center.y).toBeCloseTo(80);
    const inside = { center: { x: 10, y: 10 }, zoom: 1 };
    expect(clampCamera(inside, 100)).toBe(inside);
  });

  it('switches views when zooming past the thresholds', () => {
    expect(zoomTransition('system', SYSTEM_EXIT_ZOOM - 0.01)).toBe('galaxy');
    expect(zoomTransition('system', 1)).toBeNull();
    expect(zoomTransition('galaxy', GALAXY_EXIT_ZOOM + 0.01)).toBe('system');
    expect(zoomTransition('galaxy', 1)).toBeNull();
  });

  it('lands each transition inside the new view, away from its own threshold', () => {
    expect(zoomTransition('galaxy', GALAXY_ENTRY_ZOOM)).toBeNull();
    expect(zoomTransition('system', SYSTEM_ENTRY_ZOOM)).toBeNull();
    for (const view of ['system', 'galaxy'] as const) {
      const { min, max } = ZOOM_LIMITS[view];
      const threshold = view === 'system' ? SYSTEM_EXIT_ZOOM : GALAXY_EXIT_ZOOM;
      expect(threshold).toBeGreaterThan(min);
      expect(threshold).toBeLessThan(max);
    }
  });
});
