import { getConsoleFunction, setConsoleFunction } from "three/webgpu";

/**
 * three's own errors into the crash trail. three reports what fails
 * inside it — a render pipeline whose creation failed, with WebGPU's
 * reason — only through its console function (`error()` in three's
 * utils), never to `renderer.onError`. The trail then saw only what came
 * after: "Invalid RenderPipeline … is invalid due to a previous error"
 * (Sentry CITY-WALK-S), never the error before it. So three's `error`
 * calls are noted too, as text, and still printed as three prints them.
 * Its `log` and `warn` (deprecations, once-a-session hints) stay on the
 * console only.
 *
 * One of three's errors is no problem of the page's: the frame meter's
 * GPU time is read back from a mapped buffer, and a read-back the browser
 * refuses — Safari on return from the background, the mapping asked for
 * before the page was hidden (Sentry CITY-WALK-18) — three catches and
 * answers with its last value, which the meter drops. It is noted as
 * what it is (`READBACK_KIND`), a breadcrumb for whatever is reported
 * next, not as an error with a report of its own.
 */

/** three's console function: a kind, its `THREE.`-prefixed message, the
 *  rest of what it was called with. */
type ConsoleFunction = Parameters<typeof setConsoleFunction>[0];

/** One of three's console calls as a line of text: its message and the
 *  parameters that read as text (an error's message, a string, a
 *  number); an object three hands along for the console is left out. */
export function threeErrorText(message: string, params: unknown[]): string {
  const parts = [message];
  for (const param of params) {
    if (typeof param === "string" || typeof param === "number") {
      parts.push(String(param));
    } else if (param instanceof Error) {
      parts.push(param.message);
    }
  }
  return parts.join(" ");
}

/** The trail's kind for a GPU-time read-back three caught: no problem
 *  kind (lib/city/crash-reports.ts), so a breadcrumb only. */
export const READBACK_KIND = "gpu-time unread";

/** Whether one of three's errors is its timestamp pool's caught
 *  read-back (WebGPUTimestampQueryPool: "Error resolving queries:", which
 *  r188 prefixes with the pool's name). */
export function isRefusedReadback(text: string): boolean {
  return REFUSED_READBACK.test(text);
}
const REFUSED_READBACK =
  /^THREE\.(?:WebGPUTimestampQueryPool: )?Error resolving queries:/u;

/** What three itself prints without a console function (utils.js). */
function print(
  type: "log" | "warn" | "error",
  message: string,
  params: unknown[]
): void {
  const write = { error: console.error, warn: console.warn, log: console.info }[
    type
  ];
  const [first] = params as [
    { isStackTrace?: boolean; getError?: (m: string) => Error } | undefined,
  ];
  if (first?.isStackTrace && first.getError) {
    write(first.getError(message));
  } else {
    write(message, ...params);
  }
}

/** The routes this module set, each with the function it passes on to. */
const routes = new WeakMap<ConsoleFunction, ConsoleFunction | null>();

/**
 * Routes three's errors to `noteError` (the trail's coalescing error
 * note) — a refused GPU-time read-back to `noteAside` under
 * `READBACK_KIND` instead — as well as to the console function that was
 * there before, or the console. Returns the undo, which puts that
 * function back. A route set while another app's is still in place
 * (StrictMode's second mount, a reload's new app before the old one's
 * teardown) replaces it instead of passing on to it, so an error is noted
 * once.
 */
export function routeThreeErrors(
  noteError: (text: string) => void,
  noteAside?: (kind: string, text: string) => void
): () => void {
  // three's own is null until one is set (its typing says otherwise)
  let before = getConsoleFunction() as ConsoleFunction | null;
  while (before && routes.has(before)) {
    before = routes.get(before) ?? null;
  }
  const routed: ConsoleFunction = (type, message, ...params) => {
    if (type === "error") {
      try {
        const text = threeErrorText(message, params);
        if (isRefusedReadback(text)) {
          noteAside?.(READBACK_KIND, text);
        } else {
          noteError(text);
        }
      } catch {
        // A trail that fails is no reason to lose the console line.
      }
    }
    if (before) {
      before(type, message, ...params);
    } else {
      print(type, message, params);
    }
  };
  routes.set(routed, before);
  setConsoleFunction(routed);
  return () => {
    if (getConsoleFunction() === routed) {
      // three takes no null back: printing as three does is the same
      setConsoleFunction(
        before ?? ((type, message, ...params) => print(type, message, params))
      );
    }
  };
}
