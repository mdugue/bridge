import { describe, expect, test } from "bun:test";
import { saidTimes, timeGap } from "./said-time";

const at = (h: number, m = 0) => h * 60 + m;
const read = (text: string) => saidTimes(text).times;
const full = (h: number) => ({ at: at(h), hourOnly: true });
const exact = (h: number, m: number) => ({ at: at(h, m), hourOnly: false });

describe("saidTimes", () => {
  test.each([
    ["Um 9:05 fährt die Linie 4.", [exact(9, 5)]],
    ["Sonnenuntergang um 21.05 Uhr.", [exact(21, 5)]],
    ["Gegen 21 Uhr wird es dunkel.", [full(21)]],
    ["Um 14 Uhr 30 schlägt sie.", [exact(14, 30)]],
    ["Zwischen 17 und 18 Uhr dämmert es.", [full(17), full(18)]],
    ["Von 9:30–10 Uhr.", [exact(9, 30), full(10)]],
    ["Sunset is at 8:58 pm.", [exact(20, 58)]],
    ["Between 5 and 6 p.m. it gets dark.", [full(17), full(18)]],
    ["It opens at 10 am.", [full(10)]],
    ["Lunch at 12 pm.", [full(12)]],
  ])("%s", (text, times) => {
    expect(read(text)).toEqual(times);
  });

  test.each([
    "Im Maßstab 1:50 gebaut.",
    "Das Haus Nr. 10 am Markt.",
    "Der Turm ist 94,2 m hoch, 21.05 m breit.",
    "Um 27:10 oder 12:75.",
    "1726 und 1743 Uhrmacher",
  ])("no time: %s", (text) => {
    expect(read(text)).toEqual([]);
  });

  test("blanks what it read, and only that", () => {
    const { rest } = saidTimes("Um 21:05 Uhr sind es 300 m.");
    expect(rest).toBe("Um           sind es 300 m.");
  });
});

test("a time must match; a full hour holds half an hour either side", () => {
  expect(timeGap(exact(20, 58), at(20, 58))).toBe(0);
  expect(timeGap(exact(20, 58), at(20, 57))).toBeNull();
  expect(timeGap(full(21), at(20, 58))).toBe(2);
  expect(timeGap(full(20), at(20, 58))).toBeNull();
  expect(timeGap(full(24), at(0, 10))).toBe(10);
});
