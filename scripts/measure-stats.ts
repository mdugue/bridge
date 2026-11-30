/**
 * The arithmetic of `bun run measure` (scripts/measure.ts): what one run of
 * a scenario cost, from the raw samples the browser read gave
 * (e2e/measure.spec.ts) — the page's own heartbeats (lib/city/crash-trail.ts
 * `TrailBeat`: frame times, bytes held), the operating system's word on
 * each of the browser's processes (CPU seconds, resident memory) and the
 * bytes the network delivered — then the runs of a scenario set beside each
 * other, and two measurements compared. Pure: no browser, no files.
 *
 * A figure is a median over runs with its lowest and highest run beside
 * it; two measurements differ only where their ranges do not overlap. A
 * difference inside the ranges is the weather, and is said to be.
 */
import type { TrailBeat } from "../lib/city/crash-trail";

/** One of the browser's processes, as the system saw it at `t` (s). */
export interface ProcessSample {
  /** CPU seconds the process has used since it started */
  cpuS: number;
  pid: number;
  /** resident memory, MB; none where the system was not asked (a phone) */
  rssMB?: number;
  t: number;
  /** Chromium's own name for it: browser, renderer, GPU, utility … */
  type: string;
}

/** What one run of a scenario left (the spec's `<scenario>.run<n>.json`). */
export interface MeasuredRun {
  /** the GPU the page drew with */
  adapter: string;
  /** the heartbeats inside the measured window, oldest first */
  beats: TrailBeat[];
  device: string;
  /** the page's notes inside the window: a governor step, a resolution
   *  step, a lost GPU — a run with one measured something else */
  events: { detail?: string; kind: string; t: number }[];
  /** the boot's milestones, seconds since the page started */
  firsts: Record<string, number>;
  /** what the network delivered until the window ended */
  network: { bytes: number; requests: number };
  processes: ProcessSample[];
  run: number;
  scenario: string;
  /** CSS size × devicePixelRatio, as the page noted it */
  screen: string;
  /** the trace recorded beside it, if one was */
  trace?: string;
  url: string;
  userAgent: string;
  /** the measured window's length (s) */
  windowS: number;
}

/** The figures of one run, by name; a figure the run could not give is
 *  left out (no timestamp queries: no `gpuMs`). */
export type Figures = Record<string, number>;

/** What each figure is, in the order they are printed: its unit, and
 *  whether more of it is the cost (every one but the frame rate). */
export const FIGURES: Readonly<
  Record<string, { lowerIsBetter: boolean; unit: string; what: string }>
> = {
  fps: { unit: "1/s", lowerIsBetter: false, what: "frames drawn a second" },
  cpuMs: { unit: "ms", lowerIsBetter: true, what: "scene thread per frame" },
  cpuMaxMs: { unit: "ms", lowerIsBetter: true, what: "its slowest frame" },
  renderMs: { unit: "ms", lowerIsBetter: true, what: "the render call" },
  gpuMs: { unit: "ms", lowerIsBetter: true, what: "GPU per frame" },
  gpuLoadPct: {
    unit: "%",
    lowerIsBetter: true,
    what: "GPU busy (its time per frame × frames a second)",
  },
  sceneLoadPct: {
    unit: "%",
    lowerIsBetter: true,
    what: "scene thread busy (its time per frame × frames a second)",
  },
  rendererCpuPct: {
    unit: "%",
    lowerIsBetter: true,
    what: "the page's processes, of one core (the system's count)",
  },
  gpuProcessCpuPct: {
    unit: "%",
    lowerIsBetter: true,
    what: "the GPU process's CPU, of one core",
  },
  browserCpuPct: {
    unit: "%",
    lowerIsBetter: true,
    what: "every process of the browser, of one core",
  },
  heldMB: { unit: "MB", lowerIsBetter: true, what: "GPU bytes three holds" },
  gpuMB: { unit: "MB", lowerIsBetter: true, what: "the scene's GPU estimate" },
  cacheMB: { unit: "MB", lowerIsBetter: true, what: "the tile cache" },
  rasterMB: { unit: "MB", lowerIsBetter: true, what: "raster textures" },
  cpuMB: { unit: "MB", lowerIsBetter: true, what: "tiles' typed arrays" },
  heapMB: { unit: "MB", lowerIsBetter: true, what: "the JS heap" },
  rendererRssMB: {
    unit: "MB",
    lowerIsBetter: true,
    what: "the page's processes, resident (the system's count)",
  },
  gpuProcessRssMB: {
    unit: "MB",
    lowerIsBetter: true,
    what: "the GPU process, resident",
  },
  browserRssMB: {
    unit: "MB",
    lowerIsBetter: true,
    what: "every process of the browser, resident",
  },
  drawMP: { unit: "MP", lowerIsBetter: true, what: "pixels a frame draws" },
  calls: { unit: "", lowerIsBetter: true, what: "draw calls a frame" },
  triangles: { unit: "", lowerIsBetter: true, what: "triangles a frame" },
  firstFrameS: { unit: "s", lowerIsBetter: true, what: "to the first frame" },
  loadedS: { unit: "s", lowerIsBetter: true, what: "to everything in view" },
  networkMB: { unit: "MB", lowerIsBetter: true, what: "delivered bytes" },
};

