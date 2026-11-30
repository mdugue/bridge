/**
 * Measures what the viewer costs a real browser on real hardware: its
 * frame times, the GPU's, the bytes it holds and the CPU and memory the
 * system charges the browser's processes, over fixed scenarios (boot,
 * standing still, a walk, a high and a low flight, the night), several
 * runs each. The browser read is e2e/measure.spec.ts, the arithmetic
 * scripts/measure-stats.ts; this file is the door.
 *
 *   bun run measure -- --label main --url https://<the deployed site>
 *   bun run measure -- --label pr358 --url https://<the PR's preview>
 *   bun run measure -- --compare measure/main measure/pr358
 *
 *   --label <name>       the folder under measure/ (required to measure)
 *   --url <origin>       the site to read; without it, a local production
 *                        build is built and served (as the e2e specs do)
 *   --device desktop     the installed Chrome, headed, this machine's GPU
 *            android     Chrome on a phone: `adb forward tcp:9222
 *                        localabstract:chrome_devtools_remote` first
 *   --runs <n>           runs per scenario (default 5)
 *   --scenarios a,b      of boot, still, walk, flight, low, night
 *                        (default all)
 *   --trace              one more run per scenario under Chrome's tracing
 *                        (measure/<label>/<scenario>.trace.json.gz, for
 *                        ui.perfetto.dev); never part of the figures
 *   --site <id>          the city (default dresden)
 *   --query <k=v&…>      more of the page's query (safety=0, scene=lite)
 *   --channel <name>     chrome (default), chrome-beta, msedge …
 *   --software           the cloud container's SwiftShader: checks the
 *                        script, gives no figure
 *   --import <file> --scenario <name>
 *                        an iPhone's record as a run: in Safari's Web
 *                        Inspector, after the scenario by hand,
 *                        `copy(localStorage.getItem("crash-trail"))`
 *   --compare <base> <head>
 *                        two measured folders, figure by figure; a change
 *                        inside the runs' spread is said to be
 *
 * It writes measure/<label>/ (gitignored): every run's raw samples,
 * `summary.json` and `summary.md`. Keep the machine as it is between a
 * base and a head: plugged in, the same window, nothing else drawing.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import nodePath from "node:path";
import { parseTrail } from "../lib/city/crash-trail";
import {
  compare,
  formatComparison,
  formatMeasurement,
  measurementOf,
} from "./measure-stats";
import type { MeasuredRun, Measurement } from "./measure-stats";

const ROOT = nodePath.join(import.meta.dir, "..");
const OUT_ROOT = nodePath.join(ROOT, "measure");

/** An adapter that is no hardware: the browser fell back, or found none. */
const SOFTWARE_ADAPTER = /swiftshader|llvmpipe|basic render|^none$|^unknown$/iu;

const out = (text: string): void => {
  process.stdout.write(text);
};

function fail(message: string): never {
  process.stderr.write(`measure: ${message}\n`);
  process.exit(2);
}

/** The value after `--name`, or none. */
function option(argv: readonly string[], name: string): string | undefined {
  const at = argv.indexOf(`--${name}`);
  return at === -1 ? undefined : argv[at + 1];
}

/** The runs a folder holds (never its traced ones). */
function runsIn(dir: string): MeasuredRun[] {
  if (!existsSync(dir)) {
    fail(`no folder ${dir}`);
  }
  return readdirSync(dir)
    .filter((name) => /\.run\d+\.json$/u.test(name))
    .toSorted()
    .map(
      (name) =>
        JSON.parse(
          readFileSync(nodePath.join(dir, name), "utf-8")
        ) as MeasuredRun
    );
}

/** The folder's summary, written beside its runs. */
function summariseFolder(dir: string, label: string): Measurement {
  const runs = runsIn(dir);
  if (runs.length === 0) {
    fail(`${dir} holds no run`);
  }
  const measurement = measurementOf(label, runs);
  if (
    !measurement.device.startsWith("software") &&
    SOFTWARE_ADAPTER.test(measurement.adapter)
  ) {
    // a figure of this folder would be a rasteriser's, read as a GPU's
    process.stderr.write(
      `measure: the browser drew on "${measurement.adapter}", not on a GPU: these figures say nothing (chrome://gpu says why)\n`
    );
  }
  writeFileSync(
    nodePath.join(dir, "summary.json"),
    `${JSON.stringify(measurement, null, 1)}\n`
  );
  writeFileSync(
    nodePath.join(dir, "summary.md"),
    formatMeasurement(measurement)
  );
  return measurement;
}

