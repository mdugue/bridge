import { SHADOW_RINGS } from "../lib/city/shadow-rings";
import { Document, WebIO } from "@gltf-transform/core";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";
import { fromArrayBuffer } from "geotiff";
import proj4 from "proj4";
import { NORM_BODIES } from "../lib/city/design-norm";
import type { NormBody } from "../lib/city/design-norm";
import type { LookValues } from "../lib/city/look-controls";
import { utmToLatLng } from "../lib/city/crs";
import { readFootprints, unpackedFootprints } from "../lib/city/footprint-pack";
import { EYE_HEIGHT } from "../lib/city/pose";
import {
  parseSnapshot,
  snapshotFromSearch,
  snapshotHref,
} from "../lib/city/snapshot";
import { tfwToBounds } from "../lib/city/tfw";
import type { Inquiry } from "../lib/city/inquiry";
import type { WissenPlace } from "../lib/city/wissen-read";
import { normDocument } from "../scripts/design-norm-glb";
import { withFramesHeld } from "./held-frames";
import { SWIFTSHADER_WEBGPU } from "./swiftshader-webgpu";

/**
 * Inner waits scale with the machine. Without a GPU every frame is rendered in
 * software, so work that is instant on a developer box — a demolish re-parses
 * the whole tile, a drawer animates while the render loop competes for the main
 * thread — can take tens of seconds on a shared CI runner. The per-test budget
 * itself lives in playwright.config.ts.
 */
const slow = (ms: number) => (process.env.CI ? ms * 3 : ms);

/**
 * The viewer specs run the `lite` scene profile (see scene-profile.ts): the
 * primary tile alone and a 256² shadow rings. Under SwiftShader the full 2x2
 * block costs ~14 s to boot and ~4 s per clay frame; lite trades away the
 * scenic context — which nothing here asserts on — for a suite that finishes
 * in a couple of minutes instead of twenty.
 */
const SITE = "/dresden";
const LITE = `${SITE}?scene=lite`;

/**
 * Wide enough to stay above the menu's 768 px mobile breakpoint (below it
 * the menu becomes an off-canvas drawer and the minimap isn't
 * reachable), small enough that the post stack isn't rasterizing a megapixel
 * per frame on the CPU.
 */
const DESKTOP_VIEWPORT = { width: 800, height: 600 };

/**
 * The clay's budget (plan 094), which the "limits" test holds it to: the
 * inter-stage variables it could still pass before WebGPU refuses its
 * pipeline — of sixteen, `front_facing` takes one and the clay thirteen —
 * (Modell's parallel camera passes one fewer: its direction to the eye
 * is one for the whole view) — and the vertex buffers a building tile
 * draws from, of eight. A budget,
 * not a measurement to keep in step: a change that takes a variable or a
 * buffer edits the number here, and its PR says what took it. three's own
 * lighting and fog pass variables too, so a bump of three may take one.
 */
const CLAY_SPARE_VARIABLES = { parallel: 3, perspective: 2 } as const;
const CLAY_VERTEX_BUFFERS = 4;

/**
 * The whole-site spec's viewport. It needs no menu, and with several tiles
 * in view a SwiftShader frame is bound by its pixels: at 400×300 the site
 * reaches `ready` in about a third of the time it takes at 800×600 (54 s vs
 * 156 s on four cores), with the same tiles, buildings and trees loaded —
 * the frustum keeps its aspect, only the pixel count shrinks.
 */
const SITE_VIEWPORT = { width: 400, height: 300 };

// Software-rendered WebGPU so the smoke test also runs on headless CI boxes
// without a GPU (swiftshader-webgpu.ts).
test.use({ launchOptions: SWIFTSHADER_WEBGPU });

/** Page/console errors seen since the last `expectNoErrors`. */
interface ErrorLog {
  console: string[];
  page: string[];
}

/**
 * A design as a planner's export: a 40 × 30 m block, 20 m high (x east,
 * y up, z south), under a node at `at` — the Land's coordinates, NHN.
 */
async function designBlockGlb(
  at: [number, number, number],
  said: {
    height?: number;
    node?: string;
    scene?: string;
    extras?: Record<string, unknown>;
    copyright?: string;
  } = {}
) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const [x0, x1, y0, y1, z0, z1] = [-20, 20, 0, said.height ?? 20, -15, 15];
  const c = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y0, z1],
    [x0, y0, z1],
    [x0, y1, z0],
    [x1, y1, z0],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  const faces = [
    [4, 7, 6, 5],
    [0, 1, 2, 3],
    [3, 2, 6, 7],
    [1, 0, 4, 5],
    [2, 1, 5, 6],
    [0, 3, 7, 4],
  ];
  const positions = faces.flatMap(([a, b, d, e]) =>
    [a, b, d, a, d, e].flatMap((i) => c[i])
  );
  const accessor = doc
    .createAccessor()
    .setType("VEC3")
    .setArray(new Float32Array(positions))
    .setBuffer(buffer);
  const mesh = doc
    .createMesh("block")
    .addPrimitive(doc.createPrimitive().setAttribute("POSITION", accessor));
  const scene = doc.createScene(said.scene ?? "").addChild(
    doc
      .createNode(said.node ?? "block")
      .setTranslation(at)
      .setMesh(mesh)
  );
  if (said.extras) {
    scene.setExtras(said.extras);
  }
  if (said.copyright) {
    doc.getRoot().getAsset().copyright = said.copyright;
  }
  return await new WebIO().writeBinary(doc);
}

/** What the server answers a request of Frag die Stadt with the scripted
 *  model (ask-answer.ts, which says why it is a process of its own). */
function scriptedAnswer(request: Request) {
  return execFileSync("bun", ["e2e/ask-answer.ts"], {
    input: JSON.stringify({
      body: request.postDataJSON() as unknown,
      visitor: request.headers()["x-frag-ort"] ?? null,
    }),
    encoding: "utf-8",
  });
}

/** A test body of known size as a .glb at its place (UTM, m NHN), or about
 *  its own origin. */
async function normGlb(
  body: NormBody,
  at: { east: number; north: number; base: number } | null
) {
  return await new WebIO().writeBinary(
    normDocument(body, at ? [at.east, at.base, -at.north] : undefined)
  );
}

/**
 * The same block as an IFC4 export in millimetres: drawn about its own
 * origin, put at `east`/`north`/`height` (metres, its map unit) by its
 * IfcMapConversion.
 */
function designBlockIfc(east: number, north: number, height: number) {
  const lines = [
    "IFCCARTESIANPOINT((0.,0.,0.))",
    "IFCDIRECTION((0.,0.,1.))",
    "IFCDIRECTION((1.,0.,0.))",
    "IFCAXIS2PLACEMENT3D(#1,#2,#3)",
    "IFCDIRECTION((0.,1.))",
    "IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,#5)",
    "IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#6,$,.MODEL_VIEW.,$)",
    "IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)",
    "IFCUNITASSIGNMENT((#8))",
    "IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'Test',$,$,$,$,(#6),#9)",
    "IFCPROJECTEDCRS('EPSG:25833',$,$,$,$,$,#25)",
    `IFCMAPCONVERSION(#6,#11,${east}.,${north}.,${height}.,1.,0.,1.)`,
    "IFCLOCALPLACEMENT($,#4)",
    "IFCSITE('1YvctVUKr0kugbFTf53O9L',$,'Site',$,$,#13,$,$,.ELEMENT.,$,$,$,$,$)",
    "IFCRELAGGREGATES('2YvctVUKr0kugbFTf53O9L',$,$,$,#10,(#14))",
    "IFCCARTESIANPOINT((0.,0.))",
    "IFCAXIS2PLACEMENT2D(#16,$)",
    "IFCRECTANGLEPROFILEDEF(.AREA.,$,#17,40000.,30000.)",
    "IFCEXTRUDEDAREASOLID(#18,#4,#2,20000.)",
    "IFCSHAPEREPRESENTATION(#7,'Body','SweptSolid',(#19))",
    "IFCPRODUCTDEFINITIONSHAPE($,$,(#20))",
    "IFCLOCALPLACEMENT(#13,#4)",
    "IFCBUILDINGELEMENTPROXY('3YvctVUKr0kugbFTf53O9L',$,'Block',$,$,#22,#21,$,$)",
    "IFCRELCONTAINEDINSPATIALSTRUCTURE('5YvctVUKr0kugbFTf53O9L',$,$,$,(#23),#14)",
    // the map's unit: without it the eastings would be the project's mm
    "IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)",
  ];
  return [
    "ISO-10303-21;",
    "HEADER;",
    "FILE_DESCRIPTION((''),'2;1');",
    "FILE_NAME('block.ifc','2026-10-29T00:00:00',(''),(''),'','','');",
    "FILE_SCHEMA(('IFC4'));",
    "ENDSEC;",
    "DATA;",
    ...lines.map((line, i) => `#${i + 1}=${line};`),
    "ENDSEC;",
    "END-ISO-10303-21;",
    "",
  ].join("\n");
}

/** The block as OBJ: metres, Y up, about its own origin, no place. */
function designBlockObj() {
  const v = [
    [-20, 0, -15],
    [20, 0, -15],
    [20, 0, 15],
    [-20, 0, 15],
    [-20, 20, -15],
    [20, 20, -15],
    [20, 20, 15],
    [-20, 20, 15],
  ];
  const faces = [
    [5, 8, 7, 6],
    [1, 2, 3, 4],
    [4, 3, 7, 8],
    [2, 1, 5, 6],
    [3, 2, 6, 7],
    [1, 4, 8, 5],
  ];
  return [
    ...v.map((p) => `v ${p.join(" ")}`),
    ...faces.map((f) => `f ${f.join(" ")}`),
    "",
  ].join("\n");
}

/** The block as OBJ in a textured material of its MTL (`block.mtl`,
 *  `map_Kd block.png`). */
function designBlockObjTextured() {
  const faces = designBlockObj()
    .split("\n")
    .filter((line) => line.startsWith("f "))
    .map((line) => {
      const [a, b, c, d] = line.slice(2).split(" ");
      return `f ${a}/1 ${b}/2 ${c}/3 ${d}/4`;
    });
  const obj = [
    "mtllib block.mtl",
    ...designBlockObj()
      .split("\n")
      .filter((line) => line.startsWith("v ")),
    "vt 0 0",
    "vt 1 0",
    "vt 1 1",
    "vt 0 1",
    "usemtl putz",
    ...faces,
    "",
  ].join("\n");
  const mtl = ["newmtl putz", "Kd 1 1 1", "map_Kd block.png", ""].join("\n");
  return { obj, mtl };
}

/**
 * The block as a Rhino .3dm in millimetres, Z up, its earth anchor at
 * (`east`, `north`) in EPSG:25833 and `height` m; with `dot`, a TextDot
 * beside it, which three's loader would draw through a `<canvas>`.
 */
async function designBlock3dm(
  east: number,
  north: number,
  height: number,
  dot = false
) {
  const { default: rhino3dm } = await import("rhino3dm");
  const rhino = await rhino3dm();
  const doc = new rhino.File3dm();
  doc.settings.modelUnitSystem = rhino.UnitSystem.Millimeters;
  // (rhino3dm 9: the anchor is the file's, its points { X, Y, Z })
  const anchor = doc.earthAnchorPoint;
  const ll = utmToLatLng(25_833, east, north);
  anchor.earthBasepointLatitude = ll?.lat ?? 0;
  anchor.earthBasepointLongitude = ll?.lng ?? 0;
  anchor.earthBasepointElevation = height;
  anchor.modelBasePoint = { X: 0, Y: 0, Z: 0 };
  anchor.modelNorth = { X: 0, Y: 1, Z: 0 };
  anchor.modelEast = { X: 1, Y: 0, Z: 0 };
  doc.earthAnchorPoint = anchor;
  const c = [
    [-20_000, -15_000, 0],
    [20_000, -15_000, 0],
    [20_000, 15_000, 0],
    [-20_000, 15_000, 0],
    [-20_000, -15_000, 20_000],
    [20_000, -15_000, 20_000],
    [20_000, 15_000, 20_000],
    [-20_000, 15_000, 20_000],
  ];
  const quads = [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ];
  // (createFromThreejsBuffers, rotated, takes three's Y-up to Rhino's Z-up)
  const array = quads.flatMap((q) =>
    [q[0], q[1], q[2], q[0], q[2], q[3]].flatMap((i) => {
      const [x, y, z] = c[i];
      return [x, z, -y];
    })
  );
  const mesh = rhino.Mesh.createFromThreejsBuffers({ position: array }, true);
  if (!mesh) {
    throw new Error("rhino3dm made no mesh of the block");
  }
  doc.objects.add(mesh, new rhino.ObjectAttributes());
  if (dot) {
    doc.objects.addTextDot(
      "A",
      { X: 0, Y: 0, Z: 0 },
      new rhino.ObjectAttributes()
    );
  }
  return [...doc.toByteArray()];
}

/** A filled rectangle as a DXF hatch on `layer` (group-code pairs). */
const hatch = (layer: string, x0: number, y0: number, w: number, h: number) => [
  [0, "HATCH"],
  [8, layer],
  [91, 1],
  [92, 2],
  [72, 0],
  [73, 1],
  [93, 4],
  [10, x0],
  [20, y0],
  [10, x0 + w],
  [20, y0],
  [10, x0 + w],
  [20, y0 + h],
  [10, x0],
  [20, y0 + h],
  [97, 0],
];

/**
 * A landscape plan as DXF in the Land's coordinates (metres): a lawn
 * hatch of 60 × 40 m south-west of `at` with a paved square in it, and
 * two trees on a tree layer.
 */
function designPlanDxf([e, n]: [number, number]) {
  const groups: (string | number)[][] = [
    [0, "SECTION"],
    [2, "HEADER"],
    [9, "$INSUNITS"],
    [70, 6],
    [0, "ENDSEC"],
    [0, "SECTION"],
    [2, "ENTITIES"],
    ...hatch("L-RASEN", e - 60, n - 40, 60, 40),
    ...hatch("L-PFLASTER", e - 40, n - 30, 15, 15),
  ];
  for (const [x, y] of [
    [e - 50, n - 10],
    [e - 10, n - 30],
  ]) {
    groups.push([0, "CIRCLE"], [8, "BAUM NEU"], [10, x], [20, y], [40, 3]);
  }
  groups.push([0, "ENDSEC"], [0, "EOF"]);
  return `${groups.flatMap(([c, v]) => [String(c), String(v)]).join("\n")}\n`;
}

