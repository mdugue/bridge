import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import nodePath from "node:path";
import { SITES } from "../../sites";
import { directImports } from "../../scripts/bake-sources";
import { bakeFileProblems, parseBakeFile } from "./bake-file";
import type { BakeFile } from "./bake-file";
import type { FacadeMaterial } from "./building-tint";
import { FACADE_COLOURS_FILE, facadeColourSource } from "./facade-colours-file";
import { FACADES_FILE } from "./facades-file";
import type { WallMaterial } from "./city-mesh";
import type { FountainStyle, MonumentForm, MonumentKind } from "./features";
import { DOORS_FILE } from "./doors-file";
import { DORMERS_FILE } from "./dormers-file";
import { HORIZON_LEGEND_FILE } from "./horizon-legend-file";
import { KERBS_FILE } from "./kerbs-file";
import { MEASURED_ROOFS_FILE } from "./measured-roofs-file";
import { PASSAGES_FILE } from "./passages-file";
import { PLINTHS_FILE } from "./plinths-file";
import { SHOPFRONTS_FILE } from "./shopfronts-file";
import { SMALL_BUILDINGS_FILE } from "./small-buildings-file";
import { STAIRS_FILE } from "./stairs-file";
import { STRUCTURES_FILE } from "./structures-file";
import { TERRACES_FILE } from "./terraces-file";
import { WALLS_FILE } from "./walls-file";
import { WINDOWS_FILE } from "./windows-file";
import { LANDMARK_FACTS_FILE_SPEC } from "./landmark-facts-file";
import { landmarkFactsSource } from "./landmark-facts";
import { LANDMARKS_FILE } from "./landmarks-file";
import type {
  FOUNTAIN_STYLES,
  MONUMENT_FORMS,
  MONUMENT_KINDS,
} from "./monuments-file";
import { MONUMENTS_FILE } from "./monuments-file";
import { muralsSource } from "./murals";
import { MURALS_FILE_SPEC } from "./murals-file";
import type { FACADE_MATERIALS, WALL_MATERIALS } from "./osm-buildings-file";
import { OSM_BUILDINGS_FILE } from "./osm-buildings-file";
import { PROVENANCE_FILE_SPEC } from "./provenance-file";
import { ROOF_COLOURS_FILE } from "./roof-colours-file";
import type { Site } from "./site";
import {
  cityMeshSourceFiles,
  kerbSourceFile,
  siteDataDir,
  sideFileSource,
  stairSourceFile,
  terraceSourceFile,
  tileArtifacts,
  tileIds,
  wallSourceFile,
} from "./tile";
import { TRAM_STOPS_FILE_SPEC } from "./tram-stops-file";
import { tramStopsSource, tramTimetableSource } from "./tram-timetable";
import type { TramDayKind } from "./tram-timetable";
import type { TRAM_DAY_KINDS } from "./tram-timetable-file";
import { TRAMS_FILE } from "./tram-timetable-file";

// Every committed file a bake hands over to TypeScript, parsed by its one
// schema (ADR 0059): a key the bake renames, a number it turns into a
// string, a member it drops fails here, not as a silently poorer layer.
const ROOT = nodePath.join(import.meta.dir, "..", "..");
const sites: Site[] = Object.values(SITES);

/** The committed files `pathOf` names, per tile or per site. */
const perTile = (pathOf: (site: Site, tile: string) => string) =>
  sites.flatMap((site) =>
    tileIds(site)
      .map((tile) => pathOf(site, tile))
      .filter((p) => existsSync(nodePath.join(ROOT, p)))
  );
const perSite = (pathOf: (dataDir: string) => string) =>
  sites
    .map((site) => pathOf(siteDataDir(site)))
    .filter((p) => existsSync(nodePath.join(ROOT, p)));

