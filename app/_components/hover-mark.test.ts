import { expect, test } from "bun:test";
import { createHoverMark } from "./hover-mark";

/** A hover over a row of houses: x says which, null between them. */
function street() {
  const said: string[] = [];
  let shown = 0;
  let asked = 0;
  const mark = createHoverMark({
    hitAt: ({ x }) => {
      asked += 1;
      const key = x < 0 ? null : `house ${Math.floor(x)}`;
      return key
        ? {
            key,
            outline: () => {
              said.push(key);
            },
          }
        : null;
    },
    shade: (share) => {
      shown = share;
    },
    clear: () => {
      said.push("clear");
    },
  });
  /** `n` tenths of a second, six frames each. */
  const run = (n: number, free = true) => {
    for (let i = 0; i < n; i += 1) {
      mark.tick(free);
      for (let f = 0; f < 6; f += 1) {
        mark.frame(1 / 60);
      }
    }
  };
  return { asked: () => asked, mark, run, said, shown: () => shown };
}

test("a pointer that settles outlines the house, one that passes does not", () => {
  const { mark, run, said, shown } = street();
  for (const x of [0, 1, 2, 3]) {
    mark.point({ x, y: 0 });
    run(1);
  }
  expect(said).toEqual([]);
  run(5);
  expect(said).toEqual(["house 3"]);
  expect(shown()).toBe(1);
});

test("a move on the same house keeps its outline, and resting asks nothing", () => {
  const { asked, mark, run, said, shown } = street();
  mark.point({ x: 0.2, y: 0 });
  run(6);
  const before = asked();
  run(6);
  expect(asked()).toBe(before);
  mark.point({ x: 0.7, y: 0 });
  run(1);
  expect(said).toEqual(["house 0"]);
  expect(shown()).toBe(1);
});

test("the old outline is gone before the next one comes", () => {
  const { mark, run, said } = street();
  mark.point({ x: 0, y: 0 });
  run(6);
  mark.point({ x: 1, y: 0 });
  run(8);
  expect(said).toEqual(["house 0", "clear", "house 1"]);
});

test("a moving view, a drag and an empty place fade it out", () => {
  const { mark, run, said, shown } = street();
  mark.point({ x: 0, y: 0 });
  run(6);
  run(4, false);
  expect(said).toEqual(["house 0", "clear"]);
  expect(shown()).toBe(0);
  run(6);
  mark.point(null);
  run(4);
  mark.point({ x: -1, y: 0 });
  run(6);
  expect(said).toEqual(["house 0", "clear", "house 0", "clear"]);
});

test("a pick takes the outline over without a clear", () => {
  const { mark, run, said } = street();
  mark.point({ x: 0, y: 0 });
  run(6);
  mark.yield();
  run(6, false);
  expect(said).toEqual(["house 0"]);
});

test("a house taken away takes its outline along at once", () => {
  const { mark, run, said } = street();
  mark.point({ x: 1.5, y: 0 });
  run(6);
  mark.forget();
  expect(said).toEqual(["house 1", "clear"]);
  // nothing there to forget: nothing is cleared (a pick's outline stays)
  mark.forget();
  expect(said).toEqual(["house 1", "clear"]);
});
