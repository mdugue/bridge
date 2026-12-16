"use client";

/**
 * The stand-ins over the canvas (ADR 0065): one invisible option for each
 * place the settled view shows — a pick, an answer's place, a walk's
 * stop, a landmark — at the point the scene placed it
 * (stand-in-watch.ts), so the keyboard, a screen reader and the agent
 * bridge reach into the 3D view (stand-ins-primitive.ts says how). They
 * take no pointer — a tap or a drag on the canvas is the canvas's — but
 * a loaded design's, a dashed handle that a drag moves it by. Focus
 * shows the place's ring and name; while the camera moves they fade.
 * A Shift drag with the mouse over the canvas draws a rectangle; the
 * places it touches light up and become the selection when it lifts.
 * At most MAX_STAND_INS elements, whatever the site holds.
 */
import { announce } from "@ui-sdk/core";
import { Button as PlainButton } from "@ui-sdk/react/button";
import { createParts } from "@ui-sdk/react/primitive";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { cardCredits } from "@/lib/city/card-lines";
import { IN_VIEW_LABEL } from "@/lib/city/city-view-model";
import { scaleLabel } from "@/lib/city/model-view";
import { inquiryCard } from "@/lib/city/inquiry";
import { placePrompts } from "@/lib/city/place-prompts";
import {
  answerMarks,
  pickKey,
  standInPlaces,
} from "@/lib/city/stand-in-places";
import type {
  DesignPlace,
  NamedPlace,
  PickedPlace,
  StandInSources,
  StopPlace,
} from "@/lib/city/stand-in-places";
import type { StandInPoint } from "@/lib/city/stand-ins";
import type { WissenPlace } from "@/lib/city/wissen-read";
import type { DesignStatus } from "./design-layer";
import { settle } from "./scene-client";
import type { CityWalkHandle } from "./scene-client";
import { useSceneStatus } from "./scene-status";
import { setShownPlaces, useShownPlaces } from "./shown-places";
import { whenIdle } from "./main-yield";
import { useSite } from "./site-context";
import { standIns } from "./stand-ins-primitive";
import { wissenLandmarks } from "./wissen-landmarks";

const { Root, Place, Lasso } = createParts(standIns, {
  root: "div",
  place: "div",
  lasso: "div",
});

const NO_STOPS: readonly StopPlace[] = [];
/** How soon after a zoom key the new scale is the key's to announce
 *  (ms): a step that changed nothing leaves a later wheel unannounced. */
const ZOOM_SAID_MS = 1000;

export interface StandInsProps {
  /** the last answer's places, in its chips' order: each one in view
   *  carries its chip's number over the canvas */
  answered?: readonly NamedPlace[];
  handleRef: RefObject<CityWalkHandle | null>;
  /** the walk under way's stops, and how to go to one */
  stops?: readonly StopPlace[];
  onStop?: (index: number) => void;
  /** asks a landmark's first question (place-prompts.ts) */
  onPrompt?: (question: string) => void;
  /** nothing asked, on a desktop: the landmarks in view carry them */
  prompting?: boolean;
}

/** The loaded design as a place to stand in for: its anchor, raised
 *  over its base by its height. */
function designPlace(design: DesignStatus | null): DesignPlace | null {
  if (!design) {
    return null;
  }
  const [width, depth, height] = design.size;
  return {
    name: design.name,
    east: design.placement.east,
    north: design.placement.north,
    base: design.placement.base,
    height,
    r: Math.hypot(width, depth) / 2,
  };
}

/** How long the page waits for an idle moment before it asks for the
 *  landmarks' footprints anyway (ms). */
const KNOWN_WAIT_MS = 5000;

/** Reads the landmarks the twin knows and hands them on by id. */
async function knowLandmarks(
  site: string,
  take: (known: ReadonlyMap<string, WissenPlace>) => void
): Promise<void> {
  const places = await wissenLandmarks(site);
  take(new Map(places.map((p) => [p.id, p])));
}

/** The site's landmarks, each with its ground and footprint's reach once
 *  the twin's knowledge has come (asked when the page is idle, after the
 *  scene named them; until then the tileset's points alone). */
