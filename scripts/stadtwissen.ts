/**
 * `bun scripts/stadtwissen.ts <site> <command> …`: the Stadtwissen
 * (lib/city/stadtwissen.ts) from the command line — for a walk's author and
 * for agents in the workshop. Reads what `bun dev`/`bun run build` published
 * under `public/data/<site>/`.
 *
 *   such <words…>         landmarks, monuments and buildings by name or address
 *   nah <x> <y> [radius]  what stands within radius m (default 80) of a point
 *   wahrzeichen [words…]  the landmarks with Wikidata's facts, most notable first
 *   quellen               who publishes the facts, under which licence
 *   zaehle <was> [x y r] [-- filter]       count (baeume, gebaeude, …) round a
 *                                          point, or in the whole model
 *   rang <was> <nach> [x y r] [-- filter]  the first places by hoehe, alter
 *                                          or laenge
 *   verkehr <kfz|strassenbahn> [x y r] [YYYY-MM-DDTHH:MM] [-- name]
 *                                          the busiest counted streets, or
 *                                          the trams by timetable
 *   miss <name> <name>                     distance and heights between two
 *                                          places the twin knows
 *
 * The last four answer as Frag die Stadt's tools do (lib/city/ask-measure.ts,
 * lib/city/ask-traffic.ts).
 */
import {
  countIn,
  countingKnowledge,
  measure,
  rankIn,
} from "../lib/city/ask-measure";
import type { CountArea } from "../lib/city/ask-measure";
import {
  COUNT_KINDS,
  COUNT_RADIUS,
  RANK_MEASURES,
  RANK_SHOWN,
  TRAFFIC_KINDS,
} from "../lib/city/ask-tools";
import type { CountKind, RankMeasure } from "../lib/city/ask-tools";
import { trafficIn } from "../lib/city/ask-traffic";
import { cityStamp, wallClock } from "../lib/city/city-clock";
import {
  matchesQuery,
  nearby,
  WIKIDATA_PROPERTIES,
  wikipediaUrl,
} from "../lib/city/stadtwissen";
import type {
  WikidataProperty,
  WissenBuilding,
  WissenLandmark,
  WissenMonument,
} from "../lib/city/stadtwissen";
import { siteFromArgs } from "../sites";
import { loadStadtwissen } from "./stadtwissen-files";

const { site, rest } = siteFromArgs(process.argv.slice(2));
const { index, tiles, traffic } = loadStadtwissen(site.id);
const buildings = (): WissenBuilding[] => tiles().flatMap((t) => t.buildings);
const monuments = (): WissenMonument[] => tiles().flatMap((t) => t.monuments);
const monument = (m: WissenMonument & { d?: number }) =>
  `${m.d === undefined ? "" : `${Math.round(m.d)} m  `}${m.name} · ${m.kind}${m.material ? `, ${m.material}` : ""} · (${m.x}, ${m.y})${m.wd ? ` · ${m.wd}` : ""}${m.materialWd ? ` · Material ${m.materialWd}` : ""} · ${m.id}`;

const out = (line: string) => process.stdout.write(`${line}\n`);

