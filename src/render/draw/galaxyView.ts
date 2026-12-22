import type { Graphics } from 'pixi.js';
import { scannedNear } from '../../domain/travel/exploration';
import { findSystem, systemsNear } from '../../domain/world/galaxy';
import { systemBodies, type StarSystem } from '../../domain/world/system';
import { shipStats } from '../../domain/ship/ship';
import { JUMP_CHARGE_SECONDS, JUMP_TRAVEL_SECONDS } from '../../domain/travel/navigation';
import { currentSystem, type GameState, type JumpInProgress } from '../../app/state';
import { COLORS, GAS_COLORS } from '../palette';
import { GAS_COLOURS } from '../../domain/economy/resources';
import { anomalyAt } from '../../domain/travel/anomalies';
import { isBlackHole } from '../../domain/travel/singularities';
import { factionAt } from '../../domain/politics/factions';
import { HOSTILE_BELOW, reputationWith } from '../../domain/politics/reputation';
import { worldToScreen, type Viewport } from '../viewport';
import type { Vec2 } from '../../core/vector';
import { drawShipJumping, drawShipMarker } from './ship';

/**
 * The galaxy map's overlays: jump range, the selected route and the ship's marker, or the jump
 * under way. The systems themselves are drawn by `drawGalaxySystems`, on a layer above.
 */
export function drawGalaxyView(
  scene: Graphics,
  shipLayer: Graphics,
  state: GameState,
  viewport: Viewport,
  screen: Screen
) {
  const here = worldToScreen(viewport, currentSystem(state).position);
  const range = shipStats(state.ship).jumpRange * viewport.scale;
  scene.clear();
  if (state.jump) {
    drawJump(scene, shipLayer, state, state.jump, viewport);
    return;
  }
  scene.circle(here.x, here.y, range).fill({ color: COLORS.jumpRange, alpha: 0.07 });
  scene.circle(here.x, here.y, range).stroke({ color: COLORS.jumpRange, width: 1, alpha: 0.5 });
  if (state.selectedSystemId) {
    const t = worldToScreen(viewport, findSystem(state.galaxy, state.selectedSystemId).position);
    if (state.route && state.route.length > 2) drawRoute(scene, state, state.route, viewport);
    else
      scene
        .moveTo(here.x, here.y)
        .lineTo(t.x, t.y)
        .stroke({ color: COLORS.selection, width: 1.5, alpha: 0.8 });
    scene.circle(t.x, t.y, 9).stroke({ color: COLORS.selection, width: 2 });
  }
  drawBoomMarkers(scene, state, viewport, screen);
  drawContractMarkers(scene, state, viewport, screen);
  drawBountyMarkers(scene, state, viewport, screen);
  drawShipMarker(shipLayer, state.ship.look, here);
}

/**
 * A route of several jumps: its first hop drawn solid, the rest dashed, with light running along
 * it toward the destination and a ring at each stop.
 */
function drawRoute(scene: Graphics, state: GameState, route: string[], viewport: Viewport) {
  const points = route.map((id) => worldToScreen(viewport, findSystem(state.galaxy, id).position));
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (i === 1) {
      scene
        .moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ color: COLORS.selection, width: 2, alpha: 0.9 });
    } else {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const phase = (state.time * 20) % 10;
      for (let d = phase; d < length; d += 10) {
        const t0 = d / length;
        const t1 = Math.min(1, (d + 5) / length);
        scene
          .moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0)
          .lineTo(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1)
          .stroke({ color: COLORS.selection, width: 1.5, alpha: 0.6 });
      }
    }
    if (i < points.length - 1)
      scene.circle(b.x, b.y, 6).stroke({ color: COLORS.selection, width: 1.5, alpha: 0.7 });
  }
}

/** The screen's size, in the same pixels as the viewport. */
export type Screen = { width: number; height: number };

/** Pixels kept clear at the top and bottom for the HUD: markers there get an edge pointer. */
const HUD_TOP = 210;
const HUD_BOTTOM = 80;
const EDGE = 18;

/**
 * Where a marker at `p` hides (off screen or under the HUD), a pulsing arrow on the edge of the
 * clear area, pointing at it from the middle of the screen.
 */
