import type { GameControllerOptions } from './game/gameController';

/** Reads controller options from the page URL: `?seed=42&speed=20`. */
export function optionsFromQuery(search: string): GameControllerOptions {
  const params = new URLSearchParams(search);
  const seed = Number(params.get('seed'));
  const speed = Number(params.get('speed'));
  return {
    seed: Number.isInteger(seed) && seed > 0 ? seed : undefined,
    speedMultiplier: Number.isFinite(speed) && speed > 0 ? speed : undefined
  };
}
