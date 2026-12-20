import { Application, Container, Graphics } from 'pixi.js';
import { findSystem, planetPosition, systemOuterRadius } from '../game/galaxy';
import type { GameController } from '../game/gameController';
import type { View } from '../game/state';
import { shipStats } from '../game/ship';
import { createRandom } from '../game/random';
import { distance } from '../game/vector';
import { COLORS, PLANET_COLORS } from './palette';
import {
  GALAXY_ENTRY_ZOOM,
  SYSTEM_ENTRY_ZOOM,
  ZOOM_LIMITS,
  cameraViewport,
  clampCamera,
  defaultCamera,
  panCamera,
  zoomCameraAt,
  zoomTransition,
  type Camera
} from './camera';
import { screenToWorld, worldToScreen, type Viewport } from './viewport';

export type GameRuntime = { destroy: () => void };

/** Taps within this many screen pixels of a planet or star select it. */
const TAP_SLOP = 28;
/** World units shown beyond the outermost orbit in the system view, and beyond the galaxy rim. */
const SYSTEM_VIEW_MARGIN = 70;
const GALAXY_VIEW_MARGIN = 6;
const MAX_FRAME_SECONDS = 0.1;
/** A pointer that moves further than this many pixels pans instead of tapping. */
const DRAG_THRESHOLD = 8;
/** Zoom factor per pixel of mouse wheel / trackpad scroll. */
const WHEEL_ZOOM_PER_PIXEL = 0.0015;
/** After a zoom switches views, further zooming cannot switch back for this long. */
const TRANSITION_COOLDOWN_MS = 400;
const FADE_SECONDS = 0.25;
/**
 * A second tap this soon after the first, and this close to it, is a double tap: it resets the
 * camera to show the whole view. A single tap waits this long before it acts.
 */
const DOUBLE_TAP_MS = 250;
const DOUBLE_TAP_SLOP = 30;

/**
 * Owns the Pixi application: startup, the frame loop that ticks the controller and redraws,
 * tap input and disposal. Everything it draws comes from controller state; it holds no rules.
 */
