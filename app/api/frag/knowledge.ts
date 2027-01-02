/**
 * A site's Stadtwissen for the chat's server tools, with its counted
 * traffic and its trams' timetable for `verkehr` (ADR 0056), read from
 * the copy the build keeps outside public/ (scripts/prepare-sites.ts,
 * traced into this function by next.config.ts) once per instance.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import nodePath from "node:path";
import type { Knowledge } from "@/lib/city/ask-knowledge";
import { countingKnowledge } from "@/lib/city/ask-measure";
import { trafficOf } from "@/lib/city/ask-traffic";
import { trafficFiles } from "@/lib/city/traffic-files";
import type { TrafficFile } from "@/lib/city/ask-traffic";
import { STADTWISSEN_FILE } from "@/lib/city/stadtwissen";
import type { StadtwissenIndex, WissenTile } from "@/lib/city/stadtwissen";
import type { TramStopsFile } from "@/lib/city/tram-stops-file";
import type { TramTimetable } from "@/lib/city/tram-timetable";

const loaded = new Map<string, Promise<Knowledge | null>>();

async function load(site: string): Promise<Knowledge | null> {
  // the folder written out, not SERVER_WISSEN_DIR: the bundler traces a
  // read by its literal path, and a variable one takes the whole project
  const dir = nodePath.join(process.cwd(), ".stadtwissen", site);
  const read = async <T>(file: string): Promise<T> =>
    JSON.parse(await readFile(nodePath.join(dir, file), "utf-8")) as T;
  try {
    const index = await read<StadtwissenIndex>(STADTWISSEN_FILE);
    // a city without counts or trams publishes none of these
    const optional = async <T>(file: string): Promise<T | undefined> =>
      existsSync(nodePath.join(process.cwd(), ".stadtwissen", site, file))
        ? await read<T>(file)
        : undefined;
    const files = trafficFiles(index.tiles.map((t) => t.id));
    const [tiles, roads, trams, tramStops] = await Promise.all([
      Promise.all(index.tiles.map(async (t) => await read<WissenTile>(t.file))),
      Promise.all(files.roads.map(async (f) => await optional<TrafficFile>(f))),
      optional<TramTimetable>(files.trams),
      optional<TramStopsFile>(files.tramStops),
    ]);
    return {
      ...countingKnowledge(index, tiles),
      traffic: trafficOf({
        roads: roads.filter((r) => r !== undefined),
        site,
        tramStops,
        trams,
      }),
    };
  } catch {
    return null;
  }
}

/** The site's knowledge, or null where the build published none. */
export async function siteKnowledge(site: string): Promise<Knowledge | null> {
  let pending = loaded.get(site);
  if (!pending) {
    pending = load(site);
    loaded.set(site, pending);
    // a failed read is tried again by the next request
    void pending.then((k) => {
      if (!k) {
        loaded.delete(site);
      }
      return null;
    });
  }
  return await pending;
}
