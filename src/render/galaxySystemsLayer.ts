import { Container, Graphics } from 'pixi.js';
import { fogVersion } from '../domain/travel/exploration';
import type { GameState } from '../app/state';
import { HOSTILE_BELOW, STANDINGS } from '../domain/politics/reputation';

const ALLIED_AT = STANDINGS.at(-1)!.min;
import { drawGalaxySystems, type WorldRect } from './draw/galaxyView';
import type { Faction } from '../domain/politics/factions';
import { territoryShape } from '../domain/politics/territory';
import { screenToWorld, type Viewport } from './viewport';

/** Screen pixels drawn beyond each edge of the screen, so small pans need no redraw. */
const MARGIN_PX = 160;
/** Zoom change, either way, a drawing may be scaled by before it is redrawn sharp. */
const MAX_RESCALE = 1.25;

/**
 * The galaxy map's systems. The systems around the screen are drawn once, then pans and small
 * zooms only move and scale the drawing; it is redrawn when the screen leaves the drawn area or
 * the zoom changes too much, or what the sensors have scanned changes, so a pan does not rebuild
 * hundreds of shapes every frame.
 *
 * Caching the drawing as a texture (`cacheAsTexture`) was tried and halved the frame rate in
 * headless Chromium's software renderer: a large texture costs more to fill than the circles.
 */
export function createGalaxySystemsLayer() {
  const graphics = new Graphics();
  const layer = new Container();
  layer.addChild(graphics);
  let drawn: { viewport: Viewport; rect: WorldRect; fog: string } | null = null;
  /** Territories in view whose shapes are not worked out yet. */
  let pending: Faction[] = [];
  /** What the drawing depends on besides the viewport: the fog and the known prices. */
  const version = (state: GameState) =>
    `${fogVersion(state)}|${state.visited.size}|${state.known.size}|${state.outposts.length}|${Object.entries(
      state.reputation
    )
      .filter(([, value]) => value < HOSTILE_BELOW || value >= ALLIED_AT)
      .map(([id, value]) => `${id}${value < HOSTILE_BELOW ? '-' : '+'}`)
      .join()}`;

  const screenRect = (viewport: Viewport, width: number, height: number, margin: number) => {
    const a = screenToWorld(viewport, { x: -margin, y: -margin });
    const b = screenToWorld(viewport, { x: width + margin, y: height + margin });
    return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
  };

  return {
    layer,

    /** Shows the systems for `viewport` on a `width` × `height` screen. */
    show(state: GameState, viewport: Viewport, width: number, height: number) {
      layer.visible = true;
      // Work out one territory still missing, then draw again with it.
      const next = pending.shift();
      if (next) {
        territoryShape(state.galaxy, next);
        drawn = null;
      }
      const visible = screenRect(viewport, width, height, 0);
      const k = drawn ? viewport.scale / drawn.viewport.scale : 1;
      const covered =
        drawn !== null &&
        drawn.fog === version(state) &&
        k <= MAX_RESCALE &&
        k >= 1 / MAX_RESCALE &&
        visible.x0 >= drawn.rect.x0 &&
        visible.y0 >= drawn.rect.y0 &&
        visible.x1 <= drawn.rect.x1 &&
        visible.y1 <= drawn.rect.y1;
      if (!covered) {
        const rect = screenRect(viewport, width, height, MARGIN_PX);
        drawn = { viewport, rect, fog: version(state) };
        pending = drawGalaxySystems(graphics, state, viewport, rect).pending;
      }
      // Drawn at screen point s for the drawing's viewport; now at centre + (s − centre₀)·k.
      const scale = drawn ? viewport.scale / drawn.viewport.scale : 1;
      const from = drawn?.viewport ?? viewport;
      layer.scale.set(scale);
      layer.position.set(
        viewport.centerX - from.centerX * scale,
        viewport.centerY - from.centerY * scale
      );
    },

    hide() {
      layer.visible = false;
    }
  };
}