const SPECS: [BakeFile, string[]][] = [
  [LANDMARK_FACTS_FILE_SPEC, perSite(landmarkFactsSource)],
  [LANDMARKS_FILE, perTile((s, t) => cityMeshSourceFiles(s, t).landmarks)],
  [OSM_BUILDINGS_FILE, perTile((s, t) => cityMeshSourceFiles(s, t).osmBuild)],
  [
    MONUMENTS_FILE,
    perTile((s, t) => sideFileSource(s, tileArtifacts(t).monuments.file)),
  ],
  [MURALS_FILE_SPEC, perSite(muralsSource)],
  [PROVENANCE_FILE_SPEC, perSite((dir) => `${dir}/provenance.json`)],
  [TRAMS_FILE, perSite(tramTimetableSource)],
  [TRAM_STOPS_FILE_SPEC, perSite(tramStopsSource)],
  [ROOF_COLOURS_FILE, perTile((s, t) => cityMeshSourceFiles(s, t).roofColor)],
  [
    HORIZON_LEGEND_FILE,
    perTile((s, t) => sideFileSource(s, `horizon_${t}.json`)),
  ],
  [
    FACADES_FILE,
    perTile((s, t) => sideFileSource(s, tileArtifacts(t).facades.file)),
  ],
  [FACADE_COLOURS_FILE, perTile(facadeColourSource)],
];

/** The city mesh's and the terrain's tile sources, by their path in `src`. */
const citySource = (
  member: keyof ReturnType<typeof cityMeshSourceFiles>
): string[] => perTile((s, t) => cityMeshSourceFiles(s, t)[member]);

SPECS.push(
  [DOORS_FILE, citySource("doors")],
  [DORMERS_FILE, citySource("dormers")],
  [MEASURED_ROOFS_FILE, citySource("measuredRoofs")],
  [PASSAGES_FILE, citySource("passages")],
  [PLINTHS_FILE, citySource("plinths")],
  [SHOPFRONTS_FILE, citySource("shopfronts")],
  [SMALL_BUILDINGS_FILE, citySource("smallBuild")],
  [STRUCTURES_FILE, citySource("structures")],
  [WINDOWS_FILE, citySource("windows")],
  [KERBS_FILE, perTile(kerbSourceFile)],
  [STAIRS_FILE, perTile(stairSourceFile)],
  [TERRACES_FILE, perTile(terraceSourceFile)],
  [WALLS_FILE, perTile(wallSourceFile)]
);

const cases = SPECS.flatMap(([spec, files]) =>
  files.map((file) => [file, spec] as const)
);

test("every spec finds Dresden's committed file", () => {
  for (const [spec, files] of SPECS) {
    expect([spec.file, files.some((f) => f.includes("/dresden/"))]).toEqual([
      spec.file,
      true,
    ]);
  }
});

test.each(cases)("%s matches its schema", (file, spec) => {
  const json: unknown = JSON.parse(
    readFileSync(nodePath.join(ROOT, file), "utf-8")
  );
  expect(bakeFileProblems(spec, json)).toEqual([]);
  // no transform, default or stripped key: what it accepts it returns
  expect(spec.schema.parse(json)).toEqual(json);
});

test("a file that does not match fails naming the file, the writer and the step", () => {
  const where = "data/dresden/dlm/landmarks_33412_5656_2_sn.json";
  const entry = { id: "Q1", links: "3", name: "x", objects: [], x: 0, y: 0 };
  const bad = { attribution: "", landmarks: [entry], extra: 1 };
  expect(() => parseBakeFile(LANDMARKS_FILE, bad, where)).toThrow(
    /landmarks_33412_5656_2_sn\.json does not match lib\/city\/landmarks-file\.ts \(written by pipeline\/bake\/landmarks\.py\):\n✖ Invalid input: expected number, received string\n {2}→ at landmarks\[0\]\.links\n✖ Unrecognized key: "extra"\nRe-bake it \(bun run bake dresden --step landmarks\)/u
  );
  // and a matching one comes back as itself, keys in its own order
  const good = { landmarks: [], attribution: "" };
  expect(Object.keys(parseBakeFile(LANDMARKS_FILE, good, where))).toEqual([
    "landmarks",
    "attribution",
  ]);
});

