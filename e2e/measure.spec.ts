/**
 * The browser read of `bun run measure` (scripts/measure.ts) — NOT a test,
 * and ignored unless `MEASURE_OUT` names a folder (playwright.config.ts).
 * It drives a real browser on a real GPU through fixed scenarios and
 * leaves, per run, what the instruments said (`<scenario>.run<n>.json`,
 * scripts/measure-stats.ts `MeasuredRun`):
 *
 * - the page's own heartbeats, read from its crash trail in local storage
 *   (lib/city/crash-trail.ts: every 2 s the frame rate, the scene
 *   thread's and the GPU's time per frame, the bytes held) — what every
 *   build writes, a production one too, so no debug hook is needed and the
 *   deployed site can be measured as visitors get it;
 * - the browser's processes by the system's count: CPU seconds
 *   (`SystemInfo.getProcessInfo`) and resident memory (`ps`), each second;
 * - the bytes the network delivered;
 * - with `MEASURE_TRACE=1`, one more run per scenario under Chrome's
 *   tracing (`<scenario>.trace.json.gz`, for Perfetto), kept out of the
 *   figures: tracing costs frames.
 *
 * `MEASURE_DEVICE=desktop` launches the installed Chrome, headed, so the
 * machine's own GPU draws; `android` attaches to Chrome on a phone over
 * `adb forward tcp:9222 localabstract:chrome_devtools_remote`;
 * `MEASURE_SOFTWARE=1` is the container's SwiftShader, to check the script
 * itself, never a figure. An iPhone has no such door: its record is
 * copied from Safari's Web Inspector and read by `measure --import`.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import nodePath from "node:path";
import { test } from "@playwright/test";
import type {
  Browser,
  BrowserContext,
  BrowserType,
  CDPSession,
  Page,
} from "@playwright/test";
import { parseTrail } from "../lib/city/crash-trail";
import type { Trail, TrailBeat } from "../lib/city/crash-trail";
import { parseSnapshot, snapshotHref } from "../lib/city/snapshot";
import type { Snapshot } from "../lib/city/snapshot";
import type { MeasuredRun, ProcessSample } from "../scripts/measure-stats";
import { SWIFTSHADER_WEBGPU } from "./swiftshader-webgpu";

const OUT = process.env.MEASURE_OUT ?? "";
const DEVICE = process.env.MEASURE_DEVICE ?? "desktop";
const SOFTWARE = Boolean(process.env.MEASURE_SOFTWARE);
const SITE = process.env.MEASURE_SITE ?? "dresden";
const RUNS = Number(process.env.MEASURE_RUNS ?? 5);
const TRACE = Boolean(process.env.MEASURE_TRACE);
/** more of the page's query, e.g. `safety=0` */
const QUERY = (process.env.MEASURE_QUERY ?? "").replace(/^\?/u, "");
const CDP_URL = process.env.MEASURE_CDP ?? "http://127.0.0.1:9222";
const CHANNEL = process.env.MEASURE_CHANNEL ?? "chrome";
/** the desktop window (CSS px): the same on every machine */
const WINDOW = process.env.MEASURE_WINDOW ?? "1920,1080";

/** How long the page may take to have everything in view. */
const LOADED_MS = SOFTWARE ? 900_000 : 300_000;
/** The calm between "loaded" and the window: late parts land, the
 *  resolution has had its first say. */
const SETTLE_MS = 6000;
const SAMPLE_MS = 1000;
/** The trail's key in local storage (app/_components/storage-keys.ts). */
const TRAIL_KEY = "crash-trail";
/** The page's notes that make a window unlike its siblings. */
const NOTABLE =
  /memory|resolution|safety|error|failed|stopped|reloading|lost|hidden/u;

const qaView = (name: string): Snapshot => {
  const parsed = parseSnapshot(
    readFileSync(nodePath.join("qa/views", `${name}.json`), "utf-8")
  );
  if (!parsed.ok) {
    throw new Error(`qa/views/${name}.json: ${parsed.reason}`);
  }
  return parsed.snapshot;
};

