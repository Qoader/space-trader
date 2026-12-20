import type { Vec2 } from '../core/vector';

/** A pointer that moves further than this many pixels pans instead of tapping. */
export const DRAG_THRESHOLD = 8;
/**
 * A second tap this soon after the first, and this close to it, is a double tap. A single tap
 * waits this long before it acts.
 */
export const DOUBLE_TAP_MS = 250;
export const DOUBLE_TAP_SLOP = 30;
/** Zoom factor per pixel of mouse wheel / trackpad scroll. */
export const WHEEL_ZOOM_PER_PIXEL = 0.0015;
/** Ctrl+wheel is a trackpad pinch, which scrolls fewer pixels per gesture. */
const PINCH_WHEEL_BOOST = 6;

/** What gestures mean to the map. Points are in canvas pixels. */
export type GestureHandlers = {
  tap: (at: Vec2) => void;
  doubleTap: (at: Vec2) => void;
  /** The map should follow a drag of `dx`, `dy` pixels. */
  pan: (dx: number, dy: number) => void;
  /** The map should zoom by `factor` around `at`. */
  zoom: (at: Vec2, factor: number) => void;
};

export type GestureRecognizer = ReturnType<typeof createGestureRecognizer>;

const gap = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Turns raw pointer and wheel input into map gestures: one pointer taps, double taps or pans,
 * two pointers pinch to zoom and pan. Holds no DOM, so tests can feed it points directly.
 */
export function createGestureRecognizer(handlers: GestureHandlers) {
  const pointers = new Map<number, Vec2>();
  let dragged = false;
  /** Where the current single-pointer gesture started, to tell a tap from a drag. */
  let downAt: Vec2 = { x: 0, y: 0 };
  let pinchDistance = 0;
  /** A tap waiting to see whether a second tap makes it a double tap. */
  let pendingTap: { at: Vec2; timer: ReturnType<typeof setTimeout> } | null = null;

  /** Midpoint and spread of the two pinching pointers; only called while there are two. */
  const pinch = () => {
    const [a, b] = [...pointers.values()] as [Vec2, Vec2];
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: gap(a, b) };
  };

  function tapped(at: Vec2) {
    if (pendingTap && gap(at, pendingTap.at) <= DOUBLE_TAP_SLOP) {
      clearTimeout(pendingTap.timer);
      pendingTap = null;
      handlers.doubleTap(at);
      return;
    }
    if (pendingTap) {
      // Too far from the first tap: that one was a single tap after all.
      clearTimeout(pendingTap.timer);
      handlers.tap(pendingTap.at);
    }
    const timer = setTimeout(() => {
      pendingTap = null;
      handlers.tap(at);
    }, DOUBLE_TAP_MS);
    pendingTap = { at, timer };
  }

  return {
    down(id: number, at: Vec2) {
      pointers.set(id, at);
      if (pointers.size === 1) {
        dragged = false;
        downAt = at;
      }
      if (pointers.size === 2) {
        dragged = true; // a pinch never ends in a tap
        pinchDistance = pinch().distance;
      }
    },

    move(id: number, at: Vec2) {
      const previous = pointers.get(id);
      if (!previous) return;
      if (pointers.size === 1) {
        if (!dragged && gap(at, downAt) <= DRAG_THRESHOLD) return;
        if (!dragged) {
          dragged = true;
          handlers.pan(at.x - downAt.x, at.y - downAt.y);
        } else handlers.pan(at.x - previous.x, at.y - previous.y);
        pointers.set(id, at);
        return;
      }
      if (pointers.size === 2) {
        const before = pinch();
        pointers.set(id, at);
        const after = pinch();
        handlers.pan(after.mid.x - before.mid.x, after.mid.y - before.mid.y);
        if (pinchDistance > 0 && after.distance > 0) {
          handlers.zoom(after.mid, after.distance / pinchDistance);
        }
        pinchDistance = after.distance;
      }
    },

    /** A pointer lifted, or cancelled by the browser (which never counts as a tap). */
    up(id: number, at: Vec2, cancelled = false) {
      if (!pointers.has(id)) return;
      const wasTap = pointers.size === 1 && !dragged && !cancelled;
      pointers.delete(id);
      if (wasTap) tapped(at);
    },

    /** A wheel scroll of `pixels` (positive = away from the user, zooming out). */
    wheel(at: Vec2, pixels: number, pinching: boolean) {
      const speed = pinching ? WHEEL_ZOOM_PER_PIXEL * PINCH_WHEEL_BOOST : WHEEL_ZOOM_PER_PIXEL;
      handlers.zoom(at, Math.exp(-pixels * speed));
    },

    dispose() {
      if (pendingTap) clearTimeout(pendingTap.timer);
      pendingTap = null;
    }
  };
}

/** Feeds a canvas's pointer and wheel events to a recognizer. Returns a function that detaches. */
export function attachGestures(canvas: HTMLCanvasElement, recognizer: GestureRecognizer) {
  const local = (event: PointerEvent | WheelEvent): Vec2 => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const onDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    canvas.setPointerCapture?.(event.pointerId);
    recognizer.down(event.pointerId, local(event));
  };
  const onMove = (event: PointerEvent) => recognizer.move(event.pointerId, local(event));
  const onUp = (event: PointerEvent) =>
    recognizer.up(event.pointerId, local(event), event.type === 'pointercancel');
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    // Normalise line / page deltas (Firefox) to pixels.
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    recognizer.wheel(local(event), event.deltaY * unit, event.ctrlKey);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('wheel', onWheel);
    recognizer.dispose();
  };
}
