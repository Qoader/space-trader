import { findPlanet, planetPosition, type Planet, type StarSystem } from './galaxy';
import { distance, moveToward, type Vec2 } from './vector';

/** Distance from a planet's surface at which the ship counts as arrived / orbiting. */
export const ORBIT_GAP = 14;
/** Radians per second a ship travels around the planet it orbits. */
const ORBIT_ANGULAR_SPEED = 0.8;
/** A ship flying to a point arrives when it is this close. */
const POINT_ARRIVAL_DISTANCE = 0.5;

export type FlightTarget = { kind: 'planet'; planetId: string } | { kind: 'point'; point: Vec2 };

export type ShipMode =
  | { kind: 'orbiting'; planetId: string }
  | { kind: 'flying'; target: FlightTarget }
  | { kind: 'idle' };

/** Where the ship is, relative to the system's star, and where it points (radians). */
export type Pose = { position: Vec2; heading: number };

/** The pose of a ship orbiting `planet` at game time `time`. */
export function orbitPose(planet: Planet, time: number): Pose {
  const p = planetPosition(planet, time);
  const angle = time * ORBIT_ANGULAR_SPEED;
  const r = planet.radius + ORBIT_GAP;
  return {
    position: { x: p.x + Math.cos(angle) * r, y: p.y + Math.sin(angle) * r },
    heading: angle + Math.PI / 2
  };
}

/** Where a flight target is at game time `time`; planets move. */
export function targetPosition(system: StarSystem, target: FlightTarget, time: number): Vec2 {
  return target.kind === 'point'
    ? target.point
    : planetPosition(findPlanet(system, target.planetId), time);
}

/**
 * Moves a flying ship up to `step` units toward its target. It arrives within orbit distance of
 * a planet, or on top of a point.
 */
export function flightStep(
  pose: Pose,
  system: StarSystem,
  target: FlightTarget,
  time: number,
  step: number
): { pose: Pose; arrived: boolean } {
  const goal = targetPosition(system, target, time);
  const position = moveToward(pose.position, goal, step);
  const heading =
    distance(pose.position, goal) > 0
      ? Math.atan2(goal.y - pose.position.y, goal.x - pose.position.x)
      : pose.heading;
  const arriveWithin =
    target.kind === 'planet'
      ? findPlanet(system, target.planetId).radius + ORBIT_GAP
      : POINT_ARRIVAL_DISTANCE;
  return { pose: { position, heading }, arrived: distance(position, goal) <= arriveWithin };
}
