import type { Vec2 } from '../game/vector';

/** Maps world coordinates to screen pixels: screen = centre + world * scale. No Pixi here. */
export type Viewport = { centerX: number; centerY: number; scale: number };

/** Fits a circle of `worldRadius` around the origin into a screen, leaving `margin` px free. */
export function fitViewport(
  width: number,
  height: number,
  worldRadius: number,
  margin = 24
): Viewport {
  const available = Math.max(1, Math.min(width, height) / 2 - margin);
  return { centerX: width / 2, centerY: height / 2, scale: available / worldRadius };
}

export const worldToScreen = (v: Viewport, p: Vec2): Vec2 => ({
  x: v.centerX + p.x * v.scale,
  y: v.centerY + p.y * v.scale
});

export const screenToWorld = (v: Viewport, p: Vec2): Vec2 => ({
  x: (p.x - v.centerX) / v.scale,
  y: (p.y - v.centerY) / v.scale
});
