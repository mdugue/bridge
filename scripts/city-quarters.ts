/**
 * A tile's buildings cut into its four quarters (lever F of the load
 * analysis, ADR 0068): every building goes whole to the quarter its
 * ensemble's middle stands in — the mean of the ensemble's vertices —
 * so a house, its plinth, doors and dormers, and the trees of one named
 * building land together. The feature ids stay the tile's: the quarters
 * are drawn with the tile's one object table (`objects_<tile>`), and
 * everything that names an object by its index (the footprints, the
 * demolitions, the facade readings, the inquiry card) reads it as before.
 * A quarter no building stands in is left out. No THREE, no DOM.
 */
import type { MeshInput } from "./tile-glb";

/** What of a tile's mesh input is split: the triangle soup `cityMesh`
 *  makes (three vertices a triangle, no index). */
export type QuarterInput = Pick<
  MeshInput,
  "attributes" | "normals" | "positions" | "vectors"
>;

export interface CityQuarter {
  /** 0 south-west, 1 south-east, 2 north-west, 3 north-east */
  index: number;
  input: QuarterInput;
  /** the extent of its vertices in the data frame: [minX, minY, minZ,
   *  maxX, maxY, maxZ] (a building over the quarter's edge widens it) */
  extent: [number, number, number, number, number, number];
}

/** The quarter (0–3) a point of the data frame lies in, of a tile whose
 *  extent is `bounds` ([minX, minY, maxX, maxY], same frame): its west and
 *  south halves own their middle line's points like `ownsPoint`. */
export function quarterAt(
  x: number,
  y: number,
  bounds: readonly [number, number, number, number]
): number {
  const midX = (bounds[0] + bounds[2]) / 2;
  const midY = (bounds[1] + bounds[3]) / 2;
  return (x >= midX ? 1 : 0) + (y >= midY ? 2 : 0);
}

/**
 * The quarter of each object (by feature id): the one its ensemble's
 * middle stands in. `ensemble[i]` is the root of object i's ensemble (its
 * own tree's root when alone); an object no vertex names goes with its
 * ensemble, or to quarter 0.
 */
export function objectQuarters(
  positions: Float32Array,
  objectIds: Float32Array,
  ensemble: ArrayLike<number>,
  bounds: readonly [number, number, number, number]
): Uint8Array {
  const count = ensemble.length;
  const sumX = new Float64Array(count);
  const sumY = new Float64Array(count);
  const n = new Float64Array(count);
  for (let v = 0; v < objectIds.length; v += 1) {
    const e = ensemble[objectIds[v]];
    sumX[e] += positions[v * 3];
    sumY[e] += positions[v * 3 + 1];
    n[e] += 1;
  }
  const quarter = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) {
    const e = ensemble[i];
    quarter[i] =
      n[e] > 0 ? quarterAt(sumX[e] / n[e], sumY[e] / n[e], bounds) : 0;
  }
  return quarter;
}

/** The arrays of `input` for the vertices `keep` names, in their order. */
function picked(input: QuarterInput, keep: Uint32Array): QuarterInput {
  const pick = <T extends Float32Array | Int16Array>(
    from: T,
    size: number
  ): T => {
    const out = new (from.constructor as new (n: number) => T)(
      keep.length * size
    );
    for (let k = 0; k < keep.length; k += 1) {
      const at = keep[k] * size;
      for (let c = 0; c < size; c += 1) {
        out[k * size + c] = from[at + c];
      }
    }
    return out;
  };
  const vertices = input.positions.length / 3;
  return {
    positions: pick(input.positions, 3),
    normals: pick(input.normals, 3),
    attributes: Object.fromEntries(
      Object.entries(input.attributes ?? {}).map(([name, array]) => [
        name,
        pick(array, array.length / vertices),
      ])
    ),
    vectors: Object.fromEntries(
      Object.entries(input.vectors ?? {}).map(([name, v]) => [
        name,
        { type: v.type, array: pick(v.array, v.array.length / vertices) },
      ])
    ),
  };
}

/**
 * The tile's buildings by quarter (`objectQuarters`), each a mesh input of
 * its own with the extent of its vertices; the quarters no object stands
 * in are left out. A triangle goes with the object of its first vertex
 * (a triangle never spans two objects).
 */
export function splitQuarters(
  input: QuarterInput,
  ensemble: ArrayLike<number>,
  bounds: readonly [number, number, number, number]
): CityQuarter[] {
  const ids = input.attributes?._FEATURE_ID_0;
  if (!ids) {
    throw new Error("a city mesh without _FEATURE_ID_0 cannot be quartered");
  }
  const { positions } = input;
  const quarterOf = objectQuarters(positions, ids, ensemble, bounds);
  const counts = [0, 0, 0, 0];
  for (let v = 0; v < ids.length; v += 3) {
    counts[quarterOf[ids[v]]] += 3;
  }
  const keep = counts.map((c) => new Uint32Array(c));
  const filled = [0, 0, 0, 0];
  for (let v = 0; v < ids.length; v += 3) {
    const q = quarterOf[ids[v]];
    const list = keep[q];
    const at = filled[q];
    list[at] = v;
    list[at + 1] = v + 1;
    list[at + 2] = v + 2;
    filled[q] = at + 3;
  }
  const quarters: CityQuarter[] = [];
  for (let q = 0; q < 4; q += 1) {
    if (keep[q].length === 0) {
      continue;
    }
    const part = picked(input, keep[q]);
    const extent: CityQuarter["extent"] = [
      Number.POSITIVE_INFINITY,
      Number.POSITIVE_INFINITY,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];
    const p = part.positions;
    for (let i = 0; i < p.length; i += 3) {
      for (let c = 0; c < 3; c += 1) {
        extent[c] = Math.min(extent[c], p[i + c]);
        extent[c + 3] = Math.max(extent[c + 3], p[i + c]);
      }
    }
    quarters.push({ index: q, input: part, extent });
  }
  return quarters;
}
