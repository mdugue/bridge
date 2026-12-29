/**
 * `bun scripts/street-photos.ts <site> [--n N] [--seed S] [--skip FILE]`: the street
 * photos the model-fault check compares the twin with (docs/routines.md,
 * the `model-faults` skill). Picks N recent Panoramax photos spread over
 * the site — one per 400 m cell, the cells drawn by the seed (by default
 * the ISO week, so each week looks somewhere else) — and for each writes
 *
 * - `shots/foto-<site>-<n>.json`: a snapshot at the photo's pose (its
 *   place, the DGM1's ground + eye height, its heading turned to grid
 *   north, its lens, its time), which `bun run shots` renders;
 * - `street-photos/<site>/foto-<n>.jpg`: the photo (2048 px wide);
 * - `street-photos/<site>/pairs.json`: who took each photo, when, under
 *   which licence, and where it is on Panoramax.
 *
 * `--skip FILE` leaves out every photo whose Panoramax id stands anywhere
 * in that file's text (the reports of earlier weeks, as they are): the
 * newest photo of a cell stays the newest for months, and one week in
 * two picked photos an earlier report had compared already.
 *
 * Both folders are gitignored: the photos are CC BY-SA and stay out of
 * the repository. Panoramax only (ADR: no Google Street View; Mapillary's
 * poses were off by ~0.6 m in 2026-10).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gridConvergenceDeg, latLngToUtm, utmToLatLng } from "../lib/city/crs";
import { siteExtentOf } from "../lib/city/site-extent";
import { siteFromArgs } from "../sites";
import { readDgmFile } from "./dgm-cache";
import { siteDgm } from "./line-levels";

const ROOT = path.join(import.meta.dir, "..");
const API = "https://api.panoramax.xyz/api";
/** Eye height of a phone held up (m). */
const EYE_M = 1.6;
/** A phone's horizontal lens where the photo does not say (degrees). */
const PHONE_HFOV = 65;
/** The shots' canvas aspect (e2e/snapshot-shot.spec.ts: 1600 × 1000). */
const SHOT_ASPECT = 1.6;
/** One photo per cell of this size (m), so they spread over the site. */
export const CELL_M = 400;
/** Photos placed worse than this are no use for comparing (m). */
const MAX_ACCURACY_M = 6;

export interface PanoramaxItem {
  id: string;
  collection?: string;
  geometry: { coordinates: [number, number] };
  properties: {
    datetime: string;
    license?: string;
    "view:azimuth"?: number;
    "geovisio:producer"?: string;
    "pers:interior_orientation"?: { field_of_view?: number };
    "quality:horizontal_accuracy"?: number;
  };
  assets: { sd?: { href: string } };
}

/**
 * Accounts whose photos show one thing up close, not a street: MapComplete
 * uploads every app user's point-of-interest photo (a charger, a shop
 * window, a café's tables) under its own account. Three of the first run's
 * eight photos were these (2026-10-31), none showing a building whole.
 */
const CLOSE_UP_PRODUCERS = new Set(["mapcomplete"]);

/** Whether a photo can stand beside a render: a street, flat, aimed,
 *  well placed. */
export function usable(item: PanoramaxItem): boolean {
  const p = item.properties;
  const fov = p["pers:interior_orientation"]?.field_of_view;
  return (
    !CLOSE_UP_PRODUCERS.has(p["geovisio:producer"] ?? "") &&
    p["view:azimuth"] !== undefined &&
    item.assets.sd !== undefined &&
    (fov === undefined || fov < 180) &&
    (p["quality:horizontal_accuracy"] ?? 0) <= MAX_ACCURACY_M
  );
}

/** The vertical lens that shows the photo's width on the shot's canvas. */
export function verticalFov(hfov: number, aspect = SHOT_ASPECT): number {
  const half = (hfov * Math.PI) / 360;
  return (
    Math.round(
      ((2 * Math.atan(Math.tan(half) / aspect) * 180) / Math.PI) * 10
    ) / 10
  );
}

