import type { Container } from 'pixi.js';
import type { GameState } from '../app/state';
import { mixColor } from '../core/color';

/** How long a hit outside battle keeps the ship red and shaking, in seconds. */
const FLASH_SECONDS = 0.6;
const HIT_COLOR = 0xff5a6a;

/**
 * The ship's own answer to a hit outside battle (a storm, a reactor, a dive): it flushes red and
 * shudders for a moment, in the system view and on the map alike. A fight shows its own damage.
 */
export function createHullFlash(state: GameState) {
  let lastHull = state.ship.hull;
  let lastFx = state.fx.at(-1)?.id ?? 0;
  let left = 0;
  let strength = 0;

  /** Notices a hit, then tints and shakes `ship` (already positioned for this frame). */
  function apply(ship: Container, dt: number) {
    const hull = state.ship.hull;
    // A wreck counts in full: the tow leaves the hull higher than the blow did.
    const wrecked = state.fx.some((e) => e.id > lastFx && e.kind === 'wrecked');
    lastFx = Math.max(lastFx, state.fx.at(-1)?.id ?? 0);
    if (wrecked || (hull < lastHull && !state.battle)) {
      left = FLASH_SECONDS;
      strength = wrecked ? 1 : Math.min(1, 0.5 + (lastHull - hull) / 20);
    }
    lastHull = hull;
    if (left <= 0) {
      ship.tint = 0xffffff;
      return;
    }
    left = Math.max(0, left - dt);
    const t = left / FLASH_SECONDS;
    ship.tint = mixColor(0xffffff, HIT_COLOR, t * strength);
    const shake = 3 * t * strength;
    ship.position.x += (Math.random() - 0.5) * 2 * shake;
    ship.position.y += (Math.random() - 0.5) * 2 * shake;
  }

  return { apply };
}