function building(b: WissenBuilding & { d?: number }): string {
  const what = [
    b.use,
    b.roof,
    b.h ? `${b.h} m` : "",
    b.levels ? `${b.levels} Geschosse` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const flags = [b.heritage ? "Denkmal" : "", b.shop ? "Laden" : "", b.wd ?? ""]
    .filter(Boolean)
    .join(" ");
  const d = b.d === undefined ? "" : `${Math.round(b.d)} m  `;
  return `${d}${b.name ?? "—"} · ${b.addr ?? ""} · (${b.x}, ${b.y}, z ${b.z}) · ${what}${flags ? ` · ${flags}` : ""} · ${b.id}`;
}

function landmark(lm: WissenLandmark & { d?: number }): string[] {
  const d = lm.d === undefined ? "" : `${Math.round(lm.d)} m  `;
  const lines = [
    `${d}${lm.name} (${lm.id}) · (${lm.x}, ${lm.y}, z ${lm.z ?? "?"}) · ${lm.h} m · ${lm.links} Artikel`,
  ];
  const f = lm.facts;
  if (f?.description) {
    lines.push(`    ${f.description}`);
  }
  for (const [p, values] of Object.entries(f?.claims ?? {})) {
    const label = WIKIDATA_PROPERTIES[p as WikidataProperty];
    lines.push(`    ${label}: ${(values ?? []).map((v) => v.v).join("; ")}`);
  }
  if (f?.wiki) {
    lines.push(`    ${wikipediaUrl(f.wiki)}`);
  }
  return lines;
}

/** The area and filter of a count's arguments: `x y r`, then `-- words`. */
function countArgs(words: readonly string[]): {
  area: CountArea;
  filter?: string;
} {
  const cut = words.indexOf("--");
  const head = cut === -1 ? words : words.slice(0, cut);
  const filter = cut === -1 ? undefined : words.slice(cut + 1).join(" ");
  const [x, y, r = COUNT_RADIUS] = head.map(Number);
  if (head.some((w) => !Number.isFinite(Number(w))) || head.length === 1) {
    throw new Error("Mitte als x y [r] in Metern; ein Filter nach --");
  }
  return {
    area: head.length >= 2 ? { x, y, r } : null,
    ...(filter ? { filter } : {}),
  };
}

const knowledge = () => countingKnowledge(index, tiles());
const kindOf = (w: string | undefined): CountKind => {
  const kind = COUNT_KINDS.find((k) => k === w);
  if (!kind) {
    throw new Error(`was: ${COUNT_KINDS.join(" | ")}`);
  }
  return kind;
};
const json = (v: unknown) => out(JSON.stringify(v, null, 2));

const [command, ...args] = rest;
switch (command) {
  case "zaehle": {
    const [was, ...more] = args;
    json(countIn(knowledge(), { kind: kindOf(was), ...countArgs(more) }));
    break;
  }
  case "rang": {
    const [was, nach, ...more] = args;
    const by = RANK_MEASURES.find((m): m is RankMeasure => m === nach);
    if (!by) {
      throw new Error(`nach: ${RANK_MEASURES.join(" | ")}`);
    }
    json(
      rankIn(knowledge(), {
        kind: kindOf(was),
        measure: by,
        count: 10,
        ...countArgs(more),
      })
    );
    break;
  }
  case "verkehr": {
    // verkehr <kfz|strassenbahn> [x y r] [YYYY-MM-DDTHH:MM] [-- name]
    const [was, ...more] = args;
    const kind = TRAFFIC_KINDS.find((k) => k === was);
    if (!kind) {
      throw new Error(`was: ${TRAFFIC_KINDS.join(" | ")}`);
    }
    const cut = more.indexOf("--");
    const stamp = more.slice(0, cut === -1 ? undefined : cut).find(wallClock);
    const { area, filter } = countArgs(more.filter((w) => w !== stamp));
    const today = new Date();
    json(
      trafficIn(
        { ...knowledge(), traffic: traffic() },
        {
          kind,
          area,
          at: wallClock(stamp ?? cityStamp(today)) ?? today,
          count: RANK_SHOWN,
          name: filter,
          today,
        }
      )
    );
    break;
  }
  case "miss": {
    const [from, to] = args;
    json(measure(knowledge(), { name: from }, { name: to ?? "" }, null));
    break;
  }
  case "such": {
    const q = args.join(" ");
    for (const line of index.landmarks
      .filter((lm) => matchesQuery(lm, q))
      .flatMap(landmark)) {
      out(line);
    }
    for (const mon of monuments().filter((m) => matchesQuery(m, q))) {
      out(monument(mon));
    }
    for (const bld of buildings()
      .filter((b) => matchesQuery(b, q))
      .slice(0, 40)) {
      out(building(bld));
    }
    break;
  }
  case "nah": {
    const [x, y, r = 80] = args.map(Number);
    // a point that is no number finds nothing: "nothing near" would mislead
    if (args.length < 2 || ![x, y, r].every(Number.isFinite)) {
      throw new Error("nah <x> <y> [Radius] in Metern");
    }
    for (const line of nearby(index.landmarks, x, y, r * 3).flatMap(landmark)) {
      out(line);
    }
    for (const mon of nearby(monuments(), x, y, r)) {
      out(monument(mon));
    }
    for (const bld of nearby(
      buildings().filter((b) => b.name !== undefined || b.wd !== undefined),
      x,
      y,
      r
    )) {
      out(building(bld));
    }
    break;
  }
  case "wahrzeichen": {
    const q = args.join(" ");
    for (const line of index.landmarks
      .filter((lm) => !q || matchesQuery(lm, q))
      .flatMap(landmark)) {
      out(line);
    }
    break;
  }
  case "quellen": {
    for (const [key, s] of Object.entries(index.sources)) {
      out(
        `${key}: ${s?.label} · ${s?.licence} · ${s?.credit}${s?.stand ? ` · Stand ${s.stand}` : ""}`
      );
    }
    break;
  }
  default: {
    out(
      "such <Wörter> | nah <x> <y> [Radius] | wahrzeichen [Wörter] | quellen | zaehle <was> [x y r] [-- Filter] | rang <was> <nach> [x y r] [-- Filter] | verkehr <kfz|strassenbahn> [x y r] [JJJJ-MM-TTThh:mm] [-- Name] | miss <Name> <Name>"
    );
  }
}