const hold = async (page: Page, code: string, ms: number): Promise<void> => {
  await page.keyboard.down(code);
  await page.waitForTimeout(ms);
  await page.keyboard.up(code);
};

interface Scenario {
  /** what happens in the window */
  act: (page: Page) => Promise<void>;
  /** the view the page opens at; none: the site's own start */
  view?: () => Snapshot;
  /** the window starts with the navigation and ends once all is loaded */
  whole?: boolean;
}

/**
 * The scenarios. Each opens the page anew (a cold cache), waits until
 * everything in view is loaded, and then measures a window of fixed
 * length — but `boot`, whose window is the load itself.
 *
 * - `boot`: the site's start, from the navigation until loaded.
 * - `still`: twenty seconds at the start view without input (the loop
 *   paces itself down to 30 fps: lib/city/frame-pace.ts).
 * - `walk`: thirty seconds forward along the Hauptstraße at eye level by
 *   day (`night-street`'s pose at noon).
 * - `flight`: thirty seconds forward from 400 m up across the city
 *   (`across-400`): tiles stream in and out.
 * - `low`: thirty seconds forward at 50 m over a park (`park-50`):
 *   where the field's phones died (Sentry's "Page died in use": flying,
 *   about 50 m up).
 * - `night`: the same walk as `walk` at 21:00: lamps, their light on the
 *   walls, no sun shadow.
 */
const SCENARIOS: Record<string, Scenario> = {
  boot: {
    whole: true,
    act: async () => {
      // (the load is the window)
    },
  },
  still: { act: async (page) => await page.waitForTimeout(20_000) },
  walk: {
    view: () => ({
      ...qaView("night-street"),
      date: "2026-06-20T11:00:00.000Z",
    }),
    act: async (page) => await hold(page, "KeyW", 30_000),
  },
  flight: {
    view: () => qaView("across-400"),
    act: async (page) => await hold(page, "KeyW", 30_000),
  },
  low: {
    view: () => qaView("park-50"),
    act: async (page) => await hold(page, "KeyW", 30_000),
  },
  night: {
    view: () => qaView("night-street"),
    act: async (page) => await hold(page, "KeyW", 30_000),
  },
};

const WANTED = (
  process.env.MEASURE_SCENARIOS ?? Object.keys(SCENARIOS).join(",")
)
  .split(",")
  .filter(Boolean);

function urlOf(scenario: Scenario): string {
  const path = `/${SITE}${QUERY ? `?${QUERY}` : ""}`;
  return scenario.view ? snapshotHref(path, scenario.view()) : path;
}

const trailOf = async (page: Page): Promise<Trail | null> =>
  parseTrail(
    await page
      .evaluate((key) => localStorage.getItem(key), TRAIL_KEY)
      .catch(() => null)
  );

/** The resident memory of `pids` by the system's `ps` (MB); nothing on a
 *  phone or where there is no `ps`. */
function residentMB(pids: readonly number[]): Map<number, number> {
  const out = new Map<number, number>();
  if (
    DEVICE !== "desktop" ||
    process.platform === "win32" ||
    pids.length === 0
  ) {
    return out;
  }
  try {
    const text = execFileSync("ps", ["-o", "pid=,rss=", "-p", pids.join(",")], {
      encoding: "utf-8",
    });
    for (const line of text.trim().split("\n")) {
      const [pid, kb] = line.trim().split(/\s+/u).map(Number);
      if (Number.isFinite(pid) && Number.isFinite(kb)) {
        out.set(pid, kb / 1024);
      }
    }
  } catch {
    // a process that ended between the two asks: no memory this second
  }
  return out;
}

/** The browser's processes now. */
async function processesNow(
  cdp: CDPSession,
  t: number
): Promise<ProcessSample[]> {
  const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
  const rss = residentMB(processInfo.map((p) => p.id));
  return processInfo.map((p) => ({
    t,
    pid: p.id,
    type: p.type,
    cpuS: p.cpuTime,
    ...(rss.has(p.id) ? { rssMB: rss.get(p.id) } : {}),
  }));
}

