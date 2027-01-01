/**
 * Kerb stones along the carriageway's edge (`pipeline/bake/edges.py` →
 * `kerbs_<tile>.geojson`: the smoothed DLM road edge, the road on each
 * line's left) as a low stone band: a face on the road side and a top.
 * DOM-free, THREE-free, pure — the terrain bake (scripts/bake-tiles.ts
 * `kerbMesh`) writes them into the fine terrain glTF, and `kerb-layer.ts`
 * only gives them their material.
 *
 * The DGM1 smooths a 12 cm kerb into the ground, and the terrain grid is
 * 2 m, so the step cannot live in the terrain: the stone stands on it. Its
 * foot follows the ground (read through `heightAt`, the final shaped
 * ground). The face stands the kerb height above the road (or at the
 * pavement, where that is higher); the top falls off toward the pavement as
 * a bevel and ends just under it. A stone level across stood a second step
 * on the pavement side: the smoothed DGM lies a few centimetres above the
 * road there, not at the kerb's top, and every kerb showed an edge toward
 * the pavement as well as the road.
 *
 * A tile has a hundred kilometres of kerb, so the stone is as few triangles
 * as show: no back (it is under the ground), columns only where the line or
 * the ground bends, vertices shared along the line.
 *
 * Where the bake lowers it (`KerbLine.low`, pipeline/bake/kerb_drops.py: at
 * a crossing, a lowered or flush kerb node, a driveway) the stone stands
 * its drop's height over the road — 3 cm, or flush — and ramps back to the
 * full height over RAMP_M either side.
 */
import * as PMath from "./portable-math";
import { followGround, joinsAlong, SINK } from "./ground-join";
import type { JoinPoint } from "./ground-join";
import { epsgToWorld } from "./ground-clamp";
import type { RecenterOffset } from "./ground-clamp";
import { subdividePolyline } from "./polyline";
import type { Point2 } from "./polyline";

type HeightAt = (x: number, y: number) => number | null;

export const KERB_HEIGHT = 0.12; // m above the road
export const KERB_WIDTH = 0.24; // m, face to back
/** How far a lowered stretch's ends ramp back to KERB_HEIGHT (m). */
export const RAMP_M = 0.5;

const SAMPLE_M = 2.5; // densify to this spacing (m) so the foot follows the ground
const PROBE_M = 0.4; // read the ground this far out on either side (m)
const SINK_M = SINK.kerb; // the foot reaches this far below the ground
const LIFT_M = 0.01; // the face's top at least this far above the pavement (m)
/** Where the top ends (m behind the face) and how far under the pavement
 *  (m): it comes out of the ground at about KERB_WIDTH, so the stone needs
 *  no back, which stood 1 cm out of the ground and nobody saw. */
const BACK_M = KERB_WIDTH + 0.04;
const DIP_M = 0.02;
/** A column is left out where the stone runs on straight without it: within
 *  this of its line and of its levels (m). */
const STRAIGHT_M = 0.03;
const LEVEL_M = 0.02;
const CORNER_COS = 0.85; // spans turning more than ≈32° keep their corner's edge

/** A stretch where the kerb is lowered: from and to (m along its line) and
 *  the stone's height there over the road (m). */
export type KerbDrop = readonly [number, number, number];

/** A kerb line (EPSG, the carriageway on its left) and where it is
 *  lowered. */
export interface KerbLine {
  coords: Point2[];
  low?: readonly KerbDrop[];
}

/** The stone's height over the road `s` metres along its line: its drops'
 *  lowest, ramped over RAMP_M to KERB_HEIGHT outside each. */
export function kerbHeightAt(s: number, low: readonly KerbDrop[]): number {
  let h = KERB_HEIGHT;
  for (const [s0, s1, dh] of low) {
    let out = 0;
    if (s < s0) {
      out = s0 - s;
    } else if (s > s1) {
      out = s - s1;
    }
    if (out < RAMP_M) {
      h = Math.min(h, dh + ((KERB_HEIGHT - dh) * out) / RAMP_M);
    }
  }
  return h;
}

/** A line's points with a vertex added at every drop's and ramp's ends
 *  (so the profile bends there), then densified to SAMPLE_M. */
function profilePoints(line: Point2[], low: readonly KerbDrop[]): Point2[] {
  if (low.length === 0) {
    return subdividePolyline(line, SAMPLE_M);
  }
  const marks = low
    .flatMap(([s0, s1]) => [s0 - RAMP_M, s0, s1, s1 + RAMP_M])
    .toSorted((a, b) => a - b);
  const pts: Point2[] = [line[0]];
  let s = 0;
  let m = 0;
  for (let i = 1; i < line.length; i += 1) {
    const [x0, y0] = line[i - 1];
    const [x1, y1] = line[i];
    const len = PMath.hypot(x1 - x0, y1 - y0);
    while (m < marks.length && marks[m] <= s) {
      m += 1;
    }
    while (m < marks.length && marks[m] < s + len) {
      const t = (marks[m] - s) / len;
      pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      m += 1;
    }
    pts.push(line[i]);
    s += len;
  }
  return subdividePolyline(pts, SAMPLE_M);
}

