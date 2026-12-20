import { findPlanet, planetPosition, type Planet, type StarSystem } from './galaxy';
import { add, distance, scale, sub, type Vec2 } from './vector';

/** Distance from a planet's surface at which the ship counts as arrived / orbiting. */
export const ORBIT_GAP = 14;
/** Radians per second a ship travels around the planet it orbits. */
const ORBIT_ANGULAR_SPEED = 0.8;
/** Seconds the shortest and the longest in-system flight take, whatever the ship's engine. */
export const MIN_FLIGHT_SECONDS = 0.35;
export const MAX_FLIGHT_SECONDS = 1;
/** Flights this long or longer take `MAX_FLIGHT_SECONDS`. */
const FULL_FLIGHT_DISTANCE = 800;
/** How far the path bows sideways, as a fraction of the straight distance. */
const FLIGHT_BEND = 0.18;

export type FlightTarget = { kind: 'planet'; planetId: string };

/**
 * A flight under way. The ship follows a slightly bowed curve from `from` to the target planet
 * (which moves), easing in and out so it accelerates, then decelerates, over `duration` seconds.
 */
export type Flight = {
  target: FlightTarget;
  from: Vec2;
  startedAt: number;
  duration: number;
  /** Signed sideways bow of the path, as a fraction of the straight distance. */
  bend: number;
  /** The angle around the planet where the ship enters orbit. */
  approach: number;
};

export type ShipMode =
  | { kind: 'orbiting'; planetId: string; /** Orbit angle at time 0, radians. */ phase: number }
  | ({ kind: 'flying' } & Flight);

/** Where the ship is, relative to the system's star, and where it points (radians). */
export type Pose = { position: Vec2; heading: number };

const orbitRadius = (planet: Planet) => planet.radius + ORBIT_GAP;

/** The pose of a ship orbiting `planet` at game time `time`. */
export function orbitPose(planet: Planet, time: number, phase = 0): Pose {
  const p = planetPosition(planet, time);
  const angle = phase + time * ORBIT_ANGULAR_SPEED;
  const r = orbitRadius(planet);
  return {
    position: { x: p.x + Math.cos(angle) * r, y: p.y + Math.sin(angle) * r },
    heading: angle + Math.PI / 2
  };
}

/** The orbit phase that puts a ship at `angle` around its planet at game time `time`. */
export const orbitPhaseAt = (angle: number, time: number): number =>
  angle - time * ORBIT_ANGULAR_SPEED;

/** Where a flight target is at game time `time`; planets move. */
export const targetPosition = (system: StarSystem, target: FlightTarget, time: number): Vec2 =>
  planetPosition(findPlanet(system, target.planetId), time);

/** Seconds a flight over `length` units takes: longer trips take longer, but never over 1 s. */
export const flightDuration = (length: number): number =>
  MIN_FLIGHT_SECONDS +
  (MAX_FLIGHT_SECONDS - MIN_FLIGHT_SECONDS) * Math.sqrt(Math.min(1, length / FULL_FLIGHT_DISTANCE));

/** Accelerates from rest, then decelerates to rest: 0 → 1 as `u` goes 0 → 1. */
const ease = (u: number): number => u * u * (3 - 2 * u);

/** Where the flight ends at game time `time`: the orbit entry point of the target planet. */
function flightEnd(system: StarSystem, flight: Flight, time: number): Vec2 {
  const planet = findPlanet(system, flight.target.planetId);
  const r = orbitRadius(planet);
  const angle = flight.approach;
  return add(planetPosition(planet, time), { x: Math.cos(angle) * r, y: Math.sin(angle) * r });
}

/** The curve's control point: halfway along, pushed sideways by the bend. */
function controlPoint(from: Vec2, to: Vec2, bend: number): Vec2 {
  const d = sub(to, from);
  return add(scale(add(from, to), 0.5), { x: -d.y * bend, y: d.x * bend });
}

/**
 * Plans a flight from `pose` at game time `time`. The planet is entered on the side facing the
 * ship, with the path bowed so the ship arrives moving the way the orbit turns.
 */
export function planFlight(
  pose: Pose,
  system: StarSystem,
  target: FlightTarget,
  time: number
): Flight {
  const from = pose.position;
  const centre = targetPosition(system, target, time);
  const gap = orbitRadius(findPlanet(system, target.planetId));
  const duration = flightDuration(Math.max(0, distance(from, centre) - gap));
  const arrivalCentre = targetPosition(system, target, time + duration);
  const approach = Math.atan2(from.y - arrivalCentre.y, from.x - arrivalCentre.x);
  // Orbits turn with increasing angle; a positive bend ends the path turning the same way.
  return { target, from, startedAt: time, duration, bend: FLIGHT_BEND, approach };
}

/** The ship's pose `time` into a flight, and whether it has arrived. */
export function flightPose(
  system: StarSystem,
  flight: Flight,
  time: number,
  previousHeading: number
): { pose: Pose; arrived: boolean } {
  const u = flight.duration > 0 ? Math.min(1, (time - flight.startedAt) / flight.duration) : 1;
  const s = ease(u);
  const p0 = flight.from;
  const p2 = flightEnd(system, flight, time);
  const c = controlPoint(p0, p2, flight.bend);
  // Quadratic Bézier and its tangent.
  const position = add(add(scale(p0, (1 - s) ** 2), scale(c, 2 * (1 - s) * s)), scale(p2, s * s));
  const tangent = add(scale(sub(c, p0), 1 - s), scale(sub(p2, c), s));
  const heading =
    Math.hypot(tangent.x, tangent.y) > 1e-9 ? Math.atan2(tangent.y, tangent.x) : previousHeading;
  return { pose: { position, heading }, arrived: u >= 1 };
}
