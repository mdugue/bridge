/**
 * The Stadtwissen as `bun dev`/`bun run build` published it under
 * `public/data/<site>/` (through its manifest's hashed names): what the
 * command-line tools read (`scripts/stadtwissen.ts`, `scripts/osm-gaps.ts`).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { trafficOf } from "../lib/city/ask-traffic";
import { trafficFiles } from "../lib/city/traffic-files";
import type { TrafficFile, TrafficKnowledge } from "../lib/city/ask-traffic";
import { STADTWISSEN_FILE } from "../lib/city/stadtwissen";
import type { StadtwissenIndex, WissenTile } from "../lib/city/stadtwissen";
import type { TramStopsFile } from "../lib/city/tram-stops-file";
import type { TramTimetable } from "../lib/city/tram-timetable";

export function loadStadtwissen(siteId: string): {
  index: StadtwissenIndex;
  tiles: () => WissenTile[];
  /** the counted traffic and the trams, where the site has them */
  traffic: () => TrafficKnowledge;
} {
  const dir = path.join(import.meta.dir, "..", "public", "data", siteId);
  const manifest = JSON.parse(
    readFileSync(path.join(dir, "manifest.json"), "utf-8")
  ) as { files: Record<string, string> };
  const read = (file: string): unknown =>
    JSON.parse(readFileSync(path.join(dir, file), "utf-8"));
  const optional = (name: string): unknown =>
    manifest.files[name] ? read(manifest.files[name]) : undefined;
  const indexFile = manifest.files[STADTWISSEN_FILE];
  if (!indexFile) {
    throw new Error(`no ${STADTWISSEN_FILE} for ${siteId}: run bun dev first`);
  }
  const index = read(indexFile) as StadtwissenIndex;
  // read on the first ask, and once: a command may ask several times
  let tiles: WissenTile[] | undefined;
  return {
    index,
    traffic: () => {
      const names = trafficFiles(index.tiles.map((t) => t.id));
      return trafficOf({
        roads: names.roads.flatMap((n) => {
          const file = optional(n) as TrafficFile | undefined;
          return file ? [file] : [];
        }),
        site: siteId,
        tramStops: optional(names.tramStops) as TramStopsFile | undefined,
        trams: optional(names.trams) as TramTimetable | undefined,
      });
    },
    tiles: () => {
      tiles ??= index.tiles.map((t) => read(t.file) as WissenTile);
      return tiles;
    },
  };
}
