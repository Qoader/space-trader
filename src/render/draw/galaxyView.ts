import type { Graphics } from 'pixi.js';
import { scannedNear } from '../../domain/travel/exploration';
import { findSystem, systemsNear } from '../../domain/world/galaxy';
import { systemBodies, type StarSystem } from '../../domain/world/system';
import { shipStats } from '../../domain/ship/ship';
import { JUMP_CHARGE_SECONDS, JUMP_TRAVEL_SECONDS } from '../../domain/travel/navigation';
import { currentSystem, type GameState, type JumpInProgress } from '../../app/state';
import { COLORS } from '../palette';
import { isBlackHole } from '../../domain/travel/singularities';
import {
  claimOf,
  factionOf,
  factionsNear,
  isIndependent,
  type Faction
} from '../../domain/politics/factions';
import { cachedTerritoryShape, pullOf, type TerritoryShape } from '../../domain/politics/territory';
import { FRONTIER_REACH } from '../../domain/world/regions';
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
/** A world-space rectangle, in light years. */
export type WorldRect = { x0: number; y0: number; x1: number; y1: number };

/**
 * Every system inside `rect`, drawn for `viewport`. The galaxy is endless: draw only an area.
 * Systems the sensors have not scanned are dim grey dots: no gas colour, no civilizations.
 * Scanned systems are ringed if they have civilizations, and marked with a small diamond if they
 * have a refinery.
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
  g.circle(p.x, p.y, 5).stroke({ color: COLORS.diskCool, width: 1.5, alpha: 0.9 });
  g.circle(p.x, p.y, 3.5).fill(0x000000);
}

/** How far from systems the captain has visited the map shows rumoured realms, in light years. */
const RUMOUR_RANGE = 350;

/** A territory on the map, and whether the captain has charted it (scanned one of its worlds). */
export type MapTerritory = { shape: TerritoryShape; charted: boolean };

/**
 * The territories around the view whose shapes are ready, and the factions whose shapes still
 * need working out: each costs a scan of its realm, so the map works out one per frame.
 */
export function territoriesInView(
  state: GameState,
  rect: WorldRect,
  systems: StarSystem[],
  scanned: ReadonlySet<string>
): { territories: MapTerritory[]; pending: Faction[] } {
  const centre = { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 };
  const radius = Math.hypot(rect.x1 - rect.x0, rect.y1 - rect.y0) / 2;
  const territories: MapTerritory[] = [];
  const pending: Faction[] = [];
  const visited = [...state.visited].map((id) => findSystem(state.galaxy, id).position);
  for (const faction of factionsNear(state.galaxy, centre, radius)) {
    const { centre: c, radius: r } = faction.realm;
    const reach = r * FRONTIER_REACH;
    if (
      c.x + reach < rect.x0 ||
      c.x - reach > rect.x1 ||
      c.y + reach < rect.y0 ||
      c.y - reach > rect.y1
    )
      continue;
    // Only realms that word of mouth reaches: near somewhere the captain has been.
    if (!visited.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < reach + RUMOUR_RANGE)) continue;
    const shape = cachedTerritoryShape(state.galaxy, faction);
    if (!shape) {
      pending.push(faction);
      continue;
    }
    if (shape.fills.length === 0) continue;
    const charted = systems.some(
      (s) => scanned.has(s.id) && claimOf(state.galaxy, faction).ids.has(s.id)
    );
    territories.push({ shape, charted });
  }
  // Nearest the middle of the view first.
  const d = (f: Faction) => (f.capital.x - centre.x) ** 2 + (f.capital.y - centre.y) ** 2;
  pending.sort((a, b) => d(a) - d(b));
  return { territories, pending };
}

/**
 * How much stronger the haze is drawn than it shows: it is drawn into a small 8-bit texture, where
 * opacities this faint would band, and the texture is shown at `1 / HAZE_GAIN` opacity.
 */
export const HAZE_GAIN = 10;

/** The haze's discs: radius as a share of the territory's pull, and opacity as shown. */
const HAZE: [number, number][] = [
  [1, 0.008],
  [0.8, 0.01],
  [0.6, 0.012],
  [0.4, 0.012]
];

/**
 * Each territory as a faint haze of its faction's colour, a soft glow around each world it holds
 * that merges where they crowd, the way its border field does. A realm not charted yet is only
 * half as present, a rumour on the chart.
 */
