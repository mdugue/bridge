"use client";

/**
 * The rail's buttons (hud-rail.tsx, ADR 0071). At the top what opens
 * something: the menu (the settings panel), Frag die Stadt and the search.
 * At the bottom what moves the view: back to where you were, where you
 * are, walking, flying or Modell, the compass and the zoom.
 */
import {
  BoxIcon,
  LocateFixedIcon,
  MenuIcon,
  MessageCircleQuestionIcon,
  MinusIcon,
  NavigationIcon,
  PlaneIcon,
  PlusIcon,
  RotateCcwIcon,
  RotateCwIcon,
  SearchIcon,
  Undo2Icon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { useSidebar } from "@/components/ui/sidebar";
import { towardCompass } from "@/lib/city/compass";
import { shortestTurnDeg, windShort } from "@/lib/city/needle";
import { Rail, RailButton, RailGroup } from "./hud-rail";
import type { useLiveMode } from "./live-mode";
import type { useLocateMe } from "./locate-button";
import { useSceneStatus } from "./scene-status";

/** The top end: *Menü* from the first moment, the rest with the scene. */
export const MenuRail = ({
  asking,
  onAsk,
  onSearch,
  ready,
}: {
  asking: boolean;
  /** opens or closes Frag die Stadt */
  onAsk: () => void;
  onSearch: () => void;
  /** the scene is up, and nothing of a phone's covers it */
  ready: boolean;
}) => {
  const { isMobile, open, openMobile, toggleSidebar } = useSidebar();
  return (
    <Rail end="top">
      {/* In a short window's row *Menü* keeps the corner, so the press that
          opens the panel and the one that closes it are in one place. */}
      <RailGroup
        className={
          open && !isMobile
            ? "landscape-short:flex-col"
            : "landscape-short:flex-row-reverse"
        }
        label="Menü und Fragen"
      >
        <RailButton
          icon={MenuIcon}
          label="Menü"
          onPress={toggleSidebar}
          pressed={isMobile ? openMobile : open}
          title="Karte, Orte, Licht, Bildstil und Werkzeuge (⌘B)"
        />
        {ready && (
          <>
            <RailButton
              icon={MessageCircleQuestionIcon}
              label="Fragen"
              onPress={onAsk}
              pressed={asking}
              title="Frag die Stadt: Fragen zur Stadt, mit deinem eigenen KI-Schlüssel"
            />
            <RailButton
              icon={SearchIcon}
              label="Suchen"
              onPress={onSearch}
              title="Orte, Ansichten und Bildstile suchen, oder die Stadt fragen (⌘K)"
            />
          </>
        )}
      </RailGroup>
    </Rail>
  );
};

/** What the rail's lower end does to the view. */
export interface ViewCalls {
  onBack: () => void;
  onMode: (mode: "fly" | "walk") => void;
  onNorth: () => void;
  /** into Modell and back out */
  onToggleModel: () => void;
  /** Modell's quarter turns, degrees clockwise */
  onTurn: (deg: number) => void;
  onZoom: (way: 1 | -1) => void;
}

/** The bottom end. */
export const ViewRail = ({
  calls,
  className,
  coarse,
  live,
  locate,
}: {
  calls: ViewCalls;
  className: string;
  coarse: boolean;
  live: ReturnType<typeof useLiveMode>;
  locate: ReturnType<typeof useLocateMe>;
}) => {
  const mode = useSceneStatus("mode");
  const canGoBack = useSceneStatus("canGoBack");
  const model = mode === "model";
  return (
    <Rail className={className} end="bottom">
      {canGoBack && !model && (
        <RailGroup label="Verlauf">
          <RailButton
            icon={Undo2Icon}
            label="Zurück"
            onPress={() => calls.onBack()}
            title="Zurück zur vorigen Ansicht (Rücktaste)"
          />
        </RailGroup>
      )}
      <RailGroup label="Ansicht">
        {locate.available && !model && (
          <RailButton
            busy={locate.locating}
            icon={LocateFixedIcon}
            label="Standort"
            onPress={() => locate.locate()}
            title="Zu meinem Standort springen, Blick in Telefonrichtung"
          />
        )}
        {live.available && !model && (
          <RailButton
            icon={NavigationIcon}
            label="Live"
            onPress={() => live.toggle()}
            pressed={live.on}
            title="Blick und Position folgen dir und deinem Telefon, bis du ziehst oder gehst"
          />
        )}
        <RailButton
          icon={PlaneIcon}
          label="Fliegen"
          onPress={() => calls.onMode(mode === "fly" ? "walk" : "fly")}
          pressed={mode === "fly"}
          title={mode === "fly" ? "Landen (F)" : "Abheben (F)"}
        />
        <RailButton
          icon={BoxIcon}
          label="Modell"
          onPress={() => calls.onToggleModel()}
          pressed={model}
          title="Die Stadt in Parallelprojektion: Isometrie, Lageplan, Ansicht (M)"
        />
      </RailGroup>
      <RailGroup label="Ausrichtung und Abstand">
        {model && (
          <RailButton
            icon={RotateCcwIcon}
            label="Links"
            name="Nach links drehen"
            onPress={() => calls.onTurn(-90)}
            title="Um 90° nach links drehen (Q)"
          />
        )}
        <Compass model={model} onNorth={() => calls.onNorth()} />
        {model && (
          <RailButton
            icon={RotateCwIcon}
            label="Rechts"
            name="Nach rechts drehen"
            onPress={() => calls.onTurn(90)}
            title="Um 90° nach rechts drehen (E)"
          />
        )}
        {/* (a phone has two fingers for it) */}
        {!coarse && (
          <>
            <RailButton
              icon={PlusIcon}
              label="Näher"
              onPress={() => calls.onZoom(1)}
              title={
                mode === "fly"
                  ? "Näher heran (+), ganz heran: landen"
                  : "Näher heran (+)"
              }
            />
            <RailButton
              icon={MinusIcon}
              label="Weiter"
              onPress={() => calls.onZoom(-1)}
              title={
                mode === "walk"
                  ? "Zurück (−), weit genug: abheben"
                  : "Weiter weg (−)"
              }
            />
          </>
        )}
      </RailGroup>
    </Rail>
  );
};

/** The needle and the wind the view looks at, at the pose's rate: the only
 *  part of the rail that follows the view. A press turns north up. */
const Compass = ({
  model,
  onNorth,
}: {
  model: boolean;
  onNorth: () => void;
}) => {
  const pose = useSceneStatus("pose");
  const modelTurn = useSceneStatus("modelView")?.turnDeg ?? 0;
  const heading = model ? modelTurn : ((pose?.heading ?? 0) * 180) / Math.PI;
  const needle = useRef<SVGSVGElement>(null);
  const shown = useRef(0);
  // the short way round: from 359° to 1° it is two degrees, not a turn
  useEffect(() => {
    shown.current += shortestTurnDeg(shown.current, -heading);
    needle.current?.style.setProperty("rotate", `${shown.current}deg`);
  }, [heading]);
  const wind = towardCompass(heading);
  return (
    <RailButton
      label={windShort(heading)}
      name={`Norden nach oben, Blick nach ${wind}`}
      onPress={onNorth}
      testId="north-arrow"
      title={`Blick nach ${wind}. Klick: nach Norden (N)`}
    >
      <svg
        aria-hidden
        className="size-5 transition-[rotate] duration-150 ease-linear motion-reduce:transition-none"
        ref={needle}
        viewBox="-10 -10 20 20"
      >
        <path d="M0,-9.5 L4,0 L-4,0Z" fill="#ff6b5e" />
        <path d="M0,9.5 L4,0 L-4,0Z" fill="currentColor" opacity={0.55} />
      </svg>
    </RailButton>
  );
};
