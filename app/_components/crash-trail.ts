import {
  countAnswer,
  formatAnswer,
  createTrail,
  endedInCrash,
  formatBeat,
  formatEvent,
  formatTrail,
  parseTrail,
  pushBeat,
  pushEvent,
  resumedFor,
} from "@/lib/city/crash-trail";
import type {
  AnswerMeasure,
  Trail,
  TrailBeat,
  TrailEvent,
} from "@/lib/city/crash-trail";
import { STORAGE_KEYS } from "./storage-keys";

/**
 * The crash trail's browser side (the core and why it exists:
 * lib/city/crash-trail.ts). One record per page: started before the
 * renderer exists, written through to local storage on every event and
 * heartbeat, marked clean when the page leaves normally. The record of the
 * previous page is moved aside once per page load, before the new one
 * overwrites it, so the HUD can offer it. Storage can be missing or throw
 * (private mode, a full quota); then there is simply no trail.
 *
 * It also speaks to the console, for reading it from a computer (Safari's
 * Web Inspector on a cabled iPhone): every event as `info`, every
 * heartbeat as `debug`, a crashed previous page in full as `warn` — and
 * `crashTrail.current()` / `crashTrail.previous()` return the report text.
 */

const CURRENT_KEY = STORAGE_KEYS.trail;
const TAG = "[crash-trail]";

declare global {
  interface Window {
    /** The reports as text, for the console (see above). */
    crashTrail?: { current: () => string; previous: () => string };
  }
}
const PREVIOUS_KEY = STORAGE_KEYS.trailPrevious;

/** The query parameters worth a record (the QA knobs, AGENTS.md): anything
 *  else a page was opened with stays out of the trail — it goes into
 *  reports and the crash card's text. */
const TRAIL_QUERY = [
  "scene",
  "thread",
  "block",
  "safety",
  "trail",
  "trace",
  "inspect",
  "depth",
] as const;

/** The path plus the known knobs of `search`, in TRAIL_QUERY's order. */
export function trailUrl(pathname: string, search: string): string {
  const given = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const key of TRAIL_QUERY) {
    const value = given.get(key);
    if (value !== null) {
      kept.set(key, value);
    }
  }
  const query = kept.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** How long one error's repeats are counted, not noted (seconds). */
export const ERROR_REPEAT_S = 10;

/** What a repeated error's count is noted as: a breadcrumb, not a problem
 *  of its own (crash-reports.ts `PROBLEM_KINDS`) — its first note was. */
export const ERROR_REPEATED = "error repeated";

/** The events that may be a page's last word: a pending count goes first
 *  (a page killed in the background, or leaving, keeps it). */
const FLUSHED_BY: ReadonlySet<string> = new Set(["hidden", "pagehide", "end"]);

/**
 * Notes errors, a repeat of the last one within `ERROR_REPEAT_S` of its
 * note counted instead: a throw that comes back every frame would
 * otherwise write the whole record to storage 60 times a second. The
 * count goes out as one `text ×N` (as ERROR_REPEATED) when the text
 * changes, the window has passed, or before an event that may end the
 * record (`noting`: hidden, pagehide, end).
 */
export function errorCoalescer(
  note: (kind: string, text: string) => void,
  now: () => number
): { error: (text: string) => void; noting: (kind: string) => void } {
  let last = { text: "", count: 0, at: Number.NEGATIVE_INFINITY };
  const flush = () => {
    const { text, count } = last;
    last = { text: "", count: 0, at: Number.NEGATIVE_INFINITY };
    if (count > 1) {
      note(ERROR_REPEATED, `${text} ×${count}`);
    }
  };
  return {
    error: (text) => {
      const t = now();
      if (text === last.text && t - last.at < ERROR_REPEAT_S) {
        last.count += 1;
        return;
      }
      flush();
      note("error", text);
      last = { text, count: 1, at: t };
    },
    noting: (kind) => {
      if (FLUSHED_BY.has(kind)) {
        flush();
      }
    },
  };
}

let rotated = false;
let announced = false;
/** Moves the last page's record aside, once per page load. */
function rotate(): void {
  if (rotated) {
    return;
  }
  rotated = true;
  try {
    const last = localStorage.getItem(CURRENT_KEY);
    if (last) {
      localStorage.setItem(PREVIOUS_KEY, last);
      localStorage.removeItem(CURRENT_KEY);
    }
  } catch {
    // No storage: no trail.
  }
}

