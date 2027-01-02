import { expect, test } from "bun:test";
import { FloatRun } from "./float-run";

const counted = (triples: number): FloatRun => {
  const run = new FloatRun();
  for (let i = 0; i < triples; i += 1) {
    run.add(3 * i, 3 * i + 1, 3 * i + 2);
  }
  return run;
};
const all = (run: FloatRun): number[] =>
  run.pieces().flatMap((piece) => [...piece]);
const upTo = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => from + i);

test("a run keeps its floats in order over its pieces", () => {
  const run = counted(30_000);
  expect(run.length).toBe(90_000);
  expect(run.pieces().length).toBe(3);
  expect(all(run)).toEqual(upTo(0, 90_000));
  expect([0, 36_863, 36_864, 89_999].map((i) => run.at(i))).toEqual([
    0, 36_863, 36_864, 89_999,
  ]);
  expect(new FloatRun().length).toBe(0);
  expect(all(new FloatRun())).toEqual([]);
});

test("what is cut off leaves the run, and both go on growing", () => {
  for (const from of [0, 99, 36_864, 50_001, 90_000]) {
    const run = counted(30_000);
    const tail = run.cut(from);
    expect(all(run)).toEqual(upTo(0, from));
    expect(all(tail)).toEqual(upTo(from, 90_000));
    run.add(1, 2, 3);
    tail.add(4, 5, 6);
    expect(all(run).slice(from)).toEqual([1, 2, 3]);
    expect(all(tail).slice(-3)).toEqual([4, 5, 6]);
  }
});
