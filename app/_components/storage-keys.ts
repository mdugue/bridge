/**
 * Every key the viewer keeps in the browser's storage (ADR 0043: the
 * privacy page, app/(legal)/datenschutz/page.mdx, names each one; its
 * test holds it to that). A new key is added here first.
 */
export const STORAGE_KEYS = {
  /** the last picture style (style-memory.ts) */
  style: "bildstil",
  /** the control hints closed (control-hints.tsx) */
  hintsDismissed: "city-walk:hints-dismissed",
  /** the flight's hints closed (control-hints.tsx) */
  flightHintsDismissed: "city-walk:flight-hints-dismissed",
  /** Modell's hints closed (control-hints.tsx) */
  modelHintsDismissed: "city-walk:model-hints-dismissed",
  /** this page's crash trail (crash-trail.ts) */
  trail: "crash-trail",
  /** the previous page's trail (crash-trail.ts) */
  trailPrevious: "crash-trail.previous",
  /** which previous trail was reported (crash-reports.ts) */
  trailReported: "crash-trail.reported",
  /** the visitor's "no" to the reports (report-choice.ts) */
  reportsDeclined: "crash-reports.declined",
  /** the device's safety level (gpu-safety.ts, ADR 0047) */
  gpuSafety: "gpu-safety",
  /** Frag die Stadt's key, where the visitor asked to keep it (ask-key.ts) */
  askKey: "frag-die-stadt",
  /** the voice the visitor picked for reading aloud (ask-voice.ts) */
  voice: "vorlese-stimme",
  /** three's Inspector panel layout, written by three only on
   *  `?inspect=1` (inspector.ts) */
  inspector: "threejs-inspector",
} as const;

/** Session storage: gone with the tab. */
export const SESSION_KEYS = {
  /** the view a GPU recovery returns to (gpu-recovery.ts) */
  gpuRecovery: "gpu-recovery",
  /** Frag die Stadt's key for this tab (ask-key.ts) */
  askKey: "frag-die-stadt",
} as const;