const round = (n: number, digits = 2): number => {
  const scale = 10 ** digits;
  return Math.round(n * scale) / scale;
};

export function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

const peak = (values: readonly (number | undefined)[]): number | undefined => {
  const given = values.filter((v): v is number => v !== undefined);
  return given.length > 0 ? Math.max(...given) : undefined;
};

/** The beats' frame times, each beat weighed by the frames it timed. */
function frameTimes(beats: readonly TrailBeat[]): Figures {
  const timed = beats.filter((b) => (b.timedFrames ?? 0) > 0);
  const frames = timed.reduce((sum, b) => sum + (b.timedFrames ?? 0), 0);
  if (frames === 0) {
    return {};
  }
  const mean = (of: (b: TrailBeat) => number | undefined): number =>
    timed.reduce((sum, b) => sum + (of(b) ?? 0) * (b.timedFrames ?? 0), 0) /
    frames;
  const withGpu = timed.filter((b) => b.gpuMs !== undefined);
  const out: Figures = {
    cpuMs: mean((b) => b.cpuMs),
    cpuMaxMs: Math.max(...timed.map((b) => b.cpuMaxMs ?? 0)),
    renderMs: mean((b) => b.renderMs),
  };
  if (withGpu.length > 0) {
    out.gpuMs =
      withGpu.reduce((sum, b) => sum + (b.gpuMs ?? 0), 0) / withGpu.length;
  }
  return out;
}

/** The processes' CPU and memory over the window, by Chromium's type:
 *  the CPU seconds each used between its first and last sample, as a
 *  share of one core; the most memory the type held at one moment. */
function processFigures(samples: readonly ProcessSample[]): Figures {
  const byPid = new Map<number, ProcessSample[]>();
  for (const sample of samples) {
    byPid.set(sample.pid, [...(byPid.get(sample.pid) ?? []), sample]);
  }
  const cpu = new Map<string, number>();
  let spanS = 0;
  for (const own of byPid.values()) {
    const first = own[0];
    const last = own.at(-1) ?? first;
    spanS = Math.max(spanS, last.t - first.t);
    cpu.set(first.type, (cpu.get(first.type) ?? 0) + last.cpuS - first.cpuS);
  }
  if (spanS <= 0) {
    return {};
  }
  const share = (seconds: number): number => (100 * seconds) / spanS;
  // memory: the types' totals at each moment, then the highest moment
  const moments = new Map<number, Map<string, number>>();
  for (const sample of samples) {
    if (sample.rssMB !== undefined) {
      const at = moments.get(sample.t) ?? new Map<string, number>();
      at.set(sample.type, (at.get(sample.type) ?? 0) + sample.rssMB);
      moments.set(sample.t, at);
    }
  }
  const rss = (type?: string): number | undefined =>
    peak(
      [...moments.values()].map((at) =>
        type === undefined
          ? [...at.values()].reduce((sum, mb) => sum + mb, 0)
          : at.get(type)
      )
    );
  const out: Figures = {
    rendererCpuPct: share(cpu.get("renderer") ?? 0),
    gpuProcessCpuPct: share(cpu.get("GPU") ?? 0),
    browserCpuPct: share([...cpu.values()].reduce((sum, s) => sum + s, 0)),
  };
  const memory = {
    rendererRssMB: rss("renderer"),
    gpuProcessRssMB: rss("GPU"),
    browserRssMB: rss(),
  };
  for (const [name, value] of Object.entries(memory)) {
    if (value !== undefined) {
      out[name] = value;
    }
  }
  return out;
}