/** Whether two unions hold the same members (each is assignable to the
 *  other, unwrapped so neither distributes). */
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Member<L extends readonly string[]> = L[number];

test("each schema's list is the viewer's union, member for member", () => {
  const equal: [
    Equal<Member<typeof WALL_MATERIALS>, WallMaterial>,
    Equal<Member<typeof FACADE_MATERIALS>, FacadeMaterial>,
    Equal<Member<typeof MONUMENT_KINDS>, MonumentKind>,
    Equal<Member<typeof MONUMENT_FORMS>, MonumentForm>,
    Equal<Member<typeof FOUNTAIN_STYLES>, FountainStyle>,
    Equal<Member<typeof TRAM_DAY_KINDS>, TramDayKind>,
  ] = [true, true, true, true, true, true];
  expect(equal.every(Boolean)).toBe(true);
});

// zod is in no first-load chunk (ADR 0047): only the Frag-die-Stadt tools,
// the Prüfstand's verdict (its own chunk, behind `?pruefstand=1`) and the
// schema modules import it, and the viewer takes their types only.
const SCHEMA_MODULE = /^lib\/city\/(?:bake-file|[\w-]+-file)\.ts$/u;
const ZOD_IMPORTERS = new Set(["lib/city/ask-qa.ts", "lib/city/ask-tools.ts"]);

function sourcesUnder(dir: string): string[] {
  return readdirSync(nodePath.join(ROOT, dir), {
    recursive: true,
    withFileTypes: true,
  })
    .filter(
      (e) =>
        e.isFile() && /\.tsx?$/u.test(e.name) && !/\.test\.tsx?$/u.test(e.name)
    )
    .map((e) => nodePath.relative(ROOT, nodePath.join(e.parentPath, e.name)));
}

test("the viewer imports zod and the schema modules by type only", () => {
  const viewer = [
    ...sourcesUnder("app"),
    ...sourcesUnder("lib/city").filter(
      (p) => !p.includes("/", "lib/city/".length) && !SCHEMA_MODULE.test(p)
    ),
  ].filter((p) => !ZOD_IMPORTERS.has(p));
  const offending = viewer.flatMap((p) => {
    const text = readFileSync(nodePath.join(ROOT, p), "utf-8");
    const zod = /from ["']zod(?:\/[^"']*)?["']/u.test(text)
      ? [`${p}: zod`]
      : [];
    const schemas = directImports(p, ROOT)
      .filter((i) => SCHEMA_MODULE.test(i))
      .map((i) => `${p}: ${i}`);
    return [...zod, ...schemas];
  });
  expect(offending).toEqual([]);
});

/** The modules `entry` loads with itself: its static value imports,
 *  followed; an `import()` is a chunk of its own. */
function loadedWith(entry: string): string[] {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop();
    if (file === undefined || seen.has(file)) {
      continue;
    }
    seen.add(file);
    const lazy = new Set(
      new Bun.Transpiler({ loader: file.endsWith("x") ? "tsx" : "ts" })
        .scanImports(readFileSync(nodePath.join(ROOT, file), "utf-8"))
        .filter((i) => i.kind === "dynamic-import")
        .map((i) => i.path.split("/").at(-1))
    );
    queue.push(
      ...directImports(file, ROOT).filter(
        (i) =>
          /\.tsx?$/u.test(i) &&
          !lazy.has(nodePath.basename(i).replace(/\.tsx?$/u, ""))
      )
    );
  }
  return [...seen];
}

test("the viewer's first chunk loads no module that imports zod", () => {
  // a value import of a module that itself imports the tool schemas
  // would pass the check above and still ship zod to every visitor
  const loaded = loadedWith("app/_components/city-walk.tsx");
  expect(loaded.length).toBeGreaterThan(50);
  expect(loaded.filter((p) => ZOD_IMPORTERS.has(p))).toEqual([]);
  // nor the chunks of their own: the selection's stack (it brings
  // `motion`) and the voice's select
  expect(loaded).not.toContain("app/_components/pick-stack.tsx");
  expect(loaded).not.toContain("app/_components/voice-picker.tsx");
});
