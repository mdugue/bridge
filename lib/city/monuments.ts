/**
 * How the monument layer sizes and seats what pipeline/bake/monuments.py
 * writes: the basin levels over sloping ground, a jet's height, where the
 * jets around a sculpture stand, the smoothed surface of a measured
 * relief, and the markers of monuments nothing measured. Plain numbers in,
 * plain numbers out. No THREE, no DOM.
 */
import * as PMath from "./portable-math";
import { SINK } from "./ground-join";
import type {
  FountainStyle,
  MonumentFeature,
  MonumentForm,
  MonumentKind,
  ReliefGrid,
} from "./features";
import { yawOfBearing } from "./furniture";
import type { Point2 } from "./polyline";

/** A fountain without an outline (a DLM point, an OSM node): its basin radius (m). */
export const POINT_BASIN_R = 2.2;
/** A point fountain this small (m, its radius `r`: a drinking fountain, a
 *  stone block) stands waist-high, its jet a small spout. */
const SMALL_BASIN_R = 1;
const SMALL_RIM_H = 0.8;
const SMALL_JET = 0.3;
/** Rim height above the highest ground under the basin (m), per style. */
const RIM_H: Record<FountainStyle, number> = {
  basin: 0.35,
  pool: 0.2,
  splash: 0,
};
/** The water stands this far below the rim's top (m). */
const FREEBOARD = 0.08;
/** The rim's footing reaches this far below the lowest ground (m): on a slope
 *  the uphill side must not float. */
const FOOTING = 0.3;
/** Wet paving of a splash pad: just above the ground so it does not z-fight. */
const SPLASH_LIFT = 0.03;
const JET_MIN = 1.2;
const JET_MAX = 4.5;
const SPLASH_JET = 1;

export interface BasinLevels {
  /** bottom of the rim (world Y) */
  base: number;
  /** top of the rim; equals `water` for a splash pad (no rim) */
  rim: number;
  water: number;
}

/** A point fountain's basin radius (m): its baked `r` (a drinking
 *  fountain, a stone block), else the default basin's. */
export function pointBasinRadius(r: number | undefined): number {
  return r !== undefined && r > 0 ? r : POINT_BASIN_R;
}

/** Whether a point basin of this radius is a small one (`SMALL_BASIN_R`). */
export function smallBasin(r: number): boolean {
  return r < SMALL_BASIN_R;
}

/** The basin's levels from the ground under its outline (m, world Y); a
 *  small one (`smallBasin`) stands waist-high. */
export function basinLevels(
  ground: readonly number[],
  style: FountainStyle,
  small = false
): BasinLevels | null {
  const valid = ground.filter((h) => Number.isFinite(h));
  if (valid.length === 0) {
    return null;
  }
  const low = Math.min(...valid);
  const high = Math.max(...valid);
  if (style === "splash") {
    const water = high + SPLASH_LIFT;
    return { base: low - FOOTING, rim: water, water };
  }
  const rim = high + (small ? SMALL_RIM_H : RIM_H[style]);
  return { base: low - FOOTING, rim, water: rim - FREEBOARD };
}

/** A jet's height (m): larger basins throw higher, pools stay still, a
 *  small basin's spout is a hand's height. */
export function jetHeight(
  areaM2: number,
  style: FountainStyle,
  small = false
): number {
  if (style === "pool") {
    return 0;
  }
  if (style === "splash") {
    return SPLASH_JET;
  }
  if (small) {
    return SMALL_JET;
  }
  const h = 0.3 * Math.sqrt(Math.max(areaM2, 0));
  return Math.min(Math.max(h, JET_MIN), JET_MAX);
}

/** The first and the last day the fountains run (month 1–12, day): mid-April
 *  to the end of October, as a city turns its fountains on after the frosts
 *  and drains them before the first. */
const FOUNTAIN_SEASON = { from: [4, 15], to: [10, 31] } as const;

