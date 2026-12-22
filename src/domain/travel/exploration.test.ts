import { describe, expect, it } from 'vitest';
import { isScanned, scannedNear, fogVersion, type Survey } from './exploration';
import { generateGalaxy, startingPlanet, systemsNear } from '../world/galaxy';
import { createShip, sensorRangeAt, jumpRangeAt, MAX_GRADE, shipStats } from '../ship/ship';
import { distance } from '../../core/vector';

/** A new game's survey: a new ship that has only been to the start system. */
function newSurvey(seed: number) {
  const galaxy = generateGalaxy(seed);
  const here = startingPlanet(galaxy).system;
  const survey: Survey = { galaxy, ship: createShip(), visited: new Set([here.id]) };
  return { survey, here };
}

describe('fog of war', () => {
  it('scans exactly the systems within sensor range of the start', () => {
    const { survey, here } = newSurvey(1);
    const range = shipStats(survey.ship).sensorRange;
    for (const system of systemsNear(survey.galaxy, here.position, range * 3)) {
      expect(isScanned(survey, system)).toBe(distance(system.position, here.position) <= range);
    }
    const scanned = scannedNear(survey, here.position, range * 3);
    expect(scanned.has(here.id)).toBe(true);
    expect(scanned.size).toBe(systemsNear(survey.galaxy, here.position, range).length);
  });

  it('always reaches beyond the jump range, grade for grade', () => {
    for (let grade = 0; grade <= MAX_GRADE; grade++) {
      expect(sensorRangeAt(grade)).toBeGreaterThan(jumpRangeAt(grade));
    }
  });

  it('reveals more with better sensors, around every visited system', () => {
    const { survey, here } = newSurvey(1);
    const far = systemsNear(survey.galaxy, here.position, sensorRangeAt(2)).find(
      (s) => distance(s.position, here.position) > sensorRangeAt(0)
    )!;
    expect(isScanned(survey, far)).toBe(false);
    const before = fogVersion(survey);
    const upgraded = {
      ...survey,
      ship: {
        ...survey.ship,
        fitted: { ...survey.ship.fitted, sensors: { type: 'scanner' as const, grade: 2 } }
      }
    };
    expect(isScanned(upgraded, far)).toBe(true);
    expect(fogVersion(upgraded)).not.toBe(before);
  });

  it('scans around every visited system', () => {
    const { survey, here } = newSurvey(1);
    const range = shipStats(survey.ship).sensorRange;
    const next = systemsNear(survey.galaxy, here.position, 3 * range).find(
      (s) => distance(s.position, here.position) > 2 * range
    )!;
    const around = systemsNear(survey.galaxy, next.position, range).filter((s) => s.id !== next.id);
    expect(around.length).toBeGreaterThan(0);
    expect(around.some((s) => isScanned(survey, s))).toBe(false);
    const travelled = { ...survey, visited: new Set([here.id, next.id]) };
    expect(around.every((s) => isScanned(travelled, s))).toBe(true);
    expect(fogVersion(travelled)).not.toBe(fogVersion(survey));
  });
});
