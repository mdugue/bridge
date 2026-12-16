// ask-ways: the fixed ways on from what an answer changed.
import { describe, expect, test } from "bun:test";
import { hourLater, stateWays } from "./ask-ways";
import { CITY_VIEW_LABEL } from "./city-view-model";

const s = (action: string, ...args: unknown[]) => ({
  ref: CITY_VIEW_LABEL,
  action,
  args,
});

describe("stateWays", () => {
  test("nothing changed: no ways", () => {
    expect(stateWays([], null)).toEqual([]);
  });
  test("a style: two others and back to the one before", () => {
    const ways = stateWays([s("setStyle", "comic")], { style: "pastel" });
    expect(ways.map((w) => w.label)).toContain("Wie vorher");
    expect(ways).toHaveLength(3);
    const labels = ways.slice(0, 2).map((w) => w.steps?.[0].args?.[0]);
    expect(labels).not.toContain("comic");
    expect(labels).not.toContain("pastel");
    expect(ways[2].steps?.[0].args).toEqual(["pastel"]);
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

test("hourLater keeps the day's end", () => {
  expect(hourLater("2026-06-21 23:30")).toBe("23:59");
  expect(hourLater("nonsense")).toBeNull();
});
