import { expect, test } from "bun:test";
import { FloatRun } from "./float-run";

const counted = (triples: number): FloatRun => {
  const run = new FloatRun();
  for (let i = 0; i < triples; i += 1) {
    run.add(3 * i, 3 * i + 1, 3 * i + 2);
  }
  return run;
};
const upTo = (to: number) => Array.from({ length: to }, (_, i) => i);

test("a run reads back what was added, over all its pieces", () => {
  const run = counted(3000);
  expect(run.length).toBe(9000);
  expect(upTo(9000).map((i) => run.at(i))).toEqual(upTo(9000));
  expect(new FloatRun().length).toBe(0);
});

test("a drained run gives its floats in order and is empty", () => {
  // no piece, a part of one, whole ones, whole ones and a part
  for (const triples of [0, 5, 1536, 3000]) {
    const run = counted(triples);
    const pieces = [...run.drained()];
    expect(pieces.every((piece) => piece.length % 9 === 0)).toBe(
      triples % 3 === 0
    );
    expect(pieces.flatMap((piece) => [...piece])).toEqual(upTo(3 * triples));
    expect(run.length).toBe(0);
    run.add(1, 2, 3);
    expect([run.length, run.at(2)]).toEqual([3, 3]);
  }
});
