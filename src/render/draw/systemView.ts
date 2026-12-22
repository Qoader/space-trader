import type { Graphics } from 'pixi.js';
import { planetPosition, type Planet } from '../../domain/world/bodies';
import { createRandom } from '../../core/random';
import { STAR_TYPE_INFO, starsAt, type Belt } from '../../domain/world/stars';
import { systemBodies } from '../../domain/world/system';
import { currentSystem, type GameState } from '../../app/state';
import { COLORS, PLANET_COLORS } from '../palette';
import { worldToScreen, type Viewport } from '../viewport';
import { blackHoleAt, WARP_SECONDS } from '../../domain/travel/singularities';
import { mixColor } from '../../core/color';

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
  for (const outpost of state.outposts) {
    if (outpost.systemId !== system.id) continue;
    const body = systemBodies(system).find((b) => b.id === outpost.planetId);
    if (body) drawOutpost(scene, state, body, viewport, outpost.level);
  }
  const hole = blackHoleAt(state.galaxy.seed, system);
  if (hole) drawBlackHole(scene, state, hole.position, hole.radius, viewport);
  if (state.contracts.some((c) => c.toSystemId === system.id)) {
    drawDeliveryMarkers(scene, state, viewport);
  }
}

/**
 * A black hole: a swirling accretion disk of hot-to-cool arcs around a black core with a thin
 * bright lensing ring. During a dive it swells and the screen whites out at the end.
 */
function drawBlackHole(
  scene: Graphics,
  state: GameState,
  position: { x: number; y: number },
  radius: number,
  viewport: Viewport
) {
  const p = worldToScreen(viewport, position);
  const warp = state.jump?.warp
    ? Math.min(1, (state.time - state.jump.startedAt) / WARP_SECONDS)
    : 0;
  const r = Math.max(6, radius * viewport.scale) * (1 + 1.5 * warp * warp);
  const spin = state.time * (1.2 + 6 * warp);
  scene.circle(p.x, p.y, r * 4).fill({ color: COLORS.diskCool, alpha: 0.05 + 0.1 * warp });
  for (let ring = 0; ring < 5; ring++) {
    const rr = r * (1.4 + ring * 0.38);
    const color = mixColor(COLORS.diskHot, COLORS.diskCool, ring / 4);
    for (let arc = 0; arc < 3; arc++) {
      const start = spin * (1.6 - ring * 0.22) + (arc * Math.PI * 2) / 3 + ring;
      scene
        .moveTo(p.x + Math.cos(start) * rr, p.y + Math.sin(start) * rr)
        .arc(p.x, p.y, rr, start, start + 1.3)
        .stroke({ color, width: Math.max(1, r * 0.22), alpha: 0.75 - ring * 0.12, cap: 'round' });
    }
  }
  scene.circle(p.x, p.y, r * 1.12).stroke({ color: 0xffffff, width: 1.5, alpha: 0.85 });
  scene.circle(p.x, p.y, r).fill(0x000000);
  if (warp > 0.82) {
    const flash = (warp - 0.82) / 0.18;
    scene
      .rect(p.x - 4000, p.y - 4000, 8000, 8000)
      .fill({ color: 0xffffff, alpha: Math.min(1, flash * flash) });
  }
}

/** The captain's outpost: an amber hexagon riding beside its body, ringed by turning spokes. */
function drawOutpost(
  scene: Graphics,
  state: GameState,
  body: Planet,
  viewport: Viewport,
  level: number
) {
  const p = worldToScreen(viewport, planetPosition(body, state.time));
  const x = p.x + 10;
  const y = p.y - 10;
  const r = 4 + level * 0.4;
  const hex: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    hex.push(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  scene.poly(hex).fill(COLORS.outpost).stroke({ color: 0x000000, width: 1, alpha: 0.5 });
  const spin = state.time * 1.5;
  for (let i = 0; i < level; i++) {
    const a = spin + (i / level) * Math.PI * 2;
    scene
      .moveTo(x + Math.cos(a) * (r + 2), y + Math.sin(a) * (r + 2))
      .lineTo(x + Math.cos(a) * (r + 5), y + Math.sin(a) * (r + 5))
      .stroke({ color: COLORS.outpost, width: 1.5, alpha: 0.8 });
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