/** Each point's distance along the polyline (m). */
function alongOf(pts: Point2[]): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i += 1) {
    out.push(
      out[i - 1] +
        PMath.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    );
  }
  return out;
}

export interface KerbGeometryData {
  indices: number[];
  /** where the stones meet the ground (ADR 0030): the face's foot, and the
   *  back edge of the top, which dips under the pavement */
  joins: JoinPoint[];
  normals: number[];
  /** world frame (x, elevation, z), recentered */
  positions: number[];
}

interface KerbCol {
  /** the top's back edge, just under the pavement: EPSG and elevation */
  back: Vec3;
  /** the stone's front in EPSG, its foot's and its top's elevation */
  face: Point2;
  foot: number;
  top: number;
}

type Vec3 = [number, number, number];

function kerbCol(
  p: Point2,
  toRoad: Point2,
  heightAt: HeightAt,
  kerbH = KERB_HEIGHT
): KerbCol | null {
  const [x, y] = p;
  const [rx, ry] = toRoad;
  const g = heightAt(x, y);
  if (g === null) {
    return null;
  }
  const road = heightAt(x + rx * PROBE_M, y + ry * PROBE_M) ?? g;
  const bx = x - rx * BACK_M;
  const by = y - ry * BACK_M;
  // the ground right where the stone ends: the top runs in under it there
  const walk = heightAt(bx, by) ?? g;
  return {
    // the foot reaches the lower of the ground under it and beside it: a
    // gutter or a verge dips below the road a few decimetres out
    foot: Math.min(road, g) - SINK_M,
    face: [x, y],
    top: Math.max(road + kerbH, walk + LIFT_M),
    // on the pavement's level, a lower one too (a verge, a bank down): the
    // top then falls further rather than stand a step on it
    back: [bx, by, walk - DIP_M],
  };
}

/** How far along the segment a–b `p` lies (0–1), and how far off it (m). */
function fromSegment(
  p: readonly number[],
  a: readonly number[],
  b: readonly number[]
): { off: number; t: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const along = (p[0] - a[0]) * dx + (p[1] - a[1]) * dy;
  const t = l2 > 0 ? Math.min(1, Math.max(0, along / l2)) : 0;
  return { off: PMath.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]), t };
}

/** How far `v` lies off the straight level from `u` to `w` at `t` (m). */
const level = (u: number, v: number, w: number, t: number) =>
  Math.abs(u + (w - u) * t - v);

/** How far column `c` lies off the straight stone from `a` to `b`, in units
 *  of the tolerances: past 1 the stone needs a column there. */
function offStraight(a: KerbCol, c: KerbCol, b: KerbCol): number {
  const face = fromSegment(c.face, a.face, b.face);
  const back = fromSegment(c.back, a.back, b.back);
  return Math.max(
    face.off / STRAIGHT_M,
    back.off / STRAIGHT_M,
    level(a.foot, c.foot, b.foot, face.t) / LEVEL_M,
    level(a.top, c.top, b.top, face.t) / LEVEL_M,
    level(a.back[2], c.back[2], b.back[2], back.t) / LEVEL_M
  );
}

/** The columns a run of them needs to stay within the tolerances
 *  (Douglas–Peucker over the line, its foot, its top and its back). */
function neededCols(cols: readonly KerbCol[]): KerbCol[] {
  const keep = new Set([0, cols.length - 1]);
  const spans: [number, number][] = [[0, cols.length - 1]];
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [from, to] = span;
    let worst = 1;
    let at = -1;
    for (let i = from + 1; i < to; i += 1) {
      const off = offStraight(cols[from], cols[i], cols[to]);
      if (off > worst) {
        worst = off;
        at = i;
      }
    }
    if (at !== -1) {
      keep.add(at);
      spans.push([from, at], [at, to]);
    }
  }
  return cols.filter((_, i) => keep.has(i));
}

/** The runs of standing columns (one is broken where the ground is
 *  unknown), each of two or more. */
function standingRuns(cols: readonly (KerbCol | null)[]): KerbCol[][] {
  const runs: KerbCol[][] = [[]];
  for (const col of cols) {
    if (col) {
      runs.at(-1)?.push(col);
    } else {
      runs.push([]);
    }
  }
  return runs.filter((run) => run.length > 1);
}

/** Collects the vertices and triangles of the stones. */
class KerbMesh {
  readonly indices: number[] = [];
  readonly normals: number[] = [];
  readonly positions: number[] = [];
  private readonly offset: RecenterOffset;

  constructor(offset: RecenterOffset) {
    this.offset = offset;
  }

