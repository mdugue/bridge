import type { Intersection, Object3D } from "three/webgpu";
import {
  Box3,
  DoubleSide,
  Mesh,
  MeshStandardNodeMaterial,
  Raycaster,
  Vector3,
} from "three/webgpu";
import type { AskHit, AskSet, Xyz } from "@/lib/city/ask-solids";
import { DESIGN_LIMITS } from "@/lib/city/design-budget";
import type { DesignTier } from "@/lib/city/design-budget";
import type { DesignBrief } from "@/lib/city/design-brief";
import {
  coveredObjects,
  designMasks,
  finePlan,
  planHull,
  siteFloor,
} from "@/lib/city/design-cover";
import type { FinePlan } from "@/lib/city/design-cover";
import { ringsOf } from "@/lib/city/footprint-pack";
import type { FootprintPack } from "@/lib/city/footprint-pack";
import {
  designSize,
  elsewhereNote,
  groundBase,
  groundOf,
  normalizeRotation,
  parsePlacementFile,
  placeAhead,
  METRES,
  placementFile,
  scaleBox,
  scaleHint,
  scaleMetres,
  SITE_REACH_M,
  isDesignUnit,
  validFactor,
  standingBase,
  trustedBase,
} from "@/lib/city/design-placement";
import type {
  DesignPlacement,
  DesignScale,
  PlacementSource,
} from "@/lib/city/design-placement";
import { worldToEpsg } from "@/lib/city/frames";
import type { RecenterOffset } from "@/lib/city/ground-clamp";
import { DEG2RAD } from "@/lib/city/pose";
import type { PlayerPose } from "@/lib/city/pose";
import {
  releaseDesignSite,
  SITE_BYTES,
  SITE_CELLS,
  SITE_UNDER_M,
  setDesignSite,
} from "./design-site";
import { partOfVertex, readDesign } from "./design-read";
import type { DesignModel, DesignParts } from "./design-read";
import { buildBvhOffThread } from "./bvh-client";
import type { DesignInquiry } from "@/lib/city/inquiry-design";
import { releaseRenderState, sceneMaterial } from "./three-utils";

/**
 * A planner's design in the city (ADR 0054, the first stage of the
 * assessment "Entwürfe in city walk"): a glTF read on the device
 * (design-read.ts), placed by what its coordinates say or in front of the
 * player, turned and lifted in the sidebar's *Entwurf* panel, drawn in a
 * model-maker's white or in the file's own colours, casting and taking the
 * sun's shadows, walked against like a building. The LoD2 buildings whose
 * footprints its plan covers step aside (city-layer.ts `setHidden`) and
 * come back when it moves or goes.
 *
 * One design in the city at a time, or none of the loaded ones (*Heute*).
 * It lives in the Y-up scene frame under the city's clipping group
 * (Modell's Ausschnitt cuts it with the city) and is built only when a file
 * is loaded; the module ships with the scene (ADR 0040). On a desktop the
 * others of its family — the variants picked with it — stay read on a
 * shelf, so one takes another's place at once; a phone holds one. Their
 * bytes are taken from the tile cache while they are kept (`reserve`,
 * lib/city/design-budget.ts), so a phone's page holds no more than before.
 */

/** What the panel shows of the loaded design. */
export interface DesignStatus {
  name: string;
  triangles: number;
  /** what it holds (bytes), taken from the tile cache */
  bytes: number;
  texturesDropped: boolean;
  /** what the file said about its place (design-read.ts) */
  note: string | null;
  /** what the file says of itself (lib/city/design-brief.ts) */
  brief: DesignBrief | null;
  placement: DesignPlacement;
  source: PlacementSource;
  /** the LoD2 objects it stands in for */
  hidden: number;
  /** the unit its file is read in, times a factor */
  scale: DesignScale;
  /** its size as scaled (m): width, depth, height */
  size: [number, number, number];
  /** it can be scaled (a landscape plan cannot) */
  scalable: boolean;
  /** its size suggests another unit (`scaleHint`), null where not */
  scaleHint: string | null;
  replaceExisting: boolean;
  fileColours: boolean;
  /** the file carries textures or colours of its own */
  hasLooks: boolean;
  /** it stands in the city; false: the city as it is today (*Heute*) */
  shown: boolean;
}

/** What a comparison says of a design without its being in the city, and
 *  why the placement file read with it was refused, null where it was not. */
export type DesignSummary = Pick<DesignStatus, "brief" | "size"> & {
  refused: string | null;
};

/** Where a design was left, in its scale: what it comes back with when it
 *  is loaded again (design-variants-store.ts). */
export type KeptPlace = Pick<DesignStatus, "placement" | "scale" | "source">;

