import { describe, expect, it } from 'vitest';
import {
  flightDuration,
  flightPose,
  MAX_FLIGHT_SECONDS,
  MIN_FLIGHT_SECONDS,
  orbitPhaseAt,
  orbitPose,
  planFlight,
  targetPosition,
  type Flight,
  type Pose
} from './flight';
import { ORBIT_GAP, planetPosition, type Planet } from '../world/bodies';
import { type StarSystem } from '../world/system';
import { distance } from '../../core/vector';

const planet: Planet = {
  id: 's0-p0',
  name: 'Test I',
  kind: 'rocky',
  radius: 10,
  orbitRadius: 100,
  orbitPeriod: 60,
  orbitPhase: 0,
  civilization: null,
  refinery: null,
  parentId: null,
  parentOrbit: null,
  moons: []
};

const system: StarSystem = {
  id: 's0',
  name: 'Test',
  position: { x: 0, y: 0 },
  starType: 'yellow',
  starColor: 0xffffff,
  starRadius: 20,
  companion: null,
  belts: [],
  tier: 0,
  planets: [planet],
  twinId: null,
  economy: {
    demand: { red: 'produces', green: 'neutral', blue: 'consumes' },
    basePrice: { red: 7, green: 11, blue: 17 }
  }
};

const at = (x: number, y: number): Pose => ({ position: { x, y }, heading: 0 });

describe('orbitPose', () => {
  it('keeps the ship at orbit distance from the moving planet', () => {
    for (const time of [0, 7, 31]) {
      const pose = orbitPose(planet, time);
      expect(distance(pose.position, planetPosition(planet, time))).toBeCloseTo(
        planet.radius + ORBIT_GAP
      );
    }
  });
});

describe('targetPosition', () => {
  it('follows planets along their orbits', () => {
    expect(targetPosition(system, { kind: 'planet', planetId: planet.id }, 15)).toEqual(
      planetPosition(planet, 15)
    );
  });
});

describe('planFlight and flightPose', () => {
  const toPlanet = { kind: 'planet', planetId: planet.id } as const;
  const poseAt = (flight: Flight, u: number) =>
    flightPose(system, flight, flight.startedAt + u * flight.duration, 0).pose;

  it('takes at most a second however far, and longer for longer trips', () => {
    const short = flightDuration(5);
    const long = flightDuration(400);
    expect(short).toBeGreaterThanOrEqual(MIN_FLIGHT_SECONDS);
    expect(long).toBeGreaterThan(short);
    expect(flightDuration(100_000)).toBe(MAX_FLIGHT_SECONDS);
  });

  it('starts at the ship and arrives only once the duration is up', () => {
    const flight = planFlight(at(-300, 0), system, toPlanet, 3);
    expect(poseAt(flight, 0).position).toEqual({ x: -300, y: 0 });
    expect(flightPose(system, flight, 3 + flight.duration / 2, 0).arrived).toBe(false);
    expect(flightPose(system, flight, 3 + flight.duration + 0.01, 0).arrived).toBe(true);
  });

  it('bows slightly off the straight line', () => {
    const flight = planFlight(at(-300, 0), system, toPlanet, 0);
    const from = flight.from;
    const to = flightPose(system, flight, flight.duration, 0).pose.position;
    const mid = poseAt(flight, 0.5).position;
    // Distance of the midpoint from the straight line between the ends.
    const off =
      Math.abs((to.x - from.x) * (from.y - mid.y) - (from.x - mid.x) * (to.y - from.y)) /
      distance(from, to);
    expect(off).toBeGreaterThan(2);
    expect(off).toBeLessThan(0.25 * distance(from, to));
  });

  it('accelerates, then decelerates', () => {
    const flight = planFlight(at(-300, 0), system, toPlanet, 0);
    const travelled = (a: number, b: number) =>
      distance(poseAt(flight, a).position, poseAt(flight, b).position);
    expect(travelled(0, 0.1)).toBeLessThan(travelled(0.45, 0.55) / 2);
    expect(travelled(0.9, 1)).toBeLessThan(travelled(0.45, 0.55) / 2);
  });

  it('enters orbit where the orbit carries on, so the ship does not jump on arrival', () => {
    const flight = planFlight(at(-300, 40), system, toPlanet, 2);
    const arrivalTime = 2 + flight.duration;
    const end = flightPose(system, flight, arrivalTime, 0);
    expect(end.arrived).toBe(true);
    const orbit = orbitPose(planet, arrivalTime, orbitPhaseAt(flight.approach, arrivalTime));
    expect(end.pose.position.x).toBeCloseTo(orbit.position.x);
    expect(end.pose.position.y).toBeCloseTo(orbit.position.y);
    expect(distance(end.pose.position, planetPosition(planet, arrivalTime))).toBeCloseTo(
      planet.radius + ORBIT_GAP
    );
  });
});