/** Whether the fountains' jets run on this date (the scene's local day): by
 *  its month and day, so a leap year or a clock change moves no end. */
export function fountainsRun(date: Date): boolean {
  const day = (date.getMonth() + 1) * 100 + date.getDate();
  const { from, to } = FOUNTAIN_SEASON;
  return day >= from[0] * 100 + from[1] && day <= to[0] * 100 + to[1];
}

/** Shoelace area (m²) of a ring (closed or not). */
export function ringArea(ring: readonly Point2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    sum += x0 * y1 - x1 * y0;
  }
  return Math.abs(sum) / 2;
}

/** The ring's vertex mean — the centre a figure and the jets gather round. */
export function ringCentre(ring: readonly Point2[]): Point2 {
  const open = openRing(ring);
  let x = 0;
  let y = 0;
  for (const [px, py] of open) {
    x += px;
    y += py;
  }
  return [x / open.length, y / open.length];
}

/** A GeoJSON ring without its closing duplicate vertex. */
export function openRing(ring: readonly Point2[]): Point2[] {
  const n = ring.length;
  if (n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1]) {
    return ring.slice(0, -1);
  }
  return ring.slice();
}

/** Even-odd point-in-polygon test. */
export function insideRing(p: Point2, ring: readonly Point2[]): boolean {
  let inside = false;
  const [x, y] = p;
  let j = ring.length - 1;
  for (let i = 0; i < ring.length; i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
    j = i;
  }
  return inside;
}

/**
 * Where the jets stand. A plain fountain has one in the middle; one with a
 * figure has four around it, at 45 % of the basin's equivalent radius, each
 * kept only when it lands on the water (an elongated or bent basin loses
 * the ones that would spray onto the paving).
 */
export function jetPlaces(
  centre: Point2,
  areaM2: number,
  figure: boolean,
  water: readonly Point2[] | null
): Point2[] {
  if (!figure) {
    return [centre];
  }
  const r = 0.45 * Math.sqrt(areaM2 / Math.PI);
  const around: Point2[] = [0, 1, 2, 3].map((k) => {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    return [centre[0] + r * PMath.cos(a), centre[1] + r * PMath.sin(a)];
  });
  return water ? around.filter((p) => insideRing(p, water)) : around;
}

/**
 * A monument nothing measured (too small for the 1 m surface model, or under
 * a tree) and nothing names the form of: an abstract marker in the scene's
 * clay — a rounded pillar for a statue, a low slab for a stone, a slender
 * shaft for a column. No figure pretends to know what stands there (m).
 */
export const MARKER_SHAPE: Record<
  Exclude<MonumentKind, "fountain">,
  { depth: number; height: number; width: number }
> = {
  statue: { width: 0.7, depth: 0.7, height: 2.2 },
  stone: { width: 0.9, depth: 0.32, height: 1 },
  column: { width: 0.5, depth: 0.5, height: 4.5 },
};

/** The clay solids a marker is built of: a rounded pillar (a capsule
 *  stretched), a block, a tapering four-sided needle and a round shaft. */
export type MarkerSolid = "block" | "needle" | "pillar" | "shaft";

/** One solid of a marker: its size (m) and how far above the ground its
 *  foot stands (`lift`, m). */
export interface MarkerPiece {
  depth: number;
  height: number;
  lift: number;
  solid: MarkerSolid;
  width: number;
}

/**
 * The markers of the forms OSM names (lib/city/features.ts `MonumentForm`),
 * still abstract and in clay — the parts every such monument has, at the
 * size such monuments have, never a figure: a statue is a body-sized
 * pillar on its pedestal, a bust a head-sized one on a slender plinth, a
 * free sculpture a broad mass without one, a stele an upright slab, a
 * memorial stone a low rounded block, an obelisk a needle on its base, a
 * column a round shaft on its pedestal under a capital slab. A `plate` is
 * no form OSM names: a free sculpture of sheet metal (`sheetMetal`).
 */
