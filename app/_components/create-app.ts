import {
  Box3,
  Color,
  Group,
  Matrix4,
  PCFShadowMap,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  Timer,
  Vector2,
  Vector3,
  WebGPURenderer,
} from "three/webgpu";
import type {
  BufferAttribute,
  Camera,
  MeshStandardNodeMaterial,
  Object3D,
} from "three/webgpu";
import { uniform } from "three/tsl";
import { fogRangeFor, streamFarFor } from "@/lib/city/atmosphere";
import { fetchRank } from "@/lib/city/fetch-order";
import { FLAG_HEIGHT_MAX } from "@/lib/city/furniture";
import { plateOf } from "@/lib/city/ground-plate";
import { utmToLatLng } from "@/lib/city/crs";
import { WALL_CLEARANCE } from "@/lib/city/clearance";
import { createBootPhases } from "@/lib/city/boot-phases";
import { createCoalescer } from "@/lib/city/coalesce";
import { createMissingPartWord } from "@/lib/city/missing-part-word";
import { createRecount } from "@/lib/city/recount";
import {
  createFrameWaiter,
  REST_SLICE_MS,
  SLICE_MS,
  setFrameWait,
  setSliceBudget,
} from "@/lib/city/build-steps";
import { createFramePace, createStillness } from "@/lib/city/frame-pace";
import { isAllocationFailure } from "@/lib/city/gpu-allocation";
import { shadowTilesStream } from "@/lib/city/gpu-safety";
import type { GpuLoss, SafetyLevel } from "@/lib/city/gpu-safety";
import { TEARDOWN_WAIT_MS } from "./scene-protocol";
import { bootingPose } from "@/lib/city/boot-start";
import { createGround } from "@/lib/city/ground";
import { createPageLifecycle } from "@/lib/city/page-lifecycle";
import type {
  LifecycleEffect,
  LifecycleSignal,
} from "@/lib/city/page-lifecycle";
import { wallsRound } from "@/lib/city/landing";
import type { Landmark } from "@/lib/city/landmarks";
import type { StandInPlace, StandInView } from "@/lib/city/stand-ins";
import type { LoadStageId, LoadStageUpdate } from "@/lib/city/load-stages";
import type { LookKey, LookValues } from "@/lib/city/look-controls";
import type { LookState } from "@/lib/city/look-state";
import type { BikeCounter } from "@/lib/city/bike-counts";
import { activeDataLayers, siteDataLayers } from "@/lib/city/data-layers";
import type { DataLayerKey } from "@/lib/city/data-layers";
import { RENDER_STYLE_BY_ID, styleInstant } from "@/lib/city/render-style";
import type { RenderStyle } from "@/lib/city/render-style";
import { minimapOf } from "@/lib/city/minimap";
import type { MapFootprints, MapPicture } from "@/lib/city/minimap";
import {
  footprintCircle,
  MODEL_PRESET_BY_ID,
  MODEL_SCALE_MAX,
  MODEL_SCALE_MAX_PHONE,
  MODEL_SHADOW_MAX,
  modelFootprint,
} from "@/lib/city/model-view";
import type { ModelPresetId } from "@/lib/city/model-view";
import {
  SHADOW_MAX_RADIUS,
  shadowStreamResolution,
} from "@/lib/city/shadow-fit";
import {
  changedTiles,
  NEAR_CHANGE_RINGS,
  tileArea,
} from "@/lib/city/shadow-rings";
import { cutOutFromView } from "@/lib/city/section";
import { epsgToWorld, worldToEpsg } from "@/lib/city/ground-clamp";
import { DEG2RAD } from "@/lib/city/pose";
import type { CameraState, PlayerPose, Xyz } from "@/lib/city/pose";
import type { FeatureInquiry } from "@/lib/city/inquiry-features";
import { createRegressionState, stepRegression } from "@/lib/city/regression";
import { spawnViewpoint, tileExtentOf } from "@/lib/city/site";
import type { Site, ViewpointGeometry } from "@/lib/city/site";
import {
  AERIAL_REACH,
  boundsTarget,
  squareHeadings,
  frameTargets,
  streetView,
} from "@/lib/city/ask-view";
import { bestStage } from "@/lib/city/layer-stages";
import type { LayerStage } from "@/lib/city/layer-stages";
import type { FreeRect } from "@/lib/city/free-view";
import type { FramedShot } from "@/lib/city/ask-shots";
import { aimInto, freeRect } from "@/lib/city/free-view";
import type {
  AskTarget,
  FrameContext,
  Framed,
  SitePoint,
} from "@/lib/city/ask-view";
import { beyondExtents } from "@/lib/city/design-placement";
import type { TerrainBounds } from "@/lib/city/terrain-geometry";
import { tileTopsOf } from "@/lib/city/tileset";
import type { TilesetExtras } from "@/lib/city/tileset";
import type { Inquiry, InquiryAlong } from "@/lib/city/inquiry";
import type { WalksExtras } from "@/lib/city/walks";
import type { KonserveExtras } from "@/lib/city/konserve";
import { isLandmarkInquiry } from "@/lib/city/nameplate";
import { nameplateBody } from "@/lib/city/nameplate-place";
import type { NameplateBody } from "@/lib/city/nameplate-place";
import { valleyFalloff } from "@/lib/city/valley-fog";
import {
  createLodSchedule,
  PHONE_RICH_TREE_BUDGET,
  RICH_TREE_BUDGET,
} from "@/lib/city/vegetation-lod";
import { stopBvhWorker } from "./bvh-client";
import { stopGroundWorker } from "./ground-prep-client";
import { stopNicheWorker } from "./window-niche-client";
import type { GlideOptions } from "./camera-flight";
import { createCameraPose } from "./camera-pose";
import type { ZoomThreshold } from "./camera-zoom";
import type { FollowAim } from "./camera-pose";
import { createModelRig, MODEL_KEY_ZOOM } from "./model-rig";
import { createSceneGestures } from "./scene-gestures";
import type { ModelHud, ModelRig, ViewMode } from "./model-rig";
import { setViewDirection } from "./view-direction";
import { siteMurals } from "./mural-layer";
import { createNicheField, NICHE_CAPACITY } from "./window-niche-layer";
import { createViewLens } from "./view-lens";
import { setPickRay } from "./view-ray";
import {
  countBuildings,
  ensureCityBvh,
  nearestCityHit,
  nearestWithoutBvh,
  pickCityObject,
} from "./city-layer";
import type { CityLayer } from "./city-layer";
import { createInquiryProbe } from "./inquiry-probe";
import type { OutlineSubject, Picked } from "./inquiry-probe";
import {
  bridgeShape,
  buildingShape,
  solidShape,
  standInDepth,
  trafficTriangles,
} from "./selection-shape";
import type { OutlineSelection } from "./selection-outline";
import { trafficMesh } from "./traffic-flow";
import { createCityCollider } from "./collision";
import { compilesQueued } from "./compile-lanes";
import { createDemolitions } from "./demolitions";
import { createDesignLayer } from "./design-layer";
import { createDesignSight } from "./design-sight-rays";
import { createDesignStudy } from "./design-study";
import type { DesignStudy } from "./design-study";
import { createSightWatch } from "./design-sight-watch";
import type { SightLine, SightPlace, SightView } from "@/lib/city/design-sight";
import { designOverlook } from "@/lib/city/design-view";
import type { DesignLayer, DesignStatus } from "./design-layer";
import { cutsGround, foldedThing, groundKeptUnderDesign } from "./design-site";
import { graphOf, setGraph } from "./material-slots";
import type { CrashTrail } from "./crash-trail";
import { routeThreeErrors } from "./three-console";
import type { NameplateDeps } from "./nameplate-layer";
import { leafLitterAt, seasonAt, seasonShiftFor } from "@/lib/city/tree-season";
import { crownLeaf, footLitter } from "./tree-foot";
import { bootAhead } from "./boot-ahead";
import type { BootAhead } from "./boot-ahead";
import { bootLine } from "./boot-line";
import { fetchOptionalBinary, isAbortError } from "./fetch-optional";
import { readFootprints } from "@/lib/city/footprint-pack";
import type { FootprintPack } from "@/lib/city/footprint-pack";
import type { MovementMode } from "./fps-movement";
import { NO_GPU_MESSAGE } from "@/lib/city/no-gpu";
import { pageLeaving } from "./net-gate";
import { createSceneFog, installSceneFog, VALLEY_HAZE } from "./height-fog";
import type { KeyboardActions } from "./keyboard-controls";
import { createLampLights, LAMP_LIGHTS } from "./lamp-layer";
import { createLampReflections, uniqueHeads } from "./lamp-reflections";
import {
  createLantern,
  invalidateLanternShadow,
  LANTERN_RANGE,
} from "./lantern";
import { setFountainTime } from "./monument-layer";
import { showFurnitureNear } from "./furniture-layer";
import { setMapAltitude } from "./map-overlay";
import type { TramCarsStatus } from "./tram-cars";
import type { TrafficHourStatus } from "@/lib/city/traffic-hours";
import {
  notePocRegressed,
  pocFramesHeld,
  pocFrameTime,
  pocPhase,
  pocVeil,
  tickPocFrame,
} from "./poc-scene";
import { pipelineBudget } from "./pipeline-budget";
import type { PipelineBudget, PipelineBudgetQuery } from "./pipeline-budget";
import { createPostStack } from "./post-stack";
import type { FocusInfo, PostStack } from "./post-stack";
import { createNameplate } from "./nameplate-layer";
import {
  cityHides,
  createNameplateAsk,
  landmarkFactsHref,
} from "./nameplate-ask";
import { sceneCensus } from "./scene-census";
import type { SceneCensus } from "./scene-census";
import { retainOpenSkyTexture } from "./sky-light";
import {
  aoSamplesFor,
  inspectRequested,
  postProfileFor,
  pixelRatioFor,
  shadowMapSizeFor,
  reversedDepthFromSearch,
  tileCacheBytesFor,
} from "./scene-profile";
import type { DeviceTier, SceneBudget } from "./scene-profile";
import { createSunRig } from "./sun-rig";
import { createSceneEnvironment, sceneNight } from "./scene-environment";
import { sunStateAt } from "@/lib/city/sun";
import type { SunState } from "@/lib/city/sun";
import type { GroundUniforms, TerrainLayer } from "./terrain-layer";
import {
  bufferBytes,
  bufferOf,
  disposeObject3D,
  estimateGeometryBytes,
  retainSceneMaterials,
  trackedTextureBytes,
} from "./three-utils";
import type { AnyAttribute } from "./three-utils";
import {
  asksOf,
  cpuBytesOf,
  createTileStream,
  DRESSING_PART_NAMES,
  DRESSING_PARTS,
  setStreamDownloads,
} from "./tile-stream";
import { withinCompileWait } from "./late-parts";
import type { CpuBytes, DressingPartName, TileDressing } from "./tile-stream";
import { loadGroundPlate } from "./ground-plate-layer";
import type { GroundPlate } from "./ground-plate-layer";
import { createNetworkWatch } from "./tile-retry";
import { installMainYield, whenIdle } from "./main-yield";
import {
  bootFrames,
  printTrace,
  startTrace,
  streamTimings,
  traceRequested,
} from "./stream-timing";
import { attachInspector } from "./inspector";
import type { Ndc } from "./camera-grip";
import type { ScenePointer } from "./touch-controls";
import { pageView } from "./page-view";
import type { PageEvent } from "./page-view";
import { setFlagTime } from "./flag-cloth";
import { createVegetationLod, setCrownTime } from "./vegetation-layer";
import type { VegetationControl } from "./vegetation-layer";
import {
  createStyleResources,
  setClayNicheCut,
  setClaySection,
} from "./visual-style";
import { setWaterTime } from "./water-layer";
import { createModelCuts } from "./model-cuts";
import { runCleanups } from "./cleanups";
import { startDataLayers } from "./data-layers-feature";
import { createCrosshairFocus } from "./crosshair-focus";
import { createGoalRing } from "./goal-ring";
import { createHoverMark } from "./hover-mark";
import { createHoverPick } from "./hover-pick";
import { createStandInWatch } from "./stand-in-watch";
import { createFrameMeter } from "./frame-meter";
import { createLoadVeilFollow } from "./load-veil-follow";
import { frameOf } from "./frame-steps";
import { createSceneCapture } from "./scene-capture";
import { createStyleSwitch } from "./style-switch";
import type { StyleComing } from "./style-switch";
import { showFarCrowns } from "./far-crowns";
import { bindGroundSwitch } from "./ground-switch";
import { createGroundReachFollow, reachViewOf } from "./ground-reach-follow";
import type { GroundReachFollow } from "./ground-reach-follow";
import { GOVERN_MS, bindTileMemory } from "./tile-memory";
import type { CapturedImage } from "./scene-capture";
import { createHook, follow, startOnce, wantOnSwitchOn } from "./feature-seam";
import type { SpineHooks } from "./feature-seam";

/**
 * Vertical FOV. 55° (~85° horizontal at 16:9) reads like a natural human
 * walking perspective; wider than ~60° starts to feel fisheye/distorted.
 */
const DEFAULT_FOV = 55;
/** Fog far plane (m) until the first streaming pass has landed: half a tile
 *  plus a margin, so tiles still loading read as haze, not as an edge. */
const PARTIAL_WORLD_FOG_FAR = 1100;
const SKY_COLOR = 0x9f_b6_cc;
/** The longest step the lens's fade and focus take in one frame (ms). */
const LENS_STEP_MAX_MS = 100;
/** How often the crash trail takes a heartbeat (crash-trail.ts). */
const TRAIL_BEAT_MS = 2000;
/** How long a place *Frag die Stadt* named waits for its tile to be picked. */
const PLACES_WAIT_MS = 20_000;
/** How long a memory emergency keeps the shadow camera from streaming. */
const EMERGENCY_SHADOW_HOLD_MS = 120_000;
/** Allocation failures closer together than this are one emergency. */
const EMERGENCY_GAP_MS = 5000;
/** How long a reload waits for the old device to be destroyed. */
const RELEASE_WAIT_MS = 300;
/** How near the camera (m, in plan, to the tile's box) a building tile
 *  gets its BVH before any ray needs it. */
const BVH_NEAR_M = 400;
/** How long the camera stands before the dressings take longer slices
 *  (ms; lib/city/build-steps.ts). */
const CAMERA_REST_MS = 300;
/** How strong the outline of what the mouse points at gets, of a
 *  selection's: a hint, not a choice. */
const HOVER_STRENGTH = 0.34;
/** How long a frame's slice budget holds without the next frame (ms). */
const SLICE_BUDGET_HOLD_MS = 150;

/** Modell's sheet: the picture style's paper (its first swatch). */
const paperOf = (style: RenderStyle): Color =>
  new Color(RENDER_STYLE_BY_ID[style].swatch[0]);

/** The HUD census's layers: the content's own, and a dressing's parts
 *  (tile-stream.ts DRESSING_PARTS). */
export type LayerName =
  | "bikes"
  | "trams"
  | "city"
  | "fences"
  | "kerbs"
  | "stairs"
  | "terrain"
  | "walls"
  | "water"
  | DressingPartName;

/** The census of every dressing part, over the visible dressings. */
function dressingCensus(
  dressings: TileDressing[],
  census: (roots: (Object3D | undefined)[]) => SceneCensus
): Record<DressingPartName, SceneCensus> {
  return Object.fromEntries(
    DRESSING_PART_NAMES.map((name) => [
      name,
      census(dressings.map(DRESSING_PARTS[name])),
    ])
  ) as Record<DressingPartName, SceneCensus>;
}

export interface CityWalkStats {
  buildingCount: number;
  /** estimated GPU footprint of geometry + textures + shadow map (MB) */
  gpuMegabytes: number;
  /** what each layer actually built — the e2e suite asserts on these */
  layerStats: Record<LayerName, SceneCensus>;
  shadowsEnabled: boolean;
  terrainVertexCount: number;
}

/** `SceneApp.getGpuDebug`'s report. */
export interface GpuDebug {
  drawables: number;
  /** distinct index / vertex buffers under the scene, and their bytes */
  sceneIndices: number;
  sceneIndexBytes: number;
  sceneBuffers: number;
  sceneBufferBytes: number;
  /** three's `info.memory` */
  held: Readonly<Record<string, number>>;
  /** what the loaded tiles keep on the page's process, by kind, MB
   *  (tile-stream.ts `CpuBytes`): three's count above never sees it */
  cpuMB: Readonly<Record<keyof CpuBytes, number>>;
  /** pipeline anchors holding scene-wide pipelines (pipeline-anchors.ts) */
  anchors: number;
  /** the device tier the scene runs at (scene-profile.ts) */
  tier: DeviceTier;
  /** the tile cache: bytes it counts against its budget, tiles in it, in use */
  tileCache: {
    bytes: number;
    /** the same by what holds them: the glTF's `geometry` and `texture`
     *  as the renderer tracks them, the plugin's `dressing` */
    byLabel: Record<string, number>;
    maxBytes: number;
    items: number;
    used: number;
    loaded: number;
    /** each tile's MB as the cache counts it, "u" when in use */
    sizes: string[];
    /** each tile's content, as the tileset names it, its bytes exactly,
     *  and whether it has loaded (a requested one is listed at 0 bytes) —
     *  the ledger's phone figures, plan 087 */
    tiles: { uri: string; bytes: number; loaded: boolean }[];
  };
}

/** The bytes of a map of buffers, summed. */
const bytesSum = (m: Map<object, number>) =>
  [...m.values()].reduce((a, b) => a + b, 0);

/** Counts the distinct buffers under a scene (shared ones once). */
function sceneBuffers(
  scene: Object3D
): Omit<GpuDebug, "held" | "tileCache" | "anchors" | "cpuMB" | "tier"> {
  const indices = new Map<object, number>();
  const buffers = new Map<object, number>();
  let drawables = 0;
  scene.traverse((object) => {
    const { geometry } = object as Object3D & {
      geometry?: {
        attributes: Record<string, AnyAttribute>;
        index: BufferAttribute | null;
      };
    };
    if (!geometry) {
      return;
    }
    drawables += 1;
    // by count, not by the array: a tile drops the CPU copies it uploaded
    if (geometry.index) {
      indices.set(geometry.index, bufferBytes(geometry.index));
    }
    for (const attribute of Object.values(geometry.attributes)) {
      const owner = bufferOf(attribute);
      buffers.set(owner, bufferBytes(owner));
    }
  });
  return {
    drawables,
    sceneIndices: indices.size,
    sceneIndexBytes: bytesSum(indices),
    sceneBuffers: buffers.size,
    sceneBufferBytes: bytesSum(buffers),
  };
}

/** A file the tileset's extras name, resolved beside it; null without one. */
function besideTileset(
  file: string | undefined,
  tilesetUrl: string
): string | null {
  return file ? new URL(file, tilesetUrl).href : null;
}

/** The minimap's picture as the tileset names it, by its URL. */
function sitePicture(extras: unknown, tilesetUrl: string): MapPicture | null {
  const map = minimapOf(extras);
  return map
    ? { bounds: map.bounds, url: new URL(map.file, tilesetUrl).href }
    : null;
}

/** What the HUD knows of the site from the tileset alone (`onSiteInfo`). */
export type SiteInfo = Pick<
  SceneApp,
  | "landmarks"
  | "latLng"
  | "mapPicture"
  | "provenanceUrl"
  | "terrainBounds"
  | "walksUrl"
  | "konserveUrl"
> & {
  /** the murals' photos, credited (lib/city/murals.ts `muralCredit`): the
   *  sources in the HUD's footer list them */
  photoCredits: readonly string[];
};

/** The canvas's CSS size and the device's pixel ratio, as the page
 *  measures them (scene-host.ts); a size without area is never sent. */
export interface CanvasSize {
  dpr: number;
  height: number;
  width: number;
}

/** What the scene writes to the page's crash trail (crash-trail.ts): the
 *  page keeps it, the scene only notes. */
export type SceneTrail = Pick<CrashTrail, "beat" | "error" | "note" | "set">;

/**
 * The scene's options: plain data and callbacks. Where the scene runs in a
 * worker (ADR 0061) scene-server.ts makes them from the page's init message
 * and turns every callback into a message to the page.
 */
export interface CityWalkOptions {
  /**
   * The render budget (profile, device tier, whether the neighbour tiles
   * load), resolved once by the client — see scene-profile.ts. Everything
   * here takes its numbers from it instead of reading the window.
   */
  budget: SceneBudget;
  /** what the scene draws into: the page's canvas, or that canvas handed
   *  to the scene's worker (`transferControlToOffscreen`) */
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** its size when the scene starts (`resize` follows it) */
  size: CanvasSize;
  /**
   * Where a recovered page's player stood (gpu-recovery.ts, the snapshot's
   * camera): the boot places the camera there before the stream's first
   * update and waits for the tile under it, so the page loads that place
   * and not the spawn first. Off every tile the boot starts at the spawn.
   * Modell's part is the caller's to put back after the first frame.
   */
  initialCamera?: CameraState;
  /**
   * A place picked in the HUD before the first frame (a vantage, a
   * landmark, a spot on the minimap): the boot starts there, as it does a
   * recovered page's camera, instead of at the spawn. `initialCamera`
   * wins when both are given.
   */
  initialView?: ViewpointGeometry;
  initialDate: Date;
  /**
   * The look store (HUD-owned; lib/city/look-state.ts): the scene applies its
   * current values at boot, on every change, and to each tile that lands
   * later. It outlives the scene, so dispose() unsubscribes.
   */
  look: LookState;
  /**
   * Something that streams in after the first frame failed to load. The
   * scene keeps running; the HUD shows the message.
   */
  onError?: (message: string) => void;
  /** The tile behind `onError` came back after all (it had failed on the
   *  network, tile-retry.ts): the HUD's message goes. */
  onErrorCleared?: () => void;
  /**
   * Whether the page recovers by itself from a stop of this kind — the GPU
   * gone for good, or a frame that threw and left three's renderer in a
   * state no later frame draws right — `how`: lost in use, reclaimed by
   * iOS while the page was in the background, or failed — a frame that
   * threw on a GPU still working, a bug (lib/city/gpu-safety.ts). The
   * page's answer, asked when the scene boots (gpu-recovery.ts
   * `wouldRecover`). No: the HUD says the graphics failed (`onFatal`).
   */
  reloadable?: (how: GpuLoss) => boolean;
  /** The render stopped and the GPU is freed: the page recovers by a
   *  reload where the player stood (gpu-recovery.ts), once in view. */
  onReload?: (how: GpuLoss) => void;
  /** A memory emergency: the next page starts a level lighter
   *  (gpu-safety.ts `raiseSafety`, the page's storage). */
  onRaiseSafety?: () => void;
  /**
   * The render stopped after the first frame and the page did not recover
   * by itself: the graphics failed as a whole, not one layer. `message` is
   * the browser's own (WebKit's, three's), for the failure card's details.
   */
  onFatal?: (message: string) => void;
  /** throttled (~2 Hz) smoothed FPS, decoupled from the heavier stats emit */
  onFps?: (fps: number) => void;
  /**
   * The page's crash trail (crash-trail.ts): the scene notes its boot
   * stages, style switches and GPU trouble there and beats every couple of
   * seconds, so a page the browser kills leaves a trace.
   */
  trail?: SceneTrail;
  /** the nameplate's letters, drawn by the page in its web faces
   *  (nameplate-glyphs.ts `plateLetters`) */
  letters: NameplateDeps["letters"];
  /** Every layer has streamed in (the scene is complete). */
  onLoaded?: () => void;
  /**
   * The site as the tileset describes it, as soon as the tileset is read —
   * long before the first frame: the HUD's places, minimap and sun readout
   * work while the scene is still loading.
   */
  onSiteInfo?: (info: SiteInfo) => void;
  /**
   * After `onLoaded`: whether tiles or their details are loading right now
   * (a flight streams new tiles in). Fires on changes only.
   */
  onBusy?: (busy: boolean) => void;
  /** the picture style being built while the last one still shows
   *  (style-switch.ts), and how far it is; null: none */
  onStyleComing?: (coming: StyleComing | null) => void;
  /** a manual look or move ended live mode (camera-pose.ts) */
  onFollowEnd?: () => void;
  /** whether there is a view to go back to (`goBack`) */
  onBack?: (available: boolean) => void;
  /** a further push of the zoom lands or takes off (camera-zoom.ts); null:
   *  the push is over */
  onZoomThreshold?: (at: ZoomThreshold | null) => void;
  /**
   * What was asked last ("Befragen", ADR 0042): a click, a long press or
   * `I` under the pointer, or a candidate chosen from the strip; null when
   * nothing stands there. `along`: everything the question's ray met;
   * `picked`: the whole selection, and whether every question adds to it.
   */
  onInquiry?: (
    inquiry: Inquiry | null,
    along: InquiryAlong | null,
    picked: Picked & { adding: boolean; quiet?: boolean }
  ) => void;
  /** walk, fly or Modell (plan 055): at the start of a switch */
  onModeChange?: (mode: ViewMode) => void;
  /** the loaded design as the *Entwurf* panel shows it (ADR 0054), null
   *  without one */
  onDesign?: (status: DesignStatus | null) => void;
  /** the stand-ins of the places the page named, where the settled view
   *  shows them (stand-in-watch.ts); `moving` once the camera moves */
  onStandIns?: (view: StandInView) => void;
  /** the sight lines past the loaded designs while the page watches them
   *  (`design.watchSight`), null: none */
  onDesignSight?: (view: SightView | null) => void;
  /**
   * Modell's view for the HUD (the scale bar, the north arrow, the
   * projection cards, the minimap's footprint), throttled like the pose;
   * null once Modell is left.
   */
  onModelView?: (view: ModelHud | null) => void;
  /** throttled (~10 Hz) player pose updates for the minimap */
  onPose?: (pose: PlayerPose) => void;
  /**
   * Load progress, stage by stage (lib/city/load-stages.ts). Fractions are
   * real where the pipeline can measure them — the compressed byte stream of
   * the two big downloads, the tile count of the neighbour block — and a plain
   * started/finished elsewhere. The HUD turns them into the loading screen,
   * the handover and the streaming pill.
   */
  onStage?: (update: LoadStageUpdate) => void;
  onStats?: (stats: CityWalkStats) => void;
  /**
   * The live bicycle counts while their data layer is on (data-overlays.ts),
   * for the HUD's list; [] when it is switched off.
   */
  onBikeCounts?: (counters: BikeCounter[]) => void;
  /**
   * The timetable trams' day and count while their data layer is on
   * (about once a second); null when it is switched off.
   */
  onTramStatus?: (status: TramCarsStatus | null) => void;
  /**
   * The traffic's hour (how busy the scene's instant is on the typical
   * daily curve) while its data layer is on, about once a second; null
   * when it is switched off.
   */
  onTrafficHour?: (status: TrafficHourStatus | null) => void;
  /**
   * Aborts startup mid-load (React StrictMode mounts effects twice in dev;
   * without this the doomed first instance would finish loading 19 MB of
   * tile data and leave a second canvas around until then).
   */
  signal?: AbortSignal;
  /** the site the route renders: its spawn, viewpoints and fallback place */
  site: Site;
  /** the 3D Tiles tileset to stream (lib/city/tileset.ts), a served URL */
  tilesetUrl: string;
  /** the head start the page made for that tileset and this start
   *  (boot-ahead.ts); without one the boot makes its own */
  ahead?: BootAhead;
  /** the page's `performance.timeOrigin`: a worker's clock starts later,
   *  and `boot:page-to-viewer` counts from the page's navigation */
  pageOrigin?: number;
}