/** The previous page's record, or null. */
export function previousTrail(): Trail | null {
  rotate();
  try {
    return parseTrail(localStorage.getItem(PREVIOUS_KEY));
  } catch {
    return null;
  }
}

/**
 * The previous record may be a page still open in another tab: every tab
 * writes the one record key, so a second viewer moves the first one's live
 * record aside as if that page had gone. Each page therefore answers for
 * its own record on a channel, and the next page asks before it treats a
 * record as ended — a page that answers is not a crash.
 */
const CHANNEL = "crash-trail";
interface LivenessMessage {
  ask?: string;
  open?: string;
}

/**
 * Answers for the record that started at `startedAt` while the page lives;
 * a page going into the back-forward cache closes its channel (an open one
 * may keep a page out of that cache) and opens it again when restored.
 * Returns the stop.
 */
function answerFor(startedAt: string): () => void {
  if (typeof BroadcastChannel === "undefined") {
    return () => {
      // no channel in this browser: nothing was opened, nothing to stop
    };
  }
  let channel: BroadcastChannel | null = null;
  const open = () => {
    channel = new BroadcastChannel(CHANNEL);
    channel.addEventListener("message", (event: MessageEvent) => {
      if ((event.data as LivenessMessage | null)?.ask === startedAt) {
        channel?.postMessage({ open: startedAt } satisfies LivenessMessage);
      }
    });
  };
  const close = () => {
    channel?.close();
    channel = null;
  };
  const onShow = (event: PageTransitionEvent) => {
    if (event.persisted && !channel) {
      open();
    }
  };
  open();
  addEventListener("pagehide", close);
  addEventListener("pageshow", onShow);
  return () => {
    close();
    removeEventListener("pagehide", close);
    removeEventListener("pageshow", onShow);
  };
}

/**
 * Whether the page that wrote `trail` is still open (it answers within
 * `waitMs`); false where no page can answer (no channel in this browser).
 */
export async function pageStillOpen(
  trail: Trail,
  waitMs = 250
): Promise<boolean> {
  if (typeof BroadcastChannel === "undefined") {
    return false;
  }
  return await new Promise((resolve) => {
    const channel = new BroadcastChannel(CHANNEL);
    const done = (open: boolean) => {
      clearTimeout(timer);
      channel.close();
      resolve(open);
    };
    const timer = setTimeout(() => done(false), waitMs);
    channel.addEventListener("message", (event: MessageEvent) => {
      if ((event.data as LivenessMessage | null)?.open === trail.startedAt) {
        done(true);
      }
    });
    channel.postMessage({ ask: trail.startedAt } satisfies LivenessMessage);
  });
}

/** Forgets the previous page's record (the HUD's card was dismissed). */
export function dismissPreviousTrail(): void {
  try {
    localStorage.removeItem(PREVIOUS_KEY);
  } catch {
    // Nothing to forget.
  }
}

export interface CrashTrail {
  /**
   * The record's start, which names this page: the safety level keeps it
   * with a raise of the page's own (gpu-safety.ts `raisedBy`).
   */
  startedAt: string;
  /** One event: a boot stage, a style switch, an error, a lost device. */
  note: (kind: string, detail?: string) => void;
  /**
   * An error that is no exception of the page's own (three's console
   * errors, three-console.ts): noted as `error`, a repeat counted as
   * the page's own errors are.
   */
  error: (text: string) => void;
  /** One heartbeat (the record adds the time). */
  beat: (beat: Omit<TrailBeat, "t">) => void;
  /**
   * Facts learned after the start: the backend once the renderer is up,
   * the safety level the budget was cut to.
   */
  set: (
    patch: Partial<Pick<Trail, "backend" | "pixelRatio" | "safety">>
  ) => void;
  /**
   * How long ago (s) the page came back from a long stretch in the
   * background, when that is recent (crash-trail.ts `resumedFor`).
   */
  resumedS: () => number | undefined;
  /**
   * One answer of Frag die Stadt, in numbers only (AnswerMeasure): counted
   * for the page summary and noted as an event.
   */
  answer: (measure: AnswerMeasure) => void;
  /** The page leaves normally: the record ends clean. */
  end: () => void;
}

/**
 * Hears every event as it is noted (crash-reports.ts). It runs before the
 * record is written, so what it marks on the trail is kept.
 */
