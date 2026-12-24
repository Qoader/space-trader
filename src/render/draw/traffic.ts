import { Container, Graphics } from 'pixi.js';
import { currentSystem, type GameState } from '../../app/state';
import { vesselFoe } from '../../app/foes';
import { findFaction } from '../../domain/politics/factions';
import type { ShipLook } from '../../domain/ship/appearance';
import { inSight, MAX_TRAFFIC, vesselPose, type Vessel } from '../../domain/travel/traffic';
import { worldToScreen, type Viewport } from '../viewport';
import { drawShipShape } from './ship';

/** An independent trader's running light: no power's colour. */
const INDEPENDENT_LIGHT = 0xd8b26a;
/** Screen size of a merchant ship: a little larger than the patrols, so a thumb can find it. */
const SIZE = 8;

/**
 * The merchant ships crossing the system (`state.traffic`), drawn on their lanes as the ships a
 * fight with them would bring, each with a running light in its power's colour. Unlike the
 * ambient patrols, these can be tapped (`vesselAt`) and hailed.
 */
export function createTrafficLayer() {
  const layer = new Container();
  const ships = Array.from({ length: MAX_TRAFFIC }, () => {
    const g = new Graphics();
    layer.addChild(g);
    return g;
  });
  const lights = new Graphics();
  layer.addChild(lights);
  /** Each vessel's look and light, worked out once: building its foe is not free. */
  const looks = new Map<string, { look: ShipLook; light: number }>();

  const lookOf = (state: GameState, vessel: Vessel) => {
    let known = looks.get(vessel.id);
    if (!known) {
      if (looks.size > 32) looks.clear();
      known = {
        look: vesselFoe(state, vessel).look,
        light: vessel.factionId
          ? findFaction(state.galaxy, vessel.factionId).color
          : INDEPENDENT_LIGHT
      };
      looks.set(vessel.id, known);
    }
    return known;
  };

  return {
    layer,
    draw(state: GameState, viewport: Viewport) {
      layer.visible = true;
      lights.clear();
      const system = currentSystem(state);
      ships.forEach((g, i) => {
        g.clear();
        const vessel = state.traffic[i];
        if (!vessel) return;
        const pose = vesselPose(vessel, system, state.time);
        // Fades in and out at the ends of its lane, where it loops round.
        const fade = Math.min(1, pose.progress * 12, (1 - pose.progress) * 12);
        const { look, light } = lookOf(state, vessel);
        const p = worldToScreen(viewport, pose.position);
        drawShipShape(g, look, SIZE, 0.6, 0.5 + 0.5 * Math.sin(state.time * 27 + i));
        g.position.set(p.x, p.y);
        g.rotation = pose.heading;
        g.alpha = fade;
        if (inSight(pose.progress)) {
          lights.circle(p.x, p.y, 11).fill({ color: light, alpha: 0.1 * fade });
          lights.circle(p.x, p.y + 8, 1.6).fill({ color: light, alpha: 0.9 * fade });
        }
      });
    },
    hide() {
      layer.visible = false;
    }
  };
}
