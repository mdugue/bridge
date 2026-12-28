"use client";

import { ARRIVAL_PARAM, arrivalOf, placementOf } from "@/lib/city/geolocation";
import { EYE_HEIGHT } from "@/lib/city/pose";
import type { Site, ViewpointGeometry } from "@/lib/city/site";
import {
  BoxIcon,
  LocateFixedIcon,
  MessageCircleQuestionIcon,
  SearchIcon,
  NavigationIcon,
  PlaneIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import dynamic from "next/dynamic";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { useCoarsePointer } from "./use-coarse-pointer";
import { loadPercent, loadStageStates } from "@/lib/city/load-stages";
import { dataLayersOf, siteDataLayers } from "@/lib/city/data-layers";
import { LOOK_DEFAULTS } from "@/lib/city/look-controls";
import { createLookState } from "@/lib/city/look-state";
import type { CameraState } from "@/lib/city/pose";
import type { RenderStyle } from "@/lib/city/render-style";
import { stopCamera, stopDate, stopView } from "@/lib/city/walks";
import type { Walk } from "@/lib/city/walks";
import {
  decodeLook,
  encodeSnapshot,
  parseSnapshot,
  snapshotFromSearch,
  snapshotHref,
  snapshotInstant,
} from "@/lib/city/snapshot";
import type { Snapshot } from "@/lib/city/snapshot";
import { arrivalOf as recoveryArrival } from "@/lib/city/gpu-recovery";
import { lossSeenByPage, restoresLook } from "@/lib/city/gpu-safety";
import { AltitudeStick } from "./altitude-stick";
import { BootError } from "./boot-error";
import { flyIntoLine } from "./prompt-flight";
import { ControlHintBar } from "./control-hints";
import { CrashReport } from "./crash-report";
import { startCrashReports } from "./crash-reports";
import { startCrashTrail } from "./crash-trail";
import type { CrashTrail } from "./crash-trail";
import { GpuFailureCard } from "./gpu-failure-card";
import { pageRecovery } from "./gpu-recovery";
import { raiseSafety, resetSafety } from "./gpu-safety";
import { VEIL_HOLD_MS } from "./handover";
import { createScenePace, settle, startScene } from "./scene-client";
import type { CityWalkHandle } from "./scene-client";
import { LoadScreen } from "./load-screen";
import { HudToolbar } from "./hud-toolbar";
import type { HudTool } from "./hud-toolbar";
import type { ExportContext } from "./image-export";
import { InquiryCard } from "./inquiry-card";
import { PickTools } from "./pick-tools";
import { InquiryStrip, InquiryTapRing } from "./inquiry-strip";
import { PickSwipe } from "./pick-swipe-area";
import { useLiveMode } from "./live-mode";
import { LocateMessage, useHudMessage, useLocateMe } from "./locate-button";
import type { Say } from "./locate-button";
import { ModelInstruments } from "./model-instruments";
import type { ViewMode } from "./model-rig";
import { updatePocDebug } from "./poc-debug";
import type { SceneBudget } from "./scene-profile";
import { overlook, spawnViewpoint } from "@/lib/city/site";
import {
  BikeCountList,
  TrafficHourLine,
  TramStatusLine,
} from "./data-layers-panel";
import { SceneSidebar } from "./scene-sidebar";
import { WalkCard } from "./walk-player";
import { useAskScene } from "./ask-scene";
import type { AskPlace, AskScene } from "./ask-scene-tools";
import { stepped } from "@/lib/city/pick-swipe";
import { SidebarPace } from "./sidebar-pace";
import { setShownPlaces } from "./shown-places";
import { StandIns } from "./stand-ins";
import type { PromptedPlace } from "./stand-ins";
import { whenVisible } from "./page-visible";
import {
  afterTask,
  createSceneStatus,
  detailShows,
  NO_PROGRESS,
  SceneStatusContext,
  sceneReports,
  useSceneStatus,
  useSlice,
} from "./scene-status";
import type { AskedInquiry, AskOver } from "./scene-status";
import type { SceneTabId } from "./scene-tabs";
import { StreamPill } from "./stream-pill";
import { readStoredStyle, rememberStyle } from "./style-memory";
import { INITIAL_MINUTES, summerDay, useSceneTime } from "./scene-time";
import { useSite } from "./site-context";
import { VirtualJoystick } from "./virtual-joystick";
import { missingPrerequisite } from "./gpu-support";
import { useLatch, useOnce } from "./use-once";
import { TEARDOWN_WAIT_MS } from "./scene-protocol";
import { CardAsk } from "./card-ask";
import type { CardAnswer, CardNarration, CardQuestion } from "./card-ask";
import { askSelection, sameSelection } from "@/lib/city/ask-selection";
import type { AskSelection } from "@/lib/city/ask-selection";

/**
 * The off-site dialog: a chunk of its own (it brings the dialog), loaded
 * when a fix first lands off the tiles.
 */
const LocateOffsiteDialog = dynamic(
  async () => {
    const { LocateOffsiteDialog: dialog } =
      await import("./locate-offsite-dialog");
    return dialog;
  },
  { ssr: false }
);

/**
 * *Frag die Stadt* (ADR 0056): the chat client, its tool schemas and the
 * card are a chunk of their own, loaded on the first open. (The import
 * stays written out inside dynamic(): Next matches the call to its chunk
 * by it.)
 */
const AskCity = dynamic(async () => await import("./ask-city"), { ssr: false });
// the Stadtansicht (city-view-host.tsx): its chunk comes with the bridge,
// once the chat opens or the browser offers WebMCP
const CityViewHost = dynamic(
  async () => {
    const { CityViewHost: host } = await import("./city-view-host");
    return host;
  },
  { ssr: false }
);
const CityPalette = dynamic(async () => await import("./city-palette"), {
  ssr: false,
});

/** Flies to one place as an answer's are framed: the card's chunk. */
async function showOne(
  scene: AskScene,
  place: AskPlace,
  quiet = false,
  pick = true
): Promise<void> {
  const { showPlaces } = await import("./ask-scene-tools");
  await showPlaces(scene, { ziele: [place] }, undefined, quiet, pick);
}

/** Whether the bridge and the Stadtansicht are there: from the chat's
 *  first opening, or at once where the browser offers WebMCP; they stay. */
function useBridged(asking: boolean, site: string): boolean {
  const [bridged, setBridged] = useState(false);
  if (asking && !bridged) {
    setBridged(true);
  }
  useEffect(() => {
    const offer = async () => {
      if (await offerWebMcp(site)) {
        setBridged(true);
      }
    };
    void offer();
  }, [site]);
  return bridged;
}

/** A browser that offers WebMCP gets the page's tools from the start
 *  (agent-bridge.ts); elsewhere the bridge comes with the chat. */
async function offerWebMcp(site: string): Promise<boolean> {
  if (!("modelContext" in document)) {
    return false;
  }
  const { pageBridge } = await import("./agent-bridge");
  pageBridge(site);
  return true;
}

/**
 * The selection's stack of cards: a chunk of its own, loaded with the
 * first pick (it brings `motion`); the Detailansicht stands alone until
 * it is there.
 */
const PickStack = lazy(async () => {
  const { PickStack: stack } = await import("./pick-stack");
  return { default: stack };
});

/** A walk's glides take this much longer than a jump to a place: the
 *  stop's story starts on the way. */
const WALK_PACE = 2.2;
/** The visitor's day, read when a walk's stop is shown (not in a render). */
const today = () => new Date();

interface Props {
  /** The render budget the page was opened with (see scene-profile.ts) */
  budget: SceneBudget;
  /**
   * The data manifest could not be read (city-walk-client.tsx): the boot
   * error says why and tries again.
   */
  manifestError?: { message: string; retry: () => void };
  /**
   * the tileset the scene streams (lib/city/tileset.ts); null while the
   * data manifest that names it is still on its way — the HUD is up
   * already, the scene waits for it
   */
  tilesetUrl: string | null;
}

/**
 * Where the scene starts when a place was picked before it was up: a
 * vantage (a place, a spot on the map) or a snapshot's camera, and what to
 * call it on the loading screen. Null: the spawn.
 */
interface StartPick {
  camera?: CameraState;
  label: string;
  view?: ViewpointGeometry;
}

/**
 * Two phases, one handover. `loading` is the full-bleed Laden screen; `running`
 * is the live scene with the streaming pill. Nothing animates between them —
 * the loading screen is frosted glass that the city arrives behind and that is
 * then removed in a single frame. See handover.ts.
 */
type Status =
  | { phase: "error"; message: string }
  | { phase: "loading" }
  | { phase: "running" };

/**
 * What stopped the boot, for its card: the scene's own failure (tried
 * again by a reload — not without a GPU, where that cannot help), or the
 * data manifest that never came (city-walk-client.tsx tries again). Null
 * while nothing has.
 */
function bootFailureOf(
  status: Status,
  supported: boolean,
  manifestError: Props["manifestError"]
): { message: string; onRetry?: () => void } | null {
  if (status.phase === "error") {
    return {
      message: status.message,
      onRetry: supported ? () => location.reload() : undefined,
    };
  }
  return manifestError
    ? { message: manifestError.message, onRetry: manifestError.retry }
    : null;
}

// Evaluated once in the browser (the component is loaded with ssr: false):
// a summer day of this year, not today; *Jetzt* sets today.
const INITIAL_DATE = summerDay(new Date());

/** A little air after the veil is gone before the heavy work resumes. */
const STREAM_SETTLE_MS = 250;

/** Whether the mouse is locked to the scene (immersive mode). iOS Safari
 *  has no Pointer Lock: its `pointerLockElement` is undefined, not null. */
function usePointerLocked(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      document.addEventListener("pointerlockchange", onChange);
      return () => document.removeEventListener("pointerlockchange", onChange);
    },
    () => document.pointerLockElement != null,
    () => false
  );
}

