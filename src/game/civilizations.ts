import type { ResourceId } from './resources';

export const ECONOMIES = ['agricultural', 'mining', 'industrial', 'high-tech', 'tourism'] as const;
export type Economy = (typeof ECONOMIES)[number];

export type Civilization = {
  name: string;
  economy: Economy;
  /** 1 (primitive) to 5 (advanced): gates which ship upgrades the shipyard sells. */
  techLevel: number;
  hasShipyard: boolean;
};

/**
 * Price multipliers per economy. Below 1: the civilization produces it (cheap to buy).
 * Above 1: it consumes it (good to sell). Missing entries trade at base price.
 */
export const ECONOMY_PRICE_FACTORS: Record<Economy, Partial<Record<ResourceId, number>>> = {
  agricultural: { food: 0.5, water: 0.7, electronics: 1.4, alloys: 1.3, medicine: 1.2 },
  mining: { ore: 0.45, water: 1.4, food: 1.5, medicine: 1.3 },
  industrial: { alloys: 0.55, ore: 1.5, food: 1.3, electronics: 0.85 },
  'high-tech': { electronics: 0.5, medicine: 0.65, alloys: 1.4, luxuries: 1.2 },
  tourism: { luxuries: 0.6, food: 1.4, water: 1.3, medicine: 1.2 }
};

const SYLLABLES = ['ka', 'zor', 'vel', 'thi', 'ran', 'oq', 'lum', 'ex', 'sa', 'nir', 'du', 'mae'];

export function civilizationName(pick: <T>(items: readonly T[]) => T, syllables = 2): string {
  let name = '';
  for (let i = 0; i < syllables; i++) name += pick(SYLLABLES);
  return `${name[0]?.toUpperCase()}${name.slice(1)}ians`;
}
