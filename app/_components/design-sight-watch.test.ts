import { expect, test } from "bun:test";
import type { SitePoint } from "@/lib/city/ask-view";
import type { SightStudy, SightView } from "@/lib/city/design-sight";
import { createSightWatch } from "./design-sight-watch";

const PLACES = [{ name: "Turm", x: 1, y: 2, h: 50 }];

/** A clock the rounds move on. */
let time = 0;

/** A round of `steps` rays, each a millisecond. */
function* round(steps: number): Generator<undefined, SightStudy[]> {
  for (let i = 0; i < steps; i += 1) {
    time += 1;
    yield;
  }
  return [];
}

/** A watch over a round of `steps` rays, each a millisecond of the clock. */
function watched(steps: number) {
  const eye: SitePoint = { x: 0, y: 0, z: 0 };
  const from: number[] = [];
  const reports: (number | null)[] = [];
  let designs = 1;
  const watch = createSightWatch({
    eye: () => ({ ...eye }),
    now: () => time,
    report: (view: SightView | null) => {
      reports.push(view?.eye.x ?? null);
    },
    study: (_, at) => {
      if (designs === 0) {
        return null;
      }
      from.push(at.x);
      return {
        names: ["a"],
        run: round(steps),
      };
    },
  });
  const ticks = (n: number, moving = false) => {
    for (let i = 0; i < n; i += 1) {
      watch.tick(moving);
    }
  };
  return {
    from,
    move: (x: number) => {
      eye.x = x;
    },
    none: () => {
      designs = 0;
    },
    reports,
    ticks,
    watch,
  };
}

test("nothing is worked out unasked, and a still view once", () => {
  const w = watched(4);
  w.ticks(3);
  expect(w.from).toEqual([]);
  w.watch.setPlaces(PLACES);
  w.ticks(20);
  expect(w.reports).toEqual([0]);
});

test("a round goes on over the ticks, in smaller portions while moving", () => {
  const w = watched(20);
  w.watch.setPlaces(PLACES);
  w.ticks(6, true);
  expect(w.reports).toEqual([]);
  w.ticks(1, true);
  expect(w.reports).toEqual([0]);
  w.move(3);
  w.ticks(2);
  expect(w.reports).toEqual([0]);
  w.ticks(1);
  expect(w.reports).toEqual([0, 3]);
});

test("who walks on gets each round from where it began", () => {
  const w = watched(5);
  w.watch.setPlaces(PLACES);
  for (const x of [0, 1, 2, 3, 4, 5]) {
    w.move(x);
    w.ticks(1, true);
  }
  expect(w.reports).toEqual([0, 2, 4]);
});

test("what the stream brings is worked out again, but not at every tile", () => {
  const w = watched(2);
  w.watch.setPlaces(PLACES);
  w.ticks(1);
  for (let i = 0; i < 10; i += 1) {
    w.watch.invalidate();
    w.ticks(1);
  }
  expect(w.reports.length).toBe(3);
});

test("another design starts over; none, or no one asking, says nothing", () => {
  const w = watched(10);
  w.watch.setPlaces(PLACES);
  w.ticks(1);
  w.watch.restart();
  w.ticks(2);
  expect(w.from).toEqual([0, 0]);
  expect(w.reports).toEqual([0]);
  w.none();
  w.watch.restart();
  w.ticks(3);
  expect(w.reports).toEqual([0, null]);
  w.watch.setPlaces(null);
  w.ticks(3);
  expect(w.reports).toEqual([0, null]);
});

test("what was worked out is forgotten when the designs are others", () => {
  const w = watched(1);
  w.watch.setPlaces(PLACES);
  w.ticks(2);
  w.watch.forget();
  w.ticks(2);
  expect(w.reports).toEqual([0, null, 0]);
});