/** Floating button that opens the sidebar; hidden while it is open. */
const SettingsToggle = () => {
  const { toggleSidebar, open, isMobile, openMobile } = useSidebar();
  if (isMobile ? openMobile : open) {
    return null;
  }
  return (
    <Button
      aria-label="Szeneneinstellungen"
      className="absolute top-4 right-4 z-40 size-9 rounded-full border-0 bg-hud/85 text-hud-foreground shadow-lg backdrop-blur-lg hover:bg-hud/95"
      onClick={toggleSidebar}
      size="icon"
      variant="secondary"
    >
      <SlidersHorizontalIcon />
    </Button>
  );
};

/**
 * The tools the floating toolbar offers here: "take me to where I am"
 * wherever the browser can locate the player (locate-button.tsx), live mode
 * while a compass is reporting (live-mode.ts), on a touch screen walk/
 * fly, the F key's stand-in, and everywhere Modell (plan 055), the M key's.
 */
function sceneTools({
  asking,
  coarse,
  live,
  locate,
  mode,
  onAsk,
  onSearch,
  onToggleMode,
  onToggleModel,
}: {
  asking: boolean;
  coarse: boolean;
  live: ReturnType<typeof useLiveMode>;
  locate: ReturnType<typeof useLocateMe>;
  mode: ViewMode;
  onAsk: () => void;
  onSearch: () => void;
  onToggleMode: () => void;
  onToggleModel: () => void;
}): HudTool[] {
  const tools: HudTool[] = [];
  if (locate.available && mode !== "model") {
    tools.push({
      id: "locate",
      label: "Standort",
      icon: LocateFixedIcon,
      busy: locate.locating,
      onClick: locate.locate,
      title: "Zu meinem Standort springen, Blick in Telefonrichtung",
    });
  }
  if (live.available && mode !== "model") {
    tools.push({
      id: "live",
      label: "Live",
      icon: NavigationIcon,
      pressed: live.on,
      onClick: live.toggle,
      title:
        "Live: Blick und Position folgen dir und deinem Telefon — ziehen oder gehen beendet es",
    });
  }
  if (coarse) {
    tools.push({
      id: "fly",
      label: "Fliegen",
      icon: PlaneIcon,
      pressed: mode === "fly",
      onClick: onToggleMode,
      title: "Zwischen Gehen und Fliegen wechseln",
    });
  }
  tools.push(
    {
      id: "model",
      label: "Modell",
      icon: BoxIcon,
      pressed: mode === "model",
      onClick: onToggleModel,
      title:
        "Modell: die Stadt in Parallelprojektion — Isometrie, Lageplan, Ansicht (M)",
    },
    {
      id: "ask",
      label: "Fragen",
      icon: MessageCircleQuestionIcon,
      pressed: asking,
      onClick: onAsk,
      title:
        "Frag die Stadt: Fragen zur Stadt, mit deinem eigenen KI-Schlüssel",
    },
    {
      id: "search",
      label: "Suchen",
      icon: SearchIcon,
      onClick: onSearch,
      title: "Orte, Ansichten und Bildstile suchen, oder die Stadt fragen (⌘K)",
    }
  );
  return tools;
}

/**
 * The overlays that belong to the scene, not to the panel: the key hints, the
 * joystick and, opposite it, the toolbar (sceneTools) with — in fly mode —
 * the altitude stick above it. All of it
 * steps aside while a sheet covers the bottom (touch) and while
 * the sidebar is open — on a phone the sidebar is a sheet,
 * so a joystick left mounted underneath would be a dead control the player
 * can still see.
 */
const SceneOverlays = ({
  askOver,
  askRaised,
  coarse,
  live,
  locate,
  onAsk,
  onClimb,
  onMovementMode,
  onMove,
  onNorth,
  onSearch,
  onToggleModel,
  onTurn,
}: {
  /** a phone's question sheet stands above its bar (ask-sheet.tsx) */
  askRaised: boolean;
  askOver: AskOver;
  coarse: boolean;
  onSearch: () => void;
  live: ReturnType<typeof useLiveMode>;
  locate: ReturnType<typeof useLocateMe>;
  /** opens or closes Frag die Stadt */
  onAsk: () => void;
  onClimb: (v: number) => void;
  /** walk or fly (the touch toolbar's switch) */
  onMovementMode: (mode: "fly" | "walk") => void;
  onMove: (x: number, y: number) => void;
  onNorth: () => void;
  onToggleModel: () => void;
  onTurn: (deg: number) => void;
}) => {
  const { open, isMobile, openMobile } = useSidebar();
  const asking = askOver.open;
  const mode = useSceneStatus("mode");
  const inquiry = useSceneStatus("inquiry");
  const model = mode === "model";
  // (a sheet covers the bottom of the screen on touch: the inquiry's,
  // or the question's once it stands above its bar)
  const sheetUp =
    coarse && (detailShows(inquiry, askOver) || (asking && askRaised));
  if (sheetUp || (isMobile && openMobile)) {
    return null;
  }
  // over the question's bar on a phone
  const lift = coarse && asking;
  // On a desktop the open panel floats at the right: Modell's instruments
  // (bottom left) are its legend and stay; the walker's controls step
  // aside as before.
  if (!isMobile && open) {
    return model ? (
      <LiveModelInstruments
        className="absolute bottom-6 left-5"
        onNorth={onNorth}
        onTurn={onTurn}
      />
    ) : null;
  }
  const flying = mode === "fly";
  return (
    <>
      {/* keyed: Modell's bar is its own, dismissed on its own */}
      {/* the bar's place is the question's while Frag die Stadt is open */}
      {!asking && (
        <ControlHintBar
          coarse={coarse}
          key={mode}
          lifted={!coarse}
          model={model}
        />
      )}
      {/* Clear of the hint bar even when it wraps to two rows on a phone.
          In Modell the joystick's place holds the instruments: the scale
          bar and the north arrow between the two quarter turns. */}
      <div className={cn("absolute left-5", lift ? "bottom-32" : "bottom-24")}>
        {model ? (
          <LiveModelInstruments onNorth={onNorth} onTurn={onTurn} />
        ) : (
          <VirtualJoystick onChange={onMove} />
        )}
      </div>
      {/* Bottom-anchored with the toolbar last, so it stays put when fly
          mode brings the altitude stick in above it. */}
      <div
        className={cn(
          "absolute right-5 flex flex-col items-center gap-3",
          lift ? "bottom-32" : "bottom-24"
        )}
      >
        {flying && <AltitudeStick onChange={onClimb} />}
        <HudToolbar
          tools={sceneTools({
            asking,
            coarse,
            live,
            locate,
            mode,
            onAsk,
            onSearch,
            onToggleMode: () => onMovementMode(flying ? "walk" : "fly"),
            onToggleModel,
          })}
        />
      </div>
    </>
  );
};

