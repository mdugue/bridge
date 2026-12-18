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
 * Two of three's errors are echoes: an uncaptured GPU error and a lost
 * device reach the page through the renderer's `onError` and
 * `onDeviceLost`, which create-app's `traceRenderer` notes (`gpu-error`,
 * `device-lost`) before three's own handlers print the same words
 * through here. Noted again as an `error`, each GPU error was two
 * reports (Sentry CITY-WALK-1B and -1C beside -M and -G) and took two of
 * the page's few (`PROBLEMS_PER_PAGE`), so the third error of a lost
 * device's cascade never got its own. They are printed, not noted.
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

/** three's line for what the renderer's callbacks said already: its
 *  default `onError` ("Uncaptured <api> <type>") and `onDeviceLost`
 *  ("<api> Device Lost", which carries a `THREE.` of its own). */
const BACKEND_ECHO =
  /^(?:THREE\.)+WebGPURenderer: (?:Uncaptured |\S+ Device Lost)/u;

/** Whether one of three's errors only repeats a GPU error or a device
 *  loss the trail noted from the renderer's callback. */
export function isBackendEcho(text: string): boolean {
  return BACKEND_ECHO.test(text);
}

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
 * note; not the renderer callbacks' echoes, `isBackendEcho`) as well as
 * to the console function that was there before, or the console. Returns the undo, which puts that function back. A route
 * set while another app's is still in place (StrictMode's second mount,
 * a reload's new app before the old one's teardown) replaces it instead
 * of passing on to it, so an error is noted once.
 */
export function routeThreeErrors(
  noteError: (text: string) => void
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
        if (!isBackendEcho(text)) {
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
