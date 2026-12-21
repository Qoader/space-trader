import type { Graphics } from 'pixi.js';
import { planetPosition, type Planet } from '../../domain/world/bodies';
import { createRandom } from '../../core/random';
import { STAR_TYPE_INFO, starsAt, type Belt } from '../../domain/world/stars';
import { currentSystem, type GameState } from '../../app/state';
import { COLORS, PLANET_COLORS } from '../palette';
import { worldToScreen, type Viewport } from '../viewport';

/** Mean distance between neighbouring rocks of a belt, in system units. */
const BELT_ROCK_SPACING = 5;

/**
 * The current star system: its star or stars, belts, orbits, planets, civilization rings and
 * refinery stations.
 */
export function drawSystemView(scene: Graphics, state: GameState, viewport: Viewport) {
  const system = currentSystem(state);
  const s = viewport.scale;
  const centre = worldToScreen(viewport, { x: 0, y: 0 });
  scene.clear();
  const glow = STAR_TYPE_INFO[system.starType].glow;
  const stars = starsAt(
    { radius: system.starRadius, color: system.starColor },
    system.companion,
    state.time
  );
  for (const star of stars) {
    const p = worldToScreen(viewport, star.position);
    scene.circle(p.x, p.y, star.radius * s * glow).fill({ color: star.color, alpha: 0.15 });
  }
  for (const star of stars) {
    const p = worldToScreen(viewport, star.position);
    scene.circle(p.x, p.y, star.radius * s).fill(star.color);
  }
  for (const belt of system.belts) drawBelt(scene, belt, state.time, viewport);
  for (const planet of system.planets) {
    scene
      .circle(centre.x, centre.y, planet.orbitRadius * s)
      .stroke({ color: COLORS.orbit, width: 1 });
    const p = worldToScreen(viewport, planetPosition(planet, state.time));
    for (const moon of planet.moons) {
      scene
        .circle(p.x, p.y, moon.orbitRadius * s)
        .stroke({ color: COLORS.orbit, width: 1, alpha: 0.6 });
      drawBody(scene, moon, state.time, viewport, 2.5);
    }
    drawBody(scene, planet, state.time, viewport, 4);
  }
  for (const cache of state.caches) drawCache(scene, state, cache.planetId, viewport);
  if (state.contracts.some((c) => c.toSystemId === system.id)) {
    drawDeliveryMarkers(scene, state, viewport);
  }
}

/** A salvage cache: a twinkling four-pointed glint circling just off its body. */
function drawCache(scene: Graphics, state: GameState, planetId: string, viewport: Viewport) {
  const body = currentSystem(state)
    .planets.flatMap((p) => [p, ...p.moons])
    .find((p) => p.id === planetId);
  if (!body) return;
  const p = worldToScreen(viewport, planetPosition(body, state.time));
  const r = Math.max(4, body.radius * viewport.scale);
  const angle = state.time * 1.3 + body.orbitPhase;
  const x = p.x + Math.cos(angle) * (r + 12);
  const y = p.y + Math.sin(angle) * (r + 12);
  const twinkle = 0.6 + 0.4 * Math.sin(state.time * 7 + body.orbitPhase * 3);
  const long = 7 * twinkle + 3;
  const short = 2;
  scene
    .poly([
      x,
      y - long,
      x + short,
      y - short,
      x + long,
      y,
      x + short,
      y + short,
      x,
      y + long,
      x - short,
      y + short,
      x - long,
      y,
      x - short,
      y - short
    ])
    .fill({ color: COLORS.cache, alpha: 0.95 });
  scene.circle(x, y, 9 + 4 * twinkle).fill({ color: COLORS.cache, alpha: 0.12 });
}

/** Where a contract here can be handed over: every settlement pulses with a beacon. */
function drawDeliveryMarkers(scene: Graphics, state: GameState, viewport: Viewport) {
  const pulse = (state.time * 0.8) % 1;
  for (const planet of currentSystem(state).planets.flatMap((p) => [p, ...p.moons])) {
    if (!planet.civilization) continue;
    const p = worldToScreen(viewport, planetPosition(planet, state.time));
    const r = Math.max(4, planet.radius * viewport.scale) + 8;
    scene.circle(p.x, p.y, r + 14 * pulse).stroke({
      color: COLORS.contract,
      width: 2,
      alpha: 0.8 * (1 - pulse)
    });
    scene
      .poly([p.x, p.y - r - 12, p.x + 5, p.y - r - 6, p.x, p.y - r, p.x - 5, p.y - r - 6])
      .fill({ color: COLORS.contract, alpha: 0.9 });
  }
}

/** Seconds for a refinery station to circle its planet or moon once. */
const STATION_PERIOD = 12;

/**
 * A planet or moon, at least `minRadius` pixels across, ringed if it hosts a civilization, and
 * circled by a small station if it hosts a refinery.
 */
function drawBody(
  scene: Graphics,
  body: Planet,
  time: number,
  viewport: Viewport,
  minRadius: number
) {
  const p = worldToScreen(viewport, planetPosition(body, time));
  const r = Math.max(minRadius, body.radius * viewport.scale);
  scene.circle(p.x, p.y, r).fill(PLANET_COLORS[body.kind]);
  if (body.civilization) {
    scene.circle(p.x, p.y, r + 4).stroke({ color: COLORS.civilization, width: 1.5, alpha: 0.9 });
  }
  if (body.refinery) {
    const angle = body.orbitPhase + (time / STATION_PERIOD) * Math.PI * 2;
    drawStation(scene, p.x + Math.cos(angle) * (r + 8), p.y + Math.sin(angle) * (r + 8), angle);
  }
}

/** A refinery station: a small diamond hub with two panels, turned to face its body. */
function drawStation(scene: Graphics, x: number, y: number, angle: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const at = (u: number, v: number) => [x + u * cos - v * sin, y + u * sin + v * cos];
  scene
    .moveTo(...(at(0, -5) as [number, number]))
    .lineTo(...(at(0, 5) as [number, number]))
    .stroke({ color: COLORS.refinery, width: 1.2, alpha: 0.8 });
  scene.poly([...at(3, 0), ...at(0, 2.5), ...at(-3, 0), ...at(0, -2.5)]).fill(COLORS.refinery);
}

/** A belt's rocks, scattered across its width from its seed and turning with game time. */
function drawBelt(scene: Graphics, belt: Belt, time: number, viewport: Viewport) {
  const random = createRandom(belt.seed);
  const turn = (time / belt.period) * Math.PI * 2;
  const count = Math.round((belt.orbitRadius * Math.PI * 2) / BELT_ROCK_SPACING);
  for (let i = 0; i < count; i++) {
    const angle = random.range(0, Math.PI * 2) + turn;
    const r = belt.orbitRadius + random.range(-0.5, 0.5) * belt.width;
    const size = random.range(0.6, 1.6);
    const p = worldToScreen(viewport, { x: Math.cos(angle) * r, y: Math.sin(angle) * r });
    scene.circle(p.x, p.y, Math.max(0.8, size * viewport.scale)).fill({
      color: COLORS.belt,
      alpha: 0.7
    });
  }
}
