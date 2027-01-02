/**
 * The published files *Frag die Stadt*'s traffic tool (ask-traffic.ts)
 * reads for a site, by their names before hashing: what
 * scripts/prepare-sites.ts copies for the server. Apart from the tool, so
 * that the copying does not load the chat's. No THREE, no DOM.
 */
import { tileArtifacts } from "./tile";
import { TRAM_STOPS_FILE, TRAM_TIMETABLE_FILE } from "./tram-timetable";

export function trafficFiles(tiles: readonly string[]): {
  roads: string[];
  tramStops: string;
  trams: string;
} {
  return {
    roads: tiles.map((t) => tileArtifacts(t).traffic.file),
    tramStops: TRAM_STOPS_FILE,
    trams: TRAM_TIMETABLE_FILE,
  };
}
