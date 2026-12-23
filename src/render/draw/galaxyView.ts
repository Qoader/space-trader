import type { Graphics } from 'pixi.js';
import { findSystem } from '../../domain/world/galaxy';
import { shipStats } from '../../domain/ship/ship';
import { JUMP_CHARGE_SECONDS, JUMP_TRAVEL_SECONDS } from '../../domain/travel/navigation';
import { currentSystem, type GameState, type JumpInProgress } from '../../app/state';
import { COLORS } from '../palette';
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
  scene.circle(here.x, here.y, range).stroke({ color: COLORS.jumpRange, width: 1, alpha: 0.22 });
  if (state.selectedSystemId) {
    const t = worldToScreen(viewport, findSystem(state.galaxy, state.selectedSystemId).position);
    if (state.route && state.route.length > 2) drawRoute(scene, state, state.route, viewport);
    else
      scene
        .moveTo(here.x, here.y)
        .lineTo(t.x, t.y)
        .stroke({ color: COLORS.selection, width: 1, alpha: 0.7 });
    scene.circle(t.x, t.y, 9).stroke({ color: COLORS.selection, width: 1 });
  }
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
        .stroke({ color: COLORS.selection, width: 1, alpha: 0.8 });
    } else {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const phase = (state.time * 20) % 10;
      for (let d = phase; d < length; d += 10) {
        const t0 = d / length;
        const t1 = Math.min(1, (d + 5) / length);
        scene
          .moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0)
          .lineTo(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1)
          .stroke({ color: COLORS.selection, width: 1, alpha: 0.5 });
      }
    }
    if (i < points.length - 1)
      scene.circle(b.x, b.y, 6).stroke({ color: COLORS.selection, width: 1, alpha: 0.6 });
  }
}

/** The screen's size, in the same pixels as the viewport. */
export type Screen = { width: number; height: number };

/** Pixels kept clear at the top and bottom for the HUD: markers there get an edge pointer. */
const HUD_TOP = 150;
const HUD_BOTTOM = 80;
const EDGE = 18;

/**
 * Where a marker at `p` hides (off screen or under the HUD), a pulsing arrow on the edge of the
 * clear area, pointing at it from the middle of the screen.
 */
function drawEdgePointer(scene: Graphics, p: Vec2, screen: Screen, color: number) {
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
  const tip = at;
  const back = (a: number, r: number) => [
    tip.x - Math.cos(angle + a) * r,
    tip.y - Math.sin(angle + a) * r
  ];
  scene.poly([tip.x, tip.y, ...back(0.45, 10), ...back(-0.45, 10)]).fill({ color, alpha: 0.8 });
}

/** Each contract's destination: a gold diamond, with an edge pointer when it lies off screen. */
function drawContractMarkers(
  scene: Graphics,
  state: GameState,
  viewport: Viewport,
  screen: Screen
) {
  const seen = new Set<string>();
  for (const contract of state.contracts) {
    if (seen.has(contract.toSystemId)) continue;
    seen.add(contract.toSystemId);
    const p = worldToScreen(viewport, findSystem(state.galaxy, contract.toSystemId).position);
    drawEdgePointer(scene, p, screen, COLORS.contract);
    const r = 10;
    scene
      .poly([p.x, p.y - r, p.x + r, p.y, p.x, p.y + r, p.x - r, p.y])
      .stroke({ color: COLORS.contract, width: 1.2, alpha: 0.9 });
  }
}

/** Each bounty's hiding place: a red crosshair. */
function drawBountyMarkers(scene: Graphics, state: GameState, viewport: Viewport, screen: Screen) {
  for (const bounty of state.bounties) {
    const p = worldToScreen(viewport, findSystem(state.galaxy, bounty.systemId).position);
    drawEdgePointer(scene, p, screen, COLORS.hostile);
    const r = 10;
    scene.circle(p.x, p.y, r).stroke({ color: COLORS.hostile, width: 1.2, alpha: 0.9 });
    for (const a of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      scene
        .moveTo(p.x + Math.cos(a) * (r - 3), p.y + Math.sin(a) * (r - 3))
        .lineTo(p.x + Math.cos(a) * (r + 4), p.y + Math.sin(a) * (r + 4))
        .stroke({ color: COLORS.hostile, width: 1.2, alpha: 0.9 });
    }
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
  scene.circle(to.x, to.y, 9).stroke({ color: COLORS.selection, width: 1, alpha: 0.8 });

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
