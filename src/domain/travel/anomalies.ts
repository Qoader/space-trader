import { createRandom, hashSeed } from '../../core/random';
import type { StarSystem } from '../world/system';

/**
 * Anomalies: rare finds, about one system in ten. Sensors pick up a faint echo from any scanned
 * system that holds one, so the map shows where to look; the first visit claims it for credits
 * and experience, richer farther out. Fixed per system by the galaxy's seed.
 */
export type Anomaly = { kind: AnomalyKind; credits: number; xp: number };

export type AnomalyKind = 'relic' | 'pulsar' | 'archive' | 'wrecks';

export const ANOMALY_CHANCE = 0.1;

export const ANOMALY_INFO: Record<AnomalyKind, { name: string; detail: string; icon: string }> = {
  relic: { name: 'Alien relic', detail: 'A collector paid well for it.', icon: '⟁' },
  pulsar: { name: 'Pulsar survey', detail: 'Timing data the academies buy.', icon: '✺' },
  archive: { name: 'Lost archive', detail: 'Old charts from a vanished fleet.', icon: '⌬' },
  wrecks: { name: 'Battle wreckage', detail: 'Salvage rights, sold on the spot.', icon: '⚙' }
};

const KINDS: readonly AnomalyKind[] = ['relic', 'pulsar', 'archive', 'wrecks'];

/** The anomaly in a system, or null: about one system in ten has one. */
export function anomalyAt(seed: number, system: StarSystem): Anomaly | null {
  const random = createRandom(hashSeed(seed, 'anomaly', system.id));
  if (!random.chance(ANOMALY_CHANCE)) return null;
  const scale = 3 ** system.tier;
  return {
    kind: random.pick(KINDS),
    credits: Math.round((random.range(150, 400) * scale) / 10) * 10,
    xp: random.int(80, 200)
  };
}
