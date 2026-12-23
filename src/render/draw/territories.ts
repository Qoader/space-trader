import type { Graphics } from 'pixi.js';
import { findSystem } from '../../domain/world/galaxy';
import type { StarSystem } from '../../domain/world/system';
import type { GameState } from '../../app/state';
import { claimOf, factionsNear, type Faction } from '../../domain/politics/factions';
import { cachedTerritoryShape, pullOf, type TerritoryShape } from '../../domain/politics/territory';
import { FRONTIER_REACH } from '../../domain/world/regions';
import { HOSTILE_BELOW, reputationWith } from '../../domain/politics/reputation';
import { worldToScreen, type Viewport } from '../viewport';

/** The galaxy map's territories: a faint haze edged by a thin line in the faction's colour. */

/** A world-space rectangle, in light years. */
export type WorldRect = { x0: number; y0: number; x1: number; y1: number };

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
export function drawTerritoryBorders(g: Graphics, viewport: Viewport, territories: MapTerritory[]) {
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
