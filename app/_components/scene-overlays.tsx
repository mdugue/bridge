"use client";

/**
 * What belongs to the view and floats over it: the rail's lower end
 * (scene-rail.tsx), a phone's stick on foot and height slider in the air,
 * Modell's scale bar, the hints and the zoom's threshold. A phone's sheet
 * takes the bottom of the screen, so there all of it steps aside while one
 * is up; on a desktop the panel opens beside the rail and only the hints
 * yield, as they do to a card.
 */
import { cn } from "cn";
import { useSidebar } from "@/components/ui/sidebar";
import { ControlHintBar } from "./control-hints";
import { HUD_GLASS } from "./hud-glass";
import type { useLiveMode } from "./live-mode";
import type { useLocateMe } from "./locate-button";
import { ScaleBar } from "./scale-bar";
import { ViewRail } from "./scene-rail";
import type { ViewCalls } from "./scene-rail";
import { detailShows, useSceneStatus } from "./scene-status";
import type { AskOver } from "./scene-status";
import { HeightSlider, VirtualJoystick } from "./virtual-joystick";

export const SceneOverlays = ({
  askOver,
  askRaised,
  calls,
  coarse,
  live,
  locate,
  onClimb,
  onMove,
  walking,
}: {
  askOver: AskOver;
  /** a phone's question sheet stands above its bar (ask-sheet.tsx) */
  askRaised: boolean;
  calls: ViewCalls;
  coarse: boolean;
  live: ReturnType<typeof useLiveMode>;
  locate: ReturnType<typeof useLocateMe>;
  onClimb: (climb: number) => void;
  onMove: (x: number, y: number, run: boolean) => void;
  /** a told walk runs: on a phone its sheet owns the bottom */
  walking: boolean;
}) => {
  const { open, isMobile } = useSidebar();
  const mode = useSceneStatus("mode");
  const inquiry = useSceneStatus("inquiry");
  const asking = askOver.open;
  const sheetUp =
    coarse &&
    (walking || detailShows(inquiry, askOver) || (asking && askRaised));
  if (sheetUp || (isMobile && open)) {
    return null;
  }
  // on a phone clear of the hints while they stand, of the question's bar
  // and of the system's own stripe
  let foot = "bottom-4";
  if (coarse) {
    foot = asking
      ? "bottom-32"
      : "bottom-[max(1.25rem,env(safe-area-inset-bottom))] transition-[bottom] duration-300 motion-reduce:transition-none peer-data-hints/hints:bottom-24 landscape-short:peer-data-hints/hints:bottom-[max(1.25rem,env(safe-area-inset-bottom))]";
  }
  const panelOpen = open && !isMobile;
  return (
    <>
      {/* the question's place is the hints' while Frag die Stadt is open,
          and who has a card open has found the click */}
      {!(asking || panelOpen || inquiry) && (
        <ControlHintBar coarse={coarse} key={mode} mode={mode} />
      )}
      <ThresholdHint asking={asking} coarse={coarse} />
      <div className={cn("absolute left-4", foot)}>
        {mode === "model" && <LiveScaleBar />}
        {coarse && mode === "walk" && <VirtualJoystick onChange={onMove} />}
        {coarse && mode === "fly" && <HeightSlider onChange={onClimb} />}
      </div>
      <ViewRail
        calls={calls}
        // a short window has room for the panel or for the rail's lower row
        className={cn(foot, panelOpen && "landscape-short:hidden")}
        coarse={coarse}
        live={live}
        locate={locate}
      />
    </>
  );
};

/** Modell's scale at its view's rate; nothing until the first view is in. */
const LiveScaleBar = () => {
  const view = useSceneStatus("modelView");
  return view ? (
    <ScaleBar metresPerPixel={view.metresPerPixel} scale={view.scale} />
  ) : null;
};

/**
 * The zoom stands at the edge between flying and walking and pushes: a
 * little further changes over. Said while it is so, with how far it is.
 */
const ThresholdHint = ({
  asking,
  coarse,
}: {
  asking: boolean;
  coarse: boolean;
}) => {
  const threshold = useSceneStatus("threshold");
  if (!threshold) {
    return null;
  }
  const land = threshold.way === "land";
  const further = coarse ? "Weiter ziehen" : "Weiter scrollen";
  return (
    <div
      className={cn(
        "pointer-events-none absolute left-1/2 z-20 flex w-52 -translate-x-1/2 flex-col gap-1.5 rounded-2xl px-3.5 py-2.5 text-center text-xs transition-opacity duration-150 starting:opacity-0",
        // (clear of the phone's question bar, as the controls are)
        coarse && asking ? "bottom-32" : "bottom-24",
        HUD_GLASS
      )}
      data-testid="zoom-threshold"
    >
      <output>
        {further}: {land ? "landen" : "abheben"}
      </output>
      <span
        aria-hidden
        className="h-0.75 overflow-hidden rounded-full bg-hud-foreground/15"
      >
        <span
          className="block h-full origin-left rounded-full bg-hud-foreground/80 transition-[scale] duration-100"
          style={{ scale: `${threshold.share} 1` }}
        />
      </span>
    </div>
  );
};
