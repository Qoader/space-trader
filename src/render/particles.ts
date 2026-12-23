import type { Graphics } from 'pixi.js';
import type { Vec2 } from '../core/vector';
import { worldToScreen, type Viewport } from './viewport';

/**
 * A tiny particle system for the system view: engine exhaust, bursts when something good (or
 * bad) happens. Particles live in world coordinates so they stay put as the camera moves, and
 * fade and shrink over their life. Purely decorative: `Math.random` is fine here.
 */
type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: number;
  /** Radius in screen pixels at birth. */
  size: number;
  /** Velocity kept per second, 0 to 1. */
  drag: number;
};

/** Never more than this many at once: the dev VM renders in software. */
const MAX_PARTICLES = 220;

export type BurstOptions = {
  count: number;
  colors: readonly number[];
  /** World units per second. */
  speed: number;
  life: number;
  size?: number;
};

export type Particles = ReturnType<typeof createParticles>;

export function createParticles() {
  let particles: Particle[] = [];

  function add(p: Particle) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    particles.push(p);
  }

  return {
    /** Particles thrown out in every direction from `at`. */
    burst(at: Vec2, { count, colors, speed, life, size = 2.5 }: BurstOptions) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const v = speed * (0.35 + Math.random() * 0.65);
        add({
          x: at.x,
          y: at.y,
          vx: Math.cos(angle) * v,
          vy: Math.sin(angle) * v,
          life: life * (0.6 + Math.random() * 0.4),
          maxLife: life,
          color: colors[i % colors.length]!,
          size: size * (0.6 + Math.random() * 0.6),
          drag: 0.15
        });
      }
    },

    /** Exhaust behind a ship at `at` heading `heading` radians. */
    exhaust(at: Vec2, heading: number, color: number, scale: number) {
      const back = heading + Math.PI;
      const offset = 7 / scale;
      for (let i = 0; i < 2; i++) {
        const spread = (Math.random() - 0.5) * 0.6;
        const v = (25 + Math.random() * 25) / scale;
        add({
          x: at.x + Math.cos(back) * offset,
          y: at.y + Math.sin(back) * offset,
          vx: Math.cos(back + spread) * v,
          vy: Math.sin(back + spread) * v,
          life: 0.45,
          maxLife: 0.45,
          color,
          size: 2.2 + Math.random(),
          drag: 0.05
        });
      }
    },

    update(dt: number) {
      for (const p of particles) {
        const keep = Math.pow(p.drag, dt);
        p.vx *= keep;
        p.vy *= keep;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
      }
      particles = particles.filter((p) => p.life > 0);
    },

    draw(g: Graphics, viewport: Viewport) {
      g.clear();
      for (const p of particles) {
        const t = p.life / p.maxLife;
        const at = worldToScreen(viewport, p);
        g.circle(at.x, at.y, Math.max(0.5, p.size * t)).fill({ color: p.color, alpha: t });
      }
    },

    clear() {
      particles = [];
    }
  };
}