function drawEdgePointer(scene: Graphics, p: Vec2, screen: Screen, color: number, time: number) {
  const x0 = EDGE;
  const x1 = screen.width - EDGE;
  const y0 = Math.min(HUD_TOP, screen.height / 3);
  const y1 = screen.height - HUD_BOTTOM;
  if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) return;
  const c = { x: screen.width / 2, y: (y0 + y1) / 2 };
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  // Shrink the ray from the middle until it meets the clear area's edge.
  const t = Math.min(
    dx > 0 ? (x1 - c.x) / dx : dx < 0 ? (x0 - c.x) / dx : Infinity,
    dy > 0 ? (y1 - c.y) / dy : dy < 0 ? (y0 - c.y) / dy : Infinity
  );
  const at = { x: c.x + dx * t, y: c.y + dy * t };
  const angle = Math.atan2(dy, dx);
  const bob = 3 * Math.sin(time * 5);
  const tip = { x: at.x + Math.cos(angle) * bob, y: at.y + Math.sin(angle) * bob };
  const back = (a: number, r: number) => [
    tip.x - Math.cos(angle + a) * r,
    tip.y - Math.sin(angle + a) * r
  ];
  scene.poly([tip.x, tip.y, ...back(0.5, 14), ...back(-0.5, 14)]).fill({ color, alpha: 0.9 });
}

/** Each booming system: rising rings in the colour of the gas it is hungry for. */
function drawBoomMarkers(scene: Graphics, state: GameState, viewport: Viewport, screen: Screen) {
  for (const boom of state.booms) {
    const p = worldToScreen(viewport, findSystem(state.galaxy, boom.systemId).position);
    const color = GAS_COLORS[boom.colour];
    drawEdgePointer(scene, p, screen, color, state.time);
    for (const offset of [0, 0.5]) {
      const t = (state.time * 0.7 + offset) % 1;
      scene.circle(p.x, p.y, 8 + 18 * t).stroke({ color, width: 2, alpha: 0.7 * (1 - t) });
    }
    scene.poly([p.x - 5, p.y - 13, p.x, p.y - 19, p.x + 5, p.y - 13]).fill({ color, alpha: 0.95 });
  }
}

/**
 * Each contract's destination: a slowly pulsing gold diamond, with a faint dashed bearing from
 * the ship's system when it lies off screen or far away.
 */
function drawContractMarkers(
  scene: Graphics,
  state: GameState,
  viewport: Viewport,
  screen: Screen
) {
  const here = worldToScreen(viewport, currentSystem(state).position);
  const pulse = 0.5 + 0.5 * Math.sin(state.time * 4);
  const seen = new Set<string>();
  for (const contract of state.contracts) {
    if (seen.has(contract.toSystemId)) continue;
    seen.add(contract.toSystemId);
    const p = worldToScreen(viewport, findSystem(state.galaxy, contract.toSystemId).position);
    drawEdgePointer(scene, p, screen, COLORS.contract, state.time);
    const dx = p.x - here.x;
    const dy = p.y - here.y;
    const length = Math.hypot(dx, dy);
    for (let d = 14; d < length - 14; d += 10) {
      const t = d / length;
      scene
        .moveTo(here.x + dx * t, here.y + dy * t)
        .lineTo(
          here.x + dx * Math.min(1, t + 4 / length),
          here.y + dy * Math.min(1, t + 4 / length)
        )
        .stroke({ color: COLORS.contract, width: 1.5, alpha: 0.35 });
    }
    const r = 10 + 3 * pulse;
    scene
      .poly([p.x, p.y - r, p.x + r, p.y, p.x, p.y + r, p.x - r, p.y])
      .stroke({ color: COLORS.contract, width: 2, alpha: 0.6 + 0.4 * pulse });
    scene.circle(p.x, p.y, 16 + 10 * pulse).stroke({
      color: COLORS.contract,
      width: 1,
      alpha: 0.35 * (1 - pulse)
    });
  }
}