/** Chrome's own trace of a run, for Perfetto. */
async function startTrace(cdp: CDPSession): Promise<() => Promise<Buffer>> {
  await cdp.send("Tracing.start", {
    transferMode: "ReturnAsStream",
    streamFormat: "json",
    streamCompression: "gzip",
    traceConfig: {
      includedCategories: [
        "toplevel",
        "gpu",
        "viz",
        "cc",
        "v8",
        "blink.user_timing",
        "devtools.timeline",
        "disabled-by-default-devtools.timeline.frame",
        "disabled-by-default-memory-infra",
      ],
      // reason: the protocol's types call the dump's config a map of
      // strings; Chrome reads its triggers as a list of objects
      memoryDumpConfig: {
        triggers: [{ mode: "light", periodic_interval_ms: 2000 }],
      } as unknown as Record<string, string>,
    },
  });
  return async () => {
    const done = new Promise<string>((resolve) => {
      cdp.once("Tracing.tracingComplete", (event: { stream?: string }) =>
        resolve(event.stream ?? "")
      );
    });
    await cdp.send("Tracing.end");
    const handle = await done;
    const parts: Buffer[] = [];
    for (;;) {
      const chunk = await cdp.send("IO.read", { handle });
      parts.push(
        Buffer.from(chunk.data, chunk.base64Encoded ? "base64" : "utf-8")
      );
      if (chunk.eof) {
        break;
      }
    }
    await cdp.send("IO.close", { handle });
    return Buffer.concat(parts);
  };
}

interface Rig {
  browser: Browser;
  cdp: CDPSession;
  /** a page with a cold cache */
  open: () => Promise<{ close: () => Promise<void>; page: Page }>;
}

/** A page of a context: a phone's Chrome has one context for all. */
async function coldPage(context: BrowserContext, own: boolean): Promise<Page> {
  const page = await context.newPage();
  if (!own) {
    const session = await context.newCDPSession(page);
    await session.send("Network.clearBrowserCache");
    await session.detach();
  }
  return page;
}

async function rigOf(playwright: { chromium: BrowserType }): Promise<Rig> {
  if (DEVICE === "android") {
    const browser = await playwright.chromium.connectOverCDP(CDP_URL);
    const [context] = browser.contexts();
    return {
      browser,
      cdp: await browser.newBrowserCDPSession(),
      open: async () => {
        const page = await coldPage(context, false);
        return { page, close: async () => await page.close() };
      },
    };
  }
  const browser = SOFTWARE
    ? await playwright.chromium.launch(SWIFTSHADER_WEBGPU)
    : await playwright.chromium.launch({
        channel: CHANNEL,
        headless: false,
        args: [`--window-size=${WINDOW}`],
      });
  return {
    browser,
    cdp: await browser.newBrowserCDPSession(),
    open: async () => {
      // a context of its own: no cache, no storage from the run before
      const context = await browser.newContext(
        SOFTWARE
          ? { viewport: { width: 1280, height: 720 } }
          : { viewport: null }
      );
      const page = await coldPage(context, true);
      return { page, close: async () => await context.close() };
    },
  };
}