/** The same lawn as a GeoPackage (one polygon layer, EPSG:25833). */
async function designPlanGpkg([e, n]: [number, number]) {
  const { default: initSqlJs } = await import("sql.js");
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT, srs_id INTEGER PRIMARY KEY,
    organization TEXT, organization_coordsys_id INTEGER, definition TEXT);
    INSERT INTO gpkg_spatial_ref_sys VALUES ('ETRS89 / UTM 33N', 25833, 'EPSG', 25833, '');
    CREATE TABLE gpkg_contents (table_name TEXT PRIMARY KEY, data_type TEXT, srs_id INTEGER);
    INSERT INTO gpkg_contents VALUES ('flaechen', 'features', 25833);
    CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT,
      geometry_type_name TEXT, srs_id INTEGER, z INTEGER, m INTEGER);
    INSERT INTO gpkg_geometry_columns VALUES ('flaechen', 'geom', 'POLYGON', 25833, 0, 0);
    CREATE TABLE flaechen (fid INTEGER PRIMARY KEY, geom BLOB, nutzung TEXT);`);
  const ring = [
    [e - 60, n - 40],
    [e, n - 40],
    [e, n],
    [e - 60, n],
    [e - 60, n - 40],
  ];
  const wkb = new DataView(
    new ArrayBuffer(8 + 1 + 4 + 4 + 4 + ring.length * 16)
  );
  for (const [i, b] of [0x47, 0x50, 0, 1].entries()) {
    wkb.setUint8(i, b);
  }
  wkb.setInt32(4, 25_833, true);
  wkb.setUint8(8, 1);
  wkb.setUint32(9, 3, true);
  wkb.setUint32(13, 1, true);
  wkb.setUint32(17, ring.length, true);
  for (const [i, [x, y]] of ring.entries()) {
    wkb.setFloat64(21 + i * 16, x, true);
    wkb.setFloat64(29 + i * 16, y, true);
  }
  db.run("INSERT INTO flaechen (geom, nutzung) VALUES (?, ?)", [
    new Uint8Array(wkb.buffer),
    "Rasen",
  ]);
  const bytes = db.export();
  db.close();
  return [...bytes];
}

/** Starts collecting page + console errors for the whole life of the page. */
function watchErrors(page: Page): ErrorLog {
  const log: ErrorLog = { page: [], console: [] };
  page.on("pageerror", (err) => log.page.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      log.console.push(msg.text());
    }
  });
  return log;
}

/**
 * Asserts nothing has errored and resets the log, so each test in a shared-page
 * describe is judged only on the errors it provoked itself.
 */
function expectNoErrors(log: ErrorLog): void {
  expect(log.page).toEqual([]);
  expect(log.console).toEqual([]);
  log.page.length = 0;
  log.console.length = 0;
}

/** Resolves once the viewer has rendered `count` more frames. */
async function waitForFrames(page: Page, count: number): Promise<void> {
  const start = await page.evaluate(() => window.__poc?.frames ?? 0);
  await page.waitForFunction(
    (target) => (window.__poc?.frames ?? 0) >= target,
    start + count,
    { timeout: slow(60_000) }
  );
}

/** Asks the test design's block by the Albertplatz (`designBlockGlb`,
 *  `designBlockIfc` at 412 300 / 5 657 420) from the air south of it. */
async function askDesignBlock(page: Page): Promise<Inquiry | null | undefined> {
  await page.evaluate(() => {
    const api = window.__poc?.handle;
    if (!api) {
      throw new Error("scene handle not published");
    }
    api.teleportTo(412_300, 5_657_420 - 90);
    const x = 412_300 - api.offset.cx;
    const z = -(5_657_420 - api.offset.cy);
    api.flyTo({ x, y: 140, z: z + 90 }, { x, y: 122, z });
  });
  await waitForFrames(page, 1);
  return await page.evaluate(
    async () => await window.__poc?.handle?.inquireAt()
  );
}

/**
 * Resolves a logical artifact name of the site to its content-hashed URL
 * through the manifest scripts/prepare-data.ts publishes (see
 * lib/city/tile.ts).
 */
async function dataUrl(page: Page, file: string): Promise<string> {
  const res = await page.request.get(`/data${SITE}/manifest.json`);
  const manifest = (await res.json()) as { files: Record<string, string> };
  return `/data${SITE}/${manifest.files[file] ?? file}`;
}

/** True when the browser gives a WebGPU adapter (render assertions need
 *  it). */
async function hasWebGpu(page: Page): Promise<boolean> {
  return await page.evaluate(
    async () => (await navigator.gpu?.requestAdapter()) != null
  );
}

/** Turns one pointer type's drag across the canvas into synthetic events. */
async function dragAcrossCanvas(
  page: Page,
  pointerType: "mouse" | "touch",
  y: number
): Promise<void> {
  await page.evaluate(
    ({ kind, clientY }) => {
      const canvas = document.querySelector("canvas[data-engine]");
      if (!canvas) {
        throw new Error("no scene canvas");
      }
      const fire = (type: string, x: number) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: kind === "touch" ? 42 : 7,
            pointerType: kind,
            isPrimary: true,
            button: 0,
            bubbles: true,
            clientX: x,
            clientY,
          })
        );
      fire("pointerdown", 200);
      for (let i = 1; i <= 5; i += 1) {
        fire("pointermove", 200 + i * 20);
      }
      fire("pointerup", 300);
    },
    { kind: pointerType, clientY: y }
  );
}

/** A file as the visitor picks it. */
const pickedFile = (name: string, bytes: Uint8Array) => ({
  name,
  mimeType: "",
  buffer: Buffer.from(bytes),
});

/**
 * Opens the menu if it is closed. It boots closed by design — the first
 * frame is meant to be unobstructed (ADR 0071) — so every spec that reads a
 * control inside it opens it first. Idempotent.
 */
async function openMenu(target: Page): Promise<void> {
  await turnMenu(target, true);
}

/** Closes it: in DESKTOP_VIEWPORT the open panel covers the picture's
 *  middle, so a spec that clicks there closes it first. Idempotent. */
async function closeMenu(target: Page): Promise<void> {
  await turnMenu(target, false);
}

async function turnMenu(target: Page, open: boolean): Promise<void> {
  const toggle = target.getByRole("button", { name: "Erkunden", exact: true });
  if ((await toggle.getAttribute("aria-pressed")) !== String(open)) {
    await toggle.click();
  }
}

test("a device set to dark gets dark pages", async ({ page }) => {
  const paper = async () =>
    await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto("/");
  const light = await paper();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(paper).not.toBe(light);
});

test("the start page leads to a city", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Every built city (every committed data/<site>/) is a card linking to
  // its route.
  const res = await page.request.get("/data/sites.json");
  expect(res.ok()).toBe(true);
  const index = (await res.json()) as { sites: { id: string }[] };
  expect(index.sites.map((s) => s.id)).toContain("dresden");
  for (const { id } of index.sites) {
    await expect(page.locator(`main a[href="/${id}"]`)).toHaveCount(1);
  }
  expect(errors.page).toEqual([]);
});

test("a city that is not built is a 404", async ({ page }) => {
  const res = await page.goto("/atlantis");
  expect(res?.status()).toBe(404);
});

test("city page serves the viewer shell", async ({ page }) => {
  // Deliberately the city's DEFAULT route (no ?scene=lite): this is the only
  // spec that proves the product URL serves a viewer at all. It never waits
  // for the scene to finish loading, so it costs the shell and nothing more.
  const errors = watchErrors(page);
  await page.goto(SITE);
  // Either the loading overlay or the booted canvas — never a blank page.
  await expect(
    page
      .getByText(
        /Bis zum ersten Bild|Gebäude werden geladen|Gelände wird geladen|Licht und Schatten werden berechnet/u
      )
      .or(page.locator("canvas[data-engine]"))
      .first()
  ).toBeVisible({ timeout: 60_000 });
  // Scoped to <main>: the app's own error Alert lives there, while the
  // Next.js dev overlay parks an empty alert region next to it (dev server
  // only — CI serves a production build).
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  expect(errors.page).toEqual([]);
});

/** Even-odd point-in-ring test. */
const inside = ([x, y]: number[], ring: [number, number][]) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      hit = !hit;
    }
  }
  return hit;
};

/**
 * Hovers the camera over a mid-sized single-polygon building of the spawn
 * tile and aims the crosshair down through its roof, then lets the pose
 * reach a rendered frame (the crosshair ray is cast against the scene graph
 * the render loop maintains).
 */
async function aimAtBuilding(page: Page): Promise<void> {
  // The spawn tile's minimap footprints (one list of polygons per object,
  // published next to its glTF): aim at a mid-sized single-polygon
  // building whose bounding-box centre lies inside it — a perimeter block's
  // centre is its courtyard, and the ray would hit the ground.
  const footprintsRes = await page.request.get(
    await dataUrl(page, "footprints_33412_5656_2_sn.fpr.gz")
  );
  const pack = readFootprints(gunzipSync(await footprintsRes.body()));
  expect(pack).not.toBeNull();
  const footprints = pack ? unpackedFootprints(pack) : [];
  const target = footprints
    .filter((polys) => polys.length === 1)
    .map(([ring]) => {
      const xs = ring.map((p) => p[0]);
      const ys = ring.map((p) => p[1]);
      const [x0, y0, x1, y1] = [
        Math.min(...xs),
        Math.min(...ys),
        Math.max(...xs),
        Math.max(...ys),
      ];
      return {
        ring,
        centre: [(x0 + x1) / 2, (y0 + y1) / 2],
        area: (x1 - x0) * (y1 - y0),
      };
    })
    .find((b) => b.area > 300 && b.area < 3000 && inside(b.centre, b.ring));
  expect(target).toBeDefined();
  const [centreX, centreY] = target?.centre ?? [0, 0];
  await page.evaluate(
    async ([easting, northing]) => {
      const api = window.__poc?.handle;
      if (!api) {
        throw new Error("scene handle not published");
      }
      // Stand on the ground there to learn its height, then hover above
      // (the scene answers in its own turn: sync reads the pose after it).
      api.teleportTo(easting, northing);
      await api.sync();
      const ground = api.getCameraState().pos.y - 1.7;
      // EPSG:25833 -> world: x = X - cx, z = -(Y - cy), y = elevation.
      const x = easting - api.offset.cx;
      const z = -(northing - api.offset.cy);
      // Approach at an angle (not straight down: a view direction parallel
      // to the camera's up vector makes lookAt degenerate) and aim the
      // crosshair a few metres above the ground inside the footprint —
      // through the roof.
      api.flyTo({ x, y: ground + 150, z: z + 80 }, { x, y: ground + 4, z });
    },
    [centreX, centreY]
  );
  // Let the new pose reach a rendered frame before picking. flyTo refreshes
  // the camera's own matrixWorld, but the crosshair ray is cast against the
  // scene graph the render loop maintains; demolishing in the same tick as
  // the fly has been seen to pick nothing on a loaded runner.
  await waitForFrames(page, 1);
  // The fly glides and brings other quarters near (ADR 0068). The renderer
  // asks for them in a frame after the glide ends, and the stats count
  // them a moment later (create-app.ts `scheduleStats`): a count read in
  // between missed them, and a demolish then did not bring it below the
  // count that came after. So the view has settled once the glide is over
  // and nothing streamed for `SETTLED_FRAMES` frames and `SETTLED_MS`,
  // each read after a `sync` (the mirror is a turn behind without, ADR
  // 0061). Then a pick finds the building — none answers while a building
  // layer on its ray has its index in the BVH worker (`nearestCityHit`),
  // and the quarter under the aim is the next it builds. The probe's
  // selection is taken back. (Polled from here: a page function's promise
  // would pass waitForFunction at once.)
  let quiet: { frame: number; at: number } | null = null;
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(async () => {
          const api = window.__poc?.handle;
          if (!api) {
            return null;
          }
          await api.sync();
          return {
            settled: !(api.viewMoving() || api.streamBusy()),
            frame: window.__poc?.frames ?? 0,
          };
        });
        if (!now?.settled) {
          quiet = null;
          return false;
        }
        quiet ??= { frame: now.frame, at: Date.now() };
        if (
          now.frame - quiet.frame < SETTLED_FRAMES ||
          Date.now() - quiet.at < SETTLED_MS
        ) {
          return false;
        }
        return await page.evaluate(async () => {
          const api = window.__poc?.handle;
          if (!api) {
            return false;
          }
          const found = await api.inquireAt();
          api.clearInquiry();
          return found?.kind === "building";
        });
      },
      { intervals: [500], timeout: slow(90_000) }
    )
    .toBe(true);
}

/** How long the stream must have stood still before the aim counts it as
 *  settled: frames (a traversal asks for what the view needs in one) and
 *  ms (the stats follow a change after 250 ms, create-app.ts). */
const SETTLED_FRAMES = 2;
const SETTLED_MS = 1000;

/**
 * WebGPU's per-pipeline limits, counted (plan 094): past eight vertex
 * buffers, sixteen attributes or sixteen inter-stage variables a pipeline
 * is invalid and its mesh draws nothing, with no error a spec would see.
 * Reads a row for every build the scene draws with under the camera that
 * shows (pipeline-budget.ts: three's own WGSL through its public debug
 * hook, the buffers off the geometry) and holds each to the device's
 * limits — and the clay to its budget.
 */
async function expectWithinLimits(
  target: Page,
  expected: {
    camera: "parallel" | "perspective";
    /** the clay's builds that must be among the rows */
    clay: string[];
    /** the fewest rows: a probe that walked next to nothing has counted
     *  nothing */
    builds: number;
  }
): Promise<void> {
  const budget = await target.evaluate(async () => {
    const handle = window.__poc?.handle;
    if (!handle) {
      throw new Error("handle not published");
    }
    return await handle.getPipelineBudget();
  });
  // the device was asked for no more than WebGPU's defaults
  expect(budget.limits).toEqual({
    maxInterStageShaderVariables: 16,
    maxVertexAttributes: 16,
    maxVertexBuffers: 8,
  });
  const row = (r: (typeof budget.rows)[number]) =>
    `${r.key} [${r.draw}: ${r.layout}]`;
  expect(budget.rows.length).toBeGreaterThanOrEqual(expected.builds);
  expect(budget.rows.every((r) => r.camera === expected.camera)).toBe(true);
  // every build was read, and every attribute its vertex stage names is
  // one the geometry has
  expect(budget.unread).toBe(0);
  expect(budget.rows.filter((r) => r.unmatched.length > 0).map(row)).toEqual(
    []
  );
  expect(
    budget.rows
      .filter((r) => r.breaches.length > 0)
      .map((r) => `${row(r)}: ${r.breaches.join(", ")}`)
  ).toEqual([]);
  const clay = budget.rows.filter((r) => r.key.split("|")[0] === "clay");
  expect(clay.map((r) => r.key)).toEqual(expect.arrayContaining(expected.clay));
  const spare = CLAY_SPARE_VARIABLES[expected.camera];
  for (const r of clay) {
    expect(`${row(r)}: ${r.spare.interStage} spare`).toBe(
      `${row(r)}: ${spare} spare`
    );
    expect(`${row(r)}: ${r.vertexBuffers} buffers`).toBe(
      `${row(r)}: ${CLAY_VERTEX_BUFFERS} buffers`
    );
  }
}

/** Resolves once every compile queued on the scene's renderer has run: a
 *  tile shows after its compile wait on SwiftShader, its compile later. */
async function compilesSettled(target: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        await target.evaluate(async () => {
          const info = await window.__poc?.handle?.getRenderInfo();
          return info?.compilesQueued ?? -1;
        }),
      { timeout: slow(120_000) }
    )
    .toBe(0);
}

/**
 * The desktop viewer every test in the two desktop groups below reads: one
 * booted page per group. Booting is the single largest fixed cost in this
 * suite (~14 s at the full profile on four cores, ~4.5 s lite) and none of
 * these tests needs a pristine scene — ordered so the mutating ones (demolish,
 * style switching) come after the assertions that read the freshly-loaded
 * state. `serial` makes that ordering a guarantee and stops a broken boot from
 * being reported five times over.
 *
 * Three groups, three boots: CI runs each on a runner of its own (ci.yml, the
 * e2e matrix, by the `@desktop-hud`, `@desktop-render` and `@desktop-look`
 * tags). SwiftShader leaves no room for a second page on the same cores, so
 * another runner is the only way to run them side by side, and one more boot
 * (~20 s on a runner) is cheaper than the minutes each group takes.
 */
let page: Page;
let errors: ErrorLog;
let gpu = false;

/** Boots the shared desktop page for the enclosing describe. */
function bootDesktopViewer(): void {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
    page = await context.newPage();
    errors = watchErrors(page);
    await page.goto(LITE);
    gpu = await hasWebGpu(page);
    // On CI the SwiftShader flags above must yield WebGPU; a silent skip
    // would let a Chromium/Playwright bump turn the whole suite green.
    if (process.env.CI) {
      expect(gpu).toBe(true);
    }
    if (!gpu) {
      return;
    }
    // Debug hook (dev/test builds only) is set after the first successful load.
    // Waited on first: in dev, React StrictMode briefly runs a second, aborted
    // viewer instance whose canvas would trip a strict locator during loading.
    await page.waitForFunction(() => window.__poc?.ready === true, undefined, {
      timeout: slow(120_000),
    });
  });

  test.beforeEach(() => {
    // Conditional runtime skip — render assertions are meaningless without WebGPU.
    test.skip(!gpu, "WebGPU is genuinely unavailable in this environment");
  });

  test.afterAll(async () => {
    // Errors logged after the last test's own check must not go unnoticed.
    if (gpu) {
      expectNoErrors(errors);
    }
    await page?.context().close();
  });
}

/** The loaded scene, and the HUD and camera controls that move through it. */
test.describe("desktop viewer", { tag: "@desktop-hud" }, () => {
  bootDesktopViewer();

  test("the renderer draws, with shadows, and every scene layer is built on the primary tile", async () => {
    // Renderer booted -> exactly one sized scene canvas (the minimap adds
    // 2D canvases of its own; three.js tags its canvas with data-engine).
    const canvas = page.locator("canvas[data-engine]");
    await expect(canvas).toBeVisible({ timeout: slow(60_000) });
    const box = await canvas.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(0);
    expect(box?.height ?? 0).toBeGreaterThan(0);
    const poc = await page.evaluate(() => ({
      firstFrame: window.__poc?.firstFrame,
      shadows: window.__poc?.stats?.shadowsEnabled,
      stats: window.__poc?.stats?.layerStats,
    }));
    // The first frame precedes "everything loaded"; both are set once ready.
    expect(poc.firstFrame).toBe(true);
    expect(poc.shadows).toBe(true);
    // Counts come from what each loader actually put in the scene graph, so a
    // renamed GeoJSON property, a 404 or a thrown builder — all of which the
    // loaders swallow into an empty group — fails here instead of passing.
    const { stats } = poc;
    expect(stats).toBeDefined();
    if (!stats) {
      return;
    }
    expect(stats.city.triangles).toBeGreaterThan(0);
    expect(stats.terrain.meshes).toBe(1); // lite = primary tile only
    expect(stats.water.meshes).toBeGreaterThanOrEqual(1);
    // 5 118 canopy points + 25 tree rows + 5 788 laser-scan trees + 6 121
    // cadastre trees on 33412_5656 (trunk + two crowns each)
    expect(stats.vegetation.instances).toBeGreaterThan(1000);
    // 116 OSM hedges, cut into ≤2.5 m pieces
    expect(stats.lowVegetation.instances).toBeGreaterThan(100);
    // 339 OSM lamps: posts + heads + decals are instanced
    expect(stats.lamps.instances).toBeGreaterThan(100);
    // 48 fountains, statues and stones (Albertplatz and around): plinths,
    // figures and jets are instanced
    expect(stats.monuments.instances).toBeGreaterThan(20);
    // ~1 300 OSM benches, bins, stands, bollards, post boxes and shelters
    expect(stats.furniture.instances).toBeGreaterThan(500);
    // 3 bridges, 1 ballast yard, 21 platforms (this tile has no rail lines)
    expect(stats.rail.triangles).toBeGreaterThan(0);
    // 51 OSM tram tracks (13.4 km), 16 masts and their wires
    expect(stats.tram.triangles).toBeGreaterThan(0);
    expect(stats.tram.instances).toBeGreaterThan(0);
    // 20 pontoons, a groyne and the ferry lines below the Terrasse
    expect(stats.riverside.triangles).toBeGreaterThan(0);
    // 292 wall lines
    expect(stats.walls.triangles).toBeGreaterThan(0);
    // 277 fence lines and 145 gates (114 on a fence, 31 on a wall), baked
    // with the fine terrain
    expect(stats.fences.triangles).toBeGreaterThan(0);
    // 140 OSM flights of steps, baked with the fine terrain
    expect(stats.stairs.triangles).toBeGreaterThan(0);
    // 213 kerb lines, baked with the fine terrain
    expect(stats.kerbs.triangles).toBeGreaterThan(0);
    // 30 sports grounds: 36 goals, posts and nets
    expect(stats.sport.triangles).toBeGreaterThan(0);
    expectNoErrors(errors);
  });

  test("minimap click glides the player there", async () => {
    // The map spans the loaded terrain, whatever the scene profile loaded, so
    // the assertion is about the MAPPING, not about a fixed tile block:
    // clicking a quarter in from the north-west corner must land the player a
    // quarter into the bounds from the north-west. (The px<->EPSG math itself
    // is unit-tested in lib/city/minimap.test.ts; this proves the click
    // handler is wired to it with the right bounds and pixel size.)
    const bounds = await page.evaluate(
      () => window.__poc?.handle?.terrainBounds
    );
    expect(bounds).toBeDefined();
    const [minX, minY, maxX, maxY] = bounds ?? [0, 0, 0, 0];
    const expectedX = minX + (maxX - minX) / 4;
    const expectedY = maxY - (maxY - minY) / 4;

    // The menu starts closed so the first frame is unobstructed; the
    // minimap lives in its Karte tab.
    await openMenu(page);
    const minimap = page.getByTestId("minimap");
    const minimapBox = await minimap.boundingBox();
    await minimap.click({
      position: {
        x: (minimapBox?.width ?? 0) / 4,
        y: (minimapBox?.height ?? 0) / 4,
      },
    });
    // The click glides there: where it lands is the glide's target (the
    // glide itself takes dozens of software-rendered frames).
    const pose = await page.evaluate(async () => {
      const handle = window.__poc?.handle;
      // the click reached the scene: its glide is in the mirror
      await handle?.sync();
      return handle?.getGlideTarget() ?? handle?.getPose();
    });
    // 50 m on a 2 km tile — loose enough for the rounding a click position
    // goes through, tight enough that a wrong quadrant or a flipped axis
    // (north-up vs canvas-down) fails.
    expect(Math.abs((pose?.epsgX ?? 0) - expectedX)).toBeLessThan(50);
    expect(Math.abs((pose?.epsgY ?? 0) - expectedY)).toBeLessThan(50);
    expectNoErrors(errors);
  });

  test("the walker stands at eye height over the DGM", async () => {
    // Open, level meadow on the spawn tile (the Canaletto view's Elbwiese):
    // no building, stair or deck lifts the camera here (ADR 0032), so its
    // height is the measured ground plus the eye.
    const at = { x: 412_060, y: 5_656_745 };
    const state = await page.evaluate(async ({ x, y }) => {
      const api = window.__poc?.handle;
      // On foot (the spawn view is aerial): the teleport then stands there.
      api?.setMovementMode("walk");
      api?.teleportTo(x, y);
      await api?.sync();
      return api?.getCameraState();
    }, at);
    expect(state?.mode).toBe("walk");
    const base = path.join(
      process.cwd(),
      "data/dresden/dgm/dgm1_33412_5656_2_sn_tiff/dgm1_33412_5656_2_sn"
    );
    const tif = readFileSync(`${base}.tif`);
    const tiff = await fromArrayBuffer(
      tif.buffer.slice(tif.byteOffset, tif.byteOffset + tif.byteLength)
    );
    const image = await tiff.getImage();
    const [w, h] = [image.getWidth(), image.getHeight()];
    const [minX, minY, maxX, maxY] = tfwToBounds(
      readFileSync(`${base}.tfw`, "utf-8"),
      w,
      h
    );
    const col = Math.floor(((at.x - minX) / (maxX - minX)) * w);
    const row = Math.floor(((maxY - at.y) / (maxY - minY)) * h);
    const [dgm] = (await image.readRasters({
      window: [col, row, col + 1, row + 1],
      samples: [0],
      interleave: true,
    })) as unknown as number[];
    expect(
      Math.abs((state?.pos.y ?? 0) - EYE_HEIGHT - (dgm ?? 0))
    ).toBeLessThan(0.5);
    expectNoErrors(errors);
  });

  test("locate me puts the player at the GPS fix, facing the compass", async () => {
    // A fix a little north-east of the site's centre, reprojected here so the
    // assertion is about the wiring, not a hard-coded coordinate.
    const bounds = await page.evaluate(
      () => window.__poc?.handle?.terrainBounds
    );
    const [minX, minY, maxX, maxY] = bounds ?? [0, 0, 0, 0];
    const target = {
      x: (minX + maxX) / 2 + 150,
      y: (minY + maxY) / 2 + 250,
    };
    const [longitude, latitude] = proj4(
      "+proj=utm +zone=33 +ellps=GRS80 +units=m +no_defs",
      "WGS84",
      [target.x, target.y]
    );
    await page.context().grantPermissions(["geolocation"]);
    await page.context().setGeolocation({ latitude, longitude, accuracy: 8 });
    await page.getByRole("button", { name: "Standort", exact: true }).waitFor();
    // No compass has reported yet, so live mode is not offered.
    await expect(
      page.getByRole("button", { name: "Live", exact: true })
    ).toHaveCount(0);
    // Click, then report a phone held upright with its camera to the east,
    // ten times a second like a real sensor — on the absolute stream
    // Chromium's compass arrives on.
    // The answer is a HUD line that clears after five seconds, while a
    // SwiftShader frame can hold the main thread for longer: a locator
    // polling between frames can miss it. Every line the HUD says is
    // recorded instead, and the assertion reads the record.
    await page.evaluate(() => {
      const w = window as unknown as {
        __compass?: number;
        __said?: string[];
        __saying?: MutationObserver;
      };
      const said: string[] = [];
      w.__said = said;
      w.__saying = new MutationObserver(() => {
        for (const line of document.querySelectorAll("output[aria-live]")) {
          const text = line.textContent ?? "";
          if (text && said.at(-1) !== text) {
            said.push(text);
          }
        }
      });
      w.__saying.observe(document.body, {
        characterData: true,
        childList: true,
        subtree: true,
      });
      [...document.querySelectorAll<HTMLButtonElement>("button")]
        .find((b) => b.textContent?.trim() === "Standort")
        ?.click();
      w.__compass = window.setInterval(() => {
        window.dispatchEvent(
          new DeviceOrientationEvent("deviceorientationabsolute", {
            alpha: 270,
            beta: 90,
            gamma: 0,
            absolute: true,
          })
        );
      }, 100);
    });
    await page.waitForFunction(
      () =>
        (window as unknown as { __said?: string[] }).__said?.some((text) =>
          text.startsWith("Du bist hier")
        ),
      undefined,
      { timeout: slow(45_000) }
    );
    const state = await page.evaluate(async () => {
      // the HUD said it once it asked: the scene's pose follows in its turn
      await window.__poc?.handle?.sync();
      return window.__poc?.handle?.getCameraState();
    });
    expect(state?.mode).toBe("walk");
    expect(Math.abs((state?.epsg.x ?? 0) - target.x)).toBeLessThan(1);
    expect(Math.abs((state?.epsg.y ?? 0) - target.y)).toBeLessThan(1);
    // East by the compass, ≈ 1° more on the UTM grid (meridian convergence).
    expect(Math.abs((state?.headingDeg ?? 0) - 91)).toBeLessThan(2);
    await page.evaluate(() => {
      const w = window as unknown as {
        __compass?: number;
        __saying?: MutationObserver;
      };
      window.clearInterval(w.__compass);
      w.__saying?.disconnect();
    });
    expectNoErrors(errors);
  });

  test("live mode: the view follows the compass, the camera the GPS", async () => {
    // A phone held facing south, tilted 10° up, reporting ten times a second.
    await page.evaluate(() => {
      const w = window as unknown as { __compass?: number };
      w.__compass = window.setInterval(() => {
        window.dispatchEvent(
          new DeviceOrientationEvent("deviceorientationabsolute", {
            alpha: 180,
            beta: 100,
            gamma: 0,
            absolute: true,
          })
        );
      }, 100);
    });
    const toggle = page.getByRole("button", { name: "Live", exact: true });
    await expect(toggle).toBeVisible({ timeout: slow(10_000) });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    // South by the compass is ≈ 181° on the grid; pitch +10°. The view eases
    // there a third of the way per frame, and SwiftShader draws about one
    // frame a second — so "well on its way", not "arrived" (camera-pose.test
    // pins the exact end point).
    await page.waitForFunction(
      () => {
        const s = window.__poc?.handle?.getCameraState();
        if (!s) {
          return false;
        }
        const heading = ((s.headingDeg % 360) + 360) % 360;
        return Math.abs(heading - 181) < 15 && s.pitchDeg > 3;
      },
      undefined,
      { timeout: slow(60_000) }
    );
    // The player walks 200 m south-west (a jump, so the camera lands there
    // at once rather than easing — see camera-pose's FOLLOW_SNAP_M).
    const before = await page.evaluate(() =>
      window.__poc?.handle?.getCameraState()
    );
    const target = {
      x: (before?.epsg.x ?? 0) - 120,
      y: (before?.epsg.y ?? 0) - 160,
    };
    const [longitude, latitude] = proj4(
      "+proj=utm +zone=33 +ellps=GRS80 +units=m +no_defs",
      "WGS84",
      [target.x, target.y]
    );
    await page.context().setGeolocation({ latitude, longitude, accuracy: 6 });
    await page.waitForFunction(
      ({ x, y }) => {
        const s = window.__poc?.handle?.getCameraState();
        return (
          s !== undefined &&
          Math.abs(s.epsg.x - x) < 1 &&
          Math.abs(s.epsg.y - y) < 1
        );
      },
      target,
      { timeout: slow(20_000) }
    );
    await page.evaluate(() => {
      const w = window as unknown as { __compass?: number };
      window.clearInterval(w.__compass);
    });
    await withFramesHeld(page, async () => {
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-pressed", "false");
    });
    expectNoErrors(errors);
  });

  test("the menu's tabs reach every group of controls", async () => {
    // Karte holds the map and the places, Darstellung the sun, the
    // picture style, the layers and the fog, Mehr what one takes along, the
    // tools and the counters; what is rarely needed is folded.
    await withFramesHeld(page, async () => {
      await openMenu(page);
      const places = page.getByRole("region", { name: "Orte" });
      await expect(places).toBeVisible({ timeout: slow(30_000) });
      // Vantages and landmarks are one list: the first few, the rest on
      // demand, and a search over every name (the folded landmarks too).
      const rows = places.locator("[data-place]");
      await expect(rows).toHaveCount(6);
      const search = places.getByRole("searchbox", {
        name: "Orte durchsuchen",
      });
      await search.fill("semper");
      await expect(rows).toHaveCount(1);
      await expect(places.locator('[data-place="zwinger"]')).toBeVisible();
      await search.fill("");
      await expect(rows).toHaveCount(6);
      await places.getByRole("button", { name: /^Alle \d+ Orte/u }).click();
      await expect(rows).not.toHaveCount(6);
      await places.getByRole("button", { name: "Weniger zeigen" }).click();
      await expect(rows).toHaveCount(6);

      await page.getByRole("tab", { name: "Darstellung" }).click();
      await expect(
        page.getByRole("region", { name: "Sonne und Zeit" })
      ).toBeVisible();
      // The look is fixed: only the fog's slider is left, folded away.
      const fog = page.locator("#atmosphere");
      await expect(fog).toBeHidden();
      await page.getByRole("button", { name: /^Feinheiten/u }).click();
      await expect(fog).toBeVisible();
      // The page opens on the summer day; *Jetzt* sets today, and
      // *Sommertag* the summer day again.
      const sunDate = page.locator("#sun-date");
      await expect(sunDate).toContainText("18. Juli");
      await page.locator("#sun-now").click();
      const today = new Intl.DateTimeFormat("de-DE", {
        day: "numeric",
        month: "long",
      }).format(new Date());
      await expect(sunDate).toContainText(today);
      await page.locator("#sun-default").click();
      await expect(sunDate).toContainText("18. Juli");
      // A style that draws in its own light rests the date and time, and
      // says why; leaving it brings them back.
      await page.evaluate(() => window.__poc?.look?.set({ style: "figure" }));
      await expect(page.getByTestId("own-light")).toBeVisible();
      await expect(page.locator("#sun-date")).toBeDisabled();
      await expect(page.locator("#sun-now")).toBeDisabled();
      await page.evaluate(() => window.__poc?.look?.set({ style: "pastel" }));
      await expect(page.getByTestId("own-light")).toHaveCount(0);
      await expect(page.locator("#sun-date")).toBeEnabled();

      await page.getByRole("tab", { name: "Mehr" }).click();
      await page
        .getByRole("button", { name: /^Qualität und Statistik/u })
        .click();
      await expect(
        page.getByRole("region", { name: "Statistik" })
      ).toBeVisible();
      // The device's safety level, in words: nothing ever ran out here.
      const quality = page.getByRole("region", { name: "Qualität" });
      await expect(
        quality.getByText("Volle Qualität", { exact: true })
      ).toBeVisible();
      await expect(
        quality.getByRole("button", { name: "Volle Qualität" })
      ).toHaveCount(0);
    });
    expectNoErrors(errors);
  });

  test("a drag moves the city from the air and turns the view on foot", async () => {
    // ADR 0071: what is grabbed stays under the pointer. In the air that is
    // the city, on foot the view (no pointer lock: immersive mode is
    // opt-in).
    const poseAfter = async (mode: "fly" | "walk") =>
      await page.evaluate(async (to) => {
        const h = window.__poc?.handle;
        const now = h?.getCameraState();
        if (h && now && to === "fly") {
          h.applyCameraState({
            ...now,
            mode: "fly",
            pos: { ...now.pos, y: now.pos.y + 120 },
            pitchDeg: -40,
          });
        }
        if (to === "walk") {
          h?.setMovementMode("walk");
          // the landing's glide would turn the view too
          h?.stopGlide();
        }
        await h?.sync();
        return h?.getPose();
      }, mode);
    const above = await poseAfter("fly");
    await dragAcrossCanvas(page, "mouse", 300);
    const moved = await page.evaluate(async () => {
      await window.__poc?.handle?.sync();
      return window.__poc?.handle?.getPose();
    });
    expect(
      Math.hypot(
        (moved?.epsgX ?? 0) - (above?.epsgX ?? 0),
        (moved?.epsgY ?? 0) - (above?.epsgY ?? 0)
      )
    ).toBeGreaterThan(5);
    expect(moved?.heading).toBeCloseTo(above?.heading ?? Number.NaN, 3);

    const standing = await poseAfter("walk");
    const headingBefore = standing?.heading ?? 0;
    await dragAcrossCanvas(page, "mouse", 300);
    const headingAfter = await page.evaluate(async () => {
      // the drag's turns reached the scene
      await window.__poc?.handle?.sync();
      return window.__poc?.handle?.getPose().heading ?? 0;
    });
    expect(Math.abs(headingAfter - headingBefore)).toBeGreaterThan(0.2);
    expectNoErrors(errors);
  });

  test("the saved view can be set, cleared and set again", async () => {
    // It is a removable item, not a one-shot: clearing it is also how you
    // re-assign it, so the whole loop has to work from the UI alone.
    await withFramesHeld(page, async () => {
      await openMenu(page);
      await page.getByRole("tab", { name: "Karte" }).click();
      const save = page.getByRole("button", { name: "Aktuelle Sicht merken" });
      await expect(save).toBeVisible({ timeout: slow(15_000) });
      await save.click();

      const clear = page.getByRole("button", {
        name: "Gemerkte Sicht entfernen",
      });
      await expect(clear).toBeVisible();
      await clear.click();
      await expect(save).toBeVisible();
      await save.click();
      await expect(clear).toBeVisible();
    });
    expectNoErrors(errors);
  });

  test("a walk tells its stops, with their sources, and gives the style and the time back", async () => {
    // The walks are Claude's narration (ADR 0055): the card says so on
    // every stop and folds out the sources. Where the camera stood is put
    // back afterwards, so the tests after this one start where they did.
    const before = await page.evaluate(() =>
      window.__poc?.handle?.getCameraState()
    );
    await withFramesHeld(page, async () => {
      await openMenu(page);
      await page.getByRole("tab", { name: "Karte" }).click();
      const walks = page.getByRole("region", { name: "Spaziergänge" });
      await expect(walks).toBeVisible({ timeout: slow(15_000) });
      await walks.locator('[data-walk="augusts-buehne"]').click();
      const card = page.getByTestId("walk-card");
      await expect(card).toBeVisible();
      await expect(card).toContainText("Station 1 von 9");
      await expect(card).toContainText("Erzählt von Claude (KI)");
      // the detail the model lacks is on the stop's photo, with its credit
      const photo = card.getByTestId("walk-photo");
      await expect(photo.locator("img")).toBeVisible();
      await expect(photo).toContainText("Wikimedia Commons");
      // a click shows it whole, Escape closes it
      await photo.getByRole("button", { name: "Foto groß zeigen" }).click();
      const view = page.getByTestId("walk-photo-view");
      await expect(view.locator("img")).toBeVisible();
      await page.keyboard.press("Escape");
      // Escape closes it at once; it leaves the DOM after its exit
      // animation, a frame or three, and a slow runner's SwiftShader
      // frames take seconds each (the default 5 s ran out mid-animation)
      await expect(view).toHaveCount(0, { timeout: slow(10_000) });
      // the place the story names is a button that picks it
      await expect(card.getByTestId("walk-mention").first()).toBeVisible();
      const first = await card.getByRole("heading").textContent();
      await card.getByTestId("walk-next").click();
      await expect(card).toContainText("Station 2 von 9");
      await expect(card.getByRole("heading")).not.toHaveText(first ?? "");
      await card.getByText(/^Belege \(\d+\)$/u).click();
      await expect(card.locator('a[href^="https://"]').first()).toBeVisible();
      await card.getByRole("button", { name: "Spaziergang beenden" }).click();
      await expect(card).toHaveCount(0);
    });
    await page.evaluate((camera) => {
      if (camera) {
        window.__poc?.handle?.applyCameraState(camera);
      }
    }, before);
    expectNoErrors(errors);
  });

  test("Frag die Stadt checks a key, marks its answer as generated and what bears it out", async () => {
    // ADR 0056: the key check and the answer are the server's and the
    // provider's; the spec answers for both, so CI needs no key and no
    // provider. A key the provider refuses says so; a checked one opens
    // the conversation. A refusal of the chat route reaches the card by its
    // code (ADR 0056: the card looks the words up), and the answer is
    // labelled KI.
    let checks = 0;
    await page.route("**/api/schluessel", async (route) => {
      checks += 1;
      await route.fulfill(
        checks === 1
          ? {
              status: 401,
              json: {
                ok: false,
                message: "Anthropic nimmt diesen Schlüssel nicht an.",
              },
            }
          : { json: { ok: true, token: "", expires: Date.now() + 60_000 } }
      );
    });
    const events = [
      { type: "RUN_STARTED", runId: "r1", threadId: "t" },
      // the server's briefing, which the card checks the answer against
      // (question 1: the refused first ask keeps its row)
      {
        type: "CUSTOM",
        name: "frag:vorab",
        value: {
          frage: 1,
          vorab: {
            genannt: [
              {
                name: "Frauenkirche",
                quelle: "Wikidata, LoD2",
                aussagen: { Architekt: "George Bähr" },
              },
            ],
          },
        },
      },
      { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" },
      {
        type: "TEXT_MESSAGE_CONTENT",
        messageId: "m1",
        delta:
          "Die Frauenkirche baute George Bähr (Quelle: Wikidata). Geweiht wurde sie 2005 neu.",
      },
      { type: "TEXT_MESSAGE_END", messageId: "m1" },
      // the follow-ups, a server tool: chips under the answer
      {
        type: "TOOL_CALL_START",
        toolCallId: "c1",
        toolCallName: "vorschlaege",
      },
      {
        type: "TOOL_CALL_ARGS",
        toolCallId: "c1",
        delta: '{"fragen":["Wann wurde sie geweiht?"]}',
      },
      {
        type: "TOOL_CALL_END",
        toolCallId: "c1",
        input: { fragen: ["Wann wurde sie geweiht?"] },
      },
      // a ranking, a server tool: its places as bars under the answer
      { type: "TOOL_CALL_START", toolCallId: "c2", toolCallName: "rangfolge" },
      {
        type: "TOOL_CALL_ARGS",
        toolCallId: "c2",
        delta: '{"was":"gebaeude","nach":"hoehe","ganze_stadt":true}',
      },
      {
        type: "TOOL_CALL_END",
        toolCallId: "c2",
        input: { was: "gebaeude", nach: "hoehe", ganze_stadt: true },
      },
      { type: "RUN_FINISHED", runId: "r1", threadId: "t" },
      {
        type: "TOOL_CALL_RESULT",
        messageId: "m1",
        toolCallId: "c1",
        content: '{"ok":true}',
        role: "tool",
      },
      {
        type: "TOOL_CALL_RESULT",
        messageId: "m1",
        toolCallId: "c2",
        content: JSON.stringify({
          was: "gebaeude",
          nach: "hoehe",
          einheit: "m",
          rangfolge: [
            {
              platz: 1,
              name: "Neues Rathaus",
              wert: 100.3,
              x: 411_900,
              y: 5_655_900,
            },
            {
              platz: 2,
              name: "Frauenkirche",
              wert: 94.2,
              x: 411_803,
              y: 5_656_355,
            },
          ],
        }),
        role: "tool",
      },
      { type: "RUN_FINISHED", runId: "r2", threadId: "t" },
    ];
    let asked = 0;
    await page.route("**/api/frag", async (route) => {
      asked += 1;
      await route.fulfill(
        asked === 1
          ? {
              status: 401,
              json: { code: "bad-token", message: "Token abgelaufen." },
            }
          : {
              contentType: "text/event-stream",
              body: events
                .map((e) => `data: ${JSON.stringify(e)}\n\n`)
                .join(""),
            }
      );
    });
    await withFramesHeld(page, async () => {
      await page.getByRole("button", { name: "Fragen", exact: true }).click();
      const card = page.getByTestId("ask-card");
      await expect(card).toBeVisible();
      await card
        .getByTestId("ask-key")
        .fill("sk-ant-api03-0123456789abcdefghij");
      // the key names its provider; the picker offers its fast model first
      await expect(card.getByTestId("ask-model")).toContainText(
        "Claude Haiku 5.5"
      );
      await card.getByRole("button", { name: "Prüfen und loslegen" }).click();
      await expect(card.getByRole("alert")).toContainText("nicht an");
      // the refused check is the browser's logged 401, asked for above
      errors.console.length = 0;
      await card.getByRole("button", { name: "Prüfen und loslegen" }).click();
      await card.getByTestId("ask-input").fill("Wer baute die Frauenkirche?");
      await card.getByTestId("ask-input").press("Enter");
      // the route refuses the token: the card words it by its code
      await expect(card.getByRole("alert")).toContainText(
        "Der Schlüssel muss neu geprüft werden."
      );
      await expect(
        card.getByRole("button", { name: "Schlüssel prüfen" })
      ).toBeVisible();
      // the refused answer is the browser's logged 401, asked for above
      errors.console.length = 0;
      await card.getByTestId("ask-input").fill("Wer baute die Frauenkirche?");
      await card.getByTestId("ask-input").press("Enter");
      await expect(card).toContainText("George Bähr");
      // the name the briefing holds bears its sentence out; the year no
      // source holds is marked as the model's own
      await expect(card.getByTestId("ask-sourced")).toHaveText("Wikidata");
      await expect(card.getByTestId("ask-unsourced")).toContainText("2005");
      await expect(card.getByTestId("ask-evidence")).toContainText(
        "1 Satz belegt"
      );
      // the ranking's places, drawn from its result
      const rank = card.getByTestId("ask-rank");
      await expect(rank).toContainText(
        "Gebäude nach Höhe, im ganzen Stadtmodell"
      );
      await expect(rank.getByTestId("ask-rank-row")).toHaveCount(2);
      await expect(rank.getByTestId("ask-rank-row").first()).toContainText(
        "100,3 m"
      );
      // (the refused answer keeps its empty, labelled row, as an
      // uncoded refusal did before: the answer's label is the last)
      await expect(card.getByText("KI", { exact: true }).last()).toBeVisible();
      await expect(
        card.getByRole("button", { name: "Wann wurde sie geweiht?" })
      ).toBeVisible();
      // a new conversation (in the field's menu) clears the card and
      // draws new first questions
      await card.getByTestId("ask-more").click();
      await card.getByTestId("ask-new").click();
      await expect(card).not.toContainText("George Bähr");
      await expect(card.getByTestId("ask-starter")).toHaveCount(4);
      await card
        .getByRole("button", { name: "Frag die Stadt schließen" })
        .click();
      await expect(card).toHaveCount(0);
    });
    await page.unroute("**/api/schluessel");
    await page.unroute("**/api/frag");
    await page.evaluate(() => sessionStorage.clear());
    expectNoErrors(errors);
  });

  test("the Detailansicht asks Frag die Stadt about what it shows and tells the answer back", async () => {
    // concept 6: a chip on the card asks in the chat; the question carries
    // the card's building (its gml:id) with the pose, and the answer comes
    // back into the card, marked as a model's narration
    await page.route(
      "**/api/schluessel",
      async (route) =>
        await route.fulfill({
          json: { ok: true, token: "", expires: Date.now() + 60_000 },
        })
    );
    let sent: Record<string, unknown> | null = null;
    await page.route("**/api/frag", async (route) => {
      const header = route.request().headers()["x-frag-ort"];
      sent = header
        ? (JSON.parse(decodeURIComponent(header)) as Record<string, unknown>)
        : null;
      const events = [
        { type: "RUN_STARTED", runId: "r1", threadId: "t" },
        { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" },
        {
          type: "TEXT_MESSAGE_CONTENT",
          messageId: "m1",
          delta: "Ein Wohnhaus aus dem Stadtmodell, fünf Geschosse hoch.",
        },
        { type: "TEXT_MESSAGE_END", messageId: "m1" },
        { type: "RUN_FINISHED", runId: "r1", threadId: "t" },
      ];
      await route.fulfill({
        contentType: "text/event-stream",
        body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""),
      });
    });
    await aimAtBuilding(page);
    const box = await page.locator("canvas[data-engine]").boundingBox();
    await withFramesHeld(page, async () => {
      await closeMenu(page);
      await page.mouse.click(
        (box?.x ?? 0) + (box?.width ?? 0) / 2,
        (box?.y ?? 0) + (box?.height ?? 0) / 2
      );
      const inquiry = page.getByTestId("inquiry-card");
      await expect(inquiry).toBeVisible();
      const chip = inquiry.getByTestId("card-ask-chip").first();
      await expect(chip).toHaveText("Erzähl mir von diesem Gebäude.");
      await chip.click();
      // no key yet: the chat asks for one, and the question waits
      const ask = page.getByTestId("ask-card");
      await ask
        .getByTestId("ask-key")
        .fill("sk-ant-api03-0123456789abcdefghij");
      await ask.getByRole("button", { name: "Prüfen und loslegen" }).click();
      await expect(ask).toContainText("Erzähl mir von diesem Gebäude.");
      await expect(ask).toContainText("fünf Geschosse");
      const narration = inquiry.getByTestId("card-narration");
      // beside the chat, not under it
      await expect(narration).toBeVisible();
      await expect(narration).toContainText(
        "Erzählt von Claude Haiku 5.5 (KI)"
      );
      await expect(narration).toContainText("fünf Geschosse");
      expect(sent).toMatchObject({
        auswahl: { art: "Gebäude", id: expect.stringMatching(/^DESNAT/u) },
      });
      await ask
        .getByRole("button", { name: "Frag die Stadt schließen" })
        .click();
      await page.keyboard.press("Escape");
      await expect(inquiry).toBeHidden();
    });
    await page.unroute("**/api/schluessel");
    await page.unroute("**/api/frag");
    await page.evaluate(() => sessionStorage.clear());
    expectNoErrors(errors);
  });

  test("Frag die Stadt answers ahead without a key", async () => {
    // concept 1, the Konserve (data/dresden/frag/konserve.json): offered
    // above the key form, played without a model, marked as told ahead
    const home = await page.evaluate(
      () => window.__poc?.handle?.getCameraState() ?? null
    );
    expect(home).not.toBeNull();
    await withFramesHeld(page, async () => {
      await page.getByRole("button", { name: "Fragen", exact: true }).click();
      const card = page.getByTestId("ask-card");
      const offered = card.getByTestId("ask-konserve-question");
      await expect(offered).toHaveCount(4);
      await offered.first().click();
      const answer = card.getByTestId("ask-konserve-answer");
      await expect(answer).toContainText(
        "Vorab erzählt von Claude Opus 5.5 (KI)"
      );
      await expect(
        answer.getByRole("link", { name: "Wikidata" })
      ).toBeVisible();
      await answer.getByRole("button", { name: "Andere Fragen" }).click();
      await expect(offered.first()).toBeVisible();
      await card
        .getByRole("button", { name: "Frag die Stadt schließen" })
        .click();
      await expect(card).toHaveCount(0);
      // the answer's flight selected its place: its card goes with Escape
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("inquiry-card")).toHaveCount(0);
    });
    // back where the flight set out, for the tests after
    await page.evaluate((state) => {
      if (state) {
        window.__poc?.handle?.applyCameraState(state);
      }
    }, home);
    await waitForFrames(page, 2);
    expectNoErrors(errors);
  });

  test("Frag die Stadt operates the view through the agent bridge and puts it back", async () => {
    // ADR 0064: the question carries the controls the bridge sees, the
    // Stadtansicht among them; the model's `bediene` is acknowledged by
    // the server (here: the spec) and carried out by the card as the
    // agent; *Zurück zu meiner Ansicht* undoes it through the same setters
    await page.route(
      "**/api/schluessel",
      async (route) =>
        await route.fulfill({
          json: { ok: true, token: "", expires: Date.now() + 60_000 },
        })
    );
    // a control in the closed panel is the chat's to set as well
    const input = {
      schritte: [
        { ref: "Stadtansicht", action: "setStyle", args: ["comic"] },
        { ref: "Orte durchsuchen", action: "setValue", args: ["Zwinger"] },
      ],
    };
    await openMenu(page);
    await page.getByRole("tab", { name: "Karte" }).click();
    await closeMenu(page);
    const search = page.getByRole("searchbox", {
      name: "Orte durchsuchen",
      includeHidden: true,
    });
    const events = [
      { type: "RUN_STARTED", runId: "r1", threadId: "t" },
      { type: "TOOL_CALL_START", toolCallId: "b1", toolCallName: "bediene" },
      {
        type: "TOOL_CALL_ARGS",
        toolCallId: "b1",
        delta: JSON.stringify(input),
      },
      { type: "TOOL_CALL_END", toolCallId: "b1", input },
      {
        type: "TOOL_CALL_RESULT",
        messageId: "m1",
        toolCallId: "b1",
        content: '{"ok":true}',
        role: "tool",
      },
      { type: "TEXT_MESSAGE_START", messageId: "m2", role: "assistant" },
      { type: "TEXT_MESSAGE_CONTENT", messageId: "m2", delta: "So, im Comic." },
      { type: "TEXT_MESSAGE_END", messageId: "m2" },
      { type: "RUN_FINISHED", runId: "r1", threadId: "t" },
    ];
    let sent: unknown = null;
    await page.route("**/api/frag", async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({
        contentType: "text/event-stream",
        body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""),
      });
    });
    const styleNow = async () =>
      await page.evaluate(() => window.__poc?.look?.get().style ?? null);
    const before = await styleNow();
    expect(before).not.toBe("comic");
    await withFramesHeld(page, async () => {
      await page.getByRole("button", { name: "Fragen", exact: true }).click();
      const card = page.getByTestId("ask-card");
      await card
        .getByTestId("ask-key")
        .fill("sk-ant-api03-0123456789abcdefghij");
      await card.getByRole("button", { name: "Prüfen und loslegen" }).click();
      await card.getByTestId("ask-input").fill("Zeig es mir als Comic");
      await card.getByTestId("ask-input").press("Enter");
      await expect(card).toContainText("So, im Comic.");
      await expect.poll(styleNow).toBe("comic");
      await expect(search).toHaveValue("Zwinger");
      await expect(search).toBeHidden();
      // the Stadtansicht and the HUD's parts went with the question, the
      // card's own controls did not
      // one summary per question, the last one this question's
      const bedienung = (
        sent as {
          forwardedProps?: { bedienung?: { regler: { label: string }[] }[] };
        } | null
      )?.forwardedProps?.bedienung?.at(-1);
      const labels = bedienung?.regler.map((c) => c.label) ?? [];
      expect(labels).toContain("Stadtansicht");
      expect(labels).toContain("Orte durchsuchen");
      expect(labels).not.toContain("Deine Frage");
      // the notice at the top of the screen (ask-notices.tsx) offers the
      // visitor's own view back
      await page
        .getByTestId("ask-operated")
        .getByRole("button", { name: "Zurück zu meiner Ansicht" })
        .click();
      await expect.poll(styleNow).toBe(before);
      await expect(search).toHaveValue("");
      await expect(page.getByTestId("ask-operated")).toHaveCount(0);
      await card
        .getByRole("button", { name: "Frag die Stadt schließen" })
        .click();
    });
    await page.unroute("**/api/schluessel");
    await page.unroute("**/api/frag");
    await page.evaluate(() => sessionStorage.clear());
    expectNoErrors(errors);
  });

  test("the palette finds places and the view's settings, and asks the rest", async () => {
    // ADR 0064: one input — the landmarks from the key-free read route,
    // the Stadtansicht's actions, and Frag die Stadt with what was typed
    const styleNow = async () =>
      await page.evaluate(() => window.__poc?.look?.get().style ?? null);
    const before = await styleNow();
    await withFramesHeld(page, async () => {
      await page.keyboard.press("Control+k");
      const palette = page.getByRole("dialog", { name: "Stadt durchsuchen" });
      await expect(palette).toBeVisible();
      await expect(
        palette.getByRole("option", { name: "Frauenkirche" })
      ).toBeVisible();
      const search = palette.getByRole("combobox", {
        name: "Suchen oder fragen",
      });
      await search.fill("Comic");
      await palette.getByRole("option", { name: "Comic", exact: true }).click();
      await expect(palette).toHaveCount(0);
      await expect.poll(styleNow).toBe("comic");
      await page.evaluate((style) => {
        if (style) {
          window.__poc?.look?.set({ style });
        }
      }, before);
      await page.keyboard.press("Control+k");
      await search.fill("Wie hoch ist der Zwinger?");
      await palette
        .getByRole("option", {
          name: /Frag die Stadt: „Wie hoch ist der Zwinger\?“/u,
        })
        .click();
      const card = page.getByTestId("ask-card");
      await expect(card).toBeVisible();
      await card
        .getByRole("button", { name: "Frag die Stadt schließen" })
        .click();
    });
    expectNoErrors(errors);
  });

  test("the data layers switch on and off from the menu", async () => {
    // The live bicycle counts come from the city's WFS; the spec answers
    // for it (two counters on the spawn tile), so CI never waits on the
    // city's server and the counts are known.
    await page.route(
      "**/kommisdd.dresden.de/**",
      async (route) =>
        await route.fulfill({
          contentType: "application/geo+json",
          body: JSON.stringify({
            type: "FeatureCollection",
            features: [
              ["F01092", "Albertbrücke", 412_610, 5_657_020, 309, 482],
              ["F01093", "Glacisstraße", 412_900, 5_657_300, 0, 123],
            ].map(([id, name, x, y, w1, w2]) => ({
              type: "Feature",
              geometry: { type: "Point", coordinates: [x, y] },
              properties: {
                fremd_id: id,
                bezeichnung: name,
                lage: "",
                r1: "Richtung Nord",
                w1,
                r2: "Richtung Süd",
                w2,
                messzeit: "01.10.2026 07:00:00",
                winkel: 0,
                inaktiv: "0",
              },
            })),
          }),
        })
    );
    const traffic = page.getByRole("switch", { name: "Kfz-Verkehr" });
    const bikes = page.getByRole("switch", { name: "Radverkehr (live)" });
    const trams = page.getByRole("switch", {
      name: "Straßenbahnen (Fahrplan)",
    });
    await withFramesHeld(page, async () => {
      await openMenu(page);
      await page.getByRole("tab", { name: "Darstellung" }).click();
      await expect(traffic).not.toBeChecked({ timeout: slow(15_000) });
      await traffic.click();
      await expect(traffic).toBeChecked();
      await bikes.click();
      await expect(bikes).toBeChecked();
      await trams.click();
      await expect(trams).toBeChecked();
    });
    const look = await page.evaluate(() => window.__poc?.look?.get());
    expect(look?.trafficLayer).toBe(true);
    expect(look?.bikeLayer).toBe(true);
    // The counts land in the HUD's list and as a pair of columns each,
    // every column with its pool of light: 2 counters × 2 × 2.
    await expect(page.locator("#bike-counts li")).toHaveCount(2, {
      timeout: slow(30_000),
    });
    await page.waitForFunction(
      () => (window.__poc?.stats?.layerStats.bikes.instances ?? 0) === 8,
      undefined,
      { timeout: slow(30_000) }
    );
    // The spawn tile's counted sections are built on the switch-on (built
    // in a task of their own and compiled before they show).
    await page.waitForFunction(
      () => (window.__poc?.stats?.layerStats.traffic.triangles ?? 0) > 0,
      undefined,
      { timeout: slow(30_000) }
    );
    // The timetable runs at the scene's 14:00: trams are out on the spawn
    // tile's tracks, and the HUD says how many.
    await expect(page.locator("#tram-status")).toContainText(
      "Bahnen unterwegs",
      { timeout: slow(30_000) }
    );
    await page.waitForFunction(
      () => (window.__poc?.stats?.layerStats.trams.instances ?? 0) > 0,
      undefined,
      { timeout: slow(30_000) }
    );
    await withFramesHeld(page, async () => {
      await traffic.click();
      await bikes.click();
      await trams.click();
      await expect(page.locator("#bike-counts")).toHaveCount(0);
      await expect(page.locator("#tram-status")).toHaveCount(0);
    });
    const off = await page.evaluate(() => window.__poc?.look?.get());
    expect(off?.trafficLayer).toBe(false);
    expect(off?.bikeLayer).toBe(false);
    expect(off?.tramLayer).toBe(false);
    await page.unroute("**/kommisdd.dresden.de/**");
    expectNoErrors(errors);
  });
});

/**
 * Snapshots, demolition and the look controls: each sets the pose it needs
 * itself, so none depends on the group above.
 */
test.describe("desktop viewer, rendering", { tag: "@desktop-render" }, () => {
  bootDesktopViewer();

  test("limits: every build is within WebGPU's limits, the clay two variables short", async () => {
    // The spawn tile near the eye: its clay cuts its windows' openings
    // (`clay|niches`), and the dressing's builds are all there.
    await compilesSettled(page);
    await expectWithinLimits(page, {
      builds: 40,
      camera: "perspective",
      clay: ["clay|niches"],
    });
    // From far off the far building level shows, its clay uncut. Far off
    // but inside the stream's reach (the fog's end at the default *Nebel*,
    // ≈ 2.8 km): 2.4 km back. Further out only the sun's shadow camera
    // reaches the city, and only while the sun is low (winter): in July
    // the far level never streamed in.
    const home = await page.evaluate(() => {
      const handle = window.__poc?.handle;
      if (!handle) {
        throw new Error("handle not published");
      }
      const state = handle.getCameraState();
      const { x, y, z } = state.pos;
      handle.flyTo({ x, y: y + 1700, z: z + 1700 }, { x, y, z });
      return state;
    });
    try {
      await expect
        .poll(
          async () => {
            await waitForFrames(page, 2);
            await compilesSettled(page);
            return await page.evaluate(async () => {
              const budget = await window.__poc?.handle?.getPipelineBudget();
              return budget?.rows.some((r) => r.key === "clay") ?? false;
            });
          },
          { timeout: slow(120_000) }
        )
        .toBe(true);
      await expectWithinLimits(page, {
        builds: 5,
        camera: "perspective",
        clay: ["clay"],
      });
    } finally {
      // back at the spawn for the tests after
      await page.evaluate((state) => {
        window.__poc?.handle?.applyCameraState(state);
      }, home);
      await waitForFrames(page, 2);
    }
    expectNoErrors(errors);
  });

  test("a snapshot applied mid-flight wins over the glide", async () => {
    // A scenic flight owns the camera for up to 3.8 s; a pose set from outside
    // (snapshot apply, minimap click, QA flyTo) must cancel it, or the next
    // frame silently glides the camera away again. The pose's own contracts
    // (the round trip, the cancel) are camera-pose.test.ts's; this one holds
    // the handle's wiring of them over real frames.
    const target = {
      mode: "fly" as const,
      pos: { x: -40, y: 160, z: 30 },
      epsg: { x: 0, y: 0 },
      headingDeg: 200,
      pitchDeg: -15,
      fov: 55,
    };
    await page.evaluate((t) => {
      const api = window.__poc?.handle;
      if (!api) {
        throw new Error("scene handle not published");
      }
      // The first viewpoint of sites/dresden.ts — inside the primary tile.
      // The glide takes the geometry only (ViewpointGeometry); the copy that
      // names a vantage is the HUD's business.
      api.flyToViewpoint({
        mode: "fly",
        epsg: { x: 412_550, y: 5_656_980 },
        aboveGround: 70,
        headingDeg: 245,
        pitchDeg: -10,
        fov: 62,
      });
      api.applyCameraState(t);
    }, target);
    await waitForFrames(page, 3);
    const state = await page.evaluate(() =>
      window.__poc?.handle?.getCameraState()
    );
    expect(state?.pos.x).toBeCloseTo(target.pos.x, 0);
    expect(state?.pos.y).toBeCloseTo(target.pos.y, 0);
    expect(state?.pos.z).toBeCloseTo(target.pos.z, 0);
    expect(state?.mode).toBe("fly");
    expectNoErrors(errors);
  });

  test("the inquiry card tells what the data knows, and where it comes from", async () => {
    // Befragen (ADR 0042): a plain click asks — no mode first. It marks
    // the building and opens the card with its identity, its facts and a
    // source line per source; I asks again under the pointer. Before
    // demolish, which takes a building of the same kind away.
    await aimAtBuilding(page);
    const box = await page.locator("canvas[data-engine]").boundingBox();
    await withFramesHeld(page, async () => {
      // the centre, where the aimed building stands
      await page.mouse.click(
        (box?.x ?? 0) + (box?.width ?? 0) / 2,
        (box?.y ?? 0) + (box?.height ?? 0) / 2
      );
      const card = page.getByTestId("inquiry-card");
      await expect(card).toBeVisible();
      // The LoD2 Building's gml:id — the key every other dataset joins on.
      await expect(card).toContainText(/DESNAT\w+/u);
      const cardText = await card.textContent();
      const centreId = cardText?.match(/DESNAT\w+/u)?.[0] ?? "";
      // the sources are folded under "Daten"; unfolded, the card's own
      // lines and what the building as drawn is made of (a lazy chunk)
      await card.getByTestId("inquiry-data-toggle").click();
      await expect(card).toContainText("Quelle: GeoSN, dl-de/by-2-0");
      // the provenance manifest arrives with the first card: the edition
      await expect(card).toContainText(/Modell \d{4}/u);
      await expect(card.getByTestId("inquiry-data")).toContainText("Im Viewer");
      // and how it is drawn, value by value, each with its source
      await expect(card.getByTestId("inquiry-drawn").first()).toContainText(
        "Geschosse"
      );
      await page.keyboard.press("Escape");
      await expect(card).toBeHidden();
      // I asks under the pointer, not at the centre: find a spot off the
      // middle (clear of the panel on the right) where another building
      // stands, rest the pointer there and press I.
      const off = await page.evaluate(async () => {
        const h = window.__poc?.handle;
        if (!h) {
          throw new Error("scene handle not published");
        }
        const centre = await h.inquireAt();
        const same =
          centre?.kind === "building"
            ? new Set(centre.tree.map((o) => `${centre.tile}:${o.objectIndex}`))
            : new Set<string>();
        const spots = [
          [-0.4, 0],
          [0, -0.35],
          [-0.35, -0.35],
          [0, 0.35],
          [-0.35, 0.35],
          [0.25, -0.35],
          [0.25, 0.35],
        ];
        for (const [x, y] of spots) {
          const asked = await h.inquireAt({ x, y });
          if (
            asked?.kind === "building" &&
            !same.has(`${asked.tile}:${asked.picked.objectIndex}`)
          ) {
            return { x, y };
          }
        }
        return null;
      });
      expect(off).not.toBeNull();
      // (the search asked, so its card is up: only a mounted card hears
      // the key)
      await expect(card).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(card).toBeHidden();
      await page.mouse.move(
        (box?.x ?? 0) + (((off?.x ?? 0) + 1) / 2) * (box?.width ?? 0),
        (box?.y ?? 0) + ((1 - (off?.y ?? 0)) / 2) * (box?.height ?? 0)
      );
      await page.keyboard.press("i");
      await expect(card).toBeVisible();
      await expect(card).not.toContainText(centreId);
      // Shift+click adds the centre's building: two picks, the new one's
      // card open; its × takes it out again
      const stack = page.getByTestId("pick-stack");
      await page.keyboard.down("Shift");
      await page.mouse.click(
        (box?.x ?? 0) + (box?.width ?? 0) / 2,
        (box?.y ?? 0) + (box?.height ?? 0) / 2
      );
      await page.keyboard.up("Shift");
      // the first pick waits behind the open card, a little turned
      await expect(stack.getByTestId("pick-card")).toHaveCount(1);
      await expect(stack.getByTestId("pick-count")).toHaveText("2 / 2");
      await expect(card).toContainText(centreId);
      // the arrows leaf through the deck, round it
      await stack.getByTestId("pick-next").click();
      await expect(stack.getByTestId("pick-count")).toHaveText("1 / 2");
      await expect(card).not.toContainText(centreId);
      await stack.getByTestId("pick-next").click();
      await expect(card).toContainText(centreId);
      // the open card's × closes that card alone: the other pick stays
      await card.getByRole("button", { name: "Karte schließen" }).click();
      await expect(stack.getByTestId("pick-card")).toHaveCount(0);
      await expect(card).toBeVisible();
      await expect(card).not.toContainText(centreId);
      // and Shift+click picks the centre's building again
      await page.keyboard.down("Shift");
      await page.mouse.click(
        (box?.x ?? 0) + (box?.width ?? 0) / 2,
        (box?.y ?? 0) + (box?.height ?? 0) / 2
      );
      await page.keyboard.up("Shift");
      await expect(stack.getByTestId("pick-count")).toHaveText("2 / 2");
      await expect(card).toContainText(centreId);
      // a click brings it to the front, the centre's building behind
      await stack.getByTestId("pick-card").getByRole("button").first().click();
      await expect(card).not.toContainText(centreId);
      // × takes the centre's building out: one pick, no stack
      await stack.getByRole("button", { name: /abwählen$/u }).click();
      await expect(stack.getByTestId("pick-card")).toHaveCount(0);
      await expect(card).not.toContainText(centreId);
      await page.keyboard.press("Escape");
      await expect(card).toBeHidden();
    });
    // the nameplate: a building with a name or an address is named in
    // the scene while the question stands (present, never judged)
    const named = await page.evaluate(async () => {
      const asked = await window.__poc?.handle?.inquireAt();
      return (
        asked?.kind === "building" &&
        asked.tree.some((o) => o.facts.addr !== "" || o.facts.name !== "")
      );
    });
    if (named) {
      await expect
        .poll(
          async () =>
            await page.evaluate(
              () => window.__poc?.handle?.nameplateShown()?.title ?? null
            ),
          { timeout: slow(60_000) }
        )
        .not.toBeNull();
    }
    await withFramesHeld(page, async () => {
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("inquiry-card")).toBeHidden();
    });
    // the mirror after the Escape's call has reached the scene
    expect(
      await page.evaluate(async () => {
        const handle = window.__poc?.handle;
        await handle?.sync();
        return handle?.nameplateShown() ?? null;
      })
    ).toBeNull();
    expectNoErrors(errors);
  });

  test("a tree answers with what the city's register says about it", async () => {
    // Plan 052 phase 4: a street tree of the register, asked from above
    // and a little aside, answers with its species, where it stands and
    // the register as its source — the facts file fetched with the
    // question. The register's source file is the build's: the viewer
    // gets the trees as a table (lib/city/tree-table.ts).
    const trees = JSON.parse(
      readFileSync("data/dresden/dlm/trees_33412_5656_2_sn.geojson", "utf-8")
    ) as {
      features: {
        geometry: { coordinates: [number, number] };
        properties: { h: number; s?: string };
      }[];
    };
    const tree = trees.features.find(
      (f) => f.properties.s === undefined && f.properties.h > 14
    );
    expect(tree).toBeDefined();
    const [east, north] = tree?.geometry.coordinates ?? [0, 0];
    await page.evaluate(
      async ([e, n]) => {
        const api = window.__poc?.handle;
        if (!api) {
          throw new Error("scene handle not published");
        }
        api.teleportTo(e, n);
        await api.sync();
        const ground = api.getCameraState().pos.y - 1.7;
        const x = e - api.offset.cx;
        const z = -(n - api.offset.cy);
        // from above and aside, at the crown: the ray meets the tree first
        api.flyTo({ x, y: ground + 18, z: z + 22 }, { x, y: ground + 8, z });
      },
      [east, north]
    );
    await waitForFrames(page, 1);
    // Asked until the stream has settled, as aimAtBuilding does: a crown
    // stands in for what is under it, and while a building tile there has
    // its index in the BVH worker the pick answers nothing (ADR 0068: the
    // flight brings other quarters near). A miss's selection is taken back;
    // the tree's card stays for the steps below.
    await expect
      .poll(
        async () =>
          await page.evaluate(async () => {
            const api = window.__poc?.handle;
            if (!api || api.viewMoving() || api.streamBusy()) {
              return null;
            }
            const found = await api.inquireAt();
            if (found?.kind !== "tree") {
              api.clearInquiry();
            }
            return found?.kind ?? null;
          }),
        { intervals: [500], timeout: slow(90_000) }
      )
      .toBe("tree");
    await withFramesHeld(page, async () => {
      const card = page.getByTestId("inquiry-card");
      await expect(card).toBeVisible();
      await expect(card).toContainText("Stadtbaum");
      await expect(card).toContainText("Lage");
      // the facts file arrived: the source line names what it gave
      await card.getByTestId("inquiry-data-toggle").click();
      await expect(card).toContainText(/Art.*: Stadtbaumkataster/u);
      await page.keyboard.press("Escape");
      await expect(card).toBeHidden();
    });
    expectNoErrors(errors);
  });

  test("Modell: M enters a parallel view that turns, keeps its snapshot and leaves", async () => {
    // (two dolly zooms, a turn, a preset's glide and two reads of the
    // builds: more frames than the default budget)
    test.setTimeout(slow(300_000));
    // Plan 055: the dolly zoom ends in the parallel camera; Q turns by a
    // quarter; the snapshot carries the Modell state; M glides back.
    const before = await page.evaluate(() =>
      window.__poc?.handle?.getCameraState()
    );
    await page.keyboard.press("KeyM");
    await page.waitForFunction(
      () => {
        const h = window.__poc?.handle;
        const hud = h?.getModelHud();
        return h?.getViewMode() === "model" && hud && !hud.transitioning;
      },
      undefined,
      { timeout: slow(90_000) }
    );
    await expect(page.getByTestId("scale-bar")).toBeVisible();
    await expect(page.getByTestId("north-arrow")).toBeVisible();
    const entered = await page.evaluate(() =>
      window.__poc?.handle?.getModelHud()
    );
    expect(entered?.preset).toBe("iso");
    // the isometry's tilt, its turn on a diagonal
    expect(entered?.tiltDeg).toBeCloseTo(35.264, 2);
    expect((((entered?.turnDeg ?? 0) % 90) + 90) % 90).toBeCloseTo(45, 3);
    expect(entered?.scale).toBeGreaterThanOrEqual(250);
    // limits: the parallel camera's builds are their own (three r187
    // keys a build by the kind of camera)
    await compilesSettled(page);
    await expectWithinLimits(page, {
      builds: 40,
      camera: "parallel",
      clay: ["clay"],
    });

    await page.keyboard.press("KeyQ");
    await page.waitForFunction(
      (turn) => {
        const t = window.__poc?.handle?.getModelHud()?.turnDeg ?? turn;
        return Math.abs((((t - turn + 90) % 360) + 360) % 360) < 0.5;
      },
      entered?.turnDeg ?? 0,
      { timeout: slow(60_000) }
    );
    const snapshot = await page.evaluate(() =>
      window.__poc?.handle?.getCameraState()
    );
    expect(snapshot?.model?.preset).toBe("iso");
    // the perspective pose Modell leaves to stays a valid walk/fly pose
    expect(["walk", "fly"]).toContain(snapshot?.mode);

    // limits: the Schnitt draws the clay from both sides, a build of its
    // own (`clay|double`: the preset fills the cut faces, it holds no
    // Ausschnitt). Read here, on the way out: Modell is left from it.
    await page.evaluate(() => {
      window.__poc?.handle?.setModelPreset("section");
    });
    await page.waitForFunction(
      () => {
        const hud = window.__poc?.handle?.getModelHud();
        return hud?.preset === "section" && !hud.transitioning;
      },
      undefined,
      { timeout: slow(90_000) }
    );
    await waitForFrames(page, 2);
    await compilesSettled(page);
    await expectWithinLimits(page, {
      builds: 40,
      camera: "parallel",
      clay: ["clay|double"],
    });

    await page.keyboard.press("KeyM");
    await page.waitForFunction(
      () =>
        window.__poc?.handle?.getViewMode() !== "model" &&
        window.__poc?.handle?.getModelHud() === null,
      undefined,
      { timeout: slow(90_000) }
    );
    const after = await page.evaluate(() =>
      window.__poc?.handle?.getCameraState()
    );
    expect(after?.model).toBeUndefined();
    // back where it was entered from (the pivot did not move)
    expect(after?.pos.x).toBeCloseTo(before?.pos.x ?? 0, 0);
    expect(after?.pos.z).toBeCloseTo(before?.pos.z ?? 0, 0);
    expectNoErrors(errors);
  });

  test("a design file takes its place and sets the buildings it covers aside", async () => {
    // A 40 × 30 m block in the Land's coordinates by the Albertplatz, on
    // the primary tile: read on the page, placed by its own coordinates,
    // the LoD2 buildings under it out of the index — and back once it goes.
    const glb = await designBlockGlb([412_300, 112, -5_657_420]);
    const before = await page.evaluate(
      () => window.__poc?.stats?.layerStats.city.triangles ?? 0
    );
    const status = await page.evaluate(
      async (bytes) => {
        const design = window.__poc?.handle?.design;
        await design?.load([new File([new Uint8Array(bytes)], "block.glb")]);
        return (await design?.status()) ?? null;
      },
      [...glb]
    );
    expect(status?.source).toBe("file");
    expect(status?.placement.east).toBeCloseTo(412_300, 3);
    expect(status?.placement.north).toBeCloseTo(5_657_420, 3);
    expect(status?.placement.base).toBe(112);
    expect(status?.hidden ?? 0).toBeGreaterThan(0);
    await page.waitForFunction(
      (n) => (window.__poc?.stats?.layerStats.city.triangles ?? 0) < n,
      before,
      { timeout: slow(30_000) }
    );
    await waitForFrames(page, 1);
    await page.evaluate(async () => {
      await window.__poc?.handle?.design.remove();
    });
    await page.waitForFunction(
      (n) => (window.__poc?.stats?.layerStats.city.triangles ?? 0) === n,
      before,
      { timeout: slow(30_000) }
    );
    expectNoErrors(errors);
  });

  test("an IFC model takes the place its map conversion gives it", async () => {
    // The block again, as IFC in millimetres about its own origin: web-ifc
    // (its .wasm from the site's own /wasm/) reads it, IfcMapConversion
    // puts it by the Albertplatz, and the buildings under it step aside.
    const ifc = designBlockIfc(412_300, 5_657_420, 112);
    const status = await page.evaluate(async (text) => {
      const design = window.__poc?.handle?.design;
      await design?.load([new File([text], "block.ifc")]);
      return (await design?.status()) ?? null;
    }, ifc);
    expect(status?.source).toBe("file");
    expect(status?.note).toContain("IfcMapConversion");
    expect(status?.placement.east).toBeCloseTo(412_300, 3);
    expect(status?.placement.north).toBeCloseTo(5_657_420, 3);
    expect(status?.placement.base).toBeCloseTo(112, 3);
    expect(status?.triangles).toBe(12);
    expect(status?.hidden ?? 0).toBeGreaterThan(0);
    // asked like a building: its element's card, with its GlobalId
    const asked = await askDesignBlock(page);
    expect(asked?.kind).toBe("design");
    await withFramesHeld(page, async () => {
      const card = page.getByTestId("inquiry-card");
      await expect(card).toBeVisible();
      await expect(card).toContainText("Entwurf");
      await expect(card).toContainText("Bauteil (IfcBuildingElementProxy)");
      await expect(card).toContainText("3YvctVUKr0kugbFTf53O9L");
      await page.keyboard.press("Escape");
      await expect(card).toBeHidden();
    });
    await page.evaluate(async () => {
      await window.__poc?.handle?.design.remove();
    });
    expectNoErrors(errors);
  });

  test("a design says what it is, how big its parts are and what it hides from here", async () => {
    // The block with a brief of its own: its scene's name and extras,
    // a copyright, a part named with spaces and a dot (the loader's own
    // names have neither).
    const glb = await designBlockGlb([412_300, 112, -5_657_420], {
      node: "Turm · Bauteil 2.1",
      scene: "Wettbewerb 2027",
      extras: { Team: "Büro A", "Höhe (m)": 20, Achsen: { A: 0, B: 40 } },
      copyright: "© Büro A",
    });
    const status = await page.evaluate(
      async (bytes) => {
        const design = window.__poc?.handle?.design;
        await design?.load([new File([new Uint8Array(bytes)], "turm.glb")]);
        return (await design?.status()) ?? null;
      },
      [...glb]
    );
    expect(status?.brief?.title).toBe("Wettbewerb 2027");
    expect(status?.brief?.facts).toEqual([
      { label: "Team", value: "Büro A" },
      { label: "Höhe (m)", value: "20" },
      { label: "Achsen", value: "A 0 · B 40" },
    ]);
    expect(status?.brief?.copyright).toBe("© Büro A");
    // asked: its part by the file's own name, its size, its height here
    const asked = await askDesignBlock(page);
    expect(asked?.kind).toBe("design");
    if (asked?.kind === "design") {
      expect(asked.part.name).toBe("Turm · Bauteil 2.1");
      expect(asked.design).toBe("Wettbewerb 2027");
      expect(asked.partSize[0]).toBeCloseTo(40, 3);
      expect(asked.partSize[1]).toBeCloseTo(30, 3);
      expect(asked.partSize[2]).toBeCloseTo(20, 3);
      expect(asked.height).toBeGreaterThan(112);
      expect(asked.aboveGround ?? -1).toBeGreaterThan(0);
    }
    await withFramesHeld(page, async () => {
      const card = page.getByTestId("inquiry-card");
      await expect(card).toBeVisible();
      await expect(card).toContainText("Wettbewerb 2027");
      await expect(card).toContainText("40 × 30 m, 20 m hoch");
      await expect(card).toContainText("über Grund");
      // Frag die Stadt is offered on the part's card (ADR 0054)
      await expect(card.getByTestId("card-ask-chip").first()).toHaveText(
        "Wie fügt sich das in die Umgebung ein?"
      );
      await page.keyboard.press("Escape");
      await expect(card).toBeHidden();
    });
    // the sight lines from here, then a tower between here and the
    // nearest landmark seen today: it hides that one
    // (the landmarks with the ground the twin knows: `lite` loads one tile)
    const places = await page.evaluate(async () => {
      const r = await fetch("/api/wissen?site=dresden&was=wahrzeichen");
      return (await r.json()) as WissenPlace[];
    });
    const lines = await page.evaluate(
      async (known) =>
        (await window.__poc?.handle?.design.sightLines(known)) ?? [],
      places
    );
    expect(lines.length).toBeGreaterThan(0);
    const line = lines.find((l) => l.today !== null && l.distance > 300);
    const seen = places.find((p) => p.name === line?.name);
    expect(seen).toBeDefined();
    const eye = await page.evaluate(() =>
      window.__poc?.handle?.getCameraState()
    );
    if (!(seen && eye?.epsg)) {
      throw new Error("no landmark seen from here");
    }
    const mid = [(eye.epsg.x + seen.x) / 2, (eye.epsg.y + seen.y) / 2];
    const tower = await designBlockGlb([mid[0], 60, -mid[1]], { height: 400 });
    const hidden = await page.evaluate(
      async ([bytes, name, known]) => {
        const design = window.__poc?.handle?.design;
        await design?.load([
          new File([new Uint8Array(bytes)], "turm-hoch.glb"),
        ]);
        const after = (await design?.sightLines(known)) ?? [];
        return after.find((l) => l.name === name) ?? null;
      },
      [[...tower], seen.name, places] as const
    );
    expect(hidden?.withDesign).toBeNull();
    await page.evaluate(async () => {
      await window.__poc?.handle?.design.remove();
    });
    expectNoErrors(errors);
  });

  test("a body of known size measures what it is, and the sun it takes", async () => {
    // (the units measure the same bodies without a scene)
    const at = { east: 412_300, north: 5_657_420, base: 112 };
    for (const body of NORM_BODIES) {
      const glb = await normGlb(body, at);
      // the sun for the two that stand in it longest: each a ray per
      // facade point and ten minutes
      const shade = body.file.startsWith("variante");
      const figures = await page.evaluate(
        async ([bytes, name, { east, north }, sun]) => {
          const api = window.__poc?.handle;
          api?.teleportTo(east, north - 120);
          await api?.design.load([new File([new Uint8Array(bytes)], name)]);
          return (await api?.design.measure({ sun, to: null })) ?? null;
        },
        [
          [...glb],
          `${body.file}.glb`,
          at,
          shade ? { day: "2027-03-21", minutes: 732 } : null,
        ] as const
      );
      if (!figures) {
        throw new Error(`${body.file} not measured`);
      }
      expect(figures.title).toBe(body.title);
      expect(figures.height).toBeCloseTo(body.soll.height, 2);
      expect(figures.top).toBeCloseTo(at.base + body.soll.height, 2);
      expect(figures.length).toBeCloseTo(body.soll.length, 1);
      expect(figures.width).toBeCloseTo(body.soll.width, 1);
      expect((figures.area ?? 0) / body.soll.area).toBeCloseTo(1, 1);
      expect(figures.near.length).toBeGreaterThan(0);
      expect(figures.incomplete).toBe(false);
      if (shade) {
        expect(figures.shade?.losing).toBeGreaterThan(0);
        // at Dresden's noon (12:12) the sun of 21 March stands 39° high
        const falls = (figures.shadow?.length ?? 0) / body.soll.height;
        expect(falls).toBeCloseTo(1.22, 1);
        for (const b of figures.shade?.buildings ?? []) {
          expect(b.sun.withDesign).toBeLessThan(b.sun.today);
          expect(b.sun.today).toBeLessThan(13);
        }
      }
    }
    await page.evaluate(async () => {
      await window.__poc?.handle?.design.remove();
    });
    expectNoErrors(errors);
  });

  test("a stopped measuring ends, and today's city has no design to measure", async () => {
    const glb = await normGlb(NORM_BODIES[0], {
      east: 412_300,
      north: 5_657_420,
      base: 112,
    });
    const seen = await page.evaluate(
      async (bytes) => {
        const design = window.__poc?.handle?.design;
        if (!design) {
          throw new Error("handle not published");
        }
        await design.load([new File([new Uint8Array(bytes)], "quader.glb")]);
        // (once to its end: with every tile here, nothing is left to wait
        // for that would let a stop in)
        const ask = { sun: { day: "2027-03-21", minutes: 720 }, to: null };
        await design.measure(ask);
        const measuring = design.measure(ask).then(() => "measured", String);
        await design.stopMeasuring();
        const ended = await measuring;
        await design.setShown(false);
        const today = await design.measure(ask);
        await design.remove();
        return { ended, today };
      },
      [...glb]
    );
    expect(seen.ended).toContain("abgebrochen");
    expect(seen.today).toBeNull();
    expectNoErrors(errors);
  });

  test("a question about a design is measured here: its figures leave, its file does not", async () => {
    // the server's own turn with the scripted model (ask-answer.ts): it
    // asks for the sizes, the browser measures and resumes, and the answer
    // reads them out
    const sent: string[] = [];
    await page.route(
      "**/api/schluessel",
      async (route) =>
        await route.fulfill({
          json: { ok: true, token: "", expires: Date.now() + 60_000 },
        })
    );
    await page.route("**/api/frag", async (route) => {
      sent.push(route.request().postData() ?? "");
      await route.fulfill({
        contentType: "text/event-stream",
        body: scriptedAnswer(route.request()),
      });
    });
    const [body] = NORM_BODIES;
    const glb = await normGlb(body, {
      east: 412_300,
      north: 5_657_420,
      base: 112,
    });
    await page.evaluate(
      async (bytes) => {
        const api = window.__poc?.handle;
        api?.teleportTo(412_300, 5_657_420 - 120);
        await api?.design.load([
          new File([new Uint8Array(bytes)], "geheimer-name.glb"),
        ]);
      },
      [...glb]
    );
    const card = page.getByTestId("ask-card");
    await withFramesHeld(page, async () => {
      await page.getByRole("button", { name: "Fragen", exact: true }).click();
      await card
        .getByTestId("ask-key")
        .fill("sk-ant-api03-0123456789abcdefghij");
      await card.getByRole("button", { name: "Prüfen und loslegen" }).click();
      // what one asks of a design comes first
      const question = card.getByTestId("ask-starter").nth(1);
      await expect(question).toHaveText(
        "Wie hoch und wie groß ist der Entwurf?"
      );
      // the designs' bar offers them too
      const bar = page.getByTestId("design-bar");
      await bar.getByRole("button", { name: "Entwurf befragen" }).click();
      await expect(bar).toContainText("nie die Datei");
      await bar.getByTestId("design-question").nth(1).click();
      await expect(bar.getByTestId("design-question")).toHaveCount(0);
    });
    await expect(card).toContainText("30 m hoch", { timeout: slow(60_000) });
    await withFramesHeld(page, async () => {
      // the question stands as it was asked, without the server's notes
      await expect(card).not.toContainText("[Vorab");
      await expect(card.getByTestId("ask-sourced")).toHaveText("Entwurf");
      await card
        .getByRole("button", { name: "Frag die Stadt schließen" })
        .click();
    });
    expect(sent).toHaveLength(2);
    // the first request knows that a design is loaded, the second its size
    expect(sent[0]).not.toContain("Normquader");
    expect(sent[1]).toContain("hoehe_m");
    expect(sent[1]).toContain("Normquader");
    expect(sent.join("")).not.toContain("geheimer-name");
    await page.unroute("**/api/schluessel");
    await page.unroute("**/api/frag");
    await page.evaluate(async () => {
      sessionStorage.clear();
      await window.__poc?.handle?.design.remove();
    });
    expectNoErrors(errors);
  });

  test("designs picked together are a press apart, and their sight lines keep up with the camera", async () => {
    const church = await page.evaluate(async () => {
      const r = await fetch("/api/wissen?site=dresden&was=wahrzeichen");
      const places = (await r.json()) as WissenPlace[];
      return places.find((p) => p.name === "Frauenkirche");
    });
    if (!church) {
      throw new Error("no Frauenkirche");
    }
    /** in the air over EPSG (x, y) */
    const stand = async (x: number, y: number) => {
      await page.evaluate(
        ([e, n]) => {
          const handle = window.__poc?.handle;
          const now = handle?.getCameraState();
          if (now) {
            const pos = {
              x: now.pos.x + e - now.epsg.x,
              y: 148,
              z: now.pos.z - n + now.epsg.y,
            };
            handle?.applyCameraState({ ...now, mode: "fly", pos });
          }
        },
        [x, y] as const
      );
    };
    const status = async () =>
      await page.evaluate(
        async () => (await window.__poc?.handle?.design.status()) ?? null
      );
    const eye = [church.x + 500, church.y + 300] as const;
    await stand(...eye);
    // a low block aside, a tower between here and the Frauenkirche, and one
    // whose file names no place
    const low = await designBlockGlb([412_300, 112, -5_657_420], {
      scene: "Ufer: Riegel",
    });
    const tower = await designBlockGlb(
      [(eye[0] + church.x) / 2, 60, -(eye[1] + church.y) / 2],
      { height: 400, scene: "Ufer: Turm" }
    );
    await openMenu(page);
    await page.getByRole("tab", { name: "Mehr" }).click();
    await page
      .locator('input[type="file"]')
      .setInputFiles([
        pickedFile("riegel.glb", low),
        pickedFile("turm.glb", tower),
        pickedFile("frei.glb", await designBlockGlb([0, 0, 0])),
      ]);
    const bar = page.getByTestId("design-bar");
    await expect(bar.getByRole("radio")).toHaveCount(4);
    // the others are read while the first is looked at
    await expect(bar.getByRole("radio", { name: "B: Ufer: Turm" })).toBeVisible(
      { timeout: 30_000 }
    );
    await bar.getByRole("button", { name: "Vergleichen" }).click();
    const row = bar.getByRole("row", { name: /^Frauenkirche/u });
    await expect(row.getByRole("cell").nth(1)).toHaveText("ganz verdeckt", {
      timeout: 30_000,
    });
    await expect(row.getByRole("cell").nth(0)).toHaveText("wie heute");
    expect(await status()).toMatchObject({ name: "riegel.glb", shown: true });
    await bar.getByRole("button", { name: "Turm" }).click();
    await expect.poll(status).toMatchObject({ name: "turm.glb", shown: true });
    // by key to the next, which stands where this one stood, and on to today
    await page.keyboard.press(".");
    await expect.poll(status).toMatchObject({
      name: "frei.glb",
      source: "variant",
    });
    const free = await status();
    expect(free?.placement.north).toBeCloseTo((eye[1] + church.y) / 2, 0);
    await page.keyboard.press(".");
    await expect.poll(status).toMatchObject({ shown: false });
    await expect(bar.getByRole("radio", { name: "Heute" })).toBeChecked();
    // a walk aside: the tower no longer hides it
    await stand(eye[0] - 300, eye[1] + 300);
    await expect(row).toBeHidden({ timeout: 30_000 });
    await expect(bar).toContainText(/wie heute zu sehen: [^.]*Frauenkirche/u);
    await page.getByRole("button", { name: "Entfernen" }).click();
    await expect(bar).toBeHidden();
    await closeMenu(page);
    expectNoErrors(errors);
  });

  test("an OBJ without a place lands in front, a Rhino file at its earth anchor", async () => {
    const obj = await page.evaluate(async (text) => {
      const design = window.__poc?.handle?.design;
      await design?.load([new File([text], "block.obj")]);
      return (await design?.status()) ?? null;
    }, designBlockObj());
    expect(obj?.source).toBe("here");
    expect(obj?.triangles).toBe(12);
    expect(obj?.size).toEqual([40, 30, 20]);
    // read in centimetres it shrinks about its foot, which stays
    const cm = await page.evaluate(async () => {
      const design = window.__poc?.handle?.design;
      await design?.setScale({ unit: "cm", factor: 1 });
      return (await design?.status()) ?? null;
    });
    expect(cm?.scale).toEqual({ unit: "cm", factor: 1 });
    expect(cm?.size[2]).toBeCloseTo(0.2, 6);
    expect(cm?.placement.base).toBe(obj?.placement.base);
    expect(cm?.scaleHint).toContain("Zentimetern");
    // three's Rhino3dmLoader with rhino3dm from the site's own /wasm/
    const rhino = await page.evaluate(
      async (bytes) => {
        const design = window.__poc?.handle?.design;
        await design?.load([new File([new Uint8Array(bytes)], "block.3dm")]);
        return (await design?.status()) ?? null;
      },
      await designBlock3dm(412_300, 5_657_420, 112)
    );
    expect(rhino?.note).toContain("Geo-Ankerpunkt");
    expect(rhino?.placement.east).toBeCloseTo(412_300, 1);
    expect(rhino?.placement.north).toBeCloseTo(5_657_420, 1);
    expect(rhino?.placement.base).toBeCloseTo(112, 3);
    expect(rhino?.hidden ?? 0).toBeGreaterThan(0);
    expect(rhino?.note).not.toContain("Textpunkte");
    // a TextDot is taken out in the Rhino worker (the prelude), the rest loads
    const dotted = await page.evaluate(
      async (bytes) => {
        const design = window.__poc?.handle?.design;
        await design?.load([new File([new Uint8Array(bytes)], "dot.3dm")]);
        return (await design?.status()) ?? null;
      },
      await designBlock3dm(412_300, 5_657_420, 112, true)
    );
    expect(dotted?.note).toContain("Geo-Ankerpunkt");
    expect(dotted?.note).toContain("Textpunkte");
    expect(dotted?.triangles).toBe(rhino?.triangles);
    expect(dotted?.size).toEqual(rhino?.size);
    await page.evaluate(async () => {
      await window.__poc?.handle?.design.remove();
    });
    expectNoErrors(errors);
  });

  test("an OBJ's textures decode in the scene's worker", async () => {
    // three's TextureLoader makes an <img>, which the worker has not
    const plain = await page.evaluate(async (text) => {
      const design = window.__poc?.handle?.design;
      await design?.load([new File([text], "block.obj")]);
      return (await design?.status()) ?? null;
    }, designBlockObj());
    const textured = await page.evaluate(async ({ obj, mtl }) => {
      const canvas = new OffscreenCanvas(64, 64);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#c86450";
        ctx.fillRect(0, 0, 64, 64);
      }
      const png = await canvas.convertToBlob({ type: "image/png" });
      const design = window.__poc?.handle?.design;
      await design?.load([
        new File([obj], "block.obj"),
        new File([mtl], "block.mtl"),
        new File([png], "block.png"),
      ]);
      return (await design?.status()) ?? null;
    }, designBlockObjTextured());
    expect(textured?.triangles).toBe(12);
    expect(textured?.note).toBeNull();
    expect(textured?.hasLooks).toBe(true);
    expect(textured?.texturesDropped).toBe(false);
    // the decoded texture is weighed with it
    expect(textured?.bytes ?? 0).toBeGreaterThan(plain?.bytes ?? 0);
    await page.evaluate(async () => {
      await window.__poc?.handle?.design.remove();
    });
    expectNoErrors(errors);
  });

  test("a landscape plan lies on the ground in its colours and takes no house away", async () => {
    // DXF in the Land's coordinates by the Albertplatz: hatches as lawn
    // and paving, circles on a tree layer as trees
    const dxf = await page.evaluate(
      async (text) => {
        const design = window.__poc?.handle?.design;
        await design?.load([new File([text], "plan.dxf")]);
        return (await design?.status()) ?? null;
      },
      designPlanDxf([412_300, 5_657_420])
    );
    expect(dxf?.note).toContain("Landschaftsplan");
    expect(dxf?.note).toContain("Rasen");
    expect(dxf?.note).toContain("2 Bäume");
    expect(dxf?.source).toBe("file");
    expect(dxf?.placement.east).toBeCloseTo(412_270, 0);
    expect(dxf?.fileColours).toBe(true);
    expect(dxf?.hidden).toBe(0);
    // a GeoPackage, read with sql.js from the site's own /wasm/
    const gpkg = await page.evaluate(
      async (bytes) => {
        const design = window.__poc?.handle?.design;
        await design?.load([new File([new Uint8Array(bytes)], "plan.gpkg")]);
        return (await design?.status()) ?? null;
      },
      await designPlanGpkg([412_300, 5_657_420])
    );
    expect(gpkg?.note).toContain("Rasen");
    expect(gpkg?.placement.north).toBeCloseTo(5_657_400, 0);
    await page.evaluate(async () => {
      await window.__poc?.handle?.design.remove();
    });
    expectNoErrors(errors);
  });

  test("demolishes the building under the crosshair", async () => {
    // Demolish end to end: hover the camera over a real building, aim at it
    // and trigger the crosshair demolition — the building count must drop.
    // Runs after the read-only tests: a demolish rebuilds the tile's BVH and
    // the minimap's 2369 footprint polygons, and a main thread busy with that
    // makes Playwright's actionability checks on the minimap crawl.
    // (counted once the view over the aim has settled: the fly brings
    // other quarters near)
    await aimAtBuilding(page);
    const buildingsBefore = await page.evaluate(
      () => window.__poc?.stats?.buildingCount ?? 0
    );
    expect(buildingsBefore).toBeGreaterThan(0);
    const trianglesBefore = await page.evaluate(
      () => window.__poc?.stats?.layerStats.city.triangles ?? 0
    );
    // Asked again until it takes: a pick answers nothing while a building
    // layer on its ray has its index in the BVH worker, and the idle build
    // may take the quarter under the aim (or its neighbour) between the
    // aim's probe and the demolish (ADR 0068: more, smaller layers).
    await expect
      .poll(
        async () =>
          await page.evaluate((before) => {
            const poc = window.__poc;
            if ((poc?.stats?.buildingCount ?? before) < before) {
              return true;
            }
            poc?.handle?.demolishAtCrosshair();
            return false;
          }, buildingsBefore),
        { intervals: [2000], timeout: slow(30_000) }
      )
      .toBe(true);
    // The mesh itself shrank (its index was filtered), not just the count.
    const trianglesAfter = await page.evaluate(
      () => window.__poc?.stats?.layerStats.city.triangles ?? 0
    );
    expect(trianglesAfter).toBeLessThan(trianglesBefore);
    expectNoErrors(errors);
  });
});

/**
 * The look controls and the motion-keyed quality, on a page of their own:
 * CI runs them, with the view link below, on a runner of their own (the
 * `@desktop-look` shard), since the rendering group above had grown to
 * twice the other shards. Each sets the pose and the time it needs itself.
 */
test.describe("desktop viewer, look", { tag: "@desktop-look" }, () => {
  bootDesktopViewer();

  /**
   * The style/post controls, each bound to real rendered frames: a shader that
   * only fails once its program is compiled and drawn cannot hide behind a
   * fixed sleep. This is the expensive half of the suite — every step that
   * crosses a compile boundary (a style swap, a shader-chunk define) costs
   * two software-rendered frames — so steps that only move uniforms are
   * batched together rather than spent one per frame.
   */
  test("post and shader controls survive real frames", async () => {
    // Driven through the look store the sliders write to — one set() per
    // step is one batch of uniform writes; each step's style is read back,
    // so a dropped write cannot pass as a frame that drew without errors.
    const steps: { set: Partial<LookValues>; style: string }[] = [
      // What is left of the look: the fog (a uniform, it compiles nothing)
      // at full strength and back down. The look's other strengths are
      // constants, compiled with the boot.
      { set: { fogAmount: 1 }, style: "pastel" },
      { set: { fogAmount: 0.35 }, style: "pastel" },
      // The picture styles, each built beside the frames before it shows:
      // the first non-default style compiles the stylize pass (one program
      // for all of them), the next only moves its uniforms and the grain's
      // film switch; pastel switches the pass off again. DoF is on here, so
      // the style's gate runs too.
      { set: { style: "comic" }, style: "comic" },
      { set: { style: "sincity" }, style: "sincity" },
      // Papier swaps every surface for one paper material for the frame —
      // its own programs (instanced, vertex-coloured, plain).
      { set: { style: "paper" }, style: "paper" },
      // Strich wears Papier's card on its own ground; the Schwarzplan draws
      // the buildings with its own black and hides the rest.
      { set: { style: "line" }, style: "line" },
      { set: { style: "figure" }, style: "figure" },
      { set: { style: "pastel" }, style: "pastel" },
    ];
    const builtInFrames = async () =>
      await page.evaluate(async () => {
        const info = await window.__poc?.handle?.getRenderInfo();
        return info?.framedBuilds.other ?? -1;
      });
    const styleShown = async () =>
      await page.evaluate(async () => {
        const handle = window.__poc?.handle;
        await handle?.sync();
        return handle?.streamBusy() === false;
      });
    // what a step builds in its frames is counted once the boot's compiles
    // have all run: a tile that shows before its own builds there as well
    await compilesSettled(page);
    await waitForFrames(page, 2);
    for (const step of steps) {
      const built = await builtInFrames();
      const applied = await page.evaluate((values) => {
        const look = window.__poc?.look;
        if (!look) {
          throw new Error("look store not published");
        }
        look.set(values);
        const now = look.get();
        return { style: now.style, fog: now.fogAmount };
      }, step.set);
      expect(applied.style).toBe(step.style);
      if ("fogAmount" in step.set) {
        expect(applied.fog).toBe(step.set.fogAmount);
      }
      if (step.style === "paper") {
        // (the longest build: every surface of the scene a second time)
        await expect(page.getByText("Papier wird gezeichnet")).toBeVisible();
      }
      await expect.poll(styleShown, { timeout: slow(120_000) }).toBe(true);
      await waitForFrames(page, 2);
      // What is left to the frames is the few screen passes three builds
      // anew with each graph that reads them; Papier's surfaces, built in
      // its first frame, were 33.
      expect(await builtInFrames()).toBeLessThan(built + 10);
      expectNoErrors(errors);
    }
    // Night (scene-environment.ts): the lamps' halos and pools are drawn
    // by their shared materials after dark only, and compiled ahead by day
    // all the same — a first night builds nothing inside a frame.
    await compilesSettled(page);
    const builtBefore = await page.evaluate(async () => {
      const handle = window.__poc?.handle;
      if (!handle) {
        throw new Error("handle not published");
      }
      const info = await handle.getRenderInfo();
      const before = info.framedBuilds.other;
      handle.setSun(new Date("2026-07-15T23:00:00.000Z"));
      return before;
    });
    let builtAfter: number;
    try {
      await waitForFrames(page, 2);
      builtAfter = await builtInFrames();
    } finally {
      // back to day for the tests after, whether or not the night held;
      // its shadow redraw lands here, not in theirs
      await page.evaluate(() => {
        window.__poc?.handle?.setSun(new Date("2026-07-15T10:00:00.000Z"));
      });
      await waitForFrames(page, 3);
    }
    expect(builtAfter).toBe(builtBefore);
    expectNoErrors(errors);
  });

  test("quality regresses while moving and recovers when still", async () => {
    // Motion-keyed regression (lib/city/regression.ts): DoF is dropped while
    // the camera moves (the contact shadows never are — they would blink on
    // every step). Asserted through __poc.regressed rather than pixels — the
    // pass's visual delta is exactly what SwiftShader renders least like a
    // GPU.
    // On foot: a camera left flying, 50 m over these frames, rightly
    // redraws the finest ring. What the test before asked of the rings is
    // drawn first, one a frame (it ends with a `setSun`, which asks all
    // four).
    await page.evaluate(() => {
      const handle = window.__poc?.handle;
      const state = handle?.getCameraState();
      if (handle && state) {
        handle.applyCameraState({ ...state, mode: "walk", pitchDeg: 0 });
      }
    });
    await waitForFrames(page, 2);
    await page.waitForFunction(() => !window.__poc?.handle?.shadowBusy());
    const before = await page.evaluate(() => ({
      frames: window.__poc?.frames ?? 0,
      shadows: window.__poc?.shadowRenders ?? 0,
    }));
    await page.keyboard.down("KeyW");
    // 8 walking frames move at most 8 × 0.45 m = 3.6 m — inside the finest
    // ring's 16 m dead zone, so walking itself redraws no ring.
    await waitForFrames(page, 8);
    expect(await page.evaluate(() => window.__poc?.regressed)).toBe(true);
    const after = await page.evaluate(() => ({
      frames: window.__poc?.frames ?? 0,
      shadows: window.__poc?.shadowRenders ?? 0,
    }));
    const frames = after.frames - before.frames;
    const shadowRenders = after.shadows - before.shadows;
    expect(frames).toBeGreaterThanOrEqual(8);
    // Before the dead zone this equalled `frames` (one depth pass per frame).
    // A crown tier's flip on the way asks every ring once, one a frame.
    expect(shadowRenders).toBeLessThanOrEqual(SHADOW_RINGS);

    await page.keyboard.up("KeyW");
    // Recovery is frame-driven (RECOVER_MS of accumulated dt with the camera
    // still), so this waits on the flag, never on a clock.
    await page.waitForFunction(() => window.__poc?.regressed === false, null, {
      timeout: slow(60_000),
    });
    expectNoErrors(errors);
  });
});

/**
 * A view link (`?snap=`, plan 048): the page boots at the snapshot's view,
 * and *Link kopieren* writes a link to where the camera is. Its own page:
 * the link is read at the boot. A committed QA view on the spawn tile
 * (the lite profile streams that one) is the link.
 */
test.describe("a view link", { tag: "@desktop-look" }, () => {
  test("opens the page at the linked view, Link kopieren writes one, and leaving ends the scene", async ({
    browser,
  }) => {
    const parsed = parseSnapshot(
      readFileSync(
        path.join(process.cwd(), "qa", "views", "fountain-july-day.json"),
        "utf-8"
      )
    );
    if (!parsed.ok) {
      throw new Error(parsed.reason);
    }
    const linked = parsed.snapshot;
    const context = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const linkPage = await context.newPage();
    const linkErrors = watchErrors(linkPage);
    await linkPage.goto(snapshotHref(LITE, linked));
    const gl = await hasWebGpu(linkPage);
    if (process.env.CI) {
      expect(gl).toBe(true);
    }
    test.skip(!gl, "WebGPU is genuinely unavailable in this environment");
    await linkPage.waitForFunction(
      () => window.__poc?.ready === true,
      undefined,
      { timeout: slow(120_000) }
    );
    const camera = await linkPage.evaluate(() =>
      window.__poc?.handle?.getCameraState()
    );
    expect(camera?.mode).toBe(linked.camera.mode);
    expect(camera?.epsg.x).toBeCloseTo(linked.camera.epsg.x, 0);
    expect(camera?.epsg.y).toBeCloseTo(linked.camera.epsg.y, 0);
    // the same direction (getCameraState gives it in (−180°, 180°])
    const turned =
      (camera?.headingDeg ?? Number.NaN) - linked.camera.headingDeg;
    expect((((turned % 360) + 540) % 360) - 180).toBeCloseTo(0, 0);

    await withFramesHeld(linkPage, async () => {
      await openMenu(linkPage);
      await linkPage.getByRole("tab", { name: "Mehr" }).click();
      await linkPage
        .getByRole("button", { name: /^Link zu dieser Ansicht kopieren/u })
        .click();
      await expect(
        linkPage.getByText("Link in die Zwischenablage kopiert")
      ).toBeVisible();
    });
    const copied = await linkPage.evaluate(
      async () => await navigator.clipboard.readText()
    );
    const url = new URL(copied);
    // the site's page with the view in its query and without this page's
    // QA knobs (`?scene=lite`)
    expect(url.pathname).toBe(SITE);
    expect([...url.searchParams.keys()]).toEqual(["snap"]);
    expect(url.hash).toBe("");
    const back = snapshotFromSearch(url.search);
    expect(back?.ok).toBe(true);
    if (back?.ok) {
      expect(back.snapshot.camera.epsg.x).toBeCloseTo(linked.camera.epsg.x, 0);
      expect(back.snapshot.date).toBe(linked.date);
    }
    expectNoErrors(linkErrors);

    // Leaving for the start page ends the scene: its teardown answers well
    // inside the page's cut-off (scene-client.ts WORKER_TEARDOWN_MS, 3 s),
    // not after three waited for the GPU's whole queue, and the start page
    // takes a click.
    await linkPage.evaluate(() => {
      const handle = window.__poc?.handle;
      if (!handle) {
        return;
      }
      const dispose = handle.dispose.bind(handle);
      handle.dispose = async () => {
        const started = performance.now();
        await dispose();
        (window as { leftMs?: number }).leftMs = performance.now() - started;
      };
    });
    await openMenu(linkPage);
    await linkPage.getByRole("link", { name: "Andere Stadt" }).click();
    await linkPage.waitForURL((at) => at.pathname === "/");
    const left = await linkPage.waitForFunction(
      () => (window as { leftMs?: number }).leftMs,
      undefined,
      { timeout: slow(10_000) }
    );
    const leftMs = await left.jsonValue();
    expect(leftMs).toBeLessThan(2000);
    // nothing failed on the way out but the timestamps' read-back three
    // logs once the device it waited on is gone (docs/rendering.md,
    // "Workarounds for upstream bugs")
    expect(linkErrors.page).toEqual([]);
    expect(
      linkErrors.console.filter(
        (line) =>
          !line.includes("WebGPUTimestampQueryPool: Error resolving queries")
      )
    ).toEqual([]);
    await linkPage.locator(`a[href="${SITE}"]`).first().click();
    await linkPage.waitForURL((at) => at.pathname === SITE);
    await context.close();
  });
});

test.describe("mobile", { tag: "@phone" }, () => {
  // Phone emulation: Chromium maps isMobile+hasTouch to coarse-pointer
  // media queries, which is what the touch UI keys off. This is the one place
  // the viewport is prescribed by the thing under test, so it keeps its own
  // context (and therefore its own boot).
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("touch UI: joystick, sheets, drag-look, double-tap travel, a tap asks", async ({
    page: phonePage,
  }) => {
    const phoneErrors = watchErrors(phonePage);

    await phonePage.goto(LITE);
    const phoneGl = await hasWebGpu(phonePage);
    if (process.env.CI) {
      expect(phoneGl).toBe(true);
    }
    // Conditional runtime skip — render assertions are meaningless without WebGPU.
    test.skip(!phoneGl, "WebGPU is genuinely unavailable in this environment");
    await phonePage.waitForFunction(
      () => window.__poc?.ready === true,
      undefined,
      {
        timeout: slow(120_000),
      }
    );

    // Everything up to the drag is the HUD alone: no scene frames needed.
    await withFramesHeld(phonePage, async () => {
      // Touch chrome instead of keyboard hints. The start view is aerial:
      // two fingers and the height slider; the joystick is for walking.
      await expect(
        phonePage.getByRole("button", { name: "Erkunden", exact: true })
      ).toBeVisible();
      await expect(phonePage.getByTestId("height-slider")).toBeVisible();
      await expect(phonePage.getByTestId("joystick")).toHaveCount(0);
      await expect(phonePage.getByText("WASD")).toHaveCount(0);

      // Demolish/insert live in the menu and on the card; they used to float
      // over the scene as well, on the screens with the least room.
      await expect(
        phonePage.getByRole("button", { name: "Abreißen" })
      ).toHaveCount(0);
      await expect(
        phonePage.getByRole("button", { name: "Einsetzen" })
      ).toHaveCount(0);

      // The hint bar fits the viewport (it wraps rather than being cut off) and
      // can be waved away — everything it says is in the menu too.
      const hintBar = phonePage.getByText("heran, umrunden").first();
      const hintBox = await hintBar.boundingBox();
      const viewport = phonePage.viewportSize();
      expect(hintBox && viewport).toBeTruthy();
      if (hintBox && viewport) {
        expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(viewport.width);
      }
      const dismiss = phonePage.getByRole("button", { name: "Verstanden" });
      await expect(dismiss).toBeVisible();
      await dismiss.tap();
      await expect(dismiss).toHaveCount(0);

      // The plane button — the F key's stand-in — lands you on foot, and the
      // joystick comes with it.
      const flyButton = phonePage.getByRole("button", { name: "Fliegen" });
      await expect(flyButton).toHaveAttribute("aria-pressed", "true");
      await flyButton.tap();
      // the mode is the scene's: it answers once its turn comes, which a
      // software-rendered compile in the worker can hold for seconds
      await expect(phonePage.getByTestId("joystick")).toBeVisible({
        timeout: slow(30_000),
      });
      await expect(phonePage.getByTestId("height-slider")).toHaveCount(0);
      await expect(flyButton).toHaveAttribute("aria-pressed", "false");
      expect(
        await phonePage.evaluate(
          () => window.__poc?.handle?.getCameraState().mode
        )
      ).toBe("walk");
      // walking has hints of its own
      await expect(phonePage.getByText("umsehen").first()).toBeVisible();
      await dismiss.tap();
      await expect(dismiss).toHaveCount(0);
    });

    // One-finger drag turns the view (synthetic touch pointer events; the
    // canvas handler ignores mouse pointers).
    const headingBefore = await phonePage.evaluate(
      () => window.__poc?.handle?.getPose().heading ?? 0
    );
    await dragAcrossCanvas(phonePage, "touch", 400);
    const headingAfter = await phonePage.evaluate(async () => {
      // the drag's turns reached the scene
      await window.__poc?.handle?.sync();
      return window.__poc?.handle?.getPose().heading ?? 0;
    });
    expect(Math.abs(headingAfter - headingBefore)).toBeGreaterThan(0.2);

    // Double-tap on the ground ahead travels there. Synthetic events with
    // back-to-back timestamps: under software rendering the main thread is
    // busy for >320 ms between two real taps, which a real device never is.
    const poseBefore = await phonePage.evaluate(() =>
      window.__poc?.handle?.getPose()
    );
    await phonePage.evaluate(() => {
      const canvas = document.querySelector("canvas[data-engine]");
      if (!canvas) {
        throw new Error("no scene canvas");
      }
      const fire = (type: string, pointerId: number) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId,
            pointerType: "touch",
            isPrimary: true,
            bubbles: true,
            clientX: 195,
            clientY: 650,
          })
        );
      fire("pointerdown", 50);
      fire("pointerup", 50);
      fire("pointerdown", 51);
      fire("pointerup", 51);
    });
    await phonePage.waitForFunction(
      (before) => {
        const pose = window.__poc?.handle?.getPose();
        if (!(pose && before)) {
          return false;
        }
        return (
          Math.abs(pose.epsgX - before.epsgX) > 1 ||
          Math.abs(pose.epsgY - before.epsgY) > 1
        );
      },
      poseBefore,
      { timeout: slow(15_000) }
    );

    // A tap asks the building under the finger, no mode needed (ADR 0042):
    // aim the screen centre at a roof and tap there. It asks once no second
    // tap can follow, which under software rendering comes late. The answer
    // is a bottom sheet the joystick makes room for.
    await aimAtBuilding(phonePage);
    await phonePage.evaluate(() => {
      const canvas = document.querySelector("canvas[data-engine]");
      if (!canvas) {
        throw new Error("no scene canvas");
      }
      const rect = canvas.getBoundingClientRect();
      for (const type of ["pointerdown", "pointerup"]) {
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 60,
            pointerType: "touch",
            isPrimary: true,
            bubbles: true,
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2,
          })
        );
      }
    });
    const sheet = phonePage.getByTestId("inquiry-card");
    await expect(sheet).toHaveAttribute("data-variant", "sheet", {
      timeout: slow(30_000),
    });
    await withFramesHeld(phonePage, async () => {
      // on foot again: the joystick waits until the sheet is gone
      await phonePage.evaluate(() =>
        window.__poc?.handle?.setMovementMode("walk")
      );
      await expect
        .poll(
          async () =>
            await phonePage.evaluate(
              () => window.__poc?.handle?.getCameraState().mode
            ),
          { timeout: slow(30_000) }
        )
        .toBe("walk");
      await expect(phonePage.getByTestId("joystick")).toHaveCount(0);
      // Folded: what it is and what one can do with it; "Angaben und
      // Quellen" unfolds the rest (the drawer's snap point, as a swipe up
      // would).
      await expect(sheet.getByTestId("card-views")).toBeVisible();
      const unfold = phonePage.getByRole("button", {
        name: "Angaben und Quellen",
      });
      await expect(unfold).toHaveAttribute("aria-expanded", "false");
      await unfold.tap();
      await expect(
        phonePage.getByRole("button", { name: "Angaben einklappen" })
      ).toHaveAttribute("aria-expanded", "true");
      await expect(sheet).toContainText("Kennung");
      await sheet.getByTestId("inquiry-data-toggle").tap();
      await expect(sheet).toContainText("Quelle: GeoSN");
      // The drawer's own close: it slides away, then the card is gone.
      await phonePage.getByRole("button", { name: "Karte schließen" }).tap();
      await expect(sheet).toHaveCount(0, { timeout: slow(10_000) });
      await expect(phonePage.getByTestId("joystick")).toBeVisible();
    });

    // Frag die Stadt is a sheet at the bottom (ask-sheet.tsx): above its
    // bar the scene's controls yield, its menu holds the way out.
    await phonePage.route(
      "**/api/schluessel",
      async (route) =>
        await route.fulfill({
          json: { ok: true, token: "", expires: Date.now() + 60_000 },
        })
    );
    await withFramesHeld(phonePage, async () => {
      await phonePage
        .getByRole("button", { name: /Fragen/u })
        .first()
        .tap();
      const dock = phonePage.getByTestId("ask-dock");
      await expect(dock).toHaveAttribute("data-variant", "sheet");
      await dock
        .getByTestId("ask-key")
        .fill("sk-ant-api03-0123456789abcdefghij");
      await dock.getByRole("button", { name: "Prüfen und loslegen" }).tap();
      await expect(dock.getByTestId("ask-input")).toBeVisible();
      await expect(dock.getByTestId("ask-status")).toBeVisible();
      await expect(phonePage.getByTestId("joystick")).toHaveCount(0);
      await dock.getByTestId("ask-more").tap();
      await phonePage
        .getByRole("button", { name: "Frag die Stadt schließen" })
        .tap();
      await expect(dock).toHaveCount(0);
      await expect(phonePage.getByTestId("joystick")).toBeVisible();
    });

    // The menu comes in as a sheet.
    await withFramesHeld(phonePage, async () => {
      await phonePage
        .getByRole("button", { name: "Erkunden", exact: true })
        .tap();
      // The Karte tab is what a drawer opens on; the tabbed structure
      // itself is asserted on the desktop page, which is already booted.
      await expect(phonePage.getByRole("region", { name: "Orte" })).toBeVisible(
        {
          timeout: slow(30_000),
        }
      );
    });

    expectNoErrors(phoneErrors);
  });
});

/**
 * The whole site streamed, still at the lite render cost: `&block=1` keeps
 * every tile in the tileset (scene-profile.ts). The specs above stream the
 * spawn tile alone, so this is the one that walks the multi-tile path — tile
 * events arriving while the spawn tile boots, dressings queued for several
 * tiles. A load event that throws there leaves `ready` false forever,
 * which is exactly what this waits on.
 */
test.describe("whole site streamed", () => {
  // A retry would start the same long boot again and run the job past
  // its budget, which cancels it without a report; a failure here should
  // report instead.
  test.describe.configure({ retries: 0 });

  test("several tiles load, dress and settle without errors", async ({
    browser,
  }) => {
    // Its own boot, and a longer one than the spawn-only specs: every tile
    // the spawn view reaches (five of the fifteen) with its terrain,
    // buildings and dressings — ~180 000 tree instances — all shaded on the
    // CPU. Measured at ~55 s to `ready` on a four-core machine at
    // SITE_VIEWPORT (2026-09-26: about 45 frames at 1.2 s each; ~155 s at
    // 800×600). On CI the runner decides more than the scene does: on
    // 2026-10-09 this test passed in 169–415 s over six runs, and the tree
    // that passed in 169 s on its pull request (#142) ran out of the 450 s
    // it had then on main, seven dressings built and one pending. So the
    // budget is set by the slowest runner seen, with room to spare: a red
    // job for a slow machine teaches nothing, while a real hang still fails.
    test.setTimeout(slow(270_000));
    const context = await browser.newContext({ viewport: SITE_VIEWPORT });
    const tilesPage = await context.newPage();
    const tilesErrors = watchErrors(tilesPage);
    try {
      await tilesPage.goto(`${LITE}&block=1`);
      const tilesGl = await hasWebGpu(tilesPage);
      if (process.env.CI) {
        expect(tilesGl).toBe(true);
      }
      test.skip(
        !tilesGl,
        "WebGPU is genuinely unavailable in this environment"
      );

      await tilesPage.waitForFunction(
        () => window.__poc?.ready === true,
        undefined,
        {
          timeout: slow(240_000),
        }
      );
      const stats = await tilesPage.evaluate(
        () => window.__poc?.stats?.layerStats
      );
      // More than the spawn tile is in view from the spawn pose: terrain and
      // buildings of at least one neighbour came through the stream.
      expect(stats?.terrain.meshes ?? 0).toBeGreaterThan(1);
      expect(stats?.city.meshes ?? 0).toBeGreaterThan(1);
      expect(stats?.vegetation.instances ?? 0).toBeGreaterThan(1000);

      expectNoErrors(tilesErrors);
    } finally {
      await context.close();
    }
  });
});
