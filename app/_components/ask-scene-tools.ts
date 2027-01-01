/**
 * *Frag die Stadt*'s scene on the browser's side (ADR 0056, 0057): what
 * the card may do to the scene, the tools the browser answers
 * (`was_ist_da`, `miss_entwurf`) and how `zeige` frames its places. In the card's chunk,
 * not the scene's: it carries the tool schemas.
 */
import { clientTools } from "@tanstack/ai-client";
import { placesShown, showAnswer } from "@/lib/city/ask-shown";
import { designTool, lookTool } from "@/lib/city/ask-tools";
import type { DesignToolInput } from "@/lib/city/ask-tools";
import type { TimeChange } from "@/lib/city/scene-clock";
import { AERIAL_REACH } from "@/lib/city/ask-view";
import type { AskTarget, Framed } from "@/lib/city/ask-view";
import { shotOf, shotToTake } from "@/lib/city/ask-shots";
import type { FramedShot } from "@/lib/city/ask-shots";
import type { DataLayerKey } from "@/lib/city/data-layers";
import type { RenderStyle } from "@/lib/city/render-style";
import type { ViewpointGeometry } from "@/lib/city/site";
import type { StarterContext } from "@/lib/city/ask-starters";
import { setShownPlaces } from "./shown-places";

/** What the card may do to the scene: the scene tools' other half. */
export interface AskScene {
  /** where the camera stands now (site CRS), or null before the scene */
  from: () => { x: number; y: number } | null;
  /** whether a flight moves the camera now (the visitor's hand stops it) */
  gliding?: () => boolean;
  /** switches a data layer; false where the site has none of that kind */
  setLayer: (key: DataLayerKey, on: boolean) => boolean;
  /** whether a data layer shows now */
  layerOn?: (key: DataLayerKey) => boolean;
  /** the picture style; why it will not follow the time, where it keeps
   *  its own light */
  setStyle: (style: RenderStyle) => { hinweis?: string };
  /** the scene's time to a time of day and a date, in the city's clock;
   *  what is left out stays. The instant it set, as text, and why the
   *  picture does not follow where the style keeps its own light. */
  setTime: (change: TimeChange) => { hinweis?: string; zeit: string };
  /** glides to a view, its eye over `ground` (m a.s.l.) where given;
   *  false while there is no scene to move */
  show: (view: ViewpointGeometry, ground?: number) => boolean;
  /** the screen's width over its height, as the scene's canvas has it */
  aspect: () => number;
  /** whether a point (site CRS) lies on one of the site's tiles */
  within: (x: number, y: number) => boolean;
  /** selects what stands at each place (site CRS), as Shift+click does:
   *  the places an answer shows */
  select: (
    places: readonly { r?: number; x: number; y: number }[],
    /** the answer's own doing: a phone leaves the Detailansicht closed
     *  over the answer until a place is asked for */
    quiet?: boolean
  ) => void;
  /** what is selected now, as places (site CRS): the selection an
   *  answer's own replaces, to give back */
  picked: () => Promise<readonly AskTarget[]>;
  /** the view of `places` as the scene frames it (lib/city/ask-view.ts:
   *  its canvas, the sun, the loaded buildings' sight lines), from where
   *  the camera stands; null while there is no scene */
  frameView: (
    places: readonly AskTarget[],
    from: { x: number; y: number } | null,
    shot?: FramedShot
  ) => Promise<Framed | null>;
  /** whether every one of `places` stands in the picture already, in
   *  sight (`zeige` then only marks them); absent: never */
  inPicture?: (places: readonly AskTarget[]) => Promise<boolean>;
  /** where a data layer is well seen (layer-stages.ts) and whether it is
   *  in the picture already; null where the layer offers none yet */
  layerStage?: (
    key: DataLayerKey
  ) => Promise<{ name: string; seen: boolean; x: number; y: number } | null>;
  /** on foot before `place`, on the side of `from`, as the scene stands
   *  it on its terrain; null while there is no scene */
  streetView: (
    place: AskTarget,
    from: { x: number; y: number } | null
  ) => Promise<ViewpointGeometry | null>;
  /** what the first questions read of the moment (plan 085) */
  moment: () => StarterContext;
  /** the player's pose, mode, time, style and layers, for the model */
  where: () => Record<string, unknown>;
  /** asks what stands at the centre of the view (and opens its card);
   *  rejects when `signal` aborts: the chat's `stop()` ends the wait and
   *  drops what the tool ends with, so no stopped answer resumes */
  look: (signal?: AbortSignal) => Promise<Record<string, unknown>>;
  /** measures the visitor's loaded design (design-ask.ts); rejects when
   *  `signal` aborts, as `look` does */
  measureDesign: (
    ask: DesignToolInput,
    signal?: AbortSignal
  ) => Promise<Record<string, unknown>>;
  /** the Hörmodus: the scene barely draws while the visitor listens */
  setListening: (on: boolean) => void;
  /** stops the glide an answer started, if it still flies (the stop
   *  button); never one the visitor started since */
  haltAnswerGlide: () => void;
}