/** The loaded design as it is measured (design-study.ts). */
export interface DesignSubject {
  title: string | null;
  parts: number;
  /** its plan as it stands now; null for a landscape plan's surfaces
   *  alone */
  plan: () => FinePlan | null;
  /** its size in its own frame (m): width, depth, height */
  size: [number, number, number];
  placement: DesignPlacement;
  /** the lowest ground under it (m NHN), null where none is loaded */
  ground: number | null;
  /** the objects it stands in for, by tile */
  hidden: ReadonlyMap<string, ReadonlySet<number>>;
  mesh: Mesh;
  /** whether it stands in the city as it did when asked */
  still: () => boolean;
}

export interface DesignLayerDeps {
  /** the group it hangs in (the Y-up scene frame) */
  parent: Object3D;
  offset: RecenterOffset;
  epsg: number;
  tier: DesignTier;
  /** the ground's elevation at EPSG (x, y), where a tile has it */
  heightAt: (x: number, y: number) => number | null;
  /** how far (m) EPSG (x, y) lies beyond the site's tiles; 0 on one */
  beyondSite: (x: number, y: number) => number;
  /** caps the walked ground (projected x, y → m NHN, null: not there) */
  capGround: (cap: ((x: number, y: number) => number | null) | null) => void;
  pose: () => PlayerPose;
  /** builds an object's programs before it shows (PostStack.compile) */
  compile: (object: Object3D) => Promise<void>;
  /**
   * the footprints by object, packed, of the tiles that reach into the box
   * [minX, minY, maxX, maxY] (EPSG): those already here; the rest are
   * fetched, and `refresh` is asked again as each comes
   */
  footprintsIn: (
    box: readonly [number, number, number, number]
  ) => ReadonlyMap<string, FootprintPack>;
  /** resolves once the footprint files asked for so far have come */
  footprintsSettled: () => Promise<void>;
  /** the design came, moved or went: hidden sets, shadows, the map */
  changed: () => void;
  /** the visitor moved, scaled or changed what it stands in for: what was
   *  worked out of it holds no more */
  edited: () => void;
  /** the bytes the tile cache leaves to the design (0: none) */
  reserve: (bytes: number) => void;
  /** the panel's status, null without a design */
  report: (status: DesignStatus | null) => void;
}

export interface DesignLayer {
  /** reads the design among `files` into the city (a placement file among
   *  them is applied) and says why its placement file was refused, null
   *  where it was not; rejects with the reason in words */
  load: (
    files: readonly File[],
    kept?: KeptPlace | null
  ) => Promise<string | null>;
  /** the files (their names) that belong together: one of them that leaves
   *  the city stays read on a desktop, every other kept one goes */
  setFamily: (names: readonly string[]) => void;
  /** reads one of the family to the shelf, beside the one in the city;
   *  null where it is not kept (a phone, no room) */
  prepare: (files: readonly File[]) => Promise<DesignSummary | null>;
  /** puts a kept design in the city, or brings back the one that was there
   *  (after `setShown(false)`); false: it is not kept, `load` reads it */
  show: (name: string) => Promise<boolean>;
  /** whether the loaded design stands in the city, or the city is as it is
   *  today */
  setShown: (on: boolean) => void;
  /** applies a placement file; the reason in words when it is refused */
  applyPlacementFile: (text: string) => string | null;
  /** moves, turns or lifts it */
  setPlacement: (patch: Partial<DesignPlacement>) => void;
  /** moves it by so much easting and northing (m) from where it stands
   *  now: steps sent faster than the HUD hears back all add up */
  moveBy: (east: number, north: number) => void;
  /** reads it in another unit, or times a factor, about its foot */
  setScale: (scale: DesignScale) => void;
  /** sets it down in front of the player, on the ground */
  placeHere: () => void;
  /** sets its lowest point on the ground under it */
  setOnGround: () => void;
  /** whether the buildings its plan covers step aside */
  setReplaceExisting: (on: boolean) => void;
  /** the file's colours, or the model-maker's white */
  setFileColours: (on: boolean) => Promise<void>;
  /** the placement as a file to keep beside the design */
  placementText: () => string | null;
  remove: () => void;
  /** the objects of a tile it stands in for */
  hiddenFor: (tile: string) => ReadonlySet<number>;
  /** what it covers asked again (the footprints of a tile came) */
  refresh: () => void;
  /** its plan's outline (EPSG), for the minimap */
  outline: () => [number, number][] | null;
  /** what the collider walks against */
  meshes: () => Mesh[];
  /** the loaded designs, each where it stands or would: the one in the
   *  city and the kept ones (the sight lines compare them) */
  designs: () => { name: string; mesh: Mesh }[];
  /** what a question meets of it: its parts (lib/city/ask-solids.ts) */
  asks: () => AskSet<DesignInquiry>[];
  /** a part's own triangles in world positions (its outline): none when
   *  another design came since it was asked (`file`) */
  partShape: (file: string, part: number) => Float32Array;
  status: () => DesignStatus | null;
  /** what it is measured by, where it stands now; null without a design in
   *  the city */
  subject: () => DesignSubject | null;
  dispose: () => void;
}

