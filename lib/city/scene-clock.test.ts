import { expect, test } from "bun:test";
import { timeProblem } from "./scene-clock";

test("a time a clock and a calendar have is good", () => {
  expect(timeProblem({ uhrzeit: "18:30" })).toBeNull();
  // 24:00 is the day's last minute
  expect(timeProblem({ uhrzeit: "24:00", datum: "2028-02-29" })).toBeNull();
  expect(timeProblem({ datum: "0929-06-21" })).toBeNull();
});

test("a time no clock or calendar has is refused", () => {
  expect(timeProblem({ uhrzeit: "25:00" })).not.toBeNull();
  expect(timeProblem({ uhrzeit: "12:60" })).not.toBeNull();
  expect(timeProblem({ datum: "2026-02-31" })).not.toBeNull();
  expect(timeProblem({ datum: "2100-02-29" })).not.toBeNull();
  // `Date` would read the first century as 19xx
  expect(timeProblem({ datum: "0050-06-21" })).not.toBeNull();
  expect(timeProblem({ datum: "0100-01-01" })).not.toBeNull();
  expect(timeProblem({})).not.toBeNull();
});
