import type { GameState } from '../app/state';
import { COLORS } from './palette';
import type { Particles } from './particles';

/**
 * Particle bursts at the ship for the events the controller queued: an arrival, a cache, a
 * profitable sale, a goal or delivery, a bad turn, a hit outside battle. Each event bursts once.
 */
export function createEventBursts(state: GameState, particles: Particles) {
  // Events already queued when the view opens were celebrated before.
  let lastFx = state.fx.at(-1)?.id ?? 0;
  let lastSystemId = state.systemId;
  let lastHull = state.ship.hull;

  /** Marks every queued event as seen, without bursts (the map celebrates in the HUD alone). */
  function skip() {
    lastFx = Math.max(lastFx, state.fx.at(-1)?.id ?? 0);
    lastHull = state.ship.hull;
  }

  /** Bursts for what happened since the last frame; `scale` is the view's pixels per unit. */
  function emit(scale: number) {
    const at = state.shipPosition;
    const px = (n: number) => n / scale;
    if (state.systemId !== lastSystemId) {
      lastSystemId = state.systemId;
      particles.clear();
      particles.burst(at, { count: 14, colors: [COLORS.shipEngine], speed: px(120), life: 0.8 });
    }
    // A hit outside battle throws sparks off the hull (a fight shows its own damage).
    if (state.ship.hull < lastHull && !state.battle)
      particles.burst(at, { count: 18, colors: [0xff5a6a, 0xffb27a], speed: px(170), life: 0.7 });
    for (const event of state.fx) {
      if (event.id <= lastFx) continue;
      if (event.kind === 'cache')
        particles.burst(at, { count: 12, colors: [COLORS.cache], speed: px(140), life: 1 });
      else if (event.kind === 'sale' && event.profit > 0)
        particles.burst(at, { count: 8, colors: [0xe9c46a], speed: px(80), life: 0.7 });
      else if (event.kind === 'goal' || event.kind === 'contract')
        particles.burst(at, { count: 16, colors: [0xe9c46a, 0xe6e9f0], speed: px(140), life: 1 });
      else if (event.kind === 'wrecked')
        particles.burst(at, { count: 30, colors: [0xff5a6a, 0xffb27a], speed: px(220), life: 0.9 });
      else if (event.kind === 'notice' && event.tone === 'bad')
        particles.burst(at, { count: 10, colors: [0xff7a85], speed: px(110), life: 0.6 });
    }
    skip();
  }

  return { emit, skip };
}