/** The BVH worker's holds on these tiles' indexes. */
function heldIndexes(cities: Iterable<CityLayer>): Promise<void>[] {
  const held: Promise<void>[] = [];
  for (const city of cities) {
    if (city.held) {
      held.push(city.held);
    }
  }
  return held;
}

/** What the HUD drives of the design layer, and the sight lines to the
 *  landmarks with and without it (design-sight-rays.ts). */
export type DesignControls = Pick<
  DesignLayer,
  | "applyPlacementFile"
  | "load"
  | "placeHere"
  | "placementText"
  | "remove"
  | "setFileColours"
  | "setOnGround"
  | "setPlacement"
  | "moveBy"
  | "setReplaceExisting"
  | "setScale"
  | "status"
  | "setFamily"
  | "prepare"
  | "show"
  | "setShown"
> & {
  /** where one stands: the walk or fly camera's eye, under Modell's too */
  standpoint: () => SitePoint;
  sightLines: (places: readonly SightPlace[], from?: SitePoint) => SightLine[];
  /** the design and its neighbours measured (design-study.ts), null
   *  without one; rejects where it changes meanwhile or is stopped */
  measure: DesignStudy["measure"];
  stopMeasuring: DesignStudy["stop"];
  /** the landmarks whose sight lines the scene keeps working out as the
   *  view moves (`onDesignSight`), null: none (design-sight-watch.ts) */
  watchSight: (places: readonly SightPlace[] | null) => void;
  /** flies where all of the design is in the picture */
  visit: () => void;
};

/** An HUD panel over the canvas, in NDC: [x0, y0, x1, y1]. */
export type CoverBox = [number, number, number, number];

/**
 * The keys the scene acts on (keyboard-controls.ts on the page): R and I
 * act under the pointer, which the page knows (NDC; the centre without
 * one); V's style change is the page's own (its look store).
 */
export type SceneKeys = Omit<
  KeyboardActions,
  "cycleStyle" | "demolish" | "inquire"
> & {
  demolish: (ndc?: { x: number; y: number }) => void;
  /** `add`: Shift held, it adds to what is picked */
  inquire: (ndc?: { x: number; y: number }, add?: boolean) => void;
};

/**
 * The scene's imperative surface, where it runs (scene-server.ts serves it
 * to the page; the HUD drives it through scene-client.ts's `CityWalkHandle`,
 * in dev/test builds `window.__poc` too). The look values are NOT here:
 * they live in the look store passed in through CityWalkOptions, which the
 * scene subscribes to.
 */
export interface SceneApp {
  /** Restores a camera pose captured by getCameraState (snapshot replay). */
  applyCameraState: (state: CameraState) => void;
  /** Removes the inquiry mark (the card was closed). */
  clearInquiry: () => void;
  demolishAtCrosshair: () => void;
  /**
   * A planner's design in the city (design-layer.ts, ADR 0054): read on
   * the device, placed, turned, lifted; its status comes through
   * `onDesign`.
   */
  design: DesignControls;
  /** Ends the scene; settles once its teardown is through (a teardown
   *  error goes to the reports, never rejects): the page's worker is
   *  ended only after it. */
  dispose: () => Promise<void>;
  /**
   * Asks what stands at a screen point (NDC; the centre when omitted),
   * marks it and reports it through `onInquiry`; tests and QA call it.
   */
  inquireAt: (ndc?: { x: number; y: number }, add?: boolean) => Inquiry | null;
  /** Where the view's subject stands (NDC) in Modell — the preset's
   *  pivot, where `flyToViewpoint` puts a place — or undefined: the centre. */
  focusNdc: () => { x: number; y: number } | undefined;
  /** A glide (the pose's or Modell's) or a dolly zoom is under way. */
  viewMoving: () => boolean;
  /** Tiles or their dressing are still streaming in for the view, or the
   *  chosen picture style is being built. */
  streamBusy: () => boolean;
  /** makes a pick of the selection the active one (its card) */
  selectPick: (index: number) => void;
  /** takes a pick out of the selection */
  removePick: (index: number) => void;
  /**
   * The open card's thing seen another way: `round` flies up to it and
   * circles it, `front` stands on foot before it, `above` looks down on it.
   * Nothing in Modell, whose view has its own turning.
   */
  viewPick: (how: "above" | "front" | "round") => void;
  /** Demolishes the open card's building and closes the card. */
  demolishPick: () => void;
  /** every pick as a place to frame (site CRS; its foot, height and
   *  footprint radius), in the selection's order */
  pickTargets: () => (AskTarget & { pick: number })[];
  /** the card's *Mehrere*: every question adds to the selection, as a
   *  Shift+click does (a touch screen has no Shift) */
  setAddingPicks: (on: boolean) => void;
  /**
   * Selects what stands at each place (EPSG): the places *Frag die Stadt*
   * named. One whose tile is not loaded yet is picked when it arrives,
   * for `PLACES_WAIT_MS`. `add`: joins them to what is picked (a lasso
   * drawn with Shift) instead of replacing it.
   */
  pickPlaces: (
    places: readonly { r?: number; x: number; y: number }[],
    /** `quiet`: an answer's own selection, a phone leaves its card closed */
    how?: { add?: boolean; quiet?: boolean }
  ) => void;
  /** A ring of the sun's shadow map still waits for its redraw. */
  shadowBusy: () => boolean;
  /** What the nameplate sets in the city and where (nameplate-layer.ts),
   *  null while nothing is named; tests and QA read it. */
  nameplateShown: () => { title: string; mode: string; spot: string } | null;
  /** Shows another candidate of the last question (the strip's click):
   *  marks it and reports it through `onInquiry`. */
  selectCandidate: (index: number) => Inquiry | null;
  /** Outlines a candidate of the last question while the pointer is on
   *  it in the strip; null outlines the chosen one again. */
  previewCandidate: (index: number | null) => void;
  /** The provenance manifest (lib/city/provenance.ts), when the tileset
   *  names one: the inquiry card's source lines. */
  provenanceUrl: string | null;
  /** The site's walks (lib/city/walks.ts), when the tileset names them:
   *  the Karte tab's Spaziergänge. */
  walksUrl: string | null;
  /** Frag die Stadt's answers told ahead (lib/city/konserve.ts), when the
   *  tileset names them. */
  konserveUrl: string | null;
  /** The canvas's new size (scene-host.ts follows the page's layout). */
  resize: (size: CanvasSize) => void;
  /** The HUD's panels over the canvas: the nameplate keeps clear of them. */
  setCovers: (boxes: readonly CoverBox[]) => void;
  /** The places the HUD's stand-ins stand for (ADR 0065): reported back
   *  through `onStandIns` where the settled view shows them. */
  setStandInPlaces: (places: readonly StandInPlace[]) => void;
  /** The page's loading veil is gone: `boot:veil-drop` on the trace,
   *  and the spans it ends and starts (stream-timing.ts). */
  veilDropped: () => void;
  /** A still or covered scene draws its next frames: what the page asks
   *  of it shows (scene-server.ts wakes it for every call). */
  wake: () => void;
  /** The HUD covers the scene (a phone's sidebar sheet): it draws only
   *  what is asked of it, and while it moves (lib/city/frame-pace.ts). */
  setCovered: (covered: boolean) => void;
  /** The visitor only listens (the Hörmodus): the scene barely draws. */
  setListening: (listening: boolean) => void;
  /** What the page's pointer adapter (touch-controls.ts) drives. */
  touch: ScenePointer;
  /** What the page's keyboard adapter (keyboard-controls.ts) drives. */
  keys: SceneKeys;
  /**
   * The page is about to reload after the render stopped (the failure
   * card's buttons): frees the GPU — three's renderer and its device —
   * and settles within RELEASE_WAIT_MS. Nothing draws after it.
   */
  releaseGpu: () => Promise<void>;
  /**
   * The page is about to reload to a heavier budget (*Qualität*'s full
   * detail) on a GPU that works: the whole app torn down — every tile,
   * buffer and texture destroyed one by one, then the renderer and its
   * device — settling once the device reports itself destroyed, within
   * TEARDOWN_WAIT_MS. A reload after `releaseGpu` alone left the old
   * page's GPU memory to WebKit, which frees it only once the old document
   * is collected: the new page, booting in the same process, died at a
   * third of what a fresh one holds. Nothing draws after it.
   */
  disposeForReload: () => Promise<void>;
  /**
   * Teleports the camera (world/Y-up coords) — used by tests and QA.
   * Switches to fly mode so the ground clamp doesn't drag the camera down.
   */
  flyTo: (position: Xyz, lookAt: Xyz) => void;
  /**
   * Smoothly glides the camera to a curated scenic Viewpoint (animated, unlike
   * the instant applyCameraState), landing in the viewpoint's movement mode
   * (in Modell: centres on it); `glide` paces it, lets a drag look about
   * on the way and hears its progress (camera-pose.ts). Returns how long
   * the glide takes (s; 0 in Modell, which centres at once and tells
   * `onProgress` 1).
   */
  flyToViewpoint: (
    viewpoint: ViewpointGeometry,
    glide?: GlideOptions
  ) => number;
  /**
   * The current pose as a vantage — what the HUD stores when you save a view,
   * so restoring it is the same animated glide as any curated one.
   */
  captureViewpoint: () => ViewpointGeometry;
  /**
   * *Frag die Stadt*'s view of `places` (lib/city/ask-view.ts), framed
   * here, where the loaded buildings and the canvas are: for the walk/fly
   * camera's shape, with sight lines past the tiles whose BVH is built.
   */
  frameView: (
    places: readonly AskTarget[],
    from: { x: number; y: number } | null,
    sun: FrameContext["sun"],
    /** the kind of picture (lib/city/ask-shots.ts) */
    shot?: FramedShot
  ) => Framed;
  /** Whether every one of `places` stands in the free part of the
   *  picture, near and in sight: `zeige` then only marks them. */
  inPicture: (places: readonly AskTarget[]) => boolean;
  /**
   * Where a data layer is well seen (lib/city/layer-stages.ts): the stage
   * most worth flying to from the camera, and whether one of the layer's
   * stages is in the picture already (or the camera is gliding: an
   * answer's own flight is under way). Null where it offers none.
   */
  layerStage: (
    key: DataLayerKey
  ) => { name: string; seen: boolean; x: number; y: number } | null;
  /** On foot: the walker before `place`, on the side of `from`, the
   *  pitch over the terrain's slope (lib/city/ask-view.ts `streetView`). */
  streetViewOf: (
    place: AskTarget,
    from: { x: number; y: number } | null
  ) => ViewpointGeometry;
  /** Captures the full camera pose for a reproducible snapshot. */
  getCameraState: () => CameraState;
  /**
   * What the scene still holds against what the renderer keeps on the GPU
   * (QA/diagnostics): buffers the renderer holds beyond the scene's own
   * are a leak.
   */
  getGpuDebug: () => GpuDebug;
  /**
   * A row for every build the scene draws with, and what each asks of
   * WebGPU's per-pipeline limits (pipeline-budget.ts, plan 094): the e2e
   * "limits" test's read. No rows in a production build.
   */
  getPipelineBudget: (query?: PipelineBudgetQuery) => Promise<PipelineBudget>;
  /** Live DoF focus state + last crosshair raycast hit (QA/diagnostics). */
  getFocusDebug: () => FocusInfo & {
    hitDist: number | null;
    hitName: string | null;
  };
  /** current Building footprint polygons (EPSG) — shrinks when demolishing */
  getFootprints: () => MapFootprints;
  getPose: () => PlayerPose;
  /**
   * GPU counters for perf work: the draw calls and triangles of the last
   * frame (every pass: shadow map, scene, post).
   */
  getRenderInfo: () => {
    calls: number;
    /**
     * Node builds made while a frame drew, since the boot: a compile
     * builds between frames, so these were built by the frame that first
     * drew them — `shadow` the shadow pass's (no compile reaches it: three
     * skips the shadow map while it precompiles), `other` the rest (the
     * post passes' first frames, anything a compile missed).
     */
    framedBuilds: { other: number; shadow: number };
    /** compiles queued or in flight (compile-lanes.ts `compilesQueued`):
     *  a tile shows after its compile wait even if its compile has not
     *  had its turn yet, and what it hides until dark builds then */
    compilesQueued: number;
    /** estimated GPU bytes of geometry + textures + shadow map */
    gpuBytes: number;
    /**
     * What the renderer itself holds on the GPU (three's `info.memory`):
     * counts and bytes of attributes, textures, programs, uniform buffers
     * and render targets — the counters to watch for a leak.
     */
    memory: Readonly<Record<string, number>>;
    /** the last frame's render passes (three's `frameCalls`: every pass) */
    passes: number;
    triangles: number;
  };
  /** the site's most notable landmarks (Wikidata), for the HUD's list */
  landmarks: Landmark[];
  /** the scene's geographic position — the HUD's sunrise/sunset times */
  latLng: { lat: number; lng: number };
  /** the minimap's picture of the site and the extent it shows
   *  (lib/city/minimap.ts), or none */
  mapPicture: MapPicture | null;
  /** recenter offset, lets callers map EPSG coords -> world coords */
  offset: { cx: number; cy: number };
  /** analog joystick input: x = strafe right, y = forward, both [-1, 1];
   *  `fast`: pushed beyond its rim, it runs */
  setMoveInput: (x: number, y: number, fast?: boolean) => void;
  /** analog height-slider input (in the air), [-1, 1]: + climbs */
  setClimbInput: (v: number) => void;
  /** The HUD's + (1) and − (−1): nearer to the middle of the picture, or
   *  back from it, in every view. */
  zoomStep: (way: 1 | -1) => void;
  /** The HUD's compass: the view turns north, in every view. */
  turnNorth: () => void;
  /** Back to the view before the last jump. */
  goBack: () => void;
  setMovementMode: (mode: MovementMode) => void;
  /** walk, fly or Modell — a switch into or out of Modell is a dolly zoom */
  setViewMode: (mode: ViewMode) => void;
  getViewMode: () => ViewMode;
  /**
   * Bild speichern (plan 055): the next frame as a canvas — a parallel
   * view rendered larger than the canvas in tiles (lib/city/image-export.ts)
   */
  captureImage: () => Promise<CapturedImage>;
  /** M: into Modell, or back to where it was entered from */
  toggleModel: () => void;
  /** Modell's Ausschnitt: the middle of the view as a model, or the whole city */
  setCutOut: (on: boolean) => void;
  /** Modell's view (plan 055): its projection, scale, turn and tilt */
  setModelPreset: (preset: ModelPresetId) => void;
  /** a scale denominator at 96 dpi (1 : n) */
  setModelScale: (denominator: number) => void;
  /** Modell: one zoom key's step in or out, about a canvas point (NDC)
   *  that stays where it is — a stand-in's; nothing off Modell */
  zoomModelAt: (ndcX: number, ndcY: number, zoomIn: boolean) => void;
  /** turns Modell's view by `deg` (the rotate buttons) */
  turnModel: (deg: number) => void;
  /** turns Modell's view to a compass heading (the north arrow: 0) */
  turnModelTo: (deg: number) => void;
  /** Vogelschau's tilt, degrees below the horizon */
  setModelTilt: (deg: number) => void;
  /** the Militärperspektive's heights: 1 = full, ⅔ … */
  setModelShear: (k: number) => void;
  getModelHud: () => ModelHud | null;
  /**
   * The aim (grid heading + pitch, degrees) the view eases towards while it
   * follows the phone; null stops following (camera-pose.ts).
   */
  setFollowAim: (aim: FollowAim | null) => void;
  /** live mode's GPS ground point (EPSG), null stops (camera-pose.ts) */
  setFollowPosition: (epsg: { x: number; y: number } | null) => void;
  /**
   * Moves the sun to an instant. `preview` marks a step of a drag through
   * the day: what is dear and not needed at every step (the sky's
   * reflection) follows a few times a second; the call without it, which
   * ends the drag, brings everything up to date at once.
   */
  setSun: (date: Date, preview?: boolean) => SunState;
  /**
   * Lets the heavy dressing start — vegetation, lamps, rails — and
   * the terrain BVHs. Held back so its synchronous chunks cannot stutter the
   * frames the city arrives in; idempotent, and a no-op once the scene is
   * disposed.
   */
  startStreaming: () => void;
  /**
   * Puts the camera on a vantage at once, no glide (the spawn, "locate
   * me"), landing in the vantage's movement mode.
   */
  placeAt: (viewpoint: ViewpointGeometry) => void;
  /** Drops the player at EPSG coordinates, standing on the terrain. */
  teleportTo: (epsgX: number, epsgY: number) => void;
  /** Glides to EPSG coordinates (the minimap click; camera-pose.ts). */
  glideToSpot: (epsgX: number, epsgY: number) => void;
  /** Where the glide in progress lands (EPSG), or null. */
  getGlideTarget: () => { epsgX: number; epsgY: number } | null;
  /** Stops a glide in progress where it is (a walk ended on the way). */
  stopGlide: () => void;
  /** the site's extent in EPSG coordinates — the minimap frame */
  terrainBounds: TerrainBounds;
}

/**
 * three's WebGPURenderer on WebGPU, the only backend the viewer draws with
 * (ADR 0027): where three would fall back to WebGL2 (no adapter), the
 * scene says the device cannot draw it.
 */
async function createRenderer(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  size: CanvasSize,
  budget: SceneBudget
): Promise<WebGPURenderer> {
  // No MSAA: the scene renders into the post stack's own target and SMAA
  // carries the AA (post-stack.ts); a multisampled canvas would only be
  // resolved for a full-screen quad.
  const renderer = new WebGPURenderer({
    // the page's canvas, or that canvas in the scene's worker (ADR 0061):
    // its CSS box is the page's, so three never styles it
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    // Depth from 1 at the near plane to 0 at the far one, in floats: the
    // float's precision then grows with the distance the 1/z mapping loses,
    // so surfaces kilometres off stop fighting. three turns the depth test,
    // the clear, the polygon offsets, the shadow maps and its depth helpers
    // round itself; what reads raw depth here asks
    // `reversedDepthBuffer` (stylize-effect.ts, view-ray.ts). `?depth=standard`
    // draws with the plain buffer, to compare.
    reversedDepthBuffer: reversedDepthFromSearch(pageView.search),
  });
  try {
    await streamTimings.timed(
      "boot:renderer-init",
      async () => await renderer.init()
    );
  } catch (error) {
    // No adapter and no fallback either (the preflight only sees that
    // `navigator.gpu` exists): free what init made, and say why in the
    // HUD's words rather than three's raw backend error (kept as `cause`).
    renderer.dispose().catch(() => {
      // the backend is already unusable: its dispose has nothing to add to
      // the error below
    });
    throw new Error(NO_GPU_MESSAGE, { cause: error });
  }
  // three fell back to WebGL2 (no adapter after all): not a backend the
  // viewer draws with
  if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) {
    renderer.dispose().catch(() => {
      // the error below says what matters
    });
    throw new Error(NO_GPU_MESSAGE);
  }
  // The `lite` profile renders at half linear resolution (a quarter of the
  // pixels) and lets the browser upscale. The canvas fills the viewport and
  // the HUD needs a desktop-width window to lay out, so this — not the
  // Playwright viewport — is the only honest way to cut fill-rate in the
  // headless suite, where every pixel is shaded on the CPU. Fill-rate is what
  // the post stack costs, and the post stack is most of a frame.
  renderer.setPixelRatio(
    pixelRatioFor(budget.profile, budget.tier, size.dpr, budget.safety)
  );
  // (the page sizes the canvas's box: `false` leaves its style alone)
  renderer.setSize(size.width, size.height, false);
  renderer.shadowMap.enabled = true;
  // getRenderInfo reads the last rendered frame: the loop resets the
  // counters itself, right before it draws (a held frame keeps them).
  renderer.info.autoReset = false;
  // PCFShadowMap with a raised `shadow.radius` is soft (a Vogel disk, see
  // sun-rig.ts), and VSM paints a grid on lit faces here: tight contact +
  // artefact-free surfaces. Its only weakness is the texel staircase on
  // shadow edges at a grazing sun, which a fine-texel camera-following
  // frustum keeps small.
  renderer.shadowMap.type = PCFShadowMap;
  // The on-demand shadow gate lives on the LIGHT (`sun.shadow.autoUpdate` in
  // sun-rig.ts): the sun is the only shadow caster (lamp lights are
  // castShadow:false) and the rig re-renders the map from inside the render
  // loop whenever its camera-following frustum moves. The ~640k-triangle
  // depth pass is what gets skipped.
  return renderer;
}

/**
 * Counts the node builds (TSL → WGSL, on the main thread) made while a
 * frame draws, through three's public debug hook: the in-frame builds
 * `getRenderInfo` reports. A compile builds between frames, so nothing it
 * builds is counted.
 */
function framedBuildCounter(renderer: WebGPURenderer) {
  const counts = { other: 0, shadow: 0 };
  let drawing = false;
  renderer.debug.onNodeBuilderCreated = (_builder, renderObject) => {
    if (!drawing) {
      return;
    }
    // The render object's material, not the builder's: three calls the
    // hook before it hands the builder the material it builds (the shadow
    // pass's own, for a caster), and the builder holds the object's.
    // reason: the hook types its render object `unknown`, and the shadow
    // pass's material flag is not in the @types.
    const { material } = renderObject as {
      material?: { isShadowPassMaterial?: boolean };
    };
    if (material?.isShadowPassMaterial === true) {
      counts.shadow += 1;
    } else {
      counts.other += 1;
    }
  };
  return {
    counts,
    draw: (render: () => void) => {
      drawing = true;
      try {
        render();
      } finally {
        drawing = false;
      }
    },
  };
}

/**
 * Whether a camera moved since the last call (a different camera counts):
 * its position, its turn and its projection (Modell's zoom).
 *
 * The comparisons need an epsilon, NOT `equals`: the walk-mode eye height
 * approaches the ground exponentially (approachHeight), and live mode's
 * follow, a glide's end and Modell's damping ease in the same way, so after
 * a stop the camera keeps changing in the last few ulps for ~220 frames — an
 * exact comparison would count it moving ~3.5 s past every stop. 1e-8 m² is
 * 0.1 mm of travel, four orders below one frame of walking (0.15 m at
 * 60 Hz); 1 - |dot| for two unit quaternions ~= theta^2 / 8, so 1e-9 is
 * ~0.005° of turn — far below one pixel of mouse-look, far above numerical
 * noise.
 */
