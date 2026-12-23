import type { Graphics } from 'pixi.js';
import { scannedNear } from '../../domain/travel/exploration';
import { findSystem, systemsNear } from '../../domain/world/galaxy';
import { systemBodies, type StarSystem } from '../../domain/world/system';
import type { GameState } from '../../app/state';
import { COLORS } from '../palette';
import { isBlackHole } from '../../domain/travel/singularities';
import { factionOf, isIndependent, type Faction } from '../../domain/politics/factions';
import { HOSTILE_BELOW, reputationWith } from '../../domain/politics/reputation';
import { worldToScreen, type Viewport } from '../viewport';
import {
  drawTerritoryBorders,
  territoriesInView,
  type MapTerritory,
  type WorldRect
} from './territories';

/**
 * Every system inside `rect`, drawn for `viewport`. The galaxy is endless: draw only an area.
 * Systems the sensors have not scanned are dim grey dots: no gas colour, no civilizations.
 * Scanned systems are ringed if they have civilizations, and marked with a small diamond if they
 * have a refinery.
 */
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
