import { Container, Graphics, RenderTexture, Sprite, type Renderer } from 'pixi.js';
import { fogVersion } from '../domain/travel/exploration';
import type { GameState } from '../app/state';
import { HOSTILE_BELOW, STANDINGS } from '../domain/politics/reputation';

const ALLIED_AT = STANDINGS.at(-1)!.min;
import { drawGalaxySystems } from './draw/galaxySystems';
import { drawTerritoryHaze, HAZE_GAIN, type WorldRect } from './draw/territories';
import type { Faction } from '../domain/politics/factions';
import { territoryShape } from '../domain/politics/territory';
import { screenToWorld, type Viewport } from './viewport';

/** Screen pixels drawn beyond each edge of the screen, so small pans need no redraw. */
const MARGIN_PX = 160;
/** Zoom change, either way, a drawing may be scaled by before it is redrawn sharp. */
const MAX_RESCALE = 1.25;
/**
 * The territory haze is drawn this many times smaller than the screen, then stretched back: its
 * overlapping discs would cost too much to fill at full size, and the stretch blurs it for free.
 */
const HAZE_DOWNSCALE = 8;

/**
 * The galaxy map's systems. The systems around the screen are drawn once, then pans and small
 * zooms only move and scale the drawing; it is redrawn when the screen leaves the drawn area or
 * the zoom changes too much, or what the sensors have scanned changes, so a pan does not rebuild
 * hundreds of shapes every frame.
 *
 * Caching the drawing as a texture (`cacheAsTexture`) was tried and halved the frame rate in
 * headless Chromium's software renderer: a large texture costs more to fill than the circles.
 * Only the territory haze goes through a texture, a small one.
 */
export function createGalaxySystemsLayer(renderer: () => Renderer) {
  const graphics = new Graphics();
  const hazeShapes = new Graphics();
  const hazeTexture = RenderTexture.create({ width: 1, height: 1 });
  const haze = new Sprite(hazeTexture);
  haze.alpha = 1 / HAZE_GAIN;
  const layer = new Container();
  layer.addChild(haze, graphics);

  /** Renders the haze for `drawn` into the small texture, covering the drawn area. */
  const drawHaze = (
    state: GameState,
    viewport: Viewport,
    territories: Parameters<typeof drawTerritoryHaze>[3],
    width: number,
    height: number
  ) => {
    const w = Math.max(1, Math.ceil((width + 2 * MARGIN_PX) / HAZE_DOWNSCALE));
    const h = Math.max(1, Math.ceil((height + 2 * MARGIN_PX) / HAZE_DOWNSCALE));
    if (hazeTexture.width !== w || hazeTexture.height !== h) hazeTexture.resize(w, h);
    hazeShapes.clear();
    drawTerritoryHaze(hazeShapes, state, viewport, territories);
    hazeShapes.scale.set(1 / HAZE_DOWNSCALE);
    hazeShapes.position.set(MARGIN_PX / HAZE_DOWNSCALE, MARGIN_PX / HAZE_DOWNSCALE);
    renderer().render({ container: hazeShapes, target: hazeTexture, clear: true });
    haze.scale.set(HAZE_DOWNSCALE);
    haze.position.set(-MARGIN_PX, -MARGIN_PX);
  };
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
        const inView = drawGalaxySystems(graphics, state, viewport, rect);
        pending = inView.pending;
        drawHaze(state, viewport, inView.territories, width, height);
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
