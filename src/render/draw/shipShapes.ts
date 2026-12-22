import { mixColor } from '../../core/color';
import { PAINTS, type HullId, type ShipLook } from '../../domain/ship/appearance';

/**
 * Each hull drawn as data, so the Pixi ship and the shipyard's SVG preview share one shape.
 * Units: the nose points along +x, the ship spans about −1 … 1 on both axes.
 */

/** Which colour a part takes: the paint, the accent, the canopy glass or dark machinery. */
export type PartFill = 'paint' | 'accent' | 'glass' | 'dark';

export type ShipPart =
  | { kind: 'poly'; fill: PartFill; points: number[]; mirror?: boolean }
  | { kind: 'ellipse'; fill: PartFill; x: number; y: number; rx: number; ry: number };

export type HullShape = {
  parts: ShipPart[];
  /** Drive nozzles at the tail, where the exhaust leaves the ship. */
  engines: { x: number; y: number; r: number }[];
};

export const HULL_SHAPES: Record<HullId, HullShape> = {
  dart: {
    parts: [
      {
        kind: 'poly',
        fill: 'accent',
        mirror: true,
        points: [0.15, -0.18, -0.5, -0.82, -0.8, -0.78, -0.62, -0.2]
      },
      {
        kind: 'poly',
        fill: 'paint',
        points: [1, 0, 0.3, -0.2, -0.72, -0.27, -0.84, 0, -0.72, 0.27, 0.3, 0.2]
      },
      { kind: 'poly', fill: 'accent', points: [0.62, -0.04, -0.5, -0.06, -0.5, 0.06, 0.62, 0.04] },
      { kind: 'ellipse', fill: 'glass', x: 0.38, y: 0, rx: 0.22, ry: 0.1 }
    ],
    engines: [{ x: -0.84, y: 0, r: 0.16 }]
  },
  wedge: {
    parts: [
      { kind: 'poly', fill: 'paint', points: [1, 0, -0.72, -0.86, -0.52, 0, -0.72, 0.86] },
      {
        kind: 'poly',
        fill: 'accent',
        mirror: true,
        points: [0.86, -0.07, -0.72, -0.86, -0.6, -0.68, 0.6, -0.08]
      },
      {
        kind: 'poly',
        fill: 'dark',
        mirror: true,
        points: [-0.3, -0.24, -0.66, -0.26, -0.62, -0.46, -0.36, -0.44]
      },
      { kind: 'ellipse', fill: 'glass', x: 0.3, y: 0, rx: 0.2, ry: 0.09 }
    ],
    engines: [
      { x: -0.64, y: -0.35, r: 0.12 },
      { x: -0.64, y: 0.35, r: 0.12 }
    ]
  },
  hauler: {
    parts: [
      {
        kind: 'poly',
        fill: 'accent',
        mirror: true,
        points: [0.45, -0.3, -0.62, -0.3, -0.62, -0.66, 0.38, -0.66, 0.45, -0.58]
      },
      {
        kind: 'poly',
        fill: 'dark',
        mirror: true,
        points: [0.1, -0.31, 0.05, -0.31, 0.05, -0.65, 0.1, -0.65]
      },
      {
        kind: 'poly',
        fill: 'dark',
        mirror: true,
        points: [-0.25, -0.31, -0.3, -0.31, -0.3, -0.65, -0.25, -0.65]
      },
      {
        kind: 'poly',
        fill: 'paint',
        points: [1, -0.14, 1, 0.14, 0.72, 0.32, -0.86, 0.32, -0.86, -0.32, 0.72, -0.32]
      },
      { kind: 'poly', fill: 'accent', points: [0.6, -0.06, -0.7, -0.06, -0.7, 0.06, 0.6, 0.06] },
      { kind: 'ellipse', fill: 'glass', x: 0.8, y: 0, rx: 0.1, ry: 0.17 }
    ],
    engines: [
      { x: -0.86, y: -0.16, r: 0.12 },
      { x: -0.86, y: 0.16, r: 0.12 }
    ]
  },
  saucer: {
    parts: [
      { kind: 'poly', fill: 'accent', points: [1, 0, 0.6, -0.2, 0.6, 0.2] },
      { kind: 'ellipse', fill: 'paint', x: 0, y: 0, rx: 0.78, ry: 0.78 },
      { kind: 'ellipse', fill: 'accent', x: 0, y: 0, rx: 0.56, ry: 0.56 },
      { kind: 'ellipse', fill: 'paint', x: 0, y: 0, rx: 0.44, ry: 0.44 },
      { kind: 'ellipse', fill: 'glass', x: 0.08, y: 0, rx: 0.24, ry: 0.24 }
    ],
    engines: [
      { x: -0.78, y: -0.26, r: 0.12 },
      { x: -0.78, y: 0.26, r: 0.12 }
    ]
  },
  twin: {
    parts: [
      { kind: 'poly', fill: 'accent', points: [0.3, -0.36, 0.3, 0.36, -0.42, 0.36, -0.42, -0.36] },
      {
        kind: 'poly',
        fill: 'paint',
        mirror: true,
        points: [0.95, -0.46, 0.62, -0.66, -0.86, -0.64, -0.86, -0.3, 0.62, -0.28]
      },
      {
        kind: 'poly',
        fill: 'accent',
        mirror: true,
        points: [0.7, -0.45, -0.7, -0.45, -0.7, -0.5, 0.7, -0.5]
      },
      {
        kind: 'poly',
        fill: 'paint',
        points: [0.6, 0, 0.25, -0.17, -0.34, -0.17, -0.34, 0.17, 0.25, 0.17]
      },
      { kind: 'ellipse', fill: 'glass', x: 0.3, y: 0, rx: 0.16, ry: 0.08 }
    ],
    engines: [
      { x: -0.86, y: -0.47, r: 0.14 },
      { x: -0.86, y: 0.47, r: 0.14 }
    ]
  },
  corsair: {
    parts: [
      {
        kind: 'poly',
        fill: 'accent',
        mirror: true,
        points: [0.42, -0.1, -0.05, -0.78, -0.34, -0.84, -0.32, -0.16]
      },
      {
        kind: 'poly',
        fill: 'dark',
        mirror: true,
        points: [0.78, -0.3, 0.08, -0.28, 0.08, -0.4, 0.72, -0.4]
      },
      {
        kind: 'poly',
        fill: 'paint',
        points: [1, 0, 0.5, -0.13, -0.62, -0.24, -0.76, 0, -0.62, 0.24, 0.5, 0.13]
      },
      { kind: 'poly', fill: 'accent', points: [0.7, -0.03, -0.55, -0.05, -0.55, 0.05, 0.7, 0.03] },
      { kind: 'ellipse', fill: 'glass', x: 0.36, y: 0, rx: 0.2, ry: 0.08 }
    ],
    engines: [{ x: -0.76, y: 0, r: 0.15 }]
  },

  bastion: {
    parts: [
      {
        kind: 'poly',
        fill: 'accent',
        mirror: true,
        points: [0.62, -0.42, -0.9, -0.52, -0.9, -0.78, 0.38, -0.62]
      },
      {
        kind: 'poly',
        fill: 'paint',
        points: [1, -0.2, 1, 0.2, 0.62, 0.45, -0.92, 0.56, -0.92, -0.56, 0.62, -0.45]
      },
      {
        kind: 'poly',
        fill: 'accent',
        points: [0.82, -0.05, -0.82, -0.05, -0.82, 0.05, 0.82, 0.05]
      },
      { kind: 'ellipse', fill: 'dark', x: 0.36, y: -0.24, rx: 0.11, ry: 0.11 },
      { kind: 'ellipse', fill: 'dark', x: 0.36, y: 0.24, rx: 0.11, ry: 0.11 },
      { kind: 'ellipse', fill: 'dark', x: -0.22, y: -0.28, rx: 0.12, ry: 0.12 },
      { kind: 'ellipse', fill: 'dark', x: -0.22, y: 0.28, rx: 0.12, ry: 0.12 },
      { kind: 'ellipse', fill: 'glass', x: 0.74, y: 0, rx: 0.08, ry: 0.15 }
    ],
    engines: [
      { x: -0.92, y: -0.34, r: 0.13 },
      { x: -0.92, y: 0, r: 0.13 },
      { x: -0.92, y: 0.34, r: 0.13 }
    ]
  }
};

/** A part's polygons: itself, and its mirror image across the ship's axis if it has one. */
export function partPolygons(part: Extract<ShipPart, { kind: 'poly' }>): number[][] {
  if (!part.mirror) return [part.points];
  return [part.points, part.points.map((v, i) => (i % 2 === 1 ? -v : v))];
}

export const GLASS_COLOR = 0x9fe6ff;
export const DARK_COLOR = 0x262b38;

/** The colour of each part fill for a given look. */
export function lookColors(look: ShipLook): Record<PartFill, number> & { outline: number } {
  const paint = PAINTS[look.paint].color;
  return {
    paint,
    accent: PAINTS[look.accent].color,
    glass: GLASS_COLOR,
    dark: DARK_COLOR,
    outline: mixColor(paint, 0x000000, 0.6)
  };
}