/** How long the plan waits for a drag to end before it is redrawn (ms). */
const PLAN_DELAY_MS = 250;
const NONE: ReadonlySet<number> = new Set();

/** The model-maker's white: one build for the site. Two-sided, in the
 *  shadow pass too: an export's single faces (a canopy, a pergola, a
 *  roof plane) and its mixed winding would otherwise draw or cast only
 *  from one side — at the price of the clay's back-face-only casting. */
function whiteMaterial(): MeshStandardNodeMaterial {
  return sceneMaterial("design-white", () => {
    const m = new MeshStandardNodeMaterial({
      color: 0xf4_f1_eb,
      roughness: 0.85,
      metalness: 0,
      side: DoubleSide,
    });
    // the figure of a figure-ground plan, as the clay (paper-scene.ts)
    m.userData.figure = true;
    return m;
  });
}

/** The file's own looks, one material per group. */
function fileMaterials(model: DesignModel): MeshStandardNodeMaterial[] {
  return model.looks.map((look) => {
    const m = new MeshStandardNodeMaterial({
      color: look.color,
      map: look.map,
      roughness: look.roughness,
      metalness: look.metalness,
      opacity: look.opacity,
      transparent: look.transparent,
      alphaTest: look.alphaTest,
      side: DoubleSide,
    });
    m.name = "design-file";
    m.userData.figure = true;
    return m;
  });
}

/** Whether a file carries anything the white would hide. */
function hasLooks(model: DesignModel): boolean {
  return model.looks.some(
    (l) => l.map !== null || l.color.getHex() !== 0xff_ff_ff
  );
}

/** Whether a file tells its parts apart by its looks: a texture, or more
 *  than one colour. An export's one grey says nothing. */
function tellsApart(model: DesignModel): boolean {
  return (
    model.looks.some((l) => l.map !== null) ||
    new Set(model.looks.map((l) => l.color.getHex())).size > 1
  );
}

interface Loaded {
  model: DesignModel;
  mesh: Mesh;
  placement: DesignPlacement;
  source: PlacementSource;
  /** why it is not where its file says (the panel's note in place of
   *  the reader's), null where it is or the file says nothing */
  placeNote: string | null;
  /** the scale its geometry and box are in now (read in metres) */
  scale: DesignScale;
  files: MeshStandardNodeMaterial[] | null;
  fileColours: boolean;
  outline: [number, number][] | null;
  hidden: Map<string, Set<number>>;
  /** what a question meets of it, made on the first question after a
   *  pose (`askSet`) */
  ask: AskSet<DesignInquiry> | null;
  /** its parts' extents (`partBoxes`), made on the first question that
   *  meets it: a pose leaves them, another scale does not */
  boxes: Float32Array | null;
}

/** A part's triangles of the loaded design in world positions. */
function partTriangles(loaded: Loaded, part: number): Float32Array {
  const { geometry } = loaded.mesh;
  const index = geometry.getIndex();
  const position = geometry.getAttribute("position");
  if (!index) {
    return new Float32Array();
  }
  // the triangles whose vertices are the part's (the BVH reordered them)
  const mine: number[] = [];
  let first = -1;
  let last = -1;
  let own = false;
  for (let i = 0; i < index.count; i += 3) {
    const v = index.getX(i);
    if (v < first || v >= last) {
      [first, last, own] = partRun(loaded.model.parts, v, part);
    }
    if (own) {
      mine.push(i);
    }
  }
  loaded.mesh.updateWorldMatrix(true, false);
  const out = new Float32Array(mine.length * 9);
  const v = new Vector3();
  let at = 0;
  for (const t of mine) {
    for (let k = 0; k < 3; k += 1) {
      v.fromBufferAttribute(position, index.getX(t + k)).applyMatrix4(
        loaded.mesh.matrixWorld
      );
      out[at] = v.x;
      at += 1;
      out[at] = v.y;
      at += 1;
      out[at] = v.z;
      at += 1;
    }
  }
  return out;
}

/** The run of vertices `vertex` lies in, and whether it is `part`'s. */
function partRun(
  parts: DesignParts,
  vertex: number,
  part: number
): [number, number, boolean] {
  const { starts, of } = parts;
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= vertex) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  const end = lo + 1 < starts.length ? starts[lo + 1] : Number.MAX_SAFE_INTEGER;
  return [starts[lo] ?? 0, end, of[lo] === part];
}

/**
 * Each part's extent in the design's own frame (m, as scaled): width
 * (east), depth (north), height — six numbers a part, min then max, from
 * the vertex runs the parts are recorded by.
 */