const FORM_PIECES: Record<MonumentForm | "plate", readonly MarkerPiece[]> = {
  statue: [
    { solid: "block", width: 1.1, depth: 1.1, height: 1.6, lift: 0 },
    { solid: "pillar", width: 0.62, depth: 0.5, height: 1.9, lift: 1.6 },
  ],
  bust: [
    { solid: "block", width: 0.5, depth: 0.5, height: 1.35, lift: 0 },
    { solid: "pillar", width: 0.5, depth: 0.42, height: 0.7, lift: 1.35 },
  ],
  sculpture: [{ solid: "pillar", width: 1.1, depth: 0.85, height: 2, lift: 0 }],
  plate: [{ solid: "block", width: 1.1, depth: 0.15, height: 2, lift: 0 }],
  stele: [{ solid: "block", width: 0.75, depth: 0.25, height: 1.9, lift: 0 }],
  stone: [{ solid: "pillar", width: 1.3, depth: 0.9, height: 0.95, lift: 0 }],
  obelisk: [
    { solid: "block", width: 1.5, depth: 1.5, height: 0.7, lift: 0 },
    { solid: "needle", width: 0.85, depth: 0.85, height: 5.3, lift: 0.7 },
  ],
  column: [
    { solid: "block", width: 2.4, depth: 2.4, height: 1.8, lift: 0 },
    { solid: "shaft", width: 0.9, depth: 0.9, height: 8.6, lift: 1.8 },
    { solid: "block", width: 1.3, depth: 1.3, height: 0.6, lift: 10.4 },
  ],
};

/** Materials a sculptor cuts and welds from sheets. Bronze is not one: it
 *  is cast, and a cast figure is a body. */
const SHEET_METALS = new Set(["Metall", "Stahl", "Edelstahl", "Eisen"]);

/** Whether a monument's `material` (German, comma-separated) is sheet
 *  metal alone. */
export function sheetMetal(material: string | undefined): boolean {
  return material?.split(",").every((m) => SHEET_METALS.has(m.trim())) ?? false;
}

/** A tagged height scales a form by at most this much either way. */
const HEIGHT_SCALE: readonly [number, number] = [0.4, 3];
/** How tall a column or an obelisk may stand (m) — the most a slim shaft
 *  the bake measures (monuments.py `FORM_RANGE`): the Friedensengel's
 *  36.6 m, the Karolinenplatz's obelisk tagged 29 m. Taller than
 *  HEIGHT_SCALE allows, it grows in height alone: its girth stays at
 *  HEIGHT_SCALE's most. */
const SLENDER_MAX_M: Partial<Record<MonumentForm, number>> = {
  column: 40,
  obelisk: 35,
};

/**
 * The solids of a monument's marker: its form's, scaled to a tagged
 * height (whole, so a 13 m obelisk is a broad one too; a column or an
 * obelisk beyond HEIGHT_SCALE in height alone), else the plain marker of
 * its kind.
 */
export function markerPieces(
  kind: Exclude<MonumentKind, "fountain">,
  form?: MonumentForm | "plate",
  height?: number
): MarkerPiece[] {
  const pieces: readonly MarkerPiece[] = (form ? FORM_PIECES[form] : null) ?? [
    {
      ...MARKER_SHAPE[kind],
      lift: 0,
      solid: kind === "stone" ? "block" : "pillar",
    },
  ];
  const top = Math.max(...pieces.map((p) => p.lift + p.height));
  const slender = form && form !== "plate" ? SLENDER_MAX_M[form] : undefined;
  const most = slender
    ? Math.max(slender / top, HEIGHT_SCALE[1])
    : HEIGHT_SCALE[1];
  const k =
    height && height > 0
      ? Math.min(Math.max(height / top, HEIGHT_SCALE[0]), most)
      : 1;
  const girth = Math.min(k, HEIGHT_SCALE[1]);
  return pieces.map((p) => ({
    solid: p.solid,
    width: p.width * girth,
    depth: p.depth * girth,
    height: p.height * k,
    lift: p.lift * k,
  }));
}

