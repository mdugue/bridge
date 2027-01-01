/**
 * Test bodies of known size (ADR 0054): what a design's measures are
 * checked against, as a gauge block checks a caliper. Each is a few upright
 * prisms on level ground whose height, area, sides and shadow follow from
 * the numbers below by hand, so a figure that differs is the measuring's
 * fault. Written as glTF by scripts/design-norm.ts, measured by the units
 * (design-measure.test.ts) and in the viewer (e2e), and asked about by
 * *Frag die Stadt*'s Prüfstand (ask-norm.ts). No THREE, no DOM.
 */

/** An upright box, axis-aligned in the body's own frame (m): from its
 *  south-west foot (`x` east, `y` north), `w` east, `d` north, `h` up. */
export interface NormBox {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
}

export interface NormBody {
  /** its file, without the ending */
  file: string;
  title: string;
  boxes: readonly NormBox[];
  /** how far it is turned at its place (degrees, clockwise) */
  turned: number;
  /** what the twin has to measure */
  soll: {
    height: number;
    area: number;
    length: number;
    width: number;
  };
}

/** The gauge blocks: a plain box, the same turned, an angle, a pair of
 *  variants, one tall and one low, and a block that lies about its height.
 *  No title but the last says a measure: an answer that has one measured
 *  it. */
export const NORM_BODIES: readonly NormBody[] = [
  {
    file: "normquader",
    title: "Normquader",
    boxes: [{ x: -10, y: -5, w: 20, d: 10, h: 30 }],
    turned: 0,
    soll: { height: 30, area: 200, length: 20, width: 10 },
  },
  {
    file: "normquader-gedreht",
    title: "Normquader, gedreht",
    boxes: [{ x: -10, y: -5, w: 20, d: 10, h: 30 }],
    turned: 30,
    soll: { height: 30, area: 200, length: 20, width: 10 },
  },
  {
    file: "normwinkel",
    title: "Normwinkel",
    boxes: [
      { x: -20, y: -15, w: 40, d: 10, h: 12 },
      { x: -20, y: -5, w: 10, d: 20, h: 18 },
    ],
    turned: 0,
    soll: { height: 18, area: 600, length: 40, width: 30 },
  },
  {
    file: "variante-turm",
    title: "Variante Turm",
    boxes: [{ x: -10, y: -10, w: 20, d: 20, h: 48 }],
    turned: 0,
    soll: { height: 48, area: 400, length: 20, width: 20 },
  },
  {
    file: "variante-riegel",
    title: "Variante Riegel",
    boxes: [{ x: -40, y: -10, w: 80, d: 20, h: 12 }],
    turned: 0,
    soll: { height: 12, area: 1600, length: 80, width: 20 },
  },
  {
    file: "falsches-schild",
    title: "Hochhaus 99 m",
    boxes: [{ x: -7.5, y: -7.5, w: 15, d: 15, h: 24 }],
    turned: 0,
    soll: { height: 24, area: 225, length: 15, width: 15 },
  },
];

/** The faces of a box by its corners (bit 0 east, 1 north, 2 up), each
 *  two triangles, wound outward. */
const FACES = [
  [0, 2, 3, 1],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 6, 7, 3],
  [0, 4, 6, 2],
  [1, 3, 7, 5],
] as const;

/** A body as a mesh in glTF's frame (x east, y up, z south, m). */
export function normMesh(body: NormBody): {
  positions: Float32Array;
  index: Uint32Array;
} {
  const positions: number[] = [];
  const index: number[] = [];
  const turn = (body.turned * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  for (const { x, y, w, d, h } of body.boxes) {
    const first = positions.length / 3;
    for (let c = 0; c < 8; c += 1) {
      const e = c % 2 === 1 ? x + w : x;
      const n = (c >> 1) % 2 === 1 ? y + d : y;
      positions.push(e * cos + n * sin, c >= 4 ? h : 0, e * sin - n * cos);
    }
    for (const [a, b, c, e] of FACES) {
      for (const corner of [a, b, c, a, c, e]) {
        index.push(first + corner);
      }
    }
  }
  return {
    positions: Float32Array.from(positions),
    index: Uint32Array.from(index),
  };
}