/** Each bounty's hiding place: a red crosshair that tightens and widens. */
function drawBountyMarkers(scene: Graphics, state: GameState, viewport: Viewport, screen: Screen) {
  for (const bounty of state.bounties) {
    const p = worldToScreen(viewport, findSystem(state.galaxy, bounty.systemId).position);
    drawEdgePointer(scene, p, screen, COLORS.hostile, state.time);
    const r = 11 + 3 * Math.sin(state.time * 3);
    scene.circle(p.x, p.y, r).stroke({ color: COLORS.hostile, width: 1.5, alpha: 0.9 });
    for (const a of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      scene
        .moveTo(p.x + Math.cos(a) * (r - 4), p.y + Math.sin(a) * (r - 4))
        .lineTo(p.x + Math.cos(a) * (r + 5), p.y + Math.sin(a) * (r + 5))
        .stroke({ color: COLORS.hostile, width: 2, alpha: 0.9 });
    }
  }
}

/** A world-space rectangle, in light years. */
export type WorldRect = { x0: number; y0: number; x1: number; y1: number };

/**
 * Every system inside `rect`, drawn for `viewport`. The galaxy is endless: draw only an area.
 * Systems the sensors have not scanned are dim grey dots: no gas colour, no civilizations.
 * Scanned systems are ringed if they have civilizations, and marked with a small diamond if they
 * have a refinery. Systems whose prices are known carry a chevron in the colour they pay most for.
 */
/**
 * A black hole: a dark core in a violet halo with a hot ring. Once the captain has been through
 * both twins, a faint violet thread joins them.
 */
function drawBlackHoleMark(g: Graphics, state: GameState, viewport: Viewport, system: StarSystem) {
  const p = worldToScreen(viewport, system.position);
  if (system.twinId && state.visited.has(system.id) && state.visited.has(system.twinId)) {
    const q = worldToScreen(viewport, findSystem(state.galaxy, system.twinId).position);
    g.moveTo(p.x, p.y).lineTo(q.x, q.y).stroke({ color: COLORS.diskCool, width: 1, alpha: 0.3 });
  }
  g.circle(p.x, p.y, 8).fill({ color: COLORS.diskCool, alpha: 0.2 });
  g.circle(p.x, p.y, 5).stroke({ color: COLORS.diskHot, width: 1.5, alpha: 0.9 });
  g.circle(p.x, p.y, 3.5).fill(0x000000);
}