function useKnownLandmarks(site: string): StandInSources["landmarks"] {
  const landmarks = useSceneStatus("site")?.landmarks;
  const [known, setKnown] = useState<ReadonlyMap<string, WissenPlace>>(
    () => new Map()
  );
  const named = Boolean(landmarks?.length);
  useEffect(() => {
    let live = named;
    const cancel = named
      ? whenIdle(() => {
          void knowLandmarks(site, (places) => {
            if (live) {
              setKnown(places);
            }
          });
        }, KNOWN_WAIT_MS)
      : null;
    return () => {
      live = false;
      cancel?.();
    };
  }, [named, site]);
  return useMemo(
    () =>
      (landmarks ?? []).map((l) => {
        const k = known.get(l.id);
        return k ? { ...l, r: k.r, z: k.z } : l;
      }),
    [landmarks, known]
  );
}

/** The picks with their places (the scene's `pickTargets`, in order). */
function usePickedPlaces(
  handleRef: RefObject<CityWalkHandle | null>
): PickedPlace[] {
  const site = useSite();
  const picks = useSceneStatus("inquiry")?.picked.picks;
  const [placed, setPlaced] = useState<PickedPlace[]>([]);
  useEffect(() => {
    let live = true;
    const place = async () => {
      const h = handleRef.current;
      if (!(h && picks && picks.length > 0)) {
        setPlaced([]);
        return;
      }
      const credits = cardCredits(site);
      try {
        const targets = await h.pickTargets();
        if (live) {
          setPlaced(
            targets.flatMap((t) => {
              const inquiry = picks[t.pick];
              return inquiry
                ? [{ ...t, title: inquiryCard(inquiry, null, credits).title }]
                : [];
            })
          );
        }
      } catch {
        // a scene gone meanwhile has no picks to stand in for
      }
    };
    void place();
    return () => {
      live = false;
    };
  }, [handleRef, picks, site]);
  return placed;
}

const NO_PLACES: readonly NamedPlace[] = [];

export function StandIns({
  answered = NO_PLACES,
  handleRef,
  stops = NO_STOPS,
  onStop,
  onPrompt,
  prompting = false,
}: StandInsProps) {
  const view = useSceneStatus("standIns");
  const site = useSite();
  const landmarks = useKnownLandmarks(site.id);
  const shown = useShownPlaces();
  const answer = useMemo(() => [...answered, ...shown], [answered, shown]);
  const picks = usePickedPlaces(handleRef);
  const loaded = useSceneStatus("design");
  const design = useMemo(() => designPlace(loaded), [loaded]);
  const places = useMemo(
    () =>
      standInPlaces({
        design,
        picks,
        answer,
        stops,
        landmarks,
      }),
    [design, picks, answer, stops, landmarks]
  );
  const marks = useMemo(
    () => answerMarks(answered, places),
    [answered, places]
  );
  useEffect(() => {
    handleRef.current?.setStandInPlaces(places);
  }, [handleRef, places]);
  // another site, another scene: the last answer's places stay behind
  useEffect(() => () => setShownPlaces([]), []);

  const picked = useMemo(
    () => view.points.filter((p) => p.kind === "pick").map((p) => p.key),
    [view.points]
  );
  const select = (point: StandInPoint) => {
    const h = handleRef.current;
    if (!h) {
      return;
    }
    const [kind, rest] = [
      point.kind,
      point.key.slice(point.key.indexOf(":") + 1),
    ];
    if (kind === "stop") {
      onStop?.(Number(rest));
      return;
    }
    // the design's handle moves it; it is no thing of the city to ask
    if (kind === "design") {
      return;
    }
    if (kind === "pick") {
      const pick = picks.find((p) => pickKey(p) === point.key);
      if (pick) {
        h.selectPick(pick.pick);
      }
      return;
    }
    const place = places.find((p) => p.key === point.key);
    if (place) {
      h.pickPlaces([{ x: place.x, y: place.y, r: place.r }]);
    }
  };

  // a rectangle (drawn with Shift, so it adds) joins its places to what
  // is picked; the picks among them stay as they are
  const pickMany = (points: StandInPoint[]) => {
    const keys = new Set(points.map((p) => p.key));
    const chosen = places
      .filter((p) => p.kind !== "pick" && keys.has(p.key))
      .map((p) => ({ x: p.x, y: p.y, r: p.r }));
    if (chosen.length > 0) {
      handleRef.current?.pickPlaces(chosen, { add: true });
    }
  };

  // the handle's drag or nudge, on the ground: the scene moves the design
  const moveDesign = (east: number, north: number) => {
    settle(handleRef.current?.design.moveBy(east, north));
  };

  // Modell's + and − about a place: the new scale is said once it shows
  const modelView = useSceneStatus("modelView");
  // when the list last zoomed: a scale that changes soon after is its
  const zoomed = useRef<number | null>(null);
  const scale = modelView?.scale;
  useEffect(() => {
    if (zoomed.current !== null && scale !== undefined) {
      if (performance.now() - zoomed.current < ZOOM_SAID_MS) {
        announce(`Maßstab ${scaleLabel(scale)}`);
      }
      zoomed.current = null;
    }
  }, [scale]);
  const zoom = (point: StandInPoint, zoomIn: boolean) => {
    zoomed.current = performance.now();
    handleRef.current?.zoomModelAt(point.u * 2 - 1, 1 - point.v * 2, zoomIn);
  };

  return (
    <>
      <Root
        aria-label={IN_VIEW_LABEL}
        className="pointer-events-none absolute inset-0 [&[data-moving]>*]:opacity-0"
        data-keys-own=""
        moving={view.moving}
        modell={modelView !== null}
        onMoveDesign={moveDesign}
        onZoom={zoom}
        onPickMany={pickMany}
        onSelect={select}
        picked={picked}
        points={view.points}
      >
        {view.points.map((p) => (
          <Place
            className="group absolute data-mark:opacity-100 size-11 translate-x-[calc(var(--move-x,0px)-50%)] translate-y-[calc(var(--move-y,0px)-50%)] rounded-full opacity-0 outline-none transition-opacity focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 aria-selected:focus-visible:ring-4 data-[kind=design]:pointer-events-auto data-[kind=design]:cursor-move data-[kind=design]:border-2 data-[kind=design]:border-primary data-[kind=design]:border-dashed data-[kind=design]:bg-primary/15 data-[kind=design]:opacity-100 data-dragging:cursor-grabbing data-lassoed:opacity-100 data-lassoed:ring-2 data-lassoed:ring-primary"
            data-mark={marks.get(p.key)}
            key={p.key}
            value={p.key}
          >
            {marks.has(p.key) && (
              <AnswerMark n={marks.get(p.key) ?? 0} onPress={() => select(p)} />
            )}
            <span className="absolute top-full left-1/2 mt-2 -translate-x-1/2 whitespace-nowrap rounded-md group-data-[kind=design]:opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 bg-popover px-2 py-1 text-popover-foreground text-xs shadow-md">
              {p.label}
            </span>
          </Place>
        ))}
        <Lasso className="rounded-sm border border-primary bg-primary/10" />
      </Root>
      {onPrompt && prompting && !view.moving && (
        <PromptPins onPrompt={onPrompt} points={view.points} />
      )}
    </>
  );
}

