import { Container, Graphics } from 'pixi.js';
import { currentSystem, type GameState } from '../../app/state';
import { doctrineOf } from '../../app/local';
import { DOCTRINES, type DoctrineId } from '../../domain/ship/doctrines';
import { HULLS } from '../../domain/ship/hulls';
import type { ShipLook } from '../../domain/ship/appearance';
import { spaceOf } from '../../domain/politics/territory';
import { systemOuterRadius } from '../../domain/world/system';
import { isBlackHole } from '../../domain/travel/singularities';
import { worldToScreen, type Viewport } from '../viewport';
import { drawShipShape } from './ship';

/**
 * Ships that tell the law of a system at a glance: in a faction's space its patrol ships (built to
 * its doctrine, in its colours) sweep
 * wide orbits, each with a beacon in the faction's colour; at an independent world pirates loiter
 * at the edge with blinking red running lights; in no man's land nothing moves at all.
 * Decoration only: they are never met.
 */
/** A power's warships, as its doctrine builds them: its frames in its colours. */
const fleetOf = (doctrine: DoctrineId): ShipLook[] => {
  const d = DOCTRINES[doctrine];
  return d.hulls
    .filter((hull) => HULLS[hull].minTech <= 3)
    .map((hull, i) => ({
      hull,
      paint: i % 2 ? d.accent : d.paint,
      accent: i % 2 ? d.paint : d.accent
    }));
};
const PIRATES = fleetOf('raider');
const MAX_SHIPS = 3;

type Ambient = { fleet: ShipLook[]; light: number; blink: boolean; count: number };

export function createAmbientShips() {
  const layer = new Container();
  const ships = Array.from({ length: MAX_SHIPS }, () => {
    const g = new Graphics();
    layer.addChild(g);
    return g;
  });
  const lights = new Graphics();
  layer.addChild(lights);
  let cached: { systemId: string; ambient: Ambient | null } | null = null;

  /** Who flies here: worked out once per system. */
  const ambientFor = (state: GameState): Ambient | null => {
    if (cached?.systemId === state.systemId) return cached.ambient;
    const system = currentSystem(state);
    const space = spaceOf(state.galaxy, system);
    const ambient: Ambient | null = isBlackHole(system)
      ? null
      : space.kind === 'territory'
        ? {
            fleet: fleetOf(doctrineOf(space.faction)),
            light: space.faction.color,
            blink: false,
            count: 2
          }
        : space.kind === 'independent'
          ? { fleet: PIRATES, light: 0xff4050, blink: true, count: 3 }
          : space.kind === 'frontier'
            ? { fleet: PIRATES.slice(1), light: 0xff4050, blink: true, count: 1 }
            : null;
    cached = { systemId: state.systemId, ambient };
    return ambient;
  };

  return {
    layer,
    /** Moves and draws them for this frame of the system view. */
    draw(state: GameState, viewport: Viewport) {
      layer.visible = true;
      lights.clear();
      const ambient = ambientFor(state);
      const outer = systemOuterRadius(currentSystem(state));
      ships.forEach((g, i) => {
        g.clear();
        if (!ambient || i >= ambient.count) return;
        // Wide, slow orbits beyond the planets, alternating direction.
        const radius = outer + 22 + 18 * i;
        const direction = i % 2 === 0 ? 1 : -1;
        const angle = direction * state.time * (0.09 - 0.015 * i) + i * 2.1;
        const world = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
        const p = worldToScreen(viewport, world);
        const look = ambient.fleet[i % ambient.fleet.length]!;
        drawShipShape(g, look, 7, 0.35, 0.5 + 0.5 * Math.sin(state.time * 31 + i));
        g.position.set(p.x, p.y);
        g.rotation = angle + (direction * Math.PI) / 2;
        const on = !ambient.blink || Math.sin(state.time * 6 + i * 1.7) > 0.2;
        if (on) {
          lights.circle(p.x, p.y, 9).fill({ color: ambient.light, alpha: 0.12 });
          lights.circle(p.x, p.y - 7, 1.6).fill({ color: ambient.light, alpha: 0.95 });
        }
      });
    },
    hide() {
      layer.visible = false;
    }
  };
}