/** Samples per metre of a smoothed relief (0.25 m). */
export const RELIEF_SUB = 4;
/** Below this the smoothed relief sinks under the ground (m), so its fringe
 *  does not lie on the paving as a film. */
const RELIEF_FLOOR = 0.08;
const RELIEF_SINK = -SINK.relief;

export interface ReliefSurface {
  /** heights above ground (m) at the samples, row-major from the north */
  heights: Float32Array;
  /** projected coordinates of sample (0, 0) — the north-west corner */
  north: number;
  west: number;
  cols: number;
  rows: number;
  /** sample spacing (m) */
  step: number;
}

/** The baked 1 m cell at (row, col), 0 outside the grid. */
function cellAt(r: ReliefGrid, row: number, col: number): number {
  if (row < 0 || col < 0 || row >= r.rows || col >= r.cols) {
    return 0;
  }
  return (r.dm[row * r.cols + col] ?? 0) / 10;
}

/** Bilinear between the cell centres at a point `dx`, `dy` metres east and
 *  south of the grid's north-west corner. */
function bilinear(r: ReliefGrid, dx: number, dy: number): number {
  const fx = dx - 0.5;
  const fy = dy - 0.5;
  const c0 = Math.floor(fx);
  const r0 = Math.floor(fy);
  const tx = fx - c0;
  const ty = fy - r0;
  const top = cellAt(r, r0, c0) * (1 - tx) + cellAt(r, r0, c0 + 1) * tx;
  const bottom =
    cellAt(r, r0 + 1, c0) * (1 - tx) + cellAt(r, r0 + 1, c0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

/** One [1, 2, 1] / 4 pass along rows (`dx` 1) or columns (`dx` = cols). */
function blurPass(
  src: Float32Array<ArrayBuffer>,
  cols: number,
  rows: number,
  alongRows: boolean
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(src.length);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const i = r * cols + c;
      const [a, b] = alongRows
        ? [c > 0 ? src[i - 1] : 0, c < cols - 1 ? src[i + 1] : 0]
        : [r > 0 ? src[i - cols] : 0, r < rows - 1 ? src[i + cols] : 0];
      out[i] = (a + 2 * src[i] + b) / 4;
    }
  }
  return out;
}

/**
 * The measured relief as a smooth surface: the 1 m cells interpolated to
 * `RELIEF_SUB` samples per metre and softened once with a small binomial
 * kernel, so the stair-stepped laser grid reads as one modelled form. The
 * fringe below `RELIEF_FLOOR` drops under the ground.
 */
export function reliefSurface(r: ReliefGrid): ReliefSurface {
  const step = 1 / RELIEF_SUB;
  const cols = r.cols * RELIEF_SUB + 1;
  const rows = r.rows * RELIEF_SUB + 1;
  let heights = new Float32Array(cols * rows);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      heights[row * cols + col] = bilinear(r, col * step, row * step);
    }
  }
  for (let pass = 0; pass < 1; pass += 1) {
    heights = blurPass(heights, cols, rows, true);
    heights = blurPass(heights, cols, rows, false);
  }
  for (let i = 0; i < heights.length; i += 1) {
    if (heights[i] < RELIEF_FLOOR) {
      heights[i] = RELIEF_SINK;
    }
  }
  return { heights, north: r.north, west: r.west, cols, rows, step };
}

/**
 * Whether a projected point stands on a measured relief (a cell the bake
 * kept). The canopy bake reads the same DOM1 and plants a "tree" on any
 * tall enough texel in a park — a statue there included; where the DLM
 * names a monument and its body was measured, the monument wins.
 */
export function onRelief(
  reliefs: readonly ReliefGrid[],
  x: number,
  y: number
): boolean {
  for (const r of reliefs) {
    const col = Math.floor(x - r.west);
    const row = Math.floor(r.north - y);
    if (cellAt(r, row, col) > 0) {
      return true;
    }
  }
  return false;
}

