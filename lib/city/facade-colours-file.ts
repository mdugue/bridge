/**
 * `data/<site>/dlm/facadecolour_<tile>.json`: the plaster colour street
 * panoramas agree on, per Building (Mapillary, CC BY-SA 4.0). Written by
 * pipeline/bake/facade_colour.py `run` (step `facade-colour`); read by
 * scripts/prepare/city.ts, which gives each Building without an OSM
 * colour the photos' hue (lib/city/photo-colour.ts). The one schema of
 * the file (ADR 0059). Its path is here, not in tile.ts: a new name there
 * would key every site's ground anew.
 */
import { z } from "zod";
import type { BakeFile } from "./bake-file";
import type { Site } from "./site";
import { siteDataDir } from "./tile";

const facadeColours = z.strictObject({
  attribution: z.string(),
  /** by the Building's gml:id: `#rrggbb` */
  buildings: z.record(z.string(), z.string().regex(/^#[0-9a-f]{6}$/u)),
});

export type FacadeColours = z.infer<typeof facadeColours>;

export const FACADE_COLOURS_FILE: BakeFile<typeof facadeColours> = {
  file: "lib/city/facade-colours-file.ts",
  schema: facadeColours,
  step: "facade-colour",
  writer: "pipeline/bake/facade_colour.py",
};

/** A tile's facade colours, under the site's data folder. */
export function facadeColourSource(site: Site, tile: string): string {
  return `${siteDataDir(site)}/dlm/facadecolour_${tile}.json`;
}