export function drawGalaxySystems(
  g: Graphics,
  state: GameState,
  viewport: Viewport,
  rect: WorldRect
) {
  g.clear();
  const centre = { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 };
  const radius = Math.hypot(rect.x1 - rect.x0, rect.y1 - rect.y0) / 2;
  const scanned = scannedNear(state, centre, radius);
  for (const system of systemsNear(state.galaxy, centre, radius)) {
    const { x, y } = system.position;
    if (x < rect.x0 || x > rect.x1 || y < rect.y0 || y > rect.y1) continue;
    const p = worldToScreen(viewport, system.position);
    if (!scanned.has(system.id)) {
      g.circle(p.x, p.y, 2).fill({ color: COLORS.unscanned, alpha: 0.45 });
      continue;
    }
    if (state.outposts.some((o) => o.systemId === system.id))
      g.rect(p.x - 11, p.y + 5, 5, 5).fill(COLORS.outpost);
    if (isBlackHole(system)) {
      drawBlackHoleMark(g, state, viewport, system);
      continue;
    }
    g.circle(p.x, p.y, 3.5).fill(system.starColor);
    if (systemBodies(system).some((body) => body.civilization)) {
      // Ringed in its faction's colour; a hostile faction's systems get a red cross-hatch.
      const faction = factionAt(state.galaxy.seed, system.position);
      g.circle(p.x, p.y, 6).stroke({ color: faction.color, width: 1.5, alpha: 0.85 });
      if (reputationWith(state.reputation, faction.id) < HOSTILE_BELOW)
        g.moveTo(p.x - 6, p.y - 6)
          .lineTo(p.x + 6, p.y + 6)
          .moveTo(p.x + 6, p.y - 6)
          .lineTo(p.x - 6, p.y + 6)
          .stroke({ color: COLORS.hostile, width: 1.5, alpha: 0.8 });
    }
    if (!state.visited.has(system.id) && anomalyAt(state.galaxy.seed, system)) {
      // A sensor echo: a violet four-point glint beside the star, unclaimed until visited.
      const x = p.x - 8;
      const y = p.y - 8;
      g.poly([
        x,
        y - 5,
        x + 1.3,
        y - 1.3,
        x + 5,
        y,
        x + 1.3,
        y + 1.3,
        x,
        y + 5,
        x - 1.3,
        y + 1.3,
        x - 5,
        y,
        x - 1.3,
        y - 1.3
      ]).fill(COLORS.anomaly);
      g.circle(x, y, 7).fill({ color: COLORS.anomaly, alpha: 0.15 });
    }
    if (state.known.has(system.id)) {
      // The colour it pays most for: a small upward chevron under the star.
      const consumed = GAS_COLOURS.find((c) => system.economy.demand[c] === 'consumes');
      if (consumed)
        g.poly([p.x - 4, p.y + 12, p.x, p.y + 8, p.x + 4, p.y + 12, p.x, p.y + 10]).fill(
          GAS_COLORS[consumed]
        );
    }
    if (systemBodies(system).some((body) => body.refinery))
      g.poly([p.x + 7, p.y - 9, p.x + 9.5, p.y - 6.5, p.x + 7, p.y - 4, p.x + 4.5, p.y - 6.5]).fill(
        COLORS.refinery
      );
  }
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * The jump under way: the drive charges with rings closing in on the ship, then the ship streaks
 * along the route, trailing light, and the target flashes as it arrives.
 */
function drawJump(
  scene: Graphics,
  shipLayer: Graphics,
  state: GameState,
  jump: JumpInProgress,
  viewport: Viewport
) {
  const from = worldToScreen(viewport, findSystem(state.galaxy, jump.fromSystemId).position);
  const to = worldToScreen(viewport, findSystem(state.galaxy, jump.toSystemId).position);
  const heading = Math.atan2(to.y - from.y, to.x - from.x);
  const elapsed = state.time - jump.startedAt;
  scene
    .moveTo(from.x, from.y)
    .lineTo(to.x, to.y)
    .stroke({ color: COLORS.selection, width: 1, alpha: 0.35 });
  scene.circle(to.x, to.y, 9).stroke({ color: COLORS.selection, width: 2, alpha: 0.8 });

  if (elapsed < JUMP_CHARGE_SECONDS) {
    const charge = elapsed / JUMP_CHARGE_SECONDS;
    for (const offset of [0, 0.33, 0.66]) {
      const ring = (charge * 2 + offset) % 1;
      scene
        .circle(from.x, from.y, 4 + 22 * (1 - ring))
        .stroke({ color: COLORS.shipEngine, width: 1.5, alpha: ring * (0.4 + 0.6 * charge) });
    }
    scene.circle(from.x, from.y, 3 + 7 * charge).fill({ color: COLORS.shipEngine, alpha: 0.35 });
    drawShipJumping(shipLayer, state.ship.look, from, heading, charge);
    return;
  }

  const travel = Math.min(1, (elapsed - JUMP_CHARGE_SECONDS) / JUMP_TRAVEL_SECONDS);
  const at = easeInOut(travel);
  const ship = { x: from.x + (to.x - from.x) * at, y: from.y + (to.y - from.y) * at };
  const tailAt = easeInOut(Math.max(0, travel - 0.3));
  const tail = { x: from.x + (to.x - from.x) * tailAt, y: from.y + (to.y - from.y) * tailAt };
  scene
    .moveTo(tail.x, tail.y)
    .lineTo(ship.x, ship.y)
    .stroke({ color: COLORS.shipEngine, width: 3, alpha: 0.8, cap: 'round' });
  if (travel > 0.7) {
    const flash = (travel - 0.7) / 0.3;
    scene
      .circle(to.x, to.y, 6 + 18 * flash)
      .stroke({ color: COLORS.shipEngine, width: 2, alpha: 1 - flash });
  }
  drawShipJumping(shipLayer, state.ship.look, ship, heading, 1);
}