export function createGameRuntime(host: HTMLElement, controller: GameController): GameRuntime {
  const app = new Application();
  let destroyed = false;
  let ready = false;

  const stars = new Graphics();
  const scene = new Graphics();
  const shipLayer = new Graphics();
  /** The map itself, faded in after a view switch; the starfield stays put. */
  const content = new Container();
  content.addChild(scene, shipLayer);
  const root = new Container();
  root.addChild(stars, content);

  let viewport: Viewport = { centerX: 0, centerY: 0, scale: 1 };
  /** Pan and zoom per view. Reset when the view changes, unless a zoom chose the new camera. */
  const cameras: Record<View, Camera> = {
    system: defaultCamera(),
    galaxy: defaultCamera()
  };
  let transitionAt = -Infinity;
  let lastView = controller.state.view;

  const worldRadius = () => {
    const { galaxy, systemId, view } = controller.state;
    return view === 'galaxy'
      ? galaxy.radius + GALAXY_VIEW_MARGIN
      : systemOuterRadius(findSystem(galaxy, systemId)) + SYSTEM_VIEW_MARGIN;
  };
  const updateViewport = () => {
    const view = controller.state.view;
    cameras[view] = clampCamera(cameras[view], worldRadius());
    viewport = cameraViewport(app.screen.width, app.screen.height, worldRadius(), cameras[view]);
    // Exposed for e2e tests, which cannot see inside the canvas.
    const zoom = cameras[view].zoom.toFixed(2);
    if (app.canvas.dataset.zoom !== zoom) app.canvas.dataset.zoom = zoom;
  };

  function drawStarfield(width: number, height: number) {
    const random = createRandom(controller.state.galaxy.seed);
    stars.clear();
    for (let i = 0; i < 160; i++) {
      stars
        .circle(random.range(0, width), random.range(0, height), random.range(0.4, 1.4))
        .fill({ color: 0xffffff, alpha: random.range(0.2, 0.8) });
    }
  }

  function drawSystem() {
    const { state } = controller;
    const system = findSystem(state.galaxy, state.systemId);
    updateViewport();
    const s = viewport.scale;
    const centre = worldToScreen(viewport, { x: 0, y: 0 });
    scene.clear();
    scene
      .circle(centre.x, centre.y, system.starRadius * s * 1.8)
      .fill({ color: system.starColor, alpha: 0.15 });
    scene.circle(centre.x, centre.y, system.starRadius * s).fill(system.starColor);
    for (const planet of system.planets) {
      scene
        .circle(centre.x, centre.y, planet.orbitRadius * s)
        .stroke({ color: COLORS.orbit, width: 1 });
      const p = worldToScreen(viewport, planetPosition(planet, state.time));
      const r = Math.max(4, planet.radius * s);
      scene.circle(p.x, p.y, r).fill(PLANET_COLORS[planet.kind]);
      if (planet.civilization) {
        scene
          .circle(p.x, p.y, r + 4)
          .stroke({ color: COLORS.civilization, width: 1.5, alpha: 0.9 });
      }
    }
    if (state.mode.kind === 'flying' && state.mode.target.kind === 'point') {
      const t = worldToScreen(viewport, state.mode.target.point);
      scene.circle(t.x, t.y, 6).stroke({ color: COLORS.selection, width: 1.5 });
    }
    drawShip();
  }

  function drawShip() {
    const { state } = controller;
    const p = worldToScreen(viewport, state.shipPosition);
    const size = 9;
    shipLayer.clear();
    if (state.mode.kind === 'flying') {
      shipLayer.circle(-size * 0.9, 0, size * 0.45).fill({ color: COLORS.shipEngine, alpha: 0.8 });
    }
    shipLayer
      .poly([size, 0, -size * 0.7, -size * 0.6, -size * 0.35, 0, -size * 0.7, size * 0.6])
      .fill(COLORS.ship);
    shipLayer.position.set(p.x, p.y);
    shipLayer.rotation = state.shipHeading;
  }

  function drawGalaxy() {
    const { state } = controller;
    const { galaxy } = state;
    updateViewport();
    const current = findSystem(galaxy, state.systemId);
    const here = worldToScreen(viewport, current.position);
    const range = shipStats(state.ship).jumpRange;
    scene.clear();
    scene
      .circle(here.x, here.y, range * viewport.scale)
      .fill({ color: COLORS.jumpRange, alpha: 0.07 });
    scene
      .circle(here.x, here.y, range * viewport.scale)
      .stroke({ color: COLORS.jumpRange, width: 1, alpha: 0.5 });
    const selected = state.selectedSystemId ? findSystem(galaxy, state.selectedSystemId) : null;
    if (selected) {
      const t = worldToScreen(viewport, selected.position);
      scene
        .moveTo(here.x, here.y)
        .lineTo(t.x, t.y)
        .stroke({ color: COLORS.selection, width: 1.5, alpha: 0.8 });
      scene.circle(t.x, t.y, 9).stroke({ color: COLORS.selection, width: 2 });
    }
    for (const system of galaxy.systems) {
      const p = worldToScreen(viewport, system.position);
      const inhabited = system.planets.some((planet) => planet.civilization);
      scene.circle(p.x, p.y, 3.5).fill(system.starColor);
      if (inhabited)
        scene.circle(p.x, p.y, 6).stroke({ color: COLORS.civilization, width: 1, alpha: 0.6 });
    }
    shipLayer.clear();
    shipLayer.position.set(here.x, here.y - 12);
    shipLayer.rotation = Math.PI / 2;
    shipLayer.poly([6, 0, -4, -4, -2, 0, -4, 4]).fill(COLORS.ship);
  }

  function onTap(screen: { x: number; y: number }) {
    const { state } = controller;
    const world = screenToWorld(viewport, screen);
    if (state.view === 'galaxy') {
      const nearest = state.galaxy.systems
        .map((system) => ({ system, d: distance(system.position, world) * viewport.scale }))
        .sort((a, b) => a.d - b.d)[0];
      controller.selectSystem(nearest && nearest.d <= TAP_SLOP ? nearest.system.id : null);
      return;
    }
    const system = findSystem(state.galaxy, state.systemId);
    const planet = system.planets
      .map((p) => ({ p, d: distance(planetPosition(p, state.time), world) * viewport.scale }))
      .filter(({ p, d }) => d <= Math.max(TAP_SLOP, p.radius * viewport.scale + 8))
      .sort((a, b) => a.d - b.d)[0];
    if (planet) controller.flyToPlanet(planet.p.id);
    else controller.flyToPoint(world);
  }

  /**
   * Zooms the current view around a screen point. Zooming past a view's threshold switches
   * between the system view and the galaxy map.
   */
  function zoomAt(screen: { x: number; y: number }, factor: number) {
    const view = controller.state.view;
    updateViewport();
    const camera = cameras[view];
    const wanted = camera.zoom * factor;
    const next = zoomTransition(view, wanted);
    if (next && performance.now() - transitionAt > TRANSITION_COOLDOWN_MS) {
      transitionAt = performance.now();
      if (next === 'galaxy') {
        const here = findSystem(controller.state.galaxy, controller.state.systemId).position;
        cameras.galaxy = { center: here, zoom: GALAXY_ENTRY_ZOOM };
        controller.showGalaxy();
      } else {
        cameras.system = { center: { x: 0, y: 0 }, zoom: SYSTEM_ENTRY_ZOOM };
        controller.showSystem();
      }
      lastView = controller.state.view;
      content.alpha = 0;
      return;
    }
    const { min, max } = ZOOM_LIMITS[view];
    cameras[view] = zoomCameraAt(camera, viewport, screen, factor, min, max);
    updateViewport();
  }

  function panBy(dx: number, dy: number) {
    const view = controller.state.view;
    updateViewport();
    cameras[view] = panCamera(cameras[view], viewport, dx, dy);
    updateViewport();
  }

  // Pointer input: one pointer taps or pans, two pointers pinch to zoom and pan.
  const pointers = new Map<number, { x: number; y: number }>();
  let dragged = false;
  /** Where the current single-pointer gesture started, to tell a tap from a drag. */
  let downAt = { x: 0, y: 0 };
  let pinchDistance = 0;
  const local = (event: PointerEvent | WheelEvent) => {
    const rect = app.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  /** Midpoint and spread of the two pinching pointers; only called while there are two. */
  const pinch = () => {
    const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return {
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.hypot(a.x - b.x, a.y - b.y)
    };
  };

  function onPointerDown(event: PointerEvent) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    app.canvas.setPointerCapture?.(event.pointerId);
    const p = local(event);
    pointers.set(event.pointerId, p);
    if (pointers.size === 1) {
      dragged = false;
      downAt = p;
    }
    if (pointers.size === 2) {
      dragged = true; // a pinch never ends in a tap
      pinchDistance = pinch().distance;
    }
  }

  function onPointerMove(event: PointerEvent) {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const p = local(event);
    if (pointers.size === 1) {
      if (!dragged && Math.hypot(p.x - downAt.x, p.y - downAt.y) <= DRAG_THRESHOLD) {
        pointers.set(event.pointerId, previous);
        return;
      }
      if (!dragged) {
        dragged = true;
        panBy(p.x - downAt.x, p.y - downAt.y);
      } else panBy(p.x - previous.x, p.y - previous.y);
      pointers.set(event.pointerId, p);
      return;
    }
    if (pointers.size === 2) {
      const before = pinch();
      pointers.set(event.pointerId, p);
      const after = pinch();
      panBy(after.mid.x - before.mid.x, after.mid.y - before.mid.y);
      if (pinchDistance > 0 && after.distance > 0) {
        zoomAt(after.mid, after.distance / pinchDistance);
      }
      pinchDistance = after.distance;
    }
  }

  function onPointerUp(event: PointerEvent) {
    if (!pointers.has(event.pointerId)) return;
    const wasTap = pointers.size === 1 && !dragged && event.type === 'pointerup';
    pointers.delete(event.pointerId);
    if (wasTap) onTapGesture(local(event));
  }

  /** A tap waiting to see whether a second tap makes it a double tap. */
  let pendingTap: { at: { x: number; y: number }; timer: ReturnType<typeof setTimeout> } | null =
    null;

  function onTapGesture(at: { x: number; y: number }) {
    if (
      pendingTap &&
      Math.hypot(at.x - pendingTap.at.x, at.y - pendingTap.at.y) <= DOUBLE_TAP_SLOP
    ) {
      clearTimeout(pendingTap.timer);
      pendingTap = null;
      cameras[controller.state.view] = defaultCamera();
      return;
    }
    if (pendingTap) {
      // Too far from the first tap: that one was a single tap after all.
      clearTimeout(pendingTap.timer);
      onTap(pendingTap.at);
    }
    const timer = setTimeout(() => {
      pendingTap = null;
      // The camera may have moved meanwhile; the tap acts on what is under it now.
      updateViewport();
      onTap(at);
    }, DOUBLE_TAP_MS);
    pendingTap = { at, timer };
  }

  function onWheel(event: WheelEvent) {
    event.preventDefault();
    // Normalise line / page deltas (Firefox) to pixels; ctrl+wheel is a trackpad pinch.
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? app.screen.height : 1;
    const speed = event.ctrlKey ? WHEEL_ZOOM_PER_PIXEL * 6 : WHEEL_ZOOM_PER_PIXEL;
    zoomAt(local(event), Math.exp(-event.deltaY * unit * speed));
  }

  const frame = () => {
    const dt = Math.min(app.ticker.deltaMS / 1000, MAX_FRAME_SECONDS);
    controller.tick(dt);
    if (controller.state.view !== lastView) {
      // Switched by a button: show the whole new view.
      lastView = controller.state.view;
      cameras[lastView] = defaultCamera();
      content.alpha = 0;
    }
    if (content.alpha < 1) content.alpha = Math.min(1, content.alpha + dt / FADE_SECONDS);
    if (controller.state.view === 'galaxy') drawGalaxy();
    else drawSystem();
  };

  const onResize = () => drawStarfield(app.screen.width, app.screen.height);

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
      app.canvas.addEventListener('pointerdown', onPointerDown);
      app.canvas.addEventListener('pointermove', onPointerMove);
      app.canvas.addEventListener('pointerup', onPointerUp);
      app.canvas.addEventListener('pointercancel', onPointerUp);
      app.canvas.addEventListener('wheel', onWheel, { passive: false });
      app.renderer.on('resize', onResize);
      onResize();
      app.ticker.add(frame);
    });

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (pendingTap) clearTimeout(pendingTap.timer);
      if (ready) {
        app.ticker.remove(frame);
        app.renderer.off('resize', onResize);
        app.destroy(true, { children: true });
      }
    }
  };
}
