import type { Graphics } from 'pixi.js';
import { scannedNear } from '../../domain/travel/exploration';
import { findSystem, systemsNear } from '../../domain/world/galaxy';
import { systemBodies, type StarSystem } from '../../domain/world/system';
import { shipStats } from '../../domain/ship/ship';
import { JUMP_CHARGE_SECONDS, JUMP_TRAVEL_SECONDS } from '../../domain/travel/navigation';
import {
  currentSystem,
  localTerritory,
  type GameState,
  type JumpInProgress
} from '../../app/state';
import { COLORS, GAS_COLORS } from '../palette';
import { GAS_COLOURS } from '../../domain/economy/resources';
import { anomalyAt } from '../../domain/travel/anomalies';
import { isBlackHole } from '../../domain/travel/singularities';
import {
  capitalOf,
  claimOf,
  factionOf,
  factionsNear,
  eraOf,
  isIndependent,
  relationBetween,
  type Faction
} from '../../domain/politics/factions';
import {
  cachedTerritoryShape,
  territoryOf,
  type TerritoryShape
} from '../../domain/politics/territory';
import { FRONTIER_REACH } from '../../domain/world/regions';
import { HOSTILE_BELOW, reputationWith, standingFor } from '../../domain/politics/reputation';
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
  drawHomeBorder(scene, state, viewport);
  drawSelectedTerritory(scene, state, viewport);
  drawContractMarkers(scene, state, viewport, screen);
  drawBountyMarkers(scene, state, viewport, screen);
  drawShipMarker(shipLayer, state.ship.look, here);
}

/**
 * The territory of the selected system, picked out: its border breathes in its faction's colour,
 * so a tap on one star shows the whole power it belongs to.
 */
function drawSelectedTerritory(scene: Graphics, state: GameState, viewport: Viewport) {
  if (!state.selectedSystemId) return;
  const faction = territoryOf(state.galaxy, findSystem(state.galaxy, state.selectedSystemId));
  if (!faction || faction.id === localTerritory(state)?.id) return;
  const shape = cachedTerritoryShape(state.galaxy, faction);
  if (!shape) return;
  const border = shape.border;
  const k = viewport.scale;
  const breath = 0.5 + 0.5 * Math.sin(state.time * 3.5);
  for (let i = 0; i < border.length; i += 4)
    scene
      .moveTo(viewport.centerX + border[i]! * k, viewport.centerY + border[i + 1]! * k)
      .lineTo(viewport.centerX + border[i + 2]! * k, viewport.centerY + border[i + 3]! * k);
  scene.stroke({ color: faction.color, width: 3 + 3 * breath, alpha: 0.12 + 0.2 * breath });
}

/**
 * The border of the territory the ship is in, alive: bright waves run along it, so the eye finds
 * where the faction's protection ends.
 */