export function drawTerritoryHaze(
  g: Graphics,
  state: GameState,
  viewport: Viewport,
  territories: MapTerritory[]
) {
  for (const { shape, charted } of territories) {
    const { color } = shape.faction;
    const claim = claimOf(state.galaxy, shape.faction);
    const hostile = reputationWith(state.reputation, shape.faction.id) < HOSTILE_BELOW;
    const strength = HAZE_GAIN * (charted ? 1 : 0.5) * (hostile ? 0.7 : 1);
    const reach = pullOf(claim) * viewport.scale;
    for (const [k, alpha] of HAZE) {
      for (const system of claim.systems) {
        const p = worldToScreen(viewport, system.position);
        g.circle(p.x, p.y, reach * k);
      }
      g.fill({ color, alpha: alpha * strength });
    }
  }
}

/**
 * Each territory's edge as a thin line in its faction's colour; a realm not charted yet gets a
 * fainter, broken line. Strokes only: large translucent fills here froze software WebGL.
 */
function drawTerritoryBorders(g: Graphics, viewport: Viewport, territories: MapTerritory[]) {
  const k = viewport.scale;
  const ox = viewport.centerX;
  const oy = viewport.centerY;
  for (const { shape, charted } of territories) {
    const { border } = shape;
    // The border is a list of segments, four numbers each; uncharted draws every other one.
    const stride = charted ? 4 : 8;
    for (let i = 0; i < border.length; i += stride)
      g.moveTo(ox + border[i]! * k, oy + border[i + 1]! * k).lineTo(
        ox + border[i + 2]! * k,
        oy + border[i + 3]! * k
      );
    g.stroke({ color: shape.faction.color, width: 1, alpha: charted ? 0.55 : 0.3 });
  }
}

export function drawGalaxySystems(
  g: Graphics,
  state: GameState,
  viewport: Viewport,
  rect: WorldRect
): { territories: MapTerritory[]; pending: Faction[] } {
  g.clear();
  const centre = { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 };
  const radius = Math.hypot(rect.x1 - rect.x0, rect.y1 - rect.y0) / 2;
  const scanned = scannedNear(state, centre, radius);
  const systems = systemsNear(state.galaxy, centre, radius);
  const inView = territoriesInView(state, rect, systems, scanned);
  drawTerritoryBorders(g, viewport, inView.territories);
  for (const system of systems) {
    const { x, y } = system.position;
    if (x < rect.x0 || x > rect.x1 || y < rect.y0 || y > rect.y1) continue;
    const p = worldToScreen(viewport, system.position);
    if (!scanned.has(system.id)) {
      g.circle(p.x, p.y, 2).fill({ color: COLORS.unscanned, alpha: 0.45 });
      continue;
    }
    if (state.outposts.some((o) => o.systemId === system.id))
      g.rect(p.x - 10, p.y + 6, 4, 4).fill(COLORS.outpost);
    if (isBlackHole(system)) {
      drawBlackHoleMark(g, state, viewport, system);
      continue;
    }
    g.circle(p.x, p.y, 3.5).fill(system.starColor);
    if (systemBodies(system).some((body) => body.civilization)) {
      // Inhabited: a hairline ring. A faction that bans the captain rings its worlds in red;
      // independents, outside any patrol, get a broken ring.
      const faction = factionOf(state.galaxy, system);
      const banned = faction && reputationWith(state.reputation, faction.id) < HOSTILE_BELOW;
      if (faction) {
        g.circle(p.x, p.y, 6).stroke({
          color: banned ? COLORS.hostile : COLORS.mark,
          width: 1,
          alpha: banned ? 0.8 : 0.45
        });
      } else if (isIndependent(state.galaxy, system)) {
        for (let a = 0; a < 4; a++) {
          const a0 = (a / 4) * Math.PI * 2 + 0.4;
          g.moveTo(p.x + Math.cos(a0) * 6, p.y + Math.sin(a0) * 6).arc(p.x, p.y, 6, a0, a0 + 0.9);
        }
        g.stroke({ color: COLORS.mark, width: 1, alpha: 0.45 });
      }
    }
    if (systemBodies(system).some((body) => body.refinery))
      g.poly([p.x + 7, p.y - 9, p.x + 9.5, p.y - 6.5, p.x + 7, p.y - 4, p.x + 4.5, p.y - 6.5]).fill(
        COLORS.refinery
      );
  }
  return inView;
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
