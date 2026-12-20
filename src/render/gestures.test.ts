import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOUBLE_TAP_MS, DRAG_THRESHOLD, createGestureRecognizer } from './gestures';

const setup = () => {
  const handlers = { tap: vi.fn(), doubleTap: vi.fn(), pan: vi.fn(), zoom: vi.fn() };
  return { handlers, gestures: createGestureRecognizer(handlers) };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('gesture recognizer', () => {
  it('waits for a possible double tap before acting on a single tap', () => {
    const { handlers, gestures } = setup();
    gestures.down(1, { x: 10, y: 10 });
    gestures.up(1, { x: 10, y: 10 });
    expect(handlers.tap).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(handlers.tap).toHaveBeenCalledWith({ x: 10, y: 10 });
  });

  it('turns two close taps into one double tap and no single tap', () => {
    const { handlers, gestures } = setup();
    for (const x of [10, 20]) {
      gestures.down(1, { x, y: 10 });
      gestures.up(1, { x, y: 10 });
    }
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(handlers.doubleTap).toHaveBeenCalledOnce();
    expect(handlers.tap).not.toHaveBeenCalled();
  });

  it('treats two distant taps as two single taps', () => {
    const { handlers, gestures } = setup();
    for (const x of [10, 200]) {
      gestures.down(1, { x, y: 10 });
      gestures.up(1, { x, y: 10 });
    }
    expect(handlers.tap).toHaveBeenCalledWith({ x: 10, y: 10 });
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(handlers.tap).toHaveBeenLastCalledWith({ x: 200, y: 10 });
    expect(handlers.doubleTap).not.toHaveBeenCalled();
  });

  it('pans once the pointer moves past the drag threshold, and then never taps', () => {
    const { handlers, gestures } = setup();
    gestures.down(1, { x: 0, y: 0 });
    gestures.move(1, { x: DRAG_THRESHOLD, y: 0 });
    expect(handlers.pan).not.toHaveBeenCalled();
    gestures.move(1, { x: 20, y: 0 });
    gestures.move(1, { x: 25, y: 5 });
    expect(handlers.pan.mock.calls).toEqual([
      [20, 0],
      [5, 5]
    ]);
    gestures.up(1, { x: 25, y: 5 });
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(handlers.tap).not.toHaveBeenCalled();
  });

  it('pinches to zoom around the midpoint of two pointers', () => {
    const { handlers, gestures } = setup();
    gestures.down(1, { x: 0, y: 0 });
    gestures.down(2, { x: 100, y: 0 });
    gestures.move(2, { x: 200, y: 0 });
    expect(handlers.zoom).toHaveBeenCalledWith({ x: 100, y: 0 }, 2);
    expect(handlers.pan).toHaveBeenCalledWith(50, 0);
    gestures.up(2, { x: 200, y: 0 });
    gestures.up(1, { x: 0, y: 0 });
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(handlers.tap).not.toHaveBeenCalled();
  });

  it('never taps on a cancelled pointer', () => {
    const { handlers, gestures } = setup();
    gestures.down(1, { x: 10, y: 10 });
    gestures.up(1, { x: 10, y: 10 }, true);
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(handlers.tap).not.toHaveBeenCalled();
  });

  it('zooms out on a wheel scroll away from the user, faster when pinching', () => {
    const { handlers, gestures } = setup();
    gestures.wheel({ x: 0, y: 0 }, 100, false);
    gestures.wheel({ x: 0, y: 0 }, 100, true);
    const [plain, pinch] = handlers.zoom.mock.calls.map(([, factor]) => factor as number);
    expect(plain).toBeLessThan(1);
    expect(pinch).toBeLessThan(plain!);
  });

  it('drops a pending tap when disposed', () => {
    const { handlers, gestures } = setup();
    gestures.down(1, { x: 10, y: 10 });
    gestures.up(1, { x: 10, y: 10 });
    gestures.dispose();
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(handlers.tap).not.toHaveBeenCalled();
  });
});
