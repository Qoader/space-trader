import { Application, Container, Graphics } from 'pixi.js';
import { systemOuterRadius } from '../game/galaxy';
import type { GameController } from '../game/gameController';
import { currentSystem } from '../game/state';
import { createCameraRig } from './cameraRig';
import { drawGalaxyView } from './draw/galaxyView';
import { createGalaxySystemsLayer } from './galaxySystemsLayer';
import { drawShip } from './draw/ship';
import { drawStarfield } from './draw/starfield';
import { drawSystemView } from './draw/systemView';
import { attachGestures, createGestureRecognizer } from './gestures';
import { planetAt, systemAt } from './hitTest';
import { COLORS } from './palette';
import { screenToWorld } from './viewport';

export type GameRuntime = { destroy: () => void };

const MAX_FRAME_SECONDS = 0.1;
const FADE_SECONDS = 0.25;
/** World units shown beyond the outermost orbit in the system view. */
const SYSTEM_VIEW_MARGIN = 70;
/** Light years the galaxy map shows around the current system, fitted to the screen. */
const GALAXY_MAP_RADIUS = 110;
/** Light years the galaxy map may be panned away from the system it opened on. */
const GALAXY_PAN_RADIUS = 500;

/**
 * Owns the Pixi application: startup, the frame loop that ticks the controller and redraws, and
 * disposal. It connects gestures to the camera rig and the controller. Everything it draws comes
 * from controller state; it holds no rules.
 */
export function createGameRuntime(host: HTMLElement, controller: GameController): GameRuntime {
  const { state } = controller;
  const app = new Application();
  let destroyed = false;
  let ready = false;
  let detachGestures = () => {};

  const stars = new Graphics();
  const scene = new Graphics();
  const systems = createGalaxySystemsLayer();
  const shipLayer = new Graphics();
  /** The map itself, faded in after a view switch; the starfield stays put. */
  const content = new Container();
  content.addChild(scene, systems.layer, shipLayer);
  const root = new Container();
  root.addChild(stars, content);

  const rig = createCameraRig(state.view, (view) => {
    const screen = { width: app.screen.width, height: app.screen.height };
    if (view === 'system') {
      return {
        ...screen,
        worldRadius: systemOuterRadius(currentSystem(state)) + SYSTEM_VIEW_MARGIN
      };
    }
    return {
      ...screen,
      worldRadius: GALAXY_MAP_RADIUS,
      origin: currentSystem(state).position,
      panRadius: GALAXY_PAN_RADIUS
    };
  });

  const fadeIn = () => (content.alpha = 0);
  /** Catches view switches made by buttons: they show the whole new view. */
  const syncView = () => {
    if (rig.follow(state.view)) fadeIn();
  };

  const gestures = createGestureRecognizer({
    tap(at) {
      syncView();
      const viewport = rig.viewport(state.view);
      const world = screenToWorld(viewport, at);
      if (state.view === 'galaxy') {
        controller.selectSystem(systemAt(state.galaxy, world, viewport.scale)?.id ?? null);
        return;
      }
      const planet = planetAt(currentSystem(state), state.time, world, viewport.scale);
      // A tap on empty space does nothing: the ship can only fly to a planet.
      if (planet) controller.flyToPlanet(planet.id);
    },
    doubleTap() {
      syncView();
      rig.reset();
    },
    pan(dx, dy) {
      syncView();
      rig.pan(dx, dy);
    },
    zoom(at, factor) {
      syncView();
      // Zooming in during a jump would leave the map, which waits for the arrival.
      if (state.jump) return;
      const next = rig.zoom(at, factor, currentSystem(state).position);
      if (!next) return;
      fadeIn();
      if (next === 'galaxy') controller.showGalaxy();
      else controller.showSystem();
    }
  });

  const frame = () => {
    const dt = Math.min(app.ticker.deltaMS / 1000, MAX_FRAME_SECONDS);
    controller.tick(dt);
    syncView();
    if (content.alpha < 1) content.alpha = Math.min(1, content.alpha + dt / FADE_SECONDS);
    const viewport = rig.viewport(state.view);
    // Exposed for e2e tests, which cannot see inside the canvas.
    const zoom = rig.zoomOf(state.view).toFixed(2);
    if (app.canvas.dataset.zoom !== zoom) app.canvas.dataset.zoom = zoom;
    if (state.view === 'galaxy') {
      systems.show(state.galaxy, viewport, app.screen.width, app.screen.height);
      drawGalaxyView(scene, shipLayer, state, viewport);
    } else {
      systems.hide();
      drawSystemView(scene, state, viewport);
      drawShip(shipLayer, state, viewport);
    }
  };

  const onResize = () =>
    drawStarfield(stars, state.galaxy.seed, app.screen.width, app.screen.height);

  void app
    .init({
      resizeTo: host,
      background: COLORS.space,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio, 2)
    })
    .then(() => {
      if (destroyed) {
        app.destroy(true);
        return;
      }
      ready = true;
      app.canvas.dataset.testid = 'game-canvas';
      app.canvas.setAttribute('aria-label', 'Space view');
      host.appendChild(app.canvas);
      app.stage.addChild(root);
      detachGestures = attachGestures(app.canvas, gestures);
      app.renderer.on('resize', onResize);
      onResize();
      app.ticker.add(frame);
    });

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      detachGestures();
      gestures.dispose();
      if (ready) {
        app.ticker.remove(frame);
        app.renderer.off('resize', onResize);
        app.destroy(true, { children: true });
      }
    }
  };
}
