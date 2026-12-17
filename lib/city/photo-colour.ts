/**
 * Facade colours the street photos found (pipeline/bake/facade_colour.py):
 * a Building OSM maps no `building:colour` for takes the hue and
 * saturation its panoramas agree on, on its palette's lightness
 * (lib/city/building-tint.ts `buildingTint`; docs/transformations.md,
 * *Facade colours from street photos*). Keyed by the Building, so its
 * parts share it (`inheritedLook`). No THREE.
 */
import type { OsmBuildingLut } from "./city-mesh";
import type { FacadeColours } from "./facade-colours-file";

/** The OSM table with the photos' colour on each Building that has none
 *  mapped. */
export function withPhotoColour(
  lut: OsmBuildingLut | undefined,
  file: Pick<FacadeColours, "buildings"> | undefined
): OsmBuildingLut | undefined {
  const found = Object.entries(file?.buildings ?? {});
  if (found.length === 0) {
    return lut;
  }
  const out: OsmBuildingLut = { ...lut };
  for (const [id, photoColour] of found) {
    const own = lut?.[id];
    if (!own?.colour) {
      out[id] = { ...own, photoColour };
    }
  }
  return out;
}
