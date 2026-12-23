import type { FxEvent } from '../app/state';
import { cssColor } from '../core/color';
import { RESOURCES, type Cargo, type ResourceId } from '../domain/economy/resources';
import { GAS_COLORS } from '../render/palette';

/**
 * Visual cues for the HUD's key figures: what one snapshot changed against the one before it.
 * Gains fly from the middle of the screen into their gauge, losses fall out of it, and a hit
 * outside battle reddens the screen's edges. The colour says what changed (gold credits, a gas's
 * own colour, a faction's colour), the number of motes how much it mattered.
 */
export type Cue =
  | { kind: 'credits'; up: boolean; motes: number }
  | { kind: 'hull'; strength: number }
  | { kind: 'hold'; colors: string[] }
  | { kind: 'favour'; up: boolean; color: string; motes: number };

/** The figures cues follow, read from a snapshot. */
export type Gauges = {
  credits: number;
  hull: number;
  maxHull: number;
  cargo: Cargo;
  /** Spare modules in the hold. */
  stored: number;
  /** A fight shows its own damage: hull cues wait until it is over. */
  inBattle: boolean;
  fx: FxEvent[];
};

/** Colour of a spare module flying into the hold: the UI's text tone. */
export const MODULE_MOTE = '#e6e9f0';
const MAX_HOLD_MOTES = 8;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Motes for a change of `delta` on `before`: a few for pocket change, ten for a fortune. */
export function motesFor(delta: number, before: number): number {
  const r = Math.abs(delta) / Math.max(100, Math.abs(before));
  return clamp(Math.round(3 + 1.5 * Math.log2(1 + 20 * r)), 3, 10);
}

/** Motes for a standing change of `points`: two for a nod, eight for a feat. */
export const favourMotes = (points: number) => clamp(Math.round(2 + Math.log2(1 + points)), 2, 8);

/** Motes for `qty` units of one gas loaded: one for a unit, four for a full load. */
const holdMotes = (qty: number) => clamp(Math.round(1 + Math.log2(qty)), 1, 4);

/** The cues `next` brings against `prev`, in the order they should play. */
export function cuesBetween(prev: Gauges, next: Gauges): Cue[] {
  const cues: Cue[] = [];
  const credits = next.credits - prev.credits;
  if (credits !== 0)
    cues.push({ kind: 'credits', up: credits > 0, motes: motesFor(credits, prev.credits) });

  const lost = prev.hull - next.hull;
  if (lost > 0 && !next.inBattle && next.maxHull === prev.maxHull)
    cues.push({ kind: 'hull', strength: clamp(0.4 + (3 * lost) / next.maxHull, 0.4, 1) });

  const colors: string[] = [];
  for (const [id, qty = 0] of Object.entries(next.cargo) as [ResourceId, number][]) {
    const added = qty - (prev.cargo[id] ?? 0);
    if (added > 0)
      colors.push(...Array(holdMotes(added)).fill(cssColor(GAS_COLORS[RESOURCES[id].colour])));
  }
  const modules = next.stored - prev.stored;
  if (modules > 0) colors.push(...Array(Math.min(4, modules + 1)).fill(MODULE_MOTE));
  if (colors.length > 0) cues.push({ kind: 'hold', colors: colors.slice(0, MAX_HOLD_MOTES) });

  const seen = prev.fx.at(-1)?.id ?? 0;
  const favours = next.fx.filter(
    (e): e is Extract<FxEvent, { kind: 'favour' }> => e.kind === 'favour' && e.id > seen
  );
  // Both at once (a deed that pleases one power and angers its enemy) shows as a gain.
  const felt = favours.find((e) => e.up) ?? favours[0];
  if (felt) {
    const color = cssColor(felt.faction.color);
    cues.push({ kind: 'favour', up: felt.up, color, motes: favourMotes(felt.change) });
  }
  return cues;
}
