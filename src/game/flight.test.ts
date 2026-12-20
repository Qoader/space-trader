import { describe, expect, it } from 'vitest';
import { flightStep, ORBIT_GAP, orbitPose, targetPosition, type Pose } from './flight';
import { planetPosition, type Planet, type StarSystem } from './galaxy';
import { distance } from './vector';

const planet: Planet = {
  id: 's0-p0',
  name: 'Test I',
  kind: 'rocky',
  radius: 10,
  orbitRadius: 100,
  orbitPeriod: 60,
  orbitPhase: 0,
  civilization: null
};

const system: StarSystem = {
  id: 's0',
  name: 'Test',
  position: { x: 0, y: 0 },
  starColor: 0xffffff,
  starRadius: 20,
  planets: [planet],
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
  it('follows planets along their orbits and leaves points in place', () => {
    expect(targetPosition(system, { kind: 'planet', planetId: planet.id }, 15)).toEqual(
      planetPosition(planet, 15)
    );
    expect(targetPosition(system, { kind: 'point', point: { x: 3, y: 4 } }, 15)).toEqual({
      x: 3,
      y: 4
    });
  });
});

describe('flightStep', () => {
  const point = { kind: 'point', point: { x: 100, y: 0 } } as const;

  it('moves at most one step toward the target and turns to face it', () => {
    const { pose, arrived } = flightStep(at(0, 0), system, point, 0, 10);
    expect(pose.position).toEqual({ x: 10, y: 0 });
    expect(pose.heading).toBe(0);
    expect(arrived).toBe(false);
    expect(flightStep(at(100, 50), system, point, 0, 10).pose.heading).toBeCloseTo(-Math.PI / 2);
  });

  it('arrives on top of a point without overshooting', () => {
    const { pose, arrived } = flightStep(at(95, 0), system, point, 0, 10);
    expect(pose.position).toEqual({ x: 100, y: 0 });
    expect(arrived).toBe(true);
  });

  it('keeps its heading once it sits on the target', () => {
    const pose = { position: { x: 100, y: 0 }, heading: 1.2 };
    expect(flightStep(pose, system, point, 0, 10).pose.heading).toBe(1.2);
  });

  it('arrives at a planet once within orbit distance of it', () => {
    const target = { kind: 'planet', planetId: planet.id } as const;
    const far = flightStep(at(0, 0), system, target, 0, 1);
    expect(far.arrived).toBe(false);
    const near = flightStep(at(100 - planet.radius - ORBIT_GAP - 1, 0), system, target, 0, 1);
    expect(near.arrived).toBe(true);
  });
});