function partBoxes(loaded: Loaded): Float32Array {
  const { parts } = loaded.model;
  const position = loaded.mesh.geometry.getAttribute("position");
  const boxes = new Float32Array(parts.info.length * 6);
  for (let p = 0; p < parts.info.length; p += 1) {
    boxes.set(
      [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity],
      p * 6
    );
  }
  for (let r = 0; r < parts.starts.length; r += 1) {
    const at = (parts.of[r] ?? 0) * 6;
    const end = parts.starts[r + 1] ?? position.count;
    for (let v = parts.starts[r] ?? 0; v < end; v += 1) {
      for (let c = 0; c < 3; c += 1) {
        const value = position.getComponent(v, c);
        boxes[at + c] = Math.min(boxes[at + c], value);
        boxes[at + 3 + c] = Math.max(boxes[at + 3 + c], value);
      }
    }
  }
  return boxes;
}

/** A part's size from its box: east, north, up (the frame's z is south). */
function partSize(loaded: Loaded, part: number): [number, number, number] {
  loaded.boxes ??= partBoxes(loaded);
  const { boxes } = loaded;
  const at = part * 6;
  const size = (c: number) => Math.max(0, boxes[at + 3 + c] - boxes[at + c]);
  return [size(0), size(2), size(1)];
}

/** What a question meets of the loaded design: one ask set over its
 *  mesh (its BVH), a hit by the part its triangle belongs to, with the
 *  asked point's height over the ground and the part's size. */
function askSet(
  loaded: Loaded,
  offset: RecenterOffset,
  heightAt: (x: number, y: number) => number | null
): AskSet<DesignInquiry> {
  const { mesh, model } = loaded;
  mesh.updateWorldMatrix(true, false);
  const box = new Box3().setFromObject(mesh);
  const raycaster = new Raycaster();

  const partAt = (hit: Intersection): number =>
    partOfVertex(
      model.parts,
      mesh.geometry.index?.getX((hit.faceIndex ?? 0) * 3) ?? 0
    );
  const hitOf = (hit: Intersection): AskHit<DesignInquiry> => {
    const partIndex = partAt(hit);
    const { x, y } = worldToEpsg(hit.point.x, hit.point.z, offset);
    const ground = heightAt(x, y);
    return {
      distance: hit.distance,
      solids: [],
      target: {
        kind: "design",
        file: model.name,
        part: model.parts.info[partIndex] ?? {
          name: null,
          type: null,
          id: null,
          material: null,
        },
        partIndex,
        placement: { ...loaded.placement },
        source: loaded.source,
        triangles: model.weight.triangles,
        position: [x, y],
        height: hit.point.y,
        aboveGround: ground === null ? null : hit.point.y - ground,
        partSize: partSize(loaded, partIndex),
        design: model.brief?.title ?? null,
        copyright: model.brief?.copyright ?? null,
      },
    };
  };
  const cast = (o: Xyz, d: Xyz, far: number, first: boolean) => {
    raycaster.set(new Vector3(o.x, o.y, o.z), new Vector3(d.x, d.y, d.z));
    raycaster.far = far;
    raycaster.firstHitOnly = first;
    return raycaster.intersectObject(mesh, false);
  };
  return {
    box: { min: box.min, max: box.max },
    nearest: (o, d, far) => {
      const [hit] = cast(o, d, far, true);
      return hit ? hitOf(hit) : null;
    },
    along: (o, d, far) => {
      const seen = new Set<number>();
      const out: AskHit<DesignInquiry>[] = [];
      for (const hit of cast(o, d, far, false)) {
        const part = partAt(hit);
        if (!seen.has(part)) {
          seen.add(part);
          out.push(hitOf(hit));
        }
      }
      return out;
    },
  };
}

/** a landscape plan is not scaled: its readers take its CRS's unit,
 *  and its ground lies at the terrain's measured heights */
const scalable = (model: DesignModel) => !model.prefersColours;

/** frees a design's drawable, geometry, textures and own materials: the
 *  white is the site's and stays (three keeps a drawable's render state
 *  until its `dispose` event, three-utils.ts) */
const discard = (
  model: DesignModel,
  mesh: Mesh,
  files: MeshStandardNodeMaterial[] | null
) => {
  releaseRenderState(mesh);
  model.geometry.disposeBoundsTree();
  model.geometry.dispose();
  for (const m of files ?? []) {
    m.dispose();
  }
  for (const look of model.looks) {
    look.map?.dispose();
  }
};