function watchMotion(): (view: Camera) => boolean {
  const MOVED_DIST_SQ = 1e-8;
  const MOVED_QUAT_DOT = 1e-9;
  const MOVED_PROJECTION = 1e-7;
  let last: Camera | undefined;
  const position = new Vector3();
  const quaternion = new Quaternion();
  const projection = new Matrix4();
  return (view) => {
    const changedProjection = view.projectionMatrix.elements.some(
      (v, i) =>
        Math.abs(v - projection.elements[i]) >
        MOVED_PROJECTION * Math.max(1, Math.abs(v))
    );
    const moved =
      view !== last ||
      changedProjection ||
      view.position.distanceToSquared(position) > MOVED_DIST_SQ ||
      1 - Math.abs(view.quaternion.dot(quaternion)) > MOVED_QUAT_DOT;
    last = view;
    position.copy(view.position);
    quaternion.copy(view.quaternion);
    projection.copy(view.projectionMatrix);
    return moved;
  };
}

/**
 * Tells the crash trail what the renderer runs on, and chains its public
 * device-lost and GPU-error callbacks through it (three's own handlers
 * still run: they log and stop the renderer).
 */
function traceRenderer(
  renderer: WebGPURenderer,
  trail: SceneTrail,
  safety: SafetyLevel
): void {
  trail.set({
    backend: "WebGPU",
    pixelRatio: renderer.getPixelRatio(),
    safety,
  });
  if (safety > 0) {
    // A lighter page (lib/city/gpu-safety.ts): what the device went through.
    trail.note("safety", `level ${safety}`);
  }
  const onLost = renderer.onDeviceLost.bind(renderer);
  renderer.onDeviceLost = (info) => {
    trail.note("device-lost", `${info.reason ?? ""} ${info.message}`);
    onLost(info);
  };
  const onError = renderer.onError.bind(renderer);
  // reason: typed as a string; the WebGPU backend passes { type, message }.
  renderer.onError = (info: string | { type?: string; message?: string }) => {
    trail.note(
      "gpu-error",
      typeof info === "string"
        ? info
        : `${info.type ?? ""} ${info.message ?? ""}`
    );
    onError(info as string);
  };
}

/** The part of a WebGPU device the resume guard probes with. */
interface ProbedDevice {
  createCommandEncoder: () => { finish: () => unknown };
  queue: { submit: (commandBuffers: unknown[]) => void };
}

/**
 * Settles once the renderer's WebGPU device is lost — after its destroy,
 * when the GPU process has taken it. three ignores a loss for `destroyed`
 * (no recovery runs).
 */
async function deviceGone(renderer: WebGPURenderer): Promise<void> {
  const backend = renderer.backend as {
    device?: { lost: Promise<unknown> } | null;
  };
  await backend.device?.lost;
}

/**
 * Whether the GPU still answers: an empty command buffer, encoded and
 * submitted. When iOS has taken Safari's GPU process, WebKit throws right
 * here ("Unable to make command encoder", "Unable to finish") — before
 * any device-lost arrives, and before a frame throws the same way. The
 * error's message, or null.
 */
