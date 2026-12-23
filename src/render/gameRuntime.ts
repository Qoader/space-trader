import { Application, Container, Graphics } from 'pixi.js';
import { systemOuterRadius } from '../domain/world/system';
import { isBlackHole } from '../domain/travel/singularities';
import { planetPosition } from '../domain/world/bodies';
import type { GameController } from '../app/gameController';
import { currentSystem, localTerritory } from '../app/state';
import { createCameraRig } from './cameraRig';
import { drawGalaxyView } from './draw/galaxyView';
import { createGalaxySystemsLayer } from './galaxySystemsLayer';
import { drawShip } from './draw/ship';
import { drawStarfield } from './draw/starfield';
import { drawSystemView } from './draw/systemView';
import { createAmbientShips } from './draw/ambientShips';
import { claimOf, hasClaim, nearbyFactions } from '../domain/politics/factions';
import { attachGestures, createGestureRecognizer } from './gestures';
import { planetAt, systemAt } from './hitTest';
import { COLORS } from './palette';
import { createParticles } from './particles';
import { screenToWorld, worldToScreen, type Viewport } from './viewport';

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
  const particleLayer = new Graphics();
  const particles = createParticles();
  /** The map itself, faded in after a view switch; the starfield stays put. */
  const content = new Container();
  content.addChild(scene, systems.layer, ambient.layer, particleLayer, shipLayer);
  // Events already queued when the view opens were celebrated before.
  let lastFx = state.fx.at(-1)?.id ?? 0;
  let lastSystemId = state.systemId;

  /**
   * Works out, one per frame, the claims of the powers around the ship's territory, so a sale's
   * spillover or a skirmish never stalls on them later. Stops once they are all known.
   */
  let warmedFor = '';
  function warmPolitics() {
    if (warmedFor === state.systemId) return;
    const territory = localTerritory(state);
    const cold = territory
      ? nearbyFactions(state.galaxy, territory).find((f) => !hasClaim(state.galaxy, f))
      : undefined;
    if (cold) claimOf(state.galaxy, cold);
    else warmedFor = state.systemId;
  }

  /** Bursts for the events the controller queued since the last frame. */
  function emitForEvents(scale: number) {
    const at = state.shipPosition;
    const px = (n: number) => n / scale;
    if (state.systemId !== lastSystemId) {
      lastSystemId = state.systemId;
      particles.clear();
      particles.burst(at, {
        count: 36,
        colors: [COLORS.shipEngine, 0xffffff],
        speed: px(160),
        life: 0.9
      });
    }
    for (const event of state.fx) {
      if (event.id <= lastFx) continue;
      if (event.kind === 'cache')
        particles.burst(at, {
          count: 30,
          colors: [COLORS.cache, 0xffffff],
          speed: px(140),
          life: 1
        });
      else if (event.kind === 'sale' && event.profit > 0)
        particles.burst(at, { count: 14, colors: [0xffd36e, 0xfff3c4], speed: px(90), life: 0.8 });
      else if (event.kind === 'goal' || event.kind === 'contract')
        particles.burst(at, {
          count: 40,
          colors: [0xffd36e, 0x7cf2b0, 0xff7ad9, 0x58c4ff],
          speed: px(200),
          life: 1.2,
          size: 3
        });
      else if (event.kind === 'notice' && event.tone === 'bad')
        particles.burst(at, { count: 24, colors: [0xff7a8a, 0xffb36b], speed: px(150), life: 0.7 });
    }
    lastFx = Math.max(lastFx, state.fx.at(-1)?.id ?? 0);
  }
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
    const target = tapTarget(viewport);
    if (app.canvas.dataset.target !== target) app.canvas.dataset.target = target;
    const orbiting = state.mode.kind === 'orbiting' ? state.mode.planetId : '';
    if (app.canvas.dataset.orbiting !== orbiting) app.canvas.dataset.orbiting = orbiting;
    warmPolitics();
    if (state.view === 'galaxy') {
      systems.show(state, viewport, app.screen.width, app.screen.height);
      ambient.hide();
      drawGalaxyView(scene, shipLayer, state, viewport, {
        width: app.screen.width,
        height: app.screen.height
      });
      particleLayer.clear();
      // Events on the map are celebrated by the HUD alone.
      lastFx = Math.max(lastFx, state.fx.at(-1)?.id ?? 0);
    } else {
      systems.hide();
      drawSystemView(scene, state, viewport);
      ambient.draw(state, viewport);
      emitForEvents(viewport.scale);
      if (state.mode.kind === 'flying')
        particles.exhaust(state.shipPosition, state.shipHeading, COLORS.shipEngine, viewport.scale);
      particles.update(dt);
      particles.draw(particleLayer, viewport);
      drawShip(shipLayer, state, viewport);
    }
  };

  /**
   * Exposed for e2e tests: the screen point ("x,y") of something worth tapping, or "" if none.
   * On the galaxy map, the nearest system in jump range; in a system, the outermost planet the
   * ship does not orbit (outer planets move slowest).
   */
  const tapTarget = (viewport: Viewport): string => {
    let world;
    if (state.view === 'galaxy') {
      if (state.jump) return '';
      world = controller
        .getSnapshot()
        .jumps.filter((j) => j.inRange)
        .sort((a, b) => a.distance - b.distance)[0]?.system.position;
    } else {
      const orbited = state.mode.kind === 'orbiting' ? state.mode.planetId : null;
      const planet = currentSystem(state)
        .planets.filter((p) => p.id !== orbited)
        .at(-1);
      world = planet && planetPosition(planet, state.time);
    }
    if (!world) return '';
    const at = worldToScreen(viewport, world);
    return `${Math.round(at.x)},${Math.round(at.y)}`;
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