/** What one run cost, figure by figure. */
export function runFigures(run: MeasuredRun): Figures {
  const { beats } = run;
  const out: Figures = {
    ...frameTimes(beats),
    ...processFigures(run.processes),
  };
  if (beats.length > 0) {
    out.fps = median(beats.map((b) => b.fps));
    out.calls = median(beats.map((b) => b.calls));
    out.triangles = median(beats.map((b) => b.triangles));
    if (out.gpuMs !== undefined) {
      out.gpuLoadPct = (out.gpuMs * out.fps) / 10;
    }
    if (out.cpuMs !== undefined) {
      out.sceneLoadPct = (out.cpuMs * out.fps) / 10;
    }
  }
  const peaks = {
    heldMB: peak(beats.map((b) => b.heldMB)),
    gpuMB: peak(beats.map((b) => b.gpuMB)),
    cacheMB: peak(beats.map((b) => b.cacheMB)),
    rasterMB: peak(beats.map((b) => b.rasterMB)),
    cpuMB: peak(beats.map((b) => b.cpuMB)),
    heapMB: peak(beats.map((b) => b.heapMB)),
    drawMP: peak(beats.map((b) => b.drawMP)),
    firstFrameS: run.firsts["first frame"],
    loadedS: run.firsts.loaded,
  };
  for (const [name, value] of Object.entries(peaks)) {
    if (value !== undefined) {
      out[name] = value;
    }
  }
  if (run.scenario === "boot") {
    out.networkMB = run.network.bytes / 1e6;
  }
  return out;
}

/** A figure over a scenario's runs. */
export interface Spread {
  max: number;
  median: number;
  min: number;
  runs: number;
}

/** The runs of one scenario, each figure as its spread. */
export function summarise(
  runs: readonly MeasuredRun[]
): Record<string, Spread> {
  const perRun = runs.map(runFigures);
  const out: Record<string, Spread> = {};
  for (const name of Object.keys(FIGURES)) {
    const values = perRun.flatMap((f) => (name in f ? [f[name]] : []));
    if (values.length > 0) {
      out[name] = {
        median: round(median(values)),
        min: round(Math.min(...values)),
        max: round(Math.max(...values)),
        runs: values.length,
      };
    }
  }
  return out;
}

/** A measurement: every scenario's summary, and what it was read with. */
export interface Measurement {
  adapter: string;
  device: string;
  label: string;
  scenarios: Record<string, Record<string, Spread>>;
  screen: string;
  url: string;
  userAgent: string;
  /** the notes a run's window held (governor steps, resolution steps, a
   *  lost GPU), by scenario: a run with one is not like its siblings */
  windowEvents: Record<string, string[]>;
}

