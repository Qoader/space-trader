import { hslToRgb } from '../../core/color';
import type { GasColour } from '../economy/resources';

/** Centre hue (degrees) of each gas colour's star tint. */
const STAR_HUES: Record<GasColour, number> = { red: 8, green: 125, blue: 215 };
/** A star's hue may stray this many degrees either side of its gas colour's centre hue. */
const STAR_HUE_SPREAD = 18;

/**
 * A star colour in the hue band of a gas colour. `tint` in [0, 1) picks the hue within the band
 * and, from the same value, a saturation and lightness, so stars of one colour still differ.
 */
export function starColorFor(colour: GasColour, tint: number): number {
  const hue = STAR_HUES[colour] + (tint * 2 - 1) * STAR_HUE_SPREAD;
  const wobble = (tint * 7) % 1;
  return hslToRgb(hue, 0.7 + wobble * 0.3, 0.6 + ((tint * 13) % 1) * 0.15);
}