/** A stable yaw (radians) from a position, so statues do not all face north
 *  and do not turn on reload. */
export function yawOf(x: number, y: number): number {
  const s = PMath.sin(x * 12.9898 + y * 78.233) * 43_758.5453;
  return (s - Math.floor(s)) * Math.PI * 2;
}

/**
 * A material's tone (sRGB), muted into the clay's palette: an abstraction
 * of what the eye takes from a monument at a distance — warm sandstone,
 * grey granite, bronze's dark green-brown patina, copper's verdigris, a
 * soft gold — never a texture. A material without one (glass, plastic,
 * ceramic: too varied to name a colour) stays in clay.
 */
export const MATERIAL_TONE: Readonly<Record<string, number>> = {
  Sandstein: 0xe2_cf_ac,
  Stein: 0xe3_de_d4,
  Kalkstein: 0xe8_e2_d3,
  Marmor: 0xf1_ee_e8,
  Granit: 0xb8_b5_b0,
  Diabas: 0x8f_91_8f,
  Porphyr: 0xc0_94_87,
  Beton: 0xcd_ca_c3,
  Ziegel: 0xc8_90_7a,
  Holz: 0xb9_9c_7c,
  Porzellan: 0xf4_f3_f0,
  Bronze: 0x7f_8c_6e,
  Kupfer: 0x86_b2_9d,
  Gold: 0xd8_b4_5a,
  Blattgold: 0xd8_b4_5a,
  Messing: 0xc9_ae_72,
  Metall: 0xa9_ae_b3,
  Stahl: 0xa9_ae_b3,
  Edelstahl: 0xb9_bd_c1,
  Eisen: 0x7d_80_84,
  Gusseisen: 0x7d_80_84,
};

/** What shows of a figure's materials, the most striking first: gilding
 *  over the copper under it, a metal over its stone. */
const FIGURE_ORDER = [
  "Blattgold",
  "Gold",
  "Kupfer",
  "Bronze",
  "Messing",
  "Edelstahl",
  "Stahl",
  "Metall",
  "Gusseisen",
  "Eisen",
];
/** What a pedestal is built of. */
const BASE_MATERIALS = new Set([
  "Sandstein",
  "Stein",
  "Kalkstein",
  "Marmor",
  "Granit",
  "Diabas",
  "Porphyr",
  "Beton",
  "Ziegel",
]);

/** The tones of a monument (sRGB): its figure's and its pedestal's;
 *  `null` where nothing names one (clay). */
export interface MarkerTones {
  base: number | null;
  figure: number | null;
}

/**
 * A monument's tones from its materials ("Bronze, Granit"): the figure
 * takes the most striking metal, else the first material named; the
 * pedestal the first stone named — else, where only metals are named,
 * clay (nothing says what it stands on), and where only one stone is,
 * that stone (a sandstone statue on its sandstone base).
 */
export function markerTones(material?: string): MarkerTones {
  const names = (material ?? "")
    .split(",")
    .map((n) => n.trim())
    .filter((n) => n in MATERIAL_TONE);
  if (names.length === 0) {
    return { base: null, figure: null };
  }
  const figure = FIGURE_ORDER.find((n) => names.includes(n)) ?? names[0];
  const base = names.find((n) => BASE_MATERIALS.has(n));
  return {
    figure: MATERIAL_TONE[figure],
    base: base ? MATERIAL_TONE[base] : null,
  };
}

/** A measured relief this tall (m) is a figure on a pedestal: its upper
 *  part takes the figure's tone, its lower the pedestal's. */
export const PEDESTAL_RELIEF_M = 3;
/** Where on such a relief the figure begins (a share of its height): the
 *  Goldener Reiter's pedestal ends at 4.6 of 8.5 m in the laser scan. */
export const FIGURE_FROM = 0.55;
/** The blend between pedestal and figure (m). */
const FIGURE_BLEND = 0.4;

