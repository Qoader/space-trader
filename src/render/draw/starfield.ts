import type { Graphics } from 'pixi.js';
import { createRandom } from '../../game/random';

const STAR_COUNT = 160;

/** A fixed backdrop of faint stars, seeded so it never flickers between redraws. */
export function drawStarfield(g: Graphics, seed: number, width: number, height: number) {
  const random = createRandom(seed);
  g.clear();
  for (let i = 0; i < STAR_COUNT; i++) {
    g.circle(random.range(0, width), random.range(0, height), random.range(0.4, 1.4)).fill({
      color: 0xffffff,
      alpha: random.range(0.2, 0.8)
    });
  }
}
