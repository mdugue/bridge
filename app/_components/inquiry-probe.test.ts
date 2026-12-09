import { expect, test } from "bun:test";
import {
  chooseSample,
  firstSolid,
  mergeCandidates,
  nextPicks,
  ringOffsets,
  standingAt,
} from "./inquiry-probe";
import type { PickSample } from "./inquiry-probe";

const s = (
  key: string,
  distance: number,
  porous = false
): PickSample<string> => ({
  key,
  distance,
  hit: `${key}@${distance}`,
  porous,
});

test("off target, the tree most ring rays hit wins, nearest hit on a tie", () => {
  expect(chooseSample([s("a", 50), s("b", 20), s("a", 45)])?.hit).toBe("a@45");
  expect(chooseSample([s("a", 50), s("b", 20)])?.hit).toBe("b@20");
  expect(chooseSample([])).toBeNull();
});

test("the rings sit at half and full radius, in NDC of the viewport", () => {
  const offsets = ringOffsets(20, { width: 400, height: 200 });
  expect(offsets).toHaveLength(16);
  // first ray of the inner ring: 10 px right = 0.05 NDC on a 400 px width
  expect(offsets[0].x).toBeCloseTo(0.05, 10);
  expect(offsets[0].y).toBeCloseTo(0, 10);
  const radii = offsets.map((o) => Math.hypot(o.x * 200, o.y * 100));
  expect(Math.min(...radii)).toBeCloseTo(10, 6);
  expect(Math.max(...radii)).toBeCloseTo(20, 6);
});

test("a crown in front does not take the click from the house behind it", () => {
  const tree = s("tree", 12, true);
  const house = s("house", 20);
  expect(firstSolid([tree, house])?.key).toBe("house");
  // nothing solid behind: the tree itself
  expect(firstSolid([tree])?.key).toBe("tree");
  expect(firstSolid([])).toBeNull();
});

test("the candidates: each thing once at its nearest, front to back, the chosen never cut", () => {
  const chosen = s("house", 20);
  const exact = [s("tree", 12, true), chosen, s("house", 31), s("back", 60)];
  const rings = [
    [s("lamp", 9), s("tree", 11, true), s("far", 90)],
    [s("tree", 13, true)],
  ];
  expect(mergeCandidates(chosen, exact, rings).map((c) => c.hit)).toEqual([
    "lamp@9",
    "tree@11",
    "house@20",
    "back@60",
  ]);
  // past the cap the farthest go, but not the chosen one
  const far = s("x", 500);
  const many = Array.from({ length: 10 }, (_, i) => s(`n${i}`, i));
  const kept = mergeCandidates(far, [...many, far], [], 4);
  expect(kept.map((c) => c.key)).toEqual(["n0", "n1", "n2", "x"]);
});

/** A pick sample by its key. */
const p = (key: string) => ({ key });

test("a plain pick stands alone, Shift adds it, toggles it out and drops the oldest past the cap", () => {
  const one = nextPicks([], p("a"), false);
  expect(one).toEqual({ active: 0, picks: [p("a")] });
  const two = nextPicks(one.picks, p("b"), true);
  expect(two).toEqual({ active: 1, picks: [p("a"), p("b")] });
  // a plain click replaces the whole selection
  expect(nextPicks(two.picks, p("c"), false).picks).toEqual([p("c")]);
  // Shift on a picked one takes it out; the one before it is shown
  const three = nextPicks(two.picks, p("c"), true);
  expect(nextPicks(three.picks, p("c"), true)).toEqual({
    active: 1,
    picks: [p("a"), p("b")],
  });
  expect(nextPicks(three.picks, p("a"), true)).toEqual({
    active: 0,
    picks: [p("b"), p("c")],
  });
  // past the cap the oldest goes
  const full = nextPicks(three.picks, p("d"), true, 3);
  expect(full.picks.map((x) => x.key)).toEqual(["b", "c", "d"]);
  expect(full.active).toBe(2);
});

/** What stands above a place: `centre` at its point, `ring` elsewhere. */
const standsAt =
  (centre: PickSample<string>[] | null, ring: PickSample<string>[] | null) =>
  (x: number, z: number) =>
    x === 0 && z === 0 ? centre : ring;

test("a named place is what stands under its point, or what most of its ring stands on", () => {
  const house = s("house", 20);
  const tree = s("tree", 12, true);
  const place = { r: 60, x: 0, z: 0 };
  expect(standingAt(place, standsAt([tree, house], []))?.key).toBe("house");
  // a courtyard with a tree in its middle: the house around it
  expect(standingAt(place, standsAt([tree], [house]))?.key).toBe("house");
  expect(standingAt(place, standsAt([], [house]))?.key).toBe("house");
  // nothing around either: the tree after all
  expect(standingAt(place, standsAt([tree], []))?.key).toBe("tree");
  // a park's ring is far from it: its point alone
  expect(standingAt({ ...place, r: 600 }, standsAt([], [house]))).toBeNull();
  // a tile that cannot answer yet: no stand-in, the place is tried again
  expect(standingAt(place, standsAt(null, [house]))).toBeNull();
  expect(standingAt(place, standsAt([], null))).toBeNull();
});