/**
 * How much of the figure's tone a relief vertex takes (0 the pedestal's,
 * 1 the figure's) at `h` above the ground, on a relief `top` tall: a low
 * relief is all figure, a tall one a figure above `FIGURE_FROM` of its
 * height.
 */
export function figureShare(h: number, top: number): number {
  if (top < PEDESTAL_RELIEF_M) {
    return 1;
  }
  const t = (h - top * FIGURE_FROM) / FIGURE_BLEND + 0.5;
  return Math.min(Math.max(t, 0), 1);
}

/** A measured monument as composed solids: where it stands (projected,
 *  the measured footprint's centre), which way its long axis runs (the
 *  yaw a marker's width lies along) and its pieces, each `along` metres
 *  off the centre on that axis. */
export interface MeasuredMarker {
  centre: Point2;
  pieces: (MarkerPiece & { along: number })[];
  yaw: number;
}

/** The 1 m cells overstate a body by about half a cell all round. */
const CELL_SHRINK = 0.85;
/** …and a pedestal more: its cells' fringe is the figure's overhang and
 *  the base's mouldings (the Goldener Reiter's measures 5.6 × 3.6 m). */
const PEDESTAL_SHRINK = 0.72;
/** A relief this tall (m) with this many cells is a figure on a pedestal. */
const COMPOSED_MIN_H = 3;
const COMPOSED_MIN_CELLS = 6;
/** A figure at least this much longer than wide, and this long (m), lies
 *  along its pedestal (a horse and rider, a reclining figure): a body
 *  along the axis with an upright mass on it. */
const LONG_FIGURE = 1.6;
const LONG_FIGURE_M = 2.5;

interface Cell {
  h: number;
  x: number;
  y: number;
}

function reliefCells(r: ReliefGrid): Cell[] {
  const cells: Cell[] = [];
  for (let row = 0; row < r.rows; row += 1) {
    for (let col = 0; col < r.cols; col += 1) {
      const h = (r.dm[row * r.cols + col] ?? 0) / 10;
      if (h > 0) {
        cells.push({ h, x: r.west + col + 0.5, y: r.north - row - 0.5 });
      }
    }
  }
  return cells;
}

/** The cells' principal axis (radians, east = 0, counter-clockwise). */
function principalAxis(cells: readonly Cell[]): number {
  const n = cells.length;
  const mx = cells.reduce((s, c) => s + c.x, 0) / n;
  const my = cells.reduce((s, c) => s + c.y, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const c of cells) {
    sxx += (c.x - mx) ** 2;
    syy += (c.y - my) ** 2;
    sxy += (c.x - mx) * (c.y - my);
  }
  return 0.5 * PMath.atan2(2 * sxy, sxx - syy);
}

/** The cells' extent along and across `axis`: its centre (projected),
 *  length and width (m, the cells' full squares). */