/** The ISO week of a day: "2026-W44". */
export function isoWeek(day: Date): string {
  const d = new Date(
    Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate())
  );
  const weekday = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - weekday);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - start) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** A small seeded shuffle (mulberry32 over the seed's hash). */
export function shuffled<T>(items: readonly T[], seed: string): T[] {
  let h = 1_779_033_703;
  for (const c of seed) {
    h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 3_432_918_353);
    h = (h << 13) | (h >>> 19);
  }
  let state = h >>> 0;
  const random = () => {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A cell of the site's grid, [minX, minY, maxX, maxY] in the CRS. */
export type Cell = [number, number, number, number];

/** The site's 400 m cells over its extent, in the seed's order. */
export function cellsInOrder(
  extent: [number, number, number, number],
  seed: string
): Cell[] {
  const cells: Cell[] = [];
  for (let x = extent[0]; x < extent[2]; x += CELL_M) {
    for (let y = extent[1]; y < extent[3]; y += CELL_M) {
      cells.push([
        x,
        y,
        Math.min(x + CELL_M, extent[2]),
        Math.min(y + CELL_M, extent[3]),
      ]);
    }
  }
  return shuffled(cells, seed);
}

/** The lat/lon box around a CRS box: all four corners (the grid is
 *  turned against the meridians, so two corners would cut strips off). */
export function lonLatBox(epsg: number, cell: Cell): number[] | null {
  const corners = [
    utmToLatLng(epsg, cell[0], cell[1]),
    utmToLatLng(epsg, cell[0], cell[3]),
    utmToLatLng(epsg, cell[2], cell[1]),
    utmToLatLng(epsg, cell[2], cell[3]),
  ];
  const lons: number[] = [];
  const lats: number[] = [];
  for (const corner of corners) {
    if (corner === null) {
      return null;
    }
    lons.push(corner.lng);
    lats.push(corner.lat);
  }
  return [
    Math.min(...lons),
    Math.min(...lats),
    Math.max(...lons),
    Math.max(...lats),
  ];
}

const PANORAMAX_ID =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu;

/** Every Panoramax id (a UUID) a text names, lower-cased. */
export function idsIn(text: string): Set<string> {
  return new Set(
    (text.match(PANORAMAX_ID) ?? []).map((id) => id.toLowerCase())
  );
}

/** The newest of a cell's usable photos inside it that `seen` does not
 *  name, or null. */
export function newestIn<T extends PanoramaxItem & { x: number; y: number }>(
  items: readonly T[],
  cell: Cell,
  seen: ReadonlySet<string> = new Set()
): T | null {
  let best: T | null = null;
  for (const item of items) {
    const inside =
      item.x >= cell[0] &&
      item.x < cell[2] &&
      item.y >= cell[1] &&
      item.y < cell[3];
    if (
      inside &&
      usable(item) &&
      !seen.has(item.id.toLowerCase()) &&
      // (as text: Panoramax writes `datetime` in UTC, "…+00:00", and the
      // local time apart, as `datetimetz`)
      (!best || item.properties.datetime > best.properties.datetime)
    ) {
      best = item;
    }
  }
  return best;
}

/** Cells the service may fail on in a row before the run gives up. */
const FAILS_IN_A_ROW = 5;

/**
 * One cell's photos since 2023 (a page: a cell rarely holds more), or
 * null where the service fails on it: that cell is skipped, not the run.
 */
async function searchCell(bbox: number[]): Promise<PanoramaxItem[] | null> {
  try {
    const r = await fetch(
      `${API}/search?bbox=${bbox.join(",")}&limit=200&datetime=2023-01-01T00:00:00Z/..`,
      { signal: AbortSignal.timeout(60_000) }
    );
    if (!r.ok) {
      process.stderr.write(`Panoramax: HTTP ${r.status}, Zelle übersprungen\n`);
      return null;
    }
    return ((await r.json()) as { features: PanoramaxItem[] }).features;
  } catch (error) {
    process.stderr.write(`Panoramax: ${String(error)}, Zelle übersprungen\n`);
    return null;
  }
}

/** A photo's file, or null where the service does not hand it out. */
async function photoBytes(href: string): Promise<Uint8Array | null> {
  try {
    const image = await fetch(href, { signal: AbortSignal.timeout(60_000) });
    return image.ok ? new Uint8Array(await image.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** The cells' newest photos, in the seed's order, until `n` are found. */
async function pickPhotos(
  epsg: number,
  cells: readonly Cell[],
  n: number,
  seen: ReadonlySet<string>
): Promise<{
  picked: (PanoramaxItem & { x: number; y: number })[];
  looked: number;
}> {
  const picked: (PanoramaxItem & { x: number; y: number })[] = [];
  let looked = 0;
  let failed = 0;
  for (const cell of cells) {
    // a service that keeps failing is down: the run ends with what it has
    if (picked.length >= n || failed >= FAILS_IN_A_ROW) {
      break;
    }
    const bbox = lonLatBox(epsg, cell);
    if (!bbox) {
      continue;
    }
    looked += 1;
    const found = await searchCell(bbox);
    failed = found ? 0 : failed + 1;
    const items = (found ?? []).flatMap((item) => {
      const [lon, lat] = item.geometry.coordinates;
      const p = latLngToUtm(epsg, lat, lon);
      return p ? [{ ...item, ...p }] : [];
    });
    const best = newestIn(items, cell, seen);
    if (best) {
      picked.push(best);
    }
  }
  return { picked, looked };
}

async function main() {
  const { site, rest } = siteFromArgs(process.argv.slice(2));
  const flag = (name: string) => {
    const at = rest.indexOf(name);
    return at === -1 ? undefined : rest[at + 1];
  };
  const n = Number(flag("--n") ?? 8);
  const seed = flag("--seed") ?? isoWeek(new Date());
  const skip = flag("--skip");
  const seen = skip ? idsIn(readFileSync(skip, "utf-8")) : new Set<string>();
  const manifestPath = path.join(ROOT, "public/data", site.id, "manifest.json");
  if (!existsSync(manifestPath)) {
    throw new Error(
      `${site.id} is not prepared (no public/data/${site.id}): run \`bun scripts/prepare-sites.ts ${site.id}\` first`
    );
  }
  const { epsg } = site.provider;
  // twice as many as asked: a pair without ground or photo is replaced
  const { picked, looked } = await pickPhotos(
    epsg,
    cellsInOrder(siteExtentOf(site), seed),
    2 * n,
    seen
  );
  const heightAt = await siteDgm(
    site,
    async (tif, tfw) => await readDgmFile(tif, tfw, "native")
  );
  const manifest = JSON.parse(readFileSync(manifestPath, "utf-8")) as {
    files: Record<string, string>;
  };
  const tileset = JSON.parse(
    readFileSync(
      path.join(ROOT, "public/data", site.id, manifest.files["tileset.json"]),
      "utf-8"
    )
  ) as { extras: { offset: { cx: number; cy: number } } };
  const { cx, cy } = tileset.extras.offset;
  const photos = path.join(ROOT, "street-photos", site.id);
  mkdirSync(photos, { recursive: true });
  mkdirSync(path.join(ROOT, "shots"), { recursive: true });
  const pairs: Record<string, string | boolean>[] = [];
  for (const item of picked) {
    if (pairs.length >= n) {
      break;
    }
    const ground = heightAt(item.x, item.y);
    if (ground === null) {
      continue;
    }
    const [lon, lat] = item.geometry.coordinates;
    const p = item.properties;
    const convergence = gridConvergenceDeg(epsg, lat, lon) ?? 0;
    const heading =
      ((((p["view:azimuth"] ?? 0) + convergence) % 360) + 360) % 360;
    const hfov = p["pers:interior_orientation"]?.field_of_view ?? PHONE_HFOV;
    const name = `foto-${site.id}-${String(pairs.length + 1).padStart(2, "0")}`;
    const snapshot = {
      v: 1,
      camera: {
        epsg: {
          x: Math.round(item.x * 10) / 10,
          y: Math.round(item.y * 10) / 10,
        },
        pos: { x: item.x - cx, y: ground + EYE_M, z: -(item.y - cy) },
        headingDeg: Math.round(heading * 10) / 10,
        pitchDeg: 0,
        fov: verticalFov(hfov),
        mode: "walk",
      },
      date: p.datetime,
      look: { style: "pastel" },
    };
    // a pair needs its photo: without one, no snapshot and no render
    const { sd } = item.assets;
    const bytes = sd ? await photoBytes(sd.href) : null;
    if (!bytes) {
      continue;
    }
    writeFileSync(path.join(photos, `${name}.jpg`), bytes);
    writeFileSync(
      path.join(ROOT, "shots", `${name}.json`),
      JSON.stringify(snapshot)
    );
    pairs.push({
      name,
      snapshot: `shots/${name}.json`,
      render: `shots/${name}.png`,
      photo: `street-photos/${site.id}/${name}.jpg`,
      panoramax: item.collection
        ? `${API}/collections/${item.collection}/items/${item.id}`
        : `${API}/search?ids=${item.id}`,
      taken: p.datetime,
      by: p["geovisio:producer"] ?? "unbekannt",
      licence: p.license ?? "CC-BY-SA-4.0",
      lensAssumed: p["pers:interior_orientation"]?.field_of_view === undefined,
    });
  }
  writeFileSync(
    path.join(photos, "pairs.json"),
    `${JSON.stringify({ seed, pairs }, null, 2)}\n`
  );
  process.stdout.write(
    `${pairs.length} Fotos aus ${looked} Zellen für ${site.name}, Woche ${seed}: street-photos/${site.id}/pairs.json\n`
  );
}

if (import.meta.main) {
  await main();
}
