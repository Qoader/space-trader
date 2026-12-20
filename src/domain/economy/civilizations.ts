export type Civilization = {
  name: string;
  /** 1 (primitive) to 5 (advanced): the highest gas tier it refines and the ship upgrades it sells. */
  techLevel: number;
  hasShipyard: boolean;
};

const SYLLABLES = ['ka', 'zor', 'vel', 'thi', 'ran', 'oq', 'lum', 'ex', 'sa', 'nir', 'du', 'mae'];

export function civilizationName(pick: <T>(items: readonly T[]) => T, syllables = 2): string {
  let name = '';
  for (let i = 0; i < syllables; i++) name += pick(SYLLABLES);
  return `${name[0]?.toUpperCase()}${name.slice(1)}ians`;
}