/**
 * Modell's scale bar and north arrow, at its view's rate (the pose tick):
 * the only part of the overlays that follows the view. Nothing until the
 * first view is in.
 */
const LiveModelInstruments = ({
  className,
  onNorth,
  onTurn,
}: {
  /** a box of their own to stand in */
  className?: string;
  onNorth: () => void;
  onTurn: (deg: number) => void;
}) => {
  const view = useSceneStatus("modelView");
  if (!view) {
    return null;
  }
  const instruments = (
    <ModelInstruments onNorth={onNorth} onTurn={onTurn} view={view} />
  );
  return className ? (
    <div className={className}>{instruments}</div>
  ) : (
    instruments
  );
};

/** The effect's cleanup when nothing was started. */
const nothingToClean = (): void => {
  // the boot has not begun: no scene, no listeners, no timers
};

/** How long a reload waits at most for the scene to let its GPU go (ms). */
const RELOAD_WAIT_MS = 1000;
/** How long a reload waits at most for the whole scene to go (ms): just
 *  past the scene's own bound, so its answer comes first. */
const TEARDOWN_RELOAD_WAIT_MS = TEARDOWN_WAIT_MS + 500;

/** Reloads the page once the scene let its GPU go (`letGo`), failed to,
 *  or kept silent for `waitMs`: the reload comes either way. */
async function reloadWithin(
  letGo: Promise<void> | undefined,
  waitMs = RELOAD_WAIT_MS
): Promise<void> {
  await Promise.race([
    letGo?.catch(() => null),
    new Promise((resolve) => {
      setTimeout(resolve, waitMs);
    }),
  ]);
  location.reload();
}

/** (image-export.ts is the scene's: loaded with it, not with the HUD) */
const saveImageLazily = async (
  h: CityWalkHandle,
  info: ExportContext
): Promise<void> => {
  const { saveImage } = await import("./image-export");
  await saveImage(h, info);
};

/** The shadow study's images, saved the same way. */
const saveStudyLazily = async (
  h: CityWalkHandle,
  info: ExportContext,
  progress: (n: number, total: number) => void
): Promise<void> => {
  const { saveShadowStudy } = await import("./image-export");
  await saveShadowStudy(h, info, progress);
};

/**
 * The off-site dialog, wired to the scene and the sidebar: a vantage flies
 * there, "Auf der Karte wählen" opens the sidebar on the minimap.
 */
const OffsiteDialog = ({
  handleRef,
  locate,
  onTab,
}: {
  handleRef: RefObject<CityWalkHandle | null>;
  locate: ReturnType<typeof useLocateMe>;
  onTab: (tab: SceneTabId) => void;
}) => {
  const { isMobile, setOpen, setOpenMobile } = useSidebar();
  const handleDismiss = locate.dismissOffsite;
  // mounted from the first off-site fix on, so it can fade out when closed
  if (!useLatch(locate.offsite !== null)) {
    return null;
  }
  return (
    <LocateOffsiteDialog
      offsite={locate.offsite}
      onClose={handleDismiss}
      onShowMap={() => {
        onTab("erkunden");
        if (isMobile) {
          setOpenMobile(true);
        } else {
          setOpen(true);
        }
      }}
      onTravel={(view) => {
        handleRef.current?.flyToViewpoint(view);
      }}
    />
  );
};

/**
 * The page was opened from another city's off-site dialog with where the
 * player stands (`?at=lat,lng`, lib/city/geolocation.ts `arrivalHref`; not
 * kept by the trail): put them there, on foot, and drop the parameter so a
 * reload starts at the site's spawn again.
 */
function arriveAt(h: CityWalkHandle, site: Site, say: Say): void {
  const at = arrivalOf(location.search);
  if (!at) {
    return;
  }
  const url = new URL(location.href);
  url.searchParams.delete(ARRIVAL_PARAM);
  history.replaceState(history.state, "", url);
  const placement = placementOf(
    { ...at, accuracy: 0, headingDeg: null },
    site.provider.epsg,
    h.terrainBounds
  );
  if (placement.kind !== "inside") {
    return;
  }
  const now = h.getCameraState();
  h.placeAt({
    epsg: { x: placement.epsgX, y: placement.epsgY },
    aboveGround: EYE_HEIGHT,
    headingDeg: now.headingDeg,
    pitchDeg: 0,
    fov: now.fov,
    mode: "walk",
  });
  say(`Willkommen in ${site.name} — du stehst, wo du bist`);
}

/** The camera stands on the vantage (within a few metres of it). */
function standsAt(h: CityWalkHandle, view: ViewpointGeometry): boolean {
  const { epsg } = h.getCameraState();
  return Math.hypot(epsg.x - view.epsg.x, epsg.y - view.epsg.y) < 5;
}

/**
 * The loading screen inside the shell: the panel is open over it on a
 * desktop, so its text keeps clear of the panel, and a place picked there
 * is named — the scene starts at it.
 */
const ShellLoadScreen = (props: {
  destination?: string;
  handedOver: boolean;
}) => {
  const { isMobile, open } = useSidebar();
  const { fractions, skipped } = useSceneStatus("progress");
  return (
    <LoadScreen
      {...props}
      besidePanel={!isMobile && open}
      percent={loadPercent(fractions, skipped)}
      stages={loadStageStates(fractions, skipped)}
    />
  );
};

/** The loading screen at pill size, once the scene is up (stream-pill.tsx). */
const ScenePill = () => {
  const { fractions, skipped } = useSceneStatus("progress");
  const busy = useSceneStatus("busy");
  return (
    <StreamPill busy={busy} stages={loadStageStates(fractions, skipped)} />
  );
};

/** A tile that failed after the first frame, until it comes back. */
const StreamErrorLine = () => {
  const message = useSceneStatus("streamError");
  return message ? (
    <output
      aria-live="polite"
      className="pointer-events-none absolute top-15 left-1/2 max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-full bg-destructive/90 px-3 py-1 text-[11px] text-white"
    >
      {message}
    </output>
  ) : null;
};

/**
 * No dot in the middle: the pointer aims (I and R act under it). Only
 * immersive mode, which hides the pointer, marks the centre it aims at
 * instead, and so does the panel's demolish button while it is pointed at
 * or focused — it acts at the centre. Never on Modell's sheet.
 */
const CentreMark = ({ shown }: { shown: boolean }) => {
  const mode = useSceneStatus("mode");
  return shown && mode !== "model" ? (
    <div
      aria-hidden
      className="pointer-events-none absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
    />
  ) : null;
};

/** The failure card once the render stopped for good (gpu-failure-card.tsx). */
const GpuFailure = ({
  onLighter,
  onReload,
}: {
  onLighter: () => void;
  onReload: () => void;
}) => {
  const detail = useSceneStatus("gpuFailure");
  return detail === null ? null : (
    <GpuFailureCard detail={detail} onLighter={onLighter} onReload={onReload} />
  );
};