export type TrailListener = (event: TrailEvent, trail: Trail) => void;

/** Starts this page's record; the listeners go with `end`. */
export function startCrashTrail(listener?: TrailListener): CrashTrail {
  rotate();
  const t0 = performance.now();
  const seconds = () => (performance.now() - t0) / 1000;
  const trail = createTrail({
    startedAt: new Date().toISOString(),
    url: trailUrl(location.pathname, location.search),
    userAgent: navigator.userAgent,
    screen: `${screen.width}×${screen.height}@${devicePixelRatio}`,
    deviceMemoryGB: (navigator as Navigator & { deviceMemory?: number })
      .deviceMemory,
    // A tab opened behind another, or restored, starts out of view: it
    // hears no "hidden", and a kill there is no crash in use either.
    hidden: document.visibilityState === "hidden",
  });
  const stopAnswering = answerFor(trail.startedAt);
  // The record's clock stops while the device sleeps; the wall clock goes
  // with every write (when the page was last alive) and with the
  // visibility's events (how long it was away).
  const write = () => {
    trail.lastWall = Date.now();
    try {
      localStorage.setItem(CURRENT_KEY, JSON.stringify(trail));
    } catch {
      // Full or blocked: the trail stops, the viewer does not.
    }
  };
  // (the coalescer notes through `note`, which tells it every event)
  const errors = errorCoalescer((kind, text) => note(kind, text), seconds);
  const note = (kind: string, detail?: string) => {
    errors.noting(kind);
    const event = { t: seconds(), kind, detail: detail?.slice(0, 300) };
    pushEvent(trail, event, Date.now());
    try {
      listener?.(event, trail);
    } catch {
      // A report that fails is no reason to lose the record.
    }
    write();
    console.info(TAG, formatEvent(event));
  };
  const previous = previousTrail();
  // Once per page load (StrictMode mounts the viewer twice in development).
  if (endedInCrash(previous) && !announced) {
    announced = true;
    console.warn(
      `${TAG} the previous page ended unexpectedly:\n${formatTrail(previous)}`
    );
  }
  window.crashTrail = {
    current: () => formatTrail(trail),
    previous: () => {
      const last = previousTrail();
      return last ? formatTrail(last) : "(no previous record)";
    },
  };

  const onError = (event: ErrorEvent) => {
    const error = event.error as unknown;
    const stack =
      error instanceof Error
        ? (error.stack ?? "").split("\n").slice(1, 4).join(" | ")
        : `@${event.filename}:${event.lineno}`;
    errors.error(`${event.message} ${stack}`);
  };
  const onRejection = (event: PromiseRejectionEvent) =>
    note(
      "rejection",
      event.reason instanceof Error
        ? event.reason.message
        : String(event.reason)
    );
  // A kill in the background is the system reclaiming the page, not a
  // crash in use: the state says which it was.
  const onVisibility = () => {
    trail.state = document.hidden ? "hidden" : "running";
    note(document.hidden ? "hidden" : "visible");
  };
  const onPageHide = () => {
    trail.state = "clean";
    note("pagehide");
  };
  addEventListener("error", onError);
  addEventListener("unhandledrejection", onRejection);
  document.addEventListener("visibilitychange", onVisibility);
  addEventListener("pagehide", onPageHide);
  // Back from the bfcache: the page is in use again.
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) {
      trail.state = "running";
      note("pageshow");
    }
  };
  addEventListener("pageshow", onPageShow);
  note("start");

  return {
    startedAt: trail.startedAt,
    note,
    error: (text) => errors.error(text.slice(0, 300)),
    beat: (beat) => {
      const entry = { t: seconds(), ...beat };
      pushBeat(trail, entry);
      write();
      console.debug(TAG, formatBeat(entry));
    },
    set: (patch) => {
      Object.assign(trail, patch);
      write();
      console.info(TAG, JSON.stringify(patch));
    },
    resumedS: () => resumedFor(trail, seconds()),
    answer: (measure) => {
      countAnswer(trail, measure);
      note("answer", formatAnswer(measure));
    },
    end: () => {
      trail.state = "clean";
      note("end");
      stopAnswering();
      removeEventListener("error", onError);
      removeEventListener("unhandledrejection", onRejection);
      document.removeEventListener("visibilitychange", onVisibility);
      removeEventListener("pagehide", onPageHide);
      removeEventListener("pageshow", onPageShow);
    },
  };
}
