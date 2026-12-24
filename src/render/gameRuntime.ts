import { Application, Container, Graphics } from 'pixi.js';
import { systemOuterRadius } from '../domain/world/system';
import { isBlackHole } from '../domain/travel/singularities';
import type { GameController } from '../app/gameController';
import { currentSystem } from '../app/state';
import { createPoliticsWarmer } from '../app/warmup';
import { createCameraRig } from './cameraRig';
import { drawGalaxyView } from './draw/galaxyView';
import { createGalaxySystemsLayer } from './galaxySystemsLayer';
import { drawShip } from './draw/ship';
import { drawStarfield } from './draw/starfield';
import { drawSystemView } from './draw/systemView';
import { createAmbientShips } from './draw/ambientShips';
import { createTrafficLayer } from './draw/traffic';
import { attachGestures, createGestureRecognizer } from './gestures';
import { planetAt, systemAt, vesselAt } from './hitTest';
import { planetPosition } from '../domain/world/bodies';
import { distance } from '../core/vector';
import { COLORS } from './palette';
import { createParticles } from './particles';
import { screenToWorld } from './viewport';
import { createEventBursts } from './eventBursts';
import { createHullFlash } from './hullFlash';
import { updateCanvasProbes } from './canvasProbes';

export type GameRuntime = { destroy: () => void };

const MAX_FRAME_SECONDS = 0.1;
const FADE_SECONDS = 0.25;
/** World units shown beyond the outermost orbit in the system view. */
const SYSTEM_VIEW_MARGIN = 70;
/** How far a black hole's view reaches before the margin, in system units. */
const BLACK_HOLE_VIEW_RADIUS = 60;
/** Light years the galaxy map shows around the current system, fitted to the screen. */
const GALAXY_MAP_RADIUS = 110;
/** Light years the galaxy map may be panned away from the system it opened on. */
const GALAXY_PAN_RADIUS = 1000;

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
  const systems = createGalaxySystemsLayer(() => app.renderer);
  const shipLayer = new Graphics();
  const ambient = createAmbientShips();
  const traffic = createTrafficLayer();
  const particleLayer = new Graphics();
  const particles = createParticles();
  /** The map itself, faded in after a view switch; the starfield stays put. */
  const content = new Container();
  content.addChild(scene, systems.layer, ambient.layer, traffic.layer, particleLayer, shipLayer);
  const bursts = createEventBursts(state, particles);
  const hullFlash = createHullFlash(state);
  const warmPolitics = createPoliticsWarmer(state);
  const root = new Container();
  root.addChild(stars, content);

  const rig = createCameraRig(state.view, (view) => {
    const screen = { width: app.screen.width, height: app.screen.height };
    if (view === 'system') {
      return {
        ...screen,
        // A black hole has a single body at the centre: frame its accretion disk instead.
        worldRadius:
          (isBlackHole(currentSystem(state))
            ? BLACK_HOLE_VIEW_RADIUS
            : systemOuterRadius(currentSystem(state))) + SYSTEM_VIEW_MARGIN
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
      const system = currentSystem(state);
      const planet = planetAt(system, state.time, world, viewport.scale);
      const vessel = vesselAt(system, state.traffic, state.time, world, viewport.scale);
      // A merchant ship closer to the tap than any planet is hailed.
      const planetD = planet
        ? distance(planetPosition(planet, state.time), world) * viewport.scale
        : Infinity;
      if (vessel && vessel.d < planetD) controller.hailVessel(vessel.vessel.id);
      // A tap on empty space does nothing: the ship can only fly to a planet.
      else if (planet) controller.flyToPlanet(planet.id);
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
    updateCanvasProbes(app.canvas, controller, viewport, rig.zoomOf(state.view));
    warmPolitics();
    if (state.view === 'galaxy') {
      systems.show(state, viewport, app.screen.width, app.screen.height);
      ambient.hide();
      traffic.hide();
      drawGalaxyView(scene, shipLayer, state, viewport, {
        width: app.screen.width,
        height: app.screen.height
      });
      particleLayer.clear();
      // Events on the map are celebrated by the HUD alone.
      bursts.skip();
    } else {
      systems.hide();
      drawSystemView(scene, state, viewport);
      ambient.draw(state, viewport);
      traffic.draw(state, viewport);
      bursts.emit(viewport.scale);
      if (state.mode.kind === 'flying')
        particles.exhaust(state.shipPosition, state.shipHeading, COLORS.shipEngine, viewport.scale);
      particles.update(dt);
      particles.draw(particleLayer, viewport);
      drawShip(shipLayer, state, viewport);
    }
    hullFlash.apply(shipLayer, dt);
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