function drawHomeBorder(scene: Graphics, state: GameState, viewport: Viewport) {
  const faction = localTerritory(state);
  const shape = faction && cachedTerritoryShape(state.galaxy, faction);
  if (!shape) return;
  const border = shape.border;
  const k = viewport.scale;
  const ox = viewport.centerX;
  const oy = viewport.centerY;
  // Segments sorted into a few brightness bands, one stroke each.
  const BANDS = 4;
  const bands: number[][] = Array.from({ length: BANDS }, () => []);
  for (let i = 0; i < border.length; i += 4) {
    const x = border[i]!;
    const y = border[i + 1]!;
    const wave = Math.sin(state.time * 2.2 - (x + y) / 18);
    if (wave < 0.2) continue;
    bands[Math.min(BANDS - 1, Math.floor(((wave - 0.2) / 0.8) * BANDS))]!.push(i);
  }
  bands.forEach((band, b) => {
    if (band.length === 0) return;
    for (const i of band)
      scene
        .moveTo(ox + border[i]! * k, oy + border[i + 1]! * k)
        .lineTo(ox + border[i + 2]! * k, oy + border[i + 3]! * k);
    scene.stroke({ color: 0xffffff, width: 1.5 + b * 0.6, alpha: 0.12 + 0.16 * b, cap: 'round' });
  });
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
 * Wars and pacts between charted powers: a red dashed front with crossed swords between the
 * capitals of factions at war, a green dotted thread between partners in a pact.
 */
function drawRelations(
  g: Graphics,
  state: GameState,
  viewport: Viewport,
  territories: MapTerritory[]
) {
  const charted = territories.filter((t) => t.charted).map((t) => t.shape);
  for (let i = 0; i < charted.length; i++)
    for (let j = i + 1; j < charted.length; j++) {
      const a = charted[i]!;
      const b = charted[j]!;
      const relation = relationBetween(state.galaxy.seed, a.faction, b.faction, eraOf(state.jumps));
      if (relation === 'neutral') continue;
      const p = worldToScreen(viewport, a.label);
      const q = worldToScreen(viewport, b.label);
      const length = Math.hypot(q.x - p.x, q.y - p.y);
      if (length < 40) continue;
      const war = relation === 'war';
      const dash = war ? 9 : 3;
      const gap = war ? 7 : 6;
      for (let d = 20; d < length - 20; d += dash + gap) {
        const t0 = d / length;
        const t1 = Math.min(1, (d + dash) / length);
        g.moveTo(p.x + (q.x - p.x) * t0, p.y + (q.y - p.y) * t0).lineTo(
          p.x + (q.x - p.x) * t1,
          p.y + (q.y - p.y) * t1
        );
      }
      g.stroke({ color: war ? COLORS.hostile : COLORS.civilization, width: 1.2, alpha: 0.45 });
      if (war) {
        // Crossed swords at the middle of the front.
        const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        g.moveTo(m.x - 5, m.y - 5)
          .lineTo(m.x + 5, m.y + 5)
          .moveTo(m.x + 5, m.y - 5)
          .lineTo(m.x - 5, m.y + 5)
          .stroke({ color: COLORS.hostile, width: 2, alpha: 0.8 });
        g.circle(m.x, m.y, 8).stroke({ color: COLORS.hostile, width: 1, alpha: 0.4 });
      } else {
        const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        g.circle(m.x, m.y, 3).fill({ color: COLORS.civilization, alpha: 0.7 });
      }
    }
}

/** How a territory's border looks: its colour, or a warning when its faction bans the captain. */
function borderStyle(state: GameState, faction: Faction) {
  const value = reputationWith(state.reputation, faction.id);
  return {
    hostile: value < HOSTILE_BELOW,
    allied: standingFor(value).id === 'allied'
  };
}

/**
 * A territory: a faint wash of its faction's colour inside a glowing border. One not charted yet
 * shows only a thin dashed border, as rumoured on old charts.
 */
function drawTerritory(
  g: Graphics,
  state: GameState,
  viewport: Viewport,
  { shape, charted }: MapTerritory
) {
  const { color } = shape.faction;
  const { hostile, allied } = borderStyle(state, shape.faction);
  const k = viewport.scale;
  const ox = viewport.centerX;
  const oy = viewport.centerY;
  const border = shape.border;
  if (!charted) {
    // Every other segment: a dashed line.
    for (let i = 0; i < border.length; i += 8)
      g.moveTo(ox + border[i]! * k, oy + border[i + 1]! * k).lineTo(
        ox + border[i + 2]! * k,
        oy + border[i + 3]! * k
      );
    g.stroke({ color, width: 1.4, alpha: 0.6 });
    return;
  }
  for (const poly of shape.fills) {
    const points = poly.map((v, i) => (i % 2 === 0 ? ox + v * k : oy + v * k));
    g.poly(points);
  }
  g.fill({ color, alpha: hostile ? 0.05 : 0.085 });
  const stroke = (width: number, c: number, alpha: number) => {
    for (let i = 0; i < border.length; i += 4)
      g.moveTo(ox + border[i]! * k, oy + border[i + 1]! * k).lineTo(
        ox + border[i + 2]! * k,
        oy + border[i + 3]! * k
      );
    g.stroke({ color: c, width, alpha, cap: 'round' });
  };
  stroke(7, allied ? COLORS.selection : color, allied ? 0.16 : 0.1);
  stroke(1.6, hostile ? COLORS.hostile : color, 0.8);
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
  for (const territory of inView.territories) drawTerritory(g, state, viewport, territory);
  drawRelations(g, state, viewport, inView.territories);
  for (const system of systems) {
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
      // Ringed in its faction's colour; a hostile faction's systems get a red cross; an
      // independent world, a broken red ring: pirates' country.
      const faction = factionOf(state.galaxy, system);
      if (faction) {
        g.circle(p.x, p.y, 6).stroke({ color: faction.color, width: 1.5, alpha: 0.85 });
        if (capitalOf(state.galaxy, faction)?.id === system.id) {
          // A capital: a small crown above the ring.
          const y = p.y - 9;
          g.poly([
            p.x - 5,
            y,
            p.x - 5,
            y - 5,
            p.x - 2.5,
            y - 2.5,
            p.x,
            y - 6,
            p.x + 2.5,
            y - 2.5,
            p.x + 5,
            y - 5,
            p.x + 5,
            y
          ]).fill({ color: faction.color });
          g.circle(p.x, p.y, 9).stroke({ color: faction.color, width: 1, alpha: 0.35 });
        }
        if (reputationWith(state.reputation, faction.id) < HOSTILE_BELOW)
          g.moveTo(p.x - 6, p.y - 6)
            .lineTo(p.x + 6, p.y + 6)
            .moveTo(p.x + 6, p.y - 6)
            .lineTo(p.x - 6, p.y + 6)
            .stroke({ color: COLORS.hostile, width: 1.5, alpha: 0.8 });
      } else if (isIndependent(state.galaxy, system)) {
        for (let a = 0; a < 6; a++) {
          const a0 = (a / 6) * Math.PI * 2 + 0.2;
          g.moveTo(p.x + Math.cos(a0) * 6, p.y + Math.sin(a0) * 6).arc(p.x, p.y, 6, a0, a0 + 0.6);
        }
        g.stroke({ color: COLORS.hostile, width: 1.5, alpha: 0.9 });
      }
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