export function createDesignLayer(deps: DesignLayerDeps): DesignLayer {
  let current: Loaded | null = null;
  /** the current one stands in the city */
  let shown = true;
  /** the designs kept beside it, by file (`setFamily`) */
  const shelf = new Map<string, Loaded>();
  let family: ReadonlySet<string> = new Set();
  /** the visitor's word on the file's colours, null until said: then a
   *  file that tells its parts apart by them shows them */
  let colours: boolean | null = null;
  let replaceExisting = true;
  let planTimer: ReturnType<typeof setTimeout> | null = null;
  /** counts loads: a load overtaken by the next is dropped */
  let loads = 0;
  /** where the design in the city stands (or the last one stood), and on
   *  what ground */
  let plot: { at: DesignPlacement; ground: number } | null = null;

  /** the design as it stands in the city, null without one or under
   *  *Heute* */
  const standing = () => (shown ? current : null);
  /** every design in memory, the one in the city (or behind *Heute*) first */
  const held = () => [...(current ? [current] : []), ...shelf.values()];
  const reserve = () => {
    let bytes = 0;
    for (const loaded of held()) {
      bytes += loaded.model.bytes;
    }
    // (its site's raster with it: made with the first replan)
    deps.reserve(bytes > 0 ? bytes + SITE_BYTES : 0);
  };
  /** whether the shelf takes `model` beside the designs held: a desktop's,
   *  within one design's budget for all of them */
  const fits = (model: DesignModel): boolean => {
    const limits = DESIGN_LIMITS[deps.tier];
    let { bytes } = model;
    let { triangles } = model.weight;
    for (const loaded of held()) {
      bytes += loaded.model.bytes;
      triangles += loaded.model.weight.triangles;
    }
    return (
      deps.tier === "desktop" &&
      family.has(model.name) &&
      // (one read again takes the other's place)
      current?.model.name !== model.name &&
      bytes <= limits.bytes &&
      triangles <= limits.triangles
    );
  };
  const letGo = (loaded: Loaded) =>
    discard(loaded.model, loaded.mesh, loaded.files);

  const status = (): DesignStatus | null => {
    if (!current) {
      return null;
    }
    let hidden = 0;
    for (const set of current.hidden.values()) {
      hidden += set.size;
    }
    return {
      name: current.model.name,
      triangles: current.model.weight.triangles,
      bytes: current.model.bytes,
      texturesDropped: current.model.texturesDropped,
      note: current.placeNote ?? current.model.note,
      brief: current.model.brief,
      placement: { ...current.placement },
      source: current.source,
      hidden,
      scale: { ...current.scale },
      size: designSize(current.model.box),
      scalable: scalable(current.model),
      scaleHint: scalable(current.model) ? scaleHint(current.model.box) : null,
      replaceExisting,
      fileColours: current.fileColours,
      hasLooks: hasLooks(current.model),
      shown,
    };
  };
  const report = () => deps.report(status());

  /** the mesh where the placement says (the Y-up scene frame) */
  const pose = (loaded: Loaded) => {
    const { east, north, base, rotation } = loaded.placement;
    loaded.mesh.position.set(
      east - deps.offset.cx,
      base,
      -(north - deps.offset.cy)
    );
    loaded.mesh.rotation.set(0, -rotation * DEG2RAD, 0);
    loaded.mesh.updateMatrixWorld(true);
    loaded.ask = null;
  };

  /** variants are compared on one plot: one whose file names no place
   *  stands where the one in the city does, its ±0 on the same ground */
  const onPlot = (loaded: Loaded) => {
    const { model, source } = loaded;
    if (
      plot &&
      family.has(model.name) &&
      (source === "here" || source === "variant")
    ) {
      const base = standingBase(model.box, plot.ground);
      loaded.placement = { ...plot.at, base };
      loaded.source = "variant";
      pose(loaded);
    }
  };

  /** the plan and what it covers, now */
  const replan = () => {
    planTimer = null;
    const loaded = standing();
    if (!loaded) {
      return;
    }
    const g = loaded.model.geometry;
    const masks = designMasks(
      g.getAttribute("position").array,
      g.getIndex()?.array ?? null,
      loaded.placement,
      {
        maxCells: SITE_CELLS,
        ground: loaded.model.groundTriangles,
        heightAt: deps.heightAt,
      }
    );
    const mask = masks?.plan;
    loaded.outline = mask ? planHull(mask) : null;
    // the trees, lamps, furniture and the ground's humps under it go
    // with the buildings (design-site.ts), and the walked ground with them
    const site = replaceExisting ? (masks?.site ?? null) : null;
    setDesignSite(site, deps.offset);
    deps.capGround(
      site
        ? (x, y) => {
            const floor = siteFloor(site, x, y);
            return floor === null ? null : floor - SITE_UNDER_M;
          }
        : null
    );
    loaded.hidden = new Map();
    if (mask && replaceExisting) {
      const box = [
        mask.x0,
        mask.y0,
        mask.x0 + mask.cols * mask.cell,
        mask.y0 + mask.rows * mask.cell,
      ] as const;
      for (const [tile, pack] of deps.footprintsIn(box)) {
        const covered = coveredObjects(mask, pack.objectEnd.length, (i) =>
          ringsOf(pack, i)
        );
        if (covered.size > 0) {
          loaded.hidden.set(tile, covered);
        }
      }
    }
    deps.changed();
    report();
  };
  /** the plan after a drag has settled; the mesh and shadows at once */
  const moved = (now = false) => {
    if (!current) {
      return;
    }
    // who moves it wants to see it
    if (!shown) {
      shown = true;
      deps.parent.add(current.mesh);
    }
    pose(current);
    const { placement: at, model } = current;
    plot = { at, ground: groundOf(model.box, at.base) };
    for (const kept of shelf.values()) {
      onPlot(kept);
    }
    if (planTimer !== null) {
      clearTimeout(planTimer);
    }
    if (now) {
      replan();
    } else {
      planTimer = setTimeout(replan, PLAN_DELAY_MS);
      deps.changed();
      report();
    }
  };

  /** `moved` by the visitor's own hand */
  const edited = (now = false) => {
    deps.edited();
    moved(now);
  };

  /** its geometry and box in `scale`, about its foot (the geometry is
   *  about its anchor, design-read.ts): one uniform scale of the CPU copy
   *  the plan and the collider read, its BVH refitted, not rebuilt */
  const rescale = (loaded: Loaded, scale: DesignScale) => {
    const f = scaleMetres(scale) / scaleMetres(loaded.scale);
    loaded.scale = { ...scale };
    if (f === 1) {
      return;
    }
    const g = loaded.model.geometry;
    g.scale(f, f, f);
    g.boundsTree?.refit();
    loaded.model.box = scaleBox(loaded.model.box, f);
    loaded.boxes = null;
  };

  /** a placement file's place, or the one kept of it, and its scale where
   *  given */
  const takePlace = (
    loaded: Loaded,
    given: {
      placement: DesignPlacement;
      scale: DesignScale | null;
      source?: PlacementSource;
    }
  ) => {
    if (given.scale && scalable(loaded.model)) {
      rescale(loaded, given.scale);
    }
    loaded.placement = given.placement;
    loaded.source = given.source ?? "placement-file";
    loaded.placeNote = null;
  };

  /** the ground where the player stands: a design over ground not loaded
   *  yet stands at that height, not at 0 m NHN */
  const playerGround = (): number => {
    const p = deps.pose();
    return deps.heightAt(p.epsgX, p.epsgY) ?? 0;
  };

  /** where a design without a placement file lands, and why */
  const firstPlacement = (
    model: DesignModel
  ): {
    placement: DesignPlacement;
    source: PlacementSource;
    placeNote: string | null;
  } => {
    const geo = model.georef;
    const beyond = geo ? deps.beyondSite(geo.east, geo.north) : 0;
    if (geo && beyond <= SITE_REACH_M) {
      const at = { east: geo.east, north: geo.north, rotation: 0 };
      const ground = groundBase(at, model.box, deps.heightAt);
      const base = trustedBase(
        geo.base,
        ground === null ? null : standingBase(model.box, ground)
      );
      return {
        placement: { ...at, base: base ?? playerGround() },
        source: base === geo.base ? "file" : "file-plan",
        placeNote: null,
      };
    }
    const at = placeAhead(deps.pose(), model.box);
    const ground = groundBase(at, model.box, deps.heightAt);
    // a place the file gives that no one would see it at
    let placeNote: string | null = null;
    if (geo) {
      placeNote = elsewhereNote(beyond);
    } else if (model.elsewhere) {
      placeNote = elsewhereNote(null);
    }
    return {
      placement: {
        ...at,
        base: standingBase(model.box, ground ?? playerGround()),
      },
      source: "here",
      placeNote,
    };
  };

  /** takes the current design out of the city: what stepped aside for it
   *  comes back, its site and its plan go */
  const clearSite = () => {
    if (planTimer !== null) {
      clearTimeout(planTimer);
      planTimer = null;
    }
    current?.mesh.removeFromParent();
    current?.hidden.clear();
    releaseDesignSite();
    deps.capGround(null);
  };
  const emptyShelf = (keep?: (name: string) => boolean) => {
    for (const [name, loaded] of shelf) {
      if (!keep?.(name)) {
        shelf.delete(name);
        letGo(loaded);
      }
    }
  };

  /** the design in the city gone, if there is one */
  const vacate = () => {
    if (current) {
      clearSite();
      letGo(current);
      current = null;
      reserve();
      deps.changed();
    }
  };

  const remove = () => {
    loads += 1;
    family = new Set();
    colours = null;
    plot = null;
    emptyShelf();
    shown = true;
    vacate();
    report();
  };

  const setShown = (on: boolean) => {
    if (!current || shown === on) {
      return;
    }
    if (on) {
      moved(true);
      return;
    }
    clearSite();
    shown = false;
    deps.changed();
    report();
  };

  const applyPlacementFile = (text: string): string | null => {
    const parsed = parsePlacementFile(text, deps.epsg);
    if ("error" in parsed) {
      return parsed.error;
    }
    if (current) {
      takePlace(current, parsed);
      edited(true);
    }
    return null;
  };

  /** the file's materials, built off the frames on a stand-in that shares
   *  the geometry (its render state let go after: the pipelines stay
   *  cached) */
  const buildFiles = async (loaded: Loaded) => {
    if (loaded.files) {
      return;
    }
    const files = fileMaterials(loaded.model);
    const standIn = new Mesh(loaded.model.geometry, files);
    await deps.compile(standIn);
    releaseRenderState(standIn);
    // (a design gone meanwhile, or a second call that built them first)
    const kept = loaded === current || shelf.has(loaded.model.name);
    if (!kept || loaded.files) {
      for (const m of files) {
        m.dispose();
      }
    } else {
      loaded.files = files;
    }
  };
  const wantsColours = ({ model }: Loaded) =>
    model.prefersColours || (colours ?? tellsApart(model));
  const dress = (loaded: Loaded, on: boolean) => {
    loaded.fileColours = on;
    loaded.mesh.material = on && loaded.files ? loaded.files : whiteMaterial();
  };

  /** the one in the city in the file's colours, once they are built, or
   *  in white */
  const wear = async (loaded: Loaded, on: boolean) => {
    if (on) {
      await buildFiles(loaded);
      if (current !== loaded || !loaded.files) {
        return;
      }
    }
    dress(loaded, on);
    deps.changed();
    report();
  };

  const setFileColours = async (on: boolean) => {
    colours = on;
    if (current && current.fileColours !== on) {
      await wear(current, on);
    }
  };

  const setPlacement = (patch: Partial<DesignPlacement>) => {
    if (!current) {
      return;
    }
    const next = { ...current.placement, ...patch };
    next.rotation = normalizeRotation(next.rotation);
    current.placement = next;
    current.source = "manual";
    current.placeNote = null;
    edited();
  };

  const subjectOf = (loaded: Loaded): DesignSubject => {
    const { model, mesh, placement, scale, hidden } = loaded;
    const replaces = replaceExisting;
    const g = model.geometry;
    return {
      title: model.brief?.title ?? null,
      parts: model.parts.info.length,
      plan: () =>
        finePlan(
          g.getAttribute("position").array,
          g.getIndex()?.array ?? null,
          placement,
          model.groundTriangles
        ),
      size: designSize(model.box),
      placement,
      ground: groundBase(placement, model.box, deps.heightAt),
      hidden,
      mesh,
      still: () =>
        standing() === loaded &&
        loaded.placement === placement &&
        loaded.scale === scale &&
        replaceExisting === replaces,
    };
  };

  /** reads, builds and poses a design without showing it, and the reason
   *  its placement file was refused; null when it is not wanted any more:
   *  overtaken meanwhile, or not kept. A phone never holds two: the one in
   *  its city goes once the next was read, before that one's BVH and
   *  programs are built */
  const read = async (
    files: readonly File[],
    kept: KeptPlace | null | undefined,
    unwanted: (model: DesignModel) => boolean
  ): Promise<{ loaded: Loaded; refused: string | null } | null> => {
    const model = await readDesign(files, deps.epsg, deps.tier, deps.heightAt);
    const mesh = new Mesh(model.geometry, whiteMaterial());
    if (unwanted(model)) {
      discard(model, mesh, null);
      return null;
    }
    if (deps.tier !== "desktop") {
      vacate();
    }
    mesh.name = `design:${model.name}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // the collider's and the picks' BVH, built once: a design is one
    // mesh, at most DESIGN_LIMITS' triangles (off the thread: the variants
    // are read while one is looked at)
    await buildBvhOffThread(model.geometry, () => !unwanted(model));
    const loaded: Loaded = {
      model,
      mesh,
      ...firstPlacement(model),
      files: null,
      fileColours: false,
      outline: null,
      hidden: new Map(),
      ask: null,
      boxes: null,
      scale: { ...METRES },
    };
    pose(loaded);
    await deps.compile(mesh);
    // a placement file picked with it: read before the design shows, so
    // a refused one still leaves the design placed, planned and reported
    const placementPicked = files.find((f) => /\.json$/iu.test(f.name));
    const parsed =
      kept ??
      (placementPicked
        ? parsePlacementFile(await placementPicked.text(), deps.epsg)
        : null);
    if (unwanted(model)) {
      letGo(loaded);
      return null;
    }
    if (parsed && "placement" in parsed) {
      takePlace(loaded, parsed);
      pose(loaded);
    }
    return {
      loaded,
      refused: parsed && "error" in parsed ? parsed.error : null,
    };
  };

  /** puts a read design in the city, in the colours asked for */
  const bring = async (loaded: Loaded) => {
    const before = current;
    onPlot(loaded);
    clearSite();
    const { name } = loaded.model;
    emptyShelf((kept) => kept !== name);
    current = loaded;
    shown = true;
    if (before && fits(before.model)) {
      shelf.set(before.model.name, before);
    } else if (before) {
      letGo(before);
    }
    const on = wantsColours(loaded);
    if (!on || loaded.files) {
      dress(loaded, on);
    }
    reserve();
    deps.parent.add(loaded.mesh);
    moved(true);
    // the tiles' footprints its plan asked for: where some came (`refresh`)
    // it is planned again now, so this resolves with the buildings it
    // covers set aside
    await deps.footprintsSettled();
    if (standing() === loaded && planTimer !== null) {
      moved(true);
    }
    // (a design loaded or removed meanwhile is not this one)
    if (on && !loaded.fileColours && current === loaded) {
      await wear(loaded, true);
    }
  };

  return {
    load: async (files, kept) => {
      loads += 1;
      const load = loads;
      try {
        const got = await read(files, kept, () => load !== loads);
        if (!got) {
          return null;
        }
        await bring(got.loaded);
        return got.refused;
      } catch (error) {
        // (a phone's city may have let the one before it go)
        report();
        throw error;
      }
    },
    setFamily: (names) => {
      family = new Set(names);
      emptyShelf((name) => family.has(name));
      reserve();
    },
    prepare: async (files) => {
      const { name } = files[0];
      if (
        deps.tier !== "desktop" ||
        held().some(({ model }) => model.name === name)
      ) {
        return null;
      }
      const mine = family;
      // (a new family: another pick, or the designs were removed)
      const got = await read(
        files,
        null,
        (model) => family !== mine || !fits(model)
      );
      if (!got) {
        return null;
      }
      const { loaded, refused } = got;
      onPlot(loaded);
      shelf.set(loaded.model.name, loaded);
      reserve();
      if (wantsColours(loaded)) {
        await buildFiles(loaded);
      }
      return {
        brief: loaded.model.brief,
        size: designSize(loaded.model.box),
        refused,
      };
    },
    show: async (name) => {
      if (current?.model.name === name) {
        setShown(true);
        return true;
      }
      const loaded = shelf.get(name);
      if (!loaded) {
        return false;
      }
      // (a file still being read no longer takes its place)
      loads += 1;
      shelf.delete(name);
      await bring(loaded);
      return true;
    },
    setShown,
    applyPlacementFile,
    setPlacement,
    moveBy: (east, north) => {
      if (current) {
        const { placement } = current;
        setPlacement({
          east: placement.east + east,
          north: placement.north + north,
        });
      }
    },
    setScale: (scale) => {
      if (
        !current ||
        !scalable(current.model) ||
        !isDesignUnit(scale.unit) ||
        !validFactor(scale.factor)
      ) {
        return;
      }
      rescale(current, scale);
      edited(true);
    },
    placeHere: () => {
      if (!current) {
        return;
      }
      const { box } = current.model;
      const at = placeAhead(deps.pose(), box);
      const ground = groundBase(at, box, deps.heightAt);
      current.placement = {
        ...at,
        base:
          ground === null ? current.placement.base : standingBase(box, ground),
      };
      current.source = "here";
      current.placeNote = null;
      edited(true);
    },
    setOnGround: () => {
      if (!current) {
        return;
      }
      const { box } = current.model;
      const ground = groundBase(current.placement, box, deps.heightAt);
      if (ground !== null) {
        current.placement = {
          ...current.placement,
          base: standingBase(box, ground),
        };
        current.source = "manual";
        current.placeNote = null;
        edited(true);
      }
    },
    setReplaceExisting: (on) => {
      replaceExisting = on;
      if (standing()) {
        edited(true);
      } else {
        report();
      }
    },
    setFileColours,
    placementText: () =>
      current
        ? placementFile(
            current.placement,
            deps.epsg,
            current.model.name,
            current.scale
          )
        : null,
    remove,
    hiddenFor: (tile) => standing()?.hidden.get(tile) ?? NONE,
    refresh: () => {
      if (standing()) {
        moved();
      }
    },
    outline: () => standing()?.outline ?? null,
    meshes: () => {
      const loaded = standing();
      return loaded ? [loaded.mesh] : [];
    },
    designs: () =>
      held().map(({ mesh, model }) => ({ name: model.name, mesh })),
    asks: () => {
      const loaded = standing();
      if (!loaded) {
        return [];
      }
      loaded.ask ??= askSet(loaded, deps.offset, deps.heightAt);
      return [loaded.ask];
    },
    partShape: (file, part) =>
      current?.model.name === file
        ? partTriangles(current, part)
        : new Float32Array(),
    status,
    subject: () => {
      // a drag just ended: what it covers now, not before it
      if (planTimer !== null) {
        clearTimeout(planTimer);
        replan();
      }
      const loaded = standing();
      return loaded ? subjectOf(loaded) : null;
    },
    dispose: () => {
      remove();
    },
  };
}
