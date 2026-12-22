import { describe, expect, it } from 'vitest';
import { createParticles } from './particles';

const fakeGraphics = () => {
  let circles = 0;
  const g = {
    clear: () => ((circles = 0), g),
    circle: () => (circles++, g),
    fill: () => g,
    get circles() {
      return circles;
    }
  };
  return g;
};

describe('particles', () => {
  it('bursts, drifts, fades and dies', () => {
    const particles = createParticles();
    const g = fakeGraphics();
    const viewport = { centerX: 0, centerY: 0, scale: 1 };
    particles.burst({ x: 0, y: 0 }, { count: 10, colors: [1], speed: 100, life: 0.5 });
    particles.draw(g as never, viewport);
    expect(g.circles).toBe(10);
    particles.update(0.6);
    particles.draw(g as never, viewport);
    expect(g.circles).toBe(0);
  });

  it('keeps the number of particles bounded', () => {
    const particles = createParticles();
    const g = fakeGraphics();
    for (let i = 0; i < 50; i++)
      particles.burst({ x: 0, y: 0 }, { count: 20, colors: [1], speed: 10, life: 5 });
    particles.draw(g as never, { centerX: 0, centerY: 0, scale: 1 });
    expect(g.circles).toBeLessThanOrEqual(220);
  });
});