export function measurementOf(
  label: string,
  runs: readonly MeasuredRun[]
): Measurement {
  const scenarios: Measurement["scenarios"] = {};
  const windowEvents: Measurement["windowEvents"] = {};
  for (const name of new Set(runs.map((r) => r.scenario))) {
    const own = runs.filter((r) => r.scenario === name);
    scenarios[name] = summarise(own);
    const notes = own.flatMap((r) =>
      r.events.map((e) => `run ${r.run}: ${e.kind} ${e.detail ?? ""}`.trim())
    );
    if (notes.length > 0) {
      windowEvents[name] = notes;
    }
  }
  const [first] = runs;
  return {
    label,
    device: first?.device ?? "",
    adapter: first?.adapter ?? "",
    screen: first?.screen ?? "",
    userAgent: first?.userAgent ?? "",
    url: first?.url ?? "",
    scenarios,
    windowEvents,
  };
}

/** One figure of one scenario, base against head. */
export interface Change {
  base: Spread;
  /** the two ranges do not overlap: more than the runs' own spread */
  beyondNoise: boolean;
  figure: string;
  head: Spread;
  /** the head's median against the base's, in percent (−50: half) */
  percent: number;
  scenario: string;
}

/** Every figure both measurements have, scenario by scenario. */
export function compare(base: Measurement, head: Measurement): Change[] {
  const out: Change[] = [];
  for (const [scenario, figures] of Object.entries(base.scenarios)) {
    for (const [figure, a] of Object.entries(figures)) {
      const b = head.scenarios[scenario]?.[figure];
      if (b && a.median !== 0) {
        out.push({
          scenario,
          figure,
          base: a,
          head: b,
          percent: round((100 * (b.median - a.median)) / a.median, 1),
          beyondNoise: b.max < a.min || b.min > a.max,
        });
      }
    }
  }
  return out;
}

const spreadText = (s: Spread): string =>
  s.runs > 1 ? `${s.median} (${s.min}–${s.max})` : `${s.median}`;

/** A measurement as Markdown: a table a scenario. */
export function formatMeasurement(m: Measurement): string {
  const lines = [
    `# ${m.label}`,
    "",
    `${m.device} · ${m.adapter} · ${m.screen}`,
    m.userAgent,
    m.url,
  ];
  for (const [scenario, figures] of Object.entries(m.scenarios)) {
    lines.push(
      "",
      `## ${scenario}`,
      "",
      "| figure | median (min–max) | |",
      "|---|--:|---|"
    );
    for (const [name, spread] of Object.entries(figures)) {
      const { unit, what } = FIGURES[name];
      lines.push(`| ${name} | ${spreadText(spread)} ${unit} | ${what} |`);
    }
    for (const note of m.windowEvents[scenario] ?? []) {
      lines.push("", `- in the window — ${note}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

/** A comparison as Markdown; a change inside the runs' spread is marked
 *  as such instead of being given a sign. */
export function formatComparison(
  base: Measurement,
  head: Measurement,
  changes: readonly Change[]
): string {
  const lines = [
    `# ${base.label} → ${head.label}`,
    "",
    `base: ${base.device} · ${base.adapter} · ${base.screen}`,
    `head: ${head.device} · ${head.adapter} · ${head.screen}`,
  ];
  if (base.adapter !== head.adapter || base.screen !== head.screen) {
    lines.push(
      "",
      "**Not the same device or screen: the figures do not compare.**"
    );
  }
  for (const scenario of new Set(changes.map((c) => c.scenario))) {
    lines.push(
      "",
      `## ${scenario}`,
      "",
      "| figure | base | head | change |",
      "|---|--:|--:|--:|"
    );
    for (const c of changes.filter((x) => x.scenario === scenario)) {
      const sign = c.percent > 0 ? "+" : "";
      const change = c.beyondNoise
        ? `**${sign}${c.percent} %**`
        : `within the runs' spread (${sign}${c.percent} %)`;
      const { unit } = FIGURES[c.figure];
      lines.push(
        `| ${c.figure} | ${spreadText(c.base)} ${unit} | ${spreadText(c.head)} ${unit} | ${change} |`
      );
    }
  }
  return `${lines.join("\n")}\n`;
}
