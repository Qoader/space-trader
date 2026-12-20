/** The ship's look: a hull shape and two paint colours. Purely cosmetic: no effect on stats. */

export const HULL_IDS = ['dart', 'wedge', 'hauler', 'saucer', 'twin'] as const;
export type HullId = (typeof HULL_IDS)[number];

export type HullInfo = { id: HullId; name: string; description: string; price: number };

export const HULLS: Record<HullId, HullInfo> = {
  dart: { id: 'dart', name: 'Dart', description: 'Swept wings, single drive', price: 300 },
  wedge: { id: 'wedge', name: 'Wedge', description: 'Broad delta, twin drives', price: 600 },
  hauler: {
    id: 'hauler',
    name: 'Hauler',
    description: 'Boxy freighter with side pods',
    price: 800
  },
  saucer: { id: 'saucer', name: 'Saucer', description: 'Ringed disc', price: 1200 },
  twin: { id: 'twin', name: 'Twin', description: 'Two hulls joined by a bridge', price: 1500 }
};

export const PAINT_IDS = [
  'frost',
  'graphite',
  'crimson',
  'amber',
  'gold',
  'jade',
  'teal',
  'cobalt',
  'violet',
  'rose'
] as const;
export type PaintId = (typeof PAINT_IDS)[number];

export const PAINTS: Record<PaintId, { id: PaintId; name: string; color: number }> = {
  frost: { id: 'frost', name: 'Frost', color: 0xe8edf8 },
  graphite: { id: 'graphite', name: 'Graphite', color: 0x5a6274 },
  crimson: { id: 'crimson', name: 'Crimson', color: 0xd8434e },
  amber: { id: 'amber', name: 'Amber', color: 0xf08a3c },
  gold: { id: 'gold', name: 'Gold', color: 0xf2c94c },
  jade: { id: 'jade', name: 'Jade', color: 0x4cc38a },
  teal: { id: 'teal', name: 'Teal', color: 0x2bb3b8 },
  cobalt: { id: 'cobalt', name: 'Cobalt', color: 0x3f6fe0 },
  violet: { id: 'violet', name: 'Violet', color: 0x9a6be0 },
  rose: { id: 'rose', name: 'Rose', color: 0xe77fb3 }
};

/** A repaint costs the same whichever colours change, and is sold at every shipyard. */
export const REPAINT_PRICE = 150;

export type ShipLook = { hull: HullId; paint: PaintId; accent: PaintId };

export const DEFAULT_LOOK: ShipLook = { hull: 'dart', paint: 'frost', accent: 'cobalt' };

export const isHullId = (value: unknown): value is HullId =>
  typeof value === 'string' && (HULL_IDS as readonly string[]).includes(value);
export const isPaintId = (value: unknown): value is PaintId =>
  typeof value === 'string' && (PAINT_IDS as readonly string[]).includes(value);

/** What changing from `from` to `to` costs: the new hull's price, plus a repaint if colours change. */
export function refitCost(from: ShipLook, to: ShipLook): number {
  const hull = to.hull === from.hull ? 0 : HULLS[to.hull].price;
  const paint = to.paint === from.paint && to.accent === from.accent ? 0 : REPAINT_PRICE;
  return hull + paint;
}
