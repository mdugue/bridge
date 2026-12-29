/**
 * A Rhino .3dm's units and place (design-formats.ts, ADR 0054): its model
 * unit (openNURBS `ON::LengthUnitSystem`) in metres — unknown, none and
 * custom units are taken as metres — and the matrix its earth anchor
 * gives. No THREE, no DOM.
 */

import { latLngPlacement } from "./ifc-georef";

const METRES: Readonly<Record<number, number>> = {
  1: 1e-6, // microns
  2: 1e-3, // millimetres
  3: 1e-2, // centimetres
  4: 1, // metres
  5: 1e3, // kilometres
  6: 2.54e-8, // microinches
  7: 2.54e-5, // mils
  8: 0.0254, // inches
  9: 0.3048, // feet
  10: 1609.344, // miles
  12: 1e-10, // ångströms
  13: 1e-9, // nanometres
  14: 0.1, // decimetres
  15: 10, // dekametres
  16: 100, // hectometres
  17: 1e6, // megametres
  18: 1e9, // gigametres
  19: 0.9144, // yards
  20: 3.5277778e-4, // printer's points (1/72 in)
  21: 4.233333e-3, // printer's picas
  22: 1852, // nautical miles
  23: 1.495978707e11, // astronomical units
  24: 9.4607304725808e15, // light years
  25: 3.08567758149e16, // parsecs
};

/** The unit's length in metres (1 where unknown). */
export function rhinoUnitMetres(unit: number | null): number {
  return unit === null ? 1 : (METRES[unit] ?? 1);
}

/** A .3dm's earth anchor, as its settings say it. */
export interface RhinoAnchor {
  latitude: number | null;
  longitude: number | null;
  elevation: number | null;
  /** what the elevation counts from, rhino3dm 9's `EarthCoordinateSystem`:
   *  0 unset, 1 ground level, 2 mean sea level, 3 the earth's centre,
   *  5 WGS 84 (the ellipsoid), 6 EGM2008 (the geoid); null where unread.
   *  (Its older `ElevationZero` reports an unset system as ground level.) */
  elevationSystem: number | null;
  /** the model point the anchor names (model units, Z up) */
  base: readonly [number, number, number] | null;
  /** north in the model's plan */
  north: readonly [number, number] | null;
}

const UNSET = 0;
/** The systems whose heights are NHN to well under a metre: mean sea
 *  level and the geoid. Not the ellipsoid, 40–50 m above NHN here. */
const NHN_SYSTEMS: ReadonlySet<number> = new Set([2, 6]);

/** Row-major 4×4 product a·b. */
function times(a: readonly number[], b: readonly number[]): number[] {
  const out = Array.from({ length: 16 }, () => 0);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      for (let k = 0; k < 4; k += 1) {
        out[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
      }
    }
  }
  return out;
}

/** The row-major matrix that turns a model (Z up, in `unit` m) into the
 *  design frame: metres, Y up, its north (+y) to −z. */
export function rhinoFrame(unit: number): number[] {
  return [unit, 0, 0, 0, 0, 0, unit, 0, 0, -unit, 0, 0, 0, 0, 0, 1];
}

/** Whether a latitude/longitude pair is a place: openNURBS writes
 *  ON_UNSET_VALUE (−1.23e308) for an anchor never set, and some
 *  exporters 0/0. */
function isPlace(lat: number | null, lng: number | null): boolean {
  return (
    lat !== null &&
    lng !== null &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/**
 * The row-major matrix that puts a model in `unit` m at its earth anchor
 * in the site's `epsg` — its base point at the anchor's latitude and
 * longitude, turned to its north — or null where the anchor is unset.
 * `heightsKnown`: the elevation is taken as NHN — above mean sea level
 * or the geoid, or unsaid but not Rhino's default 0, where the placement
 * still trusts it only as far as the ground agrees (design-placement.ts
 * `trustedBase`); one above the ground, the earth's centre or the
 * ellipsoid is not, nor an unsaid 0, and the design is set on the ground.
 */
export function rhinoPlacement(
  anchor: RhinoAnchor,
  unit: number,
  epsg: number
): { matrix: number[]; heightsKnown: boolean } | null {
  if (!isPlace(anchor.latitude, anchor.longitude)) {
    return null;
  }
  // unread, an elevation of 0 is Rhino's default and says nothing: a
  // design anchored at 0 m NHN would stand 100 m under Dresden
  const system = anchor.elevationSystem ?? UNSET;
  const heightsKnown =
    system === UNSET ? (anchor.elevation ?? 0) !== 0 : NHN_SYSTEMS.has(system);
  const place = latLngPlacement(
    anchor.latitude ?? 0,
    anchor.longitude ?? 0,
    heightsKnown ? (anchor.elevation ?? 0) : 0,
    anchor.north,
    epsg
  );
  if (!place) {
    return null;
  }
  const [bx, by, bz] = anchor.base ?? [0, 0, 0];
  // the base point to the origin, in the design frame
  const toBase = [
    1,
    0,
    0,
    -bx * unit,
    0,
    1,
    0,
    -bz * unit,
    0,
    0,
    1,
    by * unit,
    0,
    0,
    0,
    1,
  ];
  return {
    matrix: times(times(place, toBase), rhinoFrame(unit)),
    heightsKnown,
  };
}