function extent(
  cells: readonly Cell[],
  axis: number
): { centre: Point2; length: number; width: number } {
  const ux = PMath.cos(axis);
  const uy = PMath.sin(axis);
  let a0 = Infinity;
  let a1 = -Infinity;
  let b0 = Infinity;
  let b1 = -Infinity;
  for (const c of cells) {
    const a = c.x * ux + c.y * uy;
    const b = -c.x * uy + c.y * ux;
    a0 = Math.min(a0, a);
    a1 = Math.max(a1, a);
    b0 = Math.min(b0, b);
    b1 = Math.max(b1, b);
  }
  const a = (a0 + a1) / 2;
  const b = (b0 + b1) / 2;
  return {
    centre: [a * ux - b * uy, a * uy + b * ux],
    length: a1 - a0 + 1,
    width: b1 - b0 + 1,
  };
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The figure on a pedestal: the pedestal at the cells' median height
 *  (its top dominates a 1 m grid), the figure the cells well above it. */
function composed(
  cells: readonly Cell[],
  axis: number,
  top: number
): MeasuredMarker | null {
  const whole = extent(cells, axis);
  const pedestal = median(cells.map((c) => c.h));
  const figureCells = cells.filter(
    (c) => c.h >= pedestal + 0.3 * (top - pedestal)
  );
  const figureH = top - pedestal;
  if (figureCells.length < 2 || figureH < 1 || pedestal < 1) {
    return null;
  }
  const fig = extent(figureCells, axis);
  const ux = PMath.cos(axis);
  const uy = PMath.sin(axis);
  const along =
    (fig.centre[0] - whole.centre[0]) * ux +
    (fig.centre[1] - whole.centre[1]) * uy;
  const base: MarkerPiece & { along: number } = {
    solid: "block",
    width: whole.length * PEDESTAL_SHRINK,
    depth: Math.max(whole.width * PEDESTAL_SHRINK, 1),
    height: pedestal,
    lift: 0,
    along: 0,
  };
  const figLength = fig.length * CELL_SHRINK;
  const figWidth = Math.max(fig.width * CELL_SHRINK * 0.7, 0.6);
  const lying =
    figLength >= LONG_FIGURE_M && figLength >= LONG_FIGURE * figWidth;
  const figure: (MarkerPiece & { along: number })[] = lying
    ? [
        {
          solid: "block",
          // the figure's lower parts (a horse's head and tail) fall under
          // the cut: the body spans most of the pedestal
          width: Math.max(figLength * 0.85, base.width * 0.65),
          depth: Math.min(figWidth, 1.1),
          height: figureH * 0.55,
          lift: pedestal - 0.05,
          along,
        },
        {
          solid: "pillar",
          width: 0.62,
          depth: 0.5,
          height: figureH * 0.5,
          lift: pedestal + figureH * 0.5,
          along,
        },
      ]
    : [
        {
          solid: "pillar",
          width: Math.min(figLength * 0.7, 1.4),
          depth: Math.min(figWidth, 1.1),
          height: figureH + 0.1,
          lift: pedestal - 0.1,
          along,
        },
      ];
  // the figure stands on its pedestal, never over its edge
  for (const f of figure) {
    const room = Math.max((base.width - f.width) / 2, 0);
    f.along = Math.min(Math.max(f.along, -room), room);
  }
  return { centre: whole.centre, yaw: axis, pieces: [base, ...figure] };
}

/**
 * A measured monument (not a fountain's sculpture) as a few clean solids
 * instead of its smoothed 1 m surface, which read as a heap. A relief
 * tall and broad enough is a pedestal at its measured footprint and
 * height with the figure on it (`composed`: lying along the axis where it
 * is long — a horse and rider — else upright); else the form OSM names,
 * at the measured height and along the measured axis (an obelisk or a
 * stele always); else one mass at the footprint and height (a slender
 * pillar where it is taller than long, a block where not). Still never a
 * figure.
 */
export function measuredMarker(
  r: ReliefGrid,
  kind: Exclude<MonumentKind, "fountain">,
  form?: MonumentForm
): MeasuredMarker | null {
  const cells = reliefCells(r);
  if (cells.length === 0) {
    return null;
  }
  const top = Math.max(...cells.map((c) => c.h));
  const axis = principalAxis(cells);
  const whole = extent(cells, axis);
  const slender = form === "obelisk" || form === "stele" || form === "column";
  if (!slender && top >= COMPOSED_MIN_H && cells.length >= COMPOSED_MIN_CELLS) {
    const c = composed(cells, axis, top);
    if (c) {
      return c;
    }
  }
  if (form) {
    return {
      centre: whole.centre,
      yaw: axis,
      pieces: markerPieces(kind, form, top).map((p) => ({ ...p, along: 0 })),
    };
  }
  const length = whole.length * CELL_SHRINK * 0.8;
  const width = Math.max(whole.width * CELL_SHRINK * 0.8, 0.4);
  return {
    centre: whole.centre,
    yaw: axis,
    pieces: [
      {
        solid: top > length && length < 2 ? "pillar" : "block",
        width: length,
        depth: width,
        height: top,
        lift: 0,
        along: 0,
      },
    ],
  };
}

/**
 * A monument's solids where it stands: its measured relief composed
 * (`measuredMarker`), else the marker of its form or kind at its point —
 * at its tagged height, else the height measured in the open (`hm`) —,
 * a free sculpture of sheet metal as an upright plate, facing the bearing the bake gave it (`a`: its square's centre or its
 * nearest way), else turned by a stable hash.
 */
export function monumentMarker(
  props: MonumentFeature["properties"],
  kind: Exclude<MonumentKind, "fountain">,
  [x, y]: Point2
): MeasuredMarker {
  const measured = props?.relief
    ? measuredMarker(props.relief, kind, props.form)
    : null;
  if (measured) {
    return measured;
  }
  const a = props?.a;
  const form =
    props?.form === "sculpture" && sheetMetal(props.material)
      ? "plate"
      : props?.form;
  return {
    centre: [x, y],
    yaw:
      typeof a === "number" && Number.isFinite(a)
        ? yawOfBearing(a)
        : yawOf(x, y),
    pieces: markerPieces(kind, form, props?.height ?? props?.hm).map((p) => ({
      ...p,
      along: 0,
    })),
  };
}

/** The sculpture a fountain's figure stands as where a winter housing hid
 *  it from the surface model (`cover`): the free sculpture's marker. */
export function coveredFigure(): MarkerPiece[] {
  return markerPieces("statue", "sculpture");
}

/**
 * How a monument's part is finished, for its surface (the shader's
 * `iFinish`): plain clay, dressed stone (ashlar courses and joints, a
 * pedestal), worked stone (a stone figure: mottled, no joints), patinated
 * metal (bronze, copper: a mottled patina with a soft sheen) or gilding (a
 * warm sheen). Numbers, as the instance attribute carries them.
 */
export const FINISH = {
  clay: 0,
  dressed: 1,
  worked: 2,
  patina: 3,
  gilded: 4,
} as const;
export type Finish = (typeof FINISH)[keyof typeof FINISH];

const GILDED = new Set(["Blattgold", "Gold"]);
const STONE = new Set([...BASE_MATERIALS, "Porzellan"]);

/**
 * A part's finish: a pedestal is masonry, named or not (nearly every one
 * is); a figure is what its most striking material is — gilding, a metal,
 * a stone — else clay.
 */
export function partFinish(
  material: string | undefined,
  pedestal: boolean
): Finish {
  if (pedestal) {
    return FINISH.dressed;
  }
  const names = (material ?? "").split(",").map((n) => n.trim());
  if (names.some((n) => GILDED.has(n))) {
    return FINISH.gilded;
  }
  if (names.some((n) => FIGURE_ORDER.includes(n))) {
    return FINISH.patina;
  }
  return names.some((n) => STONE.has(n)) ? FINISH.worked : FINISH.clay;
}

/**
 * A pedestal as masonry is built: a plinth course a little wider at its
 * foot, the shaft, and a cap slab projecting under the figure — crisp
 * blocks, not one moulded box. A pedestal under 0.8 m (an obelisk's base)
 * stays one block.
 */
export function pedestalCourses(p: MarkerPiece): MarkerPiece[] {
  if (p.height < 0.8) {
    return [p];
  }
  const o = Math.min(Math.max(0.05 * Math.min(p.width, p.depth), 0.05), 0.18);
  const foot = Math.min(Math.max(0.12 * p.height, 0.15), 0.45);
  const cap = Math.min(Math.max(0.08 * p.height, 0.12), 0.35);
  return [
    { ...p, width: p.width + 2 * o, depth: p.depth + 2 * o, height: foot },
    p,
    {
      ...p,
      width: p.width + 1.4 * o,
      depth: p.depth + 1.4 * o,
      height: cap,
      lift: p.lift + p.height - cap,
    },
  ];
}
