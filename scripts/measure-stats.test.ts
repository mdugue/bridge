import { describe, expect, test } from "bun:test";
import type { TrailBeat } from "../lib/city/crash-trail";
import {
  compare,
  FIGURES,
  formatComparison,
  formatMeasurement,
  measurementOf,
  median,
  runFigures,
  summarise,
} from "./measure-stats";
import type { MeasuredRun, ProcessSample } from "./measure-stats";

/** A heartbeat as the page writes one, with the fields a figure reads. */
const beat = (t: number, over: Partial<TrailBeat> = {}): TrailBeat => ({
  t,
  frames: 120,
  fps: 60,
  gpuMB: 300,
  heldMB: 400,
  calls: 200,
  triangles: 1_000_000,
  cities: 4,
  dressings: 3,
  style: "pastel",
  mode: "walk",
  heightM: 1.7,
  cpuMs: 4,
  cpuMaxMs: 9,
  renderMs: 3,
  timedFrames: 120,
  gpuMs: 8,
  ...over,
});

/** A process sampled each second: `cpu` core seconds a second, `mb` held. */
const samples = (
  type: string,
  pid: number,
  cpu: number,
  mb: number,
  seconds = 10
): ProcessSample[] =>
  Array.from({ length: seconds + 1 }, (_, t) => ({
    t,
    pid,
    type,
    cpuS: 5 + cpu * t,
    rssMB: mb + t,
  }));

const run = (over: Partial<MeasuredRun> = {}): MeasuredRun => ({
  scenario: "walk",
  run: 1,
  device: "desktop",
  adapter: "apple / metal-3",
  screen: "1920×1080@2",
  userAgent: "Chrome",
  url: "https://city.test/dresden",
  windowS: 10,
  beats: [beat(2), beat(4), beat(6)],
  events: [],
  firsts: { "first frame": 2.5, loaded: 6 },
  network: { bytes: 4_000_000, requests: 40 },
  processes: [
    ...samples("renderer", 11, 0.5, 600),
    ...samples("GPU", 12, 0.25, 300),
    ...samples("browser", 10, 0.05, 200),
  ],
  ...over,
});

describe("a run's figures", () => {
  test("frame times are means over the frames, not over the beats", () => {
    const figures = runFigures(
      run({
        beats: [
          beat(2, { cpuMs: 2, timedFrames: 300 }),
          beat(4, { cpuMs: 10, timedFrames: 100 }),
        ],
      })
    );
    // (2 × 300 + 10 × 100) / 400
    expect(figures.cpuMs).toBe(4);
    expect(figures.cpuMaxMs).toBe(9);
  });

  test("the loads are a time per frame times the frames a second", () => {
    const figures = runFigures(run());
    // 8 ms of GPU a frame at 60 frames: 480 ms of each second
    expect(figures.gpuLoadPct).toBe(48);
    expect(figures.sceneLoadPct).toBe(24);
  });

  test("a browser without timestamp queries has no GPU time, and says none", () => {
    const figures = runFigures(
      run({
        beats: [beat(2, { gpuMs: undefined }), beat(4, { gpuMs: undefined })],
      })
    );
    expect("gpuMs" in figures).toBe(false);
    expect("gpuLoadPct" in figures).toBe(false);
    expect(figures.cpuMs).toBe(4);
  });

  test("the system's count: CPU as a share of one core, memory at its highest moment", () => {
    const figures = runFigures(
      run({
        processes: [
          ...samples("renderer", 11, 0.5, 600),
          ...samples("renderer", 13, 0.25, 100),
          ...samples("GPU", 12, 0.25, 300),
        ],
      })
    );
    // two renderers: 0.5 + 0.25 core seconds a second
    expect(figures.rendererCpuPct).toBeCloseTo(75, 6);
    expect(figures.gpuProcessCpuPct).toBeCloseTo(25, 6);
    expect(figures.browserCpuPct).toBeCloseTo(100, 6);
    // at the last second each holds ten more than at the first
    expect(figures.rendererRssMB).toBe(720);
    expect(figures.gpuProcessRssMB).toBe(310);
    expect(figures.browserRssMB).toBe(1030);
  });

  test("a phone's processes have CPU and no memory", () => {
    const figures = runFigures(
      run({
        processes: samples("renderer", 11, 0.5, 0).map(
          ({ rssMB: _gone, ...rest }) => rest
        ),
      })
    );
    expect(figures.rendererCpuPct).toBeCloseTo(50, 6);
    expect("rendererRssMB" in figures).toBe(false);
  });

  test("the bytes held are the window's highest, the boot's milestones its own", () => {
    const figures = runFigures(
      run({
        scenario: "boot",
        beats: [beat(2, { heldMB: 380 }), beat(4, { heldMB: 455 }), beat(6)],
      })
    );
    expect(figures.heldMB).toBe(455);
    expect(figures.firstFrameS).toBe(2.5);
    expect(figures.loadedS).toBe(6);
    expect(figures.networkMB).toBe(4);
    // only the boot counts the network: the others open at a view
    expect("networkMB" in runFigures(run())).toBe(false);
  });

  test("every figure a run gives is one the table names", () => {
    for (const name of Object.keys(runFigures(run({ scenario: "boot" })))) {
      expect(Object.keys(FIGURES)).toContain(name);
    }
  });
});

/** Runs whose scene took `cpu[i]` ms a frame. */
const runs = (cpu: number[]) =>
  cpu.map((ms, i) =>
    run({
      run: i + 1,
      beats: [beat(2, { cpuMs: ms }), beat(4, { cpuMs: ms })],
    })
  );

describe("runs beside each other", () => {
  test("a figure is its median, with the lowest and the highest run", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(summarise(runs([5, 4, 9])).cpuMs).toEqual({
      median: 5,
      min: 4,
      max: 9,
      runs: 3,
    });
  });

  test("two measurements differ only where their ranges do not overlap", () => {
    const base = measurementOf("main", runs([10, 11, 12]));
    const halved = measurementOf("head", runs([5, 5.5, 6]));
    const same = measurementOf("head", runs([9.5, 11, 12.5]));
    const of = (m: typeof base) =>
      compare(base, m).find((c) => c.figure === "cpuMs");
    expect(of(halved)).toMatchObject({ percent: -50, beyondNoise: true });
    expect(of(same)).toMatchObject({ percent: 0, beyondNoise: false });
    const text = formatComparison(base, halved, compare(base, halved));
    expect(text).toContain("**-50 %**");
    expect(formatComparison(base, same, compare(base, same))).toContain(
      "within the runs' spread"
    );
  });

  test("a governor step in a run's window is said beside its figures", () => {
    const measured = measurementOf("main", [
      run({ events: [{ t: 3, kind: "memory", detail: "step 1" }] }),
    ]);
    expect(measured.windowEvents.walk).toEqual(["run 1: memory step 1"]);
    expect(formatMeasurement(measured)).toContain("run 1: memory step 1");
  });

  test("another device or screen is no comparison, and the report says so", () => {
    const base = measurementOf("main", runs([10]));
    const other = measurementOf("head", [
      run({ adapter: "intel / gen-12", beats: [beat(2), beat(4)] }),
    ]);
    expect(formatComparison(base, other, compare(base, other))).toContain(
      "do not compare"
    );
  });
});
