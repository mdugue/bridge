/**
 * The *Entwurf*'s sight lines as one moves (ADR 0054): while the page
 * wants them, the scene works them out from where the camera is, over and
 * over as it moves and once more when it stands, and reports each round.
 * A round is a few hundred rays; the 10 Hz tick gives it a few
 * milliseconds at a time and goes on with it at the next, so a walk never
 * waits for it. Nothing is worked out unasked: the page names the
 * landmarks (`setPlaces`) while it shows the lines and takes them back
 * after.
 */
import type { SitePoint } from "@/lib/city/ask-view";
import { joinSight, sameEye } from "@/lib/city/design-sight";
import type { SightPlace, SightView } from "@/lib/city/design-sight";
import type { DesignSight } from "./design-sight-rays";

/** What one tick gives the round under way (ms): less while the view
 *  moves, whose frames come first. */
const MOVING_MS = 3;
const STANDING_MS = 8;
/** Ticks between two rounds the stream asks of a still view. */
const DIRTY_TICKS = 5;

export interface SightWatchDeps {
  eye: () => SitePoint;
  study: DesignSight["study"];
  report: (view: SightView | null) => void;
  /** the clock the ticks are measured by (ms) */
  now?: () => number;
}

export interface SightWatch {
  /** the landmarks asked for, null: none are */
  setPlaces: (places: readonly SightPlace[] | null) => void;
  /** a design, a tile or a BVH came or went */
  invalidate: () => void;
  /** another design in the city: a new round is due at once */
  restart: () => void;
  /** other files, or one moved: what was worked out holds no more, for
   *  the ones the scene does not hold either */
  forget: () => void;
  /** the 10 Hz tick; `moving`: the view is under way */
  tick: (moving: boolean) => void;
}

export function createSightWatch({
  eye,
  study,
  report,
  now = () => performance.now(),
}: SightWatchDeps): SightWatch {
  let places: readonly SightPlace[] | null = null;
  let round: NonNullable<ReturnType<DesignSight["study"]>> | null = null;
  /** where the last round began, null: one is due at once */
  let from: SitePoint | null = null;
  let dirty = false;
  let wait = 0;
  /** what was reported last, null: nothing stands */
  let told: SightView | null = null;
  const tell = (view: SightView | null) => {
    if (view || told) {
      // (a phone holds one design: what the others did from here is kept)
      told = view && joinSight(told, view);
      report(told);
    }
  };

  const restart = () => {
    round = null;
    from = null;
  };
  const due = (at: SitePoint): boolean => {
    wait = Math.max(0, wait - 1);
    return !(from && sameEye(at, from)) || (dirty && wait === 0);
  };
  /** begins a round from where the eye is, if one is due */
  const begin = (wanted: readonly SightPlace[]) => {
    const at = eye();
    if (!due(at)) {
      return;
    }
    from = at;
    dirty = false;
    wait = DIRTY_TICKS;
    round = study(wanted, at);
    if (!round) {
      tell(null);
    }
  };

  return {
    setPlaces: (next) => {
      places = next;
      restart();
      if (!next) {
        tell(null);
      }
    },
    invalidate: () => {
      dirty = true;
    },
    restart,
    forget: () => {
      restart();
      tell(null);
    },
    tick: (moving) => {
      if (!places) {
        return;
      }
      if (!round) {
        begin(places);
      }
      const end = now() + (moving ? MOVING_MS : STANDING_MS);
      while (round) {
        const step = round.run.next();
        if (step.done && from) {
          tell({ eye: from, names: round.names, studies: step.value });
          round = null;
        } else if (now() >= end) {
          return;
        }
      }
    },
  };
}
