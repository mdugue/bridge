import { expect, test } from "bun:test";
import {
  chooseStandIns,
  groundNudge,
  groundShift,
  MAX_STAND_INS,
  onCanvas,
  sameStandIns,
  standInsSaid,
} from "./stand-ins";
import type { StandInKind, StandInPoint } from "./stand-ins";

const point = (
  key: string,
  kind: StandInKind,
  d: number,
  label = key
): StandInPoint => ({ key, kind, label, u: 0.5, v: 0.5, d });

test("picks come first, then answers, stops, landmarks; nearest first within", () => {
  const kept = chooseStandIns([
    point("far landmark", "landmark", 900),
    point("near landmark", "landmark", 100),
    point("stop", "stop", 50),
    point("answer", "answer", 2000),
    point("pick", "pick", 1500),
  ]);
  expect(kept.map((p) => p.key)).toEqual([
    "pick",
    "answer",
    "stop",
    "near landmark",
    "far landmark",
  ]);
});

test("a thing named twice at one spot stands once, kept by the more wanted", () => {
  const kept = chooseStandIns([
    point("landmark:Q1", "landmark", 10, "Frauenkirche"),
    point("pick:1,2", "pick", 30, "frauenkirche"),
  ]);
  expect(kept.map((p) => p.key)).toEqual(["pick:1,2"]);
});

test("two things of one name apart both stand", () => {
  const kept = chooseStandIns([
    point("pick:1,1", "pick", 10, "Baum"),
    { ...point("pick:9,9", "pick", 12, "Baum"), u: 0.8 },
  ]);
  expect(kept).toHaveLength(2);
});

test("never more than the cap, whatever the site holds", () => {
  const many = Array.from({ length: 100 }, (_, i) =>
    point(`l${i}`, "landmark", i)
  );
  expect(chooseStandIns(many)).toHaveLength(MAX_STAND_INS);
  expect(chooseStandIns(many, 3).map((p) => p.key)).toEqual(["l0", "l1", "l2"]);
});

test("a point at the canvas's very edge is left out", () => {
  expect(onCanvas(0.5, 0.5)).toBe(true);
  expect(onCanvas(0.001, 0.5)).toBe(false);
  expect(onCanvas(0.5, 0.999)).toBe(false);
});

test("a report alike the last is no change; a move is", () => {
  const a = { moving: false, points: [point("a", "pick", 1)] };
  expect(
    sameStandIns(a, { moving: false, points: [point("a", "pick", 1)] })
  ).toBe(true);
  expect(sameStandIns(a, { ...a, moving: true })).toBe(false);
  expect(
    sameStandIns(a, {
      moving: false,
      points: [{ ...point("a", "pick", 1), u: 0.6 }],
    })
  ).toBe(false);
  expect(sameStandIns(null, a)).toBe(false);
});

test("what a screen reader hears, in German, by count", () => {
  expect(standInsSaid(0)).toBe("Nichts Benanntes im Bild");
  expect(standInsSaid(1)).toBe("1 Ort im Bild");
  expect(standInsSaid(7)).toBe("7 Orte im Bild");
});

test("a drag becomes a shift on the ground; an arrow's nudge is metres along it", () => {
  const ground = { right: [600, 0], down: [0, -1800] } as const;
  expect(groundShift(ground, 0.1, 0.1)).toEqual([60, -180]);
  const [e, n] = groundNudge(ground, 0, 1, 1);
  expect(e).toBeCloseTo(0);
  expect(n).toBeCloseTo(-1);
  expect(groundNudge(ground, 1, 0, 10)).toEqual([10, 0]);
});