  /** A vertex at an EPSG point, its normal in EPSG axes; its index. */
  vertex([x, y, z]: Readonly<Vec3>, [nx, ny, nz]: Readonly<Vec3>): number {
    const at = epsgToWorld(x, y, this.offset);
    this.positions.push(at.x, z, at.z);
    this.normals.push(nx, nz, -ny);
    return this.positions.length / 3 - 1;
  }

  /** The quad between two columns' vertex pairs, seen from its front. */
  quad(a0: number, a1: number, b0: number, b1: number): void {
    this.indices.push(a0, b1, b0, a0, a1, b1);
  }
}

/** The stone's normals at a column whose road side is `n`: the face's, and
 *  the top's — up, leaning toward the pavement by the bevel. */
function normalsAt(c: KerbCol, n: Point2): { face: Vec3; top: Vec3 } {
  const drop = (c.top - c.back[2]) / BACK_M;
  const l = PMath.hypot(drop, 1);
  return {
    face: [n[0], n[1], 0],
    top: [(-n[0] * drop) / l, (-n[1] * drop) / l, 1 / l],
  };
}

/** The road's side of each span between two columns (unit). */
function spanNormals(run: readonly KerbCol[]): Point2[] {
  return run.slice(1).map((b, i) => {
    const a = run[i];
    const dx = b.face[0] - a.face[0];
    const dy = b.face[1] - a.face[1];
    const l = PMath.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
}

/** The normal two spans share at their column, or null across a corner,
 *  which keeps its edge. */
function sharedNormal(a: Point2, b: Point2): Point2 | null {
  if (a[0] * b[0] + a[1] * b[1] < CORNER_COS) {
    return null;
  }
  const x = a[0] + b[0];
  const y = a[1] + b[1];
  const l = PMath.hypot(x, y);
  return [x / l, y / l];
}

/** One run of stones: a face and a top along its columns, which its spans
 *  share. The stone has no back: its top ends under the pavement. */
function pushRun(mesh: KerbMesh, run: readonly KerbCol[]): void {
  const spans = spanNormals(run);
  /** A column's foot, face top, top front and top back. */
  const column = (c: KerbCol, n: Point2): number[] => {
    const normal = normalsAt(c, n);
    return [
      mesh.vertex([...c.face, c.foot], normal.face),
      mesh.vertex([...c.face, c.top], normal.face),
      mesh.vertex([...c.face, c.top], normal.top),
      mesh.vertex(c.back, normal.top),
    ];
  };
  let from = column(run[0], spans[0]);
  for (let i = 1; i < run.length; i += 1) {
    const next = spans[i] ?? spans[i - 1];
    const shared = sharedNormal(spans[i - 1], next);
    const to = column(run[i], shared ?? spans[i - 1]);
    mesh.quad(from[0], from[1], to[0], to[1]);
    mesh.quad(from[2], from[3], to[2], to[3]);
    from = shared ? to : column(run[i], next);
  }
}

/** A run's joins: its foot, and its top's back edge under the pavement. */
function kerbJoins(run: readonly KerbCol[]): JoinPoint[] {
  const foot = (c: KerbCol) => ({ x: c.face[0], y: c.face[1], z: c.foot });
  const back = ({ back: [x, y, z] }: KerbCol) => ({ x, y, z });
  return run
    .slice(1)
    .flatMap((b, i) => [
      ...joinsAlong("foot", foot(run[i]), foot(b)),
      ...joinsAlong("edge", back(run[i]), back(b)),
    ]);
}

/** Unit direction toward the road (left of the line) at each point. */
function towardRoad(pts: Point2[]): Point2[] {
  return pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = PMath.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  });
}

/**
 * Every kerb line as a stone band on the ground, lowered along its drops.
 * Lines are EPSG, not recentered, the carriageway on their left (a bare
 * point list is a line without drops). Null when nothing stands.
 */
export function kerbGeometry(
  lines: readonly (KerbLine | Point2[])[],
  heightAt: HeightAt,
  offset: RecenterOffset
): KerbGeometryData | null {
  const mesh = new KerbMesh(offset);
  const joins: JoinPoint[][] = [];
  for (const entry of lines) {
    const { coords: line, low = [] } = Array.isArray(entry)
      ? { coords: entry }
      : entry;
    if (line.length < 2) {
      continue;
    }
    const pts = followGround(profilePoints(line, low), heightAt);
    // followGround only adds points on the segments: their distance along
    // the line is the polyline's own
    const along = low.length > 0 ? alongOf(pts) : [];
    const dirs = towardRoad(pts);
    const cols = pts.map((p, i) =>
      kerbCol(
        p,
        dirs[i],
        heightAt,
        low.length > 0 ? kerbHeightAt(along[i], low) : KERB_HEIGHT
      )
    );
    for (const standing of standingRuns(cols)) {
      const run = neededCols(standing);
      pushRun(mesh, run);
      joins.push(kerbJoins(run));
    }
  }
  const { indices, normals, positions } = mesh;
  return indices.length > 0
    ? { indices, normals, positions, joins: joins.flat() }
    : null;
}