/** One run of one scenario. */
async function measure(
  rig: Rig,
  name: string,
  run: number,
  traced: boolean
): Promise<MeasuredRun> {
  const scenario = SCENARIOS[name];
  const { page, close } = await rig.open();
  const network = { bytes: 0, requests: 0 };
  page.on("requestfinished", async (request) => {
    const sizes = await request.sizes().catch(() => null);
    if (sizes) {
      network.bytes += sizes.responseBodySize + sizes.responseHeadersSize;
      network.requests += 1;
    }
  });
  const beats = new Map<number, TrailBeat>();
  const processes: ProcessSample[] = [];
  /** the sampler's state: whether it runs, and the trail it read last */
  const sampled: { last: Trail | null; on: boolean } = {
    last: null,
    on: false,
  };
  const started = Date.now();
  const sampler = async (): Promise<void> => {
    while (sampled.on) {
      const t = (Date.now() - started) / 1000;
      const [trail, now] = await Promise.all([
        trailOf(page),
        processesNow(rig.cdp, t).catch(() => []),
      ]);
      if (trail) {
        sampled.last = trail;
        for (const beat of trail.beats) {
          beats.set(beat.t, beat);
        }
      }
      processes.push(...now);
      await page.waitForTimeout(SAMPLE_MS);
    }
  };
  const begin = async (): Promise<void> => {
    sampled.on = true;
    await sampler();
  };
  let loop: Promise<void> | null = scenario.whole ? begin() : null;
  const stopTrace = traced ? await startTrace(rig.cdp) : null;
  await page.goto(urlOf(scenario));
  // loaded: everything in view has streamed in and is dressed
  const loadedBy = Date.now() + LOADED_MS;
  for (;;) {
    const trail = await trailOf(page);
    if (trail?.firsts?.loaded !== undefined) {
      break;
    }
    if (Date.now() > loadedBy) {
      throw new Error(`${name}: not loaded within ${LOADED_MS / 1000} s`);
    }
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(SETTLE_MS);
  // the window, by the page's own clock (the trail's seconds)
  const clock = async (): Promise<number> =>
    await page.evaluate(() => performance.now() / 1000);
  const from = scenario.whole ? 0 : await clock();
  loop ??= begin();
  await page.bringToFront();
  await scenario.act(page);
  // one more beat (2 s): the window's last frames are in it
  await page.waitForTimeout(2500);
  const to = await clock();
  sampled.on = false;
  await loop;
  const trace = stopTrace ? await stopTrace() : null;
  const trail = sampled.last ?? (await trailOf(page));
  const adapter = await page
    .evaluate(async () => {
      // reason: lib.dom of this TypeScript has no `navigator.gpu`
      const { gpu } = navigator as unknown as {
        gpu?: {
          requestAdapter: () => Promise<{
            info?: Record<string, string>;
          } | null>;
        };
      };
      const found = await gpu?.requestAdapter();
      const info = found?.info;
      return info
        ? [info.vendor, info.architecture, info.device, info.description]
            .filter(Boolean)
            .join(" / ")
        : "none";
    })
    .catch(() => "unknown");
  const url = page.url();
  await close();
  const file = `${name}.trace.json.gz`;
  if (trace) {
    writeFileSync(nodePath.join(OUT, file), trace);
  }
  return {
    scenario: name,
    run,
    device: SOFTWARE ? "software (SwiftShader: no figure)" : DEVICE,
    adapter,
    screen: trail?.screen ?? "",
    userAgent: trail?.userAgent ?? "",
    url,
    windowS: to - from,
    beats: [...beats.values()]
      .filter((b) => b.t >= from && b.t <= to + 0.5)
      .toSorted((a, b) => a.t - b.t),
    events: (trail?.events ?? []).filter(
      (e) => e.t >= from && e.t <= to && NOTABLE.test(e.kind)
    ),
    firsts: trail?.firsts ?? {},
    network,
    processes,
    ...(trace ? { trace: file } : {}),
  };
}

test.describe.configure({ mode: "serial", retries: 0 });

test("measure", async ({ playwright }) => {
  test.setTimeout(0);
  for (const name of WANTED) {
    if (!(name in SCENARIOS)) {
      throw new Error(
        `no scenario "${name}" (known: ${Object.keys(SCENARIOS).join(", ")})`
      );
    }
  }
  mkdirSync(OUT, { recursive: true });
  const rig = await rigOf(playwright);
  try {
    for (const name of WANTED) {
      for (let run = 1; run <= RUNS; run += 1) {
        const measured = await measure(rig, name, run, false);
        writeFileSync(
          nodePath.join(OUT, `${name}.run${run}.json`),
          `${JSON.stringify(measured, null, 1)}\n`
        );
      }
      if (TRACE) {
        // beside the runs, never among them: tracing costs frames
        const traced = await measure(rig, name, 0, true);
        writeFileSync(
          nodePath.join(OUT, `${name}.traced.json`),
          `${JSON.stringify(traced, null, 1)}\n`
        );
      }
    }
  } finally {
    await rig.browser.close();
  }
});
