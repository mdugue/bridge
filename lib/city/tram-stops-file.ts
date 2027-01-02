/**
 * `data/<site>/transit/tram-stops.json`: what the timetable's stops are
 * called and where its trips end, by the indices of `trams.json`
 * (tram-timetable-file.ts). Written with it by pipeline/bake/transit.py
 * `run_site`; published by scripts/prepare-data.ts and read by the chat's
 * server alone (lib/city/ask-traffic.ts) — the viewer runs the cars
 * without a name and never loads it. The one schema of the file (ADR
 * 0059).
 */
import { z } from "zod";
import type { BakeFile } from "./bake-file";

const index = z.int().nonnegative();

const tramStops = z.strictObject({
  attribution: z.string(),
  /** per pattern of the timetable, the stop at each of its `at` */
  patterns: z.array(z.array(index)),
  /** the stops' names as the feed writes them, sorted */
  stops: z.array(z.string()),
  /** per profile of the timetable, the stop its trips end at: the whole
   *  trip's last, on the site or beyond it */
  towards: z.array(index),
});

export type TramStopsFile = z.infer<typeof tramStops>;

export const TRAM_STOPS_FILE_SPEC: BakeFile<typeof tramStops> = {
  file: "lib/city/tram-stops-file.ts",
  schema: tramStops,
  step: "transit",
  writer: "pipeline/bake/transit.py",
};
