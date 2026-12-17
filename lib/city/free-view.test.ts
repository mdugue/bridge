// free-view: the free rectangle and the turn into it.
import { describe, expect, test } from "bun:test";
import { aimInto, freeRect, WHOLE } from "./free-view";

describe("freeRect", () => {
  test("no covers leave the whole screen", () => {
    expect(freeRect([])).toEqual(WHOLE);
  });
  test("a half-height sheet leaves the upper half", () => {
    expect(freeRect([[-1, -1, 1, 0]])).toEqual({ x0: -1, x1: 1, y0: 0, y1: 1 });
  });
  test("a sidebar on the right leaves the left", () => {
    const r = freeRect([[0.4, -1, 1, 1]]);
    expect(r.x1).toBeCloseTo(0.4);
    expect(r.x0).toBe(-1);
  });
  test("a small button is no cover", () => {
    expect(freeRect([[0.9, 0.9, 1, 1]])).toEqual(WHOLE);
  });
  test("a cover leaving too little gives the whole screen", () => {
    expect(freeRect([[-1, -1, 1, 0.8]])).toEqual(WHOLE);
  });
});

describe("aimInto", () => {
  const view = {
    epsg: { x: 0, y: 0 },
    aboveGround: 100,
    headingDeg: 90,
    pitchDeg: -40,
    fov: 60,
    mode: "fly" as const,
  };
  test("the whole screen changes nothing", () => {
    expect(aimInto(view, WHOLE, 1.5)).toEqual(view);
  });
  test("an upper free half looks lower", () => {
    const v = aimInto(view, { x0: -1, x1: 1, y0: 0, y1: 1 }, 0.5);
    expect(v.pitchDeg).toBeLessThan(-40);
    expect(v.headingDeg).toBe(90);
  });
  test("a free left part turns the eye right", () => {
    const v = aimInto(view, { x0: -1, x1: 0.4, y0: -1, y1: 1 }, 1.6);
    expect(v.headingDeg).toBeGreaterThan(90);
  });
});
