import { DataTexture, FloatType, NearestFilter, RGFormat } from "three/webgpu";
import {
  clamp,
  Fn,
  If,
  ivec2,
  mix,
  min,
  modelWorldMatrix,
  modelWorldMatrixInverse,
  positionLocal,
  positionWorld,
  step,
  texture,
  textureLoad,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { inCore, SITE_CUT } from "@/lib/city/design-cover";
import type { SiteMask } from "@/lib/city/design-cover";
import type { RecenterOffset } from "@/lib/city/ground-clamp";
import type { FeatureInquiry } from "@/lib/city/inquiry-features";
import type { F, V2, V3 } from "./shader-chunks";

/**
 * Where a planner's design stands (ADR 0054): what the city keeps under it
 * goes. The design's site — every triangle of it laid flat, its ground
 * plate too, with the lowest height it reaches in each cell
 * (design-cover.ts `designMasks`) — is one small raster the scene's
 * shaders read in their vertex stage:
 *
 * - every instanced set (`instancePosition`: trees, hedges, lamps,
 *   furniture, monuments, …) folds an instance standing in it into its
 *   foot, drawn as nothing and casting nothing;
 * - the ground and what is baked into it (terrain, walls, kerbs, stairs,
 *   fences) and the water are pressed down to just under the design
 *   there — a sloping plate's slope, a house's lowest floor —, so no
 *   hump, wall, step or river comes through it; the tiles under it also
 *   cut what a triangle reaching out of the site lifts through it
 *   (`groundKeptUnderDesign`);
 * - the tracks, their ballast and platforms likewise, where they lie
 *   near its floor (a line on a bridge over it stays).
 *
 * One set of uniforms for the site, read behind a uniform branch: without
 * a design the vertex stages pay one comparison. The raster is made when
 * the first design is loaded (a 1×1 stand-in until then) and holds at most
 * `SITE_CELLS` cells, row after row whatever the site's shape: a bridge
 * 650 m long and 130 m across keeps its 1 m cells.
 */

/** The raster's side (texels), and the most cells a site has in it. */
const SITE_SIDE = 512;
export const SITE_CELLS = SITE_SIDE * SITE_SIDE;
/** How far under the design's floor the ground goes (m). */
export const SITE_UNDER_M = 0.05;

const standIn = new DataTexture(new Float32Array(2), 1, 1, RGFormat, FloatType);
standIn.needsUpdate = true;

const site = {
  on: uniform(0),
  /** scene x of the raster's first column, scene z of its first row's
   *  south edge (rows run north, scene z south) */
  x0: uniform(0),
  z0: uniform(0),
  cell: uniform(1),
  cols: uniform(1),
  rows: uniform(1),
  raster: texture(standIn),
};
let raster: DataTexture | null = null;

/** The raster's flags: a cell the design reaches, one whose eight
 *  neighbours it reaches too (the site's core, where the ground is cut),
 *  and one where the ground is cut but not pressed (`SITE_CUT`). */
const EDGE = 0.5;
const CORE = 1;
const CUT = 2;
/** The floor of a cell whose ground stays (design-cover.ts
 *  `keepGroundAtWalls`): over any ground, so nothing is pressed. */
const NO_FLOOR = 1e6;

/** The site's texel at scene (x, z): (the design's lowest height there,
 *  its flag; 0 off the site) — inside a `Fn`: it declares a variable. The
 *  point is taken into a variable before the branch: what it is built of
 *  is then built where its users are, not only when the branch runs. */
function siteTexel(xz: V2): V2 {
  const at = xz.toVar();
  const texel = vec2(0, 0).toVar();
  If(site.on.greaterThan(0.5), () => {
    const c = at.x.sub(site.x0).div(site.cell).floor();
    const r = site.z0.sub(at.y).div(site.cell).floor();
    const inBox = step(0, c)
      .mul(step(0, r))
      .mul(step(c, site.cols.sub(1)))
      .mul(step(r, site.rows.sub(1)));
    // (whole numbers below 2¹⁸: exact in a float)
    const i = clamp(r, 0, site.rows.sub(1))
      .mul(site.cols)
      .add(clamp(c, 0, site.cols.sub(1)));
    const row = i.div(SITE_SIDE).floor();
    const read = textureLoad(
      site.raster,
      ivec2(i.sub(row.mul(SITE_SIDE)).toInt(), row.toInt())
    );
    texel.assign(vec2(read.r, read.g.mul(inBox)));
  });
  return texel;
}

/** 1 where scene (x, z) lies in the design's site — in its core with
 *  `core` — else 0. */
export function inDesignSite(xz: V2, core = false): F {
  return step(core ? 0.75 : 0.25, siteTexel(xz).y);
}

/** An instance's vertex (`placed`, the set's frame) folded into its foot
 *  (`origin`) where that foot stands in the design's site. */
export function outOfDesignSite(placed: V3, origin: V3): V3 {
  const foot = modelWorldMatrix.mul(vec4(origin, 1)).xyz;
  return mix(placed, origin, inDesignSite(foot.xz));
}

/** How high over the design's floor a line's vertex may lie and still be
 *  pressed under it (m): a track on the ground or an embankment goes, one
 *  on a bridge's deck over the site stays. */
export const LINE_REACH_M = 4;

/** The vertex pressed under the design where it reaches (its lowest
 *  height there; the mesh's own frame in, and out: a quantised glTF's
 *  too) — only a vertex within `reach` m over that floor, where given, and
 *  where the ground is only cut (`CUT`) just what stands on it (`cut`). */
function pressedUnderDesign({
  cut = false,
  reach,
}: {
  cut?: boolean;
  reach?: number;
} = {}): V3 {
  return Fn(() => {
    const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz.toVar();
    const texel = siteTexel(world.xz);
    const pressed = min(world.y, texel.x.sub(SITE_UNDER_M));
    let press = step(0.25, texel.y);
    if (!cut) {
      press = press.mul(step(texel.y, CORE));
    }
    if (reach !== undefined) {
      press = press.mul(step(world.y, texel.x.add(reach)));
    }
    const y = mix(world.y, pressed, press);
    return modelWorldMatrixInverse.mul(vec4(vec3(world.x, y, world.z), 1)).xyz;
  })();
}

/** The ground's vertex pressed under the design: the terrain's and the
 *  water's. */
export const groundUnderDesign = pressedUnderDesign();

/** The same for what stands on the ground (its baked walls, kerbs, stairs,
 *  fences): pressed too where the ground is cut, which its fragments are
 *  not. */
export const wallUnderDesign = pressedUnderDesign({ cut: true });

/** A line's vertex pressed under the design (rail-layer.ts: rails,
 *  ballast, platforms, the tram's tracks) where it lies within
 *  `LINE_REACH_M` of its floor. */
export const lineUnderDesign = pressedUnderDesign({
  cut: true,
  reach: LINE_REACH_M,
});

/**
 * The ground's fragments to keep: none in the site's core above the
 * design there — where a triangle reaching out of the site lifts the
 * ground through the design's plate between its vertices. A `maskNode`
 * (a discard) costs the ground its early depth test, so only the tiles
 * under a design carry it (`cutsGround`).
 */
export const groundKeptUnderDesign = Fn(() => {
  const texel = siteTexel(positionWorld.xz);
  const above = step(texel.x.sub(SITE_UNDER_M / 2), positionWorld.y);
  return step(0.75, texel.y).mul(above).lessThan(0.5);
})();

/** Whether scene (x, z) lies in the design's site, as the vertex stages
 *  read it (`inDesignSite`): an instance whose foot stands there is
 *  folded away, so a question must not find it (inquiry-probe.ts). */
export function inDesignSiteAt(x: number, z: number): boolean {
  if (site.on.value < 0.5 || !raster) {
    return false;
  }
  const c = Math.floor((x - site.x0.value) / site.cell.value);
  const r = Math.floor((site.z0.value - z) / site.cell.value);
  if (c < 0 || r < 0 || c >= site.cols.value || r >= site.rows.value) {
    return false;
  }
  const data = raster.image.data as Float32Array;
  return data[(r * site.cols.value + c) * 2 + 1] >= 0.25;
}

/** Whether a thing a question met is one the design's site folded away:
 *  an instance whose foot stands in it — a hedge's piece by where the ray
 *  met it (`at`, scene), a row folds piece by piece. A bridge, a counted
 *  flow, the design itself and the merged meshes of monuments and
 *  landing stages are not folded. */
export function foldedThing(
  target: FeatureInquiry,
  at: { x: number; z: number },
  offset: RecenterOffset
): boolean {
  switch (target.kind) {
    case "bridge":
    case "design":
    case "traffic": {
      return false;
    }
    // a fountain's basin, a relief, a pontoon are plain meshes: they stay
    case "landing":
    case "monument": {
      return false;
    }
    case "hedge": {
      return inDesignSiteAt(at.x, at.z);
    }
    case "bikes":
    case "canopy":
    case "furniture":
    case "lamp":
    case "stop":
    case "tree": {
      return inDesignSiteAt(
        target.position[0] - offset.cx,
        offset.cy - target.position[1]
      );
    }
    default: {
      const unknown: never = target;
      throw new Error(`unknown target: ${String(unknown)}`);
    }
  }
}

/** The projected box of the design's site, or null (none loaded). */
let siteBox: [number, number, number, number] | null = null;

/** Whether a ground tile (its projected bounds) lies under the design's
 *  site and so must cut its ground there. */
export function cutsGround(bounds: readonly number[]): boolean {
  return (
    siteBox !== null &&
    bounds[0] < siteBox[2] &&
    bounds[2] > siteBox[0] &&
    bounds[1] < siteBox[3] &&
    bounds[3] > siteBox[1]
  );
}

/** What the site's raster holds on the GPU while a design is loaded
 *  (bytes): two float32 per cell — the design's lifts it from the tile
 *  cache with its own (design-layer.ts). */
export const SITE_BYTES = SITE_CELLS * 8;

/** Sets the design's site, or clears it (`null`). */
export function setDesignSite(
  mask: SiteMask | null,
  offset: RecenterOffset
): void {
  if (!mask || mask.cols * mask.rows > SITE_CELLS) {
    site.on.value = 0;
    siteBox = null;
    return;
  }
  if (!raster) {
    raster = new DataTexture(
      new Float32Array(SITE_CELLS * 2),
      SITE_SIDE,
      SITE_SIDE,
      RGFormat,
      FloatType
    );
    raster.magFilter = NearestFilter;
    raster.minFilter = NearestFilter;
    site.raster.value = raster;
  }
  const data = raster.image.data as Float32Array;
  data.fill(0);
  const flag = (i: number) => {
    if (mask.cells[i] === SITE_CUT) {
      return CUT;
    }
    return inCore(mask, i) ? CORE : EDGE;
  };
  for (let r = 0; r < mask.rows; r += 1) {
    for (let c = 0; c < mask.cols; c += 1) {
      const i = r * mask.cols + c;
      if (mask.cells[i] !== 0) {
        const floor = mask.floors[i];
        data[i * 2] = Number.isNaN(floor) ? NO_FLOOR : floor;
        data[i * 2 + 1] = flag(i);
      }
    }
  }
  raster.needsUpdate = true;
  site.x0.value = mask.x0 - offset.cx;
  site.z0.value = offset.cy - mask.y0;
  site.cell.value = mask.cell;
  site.cols.value = mask.cols;
  site.rows.value = mask.rows;
  site.on.value = 1;
  siteBox = [
    mask.x0,
    mask.y0,
    mask.x0 + mask.cols * mask.cell,
    mask.y0 + mask.rows * mask.cell,
  ];
}

/** Lets the site's raster go (the design left): the stand-in again. */
export function releaseDesignSite(): void {
  site.on.value = 0;
  siteBox = null;
  if (raster) {
    site.raster.value = standIn;
    raster.dispose();
    raster = null;
  }
}
