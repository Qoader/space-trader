import { roundTo } from '../../core/math';
import { createRandom, hashSeed } from '../../core/random';
import {
  GAS_COLOURS,
  gasTierAt,
  priceScaleAt,
  type ResourceId,
  type Tier
} from '../economy/resources';
import { freeCargo, loadGas, shipStats, type Ship } from '../ship/ship';
import { systemBodies, outermostPlanet, type StarSystem } from '../world/system';

/**
 * Salvage caches: drifting pods left at some planets and moons of a system, scattered on the first
 * visit only; those not picked up stay there for a later visit. Flying to a cache's body collects it. Empty systems hold more, so even a system with
 * nobody to trade with is worth a quick sweep before jumping on; but a sweep pays well under what
 * trading in the region does, so hopping between empty systems is no living.
 */
export type Cache = { planetId: string } & (
  { kind: 'credits'; amount: number } | { kind: 'gas'; resource: ResourceId; qty: number }
);

const inhabited = (system: StarSystem) =>
  systemBodies(system).some((b) => b.civilization !== null || b.refinery !== null);

/**
 * The caches in a system on visit `visit` (the jump counter): fixed by the galaxy's seed, the
 * system and the visit. Never at the body a jump arrives at, which would collect itself.
 */
export function cachesFor(seed: number, system: StarSystem, visit: number, ship: Ship): Cache[] {
  const random = createRandom(hashSeed(seed, 'caches', system.id, visit));
  const arrival = outermostPlanet(system).id;
  const spots = systemBodies(system).filter((b) => b.id !== arrival);
  const count = Math.min(spots.length, inhabited(system) ? random.int(0, 1) : random.int(0, 2));
  const scale = priceScaleAt(system.tier);
  // Gas no richer than the region's own: one tier above its range tier, as its markets sell.
  const maxTier = Math.min(shipStats(ship).maxGasTier, gasTierAt(system.tier));
  const caches: Cache[] = [];
  for (let i = 0; i < count; i++) {
    const [spot] = spots.splice(random.int(0, spots.length - 1), 1);
    const roll = random.next();
    const planetId = spot!.id;
    if (roll < 0.5) {
      caches.push({
        planetId,
        kind: 'credits',
        amount: roundTo(random.range(15, 40) * scale, 5)
      });
    } else {
      const tier = random.int(1, maxTier) as Tier;
      caches.push({
        planetId,
        kind: 'gas',
        resource: `${random.pick(GAS_COLOURS)}${tier}`,
        qty: random.int(1, 3)
      });
    }
  }
  return caches;
}

/** The caches among `caches` that lie in the system `systemId` (body ids start with it). */
export function cachesIn(caches: readonly Cache[], systemId: string): Cache[] {
  return caches.filter((c) => c.planetId.startsWith(`${systemId}-`));
}

/** Collects a cache: credits and free gas go aboard (gas up to the free space). */
export function collectCache(ship: Ship, cache: Cache): { ship: Ship; got: number } {
  switch (cache.kind) {
    case 'credits':
      return { ship: { ...ship, credits: ship.credits + cache.amount }, got: cache.amount };
    case 'gas': {
      const qty = Math.min(cache.qty, freeCargo(ship));
      if (qty === 0) return { ship, got: 0 };
      return { ship: loadGas(ship, cache.resource, qty), got: qty };
    }
  }
}
