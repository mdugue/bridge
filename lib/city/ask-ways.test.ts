// ask-ways: the fixed ways on from what an answer changed.
import { describe, expect, test } from "bun:test";
import { hourLater, stateWays, viewSteps } from "./ask-ways";
import { CITY_VIEW_LABEL } from "./city-view-model";

const s = (action: string, ...args: unknown[]) => ({
  ref: CITY_VIEW_LABEL,
  action,
  args,
});

const labelsOf = (...args: Parameters<typeof stateWays>) =>
  stateWays(...args).map((w) => w.label);

describe("stateWays", () => {
  test("nothing changed: no ways", () => {
    expect(stateWays([], null)).toEqual([]);
  });
  test("a style: two others and back to the one before", () => {
    const ways = stateWays([s("setStyle", "comic")], { style: "pastel" });
    expect(ways.map((w) => w.label)).toContain("Stil wie vorher");
    expect(ways).toHaveLength(3);
    const labels = ways.slice(0, 2).map((w) => w.steps?.[0].args?.[0]);
    expect(labels).not.toContain("comic");
    expect(labels).not.toContain("pastel");
    expect(ways[2].steps?.[0].args).toEqual(["pastel"]);
  });
  test("the paper model: the drawing view first, unless it stands already", () => {
    const paper = s("setStyle", "paper");
    const before = { style: "pastel" };
    const ways = stateWays([paper], before);
    expect(ways[0]?.steps).toEqual([s("setMode", "model")]);
    expect(ways).toHaveLength(3);
    expect(labelsOf([paper, s("setTime", "20:00")], before)).toContain(
      "Eine Stunde später"
    );
    for (const there of [
      labelsOf([paper, s("setMode", "Modell")], before),
      labelsOf([paper], { ...before, mode: "model" }),
    ]) {
      expect(there).not.toContain("Als Modell ansehen");
    }
  });
  test("a layer: where to see it and off", () => {
    const ways = stateWays([s("setLayer", "Radverkehr", true)], null);
    expect(ways[0].question).toContain("Radverkehr");
    expect(ways[1].steps?.[0]).toEqual(s("setLayer", "Radverkehr", false));
  });
  test("a time: an hour later and back", () => {
    const ways = stateWays([s("setTime", "20:15")], {
      time: "2026-12-16 14:00",
    });
    expect(ways[0].steps?.[0].args).toEqual(["21:15"]);
    expect(ways[1].steps?.[0].args).toEqual(["2026-12-16 14:00"]);
  });
});

test("hourLater stops at the day's end and reads the clock's forms", () => {
  expect(hourLater("2026-06-21 23:30")).toBeNull();
  expect(hourLater("20:15 Uhr")).toBe("21:15");
  expect(hourLater("nonsense")).toBeNull();
});

const call = (output: unknown, vorschau = false) => ({
  name: "bediene",
  input: {
    vorschau,
    schritte: [{ ref: "e3", action: "setStyle", args: ["Comic"] }],
  },
  output,
});

test("a refused call or a trial gives no ways; any ref counts", () => {
  expect(viewSteps([call({ ok: false })])).toEqual([]);
  expect(viewSteps([call({ ok: true }, true)])).toEqual([]);
  expect(viewSteps([call({ ok: true })])).toHaveLength(1);
  expect(
    stateWays(viewSteps([call({ ok: true })]), null).length
  ).toBeGreaterThan(0);
});