/** The landmarks' questions stand on a desktop while no walk is under
 *  way, asked or not: they follow the view (stand-ins.tsx). */
function promptsStand(
  walking: unknown,
  coarse: boolean,
  asking: boolean
): boolean {
  // the flags come and go with Frag die Stadt itself (its *Fragen*)
  return asking && !(coarse || walking);
}

const CityWalk = ({ budget, manifestError, tilesetUrl }: Props) => {
  const site = useSite();
  const mountRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<CityWalkHandle | null>(null);
  // the render loop's pace behind the phone's sidebar (sidebar-pace.tsx):
  // one for the page, every boot's loop asks it
  const pace = useOnce(createScenePace);
  const applySceneTime = useCallback(
    (date: Date, preview?: boolean) => handleRef.current?.setSun(date, preview),
    []
  );
  const coarse = useCoarsePointer();
  const immersive = usePointerLocked();
  const [aimingCentre, setAimingCentre] = useState(false);
  const hud = useHudMessage();
  const sayHud = hud.say;
  const locate = useLocateMe(handleRef, hud);

  // Probed once, before the renderer is created: three's raw backend error
  // (or a tile's bare ReferenceError) is replaced by a sentence naming the
  // missing prerequisite.
  const missing = useOnce(missingPrerequisite);
  const supported = missing === null;
  const [status, setStatus] = useState<Status>(() =>
    missing === null
      ? { phase: "loading" }
      : { phase: "error", message: missing }
  );
  // What the scene reports (the stages, the stats, the frame rate, Modell's
  // view, the data layers, the inquiry: scene-status.ts), each widget
  // reading its own slice — a report re-renders what shows it, not this
  // component. It outlives the boots, as these states did.
  const sceneStatus = useOnce(() => createSceneStatus(afterTask));
  // Kept past the handover: the city arrives behind the frosted screen, which
  // is only then removed (handover.ts).
  const [veilUp, setVeilUp] = useState(true);
  const time = useSceneTime(applySceneTime, INITIAL_DATE);
  const { current: timeNow, sync: syncTime } = time;
  // The look store outlives the scene: a remount (StrictMode, a tile switch)
  // boots the new instance from it, so sliders and scene never disagree.
  // The picture style starts as the viewer last left it (style-memory.ts) —
  // from safety level 2 in the default one (lib/city/gpu-safety.ts).
  const look = useOnce(() =>
    createLookState({
      ...LOOK_DEFAULTS,
      style:
        (restoresLook(budget.safety) ? readStoredStyle() : null) ??
        LOOK_DEFAULTS.style,
    })
  );
  const lookValues = useSyncExternalStore(look.subscribe, look.get, look.get);
  /** the time and style before a walk, put back when it ends; while it
   *  runs, its stops' styles are not the visitor's to remember */
  const beforeWalk = useRef<{ at: Date; style: RenderStyle } | null>(null);
  useEffect(
    () => rememberStyle(look, () => beforeWalk.current !== null),
    [look]
  );
  // Befragen (ADR 0042): the card closes, and the scene's mark with it.
  const closeInquiry = useCallback(() => {
    handleRef.current?.clearInquiry();
    sceneStatus.set("inquiry", null);
  }, [sceneStatus]);
  // (the site's place: set once per boot, from the tileset)
  const latLng = useSlice(sceneStatus, "site")?.latLng ?? null;
  const live = useLiveMode(handleRef, hud.say, coarse, latLng);
  // The scene reports a manual look or move that ended live mode; the boot
  // effect below must not re-run for it, so it reads the hook through a ref.
  const liveEnded = useRef(live.ended);
  useEffect(() => {
    liveEnded.current = live.ended;
  }, [live.ended]);
  // What a lost GPU keeps for the next page and puts back there
  // (gpu-recovery.ts): the boot effect reads this render's time and look
  // through a ref, as it does live mode. The time and the look go back
  // before the boot, so the scene starts with them; the camera goes to the
  // boot itself (`initialCamera`), Modell after its first frame. What comes
  // back is the arrival's (lib/city/gpu-recovery.ts `arrivalOf`): from
  // safety level 2 without the picture style and without Modell.
  const recovery = useRef<{
    capture: () => string | null;
    prepare: (snapshot: Snapshot) => void;
  } | null>(null);
  useEffect(() => {
    recovery.current = {
      capture: () => {
        const h = handleRef.current;
        return h
          ? JSON.stringify(
              encodeSnapshot(look.get(), h.getCameraState(), time.current())
            )
          : null;
      },
      prepare: (snapshot) => {
        time.setInstant(snapshotInstant(snapshot));
        look.set(decodeLook(snapshot.look));
      },
    };
  });
  /**
   * The card's buttons: a level lighter where the player stood, or not —
   * a raise on top of what the page itself raised (no `by`), so that
   * *Leichter weiter* is lighter than *Neu laden*.
   */
  const reloadAfterFailure = (lighter: boolean) => {
    if (lighter) {
      pageRecovery().leave(
        {
          kind: "lighter",
          ladder: { level: budget.safety, raise: (from) => raiseSafety(from) },
        },
        recovery.current?.capture() ?? null
      );
    }
    void reloadWithin(handleRef.current?.releaseGpu());
  };
  /**
   * *Qualität*'s way back to full detail: level 0 from the next page on,
   * and — when this page runs lighter, its budget built at boot — that
   * next page now, where the player stands (gpu-recovery.ts, a `reset`
   * leaving). The scene goes first, whole, and the reload
   * waits for its device (create-app.ts `disposeForReload`): the heavier
   * page boots in the same process, and with this one's memory still held
   * it died on the way in. False when it could not be stored.
   */
  const resetQuality = (): boolean => {
    if (!resetSafety()) {
      return false;
    }
    if (budget.safety > 0) {
      pageRecovery().leave(
        { kind: "reset" },
        recovery.current?.capture() ?? null
      );
      void reloadWithin(
        handleRef.current?.disposeForReload(),
        TEARDOWN_RELOAD_WAIT_MS
      );
    }
    return true;
  };
  // A walk under way (walk-player.tsx): which stop the card tells, and the
  // picture style and time it found, to give back when it ends.
  const [walking, setWalking] = useState<{ index: number; walk: Walk } | null>(
    null
  );
  /** the walk's own glide while it flies: its flight tells when it ends,
   *  is cancelled or gives way to another (`onProgress` 1) */
  const walkGlide = useRef<object | null>(null);
  /**
   * Shows a walk's stop: a slow glide to its view (the card can be read,
   * or heard, on the way) — a jump only out of Modell, which no glide
   * leaves —, today at the stop's hour, the light turning to it over the
   * glide, in its picture style.
   */
  const showStop = (walk: Walk, index: number) => {
    const stop = walk.stops[index];
    const h = handleRef.current;
    if (!(stop && h)) {
      return;
    }
    if (walking === null) {
      beforeWalk.current = { at: time.current(), style: look.get().style };
    }
    closeAsk();
    setWalking({ index, walk });
    // the sun travels with the camera: no jump from one hour to the next
    const hour = time.glideTo(stopDate(stop, today()));
    if (h.getViewMode() === "model") {
      walkGlide.current = null;
      h.applyCameraState(stopCamera(stop, h.offset));
      hour(1);
    } else {
      // a slow glide the visitor looks about in while the text is read:
      // a drag on the way turns the view, it does not stop the walk
      const mine = {};
      walkGlide.current = mine;
      h.flyToViewpoint(stopView(stop), {
        ground: stop.ground,
        lookAround: true,
        onProgress: (t) => {
          hour(t);
          if (t >= 1 && walkGlide.current === mine) {
            walkGlide.current = null;
          }
        },
        pace: WALK_PACE,
      });
    }
    look.set({ style: stop.style ?? "pastel" });
  };
  // Frag die Stadt (ask-city.tsx): its card in the walk card's place, so
  // one ends the other.
  const [asking, setAsking] = useState(false);
  // a phone's question sheet above its bar: the scene's controls yield
  const [askSheet, setAskSheet] = useState({ raised: false, whole: false });
  const handleAskRaised = useCallback(
    (raised: boolean, whole: boolean) => setAskSheet({ raised, whole }),
    []
  );
  // a phone's one sheet (scene-status.ts `detailShows`): the card whose
  // question is being told stays, the selection a typed one was asked
  // over yields to the answer
  const [cardSpeaks, setCardSpeaks] = useState(false);
  const [hushed, setHushed] = useState<AskedInquiry | null>(null);
  const handleQuestion = (fromCard: boolean) => {
    setCardSpeaks(fromCard);
    setHushed(fromCard ? null : sceneStatus.get("inquiry"));
  };
  const askOver: AskOver = {
    card: cardSpeaks,
    hushed,
    open: asking,
    whole: askSheet.whole,
  };
  const selectedInquiry = useCallback(
    () => sceneStatus.get("inquiry")?.inquiry ?? null,
    [sceneStatus]
  );
  const askScene = useAskScene(
    handleRef,
    look,
    time,
    site,
    pace,
    selectedInquiry
  );
  // the places the last answer named: the Stadtansicht selects or shows
  // them for an agent (city-view.tsx)
  const [askPlaces, setAskPlaces] = useState<readonly AskPlace[]>([]);
  const placeAsked = useCallback(
    (name: string, fly: boolean) => {
      const place = askPlaces.find((p) => p.name === name);
      if (!place) {
        return;
      }
      // over the open chat the selection is the answer's own
      if (!fly) {
        askScene.select([place], asking);
        return;
      }
      void showOne(askScene, place, asking);
    },
    [askPlaces, askScene, asking]
  );
  const bridged = useBridged(asking, site.id);
  // the palette (city-palette.tsx): loaded when first opened
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearching((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (searching && !searched) {
    setSearched(true);
  }
  // the selection's *Alle zeigen*: one view from the air that holds every
  // pick, framed as an answer's places are (lib/city/ask-view.ts)
  const showAllPicks = useCallback(async () => {
    const targets = (await handleRef.current?.pickTargets()) ?? [];
    const framed =
      targets.length > 0
        ? await askScene.frameView(targets, askScene.from())
        : null;
    if (framed) {
      // the eye over the ground its height was framed on; the visitor's
      // own glide, not an answer's (`askScene.show`): the chat's stop
      // button leaves it
      handleRef.current?.flyToViewpoint(
        framed.view,
        framed.ground === undefined ? {} : { ground: framed.ground }
      );
    }
  }, [askScene]);
  // a question the Detailansicht asks, until the chat takes it, and its
  // answer told back there
  const [cardQuestion, setCardQuestion] = useState<CardQuestion | null>(null);
  const [narration, setNarration] = useState<CardNarration | null>(null);
  const cardCount = useRef(0);
  const askAbout = (text: string, about: AskSelection) => {
    if (walking) {
      endWalk();
    }
    setAsking(true);
    setCardSpeaks(true);
    cardCount.current += 1;
    const n = cardCount.current;
    setCardQuestion({ about, n, text });
    setNarration({
      about,
      failed: false,
      model: "",
      n,
      question: text,
      text: "",
    });
  };
  // a question typed in the palette: the chat opens and asks it
  const askTyped = (text: string) => {
    if (walking) {
      endWalk();
    }
    setAsking(true);
    cardCount.current += 1;
    setCardQuestion({ n: cardCount.current, text });
  };
  // a landmark's flag: the camera flies to it while the question glides
  // into the line and is asked, not after the answer came
  const askPrompted = (
    question: string,
    place: PromptedPlace,
    flag: HTMLElement
  ) => {
    void showOne(askScene, place, true, false);
    void flyIntoLine(flag);
    askTyped(question);
  };
  const handleCardAnswer = (answer: CardAnswer) => {
    setNarration((told) =>
      told?.n === answer.n ? { ...told, ...answer } : told
    );
  };
  // the chat has the question: a chat opened again does not ask it twice
  const handleCardTaken = (n: number) => {
    setCardQuestion((asked) => (asked?.n === n ? null : asked));
  };
  // closed before it took the question (no key given): nothing is told
  const closeAsk = () => {
    setAsking(false);
    setCardSpeaks(false);
    setHushed(null);
    setAskPlaces([]);
    // the answer's places stand in no longer (stand-ins.tsx)
    setShownPlaces([]);
    if (cardQuestion) {
      setCardQuestion(null);
      setNarration((told) => (told?.n === cardQuestion.n ? null : told));
    }
  };
  const toggleAsk = () => {
    if (asking) {
      closeAsk();
      return;
    }
    if (walking) {
      endWalk();
    }
    setAsking(true);
  };
  const endWalk = () => {
    // ended on the way: the camera stays where it is, not flying on alone
    // (only the walk's own glide: one to a place picked since goes on)
    if (walkGlide.current) {
      walkGlide.current = null;
      handleRef.current?.stopGlide();
    }
    setWalking(null);
    if (beforeWalk.current) {
      time.setInstant(beforeWalk.current.at);
      look.set({ style: beforeWalk.current.style });
      beforeWalk.current = null;
    }
  };
  const [snapshotText, setSnapshotText] = useState("");
  const [snapshotMsg, setSnapshotMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<SceneTabId>("erkunden");
  const [rememberedView, setRememberedView] =
    useState<ViewpointGeometry | null>(null);
  // A place picked while the scene loads: the boot starts over there.
  const [start, setStart] = useState<StartPick | null>(null);
  /**
   * Somewhere to go, from the panel: a glide once the scene is up, before
   * that the place the scene starts at — a boot already under way is
   * dropped and starts again there, so the page loads that place's tile
   * first instead of the spawn's and then the way to it. After a failed
   * boot that is trying again, from there; without a GPU the scene never
   * boots (the panel's travel is off then).
   */
  const goTo = (pick: StartPick) => {
    const h = handleRef.current;
    if (h) {
      if (pick.camera) {
        h.applyCameraState(pick.camera);
      } else if (pick.view) {
        h.flyToViewpoint(pick.view);
      }
      return;
    }
    if (!supported) {
      return;
    }
    setStatus({ phase: "loading" });
    sceneStatus.set("progress", NO_PROGRESS);
    setStart(pick);
  };

  // This page's crash trail, from before the renderer exists: a page the
  // browser kills leaves its last steps for the next load (crash-trail.ts),
  // which reports them where the build has a DSN (crash-reports.ts). One
  // per mount, not per boot: a place picked while loading boots the scene
  // again, which the trail notes — it is still the same page, and the
  // error tracker hears of one session (ADR 0043), not one per pick.
  const trailRef = useRef<CrashTrail | null>(null);
  const pageTrail = useCallback(() => {
    const existing = trailRef.current;
    if (existing) {
      return existing;
    }
    const created = startCrashTrail(startCrashReports() ?? undefined);
    trailRef.current = created;
    return created;
  }, []);
  useEffect(
    () => () => {
      trailRef.current?.end();
      trailRef.current = null;
    },
    []
  );
  // The last boot, settled: running, or failed or aborted and torn down. A
  // boot waits for the one before it, so picks in quick succession never
  // hold two renderers (two GPU devices) at once — and a boot aborted
  // while it waited never creates one.
  const lastBoot = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const container = mountRef.current;
    if (!container) {
      return nothingToClean;
    }
    // The GPU preflight already failed (see the status initializer): no
    // renderer, no handle, nothing to clean up. Without the tileset's name
    // (the manifest is still on its way) the HUD is up and the scene waits.
    if (!supported || tilesetUrl === null) {
      return nothingToClean;
    }
    let handle: CityWalkHandle | null = null;
    let veilTimer: ReturnType<typeof setTimeout> | undefined;
    let streamFallback: ReturnType<typeof setTimeout> | undefined;
    const beginStreaming = () => handleRef.current?.startStreaming();
    const aborter = new AbortController();
    const trail = pageTrail();
    if (start) {
      // (not which: the reports carry no position, ADR 0043)
      trail.note("boot restarted", "a place picked while loading");
    }
    // Back where the player stood before the GPU was lost, or asked for
    // full detail (gpu-recovery.ts): peeked now, committed once the scene
    // is up — a boot that StrictMode aborts leaves it for the next
    // (`RecoverySession.peek`). A place picked in the panel meanwhile wins,
    // and the time and look the player set are theirs. With nothing
    // waiting, the view the page's link names (`?snap=`, snapshot.ts),
    // the same way; the address keeps it, so a reload opens it again.
    // Another link is another page load (a new query is a navigation, and
    // nothing in the app routes to one), so the boot is its one reader.
    const recoveries = pageRecovery();
    const waiting = recoveries.peek();
    const parsed = waiting ? parseSnapshot(waiting.snapshot) : null;
    const linked = snapshotFromSearch(location.search);
    const arrival = recoveryArrival({
      snapshot: parsed?.ok ? parsed.snapshot : null,
      reset: waiting?.reset ?? false,
      picked: start !== null,
      level: budget.safety,
      linked: linked?.ok ? linked.snapshot : null,
    });
    if (arrival.snapshot) {
      recovery.current?.prepare(arrival.snapshot);
    }

    let settled = () => {
      // replaced by the resolver of this boot's promise just below
    };
    const previous = lastBoot.current;
    lastBoot.current = new Promise((resolve) => {
      settled = resolve;
    });
    // The scene starts once the last boot's teardown is through: what it
    // asks for (boot-ahead.ts: the tileset and the first tile's contents,
    // beside the scene's chunk) is not held beside the scene that goes (a
    // phone's peak at a change of place). The first boot waits on nothing.
    const initialCamera = start ? start.camera : arrival.snapshot?.camera;
    void previous
      .then(async () => {
        if (aborter.signal.aborted) {
          throw new DOMException("CityWalk startup aborted", "AbortError");
        }
        return await startScene({
          container,
          budget,
          look,
          pace,
          site,
          tilesetUrl,
          initialCamera,
          initialView: start?.view,
          initialDate: timeNow(),
          signal: aborter.signal,
          trail,
          reloadable: () => recoveries.recoverable(budget.safety),
          // Everything the scene only reports goes to the store, for the
          // widgets that show it (scene-status.ts) — while this boot is
          // the page's.
          ...sceneReports(sceneStatus, {
            footprints: () => handleRef.current?.getFootprints(),
            live: () => !aborter.signal.aborted,
          }),
          // The render stopped and the scene freed its GPU: a loss raises
          // the level as this page's (`by`) — after its own memory
          // emergency the same incident, renewed rather than raised again
          // (gpu-safety.ts) — and the page reloads where the player stood
          // once in view; one it may not recover from says so.
          onReload: (told) => {
            if (aborter.signal.aborted) {
              return;
            }
            // The page's word on a return from the background wins over
            // the scene's, which may not have read of it yet.
            const how = lossSeenByPage(told, {
              hidden: document.hidden,
              resumedS: trail.resumedS(),
            });
            if (how !== told) {
              trail.note("gpu reclaimed", `the scene said ${told}`);
            }
            const recovers = recoveries.onLoss(
              how,
              recovery.current?.capture() ?? null,
              {
                level: budget.safety,
                raise: (from) => raiseSafety(from, { by: trail.startedAt }),
              }
            );
            if (recovers) {
              whenVisible(() => location.reload());
            } else {
              sceneStatus.set("gpuFailure", `GPU ${how}`);
            }
          },
          onRaiseSafety: () => {
            raiseSafety(budget.safety, { by: trail.startedAt });
          },
          onFollowEnd: () => {
            if (!aborter.signal.aborted) {
              liveEnded.current();
            }
          },
        });
      })
      .then((h): Promise<void> | null => {
        if (aborter.signal.aborted) {
          // the next boot waits for this one's teardown (lastBoot)
          return h.dispose();
        }
        handle = h;
        handleRef.current = h;
        trail.note("first frame");
        // What waited is taken: used, or a place the player chose won.
        recoveries.landed();
        if (start) {
          // The boot stood on the camera's spot; Modell only now. A place
          // off every tile the boot streams (the lite profile's spawn tile
          // alone) is glided to from the spawn.
          if (start.camera) {
            h.applyCameraState(start.camera);
          } else if (start.view && !standsAt(h, start.view)) {
            h.flyToViewpoint(start.view);
          }
        } else if (arrival.snapshot) {
          // The scene booted there; Modell (where the safety level keeps
          // it) and a place off every tile only now.
          h.applyCameraState(arrival.snapshot.camera);
          if (arrival.note) {
            trail.note(arrival.note.event, arrival.note.detail);
          }
          if (arrival.sayLighter) {
            sayHud("Mit weniger Details neu geladen – Erweitert › Qualität");
          }
        } else {
          if (linked && !linked.ok) {
            sayHud("Der Link enthält keine gültige Ansicht");
          }
          arriveAt(h, site, sayHud);
        }
        syncTime();
        sceneStatus.set("footprints", h.getFootprints());
        updatePocDebug({ handle: h, look, firstFrame: true });
        // The frame the scene goes live in. The loading screen stays up and
        // stops taking input: the city is now rendering behind its glass, and
        // the player can already look around through it.
        setStatus({ phase: "running" });
        // Then the glass is removed, in one frame, with nothing in between.
        veilTimer = setTimeout(() => {
          setVeilUp(false);
          // the trace's veil marks are the scene's: its thread times the
          // light stage and the load (stream-timing.ts)
          h.veilDropped();
        }, VEIL_HOLD_MS);
        // The dressing (vegetation, lamps, rails, walls) and the terrain BVHs wait until
        // then: each is a long synchronous task, and the frames while the city
        // is arriving — and the first ones the player actually steers — are
        // the worst possible place for them (see create-app's startStreaming).
        streamFallback = setTimeout(
          beginStreaming,
          VEIL_HOLD_MS + STREAM_SETTLE_MS
        );
        return null;
      })
      .catch((bootError: unknown) => {
        // Aborted = StrictMode remount / navigation away, not a failure.
        const aborted =
          bootError instanceof DOMException && bootError.name === "AbortError";
        if (!(aborter.signal.aborted || aborted)) {
          // A place that failed the boot is not tried again on the next
          // load: the recovery's snapshot goes with this boot.
          recoveries.abandoned();
          trail.note(
            "boot failed",
            bootError instanceof Error ? bootError.message : String(bootError)
          );
          setStatus({
            phase: "error",
            message:
              bootError instanceof Error
                ? bootError.message
                : String(bootError),
          });
        }
      })
      .finally(settled);

    return () => {
      aborter.abort();
      // The card belongs to the scene that marked its building: a route
      // kept hidden (and shown again) boots a new scene without that mark.
      sceneStatus.set("inquiry", null);
      clearTimeout(veilTimer);
      clearTimeout(streamFallback);
      handleRef.current = null;
      if (handle) {
        // the next boot waits for this teardown too: a worker ends up to
        // seconds later, and two devices are not held at once
        const gone = handle.dispose();
        const booted = lastBoot.current;
        lastBoot.current = (async () => {
          await booted;
          await gone;
        })();
      }
      // The hook must not keep a disposed scene callable (or alive): the
      // next boot republishes.
      updatePocDebug({
        firstFrame: false,
        ready: false,
        handle: undefined,
        look: undefined,
      });
    };
  }, [
    budget,
    look,
    site,
    start,
    tilesetUrl,
    supported,
    timeNow,
    syncTime,
    sayHud,
    sceneStatus,
    pageTrail,
    pace,
  ]);

  /** *Kopieren* (the JSON) or *Link kopieren* (the site's page opened at
   *  the view, `?snap=` and no other parameter — this page's QA knobs, a
   *  pinned `?safety=`, are this device's, not the view's): the JSON
   *  shows either way. */
  const copySnapshot = (as: "json" | "link") => {
    const h = handleRef.current;
    if (!h) {
      return;
    }
    const snap = encodeSnapshot(look.get(), h.getCameraState(), time.current());
    const text = JSON.stringify(snap, null, 2);
    setSnapshotText(text);
    const copied =
      as === "link"
        ? `${location.origin}${snapshotHref(location.pathname, snap)}`
        : text;
    navigator.clipboard?.writeText(copied).then(
      () =>
        setSnapshotMsg(
          as === "link"
            ? "Link in die Zwischenablage kopiert"
            : "In die Zwischenablage kopiert"
        ),
      () => setSnapshotMsg("Kopieren fehlgeschlagen — Text manuell auswählen")
    );
  };

  const applySnapshot = () => {
    // Validate every field before anything is applied: a trimmed or
    // hand-edited snapshot names what is wrong instead of yielding a NaN
    // camera and "Snapshot applied".
    const parsed = parseSnapshot(snapshotText);
    if (!parsed.ok) {
      setSnapshotMsg(parsed.reason);
      return;
    }
    const snap = parsed.snapshot;
    const loading = handleRef.current === null;
    goTo({ camera: snap.camera, label: "Snapshot" });
    // The minute the sliders can show (see snapshotInstant), for the sun and
    // the two time controls alike.
    time.setInstant(snapshotInstant(snap));
    look.set(decodeLook(snap.look));
    setSnapshotMsg(
      loading
        ? "Snapshot gewählt — die Szene startet dort"
        : "Snapshot angewendet"
    );
  };

  // Bild speichern and the Verschattungsstudie (plan 055): one at a time.
  // While one renders (a tile a frame) a veil covers the canvas, which
  // shows the picture's pieces as they are taken.
  const exporting = useRef(false);
  const [exportVeil, setExportVeil] = useState(false);
  const runExport = (
    what: (h: CityWalkHandle, info: ExportContext) => Promise<void>,
    busy: string,
    saved: string
  ) => {
    const h = handleRef.current;
    if (!h || exporting.current) {
      return;
    }
    exporting.current = true;
    setExportVeil(true);
    hud.say(busy, true);
    what(h, {
      site,
      date: time.current(),
      model: h.getModelHud(),
      style: look.get().style,
    })
      .then(
        () => hud.say(saved),
        (saveError: unknown) =>
          hud.say(
            `Speichern fehlgeschlagen: ${saveError instanceof Error ? saveError.message : String(saveError)}`
          )
      )
      .finally(() => {
        exporting.current = false;
        setExportVeil(false);
      })
      .catch(() => {
        // The HUD line is best effort: a message that cannot be said must
        // not surface as an unhandled rejection.
      });
  };
  // (image-export.ts is the scene's: loaded with it, not with the HUD)
  const exportImage = () =>
    runExport(saveImageLazily, "Bild wird gerendert …", "Bild gespeichert");
  const exportStudy = () =>
    runExport(
      async (h, info) =>
        await saveStudyLazily(h, info, (n, total) =>
          hud.say(`Verschattungsstudie: Bild ${n} von ${total} …`, true)
        ),
      "Verschattungsstudie wird gerendert …",
      "Verschattungsstudie gespeichert"
    );

  const booted = status.phase === "running";
  const failure = bootFailureOf(status, supported, manifestError);
  const handleRetry = failure?.onRetry;
  const handleLook = look.set;

  return (
    <SceneStatusContext value={sceneStatus}>
      <SidebarProvider
        className="relative h-full overflow-hidden"
        // Open on a desktop, where there is room beside the scene, and closed on
        // a touch device, where the panel would cover the view it describes.
        defaultOpen={!coarse}
        style={{ "--sidebar-width": "21.25rem" } as CSSProperties}
      >
        {/* Scene is full-bleed and never resized by the sidebar (which overlays
          it), so toggling the panel can't flash the canvas. */}
        {/* No text selection or callout over the scene: a long press asks a
          building (ADR 0042), it must not also mark the HUD's text. Its own
          stacking context (isolate): the loading screen covers the scene,
          never the panel, which is open while the city loads. The cards
          that stop the page (a failed boot, a lost GPU, the crash report)
          stand outside it, over the panel too. */}
        <div className="absolute inset-0 isolate overflow-hidden bg-[image:var(--hud-scrim)] select-none [-webkit-touch-callout:none]">
          <div className="absolute inset-0" ref={mountRef} />

          {/* Not over a failure: its card is what there is to read, and to
            click (it tries again). */}
          {veilUp && failure === null && (
            <ShellLoadScreen
              destination={start?.label}
              handedOver={status.phase === "running"}
            />
          )}

          <SettingsToggle />
          <SidebarPace pace={pace} />

          {exportVeil && (
            <div
              aria-hidden
              className="absolute inset-0 z-10 bg-background/80 backdrop-blur-md"
              data-testid="export-veil"
            />
          )}

          {booted && (
            <>
              <StandIns
                answered={askPlaces}
                onPrompt={askPrompted}
                prompting={promptsStand(walking, coarse, asking)}
                handleRef={handleRef}
                onStop={(i) => {
                  if (walking) {
                    showStop(walking.walk, i);
                  }
                }}
                stops={walking?.walk.stops}
              />
              <CentreMark shown={immersive || aimingCentre} />

              {/* The loading screen, at pill size. It retires itself once the
                last layer has landed and it has been readable for a moment. */}
              <ScenePill />

              <StreamErrorLine />

              <LocateMessage message={hud.message} />
              <OffsiteDialog
                handleRef={handleRef}
                locate={locate}
                onTab={setTab}
              />

              {searched && (
                <CityPalette
                  layers={siteDataLayers(site.dataLayers).map((d) => ({
                    key: d.key,
                    label: d.label,
                    on: lookValues[d.key],
                  }))}
                  onAsk={askTyped}
                  onLayer={(key, on) => look.set({ [key]: on })}
                  onMode={(m) => handleRef.current?.setViewMode(m)}
                  onOpenChange={setSearching}
                  onPlace={(p) => {
                    void showOne(askScene, p);
                  }}
                  onStyle={(style) => look.set({ style })}
                  open={searching}
                  site={site.id}
                />
              )}
              {bridged && (
                <CityViewHost
                  dataLayers={site.dataLayers}
                  handleRef={handleRef}
                  look={look}
                  lookValues={lookValues}
                  onPlace={placeAsked}
                  places={askPlaces.map((p) => p.name)}
                  time={time}
                />
              )}
              {asking && (
                <AskCity
                  cardQuestion={cardQuestion}
                  coarse={coarse}
                  onCardAnswer={handleCardAnswer}
                  onCardTaken={handleCardTaken}
                  onClose={closeAsk}
                  onMeasured={(measure) => pageTrail().answer(measure)}
                  detail={askOver}
                  onPlaces={setAskPlaces}
                  onQuestion={handleQuestion}
                  onRaised={handleAskRaised}
                  scene={askScene}
                  site={site.id}
                />
              )}
              {walking && (
                <WalkCard
                  coarse={coarse}
                  index={walking.index}
                  onClose={endWalk}
                  onIndex={(i) => showStop(walking.walk, i)}
                  onPlace={(place) => handleRef.current?.pickPlaces([place])}
                  walk={walking.walk}
                />
              )}
              <InquiryPanel
                askOver={askOver}
                coarse={coarse}
                narration={narration}
                onAsk={askAbout}
                onActivate={(i) => handleRef.current?.selectPick(i)}
                onAdding={(on) => handleRef.current?.setAddingPicks(on)}
                onClose={() => {
                  setCardSpeaks(false);
                  closeInquiry();
                }}
                onPreview={(i) => handleRef.current?.previewCandidate(i)}
                onRemove={(i) => {
                  handleRef.current?.removePick(i);
                }}
                onSelect={(i) => {
                  settle(handleRef.current?.selectCandidate(i));
                }}
                onShowAll={() => {
                  void showAllPicks();
                }}
              />
              {/* a phone's walk sheet owns the bottom: the stick and the
                  toolbar would stand under it (a drag still looks about) */}
              {!(coarse && walking) && (
                <SceneOverlays
                  askOver={askOver}
                  askRaised={askSheet.raised}
                  coarse={coarse}
                  onAsk={toggleAsk}
                  live={live}
                  locate={locate}
                  onClimb={(v) => handleRef.current?.setClimbInput(v)}
                  onMovementMode={(m) => handleRef.current?.setMovementMode(m)}
                  onMove={(x, y) => handleRef.current?.setMoveInput(x, y)}
                  onNorth={() => handleRef.current?.turnModelTo(0)}
                  onSearch={() => setSearching(true)}
                  onToggleModel={() => handleRef.current?.toggleModel()}
                  onTurn={(deg) => handleRef.current?.turnModel(deg)}
                />
              )}
            </>
          )}
        </div>

        <CrashReport />

        <GpuFailure
          onLighter={() => reloadAfterFailure(true)}
          onReload={() => reloadAfterFailure(false)}
        />

        {failure && (
          <BootError message={failure.message} onRetry={handleRetry} />
        )}

        <SceneSidebar
          dataLayerDetail={{
            bikeLayer: (
              <BikeCountList
                onFly={(c) =>
                  goTo({
                    label: c.name,
                    view: overlook(c, {
                      altitude: 45,
                      description: c.where,
                      headingDeg: 0,
                      id: c.id,
                      label: c.name,
                      pitchDeg: -30,
                    }),
                  })
                }
              />
            ),
            trafficLayer: <TrafficHourLine />,
            tramLayer: <TramStatusLine />,
          }}
          applySnapshot={applySnapshot}
          budget={budget}
          canTravel={supported}
          coarse={coarse}
          onAimCentre={setAimingCentre}
          copySnapshot={copySnapshot}
          day={time.day}
          handleRef={handleRef}
          look={lookValues}
          minutes={time.minutes}
          onLook={handleLook}
          onResetQuality={resetQuality}
          onStartWalk={(walk) => showStop(walk, 0)}
          onAsk={() => {
            if (walking) {
              endWalk();
            }
            setAsking(true);
          }}
          onDefaultTime={() => time.set(INITIAL_DATE, INITIAL_MINUTES)}
          onExport={exportImage}
          onNow={() => time.setInstant(new Date())}
          onStudy={exportStudy}
          onTab={setTab}
          onTeleport={(x, y) => {
            const h = handleRef.current;
            if (h) {
              h.glideToSpot(x, y);
              return;
            }
            // On foot there, looking the way the spawn looks.
            const { fov, headingDeg } = spawnViewpoint(site);
            goTo({
              label: "Punkt auf der Karte",
              view: {
                aboveGround: EYE_HEIGHT,
                epsg: { x, y },
                fov,
                headingDeg,
                mode: "walk",
                pitchDeg: 0,
              },
            });
          }}
          onTravel={(view, label) =>
            goTo({ label: label ?? "Gemerkte Ansicht", view })
          }
          previewSun={time.preview}
          ready={booted}
          rememberedView={rememberedView}
          // The fog and the crowns' switch go back to their defaults; the
          // picture style and the data layers are choices of their own, and
          // stay.
          resetLook={() =>
            look.set({
              ...LOOK_DEFAULTS,
              ...dataLayersOf(look.get()),
              style: look.get().style,
            })
          }
          setRememberedView={setRememberedView}
          setSnapshotText={setSnapshotText}
          snapshotMsg={snapshotMsg}
          snapshotText={snapshotText}
          sun={time.sun}
          tab={tab}
          updateSun={time.set}
        />
      </SidebarProvider>
    </SceneStatusContext>
  );
};

export default CityWalk;

/**
 * The asked thing's card, what else the ray met and the selection: on a
 * desktop one column at the left, the selection over the card over the
 * list; on a touch screen one sheet, the selection's tools its first row
 * and the ray's chips above it. The tap's ring either way.
 */
const InquiryPanel = ({
  askOver,
  coarse,
  narration,
  onAsk,
  onActivate,
  onAdding,
  onClose,
  onPreview,
  onRemove,
  onSelect,
  onShowAll,
}: {
  /** what Frag die Stadt asks of the card while it is open */
  askOver: AskOver;
  coarse: boolean;
  /** the answer to a question this card asked */
  narration: CardNarration | null;
  onAsk: (question: string, about: AskSelection) => void;
  onActivate: (index: number) => void;
  onAdding: (on: boolean) => void;
  onClose: () => void;
  onPreview: (index: number | null) => void;
  onRemove: (index: number) => void;
  onSelect: (index: number) => void;
  onShowAll: () => void;
}) => {
  const asked = useSceneStatus("inquiry");
  const provenanceUrl = useSceneStatus("site")?.provenanceUrl ?? null;
  // a phone shows one sheet: an answer's own selection stays in the
  // city, under the answer, until one of its places is asked for
  if (!asked || (coarse && !detailShows(asked, askOver))) {
    return null;
  }
  const { along, inquiry, picked } = asked;
  // the open card's × (and Esc, and the sheet swiped away) closes that
  // card: among several picks it leaves the selection and the next comes
  // forward; the last one closes the question
  const closeCard =
    picked.picks.length > 1 ? () => onRemove(picked.active) : onClose;
  const stack = (card: ReactNode) => (
    <Suspense fallback={card}>
      <PickStack
        active={picked.active}
        adding={picked.adding}
        onActivate={onActivate}
        onAdding={onAdding}
        onRemove={onRemove}
        onShowAll={onShowAll}
        picks={picked.picks}
      >
        {card}
      </PickStack>
    </Suspense>
  );
  const strip = along && (
    <InquiryStrip
      along={along}
      onPreview={onPreview}
      onSelect={onSelect}
      sheet={coarse}
    />
  );
  const shown = askSelection(inquiry);
  const card = (
    <InquiryCard
      ask={
        <CardAsk
          inquiry={inquiry}
          narration={
            narration && shown && sameSelection(narration.about, shown)
              ? narration
              : null
          }
          onAsk={onAsk}
        />
      }
      inquiry={inquiry}
      onClose={closeCard}
      provenanceUrl={provenanceUrl}
      sheet={coarse}
      tools={
        coarse && (
          <PickTools
            active={picked.active}
            adding={picked.adding}
            count={picked.picks.length}
            onAdding={onAdding}
            onShowAll={onShowAll}
            onStep={(by) =>
              onActivate(stepped(picked.active, by, picked.picks.length))
            }
            sheet
          />
        )
      }
    />
  );
  return (
    <>
      {along && <InquiryTapRing along={along} />}
      {coarse ? (
        <>
          {strip}
          {/* a sideways swipe across the sheet leafs through the picks */}
          <PickSwipe
            enabled={picked.picks.length > 1}
            onStep={(by) =>
              onActivate(stepped(picked.active, by, picked.picks.length))
            }
          >
            {card}
          </PickSwipe>
        </>
      ) : (
        <div
          // Frag die Stadt's question stands beside this column (its
          // ASK_DOCK takes these widths): neither moves for the other
          className="pointer-events-none absolute inset-y-4 left-4 z-20 flex w-[min(22rem,calc(100%-2rem))] flex-col items-stretch gap-2 lg:w-[min(28rem,calc(100%-2rem))] 2xl:w-[32rem]"
        >
          {stack(card)}
          {strip}
        </div>
      )}
    </>
  );
};