/** The tools the browser answers, bound to the scene: `was_ist_da`, a ray
 *  through the crosshair, and `miss_entwurf`, the visitor's own design. The
 *  view-changing ones the server acknowledges and the card carries out from
 *  the stream (ask-effects.ts). */
export function sceneTools(scene: AskScene) {
  return clientTools(
    lookTool.client(
      async (_input, context) => await scene.look(context?.abortSignal)
    ),
    designTool.client(
      async (ask, context) =>
        await scene.measureDesign(ask, context?.abortSignal)
    )
  );
}

/** What the model hears while there is no scene to move yet. */
const LOADING = { ok: false, hinweis: "Die Szene lädt noch." };

/** A place `zeige` names: where it is, what it is called. */
export type AskPlace = AskTarget & { name: string };

/**
 * Flies to `places` — every one in one view, or the first alone (`alle`
 * false, or too far apart for one on this screen: `showAnswer`, which
 * the server answered the model with for the same screen) — and says
 * what it showed. On foot the walker stands before the first. A place
 * off the city's tiles is left out; none on them is refused. What it
 * names is selected: every
 * place with `alle` (spread too far, their cards are a click apart in
 * the selection), the first alone without. `told`: the places the
 * server's answer said it shows, so the view frames what the model was
 * told even where the screen changed since.
 */
export async function showPlaces(
  scene: AskScene,
  ask: {
    alle?: boolean;
    aus_der_luft?: boolean;
    bild?: unknown;
    ziele: readonly AskPlace[];
  },
  told?: readonly string[],
  /** the answer shows them itself (ask-effects.ts), nobody tapped */
  quiet = false,
  /** they become the answer's places and the selection; false: the
   *  camera only goes there (a layer's stage) */
  pick = true
): Promise<Record<string, unknown>> {
  const places = placesShown(ask.ziele, scene.within);
  const [first] = places;
  if (!first) {
    return showAnswer(ask, undefined, scene.within);
  }
  const from = scene.from();
  const answer = showAnswer({ ...ask, ziele: places }, scene.aspect());
  if (pick) {
    setShownPlaces(places);
    scene.select(
      ask.alle !== false && places.length > 1 ? places : [first],
      quiet
    );
  }
  if (ask.aus_der_luft === false) {
    const street = await scene.streetView(first, from);
    return street && scene.show(street) ? answer : LOADING;
  }
  // what is shown is the first places in order, never a namesake further on
  const shown = (told ?? (answer.gezeigt as string[])).length;
  const framing = places.slice(0, Math.max(shown, 1));
  const asked = shotOf(ask.bild);
  const shot = await shotFor(scene, asked, framing, pick);
  if (shot === "markieren") {
    return { ...answer, markiert: true };
  }
  // an answer that names no shot keeps the aerial view it always had
  const framedShot = asked === null ? undefined : shot;
  // the camera stands already where this shot of this place put it (a
  // landmark's flag flew there while the answer was written): no second
  // flight that only nudges it
  if (standsFor(from, first, scene)) {
    return answer;
  }
  let framed = await scene.frameView(framing, from, framedShot);
  // the server judged the fit on flat ground from no side; the scene's
  // own frame (its sun, its sight lines) may stand off farther
  if (framed && shown > 1 && framed.distance > AERIAL_REACH) {
    framed = await scene.frameView([first], from, framedShot);
  }
  if (!(framed && scene.show(framed.view, framed.ground))) {
    return LOADING;
  }
  lastFlight = {
    place: first,
    eye: framed.view.epsg,
    at: performance.now(),
  };
  return { ...answer, abstand_m: framed.distance };
}

