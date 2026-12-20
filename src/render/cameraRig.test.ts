import { describe, expect, it } from 'vitest';
import {
  GALAXY_ENTRY_ZOOM,
  GALAXY_EXIT_ZOOM,
  SYSTEM_ENTRY_ZOOM,
  SYSTEM_EXIT_ZOOM,
  ZOOM_LIMITS
} from './camera';
import { TRANSITION_COOLDOWN_MS, createCameraRig } from './cameraRig';

const frame = { width: 400, height: 400, worldRadius: 100 };
const setup = () => {
  let time = 0;
  const rig = createCameraRig(
    'system',
    () => frame,
    () => time
  );
  return { rig, advance: (ms: number) => (time += ms) };
};
const centre = { x: 200, y: 200 };

describe('camera rig', () => {
  it('zooms within a view and clamps to its limits', () => {
    const { rig } = setup();
    expect(rig.zoom(centre, 2, { x: 0, y: 0 })).toBeNull();
    expect(rig.zoomOf('system')).toBeCloseTo(2);
    rig.zoom(centre, 100, { x: 0, y: 0 });
    expect(rig.zoomOf('system')).toBe(ZOOM_LIMITS.system.max);
  });

  it('opens the galaxy map on the focus when zoomed out past the threshold', () => {
    const { rig } = setup();
    expect(rig.zoom(centre, SYSTEM_EXIT_ZOOM * 0.9, { x: 30, y: -20 })).toBe('galaxy');
    expect(rig.zoomOf('galaxy')).toBe(GALAXY_ENTRY_ZOOM);
    expect(rig.viewport('galaxy').centerX).toBeCloseTo(200 - 30 * rig.viewport('galaxy').scale);
    // The controller now shows the galaxy: following it is not a button switch.
    expect(rig.follow('galaxy')).toBe(false);
  });

  it('cannot switch back until the cooldown has passed', () => {
    const { rig, advance } = setup();
    rig.zoom(centre, SYSTEM_EXIT_ZOOM * 0.9, { x: 0, y: 0 });
    const back = GALAXY_EXIT_ZOOM / GALAXY_ENTRY_ZOOM + 0.5;
    expect(rig.zoom(centre, back, { x: 0, y: 0 })).toBeNull();
    advance(TRANSITION_COOLDOWN_MS + 1);
    rig.reset();
    expect(rig.zoom(centre, GALAXY_EXIT_ZOOM + 0.5, { x: 0, y: 0 })).toBe('system');
    expect(rig.zoomOf('system')).toBe(SYSTEM_ENTRY_ZOOM);
  });

  it('resets the camera when a button switches views', () => {
    const { rig } = setup();
    rig.pan(50, 0);
    rig.zoom(centre, 2, { x: 0, y: 0 });
    expect(rig.follow('galaxy')).toBe(true);
    expect(rig.follow('system')).toBe(true);
    expect(rig.zoomOf('system')).toBe(1);
  });

  it('pans the map with the drag and never out of the world', () => {
    const { rig } = setup();
    const before = rig.viewport('system');
    rig.pan(30, 0);
    expect(rig.viewport('system').centerX).toBeCloseTo(before.centerX + 30);
    rig.pan(-1e6, 0);
    const v = rig.viewport('system');
    expect((200 - v.centerX) / v.scale).toBeCloseTo(frame.worldRadius);
  });
});
