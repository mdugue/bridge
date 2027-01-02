/** The city's clock: a date reads with a four-digit year. */
import { expect, test } from "bun:test";
import { cityClock, cityStamp, instantAt, wallClock } from "./city-clock";

test("an early year keeps four digits and survives a change of the time", () => {
  const early = instantAt(new Date(), {
    datum: "0929-06-21",
    uhrzeit: "12:00",
  });
  expect(cityClock(early).datum).toBe("0929-06-21");
  const later = instantAt(early, { uhrzeit: "13:00" });
  expect(cityClock(later)).toEqual({ datum: "0929-06-21", uhrzeit: "13:00" });
});

test("the city's reading comes back as a date with its hour and weekday, whatever zone the machine keeps", () => {
  // noon UTC in July: 14:00 in the city, a Saturday
  const stamp = cityStamp(new Date("2026-07-18T12:00:00Z"));
  expect(stamp).toBe("2026-07-18T14:00");
  const at = wallClock(stamp);
  expect([at?.getDay(), at?.getHours(), at?.getMinutes()]).toEqual([6, 14, 0]);
  expect(wallClock("0929-06-21T12:00")?.getFullYear()).toBe(929);
  expect(wallClock("gestern")).toBeNull();
});