/**
 * The first questions at the landmarks: a small glass flag above each,
 * its point on the place. Outside the list: a flag is a button of its
 * own, not an option of what is in view.
 */
const PromptPins = ({
  onPrompt,
  points,
}: {
  onPrompt: (question: string) => void;
  points: readonly StandInPoint[];
}) => {
  const prompts = useMemo(() => placePrompts(points), [points]);
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {prompts.map((p) => (
        <PlainButton
          className="pointer-events-auto absolute -translate-x-1/2 -translate-y-[calc(100%+0.75rem)] whitespace-nowrap rounded-full bg-background/85 px-2.5 py-1 font-medium text-[12px] shadow-md backdrop-blur-md transition-colors after:absolute after:top-full after:left-1/2 after:-ml-1.5 after:border-x-6 after:border-x-transparent after:border-t-6 after:border-t-background/85 hover:bg-background"
          data-testid="place-prompt"
          key={p.key}
          onClick={() => onPrompt(p.question)}
          style={{ left: `${p.u * 100}%`, top: `${p.v * 100}%` }}
          type="button"
        >
          {p.question}
        </PlainButton>
      ))}
    </div>
  );
};

/**
 * An answer's place over the canvas: its chip's number on a disc at the
 * place, which a tap selects as the chip would. The option it sits in
 * names the place to a screen reader; the disc is only seen.
 */
const AnswerMark = ({ n, onPress }: { n: number; onPress: () => void }) => (
  <span
    aria-hidden
    className="pointer-events-auto absolute top-1/2 left-1/2 flex size-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-2 border-background bg-primary font-semibold text-primary-foreground text-xs shadow-md"
    data-testid="answer-mark"
    onClick={(event) => {
      // the option it sits in would take the click as its own press too
      event.stopPropagation();
      onPress();
    }}
  >
    {n}
  </span>
);
