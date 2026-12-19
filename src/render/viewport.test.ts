import { describe, expect, it } from 'vitest';
import { fitViewport, screenToWorld, worldToScreen } from './viewport';

describe('viewport', () => {
  it('fits the world radius into the smaller screen side', () => {
    const v = fitViewport(400, 800, 100, 0);
    expect(worldToScreen(v, { x: 100, y: 0 })).toEqual({ x: 400, y: 400 });
  });

  it('round-trips between screen and world', () => {
    const v = fitViewport(390, 844, 350);
    const p = { x: 12.5, y: -40 };
    const back = screenToWorld(v, worldToScreen(v, p));
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  });
});