/** An iPhone's record (its crash trail, copied from the Web Inspector)
 *  as the next run of `scenario` in `dir`: its last beats, no processes. */
function importTrail(dir: string, file: string, scenario: string): void {
  const trail = parseTrail(readFileSync(file, "utf-8"));
  if (!trail) {
    fail(
      `${file} is not a crash trail (copy(localStorage.getItem("crash-trail")))`
    );
  }
  mkdirSync(dir, { recursive: true });
  const run = runsIn(dir).filter((r) => r.scenario === scenario).length + 1;
  const first = trail.beats[0]?.t ?? 0;
  const last = trail.beats.at(-1)?.t ?? first;
  const measured: MeasuredRun = {
    scenario,
    run,
    device: "imported record",
    adapter: trail.backend,
    screen: trail.screen,
    userAgent: trail.userAgent,
    url: trail.url,
    windowS: last - first,
    beats: trail.beats,
    events: trail.events.filter((e) => e.t >= first && e.t <= last),
    firsts: trail.firsts ?? {},
    network: { bytes: 0, requests: 0 },
    processes: [],
  };
  writeFileSync(
    nodePath.join(dir, `${scenario}.run${run}.json`),
    `${JSON.stringify(measured, null, 1)}\n`
  );
}

/** The browser read: e2e/measure.spec.ts under Playwright. */
function read(dir: string, argv: readonly string[]): void {
  const env: Record<string, string> = { MEASURE_OUT: dir };
  const pass: [string, string][] = [
    ["url", "MEASURE_URL"],
    ["device", "MEASURE_DEVICE"],
    ["runs", "MEASURE_RUNS"],
    ["scenarios", "MEASURE_SCENARIOS"],
    ["site", "MEASURE_SITE"],
    ["query", "MEASURE_QUERY"],
    ["channel", "MEASURE_CHANNEL"],
  ];
  for (const [name, key] of pass) {
    const value = option(argv, name);
    if (value !== undefined) {
      env[key] = value;
    }
  }
  if (argv.includes("--trace")) {
    env.MEASURE_TRACE = "1";
  }
  if (argv.includes("--software")) {
    env.MEASURE_SOFTWARE = "1";
  }
  const done = spawnSync(
    "bunx",
    [
      "playwright",
      "test",
      "e2e/measure.spec.ts",
      "--trace",
      "off",
      "--reporter=line",
    ],
    { cwd: ROOT, env: { ...process.env, ...env }, stdio: "inherit" }
  );
  if (done.status !== 0) {
    fail(`the browser read failed (exit ${done.status})`);
  }
}

function main(argv: readonly string[]): void {
  const at = argv.indexOf("--compare");
  if (at !== -1) {
    const [base, head] = [argv[at + 1], argv[at + 2]];
    if (!(base && head)) {
      fail("--compare takes two folders");
    }
    const a = summariseFolder(base, nodePath.basename(base));
    const b = summariseFolder(head, nodePath.basename(head));
    out(formatComparison(a, b, compare(a, b)));
    return;
  }
  const label = option(argv, "label");
  if (!label) {
    fail("--label <name> (or --compare <base> <head>); see the file's head");
  }
  const dir = nodePath.join(OUT_ROOT, label);
  const imported = option(argv, "import");
  if (imported) {
    const scenario = option(argv, "scenario");
    if (!scenario) {
      fail("--import takes --scenario <name>");
    }
    importTrail(dir, imported, scenario);
  } else {
    mkdirSync(dir, { recursive: true });
    read(dir, argv);
  }
  out(formatMeasurement(summariseFolder(dir, label)));
  out(`\n${nodePath.relative(ROOT, dir)}/summary.md\n`);
}

main(process.argv.slice(2));