/** Where the last flight took the camera, and for which place. */
let lastFlight: {
  place: AskTarget;
  eye: { x: number; y: number };
  /** when it set off (ms) */
  at: number;
} | null = null;

/** How long a flight is taken to be under way (ms): an answer for its
 *  place meanwhile lets it fly on rather than start again. */
const UNDER_WAY_MS = 15_000;

/** Whether the camera stands where the last flight left it, or is
 *  still on its way there, for the same place, whatever shot the
 *  answer names: one flight per place, never a second that only
 *  corrects the first. */
function standsFor(
  from: { x: number; y: number } | null,
  place: AskTarget,
  scene: AskScene
): boolean {
  const last = lastFlight;
  if (!(last && from)) {
    return false;
  }
  const same = Math.hypot(last.place.x - place.x, last.place.y - place.y);
  return (
    same <= Math.max(SAME_PLACE_M, place.r ?? 0, last.place.r ?? 0) &&
    (Math.hypot(from.x - last.eye.x, from.y - last.eye.y) <= MOVED_M ||
      (performance.now() - last.at < UNDER_WAY_MS &&
        (scene.gliding?.() ?? false)))
  );
}

/** How near two named places stand to be the same one (m). */
const SAME_PLACE_M = 120;

/** The shot `zeige` takes: marking where the places stand in the
 *  picture already (asked for, or no shot named), else the one asked. */
async function shotFor(
  scene: AskScene,
  asked: ReturnType<typeof shotOf>,
  places: readonly AskTarget[],
  /** false: the camera is sent there (a flag, a layer's stage), never
   *  only marks it */
  mayStay = true
) {
  const mayMark = mayStay && (asked === null || asked === "markieren");
  const there = mayMark && ((await scene.inPicture?.(places)) ?? false);
  return shotToTake(asked, there);
}

/** How long a switched-on layer is waited for to name a stage (its data
 *  loads on the switch-on), and how often it is asked. */
const STAGE_WAIT_MS = 5000;
const STAGE_POLL_MS = 500;

/** Layers the scene names no stage for (a timetable has no place to
 *  stand): not asked at all. */
const NO_STAGES: ReadonlySet<DataLayerKey> = new Set(["tramLayer"]);
/** How far the camera may have gone meanwhile for the flight still to
 *  be the answer's (m): further, the visitor moved it. */
const MOVED_M = 3;

/**
 * Flies to where a layer just switched on is well seen (Regie statt
 * Chat, A3), unless it is in the picture already, a flight is under way,
 * the answer shows places of its own (`answerShows`) or the camera moved
 * since. Waits a little for the layer's data, which loads on the
 * switch-on. The stage is no answer's place: nothing is selected.
 */
export async function showLayerStage(
  scene: AskScene,
  key: DataLayerKey,
  answerShows: () => boolean,
  wait: (ms: number) => Promise<void> = async (ms) => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  }
): Promise<boolean> {
  if (!scene.layerStage || NO_STAGES.has(key)) {
    return false;
  }
  const start = scene.from();
  const moved = () => {
    const now = scene.from();
    return (
      start !== null &&
      now !== null &&
      Math.hypot(now.x - start.x, now.y - start.y) > MOVED_M
    );
  };
  for (let left = STAGE_WAIT_MS; ; left -= STAGE_POLL_MS) {
    if (answerShows() || moved()) {
      return false;
    }
    const stage = await stageNow(scene, key);
    if (stage) {
      if (stage.seen || answerShows() || moved()) {
        return false;
      }
      await showPlaces(
        scene,
        { ziele: [{ name: stage.name, x: stage.x, y: stage.y, h: 6, r: 40 }] },
        undefined,
        true,
        false
      );
      return true;
    }
    if (left <= 0) {
      return false;
    }
    await wait(STAGE_POLL_MS);
  }
}

/** The scene's stage for `key` now. */
async function stageNow(scene: AskScene, key: DataLayerKey) {
  return (await scene.layerStage?.(key)) ?? null;
}
