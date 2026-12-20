import type { Random } from '../../core/random';

const GREEK = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta'];
const NAME_SYLLABLES = [
  'vel',
  'ka',
  'or',
  'tha',
  'ri',
  'sol',
  'dra',
  'cy',
  'gen',
  'lyr',
  'mi',
  'no',
  'pa',
  'que',
  'ze',
  'tor',
  'an',
  'bel',
  'cas',
  'dor'
];
const NAME_ENDINGS = ['a', 'is', 'on', 'us', 'ae', 'ix', 'ar'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** A star name, sometimes prefixed with a Greek letter. */
export function starName(random: Random): string {
  const root =
    random.pick(NAME_SYLLABLES) +
    (random.chance(0.6) ? random.pick(NAME_SYLLABLES) : '') +
    random.pick(NAME_ENDINGS);
  const name = `${root[0]?.toUpperCase()}${root.slice(1)}`;
  return random.chance(0.5) ? `${random.pick(GREEK)} ${name}` : name;
}

/** The name of a star's `index`th planet, counted outward: "Vela III". */
export const planetName = (starName: string, index: number): string =>
  `${starName} ${ROMAN[index]}`;

/** The name of a planet's `index`th moon, counted outward: "Vela III b". */
export const moonName = (planetName: string, index: number): string =>
  `${planetName} ${'abc'[index]}`;