function probeGpu(renderer: WebGPURenderer): string | null {
  const backend = renderer.backend as { device?: ProbedDevice | null };
  const device = backend.device ?? null;
  if (!device) {
    return null;
  }
  try {
    const encoder = device.createCommandEncoder();
    device.queue.submit([encoder.finish()]);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Frees the GPU before the page reloads: the device goes at once
 * (`disposeAndDestroy`) — WebKit otherwise frees its allocations only once
 * the old document is collected, after the new page started allocating in
 * the same process — and three's dispose unhooks every geometry's dispose
 * listener, so a geometry freed later (a compile settling, the tile cache)
 * can no longer reach three's destroyAttribute with an attribute whose
 * upload failed, which threw. Settles within RELEASE_WAIT_MS either way.
 */
async function releaseGpu(renderer: WebGPURenderer): Promise<void> {
  // (a dispose that fails still lets the reload go on)
  await Promise.race([
    releaseRenderer(renderer),
    new Promise<void>((resolve) => {
      setTimeout(resolve, RELEASE_WAIT_MS);
    }),
  ]);
}

/**
 * Unloads every tile the cache holds that is not in use, at once (on a
 * hide, in an emergency): for that call the cache keeps none of them and
 * frees all its excess — it frees 5 % per call otherwise, the rest a frame
 * later, and no frame runs in a hidden page. Both bounds are back as they
 * were after it: what the cache keeps from then on is the caller's (the
 * memory governor's step). Public API of 3DTilesRendererJS's cache.
 */
function shedUnusedTiles(cache: {
  minBytesSize: number;
  unloadPercent: number;
  unloadUnusedContent: () => void;
}): void {
  const { minBytesSize, unloadPercent } = cache;
  cache.minBytesSize = 0;
  cache.unloadPercent = 1;
  try {
    cache.unloadUnusedContent();
  } finally {
    cache.minBytesSize = minBytesSize;
    cache.unloadPercent = unloadPercent;
  }
}

/** Bytes as whole megabytes. */
const mb = (bytes: number) => Math.round(bytes / 1_048_576);

/**
 * What the renderer holds, by kind, for the crash trail's heartbeat: the
 * counts, and the MB of the two kinds that weigh — so a report says
 * whether geometry or rasters ran a phone out of GPU memory.
 */
function heldByKind(m: WebGPURenderer["info"]["memory"]): string {
  return (
    `${m.attributes}a ${mb(m.attributesSize + m.indexAttributesSize)}MB ` +
    `${m.textures}t ${mb(m.texturesSize)}MB ${m.renderTargets}rt ` +
    `${m.programs}p ${m.uniformBuffers}u`
  );
}

/**
 * What the tile stream holds and does, for the crash trail's heartbeat:
 * the terrain levels loaded with their rasters (fine, coarse), the tile
 * cache against its bounds, the tile contents in flight and those that
 * failed — what tells a GPU that ran out from a page killed in the middle
 * of a download burst.
 */
function streamByKind(
  stream: ReturnType<typeof createTileStream>
): Partial<Parameters<CrashTrail["beat"]>[0]> {
  let fine = 0;
  for (const terrain of stream.terrains) {
    fine += terrain.level === 0 ? 1 : 0;
  }
  const cache = stream.tiles.lruCache;
  // (public in 3DTilesRendererJS's code, missing from its types)
  const { stats } = stream.tiles as unknown as {
    stats: { downloading: number; parsing: number; failed: number };
  };
  return {
    fine,
    coarse: stream.terrains.size - fine,
    cacheMB: cache.cachedBytes / 1_048_576,
    cacheMinMB: cache.minBytesSize / 1_048_576,
    cacheMaxMB: cache.maxBytesSize / 1_048_576,
    downloading: stats.downloading,
    parsing: stats.parsing,
    failed: stats.failed,
  };
}

/** Reprojects the recenter point (the spawn tile's centre) for SunCalc. */
function siteLatLng(
  site: Site,
  epsg: number,
  offset: { cx: number; cy: number }
): { lat: number; lng: number } {
  return utmToLatLng(epsg, offset.cx, offset.cy) ?? site.fallbackLatLng;
}

export async function createCityWalkApp(
  opts: CityWalkOptions
): Promise<SceneApp> {
  // before the first build: WebKit's slices otherwise wait for a clamped
  // timer (main-yield.ts)
  installMainYield();
  // What the page spent before the viewer's code ran: its HTML, the
  // hydration, this chunk (on a page opened at the city's route; one come
  // to from another page counts from that page's load).
  if (streamTimings.markedAt("boot:viewer-start") === undefined) {
    const navigation =
      opts.pageOrigin === undefined
        ? 0
        : opts.pageOrigin - performance.timeOrigin;
    streamTimings.since("boot:page-to-viewer", navigation);
    streamTimings.markOnce("boot:viewer-start");
  }
  // The tileset and the boot tile's first contents, under way while the
  // renderer starts and the scene is set up (boot-ahead.ts): the page's
  // own head start when it made one for this tileset, or one from here.
  const tilesetHref = new URL(opts.tilesetUrl, pageView.href).href;
  const ahead =
    opts.ahead?.url === tilesetHref
      ? opts.ahead
      : bootAhead(tilesetHref, opts, opts.signal);
  const renderer = await createRenderer(
    opts.canvas,
    opts.size,
    opts.budget
  ).catch((error: unknown) => {
    ahead.release();
    throw error;
  });
  // three's own errors (a pipeline that failed to build, and why): into
  // the trail, which saw only what came after them (three-console.ts)
  const trailThree = opts.trail
    ? routeThreeErrors(opts.trail.error)
    : () => {
        // no trail: three prints as it does
      };
  if (opts.trail) {
    traceRenderer(renderer, opts.trail, opts.budget.safety);
  }
  const scene = new Scene();
  scene.background = new Color(SKY_COLOR);

  // Everything bootApp creates registers its teardown here, so a boot that
  // throws halfway (a real load failure, or the StrictMode remount aborting
  // one) frees exactly what a clean dispose would. Without it the post stack's
  // screen targets, the style materials, the listeners and the per-tile
  // layer controls survived a failed boot.
  // The scene-wide shared resources (three-utils.ts `sceneShared`) go with
  // the last app that holds them: first in, so they unwind last.
  const cleanups: (() => void)[] = [
    trailThree,
    retainSceneMaterials(),
    retainOpenSkyTexture(),
    ahead.release,
  ];
  // `?trace=1`: the stream's timings on the browser's timeline, the long
  // tasks counted, the summary printed once loaded (stream-timing.ts).
  const tracing = traceRequested(pageView.search);
  if (tracing) {
    cleanups.push(startTrace());
  }
  // `?inspect=1`: three's Inspector over the canvas (inspector.ts)
  if (inspectRequested(pageView.search)) {
    // a QA aid: a chunk that fails to load leaves the boot as it was
    cleanups.push(
      await attachInspector(renderer).catch(() => () => {
        // nothing to undo: the inspector never attached
      })
    );
  }
  try {
    return await bootApp(opts, renderer, scene, cleanups, ahead);
  } catch (error) {
    // Centralized teardown: covers both abort (StrictMode remount) and real
    // load failures — otherwise the dead canvas would linger in the DOM.
    // The failure goes out only once the renderer is released.
    await teardown(cleanups, scene, renderer).catch(reportTeardown);
    throw error;
  }
}

/** A teardown that threw has still released the renderer: the error goes
 *  to the page's handler (and so to the reports), never unhandled. */
function reportTeardown(error: unknown): void {
  globalThis.reportError?.(error);
}

/**
 * The one teardown of an app, clean or failed: its registered cleanups, the
 * scene's GPU resources, then the renderer with its device — the next app
 * (a StrictMode remount, a round trip to /wissen) makes its own canvas and
 * device; whatever still points at this one draws nothing.
 */
async function teardown(
  cleanups: (() => void)[],
  scene: Scene,
  renderer: WebGPURenderer
): Promise<void> {
  try {
    try {
      runCleanups(cleanups);
    } finally {
      // (`runCleanups` throws what a cleanup threw, after the last one)
      disposeObject3D(scene);
    }
  } finally {
    // whatever a cleanup threw, the renderer and its device go
    await releaseRenderer(renderer);
  }
}

/**
 * The teardown before a reload to a heavier page (`disposeForReload`):
 * the same, but every buffer and texture is destroyed by three one by one
 * while it still listens — the stream's shared rasters (the class raster,
 * its splat, NDVI, sky view: tens of MB on a phone) free in a promise's
 * turn (shared-rasters.ts `clear`), so the renderer goes a task later;
 * after its dispose only the device's own destroy would reach them. Never
 * rejects: a cleanup that throws still lets the renderer and its device go,
 * and its error goes to the reports once they have (as `teardown`'s).
 */
async function teardownWhole(
  cleanups: (() => void)[],
  scene: Scene,
  renderer: WebGPURenderer,
  /** what the renderer still holds once the scene is gone, before it goes */
  onSceneGone: (memory: {
    geometries: number;
    textures: number;
    total: number;
  }) => void
): Promise<void> {
  let failed: { error: unknown } | null = null;
  try {
    try {
      runCleanups(cleanups);
    } finally {
      disposeObject3D(scene);
    }
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    onSceneGone(renderer.info.memory);
  } catch (error) {
    // The renderer and its device go regardless (below), then the error.
    failed = { error };
  } finally {
    stopWorkers();
  }
  await releaseRenderer(renderer);
  if (failed) {
    reportTeardown(failed.error);
  }
}

/** Before a reload, once the stream is gone: the ground, BVH and niche workers
 *  go, and their heaps with them, not when the old document is collected
 *  (the new page boots in the old one's process). Not in `releaseGpu`:
 *  there the stream lives on (the tiles still parsing send their jobs),
 *  so a stop there would start them again or, latched, move that work
 *  onto this thread; the workers then go with the old document. */
function stopWorkers(): void {
  stopGroundWorker();
  stopBvhWorker();
  stopNicheWorker();
}

/** The renderer and its device (or its context); the canvas is the
 *  page's (scene-host.ts takes it out). */
async function releaseRenderer(renderer: WebGPURenderer): Promise<void> {
  await disposeAndDestroy(renderer).catch(() => {
    // a dispose that fails leaves nothing more to free
  });
}

/**
 * three's dispose with its device destroyed at once — upstream workaround
 * (docs/rendering.md, "Workarounds for upstream bugs"): three (r187, r188)
 * waits for the GPU's last timestamps before it destroys the device — once
 * a `GPUTimer` has timed a frame (the frame meter's) — behind every
 * queued frame and compile (26 s on SwiftShader), while the device and its
 * memory stay and the page waits. The device goes first; three's frees run
 * a turn later, on a destroyed device, where freeing is allowed; the
 * timestamps' read-back is refused (three logs it once) and three ignores
 * a loss for `destroyed` (`deviceGone`). Rejects as three's dispose does.
 */
async function disposeAndDestroy(renderer: WebGPURenderer): Promise<void> {
  const disposed = renderer.dispose();
  const backend = renderer.backend as {
    device?: { destroy: () => void } | null;
  };
  backend.device?.destroy();
  await disposed;
}

/** The whole site's extent in EPSG coordinates (the minimap frame). */
function unionBounds(extras: TilesetExtras): TerrainBounds {
  let acc: TerrainBounds = [
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ];
  for (const { bounds: b } of extras.tiles) {
    acc = [
      Math.min(acc[0], b[0]),
      Math.min(acc[1], b[1]),
      Math.max(acc[2], b[2]),
      Math.max(acc[3], b[3]),
    ];
  }
  return acc;
}

/** The stream's change handler until the scene has one: nothing is built. */
const noChange = (): void => {
  // a change before the first build has nothing to update
};

/** The trees' leaves and litter and the trunks' shade follow the scene's
 *  calendar day (the climate's, already shifted). */
const groundSeason = (day: number): void => {
  footLitter.value = leafLitterAt(day);
  crownLeaf.value = seasonAt(day, 0).leaf;
};

/** The roots' census, over the ones that exist. */
const sceneCensusOf = (roots: (Object3D | undefined)[]): SceneCensus =>
  sceneCensus(roots.filter((r): r is Object3D => r !== undefined));

/** Now, as the lifecycle machine's signals carry it. */
const signalTime = () => ({
  now: performance.now(),
  hidden: pageView.hidden,
});

/** An outline's body for its nameplate (`nameplateBody` of its
 *  triangles), null for a flow or nothing. */
const bodyOf = (shape: OutlineSelection | null): NameplateBody | null =>
  shape && "positions" in shape ? nameplateBody(shape.positions) : null;

/** Triangle soups end to end, in one array. */
function joinedPositions(parts: readonly Float32Array[]): Float32Array {
  const joined = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    joined.set(p, at);
    at += p.length;
  }
  return joined;
}

/** Every pick's shape in one mask (a counted flow is drawn alone: its
 *  program is the layer's, not the triangles'). */
const outlineShapes = (
  all: readonly (OutlineSelection | null)[]
): OutlineSelection | null => {
  const shapes = all.filter((o): o is OutlineSelection => o !== null);
  const flow = shapes.find((o) => "flow" in o);
  if (flow || shapes.length <= 1) {
    return flow ?? shapes[0] ?? null;
  }
  const solid = shapes as { positions: Float32Array; reach: number }[];
  return {
    positions: joinedPositions(solid.map((o) => o.positions)),
    // the most lenient stand-in's depth: a building's own triangles
    // still meet the scene's surface where they show
    reach: Math.max(...solid.map((o) => o.reach)),
  };
};

async function bootApp(
  opts: CityWalkOptions,
  renderer: WebGPURenderer,
  scene: Scene,
  cleanups: (() => void)[],
  ahead: BootAhead
): Promise<SceneApp> {
  const { budget } = opts;
  // the canvas's CSS size, as the page last measured it (`resize`)
  let viewSize: CanvasSize = opts.size;
  let disposed = false;
  // A boot that fails or is aborted is torn down without `leave()`: what
  // still resolves afterwards (a plate, a stats timer, a cut-out) must
  // find the app gone. First in, so it holds once every cleanup has run.
  cleanups.push(() => {
    disposed = true;
  });
  const framedBuilds = framedBuildCounter(renderer);
  // the look as it shows: a chosen style is built first (style-switch.ts)
  const shownLook = createStyleSwitch(opts.look, (coming) =>
    opts.onStyleComing?.(coming)
  );
  cleanups.push(shownLook.dispose);

  const camera = new PerspectiveCamera(
    DEFAULT_FOV,
    viewSize.width / Math.max(viewSize.height, 1),
    0.3,
    6000
  );
  scene.add(camera);
  // What the tile renderer streams for while walking or flying: the
  // camera's twin with its far plane where the fog ends (`streamFarFor`,
  // synced every frame before the stream's update). The 6 km frustum loaded,
  // compiled, gave a BVH to and drew every building tile out to the site's
  // edge as plain fog colour; the camera itself keeps its far plane for the
  // sky dome. Modell streams for its own camera (`swapCamera`).
  const streamCamera = new PerspectiveCamera(
    camera.fov,
    camera.aspect,
    camera.near,
    camera.far
  );
  // What the post passes know of the camera drawing the frame (view-lens.ts),
  // and that camera: walk/fly's, or Modell's parallel one (model-rig.ts,
  // created with the pose below).
  const lens = createViewLens();
  let rig: ModelRig | null = null;
  const activeCamera = (): Camera => rig?.current() ?? camera;

  // The data is Z-up (EPSG); rotate the parent group -90° about X so data Z
  // (elevation) becomes three.js Y (up) and FPS controls just work. The
  // tileset streams into it (its frame is the data frame).
  const world = new Group();
  world.rotation.x = -Math.PI / 2;
  // Modell's Ausschnitt clips the city's group; the cut's own strips (the
  // Schnitt's ground profile, the plinth) stand outside it (model-cuts.ts).
  const cuts = createModelCuts();
  cuts.group.add(world);
  scene.add(cuts.group, ...cuts.objects);
  // Counts the terrain's changes: the cuts' strips follow the ground.
  let groundVersion = 0;
  cleanups.push(() => cuts.dispose());

  // Abort checkpoint after each async step (fetches abort via the signal
  // themselves; parsing/meshing in between does not).
  const ensureAlive = () => {
    if (disposed || opts.signal?.aborted) {
      throw new DOMException("CityWalk startup aborted", "AbortError");
    }
  };

  /**
   * One stage report for the HUD (lib/city/load-stages.ts), passed on only
   * when it says something new: the spawn wait polls every 50 ms and every
   * tile event re-reports both streaming stages, and each report is a
   * transition that re-renders the whole HUD.
   */
  const stagesDone = new Set<LoadStageId>();
  const stagesSent = new Map<LoadStageId, string>();
  // the last fraction each stage reported (the loading veil's boot ring)
  const stageFractions = new Map<LoadStageId, number>();
  const stage = (id: LoadStageId, fraction: number, skipped?: boolean) => {
    if ((fraction >= 1 || skipped) && !stagesDone.has(id)) {
      stagesDone.add(id);
      opts.trail?.note(`stage ${id}`, skipped ? "skipped" : undefined);
    }
    stageFractions.set(id, skipped ? 1 : fraction);
    const said = `${fraction}${skipped ? "s" : ""}`;
    if (stagesSent.get(id) === said) {
      return;
    }
    stagesSent.set(id, said);
    opts.onStage?.({ id, fraction, skipped });
  };

  stage("buildings", 0);
  // What the viewer needs before any content: the frame and the tile list.
  // (asked for before the renderer started: what is left of its wait)
  const tilesetUrl = ahead.url;
  const {
    extras,
    json: tileset,
    start: bootStart,
  } = await streamTimings.timed(
    "boot:tileset",
    async () => await ahead.tileset
  );
  // everything from here to the wait for the first tiles (`boot:setup`)
  const setupStarted = streamTimings.now();
  // the walks name their file beside the tileset's own extras (WalksExtras)
  const walksFile = (extras as WalksExtras).walks;
  const konserveFile = (extras as KonserveExtras).konserve;
  ensureAlive();
  const { offset } = extras;
  // The tile the boot starts on and waits for: the spawn tile, or the one
  // a recovered page's camera, or a place picked in the HUD while the page
  // was loading, stands on (lib/city/boot-start.ts).
  const { picked, restored, spawn } = bootStart;
  // Streamed before anything else until the first frame is up
  // (lib/city/stream-order.ts).
  let bootTile: string | null = spawn.id;
  // ... and alone on the line until its first bytes are in (boot-line.ts).
  bootLine.begin(spawn.id);
  cleanups.push(() => bootLine.end());
  // The site's ground plate (ground-plate-layer.ts): fetched now, beside
  // the boot's first tiles, and shown under every tile without terrain.
  const plateLoad = loadGroundPlate(
    plateOf(extras),
    new Set(extras.tiles.map((t) => t.id)),
    tilesetUrl,
    offset,
    opts.signal
  ).catch(() => null);
  const siteBounds = unionBounds(extras);

  // Shared world sun direction (surface→sun), kept in sync by the sun rig and
  // read by the water glitter, the kerb shadow and the tree feet (by
  // reference: the uniform nodes hold this very vector).
  const sunDirection = new Vector3(0, 1, 0);
  // The scene's fog, one node for every material (height-fog.ts): the range
  // follows the look, the colour the sun rig, the valley pool's start the
  // lowest terrain landed.
  const sceneFog = createSceneFog(
    SKY_COLOR,
    fogRangeFor(shownLook.get().fogAmount)
  );
  installSceneFog(scene, sceneFog);
  // How deep the valley haze pools: a share of the site's own relief.
  sceneFog.heightFalloff.value = valleyFalloff(extras.ground);
  // The site's world XZ rectangle: EPSG north is world −Z.
  sceneFog.siteRect.value.set(
    siteBounds[0] - offset.cx,
    -(siteBounds[3] - offset.cy),
    siteBounds[2] - offset.cx,
    -(siteBounds[1] - offset.cy)
  );
  // The ground's shadow reach and the sun: uniform nodes every tile's
  // materials share, kept by the sun rig.
  const ground: GroundUniforms = {
    // the sun rig's own vector once it exists (below)
    shadowReach: uniform(new Vector3()),
    sunDirection: uniform(sunDirection),
  };
  // The site's ground (lib/city/ground.ts): the visible terrains' heights,
  // fine level first, and the lowest real terrain elevation so far (the Elbe
  // surface) — the floor the player stands on off every tile and the valley
  // height-fog's start, lowered as each tile lands (a uniform write, no
  // recompile).
  const siteGround = createGround(offset);
  const lowerGroundFloor = (minElevation: number) => {
    if (siteGround.lowerFloor(minElevation)) {
      sceneFog.heightStart.value = minElevation + 1;
    }
  };

  // The sun rig only needs a centre to start from (its frustum follows the
  // camera): the spawn tile's, at street level.
  const [sx0, sy0, sx1, sy1] = spawn.bounds;
  const worldBounds = new Box3(
    new Vector3(sx0 - offset.cx, 0, -(sy1 - offset.cy)),
    new Vector3(sx1 - offset.cx, 200, -(sy0 - offset.cy))
  );
  // Where the site sits on the globe: the sun rig needs it, and so does the
  // HUD's sunrise/sunset readout.
  const latLng = siteLatLng(opts.site, extras.epsg, offset);
  // The murals the bake hung on walls (mural-layer.ts): the stream hangs
  // them on their city tiles, the HUD credits their photos.
  const murals = siteMurals(extras, tilesetUrl);
  const siteInfo: SiteInfo = {
    landmarks: extras.landmarks ?? [],
    latLng,
    mapPicture: sitePicture(extras, tilesetUrl),
    photoCredits: murals.credits,
    provenanceUrl: besideTileset(extras.provenance, tilesetUrl),
    terrainBounds: siteBounds,
    walksUrl: besideTileset(walksFile, tilesetUrl),
    konserveUrl: besideTileset(konserveFile, tilesetUrl),
  };
  opts.onSiteInfo?.(siteInfo);
  const sunRig = createSunRig(
    scene,
    worldBounds,
    latLng,
    shadowMapSizeFor(budget.profile, budget.tier, budget.safety),
    sunDirection,
    sceneFog.color,
    renderer
  );
  cleanups.push(sunRig.dispose);
  // The horizon's near band hands over to the shadow map inside the rings' reach.
  ground.shadowReach.value = sunRig.shadowReach;

  // The walker's lantern (lantern.ts): one more light, built before the
  // first render as the lamps' pool below is; carried with the camera after
  // dark.
  const lantern = createLantern(budget.tier);
  scene.add(lantern.light);
  cleanups.push(() => lantern.dispose());
  /**
   * Asks every shadow ring to redraw. A ring is otherwise only redrawn when the
   * sun or the ring moves, so **every new scene object and every material
   * change that alters the depth pass has to call this** — a missing call shows
   * up as a stale shadow (a demolished building still casting, a new one not),
   * never as a crash. Tiles landing, leaving or changing level call it through
   * the stream's change hook.
   */
  const invalidateShadows = () => {
    sunRig.invalidateShadow();
    invalidateLanternShadow(lantern);
  };

  // The picture styles follow the sun too (Film noir's dusk exposure); the
  // post stack is built after the first setSun, so it catches up there.
  let sunAltitude = 90;
  let sunToStyles: ((altitudeDeg: number) => void) | null = null;
  // Single fixed pool of real spot lights for the nearest lamps across ALL
  // tiles, built before the first render so the light count is part of
  // every lit node build once (ADR 0009): three on a desktop, one on a
  // phone (`LAMP_LIGHTS`); each tile's lamps retarget it.
  const lampLights = createLampLights(LAMP_LIGHTS[budget.tier]);
  for (const light of lampLights.lights) {
    scene.add(light);
  }
  cleanups.push(() => lampLights.dispose());
  // The lamps by the water the river mirrors after dark, chosen per frame
  // (lamp-reflections.ts).
  const lampReflections = createLampReflections(budget.tier);
  cleanups.push(() => lampReflections.dispose());

  // The facades share the ground's sun (the same node). The near windows
  // are real niches (window-niche-layer.ts) — not on a phone that ran
  // short of GPU memory lately; on a desktop up to the first safety level.
  const niching = budget.safety <= (budget.tier === "mobile" ? 0 : 1);
  const styleResources = createStyleResources(
    sceneNight,
    ground.sunDirection,
    niching
  );

  // The HUD lets the heavy dressing start after the handover (startStreaming).
  let openGate: (() => void) | undefined;
  const dressingGate = new Promise<void>((resolve) => {
    openGate = resolve;
  });

  // The visible terrains, fine level first (the ground reads them in order).
  let terrains: TerrainLayer[] = [];
  // under the tiles without them (set once built)
  let groundPlate: GroundPlate | null = null;
  const { heightAt } = siteGround;
  /** Distance along a camera ray (NDC) to the ground, or null. */
  const groundAlong = (ray: Raycaster, far: number): number | null =>
    siteGround.along(ray.ray.origin, ray.ray.direction, far);

  // The stream: what lands and leaves, and everything that follows from it.
  let onChange: () => void = noChange;
  // One pass for every change of a task: an update of the tile renderer
  // reports each tile that came into or left view on its own, and each
  // report walked the lamps, the ground's sources and the styles' gathering
  // again and redrew the shadow map. The frame flushes it right after the
  // update (`frame`), so what the update showed renders with its shadows
  // and lamps in that same frame, not one late.
  const streamChange = createCoalescer(() => onChange());
  const queueChange = streamChange.queue;
  // Shader compiles go through the post stack (it knows the target the
  // scene renders into). It is created a few lines below, before the render
  // loop runs the stream's first update, so no tile lands without it.
  let compileWith: PostStack["compile"] | null = null;
  let recompileWith: PostStack["recompile"] | null = null;
  const niches = niching
    ? createNicheField(styleResources.clayDetail, {
        capacity: NICHE_CAPACITY[budget.tier],
        compile: async (object) =>
          compileWith ? await compileWith(object) : undefined,
        // a tile near the eye cuts its openings: its clay's other build,
        // made off the frame where it can be
        cutOn: (city, on) => {
          const clay = city.mesh.material as MeshStandardNodeMaterial;
          // the clay changed in place: compiled again, not skipped as done
          if (setClayNicheCut(styleResources, clay, on) && recompileWith) {
            void recompileWith(city.mesh).catch(() => {
              // built on its first draw then
            });
          }
        },
      })
    : null;
  if (niches) {
    scene.add(niches.mesh);
    cleanups.push(() => niches.dispose());
  }
  // The scene's night, season and clock (scene-environment.ts): the
  // night node every material reads, the season the trees follow (their
  // colour and leaf cover rewritten on a change of calendar day, never per
  // frame — the day of Dresden's year that looks like it in this city's
  // climate, tree-season.ts SITE_SEASON — and a crown that changed redraws
  // the shadow map), the instant the data layers' clock (the timetable
  // trams, the traffic's hour) runs on from — read when they start, which
  // may be long after (feature-seam.ts).
  const env = createSceneEnvironment({
    initialDate: opts.initialDate,
    climate: seasonShiftFor(opts.site.id),
    look: shownLook,
    castersChanged: invalidateShadows,
  });
  cleanups.push(
    env.dispose,
    // the leaves under the trees (tree-foot.ts) and the trunks' shade
    // under their crowns (vegetation-layer.ts) follow the same day (each
    // dressing's trees follow it themselves: tile-stream.ts
    // `followEnvironment`)
    follow(env.season, groundSeason)
  );
  // The two walks of the whole scene that the stats and the crash trail's
  // heartbeat report — every geometry under it, and the tiles' CPU arrays
  // — are taken again only once what they count may have changed
  // (lib/city/recount.ts; the heartbeat walked both every 2 s): the stream
  // (a tile, a level or a dressing came or went, traffic bodies were
  // built: `onChange`), a demolish and the data layers (all three through
  // `scheduleStats`), a question (its rays build the BVHs of what they
  // reach, its outline a mesh: `inquireAt`, `selectCandidate`), the CPU
  // copies a compile let go of after its tile showed
  // (`onCopiesDropped`), and — in the key, a count over the loaded
  // building tiles — their BVHs, built as rays reach them. What comes and
  // goes besides (a Schnitt's profile, a style's crowns) is kilobytes,
  // counted with the next change.
  const geometryCount = createRecount(() => estimateGeometryBytes(scene));
  const cpuCount = createRecount(() => cpuBytesOf(stream).total);
  const cityBvhs = () => {
    let built = 0;
    for (const city of stream.cities) {
      built += city.hasBvh() ? 1 : 0;
    }
    return built;
  };
  const sceneCounted = () => {
    geometryCount.changed();
    cpuCount.changed();
  };
  // What a feature that starts on its first use (feature-seam.ts: the
  // data layers) hooks into: the frame, the stream's changes, the look
  // store and the scene's clock.
  const frameHook = createHook<[elapsed: number, nowMs: number]>();
  const streamHook = createHook<[]>();
  const hooks: SpineHooks = {
    frame: frameHook,
    streamChange: streamHook,
    look: shownLook,
    clock: env.clock,
  };
  // each site tile's rectangle (the stream's and the loading veil's)
  const siteTileBounds = new Map(extras.tiles.map((t) => [t.id, t.bounds]));
  let groundReach: GroundReachFollow | null = null;
  const stream = createTileStream(
    {
      // whether it compiled (a tile drops the CPU copies of what it
      // uploaded); what a compile throws the stream sorts out
      compile: async (object) =>
        compileWith ? await compileWith(object).then(() => true) : false,
      // a compile the GPU had no room for (the dressing stays off): shed
      // memory before a frame's own allocation fails; the half-made
      // attribute such a failure left, met again at a tile's release, is
      // only noted (memoryEmergency is defined further down: the stream
      // calls this from its loads, which start with the first frame). The
      // trail gets the part, never the tile: a tile's id names where the
      // player was, and the trail goes into reports.
      onAllocationFailure: (error, where) => {
        const message = error instanceof Error ? error.message : String(error);
        const part = where.split(" ")[0] ?? where;
        opts.trail?.note("alloc-failed", `${part} ${message}`);
        if (part !== "dispose") {
          memoryEmergency(`allocation ${part}`);
        }
      },
      // A dressing that threw leaves its tile bare: noted, reported, and
      // said in the HUD as a layer's hole (no retry heals it).
      onDressingFailed: (error, tile) => {
        const message = error instanceof Error ? error.message : String(error);
        opts.trail?.note("dressing failed", `${tile} ${message}`);
        missing.layerFailed(`${message} (Kachel ${tile})`);
      },
      onCopiesDropped: () => cpuCount.changed(),
      // (the follow is made with the capture, further down; a level that
      // lands before it starts on its full rasters)
      groundFar: (box) => groundReach?.startsFar(box) ?? false,
      // (the stream's twin camera: where the tiles are asked from)
      rasterRank: (bounds) =>
        fetchRank(bounds, {
          e: offset.cx + streamCamera.position.x,
          n: offset.cy - streamCamera.position.z,
        }),
      dressingGate,
      bootTile: () => bootTile,
      fogColor: sceneFog.color,
      heightAt,
      pinnedGround: siteGround.pinned,
      lowRasters: budget.lowRasters,
      cacheBytes: tileCacheBytesFor(budget.tier, budget.safety),
      ground,
      environment: env,
      offset,
      murals: murals.source,
      niches,
      onChange: queueChange,
      renderer,
      styleResources,
      sunDirection,
      tier: budget.tier,
      tileBounds: (id) => siteTileBounds.get(id),
      tilesetUrl,
      ahead: ahead.take,
      // the data layers' traffic builder (they are set up with the post
      // stack below; a slot asks only once the look has a layer on and
      // its tile has landed)
      trafficBuilder: async () =>
        await dataLayers.want().then((layers) => layers?.traffic ?? null),
    },
    world,
    [
      {
        camera: streamCamera,
        width: viewSize.width,
        height: viewSize.height,
      },
      // at a resolution for streaming, not the map's: it loads what casts
      // into the view, never a finer terrain level (shadow-fit.ts)
      {
        camera: sunRig.shadowCamera,
        ...shadowStreamResolution(budget.tier),
      },
    ]
  );
  cleanups.push(() => stream.dispose());
  const groundSwitch = bindGroundSwitch(stream.tiles);
  // Between the renderer's tiles-load-start and tiles-load-end: registered
  // before the first update, so no transition is missed.
  // Coarser tiles in view before the browser takes the GPU away
  // (tile-memory.ts): the stream's detail and its cache follow what the
  // renderer holds, from the stream's first update on. A phone's page in
  // the background keeps no tile it does not use (the resume guard, below).
  const tileMemory = bindTileMemory({
    tiles: stream.tiles,
    tier: budget.tier,
    safety: budget.safety,
    held: () => renderer.info.memory.total,
    shedding: () => budget.tier === "mobile" && pageView.hidden,
    note: (detail) => opts.trail?.note("memory", detail),
  });
  cleanups.push(tileMemory.dispose);
  let tilesIdle = false;
  // everything in view loaded, nothing streaming (checkLoaded, below)
  let sceneSettled = false;
  stream.tiles.addEventListener("tiles-load-start", () => {
    tilesIdle = false;
    queueChange();
  });
  stream.tiles.addEventListener("tiles-load-end", () => {
    tilesIdle = true;
    queueChange();
  });
  // A tile that fails to load (or to dress) leaves a hole, not a dead scene:
  // the HUD says so once, the rest keeps streaming. Before the first frame
  // the spawn tile (or the tileset itself) failing is fatal instead: the
  // boot below rejects rather than waiting for content that never comes.
  // Unless the network let it down (its fetch retried and gave up): such a
  // tile is asked for again (tile-retry.ts), its hole closes, and the boot
  // waits for it — failing only after a minute of a usable page without
  // it. A page on its way out (pagehide) decides and reports nothing.
  // The HUD's word about a missing part, latched per cause
  // (lib/city/missing-part-word.ts): a network word the healer clears once
  // its tiles are back, a layer word no landing clears.
  let firstFrameShown = false;
  let bootFailure: Error | null = null;
  const missing = createMissingPartWord({
    say: (message) => opts.onError?.(message),
    clear: () => opts.onErrorCleared?.(),
    gone: () => disposed,
  });
  const network = createNetworkWatch({
    tiles: stream.tiles,
    trail: opts.trail,
    bootOver: () => firstFrameShown || disposed,
    onBootGiveUp: (error) => {
      bootFailure ??= error;
    },
    // the network's word goes once nothing it failed is outstanding
    onClear: missing.networkCleared,
  });
  cleanups.push(() => network.dispose());
  stream.tiles.addEventListener("load-error", (event) => {
    const { error, tile, url } = event as {
      error?: unknown;
      tile?: object | null;
      url?: unknown;
    };
    if (isAbortError(error)) {
      return;
    }
    const failure = error instanceof Error ? error : new Error(String(error));
    const atBoot =
      !firstFrameShown && (tile === null || String(url).includes(spawn.id));
    const lost = network.failed(tile ?? null, error, String(url), atBoot);
    if (pageLeaving()) {
      return;
    }
    if (!lost) {
      opts.trail?.note("load-error", `${String(url)} ${failure.message}`);
    }
    if (atBoot) {
      if (!lost) {
        bootFailure ??= failure;
      }
      return;
    }
    if (lost) {
      missing.networkFailed(failure.message);
    } else {
      missing.layerFailed(failure.message);
    }
  });
  // The last tile the network failed is back, or no longer wanted: the
  // HUD's word about it goes (a later failure says so again). Every landing
  // is told: the boot's network wait learns from it that its tiles came.
  stream.tiles.addEventListener("load-model", (event) => {
    if (network.landed(event.tile)) {
      missing.networkCleared();
    }
  });

  // The sun's shadow camera streams tiles (tile-stream.ts) only while the
  // sun is up: by night it draws no shadow, and the tiles it kept loaded
  // around the player were memory nothing showed — on a phone, memory the
  // governor cannot free (a tile in use is never evicted). By day it
  // streams at a resolution of its own (lib/city/shadow-fit.ts
  // `shadowStreamResolution`): an orthographic camera's error ignores the
  // distance, and at the map's resolution it pinned the fine terrain level
  // under its whole frustum, beyond any error target the governor set.
  let shadowStreams = true;
  // On a phone, and on a desktop from safety level 2 (lib/city/gpu-safety.ts)
  // it streams nothing, nor for a while after a memory emergency
  // (memoryEmergency, below).
  let shadowHeldUntil = shadowTilesStream(budget.safety, budget.tier)
    ? 0
    : Number.POSITIVE_INFINITY;
  // what the sun last asked for
  let sunUp = true;
  const streamShadowTiles = (sunAbove: boolean) => {
    sunUp = sunAbove;
    const on = sunAbove && performance.now() >= shadowHeldUntil;
    if (on === shadowStreams) {
      return;
    }
    shadowStreams = on;
    const shadow = sunRig.shadowCamera;
    if (on) {
      const { width, height } = shadowStreamResolution(budget.tier);
      stream.tiles.setCamera(shadow);
      stream.tiles.setResolution(shadow, width, height);
    } else {
      stream.tiles.deleteCamera(shadow);
    }
  };
  // The light falls at the instant the HUD asked for, or at the picture
  // style's own (render-style.ts `styleInstant`: Sin City's sun, the
  // Schwarzplan's no light; `applyLook` relights when the style takes or
  // gives back its own). The clocks, the seasons and the data layers' hour
  // keep the asked instant: a style changes the light, not the day.
  // (what the light shows: a drag's step too, so a switch mid-drag keeps
  // the dragged hour)
  let shownSun = opts.initialDate;
  const relight = (asked: Date, preview = false): SunState => {
    const date = styleInstant(RENDER_STYLE_BY_ID[shownLook.get().style], asked);
    const state = sunRig.update(date, preview);
    streamShadowTiles(state.aboveHorizon);
    sunAltitude = state.altitudeDeg;
    sunToStyles?.(state.altitudeDeg);
    lampLights.setNightFactor(state.nightFactor);
    lampReflections.setNightFactor(state.nightFactor);
    lantern.setNight(state.nightFactor);
    env.light(state);
    // The sun's move has asked for the map already; a drag's step leaves
    // it to the rig's pace.
    if (!preview) {
      invalidateShadows();
    }
    return state;
  };
  const setSun = (asked: Date, preview = false): SunState => {
    shownSun = asked;
    const state = relight(asked, preview);
    env.date(asked);
    // the HUD reads where the sun stands at the instant it asked for
    return RENDER_STYLE_BY_ID[shownLook.get().style].ownLight
      ? sunStateAt(asked, latLng)
      : state;
  };
  setSun(opts.initialDate);

  // Fog: until the first streaming pass has landed, the world may end at the
  // spawn tile's edge; a tighter fog turns that edge into haze. The slider
  // value is kept and re-applied once the stream has settled.
  let { fogAmount } = shownLook.get();
  let worldPartial = extras.tiles.length > 1;
  // The site's edge haze, kept to restore after Modell (which shows the
  // site's edge as an edge).
  const siteRect = sceneFog.siteRect.value.clone();
  /**
   * Modell's dolly zoom opens the haze as it backs away (the range grows
   * faster than the distance), and the parallel view has none: far there
   * means higher up the sheet, not further off (plan 055).
   */
  const applyFog = () => {
    const range = fogRangeFor(fogAmount);
    const far = worldPartial
      ? Math.min(range.far, PARTIAL_WORLD_FOG_FAR)
      : range.far;
    const blend = rig?.blend() ?? 0;
    const open = 1 / Math.max(1 - blend, 0.002) ** 2;
    sceneFog.far.value = far * open;
    sceneFog.near.value = Math.min(range.near, far * 0.6) * open;
    sceneFog.heightStrength.value = VALLEY_HAZE * (1 - blend);
    if (rig?.parallel()) {
      sceneFog.siteRect.value.set(-1e9, -1e9, 1e9, 1e9);
    } else {
      sceneFog.siteRect.value.copy(siteRect);
    }
  };
  applyFog();
  /** The stream camera onto the walk/fly camera, its far at the fog's end
   *  (through Modell's dolly zooms, which move that camera kilometres
   *  back, at the opened fog's, uncapped on a phone too). */
  const syncStreamCamera = () => {
    camera.matrixWorld.decompose(
      streamCamera.position,
      streamCamera.quaternion,
      streamCamera.scale
    );
    const far = streamFarFor(
      Math.max(sceneFog.far.value, fogRangeFor(fogAmount).far),
      camera.far,
      budget.tier,
      rig?.owns() ?? false
    );
    if (
      streamCamera.far !== far ||
      streamCamera.fov !== camera.fov ||
      streamCamera.aspect !== camera.aspect ||
      streamCamera.zoom !== camera.zoom
    ) {
      streamCamera.far = far;
      streamCamera.fov = camera.fov;
      streamCamera.aspect = camera.aspect;
      streamCamera.zoom = camera.zoom;
      streamCamera.updateProjectionMatrix();
    }
    streamCamera.updateMatrixWorld();
  };
  syncStreamCamera();

  stage("light", 0);
  const postStack = createPostStack(
    renderer,
    scene,
    camera,
    activeCamera,
    lens,
    aoSamplesFor(budget.profile, budget.tier),
    sceneFog,
    postProfileFor(budget.tier),
    sunDirection,
    sunRig.shadowMap
  );
  cleanups.push(() => postStack.dispose());
  compileWith = postStack.compile;
  recompileWith = postStack.recompile;
  // The HUD's panels over the canvas as the page last sent them
  // (`setCovers`): the nameplate keeps clear of them.
  let covers: readonly CoverBox[] = [];
  // The thing asked, named in the city beside it (nameplate-layer.ts):
  // drawn after the frame, onto the canvas.
  const nameplate = createNameplate({
    lens,
    depthTexture: postStack.sceneDepth,
    letters: opts.letters,
    hidden: (view, points) => cityHides(view, points, stream.visibleCities()),
    groundAt: (x, z) => siteGround.underWorld(x, z),
    hud: () => covers,
    phone: budget.tier === "mobile",
    sunDirection,
    sunShadow: sunRig.shadowMap,
    reversedDepth: renderer.reversedDepthBuffer,
  });
  postStack.setOverlay(nameplate);
  cleanups.push(() => {
    postStack.setOverlay(null);
    nameplate.dispose();
  });
  const landmarkFactsUrl = landmarkFactsHref(extras, tilesetUrl);
  // the canvas's CSS size for the plate's placing (`renderer.getSize`)
  const plateSize = new Vector2();
  const plateAsk = createNameplateAsk({
    plate: nameplate,
    site: opts.site,
    factsUrl: landmarkFactsUrl,
    signal: opts.signal,
  });
  // The plate joins once its programs are built (a few tens of kB: it is
  // there long before the boot's tiles).
  const joinPlate = async () => {
    const plate = await plateLoad;
    if (!plate || disposed) {
      plate?.dispose();
      return;
    }
    await withinCompileWait(postStack.compile(plate.group)).catch(() => {
      // a plate whose compile failed still joins: it builds when first drawn
    });
    if (disposed) {
      plate.dispose();
      return;
    }
    groundPlate = plate;
    cleanups.push(() => plate.dispose());
    // beside `world`, under Modell's Ausschnitt like the tiles' ground
    cuts.group.add(plate.group);
    queueChange();
  };
  void joinPlate();
  // The ring where a journey ends: built off the frame like the plate.
  const goalRing = createGoalRing((x, z) => {
    const at = worldToEpsg(x, z, offset);
    return siteHeightAt(at.x, at.y) ?? siteGround.floor() ?? 0;
  });
  cleanups.push(goalRing.dispose);
  scene.add(goalRing.mesh);
  postStack.compile(goalRing.mesh).catch(() => {
    // it builds when first drawn
  });
  sunToStyles = postStack.setSunAltitude;
  // The data layers (lib/city/data-layers.ts, data-layers-feature.ts):
  // started with the first switch-on of any of them — the tiles' traffic
  // slots wait on the same start — and from then on driven by the spine's
  // hooks (feature-seam.ts). They start only after this synchronous setup
  // has run (in a later microtask at the soonest), so what they read below
  // is all there. (Their code ships with the scene: as a chunk of its own
  // it moved nothing — feature-seam.ts.)
  const dataLayers = startOnce(() =>
    startDataLayers(hooks, {
      bikeFeed: opts.site.dataLayers?.bikes?.feed,
      bounds: siteBounds,
      bridgeUrls: extras.tiles.flatMap((t) =>
        t.bridges ? [new URL(t.bridges, tilesetUrl).href] : []
      ),
      compile: async (object) =>
        await postStack.compile(object).catch(() => {
          // a layer whose compile failed builds when first drawn
        }),
      epsg: extras.epsg,
      ground: { offset, heightAt },
      onBikeCounts: opts.onBikeCounts,
      onChange: () => scheduleStats(),
      // a layer's marks draw themselves through a style's swap: it
      // gathers them again (paper-scene.ts)
      onMarksMoved: () => postStack.sceneChanged(),
      onTramStatus: opts.onTramStatus,
      onTrafficHour: opts.onTrafficHour,
      parent: scene,
      tramTimetableUrl: extras.trams
        ? new URL(extras.trams, tilesetUrl).href
        : undefined,
    })
  );
  cleanups.push(() => dataLayers.dispose());
  // The first switch-on starts them. One that did not start them (a start
  // that threw: a bug, and it stays failed) is noted and said like a
  // layer's hole.
  const wantDataLayers = wantOnSwitchOn(dataLayers, (failure: unknown) => {
    const message =
      failure instanceof Error ? failure.message : String(failure);
    opts.trail?.note("feature failed", `data layers ${message}`);
    missing.layerFailed(`Datenebenen: ${message}`);
  });
  postStack.setSunAltitude(sunAltitude);

  // The look store is the one source of every look value: applied now, on
  // every change, and (in tile-stream.ts) to each tile that lands later. The
  // store outlives this instance — unsubscribe on dispose. One writer per
  // slider — a Record over the keys, so a row added to the table cannot go
  // unapplied; the look's other strengths are constants of their terms.
  const sceneRows: Record<LookKey, (value: number) => void> = {
    fogAmount: (amount) => {
      fogAmount = amount;
      applyFog();
    },
  };
  let lastStyle = shownLook.get().style;
  // When the trees' crown tiers are picked (stepVegetation, below): on the
  // pose tick, and in the next frame when the tiles in view change.
  const crownTiers = createLodSchedule();
  // The loop's pace (lib/city/frame-pace.ts): a scene that stands still
  // draws fewer frames, one the HUD covers only what is asked of it; a
  // look change, like any input or call, wakes it.
  const pace = createFramePace();
  const stillness = createStillness();
  // (a call while the HUD covers the scene draws only its tail: it ends
  // no stillness, or a still scene would draw on for STILL_AFTER_MS)
  const wakeStill = () => {
    if (pace.wake()) {
      stillness.wake(performance.now());
    }
  };
  let dataLayersMove = false;
  let sceneStill = false;
  const applyLook = (look: LookValues) => {
    wakeStill();
    if (look.style !== lastStyle) {
      const ownLight =
        RENDER_STYLE_BY_ID[lastStyle].ownLight !== null ||
        RENDER_STYLE_BY_ID[look.style].ownLight !== null;
      lastStyle = look.style;
      opts.trail?.note("style", look.style);
      // Modell's paper is the style's sheet
      if (rig?.parallel()) {
        sunRig.setParallel(true, paperOf(look.style));
      }
      // A picture style may draw its own crowns (style-dressing.ts), and the
      // crowns cast: the shadow map is redrawn with the new ones — by
      // `relight` when the style draws at its own instant or gives it back
      if (ownLight) {
        relight(shownSun);
      } else {
        invalidateShadows();
      }
    }
    for (const key of Object.keys(sceneRows) as LookKey[]) {
      sceneRows[key](look[key]);
    }
    postStack.applyLook(look);
    nameplate.applyLook(look.style);
    const layersOn = activeDataLayers(look);
    // the traffic flows and the trams move; the bicycle counters stand
    dataLayersMove = siteDataLayers(opts.site.dataLayers).some(
      (def) => def.key !== "bikeLayer" && look[def.key]
    );
    wantDataLayers(layersOn.length > 0);
  };
  applyLook(shownLook.get());
  cleanups.push(shownLook.subscribe(applyLook));

  // Wall collision against the buildings of every visible tile, and the
  // vertical rays that keep the camera out of them — through each tile's
  // BVH, built when a ray first reaches the tile (city-layer.ts
  // `ensureCityBvh`). Not before the boot places the player on the spawn
  // tile's ground (`bvhOnDemand`): until then the pose stands over a floor
  // that is not there, and the spawn tile's build would come in the frame
  // its buildings land, beside the terrain still parsing — on a phone the
  // page's process ran out there. The frames before see no building, and
  // the placing asks again.
  let bvhOnDemand = false;
  // A loaded design (design-layer.ts): walked against like a building. It
  // is created with the minimap's footprints, below.
  let design: DesignLayer | null = null;
  const collider = createCityCollider(
    () => [
      ...stream.visibleCities().map((c) => c.mesh),
      ...(design?.meshes() ?? []),
    ],
    (mesh) => {
      if (bvhOnDemand) {
        ensureCityBvh(mesh);
      }
    }
  );
  // Where the player stands and looks, walk/fly, the scenic glides — and the
  // one rule that any player input cancels a glide (camera-pose.ts).
  let viewMode: ViewMode = "walk";
  const modeChanged = (mode: ViewMode) => {
    viewMode = mode;
    // Modell's parallel camera draws with programs of its own: built while
    // the dolly zoom in runs, and for the tiles that land while it shows.
    if (rig && mode === "model") {
      const asked = performance.now();
      const view = rig.camera;
      const warmModel = async () => {
        try {
          await postStack.warmView(view);
          opts.trail?.note(
            "model warm",
            `${Math.round(performance.now() - asked)} ms`
          );
        } catch {
          // a view that did not warm builds on its first draw
        }
      };
      void warmModel();
    } else if (rig) {
      postStack.dropView(rig.camera);
    }
    opts.onModeChange?.(mode);
  };
  /** the pose's mode changes go unheard (a Modell state applied in Modell) */
  let quietPose = false;
  const pose = createCameraPose(camera, {
    groundFloor: () => siteGround.floor() ?? 0,
    heightAt,
    coarseHeightAt: (x, y) => groundPlate?.heightAt(x, y) ?? null,
    calm: () => pageView.calm,
    offset,
    resolveStep: collider.resolveStep,
    solids: collider,
    onFollowEnd: opts.onFollowEnd,
    onBack: opts.onBack,
    onThreshold: opts.onZoomThreshold,
    onModeChange: (mode) => {
      if (!quietPose) {
        modeChanged(mode);
      }
    },
    onPose: (p) => {
      if (!rig?.owns()) {
        opts.onPose?.(p);
      }
    },
  });
  // Modell (plan 055): the parallel camera and the dolly zooms in and out.
  const viewportCss = () => ({
    width: viewSize.width,
    height: viewSize.height,
  });
  /** Which camera the tile renderer streams for, and what the frame looks like. */
  const swapCamera = (parallel: boolean) => {
    const { width, height } = viewportCss();
    if (!rig) {
      throw new Error("Modell's rig is not up");
    }
    const model = rig.camera;
    if (parallel) {
      stream.tiles.setCamera(model);
      stream.tiles.setResolution(model, width, height);
      stream.tiles.deleteCamera(streamCamera);
    } else {
      syncStreamCamera();
      stream.tiles.setCamera(streamCamera);
      stream.tiles.setResolution(streamCamera, width, height);
      stream.tiles.deleteCamera(model);
    }
    groundSwitch.setParallel(parallel);
    postStack.setModel(parallel);
    sunRig.setParallel(parallel, paperOf(shownLook.get().style));
    if (!parallel && cuts.cutOut()) {
      // the Ausschnitt is a Modell thing: a walk sees the whole city
      setCutOut(false);
    }
    if (!parallel) {
      cutOutFailed = false; // ...and so is its word
    }
    applyFog();
    invalidateShadows();
    opts.trail?.note("camera", parallel ? "parallel" : "perspective");
  };
  rig = createModelRig({
    calm: () => pageView.calm,
    camera,
    pose,
    groundAt: (x, z) => siteGround.underWorld(x, z),
    groundAlong: (origin, direction, far) =>
      siteGround.along(origin, direction, far),
    viewport: viewportCss,
    bounds: [
      siteBounds[0] - offset.cx,
      -(siteBounds[3] - offset.cy),
      siteBounds[2] - offset.cx,
      -(siteBounds[1] - offset.cy),
    ],
    maxScale:
      budget.tier === "mobile" ? MODEL_SCALE_MAX_PHONE : MODEL_SCALE_MAX,
    onSwap: swapCamera,
    onModeChange: modeChanged,
  });
  const modelRig: ModelRig = rig;
  /** world point of EPSG (x, y) on the ground */
  const groundPoint = (epsgX: number, epsgY: number): Xyz => {
    const w = epsgToWorld(epsgX, epsgY, offset);
    return { x: w.x, y: siteGround.underWorld(w.x, w.z), z: w.z };
  };
  /** A data layer's stages where the scene has them: the bicycle
   *  counters it shows, each loaded tile's busiest street (the trams
   *  run on a timetable: none). */
  const layerStages = (key: DataLayerKey): LayerStage[] => {
    if (key === "bikeLayer") {
      return dataLayers.current()?.bikeStages() ?? [];
    }
    if (key !== "trafficLayer") {
      return [];
    }
    return [...stream.dressings].flatMap((d) => {
      const s = d.traffic?.stage();
      return s ? [s] : [];
    });
  };
  /** Whether a stage stands in the free part of the picture, near
   *  enough to be seen (`AERIAL_REACH`). */
  const stageInPicture = (s: LayerStage, free: FreeRect): boolean =>
    pointInPicture(s.x, s.y, null, free);
  /** Whether a point (site CRS; its height, else 3 m over the ground)
   *  stands in the free part of the picture the frame draws, in front and
   *  within reach — Modell's parallel camera stands kilometres back and
   *  shows all it holds at its scale: there no reach. */
  const pointInPicture = (
    x: number,
    y: number,
    z: number | null,
    free: FreeRect
  ): boolean => {
    const g = groundPoint(x, y);
    const v = new Vector3(g.x, z ?? g.y + 3, g.z);
    const view = activeCamera();
    if (!modelRig.parallel() && v.distanceTo(view.position) > AERIAL_REACH) {
      return false;
    }
    const facing = view.getWorldDirection(new Vector3());
    if (v.clone().sub(view.position).dot(facing) <= 0) {
      return false;
    }
    v.project(view);
    return v.x >= free.x0 && v.x <= free.x1 && v.y >= free.y0 && v.y <= free.y1;
  };
  /** The walk/fly camera's eye in the site's CRS, its height above the sea. */
  const cameraEye = (): SitePoint => {
    const e = worldToEpsg(camera.position.x, camera.position.z, offset);
    return { x: e.x, y: e.y, z: camera.position.y };
  };
  /** Where a sight line to `point` (site CRS) starts: the eye of the
   *  camera drawing the frame — Modell's stands kilometres back, so its
   *  line starts within reach of the point, on the way to that eye (as
   *  stand-in-watch.ts does). */
  const eyeFor = (point: SitePoint): SitePoint => {
    if (!modelRig.parallel()) {
      return cameraEye();
    }
    const w = epsgToWorld(point.x, point.y, offset);
    const at = new Vector3(w.x, point.z, w.z);
    const from = activeCamera()
      .position.clone()
      .sub(at)
      .setLength(AERIAL_REACH)
      .add(at);
    const e = worldToEpsg(from.x, from.z, offset);
    return { x: e.x, y: e.y, z: from.y };
  };
  /** Where a vantage looks: its axis on the ground, else its own spot. */
  const vantageTarget = (view: ViewpointGeometry): Xyz => {
    const at = groundPoint(view.epsg.x, view.epsg.y);
    const from = { x: at.x, y: at.y + view.aboveGround, z: at.z };
    const h = (view.headingDeg * Math.PI) / 180;
    const p = (view.pitchDeg * Math.PI) / 180;
    const dir = {
      x: Math.sin(h) * Math.cos(p),
      y: Math.sin(p),
      z: -Math.cos(h) * Math.cos(p),
    };
    const t = siteGround.along(from, dir, 3000);
    return t === null
      ? at
      : { x: from.x + dir.x * t, y: from.y + dir.y * t, z: from.z + dir.z * t };
  };
  // Spawn at the site's start vantage (on the spawn tile, so the boot's
  // wait for that tile holds); placed again once its terrain has landed
  // (below) — the height is above the ground, which is not there yet. A
  // recovered page starts where its player stood instead, on the tile the
  // boot waits for (`spawn`), on foot or in the air (Modell is the HUD's
  // to put back): its first update streams that place, not the spawn; a
  // place picked in the HUD while the page was loading (`initialView`)
  // likewise. Both boot looking straight down onto that tile, the picked
  // place from above the tile's top (lib/city/boot-start.ts): a pose that
  // sees no tile loads none, and by night, on a phone or from safety
  // level 2 no shadow camera streams one either, so the boot would wait
  // for ever — as it would from higher above the tile than its stream
  // reaches, so neither boots higher than half that reach above its top.
  // Their own pose goes back once the tile has landed (below, and the
  // HUD's after the first frame).
  const spawnView = picked ?? spawnViewpoint(opts.site);
  /** the boot does not start on the spawn vantage, which looks at its tile */
  const startsElsewhere = restored !== undefined || picked !== undefined;
  const booting = bootingPose(
    { picked, restored },
    spawnView,
    tileTopsOf(tileset)[extras.tiles.indexOf(spawn)],
    offset,
    // the boot's stream far (`syncStreamCamera`), at the least
    streamFarFor(fogRangeFor(fogAmount).far, camera.far, budget.tier)
  );
  const placeStart = (boot = false) => {
    const state = boot ? "camera" in booting && booting.camera : restored;
    if (state) {
      pose.applyCameraState(state);
      return;
    }
    pose.placeAt(spawnView);
  };
  placeStart(true);

  // Street-view-style canvas gestures (touch and mouse, incl. pointer lock).
  /** A step of the wall clearance from `point` towards the camera, level. */
  const towardsCamera = (point: Vector3): Vector3 => {
    const back = new Vector3(
      camera.position.x - point.x,
      0,
      camera.position.z - point.z
    );
    return back.lengthSq() > 0
      ? back.normalize().multiplyScalar(WALL_CLEARANCE)
      : back;
  };
  const tapRaycaster = new Raycaster();
  tapRaycaster.firstHitOnly = true;
  // Befragen (ADR 0042): a click asks, a long press on a touch screen,
  // and I under the pointer — there is no mode to switch on first.
  // What the outline goes around (selection-shape.ts): a building's own
  // triangles, a bridge's out of its tile's bridge meshes, a tree's or a
  // monument's shape after its data.
  // Each outlined subject's body (`nameplateBody` of its outline's
  // triangles): the nameplate stands on the active pick's. Kept by the
  // subject the probe outlined, so a hover's outline (another subject for
  // a moment) never moves the plate, and a redraw (`probe.refresh`:
  // another level of its tile shows) moves it with the new subject. Only
  // the body is kept, not the triangles (the outline holds its own copy).
  const bodies = new WeakMap<OutlineSubject, NameplateBody | null>();
  /** The body of the pick at `index`, as last outlined. */
  const pickBody = (index: number): NameplateBody | null => {
    const subject = probe.subjects()[index];
    if (!subject) {
      return null;
    }
    if (!bodies.has(subject)) {
      bodies.set(subject, bodyOf(outlineShape(subject)));
    }
    return bodies.get(subject) ?? null;
  };
  const outline = (
    subjects: readonly OutlineSubject[] | null,
    flash = true,
    redraw = false
  ) => {
    const shapes = (subjects ?? []).map((subject) => {
      const shape = outlineShape(subject);
      if (!bodies.has(subject)) {
        bodies.set(subject, bodyOf(shape));
      }
      return shape;
    });
    if (redraw) {
      plateAsk.reshape(pickBody(probe.picks().active));
    }
    // a selection's outline is whole, and the only one
    outlined = subjects !== null;
    hoverMark.yield();
    postStack.shadeSelection(1);
    postStack.setSelection(outlineShapes(shapes), flash);
  };
  let outlined = false;
  // What the mouse points at, faintly (hover-mark.ts, hover-pick.ts).
  const hoverMark = createHoverMark({
    hitAt: createHoverPick({
      camera: activeCamera,
      cities: () => stream.visibleCities(),
      groundAlong,
      buildingOf: (layer, object) => probe.buildingOf(layer, object),
      thingBefore: (ray, far) => focus.thingBefore(ray, far),
      shapeOf: (subject) => outlineShape(subject),
      outline: (shape) => postStack.setSelection(outlineShapes([shape]), false),
    }),
    shade: (share) => postStack.shadeSelection(share * HOVER_STRENGTH),
    clear: () => postStack.setSelection(null, false),
  });
  const outlineShape = (
    subject: OutlineSubject | null
  ): OutlineSelection | null => {
    if (!subject) {
      return null;
    }
    if ("building" in subject) {
      // an ensemble a tile edge cuts in two: both tiles' triangles
      const positions = joinedPositions(
        subject.building.map((p) => buildingShape(p.layer, p.objects))
      );
      return { positions, reach: 0 };
    }
    const { target, solids } = subject.thing;
    if (target.kind === "design") {
      return {
        positions:
          design?.partShape(target.file, target.partIndex) ??
          new Float32Array(),
        reach: 0,
      };
    }
    const first = solids[0];
    if (target.kind === "bridge" && first && "slab" in first) {
      // on the level that answered: a tile's fine and coarse terrain each
      // carry its bridges, and the hidden one hangs outside the scene
      const rail = stream
        .visibleDressings()
        .find((d) => d.tile === target.tile && d.rail)?.rail;
      return { positions: bridgeShape(rail, first.slab), reach: 0 };
    }
    if (target.kind === "traffic") {
      // the section as the layer draws it, grown with the hour — on the
      // level that answered: a tile's fine and coarse terrain each carry
      // the flows, and the hidden one hangs outside the scene
      const flow = trafficMesh(
        stream
          .visibleDressings()
          .find((d) => d.tile === target.tile && d.traffic?.group)?.traffic
          ?.group ?? undefined
      );
      return flow
        ? { flow, triangles: trafficTriangles(flow, target.index) }
        : null;
    }
    // a stand-in: the scene's surface anywhere inside it is the thing; the
    // counters' columns are glass, which writes no depth
    return {
      // a tree's crown as it is drawn (its solid says: a cone outlined as
      // one, not a pine or a yew), any other kind's solids as they are
      positions: solidShape(solids),
      reach:
        target.kind === "bikes"
          ? Number.POSITIVE_INFINITY
          : standInDepth(solids),
    };
  };
  // an instance a design's site folded away: not there to be asked, nor
  // to focus on
  const folded = (target: FeatureInquiry, at: { x: number; z: number }) =>
    foldedThing(target, at, offset);
  const probe = createInquiryProbe({
    camera: activeCamera,
    cities: () => stream.visibleCities(),
    isLoaded: (layer) => stream.cities.has(layer),
    loaded: () => stream.cities,
    groundAlong,
    outline,
    // (a tile's ask sets come in idle time; a question before builds them)
    things: () => [
      ...stream.visibleDressings().flatMap(asksOf),
      ...(dataLayers.current()?.asks() ?? []),
      ...(design?.asks() ?? []),
    ],
    // the page's CSS size: an OffscreenCanvas has no layout of its own
    viewport: () => ({
      width: Math.max(viewSize.width, 1),
      height: Math.max(viewSize.height, 1),
    }),
    toSite: (p) => [p.x + offset.cx, offset.cy - p.z],
    // an instance a design's site folded away is not there to be asked
    // (a hedge's by where the ray met it: a row folds piece by piece)
    folded: ({ target }, at) => folded(target, at),
  });
  // A tree's card fetches what the register says about it (ADR 0042).
  const treeFactsUrl = (tile: string) => {
    const file = extras.tiles.find((t) => t.id === tile)?.ask?.treeFacts;
    return file ? new URL(file, tilesetUrl).href : undefined;
  };
  // What the card needs beyond what was met: a tree's facts file, a data
  // layer's credit (the site's) and, for a counted section, the hour.
  const layerSources = opts.site.dataLayers;
  // (a section is asked only on bodies the data layers built: they are here)
  const trafficHour = () => dataLayers.current()?.trafficHour();
  const answered = (asked: Inquiry | null): Inquiry | null => {
    if (asked?.kind === "tree") {
      const factsUrl = treeFactsUrl(asked.tile);
      return factsUrl ? { ...asked, factsUrl } : asked;
    }
    if (asked?.kind === "traffic") {
      return {
        ...asked,
        credit: layerSources?.traffic?.credit,
        hour: trafficHour(),
      };
    }
    if (asked?.kind === "bikes") {
      return { ...asked, credit: layerSources?.bikes?.credit };
    }
    if (asked?.kind === "building" && landmarkFactsUrl) {
      // the card lists what the nameplate says under the name
      return isLandmarkInquiry(asked) ? { ...asked, landmarkFactsUrl } : asked;
    }
    // the others carry all their card needs
    return asked;
  };
  /** The active pick's candidates (the strip), as the card reads each. */
  const alongNow = (): InquiryAlong | null => {
    const asked = probe.candidates();
    return asked.candidates.length > 0
      ? {
          at: asked.at,
          candidates: asked.candidates.map((c) => ({
            ...c,
            inquiry: answered(c.inquiry) ?? c.inquiry,
          })),
          selected: asked.selected,
        }
      : null;
  };
  // the card's *Mehrere*: every question adds, as Shift does
  let addingPicks = false;
  // the selection is an answer's own (`pickPlaces`), until the visitor
  // asks, chooses or leafs: a phone keeps its card closed over the answer
  let quietPicks = false;
  /** What the HUD shows of the selection: every pick as its card reads. */
  const selection = (): Picked => {
    const now = probe.picks();
    return {
      active: now.active,
      picks: now.picks.map((p) => answered(p) ?? p),
    };
  };
  /** Tells the page the selection; the active pick's inquiry, or null. */
  const report = (): Inquiry | null => {
    const now = selection();
    if (now.picks.length === 0) {
      // nothing picked: the next question starts a selection again
      addingPicks = false;
    }
    const inquiry = now.picks[now.active] ?? null;
    // the active pick named in the city beside it (nameplate-layer.ts)
    plateAsk.ask(inquiry, inquiry ? pickBody(now.active) : null);
    opts.onInquiry?.(inquiry, alongNow(), {
      ...now,
      adding: addingPicks,
      quiet: quietPicks,
    });
    return inquiry;
  };
  const inquireAt = (
    ndc?: { x: number; y: number },
    add = false
  ): Inquiry | null => {
    pendingPlaces = null;
    quietPicks = false;
    probe.ask(ndc, add);
    // its rays built the BVHs of what they reached, its outline a mesh
    sceneCounted();
    return report();
  };
  const selectCandidate = (index: number): Inquiry | null => {
    const chosen = probe.select(index);
    if (!chosen) {
      return null;
    }
    sceneCounted();
    quietPicks = false;
    // the active pick is the chosen candidate now
    return report();
  };
  const selectPick = (index: number) => {
    quietPicks = false;
    probe.activate(index);
    report();
  };
  // a lone place that is picked: the headings square on to its facades
  // (its body's axes), long sides first
  const facingOf = (places: readonly AskTarget[]): number[] | undefined => {
    if (places.length !== 1) {
      return undefined;
    }
    const [place] = places;
    const reach = Math.max(place.r ?? 0, 25);
    for (let i = 0; i < probe.subjects().length; i += 1) {
      const body = pickBody(i);
      if (!body) {
        continue;
      }
      const at = worldToEpsg(body.center[0], body.center[1], offset);
      if (Math.hypot(at.x - place.x, at.y - place.y) <= reach) {
        return squareHeadings(body.u);
      }
    }
    return undefined;
  };
  const clearInquiry = () => {
    pendingPlaces = null;
    addingPicks = false;
    probe.clear();
    plateAsk.ask(null, null);
  };
  /** A subject's triangles, their box (world) and what a framing aims at. */
  const placeOf = (subject: OutlineSubject | null) => {
    const shape = outlineShape(subject);
    const positions = shape && "positions" in shape ? shape.positions : null;
    const box = positions && boundsTarget(positions);
    if (!(positions && box)) {
      return null;
    }
    const { x, y } = worldToEpsg(box.x, box.z, offset);
    const target: AskTarget = { x, y, z: box.foot, h: box.h, r: box.r };
    return { box, positions, target };
  };
  const pickTargets = (): (AskTarget & { pick: number })[] =>
    probe.subjects().flatMap((subject, pick) => {
      const place = placeOf(subject);
      return place ? [{ ...place.target, pick }] : [];
    });
  const removePick = (index: number) => {
    probe.remove(index);
    report();
  };
  // Places *Frag die Stadt* named (site CRS): picked where their tiles are
  // loaded, the rest again as the stream brings tiles — for a while.
  let pendingPlaces: {
    points: { r?: number; x: number; z: number }[];
    /** an answer's own selection */
    quiet: boolean;
    until: number;
  } | null = null;
  const pickPending = (replace: boolean, asked = false) => {
    const pending = pendingPlaces;
    if (!pending) {
      return;
    }
    const { changed, missed } = probe.pickAt(pending.points, replace);
    const left = missed.map((i) => pending.points[i]);
    // whose selection it is turns with the first place found: until then
    // the selection is still the one before
    const found = missed.length < pending.points.length;
    const turned = found && quietPicks !== pending.quiet;
    if (found) {
      quietPicks = pending.quiet;
    }
    pendingPlaces =
      left.length > 0 && performance.now() < pending.until
        ? { ...pending, points: left }
        : null;
    // a place still missed is asked on every change of the tiles: only a
    // selection that is another now is counted and reported (and one
    // asked for aloud, a chip's tap: its card may open again)
    if (changed) {
      sceneCounted();
    }
    if (changed || turned || (asked && found && !pending.quiet)) {
      report();
    }
  };
  const pickPlaces = (
    places: readonly { r?: number; x: number; y: number }[],
    { add = false, quiet = false }: { add?: boolean; quiet?: boolean } = {}
  ) => {
    pendingPlaces = {
      points: places.map((p) => ({
        ...epsgToWorld(p.x, p.y, offset),
        r: p.r,
      })),
      quiet,
      until: performance.now() + PLACES_WAIT_MS,
    };
    pickPending(!add, true);
  };
  /** Modell: centres the picture on the ground under a screen point. */
  const centreAt = (at: Ndc) => {
    const reach = setPickRay(tapRaycaster, at, modelRig.current());
    const t = groundAlong(tapRaycaster, reach);
    if (t !== null) {
      const p = tapRaycaster.ray.at(t, new Vector3());
      modelRig.centreOn({ x: p.x, y: p.y, z: p.z });
    }
  };
  // The pointer's gestures on the canvas (touch-controls.ts on the page):
  // what moves the view is scene-gestures.ts's.
  const gestures = createSceneGestures(pose, modelRig);
  const touch: ScenePointer = {
    ...gestures.touch,
    // A click or a tap asks what is there (a drag moves the view, a double
    // one glides there, ADR 0042). Shift, or the card's *Mehrere*, adds it
    // to what is picked, or takes it out again.
    onTap: (at, shift) => {
      inquireAt(at, shift === true || addingPicks);
    },
    // A finger or a pen held still asks too.
    onLongPress: (at) => {
      inquireAt(at, addingPicks);
    },
    onHover: hoverMark.point,
    onDoubleTap: (at) => {
      if (modelRig.owns()) {
        centreAt(at);
        return;
      }
      // Glide to the tapped spot on the terrain — or, when a building is
      // in front of it, to the foot of the building on this side (the
      // pose sets a spot inside one out beside it). In the air the glide
      // goes part of the way along the line of sight (camera-pose.ts).
      tapRaycaster.setFromCamera(new Vector2(at.x, at.y), camera);
      // The ground first: no building tile past it needs its BVH for this
      // (`nearestCityHit` builds the ones the ray reaches before).
      const groundDist = groundAlong(tapRaycaster, 6000);
      tapRaycaster.far = groundDist ?? 6000;
      const building = nearestCityHit(
        tapRaycaster,
        stream.visibleCities(),
        true
      )?.hit;
      let hit: Vector3 | null = null;
      if (building) {
        hit = building.point.clone().add(towardsCamera(building.point));
      } else if (groundDist !== null) {
        hit = tapRaycaster.ray.at(groundDist, new Vector3());
      }
      if (hit) {
        pose.travelTo(hit);
      }
    },
  };

  let fps = 0;
  // Geometry + tracked textures + the shadow map; the post stack's screen
  // buffers are excluded (they scale with the canvas, not the world). The
  // geometry as last counted (`geometryCount`); the textures come and go
  // with the rasters' decode turns, and are a sum over a map.
  const gpuBytesWith = (geometryBytes: number) =>
    geometryBytes + trackedTextureBytes() + sunRig.shadowMapBytes;
  const gpuBytes = () => gpuBytesWith(geometryCount.get());
  const emitStats = () => {
    const cities = stream.visibleCities();
    const dressings = stream.visibleDressings();
    opts.onStats?.({
      buildingCount: cities.reduce((n, c) => n + countBuildings(c), 0),
      terrainVertexCount: terrains.reduce((n, t) => n + t.vertexCount, 0),
      shadowsEnabled: renderer.shadowMap.enabled,
      gpuMegabytes: Math.round(gpuBytes() / 1_048_576),
      layerStats: {
        city: sceneCensusOf(cities.map((c) => c.mesh)),
        terrain: sceneCensusOf(terrains.map((t) => t.mesh)),
        water: sceneCensusOf(
          terrains.flatMap((t) => [t.water?.mesh, t.water?.mistMesh])
        ),
        ...dressingCensus(dressings, sceneCensusOf),
        walls: sceneCensusOf(terrains.map((t) => t.walls)),
        stairs: sceneCensusOf(terrains.map((t) => t.stairs)),
        kerbs: sceneCensusOf(terrains.map((t) => t.kerbs)),
        fences: sceneCensusOf(terrains.map((t) => t.fences)),
        bikes: sceneCensusOf([dataLayers.current()?.parts().bikes]),
        trams: sceneCensusOf([dataLayers.current()?.parts().trams]),
      },
    });
  };
  // A full stats pass walks the whole scene (geometry bytes and the layer
  // census) and the HUD re-renders on it: the stream's bursts of events —
  // about four per tile while the site streams — coalesce into one pass at
  // most every 250 ms. A timer, not the render loop, so stats still arrive
  // while the e2e holds the frames (`__poc.hold`).
  let statsTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleStats = () => {
    // what changes the stats changes what the scene's walks count
    sceneCounted();
    if (statsTimer !== null || disposed) {
      return;
    }
    statsTimer = setTimeout(() => {
      statsTimer = null;
      if (!disposed) {
        emitStats();
      }
    }, 250);
  };
  /** The stats now, for the moments that promise them (first frame, loaded). */
  const flushStats = () => {
    if (statsTimer !== null) {
      clearTimeout(statsTimer);
      statsTimer = null;
    }
    emitStats();
  };
  cleanups.push(() => {
    if (statsTimer !== null) {
      clearTimeout(statsTimer);
    }
  });
  // The buildings' footprints, packed (lib/city/footprint-pack.ts), per
  // tile and only where a building's outline is asked for: a demolished
  // one painted over on the minimap, a design's cover. The minimap shows
  // the build's picture of them (scripts/bake-minimap.ts): Dresden's every
  // footprint was ≈ 2 MB gzipped and 4 MB held.
  const demolitions = createDemolitions(stream);
  const footprints = new Map<string, FootprintPack>();
  /** the tiles whose footprints were asked for (here or on their way) */
  const footprintsAsked = new Set<string>();
  /** the footprint files on their way */
  const footprintLoads = new Set<Promise<void>>();
  // What the minimap draws, rebuilt only when a file lands or a building
  // goes (either drops it): the same object otherwise, so React bails out
  // and the minimap does not repaint its static layer on every tile event.
  let mapped: MapFootprints | null = null;
  const loadTileFootprints = async (tile: (typeof extras.tiles)[number]) => {
    try {
      const bytes = await fetchOptionalBinary(
        new URL(tile.footprints, tilesetUrl).href,
        opts.signal
      );
      const pack = bytes ? readFootprints(bytes) : null;
      if (pack && !disposed) {
        footprints.set(tile.id, pack);
        mapped = null;
        // a design that asked for them
        design?.refresh();
        scheduleStats();
      }
    } catch {
      // a footprint file that fails leaves its gaps out of the map
    }
    if (!footprints.has(tile.id)) {
      // and is asked for again by the next that wants it
      footprintsAsked.delete(tile.id);
    }
  };
  /** Asks for a tile's footprints, unless they are here or on their way. */
  const askFootprints = (tile: (typeof extras.tiles)[number]): void => {
    if (!footprintsAsked.has(tile.id)) {
      footprintsAsked.add(tile.id);
      const loading = loadTileFootprints(tile);
      footprintLoads.add(loading);
      void loading.finally(() => {
        footprintLoads.delete(loading);
      });
    }
  };
  const currentFootprints = (): MapFootprints => {
    if (!mapped) {
      // the design's plan, drawn as a building
      const planOutline = design?.outline();
      const tiles: MapFootprints["tiles"][number][] = [];
      for (const tile of extras.tiles) {
        const gone = demolitions.goneOn(tile.id);
        const replaced = design?.hiddenFor(tile.id);
        if (!(gone?.size || replaced?.size)) {
          continue;
        }
        // a tile with gaps: its outlines paint them over on the picture
        const pack = footprints.get(tile.id);
        if (pack) {
          tiles.push({
            gone: new Set([...(gone ?? []), ...(replaced ?? [])]),
            pack,
          });
        } else {
          askFootprints(tile);
        }
      }
      mapped = {
        outlines: planOutline ? [{ pts: planOutline }] : [],
        tiles,
      };
    }
    return mapped;
  };
  /** the site's tiles that reach into a box (EPSG) */
  const tilesIn = (box: readonly [number, number, number, number]) =>
    extras.tiles.filter(({ bounds: [x0, y0, x1, y1] }) => {
      const apart = x1 < box[0] || x0 > box[2] || y1 < box[1] || y0 > box[3];
      return !apart;
    });
  const footprintsIn = (
    box: readonly [number, number, number, number]
  ): ReadonlyMap<string, FootprintPack> => {
    const out = new Map<string, FootprintPack>();
    for (const tile of tilesIn(box)) {
      const pack = footprints.get(tile.id);
      if (pack) {
        out.set(tile.id, pack);
      } else {
        askFootprints(tile);
      }
    }
    return out;
  };

  // A planner's design (design-layer.ts, ADR 0054): nothing is built until
  // a file is loaded. The buildings it stands in for leave every loaded
  // level of their tile, and those of a tile that lands later as it lands
  // (`hideReplaced`, from the stream's change).
  //
  // A new index goes to the GPU in a compile of its tile before the BVH
  // worker may take it (city-layer.ts `indexUploaded`): handed over first,
  // its buffer was gone when the frame came to copy it.
  const uploadIndex = (layer: CityLayer) => {
    const upload = async () => {
      if (disposed || !stream.cities.has(layer)) {
        return;
      }
      const index = layer.mesh.geometry.getIndex();
      try {
        await postStack.compile(layer.mesh);
        layer.indexUploaded(index);
      } catch {
        // a compile that failed leaves the index with the main thread
      }
    };
    const { held } = layer;
    if (held) {
      void held.then(upload, upload);
    } else {
      void upload();
    }
  };
  // The ground under a design's site is cut where a triangle reaching out
  // of it lifts the ground through its plate (design-site.ts): on the
  // tiles under the site only — the cut costs the ground its early depth
  // test.
  const cutGround = () => {
    for (const t of stream.terrains) {
      const material = t.mesh.material as MeshStandardNodeMaterial;
      const want = cutsGround(t.bounds);
      if ((material.maskNode !== null) !== want) {
        material.maskNode = want ? groundKeptUnderDesign : null;
        // its own shared build (pipeline-anchors.ts keys stand-ins by it)
        const graph = graphOf(material);
        if (graph !== undefined) {
          setGraph(
            material,
            want ? `${graph}|design-cut` : graph.replace(/\|design-cut$/u, "")
          );
        }
        material.needsUpdate = true;
        // built off the frame where it can be
        void postStack.compile(t.mesh).catch(() => {
          // a ground that did not compile builds on its first draw
        });
      }
    }
  };
  // a part picked of a design that left the city is no pick any more
  let designStood: Object3D | undefined;
  const dropDesignPicks = () => {
    const [stands] = design?.meshes() ?? [];
    if (stands === designStood) {
      return;
    }
    designStood = stands;
    const parts = [...probe.picks().picks.entries()].filter(
      ([, pick]) => pick.kind === "design"
    );
    for (const [i] of parts.toReversed()) {
      probe.remove(i);
    }
    if (parts.length > 0) {
      report();
    }
  };
  const hideReplaced = (): boolean => {
    cutGround();
    let changed = false;
    for (const layer of stream.cities) {
      if (layer.setHidden(design?.hiddenFor(layer.tile) ?? new Set())) {
        changed = true;
        uploadIndex(layer);
      }
    }
    if (changed) {
      // what a design stands in for loses its niches
      niches?.invalidate();
    }
    return changed;
  };
  design = createDesignLayer({
    parent: cuts.group,
    offset,
    epsg: opts.site.provider.epsg,
    tier: budget.tier,
    heightAt,
    beyondSite: (x, y) =>
      beyondExtents(opts.site.tiles.map(tileExtentOf), x, y),
    capGround: (cap) => {
      siteGround.setCap(cap);
      // what reads the ground by its version (the Ausschnitt's plinth)
      groundVersion += 1;
      const cut = cuts.cutOut();
      if (cut) {
        cuts.setCutOut(cut, siteGround.atWorld, groundVersion);
      }
    },
    pose: () => pose.getPose(),
    compile: async (object) => await postStack.compile(object),
    footprintsIn,
    footprintsSettled: async () => {
      await Promise.all(footprintLoads);
    },
    changed: () => {
      if (disposed) {
        return;
      }
      hideReplaced();
      mapped = null;
      sightWatch.restart();
      dropDesignPicks();
      probe.refresh();
      postStack.sceneChanged();
      invalidateShadows();
      scheduleStats();
      // a tile whose index the BVH worker had hides once it is back
      const held = heldIndexes(stream.cities);
      if (held.length > 0) {
        void Promise.all(held).then(() => {
          if (!disposed) {
            invalidateShadows();
            scheduleStats();
          }
          return null;
        });
      }
    },
    edited: () => sightWatch.forget(),
    reserve: tileMemory.reserve,
    report: (status) => opts.onDesign?.(status),
  });
  cleanups.push(() => design?.dispose());

  // Everything that follows from the tile set changing: the ground, the
  // lamp heads, the fog floor, the shadows, the stats.
  let dressingsNoted = 0;
  // What casts, by the tile it stands on: the stream reports every tile that
  // comes into or leaves view, and most of those reports change nothing here.
  let tilesCasting = new Map<object, string>();
  /** Asks the rings a change of what the tiles show can fall on to redraw. */
  const invalidateShownTiles = () => {
    const now = new Map<object, string>();
    for (const part of [
      ...stream.visibleTerrains(),
      ...stream.visibleCities(),
      ...stream.visibleDressings(),
    ]) {
      now.set(part, part.tile);
    }
    const changed = changedTiles(tilesCasting, now);
    tilesCasting = now;
    if (changed.size === 0) {
      return;
    }
    invalidateLanternShadow(lantern);
    for (const id of changed) {
      const bounds = siteTileBounds.get(id);
      sunRig.invalidateShadow(bounds && tileArea(bounds, offset));
    }
  };

  onChange = () => {
    if (disposed) {
      return;
    }
    // The crash trail: each dressing as it lands (the heaviest builds).
    if (stream.dressings.size !== dressingsNoted) {
      dressingsNoted = stream.dressings.size;
      opts.trail?.note(
        "dressings",
        `${dressingsNoted} built, ${stream.pendingDressings()} pending`
      );
    }
    terrains = stream.visibleTerrains();
    siteGround.setSources(terrains);
    // a building level that landed under the design steps aside too
    if (hideReplaced()) {
      mapped = null;
    }
    groundPlate?.showUnder(new Set(terrains.map((t) => t.tile)));
    // a tile whose other building level landed or took over keeps the mark
    probe.refresh();
    // and a named place whose tile was missing may be there now
    pickPending(false);
    groundVersion += 1;
    const cut = cuts.cutOut();
    if (cut) {
      cuts.setCutOut(cut, siteGround.atWorld, groundVersion);
    }
    for (const t of stream.terrains) {
      lowerGroundFloor(t.minElevation);
    }
    lampLights.setHeads(
      stream.visibleDressings().flatMap((d) => d.lamps?.headPositions ?? [])
    );
    // every loaded tile's, not the shown ones': a turn changes no lamp
    lampReflections.setHeads(
      uniqueHeads(
        [...stream.dressings].flatMap((d) => d.lamps?.trackHeads ?? [])
      )
    );
    lampReflections.setStreetHeads(
      uniqueHeads(
        [...stream.dressings].flatMap((d) => d.lamps?.headPositions ?? [])
      )
    );
    // a tile that lands is born on its far crowns: its tiers in this frame
    crownTiers.force();
    streamHook.emit();
    postStack.sceneChanged();
    invalidateShownTiles();
    scheduleStats();
    checkLoaded();
  };

  /** Demolishes the building at a screen point (NDC; the centre without). */
  const demolishAt = (ndc?: { x: number; y: number }) => {
    const chosen = pickCityObject(activeCamera(), stream.visibleCities(), ndc);
    if (chosen) {
      demolish(chosen.layer, chosen.objectIndex);
    }
  };
  const demolish = (layer: CityLayer, objectIndex: number) => {
    if (!demolitions.demolish(layer, objectIndex)) {
      return;
    }
    // the demolished house's niches go with it, and the outline round it
    niches?.invalidate();
    hoverMark.forget();
    mapped = null;
    invalidateShadows();
    scheduleStats();
    // a tile whose index the BVH worker had takes the demolish once it is
    // back: its shadows are drawn again then
    const held = heldIndexes(stream.cities);
    if (held.length > 0) {
      void Promise.all(held).then(() => {
        if (!disposed) {
          mapped = null;
          invalidateShadows();
        }
        return null;
      });
    }
  };
  const demolishAtCrosshair = () => demolishAt();
  /** The open card's building: gone, and its card with it. */
  const demolishPick = () => {
    const { active } = probe.picks();
    const subject = probe.subjects()[active];
    const [part] = subject && "building" in subject ? subject.building : [];
    const [object] = part?.objects ?? [];
    if (!part || object === undefined) {
      return;
    }
    demolish(part.layer, object);
    removePick(active);
  };

  // The keys (keyboard-controls.ts on the page): `I` and `R` act under
  // the pointer, which the page knows (NDC; the centre without one).
  const keys: SceneKeys = {
    ...gestures.keys,
    demolish: (ndc) => demolishAt(ndc),
    inquire: (ndc, add) => {
      inquireAt(ndc, add === true || addingPicks);
    },
    viewpoint: (index) => {
      const view = opts.site.viewpoints[index];
      if (!view) {
        return;
      }
      if (modelRig.owns()) {
        modelRig.centreOn(vantageTarget(view));
      } else {
        pose.flyToViewpoint(view);
      }
    },
  };

  /** The canvas's new size, from the page (scene-host.ts). */
  const resize = (size: CanvasSize) => {
    viewSize = size;
    const { width, height } = size;
    wakeStill();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    postStack.setSize();
    modelRig.resize();
    stream.tiles.setResolution(
      modelRig.parallel() ? modelRig.camera : streamCamera,
      width,
      height
    );
  };

  // *Frag die Stadt*'s framing (lib/city/ask-view.ts): its sight lines
  const sightRaycaster = new Raycaster();
  sightRaycaster.firstHitOnly = true;
  // the terrain's height at a point of the site (EPSG, m a.s.l.), or null
  // where no ground is loaded: the framing's slopes
  const siteHeightAt = (x: number, y: number): number | null =>
    siteGround.heightAt(x, y) ?? groundPlate?.heightAt(x, y) ?? null;
  // the *Entwurf*'s sight lines to the landmarks, while the page asks
  const designSight = createDesignSight({
    offset,
    heightAt: siteHeightAt,
    cities: () => stream.cities,
    groundAlong: siteGround.along,
    designs: () => design?.designs() ?? [],
  });
  const designStudy = createDesignStudy({
    offset,
    latLng,
    subject: () => design?.subject() ?? null,
    cities: stream.visibleCities,
    settled: () => sceneSettled,
    footprintsIn,
    footprintsLack: (box) =>
      tilesIn(box).some((tile) => !footprints.has(tile.id)),
    footprintsSettled: async () => {
      await Promise.all(footprintLoads);
    },
  });
  const sightWatch = createSightWatch({
    eye: () => cameraEye(),
    study: designSight.study,
    report: (view) => opts.onDesignSight?.(view),
  });
  streamHook.on(sightWatch.invalidate);
  // the first loaded building a sight line meets between two world points
  // (Y-up): of the tiles whose BVH is built only — a sight line never
  // builds one
  const sightBlocked = (from: Vector3, to: Vector3): Vector3 | null => {
    sightRaycaster.set(from, to.clone().sub(from).normalize());
    sightRaycaster.far = from.distanceTo(to);
    return (
      nearestCityHit(sightRaycaster, stream.visibleCities(), false)?.hit
        .point ?? null
    );
  };
  // the same between two points of the site (EPSG, `z` m a.s.l.)
  const sightHit = (from3: SitePoint, point: SitePoint): SitePoint | null => {
    const a = epsgToWorld(from3.x, from3.y, offset);
    const b = epsgToWorld(point.x, point.y, offset);
    const hit = sightBlocked(
      new Vector3(a.x, from3.z, a.z),
      new Vector3(b.x, point.z, b.z)
    );
    if (!hit) {
      return null;
    }
    const at = worldToEpsg(hit.x, hit.z, offset);
    return { x: at.x, y: at.y, z: hit.y };
  };
  // The HUD's stand-ins (ADR 0065): the places it names, put on the canvas
  // once the view settles; their sight lines see past built BVHs only.
  const standIns = createStandInWatch({
    camera: activeCamera,
    offset,
    heightAt: siteHeightAt,
    blocked: sightBlocked,
    covers: () => covers,
    report: (view) => opts.onStandIns?.(view),
  });
  streamHook.on(standIns.invalidate);
  // Crosshair autofocus for the photographic DoF (crosshair-focus.ts),
  // throttled like the pose (`tickFocus`).
  const focus = createCrosshairFocus({
    camera,
    cities: stream.visibleCities,
    *tileAsks() {
      for (const dressing of stream.visibleDressings()) {
        yield dressing.asks;
      }
    },
    designAsks: () => design?.asks() ?? [],
    groundAlong,
    folded,
    focusOn: (point) => postStack.setFocusTarget(point),
  });

  // The building tiles near the camera get their BVH ahead of a ray, one
  // at a time, built in the BVH worker (city-layer.ts `prepareBvh`): a
  // walk into the next tile, a pick or a landing there finds it built
  // instead of building it in the frame that needs it — and the build no
  // longer stalls a frame of its own (0.8–1.6 s on the phone profile when
  // it ran here in idle time). The farther ones wait for a ray, or never
  // get one.
  let bvhPending = false;
  const prepareBvhNear = () => {
    if (!bvhOnDemand || bvhPending) {
      return;
    }
    const at = activeCamera().position;
    const next = nearestWithoutBvh(
      stream.visibleCities(),
      at.x,
      at.z,
      BVH_NEAR_M
    );
    if (!next) {
      return;
    }
    bvhPending = true;
    void next
      .prepareBvh()
      .catch(() => {
        // a failed build leaves the tile to the rays, which build it here
      })
      .finally(() => {
        bvhPending = false;
        // an outline whose part the worker had is drawn now
        if (!disposed) {
          probe.refresh(next);
          pickPending(false);
          // a stand-in that looked past this tile looks again
          standIns.invalidate();
          sightWatch.invalidate();
        }
      });
  };

  // The loading frontier (load-veil-follow.ts): what is still on its way,
  // as a ring around the stream's eye.
  const loadVeil = createLoadVeilFollow({
    at: streamCamera.position,
    offset,
    tileBounds: siteTileBounds,
    pending: () => stream.pendingSiteTiles(),
    bootProgress: () =>
      ((stageFractions.get("surroundings") ?? 0) +
        (stageFractions.get("details") ?? 0)) /
      2,
    asked: pocVeil,
    show: (state, x, z) => postStack.setLoadVeil(state, x, z),
  });

  // Motion-keyed quality regression. Derived from the CAMERA, not the input
  // layer: WASD, the joystick, pointer-lock mouse-look, touch look and the
  // scenic flights all move it, and only two of those go through `movement`
  // (`watchMotion`, below the app: the epsilons).
  const walkMoved = watchMotion();
  const regression = createRegressionState();
  let regressedNow = false;
  // the camera moved this frame (the focus rests then)
  let walkMovedNow = false;
  const updateRegression = (dt: number) => {
    walkMovedNow = walkMoved(camera);
    const regressed = stepRegression(regression, walkMovedNow, dt * 1000);
    postStack.setRegressed(regressed);
    if (regressed !== regressedNow) {
      regressedNow = regressed;
      notePocRegressed(regressed);
    }
  };

  // Ground elevation under the camera, for the shadow rings (sun-rig.ts):
  // both the plane it is anchored to and the altitude its half-size derives
  // from. Off every tile the ground floor stands in, as for the walk clamp.
  const shadowViewDir = new Vector3();
  const groundUnderCamera = (): number =>
    siteGround.underWorld(camera.position.x, camera.position.z);

  const timer = new Timer();
  // Advance the wind sway every frame (same clock as the water ripple); on
  // the pose tick — and in the frame the tiles in view change, or the eye
  // jumps (`crownTiers`, lib/city/vegetation-lod.ts) —
  // pick every crown set's tier (rich / mid / far: the canopy's chunks and
  // the cadastre's own silhouettes) over all loaded tiles at once (the rich
  // crowns share one site-wide budget). (Per frame it cost a
  // pass over ~1 000 chunks and their plan states 60 times a second; a
  // tick's walk or flight, 18 m at the fastest, is well inside the tiers'
  // 80–100 m hysteresis bands.) A tier change changes what casts shadows,
  // so it invalidates the map.
  const vegetationControls: VegetationControl[] = [];
  const vegetationLod = createVegetationLod();
  const richTrees =
    budget.tier === "mobile" ? PHONE_RICH_TREE_BUDGET : RICH_TREE_BUDGET;
  /** How far the lantern's hand and a mast's top may lie off the eye and
   *  the cells' box, which spans the pieces' feet (m): the tallest mast
   *  and the hand's few metres. */
  const LANTERN_SLACK_M = FLAG_HEIGHT_MAX + 5;
  /** The frame's furniture flips: the eye they are measured from (none in
   *  Modell), the world box they span (the rings it can fall on redraw,
   *  once a frame however many sets flipped: a flagpole's cell flips 800 m
   *  out, not every ring need) and whether one lay within the lantern's
   *  light (held at the hand, a little off the eye: LANTERN_SLACK_M). */
  const cellFlips = {
    eye: null as Vector3 | null,
    box: new Box3(),
    lantern: false,
  };
  const cellFlipped = (box: Readonly<Box3>) => {
    const { eye } = cellFlips;
    if (!eye || box.distanceToPoint(eye) <= LANTERN_RANGE + LANTERN_SLACK_M) {
      cellFlips.lantern = true;
    }
    cellFlips.box.union(box);
  };
  /** `eye`: where the tiers are measured from (Modell: above the pivot);
   *  `tick`: the frame's pose tick is due. */
  const stepVegetation = (elapsed: number, eye: Vector3, tick: boolean) => {
    // one wind clock for every crown, the coarse ones standing in on a
    // bare fine level too
    setCrownTime(elapsed);
    setFlagTime(elapsed);
    // the real window niches around the eye (window-niche-layer.ts), not
    // in Modell: every frame (cheap until it moves or what is shown
    // changes), so a full tile swapped for its parent takes its boxes
    // along at once
    niches?.update(modelRig.owns() ? null : eye, stream.visibleCities());
    if (!crownTiers.due(tick, eye)) {
      return;
    }
    // The shown tiles only: a cached tile or the hidden level of a shown
    // one would spend the rich-crown budget the view needs, and its tier
    // flips redrew the shadow map for trees nobody sees.
    const shown = stream.visibleDressings();
    vegetationControls.length = 0;
    for (const d of shown) {
      if (d.vegetation) {
        vegetationControls.push(d.vegetation);
      }
    }
    const tiersChanged = vegetationLod(vegetationControls, eye, richTrees);
    const farChanged = showFarCrowns(stream.crownLevels(), !modelRig.owns());
    if (tiersChanged || farChanged) {
      invalidateShadows();
    }
    // the street furniture's cells near the eye (furniture-layer.ts)
    // (none hidden in Modell: its views and exports draw one scale)
    cellFlips.eye = modelRig.owns() ? null : eye;
    cellFlips.lantern = false;
    const flipped = cellFlips.box.makeEmpty();
    for (const d of shown) {
      for (const part of [d.furniture, d.tram]) {
        if (part) {
          showFurnitureNear(part, cellFlips.eye, cellFlipped);
        }
      }
    }
    if (cellFlips.lantern) {
      invalidateLanternShadow(lantern);
    }
    if (!flipped.isEmpty()) {
      sunRig.invalidateShadow(
        {
          minX: flipped.min.x,
          maxX: flipped.max.x,
          minZ: flipped.min.z,
          maxZ: flipped.max.z,
        },
        NEAR_CHANGE_RINGS
      );
    }
  };

  /**
   * Everything that follows where the frame looks: the shadow rings, the
   * map's marks, the lamp lights and the tree tiers — from the camera on
   * foot and in the air; in Modell from the ground the picture shows and
   * from above its pivot, as far up as the picture is equivalent to (so a
   * tree at the top of the sheet is drawn as one at the bottom). Returns
   * that equivalent distance in Modell, else null. `tick`: the frame's
   * pose tick is due (the tree tiers').
   */
  const eye = new Vector3();
  const followView = (elapsed: number, tick: boolean): number | null => {
    const target = modelRig.owns() ? modelRig.targetView() : null;
    if (!target) {
      // Re-fit the shadow rings to the camera (lib/city/shadow-rings.ts).
      camera.getWorldDirection(shadowViewDir);
      const groundY = groundUnderCamera();
      sunRig.follow(camera, shadowViewDir, groundY);
      // The map's own marks (the ferry lines) show from the air.
      setMapAltitude(camera.position.y - groundY);
      // Repoint the shared real lamp lights at the nearest heads.
      lampLights.updateNearest(camera.position);
      lampReflections.update(camera.position, elapsed, lampLights.heldShare);
      lantern.follow(
        camera.position,
        shadowViewDir,
        camera.position.y - groundY
      );
      stepVegetation(elapsed, camera.position, tick);
      return null;
    }
    const foot = footprintCircle(modelFootprint(target, viewportCss()));
    sunRig.followFootprint(
      foot.x,
      siteGround.underWorld(foot.x, foot.z),
      foot.z,
      foot.radius,
      budget.tier === "mobile" ? SHADOW_MAX_RADIUS : MODEL_SHADOW_MAX
    );
    const equivalent = modelRig.equivalentDistance() ?? 600;
    const { pivot } = target;
    eye.set(pivot.x, pivot.y + equivalent, pivot.z);
    setMapAltitude(equivalent);
    lampLights.updateNearest(eye);
    lampReflections.update(eye, elapsed, lampLights.heldShare);
    lantern.off();
    stepVegetation(elapsed, eye, tick);
    return equivalent;
  };
  /**
   * Modell's cuts per frame: a Schnitt fills the buildings it opens
   * (the clay's poché) and draws the ground's profile along the cut; off
   * Modell, or in another view, neither.
   */
  const updateCuts = () => {
    const v = modelRig.view();
    const section = v !== null && MODEL_PRESET_BY_ID[v.preset].poche;
    setClaySection(styleResources, section);
    if (section) {
      cuts.showSection(
        v,
        (v.metresPerPixel * viewportCss().width) / 2,
        siteGround.atWorld,
        groundVersion
      );
    } else {
      cuts.hideSection();
    }
  };
  /** counts the Ausschnitt's requests: a hold that ends late is stale */
  let cutRequest = 0;
  /** the last Ausschnitt could not be built: Modell's panel says so (not
   *  the HUD's layer word — no part of the city is missing) */
  let cutOutFailed = false;
  /**
   * Sets the Ausschnitt to the middle of the view, or lifts it. A new one
   * shows once its programs are built and held off the frames
   * (post-stack.ts `holdCut`): switching the city's clipping builds every
   * material anew, both ways. Lifted, they go after the frame that no
   * longer needs them.
   */
  const setCutOut = (on: boolean) => {
    // where a glide (a preset switch, a turn) is heading: mid-way a view
    // near level shows no ground to fit a square into
    const v = modelRig.settledView();
    const cut = on && v ? cutOutFromView(v, viewportCss()) : null;
    cutRequest += 1;
    const request = cutRequest;
    cutOutFailed = false;
    cuts.setCutOut(cut, siteGround.atWorld, groundVersion);
    invalidateShadows();
    if (!cut) {
      postStack.releaseCut();
      return;
    }
    if (cuts.revealed()) {
      return;
    }
    postStack
      .holdCut(cuts.group, [cuts.group], modelRig.camera)
      .then(() => {
        if (request === cutRequest && !disposed) {
          cuts.reveal();
          invalidateShadows();
          opts.trail?.note("cut-out", "shown");
        }
        return null;
      })
      .catch((cutError: unknown) => {
        // A program that failed to build: the Ausschnitt is lifted (its
        // switch no longer "building…" for ever) and said in Modell's
        // panel, beside its switch.
        if (request !== cutRequest || disposed) {
          return;
        }
        const message =
          cutError instanceof Error ? cutError.message : String(cutError);
        opts.trail?.note("cut-out failed", message);
        setCutOut(false);
        cutOutFailed = true;
        if (isAllocationFailure(cutError)) {
          memoryEmergency("allocation cut-out");
        }
      });
  };
  /** Modell's view for the HUD, with the scene's half: the Ausschnitt. */
  const modelHud = (): ModelHud | null => {
    const hud = modelRig.hud();
    return (
      hud && {
        ...hud,
        cutOut: cuts.cutOut() !== null,
        cutOutPending: cuts.cutOut() !== null && !cuts.revealed(),
        cutOutFailed,
      }
    );
  };
  /** Modell's pose: its pivot and its turn. */
  const modelPose = (hud: ModelHud): PlayerPose => {
    const epsg = worldToEpsg(hud.pivot.x, hud.pivot.z, offset);
    return {
      epsgX: epsg.x,
      epsgY: epsg.y,
      heading: (hud.turnDeg * Math.PI) / 180,
    };
  };
  /** The pose the view stands for: Modell's pivot and turn, else the
   *  walker's (whose camera Modell leaves where its dolly zoom landed). */
  const viewPose = (): PlayerPose => {
    const hud = modelRig.hud();
    return hud ? modelPose(hud) : pose.getPose();
  };
  /** A glide is under way: the pose's, or Modell's (its centring, a dolly). */
  const viewMoving = () => pose.getGlideTarget() !== null || modelRig.moving();
  /** Modell's pose for the minimap (the pivot, the turn) and its HUD. */
  let modelHudShown = false;
  const tickModel = () => {
    const hud = modelHud();
    if (!hud) {
      return;
    }
    modelHudShown = true;
    opts.onModelView?.(hud);
    opts.onPose?.({
      ...modelPose(hud),
      footprint: hud.footprint.map((p) => {
        const e = worldToEpsg(p.x, p.z, offset);
        return [e.x, e.y] as const;
      }),
    });
  };
  const tickModelOff = () => {
    if (modelHudShown) {
      modelHudShown = false;
      opts.onModelView?.(null);
    }
  };

  let tickDue = 0;
  let fpsDue = 0;
  let frames = 0;
  // The page's GPU-loss, memory-emergency and resume decisions are one
  // pure machine (lib/city/page-lifecycle.ts, ADR 0047): the renderer,
  // the stream and the document feed it signals, and `runLifecycle`
  // carries out the effects it answers with, in the trail's order.
  // The page said at the boot which stops it recovers from by a reload
  // (`reloadable`); the reload is the page's, once the GPU is freed.
  let shadowResume: ReturnType<typeof setTimeout> | undefined;
  cleanups.push(() => clearTimeout(shadowResume));
  const lifecycle = createPageLifecycle({
    emergencyGapMs: EMERGENCY_GAP_MS,
    shadowHoldMs: EMERGENCY_SHADOW_HOLD_MS,
    mayReload: (how) => opts.reloadable?.(how) ?? false,
    hiddenAt: pageView.hidden ? Date.now() : null,
  });
  type Effects = {
    [K in LifecycleEffect["kind"]]: (
      effect: Extract<LifecycleEffect, { kind: K }>
    ) => void;
  };
  const effects: Effects = {
    note: (e) => opts.trail?.note(e.event, e.detail),
    stopRender: () => {
      void renderer.setAnimationLoop(null);
      capture.drop();
    },
    reload: ({ how }) => {
      void releaseGpu(renderer).then(() => opts.onReload?.(how));
    },
    fatal: (e) => {
      if (!e.beforeFirstFrame) {
        opts.onFatal?.(e.message);
        return;
      }
      const failed = `Die Grafik ist ausgefallen (${e.message}). Bitte neu laden.`;
      bootFailure ??= new Error(failed);
    },
    shed: () => shedUnusedTiles(stream.tiles.lruCache),
    governorForce: (e) => tileMemory.force(e.now),
    applyStep: tileMemory.apply,
    holdShadows: (e) => {
      shadowHeldUntil = Math.max(shadowHeldUntil, e.untilNow);
      streamShadowTiles(sunUp);
      clearTimeout(shadowResume);
      shadowResume = setTimeout(
        () => streamShadowTiles(sunUp),
        EMERGENCY_SHADOW_HOLD_MS + GOVERN_MS
      );
    },
    raiseSafety: () => opts.onRaiseSafety?.(),
  };
  const runLifecycle = (signal: LifecycleSignal): void => {
    for (const effect of lifecycle.dispatch(signal)) {
      // reason: the map's key and the effect's kind are the same union member
      (effects[effect.kind] as (e: LifecycleEffect) => void)(effect);
    }
  };
  // The GPU ran out of memory (an uncaptured GPUOutOfMemoryError, a failed
  // upload or compile the stream reports): the one entry for them all.
  const memoryEmergency = (reason: string): void =>
    runLifecycle({ kind: "allocationFailed", reason, ...signalTime() });
  // A device the browser reports lost: three only stops drawing (silently,
  // every frame after it returns early), so the loop stops here too.
  const onDeviceLost = renderer.onDeviceLost.bind(renderer);
  renderer.onDeviceLost = (info) => {
    onDeviceLost(info);
    runLifecycle({
      kind: "deviceLost",
      message: info.message,
      ...signalTime(),
    });
  };
  // WebKit's failed allocation also arrives, after the fact, as an
  // uncaptured GPUOutOfMemoryError (three passes its class name as the
  // type): the earliest word there is of a GPU running out.
  const onGpuError = renderer.onError.bind(renderer);
  // reason: typed as a string; the WebGPU backend passes { type, message }.
  renderer.onError = (info: string | { type?: string; message?: string }) => {
    onGpuError(info as string);
    if (typeof info === "object" && info.type === "GPUOutOfMemoryError") {
      memoryEmergency(info.message ?? "GPUOutOfMemoryError");
    }
  };
  // A frame that throws stops the render: a lost GPU (WebKit throws
  // InvalidStateError before any device-lost arrives) fails every frame
  // after it, and anything else thrown inside three's render leaves it
  // unwound. Carrying on is never a recovery; how it went (reclaimed, lost
  // or a bug) is the machine's frameLoss, the probe asked only if needed.
  const onFrameFailed = (error: unknown) => {
    runLifecycle({
      kind: "frameFailed",
      message: error instanceof Error ? error.message : String(error),
      where:
        error instanceof Error
          ? (error.stack ?? "").split("\n").slice(0, 4).join(" | ")
          : "",
      allocation: isAllocationFailure(error),
      gpuAnswers: () => probeGpu(renderer) === null,
      ...signalTime(),
    });
  };
  let lastEquivalent = 600;
  // Bild speichern (scene-capture.ts): asked for through the handle, drawn
  // by the frame, one tile a frame. A capture waits for the shadow rings
  // redrawn and the lens grown in and focused.
  const capture = createSceneCapture({
    renderer,
    tier: budget.tier,
    camera: activeCamera,
    parallel: () => modelRig.parallel(),
    unsettled: () => sunRig.shadowBusy() || !postStack.getFocusInfo().settled,
    resized: () => postStack.setSize(),
    early: () => postStack.sizing() || shownLook.pending(),
  });
  cleanups.push(capture.drop);
  // Each fine ground level on the rasters its distance asks for: the full
  // paving, edges, sports grounds and markings near the camera, their
  // 1024² twins beyond the detail's reach (lib/city/ground-reach.ts).
  groundReach = createGroundReachFollow({
    details: () =>
      [...stream.terrains].flatMap((t) => (t.detail ? [t.detail] : [])),
    onSwap: () => postStack.sceneChanged(),
    view: () =>
      reachViewOf(
        activeCamera(),
        renderer,
        capture.basePixelRatio,
        budget.tier
      ),
  });
  /**
   * The boot's wait for the start pose's first shadow map (the light
   * stage, below): ended by the frame that draws it — three builds the
   * shadow pass's pipelines for its casters inside that frame — or by the
   * second frame in a row with none to draw (by night the sun rig asks for
   * none).
   */
  let shadowFrameSeen: ((drawn: boolean) => void) | null = null;
  const firstShadowFrame = async () =>
    await new Promise<void>((resolve) => {
      let quiet = 0;
      shadowFrameSeen = (drawn) => {
        quiet = drawn || sunRig.shadowPending() ? 0 : quiet + 1;
        // all the rings: each one's first draw builds its casters' pipelines
        if ((drawn && !sunRig.shadowBusy()) || quiet >= 2) {
          shadowFrameSeen = null;
          resolve();
        }
      };
    });
  // One frame: the scene steps, streams and renders.
  const timeBootFrame = bootFrames(streamTimings);
  // The GPU's time per frame for the heartbeat (lib/city/frame-timing.ts):
  // three's `GPUTimer` times a sampled frame, its passes alone writing
  // timestamps, where the adapter has `timestamp-query` (Chromium; on
  // Safari it answers null). Only while a trail is kept, and not under
  // three's Inspector (`?inspect=1`), which times every frame itself.
  // Where each frame's time goes (for the heartbeat, below) and the
  // render's resolution as the frame rate allows (frame-meter.ts).
  const meter = createFrameMeter({
    renderer,
    tier: budget.tier,
    scales: budget.profile !== "lite",
    timesGpu: opts.trail !== undefined && !inspectRequested(pageView.search),
    basePixelRatio: capture.basePixelRatio,
    pace,
    resized: () => postStack.setSize(),
    note: (step) => opts.trail?.note("resolution", step),
  });
  const viewMoved = watchMotion();
  let cameraMovedAt = Number.NEGATIVE_INFINITY;
  // (the budget is the page's: a remounted scene starts from the short one)
  cleanups.push(() => setSliceBudget(SLICE_MS));
  /**
   * After a drawn frame: whether the scene stood still in it — the camera
   * drawing it unmoved, everything loaded and nothing streaming, no data
   * layer moving, no export.
   */
  const noteStill = (time: number, view: Camera, exporting: boolean) => {
    const moved = viewMoved(view);
    if (moved) {
      cameraMovedAt = time;
    }
    // while nothing on screen moves, the dressings are built in longer
    // slices: the tile under way lands sooner, and the picture shows no
    // frame missing (renewed each frame: a loop that stops drawing falls
    // back to the short ones)
    const resting =
      time - cameraMovedAt >= CAMERA_REST_MS && !exporting && !dataLayersMove;
    setSliceBudget(resting ? REST_SLICE_MS : SLICE_MS, SLICE_BUDGET_HOLD_MS);
    // (the loading veil breathes, sweeps and lifts at the full rate)
    // (a lens still growing in or pulling focus draws at the full rate:
    // paced, it steps in jumps)
    const busy =
      moved ||
      exporting ||
      !sceneSettled ||
      shownLook.pending() ||
      !postStack.getFocusInfo().settled ||
      dataLayersMove ||
      loadVeil.shown() ||
      sunRig.shadowBusy();
    sceneStill = stillness.frame(time, busy);
    pace.setStill(sceneStill);
  };
  // A ray through the buildings and a march over the ground, ten times a
  // second: only where there is a lens blur to focus (not on a phone),
  // and not while the camera moves or the style or view draws none (the
  // lens shows nothing then), nor through an export (it began on a settled
  // lens, and its tiles share one focus). Cast at once the frame the lens
  // is wanted again: it returns faded out, its focus jumping to the aim
  // for a few frames (`FOCUS_SNAP_MS`).
  let lensWasWanted = false;
  const tickFocus = (poseTick: boolean) => {
    const wanted = postStack.lensWanted() && !capture.drawing();
    const back = wanted && !lensWasWanted;
    lensWasWanted = wanted;
    if (wanted && !walkMovedNow && (poseTick || back)) {
      focus.update();
    }
  };
  /** What fades in and out over the view: the hover's outline, the ring
   *  at a journey's end. Drawn at the full rate while it does. */
  const stepMarks = (f: Frame) => {
    if (f.poseTick) {
      const stands = f.time - cameraMovedAt >= CAMERA_REST_MS;
      hoverMark.tick(stands && !outlined && !f.exporting);
    }
    const goal = modelRig.owns() || f.exporting ? null : pose.goal();
    const hovering = hoverMark.frame(f.dt);
    if (goalRing.update(goal, camera.position, f.dt) || hovering) {
      wakeStill();
    }
  };
  /** One frame's state, from its clock on (the later steps fill the rest). */
  interface Frame {
    time: number;
    /** when the frame's callback began (the stream timings' clock) */
    start: number;
    /** the step since the last frame (s), and the same capped at 50 ms */
    frameDt: number;
    dt: number;
    elapsed: number;
    /** the 10 Hz tick is due (the minimap's pose, the BVHs near, the
     *  focus, the tree tiers) */
    poseTick: boolean;
    /** a picture export holds the view still */
    exporting: boolean;
    /** the camera drawing this frame */
    view: Camera;
    shadowRendered: boolean;
    renderStart: number;
  }
  const beginFrame = (time: number): Frame => {
    const start = streamTimings.now();
    timer.update(pocFrameTime(time));
    const frameDt = timer.getDelta();
    const elapsed = timer.getElapsed();
    return {
      time,
      start,
      frameDt,
      dt: Math.min(frameDt, 0.05),
      elapsed,
      // read here, as the trees step before it is spent
      poseTick: elapsed >= tickDue,
      exporting: capture.exporting(),
      view: activeCamera(),
      shadowRendered: false,
      renderStart: start,
    };
  };
  // One frame: the scene steps, streams and renders — its steps in the
  // order frame-steps.ts gives and explains.
  const frame = frameOf<Frame>(beginFrame, {
    clock: ({ dt }) => {
      // (not over a gap the pace held: the HUD's readout, in the very
      // sheet that paces the loop, would read the pace)
      if (dt > 0 && !pace.heldBefore()) {
        fps = fps === 0 ? 1 / dt : fps * 0.9 + (1 / dt) * 0.1;
      }
    },
    move: ({ dt, frameDt, exporting }) => {
      // Modell owns the frame while it is on (and through its dolly
      // zooms); an export in progress holds the view still.
      if (!(modelRig.owns() || exporting)) {
        pose.step(dt);
      }
      if (!exporting) {
        modelRig.step(dt);
      }
      if (modelRig.owns()) {
        applyFog();
      }
      // on the lens's clock: a paced frame brings it back as soon as it
      // grows it in
      updateRegression(Math.min(frameDt, LENS_STEP_MAX_MS / 1000));
    },
    stream: (f) => {
      // What to stream, from where the cameras look now.
      f.view = activeCamera();
      f.view.updateMatrixWorld();
      syncStreamCamera();
      stream.tiles.update();
      // what the update brought into view or took out, before this frame
      // draws it (the shadow map, the lamp pool, the styles' gathering)
      streamChange.flush();
    },
    follow: ({ dt, elapsed, exporting, poseTick }) => {
      // (Modell's parallel camera draws a model, not the walker's view)
      loadVeil.step(dt, { exporting, model: modelRig.owns() });
      // Advance every tile's water ripple and glitter (its sky tint is the
      // fog colour's node, in lockstep with the sun by construction).
      setWaterTime(pocPhase(elapsed));
      lastEquivalent = followView(pocPhase(elapsed), poseTick) ?? 600;
      updateCuts();
    },
    view: ({ elapsed, view }) => {
      capture.aim();
      // What the post passes and the scene's materials know of the camera
      // drawing this frame.
      lens.update(view, lastEquivalent);
      setViewDirection(view);
      // The fountains' jets and water shimmer (one shared uniform).
      setFountainTime(pocPhase(elapsed));
      // The features that hook the frame (the data layers' light, the
      // timetable trams), once they are here.
      frameHook.emit(pocPhase(elapsed), performance.now());
    },
    tick: (f) => {
      const { elapsed, poseTick } = f;
      stepMarks(f);
      if (poseTick) {
        tickDue = elapsed + 0.1;
        prepareBvhNear();
        groundReach?.tick();
        if (modelRig.owns()) {
          tickModel();
        } else {
          tickModelOff();
          opts.onPose?.(pose.getPose());
        }
      }
      tickFocus(poseTick);
      if (poseTick) {
        const moving = viewMoving() || walkMovedNow;
        standIns.tick(moving);
        sightWatch.tick(moving);
      }
      // FPS at ~2 Hz on its own channel — must NOT churn the heavier stats
      // emit (a whole-scene walk; it also hands the HUD the footprints).
      if (timer.getElapsed() >= fpsDue) {
        fpsDue = timer.getElapsed() + 0.5;
        opts.onFps?.(fps);
      }
    },
    overlay: ({ exporting, view }) => {
      // the plate's placing (its rays, a few times a second) is CPU work
      // before the render, not render time
      nameplate.setNight(sceneNight.value);
      // the canvas's CSS size as the renderer was last sized (no layout
      // read in the frame), and only while a plate is asked
      nameplate.update(
        view,
        () => {
          const css = renderer.getSize(plateSize);
          return { width: css.x || 1, height: css.y || 1 };
        },
        exporting
      );
    },
    render: (f) => {
      // Read the flag BEFORE the render: three clears it once the map is
      // drawn.
      f.shadowRendered = sunRig.shadowPending();
      // The counters cover this frame's passes only (autoReset is off: the
      // loop's own reset also ran on held frames, which read back as zero).
      renderer.info.reset();
      f.renderStart = streamTimings.now();
      meter.rendering(f.renderStart);
      // the lens's fade and focus on the clock up to `LENS_STEP_MAX_MS`,
      // not the capped step: a paced frame (Hörmodus, 2 fps) grows it in
      // within a few frames, and a stall as the stream lands still does
      // not pop it (the motion blur on the step the camera moved by, `dt`)
      framedBuilds.draw(() =>
        postStack.render(
          Math.min(f.frameDt * 1000, LENS_STEP_MAX_MS),
          f.dt * 1000
        )
      );
    },
    after: ({ time, start, renderStart, exporting, view, shadowRendered }) => {
      const renderEnd = streamTimings.now();
      capture.take();
      frames += 1;
      meter.drawn({
        time,
        cpuStart: start,
        renderStart,
        renderEnd,
        // (as the meter asks now, the capture's last tile taken: the
        // resolution follows the frame rate again from this frame on)
        exporting: capture.exporting(),
        still: sceneStill,
      });
      noteStill(time, view, exporting);
      tickPocFrame(shadowRendered);
      timeBootFrame(start, shadowRendered);
      shadowFrameSeen?.(shadowRendered);
    },
  });
  // (It resolves once the loop is installed: nothing to wait for.) The
  // whole frame is guarded, not the render alone: three asks for the next
  // frame before it runs this one, so a throw out of the pose, the stream
  // or an overlay would come again every frame — into the trail's storage
  // and the reports' count, behind a frozen picture — and never reach
  // onFrameFailed, which stops the loop and decides the reload.
  // The dressings' slices keep to their share of each of the loop's
  // frames and wait for the next one (build-steps.ts `setFrameWait`).
  const frameTicks = createFrameWaiter();
  setFrameWait(frameTicks.wait);
  cleanups.push(() => {
    setFrameWait(null);
    frameTicks.tick();
  });
  void renderer.setAnimationLoop((time) => {
    // (whatever the tick does, the builds count it: a held frame costs
    // nothing and leaves them its room)
    const tickStart = performance.now();
    queueMicrotask(() => frameTicks.tick(performance.now() - tickStart));
    // Paused by the e2e specs around HUD-only steps (poc-debug.ts); on resume
    // the clamp in the frame keeps the skipped time from jumping the scene.
    if (pocFramesHeld()) {
      meter.held();
      return;
    }
    // Held back while the scene stands still, and while the phone's
    // sidebar covers it to what is asked of it (lib/city/frame-pace.ts);
    // the same clamp covers the gap.
    if (!pace.draws(time)) {
      return;
    }
    try {
      frame(time);
    } catch (error) {
      onFrameFailed(error);
    }
  });
  cleanups.push(() => {
    void renderer.setAnimationLoop(null);
  });
  // The crash trail's heartbeat: what a killed page was doing last.
  const { trail } = opts;
  if (trail) {
    // The rate is counted between beats: the loop's own `fps` is smoothed
    // over a clamped frame time (≥ 20 fps by construction), which hid a
    // phone's real 7 fps.
    let beatFrames = 0;
    let beatAt = performance.now();
    const beatSize = new Vector2();
    const beat = setInterval(() => {
      const heap = (
        performance as Performance & {
          memory?: { usedJSHeapSize: number };
        }
      ).memory;
      const now = performance.now();
      const rate = ((frames - beatFrames) * 1000) / Math.max(now - beatAt, 1);
      beatFrames = frames;
      beatAt = now;
      const timing = meter.timing.take();
      const drawn = renderer.getDrawingBufferSize(beatSize);
      trail.beat({
        frames,
        fps: rate,
        // a rate the pace held down is not the device's
        paced: pace.takePaced() ? true : undefined,
        gpuMB: gpuBytes() / 1_048_576,
        rasterMB: trackedTextureBytes() / 1_048_576,
        heldMB: renderer.info.memory.total / 1_048_576,
        held: heldByKind(renderer.info.memory),
        calls: renderer.info.render.drawCalls,
        triangles: renderer.info.render.triangles,
        heapMB: heap ? heap.usedJSHeapSize / 1_048_576 : undefined,
        cpuMB: cpuCount.get(cityBvhs()) / 1_048_576,
        cities: stream.visibleCities().length,
        dressings: stream.dressings.size,
        ...streamByKind(stream),
        online: pageView.onLine,
        style: lastStyle,
        mode: pose.getMode(),
        heightM: camera.position.y - groundUnderCamera(),
        stopped: lifecycle.stopped,
        cpuMs: timing?.cpuMs,
        cpuMaxMs: timing?.cpuMaxMs,
        renderMs: timing?.renderMs,
        timedFrames: timing?.frames,
        gpuMs: timing?.gpuMs,
        peakHz: timing?.peakHz,
        drawMP: (drawn.x * drawn.y) / 1e6,
      });
    }, TRAIL_BEAT_MS);
    cleanups.push(() => clearInterval(beat));
  }
  // --- the resume guard -------------------------------------------------
  // Hidden, a phone's page lets go of every tile not in use; shown again,
  // it gets its cache back and probes the GPU before the next frame draws
  // (page-lifecycle.ts). The time away is the wall clock's: iOS stops
  // `performance.now()` while the device sleeps. It is the page's, stamped
  // on its event: a worker's message after a sleep lands late.
  const onVisibility = (event: PageEvent) => {
    const wall = event.wall ?? Date.now();
    runLifecycle(
      pageView.hidden
        ? { kind: "hidden", wall, phone: budget.tier === "mobile" }
        : {
            kind: "shown",
            wall,
            now: performance.now(),
            gpuFailure: () => probeGpu(renderer),
          }
    );
  };
  pageView.addEventListener("visibilitychange", onVisibility);
  cleanups.push(() =>
    pageView.removeEventListener("visibilitychange", onVisibility)
  );

  // The load after the first frame (lib/city/boot-phases.ts): declared
  // before the first await, since tile events call checkLoaded from then on.
  const boot = createBootPhases();
  // --- the first frame: the spawn tile's buildings and terrain ------------
  // Landed = shown by the renderer, not merely dressed: a dressed tile can
  // still be waiting on its compile, and the spawn teleport below needs
  // ground that is really there.
  // A recovered page's camera may look away from the tile it stands on:
  // once the renderer is idle without that tile, any tile it shows will do.
  const startsOn = (tile: string) =>
    tile === spawn.id || (startsElsewhere && tilesIdle);
  const spawnLanded = () => ({
    city: stream.visibleCities().some((c) => startsOn(c.tile)),
    terrain: stream.visibleTerrains().some((t) => startsOn(t.tile)),
  });
  streamTimings.since("boot:setup", setupStarted);
  const waitStarted = streamTimings.now();
  await new Promise<void>((resolve, reject) => {
    const poll = () => {
      if (disposed || opts.signal?.aborted) {
        reject(new DOMException("CityWalk startup aborted", "AbortError"));
        return;
      }
      if (bootFailure) {
        reject(bootFailure);
        return;
      }
      const landed = spawnLanded();
      stage("buildings", landed.city ? 1 : 0.5);
      stage("terrain", landed.terrain ? 1 : 0);
      if (landed.city && landed.terrain) {
        resolve();
      } else {
        setTimeout(poll, 50);
      }
    };
    poll();
  });
  streamTimings.since("boot:spawn-wait", waitStarted);
  firstFrameShown = true;
  bootTile = null;
  // (the line was the spawn tile's until here)
  bootLine.end();
  setStreamDownloads(stream.tiles, budget.tier, false);
  // what the stream did not take, it will not: the boot is over
  ahead.release();
  lifecycle.dispatch({ kind: "firstFrame" });
  onChange();
  flushStats();
  // Tiles compile themselves before they show; this covers the rest of the
  // scene (sky, sun rig, lamp light pool), under the overlay instead of in
  // the first visible frame. Bounded like a tile's compile: it resolves
  // only once every compile in flight has (compile-lanes.ts), neighbours'
  // included, and a frame skips what is not ready rather than stall.
  await streamTimings.timed(
    "boot:scene-compile",
    async () =>
      await withinCompileWait(
        postStack.compile(scene).catch(() => {
          // a frame skips what is not ready rather than stall
        })
      )
  );
  // On the spawn vantage (or where a recovered page stood) now that its
  // ground exists (the pose was placed before any terrain had landed,
  // over the fallback floor). Its buildings' BVH is built here, as the
  // placing's rays reach them (ADR 0032: never inside a building) — after
  // the tile's ground has landed, not inside the parse that landed them.
  ensureAlive();
  bvhOnDemand = true;
  streamTimings.timedSync("boot:place", () => placeStart());
  streamTimings.markOnce("boot:placed");
  // The light stage ends once a frame at the start pose has drawn its
  // shadow map (or found none to draw): the shadow pass's pipelines build
  // inside that frame, synchronously, and before they did so with the bar
  // already at 52 % and the veil's timer held up behind them — a load that
  // looked frozen. Bounded like a compile: a stalled frame never holds the
  // boot.
  await streamTimings.timed(
    "boot:light-wait",
    async () => await withinCompileWait(firstShadowFrame())
  );
  ensureAlive();
  // The sun rig, the shadow map and the clay materials are up: this is the
  // first renderable frame, and the point the HUD hands over to the pill.
  stage("light", 1);
  streamTimings.markOnce("boot:light-done");
  postStack.startEffects();
  shownLook.start(async (style, run) => {
    opts.trail?.note("style building", style);
    await postStack.prepareStyle(style, run);
  });

  // --- everything after the first frame -------------------------------------
  // The rest of the site keeps streaming (the renderer decides what, from
  // the cameras); the dressing waits for the gate. "Loaded" is the first
  // moment after the gate at which nothing is loading and nothing waits to
  // be dressed.

  // The outline's programs compile once the scene has loaded and its thread
  // is idle, so the first question builds nothing. A picture style's are
  // built when it is chosen (style-switch.ts).
  const warmOutline = () => {
    if (!disposed) {
      void postStack.warmOutline().then(() => opts.trail?.note("outline warm"));
    }
  };

  /** "Loaded" on the trace: the time since the veil dropped, and the
   *  summary printed now and 20 s on (`?trace=1`). */
  function traceLoaded(): void {
    const veil = streamTimings.markedAt("boot:veil-drop");
    if (
      veil !== undefined &&
      streamTimings.markedAt("boot:loaded") === undefined
    ) {
      streamTimings.since("boot:veil-to-loaded", veil);
    }
    streamTimings.markOnce("boot:loaded");
    if (!traceRequested(pageView.search)) {
      return;
    }
    printTrace("loaded");
    const later = setTimeout(() => printTrace("loaded + 20 s"), 20_000);
    cleanups.push(() => clearTimeout(later));
  }

  // The two stages after the first frame measure what the cameras see:
  // the tile renderer's own load progress, and the details (vegetation,
  // lamps, rails) built per fine tile against those still queued.
  // Both only ever move forward, and both end when everything in view is in.
  function checkLoaded(): void {
    const step = boot.update({
      siteTiles: extras.tiles.length,
      tilesIdle,
      loadProgress: stream.tiles.loadProgress,
      dressingsBuilt: stream.dressings.size,
      dressingsQueued: stream.pendingDressings(),
      // Tried, not necessarily built: a dressing that failed, or whose tile
      // left before its turn, must not hold the scene short of "loaded".
      spawnDressingTried: stream.dressingSettled(spawn.id),
      // With the renderer idle, a fine level not loaded is one it does not
      // want: tiles-load-end fires only at the end of an update() whose
      // traversal requested nothing new (TilesRendererBase.update), so there
      // is no idle gap between the coarse level landing and the fine one
      // being asked for.
      spawnFineLoaded: [...stream.terrains].some(
        (t) => t.level === 0 && t.tile === spawn.id
      ),
    });
    for (const { id, fraction, skipped } of step.stages) {
      stage(id, fraction, skipped);
    }
    if (step.loaded) {
      sceneSettled = true;
      loadVeil.bootLoaded();
      flushStats();
      opts.trail?.note("loaded");
      worldPartial = false;
      applyFog();
      opts.onLoaded?.();
      whenIdle(warmOutline, 4000);
      traceLoaded();
    }
    if (step.busy !== undefined) {
      sceneSettled = !step.busy;
      opts.onBusy?.(step.busy);
    }
  }

  /**
   * Lets the dressing through, held until the HUD says so: the canopy build
   * (tens of thousands of instances, one synchronous pass) and the terrain
   * BVHs each stall the main thread for a dozen frames, and the handover is
   * where the city appears and the player takes over. `startStreaming` is
   * idempotent; the HUD calls it once the veil is gone (city-walk.tsx).
   */
  const startStreaming = (): void => {
    if (disposed || !boot.startStreaming()) {
      return;
    }
    stage("details", 0);
    // Marks the trail: a page that dies from here on dies building the
    // dressing, not in the frames before it.
    opts.trail?.note("dressing gate");
    openGate?.();
    checkLoaded();
  };

  /** Marks the app gone, once: false when it already was. */
  const leave = (): boolean => {
    if (disposed) {
      return false;
    }
    disposed = true;
    lifecycle.dispatch({ kind: "dispose" });
    return true;
  };

  const flyToViewpoint: SceneApp["flyToViewpoint"] = (view, glide) => {
    wakeStill();
    // the rig's own phase: the view mode can lag it (a snapshot's
    // perspective settles to walk while Modell stays)
    if (modelRig.staying()) {
      modelRig.centreOn(vantageTarget(view));
      glide?.onProgress?.(1);
      return 0;
    }
    // Modell still animating out: land it at once, then glide from there
    if (modelRig.owns()) {
      modelRig.exitNow();
    }
    return pose.flyToViewpoint(view, glide);
  };
  const frameView: SceneApp["frameView"] = (places, from, sun, shot) =>
    frameTargets(places, {
      facing: facingOf(places),
      aspect: camera.aspect,
      shot,
      eye: cameraEye(),
      free: freeRect(covers),
      from,
      sun,
      sightHit,
      groundAt: siteHeightAt,
    });
  // The open card's views of its thing (inquiry-card.tsx): framed like an
  // answer's places, from the side the visitor sees it from now.
  const viewPick: SceneApp["viewPick"] = (how) => {
    const { active } = probe.picks();
    const shown = placeOf(probe.subjects()[active] ?? null);
    if (!shown || modelRig.owns()) {
      return;
    }
    wakeStill();
    const { x, z, foot, h } = shown.box;
    if (how === "front") {
      const body = pickBody(active);
      pose.standBefore(
        {
          x,
          z,
          height: h,
          wallAt: wallsRound(shown.positions, x, z),
          square: body ? squareHeadings(body.u)[0] * DEG2RAD : undefined,
        },
        (view) => aimInto(view, freeRect(covers), camera.aspect)
      );
      return;
    }
    const here = viewPose();
    const framed = frameView(
      [shown.target],
      { x: here.epsgX, y: here.epsgY },
      null,
      how === "above" ? "oben" : undefined
    );
    flyToViewpoint(framed.view, {
      ground: framed.ground,
      ...(how === "round" && { circle: { x, y: foot + h / 2, z } }),
    });
  };
  /** A spot asked for: Modell centres on it, the perspective goes. */
  const toSpot = (x: number, y: number, perspective: () => void) => {
    wakeStill();
    if (modelRig.owns()) {
      modelRig.centreOn(groundPoint(x, y));
    } else {
      perspective();
    }
  };
  // Every call that moves the camera or relights the scene wakes a resting
  // one for the next frame, not its next slow one (the still pace, the
  // Hörmodus's two frames a second): the move starts at once and its first
  // time step is not lost to the loop's clamp.
  return {
    setSun: (date, preview) => {
      wakeStill();
      return setSun(date, preview);
    },
    clearInquiry,
    viewPick,
    demolishPick,
    selectCandidate,
    selectPick,
    removePick,
    pickTargets,
    pickPlaces,
    setAddingPicks: (on) => {
      addingPicks = on;
      report();
    },
    previewCandidate: probe.preview,
    demolishAtCrosshair,
    design: {
      applyPlacementFile: (text) =>
        design?.applyPlacementFile(text) ?? "Keine Szene.",
      load: async (files, kept) => (await design?.load(files, kept)) ?? null,
      placeHere: () => design?.placeHere(),
      placementText: () => design?.placementText() ?? null,
      remove: () => design?.remove(),
      setFileColours: async (on) => {
        await design?.setFileColours(on);
      },
      setOnGround: () => design?.setOnGround(),
      setPlacement: (patch) => design?.setPlacement(patch),
      moveBy: (east, north) => design?.moveBy(east, north),
      setReplaceExisting: (on) => design?.setReplaceExisting(on),
      setScale: (scale) => design?.setScale(scale),
      status: () => design?.status() ?? null,
      standpoint: cameraEye,
      sightLines: (places, from = cameraEye()) =>
        designSight.lines(places, from),
      measure: designStudy.measure,
      stopMeasuring: designStudy.stop,
      watchSight: sightWatch.setPlaces,
      visit: () => {
        const status = design?.status();
        if (status) {
          const from = {
            aspect: camera.aspect,
            headingDeg: pose.getCameraState().headingDeg,
          };
          flyToViewpoint(designOverlook(status.placement, status.size, from));
        }
      },
      setFamily: (names) => {
        design?.setFamily(names);
        sightWatch.forget();
      },
      prepare: async (files) => {
        const read = (await design?.prepare(files)) ?? null;
        // (one more for the sight lines to see past)
        sightWatch.invalidate();
        return read;
      },
      show: async (name) => (await design?.show(name)) ?? false,
      setShown: (on) => design?.setShown(on),
    },
    // (an inquiry the HUD asks for marks the scene: draw it now)
    inquireAt: (ndc) => {
      wakeStill();
      return inquireAt(ndc);
    },
    nameplateShown: () => nameplate.shown(),
    resize,
    setStandInPlaces: standIns.setPlaces,
    setCovers: (boxes) => {
      covers = boxes;
      standIns.invalidate();
    },
    veilDropped: () => {
      // how late the veil's timer fired after the light stage: what a
      // busy page shows as a load frozen at 52 % (stream-timing.ts)
      streamTimings.markOnce("boot:veil-drop");
      const light = streamTimings.markedAt("boot:light-done");
      if (light !== undefined) {
        streamTimings.since("boot:light-to-veil", light);
      }
    },
    wake: wakeStill,
    setCovered: (covered) => {
      pace.setCovered(covered);
      wakeStill();
    },
    setListening: (listening) => {
      pace.setListening(listening);
      wakeStill();
    },
    // input wakes a still scene for the very next frame (the pose steps
    // only in drawn frames): scene-server wakes it before every call
    touch,
    keys,
    releaseGpu: async () => await releaseGpu(renderer),
    flyTo: (position, lookAt) => {
      wakeStill();
      modelRig.exitNow();
      pose.flyTo(position, lookAt);
    },
    // In Modell a place is where the picture is centred (plan 055).
    flyToViewpoint,
    captureViewpoint: pose.captureViewpoint,
    frameView,
    inPicture: (places) => {
      const free = freeRect(covers);
      return (
        places.length > 0 &&
        places.every((p) => {
          const foot = p.z ?? siteHeightAt(p.x, p.y) ?? 0;
          const mid = { x: p.x, y: p.y, z: foot + (p.h ?? 12) * 0.6 };
          const hit = sightHit(eyeFor(mid), mid);
          const own = Math.max(p.r ?? 8, 2) * 1.2 + 3;
          return (
            pointInPicture(p.x, p.y, mid.z, free) &&
            (!hit || Math.hypot(hit.x - p.x, hit.y - p.y) <= own)
          );
        })
      );
    },
    layerStage: (key) => {
      const stages = layerStages(key);
      const here = viewPose();
      const best = bestStage(stages, { x: here.epsgX, y: here.epsgY });
      if (!best) {
        return null;
      }
      const free = freeRect(covers);
      const seen = viewMoving() || stages.some((s) => stageInPicture(s, free));
      return { name: best.name, seen, x: best.x, y: best.y };
    },
    streetViewOf: (place, from) =>
      aimInto(
        streetView(place, from ?? place, siteHeightAt),
        freeRect(covers),
        camera.aspect
      ),
    placeAt: (view) =>
      toSpot(view.epsg.x, view.epsg.y, () => pose.placeAt(view)),
    teleportTo: (x, y) => toSpot(x, y, () => pose.teleportTo(x, y)),
    glideToSpot: (x, y) => toSpot(x, y, () => pose.glideToSpot(x, y)),
    getGlideTarget: pose.getGlideTarget,
    focusNdc: modelRig.focusNdc,
    viewMoving,
    streamBusy: () => !sceneSettled || shownLook.pending(),
    shadowBusy: sunRig.shadowBusy,
    stopGlide: pose.cancelGlide,
    getPose: viewPose,
    // In Modell: the perspective pose it would leave to (what a reader
    // without Modell shows), and the parallel view itself.
    getCameraState: () => {
      const model = modelRig.state();
      const perspective = model ? modelRig.perspectiveState() : null;
      if (!(model && perspective)) {
        return pose.getCameraState();
      }
      const epsg = worldToEpsg(perspective.pos.x, perspective.pos.z, offset);
      return { ...perspective, epsg: { x: epsg.x, y: epsg.y }, model };
    },
    applyCameraState: (state) => {
      wakeStill();
      const { model, ...perspective } = state;
      if (!model) {
        modelRig.exitNow();
      }
      // a Modell state's perspective settles walk or fly, which is not the
      // mode shown: unheard, so the HUD and Modell's programs stay put
      quietPose = model !== undefined && modelRig.staying();
      try {
        pose.applyCameraState(perspective);
      } finally {
        quietPose = false;
      }
      if (model) {
        modelRig.applyState(model);
      }
    },
    getRenderInfo: () => ({
      calls: renderer.info.render.drawCalls,
      passes: renderer.info.render.frameCalls,
      triangles: renderer.info.render.triangles,
      framedBuilds: { ...framedBuilds.counts },
      compilesQueued: compilesQueued(renderer),
      // counted now: a debug read, on demand
      gpuBytes: gpuBytesWith(estimateGeometryBytes(scene)),
      memory: { ...renderer.info.memory },
    }),
    getPipelineBudget: async (query) =>
      await pipelineBudget(renderer, postStack, scene, activeCamera(), query),
    getGpuDebug: () => {
      // (the sets are public in 3DTilesRendererJS's code, not its types)
      const cache = stream.tiles.lruCache as typeof stream.tiles.lruCache & {
        itemSet: Map<{ content?: { uri?: string } }, unknown>;
        usedSet: Set<unknown>;
        loadedSet: Set<unknown>;
      };
      const bytesOf = (item: object) => cache.resourceTracker.getBytes(item);
      const cpu = cpuBytesOf(stream);
      return {
        ...sceneBuffers(scene),
        held: { ...renderer.info.memory },
        cpuMB: Object.fromEntries(
          Object.entries(cpu).map(([kind, bytes]) => [
            kind,
            Math.round(bytes / 104_857.6) / 10,
          ])
        ) as Record<keyof CpuBytes, number>,
        anchors: postStack.anchorCount(),
        tier: budget.tier,
        tileCache: {
          bytes: cache.cachedBytes,
          byLabel: cache.resourceTracker.getBytesByLabel(),
          maxBytes: cache.maxBytesSize,
          items: cache.itemSet.size,
          used: cache.usedSet.size,
          loaded: cache.loadedSet.size,
          sizes: [...cache.itemSet.keys()].map(
            (item) =>
              `${Math.round(bytesOf(item) / 1_048_576)}${cache.isUsed(item) ? "u" : ""}`
          ),
          tiles: [...cache.itemSet.keys()].map((item) => ({
            uri: item.content?.uri ?? "",
            bytes: bytesOf(item),
            loaded: cache.loadedSet.has(item),
          })),
        },
      };
    },
    getFocusDebug: () => ({
      ...postStack.getFocusInfo(),
      hitDist: focus.last()?.dist ?? null,
      hitName: focus.last()?.name ?? null,
    }),
    setMovementMode: (mode) =>
      modelRig.owns() ? modelRig.leave(mode) : pose.setMovementMode(mode),
    setViewMode: (mode) => {
      if (mode === "model") {
        modelRig.enter();
      } else if (modelRig.owns()) {
        modelRig.leave(mode);
      } else {
        pose.setMovementMode(mode);
      }
    },
    getViewMode: () => viewMode,
    setCutOut,
    captureImage: capture.request,
    toggleModel: keys.toggleModel,
    setModelPreset: (preset) =>
      modelRig.owns() ? modelRig.setPreset(preset) : modelRig.enter(preset),
    setModelScale: modelRig.setScale,
    zoomModelAt: (ndcX, ndcY, zoomIn) => {
      if (modelRig.owns()) {
        modelRig.zoomAt(
          { x: ndcX, y: ndcY },
          zoomIn ? MODEL_KEY_ZOOM : 1 / MODEL_KEY_ZOOM
        );
      }
    },
    turnModel: modelRig.turnBy,
    turnModelTo: modelRig.turnTo,
    setModelTilt: modelRig.setTilt,
    setModelShear: modelRig.setShear,
    getModelHud: modelHud,
    setFollowAim: (followAim) => {
      wakeStill();
      pose.setFollowAim(followAim);
    },
    setFollowPosition: (epsg) => {
      wakeStill();
      pose.setFollowPosition(epsg);
    },
    setMoveInput: pose.setMoveInput,
    setClimbInput: pose.setClimbInput,
    zoomStep: gestures.zoomStep,
    turnNorth: gestures.keys.north,
    goBack: gestures.keys.back,
    startStreaming,
    getFootprints: currentFootprints,
    ...siteInfo,
    offset,
    dispose: async () => {
      if (leave()) {
        // Same list, same order as a failed boot unwinds: animation loop ->
        // resize observer -> listeners -> touch -> post stack -> stream ->
        // lights -> sun rig.
        await teardown(cleanups, scene, renderer).catch(reportTeardown);
      }
    },
    disposeForReload: async () => {
      if (!leave()) {
        return;
      }
      const started = performance.now();
      let gone = false;
      const lost = deviceGone(renderer).then(() => {
        gone = true;
        return null;
      });
      const released = teardownWhole(cleanups, scene, renderer, (left) =>
        opts.trail?.note(
          "teardown",
          `${left.geometries} geometries, ${left.textures} textures left, ${Math.round(left.total / 1_048_576)} MB`
        )
      );
      await Promise.race([
        Promise.all([released, lost]),
        new Promise<void>((resolve) => {
          setTimeout(resolve, TEARDOWN_WAIT_MS);
        }),
      ]);
      opts.trail?.note(
        "teardown done",
        `${Math.round(performance.now() - started)} ms, device ${gone ? "gone" : "not confirmed"}`
      );
    },
  };
}
