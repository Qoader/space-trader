import { createRandom, hashSeed } from '../../core/random';
import { GAS_COLOURS, tierMultiplier, type ResourceId, type Tier } from '../economy/resources';
import { freeCargo, shipStats, type Ship } from '../ship/ship';
import { systemBodies, outermostPlanet, type StarSystem } from '../world/system';

/**
 * Salvage caches: drifting pods left at some planets and moons of a system, found anew on each
 * visit. Flying to a cache's body collects it. Empty systems hold more, so even a system with
 * nobody to trade with is worth a quick sweep before jumping on.
 */
export type Cache = { planetId: string } & (
  | { kind: 'credits'; amount: number }
  | { kind: 'gas'; resource: ResourceId; qty: number }
  | { kind: 'data'; xp: number }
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
  const count = Math.min(spots.length, inhabited(system) ? random.int(0, 1) : random.int(1, 3));
  const scale = tierMultiplier(Math.min(5, system.tier + 1) as Tier);
  const maxTier = shipStats(ship).maxGasTier;
  const caches: Cache[] = [];
  for (let i = 0; i < count; i++) {
    const [spot] = spots.splice(random.int(0, spots.length - 1), 1);
    const roll = random.next();
    const planetId = spot!.id;
    if (roll < 0.4) {
      caches.push({
        planetId,
        kind: 'credits',
        amount: Math.round((random.range(25, 70) * scale) / 5) * 5
      });
    } else if (roll < 0.75) {
      const tier = random.int(1, maxTier) as Tier;
      caches.push({
        planetId,
        kind: 'gas',
        resource: `${random.pick(GAS_COLOURS)}${tier}`,
        qty: random.int(2, 5)
      });
    } else {
      caches.push({ planetId, kind: 'data', xp: random.int(30, 70) });
    }
  }
  return caches;
}

/** Collects a cache: credits and free gas go aboard (gas up to the free space). */
export function collectCache(ship: Ship, cache: Cache): { ship: Ship; xp: number; got: number } {
  switch (cache.kind) {
    case 'credits':
      return { ship: { ...ship, credits: ship.credits + cache.amount }, xp: 10, got: cache.amount };
    case 'data':
      return { ship, xp: cache.xp, got: cache.xp };
    case 'gas': {
      const qty = Math.min(cache.qty, freeCargo(ship));
      if (qty === 0) return { ship, xp: 5, got: 0 };
      const held = ship.cargo[cache.resource] ?? 0;
      const paid = ship.paid[cache.resource] ?? 0;
      return {
        ship: {
          ...ship,
          cargo: { ...ship.cargo, [cache.resource]: held + qty },
          // Free gas pulls the average paid down.
          paid: { ...ship.paid, [cache.resource]: (paid * held) / (held + qty) }
        },
        xp: 10,
        got: qty
      };
    }
  }
}
